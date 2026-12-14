# `S1_F1_027` — أتمتة حالات الطلب والطباعة والشحن التلقائي عبر Turbo

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S1_F1_027_auto-print-turbo-automation` |
| **ملف الرندر النهائي** | `S1_F1_027_auto-print-turbo-automation_v1.mp4` |
| **الموسم (Season)** | الموسم الثاني (`Season 2`) |
| **الشريحة المستهدفة (Segment)** | `S1` — فرق التشغيل والمتاجر عالية الطلبات |
| **المدة الكلية (Duration)** | `58.0s` (`3480` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`55.0–58.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_orders_automation.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسار المعتمد (Verified Route)** | `/orders/automation` (قواعد الانتقال الزمني + أتمتة الطباعة الآلية `printAutomationEnabled` + الشحن التلقائي مع Turbo `turboAutomationEnabled`) |
| **الأرقام المعتمدة المستخدمة** | `100` (تأكيد ومتابعة دفعات كبيرة) · `3` (مفاتيح تشغيل رئيسية) · `12` (ثانية المونتاج الثابت `AST-01`) |
| **الكلمة المفتاحية (Keyword CTA)** | **`اتمتة`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_027` |
| **تحذير سلامة وخصوصية (PII & SAFETY)** | **استخدم طلبات تجريبية فقط بدون رفع بوالص حقيقية لشركة الشحن، مع عمل Blur `12px` لأرقام التليفون والعناوين.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(الوجع اليومي)* | **بتغيّر حالة الأوردرات**<br>**واحد واحد بإيدك؟** | لسه بتغيّر حالة كل أوردر.<br>وتطبع البوليصة وترفعها للشحن.<br>واحد واحد بإيدك كل يوم؟ | 3 بطاقات طلبات تتدافع `R→L` على خلفية `#081110` قبل ظهور مسار القواعد `#FF8A68`. |
| **Hook B** *(تبديل السويتش)* | **طباعة وشحن أوتوماتيك**<br>**من قاعدة واحدة** | قاعدة زمنية واحدة.<br>أتمتة للطباعة وشحن Turbo.<br>شوف الأوردرات بتمشي لوحدها. | مفتاح تشغيل يتحول إلى `#45C28E` مع موجة تأكيد تتحرك `R→L`. |
| **Hook C** *(التشتت)* | **الأوردر اتأكد…**<br>**بس وقف في المخزن** | الأوردر اتأكد الصبح.<br>ليه لسه مستني الطباعة والشحن.<br>لحد بالليل؟ | شارة «معلّق» `#C92A2A` تتحول لشارة «جاهز للشحن» `#0F8A5F` عبر مسار `R→L`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `58.0s`)

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | لسه بتغيّر حالة كل أوردر.<br>وتطبع البوليصة وترفعها للشحن.<br>واحد واحد بإيدك كل يوم؟ | **بتغيّر الحالة**<br>**واحد واحد بإيدك؟** | `HookCard` · Night Canvas `#081110` · أيقونة Lucide `Workflow` بلون `#3EC8B7` | بطاقات طلبات تتحرك `R→L` + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.4s` |
| **B — الجسر** | `3.0` | `3.0s` | بدل المتابعة اليدوية.<br>شوف رحلة الأوردر الكاملة الأول. | **من الرسالة للشحن**<br>**في مسار واحد** | بطاقة جسر `#0E1A19` وإطار `#1C2E2C` تقود لـ `AST-01` | دخول موسيقى `105 BPM` (`-18dB`) @ `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) | تنفيذ مطابق لـ `AST-01` بحركة `R→L` + `SFX` المعتمدة |
| **D — عمق الميزة 1 (قاعدة الانتقال الزمني)** | `18.0` | `10.0s` | في شاشة أتمتة الطلبات.<br>بتعمل قاعدة زمنية بسيطة.<br>من حالة لحالة تانية.<br>بعد وقت محدد تختاره إنت. | **قواعد زمنية**<br>**لتغيير الحالة تلقائياً** | `/orders/automation` (`raw_orders_automation.mp4` جزء 1) · بطاقة إنشاء قاعدة: الحالة المصدر ← الحالة الهدف + المدة | زووم ناعم `1.00 → 1.12` · `AST-04` يضبط الحالة والوقت فيرسم سهم `#E2603F` يمتد `R→L` · `single_click` @ `22.5s` |
| **E — عمق الميزة 2 (سويتش الطباعة الآلية)** | `28.0` | `10.0s` | وكمان سويتش الطباعة الآلية.<br>أول ما الطلب يوصل للتجهيز.<br>الفاتورة والبوليصة يتبعتوا للطباعة.<br>من غير ضغطة زيادة من الموظف. | **طباعة تلقائية**<br>**مع مرحلة التجهيز** | `/orders/automation` (`raw_orders_automation.mp4` جزء 2) · تفعيل مفتاح أتمتة الطباعة الآلية + اختيار المرحلة المستهدفة | انتقال `RTL Slide` (`200ms`) · `AST-04` ينقر السويتش فيتحول لـ `#0F8A5F` + موجة تأكيد `R→L` · `single_click` @ `32.5s` |
| **F — عمق الميزة 3 (الشحن التلقائي مع Turbo)** | `38.0` | `10.0s` | وسويتش الشحن التلقائي مع Turbo.<br>الطلب المؤكد يطلعله بوليصة شحن.<br>ويتسجل في طابور التوصيل.<br>بضغطة تفعيل واحدة في الإعدادات. | **بوليصة Turbo**<br>**تلقائياً عند التأكيد** | `/orders/automation` (`raw_orders_automation.mp4` جزء 3) · تفعيل مفتاح الشحن التلقائي مع Turbo + معاينة سجل التنفيذ الآلي | انتقال `RTL Whip` (`200ms`) · `AST-04` ينقر سويتش Turbo ← شارة «نشط» `#0F8A5F` تظهر `R→L` · `clean_coin` @ `45.0s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `48.0` | `7.0s` | **الحد الصريح هنا مهم.**<br>الشحن التلقائي بيحتاج ربط حساب Turbo.<br>والطباعة بتحتاج تطبيق الطابعة شغال.<br>ومبنوعدش بنسبة توفير وقت ثابتة.<br>ابدأ حساب مجاني بدون بطاقة. | **تفعيل حسب إعداداتك**<br>**وبدون وعود وهمية**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` مع أيقونة `ShieldCheck` (`#3EC8B7`) | قطع نظيف (`Clean Cut`) · ظهور السطور `R→L` (`180ms`) · `soft_tick` @ `51.5s` |
| **H — `AST-02` كارت النهاية** | `55.0` | `3.0s` | اكتب كلمة اتمتة.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «اتمتة»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`اتمتة`** بلون `#FF8A68` | ظهور اللوجو + CTA + `maxp.online` بخط `IBM Plex Mono` · `low_boom` @ `55.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام:** `assets/raw-screens/raw_orders_automation.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · بيانات تجريبية فقط).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة |
|---|---|---|---|---|
| **1** | `/orders/automation` | عرض قائمة قواعد تغيير الحالة التلقائية، وإظهار إنشاء قاعدة جديدة (من حالة ← إلى حالة + المدة بالدقائق/الساعات). | `10ث` | استخدم بيانات تجريبية فقط. |
| **2** | `/orders/automation` | إبراز وتبديل مفتاح **أتمتة الطباعة الآلية** مع ربطه بحالة التجهيز. | `8ث` | بدون إظهار عناوين IP أو طابعات حقيقية حساسة. |
| **3** | `/orders/automation` | إبراز وتبديل مفتاح **الشحن التلقائي مع Turbo** ثم إظهار سجل القواعد المفعّلة. | `10ث` | **تحذير:** اشتغل على بيانات اختبار بدون رفع بوليصة حقيقية على حساب شحن حي، واعمل Blur `12px` على مفاتيح الـ API. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F027_D_StatusRuleFlowRTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="18.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_orders_automation.mp4 [00:00.0 - 00:10.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F) inside Night Canvas (#081110). Zero legacy purple/gold.
RTL_RULE: <html lang="ar" dir="rtl">. Rule connector arrow and progress highlight animate strictly R->L.
CAMERA: Smooth zoom 1.00 -> 1.12 ease-maxp on status rule builder row.
MOTION: AST-04 cursor clicks save rule -> 2px #E2603F connector line draws R->L from source status pill to target status pill in 14f.
CAPTION_OVERLAY (AST-06): "قواعد زمنية" / "لتغيير الحالة تلقائياً"
CONSTRAINTS: Synthetic demo orders only; no OS cursor; no RGB glitch; zero logo.
```

```text
SHOT: F027_EF_PrintAndTurboSwitches
FORMAT: 1080x1920 @ 60fps
DURATION: 20.0s (data-start="28.0" data-duration="20.0")
REFERENCE: assets/raw-screens/raw_orders_automation.mp4 [00:10.0 - 00:28.0]
PALETTE: Petrol & Persimmon + Signal Mint (#0F8A5F) active toggles.
RTL_RULE: RTL slide transitions (200ms) and active toggle status bars sweep R->L.
CAMERA: Macro zoom 1.00 -> 1.16 on print automation switch, then RTL Whip to Turbo automation switch.
MOTION: AST-04 clicks each toggle -> track smoothly fills #0F8A5F R->L; crisp Lucide Printer & Truck icons highlight with 1px #3EC8B7 border.
CAPTION_OVERLAY (AST-06): "طباعة تلقائية" / "وبوليصة Turbo عند التأكيد"
CONSTRAINTS: Blur any carrier token; zero live dispatch; no OS cursor; no glitch.
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)
- **عنوان YouTube (فصحى SEO):** `أتمتة حالات الطلبات والطباعة والشحن التلقائي مع Turbo في منصة MaxP`
- **كابشن الريلز والتيك توك:**
  ```text
  لسه بتغيّر حالة كل أوردر وتطبع وتبعت للشحن بإيدك؟
  في شاشة أتمتة الطلبات بتضبط القاعدة مرة واحدة: تغيير حالة، طباعة آلية، وبوليصة Turbo عند التأكيد.
  والأهم إن كل خطوة ماشية بضوابطك إنت.
  الحساب مجاني بدون بطاقة 👇 اكتب «اتمتة» في الكومنت
  ```
- **رسالة الرد التلقائي (كلمة `اتمتة`):**
  > أهلاً بك! ده رابط حسابك المجاني بدون بطاقة لتجربة أتمتة الطلبات والطباعة والشحن على MaxP: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_027` — اكتبلي عدد طلباتك اليومي لو تحب نجهزلك ديمو سريع.
- **الهاشتاجات:** `#تأكيد_اوردرات #تجارة_الكترونية_مصر #شحن_وتوصيل #اتمتة #MaxP`
- **فكرة الـ Thumbnail:** مفتاحا تشغيل مضيئان (`طباعة` + `Turbo`) بلون `#45C28E` فوق خلفية `#081110` وعنوان أبيض عريض: **«الأوردرات بتمشي لوحدها»**.

---

## 7. أمر التنفيذ الجاهز لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S1_F1_027_auto-print-turbo-automation.md` in HyperFrames using `assets/tokens.css`, `AST-01..AST-07`, and `assets/raw-screens/raw_orders_automation.mp4`.

Requirements:
1. Build `<html lang="ar" dir="rtl">` composition (`58.0s` total @ `60fps`) with 3 HookCard variants (`Hook A/B/C`, muted BGM `0.0–3.0s`), `AST-01` at `6.0–18.0s`, feature deep dives `D`–`F` (`18.0–48.0s`), Explicit Limit `G` (`48.0–55.0s`), and `AST-02` (`55.0–58.0s`, keyword `اتمتة`).
2. Sync timestamps to `assets/audio/vo/vo_027.mp3` (and `vo_ast01_tour_12s.mp3`), BGM `-18dB` after `3.0s`.
3. Enforce Petrol & Persimmon tokens ONLY (`#013735`/`#3EC8B7`/`#E2603F`/`#FF8A68`), strict `R->L` direction, zero `#9F59FF`/`#F5D48A`/`RGB Glitch`, zero prices/trial/guarantee/invented `%`, and `/auth/register` only.
4. Run `npx hyperframes check` and render `S1_F1_027_auto-print-turbo-automation_v1.mp4` in `9:16`, `1:1`, and `16:9`.
```
