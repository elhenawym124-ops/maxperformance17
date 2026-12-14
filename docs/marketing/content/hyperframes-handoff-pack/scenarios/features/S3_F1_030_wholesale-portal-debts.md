# `S3_F1_030` — بوابة تجار الجملة B2B + قوائم الأسعار + أعمار الديون وتذكيرات واتساب التلقائية

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S3_F1_030_wholesale-portal-debts` |
| **ملف الرندر النهائي** | `S3_F1_030_wholesale-portal-debts_v1.mp4` |
| **الموسم (Season)** | الموسم الثالث (`Season 3`) |
| **الشريحة المستهدفة (Segment)** | `S3` — تجار الجملة، المصانع، والموزعين المعتمدين لعملاء B2B |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_wholesale_portal_debts.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/wholesale/price-lists` (قوائم أسعار الشرائح) + `/wholesale-portal` (بوابة الطلب الذاتي للتجار) + `/wholesale/debts` (أعمار الديون وتذكيرات واتساب للاستحقاق) |
| **الأرقام المعتمدة المستخدمة** | `4` (شرائح أعمار الديون: `1-30` / `31-60` / `61-90` / `+90` يوم) · `12` (ثانية المونتاج) |
| **الكلمة المفتاحية (Keyword CTA)** | **`ديون`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_030` |
| **تحذير خصوصية ومصداقية (PII & TRUTH GUARD)** | **كل أسماء التجار وأرقام الهواتف وأرصدة المديونيات في التسجيل وهمية بالكامل مع Blur إجباري (`12px`) على أي أرقام واتساب أو كشوف حساب. ممنوع ادعاء تحصيل بنكي تلقائي من حساب التاجر.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط تقدم `R→L` بلون Persimmon (`#FF8A68`). **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + نقرة `single_click` واحدة فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(الألم المباشر — توصية أولى)* | **مين عليه فلوس؟**<br>**ومين متأخر كام يوم؟** | شغال جملة وبتدوّر في الكشاكيل؟<br>اعرف كل تاجر عليه كام.<br>وابعت تذكير واتساب أوتوماتيك. | 4 أشرطة أعمار ديون (`#45C28E` ← `#3EC8B7` ← `#FF8A68` ← `#C92A2A`) تمتد `R→L` فوق `#0E1A19`. |
| **Hook B** *(زاوية بوابة التاجر الذاتية)* | **التاجر يطلب بنفسه**<br>**بسعر شريحته الصح** | زهقت تبعت أسعار الجملة واتساب؟<br>ادّي كل تاجر بوابته.<br>يشوف سعره ويطلب بنفسه. | بطاقة قائمة أسعار تنزلق `R→L` وتتحول لزر «طلب جديد» بلون `#FF8A68` مع أيقونة Lucide `Store`. |
| **Hook C** *(زاوية وقف المتأخرات)* | **كشف حساب فوري**<br>**وتذكير استحقاق واتساب** | المديونيات المتأخرة بتأكّل سيولتك؟<br>رتّبها في أربع شرائح.<br>والنظام يفكّر التاجر في ميعاده. | مؤشر `AST-04` ينقر أيقونة Lucide `BellRing` فتخرج رسالة تذكير واتساب Mint (`#45C28E`) بانزلاق `R→L`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط ومسح وحركة `RTL (R→L)` حصراً · ألوان Petrol & Persimmon فقط · صفر لوجو قبل `AST-02` · صفر بيانات تجار حقيقية.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | شغال جملة وبتدوّر في الكشاكيل؟<br>اعرف كل تاجر عليه كام.<br>وابعت تذكير واتساب أوتوماتيك. | **مين عليه فلوس؟**<br>**ومين متأخر؟** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `Wallet` بلون `#3EC8B7` | دخول البطاقة `R→L` (`220ms` `--ease-maxp`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.4s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | الجملة مربوطة بنفس النظام.<br>من أول الأوردر لحد الخزنة.<br>شوف الرحلة الأول. | **الجملة مربوطة**<br>**بنفس الخزنة** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار أفقي `R→L` يقود لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (قوائم أسعار الشرائح)** | `18.0` | `11.0s` | أول خطوة قوائم الأسعار.<br>بتعمل قائمة لكل شريحة.<br>تاجر كبار، موزع، أو نص جملة.<br>بحد أدنى للكمية وحد ائتمان.<br>كل عميل يشوف سعره بس. | **قائمة سعر**<br>**لكل شريحة تجار** | `/wholesale/price-lists` (`raw_wholesale_portal_debts.mp4` جزء 1) · جدول قوائم الأسعار + شرائح الكميات وحد الائتمان لكل فئة تاجر | زووم ناعم `1.00 → 1.12` على قائمة الأسعار (`240ms`) · `AST-04` يضغط على شريحة «موزع معتمد» فتفتح تفاصيل الأسعار بانزلاق `R→L` · شريط `#013735` يمتد `R→L` · `single_click` @ `21.2s` + `soft_tick` @ `26.0s` |
| **E — عمق الميزة 2 (بوابة الطلب الذاتي للتاجر B2B)** | `29.0` | `11.0s` | التاجر بيدخل على بوابته.<br>يلاقي أسعاره جاهزة قدامه.<br>يختار الكميات ويأكد الطلب.<br>ويتابع كشف حسابه وفواتيره.<br>من غير ما يرنلك كل شوية. | **بوابة التاجر**<br>**طلب وكشف حساب** | `/wholesale-portal` (`raw_wholesale_portal_debts.mp4` جزء 2) · تبويب الأسعار المخصصة ← إنشاء طلب جديد ← عرض كشف الحساب والرصيد | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · `AST-04` ينقر «إرسال الطلب» فتتأكد الشارة بـ `#0F8A5F` · هايلايت `#3EC8B7` يمسح بطاقة كشف الحساب `R→L` · `swoosh_200ms` @ `29.0s` + `single_click` @ `34.6s` |
| **F — عمق الميزة 3 (أعمار الديون وتذكيرات واتساب)** | `40.0` | `10.0s` | وفي شاشة أعمار الديون.<br>المديونيات متقسمة أربع شرائح.<br>من يوم لحد فوق تسعين.<br>وتذكير واتساب بيتبعت أوتوماتيك.<br>قبل ومع ميعاد الاستحقاق. | **أعمار الديون**<br>**وتذكير واتساب آلي** | `/wholesale/debts` (`raw_wholesale_portal_debts.mp4` جزء 3) · بطاقات الـ `4` Aging Buckets (`1-30` · `31-60` · `61-90` · `+90`) + جدول التجار المتأخرين + معاينة تذكير واتساب | انتقال `RTL Slide` (`200ms`) · أربعة أشرطة شرائح الديون تمتد `R→L` بالتتابع · `AST-04` يفعل تذكير الاستحقاق فتنسحب بطاقة تذكير واتساب Mint (`#45C28E`) `R→L` · `single_click` @ `43.2s` + `clean_coin` @ `47.8s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا مهم.**<br>النظام بينظم الكشف ويبعت التذكير.<br>بس التحصيل الفعلي بإيدك وبموافقة التاجر.<br>مفيش سحب تلقائي من حسابه.<br>ابدأ بحساب مجاني بدون بطاقة. | **تنظيم وتذكير آلي**<br>**والتحصيل بإيدك**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` مع أيقونة `ShieldCheck` (`#45C28E`) وكبسولة `AST-03` للرقم `4` (شرائح أعمار الديون) | قطع نظيف (`Clean Cut`) · عدّاد `AST-03` يستقر عند `4` (`14f`) · ظهور سطور الحد الصريح `R→L` (`180ms`) · `soft_tick` @ `53.8s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة ديون.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «ديون»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`ديون`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط فاصل `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_wholesale_portal_debts.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS · بيانات تجار وأرصدة وهمية بالكامل).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/wholesale/price-lists` | عرض قوائم الأسعار المصنفة حسب شرائح التجار (مثلاً «موزعون القاهرة»، «جملة محافظات»)، فتح قائمة واحدة لإظهار شرائح الكميات وحد الائتمان المخصص. | `10–12ث` | أسماء شرائح ومنتجات تجريبية بالكامل · لا تعرض أسعار موردين حقيقيين أو هوامش ربح فعلية لشركة حقيقية. |
| **2** | `/wholesale-portal` | دخول بحساب تاجر جملة تجريبي: عرض الأسعار الخاصة به، إضافة كميات لطلب جملة جديد والضغط على تأكيد، ثم فتح تبويب كشف الحساب لعرض الفواتير والرصيد. | `10–12ث` | **طمس PII إلزامي:** Blur `12px` على رقم هاتف التاجر وبريده وعنوانه التجاري إن ظهرت في الرأس أو الفاتورة. |
| **3** | `/wholesale/debts` | فتح تقرير أعمار الديون: استعراض بطاقات الـ `4` شرائح (`1-30 يوم`، `31-60 يوم`، `61-90 يوم`، `> 90 يوم`)، التمرير على قائمة التجار وحدود الائتمان، وإظهار حالة تذكير واتساب المجدول. | `9–11ث` | **حماية بيانات مالية:** أرقام وأسماء تجار وهمية فقط («شركة النيل للتوزيع التجريبية») + Blur `12px` على عمود أرقام الواتساب. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F030_D_Wholesale_PriceLists
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_wholesale_portal_debts.mp4 [00:00.0 - 00:11.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) framed cleanly inside Night Canvas (#081110) with #1C2E2C hairline border. Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Every tier highlight, drawer reveal, and underline moves strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp (cubic-bezier(0.16, 1, 0.3, 1)) zoom 1.00 -> 1.12 on /wholesale/price-lists tier table, then steady pan to tiered pricing & credit limit rows.
SUBJECT: B2B wholesale price lists segmented by dealer tier with quantity breaks and credit caps (synthetic demo data).
MOTION:
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) pauses 6f and clicks a dealer price tier (scale 1.0 -> 0.84 -> 1.0 in 6f + 48px fading ring).
  - Thin 2px #013735 active bar sweeps R->L across the opened price list header in 12f.
CAPTION_OVERLAY (AST-06 inside safe zones): "قائمة سعر" / "لكل شريحة تجار" (highlight "قائمة سعر" in #3EC8B7).
CONSTRAINTS: No real merchant data; no MaxP subscription prices; no OS cursor; no faces/hands; no glitch effects; zero logo.
```

```text
SHOT: F030_E_WholesalePortal_SelfOrder
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_wholesale_portal_debts.mp4 [00:11.0 - 00:22.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #0F8A5F) with Night caption pill (#081110 @ 0.88 opacity).
RTL_RULE: Strict R->L whip transition, order confirmation badge fill, and statement panel glide.
CAMERA: RTL whip slide (200ms) + 2f white micro-flash (opacity 0.08) into /wholesale-portal; subtle 1.08 focus on self-ordering cart and dealer statement tab.
SUBJECT: B2B dealer self-ordering portal displaying personalized tier prices, instant order submission, and live account statement.
MOTION:
  - AST-04 clicks submit order CTA -> status pill fills #0F8A5F R->L in 10f with crisp checkmark draw.
  - Statement balance header highlights with 1px #3EC8B7 hairline tracing R->L (12f).
CAPTION_OVERLAY (AST-06): "بوابة التاجر" / "طلب وكشف حساب" (highlight "بوابة التاجر" in #FF8A68).
CONSTRAINTS: Blur dealer phone/email; zero invented percentages; no OS cursor; no glitch effects; zero logo.
```

```text
SHOT: F030_F_WholesaleDebts_AgingWhatsApp
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_wholesale_portal_debts.mp4 [00:22.0 - 00:32.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #0F8A5F / #C92A2A) + Night Toast (#0E1A19, #45C28E Mint).
RTL_RULE: All 4 aging bucket bars and WhatsApp due reminder toast animate strictly Right-to-Left (R->L).
CAMERA: Clean RTL slide (200ms) into /wholesale/debts; micro punch 1.00 -> 1.08 on the 4 aging bucket cards (`1-30`, `31-60`, `61-90`, `+90` days) and automated reminder badge.
SUBJECT: Debt aging breakdown dashboard with automated WhatsApp due-date reminder status card (PII blurred).
MOTION:
  - Four aging progress bars fill sequentially R->L (6f stagger) using Petrol/Persimmon/Signal Red semantic bands.
  - Clean #0E1A19 WhatsApp reminder toast slides in R->L (200ms) with 2px #45C28E hairline accent and Lucide BellRing icon.
CAPTION_OVERLAY (AST-06): "أعمار الديون" / "وتذكير واتساب آلي" (highlight "واتساب آلي" in #45C28E).
CONSTRAINTS: Blur all phone numbers; never claim automatic bank debit; no OS cursor; no glitch effects; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `بوابة تجار الجملة B2B + أعمار الديون وتذكيرات الاستحقاق على واتساب تلقائياً | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  لو شغال جملة أو توزيع B2B وبتتعب في قوائم الأسعار ومتابعة مديونيات التجار، شوف الحل في MaxP.
  اعمل قائمة سعر وحد ائتمان لكل شريحة، وافتح لكل تاجر بوابة يطلب منها ويشوف كشف حسابه بنفسه.
  وشاشة أعمار الديون بتقسملك المستحقات لأربع شرائح وتبعت تذكيرات واتساب في ميعاد الاستحقاق تلقائياً.
  اكتب كلمة «ديون» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `ديون`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تفعّل بوابة تجار الجملة B2B وقوائم الأسعار وشاشة أعمار الديون وتذكيرات واتساب:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_030
  لو حابب تعرف إزاي تقسم شرائح التجار عندك على النظام، ابعتلنا هنا وهنساعدك خطوة بخطوة.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #تجارة_الجملة #B2B #أعمار_الديون #تحصيل_المديونيات #بوابة_التجار #إدارة_التوزيع #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. أربع بطاقات شرائح أعمار ديون مرتبة أفقياً من اليمين لليسار (`R→L`) بإطارات `#1C2E2C` وأرقام `IBM Plex Mono` (`1-30` · `31-60` · `61-90` · `+90`) مع شارة تذكير واتساب Mint (`#45C28E`) وأيقونة Lucide `Wallet` (`#3EC8B7`). عنوان علوي كبير `IBM Plex Sans Arabic Bold`: **«بوابة الجملة»** والسطر الثاني بلون `#FF8A68`: **«وتحصيل الديون»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S3_F1_030_wholesale-portal-debts.md` to build and render the complete MaxP feature video (`60.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F` / `#C92A2A`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero glitch effects, zero spin/bounce.
3. Timeline (`60.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card linking B2B wholesale to the unified treasury + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–29.0s`): Implement `F030_D_Wholesale_PriceLists` referencing `assets/raw-screens/raw_wholesale_portal_debts.mp4` (`00:00–00:11`) showing `/wholesale/price-lists` with `AST-04` cursor and strict `R->L` reveals.
   - Segment E (`29.0–40.0s`): Implement `F030_E_WholesalePortal_SelfOrder` referencing `raw_wholesale_portal_debts.mp4` (`00:11–00:22`) showing `/wholesale-portal` self-ordering and dealer account statement.
   - Segment F (`40.0–50.0s`): Implement `F030_F_WholesaleDebts_AgingWhatsApp` referencing `raw_wholesale_portal_debts.mp4` (`00:22–00:32`) showing `/wholesale/debts` 4 aging buckets and automated WhatsApp due reminders with blurred PII.
   - Segment G (`50.0–57.0s`): Explicit Limit (`الحد الصريح`) Night card clarifying statements and reminders are automated while actual collection remains manual/approved (no automatic bank debit), using `AST-03` Number Pill (`4`) + "حساب مجاني بدون بطاقة".
   - Segment H (`57.0–60.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"ديون"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands. Blur all dealer PII.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S3_F1_030_wholesale-portal-debts_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
