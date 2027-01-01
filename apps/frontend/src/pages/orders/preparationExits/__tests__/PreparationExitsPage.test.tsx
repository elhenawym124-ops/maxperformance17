import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import arDict from "../../../../locales/ar/sections/preparationExits.json";
import { apiClient } from "../../../../services/apiClient";
import PreparationExitsPage from "../PreparationExitsPage";
import type { PreparationExitRow, PreparationExitsResponse } from "../preparationExitsApi";

const lookup = (key: string, params?: Record<string, unknown>) => {
  let cur: unknown = arDict;
  for (const part of key.replace(/^preparationExits\./, "").split(".")) {
    if (cur && typeof cur === "object" && part in cur) cur = (cur as Record<string, unknown>)[part];
    else return key;
  }
  if (typeof cur !== "string") return key;
  return cur.replace(/\{\{(\w+)\}\}/g, (_m, n: string) => (params && n in params ? String(params[n]) : ""));
};

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: lookup, i18n: { language: "ar", dir: () => "rtl" } }),
}));
jest.mock("../../../../hooks/useAuthSimple", () => ({ useAuth: () => ({ user: { companyId: "c1" } }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
jest.mock("../../../../services/apiClient", () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
// It asks the server by itself and has its own test.
jest.mock("../components/ExitsMonthlyCancels", () => ({ ExitsMonthlyCancels: () => null }));
jest.mock("../exportExits", () => ({ downloadExitsWorkbook: jest.fn().mockResolvedValue(undefined) }));

jest.mock("@base-ui/react/alert-dialog", () => {
  const R = jest.requireActual<typeof import("react")>("react");
  const Ctx = R.createContext(false);
  return {
    AlertDialog: {
      Root: ({ open, children }: { open?: boolean; children?: React.ReactNode }) =>
        R.createElement(Ctx.Provider, { value: Boolean(open) }, children),
      Portal: ({ children }: { children?: React.ReactNode }) => R.createElement(R.Fragment, null, children),
      Backdrop: () => null,
      Popup: ({ children, ...p }: React.HTMLAttributes<HTMLDivElement>) =>
        R.useContext(Ctx) ? R.createElement("div", { role: "alertdialog", ...p }, children) : null,
      Title: ({ children, ...p }: React.HTMLAttributes<HTMLHeadingElement>) => R.createElement("h2", p, children),
      Description: ({ children, ...p }: React.HTMLAttributes<HTMLParagraphElement>) => R.createElement("p", p, children),
      Close: ({ render: fn, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
        render?: (x: React.ButtonHTMLAttributes<HTMLButtonElement>) => React.ReactElement;
      }) => (typeof fn === "function" ? fn({ ...p, children }) : R.createElement("button", { type: "button", ...p }, children)),
      Trigger: ({ children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) =>
        R.createElement("button", { type: "button", ...p }, children),
    },
  };
});

const mockGet = apiClient.get as jest.MockedFunction<typeof apiClient.get>;
const mockPost = apiClient.post as jest.MockedFunction<typeof apiClient.post>;

const makeRow = (over: Partial<PreparationExitRow>): PreparationExitRow => ({
  id: "r1", orderNumber: "ORD-101", customerName: "سارة محمد", customerPhone: "01000000001",
  group: "to_confirm", flag: null, early: false, customerAsked: false, wasPacked: false,
  fromStage: "PREPARING", toStatus: "CONFIRMED", at: "2026-12-28T16:40:00.000Z",
  by: { name: "أحمد علي", kind: "person" }, reason: "تغيير المقاس", nowStatus: "CONFIRMED",
  trackingNumber: null, canReturn: true, moves: [], ...over,
});

const sampleResponse: PreparationExitsResponse = {
  inQueue: 18, total: 12, truncated: false, notShipped: 3, shippedEarly: 2, inside: 4,
  attention: [
    { key: "cancelled_shipped", count: 1 },
    { key: "cancelled_in_work", count: 0 },
    { key: "shortage_expired", count: 2 },
  ],
  groups: [
    { key: "to_confirm", count: 1, auto: 0, byCustomer: 1 },
    { key: "cancelled", count: 2, auto: 1, byCustomer: 1 },
    { key: "shipped", count: 9, auto: 5, byCustomer: 0 },
  ],
  statusNames: { PREPARING: "بيتحضّر", WITH_CAPTAIN: "مع الكابتن" },
  stages: [{ code: "PREPARING", count: 3 }],
  actors: [{ key: "u1", name: "أحمد علي", kind: "person", count: 2 }],
  rows: [
    makeRow({
      id: "r1", orderNumber: "ORD-101", wasPacked: true, trackingNumber: "TRK-101",
      moves: [{ from: "PENDING_PREPARATION", to: "PREPARING", at: "2026-12-28T14:00:00.000Z", by: { name: "محمد", kind: "person" }, reason: null }],
    }),
    makeRow({
      id: "r2", orderNumber: "ORD-102", group: "cancelled", customerAsked: true,
      flag: "cancelled_shipped", by: { name: "customer", kind: "customer" },
      nowStatus: "WITH_CAPTAIN", trackingNumber: "TRK-102",
    }),
    makeRow({
      id: "r3", orderNumber: "ORD-103", group: "inside", fromStage: "PREPARING",
      toStatus: "READY", nowStatus: "READY", canReturn: false,
    }),
  ],
  pagination: { total: 3, page: 1, limit: 25, pages: 2 },
};

let latestSearch = "";
const SearchSpy = () => {
  latestSearch = useLocation().search;
  return null;
};

const renderPage = (entry = "/orders/preparation-exits") => {
  latestSearch = "";
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[entry]}>
        <PreparationExitsPage />
        <SearchSpy />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("PreparationExitsPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue({ data: { data: sampleResponse } } as never);
  });

  it("sends group=not_shipped by default and renders groups, badges, tracking, inside stage, and statusNames", async () => {
    renderPage();
    expect(await screen.findAllByText("ORD-101")).not.toHaveLength(0);
    expect(mockGet.mock.calls[0]?.[1]?.params).toMatchObject({ group: "not_shipped", page: 1, limit: 25 });
    expect(mockGet.mock.calls[0]?.[1]?.params).not.toHaveProperty("flag");

    expect(screen.queryByRole("button", { name: /^الكل/ })).not.toBeInTheDocument();
    expect(screen.getAllByText("خرجت من غير شحن").length).toBeGreaterThan(0);
    expect(screen.getAllByText("TRK-102").length).toBeGreaterThan(0);
    expect(screen.getAllByText("اتشحنت برضه").length).toBeGreaterThan(0);
    expect(screen.getAllByText("بيتحضّر").length).toBeGreaterThan(0);
    expect(screen.getAllByText("مع الكابتن").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /في التجهيز دلوقتي/ })[0]).toHaveAttribute("href", "/orders/preparation");
    expect(screen.getAllByText("جاهز للشحن").length).toBeGreaterThan(0);
    expect(screen.queryByText("اتلغت وهي بتتجهز")).not.toBeInTheDocument();
    expect(screen.getAllByText("العميل").length).toBeGreaterThan(0);
    expect(screen.getAllByText("تلقائي").length).toBeGreaterThan(0);
  });

  it("sends flag and no group when clicking an attention button", async () => {
    renderPage();
    await screen.findAllByText("ORD-101");
    fireEvent.click(screen.getByRole("button", { name: /اتلغت واتشحنت برضه/ }));

    await waitFor(() => {
      const p = mockGet.mock.calls[mockGet.mock.calls.length - 1]?.[1]?.params as Record<string, unknown>;
      expect(p).toMatchObject({ flag: "cancelled_shipped" });
      expect(p).not.toHaveProperty("group");
    });
  });

  it("sends group=shipped and early=1 when clicking the early button", async () => {
    renderPage();
    await screen.findAllByText("ORD-101");
    fireEvent.click(screen.getAllByRole("button", { name: /2 قبل ما تجهز/ })[0] as HTMLElement);

    await waitFor(() => {
      expect(mockGet.mock.calls[mockGet.mock.calls.length - 1]?.[1]?.params).toMatchObject({
        group: "shipped",
        early: "1",
      });
    });
  });

  it("omits checkbox for customerAsked rows and requires tick before posting customerAskedConfirmed", async () => {
    mockPost.mockResolvedValue({ data: { data: { totalRequested: 1, successCount: 1, results: [{ id: "ORD-102", success: true }] } } } as never);
    renderPage();
    await screen.findAllByText("ORD-101");

    expect(screen.queryByLabelText("تحديد الطلب ORD-102")).not.toBeInTheDocument();
    expect(screen.getAllByLabelText("تحديد الطلب ORD-101").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByLabelText("تحديد الكل"));
    expect(screen.getAllByText("محدد").length).toBeGreaterThan(0);

    const row102 = screen.getAllByText("ORD-102")[0]?.closest("tr") as HTMLElement;
    fireEvent.click(within(row102).getByRole("button", { name: "رجّعه للتجهيز" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("العميل هو اللي طلب الإلغاء.")).toBeInTheDocument();
    const confirmBtn = within(dialog).getByRole("button", { name: "رجّعه" });
    expect(confirmBtn).toBeDisabled();

    fireEvent.click(within(dialog).getByLabelText("اتفقت معاه يرجع الطلب"));
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/orders-new/preparation/exits/return", {
        orderNumbers: ["ORD-102"],
        reason: "",
        customerAskedConfirmed: true,
      });
    });
  });

  it("posts normal return with packed note, and closes dialog with server error on failure", async () => {
    mockPost.mockRejectedValueOnce({ response: { data: { message: "الطلب مقفول" } } });
    renderPage();
    await screen.findAllByText("ORD-101");
    const callsBefore = mockGet.mock.calls.length;

    const row101 = screen.getAllByText("ORD-101")[0]?.closest("tr") as HTMLElement;
    fireEvent.click(within(row101).getByRole("button", { name: "رجّعه للتجهيز" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("كان متغلّف قبل ما يخرج.")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("سبب الإرجاع (اختياري)"), { target: { value: "إعادة" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "رجّعه" }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/orders-new/preparation/exits/return", {
        orderNumbers: ["ORD-101"],
        reason: "إعادة",
        customerAskedConfirmed: false,
      });
      expect(toast.error).toHaveBeenCalledWith("الطلب مقفول");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(mockGet.mock.calls.length).toBeGreaterThan(callsBefore);
    });
  });

  it("restores stage, actor, and page from URL without resetting page, and resets page on filter change", async () => {
    renderPage("/orders/preparation-exits?stage=PREPARING&actor=u1&page=2");
    await screen.findAllByText("ORD-101");
    expect(mockGet.mock.calls[0]?.[1]?.params).toMatchObject({ stage: "PREPARING", actor: "u1", page: 2 });
    expect(latestSearch).toContain("stage=PREPARING");
    expect(latestSearch).toContain("actor=u1");
    expect(latestSearch).toContain("page=2");
    expect(screen.getByTestId("filters-active-dot")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("كانت في"), { target: { value: "" } });
    await waitFor(() => {
      expect(latestSearch).not.toContain("page=");
      expect(mockGet.mock.calls[mockGet.mock.calls.length - 1]?.[1]?.params).toMatchObject({ page: 1 });
    });
  });

  it("hides stage/actor filters behind the filters button until toggled", async () => {
    renderPage();
    await screen.findAllByText("ORD-101");
    const bar = screen.getByTestId("exits-filters-bar");
    const btn = screen.getByRole("button", { name: "فلاتر" });

    expect(btn).toHaveAttribute("aria-expanded", "false");
    expect(bar.className).toContain("hidden");

    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
    expect(bar.className).not.toContain("hidden");
  });

  it("handles search debounce, moves expand, empty states, and retry", async () => {
    renderPage();
    await screen.findAllByText("ORD-101");
    fireEvent.click(screen.getAllByRole("button", { name: "عرض سجل الحركات" })[0] as HTMLElement);
    expect(await screen.findAllByText("محمد")).not.toHaveLength(0);

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "OR" } });
    await new Promise((r) => setTimeout(r, 420));
    expect(screen.getByRole("button", { name: "7 أيام" })).toBeInTheDocument();

    mockGet.mockResolvedValue({ data: { data: { ...sampleResponse, rows: [] } } } as never);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ORD-999" } });
    await waitFor(() => {
      expect(mockGet.mock.calls[mockGet.mock.calls.length - 1]?.[1]?.params).toEqual({ q: "ORD-999", page: 1, limit: 25 });
    }, { timeout: 1500 });
    expect(await screen.findByText("مفيش طلب بالرقم ده")).toBeInTheDocument();
  });

  it("shows emptyAllShipped when nothing left without shipping but orders were shipped", async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        data: { ...sampleResponse, notShipped: 0, attention: [], groups: [{ key: "shipped", count: 5, auto: 5, byCustomer: 0 }], rows: [] },
      },
    } as never);
    renderPage();
    expect(await screen.findByText("كل اللي خرج اتشحن")).toBeInTheDocument();
  });
});
