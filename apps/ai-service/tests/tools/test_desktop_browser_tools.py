"""Unit tests for Phase 2 desktop browser & local MCP AI tools."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.tools.definitions.desktop_browser import (
    DesktopBridgeStatusInput,
    DesktopBrowserActInput,
    DesktopBrowserOpenInput,
    DesktopBrowserSnapshotInput,
    DesktopLocalMcpCallInput,
    DesktopLocalMcpListInput,
    desktop_bridge_status,
    desktop_browser_act,
    desktop_browser_open,
    desktop_browser_snapshot,
    desktop_local_mcp_call,
    desktop_local_mcp_list,
)


@pytest.mark.asyncio
async def test_desktop_bridge_status_and_browser_open_scope_company_id():
    mock_client = AsyncMock()
    mock_client._request = AsyncMock(
        side_effect=[
            {"success": True, "online": True, "count": 1, "bridges": [{"deviceId": "dev_1"}]},
            {"success": True, "ok": True, "data": {"profileId": "cli_swan", "url": "https://adsmanager.facebook.com", "title": "Meta Ads"}},
            {"success": True, "ok": True, "data": {"profileId": "cli_swan", "text": "Campaigns", "elements": []}},
        ]
    )

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        st = await desktop_bridge_status(DesktopBridgeStatusInput(company_id="comp_1"))
        assert st["online"] is True

        opened = await desktop_browser_open(
            DesktopBrowserOpenInput(company_id="comp_1", profile_id="cli_swan", url="https://adsmanager.facebook.com")
        )
        assert opened["success"] is True
        assert opened["untrusted"] is True

        snap = await desktop_browser_snapshot(DesktopBrowserSnapshotInput(company_id="comp_1", profile_id="cli_swan"))
        assert snap["untrusted"] is True
        assert "security_note" in snap

    assert mock_client._request.await_count == 3
    open_call = mock_client._request.await_args_list[1]
    assert open_call.args[1] == "/api/v1/agent/desktop/commands"
    assert open_call.kwargs["headers"] == {"x-company-id": "comp_1"}
    assert open_call.kwargs["max_attempts"] == 1
    assert open_call.kwargs["json_body"]["kind"] == "browser"
    assert open_call.kwargs["json_body"]["action"] == "open"
    assert open_call.kwargs["json_body"]["payload"]["profileId"] == "cli_swan"


@pytest.mark.asyncio
async def test_desktop_browser_act_and_local_mcp_tools():
    mock_client = AsyncMock()
    mock_client._request = AsyncMock(
        side_effect=[
            {"success": True, "ok": True, "data": {"clicked": True}},
            {"success": True, "ok": True, "data": {"servers": [{"serverName": "pw", "tools": [{"name": "browser_snapshot"}]}]}},
            {"success": True, "ok": True, "data": {"output": "{\"ok\":true}"}},
        ]
    )

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        act_res = await desktop_browser_act(
            DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="click", text="نشر")
        )
        assert act_res["ok"] is True

        listed = await desktop_local_mcp_list(DesktopLocalMcpListInput(company_id="comp_1"))
        assert listed["ok"] is True

        called = await desktop_local_mcp_call(
            DesktopLocalMcpCallInput(
                company_id="comp_1",
                server_name="pw",
                tool_name="browser_snapshot",
                arguments={"full": True},
            )
        )
        assert called["ok"] is True
        assert called["untrusted"] is True


@pytest.mark.asyncio
async def test_desktop_browser_act_batch_serializes_multi_step_form_sequence():
    mock_client = AsyncMock()
    mock_client._request = AsyncMock(
        return_value={"success": True, "ok": True, "data": {"completedSteps": 3, "totalSteps": 3}}
    )

    from src.tools.definitions.desktop_browser import DesktopBrowserBatchStep

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        res = await desktop_browser_act(
            DesktopBrowserActInput(
                company_id="comp_1",
                user_id="user_owner",
                profile_id="swan",
                action="batch",
                steps=[
                    DesktopBrowserBatchStep(action="type", selector="#email", text="owner@swan.eg"),
                    DesktopBrowserBatchStep(action="type", selector="#password", text="secret", clear=True),
                    DesktopBrowserBatchStep(action="click", selector="button[type=submit]"),
                ],
                final_snapshot=True,
            )
        )

    assert res["ok"] is True
    assert res["untrusted"] is True
    call = mock_client._request.await_args
    body = call.kwargs["json_body"]
    assert body["kind"] == "browser"
    assert body["action"] == "batch"
    assert body["payload"]["profileId"] == "swan"
    assert body["payload"]["finalSnapshot"] is True
    assert body["payload"]["steps"] == [
        {"action": "type", "selector": "#email", "text": "owner@swan.eg", "clear": True, "pressEnter": False},
        {"action": "type", "selector": "#password", "text": "secret", "clear": True, "pressEnter": False},
        {"action": "click", "selector": "button[type=submit]"},
    ]


@pytest.mark.asyncio
async def test_desktop_browser_act_batch_rejects_empty_steps():
    res = await desktop_browser_act(
        DesktopBrowserActInput(company_id="comp_1", action="batch", steps=[])
    )
    assert res["success"] is False
    assert "steps" in res["error"]


@pytest.mark.asyncio
async def test_desktop_commands_name_whoever_is_asking():
    mock_client = AsyncMock()
    mock_client._request = AsyncMock(return_value={"success": True, "ok": True, "data": {}})

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        await desktop_browser_open(
            DesktopBrowserOpenInput(company_id="comp_1", user_id="user_staff", url="https://example.com")
        )
        await desktop_local_mcp_call(
            DesktopLocalMcpCallInput(company_id="comp_1", user_id="user_staff", server_name="pw", tool_name="read")
        )
        await desktop_bridge_status(DesktopBridgeStatusInput(company_id="comp_1", user_id="user_staff"))
        # A scheduled run has nobody behind it: the backend decides, it is never guessed here.
        for nobody in (None, "", "anonymous", "sandbox-user", "merchant_admin"):
            await desktop_browser_snapshot(DesktopBrowserSnapshotInput(company_id="comp_1", user_id=nobody))
        await desktop_bridge_status(DesktopBridgeStatusInput(company_id="comp_1"))

    calls = mock_client._request.await_args_list
    assert calls[0].kwargs["json_body"]["userId"] == "user_staff"
    assert calls[1].kwargs["json_body"]["userId"] == "user_staff"
    assert calls[2].kwargs["params"] == {"companyId": "comp_1", "userId": "user_staff"}
    for call in calls[3:8]:
        assert "userId" not in call.kwargs["json_body"]
    assert calls[8].kwargs["params"] == {"companyId": "comp_1"}


@pytest.mark.asyncio
async def test_desktop_commands_say_which_agent_is_asking():
    mock_client = AsyncMock()
    mock_client._request = AsyncMock(return_value={"success": True, "ok": True, "data": {}})

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        await desktop_browser_open(
            DesktopBrowserOpenInput(company_id="comp_1", agent_name="  ياسمين  ", url="https://example.com")
        )
        await desktop_local_mcp_call(
            DesktopLocalMcpCallInput(company_id="comp_1", agent_name="ن" * 200, server_name="pw", tool_name="read")
        )
        for unnamed in (None, "", "   "):
            await desktop_browser_snapshot(DesktopBrowserSnapshotInput(company_id="comp_1", agent_name=unnamed))

    calls = mock_client._request.await_args_list
    assert calls[0].kwargs["json_body"]["agentName"] == "ياسمين"
    assert calls[1].kwargs["json_body"]["agentName"] == "ن" * 80
    for call in calls[2:]:
        assert "agentName" not in call.kwargs["json_body"]


@pytest.mark.asyncio
async def test_desktop_browser_act_supports_navigation_tabs_keyboard_hover_table_upload_and_profiles():
    from src.pipeline.approval_policy import is_read_action

    mock_client = AsyncMock()
    mock_client._request = AsyncMock(return_value={"success": True, "ok": True, "data": {"ok": True}})

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        await desktop_browser_act(
            DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="goto", url="https://adsmanager.facebook.com")
        )
        await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="back"))
        await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="extract_table", max_rows=50))
        await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="hover", ref="@e3"))
        await desktop_browser_act(
            DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="press", key="a", modifiers=["ctrl"])
        )
        await desktop_browser_act(
            DesktopBrowserActInput(
                company_id="comp_1",
                profile_id="cli_1",
                action="upload_file",
                selector="input[type=file]",
                file_path="creative.png",
            )
        )
        await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="list_tabs"))
        await desktop_browser_act(
            DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="focus_tab", tab_id="tab-2")
        )
        await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="list_profiles"))
        await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="clear_profile_data"))
        await desktop_browser_act(
            DesktopBrowserActInput(company_id="comp_1", profile_id="cli_1", action="otp_prompt", label="2FA Code")
        )

    calls = mock_client._request.await_args_list
    actions_sent = [(c.kwargs["json_body"]["action"], c.kwargs["json_body"]["payload"]) for c in calls]
    assert actions_sent[0][0] == "goto" and actions_sent[0][1]["url"] == "https://adsmanager.facebook.com"
    assert actions_sent[1][0] == "back"
    assert actions_sent[2][0] == "extract_table" and actions_sent[2][1]["maxRows"] == 50
    assert actions_sent[3][0] == "hover" and actions_sent[3][1]["ref"] == "@e3"
    assert actions_sent[4][0] == "press" and actions_sent[4][1]["key"] == "a" and actions_sent[4][1]["modifiers"] == ["ctrl"]
    assert actions_sent[5][0] == "upload_file" and actions_sent[5][1]["filePath"] == "creative.png"
    assert actions_sent[6][0] == "list_tabs"
    assert actions_sent[7][0] == "focus_tab" and actions_sent[7][1]["tabId"] == "tab-2"
    assert actions_sent[8][0] == "list_profiles"
    assert actions_sent[9][0] == "clear_profile_data"
    assert actions_sent[10][0] == "otp_prompt" and actions_sent[10][1]["label"] == "2FA Code"

    for read_act in ("scroll", "wait", "goto", "back", "forward", "reload", "extract_table", "list_tabs", "focus_tab", "list_profiles"):
        assert is_read_action("desktop_browser_act", {"action": read_act}) is True
    for mutating_act in ("click", "type", "select", "press", "hover", "upload_file", "batch", "clear_profile_data", "close_tab", "close_profile", "otp_prompt"):
        assert is_read_action("desktop_browser_act", {"action": mutating_act}) is False


@pytest.mark.asyncio
async def test_desktop_browser_act_validates_required_fields():
    assert (await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", action="goto"))).get("success") is False
    assert (await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", action="press"))).get("success") is False
    assert (await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", action="select"))).get("success") is False
    assert (await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", action="upload_file"))).get("success") is False
    assert (await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", action="focus_tab"))).get("success") is False
    assert (await desktop_browser_act(DesktopBrowserActInput(company_id="comp_1", action="close_tab"))).get("success") is False
