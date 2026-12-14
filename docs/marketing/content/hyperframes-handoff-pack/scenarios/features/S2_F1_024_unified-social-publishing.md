# `S2_F1_024` — النشر الموحد على السوشيال ميديا (فيسبوك · إنستجرام · تيك توك · يوتيوب) + الرد التلقائي على التعليقات

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S2_F1_024_unified-social-publishing` |
| **ملف الرندر النهائي** | `S2_F1_024_unified-social-publishing_v1.mp4` |
| **الموسم (Season)** | الموسم الثاني (`Season 2`) |
| **الشريحة المستهدفة (Segment)** | `S2` — فرق السوشيال ميديا، صناع المحتوى، الوكالات، وأصحاب العلامات التجارية |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_unified_social_publishing.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/publishing` + `/publishing/calendar` + `/publishing/library` + `/unified-comments` |
| **الأرقام المعتمدة المستخدمة** | `4` (منصات نشر أساسية: Facebook · Instagram Studio · TikTok Publish · YouTube Publish) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM) |
| **الكلمة المفتاحية (Keyword CTA)** | **`نشر`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_024` |
| **تحذير مصداقية حرج (CRITICAL TRUTH GUARD)** | **صفر نسب مئوية مخترعة لرفع التفاعل أو الوصول · صفر أسعار اشتراك · النشر والرد التلقائي يتطلبان ربط وتفويض القنوات الرسمية لكل منصة أولاً.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط `R→L` بلون `#FF8A68`. **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + `single_click` واحد فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(ألم التنقل بين 4 تطبيقات — توصية أولى)* | **بوست واحد**<br>**على `4` منصات** | لسه بترفع نفس الفيديو `4` مرات؟<br>فيسبوك وإنستجرام وتيك توك ويوتيوب.<br>انشر وجدولهم من شاشة واحدة. | كبسولة `AST-03` (`4`) بالـ `tabular-nums` تصعد وتوزع `4` خطوط `#3EC8B7` تتحرك `R→L` مع شريط `#FF8A68`. |
| **Hook B** *(زاوية تقويم ومكتبة المحتوى)* | **تقويم ومكتبة**<br>**في مكان واحد** | محتواك تايه بين الفولدرات والموبايلات؟<br>مكتبة ميديا وتقويم نشر موحد.<br>تشوف شهرك كله قدامك. | بطاقة تقويم مصغّرة على `#0E1A19` تضيء خلاياها بالتتابع `R→L` بلون `#45C28E`. |
| **Hook C** *(زاوية التعليقات اللي بتطير)* | **كل تعليق بوست**<br>**ليه رد تلقائي** | بتنزّل بوست والتعليقات تتراكم ومحدش يرد؟<br>اربط النشر بالرد التلقائي.<br>مفيش تعليق عميل يضيع. | فقاعة تعليق تتحول لرد أخضر `#45C28E` بانزلاق `R→L` داخل إطار `#1C2E2C`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | لسه بترفع نفس الفيديو `4` مرات؟<br>فيسبوك وإنستجرام وتيك توك ويوتيوب.<br>انشر وجدولهم من شاشة واحدة. | **بوست واحد**<br>**على `4` منصات** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `CalendarDays` بلون `#3EC8B7` | دخول البطاقة `R→L` (`220ms`) + كبسولة `AST-03` (`4`) وشريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | النشر مش آخر الخطوة.<br>المحتوى بيجيب رسايل وأوردرات.<br>شوف الرحلة الكاملة الأول. | **المحتوى يجيب**<br>**أوردرات حقيقية** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار `R→L` يمهد لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (محرر النشر الموحد لـ 4 منصات)** | `18.0` | `11.0s` | ندخل مركز النشر الموحد.<br>تختار القنوات من نفس المكان.<br>فيسبوك، إنستجرام ستوديو.<br>وتيك توك ويوتيوب بابلش.<br>تكتب الكابشن وتنشر أو تجدول. | **نشر موحد**<br>**فيسبوك · IG · TT · YT** | `/publishing` (`raw_unified_social_publishing.mp4` جزء 1) · `ComposerCard` + اختيار أهداف النشر (Facebook, Instagram Studio, TikTok Publish, YouTube Publish) + معاينة حالة المنشور | زووم ناعم `1.00 → 1.14` على محدد القنوات الـ `4` · `AST-04` يفعّل القنوات ويضغط جدولة ← خط `#E2603F` يمتد `R→L` · `single_click` @ `21.5s` + `soft_tick` @ `26.0s` |
| **E — عمق الميزة 2 (تقويم المحتوى ومكتبة الميديا)** | `29.0` | `11.0s` | وتحتها تقويم المحتوى الكامل.<br>تشوف كل بوست مجدول يوم بيوم.<br>وعندك مكتبة ميديا منظمة.<br>تسحب منها الصور والفيديوهات.<br>من غير ما تعيد الرفع تاني. | **تقويم نشر**<br>**ومكتبة ميديا** | `/publishing/calendar` + `/publishing/library` (`raw_unified_social_publishing.mp4` جزء 2) · استعراض شبكة التقويم بالبوستات المجدولة ثم فتح مكتبة الوسائط وسحب عنصر للجدولة | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · هايلايت `#3EC8B7` يتحرك `R→L` عبر أيام التقويم ← `AST-04` يختار ملفاً من المكتبة · `swoosh_200ms` @ `29.0s` + `single_click` @ `36.0s` |
| **F — عمق الميزة 3 (الرد التلقائي على التعليقات الموحدة)** | `40.0` | `10.0s` | وبعد ما البوست ينزل.<br>تدخل شاشة التعليقات الموحدة.<br>تشوف تعليقات كل المنصات.<br>وتفعّل الرد التلقائي على البوست.<br>عشان محدش يستنى ردك. | **تعليقات موحدة**<br>**ورد تلقائي فوري** | `/unified-comments` (`raw_unified_social_publishing.mp4` جزء 3) · قائمة التعليقات الموحدة + تفعيل قاعدة الرد التلقائي على تعليقات المنشور وظهور حالة التنفيذ | انتقال `RTL Slide` (`200ms`) · `AST-04` يفعل مفتاح الرد التلقائي فيتحول لـ `#0F8A5F` مع خط تأكيد `R→L` · `clean_coin` @ `47.5s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا مهم.**<br>النشر بيحتاج ربط حساباتك الرسمية.<br>وصلاحيات كل منصة حسب سياستها.<br>ومبنوعدش بنسب تفاعل أو وصول.<br>ابدأ بحساب مجاني بدون بطاقة. | **بربط رسمي**<br>**لكل منصة**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` + أيقونة `Info` (`#FF8A68`) و`CheckCircle2` (`#45C28E`) — صفر نسب مخترعة أو أسعار | قطع نظيف (`Clean Cut`) · ظهور السطور متتابعة `R→L` (`180ms`) · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة نشر.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «نشر»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`نشر`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_unified_social_publishing.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS · حسابات ديمو مربوطة).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/publishing` | فتح مركز النشر الموحد، تحديد قنوات النشر (Facebook, Instagram Studio, TikTok Publish, YouTube Publish)، كتابة نص تجريبي، تحديد وقت الجدولة، وحفظ المنشور كمجدول. | `10–12ث` | طمس (Blur `12px`) لأي أسماء صفحات عملاء حقيقية أو معرفات قنوات شخصية؛ استخدام حساب ديمو فقط. |
| **2** | `/publishing/calendar` و`/publishing/library` | الانتقال لتبويب التقويم لعرض المنشورات المجدولة أسبوعياً/شهرياً، ثم فتح مكتبة الميديا لاستعراض الأصول الجاهزة للنشر. | `10–11ث` | عدم إظهار صور أو فيديوهات تحتوي على وجوه أشخاص حقيقيين أو بيانات عملاء. |
| **3** | `/unified-comments` | فتح شاشة التعليقات الموحدة، استعراض تعليقات ديمو واردة، وتفعيل قاعدة الرد التلقائي على التعليقات لظهور الرد الفوري. | `9–10ث` | **طمس PII إلزامي:** طمس (Blur `12px`) لأي أسماء مستخدمين حقيقيين، صور بروفايل، أو أرقام هواتف مكتوبة داخل التعليقات. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F024_D_UnifiedPublishing_4Platforms
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_unified_social_publishing.mp4 [00:00.0 - 00:11.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) inside Night Canvas (#081110) frame. Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Platform toggle sweeps, composer highlights, and captions move strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.14 onto the multi-platform target selector and ComposerCard inside /publishing.
SUBJECT: Selecting Facebook, Instagram Studio, TikTok Publish, and YouTube Publish in one composer and scheduling a unified post.
MOTION:
  - AST-03 Number Pill displays "4" in IBM Plex Mono tabular-nums (rolls up 0 -> 4 in 14f, max scale 1.20 -> 1.00).
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) selects platform pills sequentially R->L and clicks Schedule -> 2px #E2603F bar traces R->L across the scheduled card.
CAPTION_OVERLAY (AST-06 inside safe zones): "نشر موحد" / "فيسبوك · IG · TT · YT" (highlight "نشر موحد" in #FF8A68).
CONSTRAINTS: Blur any real page handles or channel IDs; zero invented reach/engagement percentages; no faces/hands; no OS cursor; zero logo.
```

```text
SHOT: F024_E_CalendarAndMediaLibrary
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_unified_social_publishing.mp4 [00:11.0 - 00:22.0]
PALETTE: Day UI (#F4F6F5 / #FFFFFF / #013735 / #E2603F / #0F8A5F) + Night Canvas (#081110) framing.
RTL_RULE: Calendar day scan, whip transition, and media selection highlight move strictly R->L.
CAMERA: RTL whip slide (200ms ease-maxp) + 2f white micro-flash (opacity 0.08) into /publishing/calendar, then clean slide to /publishing/library at steady 1.08 framing.
SUBJECT: Viewing scheduled multi-platform posts on the content calendar and reusing organized visual assets from the media library.
MOTION:
  - Subtle 1px #3EC8B7 highlight sweeps R->L across scheduled calendar slots.
  - AST-04 clicks a reusable media card in /publishing/library -> selection border snaps cleanly to #013735 with a #0F8A5F badge.
CAPTION_OVERLAY (AST-06): "تقويم نشر" / "ومكتبة ميديا" (highlight "تقويم نشر" in #3EC8B7, "مكتبة ميديا" in #FF8A68).
CONSTRAINTS: Use clean demo product assets only; no real faces/hands; no OS cursor; zero logo.
```

```text
SHOT: F024_F_UnifiedComments_AutoReply
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_unified_social_publishing.mp4 [00:22.0 - 00:32.0]
PALETTE: Day UI (#FFFFFF / #013735 / #E2603F / #0F8A5F) + Night caption pill (#081110 @ 0.88 opacity).
RTL_RULE: Comment-to-auto-reply status confirmation draws strictly R->L.
CAMERA: Clean RTL slide (200ms) into /unified-comments; micro punch 1.00 -> 1.10 onto the auto-comment reply toggle and reply row.
SUBJECT: Managing incoming social comments from one screen and enabling automated comment replies per post.
MOTION:
  - AST-04 cursor clicks auto-reply toggle -> switch turns #0F8A5F in 8f.
  - Automated reply row highlights with a 2px #0F8A5F bar sweeping R->L and Lucide MessageSquareCheck icon appearing cleanly.
CAPTION_OVERLAY (AST-06): "تعليقات موحدة" / "ورد تلقائي فوري" (highlight "ورد تلقائي فوري" in #45C28E).
CONSTRAINTS: Blur all real commenter usernames, avatars, and phone numbers; zero invented conversion percentages; no OS cursor; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `انشر وجدول محتواك على فيسبوك وإنستجرام وتيك توك ويوتيوب + رد تلقائي على التعليقات | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  بدل ما تفتح 4 تطبيقات كل يوم عشان تنزل نفس المحتوى وتتابع التعليقات، جمعهم في مركز النشر داخل MaxP.
  بتنشر وتجدول على فيسبوك وإنستجرام ستوديو وتيك توك ويوتيوب بابلش من شاشة واحدة بتقويم ومكتبة ميديا منظمة.
  وبعد النشر، شاشة التعليقات الموحدة بتشغّل الرد التلقائي على تعليقات البوست عشان محدش يستنى.
  اكتب كلمة «نشر» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `نشر`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تجرب النشر الموحد وتقويم المحتوى ومكتبة الميديا والرد التلقائي على التعليقات (ضمن منظومة الـ 144 تطبيق اللي فيها 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_024
  لو محتاج مساعدة في ربط صفحاتك أو قنواتك ابعتلنا هنا وهنوضحلك خطوة بخطوة.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #ادارة_السوشيال_ميديا #جدولة_المحتوى #النشر_الموحد #تسويق_رقمي #رد_تلقائي #تيك_توك #انستجرام #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. بطاقة مركزية داكنة `#0E1A19` بإطار `#1C2E2C` تحتوي على كبسولة `AST-03` بالرقم **`4`** بلون `#45C28E` تتفرع منها خطوط رفيعة `R→L` بلون `#3EC8B7` نحو `4` شارات منصات (FB · IG · TT · YT) مع أيقونة رد تعليق `#FF8A68`. عنوان علوي `IBM Plex Sans Arabic Bold`: **«نشر موحد»** وتحته بلون `#FF8A68`: **«ورد تلقائي»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S2_F1_024_unified-social-publishing.md` to build and render the complete MaxP feature video (`60.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero distortion/glitch effects, zero spin/bounce.
3. Timeline (`60.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card linking published content to incoming orders + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–29.0s`): Implement `F024_D_UnifiedPublishing_4Platforms` referencing `assets/raw-screens/raw_unified_social_publishing.mp4` (`00:00–00:11`) showing `/publishing` across Facebook, Instagram Studio, TikTok Publish, and YouTube Publish.
   - Segment E (`29.0–40.0s`): Implement `F024_E_CalendarAndMediaLibrary` referencing `raw_unified_social_publishing.mp4` (`00:11–00:22`) showing `/publishing/calendar` and `/publishing/library`.
   - Segment F (`40.0–50.0s`): Implement `F024_F_UnifiedComments_AutoReply` referencing `raw_unified_social_publishing.mp4` (`00:22–00:32`) showing `/unified-comments` auto-comment reply setup with blurred commenter PII.
   - Segment G (`50.0–57.0s`): Explicit Limit (`الحد الصريح`) Night card clarifying official channel authorization is required per platform and zero fixed engagement/reach promises, plus "حساب مجاني بدون بطاقة".
   - Segment H (`57.0–60.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"نشر"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Only approved number `4` (plus `AST-01` 12s) in copy. Zero prices, zero trial-day claims, zero refund/promise claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands. Blur all commenter names, handles, and phone numbers.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S2_F1_024_unified-social-publishing_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
