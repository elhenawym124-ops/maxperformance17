# `S1_F1_015` — تأكيد الأوردرات بمكالمات الذكاء الاصطناعي الصوتية (`AI Voice Order Confirmation`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (`File Code`)** | `S1_F1_015_voice-ai-confirmation` |
| **ملف الرندر النهائي** | `S1_F1_015_voice-ai-confirmation_v1.mp4` |
| **الموسم (`Season`)** | `Season 2` |
| **الشريحة المستهدفة (`Segment`)** | `S1` — تجار التجارة الإلكترونية والدفع عند الاستلام (COD) وفرق تأكيد الطلبات |
| **المدة الكلية (`Duration`)** | `60.0s` (`3600 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s` ثابت `12.0s`) · `AST-02` (`57.0–60.0s` ثابت `3.0s`) · `AST-03..AST-07` |
| **مسارات الواجهة والـ API الموثّقة (`Verified Routes`)** | `/orders/workspace` (لوحة تأكيد الطلبات + سجل مكالمات الطلب) · API: `voiceCallRoutes.js` (`/trigger`, `/postpone`, `/logs/:orderId`, `/settings`, `/webhook/vapi`) · الوكيل: `voice-order-confirmation-agent` |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_voice_ai_confirmation.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الأرقام المعتمدة المستخدمة** | `3` (نتائج تصنيف المكالمة: تأكيد / تأجيل / إلغاء) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM فقط) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`مكالمة`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_015_voice-ai-confirmation` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`3 HookCard Variants` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` (`PhoneCall` / `CheckCircle2`) · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية مخترعة** · حركة `RTL (R→L)` حصراً.

| النسخة | الزاوية | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|---|
| **Hook A** *(الأساسي — ضغط مكالمات التأكيد)* | زحمة مكالمات تأكيد الـ COD | «أوردراتك واقفة على مكالمات التأكيد؟<br>خلّي الذكاء الاصطناعي يكلمهم.» | `أوردراتك واقفة` / `على التأكيد؟` *(تمييز «التأكيد؟» بـ `#FF8A68`)* | موجة صوت نظيفة `2px #3EC8B7` تمتد `R→L` وتتحول لشارة `مؤكد` (`#45C28E`) · **صفر موسيقى** · `soft_tick @ 0.5s` |
| **Hook B** *(النتيجة التلقائية على حالة الطلب)* | قلب حالة الطلب تلقائياً بعد المكالمة | «المكالمة تخلص.<br>وحالة الأوردر تتحدّث لوحدها فوراً.» | `مكالمة AI` / `تأكيد أوتوماتيك` *(تمييز «أوتوماتيك» بـ `#3EC8B7`)* | بطاقة طلب «معلق» تنقلب بحركة `RTL Slide (R→L)` إلى «مؤكد» بحد `#0F8A5F` · `single_click @ 1.3s` |
| **Hook C** *(3 حالات واضحة بعد كل مكالمة)* | تنظيم 3 قرارات بدون مكالمات يدوية | «تأكيد، تأجيل، أو إلغاء.<br>كل مكالمة بتتسجل وتقفل حالتها.» | `تأكيد أو تأجيل` / `في` **`3`** `حالات` *(رقم `3` في `.maxp-number-pill`)* | 3 شارات تدخل تباعاً `R→L` (`مؤكد` `#45C28E` ← `مؤجل` `#FF8A68` ← `ملغي` `#C92A2A`) · `soft_tick @ 1.2s` |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8-Segment Scene Sheet` · `A`–`H` · الإجمالي `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الواجهة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0` | «أوردراتك واقفة على مكالمات التأكيد؟<br>خلّي الذكاء الاصطناعي يكلمهم.» *(أو Hook B/C)* | `أوردراتك واقفة` / `على التأكيد؟` | `HookCard` (`#081110` + أيقونة Lucide `PhoneCall` `#3EC8B7` + خط موجة `2px`) | خط موجة صوت يمتد `R→L` في `18f` (`ease-maxp`) · **صفر موسيقى** · **صفر لوجو** · `soft_tick @ 0.5s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «التأكيد الصوتي محطة أساسية.<br>شوف رحلة الأوردر الكاملة في MaxP.» | `رحلة الأوردر كلها` / `في نظام واحد` | بطاقة جسر `#0E1A19` بحد `#1C2E2C` + خط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى الهادئة `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0` | «رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) + مؤثرات `AST-01` الأصلية (`soft_pop`, `swoosh_200ms`, `single_click`, `soft_tick`, `clean_coin`) |
| **D — إعداد المكالمة وإطلاقها من `/orders/workspace`** | `18.0` | `11.0` | «من `/orders/workspace` تفتح الطلبات المعلقة.<br>تضغط إطلاق مكالمة التأكيد الصوتية.<br>وكيل التأكيد الصوتي يتصل عبر Vapi.<br>ومعاه تفاصيل الطلب جاهزة.» | `إطلاق مكالمة AI` / `من شاشة الأوردرات` | `/orders/workspace` (`raw_voice_ai_confirmation.mp4` جزء 1) — اختيار طلب ديمو + زر تشغيل مكالمة التأكيد (`voiceCallRoutes.js` `/trigger` + `voice-order-confirmation-agent`) | `Zoom` `1.00→1.16` على صف الطلب المعلق · `AST-04` يقف `6f` وينقر زر `مكالمة تأكيد` · شريط اتصال `2px #3EC8B7` يمسح `R→L` · `single_click @ 22.0s`, `soft_tick @ 26.8s` |
| **E — سجل المكالمة الحي وتصنيف النتيجة (`Disposition`)** | `29.0` | `11.0` | «العميل يرد على الوكيل الصوتي.<br>يسمع تفاصيل الأوردر والعنوان.<br>وبعد المكالمة يظهر سجلها الكامل.<br>مع تصنيف واضح: تأكيد أو تأجيل أو إلغاء.» | `سجل المكالمة الحي` / `تأكيد أو تأجيل` | `/orders/workspace` (`raw_voice_ai_confirmation.mp4` جزء 2) — لوحة سجل المكالمات (`/logs/:orderId` + webhook `Vapi` + حالة المكالمة والنتيجة) | `RTL Whip` (`200ms`) + فلاش أبيض `2f` (`0.08`) على لوحة سجل المكالمة · تمييز نتيجة المكالمة بحد `#3EC8B7` يمتد `R→L` · `swoosh_200ms @ 29.0s`, `soft_tick @ 35.5s` |
| **F — قلب حالة الطلب تلقائياً وتأجيل المعاودة** | `40.0` | `10.0` | «العميل أكّد؟ حالة الأوردر بتتحول `مؤكد` لوحدها.<br>ولو طلب يتكلم بعدين.<br>تقدر تجدول معاودة الاتصال بضغطة.<br>بدون ما تسيب شاشة الأوردرات.» | `حالة الطلب تتحدّث` / `تلقائياً فوراً` | `/orders/workspace` (`raw_voice_ai_confirmation.mp4` جزء 3) — تحوّل شارة حالة الطلب إلى `مؤكد` (`#0F8A5F`) + خيار تأجيل المكالمة (`/postpone`) | `Zoom` `1.00→1.14` على شارة حالة الطلب · انتقال الشارة من «معلق» إلى «مؤكد» بمسحة `#0F8A5F` (`R→L` في `12f`) · `AST-04` يشير لزر الجدولة · `clean_coin @ 46.5s` |
| **G — الحد الصريح + الـ CTA** | `50.0` | `7.0` | «**الحد الصريح:** المكالمات الصوتية محتاجة ربط Vapi ومفتاحك ورصيد مكالمات نشط.<br>ولو العميل ماردش بتتابعها أو تجدولها.<br>ابدأ **حساب مجاني بدون بطاقة**.<br>واكتب **`مكالمة`** في تعليق.» | `الحد الصريح` / `شرط: ربط Vapi` *(ثم)* `اكتب كلمة:` **`مكالمة`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» بحد أيمن `#E2603F` + شارة الكلمة المفتاحية **`مكالمة`** (`#FF8A68`) | شريط `2px #3EC8B7` يرسم `R→L` · صعود بطاقة «الحد الصريح» `12px` في `200ms` · `2f 8% white flash` قبل `AST-02` · `soft_tick @ 50.6s`, `swoosh_200ms @ 56.8s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0` | «اكتب **`مكالمة`** والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`مكالمة`** + `maxp.online` | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`#013735` · `maxp-logo-petrol-dark.svg` · `maxp.online` بـ `#3EC8B7`) | ظهور اللوجو (`0.0–0.2s`) ← CTA وتمييز **`مكالمة`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 57.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_voice_ai_confirmation.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي لأن `AST-04` يرسم المؤشر · بيانات ديمو وهمية بالكامل).
- **تحذير رصيد مكالمات وهاتف (`TELEPHONY / VAPI CREDIT WARNING`):**
  - استدعاء `/trigger` عبر `voiceCallRoutes.js` يُجري مكالمة Vapi حقيقية تستهلك رصيد مزود الاتصال. في بيئة التطوير فقط يمكن استخدام مسار المحاكاة غير الإنتاجي (`/simulate-result` عندما `NODE_ENV !== 'production'`) لتصوير قلب حالة الطلب بأمان وبدون استهلاك مكالمة دولية حقيقية، أو إجراء **مكالمة اختبار واحدة فقط** على رقم تجريبي خاص بك وحفظ اللقطة.
- **ضوابط الخصوصية (`PII Blur` الإلزامي):**
  - **طمس إلزامي (`12px Gaussian Blur`)** على أرقام هواتف العملاء، عناوين الشارع التفصيلية، ومعرّف `Vapi API Key / Assistant ID / Phone Number ID` إن ظهر أي منها في الإعدادات.
  - استخدام أسماء ديمو واضحة (مثل: «كريم طارق — عميل ديمو» ورقم `01000000000` مع تمويه آخر 4 أرقام).

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/orders/workspace` *(اختيار طلب وإطلاق المكالمة)* | فتح قائمة الطلبات المعلقة، اختيار طلب ديمو، الضغط على زر إطلاق مكالمة التأكيد الصوتية (`voice-order-confirmation-agent`) وإظهار حالة «جارٍ الاتصال». | `10s` |
| **2** | `/orders/workspace` *(سجل المكالمات والنتيجة)* | فتح تبويب / لوحة سجل المكالمات للطلب (`/logs/:orderId`) لإظهار تفاصيل المكالمة وحالة الـ Disposition (`مؤكد` / `مؤجل` / `ملغي`) والتوقيت وملخص الرد. | `10s` |
| **3** | `/orders/workspace` *(تحديث الحالة التلقائي + التأجيل)* | إظهار انقلاب شارة حالة الطلب تلقائياً إلى `مؤكد` في جدول الأوردرات، ثم استعراض زر تأجيل / معاودة الاتصال (`/postpone`) على طلب آخر بدون مغادرة الشاشة. | `10s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F015_D_TriggerVoiceCall_Workspace_RTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 and 16:9 responsive presets)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_voice_ai_confirmation.mp4 [00:00.0 - 00:10.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) inside #081110 Night framing
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.16 focusing on a pending demo order row inside /orders/workspace, gliding R->L to the AI Voice Confirmation action button
SUBJECT: Launching an automated Vapi order confirmation call directly from /orders/workspace
MOTION:
  - AST-04 24px #E2603F ring cursor pauses 6f on the voice confirmation button, executes 100%->84%->100% click with 48px fading ripple.
  - A crisp 2px #3EC8B7 call-active hairline bar sweeps strictly R->L across the order card header in 16f.
CAPTION_OVERLAY (AST-06 inside 9:16 safe zones): "إطلاق مكالمة AI" / "من شاشة الأوردرات" (IBM Plex Sans Arabic Bold 56px, letter-spacing: normal)
CONSTRAINTS: Blur customer phone numbers and addresses; zero OS arrow cursor; zero faces; zero legacy purple/gold hues; zero glitch effects; zero logo.
```

```text
SHOT: F015_E_LiveCallLog_Disposition_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_voice_ai_confirmation.mp4 [00:10.0 - 00:20.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #FFFFFF / #013735 / #3EC8B7 / #0F8A5F / #E2603F inside #0E1A19 hairline border
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp RTL whip slide (200ms) + 2f white micro-flash (opacity 0.08) into the order call-log drawer, macro punch 1.00 -> 1.12 onto the call disposition badge and transcript summary
SUBJECT: Live call log panel (/logs/:orderId) displaying Vapi webhook disposition outcome (Confirmed / Postponed / Cancelled)
MOTION:
  - Minimal 2px #3EC8B7 audio-wave hairline pulses cleanly along the top of the call-log card moving R->L.
  - Disposition pill highlights via 1px #0F8A5F border sweep R->L in 10f.
CAPTION_OVERLAY (AST-06): "سجل المكالمة الحي" / "تأكيد أو تأجيل"
CONSTRAINTS: Strict PII blur on phone/address/API IDs; zero invented pickup or conversion percentages; zero OS cursor; zero logo.
```

```text
SHOT: F015_F_AutoStatusFlip_Confirmed_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_voice_ai_confirmation.mp4 [00:20.0 - 00:30.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5 + #013735 Deep Petrol + #0F8A5F Signal Mint + #E2603F Warm Persimmon
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight focus zoom 1.02 -> 1.14 on the order status column inside /orders/workspace as the pending badge flips automatically to Confirmed
SUBJECT: Automatic order status flip from Pending to Confirmed plus one-click call postpone option inside /orders/workspace
MOTION:
  - Pending badge wipes strictly R->L into #0F8A5F Confirmed pill in 12f with a Lucide Check drawing in 6f.
  - AST-04 glides R->L to highlight the postpone/reschedule control cleanly.
CAPTION_OVERLAY (AST-06): "حالة الطلب تتحدّث" / "تلقائياً فوراً"
CONSTRAINTS: Zero invented savings percentages; zero prices; strict IBM Plex Sans Arabic typography; zero OS cursor; zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `تأكيد أوردرات متجرك بمكالمات الذكاء الاصطناعي الصوتية وتحديث الحالة تلقائياً | MaxP`

- **كابشن النشر (4 أسطر جاهزة):**
  ```text
  أوردرات الدفع عند الاستلام بتتراكم عشان مكالمات التأكيد بتاخد وقت فريقك كله؟
  في MaxP وكيل التأكيد الصوتي بيتصل بالعميل عبر Vapi، يراجع معاه الطلب، ويسجّل نتيجة المكالمة فوراً.
  وبمجرد التأكيد، حالة الطلب بتتقلب «مؤكد» لوحدها جوه شاشة الأوردرات مع خيار جدولة المعاودة لو العميل مشغول (يتطلب ربط Vapi ورصيد مكالمات نشط).
  اكتب كلمة «مكالمة» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `مكالمة`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تستكشف شاشة الأوردرات وتأكيد الطلبات بالمكالمات الصوتية عبر Vapi (ضمن 144 تطبيق منهم 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_015_voice-ai-confirmation
  لو محتاج مساعدة في ربط إعدادات المكالمات الصوتية ابعتلنا هنا وهنوضحلك الخطوات فوراً.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #تأكيد_الطلبات #الذكاء_الاصطناعي #الدفع_عند_الاستلام #التجارة_الإلكترونية #إدارة_المتاجر #مصر`

- **فكرة الصورة المصغرة (`Thumbnail Concept`):**
  خلفية `Night Canvas` (`#081110`) بدون وجوه بشرية. يميناً بطاقة طلب ديمو مع أيقونة سماعة `Lucide PhoneCall` وموجة صوت رفيعة `2px #3EC8B7` ← سهم `R→L` بلون `#E2603F` ← يساراً شارة حالة `مؤكد` (`#0F8A5F`). عنوان عريض (`IBM Plex Sans Arabic Bold`): **`مكالمة AI`** بالأبيض + **`وتأكيد أوتوماتيك`** بلون `#FF8A68`.

---

## 7. أمر التنفيذ الجاهز للنسخ (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Build and render MaxP Season 2 feature video `S1_F1_015_voice-ai-confirmation` (`60.0s` / `3600 frames @ 60fps`) strictly from `scenarios/features/S1_F1_015_voice-ai-confirmation.md`, importing `assets/tokens.css` and shared assets `AST-01` through `AST-07`.

Mandatory Execution Spec:
1. Composition & Direction: `<html lang="ar" dir="rtl">`. Fonts: `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic copy; `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers and `maxp.online`. Every wave bar, slide, status flip, and underline MUST animate strictly Right-to-Left (`R->L`).
2. Palette Lock (Petrol & Persimmon ONLY): `#081110`, `#0E1A19`, `#1C2E2C`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero banned legacy purple/gold colors, zero glitch effects, zero spin/bounce, zero OS cursor, zero faces.
3. Exact 8-Segment Timeline (`60.0s`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): Render 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). Strictly ZERO music and ZERO logo.
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card into full lifecycle + enter `-18dB` background track at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01_TourMontage_12s`** verbatim (`6` stations x `2.0s`, zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="11.0"`): Implement `F015_D_TriggerVoiceCall_Workspace_RTL` using `assets/raw-screens/raw_voice_ai_confirmation.mp4` (`00:00–00:10`) showing `/orders/workspace` launching an AI voice call via `AST-04`.
   - Segment E (`data-start="29.0" data-duration="11.0"`): Implement `F015_E_LiveCallLog_Disposition_RTL` (`00:10–00:20`) showing live call logs & disposition (`مؤكد` / `مؤجل` / `ملغي`).
   - Segment F (`data-start="40.0" data-duration="10.0"`): Implement `F015_F_AutoStatusFlip_Confirmed_RTL` (`00:20–00:30`) showing automatic status flip to `مؤكد` (`#0F8A5F`) + call postpone option.
   - Segment G (`data-start="50.0" data-duration="7.0"`): Explicit Limit (`الحد الصريح`) Night Surface card (`#0E1A19`) clarifying Vapi integration + active call credits are required and unanswered calls need follow-up/rescheduling, plus "حساب مجاني بدون بطاقة" and keyword pill `مكالمة` (`#FF8A68`).
   - Segment H (`data-start="57.0" data-duration="3.0"`): Embed shared **`AST-02_EndCard_3s`** (`#013735` bg, `assets/logos/maxp-logo-petrol-dark.svg`, CTA keyword `مكالمة` in `#FF8A68`, URL `maxp.online` in `#3EC8B7`).
4. Truth & Privacy Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration URL strictly `/auth/register`. Blur all customer phone numbers, addresses, and Vapi IDs. Keep all `AST-06` captions (<= 4 words/line) inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`). If `raw_voice_ai_confirmation.mp4` is missing, render clean labeled RTL placeholder frames with the exact filename and route.
5. QA & Render: Run `npx hyperframes check` and confirm zero errors and exact `60.0s` duration, then export `out/S1_F1_015_voice-ai-confirmation_v1.mp4` (`9:16` + Hook B/C variants), `out/S1_F1_015_voice-ai-confirmation_1x1_v1.mp4`, and `out/S1_F1_015_voice-ai-confirmation_16x9_v1.mp4`.
```
