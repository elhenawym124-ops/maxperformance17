# Luxury Fashion — static template clone (`/clones/luxury-fashion/`)

**Date:** 2026-12-10
**Source demo:** https://luxury-fashion.myeasyorders.com/
**Public URL (after deploy):** https://maxp.online/clones/luxury-fashion/

## What it is

A static, pixel-accurate reference snapshot of the Luxury Fashion (EasyOrders)
demo, served from `apps/frontend/public/assets/clones/luxury-fashion/` (nginx
`/clones/` → `dist/assets/clones/`).

All images, fonts and icons are local. No outbound requests to the source demo,
EasyOrders CDN or Google Fonts. The template keeps the original markup, CSS and
the theme's `theme.js` behaviour; cart, search, sort and quick-add demo logic
live in `assets/js/clone.js` and use `localStorage` only.

## Pages

- `index.html` — home (hero slider, new arrivals, collections, editorial,
  men/women grids, before/after, shop-the-look, marquee, newsletter, footer)
- 32 PDPs under `products/` — gallery + zoom, colour/size, quantity,
  add-to-cart, buy-now, sticky buy bar, accordions, related products
- 13 collection pages under `collections/` (Men/Women landings, grids,
  Shirts, Polos, Tops, Bottoms, New Arrivals, …)
- 4 policy pages under `pages/`
- `search.html` — instant search over `assets/products.json`

## Demo behaviour

- Cart drawer with quantities, totals, free-shipping progress and upsell;
  persisted in `localStorage`
- Product-card quick add, collection sorting, newsletter toasts
- Checkout is intentionally disabled (demo toast)
- Fully responsive (390px → 1440px), matching the source at both sizes

## Local preview

```bash
cd apps/frontend/public/assets/clones/luxury-fashion
npx serve .
```

## Verification

- 51 pages, zero console errors, zero failed local requests, zero broken images
- Desktop 1440px: section offsets/heights match the source within 1px
- Mobile 390px: home 8663px vs 8662px; product 3669px vs 3668px
- Pixel diff vs source: 0.08%–0.25% (text antialiasing only)

## Limits / ownership

- Checkout, accounts and real inventory are backend features and are simulated.
- Design and media belong to the original theme/store owner. This folder is an
  internal reference snapshot used for comparison and QA.
