// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CouponModal } from "../CouponModal";

afterEach(() => cleanup());

describe("CouponModal", () => {
  it("sends new coupon payload including limits, dates, and null when cleared", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CouponModal isEn={false} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/الكود \*/), { target: { value: "SUMMER20" } });
    fireEvent.click(screen.getByRole("button", { name: "مبلغ ثابت" }));
    fireEvent.change(screen.getByLabelText(/القيمة \*/), { target: { value: "150" } });

    fireEvent.click(screen.getByText("الحدود"));
    fireEvent.change(screen.getByLabelText("أقصى استخدام"), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText("لكل طالب"), { target: { value: "" } });

    fireEvent.click(screen.getByText("التواريخ"));
    fireEvent.change(screen.getByLabelText("صالح من"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("صالح حتى"), { target: { value: "2026-12-31" } });

    fireEvent.click(screen.getByRole("button", { name: "إضافة كود" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      code: "SUMMER20",
      type: "AMOUNT",
      value: 150,
      maxUses: 50,
      perStudentLimit: null,
      validFrom: "2026-12-01",
      validUntil: "2026-12-31",
    });
  });

  it("refuses missing code and percentage above 100", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CouponModal isEn={false} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.click(screen.getByRole("button", { name: "إضافة كود" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("كود الخصم مطلوب");
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/الكود \*/), { target: { value: "TOO_MUCH" } });
    fireEvent.change(screen.getByLabelText(/القيمة \*/), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: "إضافة كود" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("نسبة الخصم لا تتجاوز 100%");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("calls onSave once on two quick clicks and re-enables when resolved without closing", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((resolve) => { resolveSave = resolve; }));
    render(<CouponModal isEn={false} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/الكود \*/), { target: { value: "SAVE10" } });
    const btn = screen.getByRole("button", { name: "إضافة كود" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "إضافة كود" })).not.toBeDisabled());
  });

  it("closes on Escape and not on backdrop click", () => {
    const onClose = vi.fn();
    render(<CouponModal isEn={false} onClose={onClose} onSave={vi.fn()} />);

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
