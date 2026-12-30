import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import arDict from "../../../../locales/ar/sections/preparationExits.json";
import { apiClient } from "../../../../services/apiClient";
import PreparationExitsPage from "../PreparationExitsPage";
import type { PreparationExitsResponse } from "../preparationExitsApi";

const lookupTranslation = (key: string, params?: Record<string, unknown>) => {
  const path = key.replace(/^preparationExits\./, "").split(".");
  let current: unknown = arDict;
  for (const part of path) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  if (typeof current !== "string") return key;
  return current.replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
    params && name in params ? String(params[name]) : "",
  );
};

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      lookupTranslation(key, params),
    i18n: { language: "ar", dir: () => "rtl" },
  }),
}));

jest.mock("../../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ user: { companyId: "company-1" } }),
}));

jest.mock("sonner", () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  },
}));

jest.mock("../../../../services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

jest.mock("../exportExits", () => ({
  buildExitsExportRows: jest.fn(() => []),
  downloadExitsWorkbook: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@base-ui/react/alert-dialog", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const OpenCtx = ReactActual.createContext(false);

  const Root = ({
    open,
    children,
  }: {
    open?: boolean;
    children?: React.ReactNode;
  }) =>
    ReactActual.createElement(
      OpenCtx.Provider,
      { value: Boolean(open) },
      children,
    );

  const Portal = ({ children }: { children?: React.ReactNode }) =>
    ReactActual.createElement(ReactActual.Fragment, null, children);

  const Backdrop = () => null;

  const Popup = ({
    children,
    ...props
  }: React.HTMLAttributes<HTMLDivElement>) => {
    const isOpen = ReactActual.useContext(OpenCtx);
    if (!isOpen) return null;
    return ReactActual.createElement(
      "div",
      { role: "alertdialog", ...props },
      children,
    );
  };

  const Title = ({
    children,
    ...props
  }: React.HTMLAttributes<HTMLHeadingElement>) =>
    ReactActual.createElement("h2", props, children);

  const Description = ({
    children,
    ...props
  }: React.HTMLAttributes<HTMLParagraphElement>) =>
    ReactActual.createElement("p", props, children);

  const Close = ({
    render: renderFn,
    children,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    render?: (p: React.ButtonHTMLAttributes<HTMLButtonElement>) => React.ReactElement;
  }) => {
    if (typeof renderFn === "function") {
      return renderFn({ ...props, children });
    }
    return ReactActual.createElement("button", { type: "button", ...props }, children);
  };

  const Trigger = ({
    children,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement>) =>
    ReactActual.createElement("button", { type: "button", ...props }, children);

  return {
    AlertDialog: {
      Root,
      Portal,
      Backdrop,
      Popup,
      Title,
      Description,
      Close,
      Trigger,
    },
  };
});

const mockGet = apiClient.get as jest.MockedFunction<typeof apiClient.get>;
const mockPost = apiClient.post as jest.MockedFunction<typeof apiClient.post>;

const sampleResponse: PreparationExitsResponse = {
  inQueue: 18,
  total: 3,
  truncated: false,
  customStatuses: [],
  groups: [
    { key: "to_confirm", count: 1, auto: 0 },
    { key: "cancelled", count: 1, auto: 1 },
    { key: "shipped", count: 1, auto: 1 },
  ],
  stages: [{ code: "PREPARING", count: 3 }],
  actors: [
    { key: "u1", name: "أحمد علي", kind: "person", count: 1 },
    { key: "carrier:turbo", name: "تيربو", kind: "carrier", count: 1 },
    { key: "system", name: "system", kind: "system", count: 1 },
  ],
  rows: [
    {
      id: "row-1",
      orderNumber: "ORD-101",
      customerName: "سارة محمد",
      customerPhone: "01000000001",
      group: "to_confirm",
      fromStage: "PREPARING",
      toStatus: "CONFIRMED",
      at: "2026-12-28T16:40:00.000Z",
      by: { name: "أحمد علي", kind: "person" },
      reason: "العميل طلب تغيير المقاس",
      nowStatus: "CONFIRMED",
      trackingNumber: null,
      canReturn: true,
      moves: [
        {
          from: "PENDING_PREPARATION",
          to: "PREPARING",
          at: "2026-12-28T14:00:00.000Z",
          by: { name: "محمد", kind: "person" },
          reason: null,
        },
        {
          from: "PREPARING",
          to: "CONFIRMED",
          at: "2026-12-28T16:40:00.000Z",
          by: { name: "أحمد علي", kind: "person" },
          reason: "العميل طلب تغيير المقاس",
        },
      ],
    },
    {
      id: "row-2",
      orderNumber: "ORD-102",
      customerName: "منى حسن",
      customerPhone: "01000000002",
      group: "shipped",
      fromStage: "READY",
      toStatus: "SHIPPED",
      at: "2026-12-28T17:10:00.000Z",
      by: { name: "تيربو", kind: "carrier" },
      reason: null,
      nowStatus: "SHIPPED",
      trackingNumber: "TRK-99",
      canReturn: false,
      moves: [],
    },
    {
      id: "row-3",
      orderNumber: "ORD-103",
      customerName: "كريم سمير",
      customerPhone: "01000000003",
      group: "cancelled",
      fromStage: "ON_HOLD_PREP",
      toStatus: "CANCELLED",
      at: "2026-12-28T18:00:00.000Z",
      by: { name: "rule", kind: "rule" },
      reason: "انتهت المهلة",
      nowStatus: "CANCELLED",
      trackingNumber: null,
      canReturn: true,
      moves: [],
    },
  ],
  pagination: { total: 3, page: 1, limit: 25, pages: 1 },
};

function renderPage(initialEntry = "/orders/preparation/exits") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <PreparationExitsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PreparationExitsPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue({ data: { data: sampleResponse } } as never);
  });

  it("renders title, in-queue link, groups, actors, and status labels", async () => {
    renderPage();

    expect(await screen.findAllByText("ORD-101")).not.toHaveLength(0);
    expect(screen.getByRole("heading", { name: "الطلبات راحت فين" })).toBeInTheDocument();

    const inQueueLink = screen.getByRole("link", { name: /في التجهيز دلوقتي/ });
    expect(inQueueLink).toHaveAttribute("href", "/orders/preparation");
    expect(inQueueLink).toHaveTextContent("18");

    expect(screen.getAllByText("رجعت للتأكيد").length).toBeGreaterThan(0);
    expect(screen.getAllByText("مع شركة الشحن").length).toBeGreaterThan(0);
    expect(screen.getAllByText("أحمد علي").length).toBeGreaterThan(0);
    expect(screen.getAllByText("تيربو").length).toBeGreaterThan(0);
    expect(screen.getAllByText("قاعدة تلقائية").length).toBeGreaterThan(0);
    expect(screen.getAllByText("تلقائي").length).toBeGreaterThan(0);

    const orderLinks = screen.getAllByRole("link", { name: "فتح الطلب" });
    expect(orderLinks[0]).toHaveAttribute("href", "/orders/ORD-101");
  });

  it("updates query with group when clicking a group chip/row", async () => {
    renderPage();
    await screen.findAllByText("ORD-101");

    const buttons = screen.getAllByRole("button", { name: /اتلغت/ });
    fireEvent.click(buttons[0] as HTMLElement);

    await waitFor(() => {
      const lastCall = mockGet.mock.calls[mockGet.mock.calls.length - 1];
      expect(lastCall?.[1]?.params).toMatchObject({ group: "cancelled" });
    });
  });

  it("debounces search, hides period/groups, and shows in_queue link", async () => {
    const searchResponse: PreparationExitsResponse = {
      inQueue: 18,
      total: 1,
      truncated: false,
      customStatuses: [],
      groups: [],
      stages: [],
      actors: [],
      rows: [
        {
          id: "row-q",
          orderNumber: "ORD-777",
          customerName: "علي",
          customerPhone: "01000000777",
          group: "in_queue",
          fromStage: "PREPARING",
          toStatus: null,
          at: null,
          by: null,
          reason: null,
          nowStatus: "PREPARING",
          trackingNumber: null,
          canReturn: false,
          moves: [],
        },
      ],
      pagination: { total: 1, page: 1, limit: 25, pages: 1 },
    };

    renderPage();
    await screen.findAllByText("ORD-101");

    mockGet.mockResolvedValue({ data: { data: searchResponse } } as never);
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "ORD-777" } });

    await waitFor(
      () => {
        const lastCall = mockGet.mock.calls[mockGet.mock.calls.length - 1];
        expect(lastCall?.[1]?.params).toEqual({
          q: "ORD-777",
          page: 1,
          limit: 25,
        });
      },
      { timeout: 1500 },
    );

    expect(await screen.findAllByText("موجود في التجهيز")).not.toHaveLength(0);
    const prepLinks = screen.getAllByRole("link", { name: "افتحه في التجهيز" });
    expect(prepLinks[0]).toHaveAttribute(
      "href",
      "/orders/preparation?search=ORD-777",
    );
    expect(screen.queryByRole("button", { name: "7 أيام" })).not.toBeInTheDocument();
  });

  it("keeps the period while fewer than three characters are typed", async () => {
    renderPage();
    await screen.findAllByText("ORD-101");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "OR" } });
    await new Promise((resolve) => setTimeout(resolve, 450));

    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "7 أيام" })).toBeInTheDocument();
  });

  it("shows the company's own status names instead of codes", async () => {
    mockGet.mockResolvedValue({
      data: {
        data: {
          ...sampleResponse,
          customStatuses: [{ code: "WITH_THE_CAPTAIN", name: "مع الكابتن" }],
          rows: [{ ...sampleResponse.rows[1], nowStatus: "WITH_THE_CAPTAIN" }],
        },
      },
    } as never);
    renderPage();
    expect(await screen.findAllByText("مع الكابتن")).not.toHaveLength(0);
  });

  it("focuses search input when pressing '/' outside inputs", async () => {
    renderPage();
    await screen.findAllByText("ORD-101");

    const input = screen.getByRole("searchbox");
    expect(input).not.toHaveFocus();

    fireEvent.keyDown(window, { key: "/" });
    expect(input).toHaveFocus();
  });

  it("expands movement history when clicking row chevron", async () => {
    renderPage();
    await screen.findAllByText("ORD-101");

    const toggleButtons = screen.getAllByRole("button", {
      name: "عرض سجل الحركات",
    });
    fireEvent.click(toggleButtons[0] as HTMLElement);

    expect(await screen.findAllByText("محمد")).not.toHaveLength(0);
  });

  it("opens confirm dialog and posts bulk return status with toast feedback", async () => {
    mockPost.mockResolvedValue({
      data: {
        data: {
          totalRequested: 1,
          successCount: 1,
          results: [{ id: "ORD-101", success: true }],
        },
      },
    } as never);

    renderPage();
    await screen.findAllByText("ORD-101");

    const returnButtons = screen.getAllByRole("button", {
      name: "رجّعه للتجهيز",
    });
    fireEvent.click(returnButtons[0] as HTMLElement);

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("رجّع 1 طلب للتجهيز؟")).toBeInTheDocument();

    const reasonInput = within(dialog).getByLabelText("سبب الإرجاع (اختياري)");
    fireEvent.change(reasonInput, { target: { value: "إعادة تجهيز" } });

    fireEvent.click(within(dialog).getByRole("button", { name: "رجّعهم" }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/orders-new/bulk/status", {
        orderIds: ["ORD-101"],
        status: "CONFIRMED",
        notes: "إعادة تجهيز",
      });
    });

    expect(toast.success).toHaveBeenCalledWith("تم إرجاع 1 طلب للتجهيز");
  });

  it("shows empty period, empty search, and error retry states", async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        data: {
          inQueue: 0,
          total: 0,
          truncated: false,
          customStatuses: [],
          groups: [],
          stages: [],
          actors: [],
          rows: [],
          pagination: { total: 0, page: 1, limit: 25, pages: 0 },
        },
      },
    } as never);

    const { unmount } = renderPage();
    expect(
      await screen.findByText("مفيش طلبات خرجت من التجهيز في الفترة دي"),
    ).toBeInTheDocument();
    unmount();

    mockGet.mockResolvedValueOnce({
      data: {
        data: {
          inQueue: 0,
          total: 0,
          truncated: false,
          customStatuses: [],
          groups: [],
          stages: [],
          actors: [],
          rows: [],
          pagination: { total: 0, page: 1, limit: 25, pages: 0 },
        },
      },
    } as never);

    const searchView = renderPage("/orders/preparation/exits?q=999999");
    expect(await screen.findByText("مفيش طلب بالرقم ده")).toBeInTheDocument();
    searchView.unmount();

    mockGet.mockRejectedValueOnce(new Error("Network error"));
    renderPage();
    expect(await screen.findByText("تعذر تحميل البيانات")).toBeInTheDocument();
    mockGet.mockResolvedValueOnce({ data: { data: sampleResponse } } as never);
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(await screen.findAllByText("ORD-101")).not.toHaveLength(0);
  });
});
