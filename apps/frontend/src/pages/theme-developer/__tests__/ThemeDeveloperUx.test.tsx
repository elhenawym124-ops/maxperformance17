// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const {
  mockGetDeveloperProfile,
  mockListDeveloperReleases,
  mockGetDeveloperAnalytics,
  mockListDeveloperReviews,
  mockListDeveloperSupportTickets,
  mockCreateDeveloperPreviewToken,
  mockDeleteDeveloperDraft,
  mockGetDeveloperSpec,
  mockUploadDeveloperImage,
} = vi.hoisted(() => ({
  mockGetDeveloperProfile: vi.fn(),
  mockListDeveloperReleases: vi.fn(),
  mockGetDeveloperAnalytics: vi.fn(),
  mockListDeveloperReviews: vi.fn(),
  mockListDeveloperSupportTickets: vi.fn(),
  mockCreateDeveloperPreviewToken: vi.fn(),
  mockDeleteDeveloperDraft: vi.fn(),
  mockGetDeveloperSpec: vi.fn(),
  mockUploadDeveloperImage: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: vi.fn(async () => ({ data: { stores: [] } })),
    post: vi.fn(async () => ({ data: {} })),
    delete: vi.fn(async () => ({ data: {} })),
  },
}));

vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    user: { id: "u-1", email: "sofy@gmail.com", role: "OWNER", firstName: "Sofy" },
    isAuthenticated: true,
    logout: vi.fn(),
    switchCompany: vi.fn(),
  }),
}));

vi.mock("../../../services/themeMarketplaceService", () => ({
  themeMarketplaceService: {
    getDeveloperProfile: (...args: unknown[]) => mockGetDeveloperProfile(...args),
    listDeveloperReleases: (...args: unknown[]) => mockListDeveloperReleases(...args),
    getDeveloperAnalytics: (...args: unknown[]) => mockGetDeveloperAnalytics(...args),
    listDeveloperReviews: (...args: unknown[]) => mockListDeveloperReviews(...args),
    listDeveloperSupportTickets: (...args: unknown[]) => mockListDeveloperSupportTickets(...args),
    createDeveloperPreviewToken: (...args: unknown[]) => mockCreateDeveloperPreviewToken(...args),
    deleteDeveloperDraft: (...args: unknown[]) => mockDeleteDeveloperDraft(...args),
    getDeveloperSpec: (...args: unknown[]) => mockGetDeveloperSpec(...args),
    uploadDeveloperImage: (...args: unknown[]) => mockUploadDeveloperImage(...args),
  },
}));

import ThemeDeveloperDashboard from "../ThemeDeveloperDashboard";
import ThemeDeveloperSettings from "../ThemeDeveloperSettings";
import DeveloperDocsPage from "../DeveloperDocsPage";
import SubmitThemePage from "../SubmitThemePage";

describe("Theme Developer Portal UX & Responsive Fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDeveloperProfile.mockResolvedValue({
      id: "dev-1",
      displayName: "Sofy Studio QA",
      slug: "sofy-studio-qa",
      status: "ACTIVE",
      bio: "",
      website: "",
      supportEmail: "sofy@gmail.com",
    });
    mockGetDeveloperAnalytics.mockResolvedValue({ themes: [] });
    mockListDeveloperReviews.mockResolvedValue([]);
    mockListDeveloperSupportTickets.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it("renders nav without horizontal clipping, displays theme name + slug, delete button, and inline preview banner", async () => {
    mockListDeveloperReleases.mockResolvedValue([
      {
        id: "rel-1",
        slug: "sofy-qa-starter-theme",
        version: "1.0.0",
        status: "DRAFT",
        gateReport: { score: 100 },
        themeJson: { name: "Sofy QA Storefront" },
        manifest: { presets: [{ id: "p1", name: "Default" }] },
      },
    ]);
    mockCreateDeveloperPreviewToken.mockResolvedValue({ token: "tok_preview_123", expiresIn: 1800 });
    vi.spyOn(window, "open").mockReturnValue(null);

    render(
      <MemoryRouter initialEntries={["/developer/themes"]}>
        <ThemeDeveloperDashboard />
      </MemoryRouter>,
    );

    expect(await screen.findAllByText("Sofy QA Storefront")).not.toHaveLength(0);
    expect(screen.getAllByText("sofy-qa-starter-theme").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("حذف المسودة").length).toBeGreaterThan(0);

    const nav = document.querySelector("header nav");
    expect(nav?.className).toContain("flex-wrap");
    expect(nav?.className).not.toContain("overflow-x-auto");

    fireEvent.click(screen.getAllByRole("button", { name: "معاينة" })[0]);

    await waitFor(() => {
      expect(screen.getByText(/رابط المعاينة جاهز لقالب: Sofy QA Storefront/)).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "فتح المعاينة" })).toHaveAttribute(
      "href",
      expect.stringContaining("previewToken=tok_preview_123"),
    );
    expect(screen.getByRole("button", { name: "نسخ الرابط" })).toBeInTheDocument();

    mockDeleteDeveloperDraft.mockResolvedValue({ deleted: true });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mockListDeveloperReleases.mockResolvedValue([]);
    fireEvent.click(screen.getAllByLabelText("حذف المسودة")[0]);

    await waitFor(() => {
      expect(mockDeleteDeveloperDraft).toHaveBeenCalledWith("rel-1");
      expect(screen.queryByText(/رابط المعاينة جاهز لقالب:/)).not.toBeInTheDocument();
    });
  });

  it("hides the incomplete-profile CTA banner when already on /developer/settings", async () => {
    mockGetDeveloperProfile.mockResolvedValue(null);

    render(
      <MemoryRouter initialEntries={["/developer/settings"]}>
        <ThemeDeveloperSettings />
      </MemoryRouter>,
    );

    expect(await screen.findByText("إعدادات المطور")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(/لم تكمل ملف المطور بعد/)).not.toBeInTheDocument();
    });
  });

  it("renders DeveloperDocsPage spec terms cleanly without literal markdown backticks", async () => {
    mockGetDeveloperSpec.mockResolvedValue({
      requiredRootKeys: ["id", "name", "tokens", "pages"],
      requiredPages: ["home", "shop", "pdp", "cart"],
      requiredColors: ["primary"],
      requiredTypography: ["headingFont"],
      requiredShape: ["borderRadius"],
      blockedHosts: [],
      brandTokens: [],
      sectionTypes: ["hero-banner"],
      maxSectionsPerPage: 20,
      maxPresets: 6,
      maxGalleryImages: 6,
      maxImageUploadBytes: 10485760,
      errorJsonBytes: 65536,
    });

    render(
      <MemoryRouter initialEntries={["/developer/docs"]}>
        <DeveloperDocsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("themeValidator")).toBeInTheDocument();
    expect(screen.queryByText(/\(`themeValidator`\)/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\(`tokens`\)/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\(`community-starter-theme\.json`\)/)).not.toBeInTheDocument();
  });

  it("clarifies ZIP/screenshot image behavior and resets file inputs so same filenames can be re-selected", async () => {
    mockUploadDeveloperImage
      .mockResolvedValueOnce({ url: "https://cdn.example.com/cover-1.webp" })
      .mockResolvedValueOnce({ url: "https://cdn.example.com/cover-2.webp" });

    render(
      <MemoryRouter initialEntries={["/developer/submit"]}>
        <SubmitThemePage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/تظهر للتاجر في بطاقة سوق القوالب وصفحة التفاصيل فقط/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/يُحفظ القالب كمسودة للمعاينة الآمنة أولاً قبل إرساله للمراجعة والنشر/),
    ).toBeInTheDocument();

    const fileInputs = Array.from(
      document.querySelectorAll('input[type="file"]'),
    ) as HTMLInputElement[];
    const galleryInput = fileInputs[2];
    expect(galleryInput).toBeDefined();

    const screenshotFile = new File(["shot-bytes"], "screenshot.png", { type: "image/png" });
    fireEvent.change(galleryInput, { target: { files: [screenshotFile] } });

    await waitFor(() => {
      expect(mockUploadDeveloperImage).toHaveBeenCalledTimes(1);
    });
    expect(galleryInput.value).toBe("");

    fireEvent.change(galleryInput, { target: { files: [screenshotFile] } });

    await waitFor(() => {
      expect(mockUploadDeveloperImage).toHaveBeenCalledTimes(2);
    });
  });
});
