"""Regression tests for esc_0dceb204b36e: agency client ledger, treasury & GL read-only tools."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.tools.catalog import _ASKERS_OWN_ACCESS, execute_catalog_tool
from src.tools.catalog_seed import CURATED_CAPABILITIES
from src.tools.definitions.agency import (
    AgencyClientLedgerInput,
    AgencyCollectionsInput,
    agency_client_ledger,
    agency_collections,
)
from src.tools.registry import (
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
    unclassified_mutating_tools,
)
from src.tools.runtime_inventory import held_tools


def test_agency_client_ledger_registered_read_only_and_exposed() -> None:
    assert "agency_client_ledger" not in set(unclassified_mutating_tools())
    assert "agency_client_ledger" not in WRITE_TOOL_NAMES

    tool = get_tool("agency_client_ledger")
    assert tool is not None
    assert tool.approval_mode == "never_require"

    role_tools = set(get_tool_names_for_role("AGENCY_MANAGER"))
    assert "agency_client_ledger" in role_tools

    manager_held = set(held_tools(["agency_overview"], role="AGENCY_MANAGER"))
    assert "agency_client_ledger" in manager_held


def test_curated_treasury_and_accounting_read_tools_configured_for_agency_manager() -> None:
    by_name = {cap["name"]: cap for cap in CURATED_CAPABILITIES}
    expected = {
        "bridge_get_treasury_accounts": ("treasury-expenses-pro", "treasury.view"),
        "bridge_get_treasury_ledger": ("treasury-expenses-pro", "treasury.view"),
        "bridge_get_treasury_expenses": ("treasury-expenses-pro", "treasury.view"),
        "bridge_get_accounting_accounts": ("accounting", "accounting.view"),
        "bridge_get_accounting_entries": ("accounting", "accounting.view"),
        "bridge_get_accounting_entry_detail": ("accounting", "accounting.view"),
        "bridge_get_accounting_ledger": ("accounting", "accounting.reports.view"),
        "bridge_get_accounting_unposted": ("accounting", "accounting.view"),
    }
    for name, (app_slug, perm_key) in expected.items():
        row = by_name.get(name)
        assert row is not None, f"Missing curated capability: {name}"
        assert row["risk_level"] == "read"
        assert row["exposure_state"] == "active"
        assert row["app_slug"] == app_slug
        assert row["permission_key"] == perm_key
        assert "AGENCY_MANAGER" in row["roles"]

    role_tools = set(get_tool_names_for_role("AGENCY_MANAGER"))
    assert set(expected) <= role_tools
    assert "/api/v1/accounting/" in _ASKERS_OWN_ACCESS
    assert "/api/v1/treasury/" in _ASKERS_OWN_ACCESS


@pytest.mark.asyncio
async def test_agency_client_ledger_and_collections_forward_filters() -> None:
    missing = await agency_client_ledger(AgencyClientLedgerInput(company_id="comp_h2m", client_id=""))
    assert missing == {"success": False, "error": "CLIENT_ID_REQUIRED"}

    fake_client = SimpleNamespace(
        _request=AsyncMock(
            return_value={
                "success": True,
                "data": {
                    "clientId": "cli_amz",
                    "accounts": {"WALLET": 5000},
                    "reconcile": {"expected": {"WALLET": 5000}, "ledger": {"WALLET": 5000}, "drift": {"WALLET": 0}},
                },
            }
        )
    )
    with patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client):
        res = await agency_client_ledger(
            AgencyClientLedgerInput(
                company_id="comp_h2m",
                client_id="cli_amz",
                start_date="2026-12-01",
                end_date="2026-12-31",
                limit=60,
            )
        )
        assert res["success"] is True
        ledger_call = fake_client._request.await_args
        assert ledger_call.args == ("GET", "/api/v1/agency/clients/cli_amz/accounts")
        assert ledger_call.kwargs["params"] == {
            "limit": 60,
            "startDate": "2026-12-01",
            "endDate": "2026-12-31",
        }

        await agency_collections(
            AgencyCollectionsInput(
                company_id="comp_h2m",
                client_id="cli_amz",
                month="2026-12",
                start_date="2026-12-01",
                end_date="2026-12-31",
            )
        )
        coll_call = fake_client._request.await_args
        assert coll_call.args == ("GET", "/api/v1/agency/finance/collections")
        assert coll_call.kwargs["params"] == {
            "clientId": "cli_amz",
            "month": "2026-12",
            "startDate": "2026-12-01",
            "endDate": "2026-12-31",
        }


@pytest.mark.asyncio
async def test_accounting_and_treasury_catalog_reads_use_asker_access(monkeypatch: pytest.MonkeyPatch) -> None:
    from src.pipeline.agent_scope import asking_user_scope

    calls: list[dict] = []

    class _RecordingClient:
        async def request_capability(self, method, path, params=None, json_body=None, as_user=None):
            calls.append({"method": method, "path": path, "params": params, "as_user": as_user})
            return {"entries": []}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _RecordingClient())

    row_gl = SimpleNamespace(
        name="bridge_get_accounting_entries",
        endpoint="/api/v1/accounting/entries",
        http_method="GET",
        path_params=[],
        app_slug="accounting",
    )
    row_tr = SimpleNamespace(
        name="bridge_get_treasury_ledger",
        endpoint="/api/v1/treasury/ledger",
        http_method="GET",
        path_params=[],
        app_slug="treasury-expenses-pro",
    )

    with asking_user_scope("usr_owner_1", "comp_h2m"):
        await execute_catalog_tool(row_gl, {"company_id": "comp_h2m", "startDate": "2026-12-01"})
        await execute_catalog_tool(row_tr, {"company_id": "comp_h2m", "search": "Amazon"})

    assert calls[0]["as_user"] == "usr_owner_1"
    assert calls[1]["as_user"] == "usr_owner_1"
