// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EnrollmentInstallmentsModal } from "../../../enrollments/EnrollmentInstallmentsModal";
import type { EducationEnrollment } from "../../../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "ar" },
  }),
}));

const sampleEnrollment: EducationEnrollment = {
  id: "enr-1",
  studentId: "s1",
  packageId: "p1",
  teacherId: null,
  totalHours: 12,
  remainingHours: 12,
  amountPaid: 500,
  finalAmount: 1500,
  paymentStatus: "PARTIALLY_PAID",
  paymentMethod: "INSTALLMENTS",
  installmentCount: 3,
  enrollmentDate: "2026-12-01",
  isActive: true,
  student: { id: "s1", firstName: "آدم", lastName: "كريم" },
  package: { id: "p1", name: "باقة 12 ساعة" },
  installments: [
    { installmentNumber: 1, amount: 500, dueDate: "2026-12-01", status: "PAID", paidAt: "2026-12-01T10:00:00.000Z" },
    { installmentNumber: 2, amount: 500, dueAmount: 300, dueDate: "2027-01-01", status: "PENDING" },
    { installmentNumber: 3, amount: 500, dueDate: "2027-02-01", status: "PENDING" },
  ],
};

afterEach(() => cleanup());

describe("EnrollmentInstallmentsModal", () => {
  it("shows summary and partial installment dueAmount alongside full amount", () => {
    render(
      <EnrollmentInstallmentsModal
        enrollment={sampleEnrollment}
        payingInstallment={false}
        onClose={vi.fn()}
        onPayInstallment={vi.fn()}
      />
    );

    expect(screen.getByText("1,500")).toBeInTheDocument();
    expect(screen.getByText("300")).toBeInTheDocument();
    expect(screen.getAllByText("2026-12-01")).toHaveLength(2);
  });

  it("requires in-place confirm, calls onPayInstallment once on double click, and disables all buttons while collecting", async () => {
    let resolvePay!: () => void;
    const onPayInstallment = vi.fn(() => new Promise<void>((resolve) => { resolvePay = resolve; }));

    render(
      <EnrollmentInstallmentsModal
        enrollment={sampleEnrollment}
        payingInstallment={false}
        onClose={vi.fn()}
        onPayInstallment={onPayInstallment}
      />
    );

    const collectBtns = screen.getAllByRole("button", { name: "تحصيل" });
    fireEvent.click(collectBtns[0]);
    expect(onPayInstallment).not.toHaveBeenCalled();

    const confirmBtn = screen.getByRole("button", { name: /تأكيد تحصيل 300 ج\.م/ });
    const otherCollectBtn = screen.getByRole("button", { name: "تحصيل" });

    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(onPayInstallment).toHaveBeenCalledTimes(1);
    expect(onPayInstallment).toHaveBeenCalledWith("enr-1", 2);
    expect(confirmBtn).toBeDisabled();
    expect(otherCollectBtn).toBeDisabled();

    resolvePay();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "تحصيل" })[0]).not.toBeDisabled());
  });
});
