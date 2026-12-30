// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BulkAttendanceModal } from "../BulkAttendanceModal";
import type { EducationGroup, GroupDetails } from "../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

const activeGroup: EducationGroup = {
  id: "g1",
  name: "مجموعة العلوم",
  subjectId: "s1",
  teacherName: "أ. سارة",
  capacity: 15,
  totalMembers: 2,
  activeMembers: 2,
  waitingMembers: 0,
  scheduleDays: ["SATURDAY"],
  status: "OPEN",
};

const groupDetails: GroupDetails = {
  members: [
    {
      id: "m1",
      studentId: "st1",
      studentName: "آدم كريم",
      studentCode: "S101",
      status: "ACTIVE",
      paymentStatus: "PAID",
      amountPaid: 200,
      joinedAt: "2026-12-01",
    },
    {
      id: "m2",
      studentId: "st2",
      studentName: "جنى سامي",
      studentCode: "S102",
      status: "ACTIVE",
      paymentStatus: "PAID",
      amountPaid: 200,
      joinedAt: "2026-12-01",
    },
  ],
  sessions: [],
};

function Harness({
  onSave,
  onClose = vi.fn(),
  initialDate = "2026-12-30",
}: {
  onSave: (payload: {
    sessionDate: string | undefined;
    sessionTopic: string;
    sessionHomework: string;
    attendanceRecords: Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }>;
    notifyWhatsApp: boolean;
  }) => Promise<void>;
  onClose?: () => void;
  initialDate?: string;
}) {
  const [date, setDate] = useState<string | undefined>(initialDate);
  const [topic, setTopic] = useState("");
  const [homework, setHomework] = useState("");
  const [records, setRecords] = useState<Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }>>({
    st1: { status: "PRESENT", notes: "" },
    st2: { status: "PRESENT", notes: "" },
  });
  const [notify, setNotify] = useState(true);

  return (
    <BulkAttendanceModal
      activeGroup={activeGroup}
      isEn={false}
      setAttendanceModalOpen={(open) => {
        if (!open) onClose();
      }}
      handleSaveAttendance={async (e) => {
        e.preventDefault();
        await onSave({
          sessionDate: date,
          sessionTopic: topic,
          sessionHomework: homework,
          attendanceRecords: records,
          notifyWhatsApp: notify,
        });
      }}
      sessionDate={date}
      setSessionDate={setDate}
      sessionTopic={topic}
      setSessionTopic={setTopic}
      sessionHomework={homework}
      setSessionHomework={setHomework}
      attendanceRecords={records}
      setAttendanceRecords={setRecords}
      groupDetails={groupDetails}
      notifyWhatsApp={notify}
      setNotifyWhatsApp={setNotify}
    />
  );
}

describe("BulkAttendanceModal", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("submits attendance payload with bulk actions and individual status changes", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<Harness onSave={onSave} />);

    fireEvent.change(screen.getByLabelText("موضوع الحصة"), { target: { value: "الوحدة الأولى" } });
    fireEvent.change(screen.getByLabelText("الواجب المنزلي"), { target: { value: "صفحة 10" } });
    fireEvent.click(screen.getByRole("button", { name: "تغييب الكل" }));

    const adamGroup = screen.getByRole("group", { name: "آدم كريم" });
    fireEvent.click(adamGroup.querySelector("button")!);

    fireEvent.click(screen.getByLabelText(/إرسال إشعار واتساب/));
    fireEvent.click(screen.getByRole("button", { name: "حفظ الحضور" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual({
      sessionDate: "2026-12-30",
      sessionTopic: "الوحدة الأولى",
      sessionHomework: "صفحة 10",
      attendanceRecords: {
        st1: { status: "PRESENT", notes: "" },
        st2: { status: "ABSENT", notes: "" },
      },
      notifyWhatsApp: false,
    });
  });

  it("shows inline error when session date is cleared", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<Harness onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/تاريخ الحصة \*/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ الحضور" }));

    expect(await screen.findByText("تاريخ الحصة مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("prevents double save on two quick clicks and closes on Escape only", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => { resolveSave = r; }));
    const onClose = vi.fn();
    render(<Harness onSave={onSave} onClose={onClose} />);

    const btn = screen.getByRole("button", { name: "حفظ الحضور" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "حفظ الحضور" })).not.toBeDisabled());

    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
