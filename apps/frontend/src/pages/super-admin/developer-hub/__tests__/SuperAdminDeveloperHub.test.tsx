// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { mockGet, mockPost, mockPatch, mockDelete } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockPost: vi.fn(),
  mockPatch: vi.fn(),
  mockDelete: vi.fn(),
}));

vi.mock("../../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("../../../../i18n", () => ({
  getDirection: () => "rtl",
}));

import SuperAdminDeveloperHub from "../SuperAdminDeveloperHub";

describe("SuperAdminDeveloperHub", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockImplementation(async (url: string, config?: { params?: Record<string, string> }) => {
      if (url === "/super-admin/developer-hub/overview") {
        return {
          data: {
            success: true,
            data: {
              merchantCredentials: { total: 4, activeApi: 2, activeMcp: 1, sandbox: 1, disabled: 1 },
              userApiKeys: { total: 2, active: 2 },
              oauthApps: {
                total: 2,
                active: 2,
                installationsTotal: 5,
                installationsActive: 4,
                installationsPkce: 3,
              },
              webhooks: {
                total: 3,
                active: 2,
                autoDisabled: 1,
                failing: 1,
                logs24h: 19,
                logsFailed24h: 2,
                pendingRetries: 1,
              },
              apiUsage24h: { totalRequests: 1250, errorRequests: 12, avgDurationMs: 44 },
              metafields: { total: 9, PRODUCT: 6, ORDER: 2, CUSTOMER: 1 },
              ecosystem: {
                agentPartnersPending: 1,
                agentPartnersActive: 3,
                themeDevelopersPending: 1,
                themeDevelopersActive: 2,
                themePayoutsPending: 1,
              },
              companies: [{ id: "comp-1", name: "متجر سوفي", slug: "swfy" }],
            },
          },
        };
      }
      if (url === "/super-admin/developer-hub/credentials") {
        return {
          data: {
            success: true,
            data: {
              items: [
                {
                  id: "cred-1",
                  companyId: "comp-1",
                  companyName: "متجر سوفي",
                  companySlug: "swfy",
                  name: "ERP Production Key",
                  keyPrefix: "mxp_live_1122",
                  maskedKey: "mxp_live_1122••••",
                  credentialType: "API",
                  environment: "LIVE",
                  scopes: ["orders:read", "metafields:read"],
                  rateLimitPerMin: 120,
                  isActive: true,
                  status: "ACTIVE",
                  lastUsedAt: null,
                  expiresAt: null,
                  usageCount: 310,
                  createdAt: "2026-12-06T00:00:00Z",
                },
              ],
            },
          },
        };
      }
      if (url === "/super-admin/developer-hub/oauth-apps") {
        return {
          data: {
            success: true,
            data: {
              items: [
                {
                  id: "app-1",
                  name: "Shipping Connector",
                  description: "Auto dispatch",
                  clientId: "mxp_app_123",
                  maskedSecret: "mxp_sec_••••",
                  ownerCompanyId: "comp-1",
                  ownerCompanyName: "متجر سوفي",
                  redirectUris: ["https://ship.example.com/cb"],
                  scopes: ["orders:read"],
                  webhookUrl: null,
                  isActive: true,
                  installationsTotal: 3,
                  installationsActive: 2,
                  installationsPkce: 2,
                  createdAt: "2026-12-06T00:00:00Z",
                  updatedAt: "2026-12-06T00:00:00Z",
                },
              ],
            },
          },
        };
      }
      if (url === "/super-admin/developer-hub/webhooks") {
        return {
          data: {
            success: true,
            data: {
              items: [
                {
                  id: "wh-1",
                  companyId: "comp-1",
                  companyName: "متجر سوفي",
                  companySlug: "swfy",
                  name: "ERP Orders Webhook",
                  url: "https://erp.example.com/hook",
                  hasSecret: true,
                  isActive: false,
                  events: ["order.created"],
                  includeFields: null,
                  hasFilters: false,
                  consecutiveFailures: 25,
                  autoDisabledReason: "Circuit breaker",
                  lastTriggeredAt: null,
                  lastStatusCode: 500,
                  lastError: "Timeout",
                  failureCount: 25,
                  successCount: 40,
                  createdAt: "2026-12-06T00:00:00Z",
                },
              ],
            },
          },
        };
      }
      if (url === "/super-admin/developer-hub/usage-logs" && config?.params?.kind === "usage") {
        return {
          data: {
            success: true,
            data: {
              kind: "usage",
              items: [
                {
                  id: "u-1",
                  credentialId: "cred-1",
                  credentialName: "ERP Production Key",
                  maskedKey: "mxp_live_1122••••",
                  environment: "LIVE",
                  companyId: "comp-1",
                  companyName: "متجر سوفي",
                  source: "API",
                  method: "GET",
                  path: "/metafields",
                  tool: null,
                  statusCode: 200,
                  durationMs: 18,
                  ip: "127.0.0.1",
                  createdAt: "2026-12-07T00:00:00Z",
                },
              ],
            },
          },
        };
      }
      if (url === "/super-admin/developer-hub/metafields") {
        return {
          data: {
            success: true,
            data: {
              items: [
                {
                  id: "mf-1",
                  companyId: "comp-1",
                  companyName: "متجر سوفي",
                  ownerType: "PRODUCT",
                  ownerId: "prod-1",
                  namespace: "erp",
                  key: "warehouse_bin",
                  type: "single_line_text_field",
                  valuePreview: "AISLE-B4",
                  valueLength: 8,
                  createdAt: "2026-12-07T00:00:00Z",
                  updatedAt: "2026-12-07T00:00:00Z",
                },
              ],
            },
          },
        };
      }
      return { data: { success: true, data: { items: [] } } };
    });

    mockPost.mockResolvedValue({ data: { success: true, message: "تم التنفيذ" } });
    mockPatch.mockResolvedValue({ data: { success: true, message: "تم التحديث" } });
    mockDelete.mockResolvedValue({ data: { success: true, message: "تم السحب" } });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders KPI overview, merchant key table, and triggers emergency suspend", async () => {
    render(
      <MemoryRouter>
        <SuperAdminDeveloperHub />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/حوكمة ومراقبة بوابة المطورين/)).toBeInTheDocument();
      expect(screen.getByText("ERP Production Key")).toBeInTheDocument();
      expect(screen.getByText("mxp_live_1122••••")).toBeInTheDocument();
    });

    const toggleBtn = screen.getByRole("button", { name: /إيقاف/ });
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith(
        "/super-admin/developer-hub/credentials/cred-1",
        { isActive: false },
      );
    });
  });

  it("switches to OAuth Apps and Webhooks tabs cleanly", async () => {
    render(
      <MemoryRouter>
        <SuperAdminDeveloperHub />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("ERP Production Key")).toBeInTheDocument();
    });

    fireEvent.mouseDown(screen.getByRole("tab", { name: /تطبيقات OAuth/ }));
    fireEvent.click(screen.getByRole("tab", { name: /تطبيقات OAuth/ }));

    await waitFor(() => {
      expect(screen.getByText("Shipping Connector")).toBeInTheDocument();
      expect(screen.getByText(/PKCE \(2\)/)).toBeInTheDocument();
    });

    fireEvent.mouseDown(screen.getByRole("tab", { name: /حقول Metafields/ }));
    fireEvent.click(screen.getByRole("tab", { name: /حقول Metafields/ }));

    await waitFor(() => {
      expect(screen.getByText("warehouse_bin")).toBeInTheDocument();
      expect(screen.getByText("AISLE-B4")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /حذف/ }));
    await waitFor(() => {
      expect(mockDelete).toHaveBeenCalledWith("/super-admin/developer-hub/metafields/mf-1");
    });
  });
});
