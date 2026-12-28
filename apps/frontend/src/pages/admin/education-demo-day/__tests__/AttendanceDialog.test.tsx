import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AttendanceDialog } from "../AttendanceDialog";
import { markDemoDayAttendance } from "../api";
import { toast } from "sonner";
import type { DemoDayAttendee, DemoDayEvent } from "../types";

jest.mock("../api", () => ({
  markDemoDayAttendance: jest.fn(),
}));

jest.mock("sonner", () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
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
    jest.clearAllMocks();
    (markDemoDayAttendance as jest.Mock).mockResolvedValue({
      updated: 2,
      remaining: 0,
      completed: true,
    });
  });

  it("hides CANCELLED rows, pre-selects ATTENDED and NO_SHOW as ABSENT, and sends only changed rows", async () => {
    const onSaved = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();

    render(
      <AttendanceDialog
        isOpen
        onClose={onClose}
        event={eventFixture}
        onSaved={onSaved}
      />
    );

    // CANCELLED attendee is excluded; unmasked phone is visible
    expect(screen.queryByText("ملغي")).toBeNull();
    expect(screen.getByText("01000000001")).toBeTruthy();

    // Pre-selected states
    expect(screen.getByRole("button", { name: "ليلى — حضر" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "زياد — ما حضرش" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "عمر — حضر" }).getAttribute("aria-pressed")).toBe("false");

    // Save disabled when nothing changed
    expect((screen.getByRole("button", { name: "حفظ الحضور" }) as HTMLButtonElement).disabled).toBe(true);

    // Change عمر -> حضر, and change زياد (NO_SHOW -> ABSENT) -> حضر; leave ليلى unchanged
    fireEvent.click(screen.getByRole("button", { name: "عمر — حضر" }));
    fireEvent.click(screen.getByRole("button", { name: "زياد — حضر" }));

    fireEvent.click(screen.getByRole("button", { name: "حفظ الحضور" }));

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

  it("closes with Escape only while nothing is marked", () => {
    const onClose = jest.fn();
    render(<AttendanceDialog isOpen onClose={onClose} event={eventFixture} onSaved={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "عمر — حضر" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "عمر — حضر" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("marks all attended and sends only rows that changed from initial state", async () => {
    render(
      <AttendanceDialog
        isOpen
        onClose={jest.fn()}
        event={eventFixture}
        onSaved={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "تحديد الكل حضر" }));
    fireEvent.click(screen.getByRole("button", { name: "حفظ الحضور" }));

    await waitFor(() => {
      expect(markDemoDayAttendance).toHaveBeenCalledWith("ev1", [
        { attendeeId: "a_reg", status: "ATTENDED" },
        { attendeeId: "a_noshow", status: "ATTENDED" },
      ]);
    });
  });
});
