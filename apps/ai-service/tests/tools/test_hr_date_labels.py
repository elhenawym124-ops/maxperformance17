"""Tests for the HR date labels added 2026-12-08.

HR confirmations used to print bare ISO dates; employees asking "الأربع ولا
الخميس؟" left the model to compute the weekday. The formatters now carry it.
"""

from __future__ import annotations

from src.tools.definitions.hr import (
    _format_hr_leave_request_create,
    _format_hr_permission_request_create,
    _weekday_label,
)


def test_weekday_label_known_dates():
    assert _weekday_label("2026-12-09") == "الأربعاء"
    assert _weekday_label("2026-12-12") == "السبت"


def test_weekday_label_tolerates_bad_input():
    assert _weekday_label("") == ""
    assert _weekday_label("not-a-date") == ""
    assert _weekday_label(None) == ""


def test_leave_formatter_prints_arabic_weekdays():
    text = _format_hr_leave_request_create({
        "request_id": "req_123456789",
        "leave_type": "ANNUAL",
        "start_date": "2026-12-09",
        "end_date": "2026-12-10",
        "start_weekday": "الأربعاء",
        "end_weekday": "الخميس",
        "total_days": 2,
        "status": "PENDING",
    })
    assert "الأربعاء 2026-12-09" in text
    assert "الخميس 2026-12-10" in text


def test_permission_formatter_prints_arabic_weekday():
    text = _format_hr_permission_request_create({
        "request_id": "req_1",
        "date": "2026-12-09",
        "weekday": "الأربعاء",
        "start_time": "09:00",
        "end_time": "11:00",
        "total_hours": 2,
        "status": "PENDING",
    })
    assert "الأربعاء 2026-12-09" in text
