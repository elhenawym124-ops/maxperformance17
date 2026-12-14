# `S1_F1_017` — مكتشف المقاس وتوافق السيارات + قائمة حظر العملاء المتكررين (`Fit Finder & Customer Blocklist`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (`File Code`)** | `S1_F1_017_fit-finder-and-blocklist` |
| **ملف الرندر النهائي** | `S1_F1_017_fit-finder-and-blocklist_v1.mp4` |
| **الموسم (`Season`)** | `Season 2` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — متاجر الأحذية وقطع غيار وإكسسوارات السيارات وتجار COD |
| **المدة الكلية (`Duration`)** | `58.0s` (`3480 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s` ثابت `12.0s`) · `AST-02` (`55.0–58.0s` ثابت `3.0s`) · `AST-03..AST-07` |
| **مسارات الواجهة الموثّقة (`Verified Routes`)** | أقسام المتجر التفاعلية: `ShoeFitFinder` (مكتشف مقاس الحذاء) + `CarModelMatcher` (مطابقة موديل السيارة) · لوحة الحظر: `/settings/customer-blocks` (تطبيق `customer-blocks` + مودال الحظر من بطاقة العميل) |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_fit_finder_and_blocklist.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الأرقام المعتمدة المستخدمة** | `3` (خطوات حماية الطلب: المقاس الصح + التوافق الصح + حظر المتكررين) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM فقط) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`مقاس`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_017_fit-finder-and-blocklist` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`3 HookCard Variants` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` (`Ruler` / `Car` / `ShieldBan`) · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية مخترعة** · حركة `RTL (R→L)` حصراً.

| النسخة | الزاوية | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|---|
| **Hook A** *(الأساسي — سببين رئيسيين للمرتجعات)* | المرتجع من مقاس غلط أو عميل غير جاد | «المرتجع بيجي من حاجتين:<br>مقاس غلط، أو عميل غير جاد.<br>الحل للاتنين جوه متجرك.» | `مقاس صح` / `وحظر للعميل المتكرر` *(تمييز «حظر» بـ `#FF8A68`)* | شارتان تدخلان `R→L`: أيقونة مسطرة `#3EC8B7` ← أيقونة درع حظر `#E2603F` · **صفر موسيقى** · `soft_tick @ 0.5s` |
| **Hook B** *(زاوية متاجر الأحذية والسيارات)* | أدوات مطابقة تفاعلية داخل المتجر | «بتبيع شوز أو قطع غيار سيارات؟<br>خلّي العميل يختار الصح قبل ما يطلب.» | `مقاس الشوز` / `وموديل العربية` *(تمييز «يختار الصح» بـ `#3EC8B7`)* | مسطرة مقاس تتحرك `R→L` تليها بطاقة «موديل السيارة» مع علامة `#45C28E` · `single_click @ 1.3s` |
| **Hook C** *(زاوية قائمة الحظر للـ RTO)* | إيقاف أوردرات العملاء المتكررين في الرفض | «نفس الرقم بيطلب ويرفض الاستلام؟<br>قائمة الحظر بتوقفه قبل ما تشحن.» | `قائمة الحظر` / `قبل ما تشحن` *(تمييز «قائمة الحظر» بـ `#FF8A68`)* | خط `2px #C92A2A` يغلق بطاقة طلب متكرر بحركة `R→L` · `single_click @ 1.4s` |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8-Segment Scene Sheet` · `A`–`H` · الإجمالي `58.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الواجهة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0` | «المرتجع بيجي من حاجتين:<br>مقاس غلط، أو عميل غير جاد.<br>الحل للاتنين جوه متجرك.» *(أو Hook B/C)* | `مقاس صح` / `وحظر للعميل المتكرر` | `HookCard` (`#081110` + أيقونتا Lucide `Ruler` `#3EC8B7` و`ShieldBan` `#FF8A68`) | انزلاق الشارتين `R→L` في `18f` (`ease-maxp`) · **صفر موسيقى** · **صفر لوجو** · `soft_tick @ 0.5s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «حماية الأوردر بتبدأ قبل ما يخرج.<br>شوف رحلة الأوردر الكاملة في MaxP.» | `حماية الأوردر` / `من أول خطوة` | بطاقة جسر `#0E1A19` بحد `#1C2E2C` + خط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0` | «رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) + مؤثرات `AST-01` الأصلية |
| **D — مكتشف مقاس الحذاء التفاعلي (`ShoeFitFinder`)** | `18.0` | `10.0` | «في متجر الأحذية، عندك قسم `ShoeFitFinder`.<br>العميل يدخل طول القدم أو مقاسه.<br>فيطلعله المقاس الأنسب قبل الشراء.<br>فيطلب وهو مطمّن.» | `مكتشف مقاس الحذاء` / `قبل ما يطلب` | قسم المتجر `ShoeFitFinder` (`raw_fit_finder_and_blocklist.mp4` جزء 1) — اختيار المقاس/طول القدم وإظهار التوصية الفورية | `Zoom` `1.00→1.15` على بطاقة `ShoeFitFinder` · `AST-04` يضغط على خيار المقاس · شريط قياس `2px #3EC8B7` يسحب `R→L` لنتيجة المقاس الموصى به · `single_click @ 22.0s`, `soft_tick @ 25.5s` |
| **E — مطابقة موديل السيارة (`CarModelMatcher`)** | `28.0` | `10.0` | «ولو متجرك قطع غيار أو إكسسوارات.<br>قسم `CarModelMatcher` جوه المتجر.<br>العميل يختار الماركة والموديل والسنة.<br>فتظهرله القطع المتوافقة بس.» | `مطابقة موديل السيارة` / `القطع المتوافقة بس` | قسم المتجر `CarModelMatcher` (`raw_fit_finder_and_blocklist.mp4` جزء 2) — اختيار الماركة ← الموديل ← السنة ← تصفية المنتجات المتوافقة | `RTL Whip` (`200ms`) + فلاش أبيض `2f` (`0.08`) · `AST-04` ينقر قوائم الماركة والموديل والسنة بمسار `R→L` · شارة `#0F8A5F` «متوافق» على المنتج · `swoosh_200ms @ 28.0s`, `single_click @ 34.0s` |
| **F — قائمة حظر العملاء المتكررين (`/settings/customer-blocks`)** | `38.0` | `10.0` | «وبالنسبة للعميل اللي بيرفض الاستلام باستمرار.<br>تفتح `/settings/customer-blocks` أو بطاقة العميل.<br>تضيفه لقائمة الحظر بالسبب.<br>فتمنع تكرار الأوردرات الوهمية.» | `قائمة حظر العملاء` / `للرفض المتكرر` | `/settings/customer-blocks` (`CustomerBlockSettings` + `CreateCustomerBlockRuleCard` + `CustomerBlockRulesTable` · `raw_fit_finder_and_blocklist.mp4` جزء 3) | `RTL Slide` (`200ms`) · `AST-04` ينقر إضافة قاعدة حظر مع سبب الرفض المتكرر ← يظهر الصف بشارة `#C92A2A` (`محظور`) بخط `R→L` · `single_click @ 42.5s`, `clean_coin @ 46.2s` |
| **G — الحد الصريح + الـ CTA** | `48.0` | `7.0` | «**الحد الصريح:** دقة المقاس والتوافق بتعتمد على جدول بياناتك في المنتجات.<br>وقائمة الحظر بتحتاج تفعيل تطبيقها وتحديثها.<br>ابدأ **حساب مجاني بدون بطاقة**.<br>واكتب **`مقاس`** في تعليق.» | `الحد الصريح` / `جهّز بيانات منتجاتك` *(ثم)* `اكتب كلمة:` **`مقاس`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» بحد أيمن `#E2603F` + شارة **`مقاس`** (`#FF8A68`) | شريط `2px #3EC8B7` يرسم `R→L` · `2f 8% white flash` قبل `AST-02` · `soft_tick @ 48.6s`, `swoosh_200ms @ 54.8s` |
| **H — `AST-02` كارت النهاية** | `55.0` | `3.0` | «اكتب **`مقاس`** والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`مقاس`** + `maxp.online` | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`#013735` · `maxp-logo-petrol-dark.svg` · `maxp.online` بـ `#3EC8B7`) | ظهور اللوجو (`0.0–0.2s`) ← CTA وتمييز **`مقاس`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 55.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_fit_finder_and_blocklist.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي · بيانات ديمو وهمية بالكامل).
- **ضوابط الخصوصية (`PII Blur` الإلزامي):**
  - في شاشة `/settings/customer-blocks` **يُمنع منعاً باتاً إظهار أي اسم أو رقم هاتف أو بريد إلكتروني لعميل حقيقي** — أنشئ سجل ديمو وهمي بالكامل (مثل `01000000000` / «عميل تجريبي للحظر») مع تطبيق `12px Gaussian Blur` على خانة الرقم والبريد في الجدول.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | صفحة المتجر — قسم `ShoeFitFinder` | فتح قسم مكتشف المقاس التفاعلي، إدخال طول القدم أو المقاس المعتاد، وإظهار نتيجة المقاس المقترح بوضوح. | `10s` |
| **2** | صفحة المتجر — قسم `CarModelMatcher` | اختيار ماركة السيارة ← الموديل ← سنة الصنع ← الضغط على بحث وإظهار القطع المتوافقة فقط مع الموديل المختار. | `10s` |
| **3** | `/settings/customer-blocks` (`CustomerBlockSettings`) | فتح صفحة حظر العملاء، تعبئة بطاقة إضافة قاعدة حظر جديدة (`CreateCustomerBlockRuleCard`) لبيانات ديمو وهمية مع سبب «رفض استلام متكرر»، وإظهار السجل في `CustomerBlockRulesTable`. | `10s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F017_D_ShoeFitFinder_Interactive_RTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 and 16:9 presets)
DURATION: 10.0s (data-start="18.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_fit_finder_and_blocklist.mp4 [00:00.0 - 00:10.0]
TOKENS: import assets/tokens.css
PALETTE: Storefront Day UI (#F4F6F5 / #FFFFFF / #013735 Deep Petrol / #3EC8B7 / #E2603F Persimmon) inside #081110 Night framing
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.15 onto the interactive ShoeFitFinder storefront widget
SUBJECT: Shopper using ShoeFitFinder to get an accurate shoe size recommendation before ordering
MOTION:
  - AST-04 24px #E2603F ring cursor selects foot length input; a clean 2px #3EC8B7 gauge hairline sweeps strictly R->L to highlight the matched size pill.
  - Recommended size badge settles cleanly with 1px #0F8A5F border.
CAPTION_OVERLAY (AST-06 inside safe zones): "مكتشف مقاس الحذاء" / "قبل ما يطلب"
CONSTRAINTS: Zero invented return-reduction percentages; zero OS cursor; zero faces; zero legacy purple/gold hues; zero glitch effects.
```

```text
SHOT: F017_E_CarModelMatcher_Filter_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="28.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_fit_finder_and_blocklist.mp4 [00:10.0 - 00:20.0]
TOKENS: import assets/tokens.css
PALETTE: Storefront Day UI #FFFFFF + #013735 + #3EC8B7 + #0F8A5F + #E2603F
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp RTL whip slide (200ms) + 2f 8% white flash into CarModelMatcher; horizontal R->L glide across Make -> Model -> Year selectors to matched parts grid
SUBJECT: Interactive CarModelMatcher section filtering compatible auto parts by vehicle make, model, and year
MOTION:
  - AST-04 clicks Make, Model, and Year sequentially in strict R->L order; matched product cards highlight with a 2px #0F8A5F hairline sweeping R->L.
CAPTION_OVERLAY (AST-06): "مطابقة موديل السيارة" / "القطع المتوافقة بس"
CONSTRAINTS: Zero OS arrow cursor; zero invented percentages; zero logo; strict IBM Plex Sans Arabic typography.
```

```text
SHOT: F017_F_CustomerBlocks_RuleAdd_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="38.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_fit_finder_and_blocklist.mp4 [00:20.0 - 00:30.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5 + #013735 Deep Petrol + #C92A2A Signal Red (blocked status) + #E2603F Persimmon
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean RTL slide (200ms) into /settings/customer-blocks; subtle punch 1.00 -> 1.12 onto CreateCustomerBlockRuleCard and the newly added row in CustomerBlockRulesTable
SUBJECT: Adding a repeat RTO demo phone entry to the customer blocklist with reason tag
MOTION:
  - AST-04 clicks save rule -> new table row slides in R->L with a crisp #C92A2A blocked status pill and Lucide ShieldBan icon.
CAPTION_OVERLAY (AST-06): "قائمة حظر العملاء" / "للرفض المتكرر"
CONSTRAINTS: Mandatory 12px Gaussian PII blur on all phone/email/name columns; zero real customer data; zero prices; zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `قلّل أخطاء المقاسات وموديلات السيارات واحظر العملاء المتكررين في الرفض | MaxP`

- **كابشن النشر (4 أسطر جاهزة):**
  ```text
  الطلب اللي بيرجع عشان المقاس طلع غلط، أو القطعة مش راكبة، أو عميل بيرفض الاستلام كل مرة بيكلفك شحن ووقت.
  في MaxP عندك أقسام تفاعلية جاهزة في متجرك: ShoeFitFinder لمقاسات الأحذية وCarModelMatcher لمطابقة موديل السيارة.
  ومعاهم صفحة حظر العملاء (/settings/customer-blocks) لتقييد الأرقام المتكررة في الرفض (الدقة تعتمد على بيانات منتجاتك وتفعيل التطبيق).
  اكتب كلمة «مقاس» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `مقاس`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تجرب مكتشف مقاسات الأحذية ومطابقة موديلات السيارات وقائمة حظر العملاء على متجرك (ضمن 144 تطبيق منهم 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_017_fit-finder-and-blocklist
  قولي نشاط متجرك إيه (أحذية، سيارات، ولا قطاع تاني) وهنقولك أنسب الأدوات تبدأ بيها.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #مقاسات_أحذية #قطع_غيار_سيارات #حظر_العملاء #مرتجعات_الشحن #التجارة_الإلكترونية #مصر`

- **فكرة الصورة المصغرة (`Thumbnail Concept`):**
  خلفية `Night Canvas` (`#081110`) بدون وجوه. يميناً بطاقتان فوق بعض بحد `#3EC8B7` (`مقاس الحذاء` + `موديل السيارة`) ← يساراً بطاقة درع `#C92A2A` / `#FF8A68` (`قائمة الحظر`). عنوان عريض (`IBM Plex Sans Arabic Bold`): **`المقاس الصح`** بالأبيض + **`وحظر الرفض المتكرر`** بلون `#FF8A68`.

---

## 7. أمر التنفيذ الجاهز للنسخ (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Build and render MaxP Season 2 feature video `S1_F1_017_fit-finder-and-blocklist` (`58.0s` / `3480 frames @ 60fps`) strictly from `scenarios/features/S1_F1_017_fit-finder-and-blocklist.md`, importing `assets/tokens.css` and shared assets `AST-01` through `AST-07`.

Mandatory Execution Spec:
1. Composition & Direction: `<html lang="ar" dir="rtl">`. Fonts: `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs. Every gauge, filter highlight, slide, and rule badge MUST animate strictly Right-to-Left (`R->L`).
2. Palette Lock (Petrol & Persimmon ONLY): `#081110`, `#0E1A19`, `#1C2E2C`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero banned legacy purple/gold colors, zero glitch effects, zero spin/bounce, zero OS cursor, zero faces.
3. Exact 8-Segment Timeline (`58.0s`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): Render 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). Strictly ZERO music and ZERO logo.
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card into full lifecycle + enter `-18dB` music at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01_TourMontage_12s`** verbatim (`6` stations x `2.0s`, zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="10.0"`): Implement `F017_D_ShoeFitFinder_Interactive_RTL` using `assets/raw-screens/raw_fit_finder_and_blocklist.mp4` (`00:00–00:10`) showing storefront `ShoeFitFinder`.
   - Segment E (`data-start="28.0" data-duration="10.0"`): Implement `F017_E_CarModelMatcher_Filter_RTL` (`00:10–00:20`) showing storefront `CarModelMatcher`.
   - Segment F (`data-start="38.0" data-duration="10.0"`): Implement `F017_F_CustomerBlocks_RuleAdd_RTL` (`00:20–00:30`) showing `/settings/customer-blocks` adding a demo block rule with mandatory PII blur.
   - Segment G (`data-start="48.0" data-duration="7.0"`): Explicit Limit (`الحد الصريح`) Night Surface card (`#0E1A19`) clarifying accuracy depends on product size/vehicle data and blocklist requires app activation/maintenance, plus "حساب مجاني بدون بطاقة" and keyword pill `مقاس` (`#FF8A68`).
   - Segment H (`data-start="55.0" data-duration="3.0"`): Embed shared **`AST-02_EndCard_3s`** (`#013735` bg, `assets/logos/maxp-logo-petrol-dark.svg`, CTA keyword `مقاس` in `#FF8A68`, URL `maxp.online` in `#3EC8B7`).
4. Truth & Privacy Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration URL strictly `/auth/register`. Strictly apply 12px blur to all phone/email/name fields in `/settings/customer-blocks`. Keep all `AST-06` captions inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`). Render labeled RTL placeholders if raw clip is absent.
5. QA & Render: Run `npx hyperframes check` and confirm zero errors and exact `58.0s` duration, then export `out/S1_F1_017_fit-finder-and-blocklist_v1.mp4` (`9:16` + Hook B/C variants), `out/S1_F1_017_fit-finder-and-blocklist_1x1_v1.mp4`, and `out/S1_F1_017_fit-finder-and-blocklist_16x9_v1.mp4`.
```
