// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RenewEnrollmentModal } from "../../../enrollments/RenewEnrollmentModal";
import type { EducationEnrollment } from "../../../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "ar" },
  }),
}));

const target: EducationEnrollment = {
  id: "enr-1",
  studentId: "s1",
  packageId: "p1",
  teacherId: null,
  totalHours: 12,
  remainingHours: 2,
  amountPaid: 1000,
  finalAmount: 1000,
  paymentStatus: "COMPLETED",
  enrollmentDate: "2026-09-01",
  isActive: true,
  student: { id: "s1", firstName: "سارة", lastName: "حسن" },
  package: { id: "p1", name: "الباقة الشهرية", price: 1000 },
};

afterEach(() => cleanup());

describe("RenewEnrollmentModal", () => {
  it("renders student/package text, method segment, covered-until date, and guards double clicks", async () => {
    let resolveConfirm!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => { resolveConfirm = resolve; }));
    const setRenewMethod = vi.fn();

    render(
      <RenewEnrollmentModal
        renewTarget={target}
        renewMonths={3}
        setRenewMonths={vi.fn()}
        renewAmount={1000}
        setRenewAmount={vi.fn()}
        renewMethod="CASH"
        setRenewMethod={setRenewMethod}
        renewSaving={false}
        renewPreviewDate="2027-03-30"
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText("سارة حسن")).toBeInTheDocument();
    expect(screen.getByText("الباقة الشهرية")).toBeInTheDocument();
    expect(screen.getByText("2027-03-30")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "بطاقة" }));
    expect(setRenewMethod).toHaveBeenCalledWith("CARD");

    const confirmBtn = screen.getByRole("button", { name: "تأكيد التجديد" });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(confirmBtn).toBeDisabled();

    resolveConfirm();
    await waitFor(() => expect(screen.getByRole("button", { name: "تأكيد التجديد" })).not.toBeDisabled());
  });

  it("shows inline error when amount is cleared or negative", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <RenewEnrollmentModal
        renewTarget={target}
        renewMonths={3}
        setRenewMonths={vi.fn()}
        renewAmount={1000}
        setRenewAmount={vi.fn()}
        renewMethod="CASH"
        setRenewMethod={vi.fn()}
        renewSaving={false}
        renewPreviewDate="2027-03-30"
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />
    );

    const amountInput = screen.getByLabelText(/المبلغ \(ج\.م\) \*/);
    fireEvent.change(amountInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد التجديد" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("أدخل مبلغاً صحيحاً");
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(amountInput, { target: { value: "-50" } });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد التجديد" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("أدخل مبلغاً صحيحاً");
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
