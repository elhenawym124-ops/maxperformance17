// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DemoDayReportModal } from "../DemoDayReportModal";
import type { DemoDayAttendee } from "../types";

const attendee = (
  id: string,
  createdAt: string,
  overrides: Partial<DemoDayAttendee> = {},
): DemoDayAttendee => ({
  id,
  companyId: "c1",
  demoDayId: "demo_1",
  studentName: `Lead ${id}`,
  phone: "01000000000",
  attendanceStatus: "REGISTERED",
  conversionStatus: "PENDING",
  createdAt,
  ...overrides,
});

const renderReport = (attendees: DemoDayAttendee[], onClose = () => {}) =>
  render(
    <DemoDayReportModal
      isOpen
      onClose={onClose}
      view="ATTENDEES"
      events={[]}
      attendees={attendees}
      eventTitle="ديمو داي — يوم تجريبي"
    />,
  );

const dailyRows = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("div.grid.items-center")).map((row) => ({
    key: (row.querySelector("[dir='ltr']")?.textContent || "").trim(),
    numbers: Array.from(row.querySelectorAll(":scope > span")).map((cell) =>
      (cell.textContent || "").trim(),
    ),
  }));

describe("DemoDayReportModal — registration day analysis", () => {
  afterEach(() => {
    cleanup();
  });

  it("buckets leads on the Cairo day and counts attendance/conversion per day", () => {
    const { container } = renderReport([
      attendee("a", "2026-12-07T09:00:00.000Z"),
      attendee("b", "2026-12-07T21:30:00.000Z"),
      attendee("c", "2026-12-07T23:30:00.000Z"),
      attendee("d", "2026-12-08T08:00:00.000Z", {
        attendanceStatus: "ATTENDED",
        conversionStatus: "CONVERTED",
      }),
    ]);

    expect(screen.getByText("الحجوزات حسب اليوم")).toBeInTheDocument();

    const rows = dailyRows(container);
    expect(rows.map((row) => row.key)).toEqual(["2026-12-08", "2026-12-07"]);
    expect(rows[0].numbers).toEqual(["2", "1", "1"]);
    expect(rows[1].numbers).toEqual(["2", "0", "0"]);
  });

  it("shows empty days inside the range so a dead day is visible", () => {
    const { container } = renderReport([
      attendee("a", "2026-12-05T10:00:00.000Z"),
      attendee("b", "2026-12-08T10:00:00.000Z"),
    ]);

    const rows = dailyRows(container);
    expect(rows.map((row) => row.key)).toEqual([
      "2026-12-08",
      "2026-12-07",
      "2026-12-06",
      "2026-12-05",
    ]);
    expect(rows[1].numbers).toEqual(["0", "0", "0"]);
    expect(rows[3].numbers).toEqual(["1", "0", "0"]);
  });

  it("groups the details rows under their registration day with a per-day count", () => {
    const { container } = renderReport([
      attendee("a", "2026-12-07T09:00:00.000Z"),
      attendee("b", "2026-12-07T21:30:00.000Z"),
      attendee("c", "2026-12-08T08:00:00.000Z"),
    ]);

    const headers = Array.from(container.querySelectorAll("tbody td[colspan]")).map((cell) =>
      (cell.textContent || "").replace(/\s+/g, " ").trim(),
    );

    expect(headers).toHaveLength(2);
    expect(headers[0]).toContain("2026-12-08");
    expect(headers[0].endsWith("1")).toBe(true);
    expect(headers[1]).toContain("2026-12-07");
    expect(headers[1].endsWith("2")).toBe(true);
  });

  it("prints the day breakdown and the grouped details", () => {
    const write = vi.fn();
    const printWindow = {
      document: { write, close: vi.fn() },
      focus: vi.fn(),
      print: vi.fn(),
    };
    const openSpy = vi.spyOn(window, "open").mockReturnValue(printWindow as any);

    renderReport([
      attendee("a", "2026-12-07T09:00:00.000Z"),
      attendee("b", "2026-12-08T08:00:00.000Z"),
    ]);

    fireEvent.click(screen.getByLabelText("طباعة التقرير"));

    const html = String(write.mock.calls[0]?.[0] || "");
    expect(html).toContain("الحجوزات حسب اليوم");
    expect(html).toContain("2026-12-07");
    expect(html).toContain('class="day"');

    openSpy.mockRestore();
  });

  it("closes on Escape and ignores backdrop clicks", () => {
    const onClose = vi.fn();
    renderReport([], onClose);

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
