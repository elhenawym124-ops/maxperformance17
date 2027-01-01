"""Regression tests for esc_b3375e9015a6: agency_archive_list & agency_client_restore."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.pipeline.agency_approval_policy import AGENCY_APPROVAL_ACTIONS
from src.tools.definitions.agency import (
    AgencyArchiveListInput,
    AgencyClientRestoreInput,
    agency_archive_list,
    agency_client_restore,
)
from src.tools.registry import (
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
    unclassified_mutating_tools,
)
from src.tools.runtime_inventory import held_tools


def test_agency_client_restore_registered_gated_and_exposed_to_agency_manager() -> None:
    assert "agency_client_restore" not in set(unclassified_mutating_tools())
    assert "agency_archive_list" not in set(unclassified_mutating_tools())
    assert "agency_client_restore" in WRITE_TOOL_NAMES
    assert "agency_archive_list" not in WRITE_TOOL_NAMES
    assert "agency_client_restore" in AGENCY_APPROVAL_ACTIONS

    restore_tool = get_tool("agency_client_restore")
    assert restore_tool is not None
    assert restore_tool.approval_mode == "always_require"

    list_tool = get_tool("agency_archive_list")
    assert list_tool is not None

    role_tools = set(get_tool_names_for_role("AGENCY_MANAGER"))
    assert "agency_client_restore" in role_tools
    assert "agency_archive_list" in role_tools

    manager_held = set(held_tools(["agency_overview"], role="AGENCY_MANAGER"))
    assert "agency_client_restore" in manager_held
    assert "agency_archive_list" in manager_held


@pytest.mark.asyncio
async def test_agency_archive_list_filters_by_entry_type() -> None:
    fake_client = SimpleNamespace(
        _request=AsyncMock(
            return_value={
                "success": True,
                "data": {
                    "items": [
                        {"id": "arc_1", "type": "client", "targetId": "cli_tiger", "name": "سنتر النمر", "daysLeft": 28},
                        {"id": "arc_2", "type": "approval", "targetId": "apr_1", "name": "بوست", "daysLeft": 15},
                    ],
                    "total": 2,
                    "retentionDays": 30,
                },
            }
        )
    )
    with patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client):
        res = await agency_archive_list(AgencyArchiveListInput(company_id="comp_h2m", entry_type="client"))

    assert res["success"] is True
    assert res["total"] == 1
    assert res["items"][0]["targetId"] == "cli_tiger"
    assert res["retentionDays"] == 30


@pytest.mark.asyncio
async def test_agency_client_restore_validates_and_forwards_restore_payload() -> None:
    missing = await agency_client_restore(AgencyClientRestoreInput(company_id="comp_h2m"))
    assert missing["success"] is False
    assert missing["error"] == "CLIENT_IDENTIFIER_REQUIRED"

    fake_client = SimpleNamespace(
        _request=AsyncMock(
            return_value={
                "success": True,
                "data": {
                    "archiveEntryId": "arc_1",
                    "clientId": "cli_tiger",
                    "name": "سنتر النمر",
                    "partnershipId": "part_active_1",
                    "paymentsCount": 2,
                    "paymentsTotal": 4000,
                },
            }
        )
    )
    with (
        patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client),
        patch("src.tools.definitions.agency.asking_user", return_value=("usr_owner_1", "OWNER")),
    ):
        res = await agency_client_restore(
            AgencyClientRestoreInput(
                company_id="comp_h2m",
                client_id="cli_tiger",
                client_name="سنتر النمر",
            )
        )

    assert res["success"] is True
    call_args = fake_client._request.await_args
    assert call_args.args == ("POST", "/api/v1/agency/clients/restore")
    assert call_args.kwargs["headers"] == {
        "x-company-id": "comp_h2m",
        "x-asking-user-id": "usr_owner_1",
    }
    assert call_args.kwargs["json_body"] == {
        "clientId": "cli_tiger",
        "clientName": "سنتر النمر",
    }
