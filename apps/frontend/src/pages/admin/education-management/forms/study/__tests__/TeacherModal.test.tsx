// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TeacherModal } from "../../../TeacherModal";
import type { EducationSubject, EducationTeacher } from "../../../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

const subjects: EducationSubject[] = [
  { id: "sub1", name: "رياضيات", isActive: true },
  { id: "sub2", name: "فيزياء", isActive: true },
];

describe("TeacherModal", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("sends expected payload for a new teacher with rates, password, and profile", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <TeacherModal
        subjects={subjects}
        enableSubjects
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/اسم المدرس \*/), { target: { value: "أ. سارة" } });
    fireEvent.change(screen.getByLabelText("الهاتف"), { target: { value: "01012345678" } });
    fireEvent.change(screen.getByLabelText("البريد الإلكتروني"), { target: { value: "sara@test.com" } });

    fireEvent.click(screen.getByText("سعر الساعة"));
    fireEvent.change(screen.getByLabelText("إضافة مادة"), { target: { value: "sub1" } });
    fireEvent.change(screen.getByLabelText("رياضيات"), { target: { value: "150" } });

    fireEvent.click(screen.getByText("دخول بوابة المدرس"));
    fireEvent.change(screen.getByLabelText("كلمة المرور"), { target: { value: "secret123" } });

    fireEvent.click(screen.getByText("نبذة"));
    fireEvent.change(screen.getByLabelText("النبذة"), { target: { value: "مدرسة خبرة" } });
    fireEvent.change(screen.getByLabelText("المؤهلات"), { target: { value: "بكالوريوس علوم" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: "أ. سارة",
      phone: "01012345678",
      email: "sara@test.com",
      password: "secret123",
      bio: "مدرسة خبرة",
      qualifications: "بكالوريوس علوم",
      subjectRates: [{ subjectId: "sub1", hourlyRate: 150 }],
    });
  });

  it("shows inline error when teacher name is missing", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<TeacherModal subjects={subjects} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اسم المدرس مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("guards double click on Save and re-enables after resolve", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => { resolveSave = r; }));
    render(<TeacherModal subjects={subjects} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/اسم المدرس \*/), { target: { value: "أ. طارق" } });
    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled());
  });

  it("edits teacher: keeps old password when empty, clears emptied fields, and deletes rates", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const existing: Partial<EducationTeacher> = {
      id: "t-1",
      name: "أ. منى",
      phone: "01112223334",
      email: "mona@test.com",
      bio: "نبذة قديمة",
      qualifications: "دكتوراه",
      subjectRates: [
        { id: "sr-1", subjectId: "sub1", hourlyRate: 200, subject: { id: "sub1", name: "رياضيات" } },
      ],
    };

    render(
      <TeacherModal
        teacher={existing}
        subjects={subjects}
        enableSubjects={false}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    expect(screen.getByLabelText("رياضيات")).toBeVisible();
    expect(screen.getByLabelText("النبذة")).toBeVisible();

    fireEvent.click(screen.getByText("دخول بوابة المدرس"));
    expect(
      screen.getByPlaceholderText("اتركها فارغة للإبقاء على كلمة المرور الحالية")
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("الهاتف"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("البريد الإلكتروني"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("النبذة"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("المؤهلات"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "حذف رياضيات" }));

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      id: "t-1",
      name: "أ. منى",
      phone: "",
      email: "",
      password: undefined,
      bio: "",
      qualifications: "",
      subjectRates: [],
    });
  });

  it("hides hourly rate section when enableSubjects is false and no saved rates", () => {
    render(<TeacherModal subjects={subjects} enableSubjects={false} onClose={vi.fn()} onSave={vi.fn()} />);
    expect(screen.queryByText("سعر الساعة")).not.toBeInTheDocument();
  });
});
