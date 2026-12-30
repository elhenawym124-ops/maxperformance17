// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RenewEnrollmentModal } from "../enrollments/RenewEnrollmentModal";
import { EnrollmentsMobileCards } from "../enrollments/EnrollmentsMobileCards";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: any) => (typeof fallback === "string" ? fallback : fallback?.defaultValue),
    i18n: { language: "ar" },
  }),
}));

afterEach(cleanup);

const enrollment: any = {
  id: "e1",
  isActive: true,
  finalAmount: 2000,
  amountPaid: 1500,
  paymentStatus: "PARTIALLY_PAID",
  installments: [{ installmentNumber: 1, amount: 500, status: "PENDING" }],
  student: { firstName: "ليلى", lastName: "" },
  package: { name: "باقة" },
};

const renew = (target: any) =>
  render(
    <RenewEnrollmentModal
      renewTarget={target}
      renewMonths={1}
      setRenewMonths={vi.fn()}
      renewAmount={2000}
      setRenewAmount={vi.fn()}
      renewMethod="CASH"
      setRenewMethod={vi.fn()}
      renewSaving={false}
      renewPreviewDate="2027-04-30"
      onClose={vi.fn()}
      onConfirm={vi.fn()}
    />
  );

describe("renewing with money still owed", () => {
  it("says what is added to the new term", () => {
    renew(enrollment);
    expect(screen.getByRole("status").textContent).toMatch(/500.*هيتضافوا على الفترة الجديدة/);
  });

  it("says nothing when the term is paid", () => {
    renew({ ...enrollment, amountPaid: 2000 });
    expect(screen.queryByRole("status")).toBeNull();
  });
});

it("opens the installments from the phone card", () => {
  const onOpenInstallments = vi.fn();
  render(
    <EnrollmentsMobileCards
      visibleEnrollments={[enrollment]}
      emptyMessage=""
      enableSubjects={false}
      onOpenRenew={vi.fn()}
      onEdit={vi.fn()}
      onOpenInstallments={onOpenInstallments}
      onSaveEnrollment={vi.fn()}
      onDeleteEnrollment={vi.fn()}
    />
  );
  screen.getByRole("button", { name: "الأقساط" }).click();
  expect(onOpenInstallments).toHaveBeenCalledWith(enrollment);
});
