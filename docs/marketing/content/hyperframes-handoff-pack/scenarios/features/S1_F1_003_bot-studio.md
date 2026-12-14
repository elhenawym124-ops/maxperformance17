# `S1_F1_003` — استوديو أتمتة المحادثات والودجت (`Bot Studio`)

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة |
|---|---|
| **كود الملف (`File Code`)** | `S1_F1_003_bot-studio` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — تجار واتساب وفيسبوك وأصحاب المتاجر اللي محتاجين بوت قواعد منضبط + زر محادثة عائم على الموقع |
| **المدة الإجمالية (`Duration`)** | `60.0s` (`3600 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s`) · `AST-02` (`57.0–60.0s`) · `AST-03..AST-07` من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_bot_studio.mp4` · `assets/raw-screens/tour_01_unified_inbox.mp4` (+ ملفات `AST-01`: `tour_01..tour_06`) |
| **مسارات الواجهة الحقيقية (`Verified Routes`)** | `/automation/bot-studio` (`أتمتة المحادثات`: `الردود الآلية` · `الترحيب والرد الافتراضي` · `ودجت المحادثة`) ← اختبار حي في `/unified-inbox` |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`بوت`** |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_003` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`HookCard` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` نقية · خط `IBM Plex Sans Arabic Bold 60px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر نسب مئوية مخترعة** · **صفر وجوه بشرية**.

| النسخة | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|
| **Hook A (الأساسي — بوت منضبط بدون هلوسة)** | «عايز بوت يرد صح؟ بدون تأليف ولا ذكاء اصطناعي؟» | `بوت يرد صح` / `بدون أي تأليف` | مخطط قاعدة نظيف (كلمة مفتاحية ← رد + أزرار) يمتد `R→L` بخط `#3EC8B7` · `soft_tick @ 0.7s` |
| **Hook B (المباشر — أزرار سريعة)** | «خلي العميل يضغط زر جاهز بدل ما يكتب.» | `العميل يضغط زر` / `بدل ما يكتب` | 3 شرائح أزرار سريعة تنزلق `R→L` مع نقرة `AST-04` على الأولى · `single_click @ 1.3s` |
| **Hook C (القيمة المضافة — الودجت)** | «بوت واتساب وفيسبوك وزر محادثة لموقعك في مكان واحد.» | `بوت + ودجت` / `لموقعك في مكان واحد` | شارة `واتساب` + `فيسبوك` + أيقونة ودجت عائم تلتقي `R→L` · بدون موسيقى |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8` مقاطع `A`–`H` · الإجمالي `60.0s`)

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الشاشة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك** | `0.0` | `3.0` | «عايز بوت يرد صح؟ بدون تأليف ولا ذكاء اصطناعي؟» *(أو Hook B/C)* | `بوت يرد صح` / `بدون أي تأليف` | `HookCard` (Night `#081110` + مسار قاعدة نظيف `#3EC8B7` ← `#FF8A68`) | رسم خط الربط `R→L` في `18f` (`ease-maxp`) · **صفر موسيقى** · `soft_tick @ 0.7s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «الأتمتة هنا مش معزولة. دي بداية رحلة الأوردر في MaxP.» | `الأتمتة بداية` / `رحلة الأوردر في MaxP` | بطاقة تمهيد `#0E1A19` بخط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى الهادئة `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — المونتاج الثابت (`AST-01`)** | `6.0` | `12.0` | «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) · مؤثرات `AST-01` الأصلية |
| **D — تبويب القواعد (`الردود الآلية`)** | `18.0` | `10.0` | «افتح `أتمتة المحادثات` وتبويب `الردود الآلية`. اضغط `إضافة قاعدة`. اختار `القنوات` و`نوع المطابقة` و`الكلمات المفتاحية`. وحط `الأزرار (Quick Replies)` واضغط `حفظ`.» | `تبويب الردود الآلية` / `قواعد + أزرار سريعة` | `raw_bot_studio.mp4` (`/automation/bot-studio` — تبويب `الردود الآلية` ← زر `إضافة قاعدة` ← `اسم القاعدة` · `واتساب`/`فيسبوك` · `نوع المطابقة` · `الكلمات المفتاحية` · `الأزرار (Quick Replies)` · `حفظ`) | `Zoom` `1.00→1.12` على المودال · `AST-04` يضغط `إضافة قاعدة` ثم يختار `يحتوي على` ثم `حفظ` · `single_click @ 20.5s` · `soft_tick @ 26.5s` |
| **E — الترحيب والرد الافتراضي + اختبار الإرسال** | `28.0` | `11.0` | «ادخل على تبويب `الترحيب والرد الافتراضي`. فعّل `رسالة الترحيب` لأول رسالة. وفعّل `الرد الافتراضي` لو مفيش كلمة مطابقة. اضغط `حفظ الإعدادات` وجرّب الإرسال فوراً.» | `ترحيب + رد افتراضي` / `واختبار إرسال حي` | `raw_bot_studio.mp4` (تبويب `الترحيب والرد الافتراضي`: `رسالة الترحيب` + `الرد الافتراضي` + `حفظ الإعدادات`) ← `RTL Slide` إلى `tour_01_unified_inbox.mp4` (اختبار إرسال رسالة وظهور رد البوت والأزرار) | `AST-04` يفعّل مفتاحي `رسالة الترحيب` و`الرد الافتراضي` ويضغط `حفظ الإعدادات` · `RTL Slide` (`200ms`) للإنبوكس · شريط `#0F8A5F` يسحب `R→L` تحت رد البوت · `single_click @ 31.0s` · `clean_coin @ 37.5s` |
| **F — ودجت المحادثة للموقع (`ودجت المحادثة`)** | `39.0` | `10.0` | «وكمان تبويب `ودجت المحادثة` جاهز لموقعك. اختار `لون الزر` وشوف الـ`معاينة` قدامك. انسخ `كود التضمين` أو اضغط `تحميل QR`.» | `ودجت المحادثة العائم` / `كود تضمين + QR` | `raw_bot_studio.mp4` — تبويب `ودجت المحادثة`: `ودجت المحادثة العائم` + `لون الزر` + صندوق `معاينة` + `كود التضمين — انسخه وضع في موقعك` + زر `تحميل QR` | `Zoom` `1.00→1.10` على الـ`معاينة` والودجت العائم · `AST-04` يضغط `نسخ` على كود التضمين ثم يمر على `تحميل QR` · `single_click @ 45.2s` |
| **G — الحد الصريح + الـ CTA** | `49.0` | `8.0` | «**الحد الصريح:** البوت هنا قواعد كلمات مفتاحية على واتساب وفيسبوك بدون ذكاء اصطناعي. وأي سؤال مختلف يستلمه `الرد الافتراضي` أو فريقك. افتح **حساب مجاني بدون بطاقة** واكتب **`بوت`**.» | `الحد الصريح` / `اكتب` **`بوت`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» (`#3EC8B7`) + شارة الكلمة المفتاحية **`بوت`** (`#FF8A68`) | شريط تنبيه `2px` `#3EC8B7` يمتد `R→L` · شارة **`بوت`** تثبت `112%→100%` · `2f 8% white flash` نحو `AST-02` · `soft_tick @ 49.4s` · `swoosh_200ms @ 56.8s` |
| **H — كارت النهاية (`AST-02`)** | `57.0` | `3.0` | «اكتب **`بوت`** وهنبعتلك الرابط فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`بوت`** | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`palette: petrol #013735` · لوجو `maxp-logo-petrol-dark.svg` · `maxp.online`) | ظهور اللوجو `0.0–0.2s` ← CTA `0.25–0.5s` ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 57.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

> **تنبيه مصداقية إلزامي:** صف البوت بدقة كما في الواجهة (`بوت الردود الآلية بدون ذكاء اصطناعي — واتساب وفيسبوك`) بدون أي نسب مئوية مخترعة.

1. **الملف `assets/raw-screens/raw_bot_studio.mp4` (`25–30s`) — المسار `/automation/bot-studio`:**
   - إظهار عنوان **`أتمتة المحادثات`** والتبويبات العلوية (`الردود الآلية` · `بدء المحادثة` · `قائمة المحادثة` · `ودجت المحادثة` · `الجمهور` · `الترحيب والرد الافتراضي`).
   - داخل تبويب **`الردود الآلية`**: الضغط على **`إضافة قاعدة`** ← كتابة **`اسم القاعدة`** ← اختيار **`واتساب`** و**`فيسبوك`** ← إظهار قائمة **`نوع المطابقة`** (`يحتوي على` / `مطابقة كاملة` / `تعبير نمطي`) ← إضافة كلمات في **`الكلمات المفتاحية`** ← كتابة **`الرد`** ← إضافة زرين في **`الأزرار (Quick Replies)`** ← الضغط على **`حفظ`**.
   - الانتقال لتبويب **`الترحيب والرد الافتراضي`**: تفعيل **`رسالة الترحيب`** و**`الرد الافتراضي`** وكتابة نص واضح في كل منهما ← الضغط على **`حفظ الإعدادات`**.
   - الانتقال لتبويب **`ودجت المحادثة`**: إظهار **`ودجت المحادثة العائم`** + اختيار **`لون الزر`** (`#013735` Deep Petrol) + إظهار صندوق **`معاينة`** + **`كود التضمين — انسخه وضع في موقعك`** + زر **`تحميل QR`**.
   - **تمويه الخصوصية (`PII Blur`):** إخفاء أي رقم واتساب حقيقي أو معرّف صفحة حقيقي داخل كود التضمين أو الـ QR.
2. **الملف `assets/raw-screens/tour_01_unified_inbox.mp4` (مقطع اختبار الإرسال الحي `6–8s`) — المسار `/unified-inbox`:**
   - إرسال كلمة مفتاحية من حساب اختبار ديمو على واتساب/فيسبوك وتصوير استجابة البوت الفورية بالرد والأزرار داخل المحادثة.

---

## 5. برومبتات حركة HyperFrames بالإنجليزية (`SHOT:` Motion Prompts)

```text
SHOT: F003_BotStudio_RulesModal_QuickReplies
DURATION: 10.0s (600 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/raw_bot_studio.mp4
PALETTE: Day UI #F4F6F5 inside Night #081110 frame · Petrol #013735 / #3EC8B7 · Persimmon #E2603F · Mint #0F8A5F
CAMERA: Smooth zoom 1.00 -> 1.12 on "أتمتة المحادثات" tabs bar -> settle onto "إضافة قاعدة" modal
MOTION:
  - 0.0-2.5s: AST-04 24px #E2603F ring clicks "إضافة قاعدة"; modal slides in cleanly R->L (12f ease-maxp).
  - 2.6-7.5s: Subtle camera track highlights "القنوات" ("واتساب", "فيسبوك"), "نوع المطابقة" ("يحتوي على"), keywords pills, and "الأزرار (Quick Replies)".
  - 7.6-10.0s: Cursor clicks "حفظ"; 2px #0F8A5F confirmation line draws strictly R->L across the newly listed active rule row.
TEXT_OVERLAY: AST-06 pill -> "تبويب الردود الآلية" / "قواعد + أزرار سريعة"
CONSTRAINTS: Strict RTL (R->L), zero invented percentages, zero OS cursor, zero banned purple/gold colors.
```

```text
SHOT: F003_Welcome_DefaultReply_LiveTest
DURATION: 11.0s (660 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/raw_bot_studio.mp4 -> assets/raw-screens/tour_01_unified_inbox.mp4
PALETTE: Petrol #013735 · Persimmon #E2603F · Mint #0F8A5F · Paper #F4F6F5
CAMERA: Focus on "الترحيب والرد الافتراضي" toggles, then 200ms RTL Slide/Whip into live test send inside "/unified-inbox"
MOTION:
  - 0.0-5.8s: AST-04 activates "رسالة الترحيب" toggle and "الرد الافتراضي" toggle, then clicks "حفظ الإعدادات".
  - 5.8-6.0s: Clean RTL Slide/Whip (200ms cubic-bezier(0.16, 1, 0.3, 1)) transitions to live chat test.
  - 6.1-11.0s: Test message triggers instant rule-based reply; 2px #0F8A5F underline draws R->L beneath the delivered bot response.
TEXT_OVERLAY: AST-06 pill -> "ترحيب + رد افتراضي" / "واختبار إرسال حي"
CONSTRAINTS: Strict R->L motion, zero glitch, zero faces, zero OS arrow cursor.
```

```text
SHOT: F003_WebChatWidget_And_QR
DURATION: 10.0s (600 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/raw_bot_studio.mp4
PALETTE: Petrol #013735 / #3EC8B7 · Persimmon #E2603F / #FF8A68 · Paper #F4F6F5
CAMERA: Pan R->L from "ودجت المحادثة" tab -> "معاينة" floating launcher -> "كود التضمين — انسخه وضع في موقعك" & "تحميل QR"
MOTION:
  - 0.0-4.5s: AST-04 clicks "ودجت المحادثة" tab; floating widget preview updates to Petrol #013735 with smooth 10f fade.
  - 4.6-10.0s: Cursor clicks copy button on embed code card, then hovers "تحميل QR"; 2px #E2603F highlight sweeps R->L across embed block.
TEXT_OVERLAY: AST-06 pill -> "ودجت المحادثة العائم" / "كود تضمين + QR"
CONSTRAINTS: IBM Plex Mono tabular/LTR isolated for embed snippet preview, strict R->L animations, zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **العنوان العربي SEO:** `استوديو أتمتة المحادثات في MaxP | بوت قواعد وأزرار سريعة وودجت لموقعك بدون تعقيد`
- **كابشن النشر (4 أسطر):**
  ```text
  عايز بوت يرد على عملاء واتساب وفيسبوك بإجابات محددة ومنضبطة من غير أي تأليف؟
  في أتمتة المحادثات داخل MaxP بتبني قواعد كلمات مفتاحية بأزرار سريعة، مع رسالة ترحيب ورد افتراضي وودجت عائم لموقعك.
  بصراحة: البوت هنا بيشتغل بقواعد الكلمات المفتاحية بدون ذكاء اصطناعي على واتساب وفيسبوك، وأي سؤال خارج القواعد يستلمه الرد الافتراضي أو فريقك.
  ابدأ حساب مجاني بدون بطاقة دلوقتي — اكتب «بوت» في تعليق وهنبعتلك الرابط فوراً.
  ```
- **الرد التلقائي على الخاص (`DM Auto-Reply` لكلمة `بوت`):**
  ```text
  أهلاً بك! ده رابط فتح حسابك المجاني بدون بطاقة على MaxP لتجربة «أتمتة المحادثات» وبناء قواعد الرد والودجت العائم لموقعك:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_003
  ابدأ بربط واتساب أو صفحة فيسبوك ثم أضف أول قاعدة من «أتمتة المحادثات».
  ```
- **الهاشتاجات (`Hashtags`):** `#MaxP` `#أتمتة_المحادثات` `#شات_بوت` `#واتساب_بيزنس` `#فيسبوك_ماسنجر` `#ودجت_محادثة` `#إدارة_المتاجر`
- **فكرة الصورة المصغرة (`Thumbnail Concept`):** خلفية `Night Canvas` `#081110` · في اليمين لقطة مدمجة من `أتمتة المحادثات` تُظهر بطاقة قاعدة نشطة مع `الأزرار (Quick Replies)` وشارة الودجت العائم بالبترولي `#013735` · في اليسار نص عريض `IBM Plex Sans Arabic Bold`: **`بوت قواعد منضبط`** (`#FFFFFF`) / **`+ ودجت لموقعك`** (`#FF8A68`) · صفر نسب مئوية وصفر وجوه بشرية.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Build and render video `S1_F1_003_bot-studio` (Duration: `60.0s` / `3600 frames @ 60fps`) in `9:16` (`1080x1920` primary), `1:1` (`1080x1080`), and `16:9` (`1920x1080`) using shared assets `AST-01..AST-07` and `assets/tokens.css`.

Read `scenarios/features/S1_F1_003_bot-studio.md` and `02-BRAND-TOKENS-AND-SHARED-ASSETS.md`, then assemble the composition exactly as follows:

1. Composition Structure (`<html lang="ar" dir="rtl">`, importing `assets/tokens.css`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): 3 A/B HookCard variants (`Hook A/B/C`) on `#081110` Night Canvas, ZERO music, ZERO logo, ZERO invented percentages. Default master: Hook A ("بوت يرد صح / بدون أي تأليف").
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card ("الأتمتة بداية / رحلة الأوردر في MaxP") with `RTL Slide` (`200ms`) and background music `-18dB` starting at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed `AST-01_TourMontage_12s` verbatim (zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="10.0"`): Play `assets/raw-screens/raw_bot_studio.mp4` (`/automation/bot-studio` — `أتمتة المحادثات`, tab `الردود الآلية`) showing `إضافة قاعدة` modal (`اسم القاعدة`, `واتساب`/`فيسبوك`, `نوع المطابقة`, `الكلمات المفتاحية`, `الأزرار (Quick Replies)`, `حفظ`) with `AST-04` cursor.
   - Segment E (`data-start="28.0" data-duration="11.0"`): Show tab `الترحيب والرد الافتراضي` (`رسالة الترحيب` + `الرد الافتراضي` + `حفظ الإعدادات`), then `RTL Slide / Whip` (`200ms`) into live test send in `assets/raw-screens/tour_01_unified_inbox.mp4`.
   - Segment F (`data-start="39.0" data-duration="10.0"`): Return to `raw_bot_studio.mp4` tab `ودجت المحادثة` (`ودجت المحادثة العائم`, `لون الزر`, `معاينة`, `كود التضمين — انسخه وضع في موقعك`, `تحميل QR`) with `AST-04` clicking copy.
   - Segment G (`data-start="49.0" data-duration="8.0"`): Night Surface (`#0E1A19`) Truth Limit card ("الحد الصريح": deterministic keyword rules for WhatsApp & Facebook without AI; unmatched messages go to `الرد الافتراضي` or team) + keyword pill `بوت` (`#FF8A68`) + `2f 8% white flash`.
   - Segment H (`data-start="57.0" data-duration="3.0"`): Embed `AST-02_EndCard_3s` (`palette: #013735`, logo `assets/logos/maxp-logo-petrol-dark.svg`, CTA "حساب مجاني بدون بطاقة — اكتب بوت", URL `maxp.online` in `IBM Plex Mono`).

2. Hard Guardrails:
   - Palette strictly Petrol (`#013735` / `#3EC8B7`) & Persimmon (`#E2603F` / `#FF8A68`), Day `#F4F6F5`, Night `#081110`. Zero purple/gold banned colors, zero invented percentages, zero glitch/spin/bounce, zero OS cursor, zero faces.
   - Every bar, underline, and slide animates strictly Right-to-Left (`R->L`).
   - Arabic copy in `IBM Plex Sans Arabic` (`letter-spacing: normal !important`); URLs/code/numbers in `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`).
   - All `9:16` overlays stay inside safe zones (Top `180px`, Bottom `360px`, Right `120px`, Left `60px`).
   - Use clean labeled RTL placeholder frames if raw `.mp4` clips are not yet in `assets/raw-screens/`.

3. Verification & Output:
   - Run `npx hyperframes check` and confirm zero errors and exact `60.0s` duration.
   - Export `S1_F1_003_bot-studio_v1.mp4` (`9:16`), `S1_F1_003_bot-studio_1x1_v1.mp4`, `S1_F1_003_bot-studio_16x9_v1.mp4`, plus Hook B and Hook C 9:16 variants.
```
