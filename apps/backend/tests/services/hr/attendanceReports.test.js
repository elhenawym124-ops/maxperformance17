/** The three HR attendance reports: same people, same days, same numbers. */
process.env.TZ = "Africa/Cairo"; // server.js runs with this clock

jest.mock("../../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(),
  executeWithRetry: (fn) => fn(),
}));

const { getSharedPrismaClient } = require("../../../services/sharedDatabase");
const attendanceService = require("../../../services/hr/attendanceService");

const COMPANY = "company-1";
const dbDay = (key) => new Date(`${key}T00:00:00Z`);
const isoDay = (date) => new Date(date).toISOString().slice(0, 10);
const weekday = (key) => dbDay(key).getUTCDay();
const november = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
const workDays = november.filter((d) => weekday(d) !== 5); // Saturday to Thursday: 26 days
const fridays = november.filter((d) => weekday(d) === 5);

const record = (userId, day, extra = {}) => ({
  companyId: COMPANY,
  userId,
  date: dbDay(day),
  status: "PRESENT",
  checkIn: new Date(`${day}T07:00:00Z`),
  checkOut: new Date(`${day}T15:00:00Z`),
  lateMinutes: 0,
  workHours: 8,
  changeReason: null,
  ...extra,
});
const byHand = (userId, day, status) =>
  record(userId, day, { status, changeReason: "تسجيل حضور يدوي" });
const user = (id, extra = {}) => ({
  id,
  companyId: COMPANY,
  firstName: id,
  lastName: "",
  employeeNumber: id,
  hireDate: null,
  isActive: true,
  departmentRelation: null,
  positionRelation: null,
  ...extra,
});

function setup({ users, hrFiles = [], records = [], leaves = [] }) {
  getSharedPrismaClient.mockReturnValue({
    company: { findUnique: async () => ({ timezone: "Africa/Cairo" }) },
    hRSettings: { findUnique: async () => ({ workDays: "[0,1,2,3,4,6]", publicHolidays: null }) },
    employee: { findMany: async () => hrFiles },
    user: {
      findMany: async ({ where }) => {
        const listed = where.OR.find((o) => o.id)?.id.in ?? [];
        return users.filter((u) => u.employeeNumber || listed.includes(u.id));
      },
    },
    attendance: {
      // a DATE column compares by the UTC calendar day of the bound it is given
      findMany: async ({ where }) =>
        records.filter(
          (r) =>
            where.userId.in.includes(r.userId) &&
            isoDay(r.date) >= isoDay(where.date.gte) &&
            isoDay(r.date) <= isoDay(where.date.lte),
        ),
    },
    leaveRequest: { findMany: async () => leaves },
    overtimeSession: { findMany: async () => [] },
  });
}

/** Opens the three screens and lines up what each one says about a person. */
async function open(month = 11, year = 2026) {
  const [attendance, sheet, absent] = [
    await attendanceService.getMonthlyReport(COMPANY, year, month),
    await attendanceService.getMonthlyAttendanceSheet(COMPANY, year, month),
    await attendanceService.getAbsentDaysScreenReport(COMPANY, year, month),
  ];
  const find = (report, id) => report.employees.find((e) => e.id === id);
  return {
    attendance,
    sheet,
    absent,
    of: (id) => ({
      attendance: find(attendance, id),
      sheet: find(sheet, id),
      absent: find(absent, id),
    }),
  };
}

describe("HR attendance reports", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2026-12-28T05:00:00Z"), doNotFake: ["nextTick", "setImmediate"] });
  });
  afterEach(() => jest.useRealTimers());

  it("gives the same absences and rate on the three screens", async () => {
    setup({
      users: [user("full"), user("missing3"), user("never")],
      records: [
        ...workDays.map((d) => record("full", d)),
        ...workDays.slice(3).map((d, i) =>
          record("missing3", d, i < 2 ? { status: "LATE", lateMinutes: 30 } : {})),
      ],
    });
    const r = await open();

    expect(r.of("full").attendance).toMatchObject({ presentDays: 26, absentDays: 0, attendanceRate: 100 });
    expect(r.of("missing3").attendance).toMatchObject({ presentDays: 23, lateDays: 2, absentDays: 3, attendanceRate: 88.5 });
    expect(r.of("missing3").sheet.totals).toEqual({ present: 21, late: 2, absent: 3, leave: 0 });
    expect(r.of("missing3").absent).toMatchObject({ absentDays: 3, attendanceRate: 88.5, absentDates: workDays.slice(0, 3) });
    expect(r.of("never").attendance).toMatchObject({ presentDays: 0, absentDays: 26, attendanceRate: 0 });

    expect(r.attendance.absentDays).toBe(29);
    expect(r.sheet.totals.absent).toBe(29);
    expect(r.absent.totalAbsentDays).toBe(29);
    expect(r.absent.attendanceRate).toBe(r.attendance.attendanceRate);
    expect(r.attendance.byDepartment).toEqual([
      { department: "بدون قسم", employees: 3, rate: r.attendance.attendanceRate },
    ]);
  });

  it("lists employees whose number is only in their HR file", async () => {
    setup({
      users: [user("numbered"), user("fileOnly", { employeeNumber: null }), user("customer", { employeeNumber: null })],
      hrFiles: [{ userId: "fileOnly", employeeNumber: "EMP00003", status: "ACTIVE" }],
    });
    const r = await open();
    for (const report of [r.attendance, r.sheet, r.absent]) {
      expect(report.totalEmployees).toBe(2);
      expect(report.employees.map((e) => e.employeeNumber).sort()).toEqual(["EMP00003", "numbered"]);
    }
  });

  it("shows the number from the HR file, as the employees page does", async () => {
    setup({
      users: [user("shady", { employeeNumber: "EMP00010" }), user("mokhtar", { employeeNumber: "EMP00010" }), user("noFile")],
      hrFiles: [
        { userId: "shady", employeeNumber: "EMP00011", status: "ACTIVE" },
        { userId: "mokhtar", employeeNumber: "EMP00012", status: "ACTIVE" },
      ],
    });
    const r = await open();
    for (const report of [r.attendance, r.sheet, r.absent]) {
      expect(report.employees.map((e) => e.employeeNumber).sort()).toEqual(["EMP00011", "EMP00012", "noFile"]);
    }
  });

  it("keeps the last day of the previous month out", async () => {
    setup({ users: [user("a")], records: [record("a", "2026-10-31"), record("a", "2026-11-30")] });
    expect((await open()).of("a").attendance).toMatchObject({ presentDays: 1, totalWorkHours: 8 });
  });

  it("shows rest-day work and counts its day in the average hours", async () => {
    setup({
      users: [user("a")],
      records: [...workDays, ...fridays].map((d) =>
        record("a", d, weekday(d) === 5 ? { status: "WEEKEND" } : {})),
    });
    const r = await open();
    expect(r.attendance.averageWorkHours).toBe(8);
    expect(r.of("a").attendance).toMatchObject({ presentDays: 26, totalWorkHours: 240, attendanceRate: 100 });
    expect(r.of("a").sheet.cells[5]).toEqual({ status: "WEEKEND", checkIn: "09:00", checkOut: "17:00", lateMinutes: 0 });
  });

  it("does not count leave, half day or holiday entered by hand as full attendance", async () => {
    const [d1, d2, d3, ...rest] = workDays;
    setup({
      users: [user("a")],
      records: [byHand("a", d1, "ON_LEAVE"), byHand("a", d2, "HALF_DAY"), byHand("a", d3, "HOLIDAY"), ...rest.map((d) => record("a", d))],
    });
    const { attendance, sheet, absent } = (await open()).of("a");
    expect(sheet.totals).toEqual({ present: 23.5, late: 0, absent: 0.5, leave: 1 });
    expect(sheet.cells.slice(0, 3).map((c) => [c.status, c.checkIn])).toEqual([
      ["LEAVE", null],
      ["HALF_DAY", "09:00"],
      ["HOLIDAY", null],
    ]);
    expect(attendance).toMatchObject({ presentDays: 23.5, absentDays: 0.5, totalWorkHours: 24 * 8 });
    expect(absent).toMatchObject({ absentDays: 0.5, absentDates: [d2], halfDayDates: [d2] });
  });

  it("keeps approved leave out of absence, and the worked day before it as worked", async () => {
    // approving a leave relabels the day before it, leaving its check-in in place
    setup({
      users: [user("a")],
      records: [record("a", "2026-11-01", { status: "ON_LEAVE" }), ...workDays.slice(4).map((d) => record("a", d))],
      leaves: [{ userId: "a", startDate: dbDay("2026-11-02"), endDate: dbDay("2026-11-04") }],
    });
    const { sheet, absent } = (await open()).of("a");
    expect(sheet.totals).toEqual({ present: 23, late: 0, absent: 0, leave: 3 });
    expect(absent).toMatchObject({ absentDays: 0, attendanceRate: 100 });
  });

  it("does not credit a new hire for the days before they joined", async () => {
    setup({ users: [user("new", { hireDate: dbDay("2026-11-15") })] });
    expect((await open()).of("new").absent).toMatchObject({ absentDays: 14, attendanceRate: 0 });
  });

  it("stops counting absence once someone has left", async () => {
    setup({
      users: [user("left"), user("leftLongAgo"), user("disabled", { isActive: false }), user("leftButWorks")],
      hrFiles: [
        { userId: "left", employeeNumber: "1", status: "TERMINATED", terminationDate: dbDay("2026-11-10") },
        { userId: "leftLongAgo", employeeNumber: "2", status: "TERMINATED", terminationDate: dbDay("2026-08-01") },
        { userId: "leftButWorks", employeeNumber: "4", status: "TERMINATED", terminationDate: null },
      ],
      records: [
        ...workDays.filter((d) => d < "2026-11-10").map((d) => record("left", d)),
        record("leftButWorks", "2026-11-17"),
      ],
    });
    const r = await open();
    expect(r.absent.employees.map((e) => e.id).sort()).toEqual(["left", "leftButWorks"]);
    expect(r.of("left").absent.absentDates).toEqual(["2026-11-10"]);
    expect(r.of("leftButWorks").sheet.totals).toEqual({ present: 1, late: 0, absent: 0, leave: 0 });
  });

  it("does not count today before it is over, or days that have not come", async () => {
    // Monday 28 December, 07:00 in Cairo
    const past = Array.from({ length: 27 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
    setup({ users: [user("a")], records: past.filter((d) => weekday(d) !== 5).map((d) => record("a", d)) });
    const december = await open(12);
    expect(december.of("a").absent).toMatchObject({ absentDays: 0, attendanceRate: 100 });
    expect(december.sheet.days).toHaveLength(28);

    const january = await open(1, 2027);
    expect(january.sheet.days).toHaveLength(0);
    expect(january.of("a").absent).toMatchObject({ absentDays: 0, attendanceRate: null });
    expect(january.attendance).toMatchObject({ absentDays: 0, attendanceRate: 0 });
  });

  it("leaves the report the rewards rely on as it was", async () => {
    setup({ users: [user("left", { isActive: false })], records: [record("left", "2026-11-01")] });
    const old = await attendanceService.getAbsentDaysReport(COMPANY, 2026, 11);
    expect(old.employees[0].absentDays).toBe(25);
  });
});
