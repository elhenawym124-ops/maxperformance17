import type { StorefrontThemeCatalogItem } from "../../../storefront/themes/catalog";

export type PublicThemePriceFilter = "all" | "free" | "paid";
export type PublicThemeFeatureFilter = "all" | "presets" | "highSections" | "community";
export type PublicThemeSortBy = "featured" | "popular" | "rating" | "price-asc" | "price-desc";

export interface PublicThemeFilterOptions {
  query?: string;
  category?: string;
  price?: PublicThemePriceFilter;
  feature?: PublicThemeFeatureFilter;
  sortBy?: PublicThemeSortBy;
}

const getInstallCount = (theme: StorefrontThemeCatalogItem): number =>
  Math.max(0, Number(theme.usageStats?.installCount ?? theme.installCount ?? 0));

export const filterAndSortPublicThemes = (
  themes: StorefrontThemeCatalogItem[],
  options: PublicThemeFilterOptions = {},
): StorefrontThemeCatalogItem[] => {
  const q = String(options.query || "").trim().toLowerCase();
  const category = String(options.category || "all").trim();
  const price = options.price || "all";
  const feature = options.feature || "all";
  const sortBy = options.sortBy || "featured";

  const filtered = themes.filter((theme) => {
    if (category && category !== "all" && theme.category?.primary?.id !== category) {
      return false;
    }

    if (price === "free" && theme.pricingModel !== "FREE") {
      return false;
    }
    if (price === "paid" && theme.pricingModel === "FREE") {
      return false;
    }

    if (feature === "presets" && (!Array.isArray(theme.presets) || theme.presets.length === 0)) {
      return false;
    }
    if (feature === "highSections" && (theme.pageStats?.totalSections || 0) < 12) {
      return false;
    }
    if (feature === "community" && !theme.themeReleaseId) {
      return false;
    }

    if (!q) return true;
    const searchable = [
      theme.name,
      theme.description,
      theme.themeId,
      theme.developer?.displayName,
      theme.category?.primary?.label,
      theme.category?.secondary?.label,
      ...(Array.isArray(theme.highlights) ? theme.highlights : []),
      ...(Array.isArray(theme.presets) ? theme.presets.map((p) => p.name) : []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return searchable.includes(q);
  });

  if (sortBy === "featured") {
    return filtered;
  }

  return [...filtered].sort((left, right) => {
    if (sortBy === "popular") {
      const diff = getInstallCount(right) - getInstallCount(left);
      if (diff !== 0) return diff;
      return (right.rating || 0) - (left.rating || 0);
    }
    if (sortBy === "rating") {
      const ratingDiff = (right.rating || 0) - (left.rating || 0);
      if (ratingDiff !== 0) return ratingDiff;
      return (right.reviewCount || 0) - (left.reviewCount || 0);
    }
    if (sortBy === "price-asc") {
      const leftPrice = left.pricingModel === "FREE" ? 0 : left.monthlyPrice;
      const rightPrice = right.pricingModel === "FREE" ? 0 : right.monthlyPrice;
      return leftPrice - rightPrice;
    }
    if (sortBy === "price-desc") {
      const leftPrice = left.pricingModel === "FREE" ? 0 : left.monthlyPrice;
      const rightPrice = right.pricingModel === "FREE" ? 0 : right.monthlyPrice;
      return rightPrice - leftPrice;
    }
    return 0;
  });
};
