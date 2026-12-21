// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { render, screen, waitFor, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import ReturnManagementPage from "../ReturnManagementPage";
import { returnService } from "../../../services/returnService";
import { apiClient } from "../../../services/apiClient";

vi.mock("../../../services/returnService", () => ({
  returnService: {
    getRequests: vi.fn(),
    getSettings: vi.fn(),
    getCategories: vi.fn(),
    getReasons: vi.fn(),
  },
}));

// Resolve returns.* keys from the real Arabic section file.
vi.mock("react-i18next", async () => {
  const ar = (await import("../../../locales/ar/sections/orders/returns.json"))
    .default as Record<string, string>;
  const t = (key: string, opts?: Record<string, unknown>) =>
    (ar[key.replace(/^returns\./, "")] ?? key).replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
      String(opts?.[k] ?? ""),
    );
  return { useTranslation: () => ({ t }) };
});

const xlsxMock = vi.hoisted(() => ({
  utils: {
    json_to_sheet: vi.fn((_rows: unknown[]) => ({})),
    book_new: vi.fn(() => ({}) as Record<string, unknown>),
    book_append_sheet: vi.fn(),
  },
  writeFile: vi.fn(),
}));
vi.mock("xlsx", () => xlsxMock);

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

vi.mock("../ReturnDetailsModal", () => ({
  __esModule: true,
  default: () => <div data-testid="mock-return-details-modal">Modal Opened</div>,
}));

const mockRequests = [
  {
    id: "req-1",
    order: { orderNumber: "ORD-1001", currency: "EGP" },
    customer: { firstName: "أحمد", lastName: "علي", phone: "01012345678", customerRating: "EXCELLENT", successScore: 95.5 },
    reason: { reason: "مقاس غير مناسب", category: { name: "مقاسات" } },
    responsibleParty: "CUSTOMER",
    trackingNumber: "TRK-9901",
    refundAmount: 500,
    shippingReturnCost: 50,
    settlementAmount: 450,
    createdAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "req-2",
    order: { orderNumber: "ORD-1002", currency: "EGP" },
    customer: { firstName: "سارة", lastName: "محمود", phone: "01198765432", customerRating: "GOOD", successScore: 88.0 },
    reason: { reason: "منتج به عيب", category: { name: "جودة" } },
    responsibleParty: "STORE",
    trackingNumber: "TRK-9902",
    refundAmount: 750,
    shippingReturnCost: 60,
    settlementAmount: 690,
    createdAt: "2026-01-02T00:00:00Z",
  },
];

const LocationProbe = () => <div data-testid="location-search">{useLocation().search}</div>;

const renderPage = (entry = "/returns") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <ReturnManagementPage />
      <LocationProbe />
    </MemoryRouter>,
  );

const locationSearch = () => screen.getByTestId("location-search").textContent ?? "";

describe("ReturnManagementPage Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(returnService.getRequests).mockResolvedValue({
      data: { data: mockRequests, total: 2, totalPages: 1 },
    } as unknown as Awaited<ReturnType<typeof returnService.getRequests>>);
    vi.mocked(returnService.getSettings).mockResolvedValue({
      data: { reviewDisplayConfig: null },
    } as unknown as Awaited<ReturnType<typeof returnService.getSettings>>);
    vi.mocked(returnService.getCategories).mockResolvedValue({
      data: [{ defaultRole: "CUSTOMER", name: "العميل" }, { defaultRole: "STORE", name: "المتجر" }],
    } as unknown as Awaited<ReturnType<typeof returnService.getCategories>>);
    vi.mocked(returnService.getReasons).mockResolvedValue({
      data: [{ id: "reason-1", reason: "مقاس غير مناسب" }, { id: "reason-2", reason: "منتج به عيب" }],
    } as unknown as Awaited<ReturnType<typeof returnService.getReasons>>);
    vi.mocked(apiClient.get).mockResolvedValue({
      data: { success: true, data: [] },
    } as unknown as Awaited<ReturnType<typeof apiClient.get>>);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders returns telemetry bar and requests table cleanly", async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("ORD-1001")).toBeInTheDocument();
      expect(screen.getByText("ORD-1002")).toBeInTheDocument();
      expect(screen.getByText(/أحمد علي/)).toBeInTheDocument();
      expect(screen.getByText(/سارة محمود/)).toBeInTheDocument();
    });

    expect(screen.getByText("إجمالي المرتجعات")).toBeInTheDocument();
    expect(screen.getAllByText("بانتظار المراجعة").length).toBeGreaterThan(0);
    expect(screen.getAllByText("تمت المراجعة").length).toBeGreaterThan(0);
  });

  it("switches review tab between pending and reviewed", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("ORD-1001")).toBeInTheDocument();
    });

    const reviewedBtn = screen.getByRole("button", { name: /تمت المراجعة/ });
    await user.click(reviewedBtn);

    await waitFor(() => {
      expect(returnService.getRequests).toHaveBeenCalledWith(
        expect.objectContaining({ isReviewed: "true" })
      );
    });
  });

  it("opens ReturnDetailsModal on clicking show button", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("ORD-1001")).toBeInTheDocument();
    });

    const viewButtons = screen.getAllByRole("button", { name: /عرض/ });
    await user.click(viewButtons[0]);

    expect(screen.getByTestId("mock-return-details-modal")).toBeInTheDocument();
  });

  it("filters requests by whatsapp notification status", async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("ORD-1001")).toBeInTheDocument();
    });

    const waFilter = screen.getByLabelText("حالة إشعار الواتساب");
    await user.selectOptions(waFilter, "SENT");

    await waitFor(() => {
      expect(returnService.getRequests).toHaveBeenCalledWith(
        expect.objectContaining({ whatsappStatus: "SENT" })
      );
    });
  });

  it("reads filters and sort from the URL and sends them to the list and the other-tab count", async () => {
    renderPage("/returns?responsibleParty=STORE&reasonId=reason-2&sortBy=settlementAmount&sortOrder=asc");

    await waitFor(() => {
      expect(returnService.getRequests).toHaveBeenCalledWith(
        expect.objectContaining({
          isReviewed: "false",
          limit: 20,
          responsibleParty: "STORE",
          reasonId: "reason-2",
          sortBy: "settlementAmount",
          sortOrder: "asc",
        }),
      );
    });
    expect(returnService.getRequests).toHaveBeenCalledWith(
      expect.objectContaining({ isReviewed: "true", limit: 1, responsibleParty: "STORE", reasonId: "reason-2" }),
    );

    await waitFor(() => {
      expect(screen.getByLabelText("الجهة المسؤولة")).toHaveValue("STORE");
      expect(screen.getByLabelText("سبب الإرجاع")).toHaveValue("reason-2");
    });
    expect(screen.getByRole("columnheader", { name: /القرار المالي/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
  });

  it("persists a changed filter in the URL", async () => {
    const user = userEvent.setup();
    renderPage("/returns?tab=reviewed");
    await waitFor(() => expect(screen.getByText("ORD-1001")).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText("حالة إشعار الواتساب"), "FAILED");

    await waitFor(() => expect(locationSearch()).toContain("whatsappStatus=FAILED"));
    expect(locationSearch()).toContain("tab=reviewed");
  });

  it("shows clear filters only while a filter is active", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText("ORD-1001")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "مسح الفلاتر" })).not.toBeInTheDocument();

    await waitFor(() => expect(screen.getByLabelText("الجهة المسؤولة")).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText("الجهة المسؤولة"), "CUSTOMER");
    await waitFor(() => expect(locationSearch()).toContain("responsibleParty=CUSTOMER"));

    await user.click(screen.getByRole("button", { name: "مسح الفلاتر" }));

    await waitFor(() => expect(locationSearch()).not.toContain("responsibleParty"));
    expect(screen.queryByRole("button", { name: "مسح الفلاتر" })).not.toBeInTheDocument();
  });

  it("sorts by the date header and opens details on row click", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText("ORD-1001")).toBeInTheDocument());

    const dateHeader = screen.getByRole("columnheader", { name: /التاريخ/ });
    expect(dateHeader).toHaveAttribute("aria-sort", "descending");
    await user.click(within(dateHeader).getByRole("button"));

    await waitFor(() => {
      expect(returnService.getRequests).toHaveBeenCalledWith(
        expect.objectContaining({ sortBy: "createdAt", sortOrder: "asc" }),
      );
    });
    expect(locationSearch()).toContain("sortOrder=asc");

    await user.click(screen.getByText("ORD-1002"));
    expect(screen.getByTestId("mock-return-details-modal")).toBeInTheDocument();
  });

  it("exports every page of the current filters to an RTL workbook", async () => {
    const user = userEvent.setup();
    renderPage("/returns?responsibleParty=STORE");
    await waitFor(() => expect(screen.getByText("ORD-1001")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "تصدير Excel" }));

    await waitFor(() => expect(xlsxMock.writeFile).toHaveBeenCalled());
    expect(returnService.getRequests).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 100, responsibleParty: "STORE", isReviewed: "false" }),
    );
    const rows = xlsxMock.utils.json_to_sheet.mock.calls[0]?.[0] as Record<string, unknown>[];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      "رقم الطلب": "ORD-1001",
      "كود الشحنة": "TRK-9901",
      "التاريخ": "01/01/2026",
    });
    const book = xlsxMock.writeFile.mock.calls[0]?.[0] as { Workbook?: unknown };
    expect(book.Workbook).toEqual({ Views: [{ RTL: true }] });
  });
});
