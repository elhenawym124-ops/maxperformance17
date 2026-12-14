# `S1_F1_013` — عربون الدفع عند الاستلام (COD) + السلات المتروكة (`17` سبباً) + عرض ما بعد الشراء بضغطة واحدة

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S1_F1_013_cod-upsell-cart` |
| **ملف الرندر النهائي** | `S1_F1_013_cod-upsell-cart_v1.mp4` |
| **الشريحة المستهدفة (Segment)** | `S1` — تجار التجارة الإلكترونية والدفع عند الاستلام (COD) في مصر والعالم العربي |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_cod_upsell_incomplete.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/settings/cod-deposit` + `/orders/incomplete` + `/settings/post-purchase-offer` |
| **الأرقام المعتمدة المستخدمة** | `17` (سبب تخلي حقيقي في الطلبات غير المكتملة) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM) |
| **الكلمة المفتاحية (Keyword CTA)** | **`عربون`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_013` |
| **تحذير مصداقية حرج (CRITICAL TRUTH GUARD)** | **صفر نسب مئوية مخترعة لخفض المرتجعات أو زيادة المبيعات · صفر أسعار أو مبالغ اشتراك · صفر وعود مضمونة.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط `R→L` بلون `#FF8A68`. **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + `single_click` واحد فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(ألم المرتجعات والـ COD — توصية أولى)* | **عميل COD غير جاد؟**<br>**اطلب عربون تلقائي** | بتشحن COD ويرجعلك الأوردر؟<br>فعّل عربون جدية.<br>ورجّع السلات المتروكة فوراً. | شارة قفل `#45C28E` مع تفعيل عربون COD وانزلاق شريط `#FF8A68` من اليمين لليسار (`R→L`). |
| **Hook B** *(زاوية الـ 17 سبب تخلي)* | **ليش العميل ساب السلة؟**<br>**`17` سبب قدامك** | عارف ليه العميل خرج قبل الدفع؟<br>عندك `17` سبب حقيقي.<br>وتحويل فوري لأوردر مكتمل. | كبسولة `AST-03` (`17`) بالـ `tabular-nums` تصعد بتدرج ناعم فوق خلفية `#0E1A19`. |
| **Hook C** *(زاوية زيادة قيمة الطلب)* | **بعد ما يشتري**<br>**عرض بضغطة واحدة** | العميل خلّص الأوردر خلاص؟<br>اعرضله منتج إضافي.<br>يضيفه بضغطة بدون إعادة بيانات. | عداد وقت تنازلي `2px` بلون `#FF8A68` ينسحب `R→L` فوق زر إضافة بضغطة واحدة. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | بتشحن COD ويرجعلك الأوردر؟<br>فعّل عربون جدية.<br>ورجّع السلات المتروكة فوراً. | **عربون COD**<br>**وسلات متروكة** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `ShieldCheck` بلون `#3EC8B7` | دخول البطاقة `R→L` (`220ms`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | كل خطوة في البيع بتفرق.<br>من أول رسالة لحد الخزنة.<br>شوف الرحلة الأول. | **من الرسالة**<br>**لحد الخزنة** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار `R→L` يمهد لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (عربون الدفع عند الاستلام COD)** | `18.0` | `11.0s` | أول أداة هي عربون الـ COD.<br>بتحدد قواعد العربون من الإعدادات.<br>حسب المحافظة أو قيمة الطلب.<br>تضمن جدية العميل قبل الشحن.<br>وتحمي شحناتك من الرجوع. | **عربون COD**<br>**قبل الشحن** | `/settings/cod-deposit` (`raw_cod_upsell_incomplete.mp4` جزء 1) · شاشة تفعيل عربون الدفع عند الاستلام + قواعد التطبيق + الحفظ | زووم ناعم `1.00 → 1.14` على مفتاح التفعيل وقواعد العربون · `AST-04` يضغط تفعيل ← يتحول المفتاح لـ `#0F8A5F` بخط تحديد `R→L` · `single_click` @ `21.5s` + `soft_tick` @ `26.0s` |
| **E — عمق الميزة 2 (الطلبات غير المكتملة + `17` سبب تخلي)** | `29.0` | `11.0s` | تاني أداة الطلبات غير المكتملة.<br>بتصنفلك `17` سبب تخلي حقيقي.<br>تعرف العميل وقف عند إيه.<br>تتواصل معاه.<br>وتحوّلها لطلب مكتمل بضغطة. | **`17` سبب تخلي**<br>**وتحويل فوري** | `/orders/incomplete` (`raw_cod_upsell_incomplete.mp4` جزء 2) · قائمة الطلبات غير المكتملة + فلتر الـ `17` سبباً + زر التحويل الفوري لطلب مكتمل | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · كبسولة `AST-03` (`17`) تصعد بـ `tabular-nums` (`16f`) · `AST-04` ينقر «تحويل لطلب» فيتحول الصف لحالة `#0F8A5F` · `swoosh_200ms` @ `29.0s` + `single_click` @ `36.5s` |
| **F — عمق الميزة 3 (`1-Click Post-Purchase Upsell` بعد الشراء)** | `40.0` | `10.0s` | تالت أداة عرض ما بعد الشراء.<br>أول ما العميل يخلص الأوردر.<br>يظهرله عرض بوقت محدود.<br>يضيفه بضغطة واحدة.<br>بدون ما يدخل بياناته تاني. | **عرض بعد الشراء**<br>**بضغطة واحدة** | `/settings/post-purchase-offer` (`raw_cod_upsell_incomplete.mp4` جزء 3) · إعداد عرض `1-Click Post-Purchase Upsell` + معاينة العداد التنازلي وزر الإضافة المباشرة للطلب | انتقال `RTL Slide` (`200ms`) · شريط العداد التنازلي بلون `#E2603F` ينسحب `R→L` · `AST-04` ينقر زر إضافة العرض فتظهر شارة تأكيد `#0F8A5F` · `clean_coin` @ `47.5s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا واضح.**<br>العربون بيحتاج وسيلة دفع مفعلة.<br>ومبنوعدش بنسب أرباح ثابتة.<br>أدواتك جاهزة والنتيجة بتشغيلك.<br>ابدأ بحساب مجاني بدون بطاقة. | **أدوات حقيقية**<br>**بدون وعود وهمية**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` + أيقونة `Info` (`#FF8A68`) و`CheckCircle2` (`#45C28E`) — صفر نسب مخترعة أو وعود ثابتة | قطع نظيف (`Clean Cut`) · ظهور السطور متتابعة `R→L` (`180ms`) · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة عربون.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «عربون»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`عربون`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_cod_upsell_incomplete.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS · بيانات ديمو وهمية بالكامل).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/settings/cod-deposit` | فتح إعدادات عربون الـ COD، تفعيل الخاصية، استعراض قواعد العربون (نوع القيمة/الشروط حسب الطلب أو المنطقة)، والضغط على حفظ. | `9–10ث` | عدم إظهار أرقام محافظ إلكترونية أو حسابات بنكية حقيقية (تغطية أي رقم استلام بـ Blur `12px`). |
| **2** | `/orders/incomplete` | فتح صفحة الطلبات غير المكتملة، فتح قائمة فلتر **أسباب التخلي (`17` سبباً حقيقياً)** بالتمرير الهادئ لإظهار التصنيفات، ثم اختيار طلب غير مكتمل تجريبي والضغط على **تحويل إلى طلب مكتمل**. | `10–12ث` | **طمس PII إلزامي:** استخدام أسماء وأرقام هواتف وهمية بالكامل + Blur إضافي على عمود رقم الهاتف والعنوان التفصيلي. |
| **3** | `/settings/post-purchase-offer` | فتح إعدادات عرض ما بعد الشراء (`1-Click Post-Purchase Upsell`)، استعراض تفعيل العرض ومدة العداد التنازلي والمنتج الإضافي، وإظهار معاينة شاشة الشكر مع زر الإضافة بضغطة واحدة بدون إعادة إدخال البيانات. | `9–10ث` | التأكد من أن أسعار منتجات الديمو واضحة كبيانات متجر تجريبي وليست أسعار اشتراك MaxP. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F013_D_CodDeposit_Rules
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_cod_upsell_incomplete.mp4 [00:00.0 - 00:11.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) inside Night Canvas (#081110) frame. Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Every toggle highlight, divider, and caption animates strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.14 onto the COD Deposit enable switch and rules card inside /settings/cod-deposit.
SUBJECT: Activating COD deposit requirement before shipping to filter non-serious orders.
MOTION:
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) pauses 6f, clicks COD Deposit toggle -> switch transitions cleanly to #0F8A5F in 8f.
  - 1px #013735 hairline traces R->L beneath deposit condition fields; Lucide ShieldCheck icon animates in cleanly.
CAPTION_OVERLAY (AST-06 inside safe zones): "عربون COD" / "قبل الشحن" (highlight "عربون COD" in #FF8A68).
CONSTRAINTS: Blur any wallet/bank numbers; zero invented percentages; no faces/hands; no glitch effects; zero logo.
```

```text
SHOT: F013_E_IncompleteOrders_17Reasons
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_cod_upsell_incomplete.mp4 [00:11.0 - 00:22.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #0F8A5F) + AST-03 Number Pill (#013735 bg + 1px #E2603F border).
RTL_RULE: Whip transition, reason highlights, and row conversion sweep strictly R->L.
CAMERA: RTL whip slide (200ms) + 2f white micro-flash (opacity 0.08) into /orders/incomplete; macro punch 1.08 on Abandonment Reason filter dropdown, then shift focus to "تحويل لطلب" action button.
SUBJECT: 17 real checkout abandonment reasons dropdown + one-click conversion of an incomplete order into a confirmed order.
MOTION:
  - AST-03 Number Pill displays "17" in IBM Plex Mono tabular-nums (rolls up 0 -> 17 in 16f, max scale 1.20 -> 1.00).
  - AST-04 clicks "تحويل لطلب" -> row highlights with #0F8A5F bar sweeping R->L over 12f.
CAPTION_OVERLAY (AST-06): "17 سبب تخلي" / "وتحويل فوري" (highlight "17" in #45C28E, "وتحويل فوري" in #FF8A68).
CONSTRAINTS: Blur all phone numbers/addresses; strictly use approved number "17" only; zero invented recovery percentages; no OS cursor.
```

```text
SHOT: F013_F_PostPurchase_1ClickUpsell
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_cod_upsell_incomplete.mp4 [00:22.0 - 00:32.0]
PALETTE: Day UI (#FFFFFF / #013735 / #E2603F / #0F8A5F) + Night Canvas framing (#081110).
RTL_RULE: Countdown progress bar drains strictly Right-to-Left (R->L).
CAMERA: Clean RTL slide (200ms) into /settings/post-purchase-offer preview; steady 1.10 framing on 1-Click Upsell card showing countdown bar and single-tap accept button.
SUBJECT: Post-purchase 1-Click Upsell card with countdown timer adding an item to the existing order without re-entering customer details.
MOTION:
  - 3px #E2603F countdown bar animates smoothly R->L along the top edge of the offer card.
  - AST-04 cursor clicks the 1-Click Add button -> button shifts to #0F8A5F with Lucide Check drawing in 6f.
CAPTION_OVERLAY (AST-06): "عرض بعد الشراء" / "بضغطة واحدة" (highlight "بضغطة واحدة" in #3EC8B7).
CONSTRAINTS: Zero invented uplift percentages; no OS cursor; no glitch effects; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `قلّل رجوع أوردرات الـ COD + رجّع السلات المتروكة (17 سبب) وزوّد الطلب بعرض بعد الشراء | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  تلات أدوات داخل MaxP بتفرق مع أي متجر شغال COD وتجارة إلكترونية في مصر والعالم العربي.
  عربون COD قبل الشحن عشان تتأكد من جدية الطلب، و17 سبب تخلي حقيقي لتحويل السلات المتروكة فوراً.
  وبعد ما العميل يكمّل الأوردر، يظهرله عرض بعد الشراء بضغطة واحدة بدون ما يدخل بياناته تاني.
  اكتب كلمة «عربون» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `عربون`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تفعل عربون الـ COD وتتابع الطلبات غير المكتملة (17 سبب تخلي) وعروض ما بعد الشراء بضغطة واحدة (ضمن 144 تطبيق منهم 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_013
  لو محتاج مساعدة في ضبط قواعد العربون لمتجرك ابعتلنا هنا وهنوضحلك فوراً.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #الدفع_عند_الاستلام #COD #السلات_المتروكة #التجارة_الإلكترونية #إدارة_المتاجر #مرتجعات_الشحن #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. ثلاث بطاقات رفيعة مرتبة أفقياً من اليمين لليسار (`R→L`) بإطار `#1C2E2C` وخط فاصل Persimmon (`#FF8A68`): البطاقة الأولى أيقونة درع `#3EC8B7` («عربون COD»)، الثانية كبسولة رقم `17` بلون `#45C28E` («سبب تخلي»)، الثالثة زر `#FF8A68` («عرض بضغطة»). عنوان علوي `IBM Plex Sans Arabic Bold`: **«حماية الـ COD»** والسطر الثاني بلون `#FF8A68`: **«وعرض بعد الشراء»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S1_F1_013_cod-upsell-cart.md` to build and render the complete MaxP feature video (`60.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero glitch effects, zero spin/bounce.
3. Timeline (`60.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card connecting checkout tools to full order lifecycle + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–29.0s`): Implement `F013_D_CodDeposit_Rules` referencing `assets/raw-screens/raw_cod_upsell_incomplete.mp4` (`00:00–00:11`) showing `/settings/cod-deposit` with `AST-04` cursor and R->L highlights.
   - Segment E (`29.0–40.0s`): Implement `F013_E_IncompleteOrders_17Reasons` referencing `raw_cod_upsell_incomplete.mp4` (`00:11–00:22`) showing `/orders/incomplete` + `AST-03` Number Pill (`17`) + one-click conversion.
   - Segment F (`40.0–50.0s`): Implement `F013_F_PostPurchase_1ClickUpsell` referencing `raw_cod_upsell_incomplete.mp4` (`00:22–00:32`) showing `/settings/post-purchase-offer` with strict `R->L` countdown bar and 1-Click Add confirmation.
   - Segment G (`50.0–57.0s`): Explicit Limit (`الحد الصريح`) Night card clarifying COD deposit requires an active payment method, zero fixed-profit promises, plus "حساب مجاني بدون بطاقة".
   - Segment H (`57.0–60.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"عربون"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Only approved number `17` (plus `AST-01` 12s) in copy. Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands. Blur all phone numbers and bank/wallet IDs.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S1_F1_013_cod-upsell-cart_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
