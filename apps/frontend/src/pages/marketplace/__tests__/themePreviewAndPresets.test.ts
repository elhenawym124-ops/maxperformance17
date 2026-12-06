import { beforeEach, describe, expect, it } from "vitest";
import { buildThemeDemoUrl } from "../themeDemoUrl";
import { buildStorefrontThemePreviewUrl } from "../utils/storefrontThemesPreviewUtils";
import { resolvePreviewPresetId } from "../../../storefront/preview/previewContext";

describe("Theme Marketplace presets, Try Theme & preview URL routing", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    };
    Object.defineProperty(globalThis, "sessionStorage", {
      value: storage,
      configurable: true,
    });
    Object.defineProperty(globalThis, "window", {
      value: {
        location: { origin: "https://maxp.online", host: "maxp.online", protocol: "https:", search: "" },
        sessionStorage: storage,
      },
      configurable: true,
    });
  });

  it("includes releaseId and presetId in buildThemeDemoUrl", () => {
    const url = buildThemeDemoUrl({
      themeId: "luxury-atelier",
      releaseId: "rel12345678",
      presetId: "gold-edition",
    });

    const parsed = new URL(url);
    expect(parsed.searchParams.get("previewTheme")).toBe("luxury-atelier");
    expect(parsed.searchParams.get("previewReleaseId")).toBe("rel12345678");
    expect(parsed.searchParams.get("previewPreset")).toBe("gold-edition");
    expect(parsed.searchParams.get("previewSource")).toBe("marketplace");
  });

  it("builds a Try Theme URL pointing to the merchant store with release & preset params", () => {
    const url = buildStorefrontThemePreviewUrl({
      themeId: "luxury-atelier",
      releaseId: "rel12345678",
      presetId: "emerald-clean",
      previewSource: "try",
      previewStoreTarget: {
        companyId: "comp_1",
        companySlug: "swfy",
        customDomain: null,
      },
      origin: "https://maxp.online",
    });

    const parsed = new URL(url);
    expect(parsed.hostname).toBe("swfy.maxp.online");
    expect(parsed.searchParams.get("previewTheme")).toBe("luxury-atelier");
    expect(parsed.searchParams.get("previewReleaseId")).toBe("rel12345678");
    expect(parsed.searchParams.get("previewPreset")).toBe("emerald-clean");
    expect(parsed.searchParams.get("previewSource")).toBe("try");
  });

  it("reads and validates previewPreset from search params and rejects unsafe ids", () => {
    expect(resolvePreviewPresetId("?previewTheme=luxury&previewPreset=gold-edition")).toBe(
      "gold-edition",
    );
    expect(resolvePreviewPresetId("?previewTheme=luxury")).toBe("");
    expect(resolvePreviewPresetId("?previewTheme=luxury&previewPreset=<script>")).toBe("");
  });
});
