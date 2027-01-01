"""facebook_page_read_link and the hint web_fetch gives for a Facebook link."""

from __future__ import annotations

import asyncio
import json
import types
from unittest.mock import AsyncMock, patch

from src.tools.definitions.facebook_page_link import (
    FacebookPageReadLinkInput,
    facebook_page_read_link,
)
from src.tools.definitions.web import WebFetchInput, web_fetch
from src.tools.role_config import load_role_tools


def _run(coro):
    return asyncio.run(coro)


def test_connected_page_reaches_the_agent_in_chat():
    """Through the path a chat takes: it builds the input from the model's arguments and adds the company itself."""
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _execute_one_tool
    from src.tools.registry import get_skill_registry

    data = {"status": "CONNECTED", "page": {"id": "1300000000000001"}, "posts": []}
    client = types.SimpleNamespace(_request=AsyncMock(return_value={"success": True, "data": data}))
    url = "https://web.facebook.com/profile.php?id=61500000000001"
    agent = types.SimpleNamespace(
        id="a", name="n", role="MEDIA_BUYER", template_slug="facebook-media-buyer-agent", config={},
        allowed_tools=["facebook_page_read_link"], allowed_skills=[], guardrails=None, budget=None,
    )
    ctx = PipelineContext(message="x", thread_id="t", company_id="comp_1", customer_id="u", agent=agent, channel="dashboard")
    call = {"function": {"name": "facebook_page_read_link", "arguments": json.dumps({"url": url})}}
    with patch("src.tools.definitions.facebook_page_link.get_backend_client", return_value=client):
        result = _run(_execute_one_tool(ctx, get_skill_registry(), call))
    assert result["result"] == {"success": True, **data}
    client._request.assert_awaited_once_with(
        "GET", "/api/v1/facebook-ads/pages/by-link", params={"url": url, "companyId": "comp_1"}
    )


def test_unknown_keeps_message():
    data = {
        "status": "UNKNOWN",
        "reason": "NOT_FOUND",
        "message": "تعذر التعرف على الصفحة من الرابط",
        "page": None,
        "posts": None,
    }
    mock_client = types.SimpleNamespace(
        _request=AsyncMock(return_value={"success": True, "data": data})
    )
    with patch(
        "src.tools.definitions.facebook_page_link.get_backend_client",
        return_value=mock_client,
    ):
        res = _run(
            facebook_page_read_link(
                FacebookPageReadLinkInput(
                    url="https://www.facebook.com/some-page", company_id="comp_1"
                )
            )
        )
    assert res["success"] is True
    assert res["status"] == "UNKNOWN"
    assert res["message"] == "تعذر التعرف على الصفحة من الرابط"


def test_backend_error_gives_success_false():
    mock_client = types.SimpleNamespace(_request=AsyncMock(side_effect=RuntimeError("timeout")))
    with patch(
        "src.tools.definitions.facebook_page_link.get_backend_client",
        return_value=mock_client,
    ):
        res = _run(
            facebook_page_read_link(
                FacebookPageReadLinkInput(
                    url="https://www.facebook.com/some-page", company_id="comp_1"
                )
            )
        )
    assert res["success"] is False
    assert "timeout" in res["error"]
    assert "تعذر" in res["message"]


def test_missing_company_id():
    res = _run(
        facebook_page_read_link(
            FacebookPageReadLinkInput(url="https://www.facebook.com/some-page", company_id="")
        )
    )
    assert res["success"] is False
    assert "company_id" in res["error"]


def test_role_tools_give_it_to_staff_roles_only():
    roles = load_role_tools()
    allowed = {
        "EXECUTIVE_ASSISTANT",
        "MARKETING",
        "MEDIA_BUYER",
        "CEO",
        "STORE_MANAGER",
        "CONTENT_ANALYST",
        "SUPER_ORCHESTRATOR",
        "AGENCY_MANAGER",
    }
    holding = {role for role, tools in roles.items() if "facebook_page_read_link" in tools}
    assert holding == allowed
    for role in allowed:
        assert roles[role].count("facebook_page_read_link") == 1
    assert "facebook_page_read_link" not in roles["SUPPORT"]
    assert "facebook_page_read_link" not in roles["SALES"]


def test_web_fetch_facebook_failure_carries_hint():
    mock_fetch = AsyncMock(
        return_value={"success": False, "error": "BLOCKED", "message": "blocked"}
    )
    with patch("src.tools.definitions.web.fetch_page", mock_fetch):
        res = _run(
            web_fetch(
                WebFetchInput(url="https://web.facebook.com/profile.php?id=61500000000001")
            )
        )
    assert res["success"] is False
    assert "hint" in res
    assert "facebook_page_read_link" in res["hint"]
    assert "profile.php?id=" in res["hint"]


def test_web_fetch_non_facebook_failure_has_no_hint():
    mock_fetch = AsyncMock(
        return_value={"success": False, "error": "BLOCKED", "message": "blocked"}
    )
    with patch("src.tools.definitions.web.fetch_page", mock_fetch):
        res = _run(web_fetch(WebFetchInput(url="https://example.com/page")))
    assert res["success"] is False
    assert "hint" not in res
