from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.tools.backend_client import BackendAPIError
from src.tools.education_tools import book_demo_day


def test_demo_day_booking_tool_is_registered_and_direct_write():
    """The booking must execute immediately: gating it would leave no record."""
    from src.skills.registry import get_skill_registry
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES

    tool = get_skill_registry().resolve("education_demo_day_book")
    assert tool is not None
    assert tool.approval_mode == "never_require"
    assert "education_demo_day_book" in DIRECT_WRITE_TOOL_NAMES
    assert "education_demo_day_book" not in WRITE_TOOL_NAMES


@pytest.mark.asyncio
async def test_book_demo_day_requires_child_name_and_phone():
    result = await book_demo_day(
        company_id="cmp_1",
        demo_day_id="demo_1",
        student_name="   ",
        phone="01000000000",
    )
    assert "error" in result
    assert "بيانات غير مكتملة" in result["error"]


@pytest.mark.asyncio
async def test_book_demo_day_returns_success_and_attendee_id():
    client = AsyncMock()
    client.book_education_demo_day.return_value = {
        "success": True,
        "data": {"id": "att_123", "studentName": "ملك", "whatsappSent": True},
    }
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await book_demo_day(
            company_id="cmp_1",
            demo_day_id="demo_1",
            student_name="ملك أحمد",
            phone="01000000000",
            guardian_name="أحمد",
            age=8,
            conversation_id="conv_9",
        )

    assert result["success"] is True
    assert result["attendee_id"] == "att_123"
    assert result["already_registered"] is False
    assert result["whatsapp_sent"] is True

    payload = client.book_education_demo_day.await_args.args
    assert payload[0] == "cmp_1"
    assert payload[1] == "demo_1"
    assert payload[2]["studentName"] == "ملك أحمد"
    assert payload[2]["age"] == 8
    assert payload[2]["conversationId"] == "conv_9"
    assert "sourceChannel" not in payload[2]


@pytest.mark.asyncio
async def test_book_demo_day_reports_existing_registration():
    client = AsyncMock()
    client.book_education_demo_day.return_value = {
        "success": True,
        "alreadyRegistered": True,
        "data": {"id": "att_old", "studentName": "ملك"},
    }
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await book_demo_day(
            company_id="cmp_1",
            demo_day_id="demo_1",
            student_name="ملك",
            phone="01000000000",
        )

    assert result["already_registered"] is True
    assert result["attendee_id"] == "att_old"


@pytest.mark.asyncio
async def test_book_demo_day_surfaces_backend_error_verbatim():
    client = AsyncMock()
    client.book_education_demo_day.side_effect = BackendAPIError(
        "الديمو داي مكتمل العدد", status_code=409, error_code="DEMO_FULL"
    )
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await book_demo_day(
            company_id="cmp_1",
            demo_day_id="demo_1",
            student_name="ملك",
            phone="01000000000",
        )

    assert result["error"] == "الديمو داي مكتمل العدد"
    assert result["error_code"] == "DEMO_FULL"
