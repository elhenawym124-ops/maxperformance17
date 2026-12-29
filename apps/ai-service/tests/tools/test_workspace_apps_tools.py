"""Tests for core Workspace Apps management tools (workspace_apps_list / workspace_app_manage)."""
from __future__ import annotations

import pytest

from src.pipeline.stages.skills_pipeline import OPEN_MODE_BLOCKED_TOOLS
from src.tools import app_scope
from src.tools.app_bindings import app_slug_for_tool
from src.tools.definitions import workspace_apps as wa
from src.tools.registry import WRITE_TOOL_NAMES
from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS


def test_workspace_apps_tools_are_core_and_properly_classified():
    # Core platform tools must NEVER be blocked by an app gate (so they can reactivate apps).
    assert app_slug_for_tool("workspace_apps_list") is None
    assert app_slug_for_tool("workspace_app_manage") is None
    # Activation/deactivation requires explicit human merchant approval & merchant-only channel.
    assert "workspace_app_manage" in WRITE_TOOL_NAMES
    assert "workspace_app_manage" in MERCHANT_OPS_ONLY_TOOLS
    assert "workspace_app_manage" in OPEN_MODE_BLOCKED_TOOLS
    assert wa.workspace_app_manage_tool.approval_mode == "always_require"


@pytest.mark.asyncio
async def test_workspace_apps_list_and_manage_free_paid_and_deactivate(monkeypatch):
    invalidated: list[str | None] = []
    monkeypatch.setattr(wa, "invalidate_company_apps", lambda cid=None: invalidated.append(cid))

    class _FakeBackend:
        async def list_company_apps(self, company_id):
            return [
                {"id": "ca1", "status": "ACTIVE", "isExpired": False, "app": {"slug": "facebook-ads-pro", "name": "إعلانات فيسبوك", "monthlyPrice": 0}},
                {"id": "ca2", "status": "EXPIRED", "isExpired": True, "app": {"slug": "profit-analytics", "name": "تحليل الأرباح", "monthlyPrice": 0}},
            ]

        async def list_marketplace_apps(self, company_id, search=None, limit=40):
            return [
                {"slug": "facebook-ads-pro", "name": "إعلانات فيسبوك", "pricingModel": "SUBSCRIPTION", "monthlyPrice": 0},
                {"slug": "whatsapp-business", "name": "واتساب للأعمال", "pricingModel": "SUBSCRIPTION", "monthlyPrice": 299},
            ]

        async def get_marketplace_app_details(self, company_id, slug):
            if slug == "whatsapp-business":
                return {"success": True, "data": {"slug": slug, "name": "واتساب للأعمال", "pricingModel": "SUBSCRIPTION", "monthlyPrice": 299, "yearlyPrice": 2990}}
            return {"success": True, "data": {"slug": slug, "name": "تحليل الأرباح", "pricingModel": "SUBSCRIPTION", "monthlyPrice": 0, "yearlyPrice": 0}}

        async def install_marketplace_app(self, company_id, slug, billing_cycle="monthly", max_cost=None):
            assert max_cost == 0  # the backend refuses the install if the app is not free after all
            return {"success": True, "message": f"تم تفعيل {slug}", "data": {"slug": slug, "status": "ACTIVE"}}

        async def uninstall_marketplace_app(self, company_id, slug):
            return {"success": True, "message": f"تم إلغاء {slug}"}

    monkeypatch.setattr(wa, "get_backend_client", lambda: _FakeBackend())

    # 1. List installed + catalog
    listed = await wa.workspace_apps_list(
        wa.WorkspaceAppsListInput(company_id="c_swan", include_catalog=True)
    )
    assert listed["success"] is True
    assert listed["active_count"] == 1
    assert listed["expired_count"] == 1
    assert len(listed["catalog_apps"]) == 2

    # 2. Paid subscription app must NOT trigger silent wallet debit
    paid = await wa.workspace_app_manage(
        wa.WorkspaceAppManageInput(company_id="c_swan", action="activate", app_slug="whatsapp-business")
    )
    assert paid["success"] is False
    assert paid["requires_checkout"] is True
    assert paid["monthly_price"] == 299.0
    assert "/marketplace" in paid["checkout_url"]
    assert invalidated == []

    # 3. Free / zero-price app activates and invalidates in-process app_scope cache
    free_ok = await wa.workspace_app_manage(
        wa.WorkspaceAppManageInput(company_id="c_swan", action="renew", app_slug="profit-analytics")
    )
    assert free_ok["success"] is True
    assert invalidated == ["c_swan"]

    # 4. Deactivate uninstalls and invalidates cache
    deact = await wa.workspace_app_manage(
        wa.WorkspaceAppManageInput(company_id="c_swan", action="deactivate", app_slug="profit-analytics")
    )
    assert deact["success"] is True
    assert invalidated == ["c_swan", "c_swan"]


@pytest.mark.asyncio
@pytest.mark.parametrize("answer", [RuntimeError("503"), {"success": True, "data": None}, {"success": True, "data": {}}])
async def test_an_unreadable_price_never_reaches_the_install(monkeypatch, answer):
    class _FakeBackend:
        async def get_marketplace_app_details(self, company_id, slug):
            if isinstance(answer, Exception):
                raise answer
            return answer

        async def install_marketplace_app(self, **kwargs):
            raise AssertionError("installed without knowing the price")

    monkeypatch.setattr(wa, "get_backend_client", lambda: _FakeBackend())
    result = await wa.workspace_app_manage(
        wa.WorkspaceAppManageInput(company_id="c_swan", action="activate", app_slug="whatsapp-business")
    )
    assert result["success"] is False
    assert result["price_unknown"] is True
    assert "/marketplace" in result["checkout_url"]


@pytest.mark.asyncio
async def test_a_usage_billed_app_needs_the_owner_to_see_its_price(monkeypatch):
    class _FakeBackend:
        async def get_marketplace_app_details(self, company_id, slug):
            return {"data": {"name": "المتجر", "pricingModel": "PAY_PER_USE", "monthlyPrice": 0, "unitPrice": "2.00"}}

        async def install_marketplace_app(self, **kwargs):
            raise AssertionError("installed an app that is charged per order")

    monkeypatch.setattr(wa, "get_backend_client", lambda: _FakeBackend())
    result = await wa.workspace_app_manage(wa.WorkspaceAppManageInput(company_id="c1", action="activate", app_slug="store"))
    assert result["requires_checkout"] is True
    assert result["unit_price"] == 2.0 and "2 ج.م" in result["message"]


@pytest.mark.asyncio
async def test_free_app_with_paid_prerequisite_surfaces_checkout_and_required_apps():
    from src.tools.backend_client import BackendAPIError

    class _FakeBackend:
        async def get_marketplace_app_details(self, company_id, slug):
            return {"data": {"name": "إعلانات فيسبوك وانستجرام", "pricingModel": "SUBSCRIPTION", "monthlyPrice": 0, "yearlyPrice": 0}}

        async def install_marketplace_app(self, **kwargs):
            raise BackendAPIError(
                message="تفعيل إعلانات فيسبوك وانستجرام مجاني، لكنه يتطلب تفعيل التطبيق المدفوع (ربط صفحات فيسبوك (99 ج.م/شهر))، وتأكيدها يكون من متجر التطبيقات. لم يُخصم أي مبلغ.",
                status_code=400,
                details={
                    "code": "PRICE_CONFIRMATION_REQUIRED",
                    "requiredAmount": 99,
                    "paidRequiredApps": [{"slug": "facebook-pages-connect", "name": "ربط صفحات فيسبوك", "amount": 99}],
                },
            )

    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(wa, "get_backend_client", lambda: _FakeBackend())
        result = await wa.workspace_app_manage(
            wa.WorkspaceAppManageInput(company_id="c1", action="activate", app_slug="facebook-ads-pro")
        )
    assert result["success"] is False
    assert result["requires_checkout"] is True
    assert result["required_amount"] == 99
    assert result["paid_required_apps"][0]["slug"] == "facebook-pages-connect"
    assert "/marketplace?app=facebook-ads-pro" in result["checkout_url"]


@pytest.mark.asyncio
async def test_prepare_and_execute_paid_app_wallet_renewal_with_owner_approval(monkeypatch):
    invalidated: list[str | None] = []
    monkeypatch.setattr(wa, "invalidate_company_apps", lambda cid=None: invalidated.append(cid))
    install_calls: list[dict] = []

    class _FakeBackend:
        async def get_marketplace_app_details(self, company_id, slug):
            return {
                "success": True,
                "data": {
                    "slug": slug,
                    "name": "إدارة وكالات التسويق",
                    "pricingModel": "SUBSCRIPTION",
                    "monthlyPrice": 149,
                    "yearlyPrice": 1490,
                    "isExpired": True,
                    "companyInTrial": False,
                },
            }

        async def get_company_wallet_balance(self, company_id):
            return {"success": True, "data": {"balance": 500, "currency": "EGP"}}

        async def install_marketplace_app(self, company_id, slug, billing_cycle="monthly", max_cost=None):
            install_calls.append({"company_id": company_id, "slug": slug, "billing_cycle": billing_cycle, "max_cost": max_cost})
            return {
                "success": True,
                "message": "تم تفعيل إدارة وكالات التسويق بنجاح!",
                "data": {
                    "status": "ACTIVE",
                    "validUntil": "2027-01-28T00:00:00.000Z",
                    "billing": {
                        "charged": True,
                        "amount": 149,
                        "currency": "EGP",
                        "balanceBefore": 500,
                        "balanceAfter": 351,
                        "transactionId": "txn_123",
                        "referenceId": "APP_marketing-agency-pro_179855",
                        "billingCycle": billing_cycle,
                        "validUntil": "2027-01-28T00:00:00.000Z",
                    },
                },
            }

    monkeypatch.setattr(wa, "get_backend_client", lambda: _FakeBackend())

    # 1. Pre-approval plan strips spoofed approved/cap and computes live balance before & after
    plan = await wa.prepare_workspace_app_approval(
        {
            "company_id": "c_h2m",
            "action": "renew",
            "app_slug": "marketing-agency-pro",
            "billing_cycle": "monthly",
            "approved": True,
            "approved_max_cost": 9999,
        }
    )
    assert plan["success"] is True
    args = plan["action_args"]
    assert "approved" not in args
    assert args["approved_max_cost"] == 149.0
    assert args["wallet_balance_before"] == "500 ج.م"
    assert args["wallet_balance_after"] == "351 ج.م"
    assert "149 ج.م" in plan["summary"]
    assert "500 ج.م" in plan["summary"] and "351 ج.م" in plan["summary"]

    # 2. Executing after approval (gateway injects approved=True; extra UI fields ignored by Pydantic)
    executed = await wa.workspace_app_manage(wa.WorkspaceAppManageInput(**args, approved=True))
    assert executed["success"] is True
    assert install_calls == [
        {"company_id": "c_h2m", "slug": "marketing-agency-pro", "billing_cycle": "monthly", "max_cost": 149.0}
    ]
    assert invalidated == ["c_h2m"]
    assert executed["charged_amount"] == 149.0
    assert executed["wallet_balance_before"] == 500
    assert executed["wallet_balance_after"] == 351
    assert executed["reference_id"] == "APP_marketing-agency-pro_179855"
    assert "149 ج.م" in executed["message"]
    assert "351 ج.م" in executed["message"]
    assert "APP_marketing-agency-pro_179855" in executed["message"]


@pytest.mark.asyncio
async def test_prepare_paid_app_blocks_early_when_wallet_insufficient(monkeypatch):
    class _FakeBackend:
        async def get_marketplace_app_details(self, company_id, slug):
            return {
                "success": True,
                "data": {"slug": slug, "name": "إدارة وكالات التسويق", "pricingModel": "SUBSCRIPTION", "monthlyPrice": 149},
            }

        async def get_company_wallet_balance(self, company_id):
            return {"success": True, "data": {"balance": 100, "currency": "EGP"}}

    monkeypatch.setattr(wa, "get_backend_client", lambda: _FakeBackend())
    plan = await wa.prepare_workspace_app_approval(
        {"company_id": "c_h2m", "action": "renew", "app_slug": "marketing-agency-pro"}
    )
    assert plan["success"] is False
    assert plan["error"] == "INSUFFICIENT_WALLET_BALANCE"
    assert plan["shortfall"] == 49.0
    assert plan["wallet_url"] == "/wallet"
    assert "49 ج.م" in plan["message"]


@pytest.mark.asyncio
async def test_approved_paid_app_refuses_if_price_increased_after_approval_card(monkeypatch):
    class _FakeBackend:
        async def get_marketplace_app_details(self, company_id, slug):
            return {
                "success": True,
                "data": {"slug": slug, "name": "إدارة وكالات التسويق", "pricingModel": "SUBSCRIPTION", "monthlyPrice": 249},
            }

        async def install_marketplace_app(self, **kwargs):
            raise AssertionError("must not charge when live price exceeds approved_max_cost")

    monkeypatch.setattr(wa, "get_backend_client", lambda: _FakeBackend())
    res = await wa.workspace_app_manage(
        wa.WorkspaceAppManageInput(
            company_id="c_h2m",
            action="renew",
            app_slug="marketing-agency-pro",
            approved=True,
            approved_max_cost=149.0,
        )
    )
    assert res["success"] is False
    assert res["error"] == "PRICE_CHANGED_REQUIRES_REAPPROVAL"


@pytest.mark.asyncio
async def test_prepare_paid_app_during_company_trial_charges_zero(monkeypatch):
    class _FakeBackend:
        async def get_marketplace_app_details(self, company_id, slug):
            return {
                "success": True,
                "data": {
                    "slug": slug,
                    "name": "إدارة وكالات التسويق",
                    "pricingModel": "SUBSCRIPTION",
                    "monthlyPrice": 149,
                    "companyInTrial": True,
                },
            }

        async def get_company_wallet_balance(self, company_id):
            raise AssertionError("trial activation must not require wallet balance")

    monkeypatch.setattr(wa, "get_backend_client", lambda: _FakeBackend())
    plan = await wa.prepare_workspace_app_approval(
        {"company_id": "c_trial", "action": "activate", "app_slug": "marketing-agency-pro"}
    )
    assert plan["success"] is True
    assert plan["action_args"]["approved_max_cost"] == 0.0
    assert "تجريبية" in plan["summary"]


@pytest.mark.asyncio
async def test_skills_pipeline_forces_human_approval_with_wallet_preview_even_in_open_mode(monkeypatch):
    import json
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _execute_one_tool

    class _FakeBackend:
        async def get_marketplace_app_details(self, company_id, slug):
            return {
                "success": True,
                "data": {
                    "slug": slug,
                    "name": "إدارة وكالات التسويق",
                    "pricingModel": "SUBSCRIPTION",
                    "monthlyPrice": 149,
                    "isExpired": True,
                },
            }

        async def get_company_wallet_balance(self, company_id):
            return {"success": True, "data": {"balance": 500, "currency": "EGP"}}

    monkeypatch.setattr(wa, "get_backend_client", lambda: _FakeBackend())
    func = AsyncMock(side_effect=AssertionError("paid workspace_app_manage must NEVER auto-execute in open mode"))
    registry = SimpleNamespace(
        resolve=lambda name: SimpleNamespace(
            name=name,
            func=func,
            input_model=wa.WorkspaceAppManageInput,
            approval_mode="always_require",
        )
    )
    ctx = PipelineContext(
        message="جدد تطبيق إدارة الوكالات من المحفظة",
        thread_id="t_h2m",
        company_id="c_h2m",
        customer_id="merchant",
        channel="dashboard",
        agent=SimpleNamespace(role="AGENCY_MANAGER", config={"approval_mode": "open"}),
    )
    tc = {
        "function": {
            "name": "workspace_app_manage",
            "arguments": json.dumps({"action": "renew", "app_slug": "marketing-agency-pro"}),
        }
    }

    res = await _execute_one_tool(ctx, registry, tc)
    func.assert_not_awaited()
    assert res["status"] == "awaiting_approval"
    assert res["action_args"]["approved_max_cost"] == 149.0
    assert res["action_args"]["wallet_balance_before"] == "500 ج.م"
    assert res["action_args"]["wallet_balance_after"] == "351 ج.م"
    assert "149 ج.م" in res["summary"]
    assert "351 ج.م" in res["message"]


def test_format_money_never_uses_scientific_notation_for_large_wallet_balances():
    assert wa._format_money(10049500.0, "EGP") == "10,049,500 ج.م"
    assert wa._format_money(10049351.0, "EGP") == "10,049,351 ج.م"
    assert wa._format_money(149.5, "EGP") == "149.5 ج.م"
    assert wa._format_money(149.75, "USD") == "149.75 USD"
    assert "e+" not in wa._format_money(10049500.0, "EGP").lower()
