from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.tools.definitions.facebook_ads import (
    AgencyExecuteClientAdActionInput,
    AgencyExecutePendingActionsInput,
    AgencyGetPendingActionsInput,
    agency_execute_client_ad_action,
    agency_execute_pending_actions,
    agency_get_pending_actions,
)
from src.tools.registry import _ALL_DOMAIN_TOOLS, READ_TOOL_NAMES, WRITE_TOOL_NAMES
from src.workers.agent_worker import handle_scheduled_agent_task


def test_agency_and_sweeper_tools_registered_with_correct_permissions():
    names = {t.name for t in _ALL_DOMAIN_TOOLS}
    for read_tool in (
        "unanswered_conversations_check",
        "agency_portfolio_ads_digest",
        "agency_get_pending_actions",
    ):
        assert read_tool in names
        assert read_tool in READ_TOOL_NAMES

    for write_tool in (
        "agency_execute_client_ad_action",
        "agency_execute_pending_actions",
    ):
        assert write_tool in names
        assert write_tool in WRITE_TOOL_NAMES


@pytest.mark.asyncio
async def test_agency_execute_client_ad_action_uses_json_body_kwarg():
    mock_client = MagicMock()
    mock_client._request = AsyncMock(return_value={"success": True, "data": {"ok": True}})

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = await agency_execute_client_ad_action(
            AgencyExecuteClientAdActionInput(
                company_id="comp_agency",
                client_id="cli_1",
                action_type="PAUSE",
                campaign_id="camp_123",
            )
        )

    assert res["success"] is True
    mock_client._request.assert_awaited_once()
    args, kwargs = mock_client._request.call_args
    assert args == ("POST", "/api/v1/agency/copilot/execute")
    assert "json_body" in kwargs
    assert "json_data" not in kwargs
    assert kwargs["json_body"]["clientId"] == "cli_1"
    assert kwargs["json_body"]["campaignId"] == "camp_123"


@pytest.mark.asyncio
async def test_agency_pending_actions_tools_call_expected_endpoints():
    mock_client = MagicMock()
    mock_client._request = AsyncMock(return_value={"success": True, "data": {"actions": []}})

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        r1 = await agency_get_pending_actions(AgencyGetPendingActionsInput(company_id="comp_agency"))
        r2 = await agency_execute_pending_actions(
            AgencyExecutePendingActionsInput(
                company_id="comp_agency",
                indices=[1, 2],
                confirmed_by_admin=True,
            )
        )

    assert r1["success"] is True
    assert r2["success"] is True
    first_call, second_call = mock_client._request.await_args_list
    assert first_call.args == ("GET", "/api/v1/agency/copilot/pending")
    assert second_call.args == ("POST", "/api/v1/agency/copilot/execute-pending")
    assert second_call.kwargs["json_body"]["indices"] == [1, 2]
    assert second_call.kwargs["json_body"]["confirmedByAdmin"] is True


@pytest.mark.asyncio
async def test_scheduled_worker_executes_agency_digest_and_overdue_sweeper():
    mock_client = MagicMock()
    mock_client._request = AsyncMock(return_value={"success": True, "data": {"delivered": 1}})

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        await handle_scheduled_agent_task(
            {
                "id": "job_1",
                "payload": {
                    "company_id": "comp_agency",
                    "type": "AGENCY_PORTFOLIO_ADS_DIGEST",
                    "context": {"days": 7},
                },
            }
        )
        await handle_scheduled_agent_task(
            {
                "id": "job_2",
                "payload": {
                    "company_id": "comp_swan",
                    "type": "OVERDUE_UNANSWERED_CHATS",
                    "context": {"executionMode": "APPROVAL", "minutesThreshold": 30},
                },
            }
        )

    assert mock_client._request.await_count == 2
    c1, c2 = mock_client._request.await_args_list
    assert c1.args == ("POST", "/api/v1/agency/copilot/digest-deliver")
    assert c1.kwargs["json_body"] == {"companyId": "comp_agency", "days": 7}

    assert c2.args == ("POST", "/api/v1/whatsapp/automation/overdue/sweep-run")
    assert c2.kwargs["json_body"] == {
        "companyId": "comp_swan",
        "recipeKey": "OVERDUE_UNANSWERED_CHATS",
        "executionMode": "APPROVAL",
        "minutesThreshold": 30,
    }
