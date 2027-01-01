// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, renderHook, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { mockGet, mockPost, mockUseAuth, mockUseWorkCompanies, mockQueryCache } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockPost: vi.fn(),
  mockUseAuth: vi.fn(),
  mockUseWorkCompanies: vi.fn(),
  mockQueryCache: new Map<string, unknown>(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, opts?: any) => opts?.defaultValue || key, i18n: { language: "ar", dir: () => "rtl" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("../../../i18n", () => ({
  __esModule: true,
  default: { t: (key: string, opts?: any) => opts?.defaultValue || key, dir: () => "rtl", language: "ar" },
}));

vi.mock("jsbarcode", () => ({ __esModule: true, default: vi.fn() }));
vi.mock("../../../utils/printClean", () => ({ printClean: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

vi.mock("../../../components/common/ErrorBoundary", () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => mockUseAuth(),
  useOptionalAuth: () => mockUseAuth(),
  AuthContext: React.createContext(undefined),
}));

vi.mock("../../../hooks/useWorkCompanies", () => ({
  useWorkCompanies: () => mockUseWorkCompanies(),
}));

vi.mock("../../../contexts/CompanyContext", () => ({
  useCompany: () => ({ company: { id: "comp-a", name: "شركة أ", settings: {} } }),
  CompanyContext: React.createContext(undefined),
}));

vi.mock("../../../hooks/useCurrency", () => ({
  useCurrency: () => ({ currency: "EGP", formatPrice: (n: any, c?: string) => `${n ?? 0} ${c || "EGP"}`, isLoading: false, error: null }),
}));

vi.mock("../../../hooks/useDateFormat", () => ({
  useDateFormat: () => ({ formatDate: (d: any) => String(d).slice(0, 10), formatDateTime: (d: any) => String(d) }),
}));

vi.mock("../../../hooks/useInvoiceSettings", () => ({
  useInvoiceSettings: () => ({ settings: { showOrderDate: true, showPrintDate: true, showDateTime: true }, loading: false }),
}));

vi.mock("../../../hooks/useSocket", () => ({
  __esModule: true,
  default: () => ({ socket: null, isConnected: false, on: vi.fn(), off: vi.fn(), emit: vi.fn() }),
}));

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: any[]) => mockGet(...args),
    post: (...args: any[]) => mockPost(...args),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("../../../services/api", () => ({
  apiClient: {
    get: (...args: any[]) => mockGet(...args),
    post: (...args: any[]) => mockPost(...args),
  },
}));

vi.mock("../../../config/queryClient", () => ({
  queryClient: {
    getQueryData: (key: unknown) => mockQueryCache.get(JSON.stringify(key)),
    setQueryData: (key: unknown, value: unknown) => mockQueryCache.set(JSON.stringify(key), value),
    clear: () => mockQueryCache.clear(),
  },
}));

vi.mock("../../../components/orders/EnhancedOrderModal", () => ({
  __esModule: true,
  default: () => null,
}));

vi.mock("../../../components/orders/InvoiceModal", () => ({
  __esModule: true,
  default: () => null,
}));

import Orders from "../Orders";
import PrintMultipleInvoices from "../PrintMultipleInvoices";
import { useOrdersSingleMutations } from "../hooks/useOrdersSingleMutations";
import { useOrdersBulkOperations } from "../hooks/useOrdersBulkOperations";
import { fetchOrdersAcrossCompanies } from "../utils/companyOrdersFetch";
import { DEFAULT_ORDERS_FILTERS } from "../ordersFilterTypes";
import { orderKey } from "../utils/orderCompany";

const COMP_A = { id: "comp-a", name: "شركة أ", role: "OWNER", currency: "EGP", isActive: true };
const COMP_B = { id: "comp-b", name: "شركة ب", role: "OWNER", currency: "EGP", isActive: true };

const rawOrder = (id: string, orderNumber: string, createdAt: string, customerName = "عميل") => ({
  id,
  orderNumber,
  customerName,
  customerPhone: "01000000000",
  status: "PENDING",
  paymentStatus: "PENDING",
  total: 100,
  createdAt,
  updatedAt: createdAt,
  items: [],
});

beforeEach(() => {
  vi.clearAllMocks();
  mockQueryCache.clear();
  window.confirm = vi.fn(() => true);
  window.alert = vi.fn();
  window.prompt = vi.fn(() => "سبب");
  mockUseAuth.mockReturnValue({
    user: { id: "u1", role: "OWNER", companyId: "comp-a", company: COMP_A, companies: [COMP_A, COMP_B] },
  });
  mockUseWorkCompanies.mockReturnValue({
    mine: [COMP_A, COMP_B],
    shown: [COMP_A, COMP_B],
    openId: "comp-a",
    scope: "",
    setScope: vi.fn(),
    feed: null,
  });
  mockGet.mockResolvedValue({ data: { success: true, data: [], pagination: { pages: 0, total: 0 } } });
  mockPost.mockResolvedValue({ data: { success: true } });
});

afterEach(() => {
  cleanup();
});

describe("Orders multi-company support", () => {
  it("merges orders newest-first across two companies and slices page 2 accurately", async () => {
    const compARows = [
      rawOrder("a4", "A-4", "2026-12-10T10:00:00Z"),
      rawOrder("a2", "A-2", "2026-12-08T10:00:00Z"),
    ];
    const compBRows = [
      rawOrder("b3", "B-3", "2026-12-09T10:00:00Z"),
      rawOrder("b1", "B-1", "2026-12-07T10:00:00Z"),
    ];

    mockGet.mockImplementation((url: string, cfg: any) => {
      if (url === "/orders-new/simple") {
        if (cfg?._companyId === "comp-a") {
          return Promise.resolve({ data: { success: true, data: compARows, pagination: { total: 5, pages: 3 } } });
        }
        if (cfg?._companyId === "comp-b") {
          return Promise.resolve({ data: { success: true, data: compBRows, pagination: { total: 4, pages: 2 } } });
        }
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });

    const controller = new AbortController();
    const res = await fetchOrdersAcrossCompanies({
      companies: [COMP_A, COMP_B],
      page: 2,
      limit: 2,
      filters: DEFAULT_ORDERS_FILTERS,
      effectiveFilters: DEFAULT_ORDERS_FILTERS,
      useEnhanced: false,
      signal: controller.signal,
      user: { companies: [COMP_A, COMP_B] },
    });

    expect(mockGet).toHaveBeenCalledWith(
      "/orders-new/simple",
      expect.objectContaining({ _companyId: "comp-a", params: expect.objectContaining({ page: "1", limit: "4" }) }),
    );
    expect(mockGet).toHaveBeenCalledWith(
      "/orders-new/simple",
      expect.objectContaining({ _companyId: "comp-b", params: expect.objectContaining({ page: "1", limit: "4" }) }),
    );
    expect(res.totalOrders).toBe(9);
    expect(res.totalPages).toBe(5);
    expect(res.orders.map((o) => `${o.companyId}:${o.orderNumber}`)).toEqual(["comp-a:A-2", "comp-b:B-1"]);
    expect(res.orders[0]?.companyName).toBe("شركة أ");
    expect(res.orders[1]?.companyName).toBe("شركة ب");
  });

  it("keeps duplicate orderNumber rows distinct and updates only the targeted company row", async () => {
    const orderA = { id: "a1", orderNumber: "ORD-100", companyId: "comp-a", companyName: "شركة أ", status: "pending", paymentStatus: "pending" } as any;
    const orderB = { id: "b1", orderNumber: "ORD-100", companyId: "comp-b", companyName: "شركة ب", status: "pending", paymentStatus: "pending" } as any;

    let currentOrders = [orderA, orderB];
    const setOrders = vi.fn((updater) => {
      currentOrders = typeof updater === "function" ? updater(currentOrders) : updater;
    });
    const setSelectedOrder = vi.fn();

    const { result } = renderHook(() =>
      useOrdersSingleMutations({
        orders: currentOrders,
        setOrders,
        selectedOrder: orderA,
        setSelectedOrder,
        normalizeStatusCode: (c) => String(c || "").toUpperCase(),
        isCancellationStatus: (s) => s === "CANCELLED",
        getApiErrorMessage: (_e, fallback) => fallback,
        t: (k) => k,
      }),
    );

    await act(async () => {
      await result.current.handleUpdateStatus(orderKey(orderB), "CONFIRMED");
    });

    expect(mockPost).not.toHaveBeenCalled();
    expect(result.current.pendingConfirmSingle).toEqual({
      ref: orderKey(orderB),
      explicitCompanyId: undefined,
    });

    await act(async () => {
      await result.current.confirmPendingSingleStatus("EMPLOYEE");
    });

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith(
      "/orders-new/simple/ORD-100/status",
      { status: "CONFIRMED", notes: "", confirmationSource: "EMPLOYEE" },
      expect.objectContaining({ _companyId: "comp-b" }),
    );
    expect(currentOrders[0].status).toBe("pending");
    expect(currentOrders[1].status).toBe("confirmed");
    expect(setSelectedOrder).not.toHaveBeenCalled();
  });

  it("runs bulk status across two companies without stopping on failure and keeps failed orders selected", async () => {
    mockPost.mockImplementation((url: string, body: any, cfg: any) => {
      if (url === "/orders-new/bulk/status" && cfg?._companyId === "comp-a") {
        return Promise.resolve({
          data: { success: true, data: { successCount: 1, totalRequested: 1, results: [{ id: "ORD-1", success: true }] } },
        });
      }
      if (url === "/orders-new/bulk/status" && cfg?._companyId === "comp-b") {
        return Promise.reject({ response: { data: { message: "رفض الخادم" } } });
      }
      return Promise.resolve({ data: { success: true } });
    });

    const setSelectedOrders = vi.fn();
    const fetchOrders = vi.fn().mockResolvedValue(undefined);
    const companyNames = new Map([["comp-a", "شركة أ"], ["comp-b", "شركة ب"]]);

    const { result } = renderHook(() =>
      useOrdersBulkOperations({
        selectedOrders: ["comp-a|ORD-1", "comp-b|ORD-2"],
        setSelectedOrders,
        companyNames,
        isTrashView: false,
        fetchOrders,
        user: { company: COMP_A },
        navigate: vi.fn(),
        t: ((k: string, o?: any) => o?.defaultValue || k) as any,
        getStatusDisplay: (s) => ({ label: s }),
        normalizeStatusCode: (s) => String(s || "").toUpperCase(),
        isCancellationStatus: () => false,
        getApiErrorMessage: (e: any, f: string) => e?.response?.data?.message || f,
      }),
    );

    await act(async () => {
      await result.current.handleBulkStatusUpdate("CONFIRMED");
    });

    expect(window.confirm).not.toHaveBeenCalled();
    expect(result.current.pendingConfirmBulkCount).toBe(2);

    await act(async () => {
      await result.current.confirmPendingBulkStatus("EMPLOYEE");
    });

    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockPost).toHaveBeenCalledWith(
      "/orders-new/bulk/status",
      { orderIds: ["ORD-1"], status: "CONFIRMED", notes: "", confirmationSource: "EMPLOYEE" },
      expect.objectContaining({ _companyId: "comp-a" }),
    );
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining("شركة ب"));
    expect(setSelectedOrders).toHaveBeenCalledWith(["comp-b|ORD-2"]);
    expect(fetchOrders).toHaveBeenCalledTimes(1);
  });

  it("treats 403 silently and names a 500 company above the list", async () => {
    mockGet.mockImplementation((url: string, cfg: any) => {
      if (url === "/orders-new/simple") {
        if (cfg?._companyId === "comp-a") {
          return Promise.resolve({
            data: { success: true, data: [rawOrder("a1", "ORD-A1", "2026-12-10T10:00:00Z", "أحمد")], pagination: { total: 1, pages: 1 } },
          });
        }
        if (cfg?._companyId === "comp-b") {
          return Promise.reject({ response: { status: 403 } });
        }
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });

    const { unmount } = render(
      <MemoryRouter>
        <Orders />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("#ORD-A1").length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/تعذر التحميل من:/)).not.toBeInTheDocument();
    unmount();

    mockQueryCache.clear();
    mockGet.mockImplementation((url: string, cfg: any) => {
      if (url === "/orders-new/simple") {
        if (cfg?._companyId === "comp-a") {
          return Promise.resolve({
            data: { success: true, data: [rawOrder("a1", "ORD-A1", "2026-12-10T10:00:00Z", "أحمد")], pagination: { total: 1, pages: 1 } },
          });
        }
        if (cfg?._companyId === "comp-b") {
          return Promise.reject({ response: { status: 500 } });
        }
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });

    render(
      <MemoryRouter>
        <Orders />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/تعذر التحميل من: شركة ب/)).toBeInTheDocument();
    });
    expect(screen.getAllByText("#ORD-A1").length).toBeGreaterThan(0);
  });

  it("keeps single-company user requests unchanged without selector or _companyId", async () => {
    mockUseAuth.mockReturnValue({
      user: { id: "u1", role: "OWNER", companyId: "comp-a", company: COMP_A, companies: [COMP_A] },
    });
    mockUseWorkCompanies.mockReturnValue({
      mine: [],
      shown: [],
      openId: "comp-a",
      scope: "",
      setScope: vi.fn(),
      feed: null,
    });

    render(
      <MemoryRouter>
        <Orders />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        "/orders-new/simple",
        expect.objectContaining({ params: expect.objectContaining({ page: "1", limit: "20" }) }),
      );
    });

    const listCall = mockGet.mock.calls.find(([url]) => url === "/orders-new/simple");
    expect(listCall?.[1]?._companyId).toBeUndefined();
    expect(screen.queryByRole("combobox", { name: "unifiedInbox.company" })).not.toBeInTheDocument();
  });

  it("prints invoices from multiple companies using job=<companyId>:<ids> with each company's client and settings", async () => {
    mockGet.mockImplementation((url: string, cfg: any) => {
      if (url === "/order-invoice-settings") {
        return Promise.resolve({ data: { success: true, data: { showOrderDate: cfg?._companyId === "comp-a" } } });
      }
      if (url === "/order-invoices/inv-a" && cfg?._companyId === "comp-a") {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              id: "inv-a",
              invoiceNumber: "INV-A",
              printCount: 0,
              companyName: "شركة أ",
              companyLogo: "logo-a.png",
              customerName: "عميل أ",
              paymentStatus: "PENDING",
              currency: "EGP",
              subtotal: 100, tax: 0, shipping: 0, discount: 0, totalAmount: 100,
              order: { orderNumber: "ORD-A", orderItems: [{ productName: "منتج أ", quantity: 1, price: 100, total: 100 }] },
            },
          },
        });
      }
      if (url === "/order-invoices/inv-b" && cfg?._companyId === "comp-b") {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              id: "inv-b",
              invoiceNumber: "INV-B",
              printCount: 0,
              companyName: "شركة ب",
              companyLogo: "logo-b.png",
              customerName: "عميل ب",
              paymentStatus: "PENDING",
              currency: "SAR",
              subtotal: 200, tax: 0, shipping: 0, discount: 0, totalAmount: 200,
              order: { orderNumber: "ORD-B", orderItems: [{ productName: "منتج ب", quantity: 1, price: 200, total: 200 }] },
            },
          },
        });
      }
      return Promise.resolve({ data: { success: true, data: null } });
    });

    render(
      <MemoryRouter initialEntries={["/orders/invoices/print-multiple?job=comp-a:inv-a&job=comp-b:inv-b"]}>
        <PrintMultipleInvoices />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("منتج أ")).toBeInTheDocument();
      expect(screen.getByText("منتج ب")).toBeInTheDocument();
      expect(mockPost).toHaveBeenCalledWith(
        "/order-invoices/inv-a/print",
        undefined,
        expect.objectContaining({ _companyId: "comp-a" }),
      );
      expect(mockPost).toHaveBeenCalledWith(
        "/order-invoices/inv-b/print",
        undefined,
        expect.objectContaining({ _companyId: "comp-b" }),
      );
    });
    expect(mockGet).toHaveBeenCalledWith(
      "/order-invoice-settings",
      expect.objectContaining({ _companyId: "comp-a" }),
    );
    expect(mockGet).toHaveBeenCalledWith(
      "/order-invoice-settings",
      expect.objectContaining({ _companyId: "comp-b" }),
    );
  });

  it("keeps ticked orders ticked when a live event reloads the list", async () => {
    const handlers = new Map<string, () => void>();
    const feed = { on: vi.fn((event: string, handler: () => void) => handlers.set(event, handler)), off: vi.fn() };
    const work = { mine: [COMP_A, COMP_B], shown: [COMP_A, COMP_B], openId: "comp-a", scope: "", setScope: vi.fn(), feed };
    mockUseWorkCompanies.mockReturnValue(work);
    let rowsOfA = [rawOrder("a1", "ORD-100", "2026-12-10T10:00:00Z")];
    mockGet.mockImplementation((url: string, cfg: any) => {
      if (url !== "/orders-new/simple") return Promise.resolve({ data: { success: true, data: [] } });
      const data = cfg?._companyId === "comp-a" ? rowsOfA : [rawOrder("b1", "ORD-100", "2026-12-09T10:00:00Z")];
      return Promise.resolve({ data: { success: true, data, pagination: { total: data.length, pages: 1 } } });
    });

    render(<MemoryRouter initialEntries={["/orders"]}><Orders /></MemoryRouter>);
    const boxes = await screen.findAllByRole("checkbox", { name: /orders.selectOrder/ });
    act(() => boxes[0]!.click());
    const ticked = () => screen.getAllByRole("checkbox", { name: /orders.selectOrder/ }).filter((box) => (box as HTMLInputElement).checked).length;
    // The table and the phone list both show the order; the other company's ORD-100 stays free.
    expect(ticked()).toBe(2);

    rowsOfA = [rawOrder("a2", "ORD-200", "2026-12-11T10:00:00Z"), ...rowsOfA];
    act(() => handlers.get("order:created")!());
    await waitFor(() => expect(screen.getAllByText(/ORD-200/).length).toBeGreaterThan(0));
    expect(ticked()).toBe(2);
  });
});
