from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import text

from src.tools.repositories.base import BaseRepository

# Employee has no emergency-leave balance column; Egyptian Labour Law caps
# casual/emergency leave at 6 days per year, so that is the entitlement.
EMERGENCY_LEAVE_DEFAULT_DAYS = 6

COMPANY_ATTENDANCE_ADMIN_ROLES = (
    "OWNER",
    "COMPANY_ADMIN",
    "SUPER_ADMIN",
    "ADMIN",
    "MANAGER",
    "HR_MANAGER",
    "HR_ADMIN",
)
COMPANY_ATTENDANCE_PERMISSIONS = ("hr.attendance", "hr.employees", "hr.*", "*")


class HrRepository(BaseRepository):
    async def get_employee(
        self,
        company_id: str,
        user_id: str | None = None,
        employee_id: str | None = None,
    ) -> dict[str, Any] | None:
        """Fetch employee details scoped by company and user_id or employee_id."""
        if not user_id and not employee_id:
            return None

        query = """
            SELECT
                e.id,
                e."companyId",
                e."userId",
                e."employeeNumber",
                e."firstName",
                e."lastName",
                e.email,
                e.phone,
                e."hireDate",
                e."contractType",
                e."workLocation",
                e."baseSalary",
                e.currency,
                e."annualLeaveBalance",
                e."sickLeaveBalance",
                e.status,
                d.name AS "departmentName",
                CONCAT(m."firstName", ' ', m."lastName") AS "managerName"
            FROM hr_employees e
            LEFT JOIN hr_departments d ON d.id = e."departmentId"
            LEFT JOIN hr_employees m ON m.id = e."managerId"
            WHERE e."companyId" = :cid
        """
        params: dict[str, Any] = {"cid": company_id}

        if user_id:
            query += ' AND e."userId" = :uid'
            params["uid"] = user_id
        elif employee_id:
            query += " AND e.id = :eid"
            params["eid"] = employee_id

        query += " LIMIT 1"

        res = await self._session.execute(text(query), params)
        row = res.mappings().first()
        return dict(row) if row else None

    async def get_my_attendance(
        self,
        company_id: str,
        user_id: str,
        limit: int = 7,
    ) -> dict[str, Any]:
        """Fetch today's attendance and recent records for the employee."""
        res_today = await self._session.execute(
            text("""
                SELECT
                    id, date, "checkIn", "checkOut", "workHours", "lateMinutes", status, "workMode"
                FROM hr_attendances
                WHERE "companyId" = :cid AND "userId" = :uid AND date = CURRENT_DATE
                LIMIT 1
            """),
            {"cid": company_id, "uid": user_id},
        )
        today_row = res_today.mappings().first()

        res_recent = await self._session.execute(
            text("""
                SELECT
                    id, date, "checkIn", "checkOut", "workHours", "lateMinutes", status, "workMode"
                FROM hr_attendances
                WHERE "companyId" = :cid AND "userId" = :uid
                ORDER BY date DESC
                LIMIT :limit
            """),
            {"cid": company_id, "uid": user_id, "limit": limit},
        )
        recent_rows = [dict(r) for r in res_recent.mappings().all()]

        return {
            "today": dict(today_row) if today_row else None,
            "recent": recent_rows,
        }

    async def get_leave_balance(
        self,
        company_id: str,
        employee_id: str,
        user_id: str | None = None,
    ) -> dict[str, Any] | None:
        """Fetch leave balance and count taken leave days for the current year."""
        res_emp = await self._session.execute(
            text("""
                SELECT
                    id,
                    "userId",
                    "annualLeaveBalance",
                    "sickLeaveBalance"
                FROM hr_employees
                WHERE "companyId" = :cid AND id = :eid
                LIMIT 1
            """),
            {"cid": company_id, "eid": employee_id},
        )
        emp_row = res_emp.mappings().first()
        if not emp_row:
            return None

        effective_uid = user_id or emp_row.get("userId") or ""

        # Count approved leaves in current year
        res_leaves = await self._session.execute(
            text("""
                SELECT
                    type::text AS leave_type,
                    COALESCE(SUM("totalDays"), 0) AS taken_days
                FROM hr_leave_requests
                WHERE "companyId" = :cid
                  AND ("employeeEmployeeLeavesId" = :eid OR ("userId" IS NOT NULL AND "userId" = :uid))
                  AND status = 'APPROVED'
                  AND EXTRACT(YEAR FROM "startDate") = EXTRACT(YEAR FROM CURRENT_DATE)
                GROUP BY type
            """),
            {"cid": company_id, "eid": employee_id, "uid": effective_uid},
        )
        taken_map = {row["leave_type"]: int(row["taken_days"]) for row in res_leaves.mappings().all()}

        annual_total = int(emp_row["annualLeaveBalance"] or 21)
        sick_total = int(emp_row["sickLeaveBalance"] or 15)
        annual_taken = taken_map.get("ANNUAL", 0)
        sick_taken = taken_map.get("SICK", 0)
        emergency_taken = taken_map.get("EMERGENCY", 0)

        return {
            "annual_balance": max(0, annual_total - annual_taken),
            "annual_total": annual_total,
            "annual_taken": annual_taken,
            "sick_balance": max(0, sick_total - sick_taken),
            "sick_total": sick_total,
            "sick_taken": sick_taken,
            "emergency_total": EMERGENCY_LEAVE_DEFAULT_DAYS,
            "emergency_taken": emergency_taken,
            "emergency_remaining": max(0, EMERGENCY_LEAVE_DEFAULT_DAYS - emergency_taken),
        }

    async def create_leave_request(
        self,
        company_id: str,
        user_id: str,
        employee_id: str,
        leave_type: str,
        start_date: str,
        end_date: str,
        reason: str | None = None,
    ) -> dict[str, Any]:
        """Create a new leave request in hr_leave_requests."""
        d_start = datetime.strptime(start_date, "%Y-%m-%d").date()
        d_end = datetime.strptime(end_date, "%Y-%m-%d").date()
        total_days = max(1, (d_end - d_start).days + 1)
        req_id = str(uuid.uuid4())

        await self._session.execute(
            text("""
                INSERT INTO hr_leave_requests (
                    id, "companyId", "userId", "employeeEmployeeLeavesId",
                    type, "startDate", "endDate", "totalDays",
                    reason, status, "createdAt", "updatedAt"
                ) VALUES (
                    :id, :cid, :uid, :eid,
                    CAST(:type AS hr_leave_requests_type), :s_date, :e_date, :days,
                    :reason, CAST('PENDING' AS hr_leave_requests_status), NOW(), NOW()
                )
            """),
            {
                "id": req_id,
                "cid": company_id,
                "uid": user_id,
                "eid": employee_id,
                "type": leave_type.upper(),
                "s_date": d_start,
                "e_date": d_end,
                "days": total_days,
                "reason": reason or "",
            },
        )
        await self._session.commit()

        return {
            "request_id": req_id,
            "leave_type": leave_type.upper(),
            "start_date": start_date,
            "end_date": end_date,
            "total_days": total_days,
            "status": "PENDING",
        }

    async def create_permission_request(
        self,
        company_id: str,
        employee_id: str,
        date_str: str,
        start_time: str,
        end_time: str,
        reason: str,
        permission_type: str = "NON_DEDUCTIBLE",
    ) -> dict[str, Any]:
        """Create a new permission request in hr_permission_requests."""
        req_id = str(uuid.uuid4())
        perm_date = datetime.strptime(date_str, "%Y-%m-%d").date()

        t1 = datetime.strptime(start_time, "%H:%M")
        t2 = datetime.strptime(end_time, "%H:%M")
        diff_hours = max(0.5, round((t2 - t1).total_seconds() / 3600.0, 2))

        await self._session.execute(
            text("""
                INSERT INTO hr_permission_requests (
                    id, "companyId", "employeeId",
                    type, date, "startTime", "endTime",
                    "totalHours", reason, status, "createdAt", "updatedAt"
                ) VALUES (
                    :id, :cid, :eid,
                    CAST(:type AS "HrPermissionType"), :p_date, :s_time, :e_time,
                    :hours, :reason, CAST('PENDING' AS "HrPermissionStatus"), NOW(), NOW()
                )
            """),
            {
                "id": req_id,
                "cid": company_id,
                "eid": employee_id,
                "type": permission_type.upper(),
                "p_date": perm_date,
                "s_time": start_time,
                "e_time": end_time,
                "hours": Decimal(str(diff_hours)),
                "reason": reason,
            },
        )
        await self._session.commit()

        return {
            "request_id": req_id,
            "date": date_str,
            "start_time": start_time,
            "end_time": end_time,
            "total_hours": diff_hours,
            "status": "PENDING",
        }

    async def get_requests_status(
        self,
        company_id: str,
        employee_id: str,
        user_id: str | None = None,
        limit: int = 5,
    ) -> dict[str, Any]:
        """Fetch pending and recent leave/permission requests."""
        leaves = await self._session.execute(
            text("""
                SELECT
                    id, type::text AS type, "startDate", "endDate", "totalDays", status::text AS status, "createdAt"
                FROM hr_leave_requests
                WHERE "companyId" = :cid AND ("employeeEmployeeLeavesId" = :eid OR ("userId" IS NOT NULL AND "userId" = :uid))
                ORDER BY "createdAt" DESC
                LIMIT :limit
            """),
            {"cid": company_id, "eid": employee_id, "uid": user_id or "", "limit": limit},
        )
        permissions = await self._session.execute(
            text("""
                SELECT
                    id, type::text AS type, date, "startTime", "endTime", "totalHours", status::text AS status, "createdAt"
                FROM hr_permission_requests
                WHERE "companyId" = :cid AND "employeeId" = :eid
                ORDER BY "createdAt" DESC
                LIMIT :limit
            """),
            {"cid": company_id, "eid": employee_id, "limit": limit},
        )

        advances = await self.get_my_advances(
            company_id=company_id,
            user_id=user_id or "",
            employee_id=employee_id,
            limit=limit,
        )

        return {
            "leaves": [dict(r) for r in leaves.mappings().all()],
            "permissions": [dict(r) for r in permissions.mappings().all()],
            "advances": advances,
        }

    async def get_payslip(
        self,
        company_id: str,
        user_id: str,
        month: int | None = None,
        year: int | None = None,
    ) -> dict[str, Any] | None:
        """Fetch employee payslip for a given month and year or the most recent one."""
        query = """
            SELECT
                id, month, year, "periodStart", "periodEnd",
                "baseSalary", "workingDays", "actualWorkDays",
                "totalAllowances", "totalDeductions", "overtimeHours",
                "overtimeAmount", bonuses, "socialInsurance", "taxAmount",
                "grossSalary", "netSalary", status::text AS status, "paidAt"
            FROM hr_payrolls
            WHERE "companyId" = :cid AND "userId" = :uid
        """
        params: dict[str, Any] = {"cid": company_id, "uid": user_id}

        if month and year:
            query += " AND month = :m AND year = :y"
            params["m"] = month
            params["y"] = year
        else:
            query += " ORDER BY year DESC, month DESC"

        query += " LIMIT 1"

        res = await self._session.execute(text(query), params)
        row = res.mappings().first()
        return dict(row) if row else None

    async def get_company_attendance_today(self, company_id: str) -> dict[str, Any]:
        """Get company-wide today's attendance summary (for managers)."""
        res = await self._session.execute(
            text("""
                SELECT
                    COUNT(*) AS total_records,
                    COUNT(*) FILTER (WHERE status = 'PRESENT') AS present_count,
                    COUNT(*) FILTER (WHERE status = 'LATE') AS late_count,
                    COUNT(*) FILTER (WHERE status = 'ABSENT') AS absent_count,
                    COUNT(*) FILTER (WHERE status = 'ON_LEAVE') AS leave_count
                FROM hr_attendances
                WHERE "companyId" = :cid AND date = CURRENT_DATE
            """),
            {"cid": company_id},
        )
        row = res.mappings().first()
        if not row:
            return {
                "date": str(date.today()),
                "total_records": 0,
                "present": 0,
                "late": 0,
                "absent": 0,
                "on_leave": 0,
            }

        return {
            "date": str(date.today()),
            "total_records": int(row["total_records"] or 0),
            "present": int(row["present_count"] or 0),
            "late": int(row["late_count"] or 0),
            "absent": int(row["absent_count"] or 0),
            "on_leave": int(row["leave_count"] or 0),
        }

    async def is_company_hr_employees_admin(self, company_id: str, user_id: str) -> bool:
        """True when user holds an owner/admin/HR role or explicit hr.employees permission."""
        if not company_id or not user_id:
            return False

        res = await self._session.execute(
            text("""
                SELECT (
                    EXISTS (
                        SELECT 1
                        FROM public.user_companies uc
                        LEFT JOIN public.roles r ON r.id = uc."roleId"
                        WHERE uc."userId" = :uid
                          AND uc."companyId" = :cid
                          AND uc."isActive" = TRUE
                          AND (
                              UPPER(COALESCE(r.key, uc.role::text)) = ANY(CAST(:admin_roles AS text[]))
                              OR EXISTS (
                                  SELECT 1
                                  FROM public.role_permissions rp
                                  JOIN public.permissions p ON p.id = rp."permissionId"
                                  WHERE rp."roleId" = uc."roleId"
                                    AND p."isActive" = TRUE
                                    AND p.key = ANY(CAST(:emp_perms AS text[]))
                              )
                          )
                    )
                    OR EXISTS (
                        SELECT 1
                        FROM public.users u
                        WHERE u.id = :uid
                          AND u."isActive" = TRUE
                          AND (
                              UPPER(u.role::text) = 'SUPER_ADMIN'
                              OR (
                                  u."companyId" = :cid
                                  AND UPPER(u.role::text) = ANY(CAST(:admin_roles AS text[]))
                              )
                          )
                    )
                ) AS is_authorized
            """),
            {
                "cid": company_id,
                "uid": user_id,
                "admin_roles": list(COMPANY_ATTENDANCE_ADMIN_ROLES),
                "emp_perms": ["hr.employees", "hr.*", "*"],
            },
        )
        return bool(res.scalar())

    async def find_employee_candidates(self, company_id: str, identifier: str) -> list[dict[str, Any]]:
        """Resolve an employee or company user by ID, userId, employeeNumber, email, or name."""
        needle = str(identifier or "").strip()
        if not company_id or not needle:
            return []

        exact_res = await self._session.execute(
            text("""
                SELECT e.id, e."userId", e."employeeNumber", e."firstName", e."lastName",
                       e.email, e.status::text AS status,
                       COALESCE(u."isActive", TRUE) AS "userIsActive"
                FROM hr_employees e
                LEFT JOIN public.users u ON u.id = e."userId"
                WHERE e."companyId" = :cid
                  AND (
                      e.id = :exact
                      OR e."userId" = :exact
                      OR LOWER(COALESCE(e."employeeNumber", '')) = LOWER(:exact)
                      OR LOWER(COALESCE(e.email, '')) = LOWER(:exact)
                  )
                LIMIT 5
            """),
            {"cid": company_id, "exact": needle},
        )
        exact_rows = [dict(r) for r in exact_res.mappings().all()]
        if exact_rows:
            return exact_rows

        like_pattern = f"%{needle.lower()}%"
        fuzzy_res = await self._session.execute(
            text("""
                SELECT e.id, e."userId", e."employeeNumber", e."firstName", e."lastName",
                       e.email, e.status::text AS status,
                       COALESCE(u."isActive", TRUE) AS "userIsActive"
                FROM hr_employees e
                LEFT JOIN public.users u ON u.id = e."userId"
                WHERE e."companyId" = :cid
                  AND (
                      LOWER(TRIM(CONCAT(COALESCE(e."firstName", ''), ' ', COALESCE(e."lastName", '')))) LIKE :pat
                      OR LOWER(COALESCE(e."firstName", '')) LIKE :pat
                      OR LOWER(COALESCE(e."lastName", '')) LIKE :pat
                      OR LOWER(COALESCE(e."employeeNumber", '')) LIKE :pat
                  )
                ORDER BY e."firstName", e."lastName"
                LIMIT 10
            """),
            {"cid": company_id, "pat": like_pattern},
        )
        fuzzy_rows = [dict(r) for r in fuzzy_res.mappings().all()]
        if fuzzy_rows:
            return fuzzy_rows

        user_res = await self._session.execute(
            text("""
                SELECT u.id AS id, u.id AS "userId", u."employeeNumber", u."firstName", u."lastName",
                       u.email,
                       CASE WHEN u."isActive" THEN 'ACTIVE' ELSE 'SUSPENDED' END AS status,
                       u."isActive" AS "userIsActive"
                FROM public.users u
                LEFT JOIN public.user_companies uc
                       ON uc."userId" = u.id AND uc."companyId" = :cid
                WHERE (u."companyId" = :cid OR uc."companyId" = :cid)
                  AND (
                      u.id = :exact
                      OR LOWER(COALESCE(u."employeeNumber", '')) = LOWER(:exact)
                      OR LOWER(COALESCE(u.email, '')) = LOWER(:exact)
                      OR LOWER(TRIM(CONCAT(COALESCE(u."firstName", ''), ' ', COALESCE(u."lastName", '')))) LIKE :pat
                  )
                ORDER BY u."firstName", u."lastName"
                LIMIT 10
            """),
            {"cid": company_id, "exact": needle, "pat": like_pattern},
        )
        return [dict(r) for r in user_res.mappings().all()]

    async def is_company_attendance_admin(self, company_id: str, user_id: str) -> bool:
        """Check whether user holds a company admin/manager/HR role, HR permission, or department-head role."""
        if not company_id or not user_id:
            return False

        res = await self._session.execute(
            text("""
                SELECT (
                    EXISTS (
                        SELECT 1
                        FROM public.user_companies uc
                        LEFT JOIN public.roles r ON r.id = uc."roleId"
                        WHERE uc."userId" = :uid
                          AND uc."companyId" = :cid
                          AND uc."isActive" = TRUE
                          AND (
                              UPPER(COALESCE(r.key, uc.role::text)) = ANY(CAST(:admin_roles AS text[]))
                              OR EXISTS (
                                  SELECT 1
                                  FROM public.role_permissions rp
                                  JOIN public.permissions p ON p.id = rp."permissionId"
                                  WHERE rp."roleId" = uc."roleId"
                                    AND p."isActive" = TRUE
                                    AND p.key = ANY(CAST(:hr_perms AS text[]))
                              )
                          )
                    )
                    OR EXISTS (
                        SELECT 1
                        FROM public.users u
                        WHERE u.id = :uid
                          AND u."isActive" = TRUE
                          AND (
                              UPPER(u.role::text) = 'SUPER_ADMIN'
                              OR (
                                  u."companyId" = :cid
                                  AND UPPER(u.role::text) = ANY(CAST(:admin_roles AS text[]))
                              )
                          )
                    )
                    OR EXISTS (
                        SELECT 1
                        FROM public.hr_departments d
                        JOIN public.hr_employees e ON e.id = d."managerId"
                        WHERE d."companyId" = :cid
                          AND d."isActive" = TRUE
                          AND e."companyId" = :cid
                          AND e."userId" = :uid
                          AND e.status = 'ACTIVE'
                    )
                ) AS is_authorized
            """),
            {
                "cid": company_id,
                "uid": user_id,
                "admin_roles": list(COMPANY_ATTENDANCE_ADMIN_ROLES),
                "hr_perms": list(COMPANY_ATTENDANCE_PERMISSIONS),
            },
        )
        row = res.mappings().first()
        return bool(row and row["is_authorized"])

    async def is_people_manager(self, company_id: str, employee_id: str) -> bool:
        """Check if an employee is a people manager (has active subordinates)."""
        if not company_id or not employee_id:
            return False

        res = await self._session.execute(
            text("""
                SELECT EXISTS(
                    SELECT 1 FROM hr_employees s
                    WHERE s."companyId" = :cid AND s."managerId" = :eid AND s.status = 'ACTIVE'
                ) AS has_reports
            """),
            {"cid": company_id, "eid": employee_id},
        )
        row = res.mappings().first()
        return bool(row and row["has_reports"])

    async def get_company_timezone(self, company_id: str) -> str:
        """Fetch company IANA timezone, falling back to Africa/Cairo."""
        if not company_id:
            return "Africa/Cairo"
        try:
            res = await self._session.execute(
                text('SELECT timezone FROM public.companies WHERE id = :cid LIMIT 1'),
                {"cid": company_id},
            )
            row = res.mappings().first()
            if row and row.get("timezone"):
                return str(row["timezone"]).strip() or "Africa/Cairo"
        except Exception:
            pass
        return "Africa/Cairo"

    async def get_team_attendance_today(
        self,
        company_id: str,
        manager_employee_id: str,
    ) -> list[dict[str, Any]]:
        """Fetch today's attendance records for subordinates of a given manager."""
        query = """
            SELECT e.id, e."firstName", e."lastName", e."employeeNumber",
                   a.date, a."checkIn", a."checkOut", a."workHours", a."lateMinutes", a.status
            FROM hr_employees e
            LEFT JOIN hr_attendances a
                   ON a."userId" = e."userId" AND a."companyId" = e."companyId" AND a.date = CURRENT_DATE
            WHERE e."companyId" = :cid AND e."managerId" = :mid AND e.status = 'ACTIVE'
            ORDER BY e."firstName"
        """
        res = await self._session.execute(
            text(query),
            {"cid": company_id, "mid": manager_employee_id},
        )
        return [dict(r) for r in res.mappings().all()]

    async def get_company_employees_attendance_today(
        self,
        company_id: str,
    ) -> list[dict[str, Any]]:
        """Fetch today's attendance records for all active employees in the company."""
        query = """
            SELECT e.id, e."firstName", e."lastName", e."employeeNumber",
                   a.date, a."checkIn", a."checkOut", a."workHours", a."lateMinutes", a.status
            FROM hr_employees e
            LEFT JOIN hr_attendances a
                   ON a."userId" = e."userId" AND a."companyId" = e."companyId" AND a.date = CURRENT_DATE
            WHERE e."companyId" = :cid AND e.status = 'ACTIVE'
            ORDER BY e."firstName", e."lastName"
        """
        res = await self._session.execute(text(query), {"cid": company_id})
        return [dict(r) for r in res.mappings().all()]

    async def get_company_monthly_attendance(
        self,
        company_id: str,
        start_date: date,
        end_date: date,
        manager_employee_id: str | None = None,
        employee_id: str | None = None,
        employee_name: str | None = None,
    ) -> dict[str, Any]:
        """Fetch employee roster, attendance records, HR settings, and approved leaves/permissions."""
        emp_clauses = [
            'e."companyId" = :cid',
            """(
                (
                    e.status = 'ACTIVE'
                    AND COALESCE(u."isActive", TRUE) = TRUE
                    AND NOT EXISTS (
                        SELECT 1 FROM public.user_companies uc
                        WHERE uc."companyId" = :cid AND uc."userId" = e."userId" AND uc."isActive" = FALSE
                    )
                )
                OR (e."terminationDate" IS NOT NULL AND e."terminationDate"::date >= :start_d)
                OR (
                    e."userId" IS NOT NULL AND EXISTS (
                        SELECT 1 FROM hr_attendances a
                        WHERE a."companyId" = :cid
                          AND a."userId" = e."userId"
                          AND a.date >= :start_d
                          AND a.date <= :end_d
                    )
                )
            )""",
        ]
        emp_params: dict[str, Any] = {
            "cid": company_id,
            "start_d": start_date,
            "end_d": end_date,
        }
        if manager_employee_id:
            emp_clauses.append('e."managerId" = :mid')
            emp_params["mid"] = manager_employee_id
        if employee_id:
            emp_clauses.append("e.id = :eid")
            emp_params["eid"] = employee_id
        if employee_name:
            emp_clauses.append(
                '(LOWER(CONCAT(COALESCE(e."firstName", \'\'), \' \', COALESCE(e."lastName", \'\'))) LIKE :ename '
                'OR LOWER(COALESCE(e."employeeNumber", \'\')) LIKE :ename)'
            )
            emp_params["ename"] = f"%{employee_name.strip().lower()}%"

        emp_res = await self._session.execute(
            text(f"""
                SELECT e.id, e."userId", e."firstName", e."lastName", e."employeeNumber",
                       e.status::text AS status,
                       COALESCE(e."hireDate", u."hireDate") AS "hireDate",
                       e."terminationDate",
                       d.name AS "departmentName",
                       COALESCE(u."isActive", TRUE) AS "userIsActive",
                       (
                           SELECT uc."isActive"
                           FROM public.user_companies uc
                           WHERE uc."companyId" = :cid AND uc."userId" = e."userId"
                           LIMIT 1
                       ) AS "membershipIsActive"
                FROM hr_employees e
                LEFT JOIN hr_departments d ON d.id = e."departmentId"
                LEFT JOIN public.users u ON u.id = e."userId"
                WHERE {' AND '.join(emp_clauses)}
                ORDER BY e."firstName", e."lastName"
            """),
            emp_params,
        )
        employees = [dict(r) for r in emp_res.mappings().all()]

        if not manager_employee_id and not employee_id:
            user_clauses = [
                'u."employeeNumber" IS NOT NULL',
                'u."isActive" = TRUE',
                """NOT EXISTS (
                    SELECT 1 FROM hr_employees e
                    WHERE e."companyId" = :cid AND e."userId" = u.id
                )""",
                """(
                    EXISTS (
                        SELECT 1 FROM public.user_companies uc
                        WHERE uc."userId" = u.id AND uc."companyId" = :cid AND uc."isActive" = TRUE
                    )
                    OR (
                        u."companyId" = :cid
                        AND NOT EXISTS (
                            SELECT 1 FROM public.user_companies uc
                            WHERE uc."userId" = u.id AND uc."companyId" = :cid AND uc."isActive" = FALSE
                        )
                    )
                )""",
            ]
            user_params: dict[str, Any] = {"cid": company_id}
            if employee_name:
                user_clauses.append(
                    '(LOWER(CONCAT(COALESCE(u."firstName", \'\'), \' \', COALESCE(u."lastName", \'\'))) LIKE :ename '
                    'OR LOWER(COALESCE(u."employeeNumber", \'\')) LIKE :ename)'
                )
                user_params["ename"] = f"%{employee_name.strip().lower()}%"

            user_res = await self._session.execute(
                text(f"""
                    SELECT CONCAT('user:', u.id) AS id,
                           u.id AS "userId",
                           u."firstName",
                           u."lastName",
                           u."employeeNumber",
                           'ACTIVE'::text AS status,
                           u."hireDate",
                           NULL::timestamp AS "terminationDate",
                           d.name AS "departmentName",
                           u."isActive" AS "userIsActive",
                           TRUE AS "membershipIsActive"
                    FROM public.users u
                    LEFT JOIN hr_departments d ON d.id = u."departmentId"
                    WHERE {' AND '.join(user_clauses)}
                    ORDER BY u."firstName", u."lastName"
                """),
                user_params,
            )
            employees.extend(dict(r) for r in user_res.mappings().all())
            employees.sort(
                key=lambda e: (
                    str(e.get("firstName") or "").lower(),
                    str(e.get("lastName") or "").lower(),
                )
            )

        user_ids = list({str(e["userId"]) for e in employees if e.get("userId")})
        emp_ids = [
            str(e["id"])
            for e in employees
            if e.get("id") and not str(e["id"]).startswith("user:")
        ]

        settings_res = await self._session.execute(
            text('SELECT "workDays", "publicHolidays" FROM hr_settings WHERE "companyId" = :cid LIMIT 1'),
            {"cid": company_id},
        )
        settings_row = settings_res.mappings().first()
        settings = dict(settings_row) if settings_row else {}

        att_rows: list[dict[str, Any]] = []
        leave_rows: list[dict[str, Any]] = []
        permission_rows: list[dict[str, Any]] = []
        exception_rows: list[dict[str, Any]] = []
        rejected_attempts: list[dict[str, Any]] = []

        if user_ids:
            att_res = await self._session.execute(
                text("""
                    SELECT a."userId", a.date, a."checkIn", a."checkOut",
                           a."workHours", a."lateMinutes", a.status::text AS status,
                           a."changeReason"
                    FROM hr_attendances a
                    WHERE a."companyId" = :cid
                      AND a.date >= :start_d
                      AND a.date <= :end_d
                      AND a."userId" = ANY(CAST(:uids AS text[]))
                    ORDER BY a.date ASC
                """),
                {
                    "cid": company_id,
                    "start_d": start_date,
                    "end_d": end_date,
                    "uids": user_ids,
                },
            )
            att_rows = [dict(r) for r in att_res.mappings().all()]

            try:
                rej_res = await self._session.execute(
                    text("""
                        SELECT "userId", "attendanceDate" AS date,
                               result::text AS result, reason
                        FROM hr_attendance_attempts
                        WHERE "companyId" = :cid
                          AND "attendanceDate" >= :start_d
                          AND "attendanceDate" <= :end_d
                          AND "userId" = ANY(CAST(:uids AS text[]))
                          AND result::text <> 'SUCCESS'
                    """),
                    {
                        "cid": company_id,
                        "start_d": start_date,
                        "end_d": end_date,
                        "uids": user_ids,
                    },
                )
                rejected_attempts = [dict(r) for r in rej_res.mappings().all()]
            except Exception:
                rejected_attempts = []

            exc_res = await self._session.execute(
                text("""
                    SELECT "userId", "attendanceDate" AS date
                    FROM hr_attendance_exception_requests
                    WHERE "companyId" = :cid
                      AND status = 'APPROVED'
                      AND "attendanceDate" >= :start_d
                      AND "attendanceDate" <= :end_d
                      AND "userId" = ANY(CAST(:uids AS text[]))
                """),
                {
                    "cid": company_id,
                    "start_d": start_date,
                    "end_d": end_date,
                    "uids": user_ids,
                },
            )
            exception_rows = [dict(r) for r in exc_res.mappings().all()]

        if user_ids or emp_ids:
            leave_res = await self._session.execute(
                text("""
                    SELECT "userId", "employeeEmployeeLeavesId" AS "employeeId",
                           "startDate", "endDate", "isHalfDay"
                    FROM hr_leave_requests
                    WHERE "companyId" = :cid
                      AND status = 'APPROVED'
                      AND "startDate" <= :end_d
                      AND "endDate" >= :start_d
                      AND (
                          ("userId" IS NOT NULL AND "userId" = ANY(CAST(:uids AS text[])))
                          OR ("employeeEmployeeLeavesId" IS NOT NULL AND "employeeEmployeeLeavesId" = ANY(CAST(:eids AS text[])))
                      )
                """),
                {
                    "cid": company_id,
                    "start_d": start_date,
                    "end_d": end_date,
                    "uids": user_ids or [""],
                    "eids": emp_ids or [""],
                },
            )
            leave_rows = [dict(r) for r in leave_res.mappings().all()]

        if emp_ids:
            perm_res = await self._session.execute(
                text("""
                    SELECT "employeeId", date, type::text AS type, "totalHours"
                    FROM hr_permission_requests
                    WHERE "companyId" = :cid
                      AND status = 'APPROVED'
                      AND date >= :start_d
                      AND date <= :end_d
                      AND "employeeId" = ANY(CAST(:eids AS text[]))
                """),
                {
                    "cid": company_id,
                    "start_d": start_date,
                    "end_d": end_date,
                    "eids": emp_ids,
                },
            )
            permission_rows = [dict(r) for r in perm_res.mappings().all()]

        return {
            "employees": employees,
            "records": att_rows,
            "settings": settings,
            "leaves": leave_rows,
            "permissions": permission_rows,
            "exceptions": exception_rows,
            "rejected_attempts": rejected_attempts,
        }

    async def get_my_advances(
        self,
        company_id: str,
        user_id: str,
        employee_id: str | None = None,
        limit: int = 5,
    ) -> list[dict[str, Any]]:
        """Fetch employee advance requests."""
        query = """
            SELECT
                id, amount, reason, "repaymentType", "installmentsCount",
                "monthlyAmount", "remainingBalance", "isPaidOff", status,
                "createdAt"
            FROM hr_advance_requests
            WHERE "companyId" = :cid
              AND ("userId" = :uid OR ("employeeRelId" IS NOT NULL AND "employeeRelId" = :eid))
            ORDER BY "createdAt" DESC
            LIMIT :limit
        """
        res = await self._session.execute(
            text(query),
            {"cid": company_id, "uid": user_id, "eid": employee_id or "", "limit": limit},
        )
        return [dict(r) for r in res.mappings().all()]

    async def create_advance_request(
        self,
        company_id: str,
        user_id: str,
        employee_id: str,
        amount: float,
        reason: str,
        installments_count: int = 1,
    ) -> dict[str, Any]:
        """Create a new salary advance request."""
        req_id = str(uuid.uuid4())
        inst_count = max(1, int(installments_count or 1))
        monthly_amt = round(float(amount) / inst_count, 2)

        query = """
            INSERT INTO hr_advance_requests (
                id, "companyId", "userId", "employeeRelId",
                amount, reason, "repaymentType", "installmentsCount",
                "monthlyAmount", "remainingBalance", "isPaidOff", status,
                "createdAt", "updatedAt"
            ) VALUES (
                :id, :cid, :uid, :eid,
                :amount, :reason, 'SALARY_DEDUCTION', :inst_count,
                :monthly_amt, :amount, false, 'PENDING',
                NOW(), NOW()
            )
        """
        await self._session.execute(
            text(query),
            {
                "id": req_id,
                "cid": company_id,
                "uid": user_id,
                "eid": employee_id,
                "amount": Decimal(str(amount)),
                "reason": reason or "",
                "inst_count": inst_count,
                "monthly_amt": Decimal(str(monthly_amt)),
            },
        )
        await self._session.commit()
        return {
            "success": True,
            "request_id": req_id,
            "amount": amount,
            "installments_count": inst_count,
            "monthly_amount": monthly_amt,
            "status": "PENDING",
        }

    async def get_company_attendance_attempts(
        self,
        company_id: str,
        start_date: date,
        end_date: date,
        *,
        manager_employee_id: str | None = None,
        employee_name: str | None = None,
        result_filter: str | None = None,
        limit: int = 50,
    ) -> dict[str, Any]:
        """Fetch attendance punch attempts (including device identity, location, failure reason, and same-day attendance)."""
        clauses = [
            'a."companyId" = :cid',
            'a."attendanceDate" >= :start_d',
            'a."attendanceDate" <= :end_d',
        ]
        params: dict[str, Any] = {
            "cid": company_id,
            "start_d": start_date,
            "end_d": end_date,
            "limit": max(1, min(200, int(limit or 50))),
        }

        if manager_employee_id:
            clauses.append('e."managerId" = :mid')
            params["mid"] = manager_employee_id
        if employee_name:
            clauses.append(
                '(LOWER(CONCAT(COALESCE(u."firstName", \'\'), \' \', COALESCE(u."lastName", \'\'))) LIKE :ename '
                'OR LOWER(COALESCE(e."employeeNumber", u."employeeNumber", \'\')) LIKE :ename)'
            )
            params["ename"] = f"%{employee_name.strip().lower()}%"

        rf = (result_filter or "FAILED").strip().upper()
        if rf == "FAILED":
            clauses.append("a.result::text <> 'SUCCESS'")
        elif rf != "ALL":
            clauses.append("a.result::text = :res_filter")
            params["res_filter"] = rf

        where_sql = " AND ".join(clauses)
        rows_res = await self._session.execute(
            text(f"""
                SELECT a.id, a."userId", a."attendanceDate", a."attemptedAt",
                       a.action::text AS action, a.result::text AS result, a.reason,
                       a.latitude, a.longitude, a."accuracyMeters", a."distanceMeters",
                       a."effectiveDistanceMeters", a."allowedRadiusMeters",
                       a."branchIpMatch", a."clientIp", a."userAgent",
                       COALESCE(ud."deviceType", a."deviceType") AS "deviceType",
                       COALESCE(a."deviceFingerprint", ud.fingerprint) AS "deviceFingerprint",
                       COALESCE(a."deviceId", ud.id) AS "deviceId",
                       COALESCE(a."deviceName", ud."deviceName") AS "deviceName",
                       a.method, a."workMode", a."attendanceId",
                       u."firstName", u."lastName", u.email,
                       COALESCE(e."employeeNumber", u."employeeNumber") AS "employeeNumber",
                       att."checkIn" AS "sameDayCheckIn",
                       att."lateMinutes" AS "sameDayLateMinutes"
                FROM hr_attendance_attempts a
                LEFT JOIN public.users u ON u.id = a."userId"
                LEFT JOIN hr_employees e ON e."companyId" = a."companyId" AND e."userId" = a."userId"
                LEFT JOIN user_devices ud
                  ON ud."companyId" = a."companyId"
                 AND ((a."deviceId" IS NOT NULL AND ud.id = a."deviceId")
                      OR (a."deviceFingerprint" IS NOT NULL AND ud.fingerprint = a."deviceFingerprint"))
                LEFT JOIN hr_attendances att
                  ON att."companyId" = a."companyId"
                 AND att."userId" = a."userId"
                 AND att.date = a."attendanceDate"
                WHERE {where_sql}
                ORDER BY a."attemptedAt" DESC
                LIMIT 500
            """),
            params,
        )
        all_rows = [dict(r) for r in rows_res.mappings().all()]

        summary_res = await self._session.execute(
            text("""
                SELECT a.result::text AS result, COUNT(*) AS cnt
                FROM hr_attendance_attempts a
                LEFT JOIN hr_employees e ON e."companyId" = a."companyId" AND e."userId" = a."userId"
                LEFT JOIN public.users u ON u.id = a."userId"
                WHERE a."companyId" = :cid
                  AND a."attendanceDate" >= :start_d
                  AND a."attendanceDate" <= :end_d
                GROUP BY a.result
            """),
            {"cid": company_id, "start_d": start_date, "end_d": end_date},
        )
        breakdown = {str(r["result"]): int(r["cnt"]) for r in summary_res.mappings().all()}

        devices_res = await self._session.execute(
            text("""
                SELECT ud.id, ud."deviceName", ud."deviceType", ud."clientType",
                       ud.fingerprint, ud."isApproved", ud."lastActiveAt",
                       u."firstName", u."lastName"
                FROM user_devices ud
                LEFT JOIN public.users u ON u.id = ud."userId"
                WHERE ud."companyId" = :cid
                ORDER BY ud."lastActiveAt" DESC
                LIMIT 100
            """),
            {"cid": company_id},
        )
        devices = [dict(r) for r in devices_res.mappings().all()]

        return {
            "attempts": all_rows[: params["limit"]],
            "total_matched": len(all_rows),
            "all_attempts_rows": all_rows,
            "breakdown": breakdown,
            "registered_devices": devices,
        }
