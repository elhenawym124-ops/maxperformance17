"""Unit tests for src/tools/datetime_labels.py.

Pure stdlib + asserts, so the same file runs both ways:
  * CI:            python apps/ai-service/tests/tools/test_datetime_labels.py
  * with pytest:   pytest tests/tools/test_datetime_labels.py
"""

from __future__ import annotations

import os
import sys
from datetime import date, datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from src.tools.datetime_labels import (  # noqa: E402
    date_labels,
    local_labels,
    relative_day_ar,
    resolve_tz,
    weekday_ar,
)


def test_weekday_mapping_matches_reported_dates():
    """2026-12-08 is Tuesday; 2026-12-09 Wednesday; 2026-12-12 Saturday."""
    assert weekday_ar(date(2026, 12, 8)) == "الثلاثاء"
    assert weekday_ar(date(2026, 12, 9)) == "الأربعاء"
    assert weekday_ar(date(2026, 12, 12)) == "السبت"


def test_relative_day_labels():
    assert relative_day_ar(0) == "النهاردة"
    assert relative_day_ar(1) == "بكرة"
    assert relative_day_ar(2) == "بعد بكرة"
    assert relative_day_ar(4) == "بعد 4 أيام"
    assert relative_day_ar(-1) == "عدّى"


def test_date_labels_are_relative_to_given_today():
    labels = date_labels("2026-12-09", today=date(2026, 12, 8))
    assert labels["weekday"] == "الأربعاء"
    assert labels["relativeDay"] == "بكرة"
    assert labels["daysAway"] == 1

    later = date_labels("2026-12-12", today=date(2026, 12, 8))
    assert later["weekday"] == "السبت"
    assert later["relativeDay"] == "بعد 4 أيام"


def test_date_labels_tolerates_junk():
    assert date_labels("not-a-date", today=date(2026, 12, 8)) == {}
    assert date_labels(None, today=date(2026, 12, 8)) == {}


def test_local_labels_in_utc_are_deterministic():
    now = datetime(2026, 12, 8, 21, 40, tzinfo=timezone.utc)
    labels = local_labels("2026-12-09T17:30:00+00:00", "UTC", now_utc=now)
    assert labels["date"] == "2026-12-09"
    assert labels["weekday"] == "الأربعاء"
    assert labels["relativeDay"] == "بكرة"
    assert "توقيت" not in labels["localLabel"]


def test_unknown_timezone_falls_back_to_utc():
    assert resolve_tz("Not/AZone") is timezone.utc
    assert resolve_tz(None) is timezone.utc


def test_cairo_labels_when_tzdata_available():
    """Skipped on images without tzdata (Windows dev boxes)."""
    if resolve_tz("Africa/Cairo") is timezone.utc:
        return
    now = datetime(2026, 12, 8, 21, 40, tzinfo=timezone.utc)  # 23:40 Cairo
    labels = local_labels("2026-12-09T17:30:00+00:00", "Africa/Cairo", now_utc=now)
    assert labels["weekday"] == "الأربعاء"
    assert labels["relativeDay"] == "بكرة"
    assert labels["time"] == "07:30 PM"
