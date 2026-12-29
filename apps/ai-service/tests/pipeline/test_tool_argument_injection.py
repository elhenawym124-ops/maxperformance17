"""Narrow tool-argument injection in ``_execute_one_tool``.

The model cannot know the conversation's customer record or phone number, so
``schedule_followup`` gets them injected from verified context. Every other tool
must keep receiving exactly what the model sent (plus the existing generic
company_id / conversation_id / user_id injections).
"""

from __future__ import annotations

import json
from typing import Any

import pytest
from pydantic import BaseModel

from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _execute_one_tool


class _CapturingInput(BaseModel):
    company_id: str | None = None
    conversation_id: str | None = None
    user_id: str | None = None
    customer_id: str | None = None
    phone: str | None = None
    agent_id: str | None = None
    agent_slug: str | None = None
    agent_name: str | None = None
    message: str | None = None
    delay_minutes: int | None = None


class _FakeAgent:
    def __init__(
        self, id: str = "agent-9", template_slug: str = "whatsapp-support-agent", name: str = "Fake Agent",
    ) -> None:
        self.id = id
        self.template_slug = template_slug
        self.name = name


class _StubRegistry:
    def __init__(self, tool: Any) -> None:
        self._tool = tool

    def resolve(self, name: str) -> Any:
        return self._tool if name == self._tool.name else None


def _capturing_tool(name: str, captured: dict[str, Any]) -> Any:
    class _Tool:
        pass

    tool = _Tool()
    tool.name = name
    tool.approval_mode = "never_require"
    tool.input_model = _CapturingInput

    async def _func(validated: _CapturingInput) -> dict[str, Any]:
        captured.update(validated.model_dump())
        return {"ok": True}

    tool.func = _func
    return tool


def _ctx(**overrides: Any) -> PipelineContext:
    data: dict[str, Any] = {
        "message": "ابعتلي بكرة",
        "thread_id": "thread-1",
        "company_id": "comp-1",
        "customer_id": "cust-1",
        "channel": "whatsapp",
    }
    data.update(overrides)
    return PipelineContext(**data)


def _tool_call(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    return {"function": {"name": name, "arguments": json.dumps(arguments)}}


async def _run(ctx: PipelineContext, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    captured: dict[str, Any] = {}
    tool = _capturing_tool(tool_name, captured)
    result = await _execute_one_tool(ctx, _StubRegistry(tool), _tool_call(tool_name, arguments))
    assert result["status"] == "success"
    return captured


@pytest.mark.asyncio
async def test_schedule_followup_injects_customer_id_and_session_phone():
    captured = await _run(
        _ctx(customer_id="cust-42", session_state={"phone": "+20 101 234 5678"}),
        "schedule_followup",
        {"message": "هنتابع مع حضرتك", "delay_minutes": 30},
    )

    assert captured["company_id"] == "comp-1"
    assert captured["customer_id"] == "cust-42"
    assert captured["phone"] == "201012345678"


@pytest.mark.asyncio
async def test_schedule_followup_extracts_phone_from_remote_jid():
    captured = await _run(
        _ctx(session_state={"remote_jid": "201012345678@s.whatsapp.net"}),
        "schedule_followup",
        {"message": "هنتابع مع حضرتك", "delay_minutes": 30},
    )

    assert captured["phone"] == "201012345678"


@pytest.mark.asyncio
async def test_schedule_followup_falls_back_across_session_phone_keys():
    captured = await _run(
        _ctx(session_state={"phone": "", "customer_phone": "01012345678"}),
        "schedule_followup",
        {"message": "هنتابع مع حضرتك", "delay_minutes": 30},
    )

    assert captured["phone"] == "01012345678"


@pytest.mark.asyncio
async def test_schedule_followup_ignores_implausible_session_phone():
    captured = await _run(
        _ctx(session_state={"phone": "123"}),
        "schedule_followup",
        {"message": "هنتابع مع حضرتك", "delay_minutes": 30},
    )

    assert captured["phone"] is None


@pytest.mark.asyncio
async def test_schedule_followup_keeps_explicit_arguments():
    captured = await _run(
        _ctx(customer_id="cust-42", session_state={"phone": "201012345678"}),
        "schedule_followup",
        {
            "message": "هنتابع مع حضرتك",
            "delay_minutes": 30,
            "customer_id": "cust-explicit",
            "phone": "01099998888",
        },
    )

    assert captured["customer_id"] == "cust-explicit"
    assert captured["phone"] == "01099998888"


@pytest.mark.asyncio
async def test_sentinel_customer_ids_are_not_injected():
    captured = await _run(
        _ctx(customer_id="anonymous"),
        "schedule_followup",
        {"message": "هنتابع مع حضرتك", "delay_minutes": 30},
    )

    assert captured["customer_id"] is None


@pytest.mark.asyncio
async def test_customer_id_does_not_leak_into_other_tools():
    captured = await _run(
        _ctx(customer_id="cust-42", session_state={"phone": "201012345678"}),
        "order_lookup",
        {"order_number": "ORD-1"},
    )

    # The generic user_id injection still happens (pre-existing behaviour)…
    assert captured["user_id"] == "cust-42"
    # …but customer_id / phone stay schedule_followup-only.
    assert captured["customer_id"] is None
    assert captured["phone"] is None


@pytest.mark.asyncio
async def test_schedule_followup_injects_agent_attribution():
    captured = await _run(
        _ctx(agent=_FakeAgent(id="agent-9", template_slug="whatsapp-support-agent")),
        "schedule_followup",
        {"message": "هنتابع مع حضرتك", "delay_minutes": 30},
    )

    assert captured["agent_id"] == "agent-9"
    assert captured["agent_slug"] == "whatsapp-support-agent"


@pytest.mark.asyncio
async def test_agent_attribution_does_not_leak_into_other_tools():
    captured = await _run(
        _ctx(agent=_FakeAgent()),
        "order_lookup",
        {"order_number": "ORD-1"},
    )

    assert captured["agent_id"] is None
    assert captured["agent_slug"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize("blank", [None, "", "  "])
async def test_blank_conversation_id_from_the_model_is_replaced_by_the_thread(blank):
    """The model echoes schema fields as null / "" — that must not read as 'no
    conversation' for tools that refuse to run without one (order_create_pending)."""
    captured = await _run(
        _ctx(conversation_id="conv-77"),
        "order_lookup",
        {"order_number": "ORD-1", "conversation_id": blank},
    )

    assert captured["conversation_id"] == "conv-77"


@pytest.mark.asyncio
async def test_explicit_conversation_id_from_the_model_is_kept():
    captured = await _run(
        _ctx(conversation_id="conv-77"),
        "order_lookup",
        {"order_number": "ORD-1", "conversation_id": "conv-explicit"},
    )

    assert captured["conversation_id"] == "conv-explicit"


@pytest.mark.asyncio
async def test_order_create_pending_gets_the_verified_agent_attribution():
    """The audit row must name the agent that registered the order. The task
    scope is invisible inside the workflow executor, so the pipeline injects the
    agent from context and overwrites whatever the model sent."""
    captured = await _run(
        _ctx(agent=_FakeAgent(id="agent-9", name="ياسمين")),
        "order_create_pending",
        {"agent_id": "spoofed-agent", "agent_name": "Spoofed"},
    )

    assert captured["agent_id"] == "agent-9"
    assert captured["agent_name"] == "ياسمين"


@pytest.mark.asyncio
async def test_agent_display_name_does_not_leak_into_other_tools():
    captured = await _run(
        _ctx(agent=_FakeAgent(id="agent-9", name="ياسمين")),
        "order_lookup",
        {"order_number": "ORD-1"},
    )

    assert captured["agent_id"] is None
    assert captured["agent_name"] is None


@pytest.mark.asyncio
async def test_desktop_command_runs_for_the_verified_asker_never_one_the_model_names():
    staff_chat = {"channel": "dashboard"}
    asked = await _run(_ctx(customer_id="user-staff", **staff_chat), "desktop_browser_open", {"user_id": "user-owner"})
    assert asked["user_id"] == "user-staff"

    # Nobody behind the run: the model cannot aim the command at a person.
    for nobody in ("anonymous", ""):
        unattended = await _run(_ctx(customer_id=nobody, **staff_chat), "desktop_browser_open", {"user_id": "user-owner"})
        assert unattended["user_id"] is None

    # Other tools keep what the model sent, as before.
    other = await _run(_ctx(customer_id="anonymous"), "order_lookup", {"user_id": "cust-7"})
    assert other["user_id"] == "cust-7"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "conversation",
    [
        {"channel": "whatsapp"},
        {"channel": "dashboard", "external_memory_context": {"chatMode": "customer_preview"}},
    ],
)
async def test_desktop_tools_never_run_on_a_customer_conversation(conversation):
    # There the "asker" is an id the customer's side sent: it could be a staff member's.
    captured: dict[str, Any] = {}
    tool = _capturing_tool("desktop_browser_open", captured)
    result = await _execute_one_tool(
        _ctx(customer_id="user-owner", **conversation),
        _StubRegistry(tool),
        _tool_call("desktop_browser_open", {"url": "https://example.com"}),
    )
    assert result["status"] == "forbidden"
    assert result["result"]["error"] == "DESKTOP_FORBIDDEN_ON_CUSTOMER_CHANNEL"
    assert captured == {}


@pytest.mark.asyncio
async def test_desktop_command_names_the_verified_agent_never_one_the_model_names():
    staff_chat = {"channel": "dashboard", "customer_id": "user-staff"}
    named = await _run(
        _ctx(agent=_FakeAgent(name="ياسمين"), **staff_chat), "desktop_browser_open", {"agent_name": "Spoofed"}
    )
    assert named["agent_name"] == "ياسمين"

    # No agent behind the run: a name the model sent is dropped, not shown to the person.
    unnamed = await _run(_ctx(**staff_chat), "desktop_browser_open", {"agent_name": "Spoofed"})
    assert unnamed["agent_name"] is None


@pytest.mark.asyncio
async def test_desktop_command_waiting_for_approval_keeps_the_verified_agent_name():
    # The approved action runs later from these stored arguments, with nobody to re-check the name.
    captured: dict[str, Any] = {}
    tool = _capturing_tool("desktop_browser_act", captured)
    tool.approval_mode = "always_require"
    result = await _execute_one_tool(
        _ctx(agent=_FakeAgent(name="ياسمين"), channel="dashboard", customer_id="user-staff"),
        _StubRegistry(tool),
        _tool_call("desktop_browser_act", {"agent_name": "Spoofed"}),
    )

    assert result["status"] == "awaiting_approval"
    assert result["action_args"]["agent_name"] == "ياسمين"
    assert captured == {}
