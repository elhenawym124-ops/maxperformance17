# TPL-087 — Souq Auto Market / Dawn parity rebuild

Date: 2026-12-14

## Goal

Rebuild `tpl-087-souq-auto-market` so its storefront follows the Shopify Dawn demo
(`theme-dawn-demo.myshopify.com`) in layout, type scale, spacing, image ratios,
header/footer chrome, product cards, shop page and PDP while keeping the Arabic
auto-parts content.

## What changed

- `themes/tpl-087-souq-auto-market.json`
  - Dawn black/white tokens, square corners, Assistant/IBM Plex type scale.
  - Dawn announcement bar, header with dropdown navigation, footer with newsletter.
  - Home is one `dawn-home` section (hero, rich text, 4-column product grid,
    collage, video, quotes) matching the Dawn homepage sequence.
  - Shop/collections use `dawn-shop`; PDP uses `dawn-product`; cart uses
    `dawn-related`.
- `components/header/DawnHeader.tsx`
  - Falls back to the wordmark when the merchant logo fails to load.
- `components/footer/.../StandardStorefrontFooter.tsx` and
  `components/header/.../StandardStorefrontHeader.tsx`
  - Route `tpl-087-souq-auto-market` to the Dawn header/footer.
- `sections/dawn/dawn.css`
  - Dawn sizes: 720px desktop hero, 390px mobile hero, 52/40px hero heading,
    40/30px rich heading, 8px desktop grid gap, 18/17px card titles, 16px prices,
    84/64px header bar, 38px announcement, bottom-anchored hero content.
  - Product photo wells use the Dawn `#f3f3f3` surface and multiply blend so
    white-background product photos sit in the same grey well as Dawn.
  - Platform chrome suppression extended to `tpl-087-souq-auto-market`.
- `sections/dawn/DawnProduct.tsx`
  - PDP story, values, accordions and related title are configurable through
    section settings. Existing tpl-121 defaults are unchanged.
- `sections/dawn/DawnShop.tsx`
  - Category titles, price bands and variant filter attribute/label are
    configurable through section settings. Existing tpl-121 defaults are unchanged.
- `sections/dawn/DawnProductCard.tsx`
  - Adds `.dawn-card--product` for product-only media styling.
- `preview/themePreviewData.ts`
  - Adds the SOUQ AUTO preview dataset: 6 categories, 8 auto-parts products,
    two images per product, brand variants, sale/sold-out badges.
- `preview/marketplacePreviewCart.ts`
  - Seeds the preview cart from the auto-parts dataset instead of the generic
    fashion catalogue.
- Theme assets
  - `hero-desktop.jpg`, `hero-mobile.jpg`, `collage-warehouse.jpg`,
    `collage-tires.jpg`, `collage-parts.jpg`, `video-poster.jpg`, `preview.png`,
    and 16 square product images (`p-*-1.jpg`, `p-*-2.jpg`).
  - Product/hero photography sourced from photosforbusinesses.com free stock
    (AI-generated, free for commercial use; credit optional). Images were
    resized/cropped locally for the Dawn ratios.

## Verification

- `npm run validate:theme-file -- src/storefront/themes/tpl-087-souq-auto-market.json` — PASS 5/5.
- Local preview at 1400px, 1000px and 390px: no horizontal scroll, all images
  loaded, no console errors from the theme (only the known preview-tenant
  settings 403 from the local proxy).
- Checked home, `/shop`, `/shop?category=brakes`, `/product/brake-pads-ceramic`,
  and `/cart`. Preview cart shows auto-parts items.
- Responsive metrics at 390px: hero 390px, hero title 40px, rich title 30px,
  product grid 2 columns (178px), header 103px.

## Notes

- The marketplace preview chrome (“العودة إلى متجر القوالب” pill and the
  top preview bar) is platform UI, not part of the theme.
- Existing tpl-121 Dawn theme also benefits from the shared fidelity fixes
  (hero/card sizes, logo fallback), with its content and defaults unchanged.
