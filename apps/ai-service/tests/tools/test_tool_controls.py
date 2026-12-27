"""A tool switched off by the platform must not run on any path."""
from __future__ import annotations

import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pydantic import BaseModel

from src.pipeline.context import PipelineContext
from src.pipeline.stages import skills_pipeline
from src.tools import controls
from src.tools.gateway import ToolGateway, ToolResultStatus


class _Input(BaseModel):
    company_id: str | None = None


@pytest.fixture
def switched_off(monkeypatch):
    """Switch tools off without a database: pairs of (company, tool)."""
    def _set(*pairs, descriptions=None):
        monkeypatch.setattr(controls, "_blocked", frozenset(pairs))
        monkeypatch.setattr(controls, "_descriptions", descriptions or {})
        monkeypatch.setattr(controls, "_read_at", time.monotonic())
    return _set


@pytest.fixture
def tool():
    return SimpleNamespace(name="shipment_track", description="Track", func=AsyncMock(return_value={"success": True}),
                           input_model=_Input, approval_mode="never_require")


async def _run_in_chat(tool, company_id):
    ctx = PipelineContext(message="where is my order", company_id=company_id, thread_id="t1", customer_id="u1")
    registry = SimpleNamespace(resolve=lambda _name: tool)
    call = {"function": {"name": "shipment_track", "arguments": "{}"}}
    return await skills_pipeline._execute_one_tool(ctx, registry, call)


async def test_chat_refuses_only_the_company_it_is_off_for(switched_off, tool):
    switched_off(("c1", "shipment_track"))

    refused = await _run_in_chat(tool, "c1")
    assert refused["status"] == "forbidden"
    assert refused["result"]["error"] == controls.TOOL_BLOCKED_ERROR
    tool.func.assert_not_awaited()

    assert (await _run_in_chat(tool, "c2"))["status"] == "success"
    tool.func.assert_awaited_once()


async def test_chat_refuses_every_company_when_off_for_all(switched_off, tool):
    switched_off((controls.ALL_COMPANIES, "shipment_track"))
    assert (await _run_in_chat(tool, "c2"))["status"] == "forbidden"
    tool.func.assert_not_awaited()


async def test_gateway_refuses_even_an_approved_action(switched_off, tool, monkeypatch):
    monkeypatch.setattr("src.tools.gateway.get_tool", lambda _name: tool)
    switched_off(("c1", "shipment_track"))

    result = await ToolGateway().execute("shipment.track", "c1", approval_granted=True)
    assert result["status"] == ToolResultStatus.FORBIDDEN
    assert result["code"] == controls.TOOL_BLOCKED_ERROR
    tool.func.assert_not_awaited()

    assert (await ToolGateway().execute("shipment.track", "c2"))["status"] == ToolResultStatus.SUCCESS


async def test_approved_action_stays_open_while_its_tool_is_off(switched_off, tool, monkeypatch):
    from src.services import approval_service

    monkeypatch.setattr(approval_service, "get_tool", lambda _name: tool)
    switched_off(("c1", "shipment_track"))
    service = approval_service.ApprovalService.__new__(approval_service.ApprovalService)
    service._repo = SimpleNamespace(transition_status=AsyncMock(return_value=object()), update_status=AsyncMock())
    service._notify = AsyncMock()
    monkeypatch.setattr(approval_service, "_log_approval_execution", AsyncMock())

    approval = SimpleNamespace(draft_id="d1", action_type="shipment_track", company_id="c1", action_args={}, decided_by="m")
    result = await service._execute_action(approval)

    assert result["status"] == "error"
    service._repo.update_status.assert_awaited_once_with("d1", status="pending")
    tool.func.assert_not_awaited()


async def test_a_failed_read_keeps_the_last_known_switches(switched_off, monkeypatch):
    switched_off(("c1", "shipment_track"))
    monkeypatch.setattr(controls, "_read_at", None)

    def _down():
        raise ConnectionError("database is away")

    monkeypatch.setattr(controls._db, "async_session", _down)
    assert await controls.is_tool_blocked("c1", "shipment.track") is True


def test_platform_wording_reaches_the_model(switched_off):
    switched_off(descriptions={"shipment_track": "تتبع الشحنة برقمها"})
    spec = {"type": "function", "function": {"name": "shipment_track", "description": "Track", "parameters": {}}}

    worded = skills_pipeline._with_platform_wording(spec)
    assert worded["function"]["description"] == "تتبع الشحنة برقمها"
    assert spec["function"]["description"] == "Track"

    other = {"type": "function", "function": {"name": "order_lookup", "description": "Look up"}}
    assert skills_pipeline._with_platform_wording(other) is other


async def test_a_tool_returns_to_its_own_words(monkeypatch):
    """A saved copy of the tool's own words would hide every later change to them."""
    from src.api.admin import agents

    saved = AsyncMock()
    monkeypatch.setattr(agents, "set_control", saved)
    monkeypatch.setattr(agents, "get_all_tools", lambda: [SimpleNamespace(name="shipment_track", description="Track it")])

    edited = await agents.update_tool_description("shipment.track", {"description": "تتبع الشحنة"})
    assert edited == {"success": True, "description": "تتبع الشحنة", "description_overridden": True}
    assert saved.await_args.kwargs == {"description": "تتبع الشحنة"}

    for wording in ("", " Track it "):
        back = await agents.update_tool_description("shipment_track", {"description": wording})
        assert back == {"success": True, "description": "Track it", "description_overridden": False}
        assert saved.await_args.kwargs == {"description": None}
