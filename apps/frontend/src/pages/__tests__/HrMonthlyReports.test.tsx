// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import HRReportsHub from "../hr/reports/HRReportsHub";

const mockGet = vi.fn();
vi.mock("../../services/api", () => ({
  default: { get: (...args: any[]) => mockGet(...args) },
}));

const payroll = {
  totalPayroll: 10257.52, totalBaseSalary: 31000, totalAllowances: 0, totalOvertime: 0, totalBonuses: 0,
  totalDeductions: 22964.71, totalPenalties: 14383.23, totalUnearnedSalary: 8581.48, totalUncollectedDeductions: 2222.23,
  totalSocialInsurance: 0, totalTax: 0, totalEmployees: 11, draftCount: 11, averageSalary: 1709.59,
  byDepartment: [{ department: "المبيعات", total: 10257.52, employees: 6 }, { department: "بدون قسم", total: 0, employees: 5 }],
};
const performance = {
  totalReviews: 0, averageScore: 0, excellentCount: 0, goodCount: 0, acceptableCount: 0, needsImprovementCount: 0,
  byDepartment: [], topPerformers: [], goalsAchievement: { total: 0, completed: 0, inProgress: 0, notStarted: 0 },
};
const turnover = {
  totalEmployees: 10, newHires: 1, resignations: 1, terminations: 0, turnoverRate: 10, retentionRate: 90, averageTenure: 1.5, leftWithoutDate: 2,
  byDepartment: [{ department: "المبيعات", employees: 9, newHires: 0, exits: 1, turnoverRate: 10.5 }],
  exitReasons: [{ reason: "سفر", count: 1, percentage: 100 }],
};
const overtime = {
  totalOvertimeHours: 6.75, totalOvertimeCost: 375, unpricedEmployees: 1, employeesWithOvertime: 2, averageOvertimePerEmployee: 3.4,
  byDepartment: [{ department: "المبيعات", hours: 6.75, cost: 375, employees: 2 }],
  employees: [
    { id: "a", name: "منة", department: "المبيعات", hours: 3.75, cost: 375 },
    { id: "b", name: "نورا", department: "المبيعات", hours: 3, cost: null },
  ],
  byWeek: [{ week: "من 1 إلى 7", hours: 6.75 }],
};
const lateAbsence = {
  totalLateArrivals: 2, totalAbsences: 4.5, totalLateMinutes: 50, averageLateMinutes: 25,
  byDepartment: [{ department: "المبيعات", lateCount: 2, absenceCount: 4.5, avgLateMinutes: 25 }],
  employees: [
    { id: "a", name: "منة", department: "المبيعات", lateCount: 2, totalMinutes: 50, absenceCount: 0 },
    { id: "b", name: "نورا", department: "المبيعات", lateCount: 0, totalMinutes: 0, absenceCount: 4.5 },
  ],
  byDayOfWeek: [{ day: "السبت", lateCount: 2, absenceCount: 4.5 }],
};
const reports: Record<string, unknown> = { payroll, performance, turnover, overtime, "late-absence": lateAbsence };

let files: Array<{ name: string; blob: Blob }> = [];
const text = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });

beforeEach(() => {
  files = [];
  let last: Blob;
  URL.createObjectURL = vi.fn((blob: any) => {
    last = blob;
    return "blob:test";
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    files.push({ name: this.download, blob: last });
  });
  mockGet.mockReset();
  mockGet.mockImplementation(async (url: string) => ({ data: { report: reports[url.split("?")[0]!.split("/").pop()!] } }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

let address = "";
const Address = () => {
  address = useLocation().search;
  return null;
};
const open = (tab: string, period = "&month=11&year=2026") =>
  render(
    <MemoryRouter initialEntries={[`/hr/reports-hub?tab=${tab}${period}`]}>
      <HRReportsHub />
      <Address />
    </MemoryRouter>,
  );
const exported = async () => {
  fireEvent.click(screen.getByText("تصدير"));
  expect(files).toHaveLength(1);
  return { name: files[0]!.name, csv: await text(files[0]!.blob) };
};

describe("HR monthly reports", () => {
  it.each([
    ["payroll", "من الأساسي إلى الصافي", '"صافي الرواتب","10257.52"'],
    ["turnover", "أسباب المغادرة", '"سفر","1","100"'],
    ["overtime", "توزيع الساعات على الشهر", '"نورا","المبيعات","3","لم تُحسب"'],
    ["late-absence", "التوزيع حسب أيام الأسبوع", '"نورا","المبيعات","0","0","4.5"'],
  ])("shows and exports %s", async (tab, heading, row) => {
    open(tab);
    await screen.findByText(heading);
    expect(mockGet).toHaveBeenCalledWith(`/hr/reports/${tab}?month=11&year=2026`);
    const file = await exported();
    expect(file.name).toBe(`${tab}-2026-11.csv`);
    expect(file.csv).toContain(row);
  });

  it("explains the net salary line by line, in lines that add up", async () => {
    open("payroll");
    await screen.findByText("11 من 11 مسودة");
    const { csv } = await exported();
    const amounts = csv.split("\n").slice(1, 5).map((line) => Number(line.split('","')[1]!.replace('"', "")));
    expect(amounts).toEqual([31000, -8581.48, -14383.23, 2222.23]);
    expect(amounts.reduce((sum, n) => sum + n, 0)).toBeCloseTo(10257.52, 2);
  });

  it("says a month is empty instead of drawing NaN, and has nothing to export", async () => {
    const { container } = open("performance");
    await screen.findByText("لا توجد تقييمات أو أهداف في هذا الشهر");
    expect(container.textContent).not.toContain("NaN");
    expect(screen.getByText("تصدير").closest("button")!.disabled).toBe(true);
  });

  it("shows reviews without goals", async () => {
    mockGet.mockResolvedValue({
      data: { report: { ...performance, totalReviews: 1, averageScore: 3.2, acceptableCount: 1, topPerformers: [{ name: "منة", department: "المبيعات", score: 3.2 }] } },
    });
    const { container } = open("performance");
    await screen.findByText("مقبول");
    expect(screen.queryByText("إنجاز الأهداف")).toBeNull();
    expect(container.textContent).not.toContain("NaN");
  });

  it("keeps the failure on screen and recovers on retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockGet.mockRejectedValueOnce(new Error("404"));
    open("turnover");
    await screen.findByText("تعذر تحميل التقرير");
    fireEvent.click(screen.getByText("إعادة المحاولة"));
    await screen.findByText("أسباب المغادرة");
  });

  it("keeps the chosen month when moving to another report", async () => {
    open("payroll");
    await screen.findByText("من الأساسي إلى الصافي");
    fireEvent.click(screen.getByText("تقرير العمل الإضافي"));
    await screen.findByText("توزيع الساعات على الشهر");
    expect(mockGet).toHaveBeenLastCalledWith("/hr/reports/overtime?month=11&year=2026");
    expect(address).toBe("?tab=overtime&month=11&year=2026");
  });

  it("ignores a month that does not exist", async () => {
    open("payroll", "&month=15&year=1990");
    const now = new Date();
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith(`/hr/reports/payroll?month=${now.getMonth() + 1}&year=${now.getFullYear()}`),
    );
  });
});
