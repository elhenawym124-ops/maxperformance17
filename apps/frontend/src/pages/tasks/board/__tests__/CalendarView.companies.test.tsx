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

import CalendarView from "../../CalendarView";

interface FetchCall {
  url: string;
  companyId: string | undefined;
}

const makeResponse = (body: unknown, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response);

const todayMiddayIso = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0).toISOString();
};

const headerCompanyId = (init?: RequestInit): string | undefined => {
  if (!init?.headers) return undefined;
  return (init.headers as Record<string, string>)["X-Company-Id"];
};

const renderCalendar = () =>
  render(
    <MemoryRouter>
      <CalendarView />
    </MemoryRouter>,
  );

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

  const dueDate = todayMiddayIso();
  fetchHandler = (url, _init, companyId) => {
    if (url.includes("/tasks?")) {
      if (companyId === "b") {
        return makeResponse({
          success: true,
          data: [
            {
              id: "tb1",
              title: "موعد فلورا",
              description: "وصف فلورا",
              status: "IN_PROGRESS",
              priority: "HIGH",
              dueDate,
              assignedToName: "منى",
              projectName: "مشروع ب",
              progress: 40,
            },
          ],
        });
      }
      return makeResponse({
        success: true,
        data: [
          {
            id: "ta1",
            title: "موعد سوان",
            description: "وصف سوان",
            status: "PENDING",
            priority: "MEDIUM",
            dueDate,
            assignedToName: "أحمد",
            projectName: "مشروع أ",
            progress: 10,
          },
        ],
      });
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
    calls.push({ url, companyId });
    return fetchHandler(url, init, companyId);
  }) as typeof fetch;
});

afterEach(() => {
  cleanup();
});

describe("CalendarView multi-company support", () => {
  it("joins tasks across companies, sets title on month cells, shows tag & ?co= link in modal and day view", async () => {
    renderCalendar();

    const floraBtn = await screen.findByRole("button", { name: "موعد فلورا" });
    const swanBtn = screen.getByRole("button", { name: "موعد سوان" });

    expect(floraBtn.getAttribute("title")).toBe("موعد فلورا — فلورا");
    expect(swanBtn.getAttribute("title")).toBe("موعد سوان — سوان");

    await waitFor(() => {
      const userSelect = screen.getByTitle("تصفية حسب المسؤول");
      const options = within(userSelect).getAllByRole("option").map((o) => o.textContent);
      expect(options.filter((text) => text === "مشترك واحد")).toHaveLength(1);
      expect(options).toContain("أحمد أ");
      expect(options).toContain("منى ب");
    });

    fireEvent.click(floraBtn);
    const detailLink = await screen.findByRole("link", { name: "عرض التفاصيل" });
    expect(detailLink.getAttribute("href")).toBe("/tasks/tb1?co=b");
    expect(screen.getAllByText("فلورا").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "إغلاق" }));
    fireEvent.click(screen.getByRole("button", { name: "يومي" }));
    expect(await screen.findByText("موعد فلورا")).toBeInTheDocument();
    expect(screen.getAllByText("فلورا").length).toBeGreaterThan(0);
    expect(screen.getAllByText("سوان").length).toBeGreaterThan(0);
  });

  it("closes an open task modal when scope hides its company", async () => {
    renderCalendar();

    fireEvent.click(await screen.findByRole("button", { name: "موعد فلورا" }));
    expect(await screen.findByText("تفاصيل المهمة")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "unifiedInbox.company" }), {
      target: { value: "a" },
    });

    await waitFor(() => {
      expect(screen.queryByText("تفاصيل المهمة")).toBeNull();
    });
  });

  it("keeps 403 silent, names 500 above the calendar, and toasts only when all fail", async () => {
    const baseHandler = fetchHandler;
    fetchHandler = (url, init, companyId) => {
      if (url.includes("/tasks?") && companyId === "b") {
        return makeResponse({ error: "forbidden" }, 403);
      }
      return baseHandler(url, init, companyId);
    };

    const { unmount } = renderCalendar();
    await screen.findByRole("button", { name: "موعد سوان" });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(toastMock.error).not.toHaveBeenCalled();
    unmount();

    fetchHandler = (url, init, companyId) => {
      if (url.includes("/tasks?") && companyId === "b") {
        return makeResponse({ error: "boom" }, 500);
      }
      return baseHandler(url, init, companyId);
    };

    const { unmount: unmountPartial } = renderCalendar();
    await screen.findByRole("button", { name: "موعد سوان" });
    expect(screen.getByRole("alert")).toHaveTextContent("تعذر التحميل من: فلورا");
    expect(toastMock.error).not.toHaveBeenCalled();
    unmountPartial();

    fetchHandler = (url, init, companyId) => {
      if (url.includes("/tasks?")) {
        return makeResponse({ error: "فشل الخادم" }, 500);
      }
      return baseHandler(url, init, companyId);
    };

    renderCalendar();
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("تعذر التحميل من: سوان، فلورا");
      expect(toastMock.error).toHaveBeenCalled();
    });
  });

  it("sends no X-Company-Id and hides selector for single-company or AFFILIATE users", async () => {
    authState.user = {
      id: "u-me",
      role: "OWNER",
      companyId: "a",
      company: { id: "a", name: "سوان" },
      companies: [{ id: "a", name: "سوان", role: "OWNER", isActive: true }],
    };

    const { unmount } = renderCalendar();
    const swanBtn = await screen.findByRole("button", { name: "موعد سوان" });
    expect(swanBtn.getAttribute("title")).toBeNull();
    fireEvent.click(swanBtn);
    expect((await screen.findByRole("link", { name: "عرض التفاصيل" })).getAttribute("href")).toBe("/tasks/ta1");
    expect(screen.queryByRole("combobox", { name: "unifiedInbox.company" })).toBeNull();
    expect(calls.every((c) => c.companyId === undefined)).toBe(true);
    unmount();

    calls = [];
    authState.user = {
      id: "u-me",
      role: "AFFILIATE",
      companyId: "a",
      company: { id: "a", name: "سوان" },
      companies: [
        { id: "a", name: "سوان", role: "AFFILIATE", isActive: true },
        { id: "b", name: "فلورا", role: "OWNER", isActive: true },
      ],
    };

    renderCalendar();
    const affiliateBtn = await screen.findByRole("button", { name: "موعد سوان" });
    fireEvent.click(affiliateBtn);
    expect((await screen.findByRole("link", { name: "عرض التفاصيل" })).getAttribute("href")).toBe("/tasks/ta1");
    expect(screen.queryByRole("combobox", { name: "unifiedInbox.company" })).toBeNull();
    expect(calls.every((c) => c.companyId === undefined)).toBe(true);
  });
});
