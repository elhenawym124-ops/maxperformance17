# `S2_F1_020` — رادار المنافسين وبطاقات المعركة (`Competitor Intelligence & Battlecards`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (`File Code`)** | `S2_F1_020_competitor-battlecards` |
| **ملف الرندر النهائي** | `S2_F1_020_competitor-battlecards_v1.mp4` |
| **الموسم (`Season`)** | `Season 2` |
| **الشريحة المستهدفة (`Segment`)** | `S2` — أصحاب البراندات، فرق التسعير، والميديا بايرز في الأسواق التنافسية |
| **المدة الكلية (`Duration`)** | `60.0s` (`3600 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s` ثابت `12.0s`) · `AST-02` (`57.0–60.0s` ثابت `3.0s`) · `AST-03..AST-07` |
| **مسارات الواجهة الموثّقة (`Verified Routes`)** | `/competitors` · `/competitors/auto-discover` · `/competitors/:id/price-compare` · `/competitors/:competitorId/products/:productId/price-history` · `/competitors/:competitorId/ads` (`AdIntelligence`) · `/competitors/gap-analysis` · `/competitors/:competitorId/battlecard` (`BattlecardViewer`) |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_competitor_battlecards.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الأرقام المعتمدة المستخدمة** | `4` (محاور الرصد: اكتشاف، أسعار، إعلانات، فجوات وبطاقة معركة) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM فقط) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`منافس`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_020_competitor-battlecards` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`3 HookCard Variants` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` (`Radar` / `Scale` / `FileSpreadsheet`) · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية مخترعة** · حركة `RTL (R→L)` حصراً.

| النسخة | الزاوية | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|---|
| **Hook A** *(الأساسي — مراقبة الأسعار والإعلانات والفجوات)* | متابعة المنافسين في مكان واحد بدل البحث اليدوي | «بتراقب منافسيك بملفات إكسل يدوية؟<br>في MaxP رادار منافسين وبطاقة معركة جاهزة.» | `رادار المنافسين` / `وبطاقة معركة جاهزة` *(تمييز «بطاقة معركة» بـ `#FF8A68`)* | خط مسح رادار نظيف `2px #3EC8B7` يمسح `R→L` فوق بطاقة مقارنة أسعار وإعلانات · **صفر موسيقى** · `soft_tick @ 0.5s` |
| **Hook B** *(زاوية سجل الأسعار ومكتبة الإعلانات)* | كشف تحركات الأسعار وحملات المنافسين | «منافسك غيّر سعره أو أطلق إعلان جديد؟<br>شوف سجل أسعاره وإعلاناته من لوحتك.» | `سجل الأسعار` / `ومكتبة الإعلانات` | منحنى سجل أسعار `2px #E2603F` يرسم `R→L` بجوار بطاقة Ad Library `#3EC8B7` · `single_click @ 1.3s` |
| **Hook C** *(زاوية تحليل الفجوات و`BattlecardViewer`)* | تحويل بيانات المنافس لقرار بيع فوري | «عايز تعرف نقطة ضعف منافسك فين؟<br>تحليل الفجوات وبطاقة المعركة قدامك.» | `تحليل الفجوات` / `في Battlecard واحدة` | بطاقة فجوة تتحول بحركة `RTL Slide (R→L)` إلى `Battlecard` منظمة بحد `#45C28E` · `soft_tick @ 1.2s` |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8-Segment Scene Sheet` · `A`–`H` · الإجمالي `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر أسعار حقيقية لمنافسين فعليين · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الواجهة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0` | «بتراقب منافسيك بملفات إكسل يدوية؟<br>في MaxP رادار منافسين وبطاقة معركة جاهزة.» *(أو Hook B/C)* | `رادار المنافسين` / `وبطاقة معركة جاهزة` | `HookCard` (`#081110` + أيقونة Lucide `Radar` `#3EC8B7` + بطاقة مقارنة رفيعة) | مسح `2px #3EC8B7` يتحرك `R→L` في `18f` (`ease-maxp`) · **صفر موسيقى** · **صفر لوجو** · `soft_tick @ 0.5s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «قبل ما تسعّر أو تطلق إعلان.<br>شوف رحلة الأوردر الكاملة في MaxP.» | `السوق والأوردر` / `في نظام واحد` | بطاقة جسر `#0E1A19` بحد `#1C2E2C` + خط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0` | «رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) + مؤثرات `AST-01` الأصلية |
| **D — الاكتشاف التلقائي ومقارنة وتاريخ الأسعار** | `18.0` | `11.0` | «من `/competitors` تبدأ بـ `Auto-Discover`.<br>يرصد المنافسين في مجالك بسرعة.<br>وتتابع مقارنة الأسعار وتاريخ تغيّر كل منتج.<br>من غير متابعة يدوية يومياً.» | `اكتشاف تلقائي` / `وتاريخ الأسعار` | `/competitors/auto-discover` + `/competitors/:id/price-compare` + `/price-history` (`raw_competitor_battlecards.mp4` جزء 1) | `Zoom` `1.00→1.15` على قائمة المنافسين ومنحنى تاريخ السعر · خط `2px #E2603F` يتبع تغيّر السعر `R→L` · `AST-04` ينقر مقارنة الأسعار · `single_click @ 22.0s`, `soft_tick @ 26.8s` |
| **E — ذكاء مكتبة الإعلانات (`AdIntelligence`) وتحليل الفجوات** | `29.0` | `11.0` | «وبعدها تفتح تبويب إعلانات المنافس.<br>تشوف زوايا رسايله وحملاته في Ad Library.<br>ومن `Gap Analysis` تكتشف فجوات السوق.<br>اللي تقدر تميز عرضك فيها.» | `ذكاء الإعلانات` / `وتحليل الفجوات` | `/competitors/:competitorId/ads` (`AdIntelligence`) + `/competitors/gap-analysis` (`CompetitorGapAnalysis` · `raw_competitor_battlecards.mp4` جزء 2) | `RTL Whip` (`200ms`) + فلاش أبيض `2f` (`0.08`) · بطاقات الإعلانات وفجوات السوق تنزلق `R→L` بحد `#3EC8B7` · `AST-04` يشير لبطاقة فجوة رئيسية · `swoosh_200ms @ 29.0s`, `single_click @ 35.5s` |
| **F — عارض بطاقة المعركة (`BattlecardViewer`)** | `40.0` | `10.0` | «وكل البيانات دي بتتجمع في `BattlecardViewer`.<br>نقاط قوتك، نقاط ضعف المنافس، وزاوية الرد.<br>صفحة واحدة جاهزة لفريق التسويق والمبيعات.<br>تاخد منها قرارك فوراً.» | `BattlecardViewer` / `ملخص جاهز لفريقك` | `/competitors/:competitorId/battlecard` (`BattlecardViewer` · `raw_competitor_battlecards.mp4` جزء 3) | `Zoom` `1.00→1.14` على أقسام بطاقة المعركة (`نقاط القوة` / `الاعتراضات` / `زاوية التميز`) · خطوط `1px #0F8A5F` ترسم `R→L` تحت نقاط التميز · `clean_coin @ 47.0s` |
| **G — الحد الصريح + الـ CTA** | `50.0` | `7.0` | «**الحد الصريح:** الرصد بيعتمد على البيانات العامة المتاحة للروابط المضافة.<br>والميزة للتحليل التنافسي المنظم مش للنسخ.<br>ابدأ **حساب مجاني بدون بطاقة**.<br>واكتب **`منافس`** في تعليق.» | `الحد الصريح` / `بيانات عامة للتحليل` *(ثم)* `اكتب كلمة:` **`منافس`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» بحد أيمن `#E2603F` + شارة **`منافس`** (`#FF8A68`) | شريط `2px #3EC8B7` يرسم `R→L` · `2f 8% white flash` قبل `AST-02` · `soft_tick @ 50.6s`, `swoosh_200ms @ 56.8s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0` | «اكتب **`منافس`** والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`منافس`** + `maxp.online` | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`#013735` · `maxp-logo-petrol-dark.svg` · `maxp.online` بـ `#3EC8B7`) | ظهور اللوجو (`0.0–0.2s`) ← CTA وتمييز **`منافس`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 57.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_competitor_battlecards.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي · بيانات منافسين تجريبيين).
- **ضوابط الخصوصية والعلامات التجارية (`PII & BRAND TRADEMARK BLUR` الإلزامي):**
  - **ممنوع تماماً إظهار أسماء أو شعارات أو روابط براندات حقيقية لمنافسين فعليين في السوق** — استخدم أسماء منافسين وهميين واضحين (مثل: «متجر ألفا التجريبي»، «براند بيتا ديمو») أو طبّق `12px Gaussian Blur` على أي اسم دومين أو صفحة فعلية ظهرت في نتائج `Auto-Discover` أو `AdIntelligence`.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/competitors` + `/competitors/auto-discover` + `/competitors/:id/price-compare` + `/price-history` | استعراض صفحة الاكتشاف التلقائي، ثم فتح مقارنة الأسعار ومنحنى سجل تغيّر الأسعار لمنتج تجريبي. | `11s` |
| **2** | `/competitors/:competitorId/ads` + `/competitors/gap-analysis` | فتح شاشة `AdIntelligence` (رصد إعلانات Ad Library لمتجر ديمو)، ثم الانتقال إلى `/competitors/gap-analysis` لإظهار مصفوفة الفجوات والفرص. | `11s` |
| **3** | `/competitors/:competitorId/battlecard` (`BattlecardViewer`) | فتح بطاقة المعركة الكاملة والتمرير الهادئ على أقسامها (المقارنة، نقاط القوة، نقاط الضعف، زوايا التميز للرد على العملاء). | `10s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F020_D_AutoDiscover_PriceHistory_RTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 and 16:9 responsive presets)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_competitor_battlecards.mp4 [00:00.0 - 00:11.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI (#F4F6F5 / #FFFFFF / #013735 Deep Petrol / #3EC8B7 / #E2603F Persimmon) inside #081110 Night framing
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.15 onto /competitors/auto-discover cards, gliding R->L into the price-comparison table and price-history line chart
SUBJECT: Automated competitor discovery followed by structured price comparison and historical price tracking
MOTION:
  - AST-04 24px #E2603F ring clicks a demo competitor card -> 2px #E2603F chart highlight traces strictly R->L across price history points.
CAPTION_OVERLAY (AST-06 inside safe zones): "اكتشاف تلقائي" / "وتاريخ الأسعار"
CONSTRAINTS: Blur any real third-party brand domains/logos; zero invented market-share percentages; zero OS cursor; zero faces; zero legacy purple/gold hues.
```

```text
SHOT: F020_E_AdLibrary_And_GapAnalysis_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_competitor_battlecards.mp4 [00:11.0 - 00:22.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #FFFFFF + #013735 Deep Petrol + #3EC8B7 Night Petrol + #FF8A68 Persimmon
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp RTL whip slide (200ms) + 2f 8% white flash from /competitors/:competitorId/ads (AdIntelligence) into /competitors/gap-analysis
SUBJECT: Inspecting competitor Ad Library signals and surfacing actionable product/positioning gaps
MOTION:
  - Gap highlight pills animate in R->L with 1px #3EC8B7 borders; AST-04 pauses 6f and clicks a priority gap card.
CAPTION_OVERLAY (AST-06): "ذكاء الإعلانات" / "وتحليل الفجوات"
CONSTRAINTS: Blur real competitor brand creatives/names; zero OS cursor; zero glitch effects; zero logo.
```

```text
SHOT: F020_F_BattlecardViewer_Summary_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_competitor_battlecards.mp4 [00:22.0 - 00:32.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5 + #013735 Deep Petrol + #0F8A5F Signal Mint + #E2603F Persimmon
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean RTL slide (200ms) into /competitors/:competitorId/battlecard (BattlecardViewer); steady 1.14 framing gliding smoothly down the structured comparison columns
SUBJECT: Complete BattlecardViewer summarizing strengths, weaknesses, and differentiation angles for marketing and sales teams
MOTION:
  - 2px #0F8A5F hairlines draw strictly R->L beneath the differentiation action rows.
CAPTION_OVERLAY (AST-06): "BattlecardViewer" / "ملخص جاهز لفريقك"
CONSTRAINTS: Zero invented win-rate percentages; zero prices; strict IBM Plex Sans Arabic typography; zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `رادار تحليل المنافسين في MaxP: تاريخ الأسعار، ذكاء الإعلانات، تحليل الفجوات، وبطاقة المعركة`

- **كابشن النشر (4 أسطر جاهزة):**
  ```text
  متابعة أسعار وإعلانات المنافسين في شيتات متفرقة بتخليك دايماً متأخر خطوة عن السوق.
  في /competitors داخل MaxP عندك اكتشاف تلقائي، سجل ومقارنة أسعار، ذكاء مكتبة الإعلانات (Ad Library)، وتحليل فجوات السوق.
  وكلها بتتجمع في BattlecardViewer جاهزة لفريق التسويق والمبيعات (الرصد يعتمد على البيانات العامة المتاحة للتحليل المنظم).
  اكتب كلمة «منافس» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `منافس`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تستكشف رادار المنافسين (/competitors) ومقارنة الأسعار وتحليل الفجوات وBattlecardViewer (ضمن 144 تطبيق منهم 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_020_competitor-battlecards
  قولي مجال متجرك إيه وهنقولك إزاي ترتب أول بطاقة معركة لمنافسيك في السوق.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #تحليل_المنافسين #بطاقة_المعركة #مكتبة_الإعلانات #تسعير_المنتجات #التجارة_الإلكترونية #مصر`

- **فكرة الصورة المصغرة (`Thumbnail Concept`):**
  خلفية `Night Canvas` (`#081110`) بدون وجوه أو شعارات براندات خارجية. يميناً مخطط أسعار وإعلانات بخط `#3EC8B7` ← سهم `R→L` بلون `#E2603F` ← يساراً بطاقة `Battlecard` نظيفة بحد `#0F8A5F`. عنوان عريض (`IBM Plex Sans Arabic Bold`): **`رادار المنافسين`** بالأبيض + **`وبطاقة معركة جاهزة`** بلون `#FF8A68`.

---

## 7. أمر التنفيذ الجاهز للنسخ (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Build and render MaxP Season 2 feature video `S2_F1_020_competitor-battlecards` (`60.0s` / `3600 frames @ 60fps`) strictly from `scenarios/features/S2_F1_020_competitor-battlecards.md`, importing `assets/tokens.css` and shared assets `AST-01` through `AST-07`.

Mandatory Execution Spec:
1. Composition & Direction: `<html lang="ar" dir="rtl">`. Fonts: `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs. Every chart trace, radar sweep, slide, and underline MUST animate strictly Right-to-Left (`R->L`).
2. Palette Lock (Petrol & Persimmon ONLY): `#081110`, `#0E1A19`, `#1C2E2C`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero banned legacy purple/gold colors, zero glitch effects, zero spin/bounce, zero OS cursor, zero faces.
3. Exact 8-Segment Timeline (`60.0s`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): Render 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). Strictly ZERO music and ZERO logo.
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card into full lifecycle + enter `-18dB` music at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01_TourMontage_12s`** verbatim (`6` stations x `2.0s`, zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="11.0"`): Implement `F020_D_AutoDiscover_PriceHistory_RTL` using `assets/raw-screens/raw_competitor_battlecards.mp4` (`00:00–00:11`) showing `/competitors/auto-discover`, price comparison, and price history.
   - Segment E (`data-start="29.0" data-duration="11.0"`): Implement `F020_E_AdLibrary_And_GapAnalysis_RTL` (`00:11–00:22`) showing `AdIntelligence` (`/competitors/:competitorId/ads`) and `/competitors/gap-analysis`.
   - Segment F (`data-start="40.0" data-duration="10.0"`): Implement `F020_F_BattlecardViewer_Summary_RTL` (`00:22–00:32`) showing `BattlecardViewer` (`/competitors/:competitorId/battlecard`).
   - Segment G (`data-start="50.0" data-duration="7.0"`): Explicit Limit (`الحد الصريح`) Night Surface card (`#0E1A19`) clarifying intelligence relies on publicly available data from added URLs for structured analysis (not copying), plus "حساب مجاني بدون بطاقة" and keyword pill `منافس` (`#FF8A68`).
   - Segment H (`data-start="57.0" data-duration="3.0"`): Embed shared **`AST-02_EndCard_3s`** (`#013735` bg, `assets/logos/maxp-logo-petrol-dark.svg`, CTA keyword `منافس` in `#FF8A68`, URL `maxp.online` in `#3EC8B7`).
4. Truth & Privacy Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration URL strictly `/auth/register`. Strictly blur any real third-party competitor brand names/domains/logos. Keep all `AST-06` captions inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`). Render labeled RTL placeholders if raw clip is absent.
5. QA & Render: Run `npx hyperframes check` and confirm zero errors and exact `60.0s` duration, then export `out/S2_F1_020_competitor-battlecards_v1.mp4` (`9:16` + Hook B/C variants), `out/S2_F1_020_competitor-battlecards_1x1_v1.mp4`, and `out/S2_F1_020_competitor-battlecards_16x9_v1.mp4`.
```
