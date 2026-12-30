// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CancelDialog } from "../CancelDialog";
import type { QueueItem } from "../types";

const lead: QueueItem = {
  kind: "DEMO_REQUEST",
  id: "req_1",
  studentName: "سارة أحمد",
  guardianName: null,
  phone: "01099887766",
  age: null,
  branchId: null,
  branchName: null,
  locationType: "ONLINE",
  sourceChannel: null,
  status: "NEW",
  assignedToId: null,
  assignedToName: null,
  leadAssignedAt: null,
  firstContactAt: null,
  callAttempts: 0,
  noAnswerCount: 0,
  lastCallResult: null,
  lastCallAttemptAt: null,
  nextCallbackAt: null,
  nextAllowedNoAnswerAt: null,
  maxNoAnswerReached: false,
  slaBreached: false,
  confirmedAt: null,
  demoDayId: null,
  demoDayTitle: null,
  demoDayAt: null,
  conversationId: null,
  customerId: null,
  createdAt: null,
};

describe("CancelDialog", () => {
  afterEach(() => {
    cleanup();
  });

  it("requires a reason when callCycle.requireCancelReason is true", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <CancelDialog
        lead={lead}
        open
        isEn={false}
        requireReason
        busy={false}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "إلغاء الحجز" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("سبب الإلغاء مطلوب");
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: "مش مهتم" }));
    fireEvent.click(screen.getByRole("button", { name: "إلغاء الحجز" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("مش مهتم"));
  });

  it("allows cancelling without a reason when the cycle does not require one", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <CancelDialog
        lead={lead}
        open
        isEn={false}
        requireReason={false}
        busy={false}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "إلغاء الحجز" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(null));
  });

  it("requires custom text when 'other' is chosen, blocks double submit, and recovers", async () => {
    let resolveSubmit!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => { resolveSubmit = resolve; }));
    const onClose = vi.fn();
    render(
      <CancelDialog
        lead={lead}
        open
        isEn={false}
        requireReason
        busy={false}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "سبب تاني" }));
    fireEvent.click(screen.getByRole("button", { name: "إلغاء الحجز" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("اكتب سبب الإلغاء");
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/تفاصيل سبب الإلغاء/), { target: { value: "سافر" } });
    const submitBtn = screen.getByRole("button", { name: "إلغاء الحجز" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith("سافر");
    expect(submitBtn).toBeDisabled();

    resolveSubmit();
    await waitFor(() => expect(screen.getByRole("button", { name: "إلغاء الحجز" })).not.toBeDisabled());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on Escape and ignores backdrop clicks", () => {
    const onClose = vi.fn();
    render(
      <CancelDialog
        lead={lead}
        open
        isEn={false}
        requireReason={false}
        busy={false}
        onClose={onClose}
        onSubmit={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
