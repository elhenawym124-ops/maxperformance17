/** The payroll report explains its own net: basic, plus additions, minus deductions. */
jest.mock("../../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(),
  executeWithRetry: (fn) => fn(),
}));

const { getSharedPrismaClient } = require("../../../services/sharedDatabase");
const { getPayrollReport } = require("../../../controller/hrController");

const payroll = (userId, baseSalary, totalDeductions, extra = {}) => {
  const row = { userId, baseSalary, totalDeductions, totalAllowances: 0, overtimeAmount: 0, bonuses: 0, socialInsurance: 0, taxAmount: 0, status: "DRAFT", ...extra };
  row.grossSalary = row.baseSalary + row.totalAllowances + row.overtimeAmount + row.bonuses;
  row.netSalary = Math.max(0, row.grossSalary - row.totalDeductions - row.socialInsurance - row.taxAmount);
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === "number" ? v.toFixed(2) : v]));
};

async function report(payrolls, salaries) {
  const users = Object.entries(salaries).map(([id, baseSalary]) => ({ id, baseSalary, departmentRelation: null }));
  getSharedPrismaClient.mockReturnValue({
    user: { findMany: async () => users },
    payroll: { findMany: async () => payrolls },
  });
  const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };
  await getPayrollReport({ user: { companyId: "c1" }, query: { month: "12", year: "2026" } }, res);
  return res.json.mock.calls[0][0].report;
}

describe("payroll report", () => {
  it("adds up to the net, with deductions as the payroll table shows them", async () => {
    const r = await report(
      [
        payroll("a", 3000, 500, { totalAllowances: 200, overtimeAmount: 100, bonuses: 50, socialInsurance: 60, taxAmount: 40, status: "PAID" }),
        payroll("b", 7400, 9600), // deductions above the salary: net stops at zero
        payroll("noSalary", 0, 0),
      ],
      { a: 3500, b: 10000, noSalary: null },
    );
    expect(r).toMatchObject({
      totalPayroll: 2750, totalBaseSalary: 13500, totalPenalties: 10100, totalUnearnedSalary: 3100,
      totalDeductions: 13200, totalUncollectedDeductions: 2200, totalEmployees: 3, draftCount: 2,
    });
    expect(r.totalBaseSalary + r.totalAllowances + r.totalOvertime + r.totalBonuses
      - r.totalDeductions - r.totalSocialInsurance - r.totalTax + r.totalUncollectedDeductions).toBeCloseTo(r.totalPayroll, 2);
    expect(r.averageSalary).toBe(1375); // two salaried employees, not three
  });

  it("is empty, not broken, in a month without payroll", async () => {
    expect(await report([], { a: 3500 })).toMatchObject({ totalPayroll: 0, averageSalary: 0, draftCount: 0, byDepartment: [] });
    expect(await report([], {})).toMatchObject({ totalPayroll: 0, totalDeductions: 0, averageSalary: 0, draftCount: 0 });
  });
});
