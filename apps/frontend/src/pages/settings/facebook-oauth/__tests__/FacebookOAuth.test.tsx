/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import FacebookOAuth from "../../FacebookOAuth";

// Mock auth hook
const mockUser = {
  id: "user-test-1",
  companyId: "comp-test-1",
  role: "COMPANY_ADMIN",
  name: "Mokhtar Test",
};

let mockIsAuthenticated = true;

vi.mock("../../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    user: mockUser,
    isAuthenticated: mockIsAuthenticated,
  }),
}));

// Mock token manager
vi.mock("../../../../utils/tokenManager", () => ({
  default: {
    createAuthHeaders: () => ({ Authorization: "Bearer test-token" }),
  },
}));

// Mock page sync
vi.mock("../../../../utils/facebookPageSync", () => ({
  emitFacebookPageSync: vi.fn(),
  subscribeToFacebookPageSync: vi.fn(() => () => {}),
}));

// Mock translation
vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  // One object for every render, like the real hook: the controller's effects depend on `t`.
  const translation = {
    t: (key: string, defaultVal?: string | Record<string, unknown>) => {
      if (typeof defaultVal === "string") return defaultVal;
      return key;
    },
    i18n: {
      language: "ar",
      dir: () => "rtl",
    },
  };
  return { ...actual, useTranslation: () => translation };
});

const mockStatusConnected = {
  success: true,
  connected: true,
  pagesCount: 2,
  connectedPagesCount: 2,
  disconnectedPagesCount: 0,
  facebookUser: {
    id: "fb-user-1",
    name: "MaxP Fashion",
    picture: "https://example.com/pic.png",
  },
  accounts: [
    {
      id: "acc-1",
      facebookUserId: "fb-user-1",
      name: "MaxP Main Account",
      email: "fashion@maxp.online",
      status: "ACTIVE",
      pagesCount: 2,
      connectedPagesCount: 2,
    },
  ],
  pages: [
    {
      id: "page-rec-1",
      pageId: "100200300",
      pageName: "MaxP Fashion Store",
      status: "connected",
      connectedAt: "2026-03-01T12:00:00Z",
      lastActivity: "2026-03-05T12:00:00Z",
      needsReconnect: false,
      canReconnect: true,
      account: {
        id: "acc-1",
        facebookUserId: "fb-user-1",
        name: "MaxP Main Account",
        email: "fashion@maxp.online",
        status: "ACTIVE",
      },
    },
    {
      id: "page-rec-2",
      pageId: "100200301",
      pageName: "MaxP Outlet",
      status: "connected",
      connectedAt: "2026-03-02T12:00:00Z",
      lastActivity: "2026-03-05T12:00:00Z",
      needsReconnect: false,
      canReconnect: true,
      account: {
        id: "acc-1",
        facebookUserId: "fb-user-1",
        name: "MaxP Main Account",
        email: "fashion@maxp.online",
        status: "ACTIVE",
      },
    },
  ],
};

const mockStatusEmpty = {
  success: true,
  connected: false,
  pagesCount: 0,
  connectedPagesCount: 0,
  disconnectedPagesCount: 0,
  pages: [],
};

const json = (body: unknown) =>
  Promise.resolve({
    ok: true,
    headers: { get: () => "application/json" },
    json: () => Promise.resolve(body),
  });

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/settings/facebook-oauth"]}>
      <FacebookOAuth />
    </MemoryRouter>,
  );

describe("FacebookOAuth (Batch 422)", () => {
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    mockIsAuthenticated = true;
    originalFetch = global.fetch;
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    vi.clearAllMocks();
  });

  it("renders unauthenticated message when user is not logged in", () => {
    mockIsAuthenticated = false;
    renderPage();
    expect(screen.getByText("يجب تسجيل الدخول أولاً")).toBeInTheDocument();
  });

  it("renders connected pages list and KPIs when pages are returned", async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/facebook-oauth/status")) {
        return json(mockStatusConnected);
      }
      return json({ success: true, skippedPages: [] });
    }) as any;

    renderPage();

    // Wait for pages to load
    await waitFor(() => {
      expect(screen.getByText("MaxP Fashion Store")).toBeInTheDocument();
      expect(screen.getByText("MaxP Outlet")).toBeInTheDocument();
    });

    // Check KPIs
    expect(screen.getByText("MaxP Fashion")).toBeInTheDocument();
    expect(screen.getByText("(100200300)")).toBeInTheDocument();
    expect(screen.getByText("(100200301)")).toBeInTheDocument();
  });

  it("renders connect card when no pages are connected", async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/facebook-oauth/status")) {
        return json(mockStatusEmpty);
      }
      return json({ success: true, skippedPages: [] });
    }) as any;

    renderPage();

    await waitFor(() => {
      const connectButtons = screen.getAllByRole("button", { name: /ربط مع/i });
      expect(connectButtons.length).toBeGreaterThan(0);
    });
  });

  it("toggles page selection and select all properly", async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/facebook-oauth/status")) {
        return json(mockStatusConnected);
      }
      return json({ success: true, skippedPages: [] });
    }) as any;

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("MaxP Fashion Store")).toBeInTheDocument();
    });

    // Check checkboxes
    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes.length).toBe(3); // 1 for select all + 2 for pages

    // Click select all
    fireEvent.click(checkboxes[0]);
    expect(screen.getByText("(2 / 2)")).toBeInTheDocument();

    // Deselect all
    fireEvent.click(checkboxes[0]);
    expect(screen.getByText("(0 / 2)")).toBeInTheDocument();
  });

  it("navigates from the header button to the full Facebook activity log page", async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/facebook-oauth/status")) {
        return json(mockStatusConnected);
      }
      return json({ success: true, skippedPages: [] });
    }) as any;

    renderPage();

    const auditLink = await screen.findByRole("link", { name: /سجل الأحداث/i });
    expect(auditLink).toHaveAttribute("href", "/settings/facebook-oauth/activity");
  });

  it("deletes an account only after the confirmation", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) =>
      json(
        url.includes("/facebook-oauth/status")
          ? mockStatusConnected
          : { success: true, skippedPages: [], message: "تم حذف حساب" },
      ),
    );
    global.fetch = fetchMock as any;
    const deletes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE");

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "حذف الحساب" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("MaxP Main Account");
    expect(dialog).toHaveTextContent("صفحاته (2)");

    fireEvent.click(within(dialog).getByRole("button", { name: "إلغاء" }));
    expect(deletes()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "حذف الحساب" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "حذف الحساب" }),
    );
    expect(await screen.findByText("تم حذف حساب")).toBeInTheDocument();
    expect(deletes()).toHaveLength(1);
    expect(deletes()[0][0]).toContain("/accounts/acc-1?companyId=comp-test-1&permanent=true");
  });

  it("reconnects a large selection in batches and keeps the reason on screen", async () => {
    const pages = Array.from({ length: 60 }, (_, i) => ({
      ...mockStatusConnected.pages[0],
      id: `row-${i}`,
      pageId: `${i}`,
      pageName: `Page ${i}`,
    }));
    const sizes: number[] = [];
    global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/facebook-oauth/status")) return json({ ...mockStatusConnected, pages });
      if (url.includes("/reconnect?")) {
        const ids: string[] = JSON.parse(String(init?.body)).pageIds;
        sizes.push(ids.length);
        const failed = ids.filter((id) => Number(id.slice(4)) >= 55);
        return json({
          success: failed.length === 0,
          reconnectedCount: ids.length - failed.length,
          failedPages: failed.map((id) => ({ pageName: id, message: "الحساب مفصول" })),
        });
      }
      return json({ success: true, skippedPages: [] });
    }) as any;

    renderPage();
    await screen.findByText("Page 0");
    fireEvent.click(document.querySelector("input[type=checkbox]")!);
    fireEvent.click(screen.getByText(/reconnectSelected|إعادة ربط المحدد/));

    expect(await screen.findByText("تمت إعادة ربط 55 صفحة")).toBeInTheDocument();
    expect(await screen.findByText(/الحساب مفصول/)).toBeInTheDocument();
    expect(sizes).toEqual([25, 25, 10]);
  });

  it("keeps the import error visible and ignores the result of an earlier attempt", async () => {
    const queuedAt = "2026-12-27T10:00:00.000Z";
    const stale = { status: "failed", queuedAt: "2026-12-27T09:00:00.000Z", lastError: "old failure" };
    const current = { status: "failed", queuedAt, lastError: "new failure" };
    let polls = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (!url.includes("/facebook-oauth/status")) return json({ success: true, skippedPages: [] });
      polls += 1;
      return json({ ...mockStatusConnected, importProgress: polls <= 2 ? stale : current });
    }) as any;

    renderPage();
    await screen.findByText("MaxP Fashion Store");
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "facebook-oauth-callback", success: true, importQueued: true, importQueuedAt: queuedAt },
      }),
    );

    await waitFor(() => expect(polls).toBeGreaterThanOrEqual(4), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.getByText("facebookOAuth.connectError")).toBeInTheDocument();
    expect(polls).toBe(4);
  });
});
