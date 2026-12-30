// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PackageModal } from "../../../PackageModal";
import type { EducationPackage, EducationSubject } from "../../../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

const subjects: EducationSubject[] = [
  { id: "sub1", name: "رياضيات", price: 500, isActive: true },
  { id: "sub2", name: "إنجليزي", price: 600, isActive: true },
  { id: "sub3", name: "قديم", price: 300, isActive: false },
];

describe("PackageModal", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("sends expected payload for a new package with level, schedule slot, and description", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <PackageModal
        subjects={subjects}
        enableSubjects
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/اسم الباقة/), { target: { value: "باقة التأسيس" } });
    fireEvent.click(screen.getByRole("button", { name: "حصة فردية" }));
    fireEvent.change(screen.getByLabelText(/المادة/), { target: { value: "sub1" } });
    fireEvent.change(screen.getByLabelText(/عدد الساعات/), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText(/الدقائق\/حصة/), { target: { value: "90" } });

    fireEvent.click(screen.getByText("المستوى والسن"));
    fireEvent.change(screen.getByLabelText("المستوى"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText(/المدة \(شهور\)/), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("السن من"), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText("السن إلى"), { target: { value: "12" } });

    fireEvent.click(screen.getByText("المواعيد"));
    fireEvent.click(screen.getByRole("button", { name: "إضافة موعد" }));
    fireEvent.change(screen.getByLabelText("اليوم 1"), { target: { value: "MONDAY" } });

    fireEvent.click(screen.getByText("الوصف", { selector: "span" }));
    fireEvent.change(screen.getByLabelText("الوصف"), { target: { value: "منهج شامل" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: "باقة التأسيس",
      packageType: "PRIVATE",
      subjectId: "sub1",
      price: 500,
      hoursCount: 12,
      sessionDuration: 90,
      levelNumber: 2,
      durationMonths: 3,
      ageFrom: 8,
      ageTo: 12,
      scheduleSlots: [{ dayOfWeek: "MONDAY", startTime: "17:00", endTime: "18:30" }],
      description: "منهج شامل",
    });
  });

  it("validates missing name, missing subject, zero hours, and age range", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <PackageModal
        subjects={subjects}
        enableSubjects
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اسم الباقة مطلوب")).toBeInTheDocument();
    expect(screen.getByText("اختيار المادة مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/اسم الباقة/), { target: { value: "باقة" } });
    fireEvent.change(screen.getByLabelText(/المادة/), { target: { value: "sub1" } });
    fireEvent.change(screen.getByLabelText(/عدد الساعات/), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("عدد الساعات يجب أن يكون أكبر من صفر")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/عدد الساعات/), { target: { value: "8" } });
    fireEvent.click(screen.getByText("المستوى والسن"));
    fireEvent.change(screen.getByLabelText("السن من"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("السن إلى"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("السن إلى يجب ألا يقل عن السن من")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("guards against double clicking Save and re-enables after resolve", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => { resolveSave = r; }));
    render(<PackageModal subjects={subjects} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/اسم الباقة/), { target: { value: "باقة سريعة" } });
    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled());
  });

  it("opens filled sections when editing and sends cleared fields as null/empty", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const existing: Partial<EducationPackage> = {
      id: "pkg-1",
      name: "باقة قائمة",
      packageType: "GROUP",
      subjectId: "sub1",
      hoursCount: 10,
      sessionDuration: 60,
      price: 800,
      levelNumber: 3,
      durationMonths: 2,
      ageFrom: 7,
      ageTo: 10,
      description: "وصف قديم",
      scheduleSlots: [{ dayOfWeek: "SATURDAY", startTime: "16:00", endTime: "17:00" }],
      isActive: true,
    };

    render(
      <PackageModal
        pkg={existing}
        subjects={subjects}
        enableSubjects
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    expect(screen.getByLabelText("المستوى")).toBeVisible();
    expect(screen.getByLabelText("الوصف")).toBeVisible();
    expect(screen.getByLabelText("اليوم 1")).toBeVisible();

    fireEvent.change(screen.getByLabelText("المستوى"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("السن من"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("الوصف"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "حذف الموعد" }));

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      id: "pkg-1",
      levelNumber: null,
      ageFrom: null,
      description: "",
      scheduleSlots: [],
    });
  });

  it("closes on Escape and not on backdrop click", () => {
    const onClose = vi.fn();
    render(<PackageModal subjects={subjects} onClose={onClose} onSave={vi.fn()} />);

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
