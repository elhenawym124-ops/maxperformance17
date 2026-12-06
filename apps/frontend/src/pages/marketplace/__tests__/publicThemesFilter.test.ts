import { describe, expect, it } from "vitest";
import type { StorefrontThemeCatalogItem } from "../../../storefront/themes/catalog";
import { filterAndSortPublicThemes } from "../utils/publicThemesCatalogFilter";

const makeTheme = (overrides: Partial<StorefrontThemeCatalogItem>): StorefrontThemeCatalogItem => ({
  id: "t1",
  themeId: "t1",
  slug: "t1",
  name: "Theme One",
  description: "Modern store theme",
  category: {
    primary: { id: "fashion", label: "أزياء" },
    secondary: { id: "fashion-store", label: "أزياء عامة" },
  },
  pricingModel: "FREE",
  monthlyPrice: 0,
  yearlyPrice: 0,
  currency: "EGP",
  isActive: true,
  isPublic: true,
  isFeatured: false,
  isOwned: false,
  canSelect: true,
  canActivate: true,
  canPurchase: false,
  requiresPurchase: false,
  requiresActivation: false,
  trialDays: 0,
  rating: 4.2,
  reviewCount: 4,
  installCount: 10,
  preview: { colors: ["#111", "#eee"] },
  pageStats: {
    homeSections: 3,
    shopSections: 2,
    checkoutSections: 2,
    pdpSections: 2,
    cartSections: 1,
    totalSections: 10,
  },
  ...overrides,
});

describe("filterAndSortPublicThemes", () => {
  const sample: StorefrontThemeCatalogItem[] = [
    makeTheme({
      themeId: "official-fashion",
      name: "Vela Fashion",
      pricingModel: "FREE",
      rating: 4.5,
      usageStats: { installations: 50, activeInstallations: 40, purchases: 0, currentCompanies: 30, installCount: 50 },
      presets: [{ id: "rose", name: "وردي ناعم" }],
    }),
    makeTheme({
      themeId: "community-electronics",
      name: "Pulse Tech",
      themeReleaseId: "rel-999",
      developer: { slug: "pulse-studio", displayName: "Pulse Studio" },
      category: {
        primary: { id: "electronics", label: "إلكترونيات" },
        secondary: { id: "tech-store", label: "تك" },
      },
      pricingModel: "ONE_TIME",
      monthlyPrice: 1200,
      rating: 4.9,
      usageStats: { installations: 120, activeInstallations: 100, purchases: 90, currentCompanies: 80, installCount: 120 },
      pageStats: { homeSections: 6, shopSections: 3, checkoutSections: 2, pdpSections: 3, cartSections: 2, totalSections: 16 },
    }),
    makeTheme({
      themeId: "luxury-perfume",
      name: "Oud Royale",
      category: {
        primary: { id: "beauty", label: "عطور" },
        secondary: { id: "perfume", label: "عطور" },
      },
      pricingModel: "ONE_TIME",
      monthlyPrice: 650,
      rating: 4.0,
      installCount: 15,
    }),
  ];

  it("filters by price, feature capability, category, and developer/preset search query", () => {
    expect(filterAndSortPublicThemes(sample, { price: "free" }).map((t) => t.themeId)).toEqual([
      "official-fashion",
    ]);
    expect(filterAndSortPublicThemes(sample, { feature: "presets" }).map((t) => t.themeId)).toEqual([
      "official-fashion",
    ]);
    expect(filterAndSortPublicThemes(sample, { feature: "highSections" }).map((t) => t.themeId)).toEqual([
      "community-electronics",
    ]);
    expect(filterAndSortPublicThemes(sample, { feature: "community" }).map((t) => t.themeId)).toEqual([
      "community-electronics",
    ]);
    expect(filterAndSortPublicThemes(sample, { query: "Pulse Studio" }).map((t) => t.themeId)).toEqual([
      "community-electronics",
    ]);
    expect(filterAndSortPublicThemes(sample, { query: "وردي ناعم" }).map((t) => t.themeId)).toEqual([
      "official-fashion",
    ]);
  });

  it("sorts cleanly by popularity, rating, and price ascending/descending", () => {
    expect(filterAndSortPublicThemes(sample, { sortBy: "popular" }).map((t) => t.themeId)).toEqual([
      "community-electronics",
      "official-fashion",
      "luxury-perfume",
    ]);
    expect(filterAndSortPublicThemes(sample, { sortBy: "rating" }).map((t) => t.themeId)).toEqual([
      "community-electronics",
      "official-fashion",
      "luxury-perfume",
    ]);
    expect(filterAndSortPublicThemes(sample, { sortBy: "price-asc" }).map((t) => t.themeId)).toEqual([
      "official-fashion",
      "luxury-perfume",
      "community-electronics",
    ]);
    expect(filterAndSortPublicThemes(sample, { sortBy: "price-desc" }).map((t) => t.themeId)).toEqual([
      "community-electronics",
      "luxury-perfume",
      "official-fashion",
    ]);
  });
});
