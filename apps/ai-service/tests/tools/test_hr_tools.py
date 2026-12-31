from __future__ import annotations

import pytest
from datetime import timedelta, timezone
from unittest.mock import AsyncMock, patch

from src.tools.definitions.hr import (
    HrMyProfileInput,
    HrMyAttendanceInput,
    HrLeaveBalanceInput,
    HrLeaveRequestCreateInput,
    HrPermissionRequestCreateInput,
    HrRequestsStatusInput,
    HrPayslipInquiryInput,
    HrAttendanceTodayInput,
    HrTeamAttendanceInput,
    HrMonthlyAttendanceReportInput,
    HrAttendanceAttemptsReportInput,
    HrMyAdvancesInput,
    HrAdvanceRequestCreateInput,
    HrEmployeeStatusUpdateInput,
    hr_my_profile,
    hr_my_attendance,
    hr_leave_balance,
    hr_leave_request_create,
    hr_permission_request_create,
    hr_requests_status,
    hr_payslip_inquiry,
    hr_attendance_today,
    hr_team_attendance,
    hr_monthly_attendance_report,
    hr_attendance_attempts_report,
    hr_my_advances,
    hr_advance_request_create,
    hr_employee_status_update,
    prepare_hr_employee_status_update,
    _format_hr_my_profile,
    _format_hr_my_attendance,
    _format_hr_leave_balance,
    _format_hr_leave_request_create,
    _format_hr_permission_request_create,
    _format_hr_requests_status,
    _format_hr_payslip_inquiry,
    _format_hr_attendance_today,
    _format_hr_team_attendance,
    _format_hr_monthly_attendance_report,
    _format_hr_attendance_attempts_report,
    _format_hr_my_advances,
    _format_hr_advance_request_create,
    _format_hr_employee_status_update,
)
from src.tools.registry import (
    get_tool,
    get_tool_names_for_role,
    ADVANCED_TOOL_NAMES,
    WRITE_TOOL_NAMES,
)
from src.tools.backend_client import BackendAPIError
from src.llm.scripted_client import ScriptedAgentClient


# ═══════════════════════════════════════════════════════════════════════════════
# 1. Registry & Roles Verification Tests
# ═══════════════════════════════════════════════════════════════════════════════

def test_hr_tools_registered_in_registry():
    expected_tools = [
        "hr_my_profile",
        "hr_my_attendance",
        "hr_leave_balance",
        "hr_leave_request_create",
        "hr_permission_request_create",
        "hr_requests_status",
        "hr_payslip_inquiry",
        "hr_attendance_today",
        "hr_team_attendance",
        "hr_monthly_attendance_report",
        "hr_attendance_attempts_report",
        "hr_my_advances",
        "hr_advance_request_create",
        "hr_employee_status_update",
    ]
    for tool_name in expected_tools:
        tool = get_tool(tool_name)
        assert tool is not None, f"Tool {tool_name} should be registered in registry"
        assert callable(tool.func), f"Tool {tool_name} func should be callable"


def test_hr_tools_classification():
    # Advances read is advanced, create is write
    assert "hr_my_advances" in ADVANCED_TOOL_NAMES
    assert "hr_team_attendance" in ADVANCED_TOOL_NAMES
    assert "hr_monthly_attendance_report" in ADVANCED_TOOL_NAMES
    assert "hr_attendance_attempts_report" in ADVANCED_TOOL_NAMES
    assert "hr_advance_request_create" in WRITE_TOOL_NAMES
    assert "hr_leave_request_create" in WRITE_TOOL_NAMES
    assert "hr_permission_request_create" in WRITE_TOOL_NAMES
    assert "hr_employee_status_update" in WRITE_TOOL_NAMES


def test_hr_assistant_role_tool_names():
    role_tools = get_tool_names_for_role("HR_ASSISTANT")
    expected = {
        "hr_my_profile",
        "hr_my_attendance",
        "hr_leave_balance",
        "hr_leave_request_create",
        "hr_permission_request_create",
        "hr_requests_status",
        "hr_payslip_inquiry",
        "hr_attendance_today",
        "hr_team_attendance",
        "hr_monthly_attendance_report",
        "hr_attendance_attempts_report",
        "hr_my_advances",
        "hr_advance_request_create",
        "hr_employee_status_update",
        "knowledge_search",
    }
    for t in expected:
        assert t in role_tools, f"Tool {t} should be granted to HR_ASSISTANT role"


# ═══════════════════════════════════════════════════════════════════════════════
# 2. Validation & Missing Parameters Tests
# ═══════════════════════════════════════════════════════════════════════════════

@pytest.mark.asyncio
async def test_hr_my_profile_missing_company():
    res = await hr_my_profile(HrMyProfileInput(company_id=""))
    assert "error" in res
    assert "company_id is required" in res["error"]


@pytest.mark.asyncio
async def test_hr_my_attendance_missing_credentials():
    res = await hr_my_attendance(HrMyAttendanceInput(company_id="", user_id=""))
    assert "error" in res


@pytest.mark.asyncio
async def test_hr_leave_balance_missing_company():
    res = await hr_leave_balance(HrLeaveBalanceInput(company_id=""))
    assert "error" in res


@pytest.mark.asyncio
async def test_hr_leave_request_missing_company():
    res = await hr_leave_request_create(HrLeaveRequestCreateInput(
        company_id="",
        leave_type="ANNUAL",
        start_date="2026-10-01",
        end_date="2026-10-03",
        reason="Vacation",
    ))
    assert "error" in res


@pytest.mark.asyncio
async def test_hr_my_advances_missing_credentials():
    res = await hr_my_advances(HrMyAdvancesInput(company_id="", user_id=""))
    assert "error" in res


@pytest.mark.asyncio
async def test_hr_advance_request_invalid_amount():
    res = await hr_advance_request_create(HrAdvanceRequestCreateInput(
        company_id="comp_123",
        amount=0,
        reason="Emergency",
    ))
    assert "error" in res


class MockSession:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


@pytest.fixture(autouse=True)
def mock_db_session(monkeypatch):
    monkeypatch.setattr("src.tools.definitions.hr._db_mod.async_session", lambda: MockSession())


# ═══════════════════════════════════════════════════════════════════════════════
# 3. Execution & Formatter Tests (With Mocked Repository)
# ═══════════════════════════════════════════════════════════════════════════════

@pytest.mark.asyncio
async def test_hr_my_profile_execution():
    fake_emp = {
        "id": "emp_01",
        "employeeNumber": "EMP-101",
        "firstName": "أحمد",
        "lastName": "علي",
        "departmentName": "المبيعات",
        "managerName": "سارة إبراهيم",
        "contractType": "FULL_TIME",
        "hireDate": "2024-01-15",
        "workLocation": "المقر الرئيسي",
        "status": "ACTIVE",
    }
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)

        res = await hr_my_profile(HrMyProfileInput(company_id="comp_1", user_id="usr_1"))
        assert res["found"] is True
        assert res["name"] == "أحمد علي"
        assert res["employee_number"] == "EMP-101"

        formatted = _format_hr_my_profile(res)
        assert "أحمد علي" in formatted
        assert "المبيعات" in formatted


@pytest.mark.asyncio
async def test_hr_leave_balance_execution():
    fake_emp = {"id": "emp_01", "userId": "usr_1", "firstName": "أحمد", "lastName": "علي"}
    fake_balance = {
        "annual_total": 21,
        "annual_taken": 7,
        "annual_remaining": 14,
        "sick_total": 15,
        "sick_taken": 2,
        "sick_remaining": 13,
    }
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_instance.get_leave_balance = AsyncMock(return_value=fake_balance)

        res = await hr_leave_balance(HrLeaveBalanceInput(company_id="comp_1", user_id="usr_1"))
        assert res["annual_remaining"] == 14
        assert res["sick_remaining"] == 13

        formatted = _format_hr_leave_balance(res)
        assert "14 يوم" in formatted
        assert "13 يوم" in formatted


@pytest.mark.asyncio
async def test_hr_my_advances_execution():
    fake_emp = {"id": "emp_01", "userId": "usr_1"}
    fake_advances = [
        {
            "id": "adv_01",
            "amount": 2000.0,
            "reason": "ظرف طارئ",
            "repaymentType": "SALARY_DEDUCTION",
            "installmentsCount": 2,
            "monthlyAmount": 1000.0,
            "remainingBalance": 1000.0,
            "isPaidOff": False,
            "status": "APPROVED",
            "createdAt": "2026-09-01T10:00:00Z",
        }
    ]
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_instance.get_my_advances = AsyncMock(return_value=fake_advances)

        res = await hr_my_advances(HrMyAdvancesInput(company_id="comp_1", user_id="usr_1"))
        assert res["count"] == 1
        assert res["advances"][0]["amount"] == 2000.0

        formatted = _format_hr_my_advances(res)
        assert "سلف" in formatted
        assert "2,000" in formatted


@pytest.mark.asyncio
async def test_hr_advance_request_create_execution():
    fake_emp = {"id": "emp_01", "userId": "usr_1"}
    fake_res = {
        "success": True,
        "data": {
            "id": "adv_999",
            "amount": 1500.0,
            "installmentsCount": 3,
            "monthlyAmount": 500.0,
            "status": "PENDING",
        }
    }
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo, \
         patch("src.tools.definitions.hr.get_backend_client") as MockBackend:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_client = MockBackend.return_value
        mock_client.create_hr_advance_request = AsyncMock(return_value=fake_res)

        res = await hr_advance_request_create(HrAdvanceRequestCreateInput(
            company_id="comp_1",
            user_id="usr_1",
            amount=1500.0,
            reason="صيانة سيارة",
            installments_count=3,
        ))
        assert res["success"] is True
        assert res["amount"] == 1500.0
        assert res["monthly_amount"] == 500.0
        assert res["status"] == "PENDING"

        formatted = _format_hr_advance_request_create(res)
        assert "تم تسجيل طلب السلفة المالية بنجاح" in formatted
        assert "1,500" in formatted
        assert "500" in formatted


@pytest.mark.asyncio
async def test_hr_leave_request_create_calls_backend_client():
    fake_emp = {"id": "emp_01", "userId": "usr_1"}
    fake_api_res = {
        "success": True,
        "leave": {
            "id": "leave_req_01",
            "type": "ANNUAL",
            "startDate": "2026-11-02",
            "endDate": "2026-11-04",
            "totalDays": 3,
            "status": "PENDING",
        }
    }
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo, \
         patch("src.tools.definitions.hr.get_backend_client") as MockBackend:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_client = MockBackend.return_value
        mock_client.create_hr_leave_request = AsyncMock(return_value=fake_api_res)

        res = await hr_leave_request_create(HrLeaveRequestCreateInput(
            company_id="comp_1",
            user_id="usr_1",
            leave_type="ANNUAL",
            start_date="2026-11-02",
            end_date="2026-11-04",
            reason="إجازة سنوية اعتيادية",
        ))
        assert res["request_id"] == "leave_req_01"
        assert res["status"] == "PENDING"
        assert res["total_days"] == 3
        mock_client.create_hr_leave_request.assert_awaited_once()


@pytest.mark.asyncio
async def test_hr_leave_request_create_backend_api_error():
    fake_emp = {"id": "emp_01", "userId": "usr_1"}
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo, \
         patch("src.tools.definitions.hr.get_backend_client") as MockBackend:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_client = MockBackend.return_value
        mock_client.create_hr_leave_request = AsyncMock(
            side_effect=BackendAPIError("رصيد الإجازات غير كافٍ", status_code=400, error_code="INSUFFICIENT_BALANCE")
        )

        res = await hr_leave_request_create(HrLeaveRequestCreateInput(
            company_id="comp_1",
            user_id="usr_1",
            leave_type="ANNUAL",
            start_date="2026-11-02",
            end_date="2026-11-04",
            reason="إجازة سنوية",
        ))
        assert res["error"] == "رصيد الإجازات غير كافٍ"
        assert res["code"] == "INSUFFICIENT_BALANCE"


@pytest.mark.asyncio
async def test_hr_leave_request_create_nonexistent_employee():
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=None)

        res = await hr_leave_request_create(HrLeaveRequestCreateInput(
            company_id="comp_1",
            user_id="usr_unknown",
            leave_type="ANNUAL",
            start_date="2026-11-02",
            end_date="2026-11-04",
            reason="إجازة سنوية",
        ))
        assert "لم يتم العثور على سجل الموظف" in res["error"]


@pytest.mark.asyncio
async def test_hr_permission_request_create_calls_backend_client():
    fake_emp = {"id": "emp_01", "userId": "usr_1"}
    fake_api_res = {
        "success": True,
        "data": {
            "id": "perm_req_01",
            "type": "NON_DEDUCTIBLE",
            "date": "2026-11-05",
            "startTime": "09:00",
            "endTime": "11:00",
            "totalHours": 2.0,
            "status": "PENDING",
        }
    }
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo, \
         patch("src.tools.definitions.hr.get_backend_client") as MockBackend:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_client = MockBackend.return_value
        mock_client.create_hr_permission_request = AsyncMock(return_value=fake_api_res)

        res = await hr_permission_request_create(HrPermissionRequestCreateInput(
            company_id="comp_1",
            user_id="usr_1",
            date="2026-11-05",
            start_time="09:00",
            end_time="11:00",
            reason="موعد بنكي رسمي",
            permission_type="NON_DEDUCTIBLE",
        ))
        assert res["request_id"] == "perm_req_01"
        assert res["status"] == "PENDING"
        assert res["total_hours"] == 2.0
        mock_client.create_hr_permission_request.assert_awaited_once()


def test_hr_approval_classification():
    assert "hr_leave_request_create" in WRITE_TOOL_NAMES
    assert "hr_permission_request_create" in WRITE_TOOL_NAMES
    assert "hr_employee_status_update" in WRITE_TOOL_NAMES
    assert "hr_advance_request_create" in WRITE_TOOL_NAMES


@pytest.mark.asyncio
async def test_hr_scripted_agent_client_scenario():
    # Scenario: User asks "رصيد إجازاتي كام؟" -> LLM calls hr_leave_balance -> receives tool output -> answers
    scenario = [
        {
            "text": "",
            "tool_calls": [
                {
                    "id": "call_1",
                    "function": {
                        "name": "hr_leave_balance",
                        "arguments": '{"company_id": "comp_1", "user_id": "usr_1"}'
                    }
                }
            ]
        },
        {
            "text": "رصيد إجازاتك السنوية المتبقية 14 يوماً والمرضية 13 يوماً.",
            "tool_calls": []
        }
    ]
    scripted_client = ScriptedAgentClient(scenario=scenario)
    assert scripted_client.provider == "scripted"

    # Step 1: LLM request returns tool call
    resp1 = await scripted_client.get_response([{"role": "user", "content": "رصيد إجازاتي كام؟"}])
    assert len(resp1.tool_calls) == 1
    assert resp1.tool_calls[0]["function"]["name"] == "hr_leave_balance"

    # Tool execution with fake repo
    fake_emp = {"id": "emp_01", "userId": "usr_1", "firstName": "سارة", "lastName": "أحمد"}
    fake_balance = {"annual_remaining": 14, "sick_remaining": 13, "annual_total": 21}
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_instance.get_leave_balance = AsyncMock(return_value=fake_balance)

        tool_result = await hr_leave_balance(HrLeaveBalanceInput(company_id="comp_1", user_id="usr_1"))
        assert tool_result["annual_remaining"] == 14

    # Step 2: Final response
    resp2 = await scripted_client.get_response([
        {"role": "user", "content": "رصيد إجازاتي كام؟"},
        {"role": "assistant", "content": "", "tool_calls": resp1.tool_calls},
        {"role": "tool", "content": str(tool_result)}
    ])
    assert "14 يوماً" in resp2.text
    assert len(resp2.tool_calls) == 0


@pytest.mark.asyncio
async def test_hr_attendance_today_execution():
    fake_emp = {"id": "emp_01", "userId": "usr_mgr"}
    fake_data = {"present": 42, "late": 3, "absent": 5, "on_leave": 2}
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=False)
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_instance.is_people_manager = AsyncMock(return_value=True)
        mock_instance.get_company_attendance_today = AsyncMock(return_value=fake_data)

        res = await hr_attendance_today(HrAttendanceTodayInput(company_id="comp_1", user_id="usr_mgr"))
        assert res["present"] == 42
        assert res["late"] == 3

        formatted = _format_hr_attendance_today(res)
        assert "42" in formatted
        assert "حضور" in formatted


@pytest.mark.asyncio
async def test_hr_attendance_today_allowed_for_company_admin_without_employee_record():
    fake_data = {"date": "2026-12-29", "total_records": 10, "present": 8, "late": 1, "absent": 1, "on_leave": 0}
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=True)
        mock_instance.get_employee = AsyncMock(return_value=None)
        mock_instance.get_company_attendance_today = AsyncMock(return_value=fake_data)

        res = await hr_attendance_today(HrAttendanceTodayInput(company_id="comp_1", user_id="usr_company_admin"))
        assert res["present"] == 8
        assert res["total_records"] == 10
        mock_instance.is_company_attendance_admin.assert_awaited_once_with("comp_1", "usr_company_admin")
        mock_instance.get_employee.assert_not_called()


@pytest.mark.asyncio
async def test_hr_attendance_today_admin_sql_checks_company_roles_and_hr_permissions():
    from src.tools.repositories.hr_repository import (
        COMPANY_ATTENDANCE_ADMIN_ROLES,
        COMPANY_ATTENDANCE_PERMISSIONS,
        HrRepository,
    )

    captured: dict[str, Any] = {}

    class _FakeSess:
        async def execute(self, stmt, params):
            captured["sql"] = str(stmt)
            captured["params"] = params
            return type("R", (), {"mappings": lambda self: type("M", (), {"first": lambda self: {"is_authorized": True}})()})()

    repo = HrRepository(_FakeSess())
    allowed = await repo.is_company_attendance_admin("comp_h2m", "usr_habiba")
    assert allowed is True
    assert "public.user_companies" in captured["sql"]
    assert "public.role_permissions" in captured["sql"]
    assert "public.users" in captured["sql"]
    assert "public.hr_departments" in captured["sql"]
    assert captured["params"]["cid"] == "comp_h2m"
    assert captured["params"]["uid"] == "usr_habiba"
    assert "COMPANY_ADMIN" in captured["params"]["admin_roles"]
    assert "OWNER" in captured["params"]["admin_roles"]
    assert captured["params"]["admin_roles"] == list(COMPANY_ATTENDANCE_ADMIN_ROLES)
    assert captured["params"]["hr_perms"] == list(COMPANY_ATTENDANCE_PERMISSIONS)


@pytest.mark.asyncio
async def test_attendance_today_denied_for_regular_employee():
    fake_emp = {"id": "emp_01", "userId": "usr_regular"}
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=False)
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_instance.is_people_manager = AsyncMock(return_value=False)

        res = await hr_attendance_today(HrAttendanceTodayInput(company_id="comp_1", user_id="usr_regular"))
        assert "error" in res
        assert "غير مصرح" in res["error"]


@pytest.mark.asyncio
async def test_leave_balance_ignores_foreign_employee_id():
    fake_emp = {"id": "emp_01", "userId": "usr_1", "firstName": "أحمد", "lastName": "علي"}
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)

        # Passing a foreign employee_id
        res = await hr_leave_balance(HrLeaveBalanceInput(
            company_id="comp_1",
            user_id="usr_1",
            employee_id="emp_foreign",
        ))
        # Must deny access to foreign employee data
        assert res.get("error") == "غير مصرح بالوصول لبيانات موظف آخر"
        assert "emp_foreign" not in str(res)
        # Ensure repository was scoped by user_id only
        mock_instance.get_employee.assert_awaited_once_with("comp_1", user_id="usr_1")


@pytest.mark.asyncio
async def test_team_attendance_denied_without_reports():
    fake_emp = {"id": "emp_01", "userId": "usr_regular", "firstName": "علي", "lastName": "حسن"}
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_instance.is_people_manager = AsyncMock(return_value=False)
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=False)

        res = await hr_team_attendance(HrTeamAttendanceInput(company_id="comp_1", user_id="usr_regular"))
        assert "error" in res
        assert "غير مصرح" in res["error"]


@pytest.mark.asyncio
async def test_team_attendance_allowed_for_company_admin_without_subordinates():
    fake_company_records = [
        {
            "id": "emp_10",
            "firstName": "أحمد",
            "lastName": "علي",
            "employeeNumber": "EMP-010",
            "date": "2026-12-30",
            "checkIn": "2026-12-30T08:01:00Z",
            "checkOut": "2026-12-30T16:00:00Z",
            "workHours": 7.98,
            "lateMinutes": 0,
            "status": "PRESENT",
        }
    ]
    with (
        patch("src.tools.definitions.hr.HrRepository") as MockRepo,
        patch("src.tools.definitions.hr.resolve_tz", return_value=timezone(timedelta(hours=2))),
    ):
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value={"id": "emp_admin", "firstName": "حبيبة", "lastName": "صبحي"})
        mock_instance.is_people_manager = AsyncMock(return_value=False)
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=True)
        mock_instance.get_company_employees_attendance_today = AsyncMock(return_value=fake_company_records)
        mock_instance.get_company_timezone = AsyncMock(return_value="Africa/Cairo")

        res = await hr_team_attendance(HrTeamAttendanceInput(company_id="comp_1", user_id="usr_habiba"))
        assert "error" not in res
        assert res["scope"] == "company"
        assert res["team_count"] == 1
        formatted = _format_hr_team_attendance(res)
        assert "أحمد علي" in formatted
        assert "10:01" in formatted
        assert "18:00" in formatted


@pytest.mark.asyncio
async def test_team_attendance_returns_only_subordinates():
    fake_manager = {"id": "mgr_01", "userId": "usr_mgr", "firstName": "سارة", "lastName": "إبراهيم"}
    fake_subordinates = [
        {
            "id": "emp_10",
            "firstName": "أحمد",
            "lastName": "علي",
            "employeeNumber": "EMP-010",
            "date": "2026-11-02",
            "checkIn": "09:05",
            "checkOut": None,
            "workHours": None,
            "lateMinutes": 5,
            "status": "LATE",
        },
        {
            "id": "emp_11",
            "firstName": "محمود",
            "lastName": "عادل",
            "employeeNumber": "EMP-011",
            "date": "2026-11-02",
            "checkIn": "08:55",
            "checkOut": None,
            "workHours": None,
            "lateMinutes": 0,
            "status": "PRESENT",
        },
    ]
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_manager)
        mock_instance.is_people_manager = AsyncMock(return_value=True)
        mock_instance.get_team_attendance_today = AsyncMock(return_value=fake_subordinates)
        mock_instance.get_company_timezone = AsyncMock(return_value="Africa/Cairo")

        res = await hr_team_attendance(HrTeamAttendanceInput(company_id="comp_1", user_id="usr_mgr"))
        assert "error" not in res
        assert res["team_count"] == 2
        assert len(res["records"]) == 2
        assert res["records"][0]["id"] == "emp_10"
        assert res["records"][1]["id"] == "emp_11"
        mock_instance.get_team_attendance_today.assert_awaited_once_with("comp_1", "mgr_01")

        formatted = _format_hr_team_attendance(res)
        assert "أحمد علي" in formatted
        assert "محمود عادل" in formatted
        assert "تأخير 5 دقيقة" in formatted


@pytest.mark.asyncio
async def test_hr_monthly_attendance_report_company_admin_all_employees():
    from datetime import date

    raw = {
        "employees": [
            {"id": "emp_1", "userId": "usr_1", "firstName": "محمد", "lastName": "سعيد", "employeeNumber": "EMP-1", "departmentName": "المبيعات"},
            {"id": "emp_2", "userId": "usr_2", "firstName": "سلمى", "lastName": "طارق", "employeeNumber": "EMP-2", "departmentName": "الدعم"},
        ],
        "records": [
            {
                "userId": "usr_1",
                "date": "2026-12-29",
                "checkIn": "2026-12-29T08:04:00Z",
                "checkOut": "2026-12-29T16:00:00Z",
                "workHours": 7.93,
                "lateMinutes": 0,
                "status": "PRESENT",
            },
            {
                "userId": "usr_1",
                "date": "2026-12-30",
                "checkIn": "2026-12-30T08:39:00Z",
                "checkOut": None,
                "workHours": 0,
                "lateMinutes": 29,
                "status": "LATE",
            },
        ],
    }
    with (
        patch("src.tools.definitions.hr.HrRepository") as MockRepo,
        patch("src.tools.definitions.hr.resolve_tz", return_value=timezone(timedelta(hours=2))),
    ):
        mock_instance = MockRepo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=True)
        mock_instance.get_company_timezone = AsyncMock(return_value="Africa/Cairo")
        mock_instance.get_company_monthly_attendance = AsyncMock(return_value=raw)

        res = await hr_monthly_attendance_report(
            HrMonthlyAttendanceReportInput(company_id="comp_1", user_id="usr_habiba", month=12, year=2026)
        )
        assert "error" not in res
        assert res["period"] == "2026-12"
        assert res["scope"] == "company"
        assert res["total_employees"] == 2
        assert res["total_late_minutes"] == 29
        emp1 = res["employees"][0]
        assert emp1["attended_days"] == 2
        assert emp1["late_days"] == 1
        assert emp1["daily_records"][0]["check_in"] == "10:04"
        assert emp1["daily_records"][0]["check_out"] == "18:00"
        mock_instance.get_company_monthly_attendance.assert_awaited_once_with(
            company_id="comp_1",
            start_date=date(2026, 12, 1),
            end_date=date(2026, 12, 31),
            manager_employee_id=None,
            employee_name=None,
        )

        formatted = _format_hr_monthly_attendance_report(res)
        assert "2026-12" in formatted
        assert "محمد سعيد" in formatted
        assert "10:04" in formatted
        assert "تأخير 29 د" in formatted


@pytest.mark.asyncio
async def test_hr_monthly_attendance_report_people_manager_scoped_to_team():
    from datetime import date

    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=False)
        mock_instance.get_employee = AsyncMock(return_value={"id": "mgr_01", "userId": "usr_mgr"})
        mock_instance.is_people_manager = AsyncMock(return_value=True)
        mock_instance.get_company_timezone = AsyncMock(return_value="Africa/Cairo")
        mock_instance.get_company_monthly_attendance = AsyncMock(return_value={"employees": [], "records": []})

        res = await hr_monthly_attendance_report(
            HrMonthlyAttendanceReportInput(company_id="comp_1", user_id="usr_mgr", month=12, year=2026)
        )
        assert res["scope"] == "team"
        mock_instance.get_company_monthly_attendance.assert_awaited_once_with(
            company_id="comp_1",
            start_date=date(2026, 12, 1),
            end_date=date(2026, 12, 31),
            manager_employee_id="mgr_01",
            employee_name=None,
        )


@pytest.mark.asyncio
async def test_hr_monthly_attendance_report_denied_for_regular_employee():
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=False)
        mock_instance.get_employee = AsyncMock(return_value={"id": "emp_01", "userId": "usr_regular"})
        mock_instance.is_people_manager = AsyncMock(return_value=False)

        res = await hr_monthly_attendance_report(
            HrMonthlyAttendanceReportInput(company_id="comp_1", user_id="usr_regular", month=12, year=2026)
        )
        assert "error" in res
        assert "غير مصرح" in res["error"]


def test_hr_monthly_attendance_report_merges_into_persisted_hr_assistant():
    from src.tools.runtime_inventory import merge_role_shipping_tools

    merged = set(merge_role_shipping_tools(["hr_attendance_today", "hr_team_attendance"], "HR_ASSISTANT"))
    assert "hr_monthly_attendance_report" in merged


@pytest.mark.asyncio
async def test_hr_requests_status_includes_advances():
    fake_emp = {"id": "emp_01", "userId": "usr_1"}
    fake_status = {
        "leaves": [{"type": "ANNUAL", "startDate": "2026-11-01", "endDate": "2026-11-03", "totalDays": 3, "status": "PENDING"}],
        "permissions": [{"date": "2026-11-04", "startTime": "09:00", "endTime": "10:00", "totalHours": 1.0, "status": "APPROVED"}],
        "advances": [{"createdAt": "2026-11-01", "amount": 1000.0, "status": "PENDING"}],
    }
    with patch("src.tools.definitions.hr.HrRepository") as MockRepo:
        mock_instance = MockRepo.return_value
        mock_instance.get_employee = AsyncMock(return_value=fake_emp)
        mock_instance.get_requests_status = AsyncMock(return_value=fake_status)

        res = await hr_requests_status(HrRequestsStatusInput(company_id="comp_1", user_id="usr_1"))
        assert len(res["advances"]) == 1
        formatted = _format_hr_requests_status(res)
        assert "طلبات السلف الأخيرة" in formatted
        assert "1,000" in formatted


@pytest.mark.asyncio
async def test_hr_monthly_attendance_report_inferred_absence_leaves_holidays_and_incomplete_day():
    """Verify inferred absences, approved leave/permission exclusion, hireDate, no-records distinction, and incomplete today."""
    from datetime import datetime as _dt

    # Dec 2026: Sat-Thu working ([0,1,2,3,4,6]), Fri off (4, 11, 18, 25).
    # Test custom range 2026-12-26..2026-12-30 with today_local = 2026-12-30:
    #   2026-12-26 (Sat, work)
    #   2026-12-27 (Sun, work) -> public holiday
    #   2026-12-28 (Mon, work)
    #   2026-12-29 (Tue, work)
    #   2026-12-30 (Wed, work, today_local)
    raw = {
        "settings": {
            "workDays": "[0,1,2,3,4,6]",
            "publicHolidays": '["2026-12-27"]',
        },
        "employees": [
            {
                "id": "emp_1",
                "userId": "usr_1",
                "firstName": "أسامة",
                "lastName": "فرحات",
                "employeeNumber": "EMP00002",
                "departmentName": "المبيعات",
                "status": "ACTIVE",
                "hireDate": "2026-01-01T00:00:00Z",
            },
            {
                "id": "user:usr_no_hr",
                "userId": "usr_no_hr",
                "firstName": "mokh",
                "lastName": "mokh",
                "employeeNumber": "EMP00008",
                "departmentName": "بدون قسم",
                "status": "ACTIVE",
                "hireDate": "2026-12-28T00:00:00Z",
            },
        ],
        "records": [
            {
                "userId": "usr_1",
                "date": "2026-12-26",
                "checkIn": "2026-12-26T08:00:00Z",
                "checkOut": "2026-12-26T16:00:00Z",
                "workHours": 8.0,
                "lateMinutes": 0,
                "status": "PRESENT",
            },
            {
                "userId": "usr_1",
                "date": "2026-12-30",
                "checkIn": "2026-12-30T08:20:00Z",
                "checkOut": None,
                "workHours": 0,
                "lateMinutes": 20,
                "status": "LATE",
            },
        ],
        # usr_1 had approved leave on 2026-12-28; 2026-12-29 is missing => 1 inferred absence!
        "leaves": [
            {"userId": "usr_1", "employeeId": "emp_1", "startDate": "2026-12-28", "endDate": "2026-12-28"}
        ],
        "permissions": [],
        "exceptions": [],
    }
    fake_now = _dt(2026, 12, 30, 12, 0, tzinfo=timezone(timedelta(hours=2)))
    with (
        patch("src.tools.definitions.hr.HrRepository") as mock_repo,
        patch("src.tools.definitions.hr.resolve_tz", return_value=timezone(timedelta(hours=2))),
        patch("src.tools.definitions.hr.now_in", return_value=fake_now),
    ):
        mock_instance = mock_repo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=True)
        mock_instance.get_company_timezone = AsyncMock(return_value="Africa/Cairo")
        mock_instance.get_company_monthly_attendance = AsyncMock(return_value=raw)

        res = await hr_monthly_attendance_report(
            HrMonthlyAttendanceReportInput(
                company_id="comp_1",
                user_id="usr_admin",
                start_date="2026-12-26",
                end_date="2026-12-30",
            )
        )
        assert res["total_employees"] == 2
        assert res["employees_without_records_count"] == 1
        assert res["total_incomplete_days"] == 1

        emp1 = res["employees"][0]
        assert emp1["attended_days"] == 2
        assert emp1["completed_days"] == 1
        assert emp1["incomplete_days"] == 1
        assert emp1["incomplete_dates"] == ["2026-12-30"]
        assert emp1["on_leave_days"] == 1
        assert emp1["inferred_absent_days"] == 1
        assert emp1["absent_days"] == 1
        assert emp1["absent_dates"] == ["2026-12-29"]
        assert emp1["daily_records"][1]["incomplete"] is True
        assert emp1["daily_records"][1]["incomplete_reason"] == "اليوم الجاري — لم ينصرف بعد"

        # usr_no_hr hired 2026-12-28: 26/27 skipped, 28 & 29 absent (2 days), today (30) not counted absent yet
        emp2 = res["employees"][1]
        assert emp2["employee_number"] == "EMP00008"
        assert emp2["record_status"] == "NO_RECORDS"
        assert emp2["has_attendance_records"] is False
        assert emp2["absent_days"] == 2
        assert emp2["absent_dates"] == ["2026-12-28", "2026-12-29"]

        formatted = _format_hr_monthly_attendance_report(res)
        assert "لا توجد سجلات بصمة" in formatted
        assert "لم ينصرف بعد" in formatted
        assert "2026-12-29" in formatted
        assert "EMP00008" in formatted


@pytest.mark.asyncio
async def test_hr_monthly_attendance_report_excludes_approved_permissions_and_exceptions():
    from datetime import datetime as _dt

    raw = {
        "settings": {"workDays": "[0,1,2,3,4,6]", "publicHolidays": "[]"},
        "employees": [
            {
                "id": "emp_1",
                "userId": "usr_1",
                "firstName": "حبيبة",
                "lastName": "صبحي",
                "employeeNumber": "EMP00010",
                "departmentName": "HR",
                "status": "ACTIVE",
                "hireDate": "2026-01-01T00:00:00Z",
            }
        ],
        "records": [],
        "leaves": [],
        "permissions": [{"employeeId": "emp_1", "date": "2026-12-28"}],
        "exceptions": [{"userId": "usr_1", "date": "2026-12-29"}],
    }
    fake_now = _dt(2026, 12, 31, 10, 0, tzinfo=timezone(timedelta(hours=2)))
    with (
        patch("src.tools.definitions.hr.HrRepository") as mock_repo,
        patch("src.tools.definitions.hr.resolve_tz", return_value=timezone(timedelta(hours=2))),
        patch("src.tools.definitions.hr.now_in", return_value=fake_now),
    ):
        mock_instance = mock_repo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=True)
        mock_instance.get_company_timezone = AsyncMock(return_value="Africa/Cairo")
        mock_instance.get_company_monthly_attendance = AsyncMock(return_value=raw)

        res = await hr_monthly_attendance_report(
            HrMonthlyAttendanceReportInput(
                company_id="comp_1",
                user_id="usr_admin",
                start_date="2026-12-28",
                end_date="2026-12-29",
            )
        )
        emp = res["employees"][0]
        assert emp["excused_days"] == 2
        assert emp["absent_days"] == 0


@pytest.mark.asyncio
async def test_hr_repository_monthly_attendance_includes_users_without_hr_employee_row():
    """Ensure users with employeeNumber who lack an hr_employees row (e.g. EMP00008) are included."""
    from datetime import date

    from src.tools.repositories.hr_repository import HrRepository

    class _FakeResult:
        def __init__(self, rows):
            self._rows = rows

        def mappings(self):
            return self

        def all(self):
            return self._rows

        def first(self):
            return self._rows[0] if self._rows else None

    executed_sql: list[str] = []

    class _FakeSession:
        async def execute(self, stmt, params=None):
            sql = str(stmt)
            executed_sql.append(sql)
            if "FROM public.users u" in sql and "CONCAT('user:', u.id)" in sql:
                return _FakeResult([
                    {
                        "id": "user:usr_8",
                        "userId": "usr_8",
                        "firstName": "mokh",
                        "lastName": "mokh",
                        "employeeNumber": "EMP00008",
                        "status": "ACTIVE",
                        "hireDate": None,
                        "terminationDate": None,
                        "departmentName": None,
                        "userIsActive": True,
                        "membershipIsActive": True,
                    }
                ])
            if "FROM hr_employees e" in sql:
                return _FakeResult([
                    {
                        "id": "emp_1",
                        "userId": "usr_1",
                        "firstName": "A",
                        "lastName": "One",
                        "employeeNumber": "EMP00001",
                        "status": "ACTIVE",
                        "hireDate": None,
                        "terminationDate": None,
                        "departmentName": "Sales",
                        "userIsActive": True,
                        "membershipIsActive": True,
                    }
                ])
            if "FROM hr_settings" in sql:
                return _FakeResult([{"workDays": "[0,1,2,3,4,6]", "publicHolidays": None}])
            return _FakeResult([])

    repo = HrRepository(_FakeSession())
    res = await repo.get_company_monthly_attendance("comp_1", date(2026, 12, 1), date(2026, 12, 31))
    assert len(res["employees"]) == 2
    assert {e["employeeNumber"] for e in res["employees"]} == {"EMP00001", "EMP00008"}
    assert res["settings"]["workDays"] == "[0,1,2,3,4,6]"
    assert any("hr_leave_requests" in s for s in executed_sql)
    assert any("hr_permission_requests" in s for s in executed_sql)
    assert any("hr_attendance_exception_requests" in s for s in executed_sql)


@pytest.mark.asyncio
async def test_hr_attendance_attempts_report_execution_and_formatting():
    raw = {
        "total_matched": 2,
        "breakdown": {"GEOFENCE_FAILED": 1, "WEAK_ACCURACY": 1, "SUCCESS": 1},
        "registered_devices": [
            {
                "id": "dev_1",
                "deviceName": "جهاز المكتب",
                "deviceType": "OFFICE",
                "clientType": "DESKTOP",
                "fingerprint": "fp-11112222",
                "isApproved": True,
                "firstName": "أسامة",
                "lastName": "فرحات",
            }
        ],
        "attempts": [
            {
                "id": "att_1",
                "userId": "usr_1",
                "firstName": "أسامة",
                "lastName": "فرحات",
                "employeeNumber": "EMP00002",
                "attendanceDate": "2026-12-30",
                "attemptedAt": "2026-12-30T08:15:00Z",
                "action": "CHECK_IN",
                "result": "GEOFENCE_FAILED",
                "reason": "out_of_range",
                "deviceName": "متصفح الموظف",
                "deviceType": "PERSONAL",
                "deviceFingerprint": "fp-99998888",
                "clientIp": "41.33.10.5",
                "latitude": 31.21,
                "longitude": 29.96,
                "accuracyMeters": 35,
                "distanceMeters": 950,
                "allowedRadiusMeters": 250,
                "sameDayCheckIn": "2026-12-30T08:30:00Z",
                "sameDayLateMinutes": 15,
            }
        ],
    }
    with (
        patch("src.tools.definitions.hr.HrRepository") as mock_repo,
        patch("src.tools.definitions.hr.resolve_tz", return_value=timezone(timedelta(hours=2))),
    ):
        mock_instance = mock_repo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=True)
        mock_instance.get_company_timezone = AsyncMock(return_value="Africa/Cairo")
        mock_instance.get_company_attendance_attempts = AsyncMock(return_value=raw)

        res = await hr_attendance_attempts_report(
            HrAttendanceAttemptsReportInput(
                company_id="comp_1",
                user_id="usr_owner",
                month=12,
                year=2026,
            )
        )
        assert res["total_matched"] == 2
        assert res["failed_with_same_day_attendance"] == 1
        assert res["registered_devices_count"] == 1
        assert res["attempts"][0]["device_fingerprint"] == "fp-99998888"
        assert res["attempts"][0]["has_same_day_attendance"] is True

        formatted = _format_hr_attendance_attempts_report(res)
        assert "GEOFENCE_FAILED" in formatted
        assert "out_of_range" in formatted
        assert "مسافة 950م" in formatted
        assert "سجّل حضور ناجح بنفس اليوم" in formatted


@pytest.mark.asyncio
async def test_hr_attendance_attempts_report_denied_for_regular_employee():
    with patch("src.tools.definitions.hr.HrRepository") as mock_repo:
        mock_instance = mock_repo.return_value
        mock_instance.is_company_attendance_admin = AsyncMock(return_value=False)
        mock_instance.get_employee = AsyncMock(return_value={"id": "emp_1", "userId": "usr_reg"})
        mock_instance.is_people_manager = AsyncMock(return_value=False)

        res = await hr_attendance_attempts_report(
            HrAttendanceAttemptsReportInput(company_id="comp_1", user_id="usr_reg", month=12, year=2026)
        )
        assert "error" in res
        assert "غير مصرح" in res["error"]


def test_hr_attendance_attempts_report_merges_into_persisted_hr_assistant():
    from src.tools.runtime_inventory import merge_role_shipping_tools

    merged = set(merge_role_shipping_tools(["hr_attendance_today"], "HR_ASSISTANT"))
    assert "hr_attendance_attempts_report" in merged
    assert "hr_employee_status_update" in merged


@pytest.mark.asyncio
async def test_prepare_hr_employee_status_update_authorizes_and_resolves_candidate():
    with patch("src.tools.definitions.hr.HrRepository") as mock_repo:
        mock_inst = mock_repo.return_value
        mock_inst.is_company_hr_employees_admin = AsyncMock(return_value=False)

        denied = await prepare_hr_employee_status_update(
            {"company_id": "comp_1", "employee_identifier": "EMP00008", "status": "TERMINATED"},
            asker_user_id="usr_regular",
        )
        assert denied["success"] is False
        assert "غير مصرح" in denied["error"]

        mock_inst.is_company_hr_employees_admin = AsyncMock(return_value=True)
        mock_inst.find_employee_candidates = AsyncMock(
            return_value=[
                {
                    "id": "emp_8",
                    "userId": "usr_8",
                    "employeeNumber": "EMP00008",
                    "firstName": "mokh",
                    "lastName": "mokh",
                    "status": "ACTIVE",
                }
            ]
        )

        self_blocked = await prepare_hr_employee_status_update(
            {"company_id": "comp_1", "employee_identifier": "EMP00008", "status": "TERMINATED"},
            asker_user_id="usr_8",
        )
        assert self_blocked["success"] is False
        assert "حسابك الشخصي" in self_blocked["error"]

        ok = await prepare_hr_employee_status_update(
            {
                "company_id": "comp_1",
                "employee_identifier": "EMP00008",
                "status": "TERMINATED",
                "reason": "ترك العمل",
                "last_working_day": "2026-12-30",
            },
            asker_user_id="usr_owner",
        )
        assert ok["success"] is True
        assert "EMP00008" in ok["summary"]
        assert ok["action_args"]["employee_id"] == "emp_8"
        assert ok["action_args"]["user_id"] == "usr_owner"


@pytest.mark.asyncio
async def test_hr_employee_status_update_executes_backend_capability_and_formats():
    fake_api_res = {
        "success": True,
        "employee": {
            "id": "emp_8",
            "firstName": "mokh",
            "lastName": "mokh",
            "employeeNumber": "EMP00008",
            "status": "TERMINATED",
        },
    }
    with (
        patch("src.tools.definitions.hr.HrRepository") as mock_repo,
        patch("src.tools.definitions.hr.get_backend_client") as mock_client_fn,
    ):
        mock_inst = mock_repo.return_value
        mock_inst.is_company_hr_employees_admin = AsyncMock(return_value=True)
        mock_inst.find_employee_candidates = AsyncMock(
            return_value=[
                {
                    "id": "emp_8",
                    "userId": "usr_8",
                    "employeeNumber": "EMP00008",
                    "firstName": "mokh",
                    "lastName": "mokh",
                }
            ]
        )
        mock_client = mock_client_fn.return_value
        mock_client.request_capability = AsyncMock(return_value=fake_api_res)

        res = await hr_employee_status_update(
            HrEmployeeStatusUpdateInput(
                company_id="comp_1",
                user_id="usr_owner",
                employee_identifier="EMP00008",
                status="TERMINATED",
                reason="ترك العمل",
            )
        )
        assert res["success"] is True
        assert res["status"] == "TERMINATED"
        mock_client.request_capability.assert_awaited_once_with(
            "POST",
            "/api/v1/hr/employees/emp_8/status",
            json_body={"companyId": "comp_1", "status": "TERMINATED", "reason": "ترك العمل"},
            as_user="usr_owner",
        )
        formatted = _format_hr_employee_status_update(res)
        assert "mokh mokh" in formatted
        assert "EMP00008" in formatted
        assert "الرسائل والمهام اليومية" in formatted


@pytest.mark.asyncio
async def test_hr_monthly_attendance_report_excludes_suspended_employee_from_absence():
    from datetime import datetime as _dt

    raw = {
        "employees": [
            {
                "id": "emp_susp",
                "userId": "usr_susp",
                "firstName": "Suspended",
                "lastName": "Staff",
                "employeeNumber": "EMP00012",
                "status": "SUSPENDED",
                "hireDate": "2026-01-01",
                "terminationDate": None,
                "userIsActive": False,
                "membershipIsActive": False,
            },
        ],
        "records": [],
        "leaves": [],
        "permissions": [],
        "exceptions": [],
        "settings": {"workDays": "[0,1,2,3,4,6]", "publicHolidays": "[]"},
    }
    with (
        patch("src.tools.definitions.hr.HrRepository") as mock_repo,
        patch("src.tools.definitions.hr.now_in", return_value=_dt(2026, 12, 31, 12, 0)),
    ):
        mock_inst = mock_repo.return_value
        mock_inst.is_company_attendance_admin = AsyncMock(return_value=True)
        mock_inst.get_company_timezone = AsyncMock(return_value="Africa/Cairo")
        mock_inst.get_company_monthly_attendance = AsyncMock(return_value=raw)

        res = await hr_monthly_attendance_report(
            HrMonthlyAttendanceReportInput(
                company_id="comp_1", user_id="usr_owner", month=12, year=2026
            )
        )
        assert res["total_absent_days"] == 0
        assert res["employees"][0]["absent_days"] == 0


def test_hr_employee_status_update_is_open_mode_blocked():
    from src.pipeline.stages.skills_pipeline import OPEN_MODE_BLOCKED_TOOLS

    assert "hr_employee_status_update" in OPEN_MODE_BLOCKED_TOOLS
