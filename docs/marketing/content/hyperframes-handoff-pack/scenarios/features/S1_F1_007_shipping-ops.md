# `S1_F1_007` — تشغيل الشحن وأسطول المناديب وتسوية الـ COD (`shipping-ops`)

> **المرجع التصميمي والأصول المشتركة:** `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` + `../../assets/tokens.css` (`AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف والمخرج (`File Code`)** | `S1_F1_007_shipping-ops` · ملف الرندر: `S1_F1_007_shipping-ops_v1.mp4` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — متاجر الـ COD والبراندات التي تدير شحنات يومية وأسطول مناديب أو شركات شحن |
| **المدة الكلية (`Duration`)** | `62.0s` (`3720` إطار @ `60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **مسارات الواجهة الموثّقة (`Verified Routes`)** | `/shipping-ops` (`/parcels/new`, `/auto-assign`, `/rate-cards`) + `/shipping/couriers` (`/delivery-runs` وواجهة المندوب على الموبايل) + `/shipping-settlement` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/tour_04_shipping_ops.mp4` + `assets/raw-screens/raw_shipping_couriers_settle.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الـ CTA والكلمة المفتاحية (`Keyword CTA`)** | «حساب مجاني بدون بطاقة» · كلمة الحلقة: **`شحن`** · رابط التسجيل: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_007_shipping-ops` |

---

## 2. اختبارات الهوك A/B (`3 HookCard Variants` — `0.0–3.0s`)

> **شروط إلزامية لجميع الهوكات:** خلفية `#081110` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية أو أسعار مخترعة** · حركة `RTL (R→L)` حصراً · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones.

| النسخة | الزاوية | التعليق الصوتي (`VO` — مصري، ≤ 8 كلمات/جملة) | النص على الشاشة (`Screen Text` — ≤ 4 كلمات/سطر) | بصر الهوك (`HookCard Visual`) |
|---|---|---|---|---|
| **Hook A** *(الأساسي)* | ألم ضياع فلوس الـ COD ومتابعة المناديب | «شحنت الأوردرات، ومش عارف فلوسك مع مين؟» | `شحنت الأوردرات` / `وفلوسك مع مين؟` *(تمييز «مع مين؟» بـ `#FF8A68`)* | كارت `#0E1A19` مع 3 شارات حالة معلّقة (`عند المندوب` · `قيد التسليم` · `تسوية معلقة`) تتجمد بعلامة تنبيه `#C92A2A` تدخل `R→L` في `200ms` + `soft_tick` |
| **Hook B** | ألم التوزيع اليدوي للطرود | «لسه بتوزّع الشحنات على المناديب بورقة وواتساب؟» | `توزيع الشحنات` / `من غير ورقة` *(تمييز «من غير ورقة» بـ `#3EC8B7`)* | أيقونة `Lucide Truck` + بطاقة طرد تنزلق `R→L` إلى بطاقة مندوب متاح بحد `#3EC8B7` وتتحول شارتها إلى `#0F8A5F` |
| **Hook C** | شاشة واحدة من البوليصة للتسوية | «من بوليصة الشحن لحد تسوية الكاش. شاشة واحدة.» | `من البوليصة` / `لحد تسوية الكاش` *(تمييز «تسوية الكاش» بـ `#45C28E`)* | شريط مسار أفقي `R→L` من `3` نقاط (`طرد` ← `مندوب` ← `تسوية COD`) يضيء بالتتابع بـ `#E2603F` ثم `#45C28E` |

---

## 3. ورقة المشاهد الكاملة (`8-Segment HyperFrames Scene Sheet` — `62.0s`)

| المشهد | التوقيت (`data-start` / `data-duration`) | التعليق الصوتي (`VO` مصري ≤ 8 كلمات/جملة) | النص على الشاشة (`≤ 4 كلمات/سطر`) | المسار / المكون (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|
| **A** | `0.0s` / `3.0s` | «شحنت الأوردرات، ومش عارف فلوسك مع مين؟» | `شحنت الأوردرات` / `وفلوسك مع مين؟` | `HookCard` (A/B/C) على `#081110` | بطاقات حالة الشحن تدخل `RTL Slide (R→L)` في `200ms` · شارة `#C92A2A` للتنبيه · **صفر موسيقى · صفر لوجو** · `soft_tick @ 0.4s` |
| **B** | `3.0s` / `3.0s` | «الشحن مش مجرد بوليصة بتتطبع. ده تشغيل كامل لحد التحصيل.» | `تشغيل شحن كامل` / `لحد التحصيل` | بطاقة انتقال `#0E1A19` ← `AST-01` | `RTL Whip (R→L)` في `220ms` · خط `2px #E2603F` يرسم `R→L` · دخول الموسيقى `-18dB` · `swoosh_200ms @ 3.0s` |
| **C** | `6.0s` / `12.0s` | *(أصوات `AST-01` الثابتة)* «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` → `طلب` → `تأكيد` → `شحنة` → `ولاء` → `خزنة` | **`AST-01`** (`ast01-tour-montage.html` — `6` محطات × `2.0s`) | مونتاج `AST-01` الثابت (`R→L` بالكامل، صفر لوجو، 720 إطار @ 60fps) |
| **D** | `18.0s` / `11.0s` | «نقف عند تشغيل الشحن. بتنشئ الطرد مباشرة من `/shipping-ops`. وبزر التوزيع التلقائي، يتوزّع للمندوب الأنسب. حسب المنطقة والحمل.» | `إنشاء طرد + توزيع` / `تلقائي على المندوب` | `/shipping-ops` + `/shipping-ops/parcels/new` + `/shipping-ops/auto-assign` (`tour_04_shipping_ops.mp4`) | `Zoom` `1.00→1.18` على نموذج إنشاء الطرد ← `RTL Slide (R→L)` إلى شاشة التوزيع التلقائي (`أقل حمل` / `حسب المنطقة`) · `AST-04` ينقر «تطبيق التوزيع» · مسح باركود `2px #E2603F` يتحرك `R→L` · `single_click @ 23.0s`, `swoosh_200ms @ 25.5s` |
| **E** | `29.0s` / `11.0s` | «أسطولك الداخلي شغال معاك لحظة بلحظة. كل مندوب شايف خط سيره على موبايله. وكروت الأسعار بتحسب تكلفة كل محافظة أوتوماتيك.» | `أسطول المناديب +` / `كروت أسعار المحافظات` | `/shipping/couriers` + واجهة خط سير المندوب على الموبايل + `/shipping-ops/rate-cards` (`raw_shipping_couriers_settle.mp4` جزء 1) | إطار موبايل نظيف `#0E1A19` ينزلق `R→L` بجانب لوحة الأسطول · تحديث حالة الشحنة إلى «تم التسليم» بشارة `#0F8A5F` · `RTL Slide` لجدول `Rate Cards` · `single_click @ 34.0s`, `soft_tick @ 37.5s` |
| **F** | `40.0s` / `10.0s` | «وعند آخر اليوم، مفيش حسابات تايهة. شاشة تسويات COD بتورّيك اللي اتسلّم والاتّحصّل. واللي لسه عند كل مندوب أو شركة.» | `تسوية الـ COD` / `كل مليم متسجّل` | `/shipping-settlement` (`raw_shipping_couriers_settle.mp4` جزء 2) | `Zoom` على جدول التسويات ومجموع التحصيل · أرقام `AST-03` (`IBM Plex Mono tabular-nums`) تعمل rollup في `16f` · خط سفلي `1px #E2603F` يرسم `R→L` تحت صافي التسوية · `clean_coin @ 46.0s` |
| **G** | `50.0s` / `9.0s` | «قبل: طرود مبعثرة وكاش مش متراجع. بعد: بوليصة، توزيع، أسطول، وتسوية معاً. **والحد الصريح:** جهّز المناطق وكروت الأسعار الأول. وربط شركات الشحن يحتاج مفاتيح حسابك. ابدأ بحساب مجاني بدون بطاقة.» | `شحن وتسوية مضبوطة` / `شرط: تجهيز المناطق والأسعار` | بطاقة قبل/بعد + شريط **الحد الصريح** (`#0E1A19` بحد أيمن `#E2603F`) | `RTL Wipe (R→L)` من قبل إلى بعد · شريط «الحد الصريح» يصعد `12px` في `200ms` · `swoosh_200ms @ 50.0s`, `soft_tick @ 55.0s` |
| **H** | `59.0s` / `3.0s` | «اكتب كلمة شحن، وهنبعتلك الرابط فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب كلمة: شحن` + `maxp.online` | **`AST-02`** (`ast02-end-card.html` — `#013735` + `maxp-logo-petrol-dark.svg`) | ظهور اللوجو (`0.0–0.2s`) ← صعود CTA وتمييز **`شحن`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` يرسم `R→L` · `low_boom @ 59.0s` |

---

## 4. جدول تسجيل اللقطات الخام (`Screen-Record Shot List`)

- **ملفات التسجيل الموحدة:**
  1. `assets/raw-screens/tour_04_shipping_ops.mp4` (`1920×1080 @ 60fps` · `RTL` نهاري `#F4F6F5`)
  2. `assets/raw-screens/raw_shipping_couriers_settle.mp4` (`1920×1080 @ 60fps` · `RTL` نهاري `#F4F6F5`)
- **ضوابط الخصوصية (PII Blur) والتجهيز:**
  - أسماء عملاء ومناديب وعناوين وأرقام هواتف **وهمية 100%** داخل حساب الديمو (مع Blur `12px` لأي رقم هاتف أو رقم قومي أو حساب بنكي في شاشة التسوية).
  - التأكد قبل التصوير من تفعيل تطبيق `internal-courier-fleet` وإضافة 3 مناديب ديمو و`Rate Card` لـ3 محافظات (القاهرة، الجيزة، الإسكندرية) و5 طرود جاهزة للتوزيع والتسوية.
  - **ممنوع** إظهار مفاتيح API حقيقية لشركات شحن خارجية أثناء التسجيل.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | الملف المستهدف | المدة الخام |
|---|---|---|---|---|
| **1** | `/shipping-ops` + `/shipping-ops/parcels/new` | لوحة تشغيل الشحن الرئيسية ← فتح «طرد جديد» ← عرض بيانات المستلم والمحافظة ومبلغ الـ COD والضغط على حفظ لتوليد رقم التتبع/الباركود. | `tour_04_shipping_ops.mp4` | `12s` |
| **2** | `/shipping-ops/auto-assign` | اختيار المحافظة وإستراتيجية التوزيع (`أقل حمل LEAST_LOAD` أو `حسب المنطقة ZONE_PRIORITY`) ← الضغط على «اقتراح التوزيع» ثم «تطبيق التوزيع» لتعيين الطرود للمناديب. | `tour_04_shipping_ops.mp4` | `12s` |
| **3** | `/shipping/couriers` + واجهة المندوب على الموبايل (`/shipping/delivery-runs`) | عرض قائمة مناديب الأسطول الداخلي وحالة كل مندوب ← عرض شاشة خط سير المندوب (بتصغير المتصفح لمقاس الموبايل `390px` لإظهار تجربة المندوب الحقيقية) وتغيير حالة شحنة إلى «تم التسليم». | `raw_shipping_couriers_settle.mp4` | `12s` |
| **4** | `/shipping-ops/rate-cards` | استعراض جدول كروت الأسعار حسب المحافظة (تكلفة الشحن والمرتجع لكل منطقة). | `raw_shipping_couriers_settle.mp4` | `6s` |
| **5** | `/shipping-settlement` | فتح شاشة تسويات الشحن والـ COD: عرض إجمالي المحصّل، مصاريف الشحن، الصافي المستحق، وتأكيد تسوية دفعة تجريبية. | `raw_shipping_couriers_settle.mp4` | `10s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F007_Parcel_And_AutoAssign_RTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 & 16:9 responsive presets)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/tour_04_shipping_ops.mp4
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5/#FFFFFF inside #0E1A19 bezel; Deep Petrol #013735, Warm Persimmon #E2603F, Signal Mint #0F8A5F
DIRECTION: Strict RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.18 on NewParcelPage save action, then 220ms RTL Slide whip into AutoAssignPage strategy selector & assignment rows
SUBJECT: Parcel barcode generation followed by automated courier assignment row turning assigned
MOTION: 2px #E2603F barcode scanner beam sweeps strictly R->L across parcel code in 10f; AST-04 24px persimmon ring clicks "تطبيق التوزيع" (6f pause + click pulse); assigned badge fills #013735 R->L with #0F8A5F checkmark
AUDIO: single_click @ 23.0s, swoosh_200ms @ 25.5s
CONSTRAINTS: Zero OS cursor, zero faces, zero RGB Glitch, phone numbers blurred 12px
```

```text
SHOT: F007_Fleet_MobileRun_And_RateCards
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_shipping_couriers_settle.mp4 (0.0s-18.0s)
TOKENS: import assets/tokens.css
PALETTE: #081110 backdrop, #0E1A19 phone bezel with 1px #3EC8B7 rim, Day UI inside screen, #45C28E delivery confirmation pill
DIRECTION: Strict RTL (R->L)
CAMERA: Smooth RTL Slide (220ms) bringing courier mobile run mockup in from right over blurred fleet dashboard, then clean cut to RateCardsPage table
SUBJECT: Internal fleet list + courier mobile delivery run toggle ("تم التسليم") + governorate rate cards table
MOTION: Mobile frame enters translateX(+120px -> 0) R->L with ease-maxp; AST-04 taps delivery confirmation button; status pill pulses subtly to #0F8A5F; hairline highlight bar scans rate card row R->L
AUDIO: single_click @ 34.0s, soft_tick @ 37.5s
CONSTRAINTS: No stock hands holding phone, no OS cursor, all captions inside 9:16 safe zones
```

```text
SHOT: F007_COD_Settlement_Rollup
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_shipping_couriers_settle.mp4 (18.0s-28.0s)
TOKENS: import assets/tokens.css
PALETTE: #081110 canvas, #013735 Deep Petrol summary pill, #45C28E Night Mint net figure, #E2603F 1px underline
DIRECTION: Strict RTL (R->L)
CAMERA: Tight settle zoom 1.02 -> 1.15 on COD settlement totals row
SUBJECT: /shipping-settlement net COD collected vs shipping fees breakdown
MOTION: AST-03 .maxp-number-pill counters animate with IBM Plex Mono tabular-nums rollup over 16f (settle 120%->100%); 1px #E2603F hairline draws R->L under net amount in 12f
AUDIO: clean_coin @ 46.0s
CONSTRAINTS: Zero invented price claims in VO/captions, zero purple/gold legacy colors
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `إدارة الشحن وأسطول المناديب وتسويات الـ COD في MaxP من البوليصة لحد التحصيل`

- **الكابشن (4 أسطر جاهزة للنشر):**
  ```text
  الشحن في متاجر الدفع عند الاستلام مش بوليصة بس — ده توزيع، متابعة مندوب، وتسوية كاش كل يوم.
  في MaxP بتنشئ الطرد، توزّعه تلقائي على المندوب حسب المنطقة والحمل، وتتابع خط سيره وكروت أسعار المحافظات.
  وفي آخر اليوم شاشة تسويات الـ COD بتورّيك اللي اتسلّم واللي اتّحصّل والباقي بوضوح (بعد تجهيز المناطق وكروت الأسعار).
  اكتب كلمة «شحن» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `شحن`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة لتجربة تشغيل الشحن، التوزيع التلقائي للمناديب، وتسويات الـ COD:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_007_shipping-ops
  لو عندك أسطول مناديب داخلي أو شغال مع شركات شحن، قولي نظام شغلك إيه وهساعدك تظبطه.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #إدارة_الشحن #الدفع_عند_الاستلام #تسوية_COD #مناديب_شحن #متاجر_مصر #التجارة_الإلكترونية`

- **فكرة الصورة المصغّرة (`Thumbnail Concept`):**
  - خلفية `#081110` مع لقطة مقسومة نظيفاً: يميناً شاشة `/shipping-ops/auto-assign` ويساراً بطاقة تسوية COD بحد `#3EC8B7` وشريط باركود يقطعه خط `#E2603F` أفقي `R→L`.
  - عنوان عريض (`IBM Plex Sans Arabic Bold`): **`شحن + أسطول`** بالأبيض + **`وتسوية COD`** بلون `#FF8A68` مع أيقونة `Lucide Truck` نظيفة. صفر وجوه، صفر أسعار، صفر إيموجي.

---

## 7. `HYPERFRAMES EXECUTION PROMPT` (انسخ والصق مباشرة على الجهاز الآخر)

```markdown
Build and render MaxP feature video **`S1_F1_007_shipping-ops`** (62.0s @ 60fps) strictly from `scenarios/features/S1_F1_007_shipping-ops.md`, importing `assets/tokens.css` and shared components `AST-01` through `AST-07`.

### Mandatory Spec:
1. **HTML & Direction:** `<html lang="ar" dir="rtl">`. All slides, barcode scanner beams, step indicators, and underlines MUST animate strictly **Right-to-Left (`R→L`)**.
2. **Palette Lock (Petrol & Persimmon ONLY):** `#081110`, `#0E1A19`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero purple/gold legacy colors, zero `RGB Glitch`, zero stock hands/faces.
3. **Timeline (`62.0s` exact, 8 segments A–H):**
   - `A` (`data-start="0.0" data-duration="3.0"`): 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). **Zero music, zero logo, zero invented percentages/prices.**
   - `B` (`data-start="3.0" data-duration="3.0"`): Bridge into tour; music fades in `-18dB`.
   - `C` (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01`** (`ast01-tour-montage.html`) verbatim.
   - `D` (`data-start="18.0" data-duration="11.0"`): `/shipping-ops` parcel creation + `/shipping-ops/auto-assign` from `assets/raw-screens/tour_04_shipping_ops.mp4` + `R→L` `#E2603F` barcode sweep + `AST-04` click.
   - `E` (`data-start="29.0" data-duration="11.0"`): `/shipping/couriers` fleet + mobile courier delivery run overlay + `/shipping-ops/rate-cards` from `assets/raw-screens/raw_shipping_couriers_settle.mp4` (part 1).
   - `F` (`data-start="40.0" data-duration="10.0"`): `/shipping-settlement` COD reconciliation from `raw_shipping_couriers_settle.mp4` (part 2) with `AST-03` `tabular-nums` rollup + `R→L` `#E2603F` underline.
   - `G` (`data-start="50.0" data-duration="9.0"`): Before/After `RTL Wipe (R→L)` + explicit limitation card («الحد الصريح: لازم تجهّز المناطق وكروت الأسعار الأول، وربط شركات الشحن الخارجية يحتاج مفاتيح حسابك») + «حساب مجاني بدون بطاقة».
   - `H` (`data-start="59.0" data-duration="3.0"`): Embed **`AST-02`** (`ast02-end-card.html`, `#013735` bg, `maxp-logo-petrol-dark.svg`, CTA: `حساب مجاني بدون بطاقة` + keyword **`شحن`** highlighted `#FF8A68`, URL `maxp.online`).
4. **Truth & Safety Guards:** Zero prices, zero "14-day trial", zero "guarantee", zero invented percentages, zero OS cursor, zero `/register/merchant`. Captions (`AST-06`) max 4 words/line inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`).
5. **Validation & Render:** Run `npx hyperframes check` (RTL ligatures, safe zones, zero banned colors/glitch), then render:
   - `out/S1_F1_007_shipping-ops_v1.mp4` (`1080×1920` — 9:16 primary + Hook B/C variants)
   - `out/S1_F1_007_shipping-ops_1x1_v1.mp4` (`1080×1080`)
   - `out/S1_F1_007_shipping-ops_16x9_v1.mp4` (`1920×1080`)
```
