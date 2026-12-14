# `S1_F1_001` — صندوق الوارد الموحد + إنشاء طلب سريع (`Unified Inbox`)

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة |
|---|---|
| **كود الملف (`File Code`)** | `S1_F1_001_unified-inbox` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — تجار السوشيال والرسائل (فيسبوك · إنستجرام · واتساب · تليجرام) |
| **المدة الإجمالية (`Duration`)** | `56.0s` (`3360 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s`) · `AST-02` (`53.0–56.0s`) · `AST-03..AST-07` من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_inbox_connections.mp4` · `assets/raw-screens/tour_01_unified_inbox.mp4` · `assets/raw-screens/tour_02_quick_order.mp4` (+ ملفات `AST-01`: `tour_01..tour_06`) |
| **مسارات الواجهة الحقيقية (`Verified Routes`)** | `/unified-inbox/connections` (`ربط المنصات`) ← `/unified-inbox` (`صندوق الوارد الموحد`) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`دايركت`** |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_001` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`HookCard` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` نقية · نص عربي بـ `IBM Plex Sans Arabic Bold 60px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر نسب مئوية مخترعة** · **صفر وجوه بشرية**.

| النسخة | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|
| **Hook A (الأساسي — الألم التشغيلي)** | «رسايلك متوزعة على 4 تطبيقات؟ والأوردر بيضيع بينهم؟» | `رسايلك على` **`4`** `تطبيقات؟` / `الأوردر بيضيع بينهم` | 4 شارات قنوات تندمج من اليمين لليسار (`R→L`) إلى خط واحد `#3EC8B7` · `soft_tick` عند `0.6s` |
| **Hook B (المباشر — السرعة)** | «من رسالة العميل لأوردر مسجّل في 3 كليكات.» | `من رسالة لأوردر` / `في` **`3`** `كليكات` | بطاقة رسالة تتحول بمسحة `#E2603F` (`R→L`) إلى بطاقة طلب مؤكدة · `single_click` عند `1.4s` |
| **Hook C (التساؤل — الفوضى اليومية)** | «كام مرة نسيت ترد على عميل في الدايركت؟» | `كام عميل تاه` / `في الدايركت؟` | خط `#FF8A68` يسحب `R→L` تحت كلمة «الدايركت» · توقف بصري نظيف بدون موسيقى |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8` مقاطع `A`–`H` · الإجمالي `56.0s`)

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الشاشة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك** | `0.0` | `3.0` | «رسايلك متوزعة على 4 تطبيقات؟ والأوردر بيضيع بينهم؟» *(أو Hook B/C)* | `رسايلك على` **`4`** `تطبيقات؟` / `الأوردر بيضيع بينهم` | `HookCard` (Night `#081110` + `AST-03` للرقم `4` + 4 أيقونات قنوات Lucide) | دمج 4 بطاقات `R→L` في `18f` (`ease-maxp`) · **صفر موسيقى** · `soft_tick @ 0.6s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «قبل ما نوريك الإنبوكس. شوف رحلة الأوردر كلها في MaxP.» | `رحلة الأوردر كلها` / `في نظام واحد` | انتقال من `#081110` إلى بطاقة تمهيدية (`#0E1A19` + خط `#E2603F` يمتد `R→L`) | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى الهادئة `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — المونتاج الثابت (`AST-01`)** | `6.0` | `12.0` | «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) · مؤثرات `AST-01` الأصلية (`soft_pop`, `swoosh_200ms`, `single_click`, `soft_tick`, `clean_coin`) |
| **D — ربط القنوات والدخول** | `18.0` | `9.0` | «نبدأ بالمحطة الأولى. اربط قنواتك من `ربط المنصات`. وبعدها افتح `صندوق الوارد الموحد`. هتلاقي `جميع المنصات` قدامك.» | `اربط` **`4`** `قنوات` / `صندوق الوارد الموحد` | `raw_inbox_connections.mp4` (`/unified-inbox/connections` ← `ربط المنصات`) ثم `tour_01_unified_inbox.mp4` (`/unified-inbox` + فلاتر `جميع المنصات` / `Messenger` / `Instagram` / `واتساب`) | `Zoom` `1.00→1.10` على شريط الفلاتر · `AST-04` يمر وينقر على `جميع المنصات` ثم `واتساب` · `single_click @ 23.0s` |
| **E — الرد السريع داخل الشات** | `27.0` | `10.0` | «اختر محادثة العميل. اضغط `ردود سريعة` بدل ما تكتب من الأول. راجع الرد واضغط `إرسال الرسالة`. كله من نفس الشاشة.» | `ردود سريعة` / `من نفس الشاشة` | `tour_01_unified_inbox.mp4` — قائمة المحادثات + نافذة الشات + زر `ردود سريعة` + زر `إرسال الرسالة` | `AST-04` ينقر `ردود سريعة` (`6f` ثبات ← نقرة) ثم `إرسال الرسالة` · `2px` خط `#0F8A5F` يسحب `R→L` تحت الرسالة المرسلة · `single_click @ 30.2s` · `soft_tick @ 34.5s` |
| **F — إنشاء طلب سريع + ملف العميل** | `37.0` | `9.0` | «العميل قرر يشتري؟ اضغط `إنشاء طلب`. نافذة `طلب سريع` تفتح جوه الشات. `متابعة الطلب` ثم `إنشاء الطلب`. وبيظهر فوري في `بيانات العميل` تبويب `طلبات`.» | `طلب سريع` / `جوه المحادثة` | `tour_02_quick_order.mp4` — زر `إنشاء طلب` ← مودال `طلب سريع` ← زر `متابعة الطلب` ← `إنشاء الطلب` ← الشريط الجانبي `بيانات العميل` تبويب `طلبات` | `RTL Slide` لفتح مودال `طلب سريع` (`220ms`) · `AST-04` ينقر `متابعة الطلب` ثم `إنشاء الطلب` · ومضة `#0F8A5F` على تبويب `طلبات` · `single_click @ 40.0s` · `clean_coin @ 44.2s` |
| **G — الحد الصريح + الـ CTA** | `46.0` | `7.0` | «**الحد الصريح:** لازم تربط قنواتك الأول، وحذف رسائل تليجرام غير مدعوم. ابدأ **حساب مجاني بدون بطاقة**. واكتب **`دايركت`** في تعليق.» | `الحد الصريح` / `اكتب` **`دايركت`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» (`#3EC8B7`) + شارة الكلمة المفتاحية **`دايركت`** (`#FF8A68`) | شريط تنبيه `2px` `#3EC8B7` يمتد `R→L` · `2f 8% white flash` قبل الانتقال إلى `AST-02` · `soft_tick @ 46.4s` · `swoosh_200ms @ 52.8s` |
| **H — كارت النهاية (`AST-02`)** | `53.0` | `3.0` | «ابعت **`دايركت`** وهنبعتلك الرابط فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`دايركت`** | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`palette: petrol #013735` · لوجو `maxp-logo-petrol-dark.svg` · `maxp.online`) | ظهور اللوجو `0.0–0.2s` ← CTA `0.25–0.5s` ← رابط `maxp.online` + خط `1px` `R→L` · `low_boom @ 53.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

> **إعدادات التسجيل الموحدة:** `1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي (لأن `AST-04` يرسم المؤشر) · بيانات ديمو وهمية 100%.

1. **الملف `assets/raw-screens/raw_inbox_connections.mp4` (`8–10s`) — المسار `/unified-inbox/connections`:**
   - إظهار عنوان الصفحة **`ربط المنصات`** وكروت القنوات الـ 4 المتصلة (فيسبوك ماسنجر · إنستجرام · واتساب · تليجرام) بحالة اتصال نظيفة.
   - **تمويه الخصوصية (`PII Blur`):** إخفاء أي رقم هاتف حقيقي أو Page ID أو Token ظاهر في الشاشة.
2. **الملف `assets/raw-screens/tour_01_unified_inbox.mp4` (`18–22s`) — المسار `/unified-inbox`:**
   - إظهار عنوان **`صندوق الوارد الموحد`** وشريط فلاتر القنوات بالترتيب الحقيقي: **`جميع المنصات`** · **`Messenger`** · **`Instagram`** · **`واتساب`**.
   - التبديل بين **`جميع المنصات`** و**`واتساب`** ثم فتح محادثة ديمو (مثلاً: «منى حسن — عميلة ديمو»).
   - الضغط على زر **`ردود سريعة`** واختيار رد جاهز ثم الضغط على **`إرسال الرسالة`** حتى يظهر الرد في المحادثة.
   - **تمويه الخصوصية (`PII Blur`):** تمويه أرقام الموبايل وصور البروفايل إن لم تكن رمزية وهمية.
3. **الملف `assets/raw-screens/tour_02_quick_order.mp4` (`15–20s`) — المسار `/unified-inbox`:**
   - من داخل نفس المحادثة، الضغط على زر **`إنشاء طلب`** لفتح المودال **`طلب سريع`**.
   - اختيار منتج ديمو + تأكيد العنوان الوهمي ← الضغط على **`متابعة الطلب`** ← الضغط على **`إنشاء الطلب`**.
   - إغلاق المودال والتركيز على الشريط الجانبي **`بيانات العميل`** وفتح تبويب **`طلبات`** ليظهر الطلب الجديد مسجّلاً فوراً.
   - **تمويه الخصوصية (`PII Blur`):** استخدام اسم وعنوان ورقم هاتف وهمي واضح (مثل `01000000000` مع Blur خفيف لآخر 4 أرقام).

---

## 5. برومبتات حركة HyperFrames بالإنجليزية (`SHOT:` Motion Prompts)

```text
SHOT: F001_Inbox_Filter_And_QuickReply
DURATION: 10.0s (600 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/tour_01_unified_inbox.mp4
PALETTE: Day UI #F4F6F5 inside #081110 Night framing · Petrol #013735 / #3EC8B7 · Persimmon #E2603F / #FF8A68 · Mint #0F8A5F
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.14 focusing on Arabic RTL top filter pills ("جميع المنصات", "Messenger", "Instagram", "واتساب"), then glide smoothly right-to-left (R->L) toward the chat composer
MOTION:
  - 0.0-2.0s: AST-04 24px #E2603F ring cursor pauses 6f on "واتساب" pill, executes 100%->84%->100% click with 48px fading ripple.
  - 2.2-6.0s: Cursor glides R->L to "ردود سريعة" button, clicks cleanly; quick reply drawer opens with 200ms cubic-bezier(0.16, 1, 0.3, 1) slide.
  - 6.2-9.5s: Cursor clicks "إرسال الرسالة"; a 2px #0F8A5F confirmation hairline draws strictly R->L beneath the sent bubble.
TEXT_OVERLAY: AST-06 pill inside safe zones -> "ردود سريعة" / "من نفس الشاشة" (IBM Plex Sans Arabic Bold 56px, letter-spacing: normal)
CONSTRAINTS: Strict Arabic RTL (R->L), no OS cursor, no faces, no banned purple/gold hues, no glitch or cartoon bounce.
```

```text
SHOT: F001_QuickOrder_Modal_To_CustomerTab
DURATION: 9.0s (540 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/tour_02_quick_order.mp4
PALETTE: Petrol #013735 · Persimmon #E2603F · Signal Mint #0F8A5F · Paper #F4F6F5
CAMERA: Subtle punch-in 1.00 -> 1.08 on "إنشاء طلب" button, pull back to 1.02 when "طلب سريع" modal enters, then pan right to the "بيانات العميل" sidebar ("طلبات" tab)
MOTION:
  - 0.0-2.5s: AST-04 cursor clicks "إنشاء طلب"; "طلب سريع" modal animates in via RTL slide (12f ease-maxp).
  - 2.6-6.2s: Cursor clicks "متابعة الطلب", then "إنشاء الطلب"; 2px #E2603F progress underline sweeps R->L in 14f.
  - 6.3-9.0s: Camera settles on "بيانات العميل" -> "طلبات" tab; newly created order card highlights with 1px #0F8A5F hairline pulse.
TEXT_OVERLAY: AST-06 pill -> "طلب سريع" / "جوه المحادثة"
CONSTRAINTS: Strict R->L progression, zero OS arrow cursor, zero unapproved numbers, zero logo before AST-02.
```

```text
SHOT: F001_TruthLimit_And_KeywordCard
DURATION: 7.0s (420 frames @ 60fps)
FORMAT: 1080x1920
PALETTE: Night Canvas #081110 · Night Surface #0E1A19 · Night Border #1C2E2C · Night Petrol #3EC8B7 · Night Persimmon #FF8A68
SUBJECT: Clean hairline-bordered truth card stating connection prerequisite & Telegram delete boundary, transitioning cleanly into keyword badge "دايركت"
MOTION:
  - 0.0-0.3s: Card enters via 10f RTL slide; 2px #3EC8B7 top accent bar draws strictly R->L.
  - 3.5-6.8s: Keyword pill "دايركت" settles from 112%->100% with 1px #FF8A68 border; micro 2f 8% white flash bridges into AST-02.
CONSTRAINTS: Zero sparkles, zero prices, zero banned colors, IBM Plex Sans Arabic Bold only.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **العنوان العربي SEO:** `صندوق الوارد الموحد في MaxP | حوّل رسايل 4 قنوات لأوردر من نفس الشاشة`
- **كابشن النشر (4 أسطر):**
  ```text
  رسايل عملاءك متوزعة بين واتساب وماسنجر وإنستجرام وتليجرام والأوردرات بتضيع؟
  في MaxP كل الـ 4 قنوات في صندوق وارد موحد واحد، بردود سريعة وإنشاء طلب سريع جوه نفس المحادثة.
  بصراحة: محتاج تربط قنواتك الأول، وحذف رسائل تليجرام غير مدعوم من المنصة.
  ابدأ حساب مجاني بدون بطاقة دلوقتي — اكتب «دايركت» في تعليق وهنبعتلك الرابط فوراً.
  ```
- **الرد التلقائي على الخاص (`DM Auto-Reply` لكلمة `دايركت`):**
  ```text
  أهلاً بك! ده رابط فتح حسابك المجاني بدون بطاقة على MaxP لتجربة صندوق الوارد الموحد وربط قنواتك الـ 4 من شاشة واحدة:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_001
  لو محتاج مساعدة في ربط أول قناة ابعتلنا هنا في أي وقت.
  ```
- **الهاشتاجات (`Hashtags`):** `#MaxP` `#صندوق_الوارد_الموحد` `#إدارة_المتاجر` `#التجارة_الإلكترونية` `#واتساب_بيزنس` `#مبيعات_السوشيال` `#نظام_تشغيل_التجارة`
- **فكرة الصورة المصغرة (`Thumbnail Concept`):** خلفية `Night Canvas` `#081110` · في اليمين لقطة حقيقية مائلة برفق لـ `صندوق الوارد الموحد` ومودال `طلب سريع` بإطار رفيع `1px #3EC8B7` · في اليسار (بمنطق `RTL` بصري متوازن) نص عريض `IBM Plex Sans Arabic Bold`: **`4 قنوات`** (`#45C28E`) / **`في شاشة واحدة`** (`#FFFFFF`) مع شارة `#E2603F` صغيرة مكتوب عليها `طلب سريع` · صفر وجوه بشرية وصفر لوجو ضخم.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Build and render video `S1_F1_001_unified-inbox` (Duration: `56.0s` / `3360 frames @ 60fps`) in `9:16` (`1080x1920` primary), `1:1` (`1080x1080`), and `16:9` (`1920x1080`) using the pre-built shared assets `AST-01..AST-07` and `assets/tokens.css`.

Read this scenario file (`scenarios/features/S1_F1_001_unified-inbox.md`) and `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` completely, then assemble the composition with these exact specs:

1. Composition Structure (`<html lang="ar" dir="rtl">`, importing `assets/tokens.css`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): Build 3 A/B HookCard variants (`Hook A`, `Hook B`, `Hook C`) on `#081110` Night Canvas with ZERO music and ZERO logo. Default master uses Hook A ("رسايلك على 4 تطبيقات؟ / الأوردر بيضيع بينهم").
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card ("رحلة الأوردر كلها / في نظام واحد") with RTL Slide (`200ms ease-maxp`) and low background music `-18dB` entering at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed `AST-01_TourMontage_12s` verbatim (`6` stations x `2.0s`, zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="9.0"`): Play `assets/raw-screens/raw_inbox_connections.mp4` (`/unified-inbox/connections` — `ربط المنصات`) then `assets/raw-screens/tour_01_unified_inbox.mp4` (`/unified-inbox` — `صندوق الوارد الموحد` filter pills `جميع المنصات` / `Messenger` / `Instagram` / `واتساب`) with `AST-04` cursor clicking `واتساب`.
   - Segment E (`data-start="27.0" data-duration="10.0"`): Continue `tour_01_unified_inbox.mp4` showing `AST-04` clicking `ردود سريعة` -> `إرسال الرسالة` with `2px #0F8A5F` R->L confirmation line and `AST-06` caption ("ردود سريعة / من نفس الشاشة").
   - Segment F (`data-start="37.0" data-duration="9.0"`): Play `assets/raw-screens/tour_02_quick_order.mp4` showing `إنشاء طلب` -> modal `طلب سريع` -> `متابعة الطلب` -> `إنشاء الطلب` -> sidebar `بيانات العميل` tab `طلبات` highlighting the new order.
   - Segment G (`data-start="46.0" data-duration="7.0"`): Night Surface (`#0E1A19`) Truth Limit card ("الحد الصريح": requires connecting channels first; Telegram message deletion is unsupported) + CTA keyword pill `دايركت` (`#FF8A68`) + `2f 8% white flash`.
   - Segment H (`data-start="53.0" data-duration="3.0"`): Embed `AST-02_EndCard_3s` (`palette: #013735`, logo `assets/logos/maxp-logo-petrol-dark.svg`, CTA "حساب مجاني بدون بطاقة — اكتب دايركت", URL `maxp.online` in `IBM Plex Mono`).

2. Hard Guardrails:
   - Palette strictly Petrol (`#013735` / `#3EC8B7`) & Persimmon (`#E2603F` / `#FF8A68`), Day `#F4F6F5`, Night `#081110`. Zero purple/gold banned colors, zero glitch/spin/bounce, zero OS cursor, zero faces.
   - Every progress bar, slide, and underline animates strictly Right-to-Left (`R->L`).
   - All Arabic text uses `IBM Plex Sans Arabic` with `letter-spacing: normal !important`; numbers & `maxp.online` use `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`).
   - All `9:16` overlays stay inside safe zones (Top `180px`, Bottom `360px`, Right `120px`, Left `60px`).
   - If any raw `.mp4` clip is missing from `assets/raw-screens/`, render a clean labeled RTL placeholder frame showing the exact expected filename and Arabic route so timing/motion can be verified immediately.

3. Verification & Output:
   - Run `npx hyperframes check` and confirm zero errors, zero clipping, zero banned colors, and exact `56.0s` total duration.
   - Export `S1_F1_001_unified-inbox_v1.mp4` (`9:16`), `S1_F1_001_unified-inbox_1x1_v1.mp4`, `S1_F1_001_unified-inbox_16x9_v1.mp4`, plus Hook B and Hook C 9:16 variants.
```
