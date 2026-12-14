# `S2_F1_025` — نماذج العملاء الذكية بـ FB Pixel + مدونة SEO بالـ Schema + صفحة روابط البايو (`Link-in-Bio`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S2_F1_025_pixel-forms-blog-bio` |
| **ملف الرندر النهائي** | `S2_F1_025_pixel-forms-blog-bio_v1.mp4` |
| **الموسم (Season)** | الموسم الثاني (`Season 2`) |
| **الشريحة المستهدفة (Segment)** | `S2` — شركات الخدمات، الوكالات، الميديا بايرز، وأصحاب المتاجر اللي بتجمع Leads ومحتوى SEO |
| **المدة الكلية (Duration)** | `58.0s` (`3480` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`55.0–58.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_pixel_forms_blog_bio.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/admin/forms` & `/forms/:slug` → `/leads/pipeline` + `/articles` + `/company-links/:token` |
| **الأرقام المعتمدة المستخدمة** | `3` (قنوات جذب مدمجة: نماذج ببيكسل · مدونة SEO · صفحة روابط بايو) · `9` (مراحل كانبان الليدز) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM) |
| **الكلمة المفتاحية (Keyword CTA)** | **`نماذج`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_025` |
| **تحذير مصداقية حرج (CRITICAL TRUTH GUARD)** | **صفر نسب مئوية مخترعة لترتيب جوجل أو تحويل النماذج · صفر أسعار اشتراك · تصدر نتائج البحث يعتمد على جودة المحتوى والمنافسة، وتتبع FB Pixel يحتاج إدخال معرف Pixel ID الخاص بك.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط `R→L` بلون `#FF8A68`. **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + `single_click` واحد فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(ألم تشتت الـ Leads — توصية أولى)* | **نموذج بـ FB Pixel**<br>**يدخل الـ CRM فوراً** | لسه بتاخد بيانات العملاء من فورم خارجي؟<br>اعمل نموذج بـ FB Pixel.<br>والعميل ينزل كانبان الليدز فوراً. | بطاقة نموذج على `#0E1A19` يخرج منها مسار `#FF8A68` يتحرك `R→L` لبطاقة Lead خضراء `#45C28E`. |
| **Hook B** *(زاوية 3 أدوات في نظام واحد)* | **نماذج · مدونة · بايو**<br>**بدل `3` اشتراكات** | بتدفع لأداة فورمز وأداة بايو ومدونة؟<br>التلاتة موجودين جوه MaxP.<br>ومربوطين بمبيعاتك مباشرة. | كبسولة `AST-03` (`3`) بالـ `tabular-nums` تصعد مع شريط `#3EC8B7` يمتد `R→L`. |
| **Hook C** *(زاوية مدونة SEO ورابط البايو)* | **مدونة SEO منظمة**<br>**ورابط بايو موحد** | عايز عملاء من جوجل وبايو السوشيال؟<br>مقالات بالـ FAQ والـ Schema.<br>وصفحة روابط واحدة لكل قنواتك. | شارتا `FAQ Schema` و`Link-in-Bio` تنزلقان `R→L` فوق Night Canvas `#081110`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `58.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | لسه بتاخد بيانات العملاء من فورم خارجي؟<br>اعمل نموذج بـ FB Pixel.<br>والعميل ينزل كانبان الليدز فوراً. | **نموذج بـ FB Pixel**<br>**يدخل الـ CRM فوراً** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `FileText` بلون `#3EC8B7` | دخول البطاقة `R→L` (`220ms`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | جذب العميل أول خطوة.<br>الأهم تتابعه لحد البيع.<br>شوف الرحلة الأول. | **من الزائر**<br>**لعميل فعلي** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار `R→L` يمهد لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (نماذج بـ FB Pixel → كانبان الليدز)** | `18.0` | `10.0s` | أول أداة: النماذج الذكية.<br>تضيف حقولك وتحط الـ FB Pixel.<br>تشارك رابط النموذج.<br>وأي عميل يسجل.<br>ينزل كارت في كانبان الليدز. | **نموذج بـ Pixel**<br>**← كانبان الليدز** | `/admin/forms` + `/forms/:slug` → `/leads/pipeline` (`raw_pixel_forms_blog_bio.mp4` جزء 1) · إنشاء نموذج مع حقل `Pixel ID` ونسخ رابط `/forms/:slug` ثم ظهور التسجيل ككارت داخل `/leads/pipeline` | زووم ناعم `1.00 → 1.14` على حقل `FB Pixel` وزر النسخ · `AST-04` ينقر الرابط ← ينزلق كارت Lead جديد داخل `/leads/pipeline` بحركة `R→L` وإطار `#0F8A5F` · `single_click` @ `21.0s` + `soft_tick` @ `25.5s` |
| **E — عمق الميزة 2 (مدونة الـ SEO بالـ FAQ والـ Schema)** | `28.0` | `10.0s` | تاني أداة: مدونة الـ SEO.<br>تكتب مقالاتك جوه النظام.<br>وتضيف أسئلة FAQ وبيانات Schema.<br>عشان محركات البحث تفهم محتواك.<br>ويظهر للعملاء بسهولة. | **مدونة SEO**<br>**مع FAQ وSchema** | `/articles` (`raw_pixel_forms_blog_bio.mp4` جزء 2) · لوحة المقالات + محرر المقال مع قسم الأسئلة الشائعة (`FAQ`) وبيانات الـ `Schema` المنظمة | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · هايلايت `#3EC8B7` يمر `R→L` فوق حقول عنوان SEO والـ `FAQ/Schema` · `swoosh_200ms` @ `28.0s` + `single_click` @ `34.0s` |
| **F — عمق الميزة 3 (صفحة روابط البايو `Link-in-Bio`)** | `38.0` | `10.0s` | تالت أداة: صفحة روابط البايو.<br>تحط فيها متجرك ونماذجك.<br>وواتساب وكل حساباتك.<br>في رابط واحد خفيف وسريع.<br>تشاركه في بايو كل منصة. | **رابط بايو واحد**<br>**لكل قنواتك** | `/company-links/:token` (`raw_pixel_forms_blog_bio.mp4` جزء 3) · صفحة روابط الشركة على الموبايل (`Link-in-Bio`) تجمع أزرار المتجر والنموذج والمدونة وواتساب | انتقال `RTL Slide` (`200ms`) · بطاقات الأزرار تضيء بالتتابع `R→L` بخط `#E2603F` · `AST-04` ينقر زر النموذج فيفتح بسلاسة · `clean_coin` @ `45.5s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `48.0` | `7.0s` | **الحد الصريح هنا واضح.**<br>تتبع الإعلانات محتاج Pixel ID بتاعك.<br>وتصدر جوجل بيعتمد على محتواك.<br>مفيش وعود بنتايج بحث ثابتة.<br>ابدأ بحساب مجاني بدون بطاقة. | **أدوات جذب كاملة**<br>**بشفافية تامة**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` + أيقونة `Info` (`#FF8A68`) و`CheckCircle2` (`#45C28E`) — صفر نسب مخترعة أو أسعار | قطع نظيف (`Clean Cut`) · ظهور السطور متتابعة `R→L` (`180ms`) · `soft_tick` @ `51.5s` |
| **H — `AST-02` كارت النهاية** | `55.0` | `3.0s` | اكتب كلمة نماذج.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «نماذج»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`نماذج`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `55.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_pixel_forms_blog_bio.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS · بيانات ديمو وهمية).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/admin/forms` ثم `/forms/:slug` ثم `/leads/pipeline` | عرض منشئ النماذج وإدخال `FB Pixel ID` تجريبي، فتح الرابط العام `/forms/:slug` وإرسال تسجيل وهمي، ثم إظهار وصول الكارت مباشرة داخل `/leads/pipeline`. | `10–11ث` | **طمس PII إلزامي:** استخدام رقم `Pixel ID` وهمي، وطمس (Blur `12px`) أي أرقام هواتف أو إيميلات في بطاقات `/leads/pipeline`. |
| **2** | `/articles` | فتح لوحة المقالات ومدونة SEO، استعراض مقال منشور وإظهار حقول الـ `SEO` وقسم `FAQ` وبنية `Schema` المدمجة. | `9–10ث` | استخدام مقال ديمو تعريفي فقط بدون أي علامات تجارية لعملاء حقيقيين. |
| **3** | `/company-links/:token` | فتح صفحة روابط البايو (`Link-in-Bio`) في معاينة الموبايل النظيفة، واستعراض الأزرار الموحدة (المتجر، النموذج، المدونة، التواصل). | `9–10ث` | طمس (Blur `12px`) لرمز `:token` في شريط العنوان إن ظهر، وأي رقم واتساب حقيقي في الروابط. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F025_D_PixelForms_ToPipeline
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 10.0s (data-start="18.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_pixel_forms_blog_bio.mp4 [00:00.0 - 00:10.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) inside Night Canvas (#081110) frame. Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Form-to-CRM flow lines, field highlights, and new lead card arrival animate strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.14 onto the FB Pixel ID field inside /admin/forms, then clean cut to /forms/:slug submission and /leads/pipeline column.
SUBJECT: Smart lead capture form configured with Facebook Pixel feeding submissions directly into the CRM leads pipeline.
MOTION:
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) copies /forms/:slug link -> 2px #E2603F connector sweeps R->L.
  - New demo lead card slides R->L into the first column of /leads/pipeline with a #0F8A5F border pulse (10f).
CAPTION_OVERLAY (AST-06 inside safe zones): "نموذج بـ Pixel" / "← كانبان الليدز" (highlight "Pixel" in #3EC8B7, "كانبان الليدز" in #45C28E).
CONSTRAINTS: Blur real Pixel IDs, phone numbers, and emails; zero invented conversion percentages; no faces/hands; no OS cursor; zero logo.
```

```text
SHOT: F025_E_SEOBlog_FAQSchema
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="28.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_pixel_forms_blog_bio.mp4 [00:10.0 - 00:20.0]
PALETTE: Day UI (#F4F6F5 / #FFFFFF / #013735 / #E2603F / #0F8A5F) framed in Night Canvas (#081110).
RTL_RULE: Whip transition and SEO/Schema badge reveals move strictly R->L.
CAMERA: RTL whip slide (200ms ease-maxp) + 2f white micro-flash (opacity 0.08) into /articles; steady 1.08 focus over article editor and FAQ/Schema structured section.
SUBJECT: Built-in SEO blog articles supporting structured FAQ items and Schema metadata.
MOTION:
  - Subtle 1px #3EC8B7 underline draws R->L beneath the SEO title and FAQ Schema block.
  - Clean Lucide Code2 + CheckCircle2 pill ("FAQ / Schema") slides in R->L inside safe area.
CAPTION_OVERLAY (AST-06): "مدونة SEO" / "مع FAQ وSchema" (highlight "SEO" in #3EC8B7, "FAQ وSchema" in #FF8A68).
CONSTRAINTS: Never promise fixed Google rankings; zero invented traffic percentages; no OS cursor; zero logo.
```

```text
SHOT: F025_F_LinkInBio_CompanyLinks
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="38.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_pixel_forms_blog_bio.mp4 [00:20.0 - 00:30.0]
PALETTE: Day UI (#FFFFFF / #013735 / #E2603F / #0F8A5F) + Night caption pill (#081110 @ 0.88 opacity).
RTL_RULE: Link button focus highlights sweep strictly R->L.
CAMERA: Clean RTL slide (200ms) into mobile view of /company-links/:token; gentle 1.06 scale spotlighting stacked brand links.
SUBJECT: Branded Link-in-Bio page uniting storefront, lead form, SEO articles, and contact buttons under one shareable link.
MOTION:
  - 2px #E2603F hairline traces R->L beneath the top 3 bio buttons sequentially (8f each).
  - AST-04 clicks the Lead Form link button -> crisp #0F8A5F active state feedback.
CAPTION_OVERLAY (AST-06): "رابط بايو واحد" / "لكل قنواتك" (highlight "رابط بايو واحد" in #FF8A68).
CONSTRAINTS: Blur token URL string and any phone numbers; no OS cursor; no faces/hands; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `نماذج عملاء بـ FB Pixel تدخل الـ CRM فوراً + مدونة SEO بالـ Schema + صفحة روابط البايو | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  بدل ما تدفع اشتراك منفصل لأداة نماذج، واشتراك لرابط البايو، ومنصة منفصلة للمدونة — التلاتة مدمجين في MaxP.
  اعمل نماذج ذكية بـ FB Pixel وأي عميل يسجل ينزل فوراً ككارت جاهز للمتابعة جوه كانبان الليدز.
  ومعاها مدونة SEO بالـ FAQ والـ Schema، وصفحة Link-in-Bio موحدة لكل قنواتك في رابط واحد.
  اكتب كلمة «نماذج» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `نماذج`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تعمل نماذج العملاء المربوطة بـ FB Pixel وكانبان الليدز، مع مدونة SEO وصفحة روابط البايو (ضمن منظومة الـ 144 تطبيق اللي فيها 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_025
  لو محتاج مساعدة في تجهيز أول نموذج وربطه بالـ Pixel ابعتلنا هنا وهنوضحلك خطوة بخطوة.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #جمع_العملاء #FB_Pixel #مدونة_SEO #رابط_البايو #CRM #التسويق_الرقمي #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. ثلاث بطاقات مترابطة أفقياً من اليمين لليسار (`R→L`) بإطار `#1C2E2C`: بطاقة نموذج `FB Pixel` (`#3EC8B7`) ← بطاقة `FAQ Schema` (`#45C28E`) ← بطاقة `Link-in-Bio` (`#FF8A68`). عنوان علوي `IBM Plex Sans Arabic Bold`: **«نماذج + SEO»** والسطر الثاني بلون `#FF8A68`: **«ورابط البايو»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S2_F1_025_pixel-forms-blog-bio.md` to build and render the complete MaxP feature video (`58.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero distortion/glitch effects, zero spin/bounce.
3. Timeline (`58.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card connecting lead capture to full sales follow-up + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–28.0s`): Implement `F025_D_PixelForms_ToPipeline` referencing `assets/raw-screens/raw_pixel_forms_blog_bio.mp4` (`00:00–00:10`) showing `/admin/forms`, `/forms/:slug`, and lead arrival in `/leads/pipeline`.
   - Segment E (`28.0–38.0s`): Implement `F025_E_SEOBlog_FAQSchema` referencing `raw_pixel_forms_blog_bio.mp4` (`00:10–00:20`) showing `/articles` SEO blog with FAQ and Schema metadata.
   - Segment F (`38.0–48.0s`): Implement `F025_F_LinkInBio_CompanyLinks` referencing `raw_pixel_forms_blog_bio.mp4` (`00:20–00:30`) showing `/company-links/:token` mobile Link-in-Bio page with blurred token/phones.
   - Segment G (`48.0–55.0s`): Explicit Limit (`الحد الصريح`) Night card clarifying FB Pixel requires user's own Pixel ID and SEO ranking depends on content quality/competition (zero fixed ranking promises), plus "حساب مجاني بدون بطاقة".
   - Segment H (`55.0–58.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"نماذج"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Only approved numbers `3` and `9` (plus `AST-01` 12s) in copy. Zero prices, zero trial-day claims, zero refund/promise claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands. Blur all Pixel IDs, tokens, emails, and phone numbers.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S2_F1_025_pixel-forms-blog-bio_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
