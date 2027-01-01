import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "../../../../services/apiClient";
import { formatDuration, ticketTiming, toLocalInput, fromLocalInput, type TFn } from "../helpers";
import type { OrderTicket, TicketDetail } from "../types";
import TicketRow from "../components/TicketRow";
import TicketPanel from "../components/TicketPanel";
import NewTicketDialog from "../NewTicketDialog";
import OrderTicketsStrip from "../OrderTicketsStrip";
import OrderTicketButton from "../OrderTicketButton";
import TicketEvents from "../components/TicketEvents";
import { RecordCompanyContext } from "../../../../services/companyApi";
import type { TicketEvent } from "../types";

const tr = (key: string, values?: Record<string, unknown>) => (values ? `${key}|${JSON.stringify(values)}` : key);

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: tr, i18n: { language: "ar" } }),
}));
let mockUser: { companyId: string; role?: string; permissions?: string[] } = { companyId: "c1" };
jest.mock("../../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ user: mockUser }),
  useOptionalAuth: () => ({ user: mockUser }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("../../../../services/apiClient", () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock("../../../../services/socketService", () => ({ socketService: { on: jest.fn(), off: jest.fn() } }));

const mockGet = apiClient.get as jest.Mock;
const mockPost = apiClient.post as jest.Mock;
const NOW = Date.parse("2027-01-01T12:00:00Z");
const t = tr as TFn;

const makeTicket = (over: Partial<OrderTicket> = {}): OrderTicket => ({
  id: "t1",
  number: 7,
  orderId: "o1",
  kind: "LATE",
  status: "WORKING",
  waitingFor: null,
  note: null,
  conversationId: null,
  assignedTo: "u1",
  assignedToName: "Ali",
  dueAt: new Date(NOW - 3 * 3600_000).toISOString(),
  resolution: null,
  solvedAt: null,
  solvedByName: null,
  createdByName: null,
  createdAt: new Date(NOW - 5 * 3600_000).toISOString(),
  order: {
    id: "o1",
    orderNumber: "1001",
    status: "SHIPPED",
    customStatusCode: null,
    total: 250,
    currency: "EGP",
    createdAt: new Date(NOW - 86400_000).toISOString(),
    customerName: "Sara",
    customerPhone: "01000000001",
    trackingNumber: null,
    turboTrackingNumber: null,
  },
  ...over,
});

const wrap = (ui: React.ReactElement) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>{ui}</MemoryRouter>
  </QueryClientProvider>
);

describe("helpers", () => {
  it("picks minutes, hours and days", () => {
    expect(formatDuration(30_000, t)).toBe('orderTickets.minutes|{"n":1}');
    expect(formatDuration(45 * 60_000, t)).toBe('orderTickets.minutes|{"n":45}');
    expect(formatDuration(3 * 3600_000, t)).toBe('orderTickets.hours|{"n":3}');
    expect(formatDuration(-2 * 86400_000, t)).toBe('orderTickets.days|{"n":2}');
  });

  it("says late for a past due time and time left for a future one", () => {
    const late = ticketTiming(makeTicket(), t, NOW);
    expect(late.late).toBe(true);
    expect(late.text).toContain("orderTickets.lateBy");
    const left = ticketTiming(makeTicket({ dueAt: new Date(NOW + 2 * 3600_000).toISOString() }), t, NOW);
    expect(left.late).toBe(false);
    expect(left.text).toContain("orderTickets.dueIn");
  });

  it("shows who a waiting ticket waits for, and nothing once solved", () => {
    const waiting = ticketTiming(makeTicket({ status: "WAITING", waitingFor: "CARRIER" }), t, NOW);
    expect(waiting.late).toBe(false);
    expect(waiting.text).toContain("orderTickets.waitingOn");
    expect(waiting.text).toContain("orderTickets.waitingFor.CARRIER");
    expect(ticketTiming(makeTicket({ status: "SOLVED" }), t, NOW).text).toBe("");
  });

  it("round-trips the datetime-local value", () => {
    const iso = "2027-01-01T10:30:00.000Z";
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    expect(fromLocalInput("")).toBe("");
  });
});

describe("order tickets screens", () => {
  beforeEach(() => jest.clearAllMocks());

  it("the row shows late in the destructive color", () => {
    render(<TicketRow ticket={makeTicket()} onOpen={jest.fn()} now={NOW} />);
    expect(screen.getByText(/orderTickets\.lateBy/)).toHaveClass("text-destructive");
    expect(screen.getByText("Sara")).toBeInTheDocument();
  });

  it("NewTicketDialog sends the body and says 'added' for an existing ticket", async () => {
    mockPost.mockResolvedValue({ data: { data: { ticket: makeTicket(), existed: true } } });
    const onClose = jest.fn();
    render(wrap(<NewTicketDialog open onClose={onClose} orderRef="1001" source="CHAT" conversationId="cv1" />));
    fireEvent.click(screen.getByRole("radio", { name: "orderTickets.kinds.DAMAGED" }));
    fireEvent.change(screen.getByLabelText("orderTickets.details"), { target: { value: "  broken  " } });
    fireEvent.click(screen.getByRole("button", { name: "orderTickets.create" }));
    await waitFor(() => expect(mockPost).toHaveBeenCalled());
    expect(mockPost.mock.calls[0][0]).toBe("/orders-new/tickets");
    expect(mockPost.mock.calls[0][1]).toEqual({
      orderRef: "1001",
      kind: "DAMAGED",
      note: "broken",
      source: "CHAT",
      conversationId: "cv1",
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("orderTickets.added", expect.anything()));
    expect(toast.success).not.toHaveBeenCalledWith("orderTickets.created", expect.anything());
    expect(onClose).toHaveBeenCalled();
  });

  it("asks for the order number when none is given", () => {
    render(wrap(<NewTicketDialog open onClose={jest.fn()} source="STAFF" />));
    expect(screen.getByLabelText("orderTickets.orderNumber")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "orderTickets.create" })).toBeDisabled();
  });

  it("canWork=false hides the actions and keeps the note box", async () => {
    const detail: TicketDetail = { ticket: makeTicket(), events: [], links: [], canWork: false };
    mockGet.mockResolvedValue({ data: { data: detail } });
    render(wrap(<TicketPanel id="t1" onBack={jest.fn()} />));
    expect(await screen.findByText("orderTickets.kinds.LATE")).toBeInTheDocument();
    expect(screen.queryByText("orderTickets.actions.solve")).not.toBeInTheDocument();
    expect(screen.queryByText("orderTickets.actions.wait")).not.toBeInTheDocument();
    expect(screen.getByLabelText("orderTickets.notePlaceholder")).toBeInTheDocument();
  });

  it("canWork=true shows the solve action", async () => {
    const detail: TicketDetail = { ticket: makeTicket(), events: [], links: [], canWork: true };
    mockGet.mockImplementation((url: string) =>
      Promise.resolve({ data: { data: url.endsWith("/staff") ? [] : detail } }),
    );
    render(wrap(<TicketPanel id="t1" onBack={jest.fn()} />));
    expect(await screen.findByText("orderTickets.actions.solve")).toBeInTheDocument();
    expect(screen.getByText("orderTickets.actions.exchange")).toBeInTheDocument();
  });

  it("the strip renders nothing without open tickets", async () => {
    mockGet.mockResolvedValue({ data: { data: [makeTicket({ status: "SOLVED" })] } });
    const { container } = render(wrap(<OrderTicketsStrip orderNumber="1001" />));
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
  });

  it("the strip lists an open ticket", async () => {
    mockGet.mockResolvedValue({ data: { data: [makeTicket()] } });
    render(wrap(<OrderTicketsStrip orderNumber="1001" />));
    expect(await screen.findByText("orderTickets.kinds.LATE")).toBeInTheDocument();
  });
});

describe("what the review found", () => {
  const event = (over: Partial<TicketEvent>): TicketEvent => ({
    id: "e1", type: "NOTE", text: null, data: null, actorName: "\u0627\u0644\u0646\u0638\u0627\u0645", createdAt: new Date(NOW).toISOString(), ...over,
  });

  it("says what was linked, not its number alone, and why the system moved a ticket", () => {
    render(
      <TicketEvents
        events={[
          event({ id: "a", type: "LINK", text: "10023", data: { kind: "EXCHANGE" } }),
          event({ id: "b", type: "STATUS", text: "answered", data: { status: "WORKING" } }),
        ]}
      />,
    );
    expect(screen.getByText("orderTickets.events.LINK_EXCHANGE")).toBeInTheDocument();
    expect(screen.getByText("10023")).toBeInTheDocument();
    expect(screen.getByText("answered")).toBeInTheDocument();
  });

  it("opens a ticket in the company of its order", async () => {
    mockGet.mockResolvedValue({ data: { success: true, data: [makeTicket()] } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <RecordCompanyContext.Provider value="c2">
            <OrderTicketsStrip orderNumber="1001" />
          </RecordCompanyContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link")).toHaveAttribute("href", "/orders/tickets?view=open&id=t1&co=c2");
  });

  it("the button is for staff who see orders", () => {
    const shown = () => {
      const view = render(<OrderTicketButton orderRef="o1" source="CHAT" />);
      const found = screen.queryByRole("button") !== null;
      view.unmount();
      return found;
    };
    mockUser = { companyId: "c1", role: "AGENT", permissions: ["inbox.view"] };
    expect(shown()).toBe(false);
    mockUser = { companyId: "c1", role: "AGENT", permissions: ["orders.view"] };
    expect(shown()).toBe(true);
    mockUser = { companyId: "c1", role: "MERCHANT", permissions: ["orders.view"] };
    expect(shown()).toBe(false);
    mockUser = { companyId: "c1" };
  });
});
