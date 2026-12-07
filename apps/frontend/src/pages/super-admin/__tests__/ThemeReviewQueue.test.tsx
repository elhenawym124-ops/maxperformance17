// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { mockGet, mockPost, mockToastError, mockToastSuccess } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockPost: vi.fn(),
  mockToastError: vi.fn(),
  mockToastSuccess: vi.fn(),
}));

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

import ThemeReviewQueue from "../ThemeReviewQueue";

const baseDevelopers = [
  {
    id: "dev-row-1",
    userId: "user-dev-active",
    slug: "nile-studio",
    displayName: "Nile Studio",
    bio: "Modern Arabic themes",
    website: "https://nile.example.com",
    supportEmail: "support@nile.example.com",
    status: "ACTIVE",
  },
  {
    id: "dev-row-2",
    userId: "user-dev-suspended",
    slug: "suspended-studio",
    displayName: "Suspended Studio",
    bio: "Suspended dev",
    website: "",
    supportEmail: "bad@example.com",
    status: "SUSPENDED",
  },
];

const baseReleases = [
  {
    id: "rel-review-1",
    developerId: "user-dev-active",
    slug: "nile-fashion",
    version: "1.0.0",
    status: "IN_REVIEW",
    previewImage: "/uploads/theme-marketplace/nile-cover.webp",
    changelog: "Initial release",
    manifest: {
      category: "أزياء",
      highlights: ["دعم RTL كامل"],
      showcaseUrls: ["https://swfy.maxp.online/shop"],
      pricing: { pricingModel: "FREE", monthlyPrice: 0, currency: "EGP" },
    },
    gateReport: {
      valid: false,
      score: 94,
      errors: ["Security: <script tag in \"pages.home\"."],
      warnings: [],
    },
    createdAt: "2026-12-06T00:00:00Z",
  },
  {
    id: "rel-review-suspended",
    developerId: "user-dev-suspended",
    slug: "suspended-theme",
    version: "1.0.0",
    status: "IN_REVIEW",
    manifest: {
      pricing: { pricingModel: "FREE", monthlyPrice: 0, currency: "EGP" },
    },
    gateReport: { valid: true, score: 100, errors: [], warnings: [] },
    createdAt: "2026-12-05T00:00:00Z",
  },
  {
    id: "rel-approved-1",
    developerId: "user-dev-active",
    slug: "nile-luxe",
    version: "2.0.0",
    status: "APPROVED",
    manifest: {
      pricing: { pricingModel: "ONE_TIME", monthlyPrice: 490, currency: "EGP" },
    },
    gateReport: { valid: true, score: 100, errors: [], warnings: [] },
    createdAt: "2026-12-04T00:00:00Z",
  },
  {
    id: "rel-yanked-1",
    developerId: "user-dev-active",
    slug: "nile-old",
    version: "0.9.0",
    status: "YANKED",
    manifest: {
      pricing: { pricingModel: "FREE", monthlyPrice: 0, currency: "EGP" },
    },
    gateReport: { valid: true, score: 100, errors: [], warnings: [] },
    createdAt: "2026-12-03T00:00:00Z",
  },
  {
    id: "rel-draft-1",
    developerId: null,
    slug: "official-draft",
    version: "1.0.0",
    status: "DRAFT",
    manifest: {
      pricing: { pricingModel: "FREE", monthlyPrice: 0, currency: "EGP" },
    },
    gateReport: { valid: true, score: 100, errors: [], warnings: [] },
    createdAt: "2026-12-02T00:00:00Z",
  },
];

const basePayouts = [
  {
    id: "pay_101",
    developerUserId: "user-dev-active",
    developerSlug: "nile-studio",
    developerName: "Nile Studio",
    amount: 500,
    currency: "EGP",
    method: "INSTAPAY",
    accountHolder: "Nile Studio",
    bankName: "",
    accountNumber: "nile@instapay",
    status: "PENDING",
    notes: "December cycle",
    adminNotes: "",
    transferReference: "",
    requestedAt: "2026-12-06T00:00:00Z",
    processedAt: null,
  },
];

describe("ThemeReviewQueue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mockGet.mockImplementation(async (url: string) => {
      if (url === "/super-admin/theme-marketplace/releases") {
        return { data: { success: true, data: baseReleases } };
      }
      if (url === "/super-admin/theme-marketplace/developers") {
        return { data: { success: true, data: baseDevelopers } };
      }
      if (url === "/super-admin/theme-marketplace/payout-requests") {
        return { data: { success: true, data: basePayouts } };
      }
      if (url === "/super-admin/theme-marketplace/releases/rel-review-1/preview") {
        return {
          data: {
            success: true,
            data: {
              themeId: "nile-fashion",
              version: "1.0.0",
              status: "IN_REVIEW",
              theme: {
                name: "Nile Fashion",
                direction: "rtl",
                customCss: ".hero-btn { border-radius: 12px; }",
                tokens: { typography: { headingFont: "Cairo", bodyFont: "Cairo" } },
                pages: { home: { sections: [{ type: "hero-banner" }] } },
              },
            },
          },
        };
      }
      return { data: { success: true, data: [] } };
    });

    mockPost.mockResolvedValue({ data: { success: true, data: {} } });
  });

  afterEach(() => {
    cleanup();
  });

  it("loads with limit=200, renders showcaseUrls, inspects theme.json/customCss, and clears notes on selection change", async () => {
    render(
      <MemoryRouter>
        <ThemeReviewQueue />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "nile-fashion" })).toBeInTheDocument();
    });

    expect(mockGet).toHaveBeenCalledWith("/super-admin/theme-marketplace/releases", {
      params: { limit: 200 },
    });
    expect(screen.getByText("swfy.maxp.online/shop")).toBeInTheDocument();

    // Only security stage fails for Security: error while structure passes
    const securityCard = screen.getByText("الأمان والسلامة").closest("div")?.parentElement;
    const structureCard = screen.getByText("البنية والمميزات").closest("div")?.parentElement;
    expect(securityCard).toHaveTextContent("فشل");
    expect(structureCard).toHaveTextContent("مجتاز");

    // Inspect theme.json & CSS
    fireEvent.click(screen.getByRole("button", { name: /فحص theme\.json و CSS/ }));
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        "/super-admin/theme-marketplace/releases/rel-review-1/preview",
      );
      expect(screen.getByText(/\.hero-btn \{ border-radius: 12px; \}/)).toBeInTheDocument();
    });

    // Type notes then switch release -> notes must reset
    const notesBox = screen.getByPlaceholderText(/اكتب ملاحظات واضحة/);
    fireEvent.change(notesBox, { target: { value: "Fix security issue" } });
    expect(notesBox).toHaveValue("Fix security issue");

    fireEvent.click(screen.getByRole("button", { name: /suspended-theme/ }));
    await waitFor(() => {
      expect(screen.getByText(/حساب المطوّر.*موقوف حالياً/)).toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText(/اكتب ملاحظات واضحة/)).toHaveValue("");
    expect(screen.getByRole("button", { name: /اعتماد مبدئي/ })).toBeDisabled();
  });

  it("surfaces partial load failure banner when payout-requests fails", async () => {
    mockGet.mockImplementation(async (url: string) => {
      if (url === "/super-admin/theme-marketplace/releases") {
        return { data: { success: true, data: baseReleases } };
      }
      if (url === "/super-admin/theme-marketplace/developers") {
        return { data: { success: true, data: baseDevelopers } };
      }
      if (url === "/super-admin/theme-marketplace/payout-requests") {
        throw new Error("Network 500");
      }
      return { data: { success: true, data: [] } };
    });

    render(
      <MemoryRouter>
        <ThemeReviewQueue />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/تنبيه تحميل جزئي/)).toBeInTheDocument();
      expect(screen.getByText(/تعذر تحميل طلبات سحب الأرباح/)).toBeInTheDocument();
    });
  });

  it("blocks invalid price override on publish and submits valid override", async () => {
    render(
      <MemoryRouter>
        <ThemeReviewQueue />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "nile-fashion" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /معتمد للنشر/ }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "nile-luxe" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("تعديل السعر قبل النشر"));
    const priceInput = screen.getByRole("spinbutton");
    fireEvent.change(priceInput, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: /نشر في المتجر العام/ }));

    expect(mockToastError).toHaveBeenCalledWith(expect.stringContaining("50"));
    expect(mockPost).not.toHaveBeenCalledWith(
      expect.stringContaining("/publish"),
      expect.anything(),
    );

    fireEvent.change(priceInput, { target: { value: "750" } });
    fireEvent.click(screen.getByRole("button", { name: /نشر في المتجر العام/ }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        "/super-admin/theme-marketplace/releases/rel-approved-1/publish",
        { pricingOverride: { pricingModel: "ONE_TIME", monthlyPrice: 750, currency: "EGP" } },
      );
    });
  });

  it("supports DRAFTS tab, YANKED republish, and requires rejection reason on payouts", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);

    render(
      <MemoryRouter>
        <ThemeReviewQueue />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "nile-fashion" })).toBeInTheDocument();
    });

    // DRAFTS tab shows official draft and Publish button
    fireEvent.click(screen.getByRole("button", { name: /المسودات/ }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "official-draft" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /نشر القالب الرسمي/ })).toBeInTheDocument();
    });

    // REJECTED / YANKED tab shows Republish button
    fireEvent.click(screen.getByRole("button", { name: /مرفوض \/ مسحوب/ }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "nile-old" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /إعادة نشر في المتجر العام/ }));
    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        "/super-admin/theme-marketplace/releases/rel-yanked-1/publish",
        undefined,
      );
    });

    // PAYOUTS tab requires reason when rejecting
    fireEvent.click(screen.getByRole("button", { name: /طلبات السحب/ }));
    await waitFor(() => {
      expect(screen.getByText(/nile@instapay/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "رفض" }));
    expect(mockToastError).toHaveBeenCalledWith(expect.stringContaining("سبب رفض طلب السحب"));
    expect(mockPost).not.toHaveBeenCalledWith(
      expect.stringContaining("/payout-requests/"),
      expect.anything(),
    );

    confirmSpy.mockRestore();
  });

  it("supports official theme upload modal and developer view-themes filter", async () => {
    const newDraft = {
      id: "rel-official-new",
      developerId: null,
      slug: "maxp-official-new",
      version: "1.2.0",
      status: "DRAFT",
      manifest: { pricing: { pricingModel: "FREE", monthlyPrice: 0, currency: "EGP" } },
      gateReport: { valid: true, score: 100, errors: [], warnings: [] },
      createdAt: "2026-12-07T00:00:00Z",
    };
    mockPost.mockResolvedValueOnce({ data: { success: true, data: newDraft } });

    const { container } = render(
      <MemoryRouter>
        <ThemeReviewQueue />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "nile-fashion" })).toBeInTheDocument();
    });

    // Open official upload modal & upload JSON file
    fireEvent.click(screen.getByRole("button", { name: /رفع قالب رسمي/ }));
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const themeFile = new File(
      [JSON.stringify({ slug: "maxp-official-new", name: "Official New" })],
      "theme.json",
      { type: "application/json" },
    );
    Object.defineProperty(themeFile, "text", {
      value: async () => JSON.stringify({ slug: "maxp-official-new", name: "Official New" }),
    });
    fireEvent.change(fileInput, { target: { files: [themeFile] } });
    fireEvent.change(screen.getByPlaceholderText("1.0.0"), { target: { value: "1.2.0" } });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /فحص ورفع المسودة/ })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole("button", { name: /فحص ورفع المسودة/ }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/super-admin/theme-marketplace/releases", {
        themeJson: { slug: "maxp-official-new", name: "Official New" },
        version: "1.2.0",
        changelog: undefined,
      });
    });

    // Switch to DEVELOPERS tab and click "عرض القوالب" for Nile Studio
    fireEvent.click(screen.getByRole("button", { name: /المطورون/ }));
    await waitFor(() => {
      expect(screen.getByText("Nile Studio")).toBeInTheDocument();
    });
    const viewButtons = screen.getAllByRole("button", { name: "عرض القوالب" });
    fireEvent.click(viewButtons[0]!);

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/بحث باسم القالب/)).toHaveValue("nile-studio");
      expect(screen.getByRole("heading", { name: "nile-fashion" })).toBeInTheDocument();
    });
  });
});
