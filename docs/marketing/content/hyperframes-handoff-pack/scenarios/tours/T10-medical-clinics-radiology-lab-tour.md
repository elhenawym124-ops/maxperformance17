# T10 — جولة العيادات ومراكز الأشعة ومعامل التحاليل المتكاملة (Medical Clinics, Radiology & Lab Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T10` — `S2_T10_medical-clinics-radiology-lab-tour` |
| **الموسم (Season)** | **الموسم الثاني (`Season 2`)** — جولات القطاعات والعمليات المتقدمة |
| **الشريحة المستهدفة (Segment)** | مديرو العيادات والمراكز الطبية ومراكز الأشعة ومعامل التحاليل الذين يريدون ربط الحجز الإلكتروني وبوابة الطبيب والمريض بطابور الأشعة و`DICOM` ومسودة التقرير الذكية والمزارع والزيارات المنزلية ومطالبات التأمين |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_t10_booking_appointments.mp4` · `raw_t10_doctor_patient_portals.mp4` · `raw_t10_radiology_dicom_ai_cat.mp4` · `raw_t10_lab_cultures_home_visits.mp4` · `raw_t10_insurance_invoices.mp4` |
| **المسارات والواجهات الحقيقية** | `/book/:slug` و`/admin/booking/appointments` ← `/doctor` و`/patient` ← `/radiology/queue` (`ID OCR` + `DICOM Viewer` + `AI Report Draft` + `Critical Findings CAT1–3`) ← `/lab/cultures` و`/lab/home-visits` ← `/radiology/insurance-invoices` |
| **الجملة الختامية المقفلة** | «من حجز المريض لمطالبة التأمين. ملف طبي واحد.» |
| **الأرقام المعتمدة فقط** | `CAT1–3` (`3` مستويات تنبيه حالات حرجة) · `5` محطات طبية · `12` ثانية (`AST-01`) — صفر نسب مئوية مخترعة |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`عيادة`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T10` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري سريع وواضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Clinic-Radiology-Lab` — الأساسية) | توحيد العيادة والأشعة والمعمل والتأمين في ملف واحد | عيادة وأشعة ومعمل وتأمين. في منصة واحدة. | <span dir="rtl">عيادة وأشعة ومعمل <span style="color:#FF8A68">ملف واحد</span></span> | 5 عقد أفقية بلون `#1C2E2C` يمتد خط `#FF8A68` عبرها `R→L` في `0.35s` من «حجز» إلى «مطالبة تأمين» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`DICOM & Critical Alerts`) | إبراز عارض DICOM وتنبيهات الحالات الحرجة `CAT1–3` | عارض DICOM وتنبيه حالات حرجة `CAT1–3`. في المتصفح. | <span dir="rtl">أشعة DICOM <span style="color:#3EC8B7">وتنبيه CAT1–3</span></span> | شارة طبية `CAT1–3` بلون `#E2603F` تنكشف بمسح `R→L` مع إطار عارض `DICOM` خطي على `#0E1A19` · `single_click @ 0.5s`. |
| **Hook C** (`Patient Experience`) | إنهاء تشتت الحجوزات والنتائج والزيارات المنزلية | حجوزات تليفون ونتايج ورق ومطالبات تأمين متفرقة؟ | <span dir="rtl">ملف المريض <span style="color:#FF8A68">مربوط بالكامل</span></span> | بطاقة حجز `/book/:slug` يميناً تتصل بخط hairline `#3EC8B7` ينسحب `R→L` نحو بوابة المريض وفاتورة التأمين يساراً · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | عيادة وأشعة ومعمل وتأمين. في منصة واحدة. | عيادة وأشعة ومعمل ملف واحد | `HookCard` (A/B/C) على `#081110` | مسار 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Booking_Appointments` | `3.0` | `16.0` | الرحلة بتبدأ من صفحة الحجز `/book/:slug`. المريض يختار الدكتور والميعاد في ثواني. الحجز بينزل فوراً في `/admin/booking/appointments`. الاستقبال يرتب الدور من غير زحمة تليفونات. | 1 · حجز وجدول مواعيد | `raw_t10_booking_appointments.mp4` (`/book/:slug` + `/admin/booking/appointments`) + شريط تقدم `R→L` (`1/5`) + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على تأكيد الميعاد وظهوره بجدول الاستقبال · `swoosh_200ms @ 3.0s` · `single_click @ 11.0s` |
| `S03_Doctor_Patient_Portals` | `19.0` | `17.0` | الدكتور داخل الكشف فاتح بوابة `/doctor`. قدامه تاريخ المريض والفحوصات في شاشة واحدة. والمريض عنده بوابة `/patient` على موبايله. يتابع مواعيده ويستلم نتائجه بأمان ومن غير ورق. | 2 · بوابة الطبيب والمريض | `raw_t10_doctor_patient_portals.mp4` (`/doctor` + `/patient`) + `AST-04` | `RTL Slide` (`200ms`) · انتقال انسيابي بين `/doctor` وإطار `/patient` بفاصل hairline `#1C2E2C` · `single_click @ 27.0s` |
| `S04_Radiology_DICOM_AI_CAT` | `36.0` | `24.0` | وفي قسم الأشعة ندخل `/radiology/queue`. الاستقبال بيسحب بيانات البطاقة بـ `ID OCR`. طبيب الأشعة يفتح الصور في `DICOM Viewer` مباشرة. يجهز مسودة التقرير بمساعدة `AI Report Draft`. ويراجعها ويعتمدها قبل التوقيع. ولو فيه حالة حرجة بيطلع تنبيه `Critical Findings CAT1–3` فوراً. | 3 · DICOM وAI وCAT1–3 | `raw_t10_radiology_dicom_ai_cat.mp4` (`/radiology/queue` + `ID OCR` + `DICOM Viewer` + `AI Report Draft` + `Critical Findings CAT1–3`) + `AST-03` (`CAT1–3`) | انتقال `RTL Whip` (`200ms`) · مسح `ID OCR` `R→L` ← إطار `DICOM Viewer` ← مسودة التقرير ← شارة `CAT1–3` `#E2603F` · `swoosh_200ms @ 36.0s` · `soft_tick @ 46.0s, 54.0s` |
| `S05_Lab_Cultures_HomeVisits` | `60.0` | `18.0` | ومعمل التحاليل شغال على نفس الملف الطبي. في `/lab/cultures` بتسجل نتائج المزارع وحساسية المضادات. وفي `/lab/home-visits` بتدير جدول الزيارات المنزلية لسحب العينات. كل عينة من البيت للنتيجة متتابعة بدقة. | 4 · المزارع والزيارات المنزلية | `raw_t10_lab_cultures_home_visits.mp4` (`/lab/cultures` + `/lab/home-visits`) + `AST-04` | انتقال `2f white flash` (`0.08`) · `RTL Slide` بين جدول المزارع وجدول الزيارات المنزلية · `single_click @ 69.0s` |
| `S06_Insurance_Invoices` | `78.0` | `16.0` | والجزء المالي والتأميني مش منفصل عن الطب. في `/radiology/insurance-invoices` بتجمع مطالبات شركات التأمين. تشوف حصة المريض وحصة شركة التأمين بوضوح. كل فحص متقفل مالياً من غير فواتير ضايعة. | 5 · فواتير التأمين الطبي | `raw_t10_insurance_invoices.mp4` (`/radiology/insurance-invoices`) + `AST-03` | انتقال `2f white flash` (`0.08`) · أرقام حصة التأمين `tabular-nums` تستقر `1.20 -> 1.00` + خط `1px #E2603F` `R→L` · `clean_coin @ 86.0s` |
| `S07_Closing_Manifesto` | `94.0` | `8.0` | من حجز المريض لمطالبة التأمين. ملف طبي واحد. ابدأ بحساب مجاني بدون بطاقة. واكتب كلمة «عيادة» في التعليقات. | اكتب كلمة عيادة | شريط الـ 5 محطات مضاء `#3EC8B7` على `#081110` مع إبراز الجملة الختامية و`عيادة` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر الخمس محطات · `soft_tick @ 96.0s, 99.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «عيادة» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | عيادة وأشعة ومعمل وتأمين. في منصة واحدة. | عيادة وأشعة ومعمل ملف واحد | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Context` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | منصة طبية متكاملة | **`AST-01` (`12.0s` المونتاج الثابت)** | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` المقفلة `R→L` بدون لوجو |
| `R03_Booking_Portals` | `15.0` | `10.0` | الحجز من `/book/:slug` بيسمّع في `/admin/booking/appointments`. والدكتور والمريض متواصلين عبر `/doctor` و`/patient`. | حجز وبوابات الطبيب والمريض | قصّ `9:16` لـ `raw_t10_booking_appointments.mp4` + `raw_t10_doctor_patient_portals.mp4` | `RTL Slide` (`200ms`) · تزامن الميعاد والبوابة `R→L` · `single_click @ 20.0s` |
| `R04_Radiology_DICOM_CAT` | `25.0` | `13.0` | في `/radiology/queue` عندك `ID OCR` وعارض `DICOM`. ومسودة تقرير `AI` وتنبيه حالات حرجة `CAT1–3`. | DICOM وAI وCAT1–3 | قصّ `9:16` لـ `raw_t10_radiology_dicom_ai_cat.mp4` + `AST-03` (`CAT1–3`) | `RTL Whip` (`200ms`) · إبراز `DICOM` وشارة `CAT1–3` `#E2603F` · `swoosh_200ms @ 25.0s` · `soft_tick @ 33.0s` |
| `R05_Lab_Insurance` | `38.0` | `11.0` | المزارع والزيارات المنزلية في `/lab/cultures` و`/lab/home-visits`. ومطالبات التأمين في `/radiology/insurance-invoices`. | المعمل ومطالبات التأمين | قصّ `9:16` لـ `raw_t10_lab_cultures_home_visits.mp4` + `raw_t10_insurance_invoices.mp4` + `AST-03` | أرقام التأمين `tabular-nums` + خط `1px #E2603F` `R→L` · `clean_coin @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | من حجز المريض لمطالبة التأمين. ملف طبي واحد. اكتب «عيادة» لحساب مجاني بدون بطاقة. | اكتب كلمة عيادة | بطاقة الجملة الختامية على `#081110` + إبراز `عيادة` بلون `#FF8A68` | خط `R→L` نهائي · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «عيادة» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. ميزة `AI Report Draft` في قسم الأشعة تُنشئ **مسودة أولية مساعدة فقط** وتتطلب مراجعة واعتماد وتوقيع طبيب الأشعة المختص — ولا تمثل تشخيصاً طبياً مستقلاً. كما يتطلب تشغيل ميزات الذكاء الاصطناعي و`ID OCR` مفتاح AI نشط داخل `public.ai_keys`.
> 2. تنبيهات الحالات الحرجة `Critical Findings CAT1–3` هي أداة تنظيم وتنبيه داخلية لسير العمل الطبي ولا تغني عن بروتوكول الطوارئ السريري للمنشأة.
> 3. جميع صور `DICOM` ونتائج المزارع وبطاقات الهوية وأسماء المرضى والأطباء المعروضة في الفيديو هي **بيانات ديمو مجهولة الهوية 100%** (صفر بيانات مرضى حقيقية).
> 4. ممنوع ذكر أسعار أو فترات تجربة بالأيام أو وعود ضمان أو نسب مئوية مخترعة أو تصدير PDF/Excel غير مفعّل.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية الطبية القصوى (Medical PHI / PII Zero-Leak Rule):** يُمنع منعاً باتاً تصوير أي مريض حقيقي، بطاقة رقم قومي حقيقية، صورة أشعة `DICOM` حقيقية، أو رقم بوليصة تأمين حقيقية. استخدم بيانات ديمو وهمية وملف `DICOM` تعليمي مجهول الهوية 100% فقط، مع `Blur (12px)` إضافي على خانات الرقم القومي، رقم الهاتف، العنوان التفصيلي للزيارة المنزلية، ورقم عضوية التأمين. أخفِ مؤشر النظام (`OS Cursor`).

1. **`raw_t10_booking_appointments.mp4` (`20–25s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - **الجزء A:** افتح **`/book/:slug`** (صفحة حجز عيادة ديمو)، اختر الطبيب والموعد وأكد الحجز.
   - **الجزء B:** افتح **`/admin/booking/appointments`** وأظهر ظهور الموعد الجديد مباشرة في جدول الاستقبال.
2. **`raw_t10_doctor_patient_portals.mp4` (`20–25s`):**
   - **الجزء A:** افتح **`/doctor`** وأظهر قائمة مواعيد الطبيب وملف مريض تجريبي.
   - **الجزء B:** افتح **`/patient`** (بحجم موبايل أو ويب نظيف) وأظهر عرض المواعيد والنتائج للمريض التجريبي.
3. **`raw_t10_radiology_dicom_ai_cat.mp4` (`30–35s`):**
   - افتح **`/radiology/queue`**، أظهر لقطة قراءة بيانات بطاقة ديمو عبر **`ID OCR`**، افتح دراسة تعليمية مجهولة الهوية داخل **`DICOM Viewer`**، أظهر **`AI Report Draft`** كمسودة للمراجعة، وأظهر شارة تنبيه **`Critical Findings CAT1–3`**.
4. **`raw_t10_lab_cultures_home_visits.mp4` (`20–25s`):**
   - **الجزء A:** افتح **`/lab/cultures`** وأظهر لوحة نتائج المزارع والمضادات الحيوية لعينة ديمو.
   - **الجزء B:** افتح **`/lab/home-visits`** وأظهر جدول ومواعيد الزيارات المنزلية لسحب العينات (مع `Blur 12px` على العنوان والهاتف).
5. **`raw_t10_insurance_invoices.mp4` (`18–22s`):**
   - افتح **`/radiology/insurance-invoices`** وأظهر جدول فواتير ومطالبات شركات التأمين التجريبية (حصة المريض مقابل حصة شركة التأمين بـ `tabular-nums`).

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T10_Shot01_Online_Booking_To_Doctor_Patient_Portals
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Night Petrol #3EC8B7, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t10_booking_appointments.mp4 + ../../assets/raw-screens/raw_t10_doctor_patient_portals.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Zoom 1.00 -> 1.10 on appointment slot confirm in `/book/:slug`, RTL Slide (200ms) into `/admin/booking/appointments`, then smooth RTL transition across `/doctor` and `/patient` portals.
SUBJECT: Confirmed patient booking propagating cleanly from public booking page to reception schedule, doctor cockpit, and patient portal.
MOTION: AST-04 24px #E2603F ring cursor clicks confirm slot; status pill turns `#0F8A5F` in 8f; 1px #3EC8B7 sync line draws R->L linking doctor and patient views.
CONSTRAINTS: Demo medical data only, blur phone/national ID 12px, zero OS cursor, zero faces, zero #9F59FF or #F5D48A.
AUDIO: single_click on slot confirm, swoosh_200ms on RTL Slide, soft_tick on portal sync.
```

```text
SHOT: T10_Shot02_Radiology_OCR_DICOM_AI_CAT1_3
PALETTE: Day #F4F6F5 framing clinical dark DICOM viewport (#081110), Petrol #013735 / #3EC8B7, Persimmon #E2603F / #FF8A68
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t10_radiology_dicom_ai_cat.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Precision architectural crop cycling R->L across ID OCR capture, anonymized DICOM Viewer canvas, AI Report Draft pane, and Critical Findings `CAT1–3` alert pill.
SUBJECT: Clinical radiology workflow from queue intake to anonymized DICOM review, physician-reviewed AI draft text, and `CAT1–3` escalation badge.
MOTION: 2px #3EC8B7 OCR scan line wipes R->L in 10f; AI draft text reveals cleanly with zero glitch; `CAT1–3` badge highlights with crisp 1px #E2603F border and AST-03 pill ("CAT1–3").
CONSTRAINTS: 100% anonymized educational DICOM image only, never frame AI draft as autonomous diagnosis, blur ID fields 12px, zero OS cursor, zero RGB Glitch.
AUDIO: swoosh_200ms on OCR sweep, soft_tick on AI draft and CAT1–3 badge.
```

```text
SHOT: T10_Shot03_Lab_Cultures_To_Home_Visits
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t10_lab_cultures_home_visits.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean macro crop on culture sensitivity table in `/lab/cultures`, followed by 200ms RTL Slide into scheduled phlebotomy rows in `/lab/home-visits`.
SUBJECT: Structured lab culture panel connecting directly to dispatched home-visit sample collection slots.
MOTION: AST-04 clicks sensitivity verification; 1px #3EC8B7 highlight sweeps R->L across the verified row; RTL Slide lands on home-visit schedule badge turning `#0F8A5F`.
CONSTRAINTS: Blur patient street addresses and phones 12px, tabular-nums on sample IDs and times, zero OS cursor, zero spin/bounce.
AUDIO: single_click on verify, swoosh_200ms on RTL Slide.
```

```text
SHOT: T10_Shot04_Insurance_Claims_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t10_insurance_invoices.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on payer-share and claim summary figures in `/radiology/insurance-invoices`, then locked center frame for closing manifesto and AST-02.
SUBJECT: Insurance claim totals in IBM Plex Mono tabular-nums, followed by "من حجز المريض لمطالبة التأمين. ملف طبي واحد." and AST-02 End Card with keyword "عيادة".
MOTION: Claim summary numbers settle 1.20 -> 1.00 in 6f with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card, then AST-02 executes its exact 3.0s choreography.
CONSTRAINTS: Blur insurance member IDs 12px, logo ONLY inside final 3.0s AST-02, zero prices, zero invented %, zero emojis, zero faces.
AUDIO: clean_coin on claim settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `منظومة العيادات ومراكز الأشعة ومعامل التحاليل في MaxP: من الحجز وعارض DICOM إلى الزيارات المنزلية ومطالبات التأمين`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  من حجز المريض لمطالبة التأمين. ملف طبي واحد.
  في MaxP يبدأ المريض بحجز مباشر عبر /book/:slug و/admin/booking/appointments، ويتواصل مع طبيبه ونتائجه عبر بوابتي /doctor و/patient.
  ومع طابور الأشعة /radiology/queue (ID OCR وعارض DICOM ومسودة تقرير AI وتنبيهات CAT1–3) والمزارع والزيارات المنزلية في /lab/cultures و/lab/home-visits، تُغلق مطالبات التأمين من /radiology/insurance-invoices.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «عيادة» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «عيادة»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة العيادات والأشعة ومعامل التحاليل المتكاملة:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T10
  ابدأ بصفحة الحجز /book/:slug وبوابتي /doctor و/patient واستكشف /radiology/queue و/lab/cultures و/radiology/insurance-invoices.
  ```
- **الهاشتاجات:**
  `#MaxP #إدارة_العيادات #مراكز_الأشعة #معامل_التحاليل #DICOM #التأمين_الطبي #التحول_الرقمي_الطبي`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بفاصل hairline `#1C2E2C`: يميناً نص أبيض جريء `عيادة وأشعة ومعمل` وتحته بلون `#FF8A68` `ملف واحد`، ويساراً تركيبة نظيفة متصلة بمسار `R→L` بلون `#3EC8B7` تجمع شارة `DICOM` وبطاقة `CAT1–3` بلون `#E2603F` وجدول حجز ومطالبة تأمين رقمي (`IBM Plex Mono`) بدون وجوه أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce Season 2 Full-Cycle Authority Tour `T10` (`S2_T10_medical-clinics-radiology-lab-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T10-medical-clinics-radiology-lab-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_t10_booking_appointments.mp4`, `raw_t10_doctor_patient_portals.mp4`, `raw_t10_radiology_dicom_ai_cat.mp4`, `raw_t10_lab_cultures_home_visits.mp4`, `raw_t10_insurance_invoices.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for `CAT1–3`, sample IDs, insurance claim totals, and URLs.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact contiguous `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) OCR scan, DICOM frame, `CAT1–3` highlight, and claim underline using `AST-04` 24px Persimmon ring cursor (use 100% anonymized demo data only; blur national IDs/phones/addresses/member IDs 12px; hide OS cursor).
5. Preserve the exact closing line «من حجز المريض لمطالبة التأمين. ملف طبي واحد.» and finish with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة عيادة — حساب مجاني بدون بطاقة» (`عيادة` in `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Truth & Brand Guardrails: Explicitly treat `AI Report Draft` as physician-reviewed draft assistance only (never autonomous diagnosis). ZERO real patient PHI, ZERO prices, ZERO 14-day trial claims, ZERO guarantees, ZERO invented percentages, ZERO `/register/merchant`, ZERO `#9F59FF`/`#F5D48A`, ZERO RGB Glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_T10_medical-clinics-radiology-lab-tour_16x9_v1.mp4`
   - `output/S2_T10_medical-clinics-radiology-lab-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_T10_medical-clinics-radiology-lab-tour_1x1_v1.mp4`
```
