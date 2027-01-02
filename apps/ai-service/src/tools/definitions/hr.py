from __future__ import annotations

import json
import re
from calendar import monthrange
from datetime import date, datetime, timedelta
from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

import src.db.session as _db_mod
from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.datetime_labels import now_in, parse_datetime, resolve_tz
from src.tools.repositories.hr_repository import HrRepository
from src.tools.facts import ToolFacts


def _format_hhmm(value: Any, tz_name: str = "Africa/Cairo") -> str:
    """Format an ISO timestamp, datetime, or HH:MM string into local HH:MM."""
    if value is None or value == "":
        return ""
    if not isinstance(value, datetime):
        s = str(value).strip()
        if not s:
            return ""
        if re.fullmatch(r"\d{2}:\d{2}(:\d{2})?", s):
            return s[:5]
    dt = parse_datetime(value)
    if dt is not None:
        return dt.astimezone(resolve_tz(tz_name)).strftime("%H:%M")
    return str(value)[:5]


# ═══════════════════════════════════════════════════════════════════════════════
# 1. Profile Tool
# ═══════════════════════════════════════════════════════════════════════════════

class HrMyProfileInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")
    employee_id: str | None = Field(default=None, description="Employee ID if known")


async def hr_my_profile(input_data: HrMyProfileInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "company_id is required"}

    user_id = input_data.user_id or ""
    if not user_id:
        return {"error": "معرف الموظف غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        emp = await repo.get_employee(company_id, user_id=user_id)

    if not emp:
        return {"error": "لم يتم العثور على سجل وظيفي مرتبط بهذا الحساب"}

    if input_data.employee_id and input_data.employee_id != emp["id"]:
        return {"error": "غير مصرح بالوصول لبيانات موظف آخر"}

    return {
        "found": True,
        "employee_id": emp["id"],
        "employee_number": emp["employeeNumber"],
        "name": f"{emp['firstName']} {emp['lastName']}".strip(),
        "department": emp.get("departmentName") or "غير محدد",
        "manager": emp.get("managerName") or "غير محدد",
        "contract_type": emp.get("contractType") or "FULL_TIME",
        "hire_date": str(emp.get("hireDate") or "")[:10],
        "work_location": emp.get("workLocation") or "المقر الرئيسي",
        "status": emp.get("status") or "ACTIVE",
    }


def _format_hr_my_profile(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"
    return (
        f"بيانات الموظف: {res['name']} (كود: {res['employee_number']})\n"
        f"- القسم: {res['department']}\n"
        f"- المدير المباشر: {res['manager']}\n"
        f"- تاريخ التعيين: {res['hire_date']}\n"
        f"- نوع العقد: {res['contract_type']}"
    )


hr_my_profile_tool = FunctionTool(
    name="hr_my_profile",
    description="استعلام عن الملف الوظيفي والبيانات الإدارية الرسمية للموظف المتصل (القسم، المدير المباشر، وتاريخ التعيين).",
    func=hr_my_profile,
    input_model=HrMyProfileInput,
    format_result=_format_hr_my_profile,
    facts=ToolFacts("ملف الموظف", "read", unlockable=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 2. Attendance Tool
# ═══════════════════════════════════════════════════════════════════════════════

class HrMyAttendanceInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")
    limit: int = Field(default=7, description="عدد الأيام السابقة للاستعلام (افتراضياً 7)")


async def hr_my_attendance(input_data: HrMyAttendanceInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    user_id = input_data.user_id or ""
    if not company_id or not user_id:
        return {"error": "معرف الشركة أو الموظف غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        data = await repo.get_my_attendance(company_id, user_id=user_id, limit=input_data.limit)

    return data


def _format_hr_my_attendance(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    today = res.get("today")
    recent = res.get("recent") or []

    lines = []
    if today:
        check_in = str(today.get("checkIn") or "")[11:16] or "لم يسجل"
        check_out = str(today.get("checkOut") or "")[11:16] or "لم يسجل بعد"
        hours = today.get("workHours") or 0
        late = today.get("lateMinutes") or 0
        lines.append(f"سجل اليوم: حضور {check_in} | انصراف {check_out} | ساعات عمل: {hours} ساعة | تأخير: {late} دقيقة")
    else:
        lines.append("سجل اليوم: لم يتم تسجيل حضور اليوم بعد.")

    if recent:
        lines.append(f"سجل آخر {len(recent)} أيام عمل مسجلة:")
        for r in recent[:5]:
            d = str(r.get("date") or "")[:10]
            status = r.get("status") or "PRESENT"
            h = r.get("workHours") or 0
            lines.append(f"- {d}: {status} ({h} ساعة)")

    return "\n".join(lines)


hr_my_attendance_tool = FunctionTool(
    name="hr_my_attendance",
    description="استعلام الموظف عن بصمة حضوره وانصرافه اليومية وسجل ساعات العمل والتأخيرات المسجلة في الأيام السابقة.",
    func=hr_my_attendance,
    input_model=HrMyAttendanceInput,
    format_result=_format_hr_my_attendance,
    facts=ToolFacts("حضور الموظف", "read", unlockable=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 3. Leave Balance Tool
# ═══════════════════════════════════════════════════════════════════════════════

class HrLeaveBalanceInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")
    employee_id: str | None = Field(default=None, description="Employee ID if known")


async def hr_leave_balance(input_data: HrLeaveBalanceInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    user_id = input_data.user_id or ""
    if not user_id:
        return {"error": "معرف الموظف غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        emp = await repo.get_employee(company_id, user_id=user_id)
        if not emp:
            return {"error": "لم يتم العثور على سجل الموظف"}

        if input_data.employee_id and input_data.employee_id != emp["id"]:
            return {"error": "غير مصرح بالوصول لبيانات موظف آخر"}

        balance = await repo.get_leave_balance(
            company_id,
            employee_id=emp["id"],
            user_id=emp.get("userId") or user_id,
        )

    if not balance:
        return {"error": "تعذر استخراج بيانات رصيد الإجازات"}

    return {
        "employee_name": f"{emp['firstName']} {emp['lastName']}".strip(),
        **balance,
    }


def _format_hr_leave_balance(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    annual_total = int(res.get("annual_total", 0) or 0)
    annual_taken = int(res.get("annual_taken", 0) or 0)
    annual_bal = res.get("annual_balance", res.get("annual_remaining"))
    if annual_bal is None:
        annual_bal = max(0, annual_total - annual_taken)

    sick_total = int(res.get("sick_total", 0) or 0)
    sick_taken = int(res.get("sick_taken", 0) or 0)
    sick_bal = res.get("sick_balance", res.get("sick_remaining"))
    if sick_bal is None:
        sick_bal = max(0, sick_total - sick_taken)

    emergency_total = int(res.get("emergency_total", 0) or 0)
    emergency_taken = int(res.get("emergency_taken", 0) or 0)
    emergency_bal = res.get("emergency_balance", res.get("emergency_remaining"))
    if emergency_bal is None:
        emergency_bal = max(0, emergency_total - emergency_taken)

    return (
        f"أرصدة إجازات الزميل/ة {res.get('employee_name', '')}:\n"
        f"- الإجازات السنوية: إجمالي {annual_total} يوم | مستهلك {annual_taken} يوم | متبقي {annual_bal} يوم.\n"
        f"- الإجازات المرضية: إجمالي {sick_total} يوم | مستهلك {sick_taken} يوم | متبقي {sick_bal} يوم.\n"
        f"- الإجازات العارضة: إجمالي {emergency_total} يوم | مستهلك {emergency_taken} يوم | متبقي {emergency_bal} يوم."
    )


hr_leave_balance_tool = FunctionTool(
    name="hr_leave_balance",
    description="فحص رصيد الإجازات السنوية والمرضية والعارضة المتبقية للموظف قبل تقديم أي طلب إجازة رسمي.",
    func=hr_leave_balance,
    input_model=HrLeaveBalanceInput,
    format_result=_format_hr_leave_balance,
    facts=ToolFacts("رصيد الإجازات", "read", unlockable=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 4. Leave Request Create Tool
# ═══════════════════════════════════════════════════════════════════════════════

class HrLeaveRequestCreateInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")
    employee_id: str | None = Field(default=None, description="Employee ID if known")
    leave_type: str = Field(..., description="نوع الإجازة: ANNUAL, SICK, EMERGENCY, UNPAID, MATERNITY, PATERNITY, BEREAVEMENT, MARRIAGE")
    start_date: str = Field(..., description="تاريخ بداية الإجازة بصيغة YYYY-MM-DD")
    end_date: str = Field(..., description="تاريخ نهاية الإجازة بصيغة YYYY-MM-DD")
    reason: str = Field(..., description="سبب الإجازة بوضوح")


async def hr_leave_request_create(input_data: HrLeaveRequestCreateInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    user_id = input_data.user_id or ""
    if not user_id:
        return {"error": "معرف الموظف غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        emp = await repo.get_employee(company_id, user_id=user_id)
        if not emp:
            return {"error": "لم يتم العثور على سجل الموظف لربط الطلب به"}

        if input_data.employee_id and input_data.employee_id != emp["id"]:
            return {"error": "غير مصرح بالوصول لبيانات موظف آخر"}

        uid = emp.get("userId") or user_id or emp["id"]

    client = get_backend_client()
    payload = {
        "employeeId": uid,
        "type": input_data.leave_type.upper(),
        "startDate": input_data.start_date,
        "endDate": input_data.end_date,
        "reason": input_data.reason,
    }
    try:
        res = await client.create_hr_leave_request(company_id=company_id, payload=payload)
    except BackendAPIError as exc:
        return {"error": exc.message, "code": exc.error_code}
    except Exception as exc:
        return {"error": str(exc)}

    leave_obj = res.get("leave") or res.get("data") or res
    req_id = leave_obj.get("id") or res.get("request_id") or ""
    status = leave_obj.get("status") or "PENDING"
    total_days = leave_obj.get("totalDays") or leave_obj.get("total_days")
    if total_days is None:
        try:
            from datetime import datetime
            d1 = datetime.strptime(input_data.start_date, "%Y-%m-%d").date()
            d2 = datetime.strptime(input_data.end_date, "%Y-%m-%d").date()
            total_days = max(1, (d2 - d1).days + 1)
        except Exception:
            total_days = 1

    return {
        "request_id": str(req_id),
        "leave_type": input_data.leave_type.upper(),
        "start_date": input_data.start_date,
        "end_date": input_data.end_date,
        "start_weekday": _weekday_label(input_data.start_date),
        "end_weekday": _weekday_label(input_data.end_date),
        "total_days": total_days,
        "status": status,
    }


def _weekday_label(date_str: Any) -> str:
    """Arabic weekday for YYYY-MM-DD — the model must never derive it."""
    try:
        from src.tools.datetime_labels import weekday_ar

        return weekday_ar(date.fromisoformat(str(date_str)[:10]))
    except Exception:
        return ""


def _format_hr_leave_request_create(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تعذر تسجيل طلب الإجازة: {res['error']}"

    start_day = res.get("start_weekday") or ""
    end_day = res.get("end_weekday") or ""
    return (
        f"تم تسجيل طلب الإجازة بنجاح برقم قيد ({str(res.get('request_id', ''))[:8]}…).\n"
        f"- النوع: {res.get('leave_type')}\n"
        f"- الفترة: من {start_day} {res.get('start_date')} إلى {end_day} {res.get('end_date')} "
        f"(إجمالي {res.get('total_days')} يوم).\n"
        f"- الحالة: معلق (PENDING) وبانتظار اعتماد المدير المباشر."
    )


hr_leave_request_create_tool = FunctionTool(
    name="hr_leave_request_create",
    description="إنشاء وتوثيق طلب إجازة رسمي جديد في قاعدة البيانات للموظف بعد استيفاء البيانات والحصول على تأكيده الصريح.",
    func=hr_leave_request_create,
    input_model=HrLeaveRequestCreateInput,
    format_result=_format_hr_leave_request_create,
    facts=ToolFacts("طلب إجازة", "approval"),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 5. Permission Request Create Tool
# ═══════════════════════════════════════════════════════════════════════════════

class HrPermissionRequestCreateInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")
    employee_id: str | None = Field(default=None, description="Employee ID if known")
    date: str = Field(..., description="تاريخ الإذن بصيغة YYYY-MM-DD")
    start_time: str = Field(..., description="وقت بداية الإذن بصيغة HH:mm")
    end_time: str = Field(..., description="وقت نهاية الإذن بصيغة HH:mm")
    reason: str = Field(..., description="سبب الاستئذان")
    permission_type: str = Field(default="NON_DEDUCTIBLE", description="نوع الإذن: DEDUCTIBLE, NON_DEDUCTIBLE, FIXED_HOURS, COMPENSATORY")


async def hr_permission_request_create(input_data: HrPermissionRequestCreateInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    user_id = input_data.user_id or ""
    if not user_id:
        return {"error": "معرف الموظف غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        emp = await repo.get_employee(company_id, user_id=user_id)
        if not emp:
            return {"error": "لم يتم العثور على سجل الموظف"}

        if input_data.employee_id and input_data.employee_id != emp["id"]:
            return {"error": "غير مصرح بالوصول لبيانات موظف آخر"}

        uid = emp.get("userId") or user_id or emp["id"]

    client = get_backend_client()
    payload = {
        "employeeId": uid,
        "date": input_data.date,
        "startTime": input_data.start_time,
        "endTime": input_data.end_time,
        "reason": input_data.reason,
        "type": input_data.permission_type,
    }
    try:
        res = await client.create_hr_permission_request(company_id=company_id, payload=payload)
    except BackendAPIError as exc:
        return {"error": exc.message, "code": exc.error_code}
    except Exception as exc:
        return {"error": str(exc)}

    perm_obj = res.get("data") or res.get("permission") or res
    req_id = perm_obj.get("id") or res.get("request_id") or ""
    status = perm_obj.get("status") or "PENDING"
    total_hours = perm_obj.get("totalHours") or perm_obj.get("total_hours")
    if total_hours is None:
        try:
            from datetime import datetime
            t1 = datetime.strptime(input_data.start_time, "%H:%M")
            t2 = datetime.strptime(input_data.end_time, "%H:%M")
            total_hours = max(0.5, round((t2 - t1).total_seconds() / 3600.0, 2))
        except Exception:
            total_hours = 1.0

    return {
        "request_id": str(req_id),
        "date": input_data.date,
        "weekday": _weekday_label(input_data.date),
        "start_time": input_data.start_time,
        "end_time": input_data.end_time,
        "total_hours": float(total_hours),
        "status": status,
    }


def _format_hr_permission_request_create(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تعذر تسجيل طلب الإذن: {res['error']}"

    return (
        f"تم تسجيل طلب الإذن الساعي بنجاح.\n"
        f"- التاريخ: {res.get('weekday') or ''} {res.get('date')}\n"
        f"- الوقت: من {res.get('start_time')} حتى {res.get('end_time')} (المدة: {res.get('total_hours')} ساعة).\n"
        f"- الحالة: معلق (PENDING) وبانتظار اعتماد الإدارة."
    )


hr_permission_request_create_tool = FunctionTool(
    name="hr_permission_request_create",
    description="إنشاء ورفع طلب إذن ساعي رسمي (تأخير صباحي أو خروج مبكر) بعد تأكيد تفاصيله ومبرراته مع الموظف.",
    func=hr_permission_request_create,
    input_model=HrPermissionRequestCreateInput,
    format_result=_format_hr_permission_request_create,
    facts=ToolFacts("طلب إذن", "approval"),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 6. Requests Status Tool
# ═══════════════════════════════════════════════════════════════════════════════

class HrRequestsStatusInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")
    employee_id: str | None = Field(default=None, description="Employee ID if known")
    limit: int = Field(default=5, description="عدد الطلبات الأخيرة المراد استعراضها")


async def hr_requests_status(input_data: HrRequestsStatusInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    user_id = input_data.user_id or ""
    if not user_id:
        return {"error": "معرف الموظف غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        emp = await repo.get_employee(company_id, user_id=user_id)
        if not emp:
            return {"error": "لم يتم العثور على سجل الموظف"}

        if input_data.employee_id and input_data.employee_id != emp["id"]:
            return {"error": "غير مصرح بالوصول لبيانات موظف آخر"}

        result = await repo.get_requests_status(
            company_id,
            employee_id=emp["id"],
            user_id=emp.get("userId") or user_id,
            limit=input_data.limit,
        )

    return result


def _format_hr_requests_status(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    leaves = res.get("leaves") or []
    permissions = res.get("permissions") or []
    advances = res.get("advances") or []

    if not leaves and not permissions and not advances:
        return "لا توجد طلبات إجازات أو أذونات أو سلف مسجلة مؤخراً."

    lines = []
    if leaves:
        lines.append("طلبات الإجازات الأخيرة:")
        for lv in leaves:
            s_date = str(lv.get("startDate") or "")[:10]
            e_date = str(lv.get("endDate") or "")[:10]
            lines.append(f"- {lv.get('type')}: من {s_date} إلى {e_date} ({lv.get('totalDays')} يوم) -> الحالة: {lv.get('status')}")

    if permissions:
        lines.append("طلبات الأذونات الأخيرة:")
        for pm in permissions:
            p_date = str(pm.get("date") or "")[:10]
            lines.append(f"- {p_date}: من {pm.get('startTime')} إلى {pm.get('endTime')} ({pm.get('totalHours')} ساعة) -> الحالة: {pm.get('status')}")

    if advances:
        lines.append("طلبات السلف الأخيرة:")
        for adv in advances:
            dt = str(adv.get("createdAt") or "")[:10]
            amt = float(adv.get("amount") or 0)
            lines.append(f"- طلب سلفة بتاريخ {dt}: مبلغ {amt:,.2f} ج.م -> الحالة: {adv.get('status')}")

    return "\n".join(lines)


hr_requests_status_tool = FunctionTool(
    name="hr_requests_status",
    description="استعلام الموظف عن مصير وحالة طلبات الإجازات والأذونات التي قدمها مؤخراً (معلقة، مقبولة، أو مرفوضة).",
    func=hr_requests_status,
    input_model=HrRequestsStatusInput,
    format_result=_format_hr_requests_status,
    facts=ToolFacts("حالة طلبات الموظف", "read", unlockable=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 7. Payslip Tool (Strictly User-Scoped)
# ═══════════════════════════════════════════════════════════════════════════════

class HrPayslipInquiryInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")
    month: int | None = Field(default=None, description="الشهر المراد الاستعلام عنه (1-12)")
    year: int | None = Field(default=None, description="السنة المراد الاستعلام عنها e.g. 2026")


async def hr_payslip_inquiry(input_data: HrPayslipInquiryInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    user_id = input_data.user_id or ""
    if not company_id or not user_id:
        return {"error": "بيانات الجلسة غير كافية للتحقق من هوية الموظف في مسار الرواتب"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        slip = await repo.get_payslip(company_id, user_id=user_id, month=input_data.month, year=input_data.year)

    if not slip:
        return {"error": "لم يتم العثور على كشف راتب معتمد للشهر والسنة المحددة"}

    return {
        "found": True,
        "month": slip["month"],
        "year": slip["year"],
        "base_salary": float(slip.get("baseSalary") or 0),
        "total_allowances": float(slip.get("totalAllowances") or 0),
        "total_deductions": float(slip.get("totalDeductions") or 0),
        "overtime_amount": float(slip.get("overtimeAmount") or 0),
        "bonuses": float(slip.get("bonuses") or 0),
        "tax": float(slip.get("taxAmount") or 0),
        "insurance": float(slip.get("socialInsurance") or 0),
        "gross_salary": float(slip.get("grossSalary") or 0),
        "net_salary": float(slip.get("netSalary") or 0),
        "status": slip.get("status") or "DRAFT",
        "paid_at": str(slip.get("paidAt") or "")[:10] if slip.get("paidAt") else "لم يصرف بعد",
    }


def _format_hr_payslip_inquiry(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    return (
        f"مفردات الراتب لشهر {res['month']}/{res['year']}:\n"
        f"- الراتب الأساسي: {res['base_salary']:,.2f}\n"
        f"- البدلات والحوافز: {res['total_allowances'] + res['bonuses'] + res['overtime_amount']:,.2f}\n"
        f"- إجمالي الاستقطاعات والضرائب: {res['total_deductions'] + res['tax'] + res['insurance']:,.2f}\n"
        f"- صافي الراتب المستحق: {res['net_salary']:,.2f}\n"
        f"- حالة الصرف: {res['status']} ({res['paid_at']})"
    )


hr_payslip_inquiry_tool = FunctionTool(
    name="hr_payslip_inquiry",
    description="استعلام آمن ومحمي عن مفردات وكشف الراتب للموظف المتصل فقط (الراتب الأساسي، البدلات، الاستقطاعات، وصافي المرتب).",
    func=hr_payslip_inquiry,
    input_model=HrPayslipInquiryInput,
    format_result=_format_hr_payslip_inquiry,
    facts=ToolFacts("كشف الراتب", "read", unlockable=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 8. Company Today Attendance (Management View)
# ═══════════════════════════════════════════════════════════════════════════════

class HrAttendanceTodayInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")


async def hr_attendance_today(input_data: HrAttendanceTodayInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    from src.pipeline.agent_scope import asking_user

    asker = asking_user()
    user_id = (input_data.user_id or "").strip() or (
        asker[0] if asker and asker[1] == company_id else ""
    )
    if not user_id:
        return {"error": "غير مصرح — معرف المستخدم غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        authorized = await repo.is_company_attendance_admin(company_id, user_id)
        if not authorized:
            emp = await repo.get_employee(company_id, user_id=user_id)
            authorized = bool(emp and await repo.is_people_manager(company_id, emp["id"]))
        if not authorized:
            return {"error": "غير مصرح — ملخص حضور الشركة متاح للمديرين والـHR فقط"}

        return await repo.get_company_attendance_today(company_id)


def _format_hr_attendance_today(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    return (
        f"ملخص حضور الشركة اليوم ({res.get('date')}):\n"
        f"- إجمالي السجلات: {res.get('total_records', 0)}\n"
        f"- الحضور في الموعد: {res.get('present', 0)}\n"
        f"- المتأخرون: {res.get('late', 0)}\n"
        f"- الغائبون: {res.get('absent', 0)}\n"
        f"- في إجازة معتمدة: {res.get('on_leave', 0)}"
    )


hr_attendance_today_tool = FunctionTool(
    name="hr_attendance_today",
    description="استعراض ملخص إحصائي شامل لحضور وغياب وتأخير كافة موظفي الشركة اليوم (مخصص للإدارة ورؤساء الأقسام).",
    func=hr_attendance_today,
    input_model=HrAttendanceTodayInput,
    format_result=_format_hr_attendance_today,
    facts=ToolFacts("حضور اليوم", "read", unlockable=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 8b. Team Attendance (Manager View)
# ═══════════════════════════════════════════════════════════════════════════════

class HrTeamAttendanceInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the manager (auto-injected)")


async def hr_team_attendance(input_data: HrTeamAttendanceInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    from src.pipeline.agent_scope import asking_user

    asker = asking_user()
    user_id = (input_data.user_id or "").strip() or (
        asker[0] if asker and asker[1] == company_id else ""
    )
    if not user_id:
        return {"error": "غير مصرح — معرف المستخدم غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        emp = await repo.get_employee(company_id, user_id=user_id)
        is_mgr = bool(emp and await repo.is_people_manager(company_id, emp["id"]))
        scope = "team"
        if is_mgr and emp:
            records = await repo.get_team_attendance_today(company_id, emp["id"])
        else:
            is_admin = await repo.is_company_attendance_admin(company_id, user_id)
            if not is_admin:
                if not emp:
                    return {"error": "لم يتم العثور على سجل وظيفي مرتبط بهذا الحساب"}
                return {"error": "غير مصرح — سجل حضور الفريق متاح للمديرين فقط"}
            records = await repo.get_company_employees_attendance_today(company_id)
            scope = "company"
        tz_name = await repo.get_company_timezone(company_id)

    manager_name = (
        f"{emp.get('firstName', '')} {emp.get('lastName', '')}".strip()
        if emp
        else "إدارة الشركة"
    )
    return {
        "date": str(date.today()),
        "scope": scope,
        "timezone": tz_name,
        "manager_id": emp["id"] if emp else user_id,
        "manager_name": manager_name,
        "team_count": len(records),
        "records": records,
    }


def _format_hr_team_attendance(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    records = res.get("records") or []
    tz_name = str(res.get("timezone") or "Africa/Cairo")
    if not records:
        return f"لا توجد سجلات حضور مسجلة لفريق العمل اليوم ({res.get('date')})."

    header = (
        f"سجل حضور موظفي الشركة اليوم ({res.get('date')}):"
        if res.get("scope") == "company"
        else f"سجل حضور فريق العمل اليوم ({res.get('date')}):"
    )
    lines = [header]
    for r in records:
        name = f"{r.get('firstName', '')} {r.get('lastName', '')}".strip()
        num = r.get("employeeNumber") or ""
        status = r.get("status") or "لم يسجل بعد"
        check_in = _format_hhmm(r.get("checkIn"), tz_name)
        check_out = _format_hhmm(r.get("checkOut"), tz_name)
        late = r.get("lateMinutes")
        late_str = f" (تأخير {late} دقيقة)" if late else ""
        if check_in:
            times = f" [حضور: {check_in} - انصراف: {check_out or 'لم يسجل بعد'}]"
        else:
            times = ""
        lines.append(f"- {name} ({num}): {status}{times}{late_str}")

    return "\n".join(lines)


hr_team_attendance_tool = FunctionTool(
    name="hr_team_attendance",
    description="استعلام المدير المباشر أو مدير الشركة/الـHR عن سجل وبصمة حضور وانصراف أعضاء الفريق أو موظفي الشركة اليوم ومتابعة المتأخرين والغائبين.",
    func=hr_team_attendance,
    input_model=HrTeamAttendanceInput,
    format_result=_format_hr_team_attendance,
    facts=ToolFacts("حضور الفريق", "read", unlockable=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 8c. Monthly Attendance Report (Management / HR View)
# ═══════════════════════════════════════════════════════════════════════════════

class HrMonthlyAttendanceReportInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the requester (auto-injected)")
    month: int | None = Field(default=None, description="رقم الشهر (1-12)، الافتراضي الشهر الحالي")
    year: int | None = Field(default=None, description="السنة (مثل 2026)، الافتراضي السنة الحالية")
    start_date: str | None = Field(default=None, description="تاريخ بداية مخصص YYYY-MM-DD (اختياري)")
    end_date: str | None = Field(default=None, description="تاريخ نهاية مخصص YYYY-MM-DD (اختياري)")
    employee_name: str | None = Field(default=None, description="فلترة باسم موظف أو رقمه الوظيفي (اختياري)")
    include_daily: bool = Field(default=True, description="تضمين تفاصيل الحضور والانصراف والتأخير لكل يوم")


def _resolve_report_range(
    month: int | None,
    year: int | None,
    start_date: str | None,
    end_date: str | None,
) -> tuple[date, date, str] | dict[str, str]:
    if start_date or end_date:
        if not (start_date and end_date):
            return {"error": "يجب تحديد كل من start_date و end_date عند استخدام نطاق تاريخ مخصص"}
        try:
            d_start = datetime.strptime(start_date.strip(), "%Y-%m-%d").date()
            d_end = datetime.strptime(end_date.strip(), "%Y-%m-%d").date()
        except ValueError:
            return {"error": "صيغة التاريخ غير صحيحة — المطلوب YYYY-MM-DD"}
        if d_end < d_start:
            return {"error": "تاريخ النهاية يجب أن يكون مساوياً أو بعد تاريخ البداية"}
        if (d_end - d_start).days > 62:
            return {"error": "الحد الأقصى لنطاق التقرير هو 62 يوماً في الاستعلام الواحد"}
        return d_start, d_end, f"{d_start.isoformat()} إلى {d_end.isoformat()}"

    today = date.today()
    y = int(year or today.year)
    m = int(month or today.month)
    if m < 1 or m > 12:
        return {"error": "رقم الشهر يجب أن يكون بين 1 و 12"}
    if y < 2000 or y > 2100:
        return {"error": "السنة غير صالحة"}
    last_day = monthrange(y, m)[1]
    return date(y, m, 1), date(y, m, last_day), f"{y}-{m:02d}"


_ATTENDED_STATUSES = frozenset({"PRESENT", "LATE", "REMOTE", "EARLY_LEAVE", "HALF_DAY"})
_JS_DAY_NAMES = {
    "sunday": 0,
    "monday": 1,
    "tuesday": 2,
    "wednesday": 3,
    "thursday": 4,
    "friday": 5,
    "saturday": 6,
}


def _parse_work_days(raw: Any) -> set[int]:
    """Parse HRSettings.workDays (JS 0=Sun..6=Sat); matches attendanceReports.js fallback [1..5]."""
    if raw is None or raw == "":
        return {1, 2, 3, 4, 5}
    items = raw
    if isinstance(raw, str):
        try:
            items = json.loads(raw)
        except Exception:
            items = [part.strip() for part in raw.split(",") if part.strip()]
    if not isinstance(items, list):
        return {1, 2, 3, 4, 5}
    days: set[int] = set()
    for item in items:
        if isinstance(item, int) and 0 <= item <= 6:
            days.add(item)
        elif isinstance(item, str):
            low = item.strip().lower()
            if low in _JS_DAY_NAMES:
                days.add(_JS_DAY_NAMES[low])
            elif low.isdigit() and 0 <= int(low) <= 6:
                days.add(int(low))
    return days or {1, 2, 3, 4, 5}


def _parse_public_holidays(raw: Any) -> set[str]:
    """Parse HRSettings.publicHolidays into normalized YYYY-MM-DD strings."""
    if not raw:
        return set()
    items = raw
    if isinstance(raw, str):
        try:
            items = json.loads(raw)
        except Exception:
            return set()
    if not isinstance(items, list):
        return set()
    out: set[str] = set()
    for item in items:
        val = item.get("date") if isinstance(item, dict) else item
        if val:
            s = str(val).strip().split("T")[0]
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
                out.add(s)
    return out


def _to_db_date(value: Any) -> date | None:
    """Convert a DATE column or YYYY-MM-DD string to a date without timezone shift."""
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value).strip()[:10])
    except ValueError:
        return None


def _to_local_date(value: Any, tz_name: str) -> date | None:
    """Convert a timestamp column (e.g. hireDate) to local calendar date in company timezone."""
    if value is None or value == "":
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    dt = parse_datetime(value)
    if dt is not None:
        return dt.astimezone(resolve_tz(tz_name)).date()
    return _to_db_date(value)


def _is_inverted_punch(rec: dict[str, Any] | None) -> bool:
    """True when checkOut was recorded at or before checkIn (corrupted/inverted punch)."""
    if not rec:
        return False
    ci_raw = rec.get("checkIn")
    co_raw = rec.get("checkOut")
    if not ci_raw or not co_raw:
        return False
    ci_dt = parse_datetime(ci_raw)
    co_dt = parse_datetime(co_raw)
    if ci_dt is not None and co_dt is not None:
        return co_dt <= ci_dt
    return False


def _has_attendance(rec: dict[str, Any] | None) -> bool:
    """True when an attendance record represents actual presence (mirrors attendanceReports.js)."""
    if not rec:
        return False
    status = str(rec.get("status") or "PRESENT")
    if status in _ATTENDED_STATUSES:
        return True
    if not rec.get("checkIn"):
        return False
    return status == "WEEKEND" or (status == "ON_LEAVE" and not rec.get("changeReason"))


def _build_daily_record_entry(
    rec: dict[str, Any],
    tz_name: str,
    today_iso: str,
) -> tuple[dict[str, Any], bool]:
    """Serialize one hr_attendances row and report whether check-out is missing or inverted."""
    d_str = str(rec.get("date") or "")[:10]
    status = str(rec.get("status") or "PRESENT")
    late_min = int(rec.get("lateMinutes") or 0)
    work_hrs = float(rec.get("workHours") or 0.0)
    has_ci = rec.get("checkIn") is not None and rec.get("checkIn") != ""
    has_co = rec.get("checkOut") is not None and rec.get("checkOut") != ""
    is_inverted = _is_inverted_punch(rec)
    if is_inverted:
        is_incomplete = True
        incomplete_reason = "بصمة مقلوبة (انصراف قبل حضور — تحتاج تسوية)"
        work_hrs = 0.0
        late_min = 0
        status = "INCOMPLETE_PUNCH_ERROR"
    else:
        if status == "LATE" and late_min <= 0:
            status = "PRESENT"
        is_incomplete = _has_attendance(rec) and has_ci and not has_co
        incomplete_reason = None
        if is_incomplete:
            incomplete_reason = (
                "اليوم الجاري — لم ينصرف بعد" if d_str == today_iso else "بدون بصمة انصراف"
            )
    return (
        {
            "date": d_str,
            "status": status,
            "check_in": _format_hhmm(rec.get("checkIn"), tz_name) or None,
            "check_out": _format_hhmm(rec.get("checkOut"), tz_name) or None,
            "work_hours": round(work_hrs, 2),
            "late_minutes": late_min,
            "incomplete": is_incomplete,
            "inverted_punch": is_inverted,
            "incomplete_reason": incomplete_reason,
        },
        is_incomplete,
    )


def _evaluate_employee_attendance(
    emp: dict[str, Any],
    *,
    rows: list[dict[str, Any]],
    emp_leaves: list[tuple[date, date]],
    emp_perm_dates: set[str],
    emp_exc_dates: set[str],
    emp_rejected_attempts: dict[str, list[dict[str, Any]]] | None = None,
    d_start: date,
    effective_end: date,
    today_local: date,
    tz_name: str,
    work_days: set[int],
    public_holidays: set[str],
    include_daily: bool,
) -> dict[str, Any]:
    """Compute monthly attendance, inferred absence, pending-review rejected attempts, leaves, and incomplete days."""
    eid = str(emp.get("id") or "")
    today_iso = today_local.isoformat()
    record_by_day = {str(r.get("date") or "")[:10]: r for r in rows if r.get("date")}
    rejected_by_day = emp_rejected_attempts or {}

    hired_on = _to_local_date(emp.get("hireDate"), tz_name)
    emp_status = str(emp.get("status") or "ACTIVE").upper()
    has_left = (
        emp_status in ("TERMINATED", "RESIGNED", "SUSPENDED", "CANCELLED")
        or emp.get("userIsActive") is False
        or emp.get("membershipIsActive") is False
    )
    left_on = _to_local_date(emp.get("terminationDate"), tz_name) if has_left else None

    attended_days = 0
    completed_days = 0
    incomplete_days = 0
    inverted_punch_days = 0
    late_days = 0
    recorded_absent_days = 0
    inferred_absent_days = 0
    pending_review_days = 0
    half_day_absent = 0.0
    on_leave_days = 0
    excused_days = 0
    scheduled_work_days = 0
    absent_dates: list[str] = []
    pending_review_dates: list[dict[str, Any]] = []
    incomplete_dates: list[str] = []
    emp_work_hours = 0.0
    emp_late_minutes = 0

    cur = d_start
    while cur <= effective_end:
        d_iso = cur.isoformat()
        rec = record_by_day.get(d_iso)
        attended = _has_attendance(rec)
        is_working_day = ((cur.weekday() + 1) % 7) in work_days
        is_holiday = d_iso in public_holidays
        employed = (hired_on is None or cur >= hired_on) and (
            not has_left or (left_on is not None and cur <= left_on)
        )
        on_leave = any(s <= cur <= e for s, e in emp_leaves)
        on_excuse = (d_iso in emp_perm_dates) or (d_iso in emp_exc_dates)
        rec_status = str(rec.get("status") or "") if rec else ""

        if (not employed and not attended) or is_holiday or (not is_working_day and not attended):
            cur += timedelta(days=1)
            continue

        if on_leave or (rec_status == "ON_LEAVE" and not attended):
            scheduled_work_days += 1
            on_leave_days += 1
        elif attended:
            scheduled_work_days += 1
            if _is_inverted_punch(rec):
                # Corrupted punch (checkOut <= checkIn): do NOT count 8h work or lateMinutes until adjusted
                incomplete_days += 1
                inverted_punch_days += 1
                incomplete_dates.append(d_iso)
            else:
                attended_days += 1
                late_min = int(rec.get("lateMinutes") or 0)
                work_hrs = float(rec.get("workHours") or 0.0)
                if late_min > 0:
                    late_days += 1
                if rec_status == "HALF_DAY":
                    half_day_absent += 0.5
                    absent_dates.append(d_iso)
                has_ci = rec.get("checkIn") is not None and rec.get("checkIn") != ""
                has_co = rec.get("checkOut") is not None and rec.get("checkOut") != ""
                if has_ci and not has_co:
                    incomplete_days += 1
                    incomplete_dates.append(d_iso)
                else:
                    completed_days += 1
                emp_work_hours += work_hrs
                emp_late_minutes += late_min
        elif rec_status == "ABSENT":
            scheduled_work_days += 1
            recorded_absent_days += 1
            absent_dates.append(d_iso)
        elif rec_status in ("HOLIDAY", "WEEKEND"):
            pass
        elif on_excuse:
            scheduled_work_days += 1
            excused_days += 1
        elif cur != today_local:
            scheduled_work_days += 1
            day_rejected = rejected_by_day.get(d_iso) or []
            if day_rejected:
                pending_review_days += 1
                reasons = sorted({
                    str(a.get("result") or a.get("reason") or "REJECTED")
                    for a in day_rejected
                    if a.get("result") or a.get("reason")
                })
                pending_review_dates.append({
                    "date": d_iso,
                    "status": "PENDING_REVIEW",
                    "status_label": "قيد المراجعة — محاولة بصمة مرفوضة",
                    "attempts_count": len(day_rejected),
                    "reasons": reasons,
                })
            else:
                inferred_absent_days += 1
                absent_dates.append(d_iso)

        cur += timedelta(days=1)

    daily_records: list[dict[str, Any]] = []
    if include_daily:
        for r in rows:
            entry, _ = _build_daily_record_entry(r, tz_name, today_iso)
            daily_records.append(entry)

    total_absent = recorded_absent_days + inferred_absent_days + half_day_absent
    absent_days: int | float = (
        int(total_absent) if float(total_absent).is_integer() else round(total_absent, 1)
    )
    has_records = len(rows) > 0
    if not has_records and pending_review_days == 0:
        record_status = "NO_RECORDS"
        record_status_label = "لا توجد سجلات بصمة"
    elif inverted_punch_days > 0:
        record_status = "HAS_INVERTED_PUNCH"
        record_status_label = "يوجد خطأ بصمة مقلوبة يحتاج تسوية"
    elif incomplete_days > 0:
        record_status = "HAS_INCOMPLETE_DAY"
        record_status_label = "يوجد يوم غير مكتمل"
    elif pending_review_days > 0:
        record_status = "PENDING_REVIEW"
        record_status_label = "أيام قيد المراجعة — محاولات بصمة مرفوضة"
    else:
        record_status = "COMPLETE"
        record_status_label = "مكتمل"

    return {
        "employee_id": eid,
        "name": f"{emp.get('firstName', '')} {emp.get('lastName', '')}".strip(),
        "employee_number": emp.get("employeeNumber") or "",
        "department": emp.get("departmentName") or "بدون قسم",
        "records_count": len(rows),
        "has_attendance_records": has_records,
        "record_status": record_status,
        "record_status_label": record_status_label,
        "scheduled_work_days": scheduled_work_days,
        "attended_days": attended_days,
        "completed_days": completed_days,
        "incomplete_days": incomplete_days,
        "inverted_punch_days": inverted_punch_days,
        "incomplete_dates": incomplete_dates,
        "late_days": late_days,
        "absent_days": absent_days,
        "recorded_absent_days": recorded_absent_days,
        "inferred_absent_days": inferred_absent_days,
        "absent_dates": absent_dates,
        "pending_review_days": pending_review_days,
        "pending_review_dates": pending_review_dates,
        "on_leave_days": on_leave_days,
        "excused_days": excused_days,
        "total_work_hours": round(emp_work_hours, 2),
        "total_late_minutes": emp_late_minutes,
        "daily_records": daily_records,
    }


async def hr_monthly_attendance_report(input_data: HrMonthlyAttendanceReportInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    from src.pipeline.agent_scope import asking_user

    asker = asking_user()
    user_id = (input_data.user_id or "").strip() or (
        asker[0] if asker and asker[1] == company_id else ""
    )
    if not user_id:
        return {"error": "غير مصرح — معرف المستخدم غير متوفر في الجلسة"}

    resolved_range = _resolve_report_range(
        input_data.month,
        input_data.year,
        input_data.start_date,
        input_data.end_date,
    )
    if isinstance(resolved_range, dict):
        return resolved_range
    d_start, d_end, period_label = resolved_range

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        is_admin = await repo.is_company_attendance_admin(company_id, user_id)
        manager_employee_id: str | None = None
        scope = "company"
        if not is_admin:
            emp = await repo.get_employee(company_id, user_id=user_id)
            if not emp or not await repo.is_people_manager(company_id, emp["id"]):
                return {"error": "غير مصرح — تقرير الحضور الشهري متاح للمديرين والـHR فقط"}
            manager_employee_id = emp["id"]
            scope = "team"

        tz_name = await repo.get_company_timezone(company_id)
        raw = await repo.get_company_monthly_attendance(
            company_id=company_id,
            start_date=d_start,
            end_date=d_end,
            manager_employee_id=manager_employee_id,
            employee_name=input_data.employee_name,
        )

    employees = raw.get("employees") or []
    records = raw.get("records") or []
    settings = raw.get("settings") or {}
    work_days = _parse_work_days(settings.get("workDays"))
    public_holidays = _parse_public_holidays(settings.get("publicHolidays"))

    today_local = now_in(tz_name).date()
    effective_end = min(d_end, today_local)

    by_user: dict[str, list[dict[str, Any]]] = {}
    for rec in records:
        uid = str(rec.get("userId") or "")
        if uid:
            by_user.setdefault(uid, []).append(rec)

    leaves_by_user: dict[str, list[tuple[date, date]]] = {}
    leaves_by_emp: dict[str, list[tuple[date, date]]] = {}
    for lv in raw.get("leaves") or []:
        s_d = _to_db_date(lv.get("startDate"))
        e_d = _to_db_date(lv.get("endDate"))
        if not s_d or not e_d:
            continue
        if lv.get("userId"):
            leaves_by_user.setdefault(str(lv["userId"]), []).append((s_d, e_d))
        if lv.get("employeeId"):
            leaves_by_emp.setdefault(str(lv["employeeId"]), []).append((s_d, e_d))

    perms_by_emp: dict[str, set[str]] = {}
    for pm in raw.get("permissions") or []:
        pm_d = _to_db_date(pm.get("date"))
        if pm.get("employeeId") and pm_d:
            perms_by_emp.setdefault(str(pm["employeeId"]), set()).add(pm_d.isoformat())

    excs_by_user: dict[str, set[str]] = {}
    for ex in raw.get("exceptions") or []:
        ex_d = _to_db_date(ex.get("date"))
        if ex.get("userId") and ex_d:
            excs_by_user.setdefault(str(ex["userId"]), set()).add(ex_d.isoformat())

    rejected_by_user: dict[str, dict[str, list[dict[str, Any]]]] = {}
    for att in raw.get("rejected_attempts") or []:
        att_d = _to_db_date(att.get("date"))
        att_uid = str(att.get("userId") or "")
        if att_uid and att_d:
            rejected_by_user.setdefault(att_uid, {}).setdefault(att_d.isoformat(), []).append(att)

    employee_reports: list[dict[str, Any]] = []
    grand_work_hours = 0.0
    grand_late_minutes = 0
    grand_absent_days = 0.0
    grand_pending_review_days = 0
    grand_on_leave_days = 0
    grand_incomplete_days = 0
    grand_inverted_punch_days = 0
    no_records_count = 0

    for emp in employees:
        eid = str(emp.get("id") or "")
        uid = str(emp.get("userId") or "")
        rows = by_user.get(uid, []) if uid else []
        report = _evaluate_employee_attendance(
            emp,
            rows=rows,
            emp_leaves=[*leaves_by_user.get(uid, []), *leaves_by_emp.get(eid, [])],
            emp_perm_dates=perms_by_emp.get(eid, set()),
            emp_exc_dates=excs_by_user.get(uid, set()),
            emp_rejected_attempts=rejected_by_user.get(uid, {}),
            d_start=d_start,
            effective_end=effective_end,
            today_local=today_local,
            tz_name=tz_name,
            work_days=work_days,
            public_holidays=public_holidays,
            include_daily=input_data.include_daily,
        )
        grand_work_hours += report["total_work_hours"]
        grand_late_minutes += report["total_late_minutes"]
        grand_absent_days += float(report["absent_days"])
        grand_pending_review_days += int(report.get("pending_review_days") or 0)
        grand_on_leave_days += report["on_leave_days"]
        grand_incomplete_days += report["incomplete_days"]
        grand_inverted_punch_days += int(report.get("inverted_punch_days") or 0)
        if not report["has_attendance_records"]:
            no_records_count += 1
        employee_reports.append(report)

    grand_absent_out: int | float = (
        int(grand_absent_days)
        if float(grand_absent_days).is_integer()
        else round(grand_absent_days, 1)
    )
    return {
        "period": period_label,
        "start_date": d_start.isoformat(),
        "end_date": d_end.isoformat(),
        "evaluated_until": effective_end.isoformat() if effective_end >= d_start else None,
        "timezone": tz_name,
        "scope": scope,
        "total_employees": len(employee_reports),
        "total_records": len(records),
        "total_work_hours": round(grand_work_hours, 2),
        "total_late_minutes": grand_late_minutes,
        "total_absent_days": grand_absent_out,
        "total_pending_review_days": grand_pending_review_days,
        "total_on_leave_days": grand_on_leave_days,
        "total_incomplete_days": grand_incomplete_days,
        "total_inverted_punch_days": grand_inverted_punch_days,
        "employees_without_records_count": no_records_count,
        "employees": employee_reports,
    }


def _format_hr_monthly_attendance_report(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    employees = res.get("employees") or []
    period = res.get("period") or ""
    if not employees:
        return f"لا يوجد موظفون مطابقون في تقرير الحضور للفترة ({period})."

    summary_parts = [
        f"الإجمالي: {res.get('total_employees', 0)} موظف",
        f"{res.get('total_records', 0)} سجل",
        f"إجمالي ساعات العمل: {res.get('total_work_hours', 0):,.2f} ساعة",
        f"إجمالي دقائق التأخير: {res.get('total_late_minutes', 0)} دقيقة",
        f"إجمالي الغياب: {res.get('total_absent_days', 0)} يوم",
        f"إجازات معتمدة: {res.get('total_on_leave_days', 0)} يوم",
    ]
    if res.get("total_pending_review_days", 0):
        summary_parts.append(f"قيد المراجعة (محاولات بصمة مرفوضة): {res['total_pending_review_days']} يوم")
    if res.get("total_incomplete_days", 0):
        summary_parts.append(f"أيام غير مكتملة/بصمة مقلوبة: {res['total_incomplete_days']}")
    if res.get("employees_without_records_count", 0):
        summary_parts.append(f"موظفون بلا سجلات: {res['employees_without_records_count']}")

    lines = [
        f"تقرير الحضور الشهري للفترة ({period}) — التوقيت: {res.get('timezone', 'Africa/Cairo')}",
        " | ".join(summary_parts),
    ]
    daily_budget = 250
    rendered_daily = 0
    truncated = False
    for emp in employees:
        num = emp.get("employee_number") or "-"
        dept = emp.get("department") or "بدون قسم"
        inferred_abs = emp.get("inferred_absent_days", 0)
        recorded_abs = emp.get("recorded_absent_days", 0)
        abs_detail = ""
        if inferred_abs and recorded_abs:
            abs_detail = f" (مسجل {recorded_abs} + بدون بصمة {inferred_abs})"
        elif inferred_abs:
            abs_detail = " (بدون بصمة)"

        extra_flags = []
        if emp.get("excused_days", 0):
            extra_flags.append(f"أذونات/استثناءات {emp['excused_days']}")
        if emp.get("pending_review_days", 0):
            extra_flags.append(f"قيد المراجعة (بصمة مرفوضة) {emp['pending_review_days']} يوم")
        if emp.get("inverted_punch_days", 0):
            extra_flags.append(f"بصمة مقلوبة {emp['inverted_punch_days']} يوم")
        if emp.get("incomplete_days", 0):
            extra_flags.append(f"غير مكتمل {emp['incomplete_days']} يوم")
        if emp.get("record_status") == "NO_RECORDS":
            extra_flags.append(
                f"لا توجد سجلات بصمة — أيام العمل المستحقة: {emp.get('scheduled_work_days', 0)}"
            )
        extra_str = f" | {' | '.join(extra_flags)}" if extra_flags else ""

        lines.append(
            f"\n• {emp.get('name', '')} ({num} — {dept}): "
            f"حضور {emp.get('attended_days', 0)} يوم | "
            f"تأخير {emp.get('late_days', 0)} يوم ({emp.get('total_late_minutes', 0)} د) | "
            f"غياب {emp.get('absent_days', 0)}{abs_detail} | إجازة {emp.get('on_leave_days', 0)} | "
            f"ساعات {emp.get('total_work_hours', 0):,.2f}{extra_str}"
        )
        absent_dates = emp.get("absent_dates") or []
        if absent_dates:
            preview = ", ".join(absent_dates[:10])
            more = f" (+{len(absent_dates) - 10})" if len(absent_dates) > 10 else ""
            lines.append(f"  - أيام الغياب: {preview}{more}")
        pending_dates = emp.get("pending_review_dates") or []
        if pending_dates:
            p_preview = ", ".join(
                f"{p['date']} ({p.get('attempts_count', 1)} محاولة: {'/'.join(p.get('reasons') or [])})"
                for p in pending_dates[:8]
            )
            p_more = f" (+{len(pending_dates) - 8})" if len(pending_dates) > 8 else ""
            lines.append(f"  - قيد المراجعة (محاولات بصمة مرفوضة): {p_preview}{p_more}")
        for d in emp.get("daily_records") or []:
            if rendered_daily >= daily_budget:
                truncated = True
                break
            rendered_daily += 1
            ci = d.get("check_in") or "—"
            co = d.get("check_out") or ("لم ينصرف بعد" if d.get("incomplete") else "—")
            late = d.get("late_minutes") or 0
            hrs = d.get("work_hours") or 0
            late_str = f" | تأخير {late} د" if late else ""
            hrs_str = f" | {hrs} س" if hrs else ""
            incomp_str = (
                f" ({d.get('incomplete_reason') or 'غير مكتمل'})" if d.get("incomplete") else ""
            )
            lines.append(
                f"  - {d.get('date')}: {d.get('status')} [{ci} - {co}]{hrs_str}{late_str}{incomp_str}"
            )
    if truncated:
        lines.append("\n(تم اختصار بقية السطور اليومية لطول التقرير — يمكنك التصفية باسم موظف معين عبر employee_name)")

    return "\n".join(lines)


hr_monthly_attendance_report_tool = FunctionTool(
    name="hr_monthly_attendance_report",
    description=(
        "استخراج تقرير الحضور والانصراف والتأخير الشهري (أو لنطاق تاريخ محدد) لكل موظفي الشركة أو الفريق "
        "شاملاً أوقات الحضور والانصراف اليومية، دقائق التأخير، وساعات العمل (مخصص للمديرين والـHR)."
    ),
    func=hr_monthly_attendance_report,
    input_model=HrMonthlyAttendanceReportInput,
    format_result=_format_hr_monthly_attendance_report,
    facts=ToolFacts("تقرير الحضور الشهري", "read", unlockable=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 9. Advances (سلف الموظفين)
# ═══════════════════════════════════════════════════════════════════════════════

class HrMyAdvancesInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")
    employee_id: str | None = Field(default=None, description="Employee ID if known")
    limit: int = Field(default=5, description="عدد الطلبات الأخيرة")


async def hr_my_advances(input_data: HrMyAdvancesInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    user_id = input_data.user_id or ""
    if not user_id:
        return {"error": "معرف الموظف غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        emp = await repo.get_employee(company_id, user_id=user_id)
        if not emp:
            return {"error": "لم يتم العثور على سجل الموظف"}

        if input_data.employee_id and input_data.employee_id != emp["id"]:
            return {"error": "غير مصرح بالوصول لبيانات موظف آخر"}

        eid = emp["id"]
        uid = emp.get("userId") or user_id
        advances = await repo.get_my_advances(company_id, user_id=uid, employee_id=eid, limit=input_data.limit)

    return {"advances": advances, "count": len(advances)}


def _format_hr_my_advances(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    advances = res.get("advances") or []
    if not advances:
        return "لا توجد طلبات سلف مالية مسجلة لحسابك حالياً."

    lines = ["سجل طلبات السلف المالية:"]
    for adv in advances:
        dt = str(adv.get("createdAt") or "")[:10]
        amt = float(adv.get("amount") or 0)
        rem = float(adv.get("remainingBalance") or 0)
        status = adv.get("status") or "PENDING"
        lines.append(f"- طلب بتاريخ {dt}: مبلغ {amt:,.2f} ج.م (المتبقي: {rem:,.2f}) -> الحالة: {status}")

    return "\n".join(lines)


hr_my_advances_tool = FunctionTool(
    name="hr_my_advances",
    description="استعلام الموظف عن سجل وحالة طلبات السلف المالية المقدمة والمبالغ المتبقية لسدادها.",
    func=hr_my_advances,
    input_model=HrMyAdvancesInput,
    format_result=_format_hr_my_advances,
    facts=ToolFacts("سلف الموظف", "read", unlockable=True),
)


class HrAdvanceRequestCreateInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the employee (auto-injected)")
    employee_id: str | None = Field(default=None, description="Employee ID if known")
    amount: float = Field(..., description="مبلغ السلفة المطلوب بالجنيه")
    reason: str = Field(..., description="سبب طلب السلفة بوضوح")
    installments_count: int = Field(default=1, description="عدد أقساط السداد الشهرية (افتراضياً 1)")


async def hr_advance_request_create(input_data: HrAdvanceRequestCreateInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    if (input_data.amount or 0) <= 0:
        return {"error": "مبلغ السلفة يجب أن يكون أكبر من الصفر"}

    user_id = input_data.user_id or ""
    if not user_id:
        return {"error": "معرف الموظف غير متوفر في الجلسة"}

    sf = _db_mod.async_session
    if sf is None:
        return {"error": "قاعدة البيانات غير مهيأة حالياً"}
    async with sf() as sess:
        repo = HrRepository(sess)
        emp = await repo.get_employee(company_id, user_id=user_id)
        if not emp:
            return {"error": "لم يتم العثور على سجل الموظف لربط طلب السلفة به"}

        if input_data.employee_id and input_data.employee_id != emp["id"]:
            return {"error": "غير مصرح بالوصول لبيانات موظف آخر"}

        uid = emp.get("userId") or user_id or emp["id"]

    inst_count = max(1, int(input_data.installments_count or 1))
    monthly_amt = round(float(input_data.amount) / inst_count, 2)

    client = get_backend_client()
    payload = {
        "employeeId": uid,
        "amount": input_data.amount,
        "reason": input_data.reason,
        "installmentsCount": inst_count,
    }
    try:
        res = await client.create_hr_advance_request(company_id=company_id, payload=payload)
    except BackendAPIError as exc:
        return {"error": exc.message, "code": exc.error_code}
    except Exception as exc:
        return {"error": str(exc)}

    adv_obj = res.get("data") or res.get("request") or res
    req_id = adv_obj.get("id") or res.get("request_id") or ""
    status = adv_obj.get("status") or "PENDING"
    amount = float(adv_obj.get("amount") or input_data.amount)
    monthly_amount = float(adv_obj.get("monthlyAmount") or adv_obj.get("monthly_amount") or monthly_amt)
    installments_count = int(adv_obj.get("installmentsCount") or adv_obj.get("installments_count") or inst_count)

    return {
        "success": True,
        "request_id": str(req_id),
        "amount": amount,
        "installments_count": installments_count,
        "monthly_amount": monthly_amount,
        "status": status,
    }


def _format_hr_advance_request_create(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تعذر تسجيل طلب السلفة: {res['error']}"

    return (
        f"تم تسجيل طلب السلفة المالية بنجاح.\n"
        f"- المبلغ: {res.get('amount', 0):,.2f} ج.م\n"
        f"- عدد الأقساط: {res.get('installments_count', 1)} شهر (القسط الشهري: {res.get('monthly_amount', 0):,.2f} ج.م)\n"
        f"- الحالة: معلق (PENDING) وبانتظار اعتماد الإدارة المالية."
    )


hr_advance_request_create_tool = FunctionTool(
    name="hr_advance_request_create",
    description="إنشاء ورفع طلب سلفة مالية جديد للموظف بعد استيفاء المبلغ، سبب الطلب، وعدد أقساط السداد والتأكيد الصريح.",
    func=hr_advance_request_create,
    input_model=HrAdvanceRequestCreateInput,
    format_result=_format_hr_advance_request_create,
    facts=ToolFacts("طلب سلفة", "approval"),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 11. Attendance Attempts & Device Activity Report (Management / HR View)
# ═══════════════════════════════════════════════════════════════════════════════

class HrAttendanceAttemptsReportInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="User ID of the requester (auto-injected)")
    month: int | None = Field(default=None, description="رقم الشهر (1-12)، الافتراضي الشهر الحالي")
    year: int | None = Field(default=None, description="السنة (مثل 2026)، الافتراضي السنة الحالية")
    start_date: str | None = Field(default=None, description="تاريخ بداية مخصص YYYY-MM-DD (اختياري)")
    end_date: str | None = Field(default=None, description="تاريخ نهاية مخصص YYYY-MM-DD (اختياري)")
    employee_name: str | None = Field(default=None, description="فلترة باسم موظف أو رقمه الوظيفي (اختياري)")
    result: str | None = Field(
        default="FAILED",
        description="تصفية النتيجة: FAILED (الافتراضي: المحاولات الفاشلة فقط) أو ALL أو GEOFENCE_FAILED أو WEAK_ACCURACY أو LOCATION_MISSING أو SUCCESS",
    )
    limit: int = Field(default=50, description="الحد الأقصى لعدد المحاولات التفصيلية المعروضة (1-200)")


async def hr_attendance_attempts_report(input_data: HrAttendanceAttemptsReportInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    from src.pipeline.agent_scope import asking_user

    asker = asking_user()
    user_id = (input_data.user_id or "").strip() or (
        asker[0] if asker and asker[1] == company_id else ""
    )
    if not user_id:
        return {"error": "غير مصرح — معرف المستخدم غير متوفر في الجلسة"}

    resolved_range = _resolve_report_range(
        input_data.month,
        input_data.year,
        input_data.start_date,
        input_data.end_date,
    )
    if isinstance(resolved_range, dict):
        return resolved_range
    d_start, d_end, period_label = resolved_range

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        is_admin = await repo.is_company_attendance_admin(company_id, user_id)
        manager_employee_id: str | None = None
        scope = "company"
        if not is_admin:
            emp = await repo.get_employee(company_id, user_id=user_id)
            if not emp or not await repo.is_people_manager(company_id, emp["id"]):
                return {"error": "غير مصرح — تقرير محاولات البصمة والأجهزة متاح للمديرين والـHR فقط"}
            manager_employee_id = emp["id"]
            scope = "team"

        tz_name = await repo.get_company_timezone(company_id)
        raw = await repo.get_company_attendance_attempts(
            company_id=company_id,
            start_date=d_start,
            end_date=d_end,
            manager_employee_id=manager_employee_id,
            employee_name=input_data.employee_name,
            result_filter=input_data.result,
            limit=input_data.limit,
        )

    all_rows = raw.get("all_attempts_rows") or raw.get("attempts") or []
    breakdown = raw.get("breakdown") or {}
    registered_devices = raw.get("registered_devices") or []

    by_employee: dict[str, dict[str, Any]] = {}
    by_device: dict[str, dict[str, Any]] = {}
    same_day_success_count = 0

    for row in all_rows:
        uid = str(row.get("userId") or "")
        name = f"{row.get('firstName') or ''} {row.get('lastName') or ''}".strip() or row.get("email") or uid
        res_code = str(row.get("result") or "ERROR")
        has_same_day = bool(row.get("sameDayCheckIn"))
        if res_code != "SUCCESS" and has_same_day:
            same_day_success_count += 1

        emp_stat = by_employee.setdefault(
            uid,
            {
                "user_id": uid,
                "name": name,
                "employee_number": row.get("employeeNumber") or "",
                "total": 0,
                "with_same_day_success": 0,
                "reasons": {},
            },
        )
        emp_stat["total"] += 1
        if res_code != "SUCCESS" and has_same_day:
            emp_stat["with_same_day_success"] += 1
        emp_stat["reasons"][res_code] = emp_stat["reasons"].get(res_code, 0) + 1

        dev_fp = row.get("deviceFingerprint") or ""
        dev_key = dev_fp or f"{row.get('deviceType') or 'UNKNOWN'}:{uid}"
        dev_stat = by_device.setdefault(
            dev_key,
            {
                "device_id": row.get("deviceId"),
                "device_name": row.get("deviceName") or (f"جهاز ({row.get('deviceType')})" if row.get("deviceType") else "بدون بصمة مسجلة"),
                "device_type": row.get("deviceType") or "UNKNOWN",
                "device_fingerprint": dev_fp or None,
                "attempts": 0,
                "failed": 0,
            },
        )
        dev_stat["attempts"] += 1
        if res_code != "SUCCESS":
            dev_stat["failed"] += 1

    serialized_attempts = []
    for row in raw.get("attempts") or []:
        name = f"{row.get('firstName') or ''} {row.get('lastName') or ''}".strip() or row.get("email") or ""
        serialized_attempts.append(
            {
                "id": row.get("id"),
                "name": name,
                "employee_number": row.get("employeeNumber") or "",
                "date": str(row.get("attendanceDate") or "")[:10],
                "time": _format_hhmm(row.get("attemptedAt"), tz_name) or None,
                "action": row.get("action"),
                "result": row.get("result"),
                "reason": row.get("reason"),
                "device_name": row.get("deviceName"),
                "device_type": row.get("deviceType"),
                "device_fingerprint": row.get("deviceFingerprint"),
                "client_ip": row.get("clientIp"),
                "latitude": row.get("latitude"),
                "longitude": row.get("longitude"),
                "accuracy_meters": row.get("accuracyMeters"),
                "distance_meters": row.get("distanceMeters"),
                "allowed_radius_meters": row.get("allowedRadiusMeters"),
                "has_same_day_attendance": bool(row.get("sameDayCheckIn")),
                "same_day_late_minutes": row.get("sameDayLateMinutes"),
            }
        )

    return {
        "period": period_label,
        "start_date": d_start.isoformat(),
        "end_date": d_end.isoformat(),
        "timezone": tz_name,
        "scope": scope,
        "result_filter": (input_data.result or "FAILED").upper(),
        "total_matched": raw.get("total_matched", len(all_rows)),
        "failed_with_same_day_attendance": same_day_success_count,
        "period_breakdown": breakdown,
        "registered_devices_count": len(registered_devices),
        "registered_devices": [
            {
                "id": d.get("id"),
                "device_name": d.get("deviceName"),
                "device_type": d.get("deviceType"),
                "client_type": d.get("clientType"),
                "fingerprint": d.get("fingerprint"),
                "is_approved": d.get("isApproved"),
                "owner_name": f"{d.get('firstName') or ''} {d.get('lastName') or ''}".strip(),
            }
            for d in registered_devices
        ],
        "by_employee": sorted(by_employee.values(), key=lambda x: x["total"], reverse=True),
        "by_device": sorted(by_device.values(), key=lambda x: x["attempts"], reverse=True),
        "attempts": serialized_attempts,
    }


def _format_hr_attendance_attempts_report(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    period = res.get("period") or ""
    breakdown = res.get("period_breakdown") or {}
    breakdown_str = ", ".join(f"{k}: {v}" for k, v in sorted(breakdown.items())) or "لا توجد"
    lines = [
        f"تقرير محاولات البصمة والأجهزة للفترة ({period}) — الفلتر: {res.get('result_filter')}",
        (
            f"الإجمالي المطابق: {res.get('total_matched', 0)} محاولة | "
            f"لها حضور ناجح في نفس اليوم: {res.get('failed_with_same_day_attendance', 0)} | "
            f"الأجهزة المسجلة: {res.get('registered_devices_count', 0)}"
        ),
        f"توزيع كل محاولات الفترة: {breakdown_str}",
    ]
    if res.get("by_employee"):
        lines.append("\nملخص حسب الموظف:")
        for emp in res["by_employee"][:15]:
            r_str = ", ".join(f"{k}:{v}" for k, v in emp["reasons"].items())
            num = emp.get("employee_number") or "-"
            lines.append(
                f"• {emp['name']} ({num}): {emp['total']} محاولة "
                f"(منها {emp['with_same_day_success']} مع حضور ناجح بنفس اليوم) — [{r_str}]"
            )
    if res.get("attempts"):
        lines.append("\nأحدث المحاولات (مع الجهاز والموقع):")
        for a in res["attempts"][:25]:
            dev = a.get("device_name") or a.get("device_type") or "غير محدد"
            fp = f" [{str(a['device_fingerprint'])[:8]}]" if a.get("device_fingerprint") else ""
            loc_parts = []
            if a.get("distance_meters") is not None:
                loc_parts.append(f"مسافة {a['distance_meters']}م")
            if a.get("accuracy_meters") is not None:
                loc_parts.append(f"دقة {a['accuracy_meters']}م")
            if a.get("client_ip"):
                loc_parts.append(f"IP {a['client_ip']}")
            loc_str = f" | {' / '.join(loc_parts)}" if loc_parts else ""
            same_day = " | (سجّل حضور ناجح بنفس اليوم)" if a.get("has_same_day_attendance") else ""
            lines.append(
                f"- {a.get('date')} {a.get('time') or ''}: {a.get('name')} [{a.get('result')}] "
                f"({a.get('reason') or '-'}) | جهاز: {dev}{fp}{loc_str}{same_day}"
            )
    return "\n".join(lines)


hr_attendance_attempts_report_tool = FunctionTool(
    name="hr_attendance_attempts_report",
    description=(
        "استخراج تقرير محاولات البصمة الفاشلة والناجحة وحركة أجهزة الموظفين، شاملاً سبب الفشل "
        "(خارج النطاق/دقة ضعيفة/بدون موقع)، بيانات الموقع والـIP، هوية الجهاز، وهل سجل الموظف حضوراً ناجحاً في نفس اليوم."
    ),
    func=hr_attendance_attempts_report,
    input_model=HrAttendanceAttemptsReportInput,
    format_result=_format_hr_attendance_attempts_report,
    facts=ToolFacts("تقرير محاولات البصمة والأجهزة", "read", unlockable=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 11. Employee Status Update (Terminate / Resign / Suspend / Reactivate)
# ═══════════════════════════════════════════════════════════════════════════════

_VALID_EMPLOYEE_STATUSES = {"TERMINATED", "RESIGNED", "SUSPENDED", "ACTIVE"}
_STATUS_LABELS_AR = {
    "TERMINATED": "إنهاء خدمة (TERMINATED)",
    "RESIGNED": "استقالة (RESIGNED)",
    "SUSPENDED": "إيقاف / تجميد حساب (SUSPENDED)",
    "ACTIVE": "إعادة تفعيل (ACTIVE)",
}


class HrEmployeeStatusUpdateInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Acting admin/HR user ID (auto-injected)")
    employee_identifier: str | None = Field(
        default=None,
        description="معرف الموظف أو الرقم الوظيفي (مثل EMP00008) أو الاسم الكامل أو البريد الإلكتروني",
    )
    employee_id: str | None = Field(default=None, description="معرف الموظف المباشر إذا كان معروفاً")
    employee_number: str | None = Field(default=None, description="الرقم الوظيفي مثل EMP00008")
    employee_name: str | None = Field(default=None, description="اسم الموظف إذا لم يُمرر المعرف")
    status: str = Field(
        ...,
        description="الحالة الجديدة المطلوبة: TERMINATED (إنهاء خدمة) أو RESIGNED (استقالة) أو SUSPENDED (إيقاف/تجميد) أو ACTIVE (إعادة تفعيل)",
    )
    reason: str | None = Field(default=None, description="سبب إنهاء الخدمة أو الإيقاف")
    last_working_day: str | None = Field(
        default=None,
        description="آخر يوم عمل بصيغة YYYY-MM-DD (اختياري، الافتراضي تاريخ اليوم)",
    )


def _pick_employee_identifier(args: dict[str, Any]) -> str:
    for key in ("employee_identifier", "employee_id", "employee_number", "employee_name"):
        val = str(args.get(key) or "").strip()
        if val:
            return val
    return ""


async def prepare_hr_employee_status_update(
    arguments: dict[str, Any],
    asker_user_id: str | None = None,
) -> dict[str, Any]:
    """Validate permissions, status, date, and resolve target employee before emitting approval card."""
    company_id = str(arguments.get("company_id") or "").strip()
    if not company_id:
        return {"success": False, "error": "معرف الشركة غير متوفر"}

    actor_id = str(asker_user_id or arguments.get("user_id") or "").strip()
    if not actor_id:
        return {"success": False, "error": "غير مصرح — تعديل حالة الموظف متاح للمسؤول المسجل فقط"}

    status = str(arguments.get("status") or "").strip().upper()
    if status not in _VALID_EMPLOYEE_STATUSES:
        return {
            "success": False,
            "error": "الحالة المطلوبة غير صالحة. القيم المسموحة: TERMINATED, RESIGNED, SUSPENDED, ACTIVE",
        }

    last_day = str(arguments.get("last_working_day") or "").strip() or None
    if last_day:
        try:
            datetime.strptime(last_day, "%Y-%m-%d")
        except ValueError:
            return {"success": False, "error": "صيغة آخر يوم عمل غير صحيحة — المطلوب YYYY-MM-DD"}

    identifier = _pick_employee_identifier(arguments)
    if not identifier:
        return {"success": False, "error": "يرجى تحديد اسم الموظف أو رقمه الوظيفي أو معرفه"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        if not await repo.is_company_hr_employees_admin(company_id, actor_id):
            return {"success": False, "error": "غير مصرح — تعديل حالة الموظف متاح لإدارة الشركة ومسؤولي الموارد البشرية فقط"}
        candidates = await repo.find_employee_candidates(company_id, identifier)

    if not candidates:
        return {"success": False, "error": f"لم يتم العثور على موظف مطابق لـ '{identifier}' في هذه الشركة"}

    if len(candidates) > 1:
        preview = "، ".join(
            f"{(c.get('firstName') or '')} {(c.get('lastName') or '')}".strip()
            + (f" ({c['employeeNumber']})" if c.get("employeeNumber") else "")
            for c in candidates[:5]
        )
        return {
            "success": False,
            "error": f"تم العثور على أكثر من موظف مطابق ({preview}). يرجى التحديد بالرقم الوظيفي أو الاسم الكامل.",
        }

    target = candidates[0]
    target_uid = str(target.get("userId") or "").strip()
    if target_uid and target_uid == actor_id and status != "ACTIVE":
        return {"success": False, "error": "لا يمكنك إيقاف أو إنهاء خدمة حسابك الشخصي من هنا"}

    target_name = f"{target.get('firstName') or ''} {target.get('lastName') or ''}".strip() or identifier
    emp_num = target.get("employeeNumber") or ""
    label = _STATUS_LABELS_AR.get(status, status)
    action_desc = (
        f"تغيير حالة الموظف {target_name}"
        + (f" ({emp_num})" if emp_num else "")
        + f" إلى {label}"
        + (" — مع تعطيل حساب المستخدم وإيقاف الرسائل والمهام اليومية واحتساب الغياب" if status != "ACTIVE" else "")
    )
    enriched_args = {
        **arguments,
        "employee_id": str(target.get("id") or target_uid),
        "employee_identifier": str(target.get("id") or target_uid),
        "status": status,
        "user_id": actor_id,
        **({"last_working_day": last_day} if last_day else {}),
    }
    return {
        "success": True,
        "summary": action_desc,
        "action_args": enriched_args,
    }


async def hr_employee_status_update(input_data: HrEmployeeStatusUpdateInput) -> dict[str, Any]:
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    from src.pipeline.agent_scope import asking_user

    asker = asking_user()
    actor_id = (
        (asker[0] if asker and asker[1] == company_id else "")
        or (input_data.user_id or "").strip()
    )
    if not actor_id:
        return {"error": "غير مصرح — معرف المستخدم المسؤول غير متوفر"}

    status = str(input_data.status or "").strip().upper()
    if status not in _VALID_EMPLOYEE_STATUSES:
        return {"error": "الحالة المطلوبة غير صالحة. القيم المسموحة: TERMINATED, RESIGNED, SUSPENDED, ACTIVE"}

    if input_data.last_working_day:
        try:
            datetime.strptime(input_data.last_working_day.strip(), "%Y-%m-%d")
        except ValueError:
            return {"error": "صيغة آخر يوم عمل غير صحيحة — المطلوب YYYY-MM-DD"}

    identifier = _pick_employee_identifier(input_data.model_dump())
    if not identifier:
        return {"error": "يرجى تحديد معرف الموظف أو رقمه الوظيفي أو اسمه"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        if not await repo.is_company_hr_employees_admin(company_id, actor_id):
            return {"error": "غير مصرح — تعديل حالة الموظف متاح لإدارة الشركة ومسؤولي الموارد البشرية فقط"}
        candidates = await repo.find_employee_candidates(company_id, identifier)

    if not candidates:
        return {"error": f"لم يتم العثور على موظف مطابق لـ '{identifier}'"}
    if len(candidates) > 1:
        return {"error": "تم العثور على أكثر من موظف مطابق، يرجى التحديد بالرقم الوظيفي"}

    target = candidates[0]
    target_id = str(target.get("id") or target.get("userId") or identifier)
    target_uid = str(target.get("userId") or "").strip()
    if target_uid and target_uid == actor_id and status != "ACTIVE":
        return {"error": "لا يمكنك إيقاف أو إنهاء خدمة حسابك الشخصي من هنا"}

    payload: dict[str, Any] = {
        "companyId": company_id,
        "status": status,
    }
    if input_data.reason:
        payload["reason"] = input_data.reason.strip()
    if input_data.last_working_day:
        payload["terminationDate"] = input_data.last_working_day.strip()

    client = get_backend_client()
    try:
        res = await client.request_capability(
            "POST",
            f"/api/v1/hr/employees/{target_id}/status",
            json_body=payload,
            as_user=actor_id,
        )
    except BackendAPIError as exc:
        return {"error": exc.message, "code": exc.error_code}
    except Exception as exc:
        return {"error": str(exc)}

    emp_obj = res.get("employee") or res.get("data") or {}
    target_name = (
        f"{emp_obj.get('firstName') or target.get('firstName') or ''} "
        f"{emp_obj.get('lastName') or target.get('lastName') or ''}"
    ).strip() or identifier
    emp_num = emp_obj.get("employeeNumber") or target.get("employeeNumber") or ""

    return {
        "success": True,
        "employee_id": target_id,
        "employee_number": emp_num,
        "name": target_name,
        "status": emp_obj.get("status") or status,
        "user_active": status == "ACTIVE",
        "reason": input_data.reason or "",
    }


def _format_hr_employee_status_update(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تعذر تحديث حالة الموظف: {res['error']}"
    status = str(res.get("status") or "").upper()
    label = _STATUS_LABELS_AR.get(status, status)
    num = f" ({res['employee_number']})" if res.get("employee_number") else ""
    extra = (
        " وتم تعطيل حساب الدخول وإيقاف الرسائل والمهام اليومية واستبعاده من احتساب الغياب تلقائياً."
        if status != "ACTIVE"
        else " وتمت إعادة تفعيل حساب الدخول بنجاح."
    )
    return f"تم تحديث حالة الموظف {res.get('name', '')}{num} إلى {label}.{extra}"


hr_employee_status_update_tool = FunctionTool(
    name="hr_employee_status_update",
    description=(
        "تعديل حالة الموظف وحساب المستخدم المرتبط به (TERMINATED لإنهاء الخدمة، RESIGNED للاستقالة، "
        "SUSPENDED للإيقاف/التجميد، ACTIVE لإعادة التفعيل) — يتطلب موافقة الإدارة ويوقف تلقائياً الرسائل والمهام اليومية واحتساب الغياب."
    ),
    func=hr_employee_status_update,
    input_model=HrEmployeeStatusUpdateInput,
    format_result=_format_hr_employee_status_update,
    facts=ToolFacts("تعديل حالة موظف", "approval", always_ask=True),
)


# ═══════════════════════════════════════════════════════════════════════════════
# 11. Manual Attendance Adjustment Tool (HR / Company Admin — Approval-Gated)
# ═══════════════════════════════════════════════════════════════════════════════

_VALID_ATTENDANCE_ADJUST_STATUSES = {
    "PRESENT",
    "ABSENT",
    "LATE",
    "HALF_DAY",
    "ON_LEAVE",
    "HOLIDAY",
    "WEEKEND",
    "REMOTE",
}

_ATTENDANCE_STATUS_LABELS_AR = {
    "PRESENT": "حضور معتمد",
    "ABSENT": "غياب",
    "LATE": "متأخر",
    "HALF_DAY": "نصف يوم",
    "ON_LEAVE": "إجازة معتمدة",
    "HOLIDAY": "عطلة رسمية",
    "WEEKEND": "راحة أسبوعية",
    "REMOTE": "عمل عن بُعد",
}


class HrAttendanceAdjustInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Actor user ID (auto-injected)")
    employee_identifier: str | None = Field(
        default=None,
        description="معرف الموظف أو رقمه الوظيفي أو اسمه الكامل",
    )
    employee_id: str | None = Field(default=None, description="معرف الموظف أو المستخدم إن وُجد")
    employee_name: str | None = Field(default=None, description="اسم الموظف عند البحث بالاسم")
    date: str = Field(..., description="تاريخ اليوم المراد تسويته بصيغة YYYY-MM-DD")
    status: str = Field(
        default="PRESENT",
        description="حالة اليوم المطلوبة: PRESENT, ABSENT, LATE, HALF_DAY, ON_LEAVE, REMOTE, HOLIDAY, WEEKEND",
    )
    check_in: str | None = Field(default=None, description="وقت الحضور بصيغة HH:mm (اختياري)")
    check_out: str | None = Field(default=None, description="وقت الانصراف بصيغة HH:mm (اختياري)")
    late_minutes: int | None = Field(
        default=None,
        description="دقائق التأخير المعدّلة صراحةً (مثلاً 0 لإلغاء التأخير نهائياً)",
    )
    early_leave_minutes: int | None = Field(
        default=None,
        description="دقائق الانصراف المبكر المعدّلة صراحةً (مثلاً 0 لإلغائها)",
    )
    clear_check_out: bool = Field(
        default=False,
        description="مسح وقت الانصراف المسجّل (مثلاً لتصحيح بصمة انصراف خاطئة)",
    )
    work_mode: str | None = Field(default=None, description="نمط العمل: OFFICE أو REMOTE")
    reason: str = Field(..., description="سبب التسوية اليدوية (إلزامي لحفظ سجل التدقيق)")


async def hr_attendance_adjust(input_data: HrAttendanceAdjustInput) -> dict[str, Any]:
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"error": "معرف الشركة غير متوفر"}

    from src.pipeline.agent_scope import asking_user

    asker = asking_user()
    actor_id = (
        (asker[0] if asker and asker[1] == company_id else "")
        or (input_data.user_id or "").strip()
    )
    if not actor_id:
        return {"error": "غير مصرح — معرف المستخدم المسؤول غير متوفر"}

    reason = (input_data.reason or "").strip()
    if not reason:
        return {"error": "سبب التسوية اليدوية إلزامي لحفظ سجل التدقيق"}

    date_str = (input_data.date or "").strip()
    try:
        datetime.strptime(date_str, "%Y-%m-%d")
    except ValueError:
        return {"error": "صيغة التاريخ غير صحيحة — المطلوب YYYY-MM-DD"}

    status = str(input_data.status or "PRESENT").strip().upper()
    if status not in _VALID_ATTENDANCE_ADJUST_STATUSES:
        return {
            "error": (
                "الحالة المطلوبة غير صالحة. القيم المسموحة: "
                "PRESENT, ABSENT, LATE, HALF_DAY, ON_LEAVE, REMOTE, HOLIDAY, WEEKEND"
            )
        }

    for label, hhmm in (("الحضور", input_data.check_in), ("الانصراف", input_data.check_out)):
        if hhmm is not None and str(hhmm).strip() != "":
            if not re.fullmatch(r"\d{2}:\d{2}", str(hhmm).strip()):
                return {"error": f"صيغة وقت {label} غير صحيحة — المطلوب HH:mm (مثال 09:00)"}

    if (
        input_data.check_in
        and input_data.check_out
        and str(input_data.check_in).strip()
        and str(input_data.check_out).strip()
        and str(input_data.check_out).strip() <= str(input_data.check_in).strip()
    ):
        return {"error": "وقت الانصراف يجب أن يكون بعد وقت الحضور"}

    identifier = _pick_employee_identifier(input_data.model_dump())
    if not identifier:
        return {"error": "يرجى تحديد معرف الموظف أو رقمه الوظيفي أو اسمه"}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = HrRepository(sess)
        if not await repo.is_company_attendance_admin(company_id, actor_id):
            return {"error": "غير مصرح — التسوية اليدوية للحضور متاحة لإدارة الشركة ومسؤولي الموارد البشرية فقط"}
        candidates = await repo.find_employee_candidates(company_id, identifier)

    if not candidates:
        return {"error": f"لم يتم العثور على موظف مطابق لـ '{identifier}'"}
    if len(candidates) > 1:
        names = "، ".join(
            f"{c.get('firstName', '')} {c.get('lastName', '')} ({c.get('employeeNumber') or '-'})".strip()
            for c in candidates[:6]
        )
        return {"error": f"تم العثور على أكثر من موظف مطابق، يرجى التحديد بالرقم الوظيفي: {names}"}

    target = candidates[0]
    target_uid = str(target.get("userId") or "").strip()
    if not target_uid:
        return {"error": "هذا الموظف غير مربوط بحساب مستخدم نشط لتسجيل حضوره"}

    payload: dict[str, Any] = {
        "companyId": company_id,
        "employeeId": target_uid,
        "date": date_str,
        "status": status,
        "changeReason": reason,
        "notes": reason,
        "actorId": actor_id,
    }
    if input_data.check_in is not None:
        payload["checkIn"] = str(input_data.check_in).strip()
    if input_data.check_out is not None:
        payload["checkOut"] = str(input_data.check_out).strip()
    if input_data.clear_check_out:
        payload["clearCheckOut"] = True
    if input_data.late_minutes is not None:
        payload["lateMinutes"] = max(0, int(input_data.late_minutes))
    if input_data.early_leave_minutes is not None:
        payload["earlyLeaveMinutes"] = max(0, int(input_data.early_leave_minutes))
    if input_data.work_mode:
        payload["workMode"] = str(input_data.work_mode).strip().upper()

    client = get_backend_client()
    try:
        res = await client.request_capability(
            "POST",
            "/api/v1/hr/attendance/manual",
            json_body=payload,
            as_user=actor_id,
        )
    except BackendAPIError as exc:
        return {"error": exc.message, "code": exc.error_code}
    except Exception as exc:
        return {"error": str(exc)}

    att_obj = res.get("attendance") or res.get("data") or {}
    target_name = f"{target.get('firstName') or ''} {target.get('lastName') or ''}".strip() or identifier
    emp_num = target.get("employeeNumber") or ""

    return {
        "success": True,
        "attendance_id": str(att_obj.get("id") or ""),
        "employee_id": str(target.get("id") or target_uid),
        "user_id": target_uid,
        "employee_number": emp_num,
        "name": target_name,
        "date": date_str,
        "status": att_obj.get("status") or status,
        "late_minutes": att_obj.get("lateMinutes") if att_obj.get("lateMinutes") is not None else input_data.late_minutes,
        "early_leave_minutes": att_obj.get("earlyLeaveMinutes"),
        "work_hours": att_obj.get("workHours"),
        "reason": reason,
    }


def _format_hr_attendance_adjust(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تعذر تنفيذ تسوية الحضور اليدوية: {res['error']}"
    status = str(res.get("status") or "").upper()
    label = _ATTENDANCE_STATUS_LABELS_AR.get(status, status)
    num = f" ({res['employee_number']})" if res.get("employee_number") else ""
    parts = [
        f"تمت تسوية حضور الموظف {res.get('name', '')}{num} ليوم {res.get('date')} إلى «{label}».",
    ]
    if res.get("work_hours") is not None:
        parts.append(f"ساعات العمل: {res['work_hours']} ساعة")
    if res.get("late_minutes") is not None:
        parts.append(f"دقائق التأخير: {res['late_minutes']} دقيقة")
    if res.get("reason"):
        parts.append(f"السبب المسجّل في سجل التدقيق: {res['reason']}")
    parts.append("تم تحديث التقرير الشهري وإلغاء أي خصومات تأخير تلقائية مرتبطة تلقائياً.")
    return " | ".join(parts)


hr_attendance_adjust_tool = FunctionTool(
    name="hr_attendance_adjust",
    description=(
        "تسوية وتعديل سجل حضور يومي لأي موظف يدوياً (تحويل غياب لحضور معتمد أو العكس، تعديل وقت الحضور والانصراف، "
        "تصحيح البصمة المقلوبة، تعديل أو إلغاء دقائق التأخير إلى 0، أو اعتماد يوم بدون بصمة) مع سبب إلزامي وسجل تدقيق "
        "وانعكاس تلقائي على التقرير الشهري والرواتب — مخصص لإدارة الشركة والـHR ويتطلب موافقة الإدارة."
    ),
    func=hr_attendance_adjust,
    input_model=HrAttendanceAdjustInput,
    format_result=_format_hr_attendance_adjust,
    facts=ToolFacts("تسوية الحضور اليدوية", "approval", always_ask=True),
)


__all_tools__ = [
    hr_my_profile_tool,
    hr_my_attendance_tool,
    hr_leave_balance_tool,
    hr_leave_request_create_tool,
    hr_permission_request_create_tool,
    hr_requests_status_tool,
    hr_payslip_inquiry_tool,
    hr_attendance_today_tool,
    hr_team_attendance_tool,
    hr_monthly_attendance_report_tool,
    hr_attendance_attempts_report_tool,
    hr_my_advances_tool,
    hr_advance_request_create_tool,
    hr_employee_status_update_tool,
    hr_attendance_adjust_tool,
]
