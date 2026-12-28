import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ConfirmationView from "../ConfirmationView";
import { telephonyClientService } from "../../../../../services/telephonyService";
import { fetchConfirmationQueue } from "../api";

jest.mock("../api", () => ({
  fetchConfirmationQueue: jest.fn(),
  fetchConfirmationWorkload: jest.fn(),
  fetchConfirmationStats: jest.fn(),
  fetchLeadHistory: jest.fn(),
  logLeadCall: jest.fn(),
  confirmLeadApi: jest.fn(),
  cancelLeadApi: jest.fn(),
  runLeadDistributionApi: jest.fn(),
  bulkAssignLeadsApi: jest.fn(),
  rebalanceLeadsApi: jest.fn(),
  assignLeadOwnerApi: jest.fn(),
  assignRequestsToEventApi: jest.fn(),
}));

jest.mock("../../api", () => ({
  fetchEducationLookup: jest.fn().mockResolvedValue({ branches: [] }),
  fetchDemoDays: jest.fn().mockResolvedValue([]),
}));

jest.mock("../../../../../hooks/useSocket", () => {
  const handlers = new Map<string, Set<(...args: any[]) => void>>();
  const socket = {
    on: jest.fn((event: string, callback: (...args: any[]) => void) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(callback);
    }),
    off: jest.fn((event: string, callback: (...args: any[]) => void) => {
      handlers.get(event)?.delete(callback);
    }),
    emit: jest.fn(),
  };
  (globalThis as any).__confirmationSocket = {
    emit: (event: string, payload: any) => {
      for (const callback of handlers.get(event) || []) callback(payload);
    },
    clear: () => handlers.clear(),
  };
  return { __esModule: true, default: () => ({ socket, isConnected: true }) };
});

jest.mock("../../../../../services/telephonyService", () => ({
  telephonyClientService: { initiateCall: jest.fn() },
}));

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

jest.mock("../../../../../components/ui/select", () => {
  const ReactLib = require("react");
  const Box = ({ children }: { children?: React.ReactNode }) =>
    ReactLib.createElement("div", null, children);
  return {
    Select: Box,
    SelectTrigger: ({ children, ...props }: any) =>
      ReactLib.createElement("button", { type: "button", ...props }, children),
    SelectValue: ({ placeholder }: any) =>
      ReactLib.createElement("span", null, placeholder || ""),
    SelectContent: Box,
    SelectItem: ({ children }: any) => ReactLib.createElement("span", null, children),
  };
});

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

const item = {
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
  createdAt: "2026-01-15T09:00:00.000Z",
};

const response = {
  items: [item],
  total: 1,
  page: 1,
  limit: 25,
  counts: { ALL: 1, UNASSIGNED: 0, NEW: 1, CALLBACK_DUE: 0, SLA_BREACHED: 0, NO_ANSWER: 0, CONFIRMED: 0 },
  callCycle: { maxCallsNoAnswer: 3, intervalMinutes: 30, requireCancelReason: false },
  isSupervisor: false,
};

describe("Outcome dialog session matching", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (globalThis as any).__confirmationSocket?.clear();
    (fetchConfirmationQueue as jest.Mock).mockResolvedValue(response);
    (telephonyClientService.initiateCall as jest.Mock).mockResolvedValue({ sessionId: "sess-1" });
  });

  it("opens the outcome dialog only for the active call session", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/education/demo-day?tab=confirmation"]}>
        <ConfirmationView isEn={false} />
      </MemoryRouter>
    );

    expect((await screen.findAllByText("سارة أحمد", { exact: false })).length).toBeGreaterThan(0);
    const callButtons = screen.getAllByRole("button", { name: /اتصال/ });
    expect(callButtons.length).toBeGreaterThan(0);
    fireEvent.click(callButtons[0]!);

    await waitFor(() =>
      expect(telephonyClientService.initiateCall).toHaveBeenCalledWith("DEMO_REQ:req_1")
    );
    await act(async () => {
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.queryByText("نتيجة المكالمة")).toBeNull());

    const socket = (globalThis as any).__confirmationSocket;
    await act(async () => {
      socket.emit("telephony:call_ended", { sessionId: "sess-other", orderId: "DEMO_REQ:req_1" });
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      socket.emit("telephony:call_ended", { sessionId: "sess-1", orderId: "DEMO_REQ:req_1" });
    });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("نتيجة المكالمة")).toBeTruthy();
    for (const label of ["تأكيد", "لم يرد", "مشغول", "معاودة اتصال", "رقم غلط", "إلغاء"]) {
      expect(within(dialog).getByRole("button", { name: label })).toBeTruthy();
    }
  });
});
