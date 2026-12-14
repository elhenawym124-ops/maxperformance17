# `S1_F1_028` — المحاسبة التلقائية بدون إدخال يدوي + المشتريات والمخازن المتعددة

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S1_F1_028_auto-accounting-procurement` |
| **ملف الرندر النهائي** | `S1_F1_028_auto-accounting-procurement_v1.mp4` |
| **الموسم (Season)** | الموسم الثالث (`Season 3`) |
| **الشريحة المستهدفة (Segment)** | `S1 / S3` — أصحاب الشركات والتجار المتوسطون والمحاسبون |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_accounting_procurement.mp4` + لقطات `AST-01` |
| **المسارات المعتمدة (Verified Routes)** | `/procurement/purchase-orders` · `/inventory/warehouses` · `/accounting/settings` (الترحيل التلقائي للقيود) · `/accounting/entries` · `/accounting/vat-report` |
| **الأرقام المعتمدة المستخدمة** | `12` (ثانية المونتاج الثابت `AST-01`) · `3` (مراحل: مشتريات ← مخازن ← قيود) |
| **الكلمة المفتاحية (Keyword CTA)** | **`قيود`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_028` |
| **تحذير مصداقية وخصوصية (TRUTH & PII GUARD)** | **ممنوع نهائياً ادعاء أو تصوير تصدير `PDF / Excel` من `ReportDetailsViewer` (حالته قيد التجهيز). اعرض الميزانية وتقرير الضريبة داخل المتصفح فقط مع بيانات مالية وهمية.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(ألم الإدخال المزدوج)* | **المبيعات في حتة**<br>**والمحاسبة في شيت تاني؟** | كل فاتورة بيع وشراء.<br>المحاسب بيكتبها بإيده تاني.<br>عشان تطلع ميزانية آخر الشهر؟ | نافذتان متباعدتان تتلاقيان في شاشة واحدة بإطار `#3EC8B7` يتحرك `R→L`. |
| **Hook B** *(الترحيل الآلي)* | **قيد يومي متوازن**<br>**بيتولد لوحده فوراً** | فاتورة اتعملت أو مصروف اتصرف.<br>القيد اليومي يتولد لوحده.<br>من غير ما تكتب رقم. | قيد مزدوج (مدين/دائن) يظهر تلقائياً بخط `IBM Plex Mono` `R→L`. |
| **Hook C** *(الضرائب والموردين)* | **المشتريات والمخزن والضريبة**<br>**في نفس الدورة** | أمر شراء للمورد.<br>يدخل المخزن ويتسجل قيده.<br>ويسمّع في تقرير الضريبة. | 3 شارات متصلة بخط `#FF8A68` يتدفق `R→L`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | كل فاتورة بيع وشراء.<br>المحاسب بيكتبها بإيده تاني.<br>عشان تطلع ميزانية آخر الشهر؟ | **المبيعات في حتة**<br>**والمحاسبة في شيت تاني؟** | `HookCard` · Night Canvas `#081110` · أيقونة Lucide `BookOpenCheck` (`#3EC8B7`) | شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — الجسر** | `3.0` | `3.0s` | لما الحسابات تبقى جوه النظام.<br>شوف الرحلة من الأول للخزنة. | **التشغيل مربوط**<br>**بالحسابات مباشرة** | بطاقة جسر `#0E1A19` وإطار `#1C2E2C` تقود لـ `AST-01` | دخول موسيقى `105 BPM` (`-18dB`) @ `3.0s` · `RTL Slide` · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) | تنفيذ مطابق لـ `AST-01` بحركة `R→L` + `SFX` المعتمدة |
| **D — عمق الميزة 1 (المشتريات والمخازن المتعددة)** | `18.0` | `10.0s` | تبدأ من **أوامر الشراء**. <br>تستلم البضاعة من المورد.<br>فتدخل المخزن اللي تحدده.<br>بضغطة من نفس المنظومة. | **أمر شراء**<br>**يدخل المخزن فوراً** | `/procurement/purchase-orders` ← `/inventory/warehouses` (`raw_accounting_procurement.mp4` جزء 1) | زووم `1.00 → 1.12` · `AST-04` يفتح أمر الشراء ثم المخازن المتعددة بحركة `RTL Slide` · `single_click` @ `22.5s` |
| **E — عمق الميزة 2 (محرك الترحيل التلقائي والقيود)** | `28.0` | `11.0s` | وتفعل **الترحيل التلقائي** من الإعدادات.<br>أي بيع أو شراء أو مصروف.<br>بيطلعله قيد يومي متوازن.<br>تلقائي في دفتر القيود. | **ترحيل تلقائي**<br>**لقيد يومي متوازن** | `/accounting/settings` ← `/accounting/entries` (`raw_accounting_procurement.mp4` جزء 2) · تفعيل الترحيل التلقائي + ظهور القيد المزدوج (مدين/دائن) | `RTL Whip` (`200ms`) · `AST-04` ينقر سويتش الترحيل الآلي ثم يبرز صف القيد المزدوج بخط `IBM Plex Mono` · `single_click` @ `32.5s` + `soft_tick` @ `36.5s` |
| **F — عمق الميزة 3 (تقرير القيمة المضافة والقوائم)** | `39.0` | `11.0s` | وبنفس اللحظة يتحدث الأستاذ العام.<br>وميزان المراجعة وقائمة الدخل.<br>وكمان **تقرير ضريبة القيمة المضافة**.<br>كل حساباتك قدامك بدون فجوة. | **القوائم والضريبة**<br>**تتحدث لحظياً** | `/accounting/vat-report` + لمحة `/accounting/income-statement` (`raw_accounting_procurement.mp4` جزء 3) | `RTL Slide` (`200ms`) · شريط `#0F8A5F` يحدد إجمالي الضريبة `R→L` مع أرقام `tabular-nums` · `clean_coin` @ `47.0s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا مهم.**<br>تحتاج تضبط دليل الحسابات مرة واحدة.<br>عشان الترحيل الآلي يرمي في الحساب الصح.<br>والمراجعة دايماً مع محاسبك.<br>ابدأ حساب مجاني بدون بطاقة. | **اضبط الدليل مرة**<br>**والمراجعة لمحاسبك**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» (`#0E1A19` + `#1C2E2C`) — توضح ضرورة ربط دليل الحسابات أولاً بدون أي وعود تصدير PDF/Excel | قطع نظيف (`Clean Cut`) · ظهور السطور `R→L` · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة قيود.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «قيود»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · كلمة **`قيود`** بلون `#FF8A68` | ظهور اللوجو + CTA + `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام:** `assets/raw-screens/raw_accounting_procurement.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · أرقام وهمية 100%).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة |
|---|---|---|---|---|
| **1** | `/procurement/purchase-orders` + `/inventory/warehouses` | فتح أمر شراء تجريبي للمورد، ثم الانتقال لشاشة المخازن المتعددة لإظهار الأرصدة. | `9ث` | أسماء موردين وهمية. |
| **2** | `/accounting/settings` + `/accounting/entries` | إظهار تفعيل **الترحيل التلقائي للقيود** وربط الحسابات الافتراضية، ثم فتح `/accounting/entries` لإظهار قيد مزدوج متوازن مُنشأ تلقائياً. | `11ث` | أرقام وهمية فقط. |
| **3** | `/accounting/vat-report` | إظهار **تقرير ضريبة القيمة المضافة** داخل المتصفح. | `8ث` | **ممنوع تماماً** تصوير أو ذكر زر تصدير PDF/Excel. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F028_E_AutoPostingJournalEntry
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="28.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_accounting_procurement.mp4 [00:09.0 - 00:20.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #0F8A5F) inside Night Canvas (#081110).
RTL_RULE: <html lang="ar" dir="rtl">. Journal entry highlight bar and balance line animate R->L.
CAMERA: RTL Whip from /accounting/settings auto-posting toggle to /accounting/entries balanced debit/credit rows.
MOTION: AST-04 clicks auto-posting toggle -> 2px #0F8A5F hairline draws R->L across debit/credit entry row; tabular-nums figures lock cleanly.
CAPTION_OVERLAY (AST-06): "ترحيل تلقائي" / "لقيد يومي متوازن"
CONSTRAINTS: Synthetic numbers only; zero PDF/Excel export claim; no OS cursor; zero logo.
```

```text
SHOT: F028_F_VatReportLive
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="39.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_accounting_procurement.mp4 [00:20.0 - 00:28.0]
PALETTE: Petrol & Persimmon + Signal Mint (#0F8A5F).
RTL_RULE: Strict R->L highlight on VAT summary bar.
CAMERA: Clean RTL slide to /accounting/vat-report summary cards.
MOTION: AST-03 border frame highlights VAT net summary card in 12f R->L.
CAPTION_OVERLAY (AST-06): "القوائم والضريبة" / "تتحدث لحظياً"
CONSTRAINTS: Zero invented % savings; no OS cursor; no glitch.
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)
- **عنوان YouTube (فصحى SEO):** `الترحيل المحاسبي التلقائي والمشتريات والمخازن وتقرير ضريبة القيمة المضافة في MaxP`
- **كابشن الريلز واللينكدإن:**
  ```text
  لسه المحاسب بيعيد كتابة فواتير البيع والشراء بإيده كل شهر؟
  المشتريات، المخازن، الترحيل التلقائي للقيود، وتقرير الضريبة كلهم مربوطين في مسار واحد.
  اضبط دليل الحسابات مرة واحدة وخلي القيود تتولد أوتوماتيك.
  الحساب مجاني بدون بطاقة 👇 اكتب «قيود» في الكومنت
  ```
- **رسالة الرد التلقائي (كلمة `قيود`):**
  > أهلاً بك! ده رابط حسابك المجاني بدون بطاقة لتجربة المحاسبة والمشتريات والمخازن على MaxP: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_028` — ولو حابب ديمو 15 دقيقة لفريق الحسابات ابعتلي هنا.
- **الهاشتاجات:** `#محاسبة_مالية #ادارة_مخازن #مشتريات #ضريبة_القيمة_المضافة #MaxP`
- **فكرة الـ Thumbnail:** قيد يومي مزدوج بنظافة بترولي `#013735` وعنوان: **«قيود المحاسبة بتتعمل لوحدها»**.

---

## 7. أمر التنفيذ الجاهز لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S1_F1_028_auto-accounting-procurement.md` in HyperFrames using `assets/tokens.css`, `AST-01..AST-07`, and `assets/raw-screens/raw_accounting_procurement.mp4`.

Requirements:
1. Build `<html lang="ar" dir="rtl">` composition (`60.0s` @ `60fps`) with HookCard variants (`A/B/C`, silent BGM `0–3s`), `AST-01` (`6–18s`), `D`–`F` (`18–50s`), Explicit Limit `G` (`50–57s`), and `AST-02` (`57–60s`, keyword `قيود`).
2. Sync to `assets/audio/vo/vo_028.mp3` + `vo_ast01_tour_12s.mp3`.
3. NEVER claim or show PDF/Excel export in reports. Enforce Petrol & Persimmon ONLY, `R->L` direction, zero `#9F59FF`/`#F5D48A`/`RGB Glitch`, zero prices/trial/guarantee/invented `%`, and `/auth/register` only.
4. Run `npx hyperframes check` and render `S1_F1_028_auto-accounting-procurement_v1.mp4` in `9:16`, `1:1`, and `16:9`.
```
