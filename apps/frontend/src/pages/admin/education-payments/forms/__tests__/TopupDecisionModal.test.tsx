// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TopupDecisionModal } from "../TopupDecisionModal";

afterEach(() => cleanup());

describe("TopupDecisionModal", () => {
  it("renders release mode without reason field and guards double clicks", async () => {
    let resolveConfirm!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => { resolveConfirm = resolve; }));

    render(
      <TopupDecisionModal
        kind="release"
        amount={500}
        parentName="أحمد علي"
        isEn={false}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText(/سيُضاف/)).toHaveTextContent("500");
    expect(screen.queryByLabelText("سبب الرفض")).not.toBeInTheDocument();

    const btn = screen.getByRole("button", { name: "اعتماد الشحن" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(undefined);
    expect(btn).toBeDisabled();

    resolveConfirm();
    await waitFor(() => expect(screen.getByRole("button", { name: "اعتماد الشحن" })).not.toBeDisabled());
  });

  it("renders reject mode with reason field and action-named confirm button", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <TopupDecisionModal
        kind="reject"
        amount={300}
        parentName="منى حسن"
        isEn={false}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText(/سيُرفض طلب شحن/)).toHaveTextContent("300");
    fireEvent.change(screen.getByLabelText("سبب الرفض"), { target: { value: "إيصال غير واضح" } });
    fireEvent.click(screen.getByRole("button", { name: "رفض الطلب" }));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith("إيصال غير واضح"));
  });

  it("closes on Escape and not on backdrop click", () => {
    const onClose = vi.fn();
    render(
      <TopupDecisionModal
        kind="release"
        amount={500}
        parentName="أحمد علي"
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
