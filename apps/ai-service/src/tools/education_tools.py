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
DEMO_EVENT_TYPES = ("DEMO", "WEBINAR", "CAMP")


def _event_offer(row: dict[str, Any]) -> dict[str, Any]:
    """What a parent is being offered: a free trial, a free webinar, or a paid camp with its price."""
    event_type = str(row.get("eventType") or "DEMO").upper()
    if event_type != "CAMP":
        return {"eventType": event_type, "isFree": True}
    return {"eventType": "CAMP", "isFree": False, "priceEGP": row.get("price")}


def _offer_payload(event_type: str | None, price: float | None) -> dict[str, Any]:
    """Validated eventType/price for the create and update tools; {'error': ...} when unusable."""
    kind = str(event_type or "").strip().upper()
    if not kind:
        return {"price": float(price)} if price else {}
    if kind not in DEMO_EVENT_TYPES:
        return {"error": f"نوع فعالية غير معروف: {event_type}. المسموح: {', '.join(DEMO_EVENT_TYPES)}"}
    if kind == "CAMP":
        return {"eventType": kind, "price": float(price)} if price else {"eventType": kind}
    return {"eventType": kind}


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


async def request_demo_day(
    company_id: str,
    student_name: str,
    phone: str,
    guardian_name: str = "",
    age: int | None = None,
    grade: str = "",
    location_preference: str = "ANY",
    branch_id: str = "",
    preferred_branch: str = "",
    notes: str = "",
    conversation_id: str | None = None,
) -> dict[str, Any]:
    """Record a Demo Day waitlist request when no upcoming Demo Day event exists.

    Creates/links the parent CRM lead, saves the request in the unified
    registrations tracking board, and alerts the center team automatically so
    they can confirm with the parent and schedule a session.
    """
    if not company_id:
        return {"error": "no company_id"}
    if not str(student_name or "").strip() or not str(phone or "").strip():
        return {"error": "بيانات غير مكتملة. مطلوب: اسم الطفل ورقم ولي الأمر."}

    payload: dict[str, Any] = {
        "studentName": str(student_name).strip(),
        "phone": str(phone).strip(),
    }
    if str(guardian_name or "").strip():
        payload["guardianName"] = str(guardian_name).strip()
    if age is not None and str(age).strip() != "":
        try:
            parsed_age = int(age)
            if 1 <= parsed_age <= 100:
                payload["age"] = parsed_age
        except (TypeError, ValueError):
            pass
    if str(grade or "").strip():
        payload["grade"] = str(grade).strip()
    if str(location_preference or "").strip():
        payload["locationPreference"] = str(location_preference).strip()
    if str(branch_id or "").strip():
        payload["branchId"] = str(branch_id).strip()
    if str(preferred_branch or "").strip():
        payload["preferredBranch"] = str(preferred_branch).strip()
    if str(notes or "").strip():
        payload["notes"] = str(notes).strip()
    if conversation_id:
        payload["conversationId"] = str(conversation_id)

    client = get_backend_client()
    try:
        result = await client.create_education_demo_day_request(company_id, payload)
    except BackendAPIError as exc:
        return {"error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("demo_day_request_failed", company_id=company_id, error=str(exc))
        return {"error": "تعذر تسجيل طلب الديمو داي، حاول تاني"}

    data = result.get("data") or {}
    return {
        "success": True,
        "already_requested": bool(result.get("alreadyRequested")),
        "request_id": data.get("id"),
        "student_name": data.get("studentName") or str(student_name).strip(),
        "phone": data.get("phone") or str(phone).strip(),
        "age": data.get("age"),
        "location_preference": data.get("locationPreference") or "ANY",
        "branch_name": data.get("branchName") or str(preferred_branch or "").strip(),
        "follow_up_status": data.get("followUpStatus") or "NEW",
        "staff_notified": bool(data.get("staffNotified")),
        "message": result.get("message") or "تم تسجيل طلب الديمو داي وإبلاغ الفريق للتواصل وتحديد الموعد.",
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
            **_event_offer(row),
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

    pending_requests: list[dict[str, Any]] = []
    try:
        raw_reqs = await client.get_education_demo_day_requests(company_id)
        for req_row in raw_reqs or []:
            pending_requests.append({
                "id": req_row.get("id"),
                "studentName": req_row.get("studentName", ""),
                "age": req_row.get("age"),
                "phone": req_row.get("phone", ""),
                "locationPreference": req_row.get("locationPreference") or "ANY",
                "branchName": req_row.get("branchName") or req_row.get("preferredBranch") or "",
                "followUpStatus": req_row.get("followUpStatus") or "NEW",
                "createdAt": req_row.get("createdAt"),
            })
    except Exception as exc:  # waitlist lookup failure must never hide demo-day events
        logger.debug("education_demo_requests_fetch_failed", company_id=company_id, error=str(exc))

    return {
        "events": events[: max(1, int(limit or 20))],
        "total": len(events),
        "pending_requests_count": len(pending_requests),
        "pending_requests": pending_requests[:15],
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
    event_type: str = "",
    price: float | None = None,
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
    offer = _offer_payload(event_type, price)
    if offer.get("error"):
        return offer
    if offer.get("eventType") == "CAMP" and not offer.get("price"):
        return {"error": "سعر الكامب مطلوب — اسأل الفريق عن السعر"}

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
        **offer,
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
    event_type: str | None = None,
    price: float | None = None,
) -> dict[str, Any]:
    """Patch a demo-day event. Only the fields the merchant actually named change.

    Text fields are sent only when non-empty: an LLM that echoes every schema
    field as "" must never blank a real title/link (the controller would write
    the empty string straight to the row).
    """
    if not company_id or not str(demo_day_id or "").strip():
        return {"error": "معرف فعالية الديمو داي مطلوب"}

    payload: dict[str, Any] = _offer_payload(event_type, price)
    if payload.get("error"):
        return payload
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
PACKAGE_TYPES = ("GROUP", "PRIVATE")


def _subject_age_range(description: str) -> str:
    """`المستوى 1 — أعمار 6-9 سنة` → `6-9` (empty when there is no range)."""
    match = _AGE_RANGE_RE.search(str(description or ""))
    return f"{match.group(1)}-{match.group(2)}" if match else ""


def _package_age_range(pkg: dict[str, Any]) -> str:
    """Resolve an age range from explicit ageFrom/ageTo fields or package text."""
    age_from = pkg.get("ageFrom") if pkg.get("ageFrom") is not None else pkg.get("age_from")
    age_to = pkg.get("ageTo") if pkg.get("ageTo") is not None else pkg.get("age_to")
    try:
        start = int(age_from) if age_from is not None and str(age_from).strip() != "" else None
    except (TypeError, ValueError):
        start = None
    try:
        end = int(age_to) if age_to is not None and str(age_to).strip() != "" else None
    except (TypeError, ValueError):
        end = None
    if start is not None and end is not None and start > 0 and end >= start:
        return f"{start}-{end}"
    if start is not None and start > 0:
        return f"{start}+"
    return _subject_age_range(pkg.get("description", "")) or _subject_age_range(pkg.get("name", ""))


def _concise_levels(subject_list: list[dict[str, Any]], limit: int | None) -> list[dict[str, Any]]:
    """Collapse subjects+packages into compact rows (one per level, or per age/price tier).

    Single-package levels stay one compact row (keeping existing catalogs lean).
    Multi-package programs (e.g. a seasonal camp with multiple age/price brackets
    under one subject) emit one row per package so no age bracket or price is hidden.
    """
    rows: list[dict[str, Any]] = []
    for subject in subject_list:
        name = str(subject.get("name") or "").strip()
        if not name:
            continue
        pkgs = list(subject.get("packages") or [])
        subject_ages = _subject_age_range(subject.get("description", ""))

        if len(pkgs) > 1:
            for pkg in pkgs:
                raw_price = pkg.get("price")
                price = int(raw_price) if isinstance(raw_price, (int, float)) and raw_price > 0 else None
                pkg_name = str(pkg.get("name") or "").strip()
                if pkg_name and name.lower() in pkg_name.lower():
                    label = pkg_name
                elif pkg_name:
                    label = f"{name} — {pkg_name}"
                else:
                    label = name
                rows.append(
                    {
                        "level": label,
                        "ages": _package_age_range(pkg) or subject_ages,
                        "price": price,
                        "hours": pkg.get("hours"),
                    }
                )
            continue

        priced = [
            (int(package["price"]), package.get("hours"))
            for package in pkgs
            if isinstance(package.get("price"), (int, float)) and package["price"] > 0
        ]
        price, hours = min(priced, key=lambda item: item[0]) if priced else (None, None)
        pkg_ages = _package_age_range(pkgs[0]) if pkgs else ""
        rows.append(
            {
                "level": name,
                "ages": subject_ages or pkg_ages,
                "price": price,
                "hours": hours,
            }
        )
    try:
        requested = int(limit) if limit else CONCISE_MAX_LEVELS
    except (TypeError, ValueError):
        requested = CONCISE_MAX_LEVELS
    return rows[: max(1, min(requested, CONCISE_MAX_LEVELS))]


def _validate_age_bounds(age_from: int | None, age_to: int | None) -> tuple[int | None, int | None, str | None]:
    """Validate optional age bounds (any custom range in 3..99 with age_from <= age_to)."""
    parsed_from: int | None = None
    parsed_to: int | None = None
    if age_from is not None and str(age_from).strip() != "":
        try:
            parsed_from = int(age_from)
        except (TypeError, ValueError):
            return None, None, "الحد الأدنى للسن (age_from) لازم يكون رقم صحيح"
        if not 3 <= parsed_from <= 99:
            return None, None, "الحد الأدنى للسن لازم يكون بين 3 و99 سنة"
    if age_to is not None and str(age_to).strip() != "":
        try:
            parsed_to = int(age_to)
        except (TypeError, ValueError):
            return None, None, "الحد الأقصى للسن (age_to) لازم يكون رقم صحيح"
        if not 3 <= parsed_to <= 99:
            return None, None, "الحد الأقصى للسن لازم يكون بين 3 و99 سنة"
    if parsed_from is not None and parsed_to is not None and parsed_from > parsed_to:
        return None, None, f"الفئة العمرية غير صالحة: السن من ({parsed_from}) أكبر من السن إلى ({parsed_to})"
    return parsed_from, parsed_to, None


async def create_subject(
    company_id: str,
    name: str,
    description: str = "",
    price: int = 0,
    approved: bool = False,
) -> dict[str, Any]:
    """Create a new education subject / program track (e.g. a seasonal camp).

    Owner-approved write tool: unapproved calls return an awaiting_approval
    draft without writing. Idempotent on active subject name (case-insensitive).
    """
    if not company_id:
        return {"success": False, "error": "no company_id"}
    clean_name = str(name or "").strip()
    if not clean_name:
        return {"success": False, "error": "اسم المادة أو المسار مطلوب"}
    try:
        parsed_price = int(price) if price is not None and str(price).strip() != "" else 0
    except (TypeError, ValueError):
        return {"success": False, "error": "السعر لازم يكون رقم صحيح"}
    if parsed_price < 0 or parsed_price > MAX_PACKAGE_PRICE:
        return {
            "success": False,
            "error": f"السعر خارج النطاق المسموح (0–{MAX_PACKAGE_PRICE} جنيه)",
        }
    clean_desc = str(description or "").strip()

    client = get_backend_client()
    try:
        subjects = await client.get_education_subjects(company_id)
    except Exception as exc:
        logger.debug("education_subjects_duplicate_check_failed", company_id=company_id, error=str(exc))
        subjects = []

    existing = next(
        (s for s in (subjects or []) if str(s.get("name") or "").strip().lower() == clean_name.lower()),
        None,
    )
    if existing:
        return {
            "success": True,
            "already_exists": True,
            "subject_id": existing.get("id"),
            "name": existing.get("name") or clean_name,
            "message": f"المسار/المادة «{existing.get('name') or clean_name}» موجودة بالفعل — يمكنك إضافة الباقات عليها مباشرة.",
        }

    payload: dict[str, Any] = {
        "company_id": company_id,
        "name": clean_name,
        "description": clean_desc,
        "price": parsed_price,
    }
    if not approved:
        return {
            "status": "awaiting_approval",
            "action_type": "education_subject_create",
            "action_args": payload,
            "company_id": company_id,
            "message": f"إنشاء المسار/المادة «{clean_name}» مستني اعتمادك.",
        }

    api_body: dict[str, Any] = {"name": clean_name, "price": parsed_price}
    if clean_desc:
        api_body["description"] = clean_desc

    try:
        result = await client.create_education_subject(company_id, api_body)
    except BackendAPIError as exc:
        return {"success": False, "error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("education_subject_create_failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": "تعذر إنشاء المسار/المادة، حاول تاني"}

    data = result.get("data") or {}
    try:
        from src.tools.repositories.audit_repository import log_agent_audit_event

        await log_agent_audit_event(
            company_id=company_id,
            action="EDUCATION_SUBJECT_CREATED",
            description=f"إنشاء مسار/مادة تعليمية جديدة: '{data.get('name') or clean_name}'",
            category="AI_AGENT",
            severity="LOW",
            metadata={"subject_id": data.get("id"), "name": clean_name, "price": parsed_price},
        )
    except Exception as exc:
        logger.warning("subject_create_audit_failed", error=str(exc))

    return {
        "success": True,
        "subject_id": data.get("id"),
        "name": data.get("name") or clean_name,
        "description": data.get("description") or clean_desc,
        "price": data.get("price", parsed_price),
    }


async def create_package(
    company_id: str,
    name: str,
    hours_count: float,
    price: int,
    session_duration: int = 60,
    subject_id: str = "",
    subject_name: str = "",
    description: str = "",
    age_from: int | None = None,
    age_to: int | None = None,
    package_type: str = "GROUP",
    duration_months: int | None = None,
    level_number: int | None = None,
    approved: bool = False,
) -> dict[str, Any]:
    """Create a new education package (monthly level, seasonal camp, or custom age tier).

    Supports any custom age range (age_from..age_to), independent seasonal programs
    (level_number=None, duration_months=None), and auto-resolving or creating a
    named subject/program track via ``subject_name`` when ``subject_id`` is omitted.
    Owner-approved write tool; idempotent on active package name + ages + level.
    """
    if not company_id:
        return {"success": False, "error": "no company_id"}
    clean_name = str(name or "").strip()
    if not clean_name:
        return {"success": False, "error": "اسم الباقة مطلوب"}

    try:
        hours = float(hours_count)
    except (TypeError, ValueError):
        return {"success": False, "error": "عدد الساعات لازم يكون رقم"}
    if hours <= 0 or hours > 1000:
        return {"success": False, "error": "عدد الساعات لازم يكون أكبر من 0 وحتى 1000 ساعة"}
    if hours.is_integer():
        hours = int(hours)

    try:
        sess_dur = 60 if session_duration is None or str(session_duration).strip() == "" else int(session_duration)
    except (TypeError, ValueError):
        return {"success": False, "error": "مدة الحصة بالدقائق لازم تكون رقم صحيح"}
    if not 15 <= sess_dur <= 600:
        return {"success": False, "error": "مدة الحصة لازم تكون بين 15 و600 دقيقة"}

    try:
        parsed_price = int(price)
    except (TypeError, ValueError):
        return {"success": False, "error": "السعر لازم يكون رقم صحيح"}
    if parsed_price < 0 or parsed_price > MAX_PACKAGE_PRICE:
        return {
            "success": False,
            "error": f"السعر خارج النطاق المسموح (0–{MAX_PACKAGE_PRICE} جنيه)",
        }

    parsed_age_from, parsed_age_to, age_err = _validate_age_bounds(age_from, age_to)
    if age_err:
        return {"success": False, "error": age_err}

    pkg_type = str(package_type or "GROUP").strip().upper()
    if pkg_type not in PACKAGE_TYPES:
        return {"success": False, "error": f"نوع الباقة لازم يكون GROUP أو PRIVATE (القيمة المرسلة: {package_type})"}

    parsed_duration_months: int | None = None
    if duration_months is not None and str(duration_months).strip() != "":
        try:
            parsed_duration_months = int(duration_months)
        except (TypeError, ValueError):
            return {"success": False, "error": "المدة بالشهور لازم تكون رقم صحيح"}
        if not 1 <= parsed_duration_months <= 24:
            return {"success": False, "error": "المدة بالشهور لازم تكون بين 1 و24 شهر"}

    parsed_level_number: int | None = None
    if level_number is not None and str(level_number).strip() != "":
        try:
            parsed_level_number = int(level_number)
        except (TypeError, ValueError):
            return {"success": False, "error": "رقم المستوى لازم يكون رقم صحيح"}
        if not 1 <= parsed_level_number <= 30:
            return {"success": False, "error": "رقم المستوى لازم يكون بين 1 و30"}

    clean_subject_id = str(subject_id or "").strip()
    clean_subject_name = str(subject_name or "").strip()
    clean_desc = str(description or "").strip()

    client = get_backend_client()
    subjects: list[dict[str, Any]] = []
    try:
        subjects = await client.get_education_subjects(company_id) or []
    except Exception as exc:
        logger.debug("education_subjects_fetch_failed", company_id=company_id, error=str(exc))

    resolved_subject_id = clean_subject_id
    resolved_subject_name = clean_subject_name
    if resolved_subject_id:
        matched = next((s for s in subjects if str(s.get("id")) == resolved_subject_id), None)
        if subjects and matched is None:
            return {
                "success": False,
                "error": "المسار/المادة غير موجودة — راجع subject_id من education_info (detailed) أو مرّر subject_name لإنشائها تلقائياً",
            }
        if matched:
            resolved_subject_name = str(matched.get("name") or resolved_subject_name)
    elif clean_subject_name:
        matched = next(
            (s for s in subjects if str(s.get("name") or "").strip().lower() == clean_subject_name.lower()),
            None,
        )
        if matched:
            resolved_subject_id = str(matched.get("id") or "")
            resolved_subject_name = str(matched.get("name") or clean_subject_name)

    # Idempotency guard: re-approving a draft or retrying must not duplicate an identical package.
    try:
        existing_packages = await client.get_education_packages(company_id) or []
    except Exception as exc:
        logger.debug("education_packages_duplicate_check_failed", company_id=company_id, error=str(exc))
        existing_packages = []

    for row in existing_packages:
        if row.get("isActive") is False:
            continue
        if str(row.get("name") or "").strip().lower() != clean_name.lower():
            continue
        if resolved_subject_id and str(row.get("subjectId") or "") != resolved_subject_id:
            continue
        # One camp has a package per age group (or level) under the same name.
        if any(
            wanted is not None and str(row.get(field)) != str(wanted)
            for field, wanted in (("ageFrom", parsed_age_from), ("ageTo", parsed_age_to), ("levelNumber", parsed_level_number))
        ):
            continue
        return {
            "success": True,
            "already_exists": True,
            "package_id": row.get("id"),
            "subject_id": row.get("subjectId"),
            "name": row.get("name") or clean_name,
            "price": row.get("price"),
            "ages": _package_age_range(row),
            "message": f"الباقة «{row.get('name') or clean_name}» موجودة بالفعل — مفيش إنشاء جديد.",
        }

    action_args: dict[str, Any] = {
        "company_id": company_id,
        "name": clean_name,
        "hours_count": hours,
        "session_duration": sess_dur,
        "price": parsed_price,
        "package_type": pkg_type,
    }
    if resolved_subject_id:
        action_args["subject_id"] = resolved_subject_id
    if resolved_subject_name:
        action_args["subject_name"] = resolved_subject_name
    if clean_desc:
        action_args["description"] = clean_desc
    if parsed_age_from is not None:
        action_args["age_from"] = parsed_age_from
    if parsed_age_to is not None:
        action_args["age_to"] = parsed_age_to
    if parsed_duration_months is not None:
        action_args["duration_months"] = parsed_duration_months
    if parsed_level_number is not None:
        action_args["level_number"] = parsed_level_number

    if not approved:
        age_txt = f" (أعمار {parsed_age_from}-{parsed_age_to})" if parsed_age_from and parsed_age_to else ""
        return {
            "status": "awaiting_approval",
            "action_type": "education_package_create",
            "action_args": action_args,
            "company_id": company_id,
            "message": (
                f"إنشاء باقة «{clean_name}»{age_txt} — {hours} ساعة بسعر {parsed_price} جنيه مستني اعتمادك."
            ),
        }

    created_new_subject = False
    if not resolved_subject_id and clean_subject_name:
        try:
            subj_res = await client.create_education_subject(
                company_id,
                {"name": clean_subject_name, "description": clean_desc, "price": 0},
            )
            subj_data = subj_res.get("data") or {}
            resolved_subject_id = str(subj_data.get("id") or "")
            resolved_subject_name = str(subj_data.get("name") or clean_subject_name)
            created_new_subject = bool(resolved_subject_id)
        except BackendAPIError as exc:
            # Handle race when merchant approves multiple age-tier drafts under the same new camp name.
            if exc.status_code == 409:
                refreshed = await client.get_education_subjects(company_id) or []
                matched = next(
                    (s for s in refreshed if str(s.get("name") or "").strip().lower() == clean_subject_name.lower()),
                    None,
                )
                if matched:
                    resolved_subject_id = str(matched.get("id") or "")
                    resolved_subject_name = str(matched.get("name") or clean_subject_name)
                else:
                    return {"success": False, "error": exc.message, "error_code": exc.error_code}
            else:
                return {"success": False, "error": exc.message, "error_code": exc.error_code}
        except Exception as exc:
            logger.warning("education_package_subject_create_failed", company_id=company_id, error=str(exc))
            return {"success": False, "error": "تعذر إنشاء المسار/المادة للباقة الجديدة، حاول تاني"}

    api_payload: dict[str, Any] = {
        "name": clean_name,
        "hoursCount": hours,
        "sessionDuration": sess_dur,
        "price": parsed_price,
        "packageType": pkg_type,
    }
    if resolved_subject_id:
        api_payload["subjectId"] = resolved_subject_id
    if clean_desc:
        api_payload["description"] = clean_desc
    if parsed_age_from is not None:
        api_payload["ageFrom"] = parsed_age_from
    if parsed_age_to is not None:
        api_payload["ageTo"] = parsed_age_to
    if parsed_duration_months is not None:
        api_payload["durationMonths"] = parsed_duration_months
    if parsed_level_number is not None:
        api_payload["levelNumber"] = parsed_level_number

    try:
        result = await client.create_education_package(company_id, api_payload)
    except BackendAPIError as exc:
        return {"success": False, "error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("education_package_create_failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": "تعذر إنشاء الباقة، حاول تاني"}

    data = result.get("data") or {}
    try:
        from src.tools.repositories.audit_repository import log_agent_audit_event

        await log_agent_audit_event(
            company_id=company_id,
            action="EDUCATION_PACKAGE_CREATED",
            description=f"إنشاء باقة تعليمية جديدة: '{data.get('name') or clean_name}' ({hours} ساعة — {parsed_price} جنيه)",
            category="AI_AGENT",
            severity="MEDIUM",
            metadata={
                "package_id": data.get("id"),
                "subject_id": data.get("subjectId") or resolved_subject_id,
                "hours_count": hours,
                "session_duration": sess_dur,
                "price": parsed_price,
                "age_from": parsed_age_from,
                "age_to": parsed_age_to,
                "package_type": pkg_type,
            },
        )
    except Exception as exc:
        logger.warning("package_create_audit_failed", error=str(exc))

    return {
        "success": True,
        "package_id": data.get("id"),
        "subject_id": data.get("subjectId") or resolved_subject_id,
        "subject_name": (data.get("subject") or {}).get("name") or resolved_subject_name,
        "created_subject": created_new_subject,
        "name": data.get("name") or clean_name,
        "hours_count": data.get("hoursCount", hours),
        "session_duration": data.get("sessionDuration", sess_dur),
        "price": data.get("price", parsed_price),
        "age_from": data.get("ageFrom", parsed_age_from),
        "age_to": data.get("ageTo", parsed_age_to),
        "ages": _package_age_range(data) or (f"{parsed_age_from}-{parsed_age_to}" if parsed_age_from and parsed_age_to else ""),
        "package_type": data.get("packageType", pkg_type),
    }


async def update_package(
    company_id: str,
    package_id: str,
    name: str | None = None,
    description: str | None = None,
    hours_count: float | None = None,
    session_duration: int | None = None,
    price: int | None = None,
    age_from: int | None = None,
    age_to: int | None = None,
    package_type: str | None = None,
    duration_months: int | None = None,
    level_number: int | None = None,
    is_active: bool | None = None,
    reason: str = "",
    approved: bool = False,
) -> dict[str, Any]:
    """Patch one education package's fields (name, description, hours, ages, price, status).

    Only explicitly supplied fields are sent so an LLM echoing empty strings
    cannot wipe existing data. Owner-approved write tool.
    """
    if not company_id:
        return {"success": False, "error": "no company_id"}
    clean_id = str(package_id or "").strip()
    if not clean_id:
        return {"success": False, "error": "package_id مطلوب"}

    client = get_backend_client()
    existing = await client.get_education_package(company_id, clean_id)
    if not existing:
        return {"success": False, "error": "الباقة غير موجودة — راجع package_id من education_info (detailed)"}

    patch: dict[str, Any] = {}
    if name is not None and str(name).strip():
        patch["name"] = str(name).strip()
    if description is not None and str(description).strip():
        patch["description"] = str(description).strip()
    if hours_count is not None and str(hours_count).strip() != "":
        try:
            hours = float(hours_count)
        except (TypeError, ValueError):
            return {"success": False, "error": "عدد الساعات لازم يكون رقم"}
        if hours <= 0 or hours > 1000:
            return {"success": False, "error": "عدد الساعات لازم يكون أكبر من 0 وحتى 1000 ساعة"}
        patch["hoursCount"] = int(hours) if hours.is_integer() else hours
    if session_duration is not None and str(session_duration).strip() != "":
        try:
            sess_dur = int(session_duration)
        except (TypeError, ValueError):
            return {"success": False, "error": "مدة الحصة بالدقائق لازم تكون رقم صحيح"}
        if not 15 <= sess_dur <= 600:
            return {"success": False, "error": "مدة الحصة لازم تكون بين 15 و600 دقيقة"}
        patch["sessionDuration"] = sess_dur
    if price is not None and str(price).strip() != "":
        try:
            parsed_price = int(price)
        except (TypeError, ValueError):
            return {"success": False, "error": "السعر لازم يكون رقم صحيح"}
        if parsed_price < 0 or parsed_price > MAX_PACKAGE_PRICE:
            return {
                "success": False,
                "error": f"السعر خارج النطاق المسموح (0–{MAX_PACKAGE_PRICE} جنيه)",
            }
        patch["price"] = parsed_price

    parsed_age_from, parsed_age_to, age_err = _validate_age_bounds(age_from, age_to)
    if age_err:
        return {"success": False, "error": age_err}
    effective_from = parsed_age_from if parsed_age_from is not None else existing.get("ageFrom")
    effective_to = parsed_age_to if parsed_age_to is not None else existing.get("ageTo")
    if effective_from is not None and effective_to is not None and int(effective_from) > int(effective_to):
        return {
            "success": False,
            "error": f"الفئة العمرية غير صالحة: السن من ({effective_from}) أكبر من السن إلى ({effective_to})",
        }
    if parsed_age_from is not None:
        patch["ageFrom"] = parsed_age_from
    if parsed_age_to is not None:
        patch["ageTo"] = parsed_age_to

    if package_type is not None and str(package_type).strip():
        pkg_type = str(package_type).strip().upper()
        if pkg_type not in PACKAGE_TYPES:
            return {"success": False, "error": f"نوع الباقة لازم يكون GROUP أو PRIVATE (القيمة المرسلة: {package_type})"}
        patch["packageType"] = pkg_type

    if duration_months is not None and str(duration_months).strip() != "":
        try:
            dm = int(duration_months)
        except (TypeError, ValueError):
            return {"success": False, "error": "المدة بالشهور لازم تكون رقم صحيح"}
        if not 1 <= dm <= 24:
            return {"success": False, "error": "المدة بالشهور لازم تكون بين 1 و24 شهر"}
        patch["durationMonths"] = dm

    if level_number is not None and str(level_number).strip() != "":
        try:
            lvl = int(level_number)
        except (TypeError, ValueError):
            return {"success": False, "error": "رقم المستوى لازم يكون رقم صحيح"}
        if not 1 <= lvl <= 30:
            return {"success": False, "error": "رقم المستوى لازم يكون بين 1 و30"}
        patch["levelNumber"] = lvl

    if is_active is not None:
        patch["isActive"] = bool(is_active)

    if not patch:
        return {
            "success": False,
            "error": "مفيش أي تعديل محدد — حدّد الحقل الجديد (الاسم/السعر/الساعات/السن/الوصف/الحالة)",
        }

    action_args: dict[str, Any] = {
        "company_id": company_id,
        "package_id": clean_id,
    }
    if "name" in patch:
        action_args["name"] = patch["name"]
    if "description" in patch:
        action_args["description"] = patch["description"]
    if "hoursCount" in patch:
        action_args["hours_count"] = patch["hoursCount"]
    if "sessionDuration" in patch:
        action_args["session_duration"] = patch["sessionDuration"]
    if "price" in patch:
        action_args["price"] = patch["price"]
    if "ageFrom" in patch:
        action_args["age_from"] = patch["ageFrom"]
    if "ageTo" in patch:
        action_args["age_to"] = patch["ageTo"]
    if "packageType" in patch:
        action_args["package_type"] = patch["packageType"]
    if "durationMonths" in patch:
        action_args["duration_months"] = patch["durationMonths"]
    if "levelNumber" in patch:
        action_args["level_number"] = patch["levelNumber"]
    if "isActive" in patch:
        action_args["is_active"] = patch["isActive"]
    if reason:
        action_args["reason"] = reason

    if not approved:
        return {
            "status": "awaiting_approval",
            "action_type": "education_package_update",
            "action_args": action_args,
            "company_id": company_id,
            "message": f"تعديل باقة «{existing.get('name', '')}» مستني اعتمادك.",
        }

    try:
        result = await client.update_education_package(company_id, clean_id, patch)
    except BackendAPIError as exc:
        return {"success": False, "error": exc.message, "error_code": exc.error_code}
    except Exception as exc:
        logger.warning("education_package_update_failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": "تعذر تعديل الباقة، حاول تاني"}

    data = result.get("data") or {}
    try:
        from src.tools.repositories.audit_repository import log_agent_audit_event

        await log_agent_audit_event(
            company_id=company_id,
            action="EDUCATION_PACKAGE_UPDATED",
            description=f"تعديل باقة تعليمية: '{data.get('name') or existing.get('name', '')}' ({', '.join(sorted(patch))})",
            category="AI_AGENT",
            severity="MEDIUM",
            metadata={"package_id": clean_id, "updated_fields": sorted(patch), "reason": reason},
        )
    except Exception as exc:
        logger.warning("package_update_audit_failed", error=str(exc))

    return {
        "success": True,
        "package_id": clean_id,
        "name": data.get("name") or existing.get("name", ""),
        "updated_fields": sorted(patch),
    }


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
                    **_event_offer(d),
                    # Venue must come from the event itself: a branch named in the
                    # soul is a different branch than the one the demo day is at.
                    "branchName": d.get("branchName") or "",
                    "room": d.get("room") or d.get("classroomName") or "",
                    "capacity": d.get("capacity", 20),
                    "spotsLeft": max(0, int(d.get("capacity", 20)) - int(d.get("totalAttendees", 0) or 0)),
                })
        upcoming_demo_days.sort(key=lambda x: x["scheduledAt"])
        # A run of paid camp dates must not push the free sessions out of the answer.
        free_sessions = [e for e in upcoming_demo_days if e["isFree"]][:3]
        paid_camps = [e for e in upcoming_demo_days if not e["isFree"]][:6]
        upcoming_demo_days = free_sessions + paid_camps
    except Exception as exc:
        logger.warning("education_demo_days_fetch_failed", company_id=company_id, error=str(exc))

    # Group active packages by active subject
    subject_list = []
    active_subjects = [s for s in (subjects or []) if s.get("isActive") is not False]
    active_packages = [p for p in (packages or []) if p.get("isActive") is not False]
    for s in active_subjects:
        subject_pkgs = [p for p in active_packages if p.get("subjectId") == s["id"]]
        pkg_list = []
        for p in subject_pkgs:
            item: dict[str, Any] = {
                "id": p["id"],
                "name": p.get("name", ""),
                "hours": p.get("hoursCount", 0),
                "session_duration_minutes": p.get("sessionDuration"),
                "price": p.get("price", 0),
            }
            ages = _package_age_range(p)
            if ages:
                item["ages"] = ages
            if p.get("ageFrom") is not None:
                item["age_from"] = int(p["ageFrom"])
            if p.get("ageTo") is not None:
                item["age_to"] = int(p["ageTo"])
            if p.get("description"):
                item["description"] = p["description"]
            if p.get("packageType"):
                item["package_type"] = p["packageType"]
            if p.get("durationMonths") is not None:
                item["duration_months"] = int(p["durationMonths"])
            if p.get("levelNumber") is not None:
                item["level_number"] = int(p["levelNumber"])
            pkg_list.append(item)
        subject_list.append({
            "id": s["id"],
            "name": s.get("name", ""),
            "description": s.get("description", ""),
            "packages": pkg_list,
        })

    normalized = str(response_format or "concise").strip().lower()
    waitlist_hint = (
        "لا توجد فعاليات ديمو داي مجانية قادمة مجدولة حالياً — يمكنك تسجيل طلب ديمو داي للعميل فوراً عبر أداة "
        "education_demo_day_request (اسم الطفل + السن + رقم ولي الأمر + الفرع المفضل أو أونلاين) "
        "وسيتواصل معه فريق المركز تلقائياً لتأكيد الموعد."
        if not any(e["isFree"] for e in upcoming_demo_days)
        else ""
    )
    if normalized == "detailed":
        result_detailed: dict[str, Any] = {
            "response_format": "detailed",
            "subjects": subject_list,
            "total_subjects": len(active_subjects),
            "upcoming_demo_days": upcoming_demo_days,
            "demo_day_waitlist_available": True,
            # Authoritative "today" in Egypt — the platform prompt clock is UTC.
            "now_cairo": now_cairo_label,
        }
        if waitlist_hint:
            result_detailed["demo_day_waitlist_note"] = waitlist_hint
        return result_detailed

    levels = _concise_levels(subject_list, limit)
    prices = [row["price"] for row in levels if row.get("price")]
    result_concise: dict[str, Any] = {
        "response_format": "concise",
        "now_cairo": now_cairo_label,
        "price_range": {
            "from": min(prices) if prices else None,
            "to": max(prices) if prices else None,
            "currency": "EGP",
        },
        "levels": levels,
        "upcoming_demo_days": upcoming_demo_days,
        "demo_day_waitlist_available": True,
        "note": (
            "كل صف هنا = مستوى أو فئة عمرية بسعرها. لتفاصيل الباقات "
            "(package_id وعدد الحصص ومدة الحصة) نادي نفس الأداة بـ response_format='detailed'."
        ),
    }
    if waitlist_hint:
        result_concise["demo_day_waitlist_note"] = waitlist_hint
    return result_concise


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


def _demo_lead_error(exc: BackendAPIError) -> dict[str, Any]:
    out: dict[str, Any] = {
        "success": False,
        "error": exc.message or "تعذر تنفيذ العملية",
        "error_code": exc.error_code,
    }
    if "matches" in (exc.details or {}):
        out["matches"] = exc.details.get("matches")
    return out


async def demo_lead_workload(company_id: str, user_id: str) -> dict[str, Any]:
    """Demo Day lead workload: open leads per employee plus the unassigned pool."""
    if not company_id:
        return {"success": False, "error": "no company_id"}
    client = get_backend_client()
    try:
        result = await client.get_education_demo_lead_workload(company_id, user_id)
    except BackendAPIError as exc:
        return _demo_lead_error(exc)
    except Exception as exc:
        logger.warning("demo_lead_workload_failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": "تعذر جلب توزيع ليدز الديمو داي، حاول تاني"}

    data = result.get("data") or {}
    tz_name = await client.get_company_timezone(company_id, DEFAULT_COMPANY_TIMEZONE)
    leads: list[dict[str, Any]] = []
    for row in data.get("unassignedLeads") or []:
        lead = dict(row)
        start = parse_datetime(lead.get("eventAt"))
        if start is not None:
            labels = local_labels(start, tz_name)
            lead["eventAt"] = labels.get("localLabel") or lead.get("eventAt")
            lead["eventAtIso"] = start.isoformat()
            lead["weekday"] = labels.get("weekday", "")
            lead["relativeDay"] = labels.get("relativeDay", "")
        leads.append(lead)
    return {
        "success": True,
        **data,
        "unassignedLeads": leads,
    }


async def _run_demo_lead_assign(
    company_id: str,
    user_id: str,
    *,
    from_employee: str = "",
    to_employees: list[str] | None = None,
    lead_ids: list[str] | None = None,
    count: int | None = None,
    dry_run: bool,
) -> dict[str, Any]:
    if not company_id:
        return {"success": False, "error": "no company_id"}
    if not user_id:
        return {
            "success": False,
            "error": "SIGN_IN_REQUIRED",
            "message": "توزيع الليدز متاح للمشرف من حسابه بس.",
        }
    payload: dict[str, Any] = {"dryRun": bool(dry_run)}
    clean_from = str(from_employee or "").strip()
    if clean_from:
        payload["fromEmployee"] = clean_from
    targets = [str(v).strip() for v in (to_employees or []) if str(v or "").strip()]
    if targets:
        payload["toEmployees"] = targets
    selected = [str(v).strip() for v in (lead_ids or []) if str(v or "").strip()]
    if selected:
        payload["leadIds"] = selected
    if count is not None:
        payload["count"] = int(count)

    client = get_backend_client()
    try:
        result = await client.assign_education_demo_leads(company_id, user_id, payload)
    except BackendAPIError as exc:
        return _demo_lead_error(exc)
    except Exception as exc:
        logger.warning("demo_lead_assign_failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": "تعذر توزيع ليدز الديمو داي، حاول تاني"}
    data = result.get("data") or {}
    return {"success": True, **data}


async def plan_demo_lead_assign(
    company_id: str,
    user_id: str,
    from_employee: str = "",
    to_employees: list[str] | None = None,
    lead_ids: list[str] | None = None,
    count: int | None = None,
) -> dict[str, Any]:
    """Dry run of the assignment: validates and returns the frozen plan for approval."""
    return await _run_demo_lead_assign(
        company_id,
        user_id,
        from_employee=from_employee,
        to_employees=to_employees,
        lead_ids=lead_ids,
        count=count,
        dry_run=True,
    )


async def assign_demo_leads(
    company_id: str,
    user_id: str,
    from_employee: str = "",
    to_employees: list[str] | None = None,
    lead_ids: list[str] | None = None,
    count: int | None = None,
) -> dict[str, Any]:
    """Run the approved Demo Day lead assignment."""
    return await _run_demo_lead_assign(
        company_id,
        user_id,
        from_employee=from_employee,
        to_employees=to_employees,
        lead_ids=lead_ids,
        count=count,
        dry_run=False,
    )


def apply_demo_lead_plan(
    arguments: dict[str, Any], plan: dict[str, Any]
) -> dict[str, Any]:
    """Pin the approved plan's resolved ids into the tool arguments."""
    updated = {
        k: v for k, v in arguments.items()
        if k not in ("from_employee", "to_employees", "lead_ids", "count")
    }
    action = str(plan.get("action") or "").upper()
    if action == "TRANSFER":
        source = plan.get("from") or {}
        updated["from_employee"] = source.get("id") or ""
        updated["to_employees"] = [
            str(t.get("id")) for t in (plan.get("to") or []) if t.get("id")
        ]
    elif action == "ASSIGN":
        updated["to_employees"] = [
            str(t.get("id")) for t in (plan.get("to") or []) if t.get("id")
        ]
        updated["lead_ids"] = [str(v) for v in (plan.get("leadIds") or [])]
    updated["plan_summary"] = str(plan.get("summary") or "")
    return updated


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
