# `S1_F1_002` — الردود التلقائية الذكية (`Smart Replies`)

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة |
|---|---|
| **كود الملف (`File Code`)** | `S1_F1_002_smart-replies` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — تجار السوشيال والرسائل (الرد السريع على الأسئلة المتكررة: السعر، الشحن، المقاسات) |
| **المدة الإجمالية (`Duration`)** | `58.0s` (`3480 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s`) · `AST-02` (`55.0–58.0s`) · `AST-03..AST-07` من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_smart_replies.mp4` · `assets/raw-screens/tour_01_unified_inbox.mp4` (+ ملفات `AST-01`: `tour_01..tour_06`) |
| **مسارات الواجهة الحقيقية (`Verified Routes`)** | `/settings/smart-replies` (`الردود التلقائية الذكية`) ← اختبار حي داخل `/unified-inbox` |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`ردود`** |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_002` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`HookCard` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` فقط · خط `IBM Plex Sans Arabic Bold 60px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر نسب مئوية مخترعة** · **صفر وجوه بشرية**.

| النسخة | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|
| **Hook A (الأساسي — التكرار المرهق)** | «بتكتب نفس رد السعر والشحن طول اليوم؟ خليها تلقائية.» | `نفس الرد طول اليوم؟` / `خليها تلقائية` | 3 فقاعات رسالة متكررة تختصر بمسحة `#E2603F` (`R→L`) إلى قاعدة واحدة `#3EC8B7` · `soft_tick @ 0.8s` |
| **Hook B (المباشر — تنويع الردود)** | «تقدر تعمل ردود بديلة لنفس الكلمة عشان متبقاش مكررة.» | `ردود تلقائية` / `بأكثر من صيغة` | بطاقتا رد بديل تظهران بانزلاق `R→L` مع خط `#45C28E` · `single_click @ 1.2s` |
| **Hook C (الألم — وقت الذروة)** | «العميل بيسأل بكام بالليل؟ ومفيش حد صاحي يرد؟» | `سؤال بالليل` / `ورد فوري` | أيقونة رسالة مع مؤشر حالة `#45C28E` («نشط») يمتد `R→L` · بدون موسيقى |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8` مقاطع `A`–`H` · الإجمالي `58.0s`)

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الشاشة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك** | `0.0` | `3.0` | «بتكتب نفس رد السعر والشحن طول اليوم؟ خليها تلقائية.» *(أو Hook B/C)* | `نفس الرد طول اليوم؟` / `خليها تلقائية` | `HookCard` (Night `#081110` + 3 بطاقات رسالة تندمج في قاعدة واحدة بحد `#3EC8B7`) | انزلاق `R→L` (`16f ease-maxp`) · **صفر موسيقى** · `soft_tick @ 0.8s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «دي خطوة واحدة جوه رحلة كاملة. شوف MaxP بيشتغل إزاي.» | `خطوة جوه رحلة` / `كاملة في MaxP` | بطاقة تمهيد `#0E1A19` مع خط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى الهادئة `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — المونتاج الثابت (`AST-01`)** | `6.0` | `12.0` | «رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** من `../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) · مؤثرات `AST-01` الأصلية |
| **D — تفعيل الشاشة واختيار القنوات** | `18.0` | `9.0` | «ادخل على `الردود التلقائية الذكية`. فعّل مفتاح `الردود التلقائية` يبقى `نشط`. واختر القنوات: `واتساب` و`ماسنجر` و`إنستغرام`.» | `فعّل القنوات` / `الردود التلقائية الذكية` | `raw_smart_replies.mp4` (`/settings/smart-replies`) — مفتاح `الردود التلقائية` (`نشط`) + شارات القنوات `واتساب` / `ماسنجر` / `إنستغرام` | `Zoom` `1.00→1.12` على التوجل ثم شارات القنوات · `AST-04` ينقر المفتاح فيتحول لـ`نشط` (`#0F8A5F`) · `single_click @ 21.0s` |
| **E — بناء القاعدة والرد البديل والمعاينة** | `27.0` | `11.0` | «اضغط `إضافة قاعدة جديدة`. اكتب `اسم القاعدة` وأضف `الكلمات المفتاحية` بزر `إضافة`. اكتب `نص الرد التلقائي` وشوف `معاينة شكل الرد للعميل:`. وضيف صيغة تانية بزر `+ إضافة رد بديل آخر`.» | `قاعدة جديدة` / `بأكثر من رد بديل` | `raw_smart_replies.mp4` — زر `إضافة قاعدة جديدة` ← حقول `اسم القاعدة` + `الكلمات المفتاحية` + `إضافة` + `نص الرد التلقائي` + صندوق `معاينة شكل الرد للعميل:` + زر `+ إضافة رد بديل آخر` | `AST-04` ينقر `إضافة قاعدة جديدة` ثم `إضافة` ثم `+ إضافة رد بديل آخر` · خط `#3EC8B7` يبرز صندوق `معاينة شكل الرد للعميل:` بمسح `R→L` · `single_click @ 28.0s` · `soft_tick @ 34.0s` |
| **F — الحفظ والاختبار الحي في الإنبوكس** | `38.0` | `9.0` | «اضغط `حفظ التعديلات` وبعدها `حفظ`. ودلوقتي نجربها عملي في `صندوق الوارد الموحد`. أول ما العميل يبعت الكلمة، الرد بيوصل فوراً.» | `حفظ القاعدة` / `واختبار حي في الشات` | `raw_smart_replies.mp4` (زر `حفظ التعديلات` ثم `حفظ`) ← `RTL Slide` إلى `tour_01_unified_inbox.mp4` (`/unified-inbox` رسالة عميل حية + ظهور الرد التلقائي الفوري) | `AST-04` ينقر `حفظ التعديلات` ثم `حفظ` · `RTL Slide` (`200ms`) للإنبوكس · خط `#0F8A5F` يسحب `R→L` تحت الرد الحي · `single_click @ 39.5s` · `clean_coin @ 45.0s` |
| **G — الحد الصريح + الـ CTA** | `47.0` | `8.0` | «**الحد الصريح:** الشاشة دي للكلمات المفتاحية بدون محاكي مدمج. فبتختبرها عملي في الإنبوكس بعد ربط قناتك. افتح **حساب مجاني بدون بطاقة**. واكتب **`ردود`** في تعليق.» | `الحد الصريح` / `اكتب` **`ردود`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» (`#3EC8B7`) + شارة الكلمة المفتاحية **`ردود`** (`#FF8A68`) | شريط تنبيه `2px` `#3EC8B7` يمتد `R→L` · شارة **`ردود`** تثبت `112%→100%` · `2f 8% white flash` نحو `AST-02` · `soft_tick @ 47.4s` · `swoosh_200ms @ 54.8s` |
| **H — كارت النهاية (`AST-02`)** | `55.0` | `3.0` | «اكتب **`ردود`** وهنبعتلك الرابط فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`ردود`** | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`palette: petrol #013735` · لوجو `maxp-logo-petrol-dark.svg` · `maxp.online`) | ظهور اللوجو `0.0–0.2s` ← CTA `0.25–0.5s` ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 55.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

> **تنبيه مصداقية إلزامي:** يُمنع تماماً إظهار أو اختلاق أي قائمة «نوع مطابقة» أو «محاكي تجريبي» غير موجود داخل `/settings/smart-replies`. التصوير يتم من الشاشة الحقيقية فقط ثم اختبار حي داخل `/unified-inbox`.

1. **الملف `assets/raw-screens/raw_smart_replies.mp4` (`25–30s`) — المسار `/settings/smart-replies`:**
   - إظهار عنوان **`الردود التلقائية الذكية`** ومفتاح **`الردود التلقائية`** وتفعيله ليظهر بحالة **`نشط`**.
   - الضغط على شارات القنوات **`واتساب`** · **`ماسنجر`** · **`إنستغرام`**.
   - الضغط على زر **`إضافة قاعدة جديدة`**.
   - ملء **`اسم القاعدة`** (مثلاً: «السعر والشحن»)، وكتابة كلمات في **`الكلمات المفتاحية`** مع الضغط على زر **`إضافة`** (مثلاً: «سعر»، «بكام»، «الشحن»).
   - كتابة **`نص الرد التلقائي`** وإبراز صندوق المعاينة الفوري **`معاينة شكل الرد للعميل:`**.
   - الضغط على زر **`+ إضافة رد بديل آخر`** وكتابة صيغة رد بديلة طبيعية.
   - الضغط على **`حفظ التعديلات`** ثم زر **`حفظ`** العلوي/السفلي حتى تظهر رسالة التأكيد.
   - **تمويه الخصوصية (`PII Blur`):** إخفاء أي رقم هاتف أو رابط متجر شخصي داخل نص الرد التجريبي.
2. **الملف `assets/raw-screens/tour_01_unified_inbox.mp4` (مقطع الاختبار الحي `8–10s`) — المسار `/unified-inbox`:**
   - إرسال كلمة مفتاحية («بكام الشحن؟») من حساب اختبار ديمو على القناة المربوطة، وتصوير وصول الرد التلقائي فوراً داخل المحادثة في **`صندوق الوارد الموحد`**.
   - **تمويه الخصوصية (`PII Blur`):** تمويه رقم حساب الاختبار وأي بيانات تعريفية حقيقية.

---

## 5. برومبتات حركة HyperFrames بالإنجليزية (`SHOT:` Motion Prompts)

```text
SHOT: F002_SmartReplies_Toggle_And_Channels
DURATION: 9.0s (540 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/raw_smart_replies.mp4
PALETTE: Day UI #F4F6F5 framed in Night #081110 · Petrol #013735 / #3EC8B7 · Persimmon #E2603F · Mint #0F8A5F
CAMERA: Ease-maxp zoom 1.00 -> 1.14 onto the "الردود التلقائية" toggle card, then glide right-to-left (R->L) across the channel pills ("واتساب", "ماسنجر", "إنستغرام")
MOTION:
  - 0.0-3.2s: AST-04 24px #E2603F cursor pauses 6f on the toggle, clicks (100%->84%->100%), status pill flips to "نشط" with #0F8A5F hairline wipe R->L.
  - 3.4-9.0s: Cursor selects "واتساب", "ماسنجر", "إنستغرام" in clean 12f intervals; subtle 1px #013735 active border settles on each pill.
TEXT_OVERLAY: AST-06 pill -> "فعّل القنوات" / "الردود التلقائية الذكية"
CONSTRAINTS: Strict RTL (R->L), no fake match-type dropdown, no fake simulator, no OS cursor, no banned purple/gold colors.
```

```text
SHOT: F002_RuleBuilder_Preview_And_Alternative
DURATION: 11.0s (660 frames @ 60fps)
FORMAT: 1080x1920 (responsive 1:1 and 16:9 presets)
REFERENCE: assets/raw-screens/raw_smart_replies.mp4
PALETTE: Petrol #013735 · Persimmon #E2603F · Night Petrol #3EC8B7 · Paper #F4F6F5
CAMERA: Smooth vertical scroll-track following the rule editor from "إضافة قاعدة جديدة" down to "معاينة شكل الرد للعميل:" and "+ إضافة رد بديل آخر"
MOTION:
  - 0.0-3.5s: AST-04 clicks "إضافة قاعدة جديدة"; keywords ("سعر", "بكام") snap in via "إضافة" button with 8f ease-maxp pop.
  - 3.6-7.5s: Focus locks on "معاينة شكل الرد للعميل:"; a 2px #3EC8B7 focus bar draws R->L along the preview bubble.
  - 7.6-11.0s: Cursor clicks "+ إضافة رد بديل آخر"; second reply card slides in cleanly R->L (200ms).
TEXT_OVERLAY: AST-06 pill -> "قاعدة جديدة" / "بأكثر من رد بديل"
CONSTRAINTS: Exact Arabic UI labels only, zero unapproved numbers or percentages, zero OS cursor, zero faces.
```

```text
SHOT: F002_Save_And_LiveInbox_Test
DURATION: 9.0s (540 frames @ 60fps)
FORMAT: 1080x1920
REFERENCE: assets/raw-screens/raw_smart_replies.mp4 -> assets/raw-screens/tour_01_unified_inbox.mp4
PALETTE: Petrol #013735 · Persimmon #E2603F · Mint #0F8A5F
CAMERA: Tight crop 1.08 on "حفظ التعديلات" and "حفظ", then RTL whip transition (200ms) into live chat thread inside "/unified-inbox"
MOTION:
  - 0.0-3.0s: AST-04 clicks "حفظ التعديلات" then "حفظ".
  - 3.0-3.2s: RTL Slide / Whip (200ms ease-maxp) transitions cleanly into live Unified Inbox thread.
  - 3.3-9.0s: Incoming customer message appears -> automated smart reply lands live; 2px #0F8A5F hairline sweeps R->L beneath the sent auto-reply.
TEXT_OVERLAY: AST-06 pill -> "حفظ القاعدة" / "واختبار حي في الشات"
CONSTRAINTS: Strict R->L motion, zero glitch, zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **العنوان العربي SEO:** `الردود التلقائية الذكية في MaxP | ردود فورية بأكثر من صيغة على واتساب وماسنجر وإنستغرام`
- **كابشن النشر (4 أسطر):**
  ```text
  أسئلة السعر والشحن والمقاسات بتتكرر طول اليوم وبتسحب وقت فريقك؟
  في MaxP جهّز قواعد الردود التلقائية الذكية على واتساب وماسنجر وإنستغرام، مع ردود بديلة ومعاينة فورية لشكل الرد.
  بصراحة: الشاشة بتعتمد على الكلمات المفتاحية بدون محاكي مدمج، وبتختبرها عملي في صندوق الوارد بعد ربط قنواتك.
  ابدأ حساب مجاني بدون بطاقة دلوقتي — اكتب «ردود» في تعليق وهنبعتلك الرابط فوراً.
  ```
- **الرد التلقائي على الخاص (`DM Auto-Reply` لكلمة `ردود`):**
  ```text
  أهلاً بك! ده رابط فتح حسابك المجاني بدون بطاقة على MaxP لتفعيل الردود التلقائية الذكية على واتساب وماسنجر وإنستغرام:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_002
  بعد تسجيلك ادخل مباشرة على «الردود التلقائية الذكية» وأضف أول قاعدة في ثوانٍ.
  ```
- **الهاشتاجات (`Hashtags`):** `#MaxP` `#الردود_التلقائية` `#واتساب_بيزنس` `#ماسنجر` `#إنستغرام` `#أتمتة_المبيعات` `#التجارة_الإلكترونية`
- **فكرة الصورة المصغرة (`Thumbnail Concept`):** خلفية `Night Canvas` `#081110` · في اليمين بطاقة حقيقية مقتطعة من `الردود التلقائية الذكية` تُظهر مفتاح `نشط` (`#45C28E`) وصندوق `معاينة شكل الرد للعميل:` · في اليسار نص عربي واضح: **`رد تلقائي فوري`** (`#FFFFFF`) / **`بأكثر من صيغة`** (`#FF8A68`) مع شارات `واتساب` و`ماسنجر` و`إنستغرام` · صفر وجوه بشرية وصفر نسب مئوية.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Build and render video `S1_F1_002_smart-replies` (Duration: `58.0s` / `3480 frames @ 60fps`) in `9:16` (`1080x1920` primary), `1:1` (`1080x1080`), and `16:9` (`1920x1080`) using shared assets `AST-01..AST-07` and `assets/tokens.css`.

Read `scenarios/features/S1_F1_002_smart-replies.md` and `02-BRAND-TOKENS-AND-SHARED-ASSETS.md`, then assemble the composition exactly as follows:

1. Composition Structure (`<html lang="ar" dir="rtl">`, importing `assets/tokens.css`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): 3 A/B HookCard variants (`Hook A/B/C`) on `#081110` Night Canvas, ZERO music, ZERO logo, ZERO invented percentages. Default master: Hook A ("نفس الرد طول اليوم؟ / خليها تلقائية").
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card ("خطوة جوه رحلة / كاملة في MaxP") with `RTL Slide` (`200ms`) and background music `-18dB` starting at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed `AST-01_TourMontage_12s` verbatim (zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="9.0"`): Play `assets/raw-screens/raw_smart_replies.mp4` (`/settings/smart-replies` — `الردود التلقائية الذكية`) showing toggle `الردود التلقائية` turning `نشط` and channel pills `واتساب` / `ماسنجر` / `إنستغرام` selected with `AST-04`.
   - Segment E (`data-start="27.0" data-duration="11.0"`): Continue `raw_smart_replies.mp4` showing `إضافة قاعدة جديدة` -> `اسم القاعدة` -> `الكلمات المفتاحية` + `إضافة` -> `نص الرد التلقائي` -> live preview `معاينة شكل الرد للعميل:` -> `+ إضافة رد بديل آخر`. DO NOT add any fake match-type dropdown or simulator UI.
   - Segment F (`data-start="38.0" data-duration="9.0"`): Show `حفظ التعديلات` -> `حفظ`, then `RTL Slide / Whip` (`200ms`) to live test inside `assets/raw-screens/tour_01_unified_inbox.mp4` (`/unified-inbox`) displaying the real automated reply arriving in chat.
   - Segment G (`data-start="47.0" data-duration="8.0"`): Night Surface (`#0E1A19`) Truth Limit card ("الحد الصريح": keyword-based smart replies with no built-in simulator — verify live in `/unified-inbox` after connecting channels) + keyword pill `ردود` (`#FF8A68`) + `2f 8% white flash`.
   - Segment H (`data-start="55.0" data-duration="3.0"`): Embed `AST-02_EndCard_3s` (`palette: #013735`, logo `assets/logos/maxp-logo-petrol-dark.svg`, CTA "حساب مجاني بدون بطاقة — اكتب ردود", URL `maxp.online` in `IBM Plex Mono`).

2. Hard Guardrails:
   - Palette strictly Petrol (`#013735` / `#3EC8B7`) & Persimmon (`#E2603F` / `#FF8A68`), Day `#F4F6F5`, Night `#081110`. Zero purple/gold banned colors, zero glitch/spin/bounce, zero OS cursor, zero faces.
   - Every bar, underline, and slide animates strictly Right-to-Left (`R->L`).
   - Arabic copy in `IBM Plex Sans Arabic` (`letter-spacing: normal !important`); URLs/numbers in `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`).
   - All `9:16` overlays stay inside safe zones (Top `180px`, Bottom `360px`, Right `120px`, Left `60px`).
   - Use clean labeled RTL placeholder frames if any raw `.mp4` clip is not yet placed in `assets/raw-screens/`.

3. Verification & Output:
   - Run `npx hyperframes check` and confirm zero errors and exact `58.0s` duration.
   - Export `S1_F1_002_smart-replies_v1.mp4` (`9:16`), `S1_F1_002_smart-replies_1x1_v1.mp4`, `S1_F1_002_smart-replies_16x9_v1.mp4`, plus Hook B and Hook C 9:16 variants.
```
