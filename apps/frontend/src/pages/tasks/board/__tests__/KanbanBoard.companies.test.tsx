// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

interface MockCompany {
  id: string;
  name: string;
  role: string;
  isActive?: boolean;
}

const authState = vi.hoisted(() => ({
  user: {
    id: "u-me",
    role: "OWNER",
    companyId: "a",
    company: { id: "a", name: "سوان" },
    companies: [
      { id: "a", name: "سوان", role: "OWNER", isActive: true },
      { id: "b", name: "فلورا", role: "OWNER", isActive: true },
    ] as MockCompany[],
  },
}));

const toastMock = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
}));

const tokenManagerMock = vi.hoisted(() => ({
  getAccessToken: () => "tok",
}));

vi.mock("../../../../hooks/useAuthSimple", async () => {
  const { createContext } = await import("react");
  return {
    AuthContext: createContext(undefined),
    useOptionalAuth: () => ({ user: authState.user }),
    useAuth: () => ({ user: authState.user }),
  };
});

vi.mock("../../../../services/companyFeed", () => ({
  openCompanyFeed: () => ({ on: vi.fn(), off: vi.fn(), close: vi.fn() }),
}));

const i18nMock = vi.hoisted(() => ({
  t: (key: string) => key,
  i18n: { language: "ar" },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => i18nMock,
}));

vi.mock("sonner", () => ({
  toast: toastMock,
}));

vi.mock("../../../../utils/tokenManager", () => ({
  __esModule: true,
  default: tokenManagerMock,
  tokenManager: tokenManagerMock,
}));

import KanbanBoard from "../../KanbanBoard";

interface FetchCall {
  url: string;
  method: string;
  companyId: string | undefined;
}

const makeResponse = (body: unknown, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response);

const headerCompanyId = (init?: RequestInit): string | undefined => {
  if (!init?.headers) return undefined;
  const headers = init.headers as Record<string, string>;
  return headers["X-Company-Id"];
};

const emptyColumns = () => ({
  PENDING: [],
  IN_PROGRESS: [],
  IN_REVIEW: [],
  ON_HOLD: [],
  COMPLETED: [],
  CANCELLED: [],
});

const renderBoard = () =>
  render(
    <MemoryRouter>
      <KanbanBoard />
    </MemoryRouter>,
  );

const makeTask = (id: string, title: string, createdAt: string, status = "PENDING", assignee: { id: string; firstName: string; lastName: string } | null = null) => ({
  id,
  title,
  description: "",
  status,
  priority: "MEDIUM",
  assignee,
  dueDate: null,
  subtasksCount: 0,
  completedSubtasks: 0,
  commentsCount: 0,
  attachmentsCount: 0,
  createdAt,
});

let calls: FetchCall[] = [];
let fetchHandler: (url: string, init: RequestInit | undefined, companyId: string | undefined) => Promise<Response>;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  calls = [];
  authState.user = {
    id: "u-me",
    role: "OWNER",
    companyId: "a",
    company: { id: "a", name: "سوان" },
    companies: [
      { id: "a", name: "سوان", role: "OWNER", isActive: true },
      { id: "b", name: "فلورا", role: "OWNER", isActive: true },
    ],
  };

  fetchHandler = (url, _init, companyId) => {
    if (url.includes("/tasks/kanban")) {
      if (companyId === "b") {
        return makeResponse({
          success: true,
          data: {
            ...emptyColumns(),
            PENDING: [makeTask("b1", "مهمة فلورا الجديدة", "2026-12-10T12:00:00Z")],
          },
        });
      }
      return makeResponse({
        success: true,
        data: {
          ...emptyColumns(),
          PENDING: [makeTask("a1", "مهمة سوان القديمة", "2026-12-09T12:00:00Z")],
        },
      });
    }
    if (url.endsWith("/projects")) {
      return makeResponse({
        success: true,
        data: companyId === "b"
          ? [{ id: "p-b", name: "مشروع ب" }]
          : [{ id: "p-a", name: "مشروع أ" }],
      });
    }
    if (url.endsWith("/tasks/running-timer")) {
      return makeResponse({ success: true, data: null });
    }
    if (url.endsWith("/tasks/company-users")) {
      return makeResponse({
        success: true,
        data: companyId === "b"
          ? [
              { id: "u-shared", firstName: "مشترك", lastName: "واحد" },
              { id: "u-b", firstName: "منى", lastName: "ب" },
            ]
          : [
              { id: "u-shared", firstName: "مشترك", lastName: "واحد" },
              { id: "u-a", firstName: "أحمد", lastName: "أ" },
            ],
      });
    }
    return makeResponse({ success: true, data: [] });
  };

  globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const companyId = headerCompanyId(init);
    calls.push({ url, method: init?.method || "GET", companyId });
    return fetchHandler(url, init, companyId);
  }) as typeof fetch;
});

afterEach(() => {
  cleanup();
});

describe("KanbanBoard multi-company support", () => {
  it("joins columns newest-first with tags, company links, project union, and unique assignee union", async () => {
    renderBoard();

    const floraLink = await screen.findByRole("link", { name: "مهمة فلورا الجديدة" });
    const swanLink = screen.getByRole("link", { name: "مهمة سوان القديمة" });

    expect(floraLink.getAttribute("href")).toBe("/tasks/b1?co=b");
    expect(swanLink.getAttribute("href")).toBe("/tasks/a1?co=a");

    // Newest task (Flora) appears before older task (Swan) inside the column.
    expect(
      floraLink.compareDocumentPosition(swanLink) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(screen.getAllByText("فلورا").length).toBeGreaterThan(0);
    expect(screen.getAllByText("سوان").length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getByRole("option", { name: "مشروع أ (سوان)" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "مشروع ب (فلورا)" })).toBeInTheDocument();
    });

    await waitFor(() => {
      const userSelect = screen.getByTitle("تصفية حسب المسؤول");
      const options = within(userSelect).getAllByRole("option").map((o) => o.textContent);
      expect(options.filter((text) => text === "مشترك واحد")).toHaveLength(1);
      expect(options).toContain("أحمد أ");
      expect(options).toContain("منى ب");
    });
  });

  it("moves B's card and runs/stops timer with X-Company-Id B while A is open, and respects per-company roles", async () => {
    authState.user = {
      id: "u-me",
      role: "OWNER",
      companyId: "a",
      company: { id: "a", name: "سوان" },
      companies: [
        { id: "a", name: "سوان", role: "OWNER", isActive: true },
        { id: "b", name: "فلورا", role: "AGENT", isActive: true },
      ],
    };

    const baseHandler = fetchHandler;
    fetchHandler = (url, init, companyId) => {
      if (url.includes("/tasks/kanban")) {
        if (companyId === "b") {
          return makeResponse({
            success: true,
            data: {
              ...emptyColumns(),
              PENDING: [
                makeTask("b-mine", "مهمة فلورا لي", "2026-12-10T12:00:00Z", "PENDING", { id: "u-me", firstName: "أنا", lastName: "" }),
                makeTask("b-other", "مهمة فلورا لغيري", "2026-12-10T11:00:00Z", "PENDING", { id: "u-other", firstName: "غيري", lastName: "" }),
              ],
            },
          });
        }
        return makeResponse({
          success: true,
          data: {
            ...emptyColumns(),
            PENDING: [
              makeTask("a-other", "مهمة سوان لغيري", "2026-12-09T12:00:00Z", "PENDING", { id: "u-other", firstName: "غيري", lastName: "" }),
            ],
          },
        });
      }
      if (url.endsWith("/tasks/b-mine/order")) {
        return makeResponse({ success: true, message: "تم النقل" });
      }
      if (url.endsWith("/tasks/b-mine/time-tracking/start")) {
        return makeResponse({
          success: true,
          data: { id: "timer-b", taskId: "b-mine", task: { title: "مهمة فلورا لي" } },
        });
      }
      if (url.endsWith("/tasks/time-tracking/timer-b/stop")) {
        return makeResponse({ success: true, message: "تم الإيقاف" });
      }
      return baseHandler(url, init, companyId);
    };

    renderBoard();

    const bMineLink = await screen.findByRole("link", { name: "مهمة فلورا لي" });
    const bOtherLink = screen.getByRole("link", { name: "مهمة فلورا لغيري" });
    const aOtherLink = screen.getByRole("link", { name: "مهمة سوان لغيري" });

    // Per-company rights: OWNER in A sees timer on unassigned/other task; AGENT in B only on own task.
    const aOtherCard = aOtherLink.closest("[draggable]") as HTMLElement;
    const bOtherCard = bOtherLink.closest("[draggable]") as HTMLElement;
    const bMineCard = bMineLink.closest("[draggable]") as HTMLElement;
    expect(within(aOtherCard).getByTitle("بدء المؤقت")).toBeInTheDocument();
    expect(within(bOtherCard).queryByTitle("بدء المؤقت")).toBeNull();
    expect(within(bMineCard).getByTitle("بدء المؤقت")).toBeInTheDocument();

    // Drag B's card to IN_PROGRESS column.
    const inProgressHeader = screen.getByRole("heading", { name: "قيد التنفيذ" });
    const inProgressColumn = inProgressHeader.closest("[class*='w-80']") as HTMLElement;
    fireEvent.dragStart(bMineCard, { dataTransfer: { effectAllowed: "" } });
    fireEvent.drop(inProgressColumn, { dataTransfer: {} });

    await waitFor(() => {
      const moveCall = calls.find((c) => c.method === "PUT" && c.url.endsWith("/tasks/b-mine/order"));
      expect(moveCall).toBeDefined();
      expect(moveCall?.companyId).toBe("b");
    });

    // Start then stop timer on B's card; both requests carry X-Company-Id: b.
    fireEvent.click(within(bMineCard).getByTitle("بدء المؤقت"));
    await waitFor(() => {
      const startCall = calls.find((c) => c.method === "POST" && c.url.endsWith("/tasks/b-mine/time-tracking/start"));
      expect(startCall?.companyId).toBe("b");
      expect(screen.getByTitle("إيقاف المؤقت")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTitle("إيقاف المؤقت"));
    await waitFor(() => {
      const stopCall = calls.find((c) => c.method === "PUT" && c.url.endsWith("/tasks/time-tracking/timer-b/stop"));
      expect(stopCall?.companyId).toBe("b");
    });
  });

  it("closes an open delivery gate modal when scope hides its company", async () => {
    const baseHandler = fetchHandler;
    fetchHandler = (url, init, companyId) => {
      if (url.endsWith("/tasks/b1/order")) {
        return makeResponse({ success: false, missingFields: ["changeType"] });
      }
      return baseHandler(url, init, companyId);
    };

    renderBoard();
    const floraLink = await screen.findByRole("link", { name: "مهمة فلورا الجديدة" });
    const floraCard = floraLink.closest("[draggable]") as HTMLElement;
    const completedColumn = screen.getByText("مكتمل").closest("[class*='w-80']") as HTMLElement;

    fireEvent.dragStart(floraCard, { dataTransfer: { effectAllowed: "" } });
    fireEvent.drop(completedColumn, { dataTransfer: {} });

    expect(await screen.findByText(/Delivery Gate/)).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "unifiedInbox.company" }), {
      target: { value: "a" },
    });

    await waitFor(() => {
      expect(screen.queryByText(/Delivery Gate/)).toBeNull();
    });
  });

  it("keeps 403 silent, names 500 above the board, and toasts only when all fail", async () => {
    const baseHandler = fetchHandler;
    fetchHandler = (url, init, companyId) => {
      if (url.includes("/tasks/kanban") && companyId === "b") {
        return makeResponse({ error: "forbidden" }, 403);
      }
      return baseHandler(url, init, companyId);
    };

    const { unmount } = renderBoard();
    await screen.findByRole("link", { name: "مهمة سوان القديمة" });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(toastMock.error).not.toHaveBeenCalled();
    unmount();

    fetchHandler = (url, init, companyId) => {
      if (url.includes("/tasks/kanban") && companyId === "b") {
        return makeResponse({ error: "boom" }, 500);
      }
      return baseHandler(url, init, companyId);
    };

    const { unmount: unmountPartial } = renderBoard();
    await screen.findByRole("link", { name: "مهمة سوان القديمة" });
    expect(screen.getByRole("alert")).toHaveTextContent("تعذر التحميل من: فلورا");
    expect(toastMock.error).not.toHaveBeenCalled();
    unmountPartial();

    fetchHandler = (url, init, companyId) => {
      if (url.includes("/tasks/kanban")) {
        return makeResponse({ error: "فشل الخادم" }, 500);
      }
      return baseHandler(url, init, companyId);
    };

    renderBoard();
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("تعذر التحميل من: سوان، فلورا");
      expect(toastMock.error).toHaveBeenCalled();
    });
  });

  it("sends no X-Company-Id and hides selector for single-company or MERCHANT users", async () => {
    authState.user = {
      id: "u-me",
      role: "OWNER",
      companyId: "a",
      company: { id: "a", name: "سوان" },
      companies: [{ id: "a", name: "سوان", role: "OWNER", isActive: true }],
    };

    const { unmount } = renderBoard();
    const link = await screen.findByRole("link", { name: "مهمة سوان القديمة" });
    expect(link.getAttribute("href")).toBe("/tasks/a1");
    expect(screen.queryByRole("combobox", { name: "unifiedInbox.company" })).toBeNull();
    expect(calls.every((c) => c.companyId === undefined)).toBe(true);
    unmount();

    calls = [];
    authState.user = {
      id: "u-me",
      role: "MERCHANT",
      companyId: "a",
      company: { id: "a", name: "سوان" },
      companies: [
        { id: "a", name: "سوان", role: "MERCHANT", isActive: true },
        { id: "b", name: "فلورا", role: "OWNER", isActive: true },
      ],
    };

    renderBoard();
    const merchantLink = await screen.findByRole("link", { name: "مهمة سوان القديمة" });
    expect(merchantLink.getAttribute("href")).toBe("/tasks/a1");
    expect(screen.queryByRole("combobox", { name: "unifiedInbox.company" })).toBeNull();
    expect(calls.every((c) => c.companyId === undefined)).toBe(true);
  });
});
