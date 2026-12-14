# `S2_F1_004` — كانبان الليدز ومتابعة الصفقات (`Leads Pipeline`)

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة |
|---|---|
| **كود الملف (`File Code`)** | `S2_F1_004_leads-pipeline` |
| **الشريحة المستهدفة (`Segment`)** | `S2` — فرق المبيعات، الخدمات، العقارات، والشركات اللي بتتابع ليدز عبر مراحل متعددة قبل الإغلاق |
| **المدة الإجمالية (`Duration`)** | `58.0s` (`3480 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s`) · `AST-02` (`55.0–58.0s`) · `AST-03..AST-07` من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_leads_pipeline.mp4` (+ ملفات `AST-01`: `tour_01..tour_06`) |
| **مسارات الواجهة الحقيقية (`Verified Routes`)** | `/leads/pipeline` (`كانبان الليدز`) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`ليدز`** |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_004` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`HookCard` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` نقية · خط `IBM Plex Sans Arabic Bold 60px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر نسب مئوية مخترعة** · **صفر وجوه بشرية**.

| النسخة | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|
| **Hook A (الأساسي — فوضى شيتات الإكسيل)** | «ليدز المبيعات لسه في شيت؟ وبتنسى مين متابع مع مين؟» | `الليدز لسه في شيت؟` / `انقلها لـ` **`9`** `مراحل` | صفوف متفرقة تتحول بانزلاق `R→L` إلى أعمدة كانبان مرتبة بحد `#3EC8B7` · `AST-03` للرقم `9` · `soft_tick @ 0.7s` |
| **Hook B (المباشر — فلتر ساخن)** | «عايز تفتح الصبح تشوف الليدز الساخنة بس؟» | `شوف الليدز الساخنة` / `بضغطة واحدة` | شارة **`ساخن`** (`#FF8A68`) تبرز وتُسحب بطاقة ليد `R→L` · `single_click @ 1.3s` |
| **Hook C (التساؤل — ضياع المتابعة)** | «كام عميل مهتم برد ونسيت تتواصل معاه؟» | `كام ليد مهتم` / `ضاع بدون متابعة؟` | خط `#E2603F` يمسح `R→L` تحت «بدون متابعة؟» على خلفية `#081110` · بدون موسيقى |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8` مقاطع `A`–`H` · الإجمالي `58.0s`)

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الشاشة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك** | `0.0` | `3.0` | «ليدز المبيعات لسه في شيت؟ وبتنسى مين متابع مع مين؟» *(أو Hook B/C)* | `الليدز لسه في شيت؟` / `انقلها لـ` **`9`** `مراحل` | `HookCard` (Night `#081110` + `AST-03` للرقم `9` + مخطط أعمدة كانبان بحد `#3EC8B7`) | انزلاق `R→L` (`16f ease-maxp`) · **صفر موسيقى** · `soft_tick @ 0.7s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «ده جزء من منظومة تشغيل كاملة. شوف رحلة MaxP كلها.» | `جزء من منظومة` / `تشغيل كاملة` | بطاقة تمهيد `#0E1A19` بخط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى الهادئة `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — المونتاج الثابت (`AST-01`)** | `6.0` | `12.0` | «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) · مؤثرات `AST-01` الأصلية |
| **D — أعمدة الكانبان الـ 9** | `18.0` | `9.0` | «افتح `كانبان الليدز`. قدامك 9 مراحل واضحة من `جديد` و`تم التواصل` و`مهتم` لحد `تفاوض` و`اتحول`. كل كارت فيه المسؤول وميعاد المتابعة.» | **`9`** `مراحل بيع` / `في لوحة واحدة` | `raw_leads_pipeline.mp4` (`/leads/pipeline` — عنوان `كانبان الليدز` + الأعمدة الـ 9: `جديد` · `تم التواصل` · `مهتم` · `متابعة مجدولة` · `عرض مُرسل` · `تفاوض` · `اتحول` · `غير مهتم` · `مفقود`) | تمرير أفقي سلس `R→L` فوق الأعمدة الـ 9 · `AST-03` يبرز الرقم **`9`** (`16f`) · `swoosh_200ms @ 19.0s` |
| **E — السحب والإفلات + فلتر `ساخن`** | `27.0` | `10.0` | «اسحب كارت الليد وحطه في المرحلة الجديدة، بيتحدث فوري. وعايز تركز على الأهم؟ اضغط فلتر `ساخن`. هيظهرلك الليدز الجاهزة للإغلاق بس.» | `سحب وإفلات فوري` / `وفلتر` **`ساخن`** | `raw_leads_pipeline.mp4` — سحب كارت من عمود `مهتم` إلى `عرض مُرسل` / `تفاوض` + شريط فلاتر الأولوية (`الكل` / `ساخن` / `دافئ` / `بارد`) والضغط على **`ساخن`** | `AST-04` يمسك الكارت ويسحبه `R→L` للعمود التالي (`border` `#013735` نشط) ثم ينقر **`ساخن`** (`#E2603F`) · `single_click @ 29.0s` · `soft_tick @ 33.5s` |
| **F — زر واتساب داخل الكارت + شريط التحليلات** | `37.0` | `10.0` | «ومن جوه الكارت نفسه تقدر تضغط أيقونة `واتساب` أو `اتصال هاتفي` وتتابع فوراً. وفوق البورد شريط تحليلات حي يعرضلك إجمالي الليدز ومصادرها ومتوسط أول رد.» | `واتساب من الكارت` / `+ تحليلات حية` | `raw_leads_pipeline.mp4` — زووم على أزرار الكارت (`اتصال هاتفي` + `واتساب`) ثم زووم على شريط التحليلات العلوي (`إجمالي ... ليد` · شارات المصادر `واتساب`/`فيسبوك`/`انستجرام` · `معدل التحويل` · `متوسط أول رد` · `الخط الحي`) | `Zoom` `1.00→1.15` على أيقونة `واتساب` (`AST-04` ينقرها بومضة `#0F8A5F`) ثم انزلاق للأعلى إلى شريط التحليلات بخط `#3EC8B7` يمتد `R→L` · `single_click @ 39.2s` · `clean_coin @ 44.5s` |
| **G — الحد الصريح + الـ CTA** | `47.0` | `8.0` | «**الحد الصريح:** البورد يعرض الليدز اللي لسه ماعملوش أول طلب بس، وأيقونة واتساب بتفتح شات واتساب مباشرة. افتح **حساب مجاني بدون بطاقة** واكتب **`ليدز`**.» | `الحد الصريح` / `اكتب` **`ليدز`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» (`#3EC8B7`) + شارة الكلمة المفتاحية **`ليدز`** (`#FF8A68`) | شريط تنبيه `2px` `#3EC8B7` يمتد `R→L` · شارة **`ليدز`** تثبت `112%→100%` · `2f 8% white flash` نحو `AST-02` · `soft_tick @ 47.4s` · `swoosh_200ms @ 54.8s` |
| **H — كارت النهاية (`AST-02`)** | `55.0` | `3.0` | «اكتب **`ليدز`** وهنبعتلك الرابط فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`ليدز`** | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`palette: petrol #013735` · لوجو `maxp-logo-petrol-dark.svg` · `maxp.online`) | ظهور اللوجو `0.0–0.2s` ← CTA `0.25–0.5s` ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 55.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

> **إعدادات التسجيل:** `1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بيانات ديمو وهمية بالكامل · إخفاء مؤشر النظام الحقيقي.

1. **الملف `assets/raw-screens/raw_leads_pipeline.mp4` (`25–30s`) — المسار `/leads/pipeline`:**
   - **اللقطة 1 (`6–8s`):** فتح **`كانبان الليدز`** وتمرير أفقي بطيء من اليمين إلى اليسار لإظهار الأعمدة الـ 9 الحقيقية: **`جديد`** · **`تم التواصل`** · **`مهتم`** · **`متابعة مجدولة`** · **`عرض مُرسل`** · **`تفاوض`** · **`اتحول`** · **`غير مهتم`** · **`مفقود`**.
   - **اللقطة 2 (`6–8s`):** سحب كارت ليد ديمو من عمود **`مهتم`** وإفلاته داخل عمود **`تفاوض`** مع ثبات الكارت وتحديث عداد العمود فورياً.
   - **اللقطة 3 (`5–6s`):** الضغط على زر الفلتر **`ساخن`** في شريط الأولوية (`الكل` · **`ساخن`** · `دافئ` · `بارد`) لتتصفّى البورد وتعرض الليدز الساخنة فقط.
   - **اللقطة 4 (`6–8s`):** التمرير فوق كارت ليد ديمو لإظهار شارة **`ساخن`** واسم المسؤول وميعاد المتابعة وأيقونتي **`اتصال هاتفي`** و**`واتساب`** (الضغط/التأشير على أيقونة **`واتساب`**)، ثم الصعود لشريط التحليلات العلوي (`إجمالي ... ليد` · شارات المصادر · `معدل التحويل` · `متوسط أول رد` · `الخط الحي`).
   - **تمويه الخصوصية (`PII Blur`):** التأكد من أن جميع أسماء الليدز وأسماء المندوبين وأرقام الهواتف وهمية 100% مع Blur خفيف إن ظهر رابط رقم في أسفل المتصفح عند الوقوف على أيقونة `واتساب`.

---

## 5. برومبتات حركة HyperFrames بالإنجليزية (`SHOT:` Motion Prompts)

```text
SHOT: F004_Kanban_9Stages_Pan_And_DragDrop
DURATION: 10.0s (600 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/raw_leads_pipeline.mp4
PALETTE: Day UI #F4F6F5 framed in Night #081110 · Petrol #013735 / #3EC8B7 · Persimmon #E2603F / #FF8A68
CAMERA: Smooth horizontal pan right-to-left (R->L) across the 9 Kanban columns, then lock onto a lead card as it drags from "مهتم" to "تفاوض"
MOTION:
  - 0.0-4.2s: AST-03 .maxp-number-pill rolls up to "9" in 16f (IBM Plex Mono tabular-nums) while columns glide smoothly R->L.
  - 4.3-8.2s: AST-04 24px #E2603F cursor holds lead card (subtle 4px lift shadow), glides R->L into "تفاوض" column, drops with 1px #013735 settle pulse.
  - 8.3-10.0s: Cursor moves to top filter bar and clicks "ساخن"; filtered cards snap cleanly into view (200ms ease-maxp).
TEXT_OVERLAY: AST-06 pill -> "سحب وإفلات فوري" / "وفلتر ساخن" ("ساخن" highlighted #FF8A68)
CONSTRAINTS: Strict RTL (R->L), zero OS arrow cursor, zero invented percentages, zero banned purple/gold hues.
```

```text
SHOT: F004_Card_WhatsApp_And_AnalyticsStrip
DURATION: 10.0s (600 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/raw_leads_pipeline.mp4
PALETTE: Petrol #013735 / #3EC8B7 · Persimmon #E2603F · Signal Mint #0F8A5F · Paper #F4F6F5
CAMERA: Macro zoom 1.00 -> 1.18 onto a single hot lead card's bottom action row ("اتصال هاتفي" & "واتساب"), then tilt up to the top analytics strip
MOTION:
  - 0.0-4.5s: AST-04 pauses 6f on the "واتساب" icon inside the card, executes 100%->84%->100% click with #0F8A5F hairline ripple.
  - 4.6-10.0s: Camera settles on the top analytics strip ("إجمالي ... ليد", source pills, "معدل التحويل", "متوسط أول رد", "الخط الحي"); a 2px #3EC8B7 accent underline draws strictly R->L beneath the strip.
TEXT_OVERLAY: AST-06 pill -> "واتساب من الكارت" / "+ تحليلات حية"
CONSTRAINTS: Strict R->L direction, zero spoken or overlaid unapproved numbers, zero glitch, zero logo before AST-02.
```

```text
SHOT: F004_TruthLimit_And_KeywordCard
DURATION: 8.0s (480 frames @ 60fps)
FORMAT: 1080x1920
PALETTE: Night Canvas #081110 · Night Surface #0E1A19 · Night Border #1C2E2C · Night Petrol #3EC8B7 · Night Persimmon #FF8A68
SUBJECT: Clean truth-boundary card explaining that Leads Pipeline tracks pre-order leads (LEAD) and opens direct WhatsApp chat from card, leading to keyword badge "ليدز"
MOTION:
  - 0.0-0.3s: Card enters via 10f RTL slide; 2px #3EC8B7 hairline draws R->L.
  - 4.2-7.8s: Keyword badge "ليدز" settles 112%->100% with #FF8A68 outline; 2f 8% white flash cuts cleanly to AST-02.
CONSTRAINTS: Zero sparkles, zero prices, zero faces, IBM Plex Sans Arabic Bold only.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **العنوان العربي SEO:** `كانبان الليدز في MaxP | تابع عملاء المبيعات في 9 مراحل بالسحب والإفلات وفلتر ساخن`
- **كابشن النشر (4 أسطر):**
  ```text
  عملاء المبيعات لسه متوزعين في شيتات إكسيل ومواعيد المتابعة بتتنسى بين الفريق؟
  في كانبان الليدز داخل MaxP قدامك 9 مراحل واضحة بالسحب والإفلات، وفلتر «ساخن»، وزر واتساب واتصال جوه كل كارت مع شريط تحليلات حي.
  بصراحة: اللوحة مخصصة لليدز اللي لسه ماعملوش أول طلب بس، وأيقونة واتساب داخل الكارت بتفتح شات واتساب مباشرة.
  ابدأ حساب مجاني بدون بطاقة دلوقتي — اكتب «ليدز» في تعليق وهنبعتلك الرابط فوراً.
  ```
- **الرد التلقائي على الخاص (`DM Auto-Reply` لكلمة `ليدز`):**
  ```text
  أهلاً بك! ده رابط فتح حسابك المجاني بدون بطاقة على MaxP لتنظيم مبيعاتك في «كانبان الليدز» عبر 9 مراحل واضحة:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_004
  أول ما تدخل افتح «كانبان الليدز» واسحب أول عميل محتمل بين المراحل فوراً.
  ```
- **الهاشتاجات (`Hashtags`):** `#MaxP` `#كانبان_الليدز` `#إدارة_المبيعات` `#CRM_عربي` `#متابعة_العملاء` `#مبيعات_B2B` `#نظام_تشغيل_الأعمال`
- **فكرة الصورة المصغرة (`Thumbnail Concept`):** خلفية `Night Canvas` `#081110` · في اليمين لقطة حقيقية من `كانبان الليدز` تُظهر 3 أعمدة (`مهتم` ← `عرض مُرسل` ← `تفاوض`) مع كارت عليه شارة **`ساخن`** (`#E2603F`) · في اليسار رقم كبير `IBM Plex Mono` **`9`** (`#45C28E`) بجانبه نص `IBM Plex Sans Arabic Bold`: **`مراحل ليدز`** (`#FFFFFF`) / **`سحب وإفلات`** (`#3EC8B7`) · صفر وجوه بشرية وصفر نسب مئوية.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Build and render video `S2_F1_004_leads-pipeline` (Duration: `58.0s` / `3480 frames @ 60fps`) in `9:16` (`1080x1920` primary), `1:1` (`1080x1080`), and `16:9` (`1920x1080`) using shared assets `AST-01..AST-07` and `assets/tokens.css`.

Read `scenarios/features/S2_F1_004_leads-pipeline.md` and `02-BRAND-TOKENS-AND-SHARED-ASSETS.md`, then assemble the composition exactly as follows:

1. Composition Structure (`<html lang="ar" dir="rtl">`, importing `assets/tokens.css`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): 3 A/B HookCard variants (`Hook A/B/C`) on `#081110` Night Canvas, ZERO music, ZERO logo, ZERO invented percentages. Default master: Hook A ("الليدز لسه في شيت؟ / انقلها لـ 9 مراحل" using `AST-03` for `9`).
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card ("جزء من منظومة / تشغيل كاملة") with `RTL Slide` (`200ms`) and background music `-18dB` starting at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed `AST-01_TourMontage_12s` verbatim (zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="9.0"`): Play `assets/raw-screens/raw_leads_pipeline.mp4` (`/leads/pipeline` — `كانبان الليدز`) panning R->L across all 9 verified columns (`جديد`, `تم التواصل`, `مهتم`, `متابعة مجدولة`, `عرض مُرسل`, `تفاوض`, `اتحول`, `غير مهتم`, `مفقود`) with `AST-03` pill `9`.
   - Segment E (`data-start="27.0" data-duration="10.0"`): Show live drag-and-drop of a lead card from `مهتم` to `تفاوض` tracked by `AST-04`, then click priority filter `ساخن` (`الكل`/`ساخن`/`دافئ`/`بارد`).
   - Segment F (`data-start="37.0" data-duration="10.0"`): Macro zoom onto `واتساب` & `اتصال هاتفي` action icons inside a card (clicked by `AST-04`), then glide up to the live leads analytics strip (`إجمالي ... ليد`, source pills, `معدل التحويل`, `متوسط أول رد`, `الخط الحي`) with a `2px #3EC8B7` R->L highlight bar.
   - Segment G (`data-start="47.0" data-duration="8.0"`): Night Surface (`#0E1A19`) Truth Limit card ("الحد الصريح": displays pre-order leads only; card WhatsApp button opens direct WhatsApp chat) + keyword pill `ليدز` (`#FF8A68`) + `2f 8% white flash`.
   - Segment H (`data-start="55.0" data-duration="3.0"`): Embed `AST-02_EndCard_3s` (`palette: #013735`, logo `assets/logos/maxp-logo-petrol-dark.svg`, CTA "حساب مجاني بدون بطاقة — اكتب ليدز", URL `maxp.online` in `IBM Plex Mono`).

2. Hard Guardrails:
   - Palette strictly Petrol (`#013735` / `#3EC8B7`) & Persimmon (`#E2603F` / `#FF8A68`), Day `#F4F6F5`, Night `#081110`. Zero purple/gold banned colors, zero invented percentages, zero glitch/spin/bounce, zero OS cursor, zero faces.
   - Every bar, pan, drag path, and underline animates strictly Right-to-Left (`R->L`).
   - Arabic copy in `IBM Plex Sans Arabic` (`letter-spacing: normal !important`); numbers & `maxp.online` in `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`).
   - All `9:16` overlays stay inside safe zones (Top `180px`, Bottom `360px`, Right `120px`, Left `60px`).
   - Render clean labeled RTL placeholder frames if `assets/raw-screens/raw_leads_pipeline.mp4` is not yet present.

3. Verification & Output:
   - Run `npx hyperframes check` and confirm zero errors and exact `58.0s` duration.
   - Export `S2_F1_004_leads-pipeline_v1.mp4` (`9:16`), `S2_F1_004_leads-pipeline_1x1_v1.mp4`, `S2_F1_004_leads-pipeline_16x9_v1.mp4`, plus Hook B and Hook C 9:16 variants.
```
