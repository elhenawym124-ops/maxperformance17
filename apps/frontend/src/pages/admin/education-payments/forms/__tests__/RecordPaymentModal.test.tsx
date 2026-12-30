// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockApi = vi.hoisted(() => ({
  fetchDues: vi.fn(),
  recordPayment: vi.fn(),
  validateCoupon: vi.fn(),
}));

vi.mock("../../api", () => mockApi);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

import RecordPaymentModal from "../../RecordPaymentModal";

const manyDues = {
  enrollments: Array.from({ length: 10 }, (_, idx) => ({
    kind: "ENROLLMENT",
    enrollmentId: `e${idx + 1}`,
    studentId: `s${idx + 1}`,
    studentName: `طالب ${idx + 1}`,
    packageId: `p${idx + 1}`,
    packageName: `باقة ${idx + 1}`,
    total: 1000,
    paid: 200,
    remaining: 800 - idx * 50,
    overdueCount: 0,
    overdueAmount: 0,
  })),
  groupRenewals: [],
  totals: {
    enrollmentsRemaining: 5750,
    enrollmentsCount: 10,
    groupRenewalsRemaining: 0,
    groupRenewalsCount: 0,
  },
};

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
  mockApi.fetchDues.mockResolvedValue(manyDues);
  mockApi.recordPayment.mockResolvedValue({ paymentNumber: "EDU-PAY-202612-0001" });
  mockApi.validateCoupon.mockResolvedValue({
    code: "EID25",
    type: "AMOUNT",
    discountAmount: 100,
    finalAmount: 700,
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("RecordPaymentModal", () => {
  it("starts with nothing selected, caps search results at 8, and sends expected payload", async () => {
    const onSaved = vi.fn();
    render(<RecordPaymentModal onClose={vi.fn()} onSaved={onSaved} />);

    await waitFor(() => expect(mockApi.fetchDues).toHaveBeenCalledTimes(1));
    const search = screen.getByLabelText(/المستحق \*/);
    expect(search).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "تغيير" })).not.toBeInTheDocument();

    fireEvent.focus(search);
    const items = await screen.findAllByRole("button", { name: /طالب \d+ - باقة \d+/ });
    expect(items).toHaveLength(8);

    fireEvent.change(search, { target: { value: "طالب 10" } });
    fireEvent.click(await screen.findByRole("button", { name: /طالب 10 - باقة 10/ }));

    expect(screen.getByRole("button", { name: "تغيير" })).toBeInTheDocument();
    expect(screen.getByText(/المتبقي بعد الدفع:/)).toBeInTheDocument();
    const amountInput = screen.getByLabelText(/المبلغ \(ج\.م\) \*/) as HTMLInputElement;
    expect(amountInput.value).toBe("350");

    fireEvent.change(amountInput, { target: { value: "200" } });
    fireEvent.change(screen.getByLabelText("طريقة الدفع"), { target: { value: "INSTAPAY" } });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد التحصيل" }));

    await waitFor(() => expect(mockApi.recordPayment).toHaveBeenCalledTimes(1));
    expect(mockApi.recordPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        enrollmentId: "e10",
        amount: 200,
        method: "INSTAPAY",
      })
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "تأكيد التحصيل" })).toBeDisabled();
  });

  it("clears a validated coupon when amount or due target changes", async () => {
    render(<RecordPaymentModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(mockApi.fetchDues).toHaveBeenCalledTimes(1));

    const search = screen.getByLabelText(/المستحق \*/);
    fireEvent.focus(search);
    fireEvent.click(await screen.findByRole("button", { name: /طالب 1 - باقة 1/ }));

    fireEvent.click(screen.getByText("كود الخصم"));
    fireEvent.change(screen.getByLabelText("الكود"), { target: { value: "eid25" } });
    fireEvent.click(screen.getByRole("button", { name: "تطبيق" }));

    expect(await screen.findByText(/خصم/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/المبلغ \(ج\.م\) \*/), { target: { value: "500" } });
    expect(screen.queryByText(/خصم 100/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "تطبيق" }));
    expect(await screen.findByText(/خصم/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "تغيير" }));
    expect(screen.queryByText(/خصم 100/)).not.toBeInTheDocument();
  });

  it("shows inline errors for missing target and invalid or overpayment amounts", async () => {
    render(<RecordPaymentModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(mockApi.fetchDues).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "تأكيد التحصيل" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("اختر المستحق أولاً");
    expect(mockApi.recordPayment).not.toHaveBeenCalled();

    const search = screen.getByLabelText(/المستحق \*/);
    fireEvent.focus(search);
    fireEvent.click(await screen.findByRole("button", { name: /طالب 1 - باقة 1/ }));

    fireEvent.change(screen.getByLabelText(/المبلغ \(ج\.م\) \*/), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد التحصيل" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("المبلغ أكبر من المتبقي");
    expect(mockApi.recordPayment).not.toHaveBeenCalled();
  });

  it("calls recordPayment once on two quick clicks and re-enables after error", async () => {
    let rejectSave!: (err: Error) => void;
    mockApi.recordPayment.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectSave = reject; })
    );

    render(
      <RecordPaymentModal
        preset={{ enrollmentId: "e1", studentName: "أحمد", label: "أحمد - باقة 1", remaining: 400 }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );

    const btn = screen.getByRole("button", { name: "تأكيد التحصيل" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(mockApi.recordPayment).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();

    rejectSave(new Error("فشل مؤقت"));
    expect(await screen.findByRole("alert")).toHaveTextContent("فشل مؤقت");
    expect(screen.getByRole("button", { name: "تأكيد التحصيل" })).not.toBeDisabled();
  });

  it("closes on Escape and not on backdrop click", () => {
    const onClose = vi.fn();
    render(
      <RecordPaymentModal
        preset={{ enrollmentId: "e1", label: "أحمد - باقة 1", remaining: 400 }}
        onClose={onClose}
        onSaved={vi.fn()}
      />
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
