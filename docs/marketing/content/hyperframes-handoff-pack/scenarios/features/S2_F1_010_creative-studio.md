# `S2_F1_010` — استوديو التصاميم الإعلانية بالذكاء الاصطناعي من كتالوجك (`creative-studio`)

> **المرجع التصميمي والأصول المشتركة:** `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` + `../../assets/tokens.css` (`AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف والمخرج (`File Code`)** | `S2_F1_010_creative-studio` · ملف الرندر: `S2_F1_010_creative-studio_v1.mp4` |
| **الشريحة المستهدفة (`Segment`)** | `S2` — المتاجر عالية الطلبات والبراندات التي تطلق منتجات وعروضاً إعلانية باستمرار |
| **المدة الكلية (`Duration`)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **مسار الواجهة الموثّق (`Verified Route`)** | `/advertising/creative-studio` *(استوديو التصاميم الذكي المستقل — **ممنوع تماماً الادعاء أن هذا يحدث داخل استوديو المتجر `/settings/storefront/editor`**)* |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_creative_studio.mp4` *(استهلاك كريدت AI حقيقي — راجع تحذير الكريدت في قسم 4!)* + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الـ CTA والكلمة المفتاحية (`Keyword CTA`)** | «حساب مجاني بدون بطاقة» · كلمة الحلقة: **`تصميم`** · رابط التسجيل: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_010_creative-studio` |

---

## 2. اختبارات الهوك A/B (`3 HookCard Variants` — `0.0–3.0s`)

> **شروط إلزامية لجميع الهوكات:** خلفية `#081110` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية أو أسعار مخترعة** · **صفر خلط مع استوديو المتجر** · حركة `RTL (R→L)` حصراً.

| النسخة | الزاوية | التعليق الصوتي (`VO` — مصري، ≤ 8 كلمات/جملة) | النص على الشاشة (`Screen Text` — ≤ 4 كلمات/سطر) | بصر الهوك (`HookCard Visual`) |
|---|---|---|---|---|
| **Hook A** *(الأساسي)* | توقف الإعلانات بسبب تأخر التصميم | «منتجك جاهز، بس الإعلان واقف على التصميم؟» | `الإعلان واقف` / `على التصميم؟` *(تمييز «التصميم؟» بـ `#FF8A68`)* | بطاقة منتج صامتة يميناً ← شريط مسح `2px #E2603F` يمسح `R→L` ويحوّلها إلى 2 إطار إعلان (`1:1` + `9:16`) بحدود `#3EC8B7` + `soft_tick` |
| **Hook B** | من منتج حقيقي في الكتالوج لإعلان جاهز | «من صورة منتج في كتالوجك لإعلان عربي جاهز.» | `من كتالوجك` / `لإعلان عربي جاهز` *(تمييز «إعلان عربي» بـ `#3EC8B7`)* | صورة منتج ديمو نظيفة تدخل `RTL Slide (R→L)` داخل كانفاس `9:16` ويظهر عليها شارة السعر والعرض وزر CTA عربي بـ `IBM Plex Sans Arabic` |
| **Hook C** | 3 خطوات داخل استوديو التصاميم | «اختار منتجك، المقاس، وحمّل إعلانك في 3 خطوات.» | `إعلان جاهز للتحميل` / `في 3 خطوات` *(رقم `3` في `.maxp-number-pill` بـ `#45C28E`)* | 3 شارات نظيفة تدخل `R→L`: `المنتج` ← `التوليد` ← `الخط العربي` بحدود `#013735` و`#E2603F` |

---

## 3. ورقة المشاهد الكاملة (`8-Segment HyperFrames Scene Sheet` — `60.0s`)

| المشهد | التوقيت (`data-start` / `data-duration`) | التعليق الصوتي (`VO` مصري ≤ 8 كلمات/جملة) | النص على الشاشة (`≤ 4 كلمات/سطر`) | المسار / المكون (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|
| **A** | `0.0s` / `3.0s` | «منتجك جاهز، بس الإعلان واقف على التصميم؟» | `الإعلان واقف` / `على التصميم؟` | `HookCard` (A/B/C) على `#081110` | مسح `2px #E2603F` يتحرك `R→L` من صورة المنتج لإطارات الإعلان · **صفر موسيقى · صفر لوجو** · `soft_tick @ 0.4s` |
| **B** | `3.0s` / `3.0s` | «استوديو التصاميم بيسحب منتجك من الكتالوج. ويجهّزلك إعلاناتك من مكان واحد.» | `استوديو التصاميم AI` / `من كتالوجك مباشرة` | بطاقة انتقال `#0E1A19` ← `AST-01` | `RTL Whip (R→L)` في `220ms` · شريط `2px #E2603F` يمتلئ `R→L` · دخول الموسيقى `-18dB` · `swoosh_200ms @ 3.0s` |
| **C** | `6.0s` / `12.0s` | *(أصوات `AST-01` الثابتة)* «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` → `طلب` → `تأكيد` → `شحنة` → `ولاء` → `خزنة` | **`AST-01`** (`ast01-tour-montage.html` — `6` محطات × `2.0s`) | مونتاج `AST-01` الثابت (`R→L` بالكامل، صفر لوجو، 720 إطار @ 60fps) |
| **D** | `18.0s` / `11.0s` | «نقف عند `/advertising/creative-studio`. تختار منتج حقيقي من كتالوج متجرك. وتحدد الـ Preset والوصف ومقاس الإعلان `1:1` أو `9:16`.» | `منتج، Preset، ومقاس` / `1:1 أو 9:16` | `/advertising/creative-studio` (`CreativeAiStudioPage` + `CreativeStudioControlPanel` · `raw_creative_studio.mp4` جزء 1) | `Zoom` `1.00→1.18` على منتقي المنتجات ولوحة الإعدادات · `AST-04` يقف `6f` وينقر المنتج ← الـ Preset ← زر مقاس `9:16` · شريط خطوات `R→L` يضيء خطوة 1 · `single_click @ 22.0s`, `soft_tick @ 26.5s` |
| **E** | `29.0s` / `11.0s` | «تضغط توليد، فيطلعلك أكتر من نسخة إعلانية لمنتجك. وتقدر تبدّل بينهم فوراً على الكانفاس.» | `توليد نسخ إعلانية` / `مقارنة سريعة للمنتج` | `/advertising/creative-studio` — توليد النسخ ومعرض النتائج (`CreativeStudioInteractiveCanvas` + `CreativeStudioHistoryDrawer` · `raw_creative_studio.mp4` جزء 2) | شريط تحميل نظيف `2px #3EC8B7` يمتلئ `R→L` (صفر Glitch) ← انزلاق النسخ الإعلانية المولّدة بحركة `RTL Slide (R→L)` · `AST-04` يختار النسخة الأفضل · `swoosh_200ms @ 32.0s`, `single_click @ 36.5s` |
| **F** | `40.0s` / `9.0s` | «ومن نفس الشاشة، تفتح محرر النصوص العربي. تضيف العنوان والسعر وشارة الخصم وزر الطلب. وتضغط تحميل جاهز للنشر.» | `محرر عربي + CTA` / `وتحميل جاهز للنشر` | `/advertising/creative-studio` — تبويب الخطوط والنصوص (`CreativeTypographyTab`) + الكانفاس التفاعلي + زر التحميل (`raw_creative_studio.mp4` جزء 3) | `Zoom` على طبقات التايبوغرافي العربي (العنوان + شارة الخصم + زر CTA) · `AST-04` ينقر زر `تحميل` · شارة `#0F8A5F` (`تم التحميل`) تنزلق `R→L` · `single_click @ 44.0s`, `clean_coin @ 47.0s` |
| **G** | `49.0s` / `8.0s` | «قبل: تستنى أيام على تصميم واحد. بعد: منتجك، نسختك الإعلانية، والنص العربي معاً. **والحد الصريح:** ده في استوديو التصاميم مش استوديو المتجر. بيستهلك رصيد AI وتراجع النص قبل التحميل. ابدأ بحساب مجاني بدون بطاقة.» | `استوديو التصاميم فقط` / `شرط: رصيد AI ومراجعة` | بطاقة قبل/بعد + شريط **الحد الصريح** (`#0E1A19` بحد أيمن `#E2603F`) | `RTL Wipe (R→L)` من قبل إلى بعد · شريط «الحد الصريح» يصعد `12px` في `200ms` · `swoosh_200ms @ 49.0s`, `soft_tick @ 53.5s` |
| **H** | `57.0s` / `3.0s` | «اكتب كلمة تصميم، والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب كلمة: تصميم` + `maxp.online` | **`AST-02`** (`ast02-end-card.html` — `#013735` + `maxp-logo-petrol-dark.svg`) | ظهور اللوجو (`0.0–0.2s`) ← صعود CTA وتمييز **`تصميم`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` يرسم `R→L` · `low_boom @ 57.0s` |

---

## 4. جدول تسجيل اللقطات الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_creative_studio.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي).
- **تحذير كريدت AI حرج قبل التصوير (`REAL AI-CREDIT USAGE WARNING`):**
  - مسار `/advertising/creative-studio` يتطلب **مفتاح AI نشط داخل جدول `public.ai_keys`** (لتفادي `NO_ACTIVE_AI_KEY`).
  - **استهلاك كريدت توليد الصور حقيقي ومرتبط بالحد اليومي (`dailyUsage / dailyLimit`)** — جهّز المنتج الديمو والبرومبت واختَر الـ Preset والمقاس بدقة **قبل** بدء التسجيل، وصوّر دورة التوليد **مرة واحدة فقط** ثم احفظ ملف التسجيل والنتائج في `CreativeStudioHistoryDrawer` لإعادة استخدامها بدون حرق كريدت إضافي.
- **حارس المصداقية (Truth Guard):**
  - صوّر **حصراً** داخل `/advertising/creative-studio`. **ممنوع فتح أو تصوير `/settings/storefront/editor`** في هذا الفيديو أو الإيحاء بأن توليد الصور يعمل داخل استوديو المتجر.
- **ضوابط الخصوصية (PII Blur):**
  - استخدام منتج ديمو نظيف (حذاء أو شنطة أو منتج تجريبي بدون علامات تجارية مملوكة للغير) وبصفر بيانات عملاء.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/advertising/creative-studio` *(اختيار المنتج والإعدادات)* | فتح منتقي المنتجات واختيار منتج حقيقي من كتالوج الديمو ← اختيار Preset جاهز من `CreativePresetsTab` ← كتابة وصف قصير (Prompt) ← التبديل بين مقاس **`1:1`** و **`9:16`**. | `9s` |
| **2** | `/advertising/creative-studio` *(التوليد والنسخ)* | الضغط على زر التوليد *(مرة واحدة فقط لتوفير كريدت الـ AI!)* ← قص وقت الانتظار في المونتاج مع إظهار ظهور النسخ الإعلانية المولّدة والتبديل بينها في `CreativeStudioHistoryDrawer`. | `8s` |
| **3** | `/advertising/creative-studio` *(محرر النصوص والكانفاس والتحميل)* | فتح `CreativeTypographyTab` على الكانفاس التفاعلي (`CreativeStudioInteractiveCanvas`) ← تفعيل وتعديل العنوان العربي، السعر التجريبي، شارة الخصم، وزر الـ CTA («اطلب الآن») ← الضغط على زر **تحميل** وحفظ الصورة. | `11s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F010_CatalogPick_And_RatioSwitch_RTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 & 16:9 responsive presets)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_creative_studio.mp4 (0.0s-9.0s)
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5/#FFFFFF inside #0E1A19 frame; #013735 Deep Petrol, #3EC8B7 Night Petrol, #E2603F Warm Persimmon
DIRECTION: Strict RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.18 onto product catalog picker card, sliding R->L into Preset & Aspect Ratio (1:1 / 9:16) controls
SUBJECT: Real /advertising/creative-studio workflow selecting a catalog product, preset, prompt, and 9:16 ratio
MOTION: AST-04 24px persimmon ring clicks product thumbnail (6f pause + click pulse), glides R->L to select preset pill and toggle 1:1 -> 9:16 frame guide; 2px #3EC8B7 step rail fills R->L
AUDIO: single_click @ 22.0s, soft_tick @ 26.5s
CONSTRAINTS: Never show Storefront Studio UI; zero OS cursor, zero faces, zero RGB Glitch
```

```text
SHOT: F010_AdVariants_Reveal_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_creative_studio.mp4 (9.0s-17.0s)
TOKENS: import assets/tokens.css
PALETTE: #081110 backdrop, #0E1A19 variant frames with 1px #1C2E2C border, active variant highlighted 2px #E2603F, progress bar #3EC8B7
DIRECTION: Strict RTL (R->L)
CAMERA: Clean cut into interactive canvas with subtle 1.00 -> 1.08 push-in as variants appear
SUBJECT: Generated ad variants sliding into the /advertising/creative-studio interactive canvas
MOTION: Clean 2px #3EC8B7 loading bar fills strictly R->L in 18f (no shimmer spam, no glitch); 2-3 ad variants fan in via crisp RTL Slide (R->L, 180ms ease-maxp); AST-04 clicks chosen variant
AUDIO: swoosh_200ms @ 32.0s, single_click @ 36.5s
CONSTRAINTS: Zero purple/gold legacy colors, zero stock hands, all captions inside 9:16 safe zones
```

```text
SHOT: F010_ArabicTypography_And_Download
FORMAT: 1080x1920 @ 60fps
DURATION: 9.0s (data-start="40.0" data-duration="9.0")
REFERENCE: assets/raw-screens/raw_creative_studio.mp4 (17.0s-28.0s)
TOKENS: import assets/tokens.css
PALETTE: Day canvas UI + #013735 Deep Petrol badge, #E2603F AST-04 cursor, #0F8A5F Signal Mint download confirmation
DIRECTION: Strict RTL (R->L)
CAMERA: Tight zoom 1.02 -> 1.18 onto Arabic overlay typography (headline, discount tag, CTA pill) then pan R->L to Download button
SUBJECT: Live Arabic typography overlay editing on CreativeStudioInteractiveCanvas followed by clean export download
MOTION: Overlay layers highlight sequentially with hairline #3EC8B7 frames; AST-04 clicks "تحميل"; confirmation pill ("تم التحميل") slides in R->L with #0F8A5F checkmark
AUDIO: single_click @ 44.0s, clean_coin @ 47.0s
CONSTRAINTS: Zero invented price/percentage claims in VO or captions; zero emojis; Arabic text strictly IBM Plex Sans Arabic with normal letter-spacing
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `شرح استوديو التصاميم بالذكاء الاصطناعي في MaxP: حوّل منتجك لإعلان عربي جاهز في 3 خطوات`

- **الكابشن (4 أسطر جاهزة للنشر):**
  ```text
  لما يكون منتجك جاهز والعرض واقف على تصميم الإعلان، بتضيع وقت ومبيعات كل يوم.
  في استوديو التصاميم الذكي داخل MaxP بتسحب منتجك الحقيقي من الكتالوج، تختار الـ Preset والمقاس (1:1 أو 9:16)، وتولّد نسخ إعلانية فوراً.
  وبعدها تضيف العنوان العربي والسعر وشارة الخصم وزر الطلب من نفس المحرر وتحمّله (ميزة مستقلة في استوديو التصاميم وتحتاج رصيد AI ومراجعة النص قبل النشر).
  اكتب كلمة «تصميم» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `تصميم`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تجرب استوديو التصاميم الذكي على منتجات متجرك وتحمّل إعلاناتك بالخط العربي:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_010_creative-studio
  قولي نوع منتجاتك إيه وهقترحلك أنسب Preset وزاوية إعلانية تبدأ بيها.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #تصميم_إعلانات #ذكاء_اصطناعي #استوديو_التصاميم #التجارة_الإلكترونية #متاجر_مصر #تسويق_إلكتروني`

- **فكرة الصورة المصغّرة (`Thumbnail Concept`):**
  - خلفية `#081110` · يميناً بطاقة منتج خام من الكتالوج ← سهم نظيف `R→L` بلون `#E2603F` ← يساراً إطار إعلان مكتمل `9:16` عليه نص عربي واضح وزر CTA بحد `#3EC8B7`.
  - عنوان عريض (`IBM Plex Sans Arabic Bold`): **`إعلانك من كتالوجك`** بالأبيض + **`في 3 خطوات`** بلون `#FF8A68`. صفر خلط مع استوديو المتجر، صفر وجوه، صفر إيموجي.

---

## 7. `HYPERFRAMES EXECUTION PROMPT` (انسخ والصق مباشرة على الجهاز الآخر)

```markdown
Build and render MaxP feature video **`S2_F1_010_creative-studio`** (60.0s @ 60fps) strictly from `scenarios/features/S2_F1_010_creative-studio.md`, importing `assets/tokens.css` and shared components `AST-01` through `AST-07`.

### Mandatory Spec:
1. **HTML & Direction:** `<html lang="ar" dir="rtl">`. Every step rail, loading bar, variant reveal, and confirmation toast MUST animate strictly **Right-to-Left (`R→L`)**.
2. **Palette Lock (Petrol & Persimmon ONLY):** `#081110`, `#0E1A19`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero purple/gold legacy colors, zero `RGB Glitch`, zero AI-slop shimmer/mesh.
3. **CRITICAL Truth Boundary:** Feature lives EXCLUSIVELY at **`/advertising/creative-studio`**. NEVER mention, show, or imply this runs inside Storefront Studio (`/settings/storefront/editor`).
4. **Timeline (`60.0s` exact, 8 segments A–H):**
   - `A` (`data-start="0.0" data-duration="3.0"`): 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). **Zero music, zero logo, zero invented percentages or prices.**
   - `B` (`data-start="3.0" data-duration="3.0"`): Bridge into tour; music enters `-18dB`.
   - `C` (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01`** (`ast01-tour-montage.html`) verbatim.
   - `D` (`data-start="18.0" data-duration="11.0"`): `/advertising/creative-studio` from `assets/raw-screens/raw_creative_studio.mp4` (part 1) — pick real catalog product + preset + prompt + `1:1`/`9:16` toggle with `AST-04` cursor.
   - `E` (`data-start="29.0" data-duration="11.0"`): Generate & reveal ad variants (`R→L` `#3EC8B7` progress bar + `RTL Slide` variant switch) from `raw_creative_studio.mp4` (part 2).
   - `F` (`data-start="40.0" data-duration="9.0"`): Arabic typography/price/discount/CTA overlay editor (`CreativeTypographyTab` + canvas) + download click (`#0F8A5F` toast) from `raw_creative_studio.mp4` (part 3).
   - `G` (`data-start="49.0" data-duration="8.0"`): Before/After `RTL Wipe (R→L)` + explicit limitation card («الحد الصريح: ده في استوديو التصاميم المستقل مش استوديو المتجر، وبيستهلك رصيد AI يومي ولازم تراجع النص قبل التحميل») + «حساب مجاني بدون بطاقة».
   - `H` (`data-start="57.0" data-duration="3.0"`): Embed **`AST-02`** (`ast02-end-card.html`, `#013735` bg, `maxp-logo-petrol-dark.svg`, CTA: `حساب مجاني بدون بطاقة` + keyword **`تصميم`** highlighted `#FF8A68`, URL `maxp.online`).
5. **Truth & Safety Guards:** Zero prices, zero "14-day trial", zero "guarantee", zero invented percentages, zero OS cursor, zero human faces, zero `/register/merchant`. Captions (`AST-06`) max 4 words/line inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`).
6. **Validation & Render:** Run `npx hyperframes check` (RTL ligatures, safe zones, zero banned colors/glitch), then render:
   - `out/S2_F1_010_creative-studio_v1.mp4` (`1080×1920` — 9:16 primary + Hook B/C variants)
   - `out/S2_F1_010_creative-studio_1x1_v1.mp4` (`1080×1080`)
   - `out/S2_F1_010_creative-studio_16x9_v1.mp4` (`1920×1080`)
```
