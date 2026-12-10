# TPL-124 — Ocean Store (OceanWP Store recreation)

**Date:** 2026-12-10  
**Theme:** `tpl-124-oceanwp-store` → display name `Ocean Store — Fashion & Lifestyle`  
**Reference:** https://store.oceanwp.org/  
**Local preview:** `http://localhost:5199/store?previewTheme=tpl-124-oceanwp-store&previewSource=marketplace&preview=1`

## What it is

A MaxP storefront theme that recreates the classic OceanWP Store demo: social top bar,
classic centred logo header, full-bleed Season Sale hero, best-selling and new-arrival
grids, summer campaign, newsletter strip, 50 / 25 / 25 collection banner, journal cards,
a three-service strip, dark footer callout and four footer widget columns.

The shop, product, cart and checkout pages follow the same reference layout rather than
falling back to the generic MaxP page composition.

## Pages

| Page | Implementation |
| --- | --- |
| Home | `oceanwp-store-home` — hero, best selling, summer banner, new arrivals, newsletter, 50/25/25 collections, blog, services |
| Shop | `oceanwp-store-shop` — page banner, price filter, category sidebar, top-rated rail, grid/list switch, 3-column grid |
| PDP | `oceanwp-store-product` — gallery with four thumbs + zoom, rating, price, features, quantity, add to cart, description/reviews tabs, share row, related products |
| Cart | `oceanwp-store-cart` — notice, table, coupon/update row, two-card upsell, totals card, checkout CTA |
| Checkout | `oceanwp-store-checkout` — billing/contact + shipping + payment on the left, order review on the right |
| Collections | same Shop composition |

## Bilingual + currency

- `en` is the default (`?lang=en`), `ar` is available from the top-bar language switch or `?lang=ar`.
- English keeps Lato; Arabic falls back to the bundled Cairo face. Both are local WOFF2 files.
- Preview demo prices are shown in USD (`$`) to match the reference screenshot. Applied
  stores use the store's configured currency through `formatStorefrontCurrency` (EGP for
  the target store).
- Header navigation, cart, checkout labels, footer widgets and all static copy are
  translated in `oceanwpStoreData.ts`.

## Assets

All media is local, under
`apps/frontend/public/assets/themes/tpl-124-oceanwp-store/media/`:

- hero, summer campaign, three collection crops, three journal images, logo
- 12 demo products with card / gallery / thumbnail sizes and hover images
- Lato 300/400/700/900, Open Sans variable, Cairo Arabic

No CDN hotlinks and no Google Fonts at runtime.

## Wiring

- `StorefrontHeader` → `OceanwpStoreHeader` (`variant: oceanwp-store`)
- `StorefrontFooter` → `OceanwpStoreFooter` (`variant: oceanwp-store`)
- `ComponentRegistry` / `sectionComponentMap` / `sections/manifest` register the five page
  sections.
- `themes/index.ts`, `themeLoaders.ts`, `catalog.ts` and `themes-manifest.json` expose the
  theme in the preview catalogue.
- `StorefrontLayout` suppresses platform chrome (free-shipping bar, promotion bar,
  conversion hosts, sticky add-to-cart, floating WhatsApp, mobile bottom nav) for this
  shell so the reference layout stays clean.
- `marketplaceSampleData` and `marketplacePreviewCart` include the demo catalogue and a
  sample Casual Dress cart line so cart / checkout previews are populated.

## Verification

- Theme validator: PASS (5/5 groups), 7 registered sections, zero external assets.
- Desktop 1440 full-page heights: home 5,138 px (reference 5,065 + preview banner),
  shop 3,167 px, PDP 2,792 px, cart 2,110 px, checkout 2,323 px.
- Mobile 390: `scrollWidth === innerWidth` on home, shop, PDP, cart and checkout.
- Interactions checked in the running preview:
  - language switch flips the page to RTL and translates the hero/navigation/cards
  - add-to-cart updates the header count and switches the card CTA to “View cart”
  - cart page shows the seeded line item and totals
  - `?category=women` filters the shop to 6 cards
- Console: zero theme errors in the final run (only unrelated platform API 429 / cart-drawer
  inert warnings during development).

## Notes / limits

- The checkout form reuses MaxP's live checkout controller and payment methods, so its
  field names follow the platform (full name, phone, email, address, city, governorate)
  while the surrounding layout and typography match OceanWP.
- The preview cart is seeded for demonstration; a live store starts with its real cart.
- The theme is an internal reference recreation. Design and demo media belong to the
  original store owner; use it for comparison / QA.
