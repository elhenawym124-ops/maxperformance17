# `S1_F1_023` — بناء قمع بيع COD في 3 خطوات (`60` ثانية) + حملات الـ Overlay على صور المنتجات

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S1_F1_023_overlay-and-60s-funnel` |
| **ملف الرندر النهائي** | `S1_F1_023_overlay-and-60s-funnel_v1.mp4` |
| **الموسم (Season)** | الموسم الثاني (`Season 2`) |
| **الشريحة المستهدفة (Segment)** | `S1` — تجار التجارة الإلكترونية والدفع عند الاستلام (COD) والمعلنين على السوشيال |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_overlay_60s_funnel.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/advertising/funnel-wizard` → `/funnel/:slug` + `/advertising/facebook-ads/overlay-campaigns` |
| **الأرقام المعتمدة المستخدمة** | `3` (خطوات ويزارد القمع) · `60` (ثانية لإطلاق صفحة الهبوط) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM) |
| **الكلمة المفتاحية (Keyword CTA)** | **`قمع`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_023` |
| **تحذير مصداقية حرج (CRITICAL TRUTH GUARD)** | **صفر نسب مئوية مخترعة لرفع التحويل أو المبيعات · صفر أسعار اشتراك · صفر وعود بعائد ثابت · القمع ينشر صفحة COD مباشرة وربط الإعلانات المدفوعة يتم بإدارة المعلن نفسه.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط `R→L` بلون `#FF8A68`. **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + `single_click` واحد فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(ألم بطء صفحات الهبوط — توصية أولى)* | **صفحة هبوط COD**<br>**في `60` ثانية** | عندك منتج ترند ومحتاج صفحة؟<br>اعمل قمع COD في `3` خطوات.<br>وخد الرابط المباشر فوراً. | كبسولة `AST-03` (`60`) بالـ `tabular-nums` تصعد مع شريط `#FF8A68` ينسحب `R→L` فوق `#0E1A19`. |
| **Hook B** *(زاوية إطارات العروض Overlay)* | **إطار عرض واحد**<br>**على كل صورك** | عامل عرض وعايزه يظهر على الصور؟<br>ارفع إطار واحد في حملة Overlay.<br>يطبق على منتجاتك بضغطة واحدة. | بطاقة منتج مصغّرة يركب عليها إطار `#3EC8B7` بانزلاق `R→L` وشارة حالة `#45C28E`. |
| **Hook C** *(زاوية 3 خطوات بدون مبرمج)* | **اختر · عدّل · انشر**<br>**بدون مبرمج** | مش محتاج مبرمج لصفحة البيع.<br>اختر المنتج وعدّل العنوان.<br>وانشر القمع في لحظة. | `3` نقاط خطوات تضيء بالتتابع من اليمين لليسار (`R→L`) بلون `#FF8A68` و`#3EC8B7`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | عندك منتج ترند ومحتاج صفحة؟<br>اعمل قمع COD في `3` خطوات.<br>وخد الرابط المباشر فوراً. | **صفحة هبوط COD**<br>**في `60` ثانية** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `Layers` بلون `#3EC8B7` | دخول البطاقة `R→L` (`220ms`) + كبسولة `AST-03` (`60`) وشريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | الصفحة لوحدها مش كفاية.<br>لازم الطلب يدخل نظامك مباشرة.<br>شوف الرحلة الأول. | **القمع مربوط**<br>**برحلة الأوردر** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار أفقي `R→L` يمهد لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (ويزارد القمع في 3 خطوات)** | `18.0` | `11.0s` | نفتح ويزارد القمع.<br>أول خطوة نختار المنتج من الكتالوج.<br>تاني خطوة نعدّل العنوان واللون.<br>تالت خطوة نضغط نشر.<br>في `60` ثانية القمع جاهز. | **`3` خطوات بس**<br>**اختر · عدّل · انشر** | `/advertising/funnel-wizard` (`raw_overlay_60s_funnel.mp4` جزء 1) · خطوة 1 اختيار المنتج من الكتالوج ← خطوة 2 ضبط العنوان واللون ← خطوة 3 النشر وظهور الرابط | زووم ناعم `1.00 → 1.14` على شريط الخطوات الـ `3` · `AST-04` يختار المنتج وينتقل للخطوات ← كبسولة `AST-03` (`3`) تصعد · `single_click` @ `21.0s` + `soft_tick` @ `26.2s` |
| **E — عمق الميزة 2 (معاينة صفحة `/funnel/:slug` الحية)** | `29.0` | `11.0s` | انسخ رابط القمع وافتحه.<br>صفحة بيع سريعة للدفع عند الاستلام.<br>العميل يكتب بياناته ويطلب.<br>والأوردر ينزل فوري على MaxP.<br>جاهز للتأكيد والشحن. | **صفحة COD حية**<br>**طلب مباشر لنظامك** | `/funnel/:slug` (`raw_overlay_60s_funnel.mp4` جزء 2) · فتح الرابط العام لصفحة القمع المنشورة، استعراض الهيرو ونموذج طلب الـ COD المباشر وإغلاق الطلب | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · هايلايت `#3EC8B7` يمر `R→L` على نموذج الطلب السريع · `AST-04` ينسخ الرابط ويفتحه · `swoosh_200ms` @ `29.0s` + `single_click` @ `35.0s` |
| **F — عمق الميزة 3 (حملات الإطارات `Overlay Campaigns`)** | `40.0` | `10.0s` | ومعاها حملات الإطارات Overlay.<br>ترفع إطار عرض واحد.<br>وتحدد بداية ونهاية الحملة.<br>يطبق على صور منتجاتك المحددة.<br>ويتوقف تلقائي لما العرض يخلص. | **حملات Overlay**<br>**ببداية ونهاية** | `/advertising/facebook-ads/overlay-campaigns` (`raw_overlay_60s_funnel.mp4` جزء 3) · قائمة حملات الـ Overlay وحالاتها (`نشط` / `مجدول` / `منتهي`) + نموذج إنشاء حملة جديدة بإطار وتاريخ بداية ونهاية | انتقال `RTL Slide` (`200ms`) · `AST-04` يضغط إنشاء حملة ← خط تحديد `#E2603F` يمتد `R→L` فوق بطاقة الحملة وشارة `نشط` `#0F8A5F` · `clean_coin` @ `47.5s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا واضح.**<br>الويزارد بيبني صفحة الهبوط والرابط.<br>تشغيل الإعلان الممول بإدارتك.<br>ومفيش وعود بنسب تحويل ثابتة.<br>ابدأ بحساب مجاني بدون بطاقة. | **صفحة جاهزة**<br>**إعلاناتك بإدارتك**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` + أيقونة `Info` (`#FF8A68`) و`CheckCircle2` (`#45C28E`) — صفر نسب مخترعة أو أسعار | قطع نظيف (`Clean Cut`) · ظهور السطور متتابعة `R→L` (`180ms`) · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة قمع.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «قمع»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`قمع`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_overlay_60s_funnel.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS · منتجات ديمو وهمية بالكامل).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/advertising/funnel-wizard` | تنفيذ الخطوات الـ `3` بوضوح: (1) البحث واختيار منتج ديمو من الكتالوج، (2) تعديل عنوان الهيرو واللون الأساسي، (3) الضغط على «نشر» وظهور رابط القمع العام وزر النسخ والفتح. | `10–12ث` | استخدام منتج ديمو فقط + طمس (Blur `12px`) لأي دومين مخصص حقيقي أو بريد إلكتروني للمستخدم في الشريط العلوي. |
| **2** | `/funnel/:slug` | فتح رابط القمع المنشور في تبويب نظيف، التمرير السلس لإظهار قسم الهيرو وصورة المنتج ونموذج طلب الدفع عند الاستلام (`COD`) المباشر. | `10–11ث` | **طمس PII إلزامي:** عند استعراض نموذج الطلب، يُستخدم اسم ورقم هاتف وعنوان وهمي بالكامل مع Blur `12px` على حقل الهاتف وأي رقم واتساب يظهر في الفوتر. |
| **3** | `/advertising/facebook-ads/overlay-campaigns` | فتح صفحة حملات الإطارات (`Overlay Campaigns`)، عرض الحالات (`نشط` / `مجدول` / `منتهي`) وعدد المنتجات، ثم فتح نافذة إنشاء حملة وتعبئة الاسم وصورة الإطار وتاريخي البداية والنهاية. | `9–10ث` | عدم إظهار معرفات حسابات إعلانية حقيقية (`Ad Account ID`) أو روابط كتالوج عملاء حقيقيين (تُغطى بـ Blur `12px`). |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F023_D_FunnelWizard_3Steps
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_overlay_60s_funnel.mp4 [00:00.0 - 00:11.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) inside Night Canvas (#081110) with #1C2E2C hairline border. Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Every step indicator, progress bar, highlight, and caption moves strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp (cubic-bezier(0.16, 1, 0.3, 1)) zoom 1.00 -> 1.14 onto the 3-step stepper inside /advertising/funnel-wizard (Product -> Tune -> Publish).
SUBJECT: Building a COD sales funnel in 3 quick steps from the existing product catalog and receiving the published public link.
MOTION:
  - AST-03 Number Pill displays "3" in IBM Plex Mono tabular-nums (rolls up 0 -> 3 in 12f, max scale 1.20 -> 1.00).
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) selects a demo product, tunes headline, and clicks Publish -> 2px #E2603F progress bar sweeps strictly R->L across the 3 steps.
  - Published link card settles with a #0F8A5F confirmation hairline drawing R->L in 10f.
CAPTION_OVERLAY (AST-06 inside safe zones): "3 خطوات بس" / "اختر · عدّل · انشر" (highlight "3" in #45C28E, "انشر" in #FF8A68).
CONSTRAINTS: Blur any real custom domains or emails; zero invented conversion percentages; no faces/hands; no OS cursor; zero logo.
```

```text
SHOT: F023_E_PublicFunnel_CODLive
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_overlay_60s_funnel.mp4 [00:11.0 - 00:22.0]
PALETTE: Day UI (#F4F6F5 / #FFFFFF / #013735 / #E2603F / #0F8A5F) framed in Night Canvas (#081110).
RTL_RULE: Whip transition, form field highlights, and order-submit accent line animate strictly R->L.
CAMERA: RTL whip slide (200ms ease-maxp) + 2f white micro-flash (opacity 0.08) into /funnel/:slug; steady 1.08 framing gliding vertically from hero to COD checkout form.
SUBJECT: Live published COD funnel page capturing direct customer order details into MaxP order management.
MOTION:
  - AST-04 clicks "فتح الرابط" -> live funnel hero sweeps in R->L.
  - Three thin 1px #3EC8B7 underlines trace R->L sequentially beneath demo COD form inputs (Name, Phone, Governorate).
  - Order CTA click pulses cleanly with #0F8A5F Lucide CheckCircle2 badge sliding R->L.
CAPTION_OVERLAY (AST-06): "صفحة COD حية" / "طلب مباشر لنظامك" (highlight "COD" in #3EC8B7, "طلب مباشر" in #FF8A68).
CONSTRAINTS: Use demo data only and blur phone/address fields; zero invented ROI/uplift percentages; no OS cursor; zero logo.
```

```text
SHOT: F023_F_OverlayCampaigns_Schedule
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_overlay_60s_funnel.mp4 [00:22.0 - 00:32.0]
PALETTE: Day UI (#FFFFFF / #013735 / #E2603F / #0F8A5F) + Night caption pill (#081110 @ 0.88 opacity).
RTL_RULE: Overlay frame reveal, date range sweep, and status badge transition move strictly R->L.
CAMERA: Clean RTL slide (200ms) into /advertising/facebook-ads/overlay-campaigns; micro punch 1.00 -> 1.10 on campaign creation card and active status badge.
SUBJECT: Creating a scheduled product-image Overlay Campaign with start/end dates that applies one promotional frame across selected catalog items.
MOTION:
  - AST-04 clicks "حملة جديدة" -> 2px #E2603F line sweeps R->L across the overlay preview and start/end date picker.
  - Status pill transitions cleanly to #0F8A5F ("نشط") with Lucide Layers icon.
CAPTION_OVERLAY (AST-06): "حملات Overlay" / "ببداية ونهاية" (highlight "Overlay" in #3EC8B7, "ببداية ونهاية" in #FF8A68).
CONSTRAINTS: Blur any real Ad Account IDs; no live paid spend launch; zero invented percentages; no OS cursor; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `ابني صفحة هبوط COD في 3 خطوات (60 ثانية) + حملات إطارات العروض Overlay على صور منتجاتك | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  عندك منتج عايز تنزّله إعلان بسرعة بدون ما تستنى مبرمج؟ جرب ويزارد القمع داخل MaxP.
  في 3 خطوات بس (اختر المنتج، عدّل العنوان واللون، وانشر) بتاخد رابط صفحة هبوط COD مربوطة بطلباتك مباشرة.
  ومع حملات الـ Overlay، بتركّب إطار العرض على صور منتجاتك المحددة بوقت بداية ونهاية تلقائي.
  اكتب كلمة «قمع» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `قمع`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تبني قمع بيع COD في 3 خطوات وتجرب حملات إطارات العروض Overlay على منتجاتك (ضمن منظومة الـ 144 تطبيق اللي فيها 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_023
  لو محتاج مساعدة في تجهيز أول صفحة هبوط لمنتجك ابعتلنا هنا وهنوضحلك خطوة بخطوة.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #صفحة_هبوط #قمع_مبيعات #الدفع_عند_الاستلام #COD #إعلانات_فيسبوك #التجارة_الإلكترونية #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. على اليمين كبسولة `AST-03` كبيرة بالـ `tabular-nums` تعرض **`60s`** بإطار `#FF8A68`، يتجه منها سهم رفيع من اليمين لليسار (`R→L`) نحو بطاقة صفحة هبوط COD نظيفة بإطار `#3EC8B7` وعليها شارة إطار Overlay خضراء (`#45C28E`). عنوان علوي `IBM Plex Sans Arabic Bold`: **«قمع COD»** والسطر الثاني بلون `#FF8A68`: **«في 3 خطوات»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S1_F1_023_overlay-and-60s-funnel.md` to build and render the complete MaxP feature video (`60.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero distortion/glitch effects, zero spin/bounce.
3. Timeline (`60.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card connecting funnel orders to the unified lifecycle + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–29.0s`): Implement `F023_D_FunnelWizard_3Steps` referencing `assets/raw-screens/raw_overlay_60s_funnel.mp4` (`00:00–00:11`) showing `/advertising/funnel-wizard` 3-step creation with `AST-03` (`3`) and `AST-04` cursor.
   - Segment E (`29.0–40.0s`): Implement `F023_E_PublicFunnel_CODLive` referencing `raw_overlay_60s_funnel.mp4` (`00:11–00:22`) showing live `/funnel/:slug` COD checkout page with blurred demo PII.
   - Segment F (`40.0–50.0s`): Implement `F023_F_OverlayCampaigns_Schedule` referencing `raw_overlay_60s_funnel.mp4` (`00:22–00:32`) showing `/advertising/facebook-ads/overlay-campaigns` with start/end schedule and R->L highlight.
   - Segment G (`50.0–57.0s`): Explicit Limit (`الحد الصريح`) Night card clarifying the wizard builds the landing page & link while paid ad spend stays under merchant control, zero fixed conversion promises, plus "حساب مجاني بدون بطاقة".
   - Segment H (`57.0–60.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"قمع"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Only approved numbers `3` and `60` (plus `AST-01` 12s) in copy. Zero prices, zero trial-day claims, zero refund/promise claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands. Blur all phone numbers, domains, and Ad Account IDs.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S1_F1_023_overlay-and-60s-funnel_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
