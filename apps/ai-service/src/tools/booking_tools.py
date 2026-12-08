from __future__ import annotations

from datetime import date as date_type, timedelta
from typing import Any

import structlog

from src.tools.backend_client import get_backend_client
from src.tools.datetime_labels import date_labels, now_in

logger = structlog.get_logger(__name__)

MALE_DAYS = {5, 0, 2}    # sat, sun, tue → actually sat=5, mon=0, wed=2 per Qaderon
FEMALE_DAYS = {6, 1, 3}  # sun, mon, wed → actually sun=6, tue=1, thu=3

AR_DAY_NAMES = {5: "السبت", 6: "الأحد", 0: "الإثنين", 1: "الثلاثاء", 2: "الأربعاء", 3: "الخميس", 4: "الجمعة"}


# ── booking_info ──

async def get_center_info(company_id: str) -> dict[str, Any]:
    """Merges branches + services + doctors into one response."""
    if not company_id:
        return {"error": "no company_id"}
    client = get_backend_client()
    branches = await client.get_booking_branches(company_id)
    services = await client.get_booking_services(company_id)
    doctors = await client.get_booking_doctors(company_id)

    # Build clean summary per branch
    summary = []
    for b in branches:
        gd = _try_parse_json(b.get("genderDays"))
        wd = _try_parse_json(b.get("workingDays"))
        male_days = [AR_DAY_NAMES.get(d2i(k), k) for k in (gd.get("male", []) if gd else [])]
        female_days = [AR_DAY_NAMES.get(d2i(k), k) for k in (gd.get("female", []) if gd else [])]
        phones = b.get("phones") if isinstance(b.get("phones"), list) else ([b.get("phone")] if b.get("phone") else [])
        summary.append({
            "id": b.get("id"), "name": b.get("name"), "address": b.get("address"),
            "phone": phones[0] if phones else "",
            "phones": phones,
            "male_days": male_days, "female_days": female_days,
            "hours": wd,
            "location": b.get("location"),
            "landmarkImage": b.get("landmarkImage"),
        })

    svc_list = []
    for s in services:
        if not s.get("isActive"):
            continue
        branch_services = s.get("branchServices", [])
        packages = []
        for bs in branch_services:
            bs_pkgs = bs.get("packages")
            if bs_pkgs:
                bn = bs.get("branch", {}).get("name", "")
                if isinstance(bs_pkgs, list):
                    for pkg in bs_pkgs:
                        entry = dict(pkg)
                        entry["branch"] = bn
                        packages.append(entry)
                else:
                    packages.append({"branch": bn, "packages_data": bs_pkgs})
        svc_list.append({
            "id": s.get("id"), "name": s.get("name"),
            "description": s.get("description"),
            "packages": packages,
        })

    doc_list = []
    for d in doctors:
        doc_list.append({"id": d.get("id"), "name": d.get("name"), "specialty": d.get("specialty")})

    return {"branches": summary, "services": svc_list, "doctors": doc_list, "total_branches": len(branches)}


# ── booking_slots ──

async def get_slots(company_id: str, date: str, gender: str = "") -> dict[str, Any]:
    if not company_id:
        return {"error": "no company_id"}
    client = get_backend_client()
    # "Today" must be the tenant's today, not the container's UTC date.
    tz_name = await client.get_company_timezone(company_id)
    today_local = now_in(tz_name).date()
    if not date:
        date = today_local.isoformat()
    labels = date_labels(date, today=today_local)
    branches = await client.get_booking_branches(company_id)
    if not branches:
        return {"slots": [], "message": "لا يوجد فروع"}
    # Pick branch with non-null genderDays; fallback to first
    branch = next((b for b in branches if b.get("genderDays")), branches[0])
    branch_id = branch.get("id", "")

    slots_raw = await client.get_booking_available_slots(company_id, branch_id, date)
    available = [s["startTime"] for s in slots_raw if s.get("available")]
    booked = [s["startTime"] for s in slots_raw if not s.get("available")]

    # Gender info
    gd = _try_parse_json(branch.get("genderDays"))
    try:
        day_idx = date_type.fromisoformat(date).weekday()
    except ValueError:
        day_idx = -1
    day_name = labels.get("weekday") or AR_DAY_NAMES.get(day_idx, str(day_idx))
    male_days = [d2i(k) for k in (gd.get("male", []) if gd else [])]
    female_days = [d2i(k) for k in (gd.get("female", []) if gd else [])]
    is_male_day = day_idx in male_days
    is_female_day = day_idx in female_days

    return {
        "date": date, "day": day_name,
        "weekday": day_name,
        "relativeDay": labels.get("relativeDay", ""),
        "available": available, "booked": booked,
        "is_male_day": is_male_day, "is_female_day": is_female_day,
        "note": "رجال" if is_male_day else ("سيدات" if is_female_day else "مغلق"),
    }


# ── booking_reserve ──

async def reserve_appointment(
    company_id: str,
    patient_name: str,
    patient_phone: str,
    gender: str = "",
    service_name: str = "",
    branch_name: str = "",
    appointment_date: str = "",
    appointment_time: str = "",
    agent_name: str | None = None
) -> dict[str, Any]:
    """Create an appointment using structured parameters."""
    if not company_id:
        return {"error": "no company_id"}
    if not patient_name or not patient_phone or not service_name:
        return {"error": "بيانات غير مكتملة. مطلوب: اسم المريض، الهاتف، والخدمة المطلوبة."}

    client = get_backend_client()

    name = patient_name.strip()
    phone = patient_phone.strip()
    date_str = appointment_date.strip() if appointment_date else ""
    time_str = appointment_time.strip() if appointment_time else ""

    # 1. Find branch — search by name if provided, else check if company has single or multiple branches
    branches = await client.get_booking_branches(company_id)
    if not branches:
        return {"success": False, "error": "لا توجد فروع متاحة للحجز حالياً."}

    branch = None
    avail_branch_names = [b.get("name") for b in branches if b.get("name")]
    if branch_name:
        branch_clean = branch_name.strip().lower().replace("ة", "ه").replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
        for b in branches:
            b_name = (b.get("name") or "").lower().replace("ة", "ه").replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
            if branch_clean in b_name or b_name in branch_clean:
                branch = b
                break
        if not branch:
            return {
                "success": False,
                "needs_branch": True,
                "error": f"الفرع '{branch_name}' غير مسجل. الفروع المتاحة هي: {', '.join(avail_branch_names)}",
                "message": f"عذراً، فرع '{branch_name}' غير مسجل لدينا. الفروع المتاحة: {', '.join(avail_branch_names)}. تحب تحجز في أي فرع منهم؟"
            }
    elif len(branches) == 1:
        branch = branches[0]
    else:
        # Multiple branches and no branch specified: Ask customer for branch!
        return {
            "success": False,
            "needs_branch": True,
            "error": "يرجى تحديد الفرع المطلوب للحجز.",
            "message": f"لدينا أكثر من فرع. يرجى تحديد الفرع المطلوب: ({', '.join(avail_branch_names)})."
        }

    branch_id = branch.get("id", "")
    branch_name = branch.get("name", "")

    # 2. Find service by name (partial match) — active only
    services = await client.get_booking_services(company_id)
    active_services = [s for s in services if s.get("isActive")]
    if not active_services:
        return {"success": False, "error": "لا توجد خدمات متاحة للحجز حالياً."}
    
    matched_svc = None
    if service_name:
        svc_clean = service_name.strip().lower().replace("ة", "ه").replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
        for s in active_services:
            s_name = (s.get("name") or "").lower().replace("ة", "ه").replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
            if svc_clean in s_name or s_name in svc_clean:
                matched_svc = s
                break
    
    if not matched_svc:
        avail_svc_names = [s.get("name") for s in active_services if s.get("name")]
        not_found_msg = f"الخدمة '{service_name}' غير متوفرة." if service_name else "يرجى تحديد الخدمة المطلوبة."
        return {
            "success": False,
            "needs_service": True,
            "error": f"{not_found_msg} الخدمات المتاحة هي: {', '.join(avail_svc_names)}",
            "message": f"{not_found_msg} تحب تحجز أي خدمة من الخدمات المتاحة؟ ({', '.join(avail_svc_names)})"
        }

    # 2.5 Verify service is offered in the selected branch
    branch_services = matched_svc.get("branchServices") or []
    if branch_services:
        is_in_branch = any(
            (bs.get("branchId") == branch_id or bs.get("branch", {}).get("id") == branch_id)
            for bs in branch_services
            if bs.get("isActive") is not False
        )
        if not is_in_branch:
            offering_branches = []
            for bs in branch_services:
                b_offered_name = bs.get("branch", {}).get("name")
                if not b_offered_name:
                    b_match = next((b for b in branches if b.get("id") == bs.get("branchId")), None)
                    if b_match:
                        b_offered_name = b_match.get("name")
                if b_offered_name and b_offered_name not in offering_branches:
                    offering_branches.append(b_offered_name)
            offer_str = f" الفروع المتاحة لهذه الخدمة: {', '.join(offering_branches)}." if offering_branches else ""
            return {
                "success": False,
                "error": f"خدمة '{matched_svc.get('name')}' غير متاحة في فرع '{branch_name}'.{offer_str}",
                "message": f"عذراً، خدمة '{matched_svc.get('name')}' غير متاحة في فرع '{branch_name}'.{offer_str} تحب تحجز في فرع آخر أو تختار خدمة ثانية؟"
            }

    service_id = matched_svc.get("id", "")
    service_label = matched_svc.get("name", "")

    # 3. Find doctor
    doctors = await client.get_booking_doctors(company_id, branch_id)
    doctor_id = doctors[0].get("id", "") if doctors else ""
    doctor_name = doctors[0].get("name", "") if doctors else ""

    # 4. Fallback for missing date — the tenant's today, not the container's UTC date
    tz_name = await client.get_company_timezone(company_id)
    today_local = now_in(tz_name).date()
    if not date_str:
        date_str = today_local.isoformat()

    # 5. Auto-correct year hallucination (LLMs often output stale years)
    if date_str and any(y in date_str for y in ("2024", "2025")):
        today = today_local
        date_str = date_str.replace("2024", str(today.year)).replace("2025", str(today.year))
        logger.info("auto_corrected_year", corrected_date=date_str, reason="LLM year hallucination")

    # 6. Gender inference + gender-day validation + auto-correct
    date_obj = date_type.fromisoformat(date_str)
    day_idx = date_obj.weekday()

    gd = _try_parse_json(branch.get("genderDays"))
    male_days_set = {d2i(k) for k in (gd.get("male", []) if gd else [])}
    female_days_set = {d2i(k) for k in (gd.get("female", []) if gd else [])}
    has_gender_days = bool(male_days_set or female_days_set)

    g = gender.upper().strip()
    if not g:
        logger.info("gender_missing_for_branch", branch=branch_name, name=name)

    if has_gender_days and g not in ("MALE", "M", "FEMALE", "F"):
        # Gender is required to validate the day but was not provided or is unclear.
        # Let the agent collect it via conversational slot-filling.
        return {
            "needs_gender": True,
            "message": "عذرًا، محتاج أعرف نوع المريض عشان أحدد اليوم المناسب في الفرع. هل حضرتك راجل ولا ست؟"
        }

    if g in ("MALE", "M"):
        valid_days = male_days_set
    elif g in ("FEMALE", "F"):
        valid_days = female_days_set
    else:
        valid_days = male_days_set | female_days_set

    original_date = date_str
    if day_idx not in valid_days and valid_days:
        d = date_obj
        for _ in range(14):
            d += timedelta(days=1)
            if d.weekday() in valid_days:
                date_str = d.isoformat(); day_idx = d.weekday(); break
        logger.warning("adjusted date for gender", original=original_date, new=date_str, gender=g)

    # 7. Find available time if not specified
    if not time_str:
        try:
            slots = await client.get_booking_available_slots(company_id, branch_id, date_str)
            avail = [s["startTime"] for s in slots if s.get("available")]
            if avail:
                time_str = avail[0]
            else:
                time_str = "10:00"
        except Exception:
            time_str = "10:00"

    # 8. Create appointment
    data = {
        "branchId": branch_id, "doctorId": doctor_id, "serviceId": service_id,
        "customerName": name, "customerPhone": phone, "customerGender": g,
        "appointmentDate": date_str, "startTime": time_str, "serviceName": service_label,
    }
    try:
        result = await client.create_booking_appointment(company_id, data, agent_name=agent_name)
    except Exception as e:
        err = str(e)
        if "محجوز بالفعل" in err or "متعارض" in err:
            return {"success": False, "error": f"الوقت {time_str} في {date_str} محجوز بالفعل. اختر وقت أو يوم آخر.", "date": date_str, "time": time_str}
        return {"success": False, "error": f"تعذر الحجز: {err}"}

    booked_labels = date_labels(date_str, today=today_local)
    return {
        "success": True,
        "appointment": result,
        "branch": branch_name,
        "service": service_label,
        "doctor": doctor_name,
        "date": date_str, "time": time_str,
        "patient": name, "phone": phone, "gender": g,
        "day_arabic": booked_labels.get("weekday") or AR_DAY_NAMES.get(day_idx, ""),
        "relativeDay": booked_labels.get("relativeDay", ""),
    }


# ── booking_status ──

async def appointment_status(company_id: str, appointment_id: str, action: str = "check") -> dict[str, Any]:
    if not company_id or not appointment_id:
        return {"error": "appointment_id required"}
    client = get_backend_client()
    if action == "cancel":
        return await client.cancel_booking_appointment(company_id, appointment_id, "")
    else:
        return await client.get_booking_appointment_details(company_id, appointment_id)


# ── helpers ──




def _try_parse_json(v: Any) -> dict[str, Any] | None:
    if isinstance(v, dict):
        return v
    if isinstance(v, str) and v.strip().startswith("{"):
        try:
            return __import__("json").loads(v)
        except Exception:
            pass
    return None


def d2i(day: str) -> int:
    """Day name/abbr to weekday index (mon=0)."""
    m = {"sat": 5, "sun": 6, "mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4}
    return m.get(day.lower()[:3], -1)
