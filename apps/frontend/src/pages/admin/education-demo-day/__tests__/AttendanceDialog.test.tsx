// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AttendanceDialog } from "../AttendanceDialog";
import { markDemoDayAttendance } from "../api";
import { toast } from "sonner";
import type { DemoDayAttendee, DemoDayEvent } from "../types";

vi.mock("../api", () => ({
  markDemoDayAttendance: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const makeAttendee = (overrides: Partial<DemoDayAttendee>): DemoDayAttendee => ({
  id: "a1",
  companyId: "c1",
  demoDayId: "ev1",
  studentName: "طالب",
  guardianName: "ولي أمر",
  phone: "01012345678",
  attendanceStatus: "REGISTERED",
  conversionStatus: "PENDING",
  createdAt: "2026-12-20T10:00:00.000Z",
  ...overrides,
});

const eventFixture: DemoDayEvent & { attendees: DemoDayAttendee[] } = {
  id: "ev1",
  companyId: "c1",
  title: "ديمو البرمجة",
  scheduledAt: "2026-12-20T14:00:00.000Z",
  durationMinutes: 60,
  locationType: "OFFLINE",
  capacity: 20,
  status: "COMPLETED",
  attendees: [
    makeAttendee({ id: "a_reg", studentName: "عمر", guardianName: "خالد", phone: "01000000001", attendanceStatus: "REGISTERED" }),
    makeAttendee({ id: "a_att", studentName: "ليلى", guardianName: "سامي", phone: "01000000002", attendanceStatus: "ATTENDED" }),
    makeAttendee({ id: "a_noshow", studentName: "زياد", guardianName: "ماجد", phone: "01000000003", attendanceStatus: "NO_SHOW" }),
    makeAttendee({ id: "a_cancel", studentName: "ملغي", guardianName: "حسن", phone: "01000000004", attendanceStatus: "CANCELLED" }),
  ],
};

describe("AttendanceDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(markDemoDayAttendance).mockResolvedValue({
      updated: 2,
      remaining: 0,
      completed: true,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("hides CANCELLED rows, pre-selects ATTENDED and NO_SHOW as ABSENT, and sends only changed rows", async () => {
    const onSaved = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(<AttendanceDialog isOpen onClose={onClose} event={eventFixture} onSaved={onSaved} />);

    expect(screen.queryByText("ملغي")).not.toBeInTheDocument();
    expect(screen.getByText("01000000001")).toBeInTheDocument();

    const laylaGroup = screen.getByRole("group", { name: "ليلى" });
    const ziadGroup = screen.getByRole("group", { name: "زياد" });
    const omarGroup = screen.getByRole("group", { name: "عمر" });

    expect(within(laylaGroup).getByRole("button", { name: "حضر" })).toHaveAttribute("aria-pressed", "true");
    expect(within(ziadGroup).getByRole("button", { name: "ما حضرش" })).toHaveAttribute("aria-pressed", "true");
    expect(within(omarGroup).getByRole("button", { name: "حضر" })).toHaveAttribute("aria-pressed", "false");

    // Save is enabled (only disabled while saving), shows inline alert when nothing changed
    const saveBtn = screen.getByRole("button", { name: "حفظ الحضور" });
    expect(saveBtn).not.toBeDisabled();
    fireEvent.click(saveBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent("حدد حضور طفل واحد على الأقل");
    expect(markDemoDayAttendance).not.toHaveBeenCalled();

    fireEvent.click(within(omarGroup).getByRole("button", { name: "حضر" }));
    fireEvent.click(within(ziadGroup).getByRole("button", { name: "حضر" }));

    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(markDemoDayAttendance).toHaveBeenCalledWith("ev1", [
        { attendeeId: "a_reg", status: "ATTENDED" },
        { attendeeId: "a_noshow", status: "ATTENDED" },
      ]);
    });
    expect(toast.success).toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes with Escape only while nothing is marked and ignores backdrop clicks", () => {
    const onClose = vi.fn();
    render(<AttendanceDialog isOpen onClose={onClose} event={eventFixture} onSaved={vi.fn()} />);

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    const omarGroup = screen.getByRole("group", { name: "عمر" });
    fireEvent.click(within(omarGroup).getByRole("button", { name: "حضر" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(within(omarGroup).getByRole("button", { name: "حضر" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("marks all attended and sends only rows that changed from initial state", async () => {
    render(<AttendanceDialog isOpen onClose={vi.fn()} event={eventFixture} onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "تحديد الكل حضر" }));
    fireEvent.click(screen.getByRole("button", { name: "حفظ الحضور" }));

    await waitFor(() => {
      expect(markDemoDayAttendance).toHaveBeenCalledWith("ev1", [
        { attendeeId: "a_reg", status: "ATTENDED" },
        { attendeeId: "a_noshow", status: "ATTENDED" },
      ]);
    });
  });

  it("calls markDemoDayAttendance once on two quick Save clicks and recovers after error", async () => {
    let rejectSave!: (err: Error) => void;
    vi.mocked(markDemoDayAttendance).mockImplementationOnce(
      () => new Promise((_, reject) => { rejectSave = reject; }),
    );
    const onClose = vi.fn();

    render(<AttendanceDialog isOpen onClose={onClose} event={eventFixture} onSaved={vi.fn()} />);
    fireEvent.click(within(screen.getByRole("group", { name: "عمر" })).getByRole("button", { name: "حضر" }));

    const saveBtn = screen.getByRole("button", { name: "حفظ الحضور" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(markDemoDayAttendance).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    rejectSave(new Error("تعذر الحفظ"));
    expect(await screen.findByRole("alert")).toHaveTextContent("تعذر الحفظ");
    expect(screen.getByRole("button", { name: "حفظ الحضور" })).not.toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
