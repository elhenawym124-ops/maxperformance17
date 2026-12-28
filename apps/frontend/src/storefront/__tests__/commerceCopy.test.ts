import { describe, expect, it } from "vitest";
import { withEnglishSectionDefaults } from "../i18n/commerceCopy";

const english = { id: "hayah-modest-eg", direction: "ltr" };

describe("withEnglishSectionDefaults", () => {
  it("fills missing and blank texts on an English page and keeps the store's own", () => {
    const result = withEnglishSectionDefaults(
      "cart-items",
      { title: "My bag", subtitle: "", showUpsell: false },
      "en",
      english,
    ) as Record<string, unknown>;

    expect(result).toMatchObject({ title: "My bag", showUpsell: false, emptyTitle: "Your cart is empty" });
    expect(result["subtitle"]).toBe("Review your items and adjust quantities before you check out.");
  });

  it("keeps a blank line hidden where blank means hidden", () => {
    const result = withEnglishSectionDefaults("order-summary", { subtitle: "" }, "en", english) as Record<string, unknown>;
    expect(result["subtitle"]).toBe("");
    expect(result["subtotalLabel"]).toBe("Subtotal");
  });

  it("fills a section that has no settings at all", () => {
    expect(withEnglishSectionDefaults("payment", undefined, "en", english)).toMatchObject({ codLabel: "Cash on delivery" });
  });

  it("changes nothing in Arabic, on a page without English, in other sections and in academies", () => {
    const settings = { subtitle: "" };
    expect(withEnglishSectionDefaults("payment", settings, "ar", english)).toBe(settings);
    expect(withEnglishSectionDefaults("payment", settings, "en", { id: "x", direction: "rtl" })).toBe(settings);
    expect(withEnglishSectionDefaults("hero-banner", settings, "en", english)).toBe(settings);
    expect(withEnglishSectionDefaults("payment", settings, "en", { id: "edu-academy-pro", direction: "ltr" })).toBe(settings);
  });
});
