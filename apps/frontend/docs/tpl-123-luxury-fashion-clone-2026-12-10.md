# TPL-122 — Luxury Fashion reference clone

**Date:** 2026-12-10
**Theme:** `tpl-123-luxury-fashion` → display name `Luxury Fashion — Editorial`
**Reference demo:** https://luxury-fashion.myeasyorders.com/
**Preview URL:** `/store?previewTheme=tpl-123-luxury-fashion&previewSource=marketplace&preview=1`

## What it is

A 1:1 reference clone of the EasyOrders Luxury Fashion storefront, implemented as
a MaxP storefront theme with three custom page sections and dedicated header /
footer variants. The reference static snapshot remains available at
`/clones/luxury-fashion/`; this theme is the dynamic, marketplace-ready version.

## Pages and sections

| Area | Reference | Implementation |
| --- | --- | --- |
| Header | 35px marquee announcement, 66px transparent editorial header, centered wordmark, left nav, search + cart, 161px offset on inner pages | `LuxuryFashionHeader` (`variant: "luxury-fashion"`), scoped CSS |
| Hero | 648px three-slide image hero, serif 52px title, white CTA, progress + pause/prev/next controls | `luxury-fashion-home` hero state |
| New arrivals | Horizontal rail, 4 visible cards, discount badges, hover image, quick add | `luxury-fashion-home` + `LuxuryFashionCard` |
| Collections | Two editorial category tiles with SHOP MEN / SHOP WOMEN | `luxury-fashion-home` |
| Story | ONSON split editorial, light background, serif title, text + arrow link | `luxury-fashion-home` |
| Product grids | 5-column Men's / Women's grids, 10 products each, sale badges, old/new prices | `luxury-fashion-home` |
| Before / after | Square comparison slider with labels, handle and product CTAs | `luxury-fashion-home` range state |
| Shop the look | Editorial hero with city-nights overlay + three linked product picks | `luxury-fashion-home` |
| Marquee | Black LIMITED EDITION COLLECTION band | scoped CSS |
| Newsletter | Cream panel, input + gold subscribe button, validation and toast | `luxury-fashion-home` |
| Footer | Shop / Pages columns, newsletter, contact rows, wordmark, social mask icons, payment strip, legal links | `LuxuryFashionFooter` (`variant: "luxury-fashion"`) |
| Shop | Breadcrumb, title, sort select, category chips, 5-column grid | `luxury-fashion-shop` |
| PDP | Gallery with vertical thumbs/dots/zoom, colour + size, quantity, add-to-cart / buy-now, free-shipping card, accordions, reviews, related rail, sticky buy bar | `luxury-fashion-product` |
| Cart / contact | Platform sections | generic `cart-items`, `order-summary`, `contact-form` |

## Implementation notes

- Theme JSON is small (1.82 KB gzip) and uses one custom section per page.
- All media is local under
  `apps/frontend/public/assets/themes/tpl-123-luxury-fashion/media/` — no CDN
  hotlinks, no Google Fonts.
- Jost is loaded from local WOFF2 files; serif headings use Georgia fallbacks,
  matching the reference platform rendering.
- Scoped reference CSS lives in
  `sections/luxury-fashion/luxury-fashion.css`; it is generated from the static
  snapshot and wrapped under `.lf-theme` so it cannot leak into the app shell.
- Preview products live in
  `preview/luxuryFashionPreviewData.ts` (32 products, men/women categories,
  compare prices). Applied stores use live products, categories, currency,
  store name and logo.
- The preview banner is offset-aware: the fixed header measures the preview
  banner and shifts its announcement/header without covering the theme.
- Platform chrome (free-shipping bar, promotion bar, conversion hosts, floating
  WhatsApp, bottom nav, product preview banner) is suppressed for this shell to
  keep the replica clean.

## Verification

- Theme schema gate: PASS
- Arabic-first typography gate: PASS
- Section manifest + ComponentRegistry gate: PASS (7 sections)
- Budget gate: PASS — 1.82 KB gzip, 6 pages, 7 sections
- Desktop 1440 preview: 7,048px home (reference 6,933px + 110px preview banner)
- Mobile 390 preview: 8,542px home, 3,616px PDP, zero broken images
- Search overlay, variable selection, gallery arrows, add-to-cart, cart drawer
  and quick-add tested in the running preview with no console errors

## Limits / ownership

- Checkout, accounts and real inventory remain backend features.
- Design and media belong to the original theme/store owner. This theme is an
  internal reference/marketplace preset used for comparison and QA.
