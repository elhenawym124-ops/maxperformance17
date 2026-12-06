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
    expect(screen.getByText("orders:write")).toBeInTheDocument();
    expect(screen.getByText(/Consent URL:\s*\/oauth\/authorize\?client_id=mxp_app_123456/)).toBeInTheDocument();
  });

  it("renders OAuth merchant consent page and posts approval to /oauth/authorize", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        app: { name: "Warehouse Connector", description: "Auto stock updates", clientId: "mxp_app_wh_1" },
        requestedScopes: ["inventory:read", "inventory:write"],
        redirectUri: "https://wh.example.com/cb",
      },
    });
    mockApiPost.mockResolvedValueOnce({
      data: { redirectUrl: "https://wh.example.com/cb?code=mxp_code_1&state=s1" },
    });

    render(
      <MemoryRouter initialEntries={["/oauth/authorize?client_id=mxp_app_wh_1&redirect_uri=https%3A%2F%2Fwh.example.com%2Fcb&scope=inventory%3Aread&state=s1"]}>
        <OAuthAuthorizePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Warehouse Connector")).toBeInTheDocument();
    expect(screen.getByText("inventory:write")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "موافقة وتثبيت التطبيق" }));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith("/oauth/authorize", expect.objectContaining({
        client_id: "mxp_app_wh_1",
        state: "s1",
      }));
    });
  });
});
