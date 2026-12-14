# `S1_F1_029` — حاسبة أرباح وفحص وتزامن 8 منصات تجارة إلكترونية (`OmniSeller`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S1_F1_029_omniseller-8-marketplaces` |
| **ملف الرندر النهائي** | `S1_F1_029_omniseller-8-marketplaces_v1.mp4` |
| **الموسم (Season)** | الموسم الثالث (`Season 3`) |
| **الشريحة المستهدفة (Segment)** | `S1 / S3` — تجار أمازون ونون وجوميا وترينديول والمتاجر متعددة القنوات |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_omniseller_hub.mp4` + لقطات `AST-01` |
| **المسارات المعتمدة (Verified Routes)** | `/marketplace-hub/calculator` (مقارنة صافي الربح عبر المنصات) · `/marketplace-hub/studio` (فحص صحة الليستنج `/100` وإصلاحه بالـ AI) · `/marketplace-hub/market-ops` (تذاكر ومزامنة المخزون `StockSyncTicketsPanel`) |
| **الأرقام المعتمدة المستخدمة** | `100` (مؤشر صحة الليستنج `/100`) · `12` (ثانية المونتاج الثابت `AST-01`) |
| **الكلمة المفتاحية (Keyword CTA)** | **`منصات`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_029` |
| **تحذير مصداقية وخصوصية (TRUTH & PII GUARD)** | **لا تدّعِ مزامنة متجر شوبيفاي ثنائية حية (حالتها قيد التجهيز في `PlatformIntegrations.tsx` — المقارنة في الحاسبة فقط). استخدم أرقام منتجات تجريبية مع Blur لأي مفاتيح API.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(البيع بخسارة)* | **بتبيع على أمازون ونون**<br>**ومش عارف صافي ربحك؟** | بتبيع على أمازون ونون وجوميا.<br>ومش متأكد بعد العمولة والشحن.<br>المنتج ده كسبان ولا خسران؟ | بطاقات عمولات منصات تلتف `R→L` مع مؤشر ربح صافي `#45C28E`. |
| **Hook B** *(صحة الليستنج)* | **درجة منتجك `/100`**<br>**قبل ما ينزل الماركت بليس** | قبل ما ترفع منتجك على المنصات.<br>افحص صحة الليستنج من 100.<br>وصلّحه بالذكاء الاصطناعي فوراً. | عداد `AST-03` يرتفع `R→L` إلى `100`. |
| **Hook C** *(نفاد المخزون)* | **مخزونك خلص في منصة**<br>**واتبعت أوردر في التانية؟** | مخزونك خلص على منصة.<br>وجالك أوردر غرامة من منصة تانية؟<br>شوف تذاكر مزامنة المخزون. | تحذير مخزون `#C92A2A` يتحول لشارة مزامنة `#0F8A5F` بحركة `R→L`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | بتبيع على أمازون ونون وجوميا.<br>ومش متأكد بعد العمولة والشحن.<br>المنتج ده كسبان ولا خسران؟ | **بتبيع على منصات؟**<br>**اعرف صافي ربحك** | `HookCard` · Night Canvas `#081110` · أيقونة `Calculator` (`#3EC8B7`) | شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.4s` |
| **B — الجسر** | `3.0` | `3.0s` | في `OmniSeller` كله في مكان واحد.<br>وشوف رحلة الطلب الكاملة الأول. | **منصة أفق التجارة**<br>**لكل قنوات البيع** | بطاقة جسر `#0E1A19` وإطار `#1C2E2C` تقود لـ `AST-01` | دخول موسيقى `105 BPM` (`-18dB`) @ `3.0s` · `RTL Slide` · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** | تنفيذ مطابق لـ `AST-01` بحركة `R→L` + `SFX` المعتمدة |
| **D — عمق الميزة 1 (حاسبة أرباح المنصات)** | `18.0` | `10.0s` | في حاسبة المنصات.<br>تحط تكلفة المنتج والشحن.<br>فيقارنلك صافي الربح.<br>على أمازون ونون وجوميا وترينديول. | **حاسبة أرباح**<br>**أمازون ونون وجوميا** | `/marketplace-hub/calculator` (`raw_omniseller_hub.mp4` جزء 1) · إدخال التكلفة وظهور مقارنة العمولات وصافي الربح | زووم `1.00 → 1.12` · `AST-04` يضغط حساب فيظهر جدول المقارنة بأرقام `tabular-nums` · `single_click` @ `22.5s` |
| **E — عمق الميزة 2 (استوديو الليستنج وفحص `/100`)** | `28.0` | `11.0s` | وفي استوديو المنصات.<br>تفحص صحة صفحة منتجك من **100**.<br>وتظبط الصور والكلمات بالعربي والإنجليزي.<br>وتصلّح النواقص بضغطة AI. | **فحص صحة المنتج**<br>**من 100 بالـ AI** | `/marketplace-hub/studio` (`raw_omniseller_hub.mp4` جزء 2) · تبويب `ListingHealthPanel` + توليد وصف وصور جاهزة | `RTL Slide` (`200ms`) · `AST-03` يرفع عداد الجودة إلى `100` · `AST-04` ينقر زر الإصلاح · `single_click` @ `34.0s` |
| **F — عمق الميزة 3 (توزيع ومزامنة المخزون)** | `39.0` | `11.0s` | وفي عمليات السوق.<br>توزع مخزونك على القنوات.<br>وترصد أي فرق كميات فوراً.<br>من شاشة تذاكر مزامنة المخزون. | **مزامنة وتوزيع**<br>**المخزون بدون تضارب** | `/marketplace-hub/market-ops` (`raw_omniseller_hub.mp4` جزء 3) · تبويب المخزون وتذاكر مزامنة المخزون | `RTL Whip` (`200ms`) · شريط المزامنة يتحرك `R→L` بلون `#0F8A5F` · `clean_coin` @ `47.0s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا واضح.**<br>الربط المباشر بيحتاج مفاتيح حساب البائع.<br>وبعض الميزات في الاستوديو بتستخدم رصيد AI.<br>وتحديث الرسوم بيعتمد على بياناتك.<br>ابدأ حساب مجاني بدون بطاقة. | **ربط بحساب البائع**<br>**ورصيد AI حسب استخدامك**<br>*(ثم)*<br>**حساب مجاني بدون بطاقة** | بطاقة «الحد الصريح» (`#0E1A19` + `#1C2E2C`) توضح متطلبات الربط والرصيد بدون وعود مبيعات | قطع نظيف (`Clean Cut`) · ظهور السطور `R→L` · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة منصات.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «منصات»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · كلمة **`منصات`** بلون `#FF8A68` | ظهور اللوجو + CTA + `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام:** `assets/raw-screens/raw_omniseller_hub.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · منتجات تجريبية فقط).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة |
|---|---|---|---|---|
| **1** | `/marketplace-hub/calculator` | إدخال سعر بيع وتكلفة منتج تجريبي ومقارنة العمولات وصافي الربح بين المنصات (أمازون/نون/جوميا/ترينديول). | `10ث` | منتجات تجريبية فقط — لا تذكر ربط شوبيفاي مباشر. |
| **2** | `/marketplace-hub/studio` | عرض فحص صحة الليستنج **`/100`** واستوديو الصور والكلمات التعريفية. | `10ث` | تنبيه استهلاك رصيد AI الحقيقي — صوّر مرة واحدة. |
| **3** | `/marketplace-hub/market-ops` | عرض تبويب توزيع المخزون وتذاكر مزامنة المخزون (`StockSyncTickets`). | `9ث` | عمل Blur لأي مفاتيح API أو أسماء حسابات بائع حقيقية. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F029_D_MarketplaceProfitCalc
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="18.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_omniseller_hub.mp4 [00:00.0 - 00:10.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #0F8A5F) inside Night Canvas (#081110).
RTL_RULE: <html lang="ar" dir="rtl">. Comparison cards and profit margin highlight animate R->L.
CAMERA: Zoom 1.00 -> 1.12 ease-maxp across marketplace comparison table.
MOTION: AST-04 clicks Calculate -> tabular-nums net margin figures highlight R->L across Amazon/Noon/Jumia/Trendyol cards.
CAPTION_OVERLAY (AST-06): "حاسبة أرباح" / "أمازون ونون وجوميا"
CONSTRAINTS: Zero Shopify live sync claim; no OS cursor; zero logo.
```

```text
SHOT: F029_EF_ListingHealthAndStockSync
FORMAT: 1080x1920 @ 60fps
DURATION: 22.0s (data-start="28.0" data-duration="22.0")
REFERENCE: assets/raw-screens/raw_omniseller_hub.mp4 [00:10.0 - 00:29.0]
PALETTE: Petrol & Persimmon + Signal Mint (#0F8A5F).
RTL_RULE: Health score gauge /100 and stock sync bar draw strictly R->L.
CAMERA: RTL Slide into /marketplace-hub/studio health score /100, then RTL Whip to /marketplace-hub/market-ops stock sync panel.
MOTION: AST-03 pill counts cleanly up to 100; 2px #0F8A5F sync bar sweeps R->L across stock discrepancy ticket.
CAPTION_OVERLAY (AST-06): "فحص صحة المنتج" / "من 100 ومزامنة المخزون"
CONSTRAINTS: Blur any seller API tokens; zero invented %; no RGB glitch.
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)
- **عنوان YouTube (فصحى SEO):** `حاسبة أرباح أمازون ونون وجوميا ومزامنة المخزون في منصة أفق التجارة OmniSeller من MaxP`
- **كابشن الريلز والتيك توك:**
  ```text
  بتبيع على أمازون ونون وجوميا ومش متأكد من صافي الربح بعد العمولات؟
  حاسبة الأرباح، فحص صحة الليستنج من 100، وتذاكر مزامنة المخزون في مكان واحد.
  اعرف رقمك الصح قبل ما ترفع أي منتج.
  الحساب مجاني بدون بطاقة 👇 اكتب «منصات» في الكومنت
  ```
- **رسالة الرد التلقائي (كلمة `منصات`):**
  > أهلاً بك! ده رابط حسابك المجاني بدون بطاقة لتجربة أدوات OmniSeller على MaxP: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_029` — ابعتلي شغال على كام منصة عشان نجهزلك ديمو سريع.
- **الهاشتاجات:** `#أمازون_مصر #نون #جوميا #تجارة_الكترونية_مصر #MaxP`
- **فكرة الـ Thumbnail:** مؤشر جودة `100/100` بلون `#45C28E` بجانب مقارنة منصات بلون `#013735` وعنوان: **«اعرف ربحك على كل منصة»**.

---

## 7. أمر التنفيذ الجاهز لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S1_F1_029_omniseller-8-marketplaces.md` in HyperFrames using `assets/tokens.css`, `AST-01..AST-07`, and `assets/raw-screens/raw_omniseller_hub.mp4`.

Requirements:
1. Build `<html lang="ar" dir="rtl">` composition (`60.0s` @ `60fps`) with HookCard variants (`A/B/C`, silent BGM `0–3s`), `AST-01` (`6–18s`), `D`–`F` (`18–50s`), Explicit Limit `G` (`50–57s`), and `AST-02` (`57–60s`, keyword `منصات`).
2. Sync to `assets/audio/vo/vo_029.mp3` + `vo_ast01_tour_12s.mp3`.
3. NEVER claim Shopify live 2-way sync. Enforce Petrol & Persimmon ONLY, strict `R->L` direction, zero `#9F59FF`/`#F5D48A`/`RGB Glitch`, zero prices/trial/guarantee/invented `%`, and `/auth/register` only.
4. Run `npx hyperframes check` and render `S1_F1_029_omniseller-8-marketplaces_v1.mp4` in `9:16`, `1:1`, and `16:9`.
```
