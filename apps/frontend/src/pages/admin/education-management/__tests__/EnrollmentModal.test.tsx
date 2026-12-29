// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EnrollmentModal } from "../EnrollmentModal";
import type {
  EducationCustomDiscount,
  EducationEnrollment,
  EducationPackage,
  EducationStudent,
  EducationTeacher,
} from "../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

const students: EducationStudent[] = [
  { id: "st1", customerId: "c1", code: "S101", firstName: "آدم", lastName: "كريم", phone: "01010101010", isActive: true },
  { id: "st2", customerId: "c2", code: "S102", firstName: "جنى", lastName: "سامي", phone: "01120202020", isActive: true },
  { id: "st3", customerId: "c3", code: "S103", firstName: "غير نشط", isActive: false },
];

const packages: EducationPackage[] = [
  { id: "pkg1", name: "الباقة الأساسية", hoursCount: 12, sessionDuration: 60, price: 1000, packageType: "PRIVATE", isActive: true },
];

const teachers: EducationTeacher[] = [
  { id: "t1", name: "أ. منى", isActive: true },
  { id: "t2", name: "أ. رامي", isActive: true },
];

const discounts: EducationCustomDiscount[] = [
  { id: "d10", nameAr: "خصم 10%", type: "PERCENTAGE", value: 10, code: "OFF10", isActive: true },
];

async function pickStudentAndPackage() {
  const search = screen.getByLabelText(/الطالب \*/);
  fireEvent.focus(search);
  fireEvent.click(await screen.findByText("آدم كريم"));
  fireEvent.change(screen.getByLabelText(/الباقة \*/), { target: { value: "pkg1" } });
}

describe("EnrollmentModal", () => {
  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: [] }),
    } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("sends new subscription payload with discount and COMPLETED status when paid in full", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EnrollmentModal
        students={students}
        packages={packages}
        teachers={teachers}
        subjects={[]}
        customDiscounts={discounts}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    await pickStudentAndPackage();
    fireEvent.click(screen.getByText("خصم"));
    fireEvent.change(screen.getByLabelText("نوع الخصم"), { target: { value: "d10" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      studentId: "st1",
      packageId: "pkg1",
      discountType: "d10",
      discountAmount: 100,
      finalAmount: 900,
      amountPaid: 900,
      paymentMethod: "CASH",
      paymentStatus: "COMPLETED",
    });
  });

  it("sends installments payload with PARTIALLY_PAID and PENDING computed properly", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EnrollmentModal
        students={students}
        packages={packages}
        teachers={teachers}
        subjects={[]}
        customDiscounts={discounts}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    await pickStudentAndPackage();
    fireEvent.click(screen.getByRole("button", { name: "أقساط" }));
    fireEvent.change(screen.getByLabelText("عدد الأقساط"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const firstPayload = onSave.mock.calls[0][0];
    expect(firstPayload.paymentMethod).toBe("INSTALLMENTS");
    expect(firstPayload.installmentCount).toBe(4);
    expect(firstPayload.installments).toHaveLength(4);
    expect(firstPayload.amountPaid).toBe(250);
    expect(firstPayload.paymentStatus).toBe("PARTIALLY_PAID");

    fireEvent.change(screen.getByLabelText(/المبلغ المدفوع الآن/), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][0].paymentStatus).toBe("PENDING");
  });

  it("calls onSave only once on two quick Save clicks and re-enables after resolve", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(
      () => new Promise<void>((resolve) => { resolveSave = resolve; })
    );
    render(
      <EnrollmentModal
        students={students}
        packages={packages}
        teachers={teachers}
        subjects={[]}
        customDiscounts={discounts}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    await pickStudentAndPackage();
    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled());
  });

  it("sends only { id, teacherId, expiresAt, notes } when editing an enrollment", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const existing: Partial<EducationEnrollment> = {
      id: "enr-1",
      studentId: "st1",
      packageId: "pkg1",
      teacherId: "t1",
      amountPaid: 500,
      finalAmount: 1000,
      expiresAt: "2027-01-15T00:00:00.000Z",
      notes: "قديم",
      student: { id: "st1", firstName: "آدم", lastName: "كريم" },
      package: { id: "pkg1", name: "الباقة الأساسية", price: 1000 },
    };

    render(
      <EnrollmentModal
        enrollment={existing}
        students={students}
        packages={packages}
        teachers={teachers}
        subjects={[]}
        customDiscounts={discounts}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    expect(screen.getByText("آدم كريم")).toBeInTheDocument();
    expect(screen.getByText("الباقة الأساسية")).toBeInTheDocument();
    expect(screen.getByText(/500 \/ 1,000/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("المدرس"), { target: { value: "t2" } });
    fireEvent.change(screen.getByLabelText(/ملاحظات/), { target: { value: "محدث" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual({
      id: "enr-1",
      teacherId: "t2",
      expiresAt: "2027-01-15T00:00:00.000Z",
      notes: "محدث",
    });
  });

  it("keeps quick new student form open when onAddNewStudent returns null and selects when created", async () => {
    const onAddNewStudent = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "st-new", customerId: "c-new", firstName: "ليلى", lastName: "نور", isActive: true });

    render(
      <EnrollmentModal
        students={students}
        packages={packages}
        teachers={teachers}
        subjects={[]}
        customDiscounts={discounts}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onAddNewStudent={onAddNewStudent}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "طالب جديد" }));
    fireEvent.change(screen.getByLabelText(/الاسم الأول \*/), { target: { value: "ليلى" } });
    fireEvent.change(screen.getByLabelText("الاسم الأخير"), { target: { value: "نور" } });
    fireEvent.change(screen.getByLabelText(/اسم ولي الأمر \*/), { target: { value: "نور الدين" } });
    fireEvent.change(screen.getByLabelText(/هاتف ولي الأمر \*/), { target: { value: "01512345678" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ واختيار" }));
    await waitFor(() => expect(onAddNewStudent).toHaveBeenCalledTimes(1));
    expect(onAddNewStudent.mock.calls[0][0]).toEqual({
      firstName: "ليلى",
      lastName: "نور",
      guardianName: "نور الدين",
      guardianPhone: "01512345678",
    });
    expect(screen.getByLabelText(/الاسم الأول \*/)).toHaveValue("ليلى");

    fireEvent.click(screen.getByRole("button", { name: "حفظ واختيار" }));
    expect(await screen.findByText("ليلى نور")).toBeInTheDocument();
  });
});
