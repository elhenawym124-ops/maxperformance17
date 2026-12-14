# `S1_F1_005` — مركز التأكيد والتأكيد الجماعي وفحص الجودة (`Orders Workspace + Bulk Confirm + Preparation QC`)

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة |
|---|---|
| **كود الملف (`File Code`)** | `S1_F1_005_orders-workspace` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — تجار الأونلاين وفِرق تأكيد وتجهيز الأوردرات (COD ومتاجر الملابس والأحذية والمنتجات المتعددة المقاسات) |
| **المدة الإجمالية (`Duration`)** | `60.0s` (`3600 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s`) · `AST-02` (`57.0–60.0s`) · `AST-03..AST-07` من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/tour_03_orders_workspace.mp4` · `assets/raw-screens/raw_confirmations_bulk.mp4` · `assets/raw-screens/raw_preparation_qc.mp4` (+ ملفات `AST-01`: `tour_01..tour_06`) |
| **مسارات الواجهة الحقيقية (`Verified Routes`)** | `/orders/workspace` (`مركز التأكيد والمتابعة`) ← `/orders/confirmations` (`تأكيد جماعي`) ← `/orders/preparation` (`Checklist فحص الجودة`) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`أوردر`** |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_005` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`HookCard` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` نقية · خط `IBM Plex Sans Arabic Bold 60px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر نسب مئوية مخترعة** · **صفر وجوه بشرية**.

| النسخة | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|
| **Hook A (الأساسي — المرتجع والغلطات)** | «الأوردر بيطلع بمقاس غلط أو من غير تأكيد؟» | `أوردر بمقاس غلط؟` / `أو بدون تأكيد؟` | 4 خانات `Checklist` تتحول من أحمر تنبيه `#C92A2A` إلى صح أخضر `#45C28E` بمسحة `R→L` · `soft_tick @ 0.7s` |
| **Hook B (المباشر — السرعة في التأكيد الجماعي)** | «تأكد لحد 100 طلب بضغطة واحدة وبفحص جودة إلزامي.» | `تأكيد` **`100`** `طلب` / `+ فحص جودة إلزامي` | `AST-03` يصعد للرقم `100` في `16f` مع شريط `#E2603F` يمتد `R→L` · `single_click @ 1.3s` |
| **Hook C (الألم — ضياع سجل المكالمات)** | «موظف التأكيد كلم العميل ولا لأ؟ مفيش سجل واضح؟» | `اتصل بالعميل ولا لأ؟` / `كله مسجّل هنا` | شارة `لم يرد` ← `تم الرد` ← `تأكيد الطلب` تتحرك `R→L` · بدون موسيقى |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8` مقاطع `A`–`H` · الإجمالي `60.0s`)

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الشاشة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك** | `0.0` | `3.0` | «الأوردر بيطلع بمقاس غلط أو من غير تأكيد؟» *(أو Hook B/C)* | `أوردر بمقاس غلط؟` / `أو بدون تأكيد؟` | `HookCard` (Night `#081110` + 4 علامات فحص جودة `#45C28E` + خط `#E2603F`) | مسح `R→L` (`16f ease-maxp`) · **صفر موسيقى** · `soft_tick @ 0.7s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «التأكيد والتجهيز قلب التشغيل في MaxP. شوف الرحلة كلها.» | `التأكيد والتجهيز` / `قلب التشغيل في MaxP` | بطاقة تمهيد `#0E1A19` بخط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى الهادئة `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — المونتاج الثابت (`AST-01`)** | `6.0` | `12.0` | «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) · مؤثرات `AST-01` الأصلية |
| **D — مركز التأكيد والمتابعة (`/orders/workspace`)** | `18.0` | `10.0` | «افتح `مركز التأكيد والمتابعة` تبويب `قيد الانتظار`. تواصل `واتساب` أو `اتصال هاتفي`. وسجّل `لم يرد` أو `تم الرد` في `سجل المكالمات والمحاولات السابقة`. ثم `تأكيد الطلب`، ولو `إلغاء الطلب` لازم `سبب الإلغاء`.» | `مركز التأكيد والمتابعة` / `كل محاولة مسجّلة` | `tour_03_orders_workspace.mp4` (`/orders/workspace` — تبويب `قيد الانتظار` · أزرار `واتساب` · `اتصال هاتفي` · `لم يرد`/`تم الرد` · قسم `سجل المكالمات والمحاولات السابقة` · `تأكيد الطلب` · `إلغاء الطلب` ← حقل `سبب الإلغاء` الإلزامي) | `Zoom` `1.00→1.12` على أزرار المحاولة ثم سجل المكالمات · `AST-04` ينقر `تم الرد` ثم `تأكيد الطلب` (`#0F8A5F` يمسح `R→L`) + لقطة سريعة لنافذة `سبب الإلغاء` · `single_click @ 22.0s` · `soft_tick @ 25.5s` |
| **E — التأكيد الجماعي (`/orders/confirmations`)** | `28.0` | `10.0` | «عندك ضغط أوردرات؟ افتح شاشة التأكيدات. اضغط `تحديد الكل` وبعدها `تأكيد جماعي`. تقدر تأكد لحد 100 طلب في دفعة واحدة.» | `تأكيد جماعي` / `حتى` **`100`** `طلب` | `raw_confirmations_bulk.mp4` (`/orders/confirmations` — زر `تحديد الكل` + زر `تأكيد جماعي` + `AST-03` للرقم `100`) | `RTL Slide` (`200ms`) · `AST-04` ينقر `تحديد الكل` ثم `تأكيد جماعي` · `AST-03` يصعد إلى **`100`** (`16f`) مع خط `#0F8A5F` يمتد `R→L` · `single_click @ 31.5s` · `clean_coin @ 36.0s` |
| **F — التجهيز و`Checklist فحص الجودة` (`/orders/preparation`)** | `38.0` | `11.0` | «بعد التأكيد ندخل التجهيز. اضغط `التفاصيل` وعلّم `Checklist فحص الجودة`: `مراجعة الكمية`، `مراجعة المقاس / اللون`، `سلامة التغليف`، `الورقة الداخلية`. يظهر `الفحص مكتمل`. اضغط `اعتماد وتغليف` ثم `تسليم للشحن`.» | `Checklist فحص الجودة` / `قبل التسليم للشحن` | `raw_preparation_qc.mp4` (`/orders/preparation` — زر `التفاصيل` ← بنود `Checklist فحص الجودة` الـ 4: `مراجعة الكمية` · `مراجعة المقاس / اللون` · `سلامة التغليف` · `الورقة الداخلية` ← شارة `الفحص مكتمل` ← `اعتماد وتغليف` ← `تسليم للشحن`) | `RTL Slide` (`200ms`) · `AST-04` يعلم الـ 4 بنود بالتتابع (كل بند بـ `soft_tick` وخط `#0F8A5F` `R→L`) ← `الفحص مكتمل` ← `اعتماد وتغليف` ← `تسليم للشحن` · `single_click @ 46.5s` |
| **G — الحد الصريح + الـ CTA** | `49.0` | `8.0` | «**الحد الصريح:** التأكيد الجماعي بحد أقصى 100 طلب للدفعة، والإلغاء يشترط `سبب الإلغاء`، والتغليف يشترط استكمال الـ 4 بنود. افتح **حساب مجاني بدون بطاقة** واكتب **`أوردر`**.» | `الحد الصريح` / `اكتب` **`أوردر`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» (`#3EC8B7`) + شارة الكلمة المفتاحية **`أوردر`** (`#FF8A68`) | شريط تنبيه `2px` `#3EC8B7` يمتد `R→L` · شارة **`أوردر`** تثبت `112%→100%` · `2f 8% white flash` نحو `AST-02` · `soft_tick @ 49.4s` · `swoosh_200ms @ 56.8s` |
| **H — كارت النهاية (`AST-02`)** | `57.0` | `3.0` | «اكتب **`أوردر`** وهنبعتلك الرابط فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`أوردر`** | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`palette: petrol #013735` · لوجو `maxp-logo-petrol-dark.svg` · `maxp.online`) | ظهور اللوجو `0.0–0.2s` ← CTA `0.25–0.5s` ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 57.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

> **إعدادات التسجيل:** `1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · أوردرات ديمو بأسماء وعناوين وهمية 100% · إخفاء مؤشر النظام الحقيقي.

1. **الملف `assets/raw-screens/tour_03_orders_workspace.mp4` (`20–25s`) — المسار `/orders/workspace`:**
   - إظهار عنوان **`مركز التأكيد والمتابعة`** وتبويب **`قيد الانتظار`**.
   - فتح طلب ديمو وإظهار أزرار **`واتساب`** و**`اتصال هاتفي`** و**`لم يرد`** / **`تم الرد`** وقسم **`سجل المكالمات والمحاولات السابقة`**.
   - الضغط على **`تم الرد`** ثم **`تأكيد الطلب`** لتتغير حالة الطلب فورياً.
   - في طلب ديمو ثانٍ، الضغط على **`إلغاء الطلب`** لإظهار نافذة حقل **`سبب الإلغاء`** الإلزامي (دون إتمام إلغاء عشوائي أو بإلغاء طلب تجريبي واحد بعد كتابة السبب).
   - **تمويه الخصوصية (`PII Blur`):** تمويه أرقام الهواتف وعناوين التوصيل إن لم تكن بيانات اختبار واضحة.
2. **الملف `assets/raw-screens/raw_confirmations_bulk.mp4` (`12–15s`) — المسار `/orders/confirmations`:**
   - إظهار قائمة الطلبات المنتظرة، ثم الضغط على **`تحديد الكل`** ثم الضغط على **`تأكيد جماعي`** وتصوير تحول حالات الدفعة فوراً.
   - **تمويه الخصوصية (`PII Blur`):** إخفاء أي أرقام هواتف في عمود العميل.
3. **الملف `assets/raw-screens/raw_preparation_qc.mp4` (`20–25s`) — المسار `/orders/preparation`:**
   - الضغط على زر **`التفاصيل`** لأحد الطلبات المؤكدة ليفتح **`Checklist فحص الجودة`**.
   - تعليم البنود الـ 4 بوضوح واحد تلو الآخر: **`مراجعة الكمية`** ← **`مراجعة المقاس / اللون`** ← **`سلامة التغليف`** ← **`الورقة الداخلية`**.
   - إظهار تحول الشارة إلى **`الفحص مكتمل`**، ثم الضغط على **`اعتماد وتغليف`**، ثم الضغط على **`تسليم للشحن`**.
   - **تمويه الخصوصية (`PII Blur`):** التأكد أن بيانات المستلم على البوليصة/التفاصيل وهمية 100%.

---

## 5. برومبتات حركة HyperFrames بالإنجليزية (`SHOT:` Motion Prompts)

```text
SHOT: F005_OrdersWorkspace_CallLog_And_Confirm
DURATION: 10.0s (600 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/tour_03_orders_workspace.mp4
PALETTE: Day UI #F4F6F5 framed in Night #081110 · Petrol #013735 / #3EC8B7 · Persimmon #E2603F · Mint #0F8A5F · Signal Red #C92A2A
CAMERA: Ease-maxp zoom 1.00 -> 1.12 onto "/orders/workspace" ("مركز التأكيد والمتابعة" / "قيد الانتظار") action bar and "سجل المكالمات والمحاولات السابقة"
MOTION:
  - 0.0-4.2s: AST-04 24px #E2603F cursor highlights "واتساب", "اتصال هاتفي", then clicks "تم الرد"; call attempt logs inside "سجل المكالمات والمحاولات السابقة" with 2px #3EC8B7 R->L highlight.
  - 4.3-7.4s: Cursor clicks "تأكيد الطلب"; status badge fills #013735 -> #0F8A5F checkmark draws in 6f.
  - 7.5-10.0s: Brief 2.5s cut shows "إلغاء الطلب" opening the mandatory "سبب الإلغاء" field (1px #C92A2A hairline).
TEXT_OVERLAY: AST-06 pill -> "مركز التأكيد والمتابعة" / "كل محاولة مسجّلة"
CONSTRAINTS: Strict Arabic RTL (R->L), zero OS cursor, zero faces, zero banned purple/gold hues.
```

```text
SHOT: F005_BulkConfirm_UpTo100
DURATION: 10.0s (600 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/raw_confirmations_bulk.mp4
PALETTE: Petrol #013735 · Persimmon #E2603F · Mint #0F8A5F · Paper #F4F6F5
CAMERA: RTL Slide/Whip (200ms) into "/orders/confirmations", tight crop 1.10 on "تحديد الكل" and "تأكيد جماعي" bar
MOTION:
  - 0.0-4.0s: AST-04 clicks "تحديد الكل"; row checkboxes tick sequentially cleanly; cursor glides R->L to "تأكيد جماعي" and clicks.
  - 4.1-10.0s: AST-03 .maxp-number-pill rolls up to "100" in 16f (IBM Plex Mono tabular-nums, max scale 120% -> 100%); 2px #0F8A5F progress bar sweeps strictly R->L across confirmed rows.
TEXT_OVERLAY: AST-06 pill -> "تأكيد جماعي" / "حتى 100 طلب" ("100" styled with .hl-num #45C28E)
CONSTRAINTS: Only whitelisted number "100", strict R->L motion, zero glitch or cartoon bounce.
```

```text
SHOT: F005_Preparation_QC_Checklist_To_Shipping
DURATION: 11.0s (660 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/raw_preparation_qc.mp4
PALETTE: Petrol #013735 / #3EC8B7 · Persimmon #E2603F · Signal Mint #0F8A5F · Paper #F4F6F5
CAMERA: RTL Slide/Whip (200ms) into "/orders/preparation" -> focus tightly on "التفاصيل" drawer & "Checklist فحص الجودة"
MOTION:
  - 0.0-6.5s: AST-04 clicks "التفاصيل", then checks all 4 items in sequence ("مراجعة الكمية", "مراجعة المقاس / اللون", "سلامة التغليف", "الورقة الداخلية"); each tick triggers a crisp 2px #0F8A5F R->L hairline accent.
  - 6.6-11.0s: "الفحص مكتمل" pill locks in (#0F8A5F); cursor clicks "اعتماد وتغليف", then "تسليم للشحن" with 2px #E2603F bar sweeping R->L.
TEXT_OVERLAY: AST-06 pill -> "Checklist فحص الجودة" / "قبل التسليم للشحن"
CONSTRAINTS: Strict RTL (R->L), exact verified Arabic checklist labels, zero OS cursor, zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **العنوان العربي SEO:** `إدارة وتأكيد الأوردرات وفحص الجودة في MaxP | من مركز التأكيد حتى التسليم للشحن`
- **كابشن النشر (4 أسطر):**
  ```text
  أوردرات بتتأخر في التأكيد أو بتخرج للعميل بمقاس غلط ومن غير فحص جودة؟
  في MaxP عندك مركز التأكيد والمتابعة بسجل مكالمات كامل، وتأكيد جماعي حتى 100 طلب، وChecklist فحص جودة من 4 بنود قبل التسليم للشحن.
  بصراحة: التأكيد الجماعي بحد أقصى 100 طلب للدفعة، والإلغاء يشترط سبب الإلغاء، والاعتماد والتغليف يشترط استكمال بنود فحص الجودة.
  ابدأ حساب مجاني بدون بطاقة دلوقتي — اكتب «أوردر» في تعليق وهنبعتلك الرابط فوراً.
  ```
- **الرد التلقائي على الخاص (`DM Auto-Reply` لكلمة `أوردر`):**
  ```text
  أهلاً بك! ده رابط فتح حسابك المجاني بدون بطاقة على MaxP لتشغيل مركز التأكيد والتأكيد الجماعي وفحص جودة التجهيز:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_005
  جرب تدخل أول أوردر وتتابعه من «مركز التأكيد والمتابعة» لحد «تسليم للشحن».
  ```
- **الهاشتاجات (`Hashtags`):** `#MaxP` `#تأكيد_الأوردرات` `#فحص_الجودة` `#تجهيز_الطلبات` `#تقليل_المرتجعات` `#التجارة_الإلكترونية` `#إدارة_المتاجر`
- **فكرة الصورة المصغرة (`Thumbnail Concept`):** خلفية `Night Canvas` `#081110` · في اليمين بطاقة حقيقية مقتطعة من `Checklist فحص الجودة` بـ 4 علامات صح `#45C28E` وشارة `الفحص مكتمل` · في اليسار نص عريض `IBM Plex Sans Arabic Bold`: **`تأكيد`** **`100`** **`طلب`** (`#45C28E` للرقم `100`) / **`+ فحص جودة إلزامي`** (`#FF8A68`) · صفر وجوه بشرية وصفر نسب مئوية.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Build and render video `S1_F1_005_orders-workspace` (Duration: `60.0s` / `3600 frames @ 60fps`) in `9:16` (`1080x1920` primary), `1:1` (`1080x1080`), and `16:9` (`1920x1080`) using shared assets `AST-01..AST-07` and `assets/tokens.css`.

Read `scenarios/features/S1_F1_005_orders-workspace.md` and `02-BRAND-TOKENS-AND-SHARED-ASSETS.md`, then assemble the composition exactly as follows:

1. Composition Structure (`<html lang="ar" dir="rtl">`, importing `assets/tokens.css`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): 3 A/B HookCard variants (`Hook A/B/C`) on `#081110` Night Canvas, ZERO music, ZERO logo, ZERO invented percentages. Default master: Hook A ("أوردر بمقاس غلط؟ / أو بدون تأكيد؟").
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card ("التأكيد والتجهيز / قلب التشغيل في MaxP") with `RTL Slide` (`200ms`) and background music `-18dB` starting at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed `AST-01_TourMontage_12s` verbatim (zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="10.0"`): Play `assets/raw-screens/tour_03_orders_workspace.mp4` (`/orders/workspace` — `مركز التأكيد والمتابعة`, tab `قيد الانتظار`) showing `واتساب`, `اتصال هاتفي`, `لم يرد`/`تم الرد`, `سجل المكالمات والمحاولات السابقة`, `تأكيد الطلب`, and brief shot of `إلغاء الطلب` requiring mandatory `سبب الإلغاء`.
   - Segment E (`data-start="28.0" data-duration="10.0"`): `RTL Slide` (`200ms`) into `assets/raw-screens/raw_confirmations_bulk.mp4` (`/orders/confirmations`) showing `تحديد الكل` + `تأكيد جماعي` with `AST-03` pill rolling up to `100` (`حتى 100 طلب`).
   - Segment F (`data-start="38.0" data-duration="11.0"`): `RTL Slide` (`200ms`) into `assets/raw-screens/raw_preparation_qc.mp4` (`/orders/preparation`) showing `التفاصيل` -> `Checklist فحص الجودة` checking all 4 items (`مراجعة الكمية`, `مراجعة المقاس / اللون`, `سلامة التغليف`, `الورقة الداخلية`) -> `الفحص مكتمل` -> `اعتماد وتغليف` -> `تسليم للشحن`.
   - Segment G (`data-start="49.0" data-duration="8.0"`): Night Surface (`#0E1A19`) Truth Limit card ("الحد الصريح": bulk confirm capped at `100` orders per batch; cancellation requires `سبب الإلغاء`; packing requires all 4 QC items completed) + keyword pill `أوردر` (`#FF8A68`) + `2f 8% white flash`.
   - Segment H (`data-start="57.0" data-duration="3.0"`): Embed `AST-02_EndCard_3s` (`palette: #013735`, logo `assets/logos/maxp-logo-petrol-dark.svg`, CTA "حساب مجاني بدون بطاقة — اكتب أوردر", URL `maxp.online` in `IBM Plex Mono`).

2. Hard Guardrails:
   - Palette strictly Petrol (`#013735` / `#3EC8B7`) & Persimmon (`#E2603F` / `#FF8A68`), Day `#F4F6F5`, Night `#081110`. Zero purple/gold banned colors, zero invented percentages, zero glitch/spin/bounce, zero OS cursor, zero faces.
   - Every progress bar, checklist accent, and slide animates strictly Right-to-Left (`R->L`).
   - Arabic copy in `IBM Plex Sans Arabic` (`letter-spacing: normal !important`); numbers (`100`, `4`) & `maxp.online` in `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`).
   - All `9:16` overlays stay inside safe zones (Top `180px`, Bottom `360px`, Right `120px`, Left `60px`).
   - Render clean labeled RTL placeholder frames if raw `.mp4` clips are not yet placed in `assets/raw-screens/`.

3. Verification & Output:
   - Run `npx hyperframes check` and confirm zero errors and exact `60.0s` duration.
   - Export `S1_F1_005_orders-workspace_v1.mp4` (`9:16`), `S1_F1_005_orders-workspace_1x1_v1.mp4`, `S1_F1_005_orders-workspace_16x9_v1.mp4`, plus Hook B and Hook C 9:16 variants.
```
