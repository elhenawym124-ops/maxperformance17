"""Deterministic Arabic date labels — computed server-side, never by the model.

Why this module exists (reported 2026-12-08): the agent was handed a raw ISO
timestamp and answered "بكرة الثلاثاء" for Wednesday 2026-12-09 — LLMs are not
reliable at weekday arithmetic, and the platform prompt clock was UTC while
the tenant lives in Africa/Cairo.

Rule: any tool that returns a date/time MUST ship the weekday and the relative
day ("بكرة" / "النهاردة") ready-made, and the prompt builder must render the
company-local today. Models copy labels; they do not compute them.

Stdlib only on purpose: the prompt assembler imports this on every turn.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

try:  # pragma: no cover - platform-dependent (tzdata on Windows images)
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None  # type: ignore[assignment]

DEFAULT_COMPANY_TIMEZONE = "Africa/Cairo"

# Monday = 0 (datetime.weekday())
ARABIC_WEEKDAYS: dict[int, str] = {
    0: "الاثنين",
    1: "الثلاثاء",
    2: "الأربعاء",
    3: "الخميس",
    4: "الجمعة",
    5: "السبت",
    6: "الأحد",
}


def resolve_tz(tz_name: str | None) -> timezone:
    """IANA name → tzinfo. Unknown/empty names fall back to UTC, never raise."""
    if not tz_name or ZoneInfo is None:
        return timezone.utc
    try:
        return ZoneInfo(str(tz_name))  # type: ignore[return-value]
    except Exception:
        return timezone.utc


def now_in(tz_name: str | None, *, now_utc: datetime | None = None) -> datetime:
    """Current time in the given IANA zone (aware)."""
    base = now_utc or datetime.now(timezone.utc)
    if base.tzinfo is None:
        base = base.replace(tzinfo=timezone.utc)
    return base.astimezone(resolve_tz(tz_name))


def parse_datetime(value: Any) -> datetime | None:
    """Parse ISO-8601 (with Z) or pass through an aware datetime. None on junk."""
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def weekday_ar(value: date | datetime) -> str:
    """Arabic weekday for a date/datetime (timezone-independent)."""
    return ARABIC_WEEKDAYS.get(value.weekday(), "")


def relative_day_ar(delta_days: int) -> str:
    """Arabic relative-day label for a day offset from today."""
    if delta_days <= 0:
        return "النهاردة" if delta_days == 0 else "عدّى"
    if delta_days == 1:
        return "بكرة"
    if delta_days == 2:
        return "بعد بكرة"
    return f"بعد {delta_days} أيام"


def local_labels(
    value: Any,
    tz_name: str | None,
    *,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Ready-made labels for one instant: local date, time, weekday, relative day.

    Returns an empty dict when the value cannot be parsed, so callers can skip
    the field instead of shipping a wrong label.
    """
    moment = parse_datetime(value)
    if moment is None:
        return {}
    local = moment.astimezone(resolve_tz(tz_name))
    today_local = now_in(tz_name, now_utc=now_utc).date()
    delta = (local.date() - today_local).days
    return {
        "date": local.strftime("%Y-%m-%d"),
        "time": local.strftime("%I:%M %p"),
        "weekday": weekday_ar(local),
        "relativeDay": relative_day_ar(delta),
        "daysAway": delta,
        "localLabel": f"{weekday_ar(local)} {local.strftime('%Y-%m-%d')} "
        f"{local.strftime('%I:%M %p')} ({tz_name or 'UTC'})",
    }


def date_labels(value: Any, *, today: date | None = None) -> dict[str, Any]:
    """Labels for a plain date (YYYY-MM-DD) — no timezone needed."""
    day = value.date() if isinstance(value, datetime) else value
    if not isinstance(day, date):
        try:
            day = date.fromisoformat(str(value)[:10])
        except (TypeError, ValueError):
            return {}
    delta = (day - (today or datetime.now(timezone.utc).date())).days
    return {
        "date": day.isoformat(),
        "weekday": weekday_ar(day),
        "relativeDay": relative_day_ar(delta),
        "daysAway": delta,
    }


def add_days(value: date, days: int) -> date:
    return value + timedelta(days=days)
