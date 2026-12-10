# tpl-122-layan-beauty — Layan Beauty theme

**Date:** 2026-12-10
**Theme JSON:** `apps/frontend/src/storefront/themes/tpl-122-layan-beauty.json`
**Preview:** `apps/frontend/public/assets/themes/tpl-122-layan-beauty/preview.png`
**Demo URL:** `https://swan.maxp.online/?previewTheme=tpl-122-layan-beauty&previewSource=marketplace`

## What it is

An immersive beauty theme built on the Layan reference snapshot. Each storefront
page renders the matching page of the Layan demo (`/clones/layan/*`) full-screen,
so the marketplace preview keeps the exact header, hero, product sections,
product pages and cart of the reference without touching the MaxP shell chrome.

## Pages

| Page | Rendering |
| --- | --- |
| home | `/clones/layan/index.html` |
| shop / collections | `/clones/layan/shop.html` / `categories.html` |
| pdp | `/clones/layan/product.html` |
| cart | `/clones/layan/cart.html` |
| shipping | `/clones/layan/shipping.html` |
| checkout | native `checkout-form` + `order-summary` |
| about / contact | native `info-content` / `contact-form` |

## Implementation

- Section: `layan-app` (`apps/frontend/src/storefront/sections/layan/LayanApp.tsx`)
  renders a same-origin iframe at `/clones/layan/<page>`; settings:
  `page` (home/shop/categories/product/product-bundle/product-perfume/cart/faqs/shipping)
  and `height`.
- `StorefrontLayout` treats `theme.header.variant === 'layan'` as immersive:
  MaxP header/footer, promo bars, shipping bar, cart drawer, mobile nav, floating
  contact and conversion hosts are suppressed on embedded pages. Checkout remains
  on the native conversion host.
- Registered in `themeLoaders.ts`, `themes-manifest.json`, `catalog.ts`,
  `previewContext.ts`, `sectionComponentMap.ts`, `ComponentRegistry.ts`,
  `sections/manifest.ts`; backend section registry regenerated.

## Verification

- `node scripts/validate-theme-release.js ...` → valid, score 100
- `npx tsx scripts/validate-theme-sections.ts ...` → PASS (11 sections)
- Theme preview image captured from the live clone at 1440×900
- `npm run validate:themes` → 107 presets pass

## Limits

- The embedded snapshot is a static reference storefront: product/cart data is
  the demo data, not the merchant catalog. Checkout is the native MaxP flow.
- This is intentional for a reference/demo theme; a data-bound rebuild would
  require porting each Layan section to React sections.
