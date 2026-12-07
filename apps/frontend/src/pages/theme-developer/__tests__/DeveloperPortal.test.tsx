// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { authState, mockService } = vi.hoisted(() => ({
  authState: {
    isAuthenticated: false,
    isLoading: false,
    user: null as null | { id: string; email: string; firstName: string; lastName: string; role: string },
    login: vi.fn(),
    logout: vi.fn(),
  },
  mockService: {
    getDeveloperProfile: vi.fn(),
    getDeveloperAnalytics: vi.fn(),
    listDeveloperReleases: vi.fn(),
    listDeveloperReviews: vi.fn(),
    listDeveloperSupportTickets: vi.fn(),
    createDeveloperPreviewToken: vi.fn(),
    listDeveloperCliTokens: vi.fn(),
    createDeveloperCliToken: vi.fn(),
    revokeDeveloperCliToken: vi.fn(),
    saveDeveloperProfile: vi.fn(),
    getDeveloperPayouts: vi.fn(),
  },
}));

vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => authState,
}));

vi.mock("../../../services/themeMarketplaceService", () => ({
  themeMarketplaceService: mockService,
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

import DeveloperHomePage from "../DeveloperHomePage";
import DeveloperLoginPage from "../DeveloperLoginPage";
import ThemeDeveloperDashboard from "../ThemeDeveloperDashboard";
import SubmitThemePage from "../SubmitThemePage";
import ThemeDeveloperSettings from "../ThemeDeveloperSettings";
import ThemeDeveloperPayouts from "../ThemeDeveloperPayouts";

describe("Theme Developer Portal QA regressions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.isAuthenticated = false;
    authState.isLoading = false;
    authState.user = null;
  });

  afterEach(() => {
    cleanup();
  });

  it("hides private nav links when logged out and omits literal markdown backticks on /developer", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/developer"]}>
        <DeveloperHomePage />
      </MemoryRouter>,
    );

    expect(screen.getByText("نظرة عامة")).toBeInTheDocument();
    expect(screen.getByText("التوثيق")).toBeInTheDocument();
    expect(screen.queryByText("قوالبي")).not.toBeInTheDocument();
    expect(screen.queryByText("الأرباح")).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("`starter-theme.json`");
  });

  it("avoids duplicate getDeveloperProfile calls and isolates bidi metrics when logged in", async () => {
    authState.isAuthenticated = true;
    authState.user = {
      id: "user-1",
      email: "sofy@gmail.com",
      firstName: "Sofy",
      lastName: "Owner",
      role: "OWNER",
    };
    mockService.getDeveloperProfile.mockResolvedValue({
      id: "dev-1",
      userId: "user-1",
      slug: "sofy-studio",
      displayName: "Sofy Studio QA",
      bio: "",
      website: "",
      supportEmail: "sofy@gmail.com",
      status: "ACTIVE",
    });
    mockService.getDeveloperAnalytics.mockResolvedValue({
      profile: null,
      summary: {
        publishedThemes: 1,
        inReviewReleases: 1,
        draftReleases: 0,
        totalInstalls: 3,
        activeInstalls: 2,
        netEarnings: 850,
        currency: "EGP",
        totalPurchases: 1,
        averageRating: 5,
        totalReviews: 1,
      },
      themes: [],
      recentLedger: [],
      payoutSettings: {},
    });

    render(
      <MemoryRouter initialEntries={["/developer"]}>
        <DeveloperHomePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/مرحباً Sofy Studio QA/)).toBeInTheDocument();
    });
    expect(mockService.getDeveloperProfile).toHaveBeenCalledTimes(1);
    expect(screen.getByText("850 EGP")).toHaveAttribute("dir", "ltr");
    expect(screen.getByText("5.0 / 5")).toHaveAttribute("dir", "ltr");
  });

  it("provides mobile drawer toggle and hides private nav items cleanly", () => {
    render(
      <MemoryRouter initialEntries={["/developer"]}>
        <DeveloperHomePage />
      </MemoryRouter>,
    );

    const toggle = screen.getByRole("button", { name: "فتح القائمة" });
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "إغلاق القائمة" })).toBeInTheDocument();
    expect(screen.getByTestId("mobile-nav-drawer")).toBeInTheDocument();
  });

  it("renders forgot-password link on DeveloperLoginPage", () => {
    render(
      <MemoryRouter initialEntries={["/developer/login"]}>
        <DeveloperLoginPage />
      </MemoryRouter>,
    );

    const forgotLink = screen.getByRole("link", { name: "نسيت كلمة المرور؟" });
    expect(forgotLink).toHaveAttribute("href", "/auth/forgot-password?from=developer");
  });

  it("handles preview for IN_REVIEW releases and displays fallback link if popup is blocked", async () => {
    authState.isAuthenticated = true;
    authState.user = {
      id: "user-1",
      email: "sofy@gmail.com",
      firstName: "Sofy",
      lastName: "Owner",
      role: "OWNER",
    };
    mockService.getDeveloperProfile.mockResolvedValue({
      id: "dev-1",
      userId: "user-1",
      slug: "sofy-studio",
      displayName: "Sofy Studio QA",
      bio: "",
      website: "",
      supportEmail: "sofy@gmail.com",
      status: "ACTIVE",
    });
    mockService.listDeveloperReleases.mockResolvedValue([
      {
        id: "rel-review-2",
        slug: "community-qassab-noir",
        version: "1.0.2",
        status: "IN_REVIEW",
        gateReport: { valid: true, errors: [], warnings: [], score: 100 },
      },
    ]);
    mockService.getDeveloperAnalytics.mockResolvedValue({ themes: [] });
    mockService.listDeveloperReviews.mockResolvedValue([]);
    mockService.listDeveloperSupportTickets.mockResolvedValue([]);
    mockService.createDeveloperPreviewToken.mockResolvedValue({ token: "tok_preview_123", expiresIn: 1800 });

    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={["/developer/themes"]}>
        <ThemeDeveloperDashboard />
      </MemoryRouter>,
    );

    expect(await screen.findAllByText("community-qassab-noir")).not.toHaveLength(0);

    fireEvent.click(screen.getAllByRole("button", { name: "معاينة" })[0]);

    await waitFor(() => {
      expect(mockService.createDeveloperPreviewToken).toHaveBeenCalledWith("rel-review-2");
    });

    const fallbackLinks = await screen.findAllByRole("link", { name: "فتح المعاينة" });
    expect(fallbackLinks[0].getAttribute("href")).toContain("previewReleaseId=rel-review-2");
    expect(fallbackLinks[0].getAttribute("href")).toContain("previewToken=tok_preview_123");
    openSpy.mockRestore();
  });

  it("blocks file submission when developer profile is PENDING in SubmitThemePage", async () => {
    authState.isAuthenticated = true;
    authState.user = {
      id: "user-2",
      email: "pending@studio.com",
      firstName: "Dev",
      lastName: "Pending",
      role: "THEME_DEVELOPER",
    };
    mockService.getDeveloperProfile.mockResolvedValue({
      id: "dev-2",
      userId: "user-2",
      slug: "pending-studio",
      displayName: "Pending Studio",
      bio: "",
      website: "",
      supportEmail: "pending@studio.com",
      status: "PENDING",
    });

    render(
      <MemoryRouter initialEntries={["/developer/submit"]}>
        <SubmitThemePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/رفع القوالب والصور غير متاح حالياً لأن حساب المطور قيد المراجعة والاعتماد/),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "رفع وفحص القالب" })).toBeDisabled();
  });

  it("creates, reveals, and revokes CLI tokens in ThemeDeveloperSettings", async () => {
    authState.isAuthenticated = true;
    authState.user = {
      id: "user-1",
      email: "sofy@gmail.com",
      firstName: "Sofy",
      lastName: "Owner",
      role: "OWNER",
    };
    mockService.getDeveloperProfile.mockResolvedValue({
      id: "dev-1",
      userId: "user-1",
      slug: "sofy-studio",
      displayName: "Sofy Studio QA",
      bio: "",
      website: "",
      supportEmail: "sofy@gmail.com",
      status: "ACTIVE",
    });
    mockService.listDeveloperCliTokens.mockResolvedValue([]);
    mockService.createDeveloperCliToken.mockResolvedValue({
      token: "eyJ_mock_cli_token_value",
      tokenRecord: {
        id: "tdv_123",
        name: "GitHub CI",
        tokenPrefix: "eyJ_mock..._value",
        createdAt: "2026-12-07T00:00:00.000Z",
        expiresAt: "2027-03-07T00:00:00.000Z",
        lastUsedAt: null,
      },
    });
    mockService.revokeDeveloperCliToken.mockResolvedValue({ id: "tdv_123", revoked: true });
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={["/developer/settings"]}>
        <ThemeDeveloperSettings />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("لا توجد توكنات CLI نشطة حالياً.")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText("اسم التوكن (مثلاً: GitHub Actions)"), {
      target: { value: "GitHub CI" },
    });
    fireEvent.click(screen.getByRole("button", { name: "إنشاء" }));

    await waitFor(() => {
      expect(mockService.createDeveloperCliToken).toHaveBeenCalledWith({
        name: "GitHub CI",
        expiresInDays: 90,
      });
    });

    expect(screen.getByText("eyJ_mock_cli_token_value")).toBeInTheDocument();
    expect(screen.getByText("GitHub CI")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "إلغاء" }));
    await waitFor(() => {
      expect(mockService.revokeDeveloperCliToken).toHaveBeenCalledWith("tdv_123");
    });
    confirmSpy.mockRestore();
  });

  it("isolates EGP currency values with dir=ltr on ThemeDeveloperPayouts", async () => {
    authState.isAuthenticated = true;
    authState.user = {
      id: "user-1",
      email: "sofy@gmail.com",
      firstName: "Sofy",
      lastName: "Owner",
      role: "OWNER",
    };
    mockService.getDeveloperProfile.mockResolvedValue({
      id: "dev-1",
      userId: "user-1",
      slug: "sofy-studio",
      displayName: "Sofy Studio QA",
      bio: "",
      website: "",
      supportEmail: "sofy@gmail.com",
      status: "ACTIVE",
    });
    mockService.getDeveloperPayouts.mockResolvedValue({
      summary: {
        availableBalance: 250,
        totalPaidOut: 100,
        pendingPayoutBalance: 0,
        pendingHoldBalance: 50,
        netEarnings: 400,
        grossRevenue: 470,
        currency: "EGP",
        holdDays: 14,
        minPayoutAmount: 200,
      },
      ledger: [],
      payoutRequests: [],
      payoutSettings: {
        configured: false,
        method: "INSTAPAY",
        accountHolder: "",
        bankName: "",
        accountNumber: "",
        taxId: "",
        notes: "",
      },
    });

    render(
      <MemoryRouter initialEntries={["/developer/payouts"]}>
        <ThemeDeveloperPayouts />
      </MemoryRouter>,
    );

    expect(await screen.findByText("250 EGP")).toHaveAttribute("dir", "ltr");
    expect(screen.getByText("400 EGP")).toHaveAttribute("dir", "ltr");
    expect(screen.getByText("470 EGP")).toHaveAttribute("dir", "ltr");
  });
});
