from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

import pytest

from src.tools.definitions import content_analytics as ca_def
from src.tools.definitions import hr as hr_def


def test_monthly_attendance_handles_inverted_punch_and_rejected_attempts():
    emp = {
        "id": "emp_1",
        "userId": "u_1",
        "firstName": "محمد",
        "lastName": "سعيد",
        "employeeNumber": "EMP010",
        "departmentName": "العمليات",
        "status": "ACTIVE",
        "hireDate": date(2026, 1, 1),
        "userIsActive": True,
        "membershipIsActive": True,
    }
    rows = [
        # Inverted punch: checkIn 18:29, checkOut 18:00 (wrongly stored 8h + 499m late)
        {
            "userId": "u_1",
            "date": date(2026, 12, 28),
            "checkIn": datetime(2026, 12, 28, 16, 29, tzinfo=timezone.utc),
            "checkOut": datetime(2026, 12, 28, 16, 0, tzinfo=timezone.utc),
            "workHours": 8.0,
            "lateMinutes": 499,
            "status": "LATE",
            "changeReason": None,
        },
        # LATE status with 0 lateMinutes -> should not count as late day
        {
            "userId": "u_1",
            "date": date(2026, 12, 27),
            "checkIn": datetime(2026, 12, 27, 8, 0, tzinfo=timezone.utc),
            "checkOut": datetime(2026, 12, 27, 16, 0, tzinfo=timezone.utc),
            "workHours": 8.0,
            "lateMinutes": 0,
            "status": "LATE",
            "changeReason": None,
        },
    ]
    rejected = {
        "2026-12-29": [
            {"userId": "u_1", "date": date(2026, 12, 29), "result": "WEAK_ACCURACY", "reason": "12.4km"},
            {"userId": "u_1", "date": date(2026, 12, 29), "result": "GEOFENCE_FAILED", "reason": "3.86km"},
        ]
    }

    report = hr_def._evaluate_employee_attendance(
        emp,
        rows=rows,
        emp_leaves=[],
        emp_perm_dates=set(),
        emp_exc_dates=set(),
        emp_rejected_attempts=rejected,
        d_start=date(2026, 12, 27),
        effective_end=date(2026, 12, 30),
        today_local=date(2026, 12, 31),
        tz_name="Africa/Cairo",
        work_days={0, 1, 2, 3, 4, 6},
        public_holidays=set(),
        include_daily=True,
    )

    assert report["inverted_punch_days"] == 1
    assert report["incomplete_days"] == 1
    assert "2026-12-28" in report["incomplete_dates"]
    # Inverted punch must NOT add 499 late minutes or 8 work hours
    assert report["total_late_minutes"] == 0
    assert report["late_days"] == 0
    assert report["total_work_hours"] == 8.0
    # 2026-12-29 had rejected attempts -> pending review, NOT final absence
    assert report["pending_review_days"] == 1
    assert report["pending_review_dates"][0]["date"] == "2026-12-29"
    assert report["pending_review_dates"][0]["attempts_count"] == 2
    assert "2026-12-29" not in report["absent_dates"]
    # 2026-12-30 had neither attendance nor attempts -> absent
    assert report["absent_days"] == 1
    assert report["absent_dates"] == ["2026-12-30"]

    inverted_daily = next(d for d in report["daily_records"] if d["date"] == "2026-12-28")
    assert inverted_daily["inverted_punch"] is True
    assert inverted_daily["work_hours"] == 0.0
    assert inverted_daily["late_minutes"] == 0


@pytest.mark.asyncio
async def test_hr_attendance_adjust_validates_and_calls_manual_endpoint(monkeypatch):
    import src.db.session as db_mod
    from src.pipeline import agent_scope

    captured: dict[str, Any] = {}

    class _FakeRepo:
        def __init__(self, _sess):
            pass

        async def is_company_attendance_admin(self, cid, uid):
            return uid == "admin_1"

        async def find_employee_candidates(self, cid, ident):
            return [{"id": "emp_1", "userId": "u_target", "firstName": "سارة", "lastName": "محمود", "employeeNumber": "EMP002"}]

    class _FakeSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

    class _FakeClient:
        async def request_capability(self, method, path, json_body=None, as_user=None):
            captured["method"] = method
            captured["path"] = path
            captured["body"] = json_body
            captured["as_user"] = as_user
            return {
                "success": True,
                "attendance": {
                    "id": "att_99",
                    "status": "PRESENT",
                    "lateMinutes": 0,
                    "earlyLeaveMinutes": 0,
                    "workHours": 8.0,
                },
            }

    monkeypatch.setattr(db_mod, "async_session", lambda: _FakeSession())
    monkeypatch.setattr(hr_def, "HrRepository", _FakeRepo)
    monkeypatch.setattr(hr_def, "get_backend_client", lambda: _FakeClient())
    monkeypatch.setattr(agent_scope, "asking_user", lambda: ("admin_1", "c_1"))

    # Missing reason refused
    bad_reason = await hr_def.hr_attendance_adjust(
        hr_def.HrAttendanceAdjustInput(
            company_id="c_1",
            employee_identifier="EMP002",
            date="2026-12-28",
            status="PRESENT",
            reason="   ",
        )
    )
    assert "سبب التسوية" in bad_reason["error"]

    # Inverted times refused
    bad_times = await hr_def.hr_attendance_adjust(
        hr_def.HrAttendanceAdjustInput(
            company_id="c_1",
            employee_identifier="EMP002",
            date="2026-12-28",
            status="PRESENT",
            check_in="18:29",
            check_out="18:00",
            reason="تصحيح",
        )
    )
    assert "بعد وقت الحضور" in bad_times["error"]

    # Valid adjustment waiving late_minutes=0
    ok = await hr_def.hr_attendance_adjust(
        hr_def.HrAttendanceAdjustInput(
            company_id="c_1",
            employee_identifier="EMP002",
            date="2026-12-28",
            status="PRESENT",
            check_in="10:00",
            check_out="18:00",
            late_minutes=0,
            reason="تصحيح بصمة مقلوبة وإلغاء التأخير بقرار المدير",
        )
    )
    assert ok["success"] is True
    assert captured["method"] == "POST"
    assert captured["path"] == "/api/v1/hr/attendance/manual"
    assert captured["body"]["companyId"] == "c_1"
    assert captured["body"]["employeeId"] == "u_target"
    assert captured["body"]["lateMinutes"] == 0
    assert captured["body"]["changeReason"] == "تصحيح بصمة مقلوبة وإلغاء التأخير بقرار المدير"
    assert captured["as_user"] == "admin_1"
    assert hr_def.hr_attendance_adjust_tool.facts.always_ask is True


@pytest.mark.asyncio
async def test_hr_attendance_adjust_mints_as_user_bridge_session(monkeypatch):
    """Regression for esc_96c28bd8b70d / esc_493252fb20f1: hr_attendance_adjust must pass
    companyId so BackendClient.request_capability mints an ai-asker JWT instead of falling
    back to the shared service token without companyId."""
    import src.db.session as db_mod
    from src.pipeline import agent_scope
    from src.tools.backend_client import BackendAPIError, BackendClient

    minted: list[tuple[str, str | None]] = []
    sent: dict[str, Any] = {}

    class _FakeRepo:
        def __init__(self, _sess):
            pass

        async def is_company_attendance_admin(self, cid, uid):
            return uid == "admin_1"

        async def find_employee_candidates(self, cid, ident):
            return [{"id": "emp_1", "userId": "u_target", "firstName": "Habiba", "lastName": "Sobhy", "employeeNumber": "EMP00002"}]

    class _FakeSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

    real_client = object.__new__(BackendClient)
    real_client._bridge_sessions = {}

    async def _fake_bridge(company_id, user_id=None):
        minted.append((company_id, user_id))
        return "asker_jwt_token"

    async def _fake_request(method, path, params=None, json_body=None, headers=None, **kwargs):
        sent["method"] = method
        sent["path"] = path
        sent["body"] = json_body
        sent["headers"] = headers
        return {"success": True, "attendance": {"id": "att_100", "status": "PRESENT", "lateMinutes": 0, "workHours": 8.0}}

    monkeypatch.setattr(real_client, "_get_bridge_session", _fake_bridge)
    monkeypatch.setattr(real_client, "_request", _fake_request)
    monkeypatch.setattr(db_mod, "async_session", lambda: _FakeSession())
    monkeypatch.setattr(hr_def, "HrRepository", _FakeRepo)
    monkeypatch.setattr(hr_def, "get_backend_client", lambda: real_client)
    monkeypatch.setattr(agent_scope, "asking_user", lambda: ("admin_1", "c_h2m"))

    res = await hr_def.hr_attendance_adjust(
        hr_def.HrAttendanceAdjustInput(
            company_id="c_h2m",
            employee_identifier="EMP00002",
            date="2026-12-01",
            status="PRESENT",
            check_in="10:00",
            check_out="18:00",
            late_minutes=0,
            early_leave_minutes=0,
            reason="10 محاولات بصمة مرفوضة بسبب LOCATION_MISSING",
        )
    )
    assert res["success"] is True
    assert minted == [("c_h2m", "admin_1")]
    assert sent["body"]["companyId"] == "c_h2m"
    assert sent["headers"]["Authorization"] == "Bearer asker_jwt_token"

    # Guard in request_capability: as_user without companyId must never fall back to service token
    with pytest.raises(BackendAPIError) as exc:
        await real_client.request_capability("POST", "/api/v1/hr/attendance/manual", json_body={"employeeId": "u_target"}, as_user="admin_1")
    assert exc.value.error_code == "CAPABILITY_COMPANY_REQUIRED"


@pytest.mark.asyncio
async def test_content_publish_and_schedule_post_auto_resolve_targets(monkeypatch):
    calls: list[tuple[str, str, Any]] = []

    class _FakeClient:
        async def _request(self, method, path, params=None, json_body=None, headers=None):
            calls.append((method, path, json_body))
            if method == "GET" and path == "/api/v1/social-publishing/targets":
                return {
                    "data": [
                        {"platform": "FACEBOOK", "targets": [{"ref": "1326374173892679", "name": "RIBAT - رباط"}]},
                        {"platform": "INSTAGRAM", "targets": [{"ref": "17841472279626844", "name": "ribat_ar"}]},
                        {"platform": "YOUTUBE", "targets": []},
                    ]
                }
            if method == "POST" and path == "/api/v1/social-publishing/posts":
                return {
                    "data": {
                        "id": "post_123",
                        "status": "SCHEDULED" if json_body.get("scheduledAt") else "PUBLISHING",
                        "scheduledAt": json_body.get("scheduledAt"),
                        "targets": json_body.get("targets"),
                    }
                }
            raise AssertionError(f"Unexpected call {method} {path}")

    monkeypatch.setattr(ca_def, "get_backend_client", lambda: _FakeClient())

    # Publish to FB + IG + unconnected YouTube -> resolves FB & IG, reports YouTube as skipped
    res = await ca_def.content_publish_post(
        ca_def.ContentPublishPostInput(
            company_id="c_ribat",
            body="منشور تجريبي موحد",
            media_urls=["https://cdn.maxp.online/reel.mp4"],
            platforms=["FACEBOOK", "INSTAGRAM", "YOUTUBE"],
        )
    )
    assert res["success"] is True
    assert res["post_id"] == "post_123"
    assert res["skipped_unconnected_platforms"] == ["YOUTUBE"]
    post_payload = calls[-1][2]
    assert len(post_payload["targets"]) == 2
    assert {t["platform"] for t in post_payload["targets"]} == {"FACEBOOK", "INSTAGRAM"}

    # Schedule in the past -> rejected
    past = await ca_def.content_schedule_post(
        ca_def.ContentSchedulePostInput(
            company_id="c_ribat",
            body="مجدول",
            scheduled_at="2020-01-01T10:00:00Z",
            platforms=["FACEBOOK"],
        )
    )
    assert past["success"] is False
    assert "المستقبل" in past["error"]

    # Schedule in the future -> succeeds
    fut = await ca_def.content_schedule_post(
        ca_def.ContentSchedulePostInput(
            company_id="c_ribat",
            body="مجدول للمستقبل",
            scheduled_at="2029-05-01T18:00:00+02:00",
            platforms=["FACEBOOK", "INSTAGRAM"],
        )
    )
    assert fut["success"] is True
    assert fut["status"] == "SCHEDULED"
    assert ca_def.content_publish_post_tool.facts.always_ask is True
    assert ca_def.content_schedule_post_tool.facts.always_ask is True
