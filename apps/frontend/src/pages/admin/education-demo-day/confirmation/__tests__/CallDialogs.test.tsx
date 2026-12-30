// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CallbackDialog } from "../CallbackDialog";
import { OutcomeDialog } from "../OutcomeDialog";
import { PlaceInEventDialog } from "../PlaceInEventDialog";
import { fetchDemoDays } from "../../api";
import { assignRequestsToEventApi } from "../api";
import type { QueueItem } from "../types";

vi.mock("../../api", () => ({
  fetchDemoDays: vi.fn(),
}));

vi.mock("../api", () => ({
  assignRequestsToEventApi: vi.fn(),
}));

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

describe("CallbackDialog", () => {
  afterEach(() => cleanup());

  it("validates required time, sends null note when empty, and guards double submit", async () => {
    let resolveSubmit!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => { resolveSubmit = resolve; }));
    render(
      <CallbackDialog lead={lead} open isEn={false} busy={false} onClose={vi.fn()} onSubmit={onSubmit} />,
    );

    const timeInput = screen.getByLabelText(/بتوقيت القاهرة/);
    fireEvent.change(timeInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ المعاودة" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("اختر موعد المعاودة");
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(timeInput, { target: { value: "2030-06-15T15:00" } });
    const saveBtn = screen.getByRole("button", { name: "حفظ المعاودة" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].notes).toBeNull();
    expect(saveBtn).toBeDisabled();

    resolveSubmit();
    await waitFor(() => expect(screen.getByRole("button", { name: "حفظ المعاودة" })).not.toBeDisabled());
  });

  it("ignores backdrop clicks and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <CallbackDialog lead={lead} open isEn={false} busy={false} onClose={onClose} onSubmit={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("OutcomeDialog", () => {
  afterEach(() => cleanup());

  it("records an outcome with one press, once", async () => {
    let resolveSubmit!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => { resolveSubmit = resolve; }));
    render(
      <OutcomeDialog
        lead={lead}
        sessionId="s1"
        open
        isEn={false}
        busy={false}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    const confirm = screen.getByRole("button", { name: "تأكيد" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ type: "confirm" });

    resolveSubmit();
    await waitFor(() => expect(confirm).not.toBeDisabled());
  });

  it("validates callback time when callback outcome is chosen", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <OutcomeDialog
        lead={lead}
        sessionId="s1"
        open
        isEn={false}
        busy={false}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "معاودة اتصال" }));
    const timeInput = screen.getByLabelText(/بتوقيت القاهرة/);
    fireEvent.change(timeInput, { target: { value: "2020-01-01T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ المعاودة" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("المستقبل");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("PlaceInEventDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchDemoDays).mockResolvedValue([
      {
        id: "ev-1",
        companyId: "c1",
        title: "ديمو الجمعة",
        scheduledAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        durationMinutes: 60,
        locationType: "ONLINE",
        capacity: 20,
        totalAttendees: 5,
        status: "SCHEDULED",
      },
    ]);
    vi.mocked(assignRequestsToEventApi).mockResolvedValue({
      demoDayId: "ev-1",
      assignedCount: 1,
      skippedCount: 0,
      skipped: [],
    });
  });

  afterEach(() => cleanup());

  it("requires picking an event, guards double submit, and shows result", async () => {
    const onDone = vi.fn();
    render(
      <PlaceInEventDialog
        open
        leads={[{ kind: "DEMO_REQUEST", id: "req_1", studentName: "سارة" }]}
        isEn={false}
        onClose={vi.fn()}
        onDone={onDone}
      />,
    );

    const radio = await screen.findByRole("radio", { name: /ديمو الجمعة/ });
    fireEvent.click(screen.getByRole("button", { name: "تسكين" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("اختر فعالية");
    expect(assignRequestsToEventApi).not.toHaveBeenCalled();

    fireEvent.click(radio);
    const placeBtn = screen.getByRole("button", { name: "تسكين" });
    fireEvent.click(placeBtn);
    fireEvent.click(placeBtn);

    await waitFor(() => expect(assignRequestsToEventApi).toHaveBeenCalledTimes(1));
    expect(assignRequestsToEventApi).toHaveBeenCalledWith("ev-1", ["req_1"]);
    expect(await screen.findByText(/تم التسكين/)).toBeInTheDocument();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
