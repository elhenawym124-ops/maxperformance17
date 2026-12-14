# `S3_F1_034` — حاسبة القماش واعتماد العينات للمصانع + نظام طلبات الخدمات الإبداعية

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S3_F1_034_fabric-calc-and-services` |
| **ملف الرندر النهائي** | `S3_F1_034_fabric-calc-and-services_v1.mp4` |
| **الموسم (Season)** | الموسم الثالث (`Season 3`) |
| **الشريحة المستهدفة (Segment)** | `S3` — مصانع الملابس والبراندات المصنّعة + استوديوهات الخدمات الإبداعية والفنية |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_fabric_and_services.mp4` + لقطات `AST-01` |
| **المسارات المعتمدة (Verified Routes)** | `/manufacturing/fabric-calculator` (حاسبة القماش والهالك) · `/share/sample/:token` (رابط عام لاعتماد العينات) · `/request-service` · `/admin/service-orders` (طلبات الخدمات الإبداعية بالملفات) |
| **الأرقام المعتمدة المستخدمة** | `12` (ثانية المونتاج الثابت `AST-01`) · `3` (مراحل: حساب القماش ← اعتماد العينة ← طلب الخدمة) |
| **الكلمة المفتاحية (Keyword CTA)** | **`خامات`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_034` |
| **تحذير خصوصية ومصداقية (TRUTH & PII GUARD)** | **استخدم تصاميم وأكواد عينات وأوامر شغل وهمية مع إخفاء التوكن الفعلي في رابط `/share/sample/:token` أو استبداله ببيئة الديمو.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(ألم مصانع الملابس)* | **هالك القماش ضايع**<br>**والعينة في واتساب؟** | قبل ما تقص أي تشغيلة.<br>احسب القماش والهالك بدقة.<br>وابعت العينة للاعتماد برابط واحد. | شريط قص `#E2603F` يمتد `R→L` مع بطاقة عينة معتمدة `#0F8A5F`. |
| **Hook B** *(ألم طلبات الخدمات)* | **طلبات التصميم والمونتاج**<br>**مبعثرة على واتساب؟** | بتنفّذ خدمات تصميم أو صوت.<br>والعملاء بيبعتوا الملفات متفرقة؟<br>شوف نظام طلبات الخدمات المنظم. | ملفات صوت وصورة وفيديو تلتئم داخل بطاقة واحدة `R→L`. |
| **Hook C** *(رابط الاعتماد)* | **رابط اعتماد عينة**<br>**بدل فويس نوتس طويلة** | لسه بتعتمد عينة الإنتاج.<br>من وسط خمسين رسالة شات؟<br>ابعت رابط اعتماد مباشر للعميل. | علامة صح `#45C28E` تثبت على رابط `/share/sample` بحركة `R→L`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | قبل ما تقص أي تشغيلة.<br>احسب القماش والهالك بدقة.<br>وابعت العينة للاعتماد برابط واحد. | **احسب القماش**<br>**واعتمد العينة برابط** | `HookCard` · Night Canvas `#081110` · أيقونة Lucide `Scissors` (`#3EC8B7`) | شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.4s` |
| **B — الجسر** | `3.0` | `3.0s` | وكمان نظام للخدمات الإبداعية.<br>شوف الرحلة الأساسية الأول. | **من المصنع**<br>**لطلبات الخدمات** | بطاقة جسر `#0E1A19` وإطار `#1C2E2C` تقود لـ `AST-01` | دخول موسيقى `105 BPM` (`-18dB`) @ `3.0s` · `RTL Slide` · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** | تنفيذ مطابق لـ `AST-01` بحركة `R→L` + `SFX` المعتمدة |
| **D — عمق الميزة 1 (حاسبة القماش والهالك)** | `18.0` | `10.0s` | في **حاسبة القماش**. <br>تدخل الكمية والمقاسات ونسبة الهالك.<br>فيطلعلك الاحتياج الفعلي بالأمتار.<br>قبل ما تبدأ التصنيع. | **حاسبة القماش**<br>**والهالك قبل القص** | `/manufacturing/fabric-calculator` (`raw_fabric_and_services.mp4` جزء 1) · إدخال جدول المقاسات وحساب الأمتار المطلوبة | زووم `1.00 → 1.12` · `AST-04` يضغط حساب فيظهر إجمالي القماش بأرقام `tabular-nums` · `single_click` @ `22.5s` |
| **E — عمق الميزة 2 (رابط اعتماد العينة العام)** | `28.0` | `10.0s` | ولما العينة تخلص.<br>تطلع رابط اعتماد عام للعميل.<br>يشوف الصور والتفاصيل.<br>ويعتمدها أو يطلب تعديل في مكانها. | **رابط اعتماد عينة**<br>**بضغطة من العميل** | `/share/sample/:token` (`raw_fabric_and_services.mp4` جزء 2) · صفحة عرض العينة العامة وأزرار الاعتماد/التعديل | `RTL Slide` (`200ms`) · `AST-04` ينقر زر الاعتماد ← شارة `#0F8A5F` تظهر `R→L` · `single_click` @ `33.5s` |
| **F — عمق الميزة 3 (طلبات الخدمات الإبداعية)** | `38.0` | `12.0s` | ولو شغلك خدمات تصميم أو صوت أو فيديو.<br>العميل يطلب من صفحة منظمة.<br>يرفع ملفات مرجعية كاملة.<br>وتابع مراحل التسليم من **طلبات الخدمات**. | **طلبات الخدمات**<br>**بملفاتها ومراحلها** | `/request-service` ← `/admin/service-orders` (`raw_fabric_and_services.mp4` جزء 3) · استمارة الطلب + مرفقات صوت/صورة/فيديو + لوحة المتابعة | `RTL Whip` (`200ms`) · كروت الطلبات والمرفقات تتدفق `R→L` · `clean_coin` @ `47.0s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا مهم.**<br>دقة الحاسبة بتعتمد على إدخالك للاستهلاك.<br>وطلبات الخدمات بتحتاج إعداد باقاتك.<br>ومفيش أرقام توفير مضمونة.<br>ابدأ حساب مجاني بدون بطاقة. | **دقة الأرقام عليك**<br>**واختيار باقات شغلك**<br>*(ثم)*<br>**حساب مجاني بدون بطاقة** | بطاقة «الحد الصريح» (`#0E1A19` + `#1C2E2C`) توضح اشتراطات الإدخال الدقيق وعدم الادعاء بنسب توفير | قطع نظيف (`Clean Cut`) · ظهور السطور `R→L` · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة خامات.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «خامات»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · كلمة **`خامات`** بلون `#FF8A68` | ظهور اللوجو + CTA + `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام:** `assets/raw-screens/raw_fabric_and_services.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · بيانات مصنع وخدمات وهمية).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة |
|---|---|---|---|---|
| **1** | `/manufacturing/fabric-calculator` | إدخال كميات موديل ومقاسات في **حاسبة القماش** وإظهار حساب الأمتار المطلوبة. | `9ث` | بيانات موديل تجريبية فقط. |
| **2** | `/share/sample/:token` | فتح صفحة اعتماد عينة تجريبية عامة وإظهار صور العينة وخانة الملاحظات/الاعتماد. | `9ث` | تمويه التوكن في شريط العنوان إن ظهر. |
| **3** | `/request-service` + `/admin/service-orders` | إظهار نموذج تقديم طلب خدمة إبداعية برفع ملفات مرجعية ثم متابعة الطلب في لوحة الإدارة. | `10ث` | استخدم ملفات وسائط تجريبية مملوكة للديمو. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F034_D_FabricCalculatorAndSample
FORMAT: 1080x1920 @ 60fps
DURATION: 20.0s (data-start="18.0" data-duration="20.0")
REFERENCE: assets/raw-screens/raw_fabric_and_services.mp4 [00:00.0 - 00:18.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #0F8A5F) inside Night Canvas (#081110).
RTL_RULE: <html lang="ar" dir="rtl">. Meter readout highlights and sample approval bar move strictly R->L.
CAMERA: Smooth zoom 1.00 -> 1.12 on fabric calculator totals, then RTL Slide into /share/sample public view.
MOTION: AST-04 clicks Calculate -> AST-03 border frame highlights total meters R->L; sample approval badge snaps to #0F8A5F.
CAPTION_OVERLAY (AST-06): "حاسبة القماش" / "ورابط اعتماد العينة"
CONSTRAINTS: Synthetic demo data only; blur URL token; no OS cursor; zero logo.
```

```text
SHOT: F034_F_ServiceOrdersWorkflow
FORMAT: 1080x1920 @ 60fps
DURATION: 12.0s (data-start="38.0" data-duration="12.0")
REFERENCE: assets/raw-screens/raw_fabric_and_services.mp4 [00:18.0 - 00:28.0]
PALETTE: Petrol & Persimmon.
RTL_RULE: Service order cards and upload progress sweep strictly R->L.
CAMERA: RTL Whip from /request-service intake form to /admin/service-orders tracking table.
MOTION: Thin 2px #3EC8B7 underline highlights uploaded attachment row R->L.
CAPTION_OVERLAY (AST-06): "طلبات الخدمات" / "بملفاتها ومراحلها"
CONSTRAINTS: No stock hands or faces; no RGB glitch; no invented %.
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)
- **عنوان YouTube (فصحى SEO):** `حاسبة القماش واعتماد العينات للمصانع ونظام طلبات الخدمات الإبداعية في MaxP`
- **كابشن الريلز واللينكدإن:**
  ```text
  صاحب مصنع ملابس وتايه في حساب القماش واعتماد العينات على واتساب؟
  أو عندك استوديو خدمات إبداعية وملفات العملاء بتضيع في الشات؟
  احسب القماش بدقة، اعتمد العينة برابط عام، ونظّم طلبات الخدمات بملفاتها.
  الحساب مجاني بدون بطاقة 👇 اكتب «خامات» في الكومنت
  ```
- **رسالة الرد التلقائي (كلمة `خامات`):**
  > أهلاً بك! ده رابط حسابك المجاني بدون بطاقة لتجربة أدوات التصنيع وطلبات الخدمات على MaxP: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_034` — قوللي نشاطك تصنيع ولا خدمات عشان نبعتلك ديمو مناسب.
- **الهاشتاجات:** `#تصنيع_ملابس #ادارة_مصانع #خدمات_ابداعية #موشن_جرافيك #MaxP`
- **فكرة الـ Thumbnail:** جدول قياسات قماش + رابط اعتماد أخضر `#0F8A5F` وعنوان: **«احسب الخامة واعتمد العينة»**.

---

## 7. أمر التنفيذ الجاهز لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S3_F1_034_fabric-calc-and-services.md` in HyperFrames using `assets/tokens.css`, `AST-01..AST-07`, and `assets/raw-screens/raw_fabric_and_services.mp4`.

Requirements:
1. Build `<html lang="ar" dir="rtl">` composition (`60.0s` @ `60fps`) with HookCard variants (`A/B/C`, silent BGM `0–3s`), `AST-01` (`6–18s`), `D`–`F` (`18–50s`), Explicit Limit `G` (`50–57s`), and `AST-02` (`57–60s`, keyword `خامات`).
2. Sync to `assets/audio/vo/vo_034.mp3` + `vo_ast01_tour_12s.mp3`.
3. Enforce Petrol & Persimmon ONLY, strict `R->L` direction, zero `#9F59FF`/`#F5D48A`/`RGB Glitch`, zero prices/trial/guarantee/invented `%`, and `/auth/register` only.
4. Run `npx hyperframes check` and render `S3_F1_034_fabric-calc-and-services_v1.mp4` in `9:16`, `1:1`, and `16:9`.
```
