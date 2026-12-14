from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote

import structlog

from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.datetime_labels import (
    DEFAULT_COMPANY_TIMEZONE,
    local_labels,
    parse_datetime,
    resolve_tz,
)

logger = structlog.get_logger(__name__)

DEMO_DAY_STATUSES = ("SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED")


def _local_to_utc(value: Any, tz_name: str) -> datetime | None:
    """Tenant-local `YYYY-MM-DDTHH:MM` (or ISO) → aware UTC instant.

    A naive input is read in the tenant's timezone, never in the server's:
    "5 العصر" typed by the merchant in Cairo must land at 15:00 UTC+2.
    """
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).strip())
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=resolve_tz(tz_name))
    return parsed.astimezone(timezone.utc)


async def book_demo_day(
    company_id: str,
    demo_day_id: str,
    student_name: str,
    phone: str,
    guardian_name: str = "",
    age: int | None = None,
    grade: str = "",
    notes: str = "",
    conversation_id: str | None = None,
) -> dict[str, Any]:
    """Register a child/parent on a demo day — customer, student, and attendee rows.

    The backend owns ownership/capacity/duplicate checks, so the agent must
    treat the returned flags as the only truth about the booking.
    """
    if not company_id:
        return {"error": "no company_id"}
    if not demo_day_id or not student_name.strip() or not phone.strip():
        return {"error": "بيانات غير مكتملة. مطلوب: فعالية الديمو داي، اسم الطفل، ورقم ولي الأمر."}

    payload: dict[str, Any] = {
        "studentName": student_name.strip(),
        "phone": phone.strip(),
    }
    if guardian_name.strip():
        payload["guardianName"] = guardian_name.strip()
    if age:
        payload["age"] = int(age)
    if grade.strip():
        payload["grade"] = grade.strip()
    if notes.strip():
        payload["notes"] = notes.strip()
    if conversation_id:
        payload["conversationId"] = str(conversation_id)

    client = get_backend_client()
    try:
        result = await client.book_education_demo_day(company_id, demo_day_id, payload)
    except BackendAPIError as exc:
        return {"error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("demo_day_book_failed", company_id=company_id, error=str(exc))
        return {"error": "تعذر تسجيل الحجز، حاول تاني"}

    data = result.get("data") or {}
    return {
        "success": True,
        "already_registered": bool(result.get("alreadyRegistered")),
        "attendee_id": data.get("id"),
        "student_name": data.get("studentName") or student_name.strip(),
        "demo_day_id": demo_day_id,
        "whatsapp_sent": bool(data.get("whatsappSent")),
    }


async def list_demo_days(
    company_id: str,
    status: str = "",
    include_past: bool = False,
    limit: int = 20,
) -> dict[str, Any]:
    """Every demo day of the center with the ids the create/update tools need.

    Customer-facing ``education_info`` only exposes the next three upcoming
    events; managing them needs the full board (past events included) plus the
    branch ids, otherwise the agent answers "مش لاقي الفعالية".
    """
    if not company_id:
        return {"error": "no company_id"}

    client = get_backend_client()
    tz_name = await client.get_company_timezone(company_id, DEFAULT_COMPANY_TIMEZONE)
    try:
        demo_days = await client.get_education_demo_days(company_id)
    except BackendAPIError as exc:
        return {"error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("demo_day_list_failed", company_id=company_id, error=str(exc))
        return {"error": "تعذر جلب فعاليات الديمو داي، حاول تاني"}

    wanted = str(status or "").strip().upper()
    now_utc = datetime.now(timezone.utc)
    events: list[dict[str, Any]] = []
    for row in demo_days or []:
        start = parse_datetime(row.get("scheduledAt"))
        if start is None:
            continue
        state = str(row.get("status") or "SCHEDULED").upper()
        if wanted and state != wanted:
            continue
        # An event ends when its duration is over, not when it starts: the
        # merchant must still find this morning's demo day at lunch time.
        duration = int(row.get("durationMinutes") or 60)
        is_past = start + timedelta(minutes=duration) < now_utc
        if is_past and not include_past:
            continue
        labels = local_labels(start, tz_name, now_utc=now_utc)
        capacity = int(row.get("capacity") or 0)
        registered = int(row.get("totalAttendees") or 0)
        events.append({
            "id": row.get("id"),
            "title": row.get("title", ""),
            "status": state,
            "scheduledAt": start.isoformat(),
            "scheduledAtCairo": labels.get("localLabel", ""),
            "weekday": labels.get("weekday", ""),
            "relativeDay": labels.get("relativeDay", ""),
            "durationMinutes": duration,
            "locationType": row.get("locationType") or "ONLINE",
            "branchId": row.get("branchId") or "",
            "branchName": row.get("branchName") or "",
            "classroomName": row.get("classroomName") or "",
            "room": row.get("room") or "",
            "capacity": capacity,
            "registered": registered,
            "spotsLeft": max(0, capacity - registered),
            "isPast": is_past,
        })
    events.sort(key=lambda event: event["scheduledAt"])

    branches: list[dict[str, Any]] = []
    try:
        for branch in await client.get_education_branches(company_id):
            branches.append({"id": branch.get("id"), "name": branch.get("name", "")})
    except Exception as exc:  # a branch-module outage must not hide the events
        logger.debug("education_branches_fetch_failed", company_id=company_id, error=str(exc))

    return {
        "events": events[: max(1, int(limit or 20))],
        "total": len(events),
        "branches": branches,
        "nowCairo": local_labels(now_utc, tz_name, now_utc=now_utc).get("localLabel", ""),
    }


def _coord(value: Any) -> float | None:
    """pg returns DOUBLE PRECISION as float, but JSON strings survive too."""
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _maps_search_url(name: str, address: str, city: str) -> str:
    """Shareable Maps link built from the branch address (no pin needed)."""
    query = " ".join(part.strip() for part in (name, address, city) if part and part.strip())
    return f"https://www.google.com/maps/search/?api=1&query={quote(query)}" if query else ""


def _branch_map_url(saved: Any, name: str, address: str, city: str) -> str:
    """Merchant's saved pin › a maps URL pasted in the address › generated search link."""
    saved_url = str(saved or "").strip()
    if saved_url:
        return saved_url
    # Merchants often paste the share link straight into the address field.
    for candidate in (address, city):
        value = str(candidate or "").strip()
        if value.startswith(("http://", "https://")):
            return value
    return _maps_search_url(name, address, city)


async def list_branches(company_id: str) -> dict[str, Any]:
    """Every branch of the center with its halls (classrooms) and map link.

    The demo-day payloads only carry a branch *name* per event, so "فروعكم فين
    وفيه قاعات إيه؟" had no data behind it. The branch module (not the event
    rows) is the single source of truth for venue ids, addresses and rooms.
    """
    if not company_id:
        return {"error": "no company_id"}

    client = get_backend_client()
    try:
        rows = await client.get_education_branches(company_id)
    except BackendAPIError as exc:
        return {"error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("education_branches_fetch_failed", company_id=company_id, error=str(exc))
        return {"error": "تعذر جلب فروع المركز، حاول تاني"}

    branches: list[dict[str, Any]] = []
    for row in rows or []:
        classrooms = [
            {
                "id": room.get("id", ""),
                "name": room.get("name", ""),
                "capacity": int(room.get("capacity") or 0),
                "type": str(room.get("type") or "THEORY").strip().upper(),
                "isActive": room.get("isActive") is not False,
            }
            for room in (row.get("classrooms") or [])
            if isinstance(room, dict)
        ]
        branch = {
            "id": row.get("id"),
            "name": row.get("name", ""),
            "city": row.get("city") or "",
            "address": row.get("address") or "",
            "phone": row.get("phone") or "",
            "workingHours": row.get("workingHours") or "",
            "isActive": row.get("isActive") is not False,
            "latitude": _coord(row.get("latitude")),
            "longitude": _coord(row.get("longitude")),
            # The link the merchant saved on the branch wins; otherwise the
            # address still yields a link, so "ابعتلي اللوكيشن" never dead-ends.
            "mapUrl": _branch_map_url(
                row.get("googleMapsUrl"),
                str(row.get("name") or ""),
                str(row.get("address") or ""),
                str(row.get("city") or ""),
            ),
            "classrooms": classrooms,
            # Only active halls can host a session; totals keep the agent from
            # promising capacity from a room the center already closed.
            "activeRooms": sum(1 for room in classrooms if room["isActive"]),
            "totalCapacity": sum(room["capacity"] for room in classrooms if room["isActive"]),
        }
        branches.append(branch)

    return {
        "branches": branches,
        "total_branches": len(branches),
        "total_active_rooms": sum(branch["activeRooms"] for branch in branches),
    }


async def send_branch_location(
    company_id: str,
    branch_id: str,
    phone: str,
    message: str = "",
) -> dict[str, Any]:
    """Send a real WhatsApp location pin for one branch to the customer.

    A pin needs coordinates, so a branch without ``latitude``/``longitude``
    fails with an actionable Arabic message (fill them in the branches page)
    instead of silently sending text.
    """
    if not company_id:
        return {"error": "no company_id"}
    if not str(branch_id or "").strip() or not str(phone or "").strip():
        return {"error": "لازم branch_id ورقم الموبايل عشان نبعت اللوكيشن"}

    client = get_backend_client()
    try:
        rows = await client.get_education_branches(company_id)
    except BackendAPIError as exc:
        return {"error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("education_branches_fetch_failed", company_id=company_id, error=str(exc))
        return {"error": "تعذر جلب فروع المركز، حاول تاني"}

    branch = next((row for row in rows or [] if str(row.get("id")) == str(branch_id).strip()), None)
    if branch is None:
        return {
            "error": "الفرع مش موجود — اختار branch_id من education_branches_list",
            "available_branches": [{"id": row.get("id"), "name": row.get("name", "")} for row in rows or []],
        }

    latitude = _coord(branch.get("latitude"))
    longitude = _coord(branch.get("longitude"))
    if latitude is None or longitude is None:
        return {
            "error": (
                f"فرع «{branch.get('name', '')}» ملوش إحداثيات محفوظة — "
                "سجّل خط العرض وخط الطول من صفحة الفروع والقاعات، وبعدها ابعت اللوكيشن"
            ),
            "missing_coordinates": True,
            "branch_id": branch.get("id"),
            "branch_name": branch.get("name", ""),
        }

    try:
        result = await client.send_whatsapp_location(
            company_id=company_id,
            phone=str(phone).strip(),
            latitude=latitude,
            longitude=longitude,
            name=str(branch.get("name") or ""),
            address=" ".join(
                part for part in (str(branch.get("address") or ""), str(branch.get("city") or "")) if part.strip()
            ),
            message=message,
        )
    except BackendAPIError as exc:
        return {"error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("education_branch_location_failed", company_id=company_id, error=str(exc))
        return {"error": "تعذر إرسال اللوكيشن على واتساب، حاول تاني"}

    return {
        "success": True,
        "sent": True,
        "branch": {"id": branch.get("id"), "name": branch.get("name", "")},
        "latitude": latitude,
        "longitude": longitude,
        "whatsapp": result.get("data", {}) if isinstance(result, dict) else {},
    }


async def create_demo_day(
    company_id: str,
    title: str,
    scheduled_at: str,
    duration_minutes: int = 60,
    capacity: int = 20,
    location_type: str = "ONLINE",
    meeting_link: str = "",
    branch_id: str = "",
    room: str = "",
    subject_id: str = "",
    description: str = "",
    notes: str = "",
) -> dict[str, Any]:
    """Create a demo-day event. ``scheduled_at`` is tenant-local wall time."""
    if not company_id:
        return {"error": "no company_id"}
    clean_title = str(title or "").strip()
    if not clean_title:
        return {"error": "عنوان الفعالية مطلوب"}
    # `or` would turn a real 0 into the default — an explicit zero is a client
    # error, not a silent fallback to 60 minutes / 20 seats.
    duration = 60 if duration_minutes is None or duration_minutes == "" else int(duration_minutes)
    if not 15 <= duration <= 480:
        return {"error": "مدة الفعالية لازم تكون بين 15 و480 دقيقة"}
    cap = 20 if capacity is None or capacity == "" else int(capacity)
    if not 1 <= cap <= 500:
        return {"error": "عدد المقاعد لازم يكون بين 1 و500"}

    client = get_backend_client()
    tz_name = await client.get_company_timezone(company_id, DEFAULT_COMPANY_TIMEZONE)
    start_utc = _local_to_utc(scheduled_at, tz_name)
    if start_utc is None:
        return {"error": "صيغة الموعد غير صحيحة — استخدم YYYY-MM-DDTHH:MM بتوقيت المركز (مثال: 2026-12-10T17:00)"}
    if start_utc <= datetime.now(timezone.utc) - timedelta(minutes=5):
        return {"error": "الموعد اللي اتبعت عدّى — لازم تاريخ ووقت في المستقبل"}

    location = "OFFLINE" if str(location_type or "").strip().upper() == "OFFLINE" else "ONLINE"
    payload: dict[str, Any] = {
        "title": clean_title,
        "scheduledAt": start_utc.isoformat(),
        "durationMinutes": duration,
        "capacity": cap,
        "locationType": location,
    }
    if location == "ONLINE":
        if str(meeting_link or "").strip():
            payload["meetingLink"] = str(meeting_link).strip()
    else:
        if str(branch_id or "").strip():
            payload["branchId"] = str(branch_id).strip()
        if str(room or "").strip():
            payload["room"] = str(room).strip()
    for key, value in (
        ("subjectId", subject_id),
        ("description", description),
        ("notes", notes),
    ):
        if str(value or "").strip():
            payload[key] = str(value).strip()

    # Idempotency guard: the approval card can be approved twice, the merchant
    # can repeat "اعمليها" after a proxy timeout, and the model can retry — all
    # of which used to create a second identical event. Same title + same start
    # (±1 min) on a non-cancelled event means "already there", not "create".
    # Best-effort (not transactional): the approval gate stays the single writer.
    existing_id = ""
    existing_start = None
    wanted_branch = str(branch_id or "").strip()
    try:
        for row in await client.get_education_demo_days(company_id):
            if str(row.get("status") or "").upper() == "CANCELLED":
                continue
            if str(row.get("title") or "").strip() != clean_title:
                continue
            # Same title at the same hour in another branch is a second session,
            # not a duplicate — only the exact same venue counts as "already there".
            if wanted_branch and str(row.get("branchId") or "").strip() != wanted_branch:
                continue
            row_start = parse_datetime(row.get("scheduledAt"))
            if row_start and abs((row_start - start_utc).total_seconds()) <= 60:
                existing_id = str(row.get("id") or "")
                existing_start = row_start
                break
    except Exception as exc:  # a failed read must never block a legitimate create
        logger.debug("demo_day_duplicate_check_failed", company_id=company_id, error=str(exc))

    if existing_id:
        labels = local_labels(existing_start, tz_name)
        return {
            "success": True,
            "already_exists": True,
            "demo_day_id": existing_id,
            "title": clean_title,
            "scheduledAtCairo": labels.get("localLabel", ""),
            "message": "نفس الفعالية موجودة بالفعل بنفس العنوان والموعد — مفيش إنشاء جديد",
        }

    try:
        result = await client.create_education_demo_day(company_id, payload)
    except BackendAPIError as exc:
        return {"error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("demo_day_create_failed", company_id=company_id, error=str(exc))
        return {"error": "تعذر إنشاء فعالية الديمو داي، حاول تاني"}

    data = result.get("data") or {}
    labels = local_labels(start_utc, tz_name)
    return {
        "success": True,
        "demo_day_id": data.get("id"),
        "title": data.get("title") or clean_title,
        "scheduledAt": start_utc.isoformat(),
        "scheduledAtCairo": labels.get("localLabel", ""),
        "weekday": labels.get("weekday", ""),
        "relativeDay": labels.get("relativeDay", ""),
        "durationMinutes": duration,
        "capacity": cap,
        "locationType": location,
    }


async def update_demo_day(
    company_id: str,
    demo_day_id: str,
    title: str | None = None,
    scheduled_at: str | None = None,
    duration_minutes: int | None = None,
    capacity: int | None = None,
    location_type: str | None = None,
    meeting_link: str | None = None,
    branch_id: str | None = None,
    room: str | None = None,
    status: str | None = None,
    description: str | None = None,
    notes: str | None = None,
) -> dict[str, Any]:
    """Patch a demo-day event. Only the fields the merchant actually named change.

    Text fields are sent only when non-empty: an LLM that echoes every schema
    field as "" must never blank a real title/link (the controller would write
    the empty string straight to the row).
    """
    if not company_id or not str(demo_day_id or "").strip():
        return {"error": "معرف فعالية الديمو داي مطلوب"}

    payload: dict[str, Any] = {}
    if title is not None and title.strip():
        payload["title"] = title.strip()
    if location_type is not None and location_type.strip():
        payload["locationType"] = "OFFLINE" if location_type.strip().upper() == "OFFLINE" else "ONLINE"
    if status is not None and status.strip():
        clean_status = status.strip().upper()
        if clean_status not in DEMO_DAY_STATUSES:
            return {"error": f"حالة غير معروفة: {status}. المسموح: {', '.join(DEMO_DAY_STATUSES)}"}
        payload["status"] = clean_status
    if capacity is not None:
        cap = int(capacity)
        if not 1 <= cap <= 500:
            return {"error": "عدد المقاعد لازم يكون بين 1 و500"}
        payload["capacity"] = cap
    if duration_minutes is not None:
        duration = int(duration_minutes)
        if not 15 <= duration <= 480:
            return {"error": "مدة الفعالية لازم تكون بين 15 و480 دقيقة"}
        payload["durationMinutes"] = duration
    for key, value in (
        ("meetingLink", meeting_link),
        ("branchId", branch_id),
        ("room", room),
        ("description", description),
        ("notes", notes),
    ):
        if value is not None and value.strip():
            payload[key] = value.strip()

    client = get_backend_client()
    tz_name = await client.get_company_timezone(company_id, DEFAULT_COMPANY_TIMEZONE)
    labels: dict[str, Any] = {}
    if scheduled_at is not None and scheduled_at.strip():
        start_utc = _local_to_utc(scheduled_at, tz_name)
        if start_utc is None:
            return {"error": "صيغة الموعد غير صحيحة — استخدم YYYY-MM-DDTHH:MM بتوقيت المركز"}
        still_running = payload.get("status") not in {"CANCELLED", "COMPLETED"}
        if still_running and start_utc <= datetime.now(timezone.utc) - timedelta(minutes=5):
            return {"error": "الموعد الجديد عدّى — محتاج تاريخ ووقت في المستقبل"}
        payload["scheduledAt"] = start_utc.isoformat()
        labels = local_labels(start_utc, tz_name)

    if not payload:
        return {"error": "مفيش أي تغيير محدد — قوللي الحقل الجديد (الموعد/السعة/الحالة/الفرع/العنوان)"}

    try:
        result = await client.update_education_demo_day(company_id, str(demo_day_id).strip(), payload)
    except BackendAPIError as exc:
        return {"error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("demo_day_update_failed", company_id=company_id, error=str(exc))
        return {"error": "تعذر تحديث فعالية الديمو داي، حاول تاني"}

    notification = ((result.get("data") or {}).get("changeNotification") or {})
    return {
        "success": True,
        "demo_day_id": str(demo_day_id).strip(),
        "updated_fields": sorted(payload),
        "scheduledAtCairo": labels.get("localLabel", ""),
        "weekday": labels.get("weekday", ""),
        "relativeDay": labels.get("relativeDay", ""),
        "attendees_notified": {
            "total": int(notification.get("total") or 0),
            "sent": int(notification.get("sent") or 0),
            "timeChanged": bool(notification.get("timeChanged")),
            "locationChanged": bool(notification.get("locationChanged")),
            "cancelled": bool(notification.get("cancelled")),
        },
    }


_AGE_RANGE_RE = re.compile(r"(\d{1,2})\s*[-–]\s*(\d{1,2})")

# One row per level is the whole point of the concise view; the cap only guards
# a runaway catalog, it is not a normal-case limit.
CONCISE_MAX_LEVELS = 60

# A package price outside this band is a typo or an attack, not a decision.
MIN_PACKAGE_PRICE = 50
MAX_PACKAGE_PRICE = 100_000


def _subject_age_range(description: str) -> str:
    """`المستوى 1 — أعمار 6-9 سنة` → `6-9` (empty when there is no range)."""
    match = _AGE_RANGE_RE.search(str(description or ""))
    return f"{match.group(1)}-{match.group(2)}" if match else ""


def _concise_levels(subject_list: list[dict[str, Any]], limit: int | None) -> list[dict[str, Any]]:
    """Collapse subjects+packages into one compact row per level (cheapest price)."""
    rows: list[dict[str, Any]] = []
    for subject in subject_list:
        priced = [
            (int(package["price"]), package.get("hours"))
            for package in (subject.get("packages") or [])
            if isinstance(package.get("price"), (int, float)) and package["price"] > 0
        ]
        price, hours = min(priced, key=lambda item: item[0]) if priced else (None, None)
        name = str(subject.get("name") or "").strip()
        if not name:
            continue
        rows.append(
            {
                "level": name,
                "ages": _subject_age_range(subject.get("description", "")),
                "price": price,
                "hours": hours,
            }
        )
    try:
        requested = int(limit) if limit else CONCISE_MAX_LEVELS
    except (TypeError, ValueError):
        requested = CONCISE_MAX_LEVELS
    return rows[: max(1, min(requested, CONCISE_MAX_LEVELS))]


async def update_package_price(
    company_id: str,
    package_id: str,
    new_price: int,
    reason: str = "",
    approved: bool = False,
) -> dict[str, Any]:
    """Change one package's monthly price — owner-approved, never free-running.

    The owner asked for a 800 → 900 change and the agent could only answer
    "عدّلها من صفحة الباقات". This closes that loop without letting a model
    move money on its own: the pipeline gates the call, and a direct execution
    returns an awaiting-approval payload instead of writing.
    """
    if not company_id:
        return {"success": False, "error": "no company_id"}
    if not package_id:
        return {"success": False, "error": "package_id مطلوب"}
    try:
        price = int(new_price)
    except (TypeError, ValueError):
        return {"success": False, "error": "السعر لازم يكون رقم صحيح"}
    if price < MIN_PACKAGE_PRICE or price > MAX_PACKAGE_PRICE:
        return {
            "success": False,
            "error": f"السعر خارج النطاق المسموح ({MIN_PACKAGE_PRICE}–{MAX_PACKAGE_PRICE} جنيه)",
        }

    client = get_backend_client()
    package = await client.get_education_package(company_id, package_id)
    if not package:
        return {"success": False, "error": "الباقة غير موجودة — راجع package_id من education_info (detailed)"}

    old_price = package.get("price")
    try:
        old_value = int(old_price)
    except (TypeError, ValueError):
        old_value = None

    if old_value == price:
        return {
            "success": True,
            "unchanged": True,
            "package_id": package_id,
            "name": package.get("name", ""),
            "price": price,
            "message": f"سعر الباقة مسجل بالفعل {price} جنيه — مفيش تغيير.",
        }

    payload = {
        "company_id": company_id,
        "package_id": package_id,
        "name": str(package.get("name") or ""),
        "old_price": old_value,
        "new_price": price,
        "reason": reason,
        "approved": True,
    }
    if not approved:
        return {
            "status": "awaiting_approval",
            "action_type": "education_package_update_price",
            "action_args": payload,
            "company_id": company_id,
            "message": (
                f"تغيير سعر «{package.get('name', '')}» من {old_value} لـ {price} جنيه مستني اعتمادك."
            ),
        }

    await client.update_education_package(company_id, package_id, {"price": price})

    try:
        from src.tools.repositories.audit_repository import log_agent_audit_event

        await log_agent_audit_event(
            company_id=company_id,
            action="EDUCATION_PACKAGE_PRICE_UPDATED",
            description=f"تغيير سعر الباقة '{package.get('name', '')}' من {old_value} لـ {price} جنيه",
            category="AI_AGENT",
            severity="MEDIUM",
            metadata={"package_id": package_id, "old_price": old_value, "new_price": price, "reason": reason},
        )
    except Exception as exc:  # never fail the price write on an audit hiccup
        logger.warning("package_price_audit_failed", error=str(exc))

    return {
        "success": True,
        "package_id": package_id,
        "name": package.get("name", ""),
        "old_price": old_value,
        "new_price": price,
    }


async def get_center_info(
    company_id: str,
    response_format: str = "concise",
    limit: int | None = None,
) -> dict[str, Any]:
    """Returns subjects + packages + upcoming demo days for an education center.

    Two views, one source:
      - ``concise`` (default): level → age band → price table. This is what an
        agent needs to answer "الأسعار بتبدأ من كام" without dragging package
        objects through the context window (2026-12-12 live incident: the
        result compactor kept only 3 of 16 subjects, so the price question
        became unanswerable while the data was there all along).
      - ``detailed``: the full subjects/packages payload (package_id, hours,
        session duration) for enrollment.
    """
    if not company_id:
        return {"error": "no company_id"}
    client = get_backend_client()

    subjects = await client.get_education_subjects(company_id)
    packages = await client.get_education_packages(company_id)

    # 2026-11-13: real demo days (replaces hardcoded schedule in agent souls).
    # Fail-soft: demo endpoint may be unavailable — the agent falls back to soul facts.
    upcoming_demo_days: list[dict[str, Any]] = []
    now_cairo_label: dict[str, Any] = {}
    try:
        from datetime import datetime, timezone

        from src.tools.datetime_labels import DEFAULT_COMPANY_TIMEZONE, local_labels, now_in, weekday_ar

        demo_days = await client.get_education_demo_days(company_id)
        now_utc = datetime.now(timezone.utc)
        now_local = now_in(DEFAULT_COMPANY_TIMEZONE, now_utc=now_utc)
        # Relative-day math is done here, not by the model: an LLM asked to turn
        # "2026-12-09" into "بكرة الأربع" answered "بكرة الثلاثاء" (2026-12-08 report).
        now_cairo_label = {
            "weekday": weekday_ar(now_local),
            "date": now_local.strftime("%Y-%m-%d"),
            "time": now_local.strftime("%I:%M %p"),
        }
        for d in demo_days:
            scheduled = d.get("scheduledAt")
            if not scheduled or d.get("status") in ("CANCELLED", "COMPLETED"):
                continue
            try:
                scheduled_dt = datetime.fromisoformat(str(scheduled).replace("Z", "+00:00"))
            except ValueError:
                continue
            if scheduled_dt >= now_utc:
                # 2026-11-14 TZ fix: present the slot in Egypt local time — the raw UTC ISO
                # made the agent say the wrong hour ("2 الظهر" for 16:00 Cairo).
                labels = local_labels(scheduled_dt, DEFAULT_COMPANY_TIMEZONE, now_utc=now_utc)
                upcoming_demo_days.append({
                    "id": d.get("id"),
                    "title": d.get("title", ""),
                    "scheduledAt": scheduled_dt.astimezone(timezone.utc).isoformat(),
                    "scheduledAtCairo": f"{labels.get('date', '')} {labels.get('time', '')} (توقيت مصر)",
                    "weekdayCairo": labels.get("weekday", ""),
                    "relativeDayCairo": labels.get("relativeDay", ""),
                    "durationMinutes": d.get("durationMinutes", 60),
                    "locationType": d.get("locationType", "ONLINE"),
                    # Venue must come from the event itself: a branch named in the
                    # soul is a different branch than the one the demo day is at.
                    "branchName": d.get("branchName") or "",
                    "room": d.get("room") or d.get("classroomName") or "",
                    "capacity": d.get("capacity", 20),
                    "spotsLeft": max(0, int(d.get("capacity", 20)) - int(d.get("totalAttendees", 0) or 0)),
                })
        upcoming_demo_days.sort(key=lambda x: x["scheduledAt"])
        upcoming_demo_days = upcoming_demo_days[:3]
    except Exception as exc:
        logger.warning("education_demo_days_fetch_failed", company_id=company_id, error=str(exc))

    # Group packages by subject
    subject_list = []
    for s in subjects:
        subject_pkgs = [p for p in packages if p.get("subjectId") == s["id"]]
        pkg_list = [{
            "id": p["id"], "name": p.get("name", ""),
            "hours": p.get("hoursCount", 0),
            "session_duration_minutes": p.get("sessionDuration"),
            "price": p.get("price", 0),
        } for p in subject_pkgs]
        subject_list.append({
            "id": s["id"], "name": s.get("name", ""),
            "description": s.get("description", ""),
            "packages": pkg_list,
        })

    normalized = str(response_format or "concise").strip().lower()
    if normalized == "detailed":
        return {
            "response_format": "detailed",
            "subjects": subject_list,
            "total_subjects": len(subjects),
            "upcoming_demo_days": upcoming_demo_days,
            # Authoritative "today" in Egypt — the platform prompt clock is UTC.
            "now_cairo": now_cairo_label,
        }

    levels = _concise_levels(subject_list, limit)
    prices = [row["price"] for row in levels if row.get("price")]
    return {
        "response_format": "concise",
        "now_cairo": now_cairo_label,
        "price_range": {
            "from": min(prices) if prices else None,
            "to": max(prices) if prices else None,
            "currency": "EGP",
        },
        "levels": levels,
        "upcoming_demo_days": upcoming_demo_days,
        "note": (
            "كل سعر هنا = أرخص باقة في المستوى. لتفاصيل الباقات "
            "(package_id وعدد الحصص ومدة الحصة) نادي نفس الأداة بـ response_format='detailed'."
        ),
    }


async def enroll_student(
    company_id: str,
    customer_phone: str,
    customer_name: str,
    student_name: str,
    student_grade: str = "",
    package_id: str = "",
    amount_paid: float = 0,
) -> dict[str, Any]:
    """Enroll a student. Creates customer + student if needed."""
    if not company_id:
        return {"error": "no company_id"}
    if not customer_phone or not student_name or not package_id:
        return {"error": "بيانات غير مكتملة. مطلوب: هاتف ولي الأمر، اسم الطالب، والباقة."}

    client = get_backend_client()

    # 1. Find or create customer by phone
    customers = await client.search_customers(company_id, customer_phone, limit=5)
    customer = None
    if customers:
        customer = next((c for c in customers if c.get("phone") == customer_phone), customers[0])

    if not customer:
        name_parts = customer_name.strip().split(" ", 1)
        first = name_parts[0] or customer_name
        last = name_parts[1] if len(name_parts) > 1 else ""
        customer_data = await client.create_customer(company_id, {
            "firstName": first, "lastName": last, "phone": customer_phone,
        })
        customer = customer_data if isinstance(customer_data, dict) else {}
        logger.info("created_customer_for_enrollment", phone=customer_phone, customer_id=customer.get("id"))

    customer_id = customer.get("id")
    if not customer_id:
        return {"error": "تعذر إنشاء ولي الأمر. حاول مرة أخرى."}

    # 2. Create student
    s_name_parts = student_name.strip().split(" ", 1)
    s_first = s_name_parts[0] or student_name
    s_last = s_name_parts[1] if len(s_name_parts) > 1 else ""
    student_data = await client.create_education_student(company_id, {
        "customerId": customer_id,
        "firstName": s_first,
        "lastName": s_last,
        "grade": student_grade,
    })
    student = student_data if isinstance(student_data, dict) else {}
    student_id = student.get("id")
    if not student_id:
        return {"error": "تعذر إنشاء الطالب. حاول مرة أخرى."}

    # 3. Get package details
    pkg = await client.get_education_package(company_id, package_id)
    if not pkg:
        return {"error": "الباقة غير موجودة"}

    # 4. Create enrollment (teacher assigned by admin later)
    enrollment_data = await client.create_education_enrollment(company_id, {
        "studentId": student_id,
        "packageId": package_id,
        "amountPaid": amount_paid or 0,
    })
    enrollment = enrollment_data if isinstance(enrollment_data, dict) else {}

    customer_name_display = f"{customer.get('firstName', '')} {customer.get('lastName', '')}".strip()
    return {
        "enrollment": enrollment,
        "student": {"id": student_id, "name": student_name},
        "customer": {"id": customer_id, "name": customer_name_display, "phone": customer_phone},
        "package": {"id": package_id, "name": pkg.get("name", ""), "hours": pkg.get("hoursCount", 0)},
    }


async def schedule_session(
    company_id: str,
    enrollment_id: str,
    scheduled_at: str,
    planned_duration: int = 60,
    topic: str = "",
) -> dict[str, Any]:
    """Schedule a session for an enrollment."""
    if not company_id or not enrollment_id or not scheduled_at:
        return {"error": "بيانات غير مكتملة. مطلوب: معرف التسجيل وموعد الحصة."}

    client = get_backend_client()

    # Verify enrollment exists and has remaining hours
    enrollment = await client.get_education_enrollment(company_id, enrollment_id)
    if not enrollment:
        return {"error": "التسجيل غير موجود"}
    if enrollment.get("remainingHours", 0) <= 0:
        return {"error": "رصيد الساعات منتهي. قم بشراء باقة جديدة."}

    # Create the session
    session_data = await client.create_education_session(company_id, {
        "enrollmentId": enrollment_id,
        "scheduledAt": scheduled_at,
        "plannedDuration": planned_duration,
        "topic": topic,
    })

    student = enrollment.get("student", {})
    subject = enrollment.get("package", {}).get("subject", {})
    teacher = enrollment.get("teacher", {})

    return {
        "session": session_data,
        "student_name": f"{student.get('firstName', '')} {student.get('lastName', '')}".strip(),
        "subject": subject.get("name", ""),
        "teacher": teacher.get("name", ""),
        "scheduled_at": scheduled_at,
        "duration": planned_duration,
        "remaining_hours": enrollment.get("remainingHours", 0),
    }


async def get_sessions_for_phone(
    company_id: str,
    phone: str,
    status: str = "",
) -> dict[str, Any]:
    """View sessions for a parent's phone number."""
    if not company_id:
        return {"error": "no company_id"}
    if not phone:
        return {"error": "رقم الهاتف مطلوب"}

    client = get_backend_client()

    # Find customer by phone
    customers = await client.search_customers(company_id, phone, limit=3)
    customer = next((c for c in customers if c.get("phone") == phone), None)
    if not customer:
        return {"sessions": [], "message": "لا يوجد ولي أمر بهذا الرقم"}

    customer_id = customer.get("id")

    # Get students for this customer
    students = await client.get_education_students(company_id, customer_id)
    if not students:
        return {"sessions": [], "message": "لا يوجد طلاب مسجلون لولي الأمر هذا"}

    student_ids = [s["id"] for s in students]
    student_map = {s["id"]: f"{s.get('firstName', '')} {s.get('lastName', '')}".strip() for s in students}

    # Get sessions for all students
    all_sessions = []
    for sid in student_ids:
        sessions = await client.get_education_sessions(company_id, sid, status)
        for sess in (sessions if isinstance(sessions, list) else []):
            sess["_student_name"] = student_map.get(sid, "")
        all_sessions.extend(sessions if isinstance(sessions, list) else [])

    all_sessions.sort(key=lambda x: x.get("scheduledAt", ""), reverse=True)

    return {
        "sessions": all_sessions,
        "customer_name": f"{customer.get('firstName', '')} {customer.get('lastName', '')}".strip(),
        "total": len(all_sessions),
    }


async def cancel_session(
    company_id: str,
    session_id: str,
) -> dict[str, Any]:
    """Cancel a scheduled session."""
    if not company_id or not session_id:
        return {"error": "معرف الحصة مطلوب"}

    client = get_backend_client()
    result = await client.cancel_education_session(company_id, session_id)
    return {"result": result, "message": "تم إلغاء الحصة بنجاح"}


async def get_funnel_stats(company_id: str, period: str = "all") -> dict[str, Any]:
    """Read-only conversion funnel & Demo Day attendance/conversion stats."""
    if not company_id:
        return {"error": "no company_id"}
    valid_period = period if period in ("all", "30d", "7d", "today") else "all"
    client = get_backend_client()
    data = await client.get_education_funnel_stats(company_id, period=valid_period)
    return {
        "period": valid_period,
        "funnel": data.get("funnel", {}),
        "conversion": data.get("conversion", {}),
        "repeat": data.get("repeat", {}),
    }


async def get_notification_rules(company_id: str, category: str = "") -> dict[str, Any]:
    """Read-only WhatsApp automation schedule/rules for education events."""
    if not company_id:
        return {"error": "no company_id"}
    client = get_backend_client()
    rows = await client.get_education_notification_schedule(company_id)
    if category:
        cat_lower = category.strip().lower()
        rows = [r for r in rows if str(r.get("category", "")).lower() == cat_lower]
    enabled_count = sum(1 for r in rows if r.get("enabled") is not False)
    return {
        "total": len(rows),
        "enabled": enabled_count,
        "disabled": len(rows) - enabled_count,
        "rules": rows,
    }


async def get_notification_logs(
    company_id: str,
    event_type: str = "",
    status: str = "",
    search: str = "",
    limit: int = 30,
) -> dict[str, Any]:
    """Read-only recent WhatsApp notification delivery logs with status breakdown."""
    if not company_id:
        return {"error": "no company_id"}
    client = get_backend_client()
    logs = await client.get_education_notification_logs(
        company_id,
        event_type=event_type,
        status=status,
        search=search,
        limit=limit,
    )
    counts: dict[str, int] = {}
    for row in logs:
        st = str(row.get("status") or ("SENT" if row.get("success") else "FAILED")).upper()
        counts[st] = counts.get(st, 0) + 1
    return {
        "total": len(logs),
        "status_breakdown": counts,
        "logs": [
            {
                "eventType": r.get("eventType"),
                "recipientPhone": r.get("recipientPhone"),
                "status": r.get("status"),
                "success": r.get("success"),
                "reason": r.get("reason") or r.get("failureReason"),
                "createdAt": r.get("createdAt"),
                "deliveredAt": r.get("deliveredAt"),
                "readAt": r.get("readAt"),
            }
            for r in logs
        ],
    }
