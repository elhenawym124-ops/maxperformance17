from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime
import re
from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

import src.db.session as _db_mod
from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.datetime_labels import parse_datetime, resolve_tz
from src.tools.repositories.hr_repository import HrRepository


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
    by_user: dict[str, list[dict[str, Any]]] = {}
    for rec in records:
        uid = str(rec.get("userId") or "")
        if uid:
            by_user.setdefault(uid, []).append(rec)

    employee_reports: list[dict[str, Any]] = []
    grand_work_hours = 0.0
    grand_late_minutes = 0
    for emp in employees:
        uid = str(emp.get("userId") or "")
        rows = by_user.get(uid, [])
        attended_days = 0
        late_days = 0
        absent_days = 0
        on_leave_days = 0
        emp_work_hours = 0.0
        emp_late_minutes = 0
        daily_records: list[dict[str, Any]] = []

        for r in rows:
            status = str(r.get("status") or "PRESENT")
            late_min = int(r.get("lateMinutes") or 0)
            work_hrs = float(r.get("workHours") or 0.0)
            if status in ("PRESENT", "LATE", "REMOTE", "EARLY_LEAVE", "HALF_DAY"):
                attended_days += 1
            if status == "LATE" or late_min > 0:
                late_days += 1
            if status == "ABSENT":
                absent_days += 1
            if status == "ON_LEAVE":
                on_leave_days += 1
            emp_work_hours += work_hrs
            emp_late_minutes += late_min
            if input_data.include_daily:
                daily_records.append(
                    {
                        "date": str(r.get("date") or "")[:10],
                        "status": status,
                        "check_in": _format_hhmm(r.get("checkIn"), tz_name) or None,
                        "check_out": _format_hhmm(r.get("checkOut"), tz_name) or None,
                        "work_hours": round(work_hrs, 2),
                        "late_minutes": late_min,
                    }
                )

        emp_work_hours = round(emp_work_hours, 2)
        grand_work_hours += emp_work_hours
        grand_late_minutes += emp_late_minutes
        employee_reports.append(
            {
                "employee_id": emp["id"],
                "name": f"{emp.get('firstName', '')} {emp.get('lastName', '')}".strip(),
                "employee_number": emp.get("employeeNumber") or "",
                "department": emp.get("departmentName") or "بدون قسم",
                "records_count": len(rows),
                "attended_days": attended_days,
                "late_days": late_days,
                "absent_days": absent_days,
                "on_leave_days": on_leave_days,
                "total_work_hours": emp_work_hours,
                "total_late_minutes": emp_late_minutes,
                "daily_records": daily_records,
            }
        )

    return {
        "period": period_label,
        "start_date": d_start.isoformat(),
        "end_date": d_end.isoformat(),
        "timezone": tz_name,
        "scope": scope,
        "total_employees": len(employee_reports),
        "total_records": len(records),
        "total_work_hours": round(grand_work_hours, 2),
        "total_late_minutes": grand_late_minutes,
        "employees": employee_reports,
    }


def _format_hr_monthly_attendance_report(res: dict[str, Any]) -> str:
    if res.get("error"):
        return f"تنبيه: {res['error']}"

    employees = res.get("employees") or []
    period = res.get("period") or ""
    if not employees:
        return f"لا يوجد موظفون مطابقون في تقرير الحضور للفترة ({period})."

    lines = [
        f"تقرير الحضور الشهري للفترة ({period}) — التوقيت: {res.get('timezone', 'Africa/Cairo')}",
        (
            f"الإجمالي: {res.get('total_employees', 0)} موظف | "
            f"{res.get('total_records', 0)} سجل | "
            f"إجمالي ساعات العمل: {res.get('total_work_hours', 0):,.2f} ساعة | "
            f"إجمالي دقائق التأخير: {res.get('total_late_minutes', 0)} دقيقة"
        ),
    ]
    daily_budget = 250
    rendered_daily = 0
    truncated = False
    for emp in employees:
        num = emp.get("employee_number") or "-"
        dept = emp.get("department") or "بدون قسم"
        lines.append(
            f"\n• {emp.get('name', '')} ({num} — {dept}): "
            f"حضور {emp.get('attended_days', 0)} يوم | "
            f"تأخير {emp.get('late_days', 0)} يوم ({emp.get('total_late_minutes', 0)} د) | "
            f"غياب {emp.get('absent_days', 0)} | إجازة {emp.get('on_leave_days', 0)} | "
            f"ساعات {emp.get('total_work_hours', 0):,.2f}"
        )
        for d in emp.get("daily_records") or []:
            if rendered_daily >= daily_budget:
                truncated = True
                break
            rendered_daily += 1
            ci = d.get("check_in") or "—"
            co = d.get("check_out") or "—"
            late = d.get("late_minutes") or 0
            hrs = d.get("work_hours") or 0
            late_str = f" | تأخير {late} د" if late else ""
            hrs_str = f" | {hrs} س" if hrs else ""
            lines.append(f"  - {d.get('date')}: {d.get('status')} [{ci} - {co}]{hrs_str}{late_str}")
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
    hr_my_advances_tool,
    hr_advance_request_create_tool,
]
