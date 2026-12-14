# `S1_F1_009` — نظام النقاط والمستويات وتحويل الكوبون لكاش باك (`loyalty-points`)

> **المرجع التصميمي والأصول المشتركة:** `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` + `../../assets/tokens.css` (`AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف والمخرج (`File Code`)** | `S1_F1_009_loyalty-points` · ملف الرندر: `S1_F1_009_loyalty-points_v1.mp4` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — براندات الأزياء والأحذية والشنط ومتاجر الشراء المتكرر |
| **المدة الكلية (`Duration`)** | `58.0s` (`3480` إطار @ `60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **مسارات الواجهة الموثّقة (`Verified Routes`)** | `/customers/points-center` + `/customers/loyalty-tiers` + `/customers/settings` *(تبويب `الخصم بعد البيع` — تحويل الكوبون المنتهي تلقائياً لكاش باك)* |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/tour_05_points_center.mp4` + `assets/raw-screens/raw_loyalty_tiers.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الـ CTA والكلمة المفتاحية (`Keyword CTA`)** | «حساب مجاني بدون بطاقة» · كلمة الحلقة: **`ولاء`** · رابط التسجيل: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_009_loyalty-points` |

---

## 2. اختبارات الهوك A/B (`3 HookCard Variants` — `0.0–3.0s`)

> **شروط إلزامية لجميع الهوكات:** خلفية `#081110` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية أو أسعار مخترعة** · حركة `RTL (R→L)` حصراً · التزام كامل بألوان Petrol & Persimmon (صفر لون ذهبي أو بنفسجي قديم).

| النسخة | الزاوية | التعليق الصوتي (`VO` — مصري، ≤ 8 كلمات/جملة) | النص على الشاشة (`Screen Text` — ≤ 4 كلمات/سطر) | بصر الهوك (`HookCard Visual`) |
|---|---|---|---|---|
| **Hook A** *(الأساسي)* | تكلفة جلب عميل جديد vs رجوع العميل القديم | «بتدفع إعلان لكل أوردر؟ خلّي عميلك يرجع لوحده.» | `خلّي عميلك يرجع` / `من غير إعلان جديد` *(تمييز «يرجع» بـ `#FF8A68`)* | بطاقة `#0E1A19` عليها شارة عميل واحد تتكرر 3 مرات بحركة `RTL Slide (R→L)` مع عدّاد نقاط `AST-03` يصعد بـ `#45C28E` + `soft_tick` |
| **Hook B** | الكوبون اللي بينتهي ومابيتستخدمش | «عميلك ساب الكوبون وانتهى؟ حولهوله كاش باك أوتوماتيك.» | `الكوبون انتهى؟` / `يتحوّل كاش باك تلقائي` *(تمييز «كاش باك» بـ `#45C28E`)* | بطاقة كوبون `3 أيام` تنزلق `R→L` وتتحول بـ `RTL Wipe` نظيف إلى بطاقة محفظة كاش باك `#013735` بحد `#45C28E` |
| **Hook C** | 3 أدوات ولاء في نظام واحد | «نقاط، مستويات، وكوبون يتحوّل كاش باك. في نظام واحد.» | `نقاط + مستويات` / `وكوبون لكاش باك` *(تمييز «كاش باك» بـ `#3EC8B7`)* | 3 شارات نظيفة تدخل `R→L` بالتتابع: `نقاط` ← `مستويات` ← `كاش باك` بحدود `#3EC8B7` و`#E2603F` |

---

## 3. ورقة المشاهد الكاملة (`8-Segment HyperFrames Scene Sheet` — `58.0s`)

| المشهد | التوقيت (`data-start` / `data-duration`) | التعليق الصوتي (`VO` مصري ≤ 8 كلمات/جملة) | النص على الشاشة (`≤ 4 كلمات/سطر`) | المسار / المكون (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|
| **A** | `0.0s` / `3.0s` | «بتدفع إعلان لكل أوردر؟ خلّي عميلك يرجع لوحده.» | `خلّي عميلك يرجع` / `من غير إعلان جديد` | `HookCard` (A/B/C) على `#081110` | بطاقات تكرار الشراء تنزلق `R→L` في `200ms` · **صفر موسيقى · صفر لوجو** · `soft_tick @ 0.4s` |
| **B** | `3.0s` / `3.0s` | «أسهل بيعة هي للعميل اللي جرّبك قبل كده. وMaxP بيبنيله نظام ولاء كامل.» | `نظام ولاء متكامل` / `جوه شغلك` | بطاقة انتقال `#0E1A19` ← `AST-01` | `RTL Whip (R→L)` في `220ms` · شريط `2px #E2603F` يمتلئ `R→L` · دخول الموسيقى `-18dB` · `swoosh_200ms @ 3.0s` |
| **C** | `6.0s` / `12.0s` | *(أصوات `AST-01` الثابتة)* «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` → `طلب` → `تأكيد` → `شحنة` → `ولاء` → `خزنة` | **`AST-01`** (`ast01-tour-montage.html` — `6` محطات × `2.0s`) | مونتاج `AST-01` الثابت (`R→L` بالكامل، صفر لوجو، 720 إطار @ 60fps) |
| **D** | `18.0s` / `10.0s` | «نقف عند مركز النقاط والولاء. كل عميل بيكمل أوردر بياخد نقاط في رصيده. وتشوف سجل النقاط واستبدالها من شاشة واحدة.» | `مركز النقاط` / `رصيد وسجل لكل عميل` | `/customers/points-center` (`tour_05_points_center.mp4`) | `Zoom` `1.00→1.18` على عدّاد نقاط العميل · أرقام `AST-03` (`IBM Plex Mono tabular-nums`) تعمل rollup في `16f` · 6 نقاط `#45C28E` تصعد `16px` وتتلاشى · `soft_tick @ 22.5s` |
| **E** | `28.0s` / `11.0s` | «وتقسم عملاءك لمستويات ولاء واضحة. كل مستوى ليه مزايا حسب طلباته. عشان العميل المميز يحس بالفرق.» | `مستويات الولاء` / `مزايا للعميل المميز` | `/customers/loyalty-tiers` (`raw_loyalty_tiers.mp4` جزء 1) | `RTL Slide (R→L)` لعرض بطاقات المستويات · خط تقدم `2px #3EC8B7` يملأ `R→L` عبر شرائح المستويات · `AST-04` ينقر تفعيل مستوى · `single_click @ 33.0s` |
| **F** | `39.0s` / `8.0s` | «والحركة الأذكى في إعدادات الخصم بعد البيع: كوبون تلقائي صلاحيته 3 أيام. لو ماتستخدمش، يتحوّل تلقائي لكاش باك.» | `كوبون 3 أيام` / `انتهى؟ يتحوّل كاش باك` *(رقم `3` بـ `#45C28E`)* | `/customers/settings?tab=discount` (`AutoDiscountSettings` — خيار `تحويل المنتهي لكاش باك` · `raw_loyalty_tiers.mp4` جزء 2) | `Zoom` على مفتاح التفعيل `convertExpiredToCashback` · `AST-04` يفعّل المفتاح (`#0F8A5F`) · سهم `R→L` يحوّل أيقونة الكوبون إلى شارة كاش باك `#45C28E` · `single_click @ 42.5s`, `clean_coin @ 45.2s` |
| **G** | `47.0s` / `8.0s` | «قبل: عميل يشتري مرة ويمشي. بعد: نقاط، مستويات، وكوبون مايضيعش. **والحد الصريح:** فعّل القواعد وحدد سقف الخصم الأول. والنقاط للطلبات المكتملة بس. ابدأ بحساب مجاني بدون بطاقة.» | `ولاء بدون كوبون ضايع` / `شرط: تفعيل القواعد والسقف` | بطاقة قبل/بعد + شريط **الحد الصريح** (`#0E1A19` بحد أيمن `#E2603F`) | `RTL Wipe (R→L)` من قبل إلى بعد · شريط «الحد الصريح» يصعد `12px` في `200ms` · `swoosh_200ms @ 47.0s`, `soft_tick @ 51.5s` |
| **H** | `55.0s` / `3.0s` | «اكتب كلمة ولاء، والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب كلمة: ولاء` + `maxp.online` | **`AST-02`** (`ast02-end-card.html` — `#013735` + `maxp-logo-petrol-dark.svg`) | ظهور اللوجو (`0.0–0.2s`) ← صعود CTA وتمييز **`ولاء`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` يرسم `R→L` · `low_boom @ 55.0s` |

---

## 4. جدول تسجيل اللقطات الخام (`Screen-Record Shot List`)

- **ملفات التسجيل الموحدة:**
  1. `assets/raw-screens/tour_05_points_center.mp4` (`1920×1080 @ 60fps` · `RTL` نهاري `#F4F6F5`)
  2. `assets/raw-screens/raw_loyalty_tiers.mp4` (`1920×1080 @ 60fps` · `RTL` نهاري `#F4F6F5`)
- **ضوابط الخصوصية (PII Blur) والتجهيز:**
  - حساب ديمو مستقل بأسماء عملاء وأرقام هواتف وهمية 100% + Blur (`12px`) لأي رقم هاتف في جدول أعضاء مركز النقاط.
  - التأكد قبل التصوير من وجود 3 مستويات ولاء مضبوطة، وسجل نقاط لعميل ديمو، وتبويب `الخصم بعد البيع` مفتوح وجاهز لإظهار خيار `تحويل الكوبون المنتهي إلى كاش باك` بصلاحية **`3` أيام**.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | الملف المستهدف | المدة الخام |
|---|---|---|---|---|
| **1** | `/customers/points-center` | شاشة مركز النقاط: بطاقات إجمالي النقاط الممنوحة والمستبدلة + جدول العملاء الديمو وحركات النقاط. | `tour_05_points_center.mp4` | `15s` |
| **2** | `/customers/loyalty-tiers` | عرض بطاقات مستويات الولاء وشروط الترقية والمزايا المربوطة بكل مستوى. | `raw_loyalty_tiers.mp4` | `10s` |
| **3** | `/customers/settings` *(تبويب `الخصم بعد البيع`)* | الانتقال إلى تبويب **`الخصم بعد البيع`** داخل صفحة الإعدادات الموحدة (`الكاش باك` / `النقاط` / `الخصم بعد البيع` / `المستويات`)، إبراز حقل مدة الصلاحية (`3` أيام) وخيار **تحويل الكوبون غير المستخدم تلقائياً إلى كاش باك** (`convertExpiredToCashback`) والضغط على حفظ. | `raw_loyalty_tiers.mp4` | `12s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F009_PointsCenter_And_Tiers_RTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 & 16:9 responsive presets)
DURATION: 21.0s (data-start="18.0" data-duration="21.0")
REFERENCE: assets/raw-screens/tour_05_points_center.mp4 + assets/raw-screens/raw_loyalty_tiers.mp4 (0.0s-10.0s)
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5/#FFFFFF inside #0E1A19 frame; #013735 Deep Petrol, #3EC8B7 Night Petrol, #45C28E Night Mint, #E2603F Warm Persimmon
DIRECTION: Strict RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.18 onto points balance counter, then 220ms RTL Slide whip into /customers/loyalty-tiers cards
SUBJECT: Customer loyalty points rollup -> tier progression cards
MOTION: AST-03 IBM Plex Mono tabular-nums rolls up over 16f with 6 minimal #45C28E dots rising 16px and fading; tier progression bar fills strictly Right-to-Left (scaleX 0->1, transform-origin: right center) in #3EC8B7; AST-04 clicks tier card
AUDIO: soft_tick @ 22.5s, single_click @ 33.0s
CONSTRAINTS: Zero legacy gold or purple colors on any tier overlay; blur demo customer phone numbers 12px; zero OS cursor
```

```text
SHOT: F009_AutoDiscount_To_Cashback_Fallback
FORMAT: 1080x1920 @ 60fps
DURATION: 8.0s (data-start="39.0" data-duration="8.0")
REFERENCE: assets/raw-screens/raw_loyalty_tiers.mp4 (10.0s-22.0s)
TOKENS: import assets/tokens.css
PALETTE: #081110 canvas, #013735 card, #E2603F AST-04 ring, #0F8A5F toggle active, #45C28E cashback pill
DIRECTION: Strict RTL (R->L)
CAMERA: Tight zoom 1.04 -> 1.20 on /customers/settings?tab=discount toggle ("تحويل الكوبون المنتهي لكاش باك")
SUBJECT: Automatic post-purchase coupon (3-day validity) seamlessly morphing into wallet cashback when expired unused
MOTION: AST-04 pauses 6f and toggles switch ON (#0F8A5F); clean overlay diagram below draws an arrow strictly R->L from Lucide Ticket badge ("كوبون 3 أيام") into Lucide Wallet badge ("كاش باك تلقائي" in #45C28E) using 200ms ease-maxp
AUDIO: single_click @ 42.5s, clean_coin @ 45.2s
CONSTRAINTS: Zero invented discount percentages in captions/VO; zero RGB Glitch; stay inside 9:16 safe zones
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `نظام النقاط والولاء وتحويل الكوبون لكاش باك تلقائي في MaxP لزيادة رجوع العملاء`

- **الكابشن (4 أسطر جاهزة للنشر):**
  ```text
  العميل اللي اشترى منك مرة أسهل وأقرب عميل يشتري تاني — بس لو فضلت فاكره بميزة حقيقية.
  في MaxP بتدير مركز النقاط ومستويات الولاء، ومعاهم ميزة ذكية في إعدادات الخصم بعد البيع:
  كوبون تلقائي صلاحيته 3 أيام، ولو العميل ماستخدموش يتحوّل لوحده لكاش باك في محفظته (بعد تفعيل القواعد وسقف الخصم).
  اكتب كلمة «ولاء» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `ولاء`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تفعّل مركز النقاط ومستويات الولاء وتحويل الكوبون لكاش باك تلقائي:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_009_loyalty-points
  قولي متوسط تكرار الشراء عندك إيه وهساعدك تختار أنسب قاعدة نقاط ومستويات لمتجرك.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #نظام_الولاء #نقاط_الولاء #كاش_باك #الاحتفاظ_بالعملاء #متاجر_مصر #التجارة_الإلكترونية`

- **فكرة الصورة المصغّرة (`Thumbnail Concept`):**
  - خلفية `#081110` · في اليمين بطاقة كوبون `3 أيام` بحد `#E2603F` ← سهم نظيف `R→L` بلون `#3EC8B7` ← في اليسار بطاقة `كاش باك + نقاط` بلون `#013735` ورقم `#45C28E`.
  - عنوان عريض (`IBM Plex Sans Arabic Bold`): **`الكوبون انتهى؟`** بالأبيض + **`يتحوّل كاش باك`** بلون `#FF8A68`. صفر ذهب/بنفسجي، صفر نسب `%`، صفر وجوه.

---

## 7. `HYPERFRAMES EXECUTION PROMPT` (انسخ والصق مباشرة على الجهاز الآخر)

```markdown
Build and render MaxP feature video **`S1_F1_009_loyalty-points`** (58.0s @ 60fps) strictly from `scenarios/features/S1_F1_009_loyalty-points.md`, importing `assets/tokens.css` and shared components `AST-01` through `AST-07`.

### Mandatory Spec:
1. **HTML & Direction:** `<html lang="ar" dir="rtl">`. Every card stagger, tier progress bar, and coupon-to-cashback arrow MUST animate strictly **Right-to-Left (`R→L`)**.
2. **Palette Lock (Petrol & Persimmon ONLY):** `#081110`, `#0E1A19`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. **Zero legacy gold or purple colors** even on loyalty tier graphics. Zero `RGB Glitch`.
3. **Timeline (`58.0s` exact, 8 segments A–H):**
   - `A` (`data-start="0.0" data-duration="3.0"`): 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). **Zero music, zero logo, zero invented percentages or prices.**
   - `B` (`data-start="3.0" data-duration="3.0"`): Bridge card into tour; music enters `-18dB`.
   - `C` (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01`** (`ast01-tour-montage.html`) verbatim.
   - `D` (`data-start="18.0" data-duration="10.0"`): `/customers/points-center` from `assets/raw-screens/tour_05_points_center.mp4` + `AST-03` `tabular-nums` rollup + 6 rising `#45C28E` dots.
   - `E` (`data-start="28.0" data-duration="11.0"`): `/customers/loyalty-tiers` from `assets/raw-screens/raw_loyalty_tiers.mp4` (part 1) + `R→L` tier bar + `AST-04` click.
   - `F` (`data-start="39.0" data-duration="8.0"`): `/customers/settings?tab=discount` (`AutoDiscountSettings`) from `raw_loyalty_tiers.mp4` (part 2) — toggle `convertExpiredToCashback` ON + `R→L` coupon (`3` أيام) → cashback wallet visual.
   - `G` (`data-start="47.0" data-duration="8.0"`): Before/After `RTL Wipe (R→L)` + explicit limitation card («الحد الصريح: لازم تفعّل القواعد وتحدد سقف الخصم من الإعدادات، والنقاط بتتحسب على الطلبات المكتملة بس») + «حساب مجاني بدون بطاقة».
   - `H` (`data-start="55.0" data-duration="3.0"`): Embed **`AST-02`** (`ast02-end-card.html`, `#013735` bg, `maxp-logo-petrol-dark.svg`, CTA: `حساب مجاني بدون بطاقة` + keyword **`ولاء`** highlighted `#FF8A68`, URL `maxp.online`).
4. **Truth & Safety Guards:** Zero prices, zero "14-day trial", zero "guarantee", zero invented percentages (`%` forbidden in captions/VO), zero OS cursor, zero human faces, zero `/register/merchant`. Captions (`AST-06`) max 4 words/line inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`).
5. **Validation & Render:** Run `npx hyperframes check`, then render:
   - `out/S1_F1_009_loyalty-points_v1.mp4` (`1080×1920` — 9:16 primary + Hook B/C variants)
   - `out/S1_F1_009_loyalty-points_1x1_v1.mp4` (`1080×1080`)
   - `out/S1_F1_009_loyalty-points_16x9_v1.mp4` (`1920×1080`)
```
