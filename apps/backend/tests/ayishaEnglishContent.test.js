"use strict";

const store = require("../scripts/data/ayisha_hijab_store.json");
const policies = require("../scripts/data/ayisha_policies_en.json");
const { localizeDesignTokens, translateText, translateHtml, withEnglishPage } = require("../scripts/ayisha_english_content");

const ARABIC = /[\u0600-\u06FF]/;

describe("Ayisha store English content", () => {
  it("covers every product name and description and keeps the markup", () => {
    const missing = new Set();
    for (const product of store.products) {
      const html = translateHtml(product.description, missing);
      expect(translateText(product.name, missing)).not.toMatch(ARABIC);
      expect(html).not.toMatch(ARABIC);
      expect(html.match(/<[^>]+>/g)).toEqual(product.description.match(/<[^>]+>/g));
    }
    expect([...missing]).toEqual([]);
  });

  it("covers every policy page block by block", () => {
    const blocks = (html) => html.match(/<\/(h\d|p|li)>/g);
    for (const page of store.pages) {
      const { title, content } = withEnglishPage(page).i18n.en;
      expect(`${title} ${content}`).not.toMatch(ARABIC);
      expect(blocks(content)).toEqual(blocks(page.content));
    }
  });

  it("adds English next to the Arabic without changing it, and keeps English already there", () => {
    const missing = new Set();
    const tokens = {
      header: { brandName: "عائشة", navigation: [{ label: "FAQ", to: "/faq" }, { label: "عبايات", to: "/shop" }] },
      footer: { description: "نص جديد من صاحبة المتجر" },
      pages: { home: { sections: [{ type: "hero-banner", settings: { title: "العروض", ctaText: "تسوقي الآن", i18n: { en: { title: "Deals" } } } }] } },
    };
    const result = localizeDesignTokens(tokens, missing);

    expect(result.header).toMatchObject(tokens.header);
    expect(result.header.i18n.en).toEqual({ navigation: [null, { label: "Abayas" }] });
    expect(result.footer).toEqual(tokens.footer);
    expect(result.pages.home.sections[0].settings.i18n.en).toEqual({ title: "Deals", ctaText: "Shop now" });
    expect([...missing]).toEqual(["نص جديد من صاحبة المتجر"]);
    expect(localizeDesignTokens(result, new Set())).toEqual(result);
  });
});
