from __future__ import annotations

from datetime import timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest

from src.tools.backend_client import BackendAPIError
from src.tools.education_tools import create_demo_day, list_demo_days, update_demo_day


@pytest.fixture(autouse=True)
def _cairo_offset(monkeypatch):
    """Pin the tenant zone: Windows dev boxes ship no IANA database (tzdata).

    The runtime image is Debian-based and resolves Africa/Cairo for real; here
    the conversion logic is what matters, so the zone is fixed at UTC+2.
    """
    monkeypatch.setattr(
        "src.tools.education_tools.resolve_tz",
        lambda _tz: timezone(timedelta(hours=2)),
    )


def _client(tz: str = "Africa/Cairo") -> AsyncMock:
    client = AsyncMock()
    client.get_company_timezone.return_value = tz
    client.get_education_branches.return_value = [{"id": "br_1", "name": "فرع فؤاد"}]
    client.get_education_demo_days.return_value = []
    return client


def test_demo_day_management_tools_are_approval_gated():
    """Creating/moving an event notifies parents — it must wait for the merchant."""
    pytest.importorskip("agent_framework")
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool

    for name in ("education_demo_day_create", "education_demo_day_update"):
        tool = get_tool(name)
        assert tool is not None, f"{name} is not registered"
        assert tool.approval_mode == "always_require"
        assert name in WRITE_TOOL_NAMES
        assert name not in DIRECT_WRITE_TOOL_NAMES

    listing = get_tool("education_demo_day_list")
    assert listing is not None
    assert listing.approval_mode == "never_require"


@pytest.mark.asyncio
async def test_create_demo_day_converts_center_wall_time_to_utc():
    client = _client()
    client.create_education_demo_day.return_value = {
        "success": True,
        "data": {"id": "dd_1", "title": "ديمو داي — يوم تجريبي"},
    }
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await create_demo_day(
            company_id="cmp_1",
            title="ديمو داي — يوم تجريبي",
            scheduled_at="2099-12-10T17:00",
            capacity=15,
            branch_id="br_1",
            room="قاعة 1",
            location_type="OFFLINE",
        )

    payload = client.create_education_demo_day.await_args.args[1]
    assert payload["scheduledAt"] == "2099-12-10T15:00:00+00:00"
    assert payload["capacity"] == 15
    assert payload["locationType"] == "OFFLINE"
    assert payload["branchId"] == "br_1"
    assert "meetingLink" not in payload

    assert result["success"] is True
    assert result["demo_day_id"] == "dd_1"
    assert result["scheduledAt"] == "2099-12-10T15:00:00+00:00"
    assert "الخميس" in result["scheduledAtCairo"]


@pytest.mark.asyncio
async def test_create_demo_day_keeps_the_online_link_only_for_online_events():
    client = _client()
    client.create_education_demo_day.return_value = {"success": True, "data": {"id": "dd_2"}}
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        await create_demo_day(
            company_id="cmp_1",
            title="ديمو أونلاين",
            scheduled_at="2099-12-12T19:30",
            meeting_link="https://meet.example.com/x",
        )

    payload = client.create_education_demo_day.await_args.args[1]
    assert payload["locationType"] == "ONLINE"
    assert payload["meetingLink"] == "https://meet.example.com/x"
    assert payload["scheduledAt"] == "2099-12-12T17:30:00+00:00"


@pytest.mark.asyncio
async def test_create_demo_day_is_idempotent_for_the_same_title_and_start():
    """A re-approved draft or a merchant repeating "اعمليها" must not duplicate."""
    client = _client()
    client.get_education_demo_days.return_value = [
        {
            "id": "dd_existing",
            "title": "ديمو داي تجريبي",
            "status": "SCHEDULED",
            "scheduledAt": "2099-12-10T15:00:00.000Z",
        }
    ]
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await create_demo_day("cmp_1", "ديمو داي تجريبي", "2099-12-10T17:00")

    assert result["already_exists"] is True
    assert result["demo_day_id"] == "dd_existing"
    assert "موجودة بالفعل" in result["message"]
    client.create_education_demo_day.assert_not_awaited()


@pytest.mark.asyncio
async def test_create_demo_day_ignores_cancelled_or_moved_duplicates():
    client = _client()
    client.get_education_demo_days.return_value = [
        {
            "id": "dd_cancelled",
            "title": "ديمو داي تجريبي",
            "status": "CANCELLED",
            "scheduledAt": "2099-12-10T15:00:00.000Z",
        },
        {
            "id": "dd_other_hour",
            "title": "ديمو داي تجريبي",
            "status": "SCHEDULED",
            "scheduledAt": "2099-12-10T18:00:00.000Z",
        },
        {
            "id": "dd_other_branch",
            "title": "ديمو داي تجريبي",
            "status": "SCHEDULED",
            "scheduledAt": "2099-12-10T15:00:00.000Z",
            "branchId": "br_2",
        },
    ]
    client.create_education_demo_day.return_value = {"success": True, "data": {"id": "dd_new"}}
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await create_demo_day(
            "cmp_1", "ديمو داي تجريبي", "2099-12-10T17:00", branch_id="br_1", location_type="OFFLINE"
        )

    assert result.get("already_exists") is None
    assert result["demo_day_id"] == "dd_new"
    client.create_education_demo_day.assert_awaited_once()


@pytest.mark.asyncio
async def test_create_demo_day_still_creates_when_the_duplicate_lookup_fails():
    client = _client()
    client.get_education_demo_days.side_effect = BackendAPIError("boom", status_code=500)
    client.create_education_demo_day.return_value = {"success": True, "data": {"id": "dd_new"}}
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await create_demo_day("cmp_1", "ديمو داي", "2099-12-10T17:00")

    assert result["success"] is True
    assert result["demo_day_id"] == "dd_new"


@pytest.mark.asyncio
async def test_create_demo_day_rejects_unusable_input_without_a_backend_call():
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        assert "صيغة الموعد" in (await create_demo_day("cmp_1", "ديمو", "الجمعة 5 العصر"))["error"]
        assert "عدّى" in (await create_demo_day("cmp_1", "ديمو", "2020-01-01T10:00"))["error"]
        assert "المقاعد" in (await create_demo_day("cmp_1", "ديمو", "2099-12-10T17:00", capacity=0))["error"]
        assert "مدة" in (
            await create_demo_day("cmp_1", "ديمو", "2099-12-10T17:00", duration_minutes=5)
        )["error"]
        assert "عنوان" in (await create_demo_day("cmp_1", "   ", "2099-12-10T17:00"))["error"]

    client.create_education_demo_day.assert_not_awaited()


@pytest.mark.asyncio
async def test_create_demo_day_surfaces_backend_error_verbatim():
    client = _client()
    client.create_education_demo_day.side_effect = BackendAPIError(
        "عنوان الفعالية وتاريخ الانعقاد مطلوبان", status_code=400, error_code="BAD_REQUEST"
    )
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await create_demo_day("cmp_1", "ديمو", "2099-12-10T17:00")

    assert result["error"] == "عنوان الفعالية وتاريخ الانعقاد مطلوبان"
    assert result["error_code"] == "BAD_REQUEST"


@pytest.mark.asyncio
async def test_update_demo_day_sends_only_the_changed_fields():
    client = _client()
    client.update_education_demo_day.return_value = {
        "success": True,
        "data": {
            "changeNotification": {"total": 5, "sent": 5, "timeChanged": True, "locationChanged": False}
        },
    }
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await update_demo_day(
            company_id="cmp_1",
            demo_day_id="dd_1",
            scheduled_at="2099-12-11T18:00",
            title="",
            notes="",
        )

    payload = client.update_education_demo_day.await_args.args[2]
    assert payload == {"scheduledAt": "2099-12-11T16:00:00+00:00"}
    assert result["success"] is True
    assert result["updated_fields"] == ["scheduledAt"]
    assert result["attendees_notified"] == {
        "total": 5,
        "sent": 5,
        "timeChanged": True,
        "locationChanged": False,
        "cancelled": False,
    }


@pytest.mark.asyncio
async def test_update_demo_day_ignores_model_echoed_empty_strings():
    """An LLM echoing every schema field as "" must not blank a real event."""
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await update_demo_day(
            company_id="cmp_1",
            demo_day_id="dd_1",
            title="",
            meeting_link="",
            branch_id="",
            room="",
            description="",
            notes="",
            status="",
            location_type="",
        )

    assert "مفيش أي تغيير" in result["error"]
    client.update_education_demo_day.assert_not_awaited()


@pytest.mark.asyncio
async def test_update_demo_day_rejects_unknown_status_and_missing_id():
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        assert "حالة غير معروفة" in (
            await update_demo_day("cmp_1", "dd_1", status="DELETED")
        )["error"]
        assert "معرف" in (await update_demo_day("cmp_1", "  "))["error"]

    client.update_education_demo_day.assert_not_awaited()


@pytest.mark.asyncio
async def test_update_demo_day_can_cancel_an_event_in_the_past():
    """Cancelling after the fact is legitimate: no future-time guard for CANCELLED."""
    client = _client()
    client.update_education_demo_day.return_value = {"success": True, "data": {}}
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await update_demo_day(
            company_id="cmp_1",
            demo_day_id="dd_1",
            scheduled_at="2020-01-01T10:00",
            status="CANCELLED",
        )

    payload = client.update_education_demo_day.await_args.args[2]
    assert payload["status"] == "CANCELLED"
    assert payload["scheduledAt"] == "2020-01-01T08:00:00+00:00"
    assert result["success"] is True


@pytest.mark.asyncio
async def test_list_demo_days_labels_times_and_hides_past_events():
    client = _client()
    client.get_education_demo_days.return_value = [
        {
            "id": "dd_future",
            "title": "ديمو داي — يوم تجريبي",
            "status": "SCHEDULED",
            "scheduledAt": "2030-12-10T15:00:00.000Z",
            "durationMinutes": 60,
            "capacity": 20,
            "totalAttendees": 7,
            "locationType": "OFFLINE",
            "branchId": "br_1",
            "branchName": "فرع فؤاد",
            "room": "قاعة 1",
            "classroomName": "قاعة 1",
        },
        {
            "id": "dd_past",
            "title": "ديمو قديم",
            "status": "COMPLETED",
            "scheduledAt": "2020-01-01T10:00:00.000Z",
            "capacity": 10,
            "totalAttendees": 10,
        },
    ]
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await list_demo_days("cmp_1")

    assert result["total"] == 1
    event = result["events"][0]
    assert event["id"] == "dd_future"
    assert event["spotsLeft"] == 13
    assert event["branchId"] == "br_1"
    assert event["scheduledAtCairo"].startswith("الثلاثاء 2030-12-10")
    assert result["branches"] == [{"id": "br_1", "name": "فرع فؤاد"}]

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        full = await list_demo_days("cmp_1", include_past=True, status="COMPLETED")

    assert full["total"] == 1
    assert full["events"][0]["id"] == "dd_past"
    assert full["events"][0]["isPast"] is True


def test_event_offer_marks_camps_as_paid():
    """Nour offered a paid Winter Camp as a free Demo Day because events had no type."""
    from src.tools.education_tools import _event_offer, _offer_payload

    assert _event_offer({}) == {"eventType": "DEMO", "isFree": True}
    assert _event_offer({"eventType": "CAMP", "price": 1500}) == {"eventType": "CAMP", "isFree": False, "priceEGP": 1500}
    assert _offer_payload("camp", 1500) == {"eventType": "CAMP", "price": 1500.0}
    assert _offer_payload("WEBINAR", 1500) == {"eventType": "WEBINAR"}
    assert "error" in _offer_payload("PARTY", None)
