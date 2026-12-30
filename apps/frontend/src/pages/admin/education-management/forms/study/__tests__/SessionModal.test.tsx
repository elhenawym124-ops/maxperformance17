// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SessionModal } from "../../../SessionModal";
import type {
  EducationEnrollment,
  EducationSession,
  EducationStudent,
  EducationTeacher,
} from "../../../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

const teachers: EducationTeacher[] = [
  { id: "t1", name: "أ. منى", isActive: true },
  { id: "t2", name: "أ. كريم", isActive: true },
];

const students: EducationStudent[] = Array.from({ length: 10 }, (_, idx) => ({
  id: `st-${idx + 1}`,
  customerId: `c-${idx + 1}`,
  code: `C10${idx}`,
  firstName: `طالب ${idx + 1}`,
  phone: `0100000000${idx}`,
  isActive: true,
}));

const enrollments: EducationEnrollment[] = [
  ...students.map((s, idx) => ({
    id: `enr-${idx + 1}`,
    studentId: s.id,
    packageId: "pkg-1",
    teacherId: idx === 0 ? "t1" : null,
    totalHours: 10,
    remainingHours: idx === 0 ? 6 : 4,
    amountPaid: 500,
    paymentStatus: "COMPLETED",
    enrollmentDate: "2026-12-01",
    isActive: true,
    student: { id: s.id, code: s.code, firstName: s.firstName },
    package: { id: "pkg-1", name: "باقة شهرية" },
    teacher: idx === 0 ? { id: "t1", name: "أ. منى" } : undefined,
  })),
  {
    id: "enr-empty",
    studentId: "st-empty",
    packageId: "pkg-1",
    teacherId: "t1",
    totalHours: 10,
    remainingHours: 0,
    amountPaid: 500,
    paymentStatus: "COMPLETED",
    enrollmentDate: "2026-12-01",
    isActive: true,
    student: { id: "st-empty", code: "EMPTY", firstName: "بدون رصيد" },
    package: { id: "pkg-1", name: "باقة منتهية" },
  },
];

describe("SessionModal", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("searches active enrollments (max 8), searches by phone, auto-fills teacher, and saves new session", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <SessionModal
        teachers={teachers}
        subjects={[]}
        enrollments={enrollments}
        students={students}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    const search = screen.getByLabelText(/الاشتراك \*/);
    fireEvent.focus(search);
    expect(screen.getAllByText("باقة شهرية")).toHaveLength(8);
    expect(screen.queryByText("بدون رصيد")).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "01000000000" } });
    fireEvent.click(await screen.findByText("طالب 1"));

    expect(screen.getByRole("button", { name: "تغيير" })).toBeInTheDocument();
    expect(screen.getByText("6/10")).toBeInTheDocument();
    expect(screen.getByLabelText(/المدرس \*/)).toHaveValue("t1");

    fireEvent.click(screen.getByRole("button", { name: "مجموعة" }));
    fireEvent.change(screen.getByLabelText(/التاريخ والوقت \*/), {
      target: { value: "2027-01-20T14:30" },
    });
    fireEvent.change(screen.getByLabelText("الدقائق"), { target: { value: "90" } });
    fireEvent.click(screen.getByText("تفاصيل"));
    fireEvent.change(screen.getByLabelText("الموضوع"), { target: { value: "الدرس الأول" } });
    fireEvent.change(screen.getByLabelText("ملاحظات"), { target: { value: "تحضير" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      enrollmentId: "enr-1",
      teacherId: "t1",
      sessionType: "GROUP",
      scheduledAt: new Date("2027-01-20T14:30").toISOString(),
      plannedDuration: 90,
      topic: "الدرس الأول",
      notes: "تحضير",
    });
  });

  it("shows validation errors when enrollment or teacher is missing", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <SessionModal
        teachers={teachers}
        subjects={[]}
        enrollments={enrollments}
        students={students}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اختيار الاشتراك مطلوب")).toBeInTheDocument();
    expect(screen.getByText("اختيار المدرس مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("guards double click on Save and turns saving off when onSave throws", async () => {
    let rejectSave!: (err: Error) => void;
    const onSave = vi.fn(() => new Promise<void>((_r, reject) => { rejectSave = reject; }));
    render(
      <SessionModal
        teachers={teachers}
        subjects={[]}
        enrollments={enrollments}
        students={students}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    const search = screen.getByLabelText(/الاشتراك \*/);
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "C100" } });
    fireEvent.click(await screen.findByText("طالب 1"));

    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    rejectSave(new Error("تعارض في الموعد"));
    expect(await screen.findByText("تعارض في الموعد")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled();
  });

  it("edits SCHEDULED session with read-only type & subscription and clears topic/notes to null", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const existing: Partial<EducationSession> = {
      id: "sess-1",
      enrollmentId: "enr-1",
      teacherId: "t1",
      sessionType: "PRIVATE",
      status: "SCHEDULED",
      scheduledAt: "2027-01-10T10:00:00.000Z",
      plannedDuration: 60,
      topic: "موضوع قديم",
      notes: "ملاحظة قديمة",
      student: { id: "st-1", firstName: "طالب 1" },
      subject: { id: "sub1", name: "رياضيات" },
    };

    render(
      <SessionModal
        session={existing}
        teachers={teachers}
        subjects={[]}
        enrollments={enrollments}
        students={students}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    expect(screen.getByText("حصة فردية")).toBeInTheDocument();
    expect(screen.queryByLabelText(/الاشتراك \*/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/المدرس \*/), { target: { value: "t2" } });
    fireEvent.change(screen.getByLabelText("الموضوع"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("ملاحظات"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const payload = onSave.mock.calls[0][0];
    expect(payload).toMatchObject({
      id: "sess-1",
      teacherId: "t2",
      plannedDuration: 60,
      topic: null,
      notes: null,
    });
    expect(payload).not.toHaveProperty("enrollmentId");
    expect(payload).not.toHaveProperty("sessionType");
  });

  it("renders non-SCHEDULED session as read-only plain text with only a Close button", () => {
    const confirmed: Partial<EducationSession> = {
      id: "sess-2",
      status: "CONFIRMED",
      sessionType: "PRIVATE",
      teacherId: "t1",
      scheduledAt: "2026-12-01T10:00:00.000Z",
      plannedDuration: 60,
      actualDuration: 45,
      topic: "حصة مكتملة",
      student: { id: "st-1", firstName: "طالب 1" },
      teacher: { id: "t1", name: "أ. منى" },
    };

    render(
      <SessionModal
        session={confirmed}
        teachers={teachers}
        subjects={[]}
        enrollments={enrollments}
        students={students}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );

    expect(screen.getByText("تفاصيل الحصة")).toBeInTheDocument();
    expect(screen.getByText("مؤكدة")).toBeInTheDocument();
    expect(screen.getByText("حصة مكتملة")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "حفظ" })).not.toBeInTheDocument();
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "إغلاق" })).toHaveLength(2);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
