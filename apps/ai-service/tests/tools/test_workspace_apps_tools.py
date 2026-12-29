"""Tests for core Workspace Apps management tools (workspace_apps_list / workspace_app_manage)."""
from __future__ import annotations

import pytest

from src.tools import app_scope
from src.tools.app_bindings import app_slug_for_tool
from src.tools.definitions import workspace_apps as wa
from src.tools.registry import WRITE_TOOL_NAMES
from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS


def test_workspace_apps_tools_are_core_and_properly_classified():
    # Core platform tools must NEVER be blocked by an app gate (so they can reactivate apps).
    assert app_slug_for_tool("workspace_apps_list") is None
    assert app_slug_for_tool("workspace_app_manage") is None
    # Activation/deactivation requires explicit merchant approval & merchant-only channel.
    assert "workspace_app_manage" in WRITE_TOOL_NAMES
    assert "workspace_app_manage" in MERCHANT_OPS_ONLY_TOOLS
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
