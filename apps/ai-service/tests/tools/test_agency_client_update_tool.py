"""Regression tests for esc_a5a230a88235: agency_client_update tool & approval gating."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.pipeline.agency_approval_policy import AGENCY_APPROVAL_ACTIONS, extract_action_amount
from src.tools.definitions.agency import AgencyClientUpdateInput, agency_client_update
from src.tools.registry import (
    WRITE_TOOL_NAMES,
    get_tool,
    get_tool_names_for_role,
    unclassified_mutating_tools,
)
from src.tools.runtime_inventory import merge_role_shipping_tools


def test_agency_client_update_registered_gated_and_exposed_to_agency_manager() -> None:
    assert "agency_client_update" not in set(unclassified_mutating_tools())
    assert "agency_client_update" in WRITE_TOOL_NAMES
    assert "agency_client_update" in AGENCY_APPROVAL_ACTIONS

    tool = get_tool("agency_client_update")
    assert tool is not None
    assert tool.approval_mode == "always_require"

    assert "agency_client_update" in set(get_tool_names_for_role("AGENCY_MANAGER"))
    assert "agency_client_update" in set(merge_role_shipping_tools(["agency_overview"], role="AGENCY_MANAGER"))
    assert extract_action_amount({"monthly_budget": 20000, "pricing_rate": 20}) == 20000.0
    assert extract_action_amount({"base_retainer": 5000}) == 5000.0


@pytest.mark.asyncio
async def test_agency_client_update_validates_and_forwards_partial_put_payload() -> None:
    missing_id = await agency_client_update(
        AgencyClientUpdateInput(company_id="comp_1", client_id="", monthly_budget=10000)
    )
    assert missing_id["success"] is False
    assert missing_id["error"] == "CLIENT_ID_REQUIRED"

    bad_model = await agency_client_update(
        AgencyClientUpdateInput(company_id="comp_1", client_id="cli_1", pricing_model="UNKNOWN")
    )
    assert bad_model["success"] is False
    assert bad_model["error"] == "INVALID_PRICING_MODEL"

    empty_update = await agency_client_update(
        AgencyClientUpdateInput(company_id="comp_1", client_id="cli_1")
    )
    assert empty_update["success"] is False
    assert empty_update["error"] == "NO_UPDATE_FIELDS_PROVIDED"

    fake_client = SimpleNamespace(_request=AsyncMock(return_value={"success": True, "data": {"id": "cli_1"}}))
    with patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client):
        res = await agency_client_update(
            AgencyClientUpdateInput(
                company_id="comp_h2m",
                client_id="cli_tiger",
                pricing_model="percent_spend",
                pricing_rate=20,
                monthly_budget=15000,
                target_roas=3.5,
            )
        )

    assert res["success"] is True
    call_args = fake_client._request.await_args
    assert call_args.args == ("PUT", "/api/v1/agency/clients/cli_tiger")
    assert call_args.kwargs["headers"] == {"x-company-id": "comp_h2m"}
    assert call_args.kwargs["json_body"] == {
        "pricingModel": "PERCENT_SPEND",
        "pricingRate": 20.0,
        "monthlyBudget": 15000.0,
        "targets": {"roas": 3.5},
    }


@pytest.mark.asyncio
async def test_agency_client_update_links_and_unlinks_whatsapp_group() -> None:
    fake_client = SimpleNamespace(_request=AsyncMock(return_value={"success": True, "data": {"id": "cli_amz"}}))
    with patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client):
        res = await agency_client_update(
            AgencyClientUpdateInput(
                company_id="comp_h2m",
                client_id="cli_amz",
                whatsapp_group_id="wa_cmyab5mvh03f2ju4vk7oqsmfv",
                whatsapp_group_name="Amazon Project",
            )
        )

    assert res["success"] is True
    assert fake_client._request.await_args.kwargs["json_body"] == {
        "whatsappGroupId": "wa_cmyab5mvh03f2ju4vk7oqsmfv",
        "whatsappGroupName": "Amazon Project",
    }
