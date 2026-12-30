// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GroupTransferModal } from "../GroupTransferModal";
import type { EducationGroup, GroupMember } from "../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

const groups: EducationGroup[] = [
  {
    id: "g1",
    name: "المجموعة الحالية",
    subjectId: "s1",
    subjectName: "رياضيات",
    capacity: 15,
    totalMembers: 5,
    activeMembers: 5,
    waitingMembers: 0,
    scheduleDays: ["SATURDAY"],
    status: "OPEN",
  },
  {
    id: "g2",
    name: "المجموعة البديلة",
    subjectId: "s1",
    subjectName: "رياضيات",
    capacity: 15,
    totalMembers: 3,
    activeMembers: 3,
    waitingMembers: 0,
    scheduleDays: ["SUNDAY"],
    status: "OPEN",
  },
];

const transferStudent: GroupMember = {
  id: "m1",
  studentId: "st1",
  studentName: "يوسف علي",
  status: "ACTIVE",
  paymentStatus: "PAID",
  amountPaid: 300,
  joinedAt: "2026-12-01",
};

function Harness({
  onSave,
  onClose = vi.fn(),
  initialTarget = "",
}: {
  onSave: (targetGroupId: string) => Promise<void>;
  onClose?: () => void;
  initialTarget?: string;
}) {
  const [target, setTarget] = useState(initialTarget);
  return (
    <GroupTransferModal
      activeGroup={groups[0]}
      transferStudent={transferStudent}
      isEn={false}
      setTransferModalOpen={(open) => {
        if (!open) onClose();
      }}
      handleTransferMember={async (e) => {
        e.preventDefault();
        await onSave(target);
      }}
      targetGroupId={target}
      setTargetGroupId={setTarget}
      groups={groups}
    />
  );
}

describe("GroupTransferModal", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("excludes current group and submits selected target group", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<Harness onSave={onSave} />);

    const select = screen.getByLabelText(/المجموعة البديلة \*/);
    expect(select).toHaveTextContent("المجموعة البديلة");
    expect(select.querySelector('option[value="g1"]')).toBeNull();

    fireEvent.change(select, { target: { value: "g2" } });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد النقل" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith("g2"));
  });

  it("shows inline error when target group is missing", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<Harness onSave={onSave} />);

    fireEvent.click(screen.getByRole("button", { name: "تأكيد النقل" }));
    expect(await screen.findByText("اختيار المجموعة البديلة مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("calls onSave once on two quick clicks and closes on Escape only", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => { resolveSave = r; }));
    const onClose = vi.fn();
    render(<Harness initialTarget="g2" onSave={onSave} onClose={onClose} />);

    const btn = screen.getByRole("button", { name: "تأكيد النقل" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "تأكيد النقل" })).not.toBeDisabled());

    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
