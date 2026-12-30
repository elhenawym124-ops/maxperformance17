// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GroupModal } from "../GroupModal";
import { getWeekDays } from "../helpers";
import type { BranchWithClassrooms, EducationGroup } from "../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

vi.mock("../../GroupAvailabilityPanel", () => ({
  GroupAvailabilityPanel: () => <div data-testid="availability-panel" />,
}));

const subjects = [{ id: "sub-1", name: "رياضيات" }];
const teachers = [{ id: "t-1", name: "أ. أحمد" }];
const branches: BranchWithClassrooms[] = [
  {
    id: "br-1",
    name: "فرع مدينة نصر",
    classrooms: [{ id: "rm-1", name: "قاعة 1", capacity: 10, isActive: true }],
  },
  {
    id: "br-2",
    name: "فرع المعادي",
    classrooms: [{ id: "rm-2", name: "معمل 2", capacity: 12, isActive: true }],
  },
  {
    id: "br-3",
    name: "فرع بدون قاعات",
    classrooms: [],
  },
];

function Harness({
  initial,
  enableSubjects = true,
  onSave,
  onClose = vi.fn(),
}: {
  initial: Partial<EducationGroup>;
  enableSubjects?: boolean;
  onSave: (state: Partial<EducationGroup>) => Promise<void>;
  onClose?: () => void;
}) {
  const [group, setGroup] = useState<Partial<EducationGroup> | null>(initial);
  if (!group) return null;
  return (
    <GroupModal
      editingGroup={group}
      setEditingGroup={setGroup}
      setGroupModalOpen={(open) => {
        if (!open) onClose();
      }}
      enableSubjects={enableSubjects}
      subjects={subjects}
      teachers={teachers}
      branches={branches}
      handleSaveGroup={async (e) => {
        e.preventDefault();
        await onSave(group);
      }}
      handlePickAvailabilitySlot={vi.fn()}
      weekDays={getWeekDays(false)}
      isEn={false}
    />
  );
}

describe("GroupModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("creates a new group payload and keeps room text hidden when classroom is chosen", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <Harness
        initial={{
          name: "",
          code: "GRP-200",
          capacity: 15,
          scheduleSlots: [{ dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "" }],
          scheduleDays: ["SATURDAY"],
          autoGenerateSessions: true,
        }}
        onSave={onSave}
      />
    );

    expect(screen.getByLabelText("القاعة أو رابط الأونلاين")).toBeInTheDocument();
    expect(screen.queryByLabelText("القاعة")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/اسم المجموعة/), { target: { value: "مجموعة الصف الرابع" } });
    fireEvent.change(screen.getByLabelText(/المادة/), { target: { value: "sub-1" } });
    fireEvent.change(screen.getByLabelText("المدرس"), { target: { value: "t-1" } });
    fireEvent.change(screen.getByLabelText("الفرع"), { target: { value: "br-1" } });

    const classroomSelect = screen.getByLabelText("القاعة");
    fireEvent.change(classroomSelect, { target: { value: "rm-1" } });
    expect(screen.queryByLabelText("القاعة أو رابط الأونلاين")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: "مجموعة الصف الرابع",
      subjectId: "sub-1",
      teacherId: "t-1",
      branchId: "br-1",
      classroomId: "rm-1",
      room: "قاعة 1",
      capacity: 10,
      autoGenerateSessions: true,
    });
  });

  it("clears classroom and auto-filled room name when switching branch", () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <Harness
        initial={{
          id: "g-1",
          name: "مجموعة 1",
          subjectId: "sub-1",
          branchId: "br-1",
          classroomId: "rm-1",
          room: "قاعة 1",
          capacity: 10,
          scheduleSlots: [{ dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "قاعة 1" }],
        }}
        onSave={onSave}
      />
    );

    expect(screen.queryByLabelText("القاعة أو رابط الأونلاين")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("الفرع"), { target: { value: "br-2" } });

    expect(screen.getByLabelText("القاعة")).toHaveValue("");
    expect(screen.getByLabelText("القاعة أو رابط الأونلاين")).toHaveValue("");

    fireEvent.change(screen.getByLabelText("الفرع"), { target: { value: "br-3" } });
    expect(screen.queryByLabelText("القاعة")).not.toBeInTheDocument();
  });

  it("validates missing name, missing subject, cleared capacity without NaN, and end date before start date", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <Harness
        initial={{
          name: "",
          capacity: 15,
          startDate: "2027-02-10",
          endDate: "2027-02-01",
          scheduleSlots: [{ dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "" }],
        }}
        onSave={onSave}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اسم المجموعة مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/اسم المجموعة/), { target: { value: "مجموعة تجريبية" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اختيار المادة مطلوب")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/المادة/), { target: { value: "sub-1" } });
    const capInput = screen.getByLabelText(/السعة/);
    fireEvent.change(capInput, { target: { value: "" } });
    expect(capInput).toHaveValue(null);
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("الطاقة الاستيعابية يجب أن تكون 1 على الأقل")).toBeInTheDocument();

    fireEvent.change(capInput, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("تاريخ النهاية لا يمكن أن يكون قبل تاريخ البداية")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("prevents double save on two quick clicks and re-enables after resolve", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => { resolveSave = r; }));
    render(
      <Harness
        initial={{
          name: "مجموعة سريعة",
          subjectId: "sub-1",
          capacity: 15,
          scheduleSlots: [{ dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "" }],
        }}
        onSave={onSave}
      />
    );

    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled());
  });

  it("sends edited payload with cleared optional fields and opens code section when editing with code", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <Harness
        initial={{
          id: "g-99",
          name: "مجموعة قديمة",
          code: "GRP-99",
          subjectId: "sub-1",
          teacherId: "t-1",
          capacity: 15,
          startDate: "2027-01-01",
          endDate: "2027-03-01",
          scheduleSlots: [{ dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "" }],
        }}
        onSave={onSave}
      />
    );

    expect(screen.getByLabelText("كود المجموعة")).toBeVisible();
    fireEvent.change(screen.getByLabelText(/اسم المجموعة/), { target: { value: "مجموعة معدلة" } });
    fireEvent.change(screen.getByLabelText("المدرس"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("تاريخ النهاية"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("كود المجموعة"), { target: { value: "GRP-100" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      id: "g-99",
      name: "مجموعة معدلة",
      code: "GRP-100",
      teacherId: null,
      endDate: null,
    });
  });

  it("closes on Escape and ignores backdrop click", () => {
    const onClose = vi.fn();
    render(
      <Harness
        initial={{ name: "", capacity: 15 }}
        onSave={vi.fn().mockResolvedValue(undefined)}
        onClose={onClose}
      />
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
