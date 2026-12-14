# `S1_F1_008` — رحلة العميل التلقائية بعد التسليم على واتساب (`customer-journey`)

> **المرجع التصميمي والأصول المشتركة:** `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` + `../../assets/tokens.css` (`AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف والمخرج (`File Code`)** | `S1_F1_008_customer-journey` · ملف الرندر: `S1_F1_008_customer-journey_v1.mp4` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — براندات الأزياء والأحذية والشنط ومتاجر إعادة الشراء (Retention / Post-Delivery) |
| **المدة الكلية (`Duration`)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **مسار الواجهة الموثّق (`Verified Route`)** | `/whatsapp/customer-journey` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_customer_journey.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الـ CTA والكلمة المفتاحية (`Keyword CTA`)** | «حساب مجاني بدون بطاقة» · كلمة الحلقة: **`رحلة`** · رابط التسجيل: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_008_customer-journey` |
| **قاعدة بصرية حرجة (`Critical Motion Guard`)** | مسار الرحلة **`GoldenPath`** يجب أن يُرسم **إلزامياً من اليمين إلى اليسار (`R→L` · RTL)** بخط Petrol/Persimmon (`#3EC8B7` ← `#E2603F`) — **ممنوع الرسم من اليسار لليمين وممنوع اللون الذهبي القديم** |

---

## 2. اختبارات الهوك A/B (`3 HookCard Variants` — `0.0–3.0s`)

> **شروط إلزامية لجميع الهوكات:** خلفية `#081110` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية أو أسعار مخترعة** · كل مسار وخط زمني يتحرك `R→L` حصراً.

| النسخة | الزاوية | التعليق الصوتي (`VO` — مصري، ≤ 8 كلمات/جملة) | النص على الشاشة (`Screen Text` — ≤ 4 كلمات/سطر) | بصر الهوك (`HookCard Visual`) |
|---|---|---|---|---|
| **Hook A** *(الأساسي)* | انقطاع التواصل بعد التسليم | «العميل استلم الأوردر… وبعدها نسيته خالص؟» | `العميل استلم الأوردر` / `وبعدها نسيته خالص؟` *(تمييز «نسيته» بـ `#FF8A68`)* | مسار `RTL` يبدأ من عقدة `تم التسليم` يميناً (`#45C28E`) ويتوقف عند خط متقطع باهت (`#1C2E2C`) يساراً مع أيقونة `Lucide MessageCircleOff` بلون `#C92A2A` + `soft_tick` |
| **Hook B** | توقيت المتابعة التلقائي بعد 3 أيام | «أحسن وقت تكلّم فيه عميلك؟ بعد 3 أيام.» | `أحسن وقت للمتابعة` / `بعد 3 أيام` *(رقم `3` في `.maxp-number-pill` بـ `#45C28E`)* | عقدة `تم التسليم` يميناً ← خط `#E2603F` يرسم `R→L` ← شارة ساعة `3 أيام` ← بطاقة رسالة متابعة `#013735` يساراً |
| **Hook C** | تحويل المشتري لعميل متكرر بدون مجهود يدوي | «تتابع كل عميل استلم بإيدك؟ سيبها للرحلة التلقائية.» | `رحلة بعد التسليم` / `تشتغل لوحدها` *(تمييز «لوحدها» بـ `#3EC8B7`)* | رسم `GoldenPath` السريع `R→L` عبر 4 عقد (`بعد التسليم` ← `رسالة` ← `3 أيام` ← `عرض عودة`) بحدود `#3EC8B7` |

---

## 3. ورقة المشاهد الكاملة (`8-Segment HyperFrames Scene Sheet` — `60.0s`)

| المشهد | التوقيت (`data-start` / `data-duration`) | التعليق الصوتي (`VO` مصري ≤ 8 كلمات/جملة) | النص على الشاشة (`≤ 4 كلمات/سطر`) | المسار / المكون (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|
| **A** | `0.0s` / `3.0s` | «العميل استلم الأوردر… وبعدها نسيته خالص؟» | `العميل استلم الأوردر` / `وبعدها نسيته خالص؟` | `HookCard` (A/B/C) على `#081110` | عقدة التسليم يميناً + خط منقطع `R→L` · **صفر موسيقى · صفر لوجو** · `soft_tick @ 0.4s` |
| **B** | `3.0s` / `3.0s` | «البيع الحقيقي بيبدأ بعد التسليم. خلّي واتساب يتابع عميلك لوحده.» | `المتابعة بعد التسليم` / `تلقائي على واتساب` | بطاقة انتقال `#0E1A19` ← `AST-01` | `RTL Whip (R→L)` في `220ms` · شريط `2px #E2603F` يمتلئ `R→L` · دخول الموسيقى `-18dB` · `swoosh_200ms @ 3.0s` |
| **C** | `6.0s` / `12.0s` | *(أصوات `AST-01` الثابتة)* «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` → `طلب` → `تأكيد` → `شحنة` → `ولاء` → `خزنة` | **`AST-01`** (`ast01-tour-montage.html` — `6` محطات × `2.0s`) | مونتاج `AST-01` الثابت (`R→L` بالكامل، صفر لوجو، 720 إطار @ 60fps) |
| **D** | `18.0s` / `11.0s` | «نقف عند رحلة العميل. بتفتح `/whatsapp/customer-journey` وتبني المسار. المشغّل يبدأ فور حالة بعد التسليم. وتتبعت أول رسالة اطمئنان.» | `المشغّل: بعد التسليم` / `أول رسالة اطمئنان` | `/whatsapp/customer-journey` — بطاقة المسارات والخطوات (`JourneyFlowsListCard` + `JourneyStepsCanvasCard`) | `Zoom` `1.00→1.18` على عقدة المشغّل `بعد التسليم` يمين الشاشة · مسار **`GoldenPath`** يرسم SVG stroke **إلزامياً `R→L`** بلون `#3EC8B7` ← `#E2603F` نحو عقدة الرسالة الأولى · `single_click @ 22.0s` |
| **E** | `29.0s` / `11.0s` | «تضيف خطوة تأخير 3 أيام. وبعدها رسالة تقييم أو عرض عودة للعميل. كل خطوة بتشتغل في وقتها من غير تدخل.» | `تأخير 3 أيام` / `تقييم أو عرض عودة` *(رقم `3` بـ `#45C28E`)* | `/whatsapp/customer-journey` — نافذة إضافة خطوة (`Delay: 3 أيام` + رسالة التقييم/عرض العودة) | استمرار رسم **`GoldenPath` من اليمين إلى اليسار (`R→L`)** مروراً بعقدة `تأخير 3 أيام` ثم عقدة `رسالة التقييم وعرض العودة` · `AST-04` ينقر حفظ الخطوة · `single_click @ 33.5s`, `soft_tick @ 37.5s` |
| **F** | `40.0s` / `9.0s` | «وقبل التشغيل على كل العملاء، جرّبها بنفسك. تضغط إرسال تجريبي على رقمك. تتأكد من النص والمتغيرات والوقت.» | `إرسال تجريبي الأول` / `راجع قبل التشغيل` | `/whatsapp/customer-journey` — زر `Test Send` (`onOpenTestSend`) + معاينة وصول الرسالة + مراقبة الرحلات (`JourneyMonitoringGridCard`) | `AST-04` يقف `6f` وينقر زر `إرسال تجريبي` · نافذة الاختبار تنزلق `R→L` · شارة `تم الإرسال التجريبي` تتحول `#0F8A5F` · `single_click @ 43.0s`, `clean_coin @ 46.8s` |
| **G** | `49.0s` / `8.0s` | «قبل: عميل يستلم ويمشي. بعد: متابعة وتقييم وعرض عودة تلقائي. **والحد الصريح:** الرحلة تحتاج حالة تسليم وواتساب مربوط. ولازم تعمل إرسال تجريبي الأول. ابدأ بحساب مجاني بدون بطاقة.» | `رحلة متابعة تلقائية` / `شرط: تسليم وإرسال تجريبي` | بطاقة قبل/بعد + شريط **الحد الصريح** (`#0E1A19` بحد أيمن `#E2603F`) | `RTL Wipe (R→L)` من قبل إلى بعد · شريط «الحد الصريح» يصعد `12px` في `200ms` · `swoosh_200ms @ 49.0s`, `soft_tick @ 53.5s` |
| **H** | `57.0s` / `3.0s` | «اكتب كلمة رحلة، والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب كلمة: رحلة` + `maxp.online` | **`AST-02`** (`ast02-end-card.html` — `#013735` + `maxp-logo-petrol-dark.svg`) | ظهور اللوجو (`0.0–0.2s`) ← صعود CTA وتمييز **`رحلة`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` يرسم `R→L` · `low_boom @ 57.0s` |

---

## 4. جدول تسجيل اللقطات الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_customer_journey.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي).
- **ضوابط الخصوصية (PII Blur) والتجهيز:**
  - حساب ديمو مستقل ببيانات وأرقام هواتف وهمية 100% + Blur (`12px`) لأي رقم هاتف في نافذة `إرسال تجريبي` أو جدول المراقبة (`JourneyMonitoringGridCard`).
  - التأكد قبل التصوير من تفعيل تطبيق `whatsapp-business` / `whatsapp-cloud-api` ووجود مسار جاهز بعنوان «رحلة ما بعد التسليم» يحتوي على الخطوات الموثّقة.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/whatsapp/customer-journey` *(القائمة والكانفاس)* | عرض شريط النظرة الموحدة (`UnifiedTelemetryStrip`) وقائمة المسارات (`JourneyFlowsListCard`) ثم النقر على مسار «بعد التسليم» لإظهار خريطة الخطوات. | `8s` |
| **2** | `/whatsapp/customer-journey` *(إعداد الخطوات)* | فتح خطوة المشغّل `بعد التسليم` ← إظهار خطوة الرسالة الأولى (اطمئنان على الأوردر) ← فتح خطوة التأخير مضبوطة على **`3` أيام** ← إظهار خطوة رسالة التقييم / عرض العودة. | `11s` |
| **3** | `/whatsapp/customer-journey` *(الإرسال التجريبي `Test Send`)* | النقر على زر **إرسال تجريبي** في الشريط العلوي (`JourneyPageTopBar`)، إدخال رقم ديمو مموّه، الضغط على إرسال وظهور إشعار النجاح الأخضر. | `7s` |
| **4** | `/whatsapp/customer-journey` *(جدول المراقبة)* | استعراض سريع لجدول مراقبة الرحلات النشطة (`JourneyMonitoringGridCard`) بحالات وهمية نظيفة. | `4s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F008_GoldenPath_RTL_FlowBuild
FORMAT: 1080x1920 @ 60fps (plus 1:1 & 16:9 responsive presets)
DURATION: 22.0s (data-start="18.0" data-duration="22.0")
REFERENCE: assets/raw-screens/raw_customer_journey.mp4 (0.0s-19.0s)
TOKENS: import assets/tokens.css
PALETTE: Night Canvas #081110, Day UI #F4F6F5/#FFFFFF, Night Petrol #3EC8B7 (path stroke), Warm Persimmon #E2603F (active node & pulse), Night Mint #45C28E (3-day pill)
DIRECTION: MANDATORY STRICT RTL (R->L) — Path coordinates start at right (x=880) and draw continuously leftwards (x=200)
CAMERA: Zoom 1.00 -> 1.16 tracking right-to-left across the 4 journey nodes overlaid cleanly above the real /whatsapp/customer-journey UI
SUBJECT: GoldenPath automated post-delivery flow: Node 1 "بعد التسليم" (right) -> Node 2 "رسالة اطمئنان" -> Node 3 "تأخير 3 أيام" -> Node 4 "تقييم + عرض عودة" (left)
MOTION: SVG path stroke-dashoffset animates STRICTLY Right-to-Left (R->L) segment by segment using cubic-bezier(0.16,1,0.3,1); each node border lights #3EC8B7 -> #E2603F as the R->L path arrives; AST-03 pill pops "3 أيام" with tabular-nums; AST-04 24px persimmon ring clicks save step
AUDIO: single_click @ 22.0s, single_click @ 33.5s, soft_tick @ 37.5s
CONSTRAINTS: NEVER draw L->R; NEVER use banned legacy gold or purple hues; zero OS cursor, zero faces, zero RGB Glitch
```

```text
SHOT: F008_TestSend_Verification
FORMAT: 1080x1920 @ 60fps
DURATION: 9.0s (data-start="40.0" data-duration="9.0")
REFERENCE: assets/raw-screens/raw_customer_journey.mp4 (19.0s-28.0s)
TOKENS: import assets/tokens.css
PALETTE: Day UI #FFFFFF inside #0E1A19 frame, #013735 Deep Petrol header, #E2603F AST-04 cursor, #0F8A5F Signal Mint confirmation toast
DIRECTION: Strict RTL (R->L)
CAMERA: Macro punch 1.00 -> 1.15 on Test Send button & modal confirmation
SUBJECT: Top bar "إرسال تجريبي" click -> modal opens -> test message dispatched -> green verified toast
MOTION: AST-04 pauses 6f and clicks; modal slides in R->L (200ms ease-maxp); confirmation toast slides R->L with #0F8A5F checkmark drawing in 8f
AUDIO: single_click @ 43.0s, clean_coin @ 46.8s
CONSTRAINTS: Blur demo phone input 12px, zero invented percentages, keep captions inside 9:16 safe zones
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `أتمتة رحلة العميل على واتساب بعد التسليم في MaxP (متابعة + تأخير 3 أيام + عرض عودة)`

- **الكابشن (4 أسطر جاهزة للنشر):**
  ```text
  العميل استلم الأوردر — وهنا بالظبط بتبدأ فرصتك إنه يشتري تاني بدل ما ينساك.
  في MaxP بتبني رحلة عميل تلقائية على واتساب: مشغّل بعد التسليم ← رسالة اطمئنان ← تأخير 3 أيام ← رسالة تقييم أو عرض عودة.
  وقبل ما تفعّلها على كل الطلبات بتجربها بنفسك بزر الإرسال التجريبي (بشرط ربط واتساب وتسجيل حالة التسليم).
  اكتب كلمة «رحلة» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `رحلة`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تبني رحلة العميل التلقائية بعد التسليم وتجرب الإرسال التجريبي بنفسك:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_008_customer-journey
  قولي بتبيع إيه وهقولك أنسب توقيت ورسالة متابعة بعد التسليم لنشاطك.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #رحلة_العميل #أتمتة_واتساب #خدمة_ما_بعد_البيع #متاجر_مصر #التجارة_الإلكترونية #الاحتفاظ_بالعملاء`

- **فكرة الصورة المصغّرة (`Thumbnail Concept`):**
  - خلفية `#081110` مع مسار `GoldenPath` أفقي واضح مرسوم **من اليمين إلى اليسار (`R→L`)** بلون `#3EC8B7` يتوهج بنقطة `#E2603F` يربط 3 بطاقات متتالية: `تم التسليم` (يمين) ← `3 أيام` (وسط) ← `عرض عودة` (يسار).
  - عنوان عريض (`IBM Plex Sans Arabic Bold`): **`رحلة بعد التسليم`** بالأبيض + **`تلقائي على واتساب`** بلون `#FF8A68`. صفر وجوه، صفر ذهب/بنفسجي، صفر إيموجي.

---

## 7. `HYPERFRAMES EXECUTION PROMPT` (انسخ والصق مباشرة على الجهاز الآخر)

```markdown
Build and render MaxP feature video **`S1_F1_008_customer-journey`** (60.0s @ 60fps) strictly from `scenarios/features/S1_F1_008_customer-journey.md`, importing `assets/tokens.css` and shared components `AST-01` through `AST-07`.

### Mandatory Spec:
1. **HTML & Direction (CRITICAL):** `<html lang="ar" dir="rtl">`. The **`GoldenPath`** SVG connector MUST draw strictly **Right-to-Left (`R→L`)** from the rightmost trigger node (`بعد التسليم`) leftwards to `رسالة` → `تأخير 3 أيام` → `تقييم / عرض عودة`. Never animate `L→R`.
2. **Palette Lock (Petrol & Persimmon ONLY):** `#081110`, `#0E1A19`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. **Zero legacy gold or purple colors** (even though the path component is named `GoldenPath`, stroke it strictly in `#3EC8B7` Night Petrol + `#E2603F` Persimmon pulse). Zero `RGB Glitch`.
3. **Timeline (`60.0s` exact, 8 segments A–H):**
   - `A` (`data-start="0.0" data-duration="3.0"`): 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). **Zero music, zero logo, zero invented percentages.**
   - `B` (`data-start="3.0" data-duration="3.0"`): Bridge into tour; music fades in `-18dB`.
   - `C` (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01`** (`ast01-tour-montage.html`) verbatim.
   - `D` (`data-start="18.0" data-duration="11.0"`): `/whatsapp/customer-journey` from `assets/raw-screens/raw_customer_journey.mp4` (part 1) — `بعد التسليم` trigger + first message + `R→L` `GoldenPath` draw.
   - `E` (`data-start="29.0" data-duration="11.0"`): Delay step (`3` أيام via `AST-03` pill) + review/return offer step as `GoldenPath` continues drawing `R→L`.
   - `F` (`data-start="40.0" data-duration="9.0"`): `Test Send` (`إرسال تجريبي`) click with `AST-04` cursor + `#0F8A5F` confirmation toast.
   - `G` (`data-start="49.0" data-duration="8.0"`): Before/After `RTL Wipe (R→L)` + explicit limitation card («الحد الصريح: الرحلة بتشتغل لما الأوردر يتسجل تم التسليم وواتساب مربوط، ولازم تعمل إرسال تجريبي الأول») + «حساب مجاني بدون بطاقة».
   - `H` (`data-start="57.0" data-duration="3.0"`): Embed **`AST-02`** (`ast02-end-card.html`, `#013735` bg, `maxp-logo-petrol-dark.svg`, CTA: `حساب مجاني بدون بطاقة` + keyword **`رحلة`** highlighted `#FF8A68`, URL `maxp.online`).
4. **Truth & Safety Guards:** Zero prices, zero "14-day trial", zero "guarantee", zero invented percentages, zero OS cursor, zero human faces, zero `/register/merchant`. Captions (`AST-06`) max 4 words/line inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`).
5. **Validation & Render:** Run `npx hyperframes check` (confirm `GoldenPath` draws `R→L`, zero banned colors/glitch, clean RTL ligatures), then render:
   - `out/S1_F1_008_customer-journey_v1.mp4` (`1080×1920` — 9:16 primary + Hook B/C variants)
   - `out/S1_F1_008_customer-journey_1x1_v1.mp4` (`1080×1080`)
   - `out/S1_F1_008_customer-journey_16x9_v1.mp4` (`1920×1080`)
```
