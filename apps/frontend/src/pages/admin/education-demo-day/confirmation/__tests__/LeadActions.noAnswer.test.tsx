import React from "react";
import { render, screen } from "@testing-library/react";
import { LeadActions } from "../LeadActions";
import type { QueueItem } from "../types";

jest.mock("../../../../../services/telephonyService", () => ({
  telephonyClientService: { initiateCall: jest.fn() },
}));

jest.mock("../../../../../components/ui/dropdown-menu", () => {
  const ReactLib = require("react");
  return {
    DropdownMenu: ({ children }: any) => ReactLib.createElement(ReactLib.Fragment, null, children),
    DropdownMenuTrigger: ({ children }: any) =>
      ReactLib.createElement(ReactLib.Fragment, null, children),
    DropdownMenuContent: () => null,
    DropdownMenuItem: ({ children }: any) => ReactLib.createElement("span", null, children),
    DropdownMenuSeparator: () => null,
  };
});

const now = Date.parse("2026-01-15T12:00:00.000Z");

const makeItem = (overrides: Partial<QueueItem> = {}): QueueItem => ({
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
  assignedToId: "emp_1",
  assignedToName: "هدى",
  leadAssignedAt: "2026-01-15T10:00:00.000Z",
  firstContactAt: null,
  callAttempts: 1,
  noAnswerCount: 1,
  lastCallResult: "unreached",
  lastCallAttemptAt: "2026-01-15T11:30:00.000Z",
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
  createdAt: "2026-01-15T09:00:00.000Z",
  ...overrides,
});

const actions = {
  onNoAnswer: jest.fn(),
  onConfirm: jest.fn(),
  onOpenCallback: jest.fn(),
  onOpenCancel: jest.fn(),
  onOpenHistory: jest.fn(),
  onPlaceEvent: jest.fn(),
  onWhatsApp: jest.fn(),
  onAssignOwner: jest.fn(),
  onCallStarted: jest.fn(),
};

describe("LeadActions no-answer button", () => {
  it("is disabled and shows the minutes left while the interval is still running", () => {
    render(
      <LeadActions
        item={makeItem({ nextAllowedNoAnswerAt: new Date(now + 12 * 60_000).toISOString() })}
        isEn={false}
        now={now}
        busy={false}
        actions={actions}
      />
    );

    const button = screen.getByRole("button", { name: /لم يرد/ });
    expect(button).toBeDisabled();
    expect(button.textContent).toContain("12");
  });

  it("says the limit is reached once max no-answer attempts are used", () => {
    render(
      <LeadActions
        item={makeItem({ maxNoAnswerReached: true, callAttempts: 3, noAnswerCount: 3 })}
        isEn={false}
        now={now}
        busy={false}
        actions={actions}
      />
    );

    const button = screen.getByRole("button", { name: "وصل للحد" });
    expect(button).toBeDisabled();
  });

  it("is enabled when there is no wait and the limit is not reached", () => {
    render(
      <LeadActions
        item={makeItem()}
        isEn={false}
        now={now}
        busy={false}
        actions={actions}
      />
    );

    const button = screen.getByRole("button", { name: "لم يرد" });
    expect(button).not.toBeDisabled();
  });
});
