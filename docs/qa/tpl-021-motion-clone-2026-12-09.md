# TPL-021 — Motion (Shopify) 1:1 Homepage / PDP / Shop Clone

**Date:** 2026-12-09  
**Theme:** `tpl-021-bags-motion-rail` (Motion — Activewear)  
**Reference:** https://motion-theme-adventure.myshopify.com/  
**Preview:** https://bto3-e3lanat.maxp.online/store?previewTheme=tpl-021-bags-motion-rail&previewSource=marketplace&preview=1

## Rebuilt areas

| Area | Reference element | Implementation |
| --- | --- | --- |
| Header | 33px orange announcement, transparent 113px header over hero, MOTION wordmark, 4 nav items with chevrons, search/bag icons, sticky 73px light header on scroll | `MotionHeader` (`variant: "motion"`) |
| Hero | 650px image slideshow, 40px uppercase title, 15px spaced subtitle, 6.5s fade | `MotionHome` `MotionHero` |
| Duo | Centred 19.8px title, two 2:3 editorial product images, hover swap, colour swatches, VIEW ALL | `MotionDuo` |
| Marquee | 32px full-bleed “Free shipping and returns” marquee | `MotionMarquee` |
| Switcher | “START WITH THE ESSENTIALS” + WEAR/CARRY tabs, 3-card rail, circular next arrow, VIEW ALL | `MotionSwitcher` |
| Video | 450px canyon film poster, 80px “INTO THE WILD”, WATCH NOW modal | `MotionVideo` |
| Countdown | 153px mesh background, BUY 1 GET 1 FREE, live 4-part timer, SHOP COLLECTION | `MotionCountdown` |
| Bento | 5-tile collection grid: TRAIL, HIKE, ACCESSORIES, HATS & SOCKS, HALF-ZIPS | `MotionBento` |
| Callout | Overlapping image collage + HIKE COLLECTION / GO FARTHER, CARRY LESS + two blue CTAs | `MotionCallout` |
| Fading media | 3-image 650px crossfade | `MotionFading` |
| Field notes | Wave-masked journal collage + READ MORE | `MotionFieldNotes` |
| Reviews | Blue 5-card testimonial slider, white cards, star rows, dots | `MotionTestimonials` |
| Long way round | Full-bleed jacket image + white copy box | `MotionLongWay` |
| Value columns | 3 blue line icons + copy | `MotionTextColumns` |
| Footer | Split orange newsletter + 4 link columns + social icons + country selector + copyright | `MotionFooter` (`variant: "motion"`) |
| PDP | Vertical gallery, colour/size selectors, ADD TO CART / BUY IT NOW, description, accordions, share, related products, 3-column CTA band | `motion-product` |
| Shop | Breadcrumb, 4-column product grid, swatches, pagination, 3-column CTA band | `motion-shop` |

## Implementation notes

- Marketplace preview uses the reference merchandising (English, EUR `€103,95` formatting, local campaign media).
- Applied stores use live products, categories, currency and store logo through the platform hooks.
- All reference media is stored under `apps/frontend/public/assets/themes/tpl-021-bags-motion-rail/media/`; zero CDN hotlinks in the theme JSON.
- Reference CSS is scoped under `.motion-theme` / `.motion-chrome` in `sections/motion/motion.css`.
- Free-shipping bar, promotion bar, conversion hosts, floating WhatsApp widget and mobile bottom nav are suppressed for this theme so the replica stays clean.
- Header is transparent over the home hero, becomes a fixed 73px light header after 40px of scroll, and stays sticky on inner pages.

## Verification

- `validate-theme-file.ts` → **PASS 5/5**.
- ESLint on all new TSX/TS files → **PASS** (only the shared Fast Refresh export warning).
- Playwright desktop 1000×700 and mobile 390×844 screenshots reviewed against the reference.
- Home height at 1000: **8,286px including the 153px marketplace preview banner** (theme ≈ 8,133px vs reference 7,924px, ≈2.6%).
- PDP and shop rendered, add-to-cart increments the cart, sticky header and mobile drawer verified.
