// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GroupEnrollModal } from "../GroupEnrollModal";
import type { EducationGroup } from "../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

const activeGroup: EducationGroup = {
  id: "g1",
  name: "مجموعة أبطال البرمجة",
  subjectId: "s1",
  capacity: 10,
  totalMembers: 5,
  activeMembers: 5,
  waitingMembers: 0,
  feeAmount: 300,
  scheduleDays: ["SATURDAY"],
  status: "OPEN",
};

const students = [
  { id: "st1", firstName: "يوسف", lastName: "علي", code: "S101", phone: "01011112222" },
  { id: "st2", firstName: "مريم", lastName: "حسن", code: "S102", phone: "01233334444" },
];

function Harness({
  group = activeGroup,
  onSave,
  onClose = vi.fn(),
  initialStudentId = "",
}: {
  group?: EducationGroup;
  onSave: (payload: { studentId: string; paymentStatus: string; amountPaid: number | string }) => Promise<void>;
  onClose?: () => void;
  initialStudentId?: string;
}) {
  const [filter, setFilter] = useState("");
  const [studentId, setStudentId] = useState(initialStudentId);
  const [paymentStatus, setPaymentStatus] = useState("PAID");
  const [amountPaid, setAmountPaid] = useState<number | string>("");

  return (
    <GroupEnrollModal
      activeGroup={group}
      isEn={false}
      setEnrollModalOpen={(open) => {
        if (!open) onClose();
      }}
      handleEnrollStudent={async (e) => {
        e.preventDefault();
        await onSave({ studentId, paymentStatus, amountPaid });
      }}
      enrollStudentFilter={filter}
      setEnrollStudentFilter={setFilter}
      enrollStudentId={studentId}
      setEnrollStudentId={setStudentId}
      eligibleStudents={students}
      enrollPaymentStatus={paymentStatus}
      setEnrollPaymentStatus={setPaymentStatus}
      enrollAmountPaid={amountPaid}
      setEnrollAmountPaid={setAmountPaid}
    />
  );
}

describe("GroupEnrollModal", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("picks a student via search and submits expected enrollment payload", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<Harness onSave={onSave} />);

    const search = screen.getByLabelText(/الطالب \*/);
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "مريم" } });
    fireEvent.click(await screen.findByText("مريم حسن"));

    expect(screen.getByRole("button", { name: "تغيير" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "جزئي" }));
    fireEvent.change(screen.getByLabelText(/المبلغ المدفوع/), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual({
      studentId: "st2",
      paymentStatus: "PARTIAL",
      amountPaid: "150",
    });
  });

  it("shows inline error when student is missing", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<Harness onSave={onSave} />);

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اختيار الطالب مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("calls onSave once on two quick Save clicks and re-enables after resolve", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => { resolveSave = r; }));
    render(<Harness initialStudentId="st1" onSave={onSave} />);

    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled());
  });

  it("shows waitlist note when group is full and supports Escape without backdrop close", () => {
    const onClose = vi.fn();
    render(
      <Harness
        group={{ ...activeGroup, activeMembers: 10, capacity: 10 }}
        onSave={vi.fn().mockResolvedValue(undefined)}
        onClose={onClose}
      />
    );

    expect(screen.getByText(/قائمة الانتظار/)).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
