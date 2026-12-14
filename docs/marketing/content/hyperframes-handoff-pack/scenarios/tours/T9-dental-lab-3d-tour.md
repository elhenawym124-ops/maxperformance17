# T9 — جولة معمل الأسنان الرقمي ثلاثي الأبعاد من الطبيب للفاتورة (Dental Lab 3D CAD/CAM Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T9` — `S2_T9_dental-lab-3d-tour` |
| **الموسم (Season)** | **الموسم الثاني (`Season 2`)** — جولات القطاعات والعمليات المتقدمة |
| **الشريحة المستهدفة (Segment)** | أصحاب ومديرو معامل تركيبات الأسنان الرقمية (`CAD/CAM`) الذين يريدون ربط بوابة الطبيب ومخطط الأسنان وملفات `3D STL` وكشك الفنيين بالباركود وتشغيلة الزيركونيا وفحص الجودة والشهادة وفواتير العيادات وأجر الفني |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_t9_dental_portal_stl.mp4` · `raw_t9_case_3d_viewer.mp4` · `raw_t9_technician_kiosk.mp4` · `raw_t9_zirconia_materials.mp4` · `raw_t9_qc_warranty_invoices_wage.mp4` |
| **المسارات والواجهات الحقيقية** | `/dental-portal` (`بوابة الطبيب + Odontogram + رفع 3D STL`) ← `/dental-lab/cases/:id` (`عارض 3D`) ← `/dental-lab/kiosk` (`باركود الفني`) ← `/dental-lab/materials` (`تتبع تشغيلة الزيركونيا`) ← فحص الجودة `QC` و`Warranty Certificate` و`/dental-lab/invoices` و`/dental-lab/my-wage` |
| **الجملة الختامية المقفلة** | «من ملف الـ 3D لشهادة التركيبة. حالة واحدة.» |
| **الأرقام المعتمدة فقط** | `3D` · `5` مراحل تصنيع وتوثيق · `12` ثانية (`AST-01`) — صفر نسب مئوية مخترعة |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`اسنان`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T9` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري سريع وواضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`STL-to-Invoice` — الأساسية) | ربط ملف STL ثلاثي الأبعاد بالمعمل حتى الفاتورة وأجر الفني | من ملف الـ STL لأجر الفني. منصة واحدة. | <span dir="rtl">معمل أسنان <span style="color:#FF8A68">رقمي بالكامل</span></span> | 5 عقد أفقية بلون `#1C2E2C` يضيء خط `#FF8A68` عبرها `R→L` في `0.35s` من «طبيب STL» إلى «فاتورة وأجر» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`WhatsApp Cases Chaos`) | إنهاء فوضى طلبات الأطباء على واتساب والورق | لسه بتستلم حالات الدكاترة على واتساب وورق؟ | <span dir="rtl">بوابة دكتور <span style="color:#3EC8B7">وعارض 3D</span></span> | بطاقة `Odontogram` وملف `STL` يميناً تنسحب عبر خط `#E2603F` `R→L` إلى شاشة `3D Viewer` متكاملة يساراً · `single_click @ 0.5s`. |
| **Hook C** (`Zirconia Lot Traceability`) | تتبع تشغيلة الزيركونيا وفحص الجودة وأجر الفني | عارف كل تركيبة اتعملت من أنهي قرص زيركونيا؟ | <span dir="rtl">تتبع الزيركونيا <span style="color:#FF8A68">بالباركود لايف</span></span> | شعاع باركود `2px #E2603F` يمسح `R→L` ليربط رقم تشغيلة الزيركونيا بشهادة `Warranty Certificate` على `#081110` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | من ملف الـ STL لأجر الفني. منصة واحدة. | معمل أسنان رقمي بالكامل | `HookCard` (A/B/C) على `#081110` | مسار 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Doctor_Portal_STL` | `3.0` | `18.0` | الحالة بتبدأ من الطبيب في `/dental-portal`. بيختار أرقام الأسنان على مخطط الـ Odontogram. يحدد اللون والخامة ويرفع ملف الـ 3D STL. الحالة بتوصل المعمل جاهزة ومكتملة فوراً. من غير مكالمات ولا ورق ناقص. | 1 · بوابة الطبيب وSTL | `raw_t9_dental_portal_stl.mp4` (`/dental-portal` — `Odontogram` + رفع `3D STL`) + شريط تقدم `R→L` (`1/5`) + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على تحديد السن في الـ `Odontogram` ورفع `STL` · `swoosh_200ms @ 3.0s` · `single_click @ 12.0s` |
| `S03_Case_3D_Viewer` | `21.0` | `17.0` | نفتح ملف الحالة في `/dental-lab/cases/:id`. عارض الـ 3D شغال جوه المتصفح مباشرة. بتلف الموديل وتفحص الحواف من غير برامج خارجية. كل تفاصيل الطبيب والملف في نفس الصفحة. | 2 · عارض 3D مباشر | `raw_t9_case_3d_viewer.mp4` (`/dental-lab/cases/:id` — `3D Viewer`) + `AST-04` | `RTL Slide` (`200ms`) · دوران سلس لعارض الـ `3D` داخل إطار hairline `#1C2E2C` + خط `#3EC8B7` `R→L` · `soft_tick @ 29.0s` |
| `S04_Technician_Kiosk` | `38.0` | `18.0` | وقت التصنيع الفني شغال على `/dental-lab/kiosk`. بيمسح باركود الحالة أول ما يستلمها. ويمسحه تاني لما تخلص التصميم أو التلبيد. كل مرحلة متسجلة بوقتها واسم الفني المسؤول. عارف كل تركيبة واقفة فين بالثانية. | 3 · كشك الفنيين بالباركود | `raw_t9_technician_kiosk.mp4` (`/dental-lab/kiosk`) + مسح باركود `#E2603F` | انتقال `RTL Whip` (`200ms`) · شعاع باركود `2px #E2603F` يمسح `R→L` في `10f` وتحديث شارة المرحلة `#0F8A5F` · `swoosh_200ms @ 38.0s` · `soft_tick @ 48.0s` |
| `S05_Zirconia_Materials` | `56.0` | `17.0` | والخامات مش بتتساب عشوائي. في `/dental-lab/materials` بتتبع تشغيلة أقراص الزيركونيا. كل حالة مربوطة برقم الـ Lot بتاع خامتها. تعرف رصيد الأقراص ومصدر كل تركيبة بدقة. | 4 · تشغيلة الزيركونيا | `raw_t9_zirconia_materials.mp4` (`/dental-lab/materials` — `Zirconia Lot Tracking`) + `AST-03` | انتقال `2f white flash` (`0.08`) · تظليل رقم تشغيلة الزيركونيا `IBM Plex Mono` بمسح `R→L` `#3EC8B7` · `single_click @ 65.0s` |
| `S06_QC_Cert_Invoices_Wage` | `73.0` | `21.0` | قبل التسليم الحالة بتعدّي على فحص الجودة QC. وبتطلع معاها `Warranty Certificate` برقم التشغيلة. الفاتورة بتتجهز للعيادة في `/dental-lab/invoices`. والفني بيشوف حسابه بالقطعة في `/dental-lab/my-wage`. المعمل والطبيب والفني كلهم على نفس الخط. | 5 · QC والشهادة والأجر | `raw_t9_qc_warranty_invoices_wage.mp4` (`QC` + `Warranty Certificate` + `/dental-lab/invoices` + `/dental-lab/my-wage`) + `AST-03` | انتقال `2f white flash` (`0.08`) · علامة `#0F8A5F` على `QC` + عرض `Warranty Certificate` + استقرار أرقام الفاتورة والأجر `1.20 -> 1.00` + خط `#E2603F` `R→L` · `clean_coin @ 86.0s` |
| `S07_Closing_Manifesto` | `94.0` | `8.0` | من ملف الـ 3D لشهادة التركيبة. حالة واحدة. ابدأ بحساب مجاني بدون بطاقة. واكتب كلمة «اسنان» في التعليقات. | اكتب كلمة اسنان | شريط الـ 5 مراحل مضاء `#3EC8B7` على `#081110` مع إبراز الجملة الختامية و`اسنان` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر المراحل الخمس · `soft_tick @ 96.0s, 99.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «اسنان» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | من ملف الـ STL لأجر الفني. منصة واحدة. | معمل أسنان رقمي بالكامل | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Context` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | دورة معمل متكاملة | **`AST-01` (`12.0s` المونتاج الثابت)** | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` المقفلة `R→L` بدون لوجو |
| `R03_Portal_3DViewer` | `15.0` | `11.0` | الطبيب يرفع الـ `3D STL` من `/dental-portal`. وتعاينه في عارض الـ 3D جوه `/dental-lab/cases/:id`. | بوابة طبيب وعارض 3D | قصّ `9:16` لـ `raw_t9_dental_portal_stl.mp4` + `raw_t9_case_3d_viewer.mp4` | `RTL Slide` (`200ms`) · دوران عارض الـ `3D` · `single_click @ 20.0s` |
| `R04_Kiosk_Zirconia` | `26.0` | `11.0` | الفني يسحب الباركود في `/dental-lab/kiosk`. وتشغيلة الزيركونيا متسجلة في `/dental-lab/materials`. | باركود وتشغيلة زيركونيا | قصّ `9:16` لـ `raw_t9_technician_kiosk.mp4` + `raw_t9_zirconia_materials.mp4` | `RTL Whip` (`200ms`) · شعاع باركود `#E2603F` `R→L` · `swoosh_200ms @ 26.0s` · `soft_tick @ 33.0s` |
| `R05_QC_Invoices_Wage` | `37.0` | `12.0` | فحص `QC` وشهادة `Warranty Certificate` جاهزين. والفواتير في `/dental-lab/invoices` وأجر الفني في `/dental-lab/my-wage`. | QC وشهادة وأجر الفني | قصّ `9:16` لـ `raw_t9_qc_warranty_invoices_wage.mp4` + `AST-03` | أرقام الفاتورة والأجر `tabular-nums` + خط `1px #E2603F` `R→L` · `clean_coin @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | من ملف الـ 3D لشهادة التركيبة. حالة واحدة. اكتب «اسنان» لحساب مجاني بدون بطاقة. | اكتب كلمة اسنان | بطاقة الجملة الختامية على `#081110` + إبراز `اسنان` بلون `#FF8A68` | خط `R→L` نهائي · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «اسنان» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. شهادة `Warranty Certificate` المعروضة هي شهادة توثيق الخامة ورقم تشغيلة الزيركونيا التي يصدرها معمل الأسنان لعياداته من داخل النظام، وليست وعداً تجارياً مرتبطاً بالاشتراك.
> 2. عارض `3D Viewer` داخل `/dental-lab/cases/:id` يعرض ملفات `STL` ثلاثية الأبعاد للمعاينة والفحص داخل المتصفح، ولا يستبدل برامج التصميم الهندسي (`CAD`) أو ماكينات التفريز (`CAM`).
> 3. جميع حالات الأسنان، ملفات `STL`، أسماء الأطباء، وأرقام التشغيلات والأجور في الفيديو من حساب ديمو ببيانات تجريبية 100%.
> 4. ممنوع ذكر أسعار أو فترات تجربة بالأيام أو وعود تجارية غير واقعية أو نسب مئوية مخترعة.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية الطبية (Medical PII Blur Mandatory):** يُحظر تماماً استخدام اسم مريض حقيقي أو ملف `STL` لمريض حقيقي. استخدم نموذج أسنان ديمو مجهول الهوية 100% فقط، وطبّق `Blur (12px)` على أي رقم هاتف عيادة أو بريد إلكتروني أو اسم فني حقيقي. أخفِ مؤشر النظام (`OS Cursor`).

1. **`raw_t9_dental_portal_stl.mp4` (`20–25s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/dental-portal`**، اختر أرقام أسنان تجريبية على مخطط **`Odontogram`**، اختر نوع التركيبة واللون، وارفع ملف **`3D STL`** تجريبي مجهول الهوية ثم أرسل الحالة.
2. **`raw_t9_case_3d_viewer.mp4` (`18–22s`):**
   - افتح **`/dental-lab/cases/:id`** لنفس الحالة التجريبية، اعرض نافذة **`3D Viewer`** وقم بتدوير نموذج الأسنان ثلاثي الأبعاد بسلاسة بزاوية هادئة داخل المتصفح.
3. **`raw_t9_technician_kiosk.mp4` (`18–22s`):**
   - افتح **`/dental-lab/kiosk`**، امسح/أدخل باركود الحالة التجريبية لتسجيل بدء وإنهاء مرحلة فنية وتحديث حالة الحالة فورياً.
4. **`raw_t9_zirconia_materials.mp4` (`18–22s`):**
   - افتح **`/dental-lab/materials`**، أظهر مخزون أقراص الزيركونيا ورقم التشغيلة (`Lot Number`) المرتبط بالحالة والرصيد المتبقي.
5. **`raw_t9_qc_warranty_invoices_wage.mp4` (`25–30s`):**
   - **الجزء A:** أظهر اعتماد قائمة فحص الجودة (**`QC`**) وبطاقة **`Warranty Certificate`** برقم تشغيلة الخامة.
   - **الجزء B:** افتح **`/dental-lab/invoices`** لعرض فاتورة العيادة التجريبية، ثم **`/dental-lab/my-wage`** لعرض حساب أجر الفني التجريبي على الحالات المنجزة.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T9_Shot01_Doctor_Portal_Odontogram_STL
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Night Petrol #3EC8B7, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t9_dental_portal_stl.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Zoom 1.00 -> 1.10 on the interactive Odontogram teeth selection and 3D STL upload zone inside `/dental-portal`.
SUBJECT: Selected dental arch teeth highlighted in `#013735` while an anonymized `.stl` file finishes uploading cleanly.
MOTION: AST-04 24px #E2603F ring cursor selects tooth numbers on Odontogram (6f click pulse); 2px #3EC8B7 upload progress line fills R->L in 14f ease-maxp.
CONSTRAINTS: Anonymized demo patient/clinic only, blur any phone/email 12px, zero OS cursor, zero faces, zero #9F59FF or #F5D48A.
AUDIO: single_click on tooth select, soft_tick on STL upload ready.
```

```text
SHOT: T9_Shot02_InBrowser_3D_Viewer_Orbit
PALETTE: Day #F4F6F5 frame with dark clinical 3D canvas inset (#081110), Petrol #3EC8B7, Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t9_case_3d_viewer.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked architectural crop centered on `/dental-lab/cases/:id` 3D Viewer panel with hairline `#1C2E2C` border.
SUBJECT: Clean 3D dental arch model rotating steadily inside the browser viewer alongside RTL case specifications.
MOTION: Smooth 200ms RTL Slide entry; subtle 1px #3EC8B7 telemetry rule draws R->L along the bottom of the 3D viewport in 14f.
CONSTRAINTS: No rapid spinning or bounce, tabular-nums on case ID and shade code, zero OS cursor, zero RGB Glitch.
AUDIO: swoosh_200ms on RTL Slide, soft_tick on case spec lock.
```

```text
SHOT: T9_Shot03_Kiosk_Barcode_To_Zirconia_Lot
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t9_technician_kiosk.mp4 + ../../assets/raw-screens/raw_t9_zirconia_materials.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp macro punch on technician barcode scan in `/dental-lab/kiosk`, then 6f RTL Whip into the Zirconia lot tracking row in `/dental-lab/materials`.
SUBJECT: Case barcode transitioning production stage to complete (#0F8A5F) and linking directly to a traceable Zirconia disc lot code.
MOTION: 2px #E2603F scanner beam sweeps R->L across the case barcode in 10f; RTL Whip lands on `/dental-lab/materials` where the lot code in IBM Plex Mono highlights R->L in `#3EC8B7`.
CONSTRAINTS: Strict R->L progression, zero OS cursor, zero invented %.
AUDIO: swoosh_200ms on barcode & whip, single_click on stage sign-off.
```

```text
SHOT: T9_Shot04_QC_Cert_Invoices_Wage_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t9_qc_warranty_invoices_wage.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean sequence across QC check, Warranty Certificate card, `/dental-lab/invoices`, and `/dental-lab/my-wage`, settling into locked center frame for closing manifesto and AST-02.
SUBJECT: Passed QC badge (#0F8A5F), material lot Warranty Certificate preview, and tabular-nums invoice/wage totals followed by "من ملف الـ 3D لشهادة التركيبة. حالة واحدة." and AST-02 with keyword "اسنان".
MOTION: QC checkmark strokes in 6f; invoice and technician wage totals settle 1.20 -> 1.00 with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card, then AST-02 runs exact 3.0s choreography.
CONSTRAINTS: Logo ONLY inside final 3.0s AST-02, zero prices, zero invented %, zero emojis, zero faces.
AUDIO: clean_coin on wage/invoice settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `نظام إدارة معامل الأسنان الرقمية في MaxP: بوابة الطبيب وعارض 3D STL وكشك الباركود وتتبع الزيركونيا`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  من ملف الـ 3D لشهادة التركيبة. حالة واحدة.
  في MaxP يرسل الطبيب الحالة عبر /dental-portal بمخطط Odontogram وملف 3D STL، وتعاينها فوراً في عارض 3D داخل /dental-lab/cases/:id.
  يتتبع الفني كل مرحلة بالباركود في /dental-lab/kiosk وتربط تشغيلة الزيركونيا في /dental-lab/materials حتى فحص QC وشهادة Warranty Certificate و/dental-lab/invoices و/dental-lab/my-wage.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «اسنان» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «اسنان»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة معامل الأسنان الرقمية الكاملة:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T9
  ابدأ بتجربة /dental-portal ورفع ملف 3D STL ومعاينته في /dental-lab/cases/:id حتى /dental-lab/kiosk و/dental-lab/materials و/dental-lab/my-wage.
  ```
- **الهاشتاجات:**
  `#MaxP #معامل_الأسنان #الزيركونيا #طب_الأسنان_الرقمي #CAD_CAM #إدارة_المعامل #تركيبات_الأسنان`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بفاصل hairline `#1C2E2C`: يميناً نص أبيض جريء `معمل أسنان` وتحته بلون `#FF8A68` `رقمي بالكامل`، ويساراً عرض خطي نظيف لعارض `3D STL` محاطاً بإطار `#3EC8B7` متصل بمسار `R→L` بلون `#E2603F` إلى رقم تشغيلة الزيركونيا وشارة `QC` بدون وجوه أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce Season 2 Full-Cycle Authority Tour `T9` (`S2_T9_dental-lab-3d-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T9-dental-lab-3d-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_t9_dental_portal_stl.mp4`, `raw_t9_case_3d_viewer.mp4`, `raw_t9_technician_kiosk.mp4`, `raw_t9_zirconia_materials.mp4`, `raw_t9_qc_warranty_invoices_wage.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for case IDs, lot numbers, wage totals, and URLs.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact contiguous `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) motion, barcode scan beam, 3D viewer frame, and invoice/wage underline using `AST-04` 24px Persimmon ring cursor (use anonymized dental demo data only; blur any clinic/staff PII 12px; hide OS cursor).
5. Preserve the exact closing line «من ملف الـ 3D لشهادة التركيبة. حالة واحدة.» and finish with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة اسنان — حساب مجاني بدون بطاقة» (`اسنان` in `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Truth & Brand Guardrails: Frame `Warranty Certificate` strictly as the dental lab's material-lot traceability card (never any commercial/refund promise). ZERO prices, ZERO 14-day trial claims, ZERO invented percentages, ZERO `/register/merchant`, ZERO `#9F59FF`/`#F5D48A`, ZERO RGB Glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_T9_dental-lab-3d-tour_16x9_v1.mp4`
   - `output/S2_T9_dental-lab-3d-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_T9_dental-lab-3d-tour_1x1_v1.mp4`
```
