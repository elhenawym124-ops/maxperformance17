/** HR attendance list: absentees, status filter and page counts. */
jest.mock("../../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(),
  executeWithRetry: (fn) => fn(),
}));

const { getSharedPrismaClient } = require("../../../services/sharedDatabase");
const { normalizeDateForDb } = require("../../../utils/dateUtils");
const attendanceService = require("../../../services/hr/attendanceService");

const COMPANY = "company-1";
const today = normalizeDateForDb(new Date(), "Africa/Cairo");
const day = today.toISOString().slice(0, 10);

const matches = (where) => (row) =>
  (!where.status || row.status === where.status) &&
  (!where.checkIn || row.checkIn !== null) &&
  (!(where.date instanceof Date) || row.date.getTime() === where.date.getTime()) &&
  (!where.userId ||
    (where.userId.in ? where.userId.in.includes(row.userId) : row.userId === where.userId));

function setup({ employees, attendance }) {
  const users = Array.from({ length: employees }, (_, i) => ({
    id: `u${i + 1}`,
    firstName: `E${i + 1}`,
    lastName: "",
    employeeNumber: String(i + 1),
    departmentRelation: null,
  }));
  const rows = attendance.map((row, i) => ({
    id: `a${i + 1}`,
    date: today,
    checkIn: new Date(),
    checkOut: null,
    ...row,
  }));
  const findMany = jest.fn(async ({ where, skip = 0, take = Infinity }) =>
    rows.filter(matches(where)).slice(skip, skip + take),
  );
  getSharedPrismaClient.mockReturnValue({
    userCompany: { findMany: async () => users.map((u) => ({ userId: u.id })) },
    company: { findUnique: async () => ({ timezone: "Africa/Cairo" }) },
    user: { findMany: async ({ where }) => users.filter((u) => where.id.in.includes(u.id)) },
    attendance: { findMany, count: async ({ where }) => rows.filter(matches(where)).length },
    attendanceAutoCloseAudit: { count: async () => 0 },
  });
  return { findMany };
}

const present = (count) =>
  Array.from({ length: count }, (_, i) => ({ userId: `u${i + 1}`, status: "PRESENT" }));
const list = (options = {}) =>
  attendanceService.getAttendance(COMPANY, {
    startDate: day,
    endDate: day,
    page: 1,
    limit: 20,
    ...options,
  });
const absentIds = (result) =>
  result.records.filter((r) => r.status === "ABSENT").map((r) => r.userId);

describe("getAttendance", () => {
  it("lists only people with no attendance today under ABSENT", async () => {
    setup({ employees: 30, attendance: present(25) });
    const result = await list({ status: "ABSENT" });
    expect(absentIds(result)).toEqual(["u26", "u27", "u28", "u29", "u30"]);
    expect(result.records).toHaveLength(5);
    expect(result.pagination).toMatchObject({ total: 5, totalPages: 1 });
  });

  it("does not mark people on a later page as absent", async () => {
    setup({ employees: 30, attendance: present(25) });
    const first = await list();
    expect(absentIds(first)).toEqual(["u26", "u27", "u28", "u29", "u30"]);
    expect(first.pagination).toMatchObject({ total: 30, totalPages: 2 });

    const second = await list({ page: 2 });
    expect(second.records.map((r) => r.userId)).toEqual(["u21", "u22", "u23", "u24", "u25"]);
    expect(second.pagination).toMatchObject({ total: 30, totalPages: 2 });
  });

  it("does not add an empty page when absentees push the total over the limit", async () => {
    setup({ employees: 25, attendance: present(20) });
    const result = await list();
    expect(result.records).toHaveLength(25);
    expect(result.pagination).toMatchObject({ total: 25, totalPages: 1 });
  });

  it.each(["ALL", "all", "", undefined])("treats status %p as no filter", async (status) => {
    const { findMany } = setup({ employees: 3, attendance: present(2) });
    const result = await list({ status });
    expect(findMany.mock.calls[0][0].where).not.toHaveProperty("status");
    expect(result.records).toHaveLength(3);
  });

  it("finds rest-day attendance under OVERTIME", async () => {
    setup({
      employees: 3,
      attendance: [
        { userId: "u1", status: "WEEKEND" },
        { userId: "u2", status: "WEEKEND", checkIn: null },
        { userId: "u3", status: "PRESENT" },
      ],
    });
    const result = await list({ status: "OVERTIME" });
    expect(result.records.map((r) => r.userId)).toEqual(["u1"]);
  });
});

describe("exportAttendance", () => {
  it("uses the same status rules as the list", async () => {
    const { findMany } = setup({ employees: 1, attendance: present(1) });
    await attendanceService.exportAttendance(COMPANY, {
      startDate: day,
      endDate: day,
      status: "OVERTIME",
    });
    expect(findMany.mock.calls[0][0].where).toMatchObject({
      companyId: COMPANY,
      status: "WEEKEND",
      checkIn: { not: null },
    });
  });
});
