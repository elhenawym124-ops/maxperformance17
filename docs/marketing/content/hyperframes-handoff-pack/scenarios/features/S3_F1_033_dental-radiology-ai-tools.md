# `S3_F1_033` — أدوات معامل الأسنان ومراكز الأشعة بالـ AI (3D + Zirconia Lot + DICOM + CAT1–3 + OCR البطاقة)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S3_F1_033_dental-radiology-ai-tools` |
| **ملف الرندر النهائي** | `S3_F1_033_dental-radiology-ai-tools_v1.mp4` |
| **الموسم (Season)** | الموسم الثالث (`Season 3`) |
| **الشريحة المستهدفة (Segment)** | `S3` — معامل الأسنان المتقدمة ومراكز الأشعة التشخيصية والعيادات الطبية |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_dental_radiology_ai.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/dental-lab/cases/:id` (عارض `3D` + مخطط `Odontogram` + تتبع تشغيلة `Zirconia Lot`) + `/radiology/study/:studyId` (عارض `DICOM` + مسودة تقرير AI + تنبيهات الحالات الحرجة `CAT1–3` + قراءة البطاقة المصرية `OCR`) |
| **الأرقام المعتمدة المستخدمة** | `3` (درجات الحالات الحرجة `CAT1–3`) · `12` (ثانية المونتاج الثابت `AST-01`) |
| **الكلمة المفتاحية (Keyword CTA)** | **`طبي`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_033` |
| **تحذير خصوصية ومصداقية (PII & CLINICAL SAFETY)** | **صفر بيانات مرضى حقيقية! استخدم صور DICOM ونماذج STL وبطاقة رقم قومي وهمية مصممة للديمو فقط مع Blur `14px` على أي اسم أو رقم قومي أو تاريخ ميلاد. ممنوع نهائياً ادعاء تشخيص طبي تلقائي — مسودة الـ AI أداة مساعدة والطبيب هو المعتمد النهائي.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط تقدم `R→L` بلون Persimmon (`#FF8A68`). **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + نقرة `single_click` واحدة فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(القوة التقنية الطبية — توصية أولى)* | **عارض DICOM و3D**<br>**ومسودة تقرير AI** | بتدير مركز أشعة أو معمل أسنان؟<br>عارض DICOM و3D جوه النظام.<br>ومسودة تقرير جاهزة للطبيب. | خط مسح طبي رفيع `#3EC8B7` يتحرك `R→L` فوق إطارين نظيفين (`3D Dental` + `DICOM`) على `#0E1A19`. |
| **Hook B** *(زاوية الحالات الحرجة والتسجيل السريع)* | **تنبيه حالات CAT1–3**<br>**وقراءة البطاقة OCR** | التسجيل البطيء والتقارير المتأخرة؟<br>قراءة البطاقة المصرية بالـ OCR.<br>وتنبيه فوري للحالات الحرجة. | بطاقة `OCR` تنزلق `R→L` مع شارة تصنيف `CAT1` بلون `#C92A2A` وشارة `CAT3` بلون `#3EC8B7`. |
| **Hook C** *(زاوية تتبع خامة الزيركونيا)* | **تتبع خامة Zirconia**<br>**ورقم التشغيلة كامل** | في معمل الأسنان التتبع أساسي.<br>عارض 3D ومخطط Odontogram.<br>وتتبع رقم تشغيلة الزيركونيا. | أيقونة Lucide `ScanLine` بلون `#3EC8B7` تمسح شريط `Lot #` بحركة `R→L` مع لمعة `#FF8A68`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط ومسح وحركة `RTL (R→L)` حصراً · ألوان Petrol & Persimmon فقط · صفر لوجو قبل `AST-02` · صفر صور مرضى أو بطاقات حقيقية.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | بتدير مركز أشعة أو معمل أسنان؟<br>عارض DICOM و3D جوه النظام.<br>ومسودة تقرير جاهزة للطبيب. | **DICOM و3D**<br>**ومسودة تقرير AI** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `Activity` بلون `#3EC8B7` | خط مسح `#3EC8B7` يمر `R→L` (`220ms`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | الأدوات الطبية المتقدمة دي.<br>مربوطة بنفس الحجز والخزنة.<br>شوف الأساس الأول. | **أدوات طبية متقدمة**<br>**على نفس المنظومة** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار أفقي `R→L` يقود لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (معمل الأسنان: 3D + Odontogram + Zirconia Lot)** | `18.0` | `11.0s` | في ملف حالة معمل الأسنان.<br>تلف النموذج الـ 3D بسلاسة.<br>تحدد السن على الـ Odontogram.<br>وتربط الحالة برقم تشغيلة الزيركونيا.<br>تتبع جودة كامل لكل قرص. | **3D وOdontogram**<br>**وتتبع Zirconia Lot** | `/dental-lab/cases/:id` (`raw_dental_radiology_ai.mp4` جزء 1) · تدوير نموذج الأسنان 3D + تحديد سن على Odontogram + حقل ربط رقم تشغيلة `Zirconia Lot` | زووم ناعم `1.00 → 1.12` على عارض الـ 3D · خط مسح `#3EC8B7` يتحرك `R→L` (`14f`) · `AST-04` ينقر سن الـ Odontogram ثم رقم الـ `Lot` فيتحدد بـ `#E2603F` · `single_click` @ `22.0s` + `soft_tick` @ `26.5s` |
| **E — عمق الميزة 2 (الأشعة: DICOM + مسودة التقرير بالـ AI)** | `29.0` | `11.0s` | وفي شاشة دراسة الأشعة.<br>عارض DICOM مدمج في المتصفح.<br>تكتب تركيز الفحص السريع.<br>فيجهزلك مسودة تقرير بالذكاء الاصطناعي.<br>الطبيب يراجعها ويعتمدها بسهولة. | **عارض DICOM**<br>**ومسودة تقرير AI** | `/radiology/study/:studyId` (`raw_dental_radiology_ai.mp4` جزء 2) · استعراض شرائح DICOM التجريبية + `RadiologyReportAiDraftSection` (توليد مسودة نصية قابلة للتعديل والتوقيع) | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · `AST-04` يضغط «توليد مسودة» ← شريط `#013735` يمتلئ `R→L` وتظهر المسودة في المحرر · `swoosh_200ms` @ `29.0s` + `single_click` @ `34.2s` |
| **F — عمق الميزة 3 (الحالات الحرجة CAT1–3 + OCR البطاقة المصرية)** | `40.0` | `10.0s` | ومعاهم تصنيف الحالات الحرجة.<br>`CAT1` لحد `CAT3` لتنبيه فوري.<br>وعند الاستقبال قراءة البطاقة المصرية.<br>بالـ OCR تملى بيانات المريض.<br>في ثواني بدون غلطات كتابة. | **تنبيه CAT1–3**<br>**وOCR البطاقة المصرية** | `/radiology/study/:studyId` + شاشة استقبال الأشعة (`raw_dental_radiology_ai.mp4` جزء 3) · شارة تصنيف الحالات الحرجة `CAT1 / CAT2 / CAT3` + مسح نموذج بطاقة تجريبية وهمية بـ OCR لتعبئة الخانات | انتقال `RTL Slide` (`200ms`) · ثلاث شارات `CAT1–3` تصطف `R→L` (`#C92A2A` / `#B26A00` / `#3EC8B7`) · خط مسح `#45C28E` يمر `R→L` فوق نموذج بطاقة تجريبية مطموسة ليملأ الحقول · `single_click` @ `43.0s` + `soft_tick` @ `47.5s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا حاسم.**<br>مسودة الـ AI أداة مساعدة بس.<br>مش تشخيص طبي تلقائي أبداً.<br>التوقيع والقرار دايماً للطبيب المختص.<br>ابدأ بحساب مجاني بدون بطاقة. | **أداة مساعدة فقط**<br>**القرار للطبيب المختص**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح الطبي» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` مع أيقونة `ShieldAlert` (`#FF8A68`) و`Stethoscope` (`#45C28E`) — تشديد صريح على أن الاعتماد السريري للطبيب فقط | قطع نظيف (`Clean Cut`) · ظهور السطور متتابعة `R→L` (`180ms`) · `soft_tick` @ `53.8s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة طبي.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «طبي»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`طبي`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط فاصل `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_dental_radiology_ai.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` للوحة والوضع الداكن المخصص لعارض DICOM · بدون مؤشر نظام OS · بيانات وملفات DICOM/STL وبطاقة وهمية بالكامل).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/dental-lab/cases/:id` | فتح حالة معمل أسنان تجريبية: تدوير الـ **3D Viewer** لنموذج STL تجريبي، تحديد سن على الـ **Odontogram**، ثم إظهار حقل ربط **Zirconia Lot** (رقم التشغيلة والقرص). | `10–12ث` | **حماية طبية:** أسماء مريض وطبيب وهمية بالكامل · صفر صور مرضى حقيقية. |
| **2** | `/radiology/study/:studyId` | فتح دراسة أشعة DICOM مفتوحة المصدر/تجريبية في العارض، التمرير البطيء على الشرائح، ثم فتح قسم **AI Report Draft** وتوليد مسودة أولية مع بقاء حالة التقرير «في انتظار مراجعة وتوقيع الطبيب». | `10–12ث` | **أمان سريري وPII:** استخدام ملف DICOM تدريبي خالٍ من بيانات المرضى (`Anonymized Phantom`) · عدم إظهار توقيع أو ترخيص طبيب حقيقي · عدم ادعاء تشخيص آلي. |
| **3** | `/radiology/study/:studyId` (تنبيهات `CAT1–3` + `OCR`) | إظهار قائمة تصنيف الحالات الحرجة **`CAT1` / `CAT2` / `CAT3`**، ثم لقطة سريعة لميزة **Egyptian ID Card OCR** باستخدام نموذج بطاقة ديمو وهمية مطموسة تملأ خانات الاسم والبيانات تلقائياً. | `9–10ث` | **تحذير PII أقصى درجة:** **ممنوع تماماً** تصوير بطاقة رقم قومي حقيقية! استخدم بطاقة ديمو مصممة بأرقام أصفار/وهمية مع Blur `14px` فوق خانة الرقم القومي والصورة. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F033_D_DentalLab_3D_ZirconiaLot
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_dental_radiology_ai.mp4 [00:00.0 - 00:11.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #3EC8B7 Night Petrol) framed inside Night Canvas (#081110). Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Scan beam, tooth callout, and Zirconia lot badge highlight move strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.12 on /dental-lab/cases/:id 3D STL viewer, smoothly gliding to Odontogram selection and Zirconia Lot tracking code.
SUBJECT: Dental lab case workspace uniting interactive 3D viewer, Odontogram tooth chart, and traceable Zirconia disc lot number.
MOTION:
  - Subtle 2px #3EC8B7 vertical scan line sweeps R->L over the 3D model (14f).
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) clicks selected tooth -> #E2603F highlight locks on Odontogram, then highlights the IBM Plex Mono Zirconia Lot ID R->L.
CAPTION_OVERLAY (AST-06 inside safe zones): "3D وOdontogram" / "وتتبع Zirconia Lot" (highlight "Zirconia Lot" in #FF8A68).
CONSTRAINTS: Synthetic demo case only; no real patient data; no OS cursor; no faces/hands; no glitch effects; zero logo.
```

```text
SHOT: F033_E_Radiology_DICOM_AiDraft
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_dental_radiology_ai.mp4 [00:11.0 - 00:22.0]
PALETTE: Night/Clinical DICOM frame (#081110 / #0E1A19 / #3EC8B7 / #FF8A68 / #45C28E) harmonized strictly with Petrol & Persimmon tokens.
RTL_RULE: Whip slide, draft generation progress bar, and awaiting-physician-sign badge move strictly Right-to-Left (R->L).
CAMERA: RTL whip slide (200ms) + 2f white micro-flash (opacity 0.08) into /radiology/study/:studyId; steady 1.08 framing splitting attention between DICOM slice scroll and AI Report Draft editor.
SUBJECT: In-browser DICOM study viewer paired with an assistive AI Report Draft panel clearly marked as awaiting physician review and sign-off.
MOTION:
  - AST-04 clicks Generate AI Draft -> thin 2px #3EC8B7 bar fills R->L in 18f, revealing structured Arabic/medical draft text.
  - Clean Lucide FileCheck pill ("بانتظار مراجعة الطبيب") slides in R->L with #45C28E border.
CAPTION_OVERLAY (AST-06): "عارض DICOM" / "ومسودة تقرير AI" (highlight "DICOM" in #3EC8B7, "مسودة تقرير" in #FF8A68).
CONSTRAINTS: Anonymized phantom DICOM only; never claim autonomous medical diagnosis; no OS cursor; no glitch effects; zero logo.
```

```text
SHOT: F033_F_Radiology_CAT13_EgyptianOCR
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_dental_radiology_ai.mp4 [00:22.0 - 00:32.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #C92A2A / #B26A00 / #0F8A5F) + Night Canvas frame (#081110).
RTL_RULE: Critical findings badges (CAT1–3) and OCR scan sweep animate strictly Right-to-Left (R->L).
CAMERA: Clean RTL slide (200ms) showcasing Critical Findings severity selector (`CAT1`, `CAT2`, `CAT3`) then gliding to Egyptian ID Card OCR auto-fill intake form (fully synthetic blurred dummy card).
SUBJECT: Radiology critical findings escalation tiers (`CAT1–3`) plus Egyptian ID Card OCR accelerating patient intake without typos.
MOTION:
  - Three severity pills (`CAT1`, `CAT2`, `CAT3`) stagger in R->L (6f each) with #C92A2A, #B26A00, #3EC8B7 accents.
  - Thin 2px #45C28E OCR beam sweeps R->L across the blurred dummy ID card (14f), populating intake fields cleanly.
CAPTION_OVERLAY (AST-06): "تنبيه CAT1–3" / "وOCR البطاقة المصرية" (highlight "CAT1–3" in #FF8A68, "OCR" in #45C28E).
CONSTRAINTS: Strictly dummy ID card with heavy PII blur; zero real patient data; zero invented percentages; no OS cursor; no glitch effects; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `أدوات معامل الأسنان ومراكز الأشعة: عارض 3D وZirconia Lot + DICOM ومسودة AI وOCR البطاقة | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  لمعامل الأسنان ومراكز الأشعة اللي عايزة شغل دقيق وسريع في نفس المنظومة، شوف أدوات MaxP الطبية.
  في معمل الأسنان: عارض 3D ومخطط Odontogram وتتبع كامل لرقم تشغيلة خامة الـ Zirconia.
  وفي الأشعة: عارض DICOM ومسودة تقرير مساعدة بالـ AI لمراجعة الطبيب، مع تنبيهات CAT1–3 وقراءة البطاقة المصرية OCR.
  اكتب كلمة «طبي» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة وتفعل وحدات مجالك بس.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `طبي`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تجرب أدوات معامل الأسنان (3D + Odontogram + Zirconia Lot) ومراكز الأشعة (DICOM + مسودة AI + CAT1–3 + OCR البطاقة):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_033
  ابعتلنا هنا تخصص المركز أو المعمل وهنساعدك تفعّل الوحدات المناسبة ليك بس.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #مراكز_الأشعة #معامل_الأسنان #DICOM #تكنولوجيا_طبية #إدارة_العيادات #زيركونيا #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية أو صور مرضى حقيقية. تقسيم نظيف بحد `#1C2E2C`: الجانب الأيمن يعرض خطاً هندسياً لنموذج أسنان 3D بلون `#3EC8B7` وشارة `Zirconia Lot`، والجانب الأيسر يعرض إطار عارض `DICOM` هندسي نظيف مع شارات `CAT1–3` (`#FF8A68`) وشارة `OCR` (`#45C28E`). عنوان علوي كبير `IBM Plex Sans Arabic Bold`: **«DICOM و3D»** والسطر الثاني بلون `#FF8A68`: **«في نظام واحد»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S3_F1_033_dental-radiology-ai-tools.md` to build and render the complete MaxP feature video (`60.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs/codes only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F` / `#B26A00` / `#C92A2A`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero glitch effects, zero spin/bounce.
3. Timeline (`60.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card linking specialized medical tools to the unified booking & treasury core + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–29.0s`): Implement `F033_D_DentalLab_3D_ZirconiaLot` referencing `assets/raw-screens/raw_dental_radiology_ai.mp4` (`00:00–00:11`) showing `/dental-lab/cases/:id` (3D Viewer + Odontogram + Zirconia Lot tracking).
   - Segment E (`29.0–40.0s`): Implement `F033_E_Radiology_DICOM_AiDraft` referencing `raw_dental_radiology_ai.mp4` (`00:11–00:22`) showing `/radiology/study/:studyId` (DICOM viewer + assistive AI Report Draft awaiting physician sign-off).
   - Segment F (`40.0–50.0s`): Implement `F033_F_Radiology_CAT13_EgyptianOCR` referencing `raw_dental_radiology_ai.mp4` (`00:22–00:32`) showing Critical Findings `CAT1–3` alerts and Egyptian ID Card OCR on a blurred synthetic dummy card.
   - Segment G (`50.0–57.0s`): Explicit Limit (`الحد الصريح`) Night card emphasizing AI draft & OCR are assistive workflow tools only—zero autonomous medical diagnosis; final clinical sign-off is strictly by the specialist physician + "حساب مجاني بدون بطاقة".
   - Segment H (`57.0–60.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"طبي"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands, zero autonomous clinical diagnosis claims. Heavy PII blur on all dummy ID/patient fields.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S3_F1_033_dental-radiology-ai-tools_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
