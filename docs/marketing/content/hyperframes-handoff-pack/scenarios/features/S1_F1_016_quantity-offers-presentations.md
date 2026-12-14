# `S1_F1_016` — عروض الكميات الاحترافية + روابط عرض متعددة لنفس المنتج (`Quantity Offers Pro + Product Presentations`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (`File Code`)** | `S1_F1_016_quantity-offers-presentations` |
| **ملف الرندر النهائي** | `S1_F1_016_quantity-offers-presentations_v1.mp4` |
| **الموسم (`Season`)** | `Season 2` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — تجار الملابس والأحذية والمنتجات متعددة المقاسات والألوان والميديا بايرز |
| **المدة الكلية (`Duration`)** | `58.0s` (`3480 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s` ثابت `12.0s`) · `AST-02` (`55.0–58.0s` ثابت `3.0s`) · `AST-03..AST-07` |
| **مسارات الواجهة الموثّقة (`Verified Routes`)** | `/my-apps/quantity-offers-pro/settings` · تبويب `QuantityOffersTab` و`PresentationsTab` داخل صفحة المنتج · مكون المتجر `QuantityOffersPanel` / `QuantityOffersSection` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_quantity_offers_presentations.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الأرقام المعتمدة المستخدمة** | `3` (باقات كميات متدرجة: قطعة / قطعتين / `3` قطع) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM فقط) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`كميات`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_016_quantity-offers-presentations` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`3 HookCard Variants` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` (`Layers` / `Split`) · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية مخترعة** · حركة `RTL (R→L)` حصراً.

| النسخة | الزاوية | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|---|
| **Hook A** *(الأساسي — اختيار مقاس ولون لكل قطعة)* | باقات متعددة بمقاس ولون لكل قطعة | «بتبيع قطعة واحدة؟<br>اعرض باقة `3` قطع.<br>بمقاس ولون مختلف لكل قطعة.» | `باقة` **`3`** `قطع` / `بمقاس ولون لكل قطعة` *(رقم `3` في `.maxp-number-pill`)* | 3 شرائح باقة تتفتح `R→L` بحد `#3EC8B7` مع منتقي لون ومقاس لكل سطر · **صفر موسيقى** · `soft_tick @ 0.5s` |
| **Hook B** *(زاوية اختبار روابط الإعلانات A/B)* | منتج واحد بعدة روابط وصفحات عرض | «نفس المنتج.<br>بكذا رابط عرض مختلف لكل إعلان.<br>من غير ما تكرر المخزون.» | `منتج واحد` / `وكذا رابط إعلان` *(تمييز «رابط إعلان» بـ `#FF8A68`)* | بطاقة منتج واحدة يميناً تتفرع بخطين `2px #E2603F` (`R→L`) إلى صفحتي عرض مختلفتين · `single_click @ 1.2s` |
| **Hook C** *(زاوية توفير الشحن وزيادة القطع)* | استغلال نفس تكلفة الشحن | «العميل دافع شحن خلاص.<br>خلّيه يختار قطعتين أو `3` بسهولة.» | `قطعة ولا` **`3`** `قطع؟` / `على نفس الشحنة` | مؤشر `AST-04` ينتقل `R→L` من بطاقة «قطعة» إلى بطاقة «`3` قطع» المميزة بـ `#0F8A5F` · `single_click @ 1.4s` |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8-Segment Scene Sheet` · `A`–`H` · الإجمالي `58.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الواجهة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0` | «بتبيع قطعة واحدة؟<br>اعرض باقة `3` قطع.<br>بمقاس ولون مختلف لكل قطعة.» *(أو Hook B/C)* | `باقة` **`3`** `قطع` / `بمقاس ولون لكل قطعة` | `HookCard` (`#081110` + `AST-03` للرقم `3` + 3 بطاقات شرائح بحد `#3EC8B7`) | انزلاق 3 شرائح `R→L` في `18f` (`ease-maxp`) · **صفر موسيقى** · **صفر لوجو** · `soft_tick @ 0.5s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «عروض الكميات مربوطة بالمخزون والطلب.<br>شوف رحلة الأوردر الكاملة في MaxP.» | `العرض والمخزون` / `في نظام واحد` | بطاقة جسر `#0E1A19` بحد `#1C2E2C` + خط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0` | «رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) + مؤثرات `AST-01` الأصلية |
| **D — إعداد شرائح عروض الكميات (`quantity-offers-pro`)** | `18.0` | `10.0` | «من إعدادات `quantity-offers-pro` وتبويب المنتج.<br>بتعمل شرائح قطعة، قطعتين، و`3` قطع.<br>وتحدد شارة «الأكثر طلباً» بضغطة.» | `شرائح الكميات` / `قطعة، قطعتين، و3` | `/my-apps/quantity-offers-pro/settings` + `QuantityOffersTab` (`raw_quantity_offers_presentations.mp4` جزء 1) | `Zoom` `1.00→1.15` على بطاقات الشرائح المتدرجة · `AST-04` يفعّل شريحة `3` قطع · خط `2px #E2603F` يسحب `R→L` · `single_click @ 21.5s`, `soft_tick @ 25.8s` |
| **E — اختيار مقاس ولون كل قطعة في صفحة المتجر** | `28.0` | `10.0` | «والعميل على صفحة المتجر.<br>لما يختار باقة `3` قطع.<br>بيحدد مقاس ولون كل قطعة لوحدها.<br>ويدوس طلب فوراً بدون لخبطة.» | `مقاس ولون خاص` / `لكل قطعة بالباقة` | واجهة المتجر `QuantityOffersPanel` / `QuantityOffersSection` (`raw_quantity_offers_presentations.mp4` جزء 2) — اختيار باقة `3` قطع + سطور المقاس واللون لكل قطعة | `RTL Whip` (`200ms`) + فلاش أبيض `2f` (`0.08`) لصفحة المتجر · `AST-04` ينقر باقة `3` قطع ثم يختار لون/مقاس القطعة 1 و2 و3 · ومضة `#0F8A5F` عند الإضافة للسلة · `swoosh_200ms @ 28.0s`, `single_click @ 33.2s` |
| **F — روابط العرض المتعددة لنفس المنتج (`product-presentations`)** | `38.0` | `10.0` | «ومع `product-presentations` في نفس المنتج.<br>تعمل كذا رابط بصور وزاوية بيع مختلفة.<br>تختبر بيهم إعلاناتك A/B.<br>وكله يسحب من مخزون منتج واحد.» | `كذا رابط إعلان` / `لنفس المخزون` | `PresentationsTab` داخل صفحة المنتج (`raw_quantity_offers_presentations.mp4` جزء 3) — إنشاء رابط عرض جديد بصورة وعنوان مختلف ونسخ الـ URL | `RTL Slide` (`200ms`) · خطان `#3EC8B7` يتفرعان `R→L` نحو بطاقتي العرض · `AST-04` ينقر نسخ الرابط ← شارة `#0F8A5F` «تم النسخ» · `single_click @ 42.5s`, `clean_coin @ 46.0s` |
| **G — الحد الصريح + الـ CTA** | `48.0` | `7.0` | «**الحد الصريح:** عروض الكميات بتحتاج تفعيل تطبيقها وضبط هامش ربحك.<br>وروابط العرض بتتطلب متغيرات مخزون مضبوطة.<br>ابدأ **حساب مجاني بدون بطاقة**.<br>واكتب **`كميات`** في تعليق.» | `الحد الصريح` / `احسب هامشك الأول` *(ثم)* `اكتب كلمة:` **`كميات`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» بحد أيمن `#E2603F` + شارة **`كميات`** (`#FF8A68`) | شريط `2px #3EC8B7` يرسم `R→L` · `2f 8% white flash` قبل `AST-02` · `soft_tick @ 48.6s`, `swoosh_200ms @ 54.8s` |
| **H — `AST-02` كارت النهاية** | `55.0` | `3.0` | «اكتب **`كميات`** والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`كميات`** + `maxp.online` | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`#013735` · `maxp-logo-petrol-dark.svg` · `maxp.online` بـ `#3EC8B7`) | ظهور اللوجو (`0.0–0.2s`) ← CTA وتمييز **`كميات`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 55.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_quantity_offers_presentations.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي · بيانات ومنتجات ديمو وهمية).
- **ضوابط الخصوصية والسلامة (`PII Blur & Truth Guard`):**
  - استخدام منتج ديمو نظيف (مثل سنيكرز أو تيشيرت ديمو بمتغيرات مقاس ولون حقيقية) بدون علامات تجارية مملوكة للغير.
  - طمس أي دومين عميل حقيقي أو بريد إلكتروني إداري في الشريط العلوي (`12px Blur`).
  - توضيح أن أرقام المنتجات التجريبية داخل المتجر هي أسعار منتج ديمو وليست أسعار اشتراك MaxP.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/my-apps/quantity-offers-pro/settings` + تبويب المنتج (`QuantityOffersTab`) | فتح إعدادات عروض الكميات واستعراض 3 شرائح (قطعة / قطعتين / `3` قطع) مع تفعيل خيار اختيار المقاس واللون لكل قطعة وحفظ العرض. | `10s` |
| **2** | صفحة المنتج في المتجر (`QuantityOffersPanel`) | الضغط على باقة `3` قطع في المتجر ← فتح سطور القطع الـ 3 واختيار لون ومقاس مختلف لكل قطعة ← الضغط على «إضافة للسلة» وإظهار تفاصيل القطع الـ 3. | `10s` |
| **3** | صفحة المنتج باللوحة — تبويب `PresentationsTab` (`product-presentations`) | عرض منتج واحد يحتوي على أكثر من رابط عرض (Presentation URL) بصور وزوايا إعلانية مختلفة مع زر نسخ الرابط وربطها جميعاً بنفس مخزون المنتج. | `10s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F016_D_QuantityOffers_TierSetup_RTL
FORMAT: 1080x1920 @ 60fps (responsive 1:1 and 16:9 presets)
DURATION: 10.0s (data-start="18.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_quantity_offers_presentations.mp4 [00:00.0 - 00:10.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI (#F4F6F5 / #FFFFFF / #013735 Deep Petrol / #E2603F Persimmon / #0F8A5F Mint) inside #081110 Night framing
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.15 onto the tiered quantity rules card inside /my-apps/quantity-offers-pro/settings
SUBJECT: Configuring 1-piece, 2-piece, and 3-piece tiered bundles with per-piece variant selection enabled
MOTION:
  - AST-04 24px #E2603F ring cursor pauses 6f and clicks the 3-piece tier highlight toggle.
  - 2px #E2603F accent hairline traces strictly R->L across the active tier card in 14f.
CAPTION_OVERLAY (AST-06 inside safe zones): "شرائح الكميات" / "قطعة، قطعتين، و3" (IBM Plex Sans Arabic Bold 56px)
CONSTRAINTS: Zero invented revenue percentages; zero OS cursor; zero faces; zero legacy purple/gold hues; zero glitch effects.
```

```text
SHOT: F016_E_Storefront_PerPiecePicker_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="28.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_quantity_offers_presentations.mp4 [00:10.0 - 00:20.0]
TOKENS: import assets/tokens.css
PALETTE: Storefront Day UI #FFFFFF + #013735 Deep Petrol + #3EC8B7 Night Petrol + #0F8A5F Signal Mint
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: RTL whip slide (200ms) + 2f 8% white flash into storefront QuantityOffersPanel; tight punch 1.00 -> 1.14 on the 3 individual piece rows (Size + Color dropdowns)
SUBJECT: Customer selecting the 3-piece bundle and picking a different size and color for each piece before adding to cart
MOTION:
  - AST-04 clicks the 3-piece card -> 3 piece-picker rows expand cleanly top-to-bottom while a #3EC8B7 indicator ticks R->L per piece.
  - Add-to-cart click flashes a crisp #0F8A5F hairline bar R->L.
CAPTION_OVERLAY (AST-06): "مقاس ولون خاص" / "لكل قطعة بالباقة"
CONSTRAINTS: Zero OS arrow cursor; blur any live domain/email; zero invented uplift claims; zero logo.
```

```text
SHOT: F016_F_ProductPresentations_MultiURL_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="38.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_quantity_offers_presentations.mp4 [00:20.0 - 00:30.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5 + #013735 + #3EC8B7 + #E2603F + #0F8A5F
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp RTL slide (200ms) into PresentationsTab inside the product editor, panning R->L across multiple presentation URL rows linked to one master SKU
SUBJECT: Creating and copying separate A/B creative landing URLs (product-presentations) for one single product inventory
MOTION:
  - Two 2px #3EC8B7 branch lines draw R->L from the master product card to two presentation cards.
  - AST-04 clicks "نسخ الرابط" -> #0F8A5F confirmation pill slides in R->L.
CAPTION_OVERLAY (AST-06): "كذا رابط إعلان" / "لنفس المخزون"
CONSTRAINTS: Zero invented ROAS/CTR percentages; zero prices; strict R->L direction; zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `عروض الكميات بمقاس ولون لكل قطعة + روابط عرض متعددة لنفس المنتج لاختبار الإعلانات | MaxP`

- **كابشن النشر (4 أسطر جاهزة):**
  ```text
  عايز العميل يطلب قطعتين أو 3 على نفس الشحنة من غير ما يتلخبط في المقاسات والألوان؟
  مع Quantity Offers Pro في MaxP، العميل يختار باقة 3 قطع ويحدد مقاس ولون مختلف لكل قطعة في نفس الصفحة.
  ومع Product Presentations تقدر تعمل كذا رابط عرض بصور وزوايا بيع مختلفة لاختبار إعلاناتك A/B على نفس المخزون (يحتاج تفعيل التطبيق وضبط هامشك).
  اكتب كلمة «كميات» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `كميات`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تجرب عروض الكميات بمقاس ولون لكل قطعة وروابط العرض المتعددة لنفس المنتج (ضمن 144 تطبيق منهم 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_016_quantity-offers-presentations
  قولي بتبيع إيه في متجرك وهنقترحلك تقسيمة باقات كميات مناسبة لمنتجاتك.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #عروض_الكميات #متجر_إلكتروني #ميديا_باينج #التجارة_الإلكترونية #إدارة_المتاجر #مصر`

- **فكرة الصورة المصغرة (`Thumbnail Concept`):**
  خلفية `Night Canvas` (`#081110`) بدون وجوه. يميناً بطاقة باقة **`3 قطع`** بحد `#3EC8B7` وتحتها 3 صفوف صغيرة للألوان والمقاسات ← يساراً بطاقتا رابط `URL A` و`URL B` متصلتان بخط `#E2603F` `R→L`. عنوان عريض (`IBM Plex Sans Arabic Bold`): **`باقة 3 قطع`** بالأبيض + **`وكذا رابط إعلان`** بلون `#FF8A68`.

---

## 7. أمر التنفيذ الجاهز للنسخ (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Build and render MaxP Season 2 feature video `S1_F1_016_quantity-offers-presentations` (`58.0s` / `3480 frames @ 60fps`) strictly from `scenarios/features/S1_F1_016_quantity-offers-presentations.md`, importing `assets/tokens.css` and shared assets `AST-01` through `AST-07`.

Mandatory Execution Spec:
1. Composition & Direction: `<html lang="ar" dir="rtl">`. Fonts: `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic copy; `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers and `maxp.online`. Every tier highlight, branch line, slide, and underline MUST animate strictly Right-to-Left (`R->L`).
2. Palette Lock (Petrol & Persimmon ONLY): `#081110`, `#0E1A19`, `#1C2E2C`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero banned legacy purple/gold colors, zero glitch effects, zero spin/bounce, zero OS cursor, zero faces.
3. Exact 8-Segment Timeline (`58.0s`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): Render 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). Strictly ZERO music and ZERO logo.
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card into full lifecycle + enter `-18dB` music at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01_TourMontage_12s`** verbatim (`6` stations x `2.0s`, zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="10.0"`): Implement `F016_D_QuantityOffers_TierSetup_RTL` from `assets/raw-screens/raw_quantity_offers_presentations.mp4` (`00:00–00:10`) showing `/my-apps/quantity-offers-pro/settings` & `QuantityOffersTab`.
   - Segment E (`data-start="28.0" data-duration="10.0"`): Implement `F016_E_Storefront_PerPiecePicker_RTL` (`00:10–00:20`) showing storefront `QuantityOffersPanel` picking a different size/color per piece in a 3-piece bundle.
   - Segment F (`data-start="38.0" data-duration="10.0"`): Implement `F016_F_ProductPresentations_MultiURL_RTL` (`00:20–00:30`) showing `PresentationsTab` multi-URL A/B creative links sharing one inventory.
   - Segment G (`data-start="48.0" data-duration="7.0"`): Explicit Limit (`الحد الصريح`) Night Surface card (`#0E1A19`) clarifying app activation, margin calculation, and clean variant stock setup, plus "حساب مجاني بدون بطاقة" and keyword pill `كميات` (`#FF8A68`).
   - Segment H (`data-start="55.0" data-duration="3.0"`): Embed shared **`AST-02_EndCard_3s`** (`#013735` bg, `assets/logos/maxp-logo-petrol-dark.svg`, CTA keyword `كميات` in `#FF8A68`, URL `maxp.online` in `#3EC8B7`).
4. Truth & Privacy Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration URL strictly `/auth/register`. Blur live domains/emails. Keep all `AST-06` captions inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`). Render labeled RTL placeholders if raw clip is absent.
5. QA & Render: Run `npx hyperframes check` and confirm zero errors and exact `58.0s` duration, then export `out/S1_F1_016_quantity-offers-presentations_v1.mp4` (`9:16` + Hook B/C variants), `out/S1_F1_016_quantity-offers-presentations_1x1_v1.mp4`, and `out/S1_F1_016_quantity-offers-presentations_16x9_v1.mp4`.
```
