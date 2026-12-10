# Layan — Zid storefront reference clone (`/clones/layan/`)

**Date:** 2026-12-10
**Public URL (after deploy):** https://maxp.online/clones/layan/
**Source demo:** https://f4qfyd.zid.store/ (Zid · Layan theme v1.0.3)

## What it is

A static, pixel-accurate reference snapshot of the Layan Zid demo, served from
`apps/frontend/public/assets/clones/layan/` (nginx `/clones/` → `dist/assets/clones/`).
No backend calls; the Zid runtime is replaced by a small localStorage demo layer
(`assets/js/demo-shim.js`) for cart, wishlist, toasts and the cart page.

## Pages

- `index.html` — home (27 sections, same offsets/heights as the source)
- 24 PDPs — every product card links to its own page (`product.html`, `product-2…24.html`)
- 5 category pages (`category-1723824…1723828.html`), `shop.html`, `cart.html`,
  `categories.html`, `faqs.html`, `shipping.html`

## Verification

- Desktop 1400px and mobile 390px browser passes, zero console errors
- 14 template pages + 24 PDPs: zero broken images, zero failed local requests
- Section positions/heights match the source demo (home total height 22116px at 1000px)
- All assets (images, fonts, icons) are local; no outbound requests

## Limits

- Checkout, login, coupons, reviews and live filtering remain Zid-backend features;
  the demo shows an "experimental copy" toast instead.
- The theme's bundle-offers fetch is disabled inside the snapshot (`bundle-offers.js`);
  the marketplace `/api` is not a Zid store API.
- Instagram reel videos are 404 on the source store itself; posters are shown.

## Ownership

Design and media belong to the original theme/store owner. This folder is an
internal reference snapshot used for comparison and QA.
