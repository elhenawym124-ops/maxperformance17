/**
 * Render coverage for the refactored Turbo ticket list (panel + toolbar + row).
 * These are the pieces extracted out of the former 627-line panel, so a smoke
 * render here is what protects the split from regressing.
 */
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { TurboTicketListPanel } from "../TurboTicketListPanel";
import { filterAndSortTickets, getUnreadCount } from "../ticketFilters";
import { getStatusBadge } from "../getStatusBadge";
import type { TurboTicketItem } from "../types";

let seq = 0;

const ticket = (over: Partial<TurboTicketItem> = {}): TurboTicketItem => {
  seq += 1;
  return {
    id: seq,
    code: null,
    subject: `تذكرة تجريبية ${seq}`,
    status: { value: "open", label: "جديدة" },
    created_at: "2026-12-01T10:00:00.000Z",
    ...over,
  } as TurboTicketItem;
};

const baseProps = {
  selectedTicketId: null,
  onSelectTicket: jest.fn(),
  onOpenNewTicket: jest.fn(),
  unreadCount: 0,
  loading: false,
  onRefresh: jest.fn(),
  page: 1,
  total: 0,
  perPage: 15,
  onPageChange: jest.fn(),
  statusFilter: "all",
  onChangeStatusFilter: jest.fn(),
  searchQuery: "",
  onChangeSearchQuery: jest.fn(),
};

afterEach(() => {
  cleanup();
  jest.clearAllMocks();
});

describe("TurboTicketListPanel (refactored)", () => {
  it("renders the toolbar controls", () => {
    render(<TurboTicketListPanel {...baseProps} tickets={[]} />);

    expect(screen.getByLabelText("بحث في التذاكر")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تذكرة جديدة" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "كافة الحالات" })).toBeInTheDocument();
  });

  it("renders one row per ticket and selects on click", () => {
    const first = ticket({ id: 101, subject: "شكوى شحنة متأخرة" });
    const second = ticket({ id: 102, subject: "استفسار عن التحويل" });

    render(<TurboTicketListPanel {...baseProps} tickets={[first, second]} total={2} />);

    expect(screen.getByText("شكوى شحنة متأخرة")).toBeInTheDocument();
    expect(screen.getByText("استفسار عن التحويل")).toBeInTheDocument();

    fireEvent.click(screen.getByText("شكوى شحنة متأخرة"));
    expect(baseProps.onSelectTicket).toHaveBeenCalledWith(expect.objectContaining({ id: 101 }));
  });

  it("shows the empty state when nothing matches", () => {
    render(<TurboTicketListPanel {...baseProps} tickets={[]} />);
    expect(screen.getByText("لا توجد تذاكر مطابقة")).toBeInTheDocument();
  });

  it("forwards search input and filter clicks to the cockpit", () => {
    render(<TurboTicketListPanel {...baseProps} tickets={[]} />);

    fireEvent.change(screen.getByLabelText("بحث في التذاكر"), { target: { value: "1042" } });
    expect(baseProps.onChangeSearchQuery).toHaveBeenCalledWith("1042");

    fireEvent.click(screen.getByRole("button", { name: "مغلقة" }));
    expect(baseProps.onChangeStatusFilter).toHaveBeenCalledWith("closed");
  });

  it("shows the last reply so a row can be read without opening it", () => {
    const t = ticket({ last_message: { content: "تم التواصل مع المندوب", created_at: "2026-12-02T10:00:00Z" } });
    render(<TurboTicketListPanel {...baseProps} tickets={[t]} total={1} />);
    expect(screen.getByText("تم التواصل مع المندوب")).toBeInTheDocument();
  });

  it("offers a retry when loading failed instead of claiming there are no tickets", () => {
    render(<TurboTicketListPanel {...baseProps} tickets={[]} error />);
    expect(screen.queryByText("لا توجد تذاكر مطابقة")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(baseProps.onRefresh).toHaveBeenCalled();
  });

  it("clears every filter from the empty state", () => {
    const onClearFilters = jest.fn();
    render(
      <TurboTicketListPanel {...baseProps} tickets={[]} statusFilter="closed" onClearFilters={onClearFilters} />
    );
    fireEvent.click(screen.getByRole("button", { name: "مسح الفلاتر" }));
    expect(onClearFilters).toHaveBeenCalled();
  });

  it("keeps the pagination footer above one page", () => {
    render(<TurboTicketListPanel {...baseProps} tickets={[ticket()]} total={40} perPage={15} />);
    expect(screen.getByText(/1 \/ 3/)).toBeInTheDocument();
    expect(screen.getByText(/40 تذكرة/)).toBeInTheDocument();
  });
});

describe("ticketFilters", () => {
  it("counts unread flags from any of the vendor shapes", () => {
    expect(getUnreadCount({ un_read_messages_count: 2 } as TurboTicketItem)).toBe(2);
    expect(getUnreadCount({ unread: true } as TurboTicketItem)).toBe(1);
    expect(getUnreadCount({ is_seen: false } as TurboTicketItem)).toBe(1);
    expect(getUnreadCount({} as TurboTicketItem)).toBe(0);
  });

  it("sorts unread first, then open before closed, then newest id", () => {
    const readOpen = ticket({ id: 10, is_seen: true });
    const unreadOld = ticket({ id: 5, un_read_messages_count: 3 });
    const closedNew = ticket({ id: 99, status: { value: "closed" } });

    const sorted = filterAndSortTickets([readOpen, unreadOld, closedNew], "all");
    expect(sorted.map((t) => t.id)).toEqual([5, 10, 99]);
  });

  it("filters the finance and unread categories", () => {
    const finance = ticket({ id: 1, category_id: 49 });
    const shipment = ticket({ id: 2, category_id: 2, code: "TRK-1" });
    const unread = ticket({ id: 3, unread: true });

    expect(filterAndSortTickets([finance, shipment, unread], "finance").map((t) => t.id)).toEqual([1]);
    expect(filterAndSortTickets([finance, shipment, unread], "unread").map((t) => t.id)).toEqual([3]);
    expect(filterAndSortTickets([finance, shipment, unread], "shipments").map((t) => t.id)).toEqual([2]);
  });

  it("does not mutate the incoming array", () => {
    const items = [ticket({ id: 2 }), ticket({ id: 1 })];
    const before = items.map((t) => t.id);
    filterAndSortTickets(items, "all");
    expect(items.map((t) => t.id)).toEqual(before);
  });
});

describe("getStatusBadge", () => {
  it("maps vendor status codes to Arabic labels", () => {
    expect(getStatusBadge("open").label).toBe("جديدة");
    expect(getStatusBadge({ value: "in_progress" }).label).toBe("قيد المعالجة");
    expect(getStatusBadge(2).label).toBe("مغلقة");
    expect(getStatusBadge(undefined).label).toBe("غير محدد");
  });
});
