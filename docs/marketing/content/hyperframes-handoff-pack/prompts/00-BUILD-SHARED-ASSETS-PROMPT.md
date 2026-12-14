# البرومبت رقم 0 — بناء حزمة الأصول المشتركة (`AST-01..AST-07`) لوكيل HyperFrames

> انسخ هذا البرومبت وأعطه لوكيل HyperFrames **بعد** لصق `01-AGENT-EXECUTION-PROMPT.md`. يُنفَّذ هذا البرومبت **مرة واحدة فقط** قبل بناء أي فيديو.

```markdown
Task: Initialize the MaxP HyperFrames workspace and build all 7 reusable shared motion assets (`AST-01` through `AST-07`) strictly following `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` and `assets/tokens.css`.

Requirements:
1. Initialize a HyperFrames project in this directory (or `/compositions`) importing `assets/tokens.css` and setting `<html lang="ar" dir="rtl">`.
2. Verify all 3 official SVG logos exist in `assets/logos/` (`maxp-logo-petrol-dark.svg`, `maxp-logo-petrol-light.svg`, `maxp-logo-watermark.svg`).
3. Build these 7 reusable components/modules:
   - `AST-01` (`compositions/shared/ast01-tour-montage.html`): Exact `12.0s` (720f @ 60fps) fixed 6-station tour montage (`رسالة` → `طلب` → `تأكيد` → `شحنة` → `ولاء` → `خزنة`, `2.0s` each) referencing `assets/raw-screens/tour_01_*.mp4` .. `tour_06_*.mp4` (with clean RTL placeholder cards if raw files aren't dropped in yet). STRICT `R→L` direction for every progress bar, barcode wipe, and underline. ZERO logo inside these 12 seconds.
   - `AST-02` (`compositions/shared/ast02-end-card.html`): Parameterized `3.0s` End Card accepting `ctaText`, `ctaKeyword`, and `palette` (`petrol` `#013735` or `night` `#081110`), centering `maxp-logo-petrol-dark.svg`, highlighted Arabic CTA (`#FF8A68`), and `maxp.online` in `IBM Plex Mono`.
   - `AST-03` (`shared/number-pill.js`): Reusable `.maxp-number-pill` with GSAP `tabular-nums` rollup (`12–20f`, max scale `120%`).
   - `AST-04` (`shared/cursor-kit.js`): Reusable `24px` persimmon ring cursor (`6f` pause → `100%→84%→100%` click + fading `48px` pulse ring).
   - `AST-05` (`shared/transitions.js`): Strictly 3 GSAP helpers (`zoomElement`, `rtlSlideWhip`, `microWhiteFlash2f`) using `cubic-bezier(0.16, 1, 0.3, 1)`. Zero RGB Glitch, zero spin, zero bounce.
   - `AST-06` (`shared/captions-rtl.js`): Safe-zone-locked `.maxp-caption-pill` (`1080×1920` bottom safe offset `360px`, max 4 words/line, active highlight classes `.hl-action`, `.hl-num`, `.hl-ui`).
   - `AST-07` (`shared/audio-spec.json`): Standard audio mixing config (VO `-4dB`, music `-18dB` muted for `0.0–3.0s`, 4 SFX hooks: `single_click`, `soft_tick`, `swoosh_200ms`, `clean_coin`).
4. Run `npx hyperframes check` on `AST-01` and `AST-02` and confirm:
   - Zero purple/gold banned colors (`#9F59FF`, `#F5D48A`).
   - Zero `letter-spacing` breaks on Arabic.
   - All bars/wipes animate Right-to-Left (`R→L`).
   - All overlays stay inside 9:16 safe zones.

Report back when `AST-01..AST-07` are built and verified so I can hand you the first batch of scenario files.
```
