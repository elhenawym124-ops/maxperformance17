// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";
import AttendanceReport from "../hr/reports/AttendanceReport";
import AttendanceSheetReport from "../hr/reports/AttendanceSheetReport";
import AbsentDaysReport from "../hr/reports/AbsentDaysReport";
import { reportYears } from "../hr/reports/reportUtils";

const mockGet = vi.fn();
vi.mock("../../services/api", () => ({
  default: { get: (...args: any[]) => mockGet(...args) },
}));

let files: Array<{ name: string; blob: Blob }> = [];
const text = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(
        new TextDecoder("utf-8", { ignoreBOM: true }).decode(
          new Uint8Array(reader.result as ArrayBuffer),
        ),
      );
    reader.readAsArrayBuffer(blob);
  });

beforeEach(() => {
  files = [];
  let last: Blob;
  URL.createObjectURL = vi.fn((blob: any) => {
    last = blob;
    return "blob:test";
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, blob: last });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const open = (Report: React.FC, report: unknown) => {
  mockGet.mockResolvedValue({ data: { report } });
  return render(<Report />);
};

describe("HR attendance reports", () => {
  it("offers the new year as soon as it starts", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 27) });
    expect(reportYears()).toEqual([2023, 2024, 2025, 2026]);
    vi.setSystemTime(new Date(2027, 0, 1));
    expect(reportYears()).toEqual([2023, 2024, 2025, 2026, 2027]);
  });

  it("exports the attendance report as a file", async () => {
    open(AttendanceReport, {
      totalEmployees: 2,
      presentDays: 23,
      absentDays: 3,
      lateDays: 2,
      averageWorkHours: 8,
      attendanceRate: 88.5,
      byDepartment: [],
      employees: [
        { id: "a", name: "منة", employeeNumber: "EMP1", department: "المبيعات", presentDays: 23, lateDays: 2, absentDays: 3, totalWorkHours: 184, attendanceRate: 88.5 },
        { id: "b", name: "نورا", employeeNumber: "EMP2", department: "المبيعات", presentDays: 0, lateDays: 0, absentDays: 0, totalWorkHours: 0, attendanceRate: null },
      ],
    });
    await waitFor(() => expect(screen.getByText("منة")).toBeTruthy());
    expect(screen.getByText("—")).toBeTruthy();

    fireEvent.click(screen.getByText("تصدير"));
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toMatch(/^attendance-\d{4}-\d{1,2}\.csv$/);
    const csv = await text(files[0]!.blob);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"منة","EMP1","المبيعات","23","3","2","184.0","0.0","88.5"');
  });

  it("makes the sheet's cards and file follow the search", async () => {
    const employee = (id: string, name: string, present: number, absent: number) => ({
      id, name, employeeNumber: id, department: "بدون قسم", position: "-",
      totals: { present, late: 0, absent, leave: 0 },
      cells: [{ status: "HALF_DAY", checkIn: null, checkOut: null, lateMinutes: 0 }],
    });
    open(AttendanceSheetReport, {
      month: 11,
      year: 2026,
      days: [{ day: 1, date: "2026-11-01", weekday: "الأحد", isWorkingDay: true, isHoliday: false }],
      totalEmployees: 2,
      totals: { present: 30, late: 0, absent: 10, leave: 0 },
      employees: [employee("E1", "منة", 20, 0), employee("E2", "نورا", 10, 10)],
    });
    await waitFor(() => expect(screen.getByText("75.0%")).toBeTruthy());

    fireEvent.change(screen.getByPlaceholderText(/بحث بالاسم/), { target: { value: "نورا" } });
    expect(screen.getByText("50.0%")).toBeTruthy();
    expect(screen.queryByText("منة")).toBeNull();

    fireEvent.click(screen.getByText("تصدير"));
    const csv = await text(files[0]!.blob);
    expect(csv).toContain("نورا");
    expect(csv).toContain("نصف يوم");
    expect(csv).not.toContain("منة");
  });

  it("marks half days in the absent-days list", async () => {
    open(AbsentDaysReport, {
      month: 11, year: 2026, totalEmployees: 1, totalAbsentDays: 1.5, totalWorkingDays: 26, attendanceRate: 94.2,
      employees: [
        { id: "a", name: "منة", employeeNumber: "EMP1", department: "بدون قسم", absentDays: 1.5, absentDates: ["2026-11-02", "2026-11-03"], halfDayDates: ["2026-11-03"], attendanceRate: 94.2 },
      ],
    });
    await waitFor(() => expect(screen.getByText("منة")).toBeTruthy());
    expect(screen.getAllByText(/نصف يوم/)).toHaveLength(1);

    fireEvent.click(screen.getByText("تصدير"));
    expect(await text(files[0]!.blob)).toContain("02/11/2026، 03/11/2026 (نصف يوم)");
  });
});
