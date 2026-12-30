// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Bundles from "../Bundles";
import BundleDetails from "../BundleDetails";
import { calculateBundleSavings, calculateBundleSummaryStats } from "../utils/bundleDiscount";

const { mockApiGet } = vi.hoisted(() => ({
  mockApiGet: vi.fn(),
}));

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockApiGet(...args),
  },
}));

vi.mock("../../../hooks/useAuthSimple", () => ({ useAuth: () => ({ user: { role: "OWNER" } }) }));

vi.mock("../../../utils/i18n-toast", () => ({
  tToast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("../../../seo/publicRouteSeo", () => ({
  applyDynamicPublicSeo: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (opts && "defaultValue" in opts && typeof opts.defaultValue === "string") {
        return opts.defaultValue;
      }
      if (key === "billing.bundles.savePercent") {
        return `وفّر ${opts?.percent}%`;
      }
      if (key === "billing.bundles.saveAmount") {
        return `وفر ${opts?.amount} ج.م (${opts?.pct}%)`;
      }
      if (key === "billing.bundles.avgSavings") return "متوسط التوفير";
      if (key === "billing.bundles.bestDeal") return "أفضل عرض";
      if (key === "billing.bundles.currencySymbol") return "ج.م";
      return key;
    },
  }),
}));

interface TestBundle {
  id: string;
  name: string;
  slug: string;
  description: string;
  monthlyPrice: number;
  discount: number;
  isActive: boolean;
  apps: Array<{
    id: string;
    name: string;
    slug: string;
    description: string;
    monthlyPrice: number;
  }>;
}

function makeBundle(
  slug: string,
  monthlyPrice: number,
  discount: number,
  appPrices: number[],
): TestBundle {
  return {
    id: `id-${slug}`,
    name: slug,
    slug,
    description: `desc-${slug}`,
    monthlyPrice,
    discount,
    isActive: true,
    apps: appPrices.map((price, idx) => ({
      id: `${slug}-app-${idx}`,
      name: `app-${idx}`,
      slug: `app-${slug}-${idx}`,
      description: `app-desc-${idx}`,
      monthlyPrice: price,
    })),
  };
}

const LIVE_CATALOG_BUNDLES: TestBundle[] = [
  makeBundle("financial-pricing-suite", 249, 86, [1788]),
  makeBundle("ai-inbox-bundle", 999, 0, [299, 0]),
  makeBundle("hr-complete-bundle", 299, 26, [342]),
  makeBundle("medical-bundle", 999, 37, [249, 299, 0]),
  makeBundle("cafe-complete-bundle", 399, 40, [746]),
  makeBundle("store-complete-bundle", 999, 66, [2737]),
  makeBundle("messaging-bundle", 999, 69, [149, 350, 99]),
  makeBundle("facebook-complete-bundle", 399, 27, [99, 0, 99, 149, 49]),
];

describe("calculateBundleSavings helper", () => {
  it("computes positive pct and savings when bundlePrice < sum(apps)", () => {
    const res = calculateBundleSavings(makeBundle("store-complete-bundle", 999, 66, [2737]));
    expect(res.originalPrice).toBe(2737);
    expect(res.savings).toBe(1738);
    expect(res.pct).toBe(64);
    expect(res.showBadge).toBe(true);
  });

  it("hides badge when savings is zero or rounds to 0%", () => {
    const exactZero = calculateBundleSavings(makeBundle("zero-bundle", 500, 50, [300, 200]));
    expect(exactZero.savings).toBe(0);
    expect(exactZero.pct).toBe(0);
    expect(exactZero.showBadge).toBe(false);

    const tinyDiff = calculateBundleSavings(makeBundle("tiny-bundle", 999, 20, [1000]));
    expect(tinyDiff.savings).toBe(1);
    expect(tinyDiff.pct).toBe(0);
    expect(tinyDiff.showBadge).toBe(false);
  });

  it("clamps negative percentages to 0 in average summary and hides badge", () => {
    const overpriced = calculateBundleSavings(makeBundle("messaging-bundle", 999, 69, [149, 350, 99]));
    expect(overpriced.savings).toBe(-401);
    expect(overpriced.pct).toBe(-67);
    expect(overpriced.showBadge).toBe(false);

    const stats = calculateBundleSummaryStats(LIVE_CATALOG_BUNDLES);
    expect(stats.avgSavingsPct).toBe(26);
    expect(stats.bestDealPct).toBe(86);
  });
});

describe("Bundles page display layer (BUNDLE-DISCOUNT-1)", () => {
  beforeEach(() => {
    mockApiGet.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders save badge and savings section for positive savings only", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        success: true,
        data: [makeBundle("store-complete-bundle", 999, 66, [2737])],
      },
    });

    render(
      <MemoryRouter>
        <Bundles />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("store-complete-bundle")).toBeTruthy();
    });

    expect(screen.getByText("وفّر 64%")).toBeTruthy();
    expect(screen.queryByText("وفّر 66%")).toBeNull();
    expect(screen.getByText("2737 ج.م")).toBeTruthy();
    expect(screen.getByText("وفر 1738 ج.م (64%)")).toBeTruthy();
  });

  it("renders no badge and no savings section when savings is zero", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        success: true,
        data: [makeBundle("zero-savings-bundle", 400, 35, [250, 150])],
      },
    });

    render(
      <MemoryRouter>
        <Bundles />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("zero-savings-bundle")).toBeTruthy();
    });

    expect(screen.queryByText(/وفّر/)).toBeNull();
    expect(screen.queryByText(/وفر/)).toBeNull();
  });

  it("renders no badge and no savings section when bundle price exceeds sum of apps (even if stored discount > 0)", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        success: true,
        data: [makeBundle("messaging-bundle", 999, 69, [149, 350, 99])],
      },
    });

    render(
      <MemoryRouter>
        <Bundles />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("messaging-bundle")).toBeTruthy();
    });

    expect(screen.queryByText(/وفّر/)).toBeNull();
    expect(screen.queryByText(/وفر/)).toBeNull();
  });

  it("matches live 8-bundle acceptance numbers: 26% avg, 86% best deal, exact per-card badges", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        success: true,
        data: LIVE_CATALOG_BUNDLES,
      },
    });

    render(
      <MemoryRouter>
        <Bundles />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("financial-pricing-suite")).toBeTruthy();
    });

    const avgLabel = screen.getByText("متوسط التوفير");
    expect(within(avgLabel.parentElement!).getByText("26%")).toBeTruthy();

    const bestLabel = screen.getByText("أفضل عرض");
    expect(within(bestLabel.parentElement!).getByText("86%")).toBeTruthy();

    const expectedBadges: Record<string, string | null> = {
      "financial-pricing-suite": "وفّر 86%",
      "cafe-complete-bundle": "وفّر 47%",
      "hr-complete-bundle": "وفّر 13%",
      "store-complete-bundle": "وفّر 64%",
      "ai-inbox-bundle": null,
      "medical-bundle": null,
      "messaging-bundle": null,
      "facebook-complete-bundle": null,
    };

    for (const [slug, badge] of Object.entries(expectedBadges)) {
      const heading = screen.getByRole("heading", { name: slug });
      const card = heading.closest(".bg-card") as HTMLElement;
      expect(card).toBeTruthy();
      const badgeMatch = within(card).queryByText(/وفّر \d+%/);
      if (badge === null) {
        expect(badgeMatch).toBeNull();
      } else {
        expect(badgeMatch?.textContent).toBe(badge);
      }
    }
  });
});

describe("BundleDetails display layer verification (BUNDLE-DISCOUNT-1)", () => {
  beforeEach(() => {
    mockApiGet.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows strike-through 2737 and savings 1738 (64%) for store-complete-bundle", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        success: true,
        data: makeBundle("store-complete-bundle", 999, 66, [2737]),
      },
    });

    render(
      <MemoryRouter initialEntries={["/marketplace/bundle/store-complete-bundle"]}>
        <Routes>
          <Route path="/marketplace/bundle/:slug" element={<BundleDetails />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "store-complete-bundle" })).toBeTruthy();
    });

    expect(screen.getByText("2737 ج.م")).toBeTruthy();
    expect(screen.getByText("وفرت 1738 ج.م (64%)")).toBeTruthy();
  });

  it("hides savings block completely for overpriced medical-bundle", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        success: true,
        data: makeBundle("medical-bundle", 999, 37, [249, 299, 0]),
      },
    });

    render(
      <MemoryRouter initialEntries={["/marketplace/bundle/medical-bundle"]}>
        <Routes>
          <Route path="/marketplace/bundle/:slug" element={<BundleDetails />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "medical-bundle" })).toBeTruthy();
    });

    expect(screen.queryByText(/وفرت/)).toBeNull();
    expect(screen.queryByText(/توفير استثنائي/)).toBeNull();
    expect(screen.queryByText("548 ج.م")).toBeNull();
  });
});
