# TPL-022 — Garderobe editorial reference clone

**Date:** 2026-12-10
**Theme:** `tpl-022-bags-blocksy-mosaic` → display name `Garderobe — Editorial Fashion`
**Reference demo:** https://startersites.io/blocksy/garderobe/
**Preview URL:** `/store?previewTheme=tpl-022-bags-blocksy-mosaic&previewSource=marketplace&preview=1`
**Applied live:** https://bto3-e3lanat.maxp.online/store (AR default, `?lang=en` for English)

## What it is

A 1:1 editorial storefront based on the Blocksy Garderobe demo, rebuilt as a MaxP
theme with dedicated header/footer variants and three full page sections. The
design language is monochrome editorial: IBM Plex Mono headings, a red accent,
square edges, oversized hero typography and generous white space.

## Pages and sections

| Area | Reference | Implementation |
| --- | --- | --- |
| Header | 40px black announcement bar + social icons, 100px white header, bag mark wordmark, mono uppercase nav, search/account/cart/menu | `GarderobeHeader` (`variant: "garderobe"`), scoped CSS, language toggle |
| Hero | Split hero, 660px+, oversized title, 3 benefit checks, red CTA, full-height image on the right | `garderobe-home` hero |
| Trust strip | Dark 4-column band: secure payment / 30 days return / 24-7 support / free delivery | `garderobe-home` trust strip |
| New arrivals | 4-column product grid, sale badges, prices, stars, category, add-to-cart | `garderobe-home` + `GarderobeCard` |
| Category band | 3 large category cards with article counts (Jackets / Sweaters / Accessories) | `garderobe-home` |
| Popular products | Centered heading + 4-column grid | `garderobe-home` |
| Founder story | Portrait + ring decoration, title, copy, script signature | `garderobe-home` |
| Journal | 3 editorial cards with images, titles, excerpts and meta | `garderobe-home` |
| Newsletter | Image-backed newsletter panel, email validation and success state | `garderobe-home` |
| Final sale | 3 sale cards + dark copy panel and CTA | `garderobe-home` |
| Footer | About / Account / Shipping / Contact columns, social icons, brand, copyright | `GarderobeFooter` (`variant: "garderobe"`) |
| Shop | Large page hero, breadcrumb, category + price filters, sort, 4-column grid, top-rated sidebar | `garderobe-shop` |
| PDP | Breadcrumb, gallery with zoom, title, rating, price, description, quantity, add-to-cart, tabs, top-rated sidebar, related products | `garderobe-product` |
| Cart / checkout | Platform cart + checkout sections with Garderobe tokens (white, ink, red, square edges) | `cart-items`, `order-summary`, `checkout-form`, `payment` |

## Implementation notes

- Media is local under
  `apps/frontend/public/assets/themes/tpl-022-bags-blocksy-mosaic/media/`.
  Photography is free-license Unsplash material from the existing independent
  Garderobe design study; no image files, theme code or CSS were copied from the
  original Blocksy demo.
- IBM Plex Mono (500/600/700) and Mrs Saint Delafield are served from local
  WOFF2 files; Arabic uses IBM Plex Sans Arabic for headings and UI.
- The reference CSS is scoped under `.garderobe-scope` so it cannot leak into
  the platform shell.
- Preview products live in `sections/garderobe/garderobeData.ts` (9 products,
  bilingual names/categories, sale prices). Applied stores use live products,
  categories and currency.
- Both locales are supported: `?lang=ar` (default, RTL) and `?lang=en` (LTR).
  The header language toggle preserves the preview query string.
- Platform chrome (free-shipping bar, promotion bar, conversion hosts, floating
  WhatsApp, bottom nav, product-preview banner) is suppressed for this theme.
- Checkout, inventory, orders and payments remain platform features.
- The checkout surface disables the platform's injected cart table
  (`injectCartItems: false`), adds a dedicated `Checkout` heading and uses
  square fields with mono labels (English) / IBM Plex Sans Arabic labels
  (Arabic).
- The live store keeps its own brand name, products, prices and EGP currency;
  the marketplace preview uses the Garderobe demo merchandise. This is the
  intended behavior for a theme applied to a real merchant store.
- The live English brand resolves to the merchant's English brand
  (`Cairo Offers`) instead of the demo name; the Arabic brand remains
  `عروض كايرو`.
- Image ratios follow the reference: product cards `300/348`, PDP gallery
  `4/5`, journal cards `6/5`, sale cards `1/1`; all images use `object-fit:
  cover` inside fixed-ratio frames.
- Arabic body copy uses IBM Plex Sans Arabic; English body copy uses the
  reference system stack; headings are IBM Plex Mono in English and IBM Plex
  Sans Arabic in Arabic.

## Verification

- Theme schema gate: PASS (5/5, 0 errors, 0 warnings)
- Desktop 1440 (EN): home 7,575px, shop 3,205px, PDP 2,776px, cart 1,538px, checkout 2,722px
- Desktop 1440 (AR): home 7,550px, shop 3,220px, PDP 2,754px, cart 1,511px, checkout 2,695px
- Mobile 390 (EN): home 11,226px, shop 4,172px, PDP 4,468px, cart 3,315px, checkout 4,745px
- Both `lang=ar` and `lang=en`
- No broken images, no horizontal overflow, no page errors, no failed requests
- Remaining console output is the platform's existing React dev warnings
  (`PageComposer` list keys, `CartDrawer` inert attribute); none originate in the
  Garderobe sections.

## Limits / ownership

- Design and media belong to the original theme/store owner. This theme is an
  internal reference/marketplace preset used for comparison and QA.
- Checkout is the platform checkout with Garderobe design tokens; it is not a
  byte-for-byte copy of the WooCommerce checkout in the original demo.
