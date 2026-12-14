# `S1_F1_022` — حاسبات الربحية والميديا باينج الـ `12` المدمجة (`12 Built-in Profit & Media-Buying Calculators`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (`File Code`)** | `S1_F1_022_12-profit-calculators` |
| **ملف الرندر النهائي** | `S1_F1_022_12-profit-calculators_v1.mp4` |
| **الموسم (`Season`)** | `Season 2` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — أصحاب المتاجر، تجار الـ COD، والميديا بايرز قبل إطلاق الحملات والعروض |
| **المدة الكلية (`Duration`)** | `60.0s` (`3600 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s` ثابت `12.0s`) · `AST-02` (`57.0–60.0s` ثابت `3.0s`) · `AST-03..AST-07` |
| **المسارات الـ `12` الموثّقة (`Verified Routes`)** | `/tools/profitability-engine` (`ProfitabilityEngine`) · `/tools/product-break-even` (`ProductBreakEven` CAC/ROAS) · `/tools/discount-impact` (`DiscountImpact`) · `/tools/refund-rate` (`RefundRate`) · `/tools/clv-calculator` (`CLVCalculator`) · `/campaign-calculator` (`CampaignCalculator`) · `/tools/monthly-pnl` (`MonthlyPnL`) · `/tools/break-even` · `/tools/pricing-strategy` · `/tools/ad-budget-planner` · `/tools/shipping-optimizer` · `/tools/upsell-planner` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_12_profit_calculators.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الأرقام المعتمدة المستخدمة** | `12` (`12` حاسبة ربحية وميديا باينج مدمجة) · `144` / `23` (في الـ DM فقط) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`حاسبة`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_022_12-profit-calculators` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`3 HookCard Variants` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` (`Calculator` / `TrendingUp`) · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية مخترعة** · حركة `RTL (R→L)` حصراً.

| النسخة | الزاوية | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|---|
| **Hook A** *(الأساسي — البيع الكتير بدون صافي ربح)* | ليه المبيعات شغالة والربح مش واضح | «مبيعاتك شغالة، بس فين صافي الربح؟<br>`12` حاسبة مدمجة تحسبلك قبل ما تصرف.» | **`12`** `حاسبة ربحية` / `قبل ما تصرف إعلان` *(رقم `12` في `.maxp-number-pill`)* | كبسولة `AST-03` (`12`) تصعد بـ `tabular-nums` وخط `2px #3EC8B7` يمسح `R→L` فوق بطاقة `CAC/ROAS` · **صفر موسيقى** · `soft_tick @ 0.5s` |
| **Hook B** *(زاوية الخصم والمرتجعات)* | أثر الخصم والمرتجع على مكسبك | «قبل ما تعمل خصم وتخسر مكسبك.<br>احسب أثر الخصم والمرتجعات في ثواني.» | `أثر الخصم والمرتجع` / `قبل إطلاق العرض` *(تمييز «المرتجع» بـ `#FF8A68`)* | شريط توازن `2px #E2603F` يتحرك `R→L` من `DiscountImpact` إلى `RefundRate` · `single_click @ 1.3s` |
| **Hook C** *(زاوية الميديا بايرز — CAC وROAS وP&L)* | أدوات جاهزة بدل شيتات إكسل مكسورة | «سيبك من شيتات الإكسل المتقطعة.<br>`12` حاسبة ربحية وإعلانات جوه MaxP.» | `وداعاً لشيتات الإكسل` / **`12`** `حاسبة مدمجة` | 4 شارات أدوات (`ROAS` ← `Refund` ← `CLV` ← `P&L`) تنزلق `R→L` بحد `#3EC8B7` · `soft_tick @ 1.2s` |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8-Segment Scene Sheet` · `A`–`H` · الإجمالي `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر أسعار اشتراك · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الواجهة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0` | «مبيعاتك شغالة، بس فين صافي الربح؟<br>`12` حاسبة مدمجة تحسبلك قبل ما تصرف.» *(أو Hook B/C)* | **`12`** `حاسبة ربحية` / `قبل ما تصرف إعلان` | `HookCard` (`#081110` + `AST-03` للرقم `12` + أيقونة Lucide `Calculator` `#3EC8B7`) | صعود `AST-03` (`12`) بـ `tabular-nums` + شريط `#3EC8B7` يمتد `R→L` · **صفر موسيقى** · **صفر لوجو** · `soft_tick @ 0.5s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «الحساب الصح بيحمي كل أوردر بيخرج.<br>شوف رحلة الأوردر الكاملة في MaxP.» | `أرقامك وأوردراتك` / `في نظام واحد` | بطاقة جسر `#0E1A19` بحد `#1C2E2C` + خط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0` | «رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) + مؤثرات `AST-01` الأصلية |
| **D — محرك الربحية ونقطة التعادل (`ProfitabilityEngine` + `ProductBreakEven`)** | `18.0` | `11.0` | «جوه `/tools/*` عندك `12` حاسبة جاهزة.<br>تبدأ بـ `ProfitabilityEngine` لحساب هامش متجرك.<br>و`ProductBreakEven` لنقطة التعادل والـ `CAC` والـ `ROAS`.<br>عشان تعرف سقف تكلفة الأوردر بدقة.» | `محرك الربحية` / `وCAC وROAS` | `/tools/profitability-engine` + `/tools/product-break-even` (`raw_12_profit_calculators.mp4` جزء 1) | `Zoom` `1.00→1.15` على حقول التكلفة ومخرجات `CAC / ROAS` (`IBM Plex Mono tabular-nums`) · `AST-04` يعدّل رقم تكلفة تجريبي فيتحدث شريط التعادل `R→L` بلون `#3EC8B7` · `single_click @ 22.0s`, `soft_tick @ 26.8s` |
| **E — أثر الخصم والمرتجعات وقيمة العميل (`DiscountImpact` + `RefundRate` + `CLV`)** | `29.0` | `11.0` | «عايز تعمل عرض خصم؟ افتح `DiscountImpact`.<br>وشوف أثر المرتجعات الفعلي في `RefundRate`.<br>واحسب قيمة العميل طويلة المدى في `CLVCalculator`.<br>قبل ما تغيّر أي سعر.» | `الخصم والمرتجع` / `وقيمة العميل CLV` | `/tools/discount-impact` + `/tools/refund-rate` + `/tools/clv-calculator` (`raw_12_profit_calculators.mp4` جزء 2) | `RTL Whip` (`200ms`) + فلاش أبيض `2f` (`0.08`) · تنقّل سريع نظيف `R→L` بين الحاسبات الثلاث · تمييز مؤشر الهامش بعد الخصم بحد `#E2603F` · `swoosh_200ms @ 29.0s`, `single_click @ 35.5s` |
| **F — حاسبة الحملات وقائمة الدخل الشهرية (`CampaignCalculator` + `MonthlyPnL`)** | `40.0` | `10.0` | «وللميديا بايرز، `CampaignCalculator` تخطط ميزانية الحملة.<br>و`MonthlyPnL` تجمعلك الإيراد والمصاريف في صافي شهري.<br>ومعاهم التسعير والشحن والأبسيل.<br>كل الـ `12` أداة مفتوحة في لوحتك.» | `حاسبة الحملات` / `وMonthly PnL` | `/campaign-calculator` + `/tools/monthly-pnl` (`raw_12_profit_calculators.mp4` جزء 3) | `RTL Slide` (`200ms`) · `Zoom` `1.00→1.14` على سطر الصافي في `MonthlyPnL` (`tabular-nums`) · خط `2px #0F8A5F` يرسم `R→L` تحت ملخص الأرباح والخسائر · `clean_coin @ 47.0s` |
| **G — الحد الصريح + الـ CTA** | `50.0` | `7.0` | «**الحد الصريح:** الحاسبات دي للتخطيط والمحاكاة الرقمية.<br>دقتها بتعتمد على إدخال تكاليفك الحقيقية صح.<br>ومش بديل عن المحاسب القانوني.<br>ابدأ **حساب مجاني بدون بطاقة** واكتب **`حاسبة`**.» | `الحد الصريح` / `أدخل تكاليفك بدقة` *(ثم)* `اكتب كلمة:` **`حاسبة`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» بحد أيمن `#E2603F` + شارة **`حاسبة`** (`#FF8A68`) | شريط `2px #3EC8B7` يرسم `R→L` · `2f 8% white flash` قبل `AST-02` · `soft_tick @ 50.6s`, `swoosh_200ms @ 56.8s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0` | «اكتب **`حاسبة`** والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`حاسبة`** + `maxp.online` | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`#013735` · `maxp-logo-petrol-dark.svg` · `maxp.online` بـ `#3EC8B7`) | ظهور اللوجو (`0.0–0.2s`) ← CTA وتمييز **`حاسبة`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 57.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_12_profit_calculators.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي · أرقام مدخلات افتراضية نظيفة).
- **ضوابط الخصوصية والمصداقية (`PII Blur & Truth Guard`):**
  - استخدام أرقام محاكاة تجريبية واضحة للمنتج والإعلان (بدون عرض قوائم دخل حقيقية لشركة فعلية) وطمس اسم الشركة في الشريط العلوي (`12px Blur`) إن لزم.
  - **تأكيد مهم:** عدم الإيحاء في التعليق أو الكابشن بأن الأرقام الظاهرة في الحاسبة هي «عوائد مضمونة» أو «أسعار اشتراك MaxP».

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/tools/profitability-engine` + `/tools/product-break-even` | إدخال تكلفة منتج وشحن افتراضية في `ProfitabilityEngine` ثم فتح `ProductBreakEven` لإظهار حساب نقطة التعادل والـ `CAC` والـ `ROAS` لحظياً. | `11s` |
| **2** | `/tools/discount-impact` + `/tools/refund-rate` + `/tools/clv-calculator` | تحريك مدخلات `DiscountImpact` لإظهار أثر الخصم على الهامش، ثم لقطة سريعة لـ `RefundRate` (أثر المرتجعات) و`CLVCalculator` (قيمة العميل). | `11s` |
| **3** | `/campaign-calculator` + `/tools/monthly-pnl` | فتح `CampaignCalculator` لإدخال ميزانية حملة تجريبية، ثم الانتقال إلى `MonthlyPnL` لعرض جدول الإيرادات والمصروفات وصافي النتيجة الشهرية. | `10s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F022_D_ProfitEngine_And_BreakEven_RTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 and 16:9 responsive presets)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_12_profit_calculators.mp4 [00:00.0 - 00:11.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI (#F4F6F5 / #FFFFFF / #013735 Deep Petrol / #3EC8B7 / #E2603F Persimmon) inside #081110 Night framing
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.15 onto ProfitabilityEngine inputs and ProductBreakEven (CAC/ROAS) telemetry outputs
SUBJECT: Live interactive margin and break-even CAC/ROAS calculation inside /tools/profitability-engine and /tools/product-break-even
MOTION:
  - AST-03 Number Pill displays "12" in IBM Plex Mono tabular-nums (16f rollup).
  - AST-04 24px #E2603F ring adjusts an input slider -> break-even hairline bar updates strictly R->L in #3EC8B7.
CAPTION_OVERLAY (AST-06 inside safe zones): "محرك الربحية" / "وCAC وROAS"
CONSTRAINTS: Zero invented profit percentages in VO/captions; zero subscription price claims; zero OS cursor; zero faces; zero legacy purple/gold hues.
```

```text
SHOT: F022_E_Discount_Refund_CLV_Trio_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_12_profit_calculators.mp4 [00:11.0 - 00:22.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #FFFFFF + #013735 Deep Petrol + #E2603F Warm Persimmon + #3EC8B7 Night Petrol
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp RTL whip slide (200ms) + 2f 8% white flash stepping cleanly R->L across DiscountImpact, RefundRate, and CLVCalculator
SUBJECT: Simulating discount margin erosion, return-rate cost impact, and customer lifetime value before launching promos
MOTION:
  - Subtle 2px #E2603F indicator traces R->L across each calculator header pill as it enters frame; tabular-nums outputs update cleanly with zero bounce.
CAPTION_OVERLAY (AST-06): "الخصم والمرتجع" / "وقيمة العميل CLV"
CONSTRAINTS: Zero OS arrow cursor; zero glitch effects; strict IBM Plex Mono for numbers only; zero logo.
```

```text
SHOT: F022_F_CampaignCalc_And_MonthlyPnL_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_12_profit_calculators.mp4 [00:22.0 - 00:32.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5 + #013735 Deep Petrol + #0F8A5F Signal Mint + #E2603F Persimmon
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean RTL slide (200ms) from /campaign-calculator to /tools/monthly-pnl; tight 1.14 focus onto the Monthly P&L summary row
SUBJECT: Media-buying CampaignCalculator feeding into a clear MonthlyPnL operating projection
MOTION:
  - 2px #0F8A5F hairline draws strictly R->L beneath the MonthlyPnL net summary row in 12f.
CAPTION_OVERLAY (AST-06): "حاسبة الحملات" / "وMonthly PnL"
CONSTRAINTS: Demo simulation numbers only (blur live tenant name); zero guaranteed-return claims; zero prices; zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `12 حاسبة ربحية وميديا باينج مدمجة في MaxP: نقطة التعادل CAC/ROAS، الخصم، المرتجع، وMonthly P&L`

- **كابشن النشر (4 أسطر جاهزة):**
  ```text
  قبل ما تزوّد ميزانية إعلان أو تعمل خصم عشوائي، لازم تشوف أثره الحقيقي على صافي ربحك.
  جوه MaxP عندك 12 حاسبة مدمجة: ProfitabilityEngine، نقطة التعادل (CAC/ROAS)، أثر الخصم والمرتجعات، CLV، حاسبة الحملات، وقائمة الدخل الشهرية MonthlyPnL.
  كلها أدوات محاكاة وتخطيط سريعة من نفس لوحة متجرك (دقتها تعتمد على إدخال تكاليفك الحقيقية وليست بديلاً عن المحاسب القانوني).
  اكتب كلمة «حاسبة» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `حاسبة`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تستخدم الـ 12 حاسبة ربحية وميديا باينج (نقطة التعادل CAC/ROAS، أثر الخصم والمرتجع، CLV، حاسبة الحملات، وMonthly P&L) ضمن 144 تطبيق منهم 23 تطبيق مجاني:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_022_12-profit-calculators
  قولي أي حاسبة محتاج تبدأ بيها لمتجرك دلوقتي وهنبعتلك مسارها المباشر.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #حاسبة_الأرباح #ROAS #CAC #ميديا_باينج #التجارة_الإلكترونية #تسعير_المنتجات #مصر`

- **فكرة الصورة المصغرة (`Thumbnail Concept`):**
  خلفية `Night Canvas` (`#081110`) بدون وجوه. يميناً كبسولة رقم كبيرة **`12`** بخط `IBM Plex Mono` داخل إطار `#013735` بحد `#E2603F` ← يساراً شبكة نظيفة من 4 شارات: `CAC / ROAS` · `Refund` · `CLV` · `Monthly P&L` بحد `#3EC8B7`. عنوان عريض (`IBM Plex Sans Arabic Bold`): **`12 حاسبة ربحية`** بالأبيض + **`قبل ما تصرف إعلان`** بلون `#FF8A68`.

---

## 7. أمر التنفيذ الجاهز للنسخ (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Build and render MaxP Season 2 feature video `S1_F1_022_12-profit-calculators` (`60.0s` / `3600 frames @ 60fps`) strictly from `scenarios/features/S1_F1_022_12-profit-calculators.md`, importing `assets/tokens.css` and shared assets `AST-01` through `AST-07`.

Mandatory Execution Spec:
1. Composition & Direction: `<html lang="ar" dir="rtl">`. Fonts: `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers, KPI codes (`CAC/ROAS/CLV/PnL`), and `maxp.online`. Every gauge, slide, and summary underline MUST animate strictly Right-to-Left (`R->L`).
2. Palette Lock (Petrol & Persimmon ONLY): `#081110`, `#0E1A19`, `#1C2E2C`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero banned legacy purple/gold colors, zero glitch effects, zero spin/bounce, zero OS cursor, zero faces.
3. Exact 8-Segment Timeline (`60.0s`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): Render 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). Strictly ZERO music and ZERO logo.
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card into full lifecycle + enter `-18dB` music at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01_TourMontage_12s`** verbatim (`6` stations x `2.0s`, zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="11.0"`): Implement `F022_D_ProfitEngine_And_BreakEven_RTL` using `assets/raw-screens/raw_12_profit_calculators.mp4` (`00:00–00:11`) showing `/tools/profitability-engine` and `/tools/product-break-even` (`CAC/ROAS`) with `AST-03` pill (`12`).
   - Segment E (`data-start="29.0" data-duration="11.0"`): Implement `F022_E_Discount_Refund_CLV_Trio_RTL` (`00:11–00:22`) showing `/tools/discount-impact`, `/tools/refund-rate`, and `/tools/clv-calculator`.
   - Segment F (`data-start="40.0" data-duration="10.0"`): Implement `F022_F_CampaignCalc_And_MonthlyPnL_RTL` (`00:22–00:32`) showing `/campaign-calculator` and `/tools/monthly-pnl`.
   - Segment G (`data-start="50.0" data-duration="7.0"`): Explicit Limit (`الحد الصريح`) Night Surface card (`#0E1A19`) clarifying calculators are planning/simulation tools dependent on accurate cost inputs and do not replace a certified accountant, plus "حساب مجاني بدون بطاقة" and keyword pill `حاسبة` (`#FF8A68`).
   - Segment H (`data-start="57.0" data-duration="3.0"`): Embed shared **`AST-02_EndCard_3s`** (`#013735` bg, `assets/logos/maxp-logo-petrol-dark.svg`, CTA keyword `حاسبة` in `#FF8A68`, URL `maxp.online` in `#3EC8B7`).
4. Truth & Privacy Guard: Only approved number `12` (for the 12 calculators and `AST-01` 12s) in copy. Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration URL strictly `/auth/register`. Blur any live tenant name. Keep all `AST-06` captions inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`). Render labeled RTL placeholders if raw clip is absent.
5. QA & Render: Run `npx hyperframes check` and confirm zero errors and exact `60.0s` duration, then export `out/S1_F1_022_12-profit-calculators_v1.mp4` (`9:16` + Hook B/C variants), `out/S1_F1_022_12-profit-calculators_1x1_v1.mp4`, and `out/S1_F1_022_12-profit-calculators_16x9_v1.mp4`.
```
