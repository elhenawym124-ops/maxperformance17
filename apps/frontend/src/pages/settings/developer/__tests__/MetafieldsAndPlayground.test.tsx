// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const { mockDevFetch, mockGlobalFetch } = vi.hoisted(() => ({
  mockDevFetch: vi.fn(),
  mockGlobalFetch: vi.fn(),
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

vi.mock("../devApi", () => ({
  devFetch: (...args: unknown[]) => mockDevFetch(...args),
  copyText: vi.fn(async () => true),
}));

import MetafieldsTab from "../MetafieldsTab";
import ApiDocsTab from "../ApiDocsTab";
import OAuthAppsTab from "../OAuthAppsTab";

describe("Option 2 & 3 Frontend: MetafieldsTab, API Playground & OAuth App Review", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", mockGlobalFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  it("loads and lists merchant metafields cleanly and deletes a metafield", async () => {
    mockDevFetch.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path.startsWith("/metafields") && (!opts?.method || opts.method === "GET")) {
        return {
          metafields: [
            {
              id: "mf-1",
              companyId: "comp-1",
              ownerType: "PRODUCT",
              ownerId: "prod-1",
              namespace: "erp",
              key: "bin_code",
              type: "single_line_text_field",
              value: "B-12",
              createdAt: "2026-12-07T00:00:00Z",
              updatedAt: "2026-12-07T01:00:00Z",
            },
          ],
        };
      }
      if (path === "/metafields/mf-1" && opts?.method === "DELETE") {
        return { success: true };
      }
      return { success: true };
    });

    render(<MetafieldsTab />);

    expect(await screen.findByText("bin_code")).toBeInTheDocument();
    expect(screen.getByText("B-12")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "حذف" }));
    await waitFor(() => {
      expect(mockDevFetch).toHaveBeenCalledWith("/metafields/mf-1", { method: "DELETE" });
    });
  });

  it("runs interactive API Playground request with custom Sandbox key, version header and status telemetry", async () => {
    mockGlobalFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({
        "x-maxp-api-version": "2026-10",
      }),
      json: async () => ({ success: true, products: [{ id: "p-1" }] }),
    });

    render(<ApiDocsTab />);

    fireEvent.change(screen.getByLabelText(/مفتاح الـ API|Authorization|مفتاح/i), {
      target: { value: "mxp_test_demo_sandbox_1234" },
    });
    expect(screen.getByText(/Sandbox/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /جرّب|Try/i }));

    await waitFor(() => {
      expect(mockGlobalFetch).toHaveBeenCalledWith(
        expect.stringContaining("/public/ext/products"),
        expect.objectContaining({
          method: "GET",
          headers: expect.objectContaining({
            authorization: "Bearer mxp_test_demo_sandbox_1234",
            "X-MaxP-API-Version": "2026-10",
          }),
        }),
      );
      expect(screen.getByText("HTTP 200")).toBeInTheDocument();
    });
  });

  it("submits private OAuth app for public review and shows public App Directory", async () => {
    mockDevFetch.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === "/apps") {
        return {
          apps: [
            {
              id: "app-priv-1",
              name: "Invoice Sync",
              description: "Syncs VAT invoices automatically",
              clientId: "mxp_app_inv",
              maskedClientSecret: "mxp_sec_••••",
              redirectUris: ["https://inv.example.com/cb"],
              scopes: ["orders:read"],
              distributionType: "PRIVATE",
              reviewStatus: "PRIVATE",
              isActive: true,
              createdAt: "2026-12-07T00:00:00Z",
            },
          ],
        };
      }
      if (path === "/apps/installed") return { installations: [] };
      if (path === "/scopes") return { scopes: [] };
      if (path === "/apps/directory") {
        return {
          apps: [
            {
              id: "app-pub-1",
              name: "Aramex Pro Connector",
              description: "Direct airwaybill sync",
              clientId: "mxp_app_ara",
              redirectUri: "https://aramex.example.com/cb",
              scopes: ["orders:read", "orders:write"],
              distributionType: "PUBLIC",
              reviewStatus: "APPROVED",
              reviewedAt: "2026-12-07T00:00:00Z",
            },
          ],
        };
      }
      if (path === "/apps/app-priv-1/submit-review" && opts?.method === "POST") {
        return { success: true };
      }
      return {};
    });

    render(<OAuthAppsTab />);

    expect(await screen.findByText("Invoice Sync")).toBeInTheDocument();
    expect(screen.getByText("Aramex Pro Connector")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "تقديم للنشر العام" }));
    await waitFor(() => {
      expect(mockDevFetch).toHaveBeenCalledWith(
        "/apps/app-priv-1/submit-review",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });
});
