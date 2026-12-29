from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest


def test_active_app_slugs_honors_explicit_not_expired_flag():
    from src.tools.capability_policy import active_app_slugs_from

    apps = [
        {
            "app": {"slug": "marketing-agency-pro"},
            "status": "EXPIRED",
            "isExpired": False,
            "validUntil": "2030-01-01T00:00:00.000Z",
        },
        {
            "app": {"slug": "hr-core"},
            "status": "EXPIRED",
        },
        {
            "app": {"slug": "store-pro"},
            "status": "ACTIVE",
            "isExpired": True,
        },
    ]
    assert active_app_slugs_from(apps) == {"marketing-agency-pro"}


@pytest.mark.asyncio
async def test_workspace_apps_list_resolves_expired_status_with_is_expired_false():
    from src.tools.definitions import workspace_apps as wa

    class _FakeBackend:
        async def list_company_apps(self, company_id: str):
            return [
                {
                    "id": "ca_1",
                    "status": "EXPIRED",
                    "isExpired": False,
                    "validUntil": "2030-01-01T00:00:00.000Z",
                    "activePricingModel": "SUBSCRIPTION",
                    "app": {
                        "slug": "marketing-agency-pro",
                        "name": "إدارة وكالات التسويق",
                        "category": "MARKETING",
                        "monthlyPrice": 149,
                        "yearlyPrice": 1490,
                    },
                }
            ]

    with patch.object(wa, "get_backend_client", return_value=_FakeBackend()):
        res = await wa.workspace_apps_list(wa.WorkspaceAppsListInput(company_id="h2m"))

    assert res["success"] is True
    assert res["active_count"] == 1
    assert res["expired_count"] == 0
    assert res["expired_apps"] == []
    row = res["installed_apps"][0]
    assert row["slug"] == "marketing-agency-pro"
    assert row["status"] == "ACTIVE"
    assert row["is_expired"] is False


def test_agency_partnership_tools_registered_and_gated():
    from src.tools.app_bindings import app_slug_for_tool
    from src.tools.registry import WRITE_TOOL_NAMES, get_tool, get_tool_names_for_role
    from src.tools.runtime_inventory import merge_role_shipping_tools

    agency_tools = set(get_tool_names_for_role("AGENCY_MANAGER"))
    ea_tools = set(get_tool_names_for_role("EXECUTIVE_ASSISTANT"))

    assert {"agency_partnerships_list", "agency_partnership_request", "agency_partnership_audit_list"} <= agency_tools
    assert {
        "agency_partnerships_list",
        "agency_partnership_request",
        "agency_partnership_audit_list",
        "company_agency_partnerships_list",
        "company_agency_partnership_manage",
    } <= ea_tools

    merged_agency = set(merge_role_shipping_tools(["agency_overview"], role="AGENCY_MANAGER"))
    assert {"agency_partnerships_list", "agency_partnership_request", "agency_partnership_audit_list"} <= merged_agency

    merged_ea = set(merge_role_shipping_tools(["company_snapshot"], role="EXECUTIVE_ASSISTANT"))
    assert {"company_agency_partnerships_list", "company_agency_partnership_manage"} <= merged_ea

    assert app_slug_for_tool("agency_partnership_request") == "marketing-agency-pro"
    assert app_slug_for_tool("company_agency_partnerships_list") is None
    assert app_slug_for_tool("company_agency_partnership_manage") is None

    assert "agency_partnership_request" in WRITE_TOOL_NAMES
    assert "company_agency_partnership_manage" in WRITE_TOOL_NAMES
    assert get_tool("agency_partnership_request").approval_mode == "always_require"
    assert get_tool("company_agency_partnership_manage").approval_mode == "always_require"


def test_my_companies_read_scopes_agency_partner_companies_by_approved_modules():
    from src.tools.definitions.my_companies import _approved_partner_modules, _partner_allows_report

    row = {
        "id": "client_1",
        "name": "Center El-Nemr",
        "role": "AGENCY_PARTNER_part_1",
        "settings": json.dumps(
            {
                "managedByAgency": {
                    "status": "ACTIVE",
                    "approvedModules": {
                        "ads": "MANAGE",
                        "orders_inventory": "REPORT_ONLY",
                        "inbox": "NONE",
                        "hr": "NONE",
                    },
                }
            }
        ),
    }
    mods = _approved_partner_modules(row)
    assert mods is not None
    assert _partner_allows_report(mods, "overview") is True
    assert _partner_allows_report(mods, "orders") is True
    assert _partner_allows_report(mods, "conversations") is False
    assert _partner_allows_report(mods, "waiting_customers") is False
