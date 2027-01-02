const attendanceReports = require("../../services/hr/attendanceReports");
const attendanceService = require("../../services/hr/attendanceService");
const hrPermissionGate = require("../../middleware/hrPermissionGate");

describe("HR Attendance Reports & Manual Adjustment (esc_f1f16a57a694 / esc_3e42ccb60a4d)", () => {
  test("isInvertedPunch detects checkOut <= checkIn accurately", () => {
    expect(
      attendanceReports.isInvertedPunch({
        checkIn: "2026-12-28T16:29:00.000Z",
        checkOut: "2026-12-28T16:00:00.000Z",
      }),
    ).toBe(true);
    expect(
      attendanceReports.isInvertedPunch({
        checkIn: "2026-12-28T07:00:00.000Z",
        checkOut: "2026-12-28T15:00:00.000Z",
      }),
    ).toBe(false);
    expect(
      attendanceReports.isInvertedPunch({
        checkIn: "2026-12-28T07:00:00.000Z",
        checkOut: null,
      }),
    ).toBe(false);
  });

  test("loadMonth flags inverted punch as INCOMPLETE with 0 workHours & 0 lateMinutes, and rejected attempts as PENDING_REVIEW", async () => {
    const mockPrisma = {
      hRSettings: {
        findUnique: jest.fn().mockResolvedValue({
          workDays: [0, 1, 2, 3, 4, 6],
          publicHolidays: [],
        }),
      },
      employee: {
        findMany: jest.fn().mockResolvedValue([
          {
            userId: "u1",
            employeeNumber: "EMP001",
            hireDate: new Date("2026-01-01T00:00:00.000Z"),
            status: "ACTIVE",
            terminationDate: null,
          },
        ]),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "u1",
            firstName: "أحمد",
            lastName: "علي",
            employeeNumber: "EMP001",
            isActive: true,
            hireDate: new Date("2026-01-01T00:00:00.000Z"),
            departmentRelation: { id: "d1", name: "المبيعات" },
            positionRelation: { title: "مسؤول" },
            userCompanies: [{ isActive: true }],
          },
        ]),
      },
      attendance: {
        findMany: jest.fn().mockResolvedValue([
          // Inverted punch: checkIn 18:29, checkOut 18:00 (stored 8h + 499m late)
          {
            userId: "u1",
            date: new Date("2026-12-28T00:00:00.000Z"),
            status: "LATE",
            checkIn: new Date("2026-12-28T16:29:00.000Z"),
            checkOut: new Date("2026-12-28T16:00:00.000Z"),
            lateMinutes: 499,
            workHours: 8,
            changeReason: null,
          },
          // LATE with 0 lateMinutes -> should normalize to PRESENT
          {
            userId: "u1",
            date: new Date("2026-12-27T00:00:00.000Z"),
            status: "LATE",
            checkIn: new Date("2026-12-27T08:00:00.000Z"),
            checkOut: new Date("2026-12-27T16:00:00.000Z"),
            lateMinutes: 0,
            workHours: 8,
            changeReason: null,
          },
        ]),
      },
      leaveRequest: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      hrAttendanceAttempt: {
        findMany: jest.fn().mockResolvedValue([
          {
            userId: "u1",
            attendanceDate: new Date("2026-12-29T00:00:00.000Z"),
            result: "WEAK_ACCURACY",
            reason: "weak accuracy 12km",
          },
        ]),
      },
    };

    const res = await attendanceReports.loadMonth(mockPrisma, {
      companyId: "c1",
      year: 2026,
      month: 12,
      timezone: "Africa/Cairo",
    });

    expect(res.employees).toHaveLength(1);
    const emp = res.employees[0];
    // Inverted punch on 28th must NOT add 499 lateMinutes or 8 workHours
    expect(emp.lateMinutes).toBe(0);
    expect(emp.workHours).toBe(8); // only from 27th
    expect(emp.totals.late).toBe(0); // 27th had 0 lateMinutes -> PRESENT
    expect(emp.totals.present).toBe(1);
    expect(emp.totals.incomplete).toBe(1);
    expect(emp.incompleteDates).toContain("2026-12-28");
    // 29th had rejected punch attempt -> PENDING_REVIEW instead of ABSENT
    expect(emp.totals.pendingReview).toBe(1);
    expect(emp.pendingReviewDates).toContain("2026-12-29");
    expect(emp.absentDates).not.toContain("2026-12-29");
  });

  test("_calculateManualMetrics normalizes LATE with 0 lateMinutes to PRESENT and returns 0 metrics for ABSENT", async () => {
    const svc = Object.create(Object.getPrototypeOf(attendanceService));
    svc.getEmployeeShiftForDate = jest.fn().mockResolvedValue(null);
    svc.prisma = {
      hRSettings: { findUnique: jest.fn().mockResolvedValue({ workStartTime: "10:00", workEndTime: "18:00", workDays: [0, 1, 2, 3, 4, 6] }) },
      latenessRules: { findUnique: jest.fn().mockResolvedValue(null) },
    };

    const waived = await svc._calculateManualMetrics(
      "c1",
      "u1",
      new Date("2026-12-28T00:00:00.000Z"),
      new Date("2026-12-28T08:30:00.000Z"),
      new Date("2026-12-28T16:00:00.000Z"),
      "Africa/Cairo",
      { status: "LATE", lateMinutes: 0 },
      true,
    );
    expect(waived.status).toBe("PRESENT");
    expect(waived.lateMinutes).toBe(0);
    expect(waived.workHours).toBe(7.5);

    const absent = await svc._calculateManualMetrics(
      "c1",
      "u1",
      new Date("2026-12-28T00:00:00.000Z"),
      null,
      null,
      "Africa/Cairo",
      { status: "ABSENT" },
      false,
    );
    expect(absent).toEqual({
      status: "ABSENT",
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      workHours: 0,
      overtimeHours: 0,
    });
  });

  test("hrPermissionGate grants hr.attendance permission for internal ai-bridge identity", async () => {
    const req = {
      path: "/attendance/manual",
      user: { id: "bridge_1", companyId: "c1", role: "AGENT", scope: "ai-bridge" },
    };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();

    await hrPermissionGate(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.hrGrantedPermission).toBe("hr.attendance");
  });
});
