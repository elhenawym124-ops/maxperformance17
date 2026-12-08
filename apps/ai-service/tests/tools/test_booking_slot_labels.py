"""Regression tests: booking slots must ship day labels, not raw dates.

Reported bug (2026-12-08): the agent answered "بكرة الثلاثاء" for Wednesday
2026-12-09 because tools returned bare ISO dates and the model did the
weekday math. Every customer-facing date tool now returns `weekday` and
`relativeDay`; this test pins booking_slots to that contract.
"""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.tools.booking_tools import get_slots
from src.tools.datetime_labels import now_in


def _client(tz_name: str = "Africa/Cairo") -> AsyncMock:
    client = AsyncMock()
    client.get_company_timezone.return_value = tz_name
    client.get_booking_branches.return_value = [
        {"id": "br_1", "name": "فرع رئيسي", "genderDays": None},
    ]
    client.get_booking_available_slots.return_value = [
        {"startTime": "10:00", "available": True},
        {"startTime": "10:30", "available": False},
    ]
    return client


@pytest.mark.asyncio
async def test_slots_return_arabic_weekday_for_requested_date():
    with patch("src.tools.booking_tools.get_backend_client", return_value=_client()):
        result = await get_slots(company_id="cmp_1", date="2026-12-09")

    assert result["weekday"] == "الأربعاء"
    assert result["day"] == "الأربعاء"
    assert result["relativeDay"]
    assert result["available"] == ["10:00"]
    assert result["booked"] == ["10:30"]


@pytest.mark.asyncio
async def test_missing_date_falls_back_to_tenant_today():
    client = _client()
    with patch("src.tools.booking_tools.get_backend_client", return_value=client):
        result = await get_slots(company_id="cmp_1", date="")

    expected_today = now_in("Africa/Cairo").date().isoformat()
    assert result["date"] == expected_today
    assert result["relativeDay"] == "النهاردة"
    client.get_company_timezone.assert_awaited_once_with("cmp_1")


@pytest.mark.asyncio
async def test_invalid_date_does_not_crash():
    with patch("src.tools.booking_tools.get_backend_client", return_value=_client()):
        result = await get_slots(company_id="cmp_1", date="not-a-date")

    assert result["date"] == "not-a-date"
    assert result["relativeDay"] == ""
    assert result["available"] == ["10:00"]
