// @vitest-environment jsdom

/**
 * VISUAL-GATE-2 — a marketplace preview must render, not fall through to the
 * real storefront API.
 *
 * Before this fix `buildPreviewSettingsFallbackInternal` returned `null` unless
 * the theme had an entry in `previewProductsByTheme` (28 themes), so the other
 * ~205 templates fetched `/public/storefront/settings?companyId=company123`
 * (400) and painted "Error Loading Storefront" / an endless spinner — while the
 * visual gate happily recorded that empty page as a passing baseline.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildPreviewStorefrontSettingsFallback,
  fetchStorefrontSettings,
} from "../hooks/useStorefrontSettings";
import {
  getMarketplacePreviewProducts,
  hasMarketplacePreviewDataset,
  resolveMarketplacePreviewThemeId,
} from "../preview/marketplaceSampleData";

// Registered theme, real JSON asset, but no dedicated marketplace dataset.
const THEME_WITHOUT_DATASET = "tpl-079-gulf-luxurious-bakery";
// Theme that has both a preset and a dedicated dataset.
const THEME_WITH_DATASET = "tpl-025-cinematic-fragrance-perfume";
// Has its own catalogue (`OCEANWP_STORE_PREVIEW_PRODUCTS`) — kept as a second
// proof that the generated fallback is NOT used when a dataset exists.
const THEME_WITH_OCEANWP_DATASET = "tpl-124-oceanwp-store";

const setPreviewUrl = (themeId: string, source = "marketplace") => {
  window.history.replaceState(
    {},
    "",
    `/store?companyId=company123&previewTheme=${themeId}&previewSource=${source}&preview=1`,
  );
};

describe("marketplace preview settings fallback", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns settings for a theme that has no dedicated preview dataset", async () => {
    setPreviewUrl(THEME_WITHOUT_DATASET);
    expect(hasMarketplacePreviewDataset(THEME_WITHOUT_DATASET)).toBe(false);

    const settings = await buildPreviewStorefrontSettingsFallback(
      THEME_WITHOUT_DATASET,
      "marketplace",
    );

    expect(settings).not.toBeNull();
    expect(settings?.storefront.themeId).toBe(THEME_WITHOUT_DATASET);
    expect(settings?.storefront.settings["previewDataFallback"]).toBe(true);
    expect(settings?.company.name).toBeTruthy();
    expect(settings?.company.name).not.toMatch(/unregistered/i);
    expect(settings?.storefrontSettings?.storeName).toBeTruthy();
  });

  it("returns a non-null storefront for tpl-124 and flags the real dataset", async () => {
    setPreviewUrl(THEME_WITH_OCEANWP_DATASET);
    expect(hasMarketplacePreviewDataset(THEME_WITH_OCEANWP_DATASET)).toBe(true);

    const settings = await buildPreviewStorefrontSettingsFallback(
      THEME_WITH_OCEANWP_DATASET,
      "marketplace",
    );

    expect(settings).not.toBeNull();
    expect(settings?.storefront.themeId).toBe(THEME_WITH_OCEANWP_DATASET);
    // tpl-124 ships OCEANWP_STORE_PREVIEW_PRODUCTS, so `previewDataFallback`
    // must be false (the generated fallback exists only for dataset-less ids).
    expect(settings?.storefront.settings["previewDataFallback"]).toBe(false);
  });

  it("marks the fallback flag only when the dedicated dataset is missing", async () => {
    setPreviewUrl(THEME_WITH_DATASET);
    expect(hasMarketplacePreviewDataset(THEME_WITH_DATASET)).toBe(true);

    const settings = await buildPreviewStorefrontSettingsFallback(
      THEME_WITH_DATASET,
      "marketplace",
    );

    expect(settings?.storefront.themeId).toBe(THEME_WITH_DATASET);
    expect(settings?.storefront.settings["previewDataFallback"]).toBe(false);
  });

  it("never requests the real settings API while previewing", async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error("preview mode must not call the storefront API");
    });
    vi.stubGlobal("fetch", fetchSpy);

    setPreviewUrl(THEME_WITHOUT_DATASET);
    const settings = await fetchStorefrontSettings(
      THEME_WITHOUT_DATASET,
      "marketplace",
    );

    expect(settings.storefront.themeId).toBe(THEME_WITHOUT_DATASET);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps the preview theme id for themes that only have an archetype catalog", () => {
    setPreviewUrl(THEME_WITHOUT_DATASET);
    expect(resolveMarketplacePreviewThemeId()).toBe(THEME_WITHOUT_DATASET);

    setPreviewUrl(THEME_WITHOUT_DATASET, "settings");
    expect(resolveMarketplacePreviewThemeId()).toBeNull();
  });

  it("still refuses to build preview settings outside marketplace preview mode", async () => {
    setPreviewUrl(THEME_WITHOUT_DATASET, "settings");
    await expect(
      buildPreviewStorefrontSettingsFallback(THEME_WITHOUT_DATASET, "settings"),
    ).resolves.toBeNull();
  });

  it("serves a real product catalog for a theme that only has an archetype dataset", () => {
    setPreviewUrl(THEME_WITHOUT_DATASET);
    // The visual gate hard-fails a render with no product link, so the preview
    // data layer must always produce a catalog — even without a dedicated dataset.
    const catalog = getMarketplacePreviewProducts(
      { limit: 12 },
      THEME_WITHOUT_DATASET,
    );

    expect(catalog).not.toBeNull();
    expect(catalog!.data.length).toBeGreaterThanOrEqual(4);
    expect(catalog!.pagination.total).toBeGreaterThanOrEqual(4);
  });
});
