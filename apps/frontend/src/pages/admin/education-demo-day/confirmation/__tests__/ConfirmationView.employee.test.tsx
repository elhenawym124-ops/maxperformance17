import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ConfirmationView from "../ConfirmationView";
import {
  fetchConfirmationQueue,
  fetchConfirmationStats,
  fetchConfirmationWorkload,
} from "../api";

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
  const socket = { on: jest.fn(), off: jest.fn(), emit: jest.fn() };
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
  guardianName: "أحمد سالم",
  phone: "01099887766",
  age: 10,
  branchId: null,
  branchName: null,
  locationType: "ONLINE",
  sourceChannel: "WHATSAPP",
  status: "NEW",
  assignedToId: "emp_1",
  assignedToName: "هدى محمد",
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
  notes: "[عاجل] عايزة سعر الكامب. المطلوب: اتصال",
  createdAt: "2026-01-15T09:00:00.000Z",
};

const employeeResponse = {
  items: [item],
  total: 1,
  page: 1,
  limit: 25,
  counts: { ALL: 1, UNASSIGNED: 0, NEW: 1, CALLBACK_DUE: 0, SLA_BREACHED: 0, NO_ANSWER: 0, CONFIRMED: 0 },
  callCycle: { maxCallsNoAnswer: 3, intervalMinutes: 30, requireCancelReason: false },
  isSupervisor: false,
};

describe("ConfirmationView employee view", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (fetchConfirmationQueue as jest.Mock).mockResolvedValue(employeeResponse);
  });

  it("shows the call note once, with the urgent tag as a mark", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/education/demo-day?tab=confirmation"]}>
        <ConfirmationView isEn={false} />
      </MemoryRouter>
    );
    expect(await screen.findAllByText("عايزة سعر الكامب. المطلوب: اتصال")).toHaveLength(1);
    expect(screen.getByText("عاجل")).toBeTruthy();
  });

  it("hides supervisor UI and never calls supervisor endpoints for an employee", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/admin/education/demo-day?tab=confirmation"]}>
        <ConfirmationView isEn={false} />
      </MemoryRouter>
    );

    expect((await screen.findAllByText("سارة أحمد", { exact: false })).length).toBeGreaterThan(0);
    await waitFor(() => expect(fetchConfirmationQueue).toHaveBeenCalledTimes(1));

    expect(screen.queryByText("وزّع الآن")).toBeNull();
    expect(screen.queryByText("تقرير الفريق")).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByLabelText(/مسؤول/)).toBeNull();
    expect(container.querySelectorAll('[data-slot="checkbox"]')).toHaveLength(0);
    expect(fetchConfirmationWorkload).not.toHaveBeenCalled();
    expect(fetchConfirmationStats).not.toHaveBeenCalled();
  });
});
