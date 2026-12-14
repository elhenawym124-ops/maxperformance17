# `S1_F1_006` — بث قوالب واتساب الرسمية بدون حظر (`template-broadcast`)

> **المرجع التصميمي والأصول المشتركة:** `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` + `../../assets/tokens.css` (`AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف والمخرج (`File Code`)** | `S1_F1_006_template-broadcast` · ملف الرندر: `S1_F1_006_template-broadcast_v1.mp4` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — براندات الأزياء والأحذية والشنط ومتاجر الـ COD في مصر |
| **المدة الكلية (`Duration`)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **مسارات الواجهة الموثّقة (`Verified Routes`)** | `/whatsapp/meta-templates` + `/whatsapp/template-broadcast` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_whatsapp_broadcast.mp4` + لقطات المونتاج الثابت `tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4` (عبر `AST-01`) |
| **الـ CTA والكلمة المفتاحية (`Keyword CTA`)** | «حساب مجاني بدون بطاقة» · كلمة الحلقة: **`بث`** · رابط التسجيل: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_006_template-broadcast` |
| **قاعدة بصرية حرجة (`Critical Visual Guard`)** | **ممنوع تماماً تأثير `RGB Glitch`** — يُستبدل التحذير من الحظر بشريحة تنبيه نظيفة بلون Signal Red (`#C92A2A`) تدخل بحركة `RTL Slide` من اليمين إلى اليسار (`200ms`) |

---

## 2. اختبارات الهوك A/B (`3 HookCard Variants` — `0.0–3.0s`)

> **شروط إلزامية لجميع الهوكات:** خلفية `#081110` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية مخترعة** · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones (`9:16`) · إشعار التحذير بلون `#C92A2A` يدخل بـ `RTL Slide` نظيف (صفر Glitch).

| النسخة | الزاوية | التعليق الصوتي (`VO` — مصري، ≤ 8 كلمات/جملة) | النص على الشاشة (`Screen Text` — ≤ 4 كلمات/سطر) | بصر الهوك (`HookCard Visual`) |
|---|---|---|---|---|
| **Hook A** *(الأساسي)* | الخوف من حظر رقم البيزنس | «بعتّ رسالة جماعية للعملاء، ورقم واتساب اتحظر؟» | `رقم واتساب اتحظر؟` / `البث العشوائي السبب` *(تمييز «اتحظر» بـ `#FF8A68`)* | كارت `#0E1A19` بحد `#1C2E2C` + شريحة تنبيه `#C92A2A` (`تم تقييد الإرسال العشوائي`) تنزلق `R→L` في `200ms` بدون أي Glitch + `soft_tick` |
| **Hook B** | المقارنة مع القوالب الرسمية | «بتبعت عروضك من رقم عادي؟ ده بيضيع تعبك.» | `رسالة جماعية صح` / `بقالب Meta معتمد` *(تمييز «معتمد» بـ `#45C28E`)* | انقسام رأسي نظيف: أعلى كارت تحذير `#C92A2A` (إرسال عشوائي) يخرج يساراً `R→L` ويدخل مكانه شارة `#013735` + `#0F8A5F` (`قالب معتمد`) |
| **Hook C** | قياس النتيجة الحقيقية بالأرقام الأربعة | «بعتّ للعملاء وماعرفتش مين فتح؟ شوف الأربعة دول.» | `4 أرقام حقيقية` / `لكل حملة واتساب` *(رقم `4` في `.maxp-number-pill` بـ `#45C28E`)* | أربع شارات `IBM Plex Mono tabular-nums` تضيء بتتابع `R→L`: `اتبعت` · `اتسلّم` · `اتفتح` · `اترد` |

---

## 3. ورقة المشاهد الكاملة (`8-Segment HyperFrames Scene Sheet` — `60.0s`)

> **توزيع الصوت (`AST-07`):** صفر موسيقى في `0.0–3.0s` · دخول موسيقى `100 BPM` على `-18dB` عند `3.0s` · صوت مصري واضح `-4dB` · مؤثرات `AST-07` الأربعة فقط (`single_click`, `soft_tick`, `swoosh_200ms`, `clean_coin`).

| المشهد | التوقيت (`data-start` / `data-duration`) | التعليق الصوتي (`VO` مصري ≤ 8 كلمات/جملة) | النص على الشاشة (`≤ 4 كلمات/سطر`) | المسار / المكون (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|
| **A** | `0.0s` / `3.0s` | «بعتّ رسالة جماعية للعملاء، ورقم واتساب اتحظر؟» | `رقم واتساب اتحظر؟` / `البث العشوائي السبب` | `HookCard` (A/B/C) على `#081110` + Toast `#C92A2A` | شريحة تحذير `#C92A2A` تدخل `RTL Slide (R→L)` في `200ms` (`--ease-maxp`) · **صفر Glitch · صفر موسيقى** · `soft_tick @ 0.4s` |
| **B** | `3.0s` / `3.0s` | «الحل مش إنك توقف عروضك. الحل تبعت بقالب رسمي جوه نظامك.» | `بث رسمي آمن` / `جوه نظام شغلك` | بطاقة انتقال `#0E1A19` ← تمهيد `AST-01` | `RTL Whip` في `220ms` (`R→L`) · شريط تقدم `2px #E2603F` يمتلئ `R→L` · دخول الموسيقى `-18dB` · `swoosh_200ms @ 3.0s` |
| **C** | `6.0s` / `12.0s` | *(أصوات `AST-01` الثابتة)* «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` → `طلب` → `تأكيد` → `شحنة` → `ولاء` → `خزنة` | **`AST-01`** (`ast01-tour-montage.html` — 6 محطات × `2.0s`) | مونتاج `AST-01` المقفول (`R→L` بالكامل، صفر لوجو، 720 إطار @ 60fps) + مؤثرات `AST-01` القياسية |
| **D** | `18.0s` / `11.0s` | «نقف عند بث القوالب. أول خطوة، تفتح قوالب Meta المعتمدة. تختار القالب اللي عليه موافقة جاهزة.» | `قوالب Meta المعتمدة` / `موافقة قبل الإرسال` | `/whatsapp/meta-templates` (`raw_whatsapp_broadcast.mp4` جزء 1) | `Zoom` ناعم `1.00→1.18` على جدول القوالب · مؤشر `AST-04` يقف `6f` وينقر شارة `معتمد` (`#0F8A5F`) · خط فاصل `#3EC8B7` يرسم `R→L` · `single_click @ 22.5s` |
| **E** | `29.0s` / `11.0s` | «تدخل على بث القوالب. تحدد قائمة عملائك أو التصنيف الصح. وتجدول ميعاد الإرسال في 3 خطوات.» | `استهداف + جدولة` / `في 3 خطوات` *(رقم `3` بـ `#45C28E`)* | `/whatsapp/template-broadcast` — تبويب إنشاء الحملة (`CreateCampaignTab`) + اختيار القائمة (`CustomerListsTab`) + `scheduleAt` | `RTL Slide` بين القالب والجمهور والجدولة (`R→L`, `220ms`) · `AST-04` يختار قائمة العملاء ثم حقل التاريخ والوقت · `single_click @ 33.0s`, `soft_tick @ 37.2s` |
| **F** | `40.0s` / `9.0s` | «وبعد البث، مفيش تخمين. بتشوف 4 أرقام حقيقية قدامك: اتبعت، اتسلّم، اتفتح، واترد.» | `4 مؤشرات حقيقية:` / `اتبعت · اتسلّم · اتفتح · اترد` | `/whatsapp/template-broadcast` — تبويب التحليلات (`BroadcastAnalyticsTab`) | أربع بطاقات `AST-03` (`IBM Plex Mono tabular-nums`) تنزلق بتتابع `R→L` (فارق `6f` لكل بطاقة) · rollup الأرقام في `16f` · أشرطة التقدم تملأ `R→L` · `soft_tick @ 42.0s`, `clean_coin @ 46.5s` |
| **G** | `49.0s` / `8.0s` | «قبل: إرسال عشوائي وخوف حظر. بعد: حملة رسمية وأرقام واضحة. **والحد الصريح:** لازم ربط رسمي وموافقة Meta على القالب الأول. ابدأ بحساب مجاني بدون بطاقة.» | `بث رسمي (4 مؤشرات)` / `شرط: قالب Meta معتمد` | بطاقة مقارنة قبل/بعد + شريط **الحد الصريح** (`#0E1A19` + خط `#E2603F` يمين) | انقسام نظيف `RTL Wipe (R→L)` من قبل إلى بعد · شريط «الحد الصريح» يصعد `12px` في `200ms` بدون مبالغة · `swoosh_200ms @ 49.0s`, `soft_tick @ 53.5s` |
| **H** | `57.0s` / `3.0s` | «اكتب كلمة بث، والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب كلمة: بث` + `maxp.online` | **`AST-02`** (`ast02-end-card.html` — خلفية `#013735` + `maxp-logo-petrol-dark.svg`) | ظهور اللوجو (`0.0–0.2s`) ← صعود CTA وتمييز **`بث`** بـ `#FF8A68` (`0.25–0.5s`) ← ظهور `maxp.online` وخط `1px` يرسم `R→L` · `low_boom @ 57.0s` |

---

## 4. جدول تسجيل اللقطات الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_whatsapp_broadcast.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي).
- **ضوابط الخصوصية (PII Blur) والحساب:**
  - استخدام حساب ديمو مستقل بأسماء وأرقام هواتف وهمية 100% (`01000000001`..).
  - تطبيق Gaussian Blur (`12px`) على أي رقم هاتف، معرّف WABA، أو Access Token لو ظهر بالخطأ.
  - **ملاحظة كريدت/رسائل:** لا تبعت حملة حقيقية لقائمة كبيرة أثناء التصوير — استخدم قائمة تجريبية من `3` أرقام ديمو فقط أو اعرض حملة تجريبية مكتملة سابقاً في تبويب التحليلات.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/whatsapp/meta-templates` | عرض جدول قوالب Meta الرسمية، التركيز على شارة الحالة `معتمد (APPROVED)` وفئة القالب (`UTILITY` / `MARKETING`) ومعاينة نص القالب العربي. | `8s` |
| **2** | `/whatsapp/template-broadcast` *(تبويب إنشاء حملة)* | اختيار الجلسة الرسمية المتصلة، اختيار القالب المعتمد، كتابة اسم حملة تجريبية (مثلاً: `عرض كولكشن الشتاء`). | `7s` |
| **3** | `/whatsapp/template-broadcast` *(الجمهور + الجدولة)* | فتح اختيار الجمهور (`قوائم العملاء` / `التصنيفات` / `التاجز`)، اختيار قائمة عملاء ديمو، وتحديد تاريخ ووقت في حقل الجدولة (`scheduleAt`) ثم معاينة زر الإرسال/الجدولة. | `8s` |
| **4** | `/whatsapp/template-broadcast` *(تبويب التحليلات `BroadcastAnalyticsTab`)* | فتح تحليلات الحملة وإظهار الأربعة مؤشرات الحقيقية بوضوح: **اتبعت** · **اتسلّم** · **اتفتح** · **اترد** مع شريط التقدم الخاص بكل مؤشر. | `7s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F006_Hook_WarningToast_CleanRTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 & 16:9 responsive presets)
DURATION: 3.0s (data-start="0.0" data-duration="3.0")
TOKENS: import assets/tokens.css
PALETTE: Night Canvas #081110, Night Surface #0E1A19, Night Line #1C2E2C, Signal Red #C92A2A, Night Persimmon #FF8A68, White #FFFFFF
DIRECTION: Strict RTL (R->L)
CAMERA: Static editorial frame with subtle 1.00 -> 1.04 scale-in over 180f
SUBJECT: Clean Signal Red (#C92A2A) warning toast card ("تم تقييد الإرسال العشوائي") with crisp Lucide ShieldAlert icon (stroke-width 2px) above centered AST-06 Arabic hook headline
MOTION: Toast slides in strictly Right-to-Left (translateX +80px -> 0) over 12f with cubic-bezier(0.16,1,0.3,1); 2px #C92A2A hairline draws R->L along top edge; zero RGB Glitch, zero shake, zero chromatic aberration
AUDIO: ZERO music; single soft_tick @ 0.4s; Egyptian VO starts immediately at 0.05s
CONSTRAINTS: No OS cursor, no human faces, no logo, no purple/gold legacy hues, all text inside 9:16 safe zones (top 180px, bottom 360px, right 120px, left 60px)
```

```text
SHOT: F006_Template_Select_And_Schedule
FORMAT: 1080x1920 @ 60fps (crop focus) / 1920x1080
DURATION: 22.0s (data-start="18.0" data-duration="22.0")
REFERENCE: assets/raw-screens/raw_whatsapp_broadcast.mp4 (0.0s-22.0s)
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5/#FFFFFF framed inside #0E1A19 Night bezel with 1px #1C2E2C border; highlights #013735 Deep Petrol, #0F8A5F Signal Mint, #E2603F Warm Persimmon
DIRECTION: Strict RTL (R->L)
CAMERA: Zoom 1.00 -> 1.18 onto approved Meta template badge (0-11s), then RTL Slide whip (220ms) into audience picker & scheduleAt date field (11-22s)
SUBJECT: Real MaxP UI showing /whatsapp/meta-templates APPROVED pill -> /whatsapp/template-broadcast list selection & schedule picker
MOTION: AST-04 24px #E2603F ring glides smoothly R->L, pauses 6f, clicks (100%->84%->100% + 48px fade ring); subtle 2px #3EC8B7 progress step indicator fills R->L across 3 steps (القالب -> الجمهور -> الجدولة)
AUDIO: single_click @ 22.5s, single_click @ 33.0s, soft_tick @ 37.2s
CONSTRAINTS: Zero OS arrow cursor, PII phone numbers blurred 12px, zero RGB Glitch
```

```text
SHOT: F006_Analytics_FourMetrics_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 9.0s (data-start="40.0" data-duration="9.0")
REFERENCE: assets/raw-screens/raw_whatsapp_broadcast.mp4 (22.0s-30.0s)
TOKENS: import assets/tokens.css
PALETTE: #081110 canvas, #013735 Deep Petrol pills, #3EC8B7 Night Petrol bars, #45C28E Night Mint counters, #E2603F accent stroke
DIRECTION: Strict RTL (R->L)
CAMERA: Macro zoom 1.04 -> 1.14 centered on BroadcastAnalyticsTab 4-metric strip
SUBJECT: 4 real delivery metric cards — اتبعت (Sent), اتسلّم (Delivered), اتفتح (Read), اترد (Replied)
MOTION: 4 AST-03 cards stagger in R->L (6f stagger, 14f ease-maxp); IBM Plex Mono tabular-nums counters roll up over 16f (max 120% settle); horizontal progress bars inside each card fill strictly Right-to-Left (scaleX 0->1, transform-origin: right center)
AUDIO: soft_tick @ 42.0s, clean_coin @ 46.5s
CONSTRAINTS: Zero invented percentages in captions, no emojis, no RGB Glitch, stay inside safe zones
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `شرح بث قوالب واتساب الرسمية في MaxP: إرسال جماعي آمن بدون حظر وبـ 4 مؤشرات حقيقية`

- **الكابشن (4 أسطر جاهزة للنشر):**
  ```text
  البث العشوائي على واتساب مش بس بيضيع مجهودك — ده بيعرّض رقم شغلك للحظر.
  في MaxP بتبعت عروضك بقوالب Meta المعتمدة، وتستهدف قوائم عملائك وتجدول الميعاد في 3 خطوات.
  وبعد الإرسال بتشوف 4 أرقام حقيقية قدامك: اتبعت، اتسلّم، اتفتح، واترد (بشرط ربط واتساب الرسمي وموافقة القالب).
  اكتب كلمة «بث» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `بث`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تجرب بث قوالب واتساب الرسمية ومتابعة الـ 4 مؤشرات من مكان واحد:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_006_template-broadcast
  لو عندك استفسار عن ربط واتساب الرسمي أو اعتماد القوالب، اكتبلي هنا وأنا معاك خطوة بخطوة.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #واتساب_بيزنس #قوالب_واتساب #التجارة_الإلكترونية #تسويق_واتساب #متاجر_مصر #نظام_تشغيل_التجارة`

- **فكرة الصورة المصغّرة (`Thumbnail Concept` — `16:9` و `9:16` Cover):**
  - خلفية `#081110` مع لقطة حقيقية لشاشة `/whatsapp/template-broadcast` مائلة بزاوية هادئة `0deg` داخل إطار `#1C2E2C`.
  - في اليمين (أعلى): شارة تحذير صغيرة `#C92A2A` عليها أيقونة قفل مكسور مشطوب ← وسهم `R→L` بلون `#E2603F` يشير إلى شارة `#013735` + `#0F8A5F` مكتوب عليها `قالب معتمد`.
  - عنوان عريض (`IBM Plex Sans Arabic Bold`): **`بث واتساب رسمي`** باللون الأبيض + **`بدون حظر`** بلون `#FF8A68` + 4 شارات صغيرة أسفلها (`اتبعت · اتسلّم · اتفتح · اترد`). صفر وجوه، صفر إيموجي، صفر Glitch.

---

## 7. `HYPERFRAMES EXECUTION PROMPT` (انسخ والصق مباشرة على الجهاز الآخر)

```markdown
Build and render MaxP feature video **`S1_F1_006_template-broadcast`** (60.0s @ 60fps) strictly from `scenarios/features/S1_F1_006_template-broadcast.md`, importing `assets/tokens.css` and shared components `AST-01` through `AST-07`.

### Mandatory Spec:
1. **HTML & Direction:** `<html lang="ar" dir="rtl">`. Every slide, toast, progress bar, step indicator, and metric bar MUST animate strictly **Right-to-Left (`R→L`)** (`transform-origin: right center`).
2. **Palette Lock (Petrol & Persimmon ONLY):** `#081110`, `#0E1A19`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. **ZERO purple/gold legacy colors. ZERO `RGB Glitch` effect anywhere** — use a crisp `#C92A2A` Signal Red warning toast sliding `R→L` (`200ms`, `cubic-bezier(0.16, 1, 0.3, 1)`).
3. **Timeline (`60.0s` exact, 8 segments A–H):**
   - `A` (`data-start="0.0" data-duration="3.0"`): Build 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). **Zero music, zero logo, zero invented percentages.**
   - `B` (`data-start="3.0" data-duration="3.0"`): Bridge card into tour; music enters `-18dB`.
   - `C` (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01`** (`ast01-tour-montage.html`) verbatim.
   - `D` (`data-start="18.0" data-duration="11.0"`): `/whatsapp/meta-templates` from `assets/raw-screens/raw_whatsapp_broadcast.mp4` (or labeled RTL placeholder if clip pending) + `AST-04` cursor click on APPROVED template.
   - `E` (`data-start="29.0" data-duration="11.0"`): `/whatsapp/template-broadcast` audience list picker + `scheduleAt` selector + `3`-step `R→L` bar.
   - `F` (`data-start="40.0" data-duration="9.0"`): `BroadcastAnalyticsTab` showing `4` real metrics (`اتبعت`, `اتسلّم`, `اتفتح`, `اترد`) via `AST-03` `tabular-nums` rollup + `R→L` fill bars.
   - `G` (`data-start="49.0" data-duration="8.0"`): Before/After wipe (`R→L`) + explicit limitation banner («الحد الصريح: لازم ربط واتساب رسمي وموافقة Meta على القالب الأول») + «حساب مجاني بدون بطاقة».
   - `H` (`data-start="57.0" data-duration="3.0"`): Embed **`AST-02`** (`ast02-end-card.html`, `#013735` bg, `maxp-logo-petrol-dark.svg`, CTA: `حساب مجاني بدون بطاقة` + keyword **`بث`** highlighted `#FF8A68`, URL `maxp.online`).
4. **Truth & Safety Guards:** Zero prices, zero "14-day trial", zero "guarantee", zero invented percentages, zero OS cursor, zero human faces, zero emojis, zero `/register/merchant`. Use `/auth/register` only in metadata/publishing pack. All captions (`AST-06`) max 4 words/line inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`).
5. **Validation & Render:** Run `npx hyperframes check` on the composition (verify RTL ligatures, safe zones, zero banned colors/glitch), then render:
   - `out/S1_F1_006_template-broadcast_v1.mp4` (`1080×1920` — 9:16 primary + Hook B/C variants)
   - `out/S1_F1_006_template-broadcast_1x1_v1.mp4` (`1080×1080`)
   - `out/S1_F1_006_template-broadcast_16x9_v1.mp4` (`1920×1080`)
```
