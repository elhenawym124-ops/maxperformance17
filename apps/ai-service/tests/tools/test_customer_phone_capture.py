from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

pytest.importorskip("agent_framework")

from src.tools.backend_client import BackendAPIError
from src.tools.definitions.lead_capture import (
    CustomerUpsertByPhoneInput,
    customer_upsert_by_phone,
)


def _client(payload: dict) -> AsyncMock:
    client = AsyncMock()
    client.upsert_customer_by_phone.return_value = payload
    return client


@pytest.mark.asyncio
async def test_saves_phone_and_reports_the_next_missing_slot():
    client = _client({
        "success": True,
        "data": {
            "customerId": "cust-1",
            "created": False,
            "phone": "+201149336241",
            "alreadyHadPhone": False,
            "conflict": None,
            "saved": {"phone": True, "childName": False, "childAge": False},
            "nextMissingDemoDay": ["child_name", "child_age", "demo_day_id"],
            "followUp": "created",
        },
    })

    with patch("src.tools.definitions.lead_capture.get_backend_client", return_value=client):
        result = await customer_upsert_by_phone(
            CustomerUpsertByPhoneInput(
                company_id="comp-1",
                phone="011 4933 6241",
                conversation_id="conv-1",
                child_name="فريد",
                child_age=8,
            )
        )

    assert result["success"] is True
    assert result["customer_id"] == "cust-1"
    assert result["saved"]["phone"] is True
    assert result["next_missing"] == ["child_name", "child_age", "demo_day_id"]

    company_arg, payload = client.upsert_customer_by_phone.await_args.args
    assert company_arg == "comp-1"
    assert payload["phone"] == "01149336241"
    # The backend reads these exact names; snake_case was dropped without an error.
    assert payload["conversationId"] == "conv-1"
    assert payload["childName"] == "فريد"
    assert payload["childAge"] == 8
    assert result["follow_up"] == "created"
    assert "قايمة متابعة الفريق" in result["note"]


@pytest.mark.asyncio
async def test_does_not_promise_a_call_when_the_team_list_failed():
    client = _client({
        "success": True,
        "data": {"customerId": "cust-1", "saved": {"phone": True}, "nextMissingDemoDay": [], "followUp": "failed"},
    })

    with patch("src.tools.definitions.lead_capture.get_backend_client", return_value=client):
        result = await customer_upsert_by_phone(
            CustomerUpsertByPhoneInput(company_id="comp-1", phone="01149336241")
        )

    assert "ممنوع توعده" in result["note"]


@pytest.mark.asyncio
async def test_surfaces_a_phone_owned_by_another_customer_instead_of_claiming_success():
    client = _client({
        "success": True,
        "data": {
            "customerId": "cust-1",
            "created": False,
            "phone": "+201149336241",
            "alreadyHadPhone": False,
            "conflict": "PHONE_OWNED_BY_OTHER_CUSTOMER",
            "phoneOwnerCustomerId": "cust-2",
            "saved": {"phone": False, "childName": False, "childAge": False},
            "nextMissingDemoDay": ["child_name", "child_age", "demo_day_id"],
        },
    })

    with patch("src.tools.definitions.lead_capture.get_backend_client", return_value=client):
        result = await customer_upsert_by_phone(
            CustomerUpsertByPhoneInput(company_id="comp-1", phone="01149336241")
        )

    assert result["conflict"] == "PHONE_OWNED_BY_OTHER_CUSTOMER"
    assert result["saved"]["phone"] is False
    assert "مراجعة" in result["note"]


@pytest.mark.asyncio
async def test_returns_backend_error_code_without_raising():
    client = AsyncMock()
    client.upsert_customer_by_phone.side_effect = BackendAPIError("رقم غير صالح", 400, "INVALID_PHONE")

    with patch("src.tools.definitions.lead_capture.get_backend_client", return_value=client):
        result = await customer_upsert_by_phone(
            CustomerUpsertByPhoneInput(company_id="comp-1", phone="12345")
        )

    assert result["success"] is False
    assert result["error_code"] == "INVALID_PHONE"


def test_tool_is_registered_as_an_immediate_write():
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool

    tool = get_tool("customer_upsert_by_phone")
    assert tool is not None, "customer_upsert_by_phone is not registered"
    assert tool.approval_mode == "never_require"
    assert "customer_upsert_by_phone" in DIRECT_WRITE_TOOL_NAMES
    assert "customer_upsert_by_phone" not in WRITE_TOOL_NAMES


def test_education_center_agent_is_granted_the_tool():
    from src.tools.role_config import load_role_tools

    assert "customer_upsert_by_phone" in load_role_tools()["EDUCATION_CENTER"]


def test_phone_capture_counts_as_tool_evidence():
    validate_reply = pytest.importorskip("src.pipeline.stages.validate_reply")

    assert "customer_upsert_by_phone" in validate_reply._STATE_CHANGING_TOOLS
    # A successful capture must not be flagged as a hallucination...
    assert (
        validate_reply._has_hallucinated_success_claim(
            "تمام يا فندم، رقم حضرتك اتسجل",
            [{"tool": "customer_upsert_by_phone", "status": "success"}],
        )
        is False
    )
    # ...while the same sentence without any tool stays blocked.
    assert (
        validate_reply._has_hallucinated_success_claim(
            "تمام يا فندم، رقم حضرتك اتسجل",
            [],
        )
        is True
    )
