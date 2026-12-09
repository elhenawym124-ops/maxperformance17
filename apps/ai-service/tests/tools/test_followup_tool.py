from __future__ import annotations

import json

import pytest
from pydantic import ValidationError

from src.pipeline.stages.validate_reply import _enforce_honesty_gate
from src.tools.backend_client import BackendAPIError
from src.tools.definitions.followup import (
    ScheduleFollowupInput,
    _format_schedule_followup,
    schedule_followup,
)
from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, get_tool

BACKEND_METHOD = "src.tools.backend_client.BackendClient.schedule_whatsapp_followup"


def _input(**overrides) -> ScheduleFollowupInput:
    data = {
        "company_id": "comp1",
        "phone": "01012345678",
        "message": "هنتابع مع حضرتك بكرة",
        "delay_minutes": 30,
    }
    data.update(overrides)
    return ScheduleFollowupInput(**data)


@pytest.mark.asyncio
async def test_schedules_followup_through_backend(monkeypatch):
    captured = {}

    async def fake_schedule(self, company_id, payload):
        captured["company_id"] = company_id
        captured["payload"] = payload
        return {
            "success": True,
            "followupId": "fu_123",
            "scheduledAt": "2026-12-09T10:00:00.000Z",
        }

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    result = await schedule_followup(_input(reason="customer asked to be called later"))

    assert result["status"] == "success"
    assert result["followupId"] == "fu_123"
    assert result["scheduledAt"] == "2026-12-09T10:00:00.000Z"
    assert captured["company_id"] == "comp1"
    assert captured["payload"]["delayMinutes"] == 30
    assert captured["payload"]["phone"] == "01012345678"
    assert captured["payload"]["reason"] == "customer asked to be called later"


@pytest.mark.asyncio
async def test_customer_id_is_forwarded_to_backend(monkeypatch):
    captured = {}

    async def fake_schedule(self, company_id, payload):
        captured["payload"] = payload
        return {"success": True, "followupId": "fu_2", "scheduledAt": "2026-12-09T10:00:00Z"}

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    result = await schedule_followup(_input(customer_id="cust_9"))

    assert result["status"] == "success"
    assert captured["payload"]["customerId"] == "cust_9"


@pytest.mark.asyncio
async def test_missing_phone_and_customer_id_is_rejected_locally(monkeypatch):
    async def fake_schedule(self, company_id, payload):  # pragma: no cover - must not run
        raise AssertionError("backend must not be called")

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    result = await schedule_followup(_input(phone=None, customer_id=None))

    assert result["status"] == "error"
    assert result["errorCode"] == "INVALID_PHONE"
    assert "رقم" in result["message"]


@pytest.mark.asyncio
async def test_customer_id_only_is_sent_without_phone(monkeypatch):
    captured = {}

    async def fake_schedule(self, company_id, payload):
        captured["payload"] = payload
        return {"success": True, "followupId": "fu_4", "scheduledAt": "2026-12-09T10:00:00Z"}

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    result = await schedule_followup(_input(phone=None, customer_id="cust_9"))

    assert result["status"] == "success"
    assert captured["payload"]["customerId"] == "cust_9"
    assert "phone" not in captured["payload"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "error_code",
    ["CAP_EXCEEDED", "TEMPLATE_REQUIRED", "NO_SESSION", "INVALID_DELAY", "PAST_DUE", "NOT_WHATSAPP"],
)
async def test_backend_error_codes_surface_arabic_message(monkeypatch, error_code):
    async def fake_schedule(self, company_id, payload):
        raise BackendAPIError(message="raw backend text", status_code=409, error_code=error_code)

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    result = await schedule_followup(_input())

    assert result["status"] == "error"
    assert result["errorCode"] == error_code
    assert result["message"]
    assert "raw backend text" not in result["message"]


@pytest.mark.asyncio
async def test_unsuccessful_200_response_is_an_error(monkeypatch):
    async def fake_schedule(self, company_id, payload):
        return {"success": False, "errorCode": "CAP_EXCEEDED", "error": "pending follow-up exists"}

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    result = await schedule_followup(_input())

    assert result["status"] == "error"
    assert result["errorCode"] == "CAP_EXCEEDED"


@pytest.mark.asyncio
async def test_success_without_followup_id_is_not_reported_as_success(monkeypatch):
    async def fake_schedule(self, company_id, payload):
        return {"success": True}

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    result = await schedule_followup(_input())

    assert result["status"] == "error"


def test_delay_outside_5_to_1440_is_rejected_by_the_input_model():
    with pytest.raises(ValidationError):
        _input(delay_minutes=4)
    with pytest.raises(ValidationError):
        _input(delay_minutes=1441)


def test_tool_is_registered_as_direct_write():
    tool = get_tool("schedule_followup")
    assert tool is not None
    assert tool.name == "schedule_followup"
    assert "schedule_followup" in DIRECT_WRITE_TOOL_NAMES
    assert tool.approval_mode == "never_require"


def test_format_result_is_arabic_and_does_not_over_promise():
    success = _format_schedule_followup(
        {"status": "success", "delayMinutes": 45, "scheduledAt": "2026-12-09T10:00:00Z"}
    )
    assert "تم جدولة" in success
    failure = _format_schedule_followup({"status": "error", "message": "مفيش جلسة"})
    assert "تعذر جدولة" in failure
    assert "مفيش جلسة" in failure


@pytest.mark.asyncio
async def test_successful_execution_legitimises_followup_promise(monkeypatch):
    """End-to-end: pipeline status 'success' is what unlocks the promise."""
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _execute_one_tool
    from src.skills.registry import get_skill_registry

    async def fake_schedule(self, company_id, payload):
        return {"success": True, "followupId": "fu_3", "scheduledAt": "2026-12-09T10:00:00Z"}

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    ctx = PipelineContext(
        message="ابعتلي بكرة",
        thread_id="t1",
        company_id="comp1",
        customer_id=None,
        channel="whatsapp",
    )
    tool_call = {
        "function": {
            "name": "schedule_followup",
            "arguments": json.dumps(
                {
                    "phone": "01012345678",
                    "message": "هنتابع مع حضرتك بكرة",
                    "delay_minutes": 30,
                }
            ),
        }
    }
    executed = await _execute_one_tool(ctx, get_skill_registry(), tool_call)
    assert executed["status"] == "success"

    promise = "أنا متابعة مع حضرتك وهقولك أول ما حالته تتغير."
    assert _enforce_honesty_gate(promise, [executed], channel="whatsapp") == promise


@pytest.mark.asyncio
async def test_agent_attribution_is_forwarded_to_backend(monkeypatch):
    captured = {}

    async def fake_schedule(self, company_id, payload):
        captured["payload"] = payload
        return {"success": True, "followupId": "fu_3", "scheduledAt": "2026-12-09T10:00:00Z"}

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    result = await schedule_followup(
        _input(agent_id="agent-9", agent_slug="whatsapp-support-agent", conversation_id="conv-7")
    )

    assert result["status"] == "success"
    assert captured["payload"]["agentId"] == "agent-9"
    assert captured["payload"]["agentSlug"] == "whatsapp-support-agent"
    assert captured["payload"]["conversationId"] == "conv-7"


@pytest.mark.asyncio
async def test_missing_attribution_is_not_sent(monkeypatch):
    captured = {}

    async def fake_schedule(self, company_id, payload):
        captured["payload"] = payload
        return {"success": True, "followupId": "fu_4", "scheduledAt": "2026-12-09T10:00:00Z"}

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    await schedule_followup(_input())

    assert "agentId" not in captured["payload"]
    assert "agentSlug" not in captured["payload"]
    assert "conversationId" not in captured["payload"]


@pytest.mark.asyncio
async def test_pending_approval_is_not_a_promise(monkeypatch):
    async def fake_schedule(self, company_id, payload):
        return {
            "success": True,
            "followupId": "fu_9",
            "scheduledAt": "2026-12-09T10:00:00Z",
            "pendingApproval": True,
            "approvalMode": "approve",
        }

    monkeypatch.setattr(BACKEND_METHOD, fake_schedule)

    result = await schedule_followup(_input())

    assert result["status"] == "awaiting_approval"
    assert "موافقة" in result["message"]
    text = _format_schedule_followup(result)
    assert "موافقة" in text
    assert "اتجدولت" not in text


def test_disabled_agent_error_is_explained_to_the_model():
    from src.tools.definitions.followup import _arabic_error

    msg = _arabic_error("AGENT_FOLLOWUP_DISABLED")
    assert "متوقفة" in msg or "مش هقدر" in msg
