# TPL-025 — Streamline 1:1 Reference Clone

**Date:** 2026-12-09  
**Theme:** `tpl-025-cinematic-fragrance-perfume` → display name `Noir Atelier — Activewear`  
**Reference:** https://streamline-theme-core.myshopify.com/  
**Preview:** https://bto3-e3lanat.maxp.online/store?previewTheme=tpl-025-cinematic-fragrance-perfume&previewSource=marketplace&preview=1

## Rebuilt areas

| Area | Reference element | Implementation |
| --- | --- | --- |
| Header | 32px black announcement bar, 123px transparent overlay header, 80px wordmark, 18.3px nav + chevrons, account/search icons, solid 155px header on inner pages | `StreamlineHeader` (`variant: "streamline"`), scoped CSS |
| Floating navigation | Fixed bottom-left 350×68 black MENU pill after scroll, attached lime cart pill when cart has items | `StreamlineHeader` thumb menu |
| Hero | 750px video hero, 40px title bottom-left, white 45px pill button | `StreamlineHome` video hero |
| Countdown | `#222828` banner, 23.1px heading, ticking 4-part timer, 12px labels | `StreamlineCountdown` |
| Product rails | 35px section title, 18.3px subtitle, edge-to-edge overflow rail, 2:3 images, 21% medium cards, 27% small cards, circular arrows | `StreamlineRail` + `StreamlineCard` |
| Shop the look | 854px square image, hotspot button, product card in 30% side panel | `StreamlineHome` hotspots |
| Offer hero | 850px animated 3-image hero, 98px “20% OFF”, subtitle, white CTA bottom-right | `StreamlinePromo` |
| Story | 35px heading, copy, black pill, two overlapping portrait images | `StreamlineHome` feature row |
| Clearance | `#222828` section, sage text, 27% product cards | `StreamlineRail` alt |
| Marquee | 62px `#1b2121` bar, 36px text, 200s loop | `streamline.css` |
| Get in move | 648px slideshow hero, 65px title top-right, dark CTA | `StreamlinePromo` |
| Journal | Dark 3-column article cards, square images, centered copy | `StreamlineHome` journal |
| Shop all | Three rounded category skrims with white labels | `StreamlineHome` skrims |
| Footer | 300px sage newsletter panel, currency selector, social circles, inline links, payment icons | `StreamlineFooter` (`variant: "streamline"`) |
| PDP | 2:3 gallery with 80px vertical thumbs, 35px title, size pills, globe/stock sales points, outlined add-to-cart + black buy-now, accordions, share, countdown, Why Asana, marquee, summer video, related rail, comparison slider, two-column editorial | `StreamlineProduct` (`streamline-product`) |
| Shop | 550px collection hero, centered size filters + sort, 3-column 2:3 grid, countdown | `StreamlineShop` (`streamline-shop`) |

## Implementation notes

- Local media copied to `apps/frontend/public/assets/themes/tpl-025-cinematic-fragrance-perfume/media/` (fonts, products, editorial, videos, icons). Zero CDN hotlinks.
- Reference `theme.css` (Streamline 6.6.1, Archetype Themes) is scoped under `.streamline-scope` in `sections/streamline/streamline-theme.css`; shell-specific rules are in `sections/streamline/streamline.css`.
- Marketplace preview uses the reference merchandising (English, USD `$`, 8 leggings / 6 tops / clearance rail) with a local `tpl-025` preview dataset.
- Applied stores use live products, categories, currency, store name and logo.
- Preview runs LTR and the theme palette / fonts / radii mirror the reference: `#fdfdfd`, `#2f3333`, `#1b2121`, `#222828`, `#daded5`, `#caff4b`, Red Hat Text + Liter, 35px pill radius.
- Platform promotion bar, free-shipping bar, conversion hosts, WhatsApp widget, mobile bottom nav, product-preview dock and mobile preview dock are suppressed for this theme so the replica stays clean.
- Marketplace category updated from `beauty/perfume` to `sports/fitness-gear`; preview image regenerated from the new hero.

## Verification

- `validate-theme-file.ts` → **PASS 5/5**.
- ESLint on all new TSX/TS files → **PASS**.
- `vite build` → **PASS**.
- Desktops 1440×1000 and mobile 390×844 reviewed against the reference.
- Home height at 1440: **9,646px** vs reference **9,669px** (≈0.2%).
- PDP height at 1440: **6,329px** vs reference **6,432px** (≈1.6%).
- Shop height at 1440: **4,233px** vs reference **4,235px**.
- Mobile home height: **7,724px** vs reference **7,594px** (≈1.7%).
- Section parity: hero 750, countdown 175, hotspots 940, offer 850, story 633, marquee 62, get-move 648, journal 998, shop-all 417, footer 675.
