"""Unit tests for 24h Facebook broadcast & Loyalty/Retention composite tools."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.pipeline.approval_policy import is_read_action
from src.tools.definitions.growth_retention import (
    FacebookBroadcast24hManageInput,
    LoyaltyRetentionManageInput,
    facebook_broadcast_24h_manage,
    loyalty_retention_manage,
)
from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool, unclassified_mutating_tools


def test_growth_retention_tools_classified_fail_closed():
    """Both composite tools stay in WRITE_TOOL_NAMES while read actions pass via CONDITIONAL_READ_ACTIONS."""
    assert unclassified_mutating_tools() == []
    for name in ("facebook_broadcast_24h_manage", "loyalty_retention_manage"):
        assert name in WRITE_TOOL_NAMES
        assert name not in DIRECT_WRITE_TOOL_NAMES
        tool = get_tool(name)
        assert tool is not None
        assert tool.approval_mode == "always_require"

    assert is_read_action("facebook_broadcast_24h_manage", {"action": "PREVIEW_ACTIVE_24H"}) is True
    assert is_read_action("facebook_broadcast_24h_manage", {"action": "CREATE_AND_SEND_24H"}) is False
    assert is_read_action("loyalty_retention_manage", {"action": "OVERVIEW"}) is True
    assert is_read_action("loyalty_retention_manage", {"action": "UPDATE_CASHBACK"}) is False


@pytest.mark.asyncio
async def test_facebook_broadcast_24h_rejects_empty_audience():
    fake_client = AsyncMock()
    fake_client._request = AsyncMock(return_value={"data": [{"id": "active-24h", "count": 0}]})
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        res = await facebook_broadcast_24h_manage(
            FacebookBroadcast24hManageInput(
                action="CREATE_AND_SEND_24H",
                message="عرض خاص",
                company_id="comp_1",
            )
        )
    assert res["success"] is False
    assert res["error"] == "EMPTY_AUDIENCE_24H"
    assert fake_client._request.await_count == 1  # never created or sent campaign


@pytest.mark.asyncio
async def test_facebook_broadcast_24h_uses_dynamic_24h_window_and_sends():
    fake_client = AsyncMock()
    fake_client._request = AsyncMock(side_effect=[
        {"data": [{"id": "active-24h", "count": 42}]},
        {"data": {"id": "camp_24h_1"}},
        {"success": True, "campaignId": "camp_24h_1", "status": "sending"},
    ])
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        res = await facebook_broadcast_24h_manage(
            FacebookBroadcast24hManageInput(
                action="CREATE_AND_SEND_24H",
                campaign_name="Swan 24h Drop",
                message="خصم ١٥٪ لمدة 24 ساعة",
                company_id="comp_swan",
            )
        )
    assert res["success"] is True
    assert res["campaignId"] == "camp_24h_1"
    assert res["active24hCount"] == 42

    create_call = fake_client._request.await_args_list[1]
    body = create_call.kwargs["json_body"]
    assert body["channel"] == "facebook"
    assert body["audienceMode"] == "dynamic"
    assert body["targetAudience"] == "all"
    assert body["audienceCriteria"] == {"type": "active", "hours": 24}


@pytest.mark.asyncio
async def test_loyalty_update_cashback_hard_cap_and_bridge_auth():
    fake_client = AsyncMock()
    fake_client.request_capability = AsyncMock(return_value={"success": True})
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        blocked = await loyalty_retention_manage(
            LoyaltyRetentionManageInput(
                action="UPDATE_CASHBACK",
                cashback_percent=80,
                company_id="comp_1",
            )
        )
        assert blocked["success"] is False
        assert blocked["error"] == "POLICY_VIOLATION_CASHBACK_RANGE"
        fake_client.request_capability.assert_not_awaited()

        ok = await loyalty_retention_manage(
            LoyaltyRetentionManageInput(
                action="UPDATE_CASHBACK",
                cashback_percent=5,
                company_id="comp_1",
            )
        )
        assert ok["success"] is True
        fake_client.request_capability.assert_awaited_once()
