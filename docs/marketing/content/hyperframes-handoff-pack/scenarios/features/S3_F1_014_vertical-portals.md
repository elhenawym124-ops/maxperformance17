# `S3_F1_014` — البوابات المتخصصة للقطاعات (ولي الأمر + معمل الأسنان 3D + حجوزات العيادات والطبيب والمريض)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S3_F1_014_vertical-portals` |
| **ملف الرندر النهائي** | `S3_F1_014_vertical-portals_v1.mp4` |
| **الشريحة المستهدفة (Segment)** | `S3` — قطاع الخدمات: الأكاديميات التعليمية، معامل الأسنان، والعيادات والمراكز الطبية |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_vertical_portals.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/parent` (بوابة ولي الأمر) + `/dental-lab/cases/:id` & `/dental-portal` (معمل الأسنان 3D + Odontogram) + `/admin/booking/appointments` & `/doctor` & `/patient` (العيادات والحجوزات) |
| **الأرقام المعتمدة المستخدمة** | `144` (تطبيق في المنصة) · `23` (تطبيق مجاني) · `12` (ثانية المونتاج) |
| **الكلمة المفتاحية (Keyword CTA)** | **`بوابة`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_014` |
| **تحذير خصوصية ومصداقية (PII & TRUTH GUARD)** | **كل بيانات الطلاب والمرضى والحالات السنية في التسجيل يجب أن تكون وهمية بالكامل مع Blur إضافي على أي أرقام تواصل أو ملفات طبية. ممنوع ادعاء تشخيص طبي تلقائي بالذكاء الاصطناعي.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط `R→L` بلون `#FF8A68`. **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + `single_click` واحد فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(كسر الصورة النمطية — توصية أولى)* | **MaxP مش متاجر بس**<br>**بوابات لقطاع الخدمات** | فاكر إن MaxP للمتاجر بس؟<br>شوف بوابات التعليم.<br>ومعامل الأسنان والعيادات. | 3 أيقونات Lucide نظيفة (`GraduationCap` · `ScanLine` · `Stethoscope`) تصطف `R→L` بلون `#3EC8B7` وخط `#FF8A68`. |
| **Hook B** *(زاوية معمل الأسنان 3D)* | **عارض أسنان 3D**<br>**ومخطط سن كامل** | شغلك معمل أسنان أو عيادة؟<br>اعرض الحالة 3D.<br>وتابعها من بوابة الطبيب. | إطار معاينة `Odontogram` و3D Viewer يفتح بمسح ضوئي رفيع `#3EC8B7` من اليمين لليسار (`R→L`). |
| **Hook C** *(زاوية الأكاديميات والعيادات)* | **بوابة لولي الأمر**<br>**وبوابة لكل مريض** | عميلك بيسألك على المواعيد والفواتير؟<br>اديله بوابته الخاصة.<br>يتابع ويدفع أونلاين بنفسه. | بطاقتا بوابة متداخلتان على `#0E1A19` تنزلقان `R→L` مع لمعة زر `#45C28E`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر لوجو قبل `AST-02` · صفر بيانات مرضى أو طلاب حقيقية.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | فاكر إن MaxP للمتاجر بس؟<br>شوف بوابات التعليم.<br>ومعامل الأسنان والعيادات. | **MaxP مش متاجر بس**<br>**بوابات لكل قطاع** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونات Lucide (`GraduationCap`, `Layers`, `Stethoscope`) بلون `#3EC8B7` | دخول الأيقونات والبطاقة `R→L` (`220ms`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | نفس نظام التشغيل القوي.<br>اللي بيدير الرسائل والخزنة.<br>شوف الأساس الأول. | **نفس الأساس**<br>**لكل القطاعات** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار أفقي `R→L` يقود لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (بوابة ولي الأمر — التعليم والأكاديميات)** | `18.0` | `11.0s` | أول مثال قطاع التعليم.<br>دي بوابة ولي الأمر.<br>بيتابع حضور ابنه ودرجاته.<br>ويشوف الأقساط المستحقة.<br>ويدفعها أونلاين من مكانه. | **بوابة ولي الأمر**<br>**حضور ودرجات وأقساط** | `/parent` (`/parent/dashboard`, `/parent/children`, `/parent/wallet` في `raw_vertical_portals.mp4` جزء 1) · كروت الحضور والدرجات + شاشة سداد الأقساط أونلاين | زووم ناعم `1.00 → 1.12` على بطاقة حضور ودرجات الطالب · شريط تقدم الحضور يمتلئ `R→L` بلون `#0F8A5F` · `AST-04` ينقر تبويب الأقساط · `single_click` @ `21.5s` + `soft_tick` @ `26.2s` |
| **E — عمق الميزة 2 (معمل الأسنان — عارض 3D + مخطط Odontogram)** | `29.0` | `11.0s` | تاني مثال معامل الأسنان.<br>جوه ملف الحالة نفسه.<br>عارض ثلاثي الأبعاد للأسنان.<br>مع مخطط `Odontogram` تفاعلي.<br>وبوابة خاصة لكل دكتور. | **معمل أسنان 3D**<br>**ومخطط Odontogram** | `/dental-lab/cases/:id` & `/dental-portal` (`raw_vertical_portals.mp4` جزء 2) · تدوير نموذج الأسنان 3D + تحديد سن على مخطط الـ Odontogram + لمحة بوابة الدكتور | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · مسح خط `#3EC8B7` رفيع `R→L` فوق عارض الـ 3D · `AST-04` ينقر سناً في الـ Odontogram فيتحدد بـ `#E2603F` · `swoosh_200ms` @ `29.0s` + `single_click` @ `34.8s` |
| **F — عمق الميزة 3 (العيادات — الحجوزات + بوابة الطبيب والمريض)** | `40.0` | `10.0s` | تالت مثال العيادات الطبية.<br>جدول حجوزات منظم للإدارة.<br>وبوابة مستقلة لكل دكتور.<br>وبوابة لكل مريض.<br>يشوف مواعيده وفواتيره بسهولة. | **حجوزات العيادة**<br>**بوابة طبيب ومريض** | `/admin/booking/appointments` ← `/doctor` ← `/patient` (`raw_vertical_portals.mp4` جزء 3) · جدول المواعيد + شاشة جدول الطبيب + مواعيد وفواتير المريض | انتقال `RTL Slide` (`200ms`) · `AST-04` يضغط موعداً في الجدول فتظهر تفاصيله بانزلاق `R→L` · تقسيم نظيف لإطارين (`دكتور` / `مريض`) بحدود `#1C2E2C` · `single_click` @ `43.0s` + `soft_tick` @ `47.5s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا مهم.**<br>بتفعّل تطبيقات مجالك بس.<br>من وسط `144` تطبيق في المنصة.<br>منهم `23` تطبيق مجاني بالكامل.<br>ابدأ بحساب مجاني بدون بطاقة. | **`144` تطبيق**<br>**فعّل مجالك بس**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` + كبسولتي `AST-03` (`144` و`23`) بـ `tabular-nums` — توضيح تفعيل الوحدات حسب النشاط بدون تشويش | قطع نظيف (`Clean Cut`) · عدّاد `AST-03` يصعد إلى `144` ثم `23` (`16f`) · ظهور السطور `R→L` · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة بوابة.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «بوابة»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`بوابة`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_vertical_portals.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS · بيانات وهمية بالكامل).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/parent` (`/parent/dashboard`, `/parent/children`, `/parent/wallet`) | فتح بوابة ولي الأمر لطالب تجريبي: عرض بطاقة الحضور والغياب، درجات التقييم، ثم الانتقال لتبويب الأقساط/المحفظة لإظهار خيار الدفع الأونلاين. | `9–11ث` | **حماية خصوصية الطلاب:** أسماء وهمية بالكامل فقط (مثل «أحمد كريم — الصف التجريبي»)، صفر صور حقيقية لطلاب، Blur `12px` على أي رقم هاتف أو بريد. |
| **2** | `/dental-lab/cases/:id` & `/dental-portal` | فتح تفاصيل حالة معمل أسنان تجريبية: تدوير بطيء وسلس للـ **3D Dental Model Viewer** (ملف STL/OBJ تجريبي)، ثم النقر على سن في مخطط **Odontogram** لإظهار التحديد، ولمحة سريعة من `/dental-portal` لبوابة طبيب الأسنان. | `10–12ث` | **حماية بيانات طبية:** اسم مريض ودكتور وهميان بالكامل · عدم تصوير أي صور أشعة أو ملفات مرضى حقيقيين · عدم ادعاء تشخيص طبي تلقائي. |
| **3** | `/admin/booking/appointments` + `/doctor` + `/patient` | عرض جدول حجوزات العيادة للإدارة (حجز/تأكيد موعد تجريبي)، ثم لقطة نظيفة لجدول الطبيب في `/doctor`، ثم لقطة لمواعيد وفواتير المريض في `/patient`. | `9–10ث` | **طمس PII إلزامي:** صفر أرقام هواتف أو أرقام قومية أو تواريخ ميلاد حقيقية · Blur إضافي على أي تفاصيل اتصال في جداول المرضى. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F014_D_ParentPortal_Education
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_vertical_portals.mp4 [00:00.0 - 00:11.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) inside Night Canvas (#081110) frame. Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Attendance progress bars and tab transitions animate strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.12 on student attendance and grades summary inside /parent, then gentle glide to the online installment payment button.
SUBJECT: MaxP Education Parent Portal showing attendance, grades, and online installment payment card with fully synthetic demo data.
MOTION:
  - Thin 3px #0F8A5F attendance bar fills R->L over 18f.
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) clicks Installments tab -> clean #013735 active underline traces R->L in 10f.
CAPTION_OVERLAY (AST-06 inside safe zones): "بوابة ولي الأمر" / "حضور ودرجات وأقساط" (highlight "بوابة ولي الأمر" in #3EC8B7).
CONSTRAINTS: No real student names/photos; no OS cursor; no glitch effects; zero logo.
```

```text
SHOT: F014_E_DentalLab_3DAndOdontogram
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_vertical_portals.mp4 [00:11.0 - 00:22.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #3EC8B7) framed cleanly inside #081110 Night Canvas.
RTL_RULE: Scanner reveal beam, whip transition, and tooth highlight callout move strictly Right-to-Left (R->L).
CAMERA: RTL whip slide (200ms) + 2f white micro-flash (opacity 0.08) into /dental-lab/cases/:id; steady 1.10 macro framing on the rotating 3D Dental Model Viewer, shifting cleanly to the interactive Odontogram chart and /dental-portal glimpse.
SUBJECT: Interactive 3D Dental Model Viewer + Odontogram tooth selection inside MaxP Dental Lab & Doctor Portal.
MOTION:
  - Subtle 2px #3EC8B7 vertical scan line sweeps R->L across the 3D viewer frame over 14f.
  - AST-04 clicks a tooth on the Odontogram -> clean #E2603F highlight pulse locks onto the selected tooth (6f).
CAPTION_OVERLAY (AST-06): "معمل أسنان 3D" / "ومخطط Odontogram" (highlight "3D" in #45C28E, "Odontogram" in #FF8A68).
CONSTRAINTS: Synthetic demo case only; zero clinical AI diagnosis claims; no faces/hands; no OS cursor; no glitch effects.
```

```text
SHOT: F014_F_ClinicBooking_DoctorPatientPortals
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_vertical_portals.mp4 [00:22.0 - 00:32.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #0F8A5F / #E2603F) + Night split-card dividers (#1C2E2C).
RTL_RULE: Slide transitions and split-panel wipes progress strictly Right-to-Left (R->L).
CAMERA: Clean RTL slide (200ms) into /admin/booking/appointments calendar, followed by a crisp side-by-side RTL reveal of /doctor schedule and /patient appointments/invoices view.
SUBJECT: End-to-end medical clinic operations connecting admin booking calendar, doctor portal, and patient portal.
MOTION:
  - AST-04 clicks a demo appointment slot -> confirmation detail drawer slides in R->L (200ms ease-maxp).
  - Clean 1px #E2603F divider sweeps R->L to unveil Doctor and Patient portal cards with Lucide Stethoscope and UserCheck icons.
CAPTION_OVERLAY (AST-06): "حجوزات العيادة" / "بوابة طبيب ومريض" (highlight "طبيب ومريض" in #3EC8B7).
CONSTRAINTS: Blur all patient contact info; zero invented percentages; no OS cursor; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `MaxP مش للمتاجر بس — بوابة ولي الأمر + معمل الأسنان 3D + حجوزات العيادات وبوابة المريض`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  لو فاكر إن MaxP للمتاجر الإلكترونية بس، شوف بوابات قطاع الخدمات في نفس المنصة.
  بوابة ولي أمر للحضور والدرجات والأقساط أونلاين، وعارض 3D مع مخطط Odontogram لمعامل الأسنان.
  وجداول حجوزات العيادات مع بوابة مستقلة لكل طبيب وبوابة لكل مريض لمتابعة مواعيده وفواتيره.
  اكتب كلمة «بوابة» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة وتفعل مجالك بس.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `بوابة`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تفعّل تطبيقات مجالك بس (التعليم، معامل الأسنان، أو العيادات والحجوزات) من ضمن 144 تطبيق منهم 23 تطبيق مجاني:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_014
  اكتبلنا نشاطك إيه هنا وهنبعتلك أفضل التطبيقات اللي تبدأ بيها فوراً.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #إدارة_العيادات #معامل_الأسنان #إدارة_الأكاديميات #بوابة_ولي_الأمر #حجز_مواعيد #تحول_رقمي #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. شبكة ثلاثية نظيفة من اليمين لليسار (`R→L`) مفصولة بخطوط رفيعة `#1C2E2C`: بطاقة يمنى بشارة `#3EC8B7` («ولي أمر» + أيقونة `GraduationCap`)، بطاقة وسطى بمعاينة نموذج أسنان 3D مخطط بلون `#3EC8B7` مع نقطة تحديد `#FF8A68` («معمل 3D»)، وبطاقة يسرى بأيقونة `Stethoscope` («عيادات»). عنوان علوي كبير `IBM Plex Sans Arabic Bold`: **«مش متاجر بس»** والسطر الثاني بلون `#FF8A68`: **«بوابات متخصصة»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S3_F1_014_vertical-portals.md` to build and render the complete MaxP feature video (`60.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero glitch effects, zero spin/bounce.
3. Timeline (`60.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card showing shared operational core across verticals + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–29.0s`): Implement `F014_D_ParentPortal_Education` referencing `assets/raw-screens/raw_vertical_portals.mp4` (`00:00–00:11`) showing `/parent` (attendance, grades, online installment payments) with R->L progress bars.
   - Segment E (`29.0–40.0s`): Implement `F014_E_DentalLab_3DAndOdontogram` referencing `raw_vertical_portals.mp4` (`00:11–00:22`) showing `/dental-lab/cases/:id` (3D Dental Model Viewer + Odontogram) and `/dental-portal`.
   - Segment F (`40.0–50.0s`): Implement `F014_F_ClinicBooking_DoctorPatientPortals` referencing `raw_vertical_portals.mp4` (`00:22–00:32`) showing `/admin/booking/appointments`, `/doctor`, and `/patient`.
   - Segment G (`50.0–57.0s`): Explicit Limit (`الحد الصريح`) Night card highlighting modular activation per business vertical using `AST-03` Number Pills (`144` apps / `23` free apps) + "حساب مجاني بدون بطاقة".
   - Segment H (`57.0–60.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"بوابة"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Only approved numbers (`144`, `23`, plus `AST-01` 12s) in copy. Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands, zero clinical AI diagnosis claims. Blur all PII.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S3_F1_014_vertical-portals_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
