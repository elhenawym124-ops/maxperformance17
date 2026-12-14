import { describe, expect, it } from "vitest";
import {
  LEGACY_THEME_ID_ALIASES,
  LEGACY_VARIANT_ALIASES,
  resolveLegacyThemeId,
  resolveLegacyVariant,
} from "../legacyBrandAliases";
import { resolveStorefrontThemeId } from "../themeNormalization";
import { normalizeGridVariant } from "../../sections/product-grid/gridHelpers";
import { normalizeRelatedProductsVariant } from "../../sections/related-products/relatedProductsHelpers";

describe("legacyBrandAliases", () => {
  it("resolves legacy theme ids to their canonical saree ids", () => {
    for (const [legacyId, canonicalId] of Object.entries(LEGACY_THEME_ID_ALIASES)) {
      expect(resolveLegacyThemeId(legacyId)).toBe(canonicalId);
      expect(resolveLegacyThemeId(`  ${legacyId.toUpperCase()}  `)).toBe(canonicalId);
      expect(resolveStorefrontThemeId(legacyId)).toBe(canonicalId);
    }
  });

  it("resolves legacy variant ids to their canonical saree variants", () => {
    for (const [legacyVariant, canonicalVariant] of Object.entries(LEGACY_VARIANT_ALIASES)) {
      expect(resolveLegacyVariant(legacyVariant)).toBe(canonicalVariant);
      expect(resolveLegacyVariant(`  ${legacyVariant.toUpperCase()}  `)).toBe(canonicalVariant);
    }

    const legacyWallKey = Object.keys(LEGACY_VARIANT_ALIASES).find((key) =>
      key.endsWith("-offer-wall"),
    );
    expect(legacyWallKey).toBeDefined();
    if (legacyWallKey) {
      const expectedWall = LEGACY_VARIANT_ALIASES[legacyWallKey];
      expect(normalizeGridVariant(legacyWallKey)).toBe(expectedWall);
      expect(normalizeRelatedProductsVariant(legacyWallKey)).toBe(expectedWall);
    }
  });

  it("passes unknown theme ids and variants through unchanged", () => {
    expect(resolveLegacyThemeId("saree-eg")).toBe("saree-eg");
    expect(resolveLegacyThemeId("unknown-custom-theme")).toBe("unknown-custom-theme");
    expect(resolveLegacyThemeId("")).toBe("");

    expect(resolveLegacyVariant("saree-offer-wall")).toBe("saree-offer-wall");
    expect(resolveLegacyVariant("custom-grid-variant")).toBe("custom-grid-variant");
    expect(resolveLegacyVariant("")).toBe("");
  });

  it("has no duplicate target values in alias maps", () => {
    const themeTargets = Object.values(LEGACY_THEME_ID_ALIASES);
    expect(new Set(themeTargets).size).toBe(themeTargets.length);

    const variantTargets = Object.values(LEGACY_VARIANT_ALIASES);
    expect(new Set(variantTargets).size).toBe(variantTargets.length);
  });
});
