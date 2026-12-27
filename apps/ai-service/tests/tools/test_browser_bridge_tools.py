"""Browser extension bridge tools: owner binding and role exposure."""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from src.tools.definitions import browser_bridge
from src.tools.definitions.browser_bridge import (
    BrowserListNodesInput,
    BrowserReadPageInput,
    __all_tools__,
    browser_list_nodes,
    browser_read_page,
)

ROLE_TOOLS = Path(__file__).resolve().parents[2] / "src" / "tools" / "role_tools.yaml"


class _NoNetwork:
    def __init__(self, *args, **kwargs):
        raise AssertionError("the backend must not be called without an acting user")


@pytest.mark.asyncio
async def test_tools_refuse_without_an_acting_user(monkeypatch):
    monkeypatch.setattr(browser_bridge.httpx, "AsyncClient", _NoNetwork)

    listed = await browser_list_nodes(BrowserListNodesInput(company_id="comp-a"))
    assert listed["ok"] is False

    read = await browser_read_page(BrowserReadPageInput(company_id="comp-a", node_id="node_1"))
    assert read["ok"] is False


@pytest.mark.asyncio
async def test_command_carries_the_acting_user_and_wraps_page_text(monkeypatch):
    sent = {}

    class _Resp:
        status_code = 200

        def json(self):
            return {"success": True, "commandId": "bcmd_1", "targetUrl": "https://maxp.online/x", "data": {"text": "hello"}}

    class _Client:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, json=None, headers=None):
            sent["url"] = url
            sent["json"] = json
            return _Resp()

    monkeypatch.setattr(browser_bridge.httpx, "AsyncClient", _Client)

    result = await browser_read_page(
        BrowserReadPageInput(company_id="comp-a", user_id="user-a", node_id="node_1")
    )

    assert sent["url"].endswith("/api/v1/internal/browser-bridge/nodes/node_1/command")
    assert sent["json"]["userId"] == "user-a"
    assert sent["json"]["companyId"] == "comp-a"
    assert result["ok"] is True
    assert result["data"]["text"].startswith("<untrusted_external_content")


def test_bridge_routes_never_become_generic_route_tools():
    from src.tools.drift import AUTO_HIDE_PREFIXES

    for path in ("/api/v1/browser-nodes/:id/command", "/api/v1/internal/browser-bridge/nodes"):
        assert any(path.startswith(prefix) for prefix in AUTO_HIDE_PREFIXES)


def test_only_staff_roles_get_browser_tools_and_writes_need_approval():
    roles = yaml.safe_load(ROLE_TOOLS.read_text(encoding="utf-8"))
    roles = roles.get("roles", roles)
    holders = {
        role
        for role, tools in roles.items()
        if isinstance(tools, list) and any(str(t).startswith("browser_") for t in tools)
    }
    assert holders == {"EXECUTIVE_ASSISTANT", "BROWSER_COPILOT"}

    by_name = {tool.name: tool for tool in __all_tools__}
    assert "browser_screenshot" not in by_name
    assert by_name["browser_fill_and_click"].approval_mode == "always_require"
    assert by_name["browser_submit_form"].approval_mode == "always_require"
