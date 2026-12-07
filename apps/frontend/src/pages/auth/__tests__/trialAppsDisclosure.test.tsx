// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import arAuth from "../../../locales/ar/sections/ui/auth.json";
import enAuth from "../../../locales/en/sections/ui/auth.json";
import Register from "../Register";
import {
  type BusinessSpecialty,
  type MarketplaceAppSummary,
  buildTrialDisclosure,
  extractMarketplaceApps,
  formatTrialAmount,
} from "../trialAppsDisclosure";

const mockNavigate = vi.fn();
const mockRegister = vi.fn();
let currentLanguage: "ar" | "en" = "ar";

const lookupTranslation = (dict: Record<string, unknown>, path: string): string | null => {
  const parts = path.split(".");
  let cursor: unknown = dict;
  for (const part of parts) {
    if (!cursor || typeof cursor !== "object" || !(part in cursor)) return null;
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return typeof cursor === "string" ? cursor : null;
};

const translate = (key: string, params?: Record<string, unknown>): string => {
  const source = currentLanguage === "en" ? { auth: enAuth } : { auth: arAuth };
  const raw = lookupTranslation(source, key) ?? key;
  if (!params) return raw;
  return raw.replace(/\{\{(\w+)\}\}/g, (_, token: string) =>
    params[token] !== undefined && params[token] !== null ? String(params[token]) : "",
  );
};

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: translate,
    i18n: {
      get language() {
        return currentLanguage;
      },
      changeLanguage: async (next: string) => {
        currentLanguage = next.startsWith("en") ? "en" : "ar";
      },
    },
  }),
}));

vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    register: (...args: unknown[]) => mockRegister(...args),
  }),
}));

vi.mock("../../../utils/platformSiteMetaPixel", () => ({
  trackPlatformSiteCompleteRegistration: vi.fn(),
  trackPlatformSiteCustomEvent: vi.fn(),
  trackPlatformSiteCustomEventWhenReady: vi.fn(() => () => {}),
}));

vi.mock("../../../config/environment", () => ({
  getApiUrl: () => "http://localhost:4000/api/v1",
  getBackendUrl: () => "http://localhost:4000",
  envConfig: { backendUrl: "http://localhost:4000" },
}));

const MOCK_SPECIALTIES: BusinessSpecialty[] = [
  {
    id: "bizsp_ecommerce_retail",
    slug: "ecommerce-retail",
    nameAr: "التجارة والمتاجر",
    nameEn: "E-commerce & Retail",
    icon: "ShoppingBag",
    autoInstallOnSignup: true,
    appSlugs: [
      "store",
      "quantity-offers-pro",
      "commerce-advanced",
      "procurement-pro",
      "order-source-tracking",
      "crm-lite",
      "analytics-basic",
      "ai-chat-basic",
      "facebook-ads-pro",
      "conversion-suite",
      "ugc-reviews-pro",
    ],
  },
  {
    id: "bizsp_cafe_restaurant",
    slug: "cafe-restaurant",
    nameAr: "كافيه ومطاعم",
    nameEn: "Cafe & Restaurant",
    icon: "Utensils",
    autoInstallOnSignup: true,
    appSlugs: ["pos-terminal", "analytics-basic", "crm-lite"],
  },
  {
    id: "bizsp_manual_only",
    slug: "manual-only",
    nameAr: "نشاط بدون تثبيت تلقائي",
    nameEn: "Manual Setup Only",
    icon: "Briefcase",
    autoInstallOnSignup: false,
    appSlugs: ["store", "analytics-basic"],
  },
];

const MOCK_MARKETPLACE_APPS: MarketplaceAppSummary[] = [
  { slug: "store", name: "المتجر (حسب الاستهلاك)", monthlyPrice: 699, pricingModel: "PAY_PER_USE" },
  { slug: "quantity-offers-pro", name: "عروض الكميات", monthlyPrice: 149, pricingModel: "SUBSCRIPTION" },
  { slug: "commerce-advanced", name: "المبيعات المتقدمة", monthlyPrice: 179, pricingModel: "SUBSCRIPTION" },
  { slug: "procurement-pro", name: "المشتريات وإدارة الموردين", monthlyPrice: 199, pricingModel: "SUBSCRIPTION" },
  { slug: "order-source-tracking", name: "تتبع مصادر الطلبات", monthlyPrice: 99, pricingModel: "SUBSCRIPTION" },
  { slug: "crm-lite", name: "CRM الخفيف", monthlyPrice: 0, pricingModel: "FREE" },
  { slug: "analytics-basic", name: "التحليلات الأساسية", monthlyPrice: 249, pricingModel: "SUBSCRIPTION" },
  { slug: "ai-chat-basic", name: "محادثات AI الأساسية", monthlyPrice: 0, pricingModel: "PAY_PER_USE" },
  { slug: "facebook-ads-pro", name: "إعلانات فيسبوك وانستجرام", monthlyPrice: 0, pricingModel: "SUBSCRIPTION" },
  { slug: "conversion-suite", name: "أدوات رفع التحويل", monthlyPrice: 349, pricingModel: "SUBSCRIPTION" },
  { slug: "ugc-reviews-pro", name: "تقييمات العملاء", monthlyPrice: 199, pricingModel: "SUBSCRIPTION" },
  { slug: "pos-terminal", name: "نقطة البيع", monthlyPrice: 198, pricingModel: "SUBSCRIPTION" },
];

const fillBaseForm = (container: HTMLElement) => {
  fireEvent.change(container.querySelector('input[name="fullName"]')!, {
    target: { value: "أحمد محمد" },
  });
  fireEvent.change(container.querySelector('input[name="companyName"]')!, {
    target: { value: "شركة الأمل" },
  });
  fireEvent.change(container.querySelector('input[name="email"]')!, {
    target: { value: "owner@example.com" },
  });
  fireEvent.change(container.querySelector('input[name="phone"]')!, {
    target: { value: "01012345678" },
  });
  fireEvent.change(container.querySelector('input[name="password"]')!, {
    target: { value: "StrongPass#123" },
  });
};

const setupFetchMock = (options?: {
  specialties?: BusinessSpecialty[];
  marketplaceApps?: MarketplaceAppSummary[];
  marketplaceFails?: boolean;
  specialtiesFails?: boolean;
  defaultTrialDays?: number;
}) => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/auth/business-specialties")) {
      if (options?.specialtiesFails) {
        throw new Error("Network failure");
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            items: options?.specialties ?? MOCK_SPECIALTIES,
            defaultTrialDays: options?.defaultTrialDays ?? 14,
          },
        }),
      } as Response;
    }

    if (url.includes("/marketplace/apps")) {
      if (options?.marketplaceFails) {
        return {
          ok: false,
          status: 500,
          json: async () => ({ success: false }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: options?.marketplaceApps ?? MOCK_MARKETPLACE_APPS,
        }),
      } as Response;
    }

    return { ok: true, status: 200, json: async () => ({}) } as Response;
  });

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("trialAppsDisclosure helper", () => {
  it("computes app count, monthly sum, and PAY_PER_USE flags dynamically from mock data", () => {
    const summary = buildTrialDisclosure(MOCK_SPECIALTIES[0], MOCK_MARKETPLACE_APPS);

    expect(summary.shouldDisclose).toBe(true);
    expect(summary.requiresConsent).toBe(true);
    expect(summary.appCount).toBe(11);
    expect(summary.monthlyTotal).toBe(2122);
    expect(summary.pricesAvailable).toBe(true);
    expect(formatTrialAmount(summary.monthlyTotal)).toBe("2,122");

    const store = summary.apps.find((a) => a.slug === "store");
    const aiChat = summary.apps.find((a) => a.slug === "ai-chat-basic");
    expect(store).toMatchObject({ isPayPerUse: true, monthlyPrice: 699 });
    expect(aiChat).toMatchObject({ isPayPerUse: true, monthlyPrice: 0 });
  });

  it("hides disclosure when autoInstallOnSignup is false or landingBundle is active", () => {
    expect(buildTrialDisclosure(MOCK_SPECIALTIES[2], MOCK_MARKETPLACE_APPS).shouldDisclose).toBe(false);
    expect(
      buildTrialDisclosure(MOCK_SPECIALTIES[0], MOCK_MARKETPLACE_APPS, {
        landingBundle: "store-complete-bundle",
      }).shouldDisclose,
    ).toBe(false);
  });

  it("keeps disclosure and consent required when marketplace API fails", () => {
    const summary = buildTrialDisclosure(MOCK_SPECIALTIES[1], [], { marketplaceFailed: true });
    expect(summary.shouldDisclose).toBe(true);
    expect(summary.requiresConsent).toBe(true);
    expect(summary.pricesAvailable).toBe(false);
    expect(summary.appCount).toBe(3);
    expect(summary.apps.map((a) => a.slug)).toEqual(["pos-terminal", "analytics-basic", "crm-lite"]);
  });

  it("extracts marketplace apps from array or nested payloads", () => {
    expect(extractMarketplaceApps({ data: [{ slug: "store" }] })).toHaveLength(1);
    expect(extractMarketplaceApps({ data: { apps: [{ slug: "store" }] } })).toHaveLength(1);
    expect(extractMarketplaceApps(null)).toEqual([]);
  });
});

describe("Register trial apps disclosure & required consent", () => {
  beforeEach(() => {
    currentLanguage = "ar";
    vi.clearAllMocks();
    mockRegister.mockResolvedValue({ role: "OWNER" });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows app count, computed monthly total, PAY_PER_USE badge, and enforces required consent checkbox", async () => {
    setupFetchMock();
    const { container } = render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );

    const selectTrigger = await screen.findByRole("button", { name: /اختر نوع نشاطك التجاري/ });
    fireEvent.click(selectTrigger);
    fireEvent.click(screen.getByRole("button", { name: "التجارة والمتاجر" }));

    const disclosure = await screen.findByTestId("trial-apps-disclosure");
    expect(disclosure.textContent).toContain("11 تطبيق");
    expect(screen.getByTestId("trial-apps-monthly-total").textContent).toContain("2,122 ج.م/شهر");

    const storeRow = screen.getByTestId("trial-app-store");
    expect(storeRow.textContent).toContain("المتجر (حسب الاستهلاك)");
    expect(storeRow.textContent).toContain("حسب الاستخدام");
    expect(storeRow.textContent).toContain("699 ج.م/شهر");

    const aiRow = screen.getByTestId("trial-app-ai-chat-basic");
    expect(aiRow.textContent).toContain("محادثات AI الأساسية");
    expect(aiRow.textContent).toContain("حسب الاستخدام");

    fillBaseForm(container);

    // Submitting without checking consent must NOT submit registration
    fireEvent.click(screen.getByRole("button", { name: "إنشاء حساب" }));
    expect(mockRegister).not.toHaveBeenCalled();
    expect(
      within(disclosure).getByText(arAuth.trialDisclosure.consentRequired),
    ).toBeTruthy();

    // Checking consent submits with exact original payload
    const checkbox = screen.getByRole("checkbox", {
      name: arAuth.trialDisclosure.consentLabel,
    });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "إنشاء حساب" }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledTimes(1);
    });
    expect(mockRegister).toHaveBeenCalledWith({
      firstName: "أحمد",
      lastName: "محمد",
      companyName: "شركة الأمل",
      email: "owner@example.com",
      password: "StrongPass#123",
      phone: "01012345678",
      partnerCode: undefined,
      businessSpecialtyId: "bizsp_ecommerce_retail",
      landingBundle: undefined,
      utm: undefined,
    });
  });

  it("updates disclosure dynamically when specialty changes and resets consent", async () => {
    setupFetchMock();
    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );

    const selectTrigger = await screen.findByRole("button", { name: /اختر نوع نشاطك التجاري/ });
    fireEvent.click(selectTrigger);
    fireEvent.click(screen.getByRole("button", { name: "التجارة والمتاجر" }));

    const disclosure = await screen.findByTestId("trial-apps-disclosure");
    expect(disclosure.textContent).toContain("11 تطبيق");
    expect(screen.getByTestId("trial-apps-monthly-total").textContent).toContain("2,122 ج.م/شهر");

    const checkbox = screen.getByRole("checkbox", {
      name: arAuth.trialDisclosure.consentLabel,
    }) as HTMLInputElement;
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);

    // Switch specialty to Cafe & Restaurant
    fireEvent.click(screen.getByRole("button", { name: /التجارة والمتاجر/ }));
    fireEvent.click(screen.getByRole("button", { name: "كافيه ومطاعم" }));

    expect(disclosure.textContent).toContain("3 تطبيق");
    expect(screen.getByTestId("trial-apps-monthly-total").textContent).toContain("447 ج.م/شهر");
    expect(screen.getByTestId("trial-app-pos-terminal").textContent).toContain("نقطة البيع");
    expect(screen.queryByTestId("trial-app-store")).toBeNull();
    expect(checkbox.checked).toBe(false);
  });

  it("keeps registration working gracefully when marketplace API fails", async () => {
    setupFetchMock({ marketplaceFails: true });
    const { container } = render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );

    const selectTrigger = await screen.findByRole("button", { name: /اختر نوع نشاطك التجاري/ });
    fireEvent.click(selectTrigger);
    fireEvent.click(screen.getByRole("button", { name: "كافيه ومطاعم" }));

    const disclosure = await screen.findByTestId("trial-apps-disclosure");
    expect(disclosure.textContent).toContain(arAuth.trialDisclosure.pricesUnavailable);
    expect(screen.queryByTestId("trial-apps-monthly-total")).toBeNull();
    expect(screen.getByTestId("trial-app-pos-terminal")).toBeTruthy();

    fillBaseForm(container);
    fireEvent.click(screen.getByRole("button", { name: "إنشاء حساب" }));
    expect(mockRegister).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: arAuth.trialDisclosure.consentLabel }));
    fireEvent.click(screen.getByRole("button", { name: "إنشاء حساب" }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledTimes(1);
    });
  });

  it("skips disclosure and consent when specialty has autoInstallOnSignup=false", async () => {
    setupFetchMock();
    const { container } = render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );

    const selectTrigger = await screen.findByRole("button", { name: /اختر نوع نشاطك التجاري/ });
    fireEvent.click(selectTrigger);
    fireEvent.click(screen.getByRole("button", { name: "نشاط بدون تثبيت تلقائي" }));

    expect(screen.queryByTestId("trial-apps-disclosure")).toBeNull();

    fillBaseForm(container);
    fireEvent.click(screen.getByRole("button", { name: "إنشاء حساب" }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledTimes(1);
    });
  });

  it("keeps registration working when business-specialties API fails", async () => {
    setupFetchMock({ specialtiesFails: true });
    const { container } = render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );

    fillBaseForm(container);
    expect(screen.queryByTestId("trial-apps-disclosure")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "إنشاء حساب" }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledTimes(1);
    });
  });

  it("renders English i18n copy when language is en", async () => {
    currentLanguage = "en";
    setupFetchMock();
    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );

    const selectTrigger = await screen.findByRole("button", { name: /Select your business type/ });
    fireEvent.click(selectTrigger);
    fireEvent.click(screen.getByRole("button", { name: "E-commerce & Retail" }));

    const disclosure = await screen.findByTestId("trial-apps-disclosure");
    expect(disclosure.textContent).toContain("Auto-installed trial apps (11 apps)");
    expect(screen.getByTestId("trial-apps-monthly-total").textContent).toContain("2,122 EGP/mo");
    expect(screen.getByTestId("trial-app-store").textContent).toContain("Pay per use");
    expect(
      screen.getByRole("checkbox", { name: enAuth.trialDisclosure.consentLabel }),
    ).toBeTruthy();
  });
});
