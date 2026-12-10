# tpl-018 — Saddle Leather Shop (Kadence g25 clone)

**Date:** 2026-12-10
**Theme JSON:** `apps/frontend/src/storefront/themes/tpl-018-shoes-kadence-clean.json`
**Reference:** https://startertemplatecloud.com/g25/
**Preview:** `/store?previewTheme=tpl-018-shoes-kadence-clean&previewSource=marketplace&preview=1`

## What it is

A 1:1 visual rebuild of the Kadence "Leather Shop" (g25) demo as a MaxP
storefront theme. Header, hero video, quote strip, featured products, workshop
rail, team row, product stories, reviews, newsletter, made-by-hand banner,
footer, shop grid, PDP, cart and checkout all use the reference geometry with
local media.

## Pages

| Page | Rendering |
| --- | --- |
| home | `kadence-home` |
| shop / collections | `kadence-shop` |
| pdp | `kadence-product` |
| checkout | `kadence-checkout` (custom form + order/payment sidebar) |
| cart | native `cart-items` + `order-summary`, styled by `kadence.css` |
| about / contact / shipping / legal | native `info-content` / `contact-form` |

## Bilingual

- `defaultLocale: "ar"`, `supportedLocales: ["ar", "en"]`.
- Header language toggle switches `?lang=ar|en`, direction and all custom-page
  copy; `i18n.en.header/footer` lets the shell switch checkout/account copies to
  LTR.
- Typography: Montserrat for Latin, Cairo for Arabic (local WOFF2).

## Media

All assets are local under
`apps/frontend/public/assets/themes/tpl-018-shoes-kadence-clean/media/`
(hero video, textures, logo, team, products, workshop photos, fonts).

## Verification

- `validate-theme-file.ts` → PASS 5/5
- `validate-theme-sections.ts` → PASS (14 sections)
- `validate-themes.ts` → 108 presets pass
- Theme budget → 2.36 KB gzip, 13 pages, 14 sections
- Desktop 1440 home = 6,555 px (reference 6,574 px)
- Mobile 390 home, shop, PDP and checkout verified; language toggle verified
  (AR → EN, RTL → LTR).

## Notes

- Preview data lives in `preview/kadencePreviewData.ts` (7 leather products);
  applied stores use their own products, currency and brand logo.
- Checkout stays native/functional; the wrapper composes the existing
  `CheckoutForm` + `PaymentSection` and adds a reference-style order review.
