/** Monthly HR reports: turnover, overtime, lateness and absence, payroll, performance. */
process.env.TZ = "Africa/Cairo"; // server.js runs with this clock

jest.mock("../../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(),
  executeWithRetry: (fn) => fn(),
}));

const { getSharedPrismaClient } = require("../../../services/sharedDatabase");
const attendanceService = require("../../../services/hr/attendanceService");
const hrReportsService = require("../../../services/hr/hrReportsService");
const performanceService = require("../../../services/hr/performanceService");

const COMPANY = "company-1";
const dbDay = (key) => new Date(`${key}T00:00:00Z`);
const isoDay = (date) => new Date(date).toISOString().slice(0, 10);
const user = (id, department = null, extra = {}) => ({
  id,
  companyId: COMPANY,
  firstName: id,
  lastName: "",
  employeeNumber: id,
  hireDate: dbDay("2025-01-01"),
  isActive: true,
  departmentRelation: department ? { id: department, name: department } : null,
  positionRelation: null,
  ...extra,
});
const punch = (userId, day, extra = {}) => ({
  userId,
  date: dbDay(day),
  status: "PRESENT",
  checkIn: new Date(`${day}T07:00:00Z`),
  checkOut: new Date(`${day}T15:00:00Z`),
  lateMinutes: 0,
  workHours: 8,
  overtimeHours: 0,
  changeReason: null,
  ...extra,
});

function setup({ users = [], hrFiles = [], records = [], leaves = [], resignations = [], payrolls = [], reviews = [], goals = [] }) {
  const between = (date, range) => isoDay(date) >= isoDay(range.gte) && isoDay(date) <= isoDay(range.lte);
  getSharedPrismaClient.mockReturnValue({
    company: { findUnique: async () => ({ timezone: "Africa/Cairo" }) },
    hRSettings: { findUnique: async () => ({ workDays: "[0,1,2,3,4,6]", publicHolidays: null }) },
    employee: { findMany: async () => hrFiles },
    user: {
      findMany: async ({ where }) => {
        if (where.id?.in) return users.filter((u) => where.id.in.includes(u.id));
        const listed = where.OR.find((o) => o.id)?.id.in ?? [];
        return users.filter((u) => u.employeeNumber || listed.includes(u.id));
      },
    },
    attendance: {
      findMany: async ({ where }) =>
        records.filter(
          (r) =>
            between(r.date, where.date) &&
            (!where.userId || where.userId.in.includes(r.userId)) &&
            (!where.overtimeHours || Number(r.overtimeHours) > where.overtimeHours.gt),
        ),
      groupBy: async ({ where }) =>
        where.userId.in
          .map((userId) => ({ userId, days: records.filter((r) => r.userId === userId && r.checkIn).map((r) => r.date) }))
          .filter((g) => g.days.length > 0)
          .map((g) => ({ userId: g.userId, _max: { date: new Date(Math.max(...g.days)) } })),
    },
    leaveRequest: { findMany: async () => leaves },
    overtimeSession: { findMany: async () => [] },
    resignation: {
      findMany: async ({ where }) => resignations.filter((r) => where.status.in.includes(r.status)),
    },
    payroll: {
      findMany: async ({ where }) =>
        payrolls.filter((p) => where.userId.in.includes(p.userId) && (!where.overtimeHours || Number(p.overtimeHours) > 0)),
    },
    performanceReview: {
      findMany: async ({ where }) =>
        reviews.filter((r) => where.status.in.includes(r.status) && between(r.periodEnd, where.periodEnd)),
    },
    goal: {
      groupBy: async ({ where }) => {
        const kept = goals.filter(
          (g) =>
            g.goalType !== where.goalType.not &&
            g.status !== where.status.not &&
            g.startDate <= where.startDate.lte &&
            g.endDate >= where.endDate.gte,
        );
        return [...new Set(kept.map((g) => g.status))].map((status) => ({
          status,
          _count: kept.filter((g) => g.status === status).length,
        }));
      },
    },
  });
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-27T10:00:00Z"), doNotFake: ["nextTick", "setImmediate"] });
});
afterEach(() => jest.useRealTimers());

describe("lateness and absence", () => {
  const november = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
  const workDays = november.filter((d) => dbDay(d).getUTCDay() !== 5);

  it("agrees with the attendance and absent-days reports", async () => {
    setup({
      users: [user("mona", "المبيعات"), user("sara", "المبيعات"), user("never")],
      records: [
        ...workDays.map((d, i) => punch("mona", d, i < 2 ? { status: "LATE", lateMinutes: 10 + i * 30 } : {})),
        ...workDays.slice(4).map((d, i) => punch("sara", d, i === 0 ? { status: "HALF_DAY" } : {})),
      ],
    });
    const report = await hrReportsService.getLateAbsenceReport(COMPANY, 2026, 11);
    const attendance = await attendanceService.getMonthlyReport(COMPANY, 2026, 11);
    const absent = await attendanceService.getAbsentDaysScreenReport(COMPANY, 2026, 11);

    expect(report.totalAbsences).toBe(26 + 4.5);
    expect(report.totalAbsences).toBe(attendance.absentDays);
    expect(report.totalAbsences).toBe(absent.totalAbsentDays);
    expect(report.totalLateArrivals).toBe(attendance.lateDays);
    expect(report).toMatchObject({ totalLateArrivals: 2, totalLateMinutes: 50, averageLateMinutes: 25 });
    expect(report.byDepartment).toEqual([
      { department: "بدون قسم", lateCount: 0, absenceCount: 26, avgLateMinutes: 0 },
      { department: "المبيعات", lateCount: 2, absenceCount: 4.5, avgLateMinutes: 25 },
    ]);
    // Friday is the day off, and the days add up to the total
    expect(report.byDayOfWeek.map((d) => d.day)).toEqual(["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس"]);
    expect(report.byDayOfWeek.reduce((s, d) => s + d.absenceCount, 0)).toBe(report.totalAbsences);
    expect(report.byDayOfWeek.reduce((s, d) => s + d.lateCount, 0)).toBe(2);
  });
});

describe("overtime", () => {
  it("takes hours from attendance and cost from payroll", async () => {
    setup({
      users: [user("mona", "المبيعات"), user("sara")],
      records: [
        punch("mona", "2026-11-01", { overtimeHours: "2.50" }),
        punch("mona", "2026-11-30", { overtimeHours: "1.25" }),
        punch("sara", "2026-11-08", { overtimeHours: "3.00" }),
        punch("sara", "2026-12-01", { overtimeHours: "9.00" }),
        punch("sara", "2026-11-09"),
      ],
      payrolls: [
        { userId: "mona", overtimeHours: "3.75", overtimeAmount: "375.00" },
        { userId: "sara", overtimeHours: "0", overtimeAmount: "0" },
      ],
    });
    const report = await hrReportsService.getOvertimeReport(COMPANY, 2026, 11);

    expect(report).toMatchObject({
      totalOvertimeHours: 6.75,
      totalOvertimeCost: 375,
      unpricedEmployees: 1,
      employeesWithOvertime: 2,
      averageOvertimePerEmployee: 3.4,
    });
    expect(report.employees.map((e) => [e.name, e.hours, e.cost])).toEqual([["mona", 3.75, 375], ["sara", 3, null]]);
    expect(report.byWeek).toEqual([
      { week: "من 1 إلى 7", hours: 2.5 },
      { week: "من 8 إلى 14", hours: 3 },
      { week: "من 15 إلى 21", hours: 0 },
      { week: "من 22 إلى 28", hours: 0 },
      { week: "من 29 إلى 30", hours: 1.25 },
    ]);
  });

  it("is all zeros in a month without overtime", async () => {
    setup({ users: [user("mona")] });
    expect(await hrReportsService.getOvertimeReport(COMPANY, 2026, 11)).toMatchObject({
      totalOvertimeHours: 0, totalOvertimeCost: 0, averageOvertimePerEmployee: 0, employees: [], byDepartment: [],
    });
  });
});

describe("turnover", () => {
  const stay = (n) => Array.from({ length: n }, (_, i) => user(`stay${i}`, "المبيعات"));
  const resigned = (userId, day, extra = {}) => ({
    userId, employeeRelId: null, status: "APPROVED", lastWorkingDay: dbDay(day), actualLastDay: null, reason: "سفر", ...extra,
  });

  it("counts a resignation from its last working day, though the employee is still marked active", async () => {
    setup({
      users: [...stay(9), user("leaver", "المبيعات"), user("new", null, { hireDate: dbDay("2026-11-10") })],
      resignations: [resigned("leaver", "2026-11-20"), resigned("stay0", "2026-11-20", { status: "REJECTED" }), resigned("stay1", "2026-11-20", { status: "PENDING" })],
    });
    const november = await hrReportsService.getTurnoverReport(COMPANY, 2026, 11);
    expect(november).toMatchObject({
      totalEmployees: 10, newHires: 1, resignations: 1, terminations: 0, turnoverRate: 10, retentionRate: 90,
      exitReasons: [{ reason: "سفر", count: 1, percentage: 100 }],
    });
    expect(november.byDepartment).toEqual([
      { department: "المبيعات", employees: 9, newHires: 0, exits: 1, turnoverRate: 10.5 },
      { department: "بدون قسم", employees: 1, newHires: 1, exits: 0, turnoverRate: 0 },
    ]);

    const october = await hrReportsService.getTurnoverReport(COMPANY, 2026, 10);
    expect(october).toMatchObject({ totalEmployees: 10, newHires: 0, resignations: 0, turnoverRate: 0, retentionRate: 100 });
    const december = await hrReportsService.getTurnoverReport(COMPANY, 2026, 12);
    expect(december).toMatchObject({ totalEmployees: 10, newHires: 0, resignations: 0 });
  });

  it("counts a terminated employee once, and a resignation followed by termination as one resignation", async () => {
    const ended = (userId, extra = {}) => ({
      id: `file-${userId}`, userId, hireDate: dbDay("2025-01-01"), status: "TERMINATED",
      terminationDate: new Date("2026-11-15T10:00:00Z"), terminationReason: "إنهاء خدمة", ...extra,
    });
    setup({
      users: [...stay(4), user("fired", null, { isActive: false }), user("both", null, { isActive: false }), user("undated", null, { isActive: false })],
      hrFiles: [ended("fired"), ended("both", { terminationDate: new Date("2026-12-02T10:00:00Z") })],
      resignations: [resigned(null, "2026-11-25", { employeeRelId: "file-both", reason: " " })],
    });
    const report = await hrReportsService.getTurnoverReport(COMPANY, 2026, 11);
    expect(report).toMatchObject({ totalEmployees: 4, resignations: 1, terminations: 1, leftWithoutDate: 1, retentionRate: 66.7, turnoverRate: 40 });
    expect(report.exitReasons.map((r) => r.reason).sort()).toEqual(["إنهاء خدمة", "غير محدد"]);
    expect(await hrReportsService.getTurnoverReport(COMPANY, 2026, 12)).toMatchObject({ resignations: 0, terminations: 0 });
  });

  it("keeps someone who still checks in after an approved resignation", async () => {
    setup({
      users: [...stay(2), user("leaver")],
      resignations: [resigned("stay0", "2026-02-27"), resigned("leaver", "2026-11-20")],
      records: [punch("stay0", "2026-11-03"), punch("leaver", "2026-11-20")],
    });
    expect(await hrReportsService.getTurnoverReport(COMPANY, 2026, 11)).toMatchObject({ totalEmployees: 2, resignations: 1 });
    expect(await hrReportsService.getTurnoverReport(COMPANY, 2026, 2)).toMatchObject({ totalEmployees: 3, resignations: 0 });
  });

  it("does not count a planned exit before its day, and survives an empty company", async () => {
    setup({ users: [...stay(3)], resignations: [resigned("stay0", "2026-12-31")] });
    expect(await hrReportsService.getTurnoverReport(COMPANY, 2026, 12)).toMatchObject({ totalEmployees: 3, resignations: 0 });
    setup({});
    expect(await hrReportsService.getTurnoverReport(COMPANY, 2026, 12)).toMatchObject({
      totalEmployees: 0, turnoverRate: 0, retentionRate: null, averageTenure: null, byDepartment: [], exitReasons: [],
    });
  });

  it("measures service up to the end of the month", async () => {
    setup({ users: [user("a", null, { hireDate: dbDay("2024-11-30") }), user("b", null, { hireDate: dbDay("2025-11-30") })] });
    expect((await hrReportsService.getTurnoverReport(COMPANY, 2026, 11)).averageTenure).toBe(1.5);
  });
});

describe("performance", () => {
  const review = (userId, rating, extra = {}) => ({
    id: `${userId}-${rating}`, userId, overallRating: String(rating), status: "COMPLETED",
    periodEnd: dbDay("2026-11-30"), createdAt: new Date("2026-12-05T10:00:00Z"), employeeEmployeeReviews: null, ...extra,
  });
  const goal = (status, extra = {}) => ({ status, goalType: "EMPLOYEE", startDate: dbDay("2026-10-25"), endDate: dbDay("2026-11-25"), ...extra });

  it("puts every review in one level, under the month its period ends", async () => {
    setup({
      users: [user("mona", "المبيعات"), user("sara")],
      reviews: [review("mona", 4.8), review("mona", 4), review("sara", 3.2), review("sara", 2), review("sara", 5, { status: "DRAFT" })],
    });
    const report = await performanceService.getPerformanceReport(COMPANY, { month: 11, year: 2026 });
    expect(report).toMatchObject({ totalReviews: 4, averageScore: 3.5, excellentCount: 1, goodCount: 1, acceptableCount: 1, needsImprovementCount: 1 });
    expect(report.topPerformers).toEqual([
      { name: "mona", department: "المبيعات", score: 4.4 },
      { name: "sara", department: "بدون قسم", score: 2.6 },
    ]);
    expect((await performanceService.getPerformanceReport(COMPANY, { month: 12, year: 2026 })).totalReviews).toBe(0);
    expect((await performanceService.getPerformanceReport(COMPANY, { month: null, year: 2026 })).totalReviews).toBe(4);
  });

  it("counts goals running in the month, without generated daily goals or cancelled ones", async () => {
    setup({
      goals: [
        goal("PENDING"), goal("IN_PROGRESS"), goal("ACTIVE"), goal("COMPLETED"), goal("CANCELLED"),
        ...Array.from({ length: 23 }, () => goal("PENDING", { goalType: "DAILY" })),
        goal("PENDING", { startDate: dbDay("2026-12-01"), endDate: dbDay("2026-12-31") }),
      ],
    });
    const { goalsAchievement } = await performanceService.getPerformanceReport(COMPANY, { month: 11, year: 2026 });
    expect(goalsAchievement).toEqual({ total: 4, completed: 1, inProgress: 2, notStarted: 1 });
  });
});
