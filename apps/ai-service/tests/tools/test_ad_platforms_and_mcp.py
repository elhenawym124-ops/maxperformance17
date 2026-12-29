"""Unit tests for Phase 4 multi-platform ads tools, smart MCP approval policy, registry classification, and agent MCP auto-exposure."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.agents.base import BaseAgent, BaseAgentConfig
from src.pipeline.approval_policy import is_read_action, is_read_only_mcp_tool_name
from src.tools.definitions.ad_platforms import (
    AdsCrossPlatformSummaryInput,
    GoogleAdsReportInput,
    MetaAdsMcpCallInput,
    TikTokAdsMcpExecuteInput,
    ads_cross_platform_summary,
    google_ads_report,
    meta_ads_mcp_call,
    tiktok_ads_mcp_execute,
)
from src.tools.registry import unclassified_mutating_tools


def test_smart_mcp_and_browser_approval_policy_is_fail_closed():
    # Browser scroll/wait = read; click/type/close_profile = write (needs approval)
    assert is_read_action("desktop_browser_act", {"action": "scroll"}) is True
    assert is_read_action("desktop_browser_act", {"action": "wait"}) is True
    assert is_read_action("desktop_browser_act", {"action": "click"}) is False
    assert is_read_action("desktop_browser_act", {"action": "type"}) is False
    assert is_read_action("desktop_browser_act", {"action": "close_profile"}) is False

    # MCP delegated calls: tools/list and read-only tool names pass; mutations & ambiguous names stay gated
    assert is_read_action("meta_ads_mcp_call", {"method": "tools/list"}) is True
    assert is_read_action("meta_ads_mcp_call", {"method": "tools/call", "tool_name": "get_ad_accounts"}) is True
    assert is_read_action("meta_ads_mcp_call", {"method": "tools/call", "tool_name": "update_campaign_budget"}) is False
    assert is_read_action("tiktok_ads_mcp_execute", {"tool_name": "report_integrated_get"}) is True
    assert is_read_action("tiktok_ads_mcp_execute", {"tool_name": "campaign_create"}) is False
    assert is_read_action("desktop_local_mcp_call", {"tool_name": "browser_snapshot"}) is True
    assert is_read_action("desktop_local_mcp_call", {"tool_name": "browser_click"}) is False
    assert is_read_action("remote_mcp_call_tool", {"tool_name": "mystery_tool"}) is False
    assert is_read_only_mcp_tool_name("list_campaigns") is True
    assert is_read_only_mcp_tool_name("delete_campaign") is False


def test_every_mutating_tool_is_explicitly_classified():
    assert unclassified_mutating_tools() == []


def test_agent_manifest_mcp_servers_auto_expose_mcp_tools():
    fake_registry = type(
        "FakeReg",
        (),
        {
            "get_all_tools": lambda self: [
                {
                    "name": "mcp_meta_get_insights",
                    "description": "Read insights",
                    "input_schema": {"type": "object"},
                    "server_name": "meta",
                },
                {
                    "name": "mcp_other_secret",
                    "description": "Other server",
                    "input_schema": {"type": "object"},
                    "server_name": "other",
                },
            ]
        },
    )()

    with (
        patch("src.agents.base.get_mcp_registry", return_value=fake_registry),
        patch("src.tools.registry.get_mcp_registry", return_value=fake_registry),
    ):
        agent = BaseAgent(
            BaseAgentConfig(
                id="ag_mb",
                name="Media Buyer",
                role="MEDIA_BUYER",
                company_id="comp_1",
                allowed_tools=["product_search"],
                config={"mcp_servers": ["meta"]},
            )
        )
        tool_names = {t.name for t in agent._resolve_tools()}
        assert "mcp_meta_get_insights" in tool_names
        assert "mcp_other_secret" not in tool_names


@pytest.mark.asyncio
async def test_multi_platform_ads_tools_and_cross_platform_summary():
    mock_client = AsyncMock()
    mock_client._request = AsyncMock(return_value={"success": True, "data": {"ok": True}})
    meta_mock = AsyncMock(return_value={"success": True, "totals": {"spend": 150.0}, "rows": []})

    with (
        patch("src.tools.definitions.ad_platforms.get_backend_client", return_value=mock_client),
        patch("src.tools.definitions.facebook_ads.facebook_ad_daily_insights", meta_mock),
    ):
        tt = await tiktok_ads_mcp_execute(
            TikTokAdsMcpExecuteInput(company_id="comp_1", tool_name="campaign_get", params={"page_size": 10})
        )
        assert tt["success"] is True
        assert tt["untrusted"] is True

        ga = await google_ads_report(
            GoogleAdsReportInput(company_id="comp_1", date_from="2026-12-01", date_to="2026-12-20")
        )
        assert ga["success"] is True

        meta = await meta_ads_mcp_call(
            MetaAdsMcpCallInput(company_id="comp_1", method="tools/call", tool_name="get_campaigns")
        )
        assert meta["success"] is True
        assert meta["untrusted"] is True

        summary = await ads_cross_platform_summary(
            AdsCrossPlatformSummaryInput(company_id="comp_1", date_from="2026-12-01", date_to="2026-12-20")
        )
        assert summary["success"] is True
        assert "meta" in summary and "tiktok" in summary and "google" in summary
        assert summary["meta"]["totals"]["spend"] == 150.0
        called_input = meta_mock.await_args.args[0]
        assert called_input.date_from == "2026-12-01"
        assert called_input.date_to == "2026-12-20"
