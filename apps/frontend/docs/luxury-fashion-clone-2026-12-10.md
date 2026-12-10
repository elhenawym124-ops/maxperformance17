# Luxury Fashion — EasyOrders storefront reference clone (`/clones/luxury-fashion/`)

**Date:** 2026-12-10
**Public URL (after deploy):** https://maxp.online/clones/luxury-fashion/
**Source demo:** https://luxury-fashion.myeasyorders.com/

## What it is

A static, pixel-accurate reference snapshot of the Luxury Fashion demo
(EasyOrders), served from
`apps/frontend/public/assets/clones/luxury-fashion/` (nginx `/clones/` →
`dist/assets/clones/`). The original markup and theme CSS are preserved, and the
theme's vanilla behaviour (`assets/js/theme.js`) is kept for the header, hero
slider, product-list arrows, accordions, comparison slider and gallery.

No backend calls. Cart, quick-add, search, collection sorting, newsletter toasts
and the free-shipping progress are handled by `assets/js/clone.js` with
`localStorage`.

## Pages

- `index.html` — home (hero slider, new arrivals, shop by collection,
  editorial, men's/women's grids, before/after, shop the look, marquee,
  newsletter, footer)
- 32 PDPs (`products/<slug>.html`) — gallery + zoom modal, colour/size,
  quantity, add to cart, buy now, fixed buy bar, accordions, related products
- 13 collection pages (`collections/`) — Men/Women landings, product grids,
  Shirts, Polos, T-Shirts, Bottoms, Tops, New Arrivals
- 4 policy pages (`pages/`) and `search.html`

## Verification

- 51 pages: zero console errors, zero failed local requests, zero broken images
- Desktop 1440px: section offsets/heights match the source within 1px
- Mobile 390px: home 8663px vs 8662px; product 3669px vs 3668px
- Pixel diff vs source: 0.08%–0.25% (text antialiasing only)
- All images, fonts and icons are local; no outbound asset requests

## Limits

- Checkout, login, reviews and real inventory remain backend features; the demo
  shows a "demo store" toast instead.
- Design and media belong to the original theme/store owner. This folder is an
  internal reference snapshot used for comparison and QA.
