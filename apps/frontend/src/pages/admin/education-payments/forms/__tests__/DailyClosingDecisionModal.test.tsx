// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DailyClosingDecisionModal } from "../DailyClosingDecisionModal";

afterEach(() => cleanup());

describe("DailyClosingDecisionModal", () => {
  it("renders close summary with amount and calls onConfirm with notes once on double click", async () => {
    let resolveConfirm!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => { resolveConfirm = resolve; }));

    render(
      <DailyClosingDecisionModal
        mode="close"
        date="2026-12-30"
        netAmount={1500}
        isEn={false}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText(/سيُغلق يوم/)).toHaveTextContent("1,500");
    fireEvent.change(screen.getByLabelText("ملاحظات"), { target: { value: "إغلاق المساء" } });

    const btn = screen.getByRole("button", { name: "إغلاق اليوم" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith("إغلاق المساء");
    expect(btn).toBeDisabled();

    resolveConfirm();
    await waitFor(() => expect(screen.getByRole("button", { name: "إغلاق اليوم" })).not.toBeDisabled());
  });

  it("renders reopen mode with action-named button and reason field", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <DailyClosingDecisionModal
        mode="reopen"
        date="2026-12-29"
        netAmount={800}
        isEn={false}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText(/سيُعاد فتح يوم/)).toHaveTextContent("800");
    fireEvent.change(screen.getByLabelText("سبب إعادة الفتح"), { target: { value: "تصحيح إيصال" } });
    fireEvent.click(screen.getByRole("button", { name: "إعادة فتح اليوم" }));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith("تصحيح إيصال"));
  });

  it("closes on Escape and not on backdrop click", () => {
    const onClose = vi.fn();
    render(
      <DailyClosingDecisionModal
        mode="close"
        date="2026-12-30"
        netAmount={0}
        isEn={false}
        onClose={onClose}
        onConfirm={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
