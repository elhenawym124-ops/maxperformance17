# `S2_F1_011` — استوديو التسويق بالذكاء الاصطناعي + تنبيهات ميزانية Meta على واتساب

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S2_F1_011_marketing-studio` |
| **ملف الرندر النهائي** | `S2_F1_011_marketing-studio_v1.mp4` |
| **الشريحة المستهدفة (Segment)** | `S2` — فرق النمو، الميديا بايرز، وأصحاب المتاجر النشطة إعلانياً |
| **المدة الكلية (Duration)** | `62.0s` (`3720` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`59.0–62.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_marketing_studio.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/advertising/marketing-studio` → `/advertising/facebook-ads/create-ad` + `/advertising/facebook-ads/budget-alerts` |
| **الكلمة المفتاحية (Keyword CTA)** | **`حملة`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_011` |
| **تحذير سلامة حرج (CRITICAL SAFETY)** | **ممنوع إطلاق أي حملة مدفوعة أو ميزانية حقيقية أثناء التصوير! وممنوع نهائياً ادعاء إنشاء حملات Google أو TikTok — الإنشاء داخل الاستوديو لـ Meta Ads فقط.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** تُصمَّم الشريحة الافتتاحية على خلفية Night Canvas (`#081110`) مع شريط تقدم `R→L` بلون Persimmon (`#FF8A68`) وخط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zone. **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — صوت التعليق المصري الصافي + نقرة `single_click` واحدة فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(الألم المباشر — توصية أولى)* | **تكتب فكرة بالعربي**<br>**وتستلم مسودة إعلان** | بتضيع وقتك تكتب إعلانات Meta؟<br>اكتب بريف عربي.<br>استلم مسودة حملة كاملة. | كارت شات عربي ينزلق `R→L` على `#0E1A19`، ومؤشر `AST-04` يضغط إرسال فينفتح كارت المسودة. |
| **Hook B** *(زاوية رصيد الإعلانات)* | **حملتك واقفة فجأة**<br>**ورصيد Meta خلص؟** | عمرك صحيت لقيت حملتك وقفت؟<br>الرصيد خلص ومحدش قالك.<br>شوف الحل في MaxP. | بطاقة تنبيه `#C92A2A` هادئة تظهر بانزلاق `R→L` تتحول لتنبيه واتساب Mint (`#45C28E`). |
| **Hook C** *(زاوية المراجعة قبل الدفع)* | **مسودة Meta جاهزة**<br>**وانت اللي توافق** | الذكاء الاصطناعي يجهز المسودة.<br>ويفتحلك ويزارد الإعلان.<br>بس القرار دايماً بإيدك. | شريط `2px` بلون `#FF8A68` يمتلئ `R→L` ويكشف زر «مسودة الإعلان جاهزة (مراجعة)». |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `62.0s`)

> **ملاحظات إلزامية:** كل جملة في عمود التعليق لا تتجاوز `8` كلمات · كل سطر على الشاشة لا يتجاوز `4` كلمات · اتجاه كل شريط ومسح وحركة هو `RTL (R→L)` حصراً · لوحة الألوان Petrol (`#013735`/`#3EC8B7`) وPersimmon (`#E2603F`/`#FF8A68`) فقط · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | بتضيع وقتك تكتب إعلانات Meta؟<br>اكتب بريف عربي.<br>استلم مسودة حملة كاملة. | **بريف عربي**<br>**مسودة حملة Meta** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `Megaphone` بلون `#3EC8B7` | دخول كارت عربي `R→L` خلال `220ms` (`--ease-maxp`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.4s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | الإعلان جزء من منظومة كاملة.<br>لازم يربط بالمبيعات والشحن.<br>شوف الرحلة الأول. | **الإعلان مربوط**<br>**برحلة الأوردر** | بطاقة جسر مظلمة `#0E1A19` مع إطار `#1C2E2C` ومسار أفقي `R→L` يقود لـ `AST-01` | موسيقى `100 BPM` تبدأ بهدوء (`-18dB`) عند `3.0s` · سويب `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`6` محطات × `2.0s`) · صفر لوجو | تنفيذ حرفي لـ `AST-01` مع حركة `R→L` في كل محطة + `SFX` المعتمدة (`soft_pop`, `swoosh_200ms`, `single_click`, `soft_tick`, `clean_coin`) |
| **D — عمق الميزة 1 (بريف عربي ← مسودة Meta)** | `18.0` | `13.0s` | ندخل استوديو التسويق.<br>نكتب هدف الحملة بالعربي.<br>بنوصف المنتج والجمهور.<br>في لحظات المسودة بتظهر.<br>عنوان، نص، جمهور، وميزانية. | **اكتب البريف**<br>**بالعربي**<br>*(ثم)*<br>**مسودة إعلان**<br>**كاملة وجاهزة** | `/advertising/marketing-studio` (`raw_marketing_studio.mp4` جزء 1) · صندوق الشات العربي ← كارت «مسودة الحملة الإعلانية» (العنوان + النص + الجمهور + الميزانية المقترحة) | زووم ناعم `1.00 → 1.14` على مربع الشات (`240ms`) · `AST-04` يضغط إرسال · بطاقة المسودة تنفتح بانزلاق `R→L` وتبرز حدود `#013735` وشارات `#E2603F` · `single_click` @ `21.2s` + `soft_tick` @ `25.8s` |
| **E — عمق الميزة 2 (فتح ويزارد Meta بدون إطلاق)** | `31.0` | `11.0s` | عجبك الكلام؟<br>اضغط مراجعة المسودة.<br>بيفتحلك ويزارد إعلانات Meta.<br>كل الخانات مملية جاهزة.<br>تراجع وتعدّل قبل الإطلاق. | **افتح الويزارد**<br>**وراجع بنفسك** | الانتقال من زر «مسودة الإعلان جاهزة (مراجعة)» إلى `/advertising/facebook-ads/create-ad` (`raw_marketing_studio.mp4` جزء 2) — عرض الحقول المعبأة تلقائياً **بدون ضغط نشر حي** | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · هايلايت `#3EC8B7` يمر `R→L` على حقول العنوان والجمهور والميزانية · `swoosh_200ms` @ `31.0s` + `single_click` @ `33.5s` |
| **F — عمق الميزة 3 (تنبيهات ميزانية Meta على واتساب)** | `42.0` | `9.0s` | وكمان فيه تنبيهات الميزانية.<br>تحدد حد الرصيد.<br>توصلك رسالة واتساب فورية.<br>قبل ما الإعلان يقف. | **تنبيه واتساب**<br>**لرصيد Meta** | `/advertising/facebook-ads/budget-alerts` (`raw_marketing_studio.mp4` جزء 3) · شاشة قواعد تنبيه الميزانية + معاينة رسالة واتساب عند انخفاض الرصيد | انتقال `RTL Slide` (`200ms`) · `AST-04` يفعل مفتاح التنبيه فيتحول لـ `#0F8A5F` · شريط رصيد ينسحب `R→L` وتظهر شارة تنبيه `#E2603F` · `soft_tick` @ `45.0s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `51.0` | `8.0s` | **الحد الصريح هنا مهم.**<br>الإنشاء لحملات Meta بس.<br>مش Google ولا TikTok.<br>ومفيش صرف بدون موافقتك.<br>ابدأ بحساب مجاني بدون بطاقة. | **Meta Ads فقط**<br>**بموافقتك الكاملة**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` مع أيقونتي `ShieldCheck` (`#45C28E`) و`Info` (`#FF8A68`) — صفر أسعار، صفر نسب | قطع نظيف (`Clean Cut`) · ظهور سطور الحد الصريح متتابعة `R→L` (`180ms`) · تدرج الصوت نحو النهاية · `soft_tick` @ `54.5s` |
| **H — `AST-02` كارت النهاية** | `59.0` | `3.0s` | اكتب كلمة حملة.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «حملة»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`حملة`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط فاصل `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `59.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_marketing_studio.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS · مفتاح AI نشط داخل `public.ai_keys`).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/advertising/marketing-studio` | فتح محادثة الاستوديو وكتابة بريف عربي واضح (مثلاً: «عايز حملة مبيعات لكولكشن شتوي رجالي في القاهرة والجيزة»). انتظار توليد رد المساعد وظهور كارت **«مسودة الحملة الإعلانية»** (العنوان، النص الأساسي، الجمهور المستهدف، الميزانية المقترحة). | `12–15ث` | التأكد من أن الحساب التجريبي يحتوي مفتاح AI نشط في `public.ai_keys` · عدم إظهار أي أسماء حسابات إعلانية حقيقية أو معرفات `Ad Account ID` حقيقية (تُغطى بـ Blur `12px` إن ظهرت). |
| **2** | `/advertising/marketing-studio` → `/advertising/facebook-ads/create-ad` | الضغط على زر **«مسودة الإعلان جاهزة (مراجعة)»** لفتح ويزارد إنشاء إعلان Meta مع تعبئة الخانات مسبقاً (العنوان، النص، الاستهداف، الميزانية). التمرير البطيء لعرض المسودة فقط ثم التوقف. | `8–10ث` | **تحذير سلامة حرج:** **ممنوع نهائياً** الضغط على «نشر/إطلاق الحملة» أو تفعيل ميزانية حقيقية! يُسجَّل على حساب إعلاني تجريبي/معطّل الدفع فقط. **ممنوع فتح أي تبويب Google Ads أو TikTok Ads.** |
| **3** | `/advertising/facebook-ads/budget-alerts` | فتح صفحة تنبيهات ميزانية Meta، استعراض قاعدة تنبيه الرصيد المنخفض، تفعيل خيار الإشعار عبر واتساب على رقم تجريبي، وإظهار حالة التفعيل الخضراء. | `7–9ث` | **تغطية PII إجبارية:** طمس (Blur) أي رقم هاتف واتساب، بريد إلكتروني، اسم بيزنس مانجر حقيقي، أو آخر `4` أرقام لبطاقة دفع. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F011_D_MarketingStudio_BriefToDraft
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 13.0s (data-start="18.0" data-duration="13.0")
REFERENCE: assets/raw-screens/raw_marketing_studio.mp4 [00:00.0 - 00:13.0]
PALETTE: Day UI capture (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon) framed inside Night Canvas (#081110) with #1C2E2C hairline border. Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Every reveal, progress bar, and slide moves strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp (cubic-bezier(0.16, 1, 0.3, 1)) zoom 1.00 -> 1.14 toward Arabic prompt input box (frames 0-48), hold during typing, then smooth pan-and-settle to 1.08 on the generated Meta Campaign Draft Card (frames 240-320).
SUBJECT: Arabic marketing brief entered in Marketing Studio chat -> structured Meta ad draft card showing headline, ad copy, target audience, and suggested budget (no currency price claims for MaxP).
MOTION:
  - Custom AST-04 cursor (24px #E2603F ring, zero OS arrow) pauses 6f over Send button, clicks (scale 1.0 -> 0.84 -> 1.0 in 6f + 48px fading ring).
  - Thin 2px #E2603F progress bar fills strictly R->L across top of draft card over 24f.
  - Draft card sections highlight sequentially R->L with 1px #013735 border pulse.
CAPTION_OVERLAY (AST-06 inside safe zones):
  - 18.0-24.0s: "اكتب البريف" / "بالعربي" (highlight "بالعربي" in #FF8A68)
  - 24.0-31.0s: "مسودة إعلان" / "كاملة وجاهزة" (highlight "مسودة إعلان" in #3EC8B7)
CONSTRAINTS: No human faces, no stock hands, no OS cursor, no glitch effects, no spin/bounce, zero logo.
```

```text
SHOT: F011_E_CreateAdWizard_SafeReview
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="31.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_marketing_studio.mp4 [00:13.0 - 00:24.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F) with Night caption pill (#081110 @ 0.88 opacity).
RTL_RULE: Strict R->L whip transition and field scan highlights.
CAMERA: RTL whip slide-in (200ms ease-maxp) + 2f white micro-flash (opacity 0.08) into /advertising/facebook-ads/create-ad wizard; slow vertical focus glide over pre-filled fields (scale 1.06).
SUBJECT: Pre-populated Meta Ads creation wizard opened from the draft review button; stops strictly at review state without launching live spend.
MOTION:
  - AST-04 cursor clicks "مسودة الإعلان جاهزة (مراجعة)" pill.
  - Three subtle #3EC8B7 hairline underlines draw R->L (10f each) beneath Headline, Copy, and Audience fields.
  - Clean Lucide ShieldCheck badge ("مراجعة قبل الإطلاق") slides in R->L in top-right safe area.
CAPTION_OVERLAY (AST-06): "افتح الويزارد" / "وراجع بنفسك" (highlight "وراجع بنفسك" in #FF8A68).
CONSTRAINTS: Never show Google/TikTok creation UI; never trigger live paid spend; no OS cursor; no glitch effects.
```

```text
SHOT: F011_F_MetaBudgetAlerts_WhatsApp
FORMAT: 1080x1920 @ 60fps
DURATION: 9.0s (data-start="42.0" data-duration="9.0")
REFERENCE: assets/raw-screens/raw_marketing_studio.mp4 [00:24.0 - 00:33.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #0F8A5F / #E2603F) + Night Toast (#0E1A19, #45C28E Mint).
RTL_RULE: Threshold bar depletes and alert notification slides strictly R->L.
CAMERA: Clean RTL slide (200ms) into /advertising/facebook-ads/budget-alerts; micro punch 1.00 -> 1.08 on WhatsApp alert toggle.
SUBJECT: Meta budget threshold rule toggle + clean Arabic WhatsApp balance alert card (PII numbers blurred).
MOTION:
  - AST-04 clicks WhatsApp alert switch -> toggle fills #0F8A5F in 8f.
  - Budget meter bar sweeps R->L to threshold marker; clean #0E1A19 WhatsApp alert preview slides in R->L with 2px #45C28E left-accent hairline and Lucide Bell icon.
CAPTION_OVERLAY (AST-06): "تنبيه واتساب" / "لرصيد Meta" (highlight "واتساب" in #45C28E, "Meta" in #3EC8B7).
CONSTRAINTS: Blur all phone numbers and ad account IDs; no invented percentages; no glitch effects; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `اكتب فكرة حملة Meta بالعربي واستلم مسودة إعلان كاملة + تنبيه واتساب للرصيد | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  بدل ما تبدأ حملة Meta من صفحة فاضية، اكتب بريفك بالعربي داخل استوديو التسويق في MaxP.
  بتستلم مسودة كاملة (عنوان، نص، جمهور، وميزانية) تفتحها مباشرة في ويزارد Meta وتراجعها قبل الإطلاق.
  ومع تنبيهات الميزانية على واتساب، بتعرف قبل ما الرصيد يخلص والحملة تقف فجأة.
  اكتب كلمة «حملة» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `حملة`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تجرب استوديو التسويق لحملات Meta وتنبيهات الميزانية على واتساب (ضمن منظومة الـ 144 تطبيق اللي فيها 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_011
  لو عندك أي سؤال عن ربط حسابك الإعلاني على Meta ابعتلنا هنا وهنساعدك خطوة بخطوة.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #إعلانات_ميتا #ميديا_باير #التسويق_الرقمي #التجارة_الإلكترونية #إعلانات_فيسبوك #إدارة_المتاجر #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. في الثلث الأيمن كارت شات عربي مصغّر بنص واضح «بريف عربي»، وسهم رفيع بلون Persimmon (`#FF8A68`) يتجه من اليمين لليسار (`R→L`) نحو بطاقة «مسودة إعلان Meta» بإطار Petrol (`#3EC8B7`) وشارة تنبيه واتساب صغيرة (`#45C28E`) في الزاوية اليسرى. نص عربي كبير `IBM Plex Sans Arabic Bold` من كلمتين في الأعلى: **«مسودة Meta»** وتحته بخط أصغر بلون `#FF8A68`: **«ببريف عربي»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S2_F1_011_marketing-studio.md` to build and render the complete MaxP feature video (`62.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F` / `#C92A2A`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero glitch effects, zero spin/bounce.
3. Timeline (`62.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card introducing order-connected marketing + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–31.0s`): Implement `F011_D_MarketingStudio_BriefToDraft` referencing `assets/raw-screens/raw_marketing_studio.mp4` (`00:00–00:13`) with `AST-04` cursor and strict `R->L` bar/highlights.
   - Segment E (`31.0–42.0s`): Implement `F011_E_CreateAdWizard_SafeReview` referencing `raw_marketing_studio.mp4` (`00:13–00:24`) showing `/advertising/facebook-ads/create-ad` pre-filled in review mode ONLY (no live launch).
   - Segment F (`42.0–51.0s`): Implement `F011_F_MetaBudgetAlerts_WhatsApp` referencing `raw_marketing_studio.mp4` (`00:24–00:33`) showing `/advertising/facebook-ads/budget-alerts` + blurred PII + WhatsApp alert preview.
   - Segment G (`51.0–59.0s`): Explicit Limit (`الحد الصريح`) Night card stating Meta Ads only (no Google/TikTok campaign creation), user approval required before spend, and "حساب مجاني بدون بطاقة".
   - Segment H (`59.0–62.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"حملة"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S2_F1_011_marketing-studio_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
