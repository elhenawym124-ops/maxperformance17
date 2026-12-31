/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import FacebookAdsConnection from "../FacebookAdsConnection";
import { facebookAdsService } from "../../../services/facebookAdsService";
import { toast } from "sonner";

vi.mock("../../../services/facebookAdsService", () => ({
  facebookAdsService: {
    getAdsConnectionStatus: vi.fn(),
    getAdsAuthorizationUrl: vi.fn(),
    disconnectAdsConnectionSource: vi.fn(),
    setPrimaryAdsConnectionSource: vi.fn(),
    saveAdAccount: vi.fn(),
  },
}));

vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    user: { id: "user-1", companyId: "comp-123", email: "merchant@maxp.online" },
    token: "fake-jwt",
  }),
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    useTranslation: () => ({
      i18n: { language: "ar" },
      t: (k: string) => k,
    }),
  };
});

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

const mockStatus = {
  connected: true,
  connectedFacebookAccountsCount: 1,
  isolatedAdAccountsCount: 1,
  savedAdAccounts: [
    {
      id: "saved-1",
      accountId: "act_101",
      name: "حساب ملابس سوان الرئيسي",
      currency: "EGP",
      timezone: "Africa/Cairo",
      isActive: false,
      hasIsolatedToken: true,
      tokenSource: "facebook_account",
      connectionSourceId: "src-1",
      connectionSource: {
        id: "src-1",
        facebookUserId: "fb-123",
        facebookUserName: "أحمد الميديا باير",
        facebookUserEmail: "ahmed@example.com",
      },
      metaHealth: {
        accountStatus: "1",
        disableReason: null,
      },
    },
  ],
  connectionSources: [
    {
      id: "src-1",
      facebookUserId: "fb-123",
      facebookUserName: "أحمد الميديا باير",
      facebookUserEmail: "ahmed@example.com",
      status: "connected",
      hasToken: true,
      syncedAdAccountsCount: 1,
      lastSyncedAt: "2026-10-31T09:00:00.000Z",
      lastError: null,
      isActive: true,
    },
  ],
  remote: {
    checked: true,
    ok: true,
    accountsCount: 1,
    error: null,
  },
  remoteSources: [
    {
      sourceId: "src-1",
      checked: true,
      ok: true,
      accountsCount: 1,
      error: null,
    },
  ],
  pageConnection: {
    connectedPagesCount: 2,
    pages: [],
  },
};

describe("FacebookAdsConnection Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders status, sources, and ad accounts successfully", async () => {
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(mockStatus as any);

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("ربط إعلانات Meta").length).toBeGreaterThan(0);
      expect(screen.getAllByText("أحمد الميديا باير").length).toBeGreaterThan(0);
      expect(screen.getByText("حساب ملابس سوان الرئيسي")).toBeInTheDocument();
      expect(screen.getByText("act_101")).toBeInTheDocument();
      expect(screen.getByText("نشط في Meta")).toBeInTheDocument();
    });
  });

  it("triggers saveAdAccount when clicking 'تعيين كنشط'", async () => {
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(mockStatus as any);
    vi.mocked(facebookAdsService.saveAdAccount).mockResolvedValue({ success: true } as any);

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("تعيين كنشط")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("تعيين كنشط"));

    await waitFor(() => {
      expect(facebookAdsService.saveAdAccount).toHaveBeenCalledWith({
        accountId: "act_101",
        name: "حساب ملابس سوان الرئيسي",
        currency: "EGP",
        timezone: "Africa/Cairo",
        backgroundSync: true,
      });
    });
  });

  it("handles 2-step inline disconnect confirmation without window.confirm", async () => {
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(mockStatus as any);
    vi.mocked(facebookAdsService.disconnectAdsConnectionSource).mockResolvedValue({
      success: true,
    } as any);

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    const disconnectBtn = await screen.findByRole("button", { name: /فصل/i });
    expect(disconnectBtn).toBeInTheDocument();
    expect(disconnectBtn).not.toBeDisabled();

    // Step 1: Click "فصل"
    fireEvent.click(disconnectBtn);

    // Step 2: Cancel button (X with title 'إلغاء') appears in confirmation state
    const cancelBtn = await screen.findByTitle("إلغاء");
    expect(cancelBtn).toBeInTheDocument();

    // Click confirm button (the active disconnect button in confirmation mode)
    const confirmBtn = screen.getByRole("button", { name: /فصل/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(facebookAdsService.disconnectAdsConnectionSource).toHaveBeenCalledWith("src-1");
    });
  });

  it("links to audit logs scoped to ads when clicking 'سجل الأحداث'", async () => {
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(mockStatus as any);

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    const logsLink = await screen.findByRole("link", { name: /سجل الأحداث/i });
    expect(logsLink).toHaveAttribute("href", "/settings/facebook-oauth/activity?scope=ads");
  });

  it("shows the warning and a choose button on every row when several accounts are active", async () => {
    const allActive = {
      ...mockStatus,
      savedAdAccounts: [
        {
          ...mockStatus.savedAdAccounts[0],
          id: "saved-1",
          accountId: "act_101",
          name: "حساب سوان الأول",
          isActive: true,
        },
        {
          ...mockStatus.savedAdAccounts[0],
          id: "saved-2",
          accountId: "act_202",
          name: "حساب سوان الثاني",
          isActive: true,
        },
      ],
    };
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(allActive as any);

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByText("اختر الحساب الإعلاني الذي تعمل عليه الشركة."),
      ).toBeInTheDocument();
    });
    expect(screen.getAllByText("تعيين كنشط")).toHaveLength(2);
    expect(screen.queryByText("الحساب المستخدم")).not.toBeInTheDocument();
  });

  it("shows the chosen badge first and hides the warning when only one account is active", async () => {
    const oneChosen = {
      ...mockStatus,
      savedAdAccounts: [
        {
          ...mockStatus.savedAdAccounts[0],
          id: "saved-2",
          accountId: "act_202",
          name: "حساب ثانوي",
          isActive: false,
        },
        {
          ...mockStatus.savedAdAccounts[0],
          id: "saved-1",
          accountId: "act_101",
          name: "حساب سوان الرئيسي",
          isActive: true,
        },
      ],
    };
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(oneChosen as any);

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("الحساب المستخدم")).toBeInTheDocument();
    });
    expect(
      screen.queryByText("اختر الحساب الإعلاني الذي تعمل عليه الشركة."),
    ).not.toBeInTheDocument();
    const rows = screen.getAllByRole("row");
    expect(rows[1]).toHaveTextContent("حساب سوان الرئيسي");
    expect(screen.getAllByText("تعيين كنشط")).toHaveLength(1);
  });

  it("shows an expired login as a warning with Reconnect and never prints the raw error", async () => {
    const expired = {
      ...mockStatus,
      connectionSources: [
        {
          ...mockStatus.connectionSources[0],
          isPrimary: false,
          status: "connected",
          hasToken: true,
        },
      ],
      remoteSources: [
        {
          sourceId: "src-1",
          checked: true,
          ok: false,
          accountsCount: 0,
          error: "(#190) Error validating access token: Session has expired",
          reason: "LOGIN_EXPIRED",
        },
      ],
    };
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(expired as any);

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("انتهى الربط").length).toBeGreaterThan(0);
      expect(screen.getByRole("button", { name: /إعادة الربط/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "فصل" })).toBeEnabled();
    expect(screen.queryByText(/Session has expired/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\(#190\)/)).not.toBeInTheDocument();
    expect(screen.queryByText("تعيين كأساسي")).not.toBeInTheDocument();
  });

  it("hides connect, reconnect, disconnect and set-primary when canManage is false", async () => {
    const noManage = {
      ...mockStatus,
      canManage: false,
      connectionSources: [
        { ...mockStatus.connectionSources[0], id: "src-1", isPrimary: false },
        {
          ...mockStatus.connectionSources[0],
          id: "src-2",
          facebookUserId: "fb-456",
          facebookUserName: "مستخدم ثان",
          isPrimary: false,
        },
      ],
      remoteSources: [
        { sourceId: "src-1", checked: true, ok: true, accountsCount: 1, error: null },
        {
          sourceId: "src-2",
          checked: true,
          ok: false,
          accountsCount: 0,
          error: "(#190) Session has expired",
          reason: "LOGIN_EXPIRED",
        },
      ],
    };
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(noManage as any);

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("أحمد الميديا باير").length).toBeGreaterThan(0);
    });
    expect(screen.queryByText("ربط حساب فيس بوك للإعلانات")).not.toBeInTheDocument();
    expect(screen.queryByText("إعادة الربط")).not.toBeInTheDocument();
    expect(screen.queryByText("فصل")).not.toBeInTheDocument();
    expect(screen.queryByText("تعيين كأساسي")).not.toBeInTheDocument();
  });

  it("warns when connected with zero synced ad accounts", async () => {
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(mockStatus as any);

    render(
      <MemoryRouter initialEntries={["/?success=ads_connected&syncedAdAccounts=0"]}>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(toast.warning).toHaveBeenCalledWith(
        "تم الربط، لكن لا توجد حسابات إعلانية على هذا الحساب.",
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows payment due instead of active for Meta status 3", async () => {
    const paymentDue = {
      ...mockStatus,
      savedAdAccounts: [
        {
          ...mockStatus.savedAdAccounts[0],
          isActive: true,
          metaHealth: { accountStatus: "3", disableReason: null },
        },
      ],
    };
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(paymentDue as any);

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("عليه مستحقات")).toBeInTheDocument();
    });
    expect(screen.queryByText("نشط")).not.toBeInTheDocument();
    expect(screen.queryByText("نشط في Meta")).not.toBeInTheDocument();
  });

  it("auto-expands System User Token panel in app-less mode and saves + syncs ad accounts", async () => {
    const appLessStatus = {
      ...mockStatus,
      connected: true,
      systemUserConnected: true,
      connectedFacebookAccountsCount: 0,
      connectionSources: [],
      remoteSources: [],
      appsContext: {
        hasConfiguredApps: false,
        activeAppKey: null,
        fallbackAppKey: null,
        apps: [],
      },
      systemUser: {
        connected: true,
        source: "TENANT",
        mode: "PRIMARY",
        appKey: "standalone",
        tokenLast4: "8899",
        checked: true,
        ok: true,
        accountsCount: 1,
        error: null,
      },
      savedAdAccounts: [
        {
          id: "su-acc-1",
          accountId: "555001",
          name: "حساب السيستم يوزر",
          currency: "EGP",
          timezone: "Africa/Cairo",
          isActive: true,
          hasIsolatedToken: false,
          tokenSource: "system_user",
          systemUserAppKey: "standalone",
          connectionSourceId: null,
          connectionSource: null,
          metaHealth: { accountStatus: "1", disableReason: null },
        },
      ],
    };
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(appLessStatus as any);

    const originalFetch = global.fetch;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/facebook-system-user/status")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              tenant: null,
              central: null,
              effective: null,
              tenantTokens: [],
              centralTokens: [],
              appsContext: { hasConfiguredApps: false, activeAppKey: null, fallbackAppKey: null, apps: [] },
            }),
        });
      }
      if (url.includes("/facebook-system-user/token") && init?.method === "POST") {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              adAccountsSync: { syncedCount: 1 },
              tenant: {
                id: "tok-su-1",
                scope: "TENANT",
                mode: "PRIMARY",
                appKey: "standalone",
                tokenLast4: "8899",
                label: "رئيسي",
                scopes: ["ads_management", "ads_read"],
                updatedAt: "2026-12-31T12:00:00.000Z",
                isEffective: true,
              },
              tenantTokens: [],
              centralTokens: [],
              effective: { source: "TENANT", mode: "PRIMARY" },
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
    });
    global.fetch = fetchMock as any;

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("ads-system-user-panel")).toBeInTheDocument();
      expect(screen.getByLabelText("الربط عبر System User Token")).toBeInTheDocument();
      expect(screen.getByText("حساب السيستم يوزر")).toBeInTheDocument();
      expect(screen.getAllByText("توكن السيستم يوزر").length).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByLabelText("الربط عبر System User Token"), {
      target: { value: "EAAvalidSystemUserTokenForAds1234568899" },
    });
    fireEvent.click(screen.getByRole("button", { name: "حفظ ومزامنة الحسابات" }));

    await waitFor(() => {
      expect(screen.getByText("تم حفظ التوكن ومزامنة 1 حساب إعلاني.")).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/facebook-system-user/token"),
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"syncAdAccounts":true'),
      }),
    );

    global.fetch = originalFetch;
  });

  it("supports multiple BM System User Tokens with keepExisting, per-token sync, and BM ownership display", async () => {
    const multiBmStatus = {
      ...mockStatus,
      connected: true,
      systemUserConnected: true,
      connectedFacebookAccountsCount: 0,
      connectionSources: [],
      remoteSources: [],
      appsContext: {
        hasConfiguredApps: false,
        activeAppKey: null,
        fallbackAppKey: null,
        apps: [],
      },
      systemUser: {
        connected: true,
        source: "TENANT",
        mode: "PRIMARY",
        appKey: "standalone",
        label: "BM مصر",
        tokenLast4: "1111",
        tokensCount: 2,
        checked: true,
        ok: true,
        accountsCount: 2,
        error: null,
      },
      systemUserTokensHealth: [
        {
          tokenId: "tok-bm-1",
          label: "BM مصر",
          tokenLast4: "1111",
          appKey: "standalone",
          scope: "TENANT",
          mode: "PRIMARY",
          checked: true,
          ok: true,
          accountsCount: 1,
          error: null,
        },
        {
          tokenId: "tok-bm-2",
          label: "BM الخليج",
          tokenLast4: "2222",
          appKey: "standalone",
          scope: "TENANT",
          mode: "PRIMARY",
          checked: true,
          ok: true,
          accountsCount: 1,
          error: null,
        },
      ],
      savedAdAccounts: [
        {
          id: "acc-bm-1",
          accountId: "100111222",
          name: "حساب مصر الإعلاني",
          currency: "EGP",
          timezone: "Africa/Cairo",
          isActive: true,
          hasIsolatedToken: false,
          tokenSource: "system_user",
          systemUserTokenId: "tok-bm-1",
          systemUserLabel: "BM مصر",
          systemUserTokenLast4: "1111",
          systemUserAppKey: "standalone",
          connectionSourceId: null,
          connectionSource: null,
          metaHealth: { accountStatus: "1", disableReason: null },
        },
        {
          id: "acc-bm-2",
          accountId: "200222333",
          name: "حساب الخليج الإعلاني",
          currency: "SAR",
          timezone: "Asia/Riyadh",
          isActive: false,
          hasIsolatedToken: false,
          tokenSource: "system_user",
          systemUserTokenId: "tok-bm-2",
          systemUserLabel: "BM الخليج",
          systemUserTokenLast4: "2222",
          systemUserAppKey: "standalone",
          connectionSourceId: null,
          connectionSource: null,
          metaHealth: { accountStatus: "1", disableReason: null },
        },
      ],
    };
    vi.mocked(facebookAdsService.getAdsConnectionStatus).mockResolvedValue(multiBmStatus as any);

    const originalFetch = global.fetch;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/facebook-system-user/status")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              tenant: {
                id: "tok-bm-1",
                scope: "TENANT",
                mode: "PRIMARY",
                appKey: "standalone",
                tokenLast4: "1111",
                label: "BM مصر",
                scopes: ["ads_management", "ads_read"],
                updatedAt: "2026-12-31T12:00:00.000Z",
                isEffective: true,
              },
              central: null,
              effective: { source: "TENANT", mode: "PRIMARY" },
              tenantTokens: [
                {
                  id: "tok-bm-1",
                  scope: "TENANT",
                  mode: "PRIMARY",
                  appKey: "standalone",
                  tokenLast4: "1111",
                  label: "BM مصر",
                  scopes: ["ads_management", "ads_read"],
                  updatedAt: "2026-12-31T12:00:00.000Z",
                  isEffective: true,
                },
                {
                  id: "tok-bm-2",
                  scope: "TENANT",
                  mode: "PRIMARY",
                  appKey: "standalone",
                  tokenLast4: "2222",
                  label: "BM الخليج",
                  scopes: ["ads_management", "ads_read"],
                  updatedAt: "2026-12-31T12:05:00.000Z",
                  isEffective: false,
                },
              ],
              centralTokens: [],
              appsContext: { hasConfiguredApps: false, activeAppKey: null, fallbackAppKey: null, apps: [] },
            }),
        });
      }
      if (url.includes("/facebook-system-user/token") && init?.method === "POST") {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              adAccountsSync: { syncedCount: 1 },
            }),
        });
      }
      if (url.includes("/facebook-system-user/sync-ad-accounts") && init?.method === "POST") {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, syncedCount: 1 }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
    });
    global.fetch = fetchMock as any;

    render(
      <MemoryRouter>
        <FacebookAdsConnection />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("su-token-row-tok-bm-1")).toBeInTheDocument();
      expect(screen.getByTestId("su-token-row-tok-bm-2")).toBeInTheDocument();
      expect(screen.getByTestId("aside-su-tokens-health")).toBeInTheDocument();
      expect(screen.getByText("حساب مصر الإعلاني")).toBeInTheDocument();
      expect(screen.getByText("حساب الخليج الإعلاني")).toBeInTheDocument();
      expect(screen.getByText("2 توكنات")).toBeInTheDocument();
    });

    // Strategy defaults to adding alongside existing standalone tokens (keepExisting: true)
    const strategy = screen.getByTestId("su-save-strategy") as HTMLSelectElement;
    expect(strategy.value).toBe("add");

    fireEvent.change(screen.getByLabelText("الربط عبر System User Token"), {
      target: { value: "EAAthirdBusinessManagerToken3333" },
    });
    fireEvent.click(screen.getByRole("button", { name: "إضافة ومزامنة الحسابات" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/facebook-system-user/token"),
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining('"keepExisting":true'),
        }),
      );
    });

    // Per-token row sync passes tokenId
    fireEvent.click(screen.getByTestId("su-sync-tok-bm-2"));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/facebook-system-user/sync-ad-accounts"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ tokenId: "tok-bm-2" }),
        }),
      );
    });

    global.fetch = originalFetch;
  });
});
