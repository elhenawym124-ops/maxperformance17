/** @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { FacebookSystemUserTokenCard } from "../FacebookSystemUserTokenCard";

vi.mock("../../../../utils/tokenManager", () => ({
  default: {
    createAuthHeaders: (extra: Record<string, string> = {}) => ({
      Authorization: "Bearer test-token",
      ...extra,
    }),
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, defaultVal?: string | Record<string, unknown>) => {
      if (typeof defaultVal === "string") return defaultVal;
      if (defaultVal && typeof defaultVal === "object" && typeof defaultVal.defaultValue === "string") {
        return defaultVal.defaultValue;
      }
      return _key;
    },
    i18n: { language: "ar" },
  }),
}));

const savedTenantStatus = {
  success: true,
  tenant: {
    id: "tok-1",
    scope: "TENANT",
    mode: "FALLBACK" as const,
    tokenLast4: "ZDZD",
    businessId: null,
    appId: "2269138506988734",
    label: "الاكسس",
    scopes: ["pages_show_list", "ads_management", "ads_read"],
    updatedAt: "2026-12-31T12:13:22.506Z",
  },
  central: null,
  effective: { source: "TENANT" as const, mode: "FALLBACK" as const },
};

describe("FacebookSystemUserTokenCard", () => {
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    originalFetch = global.fetch;
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    vi.clearAllMocks();
  });

  it("loads saved token status immediately on mount while collapsed and renders active metadata", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(savedTenantStatus),
    });
    global.fetch = fetchMock as any;

    render(<FacebookSystemUserTokenCard companyId="comp-1" userRole="COMPANY_ADMIN" />);

    await waitFor(() => {
      expect(screen.getByText(/فعّال - الشركة · احتياطي/)).toBeInTheDocument();
    });
    expect(screen.getByText("الاكسس")).toBeInTheDocument();
    expect(screen.getByText("••••ZDZD")).toBeInTheDocument();
    expect(screen.queryByText("غير مفعّل")).not.toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/facebook-system-user/status"),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer test-token",
          "X-Company-Id": "comp-1",
        }),
      }),
    );
  });

  it("renders saved token summary, permissions, and synced form fields when expanded", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(savedTenantStatus),
    }) as any;

    render(<FacebookSystemUserTokenCard companyId="comp-1" userRole="COMPANY_ADMIN" />);

    await waitFor(() => {
      expect(screen.getByText(/فعّال - الشركة/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /توكن السيستم يوزر/ }));

    expect(screen.getByTestId("saved-system-user-tokens")).toBeInTheDocument();
    expect(screen.getByText("App 2269138506988734")).toBeInTheDocument();
    expect(screen.getByText("pages_show_list")).toBeInTheDocument();
    expect(screen.getByText("ads_management")).toBeInTheDocument();
    expect(screen.getByDisplayValue("الاكسس")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تحديث التوكن" })).toBeInTheDocument();
  });

  it("saves a token and updates displayed saved metadata, then clears cleanly", async () => {
    const emptyStatus = { success: true, tenant: null, central: null, effective: null };
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/facebook-system-user/status")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(emptyStatus) });
      }
      if (url.includes("/facebook-system-user/token") && init?.method === "POST") {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(savedTenantStatus) });
      }
      if (url.includes("/facebook-system-user/token") && init?.method === "DELETE") {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ cleared: 1, ...emptyStatus }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
    });
    global.fetch = fetchMock as any;

    render(<FacebookSystemUserTokenCard companyId="comp-1" userRole="COMPANY_ADMIN" />);

    await waitFor(() => {
      expect(screen.getByText("غير مفعّل")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /توكن السيستم يوزر/ }));
    expect(screen.getByRole("button", { name: "إلغاء" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("توكن السيستم يوزر"), {
      target: { value: "EAAvalidSystemUserToken1234567890ZDZD" },
    });
    fireEvent.change(screen.getByPlaceholderText("وسم (اختياري)"), {
      target: { value: "الاكسس" },
    });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => {
      expect(screen.getByText("تم الحفظ والتحقق من التوكن")).toBeInTheDocument();
    });
    expect(screen.getByTestId("saved-system-user-tokens")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "إلغاء" })).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "إلغاء" }));
    await waitFor(() => {
      expect(screen.getByText("تم إلغاء التوكن")).toBeInTheDocument();
    });
    expect(screen.getByText("غير مفعّل")).toBeInTheDocument();
  });

  it("shows load failure state instead of falsely showing inactive when status request fails", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network down")) as any;

    render(<FacebookSystemUserTokenCard companyId="comp-1" userRole="COMPANY_ADMIN" />);

    await waitFor(() => {
      expect(screen.getByText("تعذّر تحميل الحالة")).toBeInTheDocument();
    });
    expect(screen.queryByText("غير مفعّل")).not.toBeInTheDocument();
  });
});
