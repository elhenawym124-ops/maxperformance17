# TPL-011 — Lines / Glozin 1:1 Homepage Clone

**Date:** 2026-12-06  
**Theme:** `tpl-011-local-market-kids-fashion` (Lines Kids)  
**Reference:** https://lines-kids.myeasyorders.com/  
**Preview:** https://bto3-e3lanat.maxp.online/store?previewTheme=tpl-011-local-market-kids-fashion&previewSource=marketplace&preview=1

## What was rebuilt

| Area | Reference element | Implementation |
| --- | --- | --- |
| Header | Green announcement slider, LTR contact bar, centred Glozin wordmark, search/wishlist/cart, uppercase nav | `LinesHeader` (`variant: "lines"`) |
| Hero | Two 40svh photo cards per row, eyebrow + 40px title + pill CTA, two rows | `LinesHome` `DoubleBanner` |
| Marquee | Full-bleed 68px selling-point marquee | `LinesHome` `MarqueeStrip` |
| Categories | Five circular categories, 197px, no title | `LinesHome` `CategoryCircles` |
| Product rails | 36px title, underlined View All, four cards, sale badge, HOT SALE marquee strip, size pills, hover media | `LinesHome` `ProductList` |
| Story | 80svh full-width autoplay video, centred eyebrow/title/pill CTA | `LinesHome` `StoryBanner` |
| Reviews | 2-up card slider, 43% image panel, stars, verified buyer, product row | `LinesHome` `CustomerSay` |
| Features | Three circular icon/value props | `LinesHome` `IconFeatures` |
| Footer | Four-column white footer, social circles, newsletter pill, payment strip | `LinesFooter` (`variant: "lines"`) |
| Product page | Two-column gallery, sticky details, size pills, discount countdown, stock/watchers, add-to-cart/buy-now, safe checkout, accordions, reviews summary, similar products, fixed buy bar | `LinesProductPage` (`lines-product`) |

## Round 2 fixes

- The selling-point marquee now runs even when the OS has `prefers-reduced-motion` enabled (the reference does the same).
- Hero/story overlay copy is forced visible and no longer depends on a JS reveal class.
- The product page is a dedicated `lines-product` section, not the platform commerce sections.
- Platform product-preview breadcrumb/dock is suppressed for this theme's marketplace preview so the replica is clean.

## Implementation notes

- Marketplace preview uses the reference merchandising (English copy, EGP, local media) so the preview is 1:1.
- Applied stores use live categories, products, currency, store logo, phone and email.
- All reference media is stored under `apps/frontend/public/assets/themes/tpl-011-local-market-kids-fashion/media/`; zero CDN hotlinks.
- Reference CSS is scoped under `.lines-theme` in `sections/lines/lines.css`.
- Conversion-suite overlays and the mobile bottom nav are suppressed for this preview so they do not cover the replica.

## Verification

- `npx tsx src/storefront/scripts/validate-theme-file.ts src/storefront/themes/tpl-011-local-market-kids-fashion.json` → **PASS 5/5**
- `npx eslint` on all new TSX/TS files → **PASS**
- Playwright desktop 1440×1000 and mobile 390×844 screenshots reviewed against the reference.
- Whole-page height at 1440: **5658px** vs reference **5643px** (≈0.3% difference, from viewport-dependent `svh` hero/story heights).
- Section heights matched: hero 400, marquee 68, categories 286, product rails 605, story 800, footer 529.
