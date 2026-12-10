import React from "react";
import { render, screen } from "@testing-library/react";
import { DemoDayReportModal } from "../DemoDayReportModal";
import type { DemoDayAttendee } from "../types";

const attendee = (
  id: string,
  createdAt: string,
  overrides: Partial<DemoDayAttendee> = {}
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

const renderReport = (attendees: DemoDayAttendee[]) =>
  render(
    <DemoDayReportModal
      isOpen
      onClose={() => {}}
      view="ATTENDEES"
      events={[]}
      attendees={attendees}
      eventTitle="ديمو داي — يوم تجريبي"
    />
  );

// Daily rows: [day key, registered, attended, converted] in display order.
const dailyRows = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("div.grid.items-center")).map((row) => ({
    key: (row.querySelector("[dir='ltr']")?.textContent || "").trim(),
    numbers: Array.from(row.querySelectorAll(":scope > span")).map((cell) =>
      (cell.textContent || "").trim()
    ),
  }));

describe("DemoDayReportModal — registration day analysis", () => {
  it("buckets leads on the Cairo day and counts attendance/conversion per day", () => {
    const { container } = renderReport([
      // 11:00 Cairo on 2026-12-07
      attendee("a", "2026-12-07T09:00:00.000Z"),
      // 23:30 Cairo on 2026-12-07
      attendee("b", "2026-12-07T21:30:00.000Z"),
      // 01:30 Cairo on 2026-12-08 — must not land on 12-07
      attendee("c", "2026-12-07T23:30:00.000Z"),
      attendee("d", "2026-12-08T08:00:00.000Z", {
        attendanceStatus: "ATTENDED",
        conversionStatus: "CONVERTED",
      }),
    ]);

    expect(screen.getByText("تسجيلات حسب اليوم")).toBeTruthy();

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
});
