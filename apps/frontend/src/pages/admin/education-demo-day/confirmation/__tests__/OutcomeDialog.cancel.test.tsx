import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  it("requires a reason when callCycle.requireCancelReason is true", async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    render(
      <CancelDialog
        lead={lead}
        open
        isEn={false}
        requireReason
        busy={false}
        onClose={jest.fn()}
        onSubmit={onSubmit}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "إلغاء الليد" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("سبب الإلغاء مطلوب");
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: "مش مهتم" }));
    fireEvent.click(screen.getByRole("button", { name: "إلغاء الليد" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("مش مهتم"));
  });

  it("allows cancelling without a reason when the cycle does not require one", async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    render(
      <CancelDialog
        lead={lead}
        open
        isEn={false}
        requireReason={false}
        busy={false}
        onClose={jest.fn()}
        onSubmit={onSubmit}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "إلغاء الليد" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(null));
  });
});
