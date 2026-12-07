// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { mockApiGet, mockApiPost, mockApiDelete, mockSwitchCompany, mockNavigate, mockDevFetch } =
  vi.hoisted(() => ({
    mockApiGet: vi.fn(),
    mockApiPost: vi.fn(),
    mockApiDelete: vi.fn(),
    mockSwitchCompany: vi.fn(),
    mockNavigate: vi.fn(),
    mockDevFetch: vi.fn(),
  }));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return {
    ...actual,
    useTranslation: () => ({
      i18n: { language: "ar" },
      t: (_k: string, f?: string) => f || _k,
    }),
  };
});

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
    delete: (...args: unknown[]) => mockApiDelete(...args),
  },
}));

vi.mock("../../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    user: { id: "u-1", companyId: "co-main", role: "OWNER" },
    switchCompany: mockSwitchCompany,
  }),
}));

vi.mock("../devApi", () => ({
  devFetch: (...args: unknown[]) => mockDevFetch(...args),
}));

import SandboxStoresPanel from "../../../../components/developer/SandboxStoresPanel";
import OAuthAppsTab from "../OAuthAppsTab";

describe("Track 3 Frontend: SandboxStoresPanel & OAuth App Billing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders SandboxStoresPanel, creates a Dev Store, and switches into it", async () => {
    const mockStore = {
      id: "sbx-1",
      ownerUserId: "u-1",
      companyId: "co-sbx-1",
      storeName: "متجر تجارب القوالب",
      slug: "dev-themes-abc",
      purpose: "THEME_AND_APP_DEV",
      preset: "starter-retail",
      seededProducts: 3,
      seededOrders: 1,
      status: "ACTIVE",
      storefrontUrl: "https://dev-themes-abc.maxp.online/shop",
      createdAt: "2026-12-07T00:00:00Z",
    };
    mockApiGet
      .mockResolvedValueOnce({ data: { stores: [] } })
      .mockResolvedValueOnce({ data: { stores: [mockStore] } });
    mockApiPost.mockResolvedValueOnce({ data: { success: true, store: mockStore } });
    mockSwitchCompany.mockResolvedValueOnce(true);

    render(
      <MemoryRouter>
        <SandboxStoresPanel apiBase="/theme-developer" lang="ar" />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/متاجر التطوير التجريبية/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/اسم متجر التطوير/), {
      target: { value: "متجر تجارب القوالب" },
    });
    fireEvent.click(screen.getByRole("button", { name: /إنشاء متجر Sandbox/ }));

    expect(await screen.findByText("متجر تجارب القوالب")).toBeInTheDocument();
    expect(screen.getByText(/3 منتج · 1 طلب/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /دخول لوحة المتجر/ }));
    await waitFor(() => {
      expect(mockSwitchCompany).toHaveBeenCalledWith("co-sbx-1");
    });
  });

  it("renders OAuth app pricing badge and 85% earnings summary with payout action", async () => {
    mockDevFetch.mockImplementation(async (path: string) => {
      if (path === "/apps") {
        return {
          apps: [
            {
              id: "app-1",
              name: "ERP Paid Connector",
              description: "Automated order sync",
              clientId: "mxp_app_paid",
              maskedClientSecret: "mxp_sec_••••",
              redirectUris: ["https://erp.example.com/cb"],
              scopes: ["orders:read"],
              pricingModel: "MONTHLY",
              price: 300,
              trialDays: 7,
              currency: "EGP",
              reviewStatus: "APPROVED",
              isActive: true,
              createdAt: "2026-12-07T00:00:00Z",
            },
          ],
        };
      }
      if (path === "/apps/installed") return { installations: [] };
      if (path === "/scopes") return { scopes: [{ key: "orders:read", label_ar: "الطلبات", label_en: "Orders", group: "orders" }] };
      if (path === "/apps/directory") return { apps: [] };
      if (path === "/apps/earnings") {
        return {
          summary: {
            grossRevenue: 1000,
            platformFee: 150,
            netEarnings: 850,
            pendingHoldBalance: 0,
            pendingPayoutBalance: 0,
            totalPaidOut: 0,
            availableBalance: 850,
            minPayoutAmount: 200,
            platformFeeRate: 0.15,
            holdDays: 14,
            currency: "EGP",
            totalCharges: 2,
          },
          payoutRequests: [],
        };
      }
      return {};
    });

    render(<OAuthAppsTab />);

    expect(await screen.findByText("ERP Paid Connector")).toBeInTheDocument();
    expect(screen.getByText(/300 EGP \/شهرياً/)).toBeInTheDocument();
    expect(screen.getByText(/فوترة وأرباح التطبيقات/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "طلب سحب الأرباح" })).toBeEnabled();
  });
});
