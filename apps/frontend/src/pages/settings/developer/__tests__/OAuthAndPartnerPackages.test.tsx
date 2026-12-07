// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React from "react";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { mockDevFetch, mockApiGet, mockApiPost, mockNavigate } = vi.hoisted(() => ({
  mockDevFetch: vi.fn(),
  mockApiGet: vi.fn(),
  mockApiPost: vi.fn(),
  mockNavigate: vi.fn(),
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return {
    ...actual,
    useTranslation: () => ({
      i18n: { language: "ar" },
      t: (k: string) => k,
    }),
  };
});

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../devApi", () => ({
  devFetch: (...args: unknown[]) => mockDevFetch(...args),
}));

vi.mock("../../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
  },
}));

import OAuthAppsTab from "../OAuthAppsTab";
import OAuthAuthorizePage from "../OAuthAuthorizePage";
import PartnerEarningsTab from "../../../partner/PartnerEarningsTab";

describe("Package 3 Frontend: OAuthAppsTab & OAuthAuthorizePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders registered OAuth apps, consent URL, and installed apps", async () => {
    mockDevFetch.mockImplementation(async (path: string) => {
      if (path === "/apps") {
        return {
          apps: [
            {
              id: "app-1",
              name: "Shopify Sync Bridge",
              description: "Order & stock sync",
              clientId: "mxp_app_123456",
              maskedClientSecret: "mxp_sec_••••••••",
              redirectUris: ["https://sync.example.com/callback"],
              scopes: ["products:read", "orders:write"],
              isActive: true,
              createdAt: "2026-12-06T00:00:00Z",
            },
          ],
        };
      }
      if (path === "/apps/installed") {
        return { installations: [] };
      }
      if (path === "/scopes") {
        return {
          scopes: [
            { key: "products:read", label: "Products Read", group: "catalog" },
            { key: "agents:write", label: "Agents Write", group: "partner" },
          ],
        };
      }
      return {};
    });

    render(<OAuthAppsTab />);

    expect(await screen.findByText("Shopify Sync Bridge")).toBeInTheDocument();
    expect(screen.getByText(/Client ID:\s*mxp_app_123456/)).toBeInTheDocument();
    expect(screen.getByText("تدوير المفتاح السري")).toBeInTheDocument();
    expect(screen.getByText("orders:write")).toBeInTheDocument();
    expect(screen.getByText(/Consent URL:\s*\/oauth\/authorize\?client_id=mxp_app_123456/)).toBeInTheDocument();
  });

  it("renders OAuth merchant consent page with MaxP petrol branding + PKCE badge and posts approval", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        app: { name: "Warehouse Connector", description: "Auto stock updates", clientId: "mxp_app_wh_1" },
        requestedScopes: ["inventory:read", "inventory:write"],
        pkceEnabled: true,
        redirectUri: "https://wh.example.com/cb",
      },
    });
    mockApiPost.mockResolvedValueOnce({
      data: { redirectUrl: "https://wh.example.com/cb?code=mxp_code_1&state=s1" },
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/oauth/authorize?client_id=mxp_app_wh_1&redirect_uri=https%3A%2F%2Fwh.example.com%2Fcb&scope=inventory%3Aread&state=s1&code_challenge=dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk&code_challenge_method=S256"]}>
        <OAuthAuthorizePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Warehouse Connector")).toBeInTheDocument();
    expect(container.querySelector(".bg-petrol")).toBeInTheDocument();
    expect(screen.getByText("PKCE")).toBeInTheDocument();
    expect(screen.getByText("inventory:write")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "موافقة وتثبيت التطبيق" }));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith("/oauth/authorize", expect.objectContaining({
        client_id: "mxp_app_wh_1",
        state: "s1",
        code_challenge: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
        code_challenge_method: "S256",
      }));
    });
  });

  it("renders PartnerEarningsTab with shadcn Select payout method and submits payout", async () => {
    mockApiPost.mockResolvedValueOnce({ data: { success: true } });
    render(
      <PartnerEarningsTab
        earnings={{
          revenueSharePct: 20,
          activeAgents: 2,
          activeMerchants: 3,
          monthlyEarnings: 1200,
          lifetimeEarnings: 1200,
          availableBalance: 900,
          minPayoutAmount: 500,
          rows: [],
        }}
      />,
    );

    expect(screen.getByText("طلب سحب أرباح الشريك")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("المبلغ (الحد الأدنى 500)"), { target: { value: "600" } });
    fireEvent.change(screen.getByPlaceholderText("رقم المحفظة / IBAN / InstaPay"), { target: { value: "@shrouk" } });
    fireEvent.click(screen.getByRole("button", { name: "إرسال طلب السحب" }));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith("/agent-partner/payouts", expect.objectContaining({
        amount: 600,
        payoutMethod: "INSTAPAY",
      }));
    });
  });
});
