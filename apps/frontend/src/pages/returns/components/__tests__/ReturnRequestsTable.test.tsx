// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { vi, describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ReturnRequestsTable } from "../ReturnRequestsTable";
import type { ReturnRequest } from "../../../../services/returnService";

afterEach(() => {
  cleanup();
});

describe("ReturnRequestsTable", () => {
  const mockRequests: ReturnRequest[] = [
    {
      id: "ret-1",
      orderId: "ord-1",
      order: {
        id: "ord-1",
        orderNumber: "ORD-998877",
        currency: "EGP",
      } as unknown as NonNullable<ReturnRequest["order"]>,
      customer: {
        id: "cust-1",
        firstName: "محمد",
        lastName: "أحمد",
        phone: "01012345678",
        customerRating: "EXCELLENT",
        successScore: 92.5,
      } as unknown as NonNullable<ReturnRequest["customer"]>,
      reason: {
        id: "reas-1",
        reason: "مقاس غير مناسب",
        category: { id: "cat-1", name: "مقاسات" } as unknown as NonNullable<NonNullable<ReturnRequest["reason"]>["category"]>,
      } as unknown as NonNullable<ReturnRequest["reason"]>,
      responsibleParty: "CUSTOMER",
      trackingNumber: "RT-100200",
      refundAmount: 350,
      shippingReturnCost: 40,
      settlementAmount: 310,
      status: "PENDING",
      createdAt: "2026-10-15T10:00:00Z",
      updatedAt: "2026-10-15T10:00:00Z",
      whatsappSummary: {
        status: "SENT",
        totalCount: 2,
        sentCount: 2,
        failedCount: 0,
        pendingCount: 0,
        hasReturnNotification: true,
        latestLog: {
          id: "log-1",
          eventType: "ORDER_RETURNED",
          status: "SENT",
          sentAt: "2026-10-15T11:00:00Z",
          createdAt: "2026-10-15T11:00:00Z",
        },
        latestReturnLog: {
          id: "log-1",
          eventType: "ORDER_RETURNED",
          status: "SENT",
          sentAt: "2026-10-15T11:00:00Z",
          createdAt: "2026-10-15T11:00:00Z",
        },
      },
    } as ReturnRequest,
  ];

  const defaultProps = {
    requests: mockRequests,
    loading: false,
    displayConfig: null,
    responsiblePartyLabel: (role?: string | null) =>
      role === "CUSTOMER" ? "العميل" : "المتجر",
    copyTracking: vi.fn().mockResolvedValue(undefined),
    onSelectRequest: vi.fn(),
    page: 1,
    setPage: vi.fn(),
    totalPages: 3,
    total: 25,
    t: (key: string) => {
      const map: Record<string, string> = {
        "returns.k_143": "الطلب",
        "returns.k_49": "العميل",
        "returns.k_57": "السبب",
        "returns.k_59": "الجهة المسؤولة",
        "returns.k_221": "رقم التتبع",
        "returns.k_227": "البيانات المالية",
        "returns.k_65": "التاريخ",
        "returns.k_67": "الإجراءات",
        "returns.k_144": "جاري التحميل...",
        "returns.k_145": "لا توجد طلبات إرجاع",
        "returns.k_149": "إجمالي النتائج:",
        "returns.k_136": "ممتاز",
        "returns.k_228": "شحن الإرجاع",
        "returns.k_229": "صافي التسوية",
        "returns.k_224": "نسخ كود الشحنة",
        "returns.k_list_view": "عرض",
        "returns.k_list_whatsapp_column": "إشعارات الواتساب",
        "returns.k_list_whatsapp_open_log": "عرض سجل إشعارات الواتساب لهذا الطلب",
        "returns.k_list_success_rate": "نسبة النجاح",
        "returns.k_list_clear_filters": "مسح الفلاتر",
      };
      return map[key] || key;
    },
  };

  it("renders table with request details, customer rating, and pagination", () => {
    render(<ReturnRequestsTable {...defaultProps} />);

    expect(screen.getByText("ORD-998877")).toBeInTheDocument();
    expect(screen.getByText(/محمد أحمد/)).toBeInTheDocument();
    expect(screen.getByText("ممتاز")).toBeInTheDocument();
    expect(screen.getByText("مقاس غير مناسب")).toBeInTheDocument();
    expect(screen.getAllByText("العميل").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("RT-100200")).toBeInTheDocument();
    expect(screen.getByText("350").closest("[dir='ltr']")).not.toBeNull();
    expect(screen.getByText("إشعارات الواتساب")).toBeInTheDocument();
    expect(screen.getByText("تم الإرسال")).toBeInTheDocument();
    expect(screen.getByText("إشعار مرتجع")).toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();
    expect(screen.getByText(/إجمالي النتائج: 25/)).toBeInTheDocument();
  });

  it("opens details modal directly on whatsapp tab when clicking whatsapp badge", () => {
    render(<ReturnRequestsTable {...defaultProps} />);

    const waBtn = screen.getByTitle("عرض سجل إشعارات الواتساب لهذا الطلب");
    fireEvent.click(waBtn);

    expect(defaultProps.onSelectRequest).toHaveBeenCalledWith(mockRequests[0], "whatsapp");
  });

  it("renders NOT_SENT badge when no whatsappSummary exists and hides column when configured", () => {
    const noWaRequest = { ...mockRequests[0], whatsappSummary: undefined };
    const { rerender } = render(
      <ReturnRequestsTable {...defaultProps} requests={[noWaRequest]} />
    );

    expect(screen.getByText("لم يُرسل")).toBeInTheDocument();

    rerender(
      <ReturnRequestsTable
        {...defaultProps}
        requests={[noWaRequest]}
        displayConfig={{
          showOrderColumn: true,
          showCustomerColumn: true,
          showCustomerRating: true,
          showCustomerSuccessScore: true,
          showCustomerPhone: true,
          showReasonColumn: true,
          showResponsiblePartyColumn: true,
          showReviewColumn: true,
          showDateColumn: true,
          showActionsColumn: true,
          showWhatsappColumn: false,
        }}
      />
    );

    expect(screen.queryByText("إشعارات الواتساب")).not.toBeInTheDocument();
  });

  it("triggers onSelectRequest when clicking view button", () => {
    render(<ReturnRequestsTable {...defaultProps} />);

    const viewBtn = screen.getByRole("button", { name: /عرض/i });
    fireEvent.click(viewBtn);

    expect(defaultProps.onSelectRequest).toHaveBeenCalledWith(mockRequests[0]);
  });

  it("renders empty state when requests array is empty", () => {
    render(<ReturnRequestsTable {...defaultProps} requests={[]} />);

    expect(screen.getByText("لا توجد طلبات إرجاع")).toBeInTheDocument();
  });

  it("renders a tappable card list instead of the table below sm", () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia;
    try {
      render(<ReturnRequestsTable {...defaultProps} />);

      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      fireEvent.click(screen.getByText("ORD-998877"));
      expect(defaultProps.onSelectRequest).toHaveBeenCalledWith(mockRequests[0]);
    } finally {
      window.matchMedia = original;
    }
  });

  it("formats the date as DD/MM/YYYY and shows the success score in an LTR span", () => {
    render(<ReturnRequestsTable {...defaultProps} />);

    expect(screen.getByText("15/10/2026")).toBeInTheDocument();
    const score = screen.getByText("92.5%");
    expect(score).toHaveAttribute("dir", "ltr");
  });

  it("hides a zero success score when the customer has no rating", () => {
    const base = mockRequests[0]!;
    const noHistory = {
      ...base,
      customer: { ...base.customer!, customerRating: "UNKNOWN", successScore: 0 },
    } as ReturnRequest;
    render(<ReturnRequestsTable {...defaultProps} requests={[noHistory]} />);

    expect(screen.queryByText(/نسبة النجاح/)).not.toBeInTheDocument();
  });

  it("falls back to the order's carrier tracking number", () => {
    const base = mockRequests[0]!;
    const turboOnly = {
      ...base,
      trackingNumber: undefined,
      order: { ...base.order!, turboTrackingNumber: "TURBO-555" },
    } as ReturnRequest;
    render(<ReturnRequestsTable {...defaultProps} requests={[turboOnly]} />);

    expect(screen.getByText("TURBO-555")).toBeInTheDocument();
  });

  it("opens details on row click while inner controls keep their own action", () => {
    const onSelectRequest = vi.fn();
    const copyTracking = vi.fn().mockResolvedValue(undefined);
    render(
      <ReturnRequestsTable
        {...defaultProps}
        onSelectRequest={onSelectRequest}
        copyTracking={copyTracking}
      />,
    );

    fireEvent.click(screen.getByTitle("نسخ كود الشحنة"));
    expect(copyTracking).toHaveBeenCalledWith("RT-100200");
    expect(onSelectRequest).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("مقاس غير مناسب"));
    expect(onSelectRequest).toHaveBeenCalledWith(mockRequests[0]);
  });

  it("renders sortable headers with aria-sort and reports the clicked field", () => {
    const onSort = vi.fn();
    render(
      <ReturnRequestsTable
        {...defaultProps}
        sortBy="settlementAmount"
        sortOrder="asc"
        onSort={onSort}
      />,
    );

    const financial = screen.getByRole("columnheader", { name: /البيانات المالية/ });
    expect(financial).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByRole("columnheader", { name: /التاريخ/ })).toHaveAttribute("aria-sort", "none");

    fireEvent.click(screen.getByRole("button", { name: /التاريخ/ }));
    expect(onSort).toHaveBeenCalledWith("createdAt");
  });

  it("offers clear filters in the empty state only when filters are active", () => {
    const onClearFilters = vi.fn();
    const { rerender } = render(
      <ReturnRequestsTable {...defaultProps} requests={[]} onClearFilters={onClearFilters} />,
    );
    expect(screen.queryByRole("button", { name: /مسح الفلاتر/ })).not.toBeInTheDocument();

    rerender(
      <ReturnRequestsTable
        {...defaultProps}
        requests={[]}
        hasActiveFilters
        onClearFilters={onClearFilters}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /مسح الفلاتر/ }));
    expect(onClearFilters).toHaveBeenCalled();
  });

  it("shows skeleton rows instead of a spinner while loading", () => {
    const { container } = render(<ReturnRequestsTable {...defaultProps} loading />);

    expect(container.querySelectorAll("tbody tr").length).toBeGreaterThan(1);
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    expect(container.querySelector(".animate-spin")).toBeNull();
  });
});
