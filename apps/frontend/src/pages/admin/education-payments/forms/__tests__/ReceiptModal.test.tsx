// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockApi = vi.hoisted(() => ({
  fetchReceipt: vi.fn(),
}));

vi.mock("../../api", () => mockApi);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "ar" },
  }),
}));

import ReceiptModal from "../../ReceiptModal";

beforeEach(() => {
  mockApi.fetchReceipt.mockReset();
  mockApi.fetchReceipt.mockResolvedValue({
    payment: {
      id: "pay-1",
      paymentNumber: "EDU-PAY-202612-0001",
      receiptNumber: "RCP-202612-0001",
      amount: 450,
      method: "CASH",
      status: "COMPLETED",
      paidAt: "2026-12-30T10:00:00.000Z",
      studentName: "سارة محمد",
      cashierName: "كاشير",
    },
    company: { name: "مركز ماكس", phone: "01001234567" },
    student: { id: "s1", code: "S-1", firstName: "سارة", lastName: "محمد" },
    package: { name: "باقة 10 ساعات", hoursCount: 10 },
  });
  window.print = vi.fn();
});

afterEach(() => cleanup());

describe("ReceiptModal", () => {
  it("loads receipt inside FormSheet dialog and triggers print", async () => {
    render(<ReceiptModal paymentId="pay-1" onClose={vi.fn()} />);

    expect(screen.getByRole("dialog", { name: "إيصال دفع" })).toBeInTheDocument();
    await waitFor(() => expect(mockApi.fetchReceipt).toHaveBeenCalledWith("pay-1"));
    expect(await screen.findByText("مركز ماكس")).toBeInTheDocument();
    expect(screen.getByText("RCP-202612-0001")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "طباعة" }));
    expect(window.print).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape and not on backdrop click", async () => {
    const onClose = vi.fn();
    render(<ReceiptModal paymentId="pay-1" onClose={onClose} />);
    await screen.findByText("مركز ماكس");

    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
