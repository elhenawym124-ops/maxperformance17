from __future__ import annotations

from types import SimpleNamespace

import pytest

import src.tools.registry  # noqa: F401 - registers domain tools in the skill registry
from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import (
    _build_skill_tool_dicts,
    _execute_one_tool,
    _filter_skills_for_agent,
)
from src.skills.registry import get_skill_registry


def _agent(allowed_tools):
    return SimpleNamespace(
        id="agent_yasmin",
        name="ياسمين",
        role="SUPPORT",
        allowed_tools=list(allowed_tools),
        allowed_skills=[],
        forbidden_tools=[],
    )


def _ctx(channel, mem_ctx, *, is_customer_channel=False, agent=None):
    return PipelineContext(
        message="طلب العميل متأخر، افتحوا استفسار",
        thread_id="thread_preview_1",
        company_id="comp_qa",
        customer_id="preview_user_1",
        agent=agent,
        channel=channel,
        is_customer_channel=is_customer_channel,
        external_memory_context=mem_ctx or {},
    )


TOOL_NAMES = [
    "shipping_ticket_list",
    "shipping_ticket_get",
    "shipping_customer_answer",
    "shipping_ticket_create",
    "shipping_ticket_reply",
    "shipping_thread_reply",
]


@pytest.mark.asyncio
@pytest.mark.parametrize("channel", ["store_chat", "dashboard"])
async def test_customer_preview_hides_and_blocks_write_tools(monkeypatch, channel):
    """Swan regression: customer_preview must never execute real carrier writes."""
    registry = get_skill_registry()
    agent = _agent(TOOL_NAMES)
    ctx = _ctx(channel, {"chatMode": "customer_preview"}, agent=agent)

    offered = _filter_skills_for_agent(ctx, registry)
    offered_names = {t.name for t in offered}
    assert "shipping_ticket_create" not in offered_names
    assert "shipping_ticket_reply" not in offered_names
    assert "shipping_thread_reply" not in offered_names
    assert {"shipping_ticket_list", "shipping_ticket_get", "shipping_customer_answer"} <= offered_names

    tool_dicts = _build_skill_tool_dicts(offered, ctx)
    exposed = {((t.get("function") or {}).get("name") or t.get("name")) for t in tool_dicts}
    assert not ({"shipping_ticket_create", "shipping_ticket_reply", "shipping_thread_reply"} & exposed)

    def _boom():
        raise AssertionError("backend must not be called for write tools in customer_preview")

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", _boom)

    calls = [
        ("shipping_ticket_create", '{"content":"استفسار تجريبي","code":"39351598","priority":"high"}'),
        ("shipping_ticket_reply", '{"ticket_id":"3188810","message":"رد تجريبي"}'),
        ("shipping_thread_reply", '{"thread_id":"cmxkmy3nu0002ju4pbawvn7rq","message":"رد تجريبي"}'),
    ]
    for name, arguments in calls:
        res = await _execute_one_tool(
            ctx,
            registry,
            {"function": {"name": name, "arguments": arguments}},
        )
        assert res["status"] == "forbidden", name
        assert res["result"] == {"success": False, "error": "CUSTOMER_PREVIEW_READ_ONLY"}, name


@pytest.mark.asyncio
async def test_manager_and_live_customer_channel_keep_direct_write_tools():
    """Guard is preview-only: manager ops and real customer chats keep their tools."""
    registry = get_skill_registry()
    agent = _agent(TOOL_NAMES)
    for channel, mem_ctx, is_customer_channel in (
        ("dashboard", {"chatMode": "manager"}, False),
        ("dashboard", {}, False),
        ("whatsapp", None, True),
    ):
        ctx = _ctx(
            channel,
            mem_ctx,
            is_customer_channel=is_customer_channel,
            agent=agent,
        )
        offered_names = {t.name for t in _filter_skills_for_agent(ctx, registry)}
        assert "shipping_ticket_create" in offered_names
        assert "shipping_ticket_reply" in offered_names
