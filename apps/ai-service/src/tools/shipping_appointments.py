"""Customer delivery appointment helpers shared by shipping and order tools.

A courier-late / delivery-delay ticket must never be opened before the
scheduled delivery appointment the customer was promised. The appointment lives
on the order (`isScheduled` + `scheduledDeliveryDate` + `scheduledNotes`) or in
a carrier postponement note/message (e.g. "تأجيل إلى (20-12-2026)").
"""

from __future__ import annotations

import re
from datetime import datetime, time, timezone
from typing import Any

from src.tools.datetime_labels import (
    DEFAULT_COMPANY_TIMEZONE,
    local_labels,
    parse_datetime,
    relative_day_ar,
    resolve_tz,
    weekday_ar,
)

DELAY_COURIER_CATEGORY_IDS = {"19", "26"}

_DELAY_COURIER_HINTS = (
    "متأخر",
    "متاخر",
    "اتأخر",
    "اتاخر",
    "تأخر",
    "تاخر",
    "لسه مجاش",
    "لسه مجتش",
    "مكلمنيش",
    "مكلمني",
    "مكلمش",
    "متصلش",
    "لم يتصل",
    "موصلش",
    "لم يصل",
    "مش جاي",
    "مش جاى",
    "late",
    "delay",
)

_POSTPONE_HINTS = (
    "تأجيل",
    "تاجيل",
    "مؤجل",
    "مؤجله",
    "مؤجلة",
    "إعادة جدولة",
    "اعادة جدولة",
    "reschedule",
    "postpone",
    "postponed",
)
_AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_DATE_YMD_RE = re.compile(r"(?<!\d)(\d{4})\s*[\/\-]\s*(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?!\d)")
_DATE_DMY_RE = re.compile(r"(?<!\d)(\d{1,2})\s*[\/\-]\s*(\d{1,2})\s*[\/\-]\s*(\d{4})(?!\d)")


def is_delay_courier_ticket(
    *,
    category_id: Any = None,
    explicit_category: bool = False,
    content: str = "",
) -> bool:
    """True for courier-late / delivery-delay complaints that need an appointment check."""
    if explicit_category:
        return str(category_id).strip() in DELAY_COURIER_CATEGORY_IDS
    text = str(content or "").lower()
    return any(hint in text for hint in _DELAY_COURIER_HINTS)


def parse_postponement_date(text: Any) -> datetime | None:
    """Parse the appointment date from a carrier postponement note/message."""
    if not text:
        return None
    norm = str(text).translate(_AR_DIGITS)
    low = norm.lower()
    if not any(hint in low for hint in _POSTPONE_HINTS):
        return None

    match = _DATE_YMD_RE.search(norm)
    if match:
        year, month, day = int(match.group(1)), int(match.group(2)), int(match.group(3))
    else:
        match = _DATE_DMY_RE.search(norm)
        if not match:
            return None
        day, month, year = int(match.group(1)), int(match.group(2)), int(match.group(3))
    try:
        return datetime(year, month, day, 0, 0, tzinfo=timezone.utc)
    except ValueError:
        return None


def appointment_info(
    order: dict[str, Any] | None,
    *,
    now_utc: datetime | None = None,
    tz_name: str | None = None,
) -> dict[str, Any]:
    """Normalize an order's delivery appointment and whether it is still due."""
    src = order if isinstance(order, dict) else {}
    scheduled = bool(src.get("isScheduled"))
    raw = src.get("scheduledDeliveryDate") if scheduled else None
    notes = str(src.get("scheduledNotes") or "").strip() if scheduled else ""
    moment = parse_datetime(raw) if raw else None

    if moment is None:
        for key in ("delayReason", "turboDelayReason", "delay_reason", "lastMessageText", "last_message_text"):
            candidate = src.get(key)
            parsed = parse_postponement_date(candidate)
            if parsed is not None:
                moment = parsed
                scheduled = True
                notes = notes or str(candidate).strip()[:180]
                break

    base = {
        "isScheduled": scheduled,
        "scheduledDeliveryDate": "",
        "scheduledDeliveryLabel": "",
        "scheduledNotes": notes,
        "appointmentNotDue": False,
        "appointmentDeadline": "",
    }
    if moment is None:
        return base

    zone_name = tz_name or DEFAULT_COMPANY_TIMEZONE
    tz = resolve_tz(zone_name)
    now = now_utc or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    local = moment.astimezone(tz)

    # Date-only pickers/postponement notes store 00:00 UTC -> the promise is
    # "that day", so the courier is not late until the end of that Cairo day.
    date_only = (moment.hour, moment.minute, moment.second, moment.microsecond) == (0, 0, 0, 0)
    if date_only:
        deadline = datetime.combine(local.date(), time(23, 59, 59), tzinfo=tz)
        today_local = now.astimezone(tz).date()
        delta = (local.date() - today_local).days
        label = f"{weekday_ar(local.date())} {local.date().isoformat()} ({relative_day_ar(delta)})"
    else:
        deadline = moment
        labels = local_labels(moment, zone_name, now_utc=now)
        label = labels.get("localLabel") or local.strftime("%Y-%m-%d %H:%M")

    base.update({
        "scheduledDeliveryDate": moment.isoformat(),
        "scheduledDeliveryLabel": label,
        "appointmentNotDue": now < deadline,
        "appointmentDeadline": deadline.isoformat(),
    })
    return base


def appointment_from_messages(
    messages: list[Any] | None,
    *,
    now_utc: datetime | None = None,
    tz_name: str | None = None,
) -> dict[str, Any]:
    """Find the latest carrier postponement appointment inside shipment messages."""
    best_moment: datetime | None = None
    best_text = ""
    best_sort: float | None = None
    for idx, message in enumerate(messages or []):
        if isinstance(message, dict):
            text = (
                message.get("message")
                or message.get("content")
                or message.get("body")
                or message.get("text")
                or ""
            )
            created = (
                message.get("created_at")
                or message.get("createdAt")
                or message.get("sent_at")
                or message.get("time")
            )
            parsed_time = parse_datetime(created) if created else None
        else:
            text = message
            parsed_time = None
        parsed_date = parse_postponement_date(text)
        if parsed_date is None:
            continue
        sort_key = parsed_time.timestamp() if parsed_time else float(idx)
        if best_sort is None or sort_key >= best_sort:
            best_sort = sort_key
            best_moment = parsed_date
            best_text = str(text).strip()
    if best_moment is None:
        return appointment_info(None, now_utc=now_utc, tz_name=tz_name)
    return appointment_info(
        {
            "isScheduled": True,
            "scheduledDeliveryDate": best_moment,
            "scheduledNotes": best_text[:180],
        },
        now_utc=now_utc,
        tz_name=tz_name,
    )
