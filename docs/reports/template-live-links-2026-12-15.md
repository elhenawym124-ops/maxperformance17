# لينك المعاينة الحية لكل قالب مسلَّم — تحقق ٢٠٢٦-١٢-١٥

**التاسك:** `37310ee1` — معيار القوالب · **البند المقاس:** «`pageUrl` لايف لكل قالب» (شرط ٣ في المعيار).

**الطريقة (بوابة ٢ — الموقع نفسه، مش كلام الأيجنت):** Chromium حقيقي (Playwright) على `red-line.maxp.online`، الصفحة الحقيقية لكل slug من غير أي mock، والقياسات من الـDOM بعد تحميل السكشنات + سكرين شوت لكل صفحة.

**اللينك:** `https://red-line.maxp.online/?previewTheme=<slug>&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online`

**الفحوص:** عدد السكشنات (`[data-section-type]`) · وجود `h1` · طول النص · overflow أفقي عند ١٤٤٠ و٣٩٠ · أخطاء console · ردود `/assets/themes/<slug>/` (404).

## ١) الـ١٦ كارت قالب المرجّعة (٠٨٠–٠٩٩) — معاينة حية اليوم

| # | slug | لينك المعاينة | سكشنات | h1 | overflow ١٤٤٠/٣٩٠ | console errors | asset 404 | سكرين |
|---|------|----------------|--------:|----|------------------|---------------:|----------:|-------|
| 080 | `tpl-080-original-bakery` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-080-original-bakery&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | 0 / 0 | 0 | 0 | `g2live_080_tpl-080-original-bakery_desktop.png` |
| 081 | `tpl-081-motion-story-pets` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-081-motion-story-pets&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_081_tpl-081-motion-story-pets_desktop.png` |
| 082 | `tpl-082-marketplace-multi-pets` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-082-marketplace-multi-pets&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_082_tpl-082-marketplace-multi-pets_desktop.png` |
| 083 | `tpl-083-gulf-market-pets` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-083-gulf-market-pets&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_083_tpl-083-gulf-market-pets_desktop.png` |
| 084 | `tpl-084-original-pets` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-084-original-pets&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | 0 / 0 | 0 | 0 | `g2live_084_tpl-084-original-pets_desktop.png` |
| 089 | `tpl-089-image-led-sports` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-089-image-led-sports&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_089_tpl-089-image-led-sports_desktop.png` |
| 090 | `tpl-090-multi-department-sports` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-090-multi-department-sports&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_090_tpl-090-multi-department-sports_desktop.png` |
| 091 | `tpl-091-gulf-market-sports` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-091-gulf-market-sports&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 7 | نعم | 0 / 0 | 0 | 0 | `g2live_091_tpl-091-gulf-market-sports_desktop.png` |
| 092 | `tpl-092-original-sports` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-092-original-sports&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | 0 / 0 | 0 | 0 | `g2live_092_tpl-092-original-sports_desktop.png` |
| 093 | `tpl-093-friendly-craft-stationery` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-093-friendly-craft-stationery&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_093_tpl-093-friendly-craft-stationery_desktop.png` |
| 094 | `tpl-094-commercial-grid-stationery` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-094-commercial-grid-stationery&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_094_tpl-094-commercial-grid-stationery_desktop.png` |
| 095 | `tpl-095-gulf-market-stationery` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-095-gulf-market-stationery&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_095_tpl-095-gulf-market-stationery_desktop.png` |
| 096 | `tpl-096-original-stationery` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-096-original-stationery&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | 0 / 0 | 0 | 0 | `g2live_096_tpl-096-original-stationery_desktop.png` |
| 097 | `tpl-097-symmetric-clean-gifts` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-097-symmetric-clean-gifts&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_097_tpl-097-symmetric-clean-gifts_desktop.png` |
| 098 | `tpl-098-fast-blocks-gifts` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-098-fast-blocks-gifts&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_098_tpl-098-fast-blocks-gifts_desktop.png` |
| 099 | `tpl-099-gulf-market-gifts` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-099-gulf-market-gifts&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | 0 / 0 | 0 | 0 | `g2live_099_tpl-099-gulf-market-gifts_desktop.png` |

**النتيجة:** ١٦/١٦ فتحوا بالقالب الصح — سكشنات ٧–٩، `h1` موجود، overflow = 0 على ١٤٤٠ و٣٩٠، صفر أخطاء console، صفر 404 على أصول الثيم. السكرين الكامل: `run-2026-12-15/evidence/g2live_<num>_<slug>_desktop.png` و`…_mobile.png`.

## ٢) الـ٣٣ تسليم القديم (٠٠١–٠٣٧، ٠٠٥–٠٠٨ بدون ملف ثيم) — نفس الفحص

| # | slug | لينك المعاينة | سكشنات | h1 | ملاحظات |
|---|------|----------------|--------:|----|---------|
| 001 | `tpl-001-bulk-commerce-women-fashion` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-001-bulk-commerce-women-fashion&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | نعم | `—` |
| 002 | `tpl-002-marketplace-multi-women-fashion` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-002-marketplace-multi-women-fashion&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 7 | نعم | `—` |
| 003 | `tpl-003-local-market-women-fashion` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-003-local-market-women-fashion&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 11 | نعم | `—` |
| 004 | `tpl-004-original-women-fashion` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-004-original-women-fashion&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 10 | نعم | `—` |
| 009 | `tpl-009-modular-catalog-kids-fashion` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-009-modular-catalog-kids-fashion&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 10 | نعم | `—` |
| 010 | `tpl-010-multi-department-kids-fashion` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-010-multi-department-kids-fashion&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | نعم | `—` |
| 011 | `tpl-011-local-market-kids-fashion` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-011-local-market-kids-fashion&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | **لا** | `مفيش h1` |
| 012 | `tpl-012-original-kids-fashion` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-012-original-kids-fashion&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 10 | نعم | `—` |
| 013 | `tpl-013-modest-warehouse-atelier` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-013-modest-warehouse-atelier&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 17 | نعم | `—` |
| 014 | `tpl-014-modest-porto-editorial` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-014-modest-porto-editorial&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 015 | `tpl-015-modest-souq-cod` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-015-modest-souq-cod&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 016 | `tpl-016-modest-veil-story` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-016-modest-veil-story&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 017 | `tpl-017-shoes-impulse-grid` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-017-shoes-impulse-grid&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | `صور مكسورة 1، console 3` |
| 018 | `tpl-018-shoes-kadence-clean` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-018-shoes-kadence-clean&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | نعم | `console 1` |
| 019 | `tpl-019-shoes-cairo-cod` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-019-shoes-cairo-cod&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `console 2` |
| 020 | `tpl-020-shoes-sole-atelier` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-020-shoes-sole-atelier&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `صور مكسورة 1، console 3` |
| 021 | `tpl-021-bags-motion-rail` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-021-bags-motion-rail&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | نعم | `—` |
| 022 | `tpl-022-bags-blocksy-mosaic` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-022-bags-blocksy-mosaic&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | نعم | `—` |
| 023 | `tpl-023-bags-souq-bazaar` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-023-bags-souq-bazaar&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 024 | `tpl-024-bags-maison-story` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-024-bags-maison-story&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 025 | `tpl-025-cinematic-fragrance-perfume` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-025-cinematic-fragrance-perfume&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | **لا** | `مفيش h1` |
| 026 | `tpl-026-paper-fragrance-perfume` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-026-paper-fragrance-perfume&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 027 | `tpl-027-attar-market-perfume` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-027-attar-market-perfume&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 028 | `tpl-028-ritual-apothecary-perfume` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-028-ritual-apothecary-perfume&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 029 | `tpl-029-beauty-expanse-editorial` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-029-beauty-expanse-editorial&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | نعم | `—` |
| 030 | `tpl-030-beauty-neve-light` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-030-beauty-neve-light&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | `—` |
| 031 | `tpl-031-beauty-ritual-cod` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-031-beauty-ritual-cod&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | **لا** | `مفيش h1` |
| 032 | `tpl-032-beauty-glow-lab` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-032-beauty-glow-lab&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 033 | `tpl-033-skincare-derme-editorial` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-033-skincare-derme-editorial&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 1 | نعم | `—` |
| 034 | `tpl-034-skincare-pure-neve` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-034-skincare-pure-neve&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 8 | نعم | `—` |
| 035 | `tpl-035-skincare-ritual-cod` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-035-skincare-ritual-cod&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 036 | `tpl-036-skincare-atelier-origin` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-036-skincare-atelier-origin&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 9 | نعم | `—` |
| 037 | `tpl-037-bilateral-contrast-electronics` | [افتح](https://red-line.maxp.online/?previewTheme=tpl-037-bilateral-contrast-electronics&previewSource=marketplace&previewAdminOrigin=https%3A%2F%2Fmaxp.online) | 10 | نعم | `—` |

**نتيجة الـ٣٣:** ٣٣/٣٣ فتحوا بالقالب الصح (صفر صفحة فاضية أو 404)، لكن **3 قوالب من غير `h1`** (سكشن واحد بس في الثيم: `tpl-011-local-market-kids-fashion`، `tpl-025-cinematic-fragrance-perfume`، `tpl-031-beauty-ritual-cod`) — دي ملاحظة a11y/SEO حقيقية على التسليم القديم، مش على شغل ٠٨٠–٠٩٩.

## ٣) اللي لسه ناقص على البند ده

- **لقطات المرجع (Side-by-Side):** مش موجودة على الديسك ولا على الكروت — مطلوبة من المالك (٤٩ قالب × لقطة عند ١٤٤٠ و٣٩٠) عشان درجة «المطابقة ≥٩٥٪» تتقاس؛ من غيرها البند «غير مقاس» ومش هيتكتب له رقم.
- **حكم تصميم Antigravity:** مش موجود لأي قالب لحد الآن (شرط ٤) — محتاج جلسة تصميم على نفس اللينكات.

**السكربتات القابلة لإعادة التشغيل:** `task-runner/_1215a_g2_links.py` (الـ١٦) · `task-runner/_1215a_g2_links33.py` (الـ٣٣).

**تحديث الكروت:** نفس اللينك اتكتب في حقل `pageUrl` على **٤٩ كارت** (١٦ كارت IN_REVIEW + ٣٣ كارت COMPLETED) عن طريق
`PATCH /api/v1/external/tasks/{id}` — واتقرأ كل كارت بعد الكتابة: ٤٩/٤٩ `pageUrl` مطابق، والحالة ما اتغيّرتش.

## ٤) عيوب حقيقية ظهرت في نفس الفحص (مسجلة — مش مغطاة)

الفحص فوق أثبت إن الصفحات **بتفتح**؛ مش معناه إنها سليمة. نفس الفحص (بـDOM حي ٢٠٢٦-١٢-١٥ ١١:٢٠) طلّع:

| القوالب | العيب | القياس |
|---------|-------|--------|
| `083` · `095` · `099` | سكشن `collection-tab` بدون tabs بيرسم بلوك إنجليزي كامل جوه صفحة عربية: «Style for Every Season / Winter / Spring / Summer / Autumn / Explore More» | ٦٨ كلمة لاتينية جوّه السكشن · «Style for Every Season» ×٢ · «Explore More» ×٤ · «Winter/Spring/Summer/Autumn» ×٣ لكل واحد |
| `093` | الهيرو **بدون صورة**: الـvariant `centered` (CenteredHero) مش بيقرأ `backgroundImage` أصلاً فـ`hero.jpg` في الـJSON ما بيتحمّلش | `hero img = false` · `background-image = none` · نص الهيرو موجود |
| `011` · `025` · `031` (تسليم قديم) | مفيش `h1` خالص في الصفحة | `h1 count = 0` |

**الحكم:** دي عيوب كود/بيانات في السكاشن (مش في اللينكات) — محتاجة إصلاح في جولة قادمة أو عبر الأيجنت،
والكروت اللي فيها العيب دي ما تتقفلش «متحقق» قبل الإصلاح.
