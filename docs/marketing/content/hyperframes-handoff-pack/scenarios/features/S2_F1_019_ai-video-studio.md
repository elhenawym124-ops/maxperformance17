# `S2_F1_019` — استوديو الفيديو بالذكاء الاصطناعي بشخصيات ثابتة (`AI Video Studio`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (`File Code`)** | `S2_F1_019_ai-video-studio` |
| **ملف الرندر النهائي** | `S2_F1_019_ai-video-studio_v1.mp4` |
| **الموسم (`Season`)** | `Season 2` |
| **الشريحة المستهدفة (`Segment`)** | `S2` — البراندات وصنّاع المحتوى الإعلاني وفرق الميديا باينج |
| **المدة الكلية (`Duration`)** | `60.0s` (`3600 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s` ثابت `12.0s`) · `AST-02` (`57.0–60.0s` ثابت `3.0s`) · `AST-03..AST-07` |
| **مسار الواجهة الموثّق (`Verified Route`)** | `/advertising/video-studio` (`VideoStudioPage` — `4` تبويبات: `مشهد مفرد` · `قصة` · `شخصيات` · `المكتبة` + درج `المفتاح والرصيد` لـ BYOK أو رصيد محفظة الشركة) |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_ai_video_studio.mp4` *(تحذير كريدت حقيقي — راجع قسم 4!)* + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الأرقام المعتمدة المستخدمة** | `4` (`4` تبويبات: `مشهد مفرد` · `قصة` · `شخصيات` · `المكتبة`) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM فقط) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`فيديو`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_019_ai-video-studio` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`3 HookCard Variants` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` (`Clapperboard` / `Film`) · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية مخترعة** · حركة `RTL (R→L)` حصراً.

| النسخة | الزاوية | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|---|
| **Hook A** *(الأساسي — `4` تبويبات إنتاج كاملة)* | استوديو فيديو كامل داخل لوحة متجرك | «محتاج فيديو إعلاني لمنتجك؟<br>في MaxP استوديو فيديو كامل.<br>`4` تبويبات من المشهد للمكتبة.» | `استوديو الفيديو AI` / **`4`** `تبويبات كاملة` *(رقم `4` في `.maxp-number-pill`)* | 4 شارات تبويب (`مشهد مفرد` ← `قصة` ← `شخصيات` ← `المكتبة`) تنزلق `R→L` بحد `#3EC8B7` · **صفر موسيقى** · `soft_tick @ 0.5s` |
| **Hook B** *(زاوية ثبات الشخصية `شخصيات`)* | حل مشكلة تغيّر شكل الشخصية بين المشاهد | «الشخصية بتتغير معاك في كل لقطة؟<br>تبويب `شخصيات` بيثبّتها طول القصة.» | `شخصية ثابتة` / `في كل المشاهد` *(تمييز «ثابتة» بـ `#FF8A68`)* | بطاقة مرجع شخصية `1px #E2603F` تتصل بخط `R→L` مع 3 إطارات مشاهد متسقة · `single_click @ 1.3s` |
| **Hook C** *(زاوية المرونة: مفتاحك BYOK أو محفظة الشركة)* | تشغيل مرن بدون اشتراكات مبعثرة | «شغّل بمفتاحك BYOK.<br>أو برصيد محفظة شركتك.<br>واحتفظ بكل فيديوهاتك في `المكتبة`.» | `مفتاحك BYOK` / `أو رصيد المحفظة` | بطاقتان (`مفتاحك` `#3EC8B7` / `محفظة الشركة` `#FF8A68`) تندمجان `R→L` في شريط تشغيل واحد · `soft_tick @ 1.2s` |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8-Segment Scene Sheet` · `A`–`H` · الإجمالي `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر أسعار · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الواجهة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0` | «محتاج فيديو إعلاني لمنتجك؟<br>في MaxP استوديو فيديو كامل.<br>`4` تبويبات من المشهد للمكتبة.» *(أو Hook B/C)* | `استوديو الفيديو AI` / **`4`** `تبويبات كاملة` | `HookCard` (`#081110` + `AST-03` للرقم `4` + أيقونة Lucide `Clapperboard` `#3EC8B7`) | انزلاق شارات الـ 4 تبويبات `R→L` في `18f` (`ease-maxp`) · **صفر موسيقى** · **صفر لوجو** · `soft_tick @ 0.5s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «الفيديو الإعلاني جزء من رحلة البيع.<br>شوف رحلة الأوردر الكاملة في MaxP.» | `الإعلان والأوردر` / `في نظام واحد` | بطاقة جسر `#0E1A19` بحد `#1C2E2C` + خط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0` | «رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) + مؤثرات `AST-01` الأصلية |
| **D — الشريط الموحد وتبويب `مشهد مفرد` و`قصة`** | `18.0` | `11.0` | «في `/advertising/video-studio` قدامك `4` تبويبات.<br>تبدأ من `مشهد مفرد` للقطة إعلانية سريعة.<br>أو تبويب `قصة` لبناء مشاهد مترابطة.<br>كل ده على سطح عمل واحد.» | `مشهد مفرد` / `أو قصة كاملة` | `/advertising/video-studio` (`VideoStudioPage` + `SingleSceneTab` + `StoryComposerTab` · `raw_ai_video_studio.mp4` جزء 1) | `Zoom` `1.00→1.16` على شريط التبويبات الـ 4 · `AST-04` ينقر `مشهد مفرد` ثم ينتقل `R→L` إلى `قصة` · خط `2px #E2603F` يتبع التبويب النشط `R→L` · `single_click @ 22.0s`, `soft_tick @ 26.5s` |
| **E — ثبات الشخصية (`شخصيات`) و`المكتبة`** | `29.0` | `11.0` | «وفي تبويب `شخصيات` تجهّز ورقة الشخصية.<br>عشان شكل الشخصية يفضل ثابت في قصتك.<br>وكل توليد بيتحفظ تلقائياً في `المكتبة`.<br>جاهز للمعاينة والتحميل وقت ما تحتاج.» | `تبويب شخصيات` / `وحفظ في المكتبة` | `/advertising/video-studio` (`CharactersTab` [Character Sheet] + `LibraryTab` · `raw_ai_video_studio.mp4` جزء 2) | `RTL Whip` (`200ms`) + فلاش أبيض `2f` (`0.08`) · `AST-04` ينقر `شخصيات` لإظهار بطاقة ثبات الشخصية ثم `المكتبة` · خط `2px #3EC8B7` يمسح `R→L` على بطاقات المكتبة · `swoosh_200ms @ 29.0s`, `single_click @ 35.8s` |
| **F — `المفتاح والرصيد` (BYOK أو محفظة الشركة)** | `40.0` | `10.0` | «ومن زر `المفتاح والرصيد` فوق.<br>تختار تشتغل بمفتاحك الخاص BYOK.<br>أو تخصم مباشرة من رصيد محفظة شركتك.<br>بتحكم كامل في الموديلات والاستهلاك.» | `مفتاحك BYOK` / `أو محفظة الشركة` | `/advertising/video-studio` — زر `المفتاح والرصيد` + درج `StudioSettingsDrawer` (شارة `مفتاحك` + عداد محفظة الشركة · `raw_ai_video_studio.mp4` جزء 3) | `Zoom` `1.00→1.14` على الشريط العلوي ودرج `المفتاح والرصيد` · `AST-04` ينقر الزر فينزلق الدرج بحركة `RTL Slide` (`200ms`) · ومضة `#0F8A5F` على شارة `مفتاحك` · `single_click @ 43.2s`, `clean_coin @ 47.0s` |
| **G — الحد الصريح + الـ CTA** | `50.0` | `7.0` | «**الحد الصريح:** توليد الفيديو بيستهلك رصيد محفظة حقيقي أو مفتاحك BYOK.<br>وده في استوديو الفيديو مش استوديو المتجر.<br>ابدأ **حساب مجاني بدون بطاقة**.<br>واكتب **`فيديو`** في تعليق.» | `الحد الصريح` / `شرط: رصيد أو BYOK` *(ثم)* `اكتب كلمة:` **`فيديو`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» بحد أيمن `#E2603F` + شارة **`فيديو`** (`#FF8A68`) | شريط `2px #3EC8B7` يرسم `R→L` · `2f 8% white flash` قبل `AST-02` · `soft_tick @ 50.6s`, `swoosh_200ms @ 56.8s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0` | «اكتب **`فيديو`** والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`فيديو`** + `maxp.online` | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`#013735` · `maxp-logo-petrol-dark.svg` · `maxp.online` بـ `#3EC8B7`) | ظهور اللوجو (`0.0–0.2s`) ← CTA وتمييز **`فيديو`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 57.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_ai_video_studio.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي · بيانات ديمو وهمية).
- **تحذير كريدت ومحفظة حرج قبل التصوير (`CRITICAL REAL AI-VIDEO CREDIT & WALLET WARNING`):**
  - مسار `/advertising/video-studio` يخصم **رصيداً حقيقياً من محفظة الشركة تلقائياً لكل توليد** أو يستهلك من **مفتاحك الخاص BYOK** (مع مراعاة وجود وضع `محاكاة` إن كان مفعّلاً في بيئة التطوير).
  - **قاعدة حازمة لتفادي حرق الرصيد:** راجع البرومبت والموديل والشخصية بدقة **قبل** الضغط على توليد، وصوّر تشغيل التوليد **مرة واحدة فقط** (أو استعرض مخرجات مولّدة مسبقاً داخل تبويب `المكتبة` `LibraryTab`) بدون إعادة توليد متكررة أثناء بروفة التصوير!
- **ضوابط الخصوصية (`PII Blur` الإلزامي):**
  - **طمس إلزامي (`12px Gaussian Blur`)** لأي مفتاح API يظهر داخل درج `المفتاح والرصيد` (`StudioSettingsDrawer`)، وكذلك طمس رصيد محفظة الشركة الحقيقي في الشريط العلوي إذا كان حساباً فعلياً (أو إظهار رصيد تجريبي بدون ذكر أي أسعار اشتراك في الصوت أو النص).

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/advertising/video-studio` *(تبويبا `مشهد مفرد` و`قصة`)* | إظهار الشريط العلوي بعنوان `استوديو الفيديو` والتبويبات الـ `4` (`مشهد مفرد` · `قصة` · `شخصيات` · `المكتبة`)، استعراض إعداد مشهد داخل `مشهد مفرد` ثم الانتقال إلى `قصة` (`StoryComposerTab`). | `11s` |
| **2** | `/advertising/video-studio` *(تبويبا `شخصيات` و`المكتبة`)* | فتح `شخصيات` (`CharactersTab`) لإظهار ورقة ثبات الشخصية (Character Sheet)، ثم الانتقال إلى `المكتبة` (`LibraryTab`) لعرض ومعاينة فيديو مولّد مسبقاً *(بدون حرق كريدت توليد جديد)*. | `11s` |
| **3** | `/advertising/video-studio` *(درج `المفتاح والرصيد`)* | الضغط على زر `المفتاح والرصيد` في الشريط العلوي لفتح `StudioSettingsDrawer` وإظهار خياري BYOK (`مفتاحك`) ورصيد محفظة الشركة وقائمة الموديلات *(مع طمس أي مفتاح حقيقي)*. | `9s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F019_D_VideoStudio_4Tabs_SceneStory_RTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 and 16:9 responsive presets)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_ai_video_studio.mp4 [00:00.0 - 00:11.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI (#F4F6F5 / #FFFFFF / #013735 Deep Petrol / #3EC8B7 / #E2603F Persimmon) inside #081110 Night framing
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.16 along the 4-tab bar ("مشهد مفرد", "قصة", "شخصيات", "المكتبة"), panning R->L from SingleSceneTab to StoryComposerTab
SUBJECT: Unified /advertising/video-studio single-surface workspace switching between single scene and multi-scene story composer
MOTION:
  - AST-04 24px #E2603F ring clicks "مشهد مفرد", then glides R->L to click "قصة".
  - 2px #E2603F active tab underline tracks strictly R->L in 10f (ease-maxp).
CAPTION_OVERLAY (AST-06 inside safe zones): "مشهد مفرد" / "أو قصة كاملة"
CONSTRAINTS: Never confuse with Storefront Studio; zero OS cursor; zero faces; zero legacy purple/gold hues; zero glitch effects.
```

```text
SHOT: F019_E_CharacterSheet_And_Library_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_ai_video_studio.mp4 [00:11.0 - 00:22.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #FFFFFF + #013735 Deep Petrol + #3EC8B7 Night Petrol + #0F8A5F Mint
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp RTL whip slide (200ms) + 2f 8% white flash into CharactersTab character-sheet grid, then smooth R->L slide into LibraryTab saved videos
SUBJECT: Character consistency sheet ("شخصيات") paired with saved generated renders inside ("المكتبة")
MOTION:
  - Clean 1px #3EC8B7 focus frame highlights the character sheet card, sweeping R->L to the Library preview grid.
  - AST-04 clicks a saved Library clip to preview playback cleanly.
CAPTION_OVERLAY (AST-06): "تبويب شخصيات" / "وحفظ في المكتبة"
CONSTRAINTS: Zero invented engagement percentages; zero OS arrow cursor; zero logo; strict Arabic typography.
```

```text
SHOT: F019_F_BYOK_And_WalletDrawer_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_ai_video_studio.mp4 [00:22.0 - 00:31.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #F4F6F5 + #013735 Deep Petrol + #0F8A5F Signal Mint (BYOK badge) + #E2603F Warm Persimmon
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight zoom 1.02 -> 1.14 onto the top header wallet pill and "المفتاح والرصيد" button, opening StudioSettingsDrawer
SUBJECT: Dual billing flexibility in /advertising/video-studio: Bring Your Own Key (BYOK) or Company Wallet credits
MOTION:
  - AST-04 clicks "المفتاح والرصيد" -> drawer glides open via 200ms RTL slide; 2px #0F8A5F hairline underlines the "مفتاحك" badge R->L.
CAPTION_OVERLAY (AST-06): "مفتاحك BYOK" / "أو محفظة الشركة"
CONSTRAINTS: Mandatory 12px Gaussian blur over any real API key or real live balance figures; zero subscription price claims; zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `استوديو الفيديو بالذكاء الاصطناعي في MaxP: مشهد مفرد، قصة، ثبات الشخصيات، والمكتبة`

- **كابشن النشر (4 أسطر جاهزة):**
  ```text
  عايز تنتج فيديوهات إعلانية لمنتجاتك بشخصية ثابتة من غير ما تتنقل بين 10 منصات؟
  في /advertising/video-studio داخل MaxP عندك 4 تبويبات في سطح عمل واحد: مشهد مفرد، قصة، شخصيات لثبات الشكل، والمكتبة لحفظ شغلك.
  وتقدر تشغّله بمفتاحك الخاص BYOK أو برصيد محفظة شركتك (التوليد بيستهلك رصيد حقيقي أو مفتاحك، وهو مستقل عن استوديو المتجر).
  اكتب كلمة «فيديو» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `فيديو`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تستكشف استوديو الفيديو بالذكاء الاصطناعي (/advertising/video-studio) وتبويبات مشهد مفرد وقصة وشخصيات والمكتبة (ضمن 144 تطبيق منهم 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_019_ai-video-studio
  قولي نوع الفيديو الإعلاني اللي عايز تنتجه وهنقترحلك تبدأ من «مشهد مفرد» ولا «قصة».
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #استوديو_الفيديو #فيديو_بالذكاء_الاصطناعي #إعلانات_فيديو #صناعة_المحتوى #التجارة_الإلكترونية #مصر`

- **فكرة الصورة المصغرة (`Thumbnail Concept`):**
  خلفية `Night Canvas` (`#081110`) بدون وجوه حقيقية. شريط تبويبات نظيف بحد `1px #3EC8B7` يُظهر الكلمات الـ `4`: `مشهد مفرد` · `قصة` · `شخصيات` · `المكتبة` فوق إطار فيديو `9:16` بخط مسح `R→L` بلون `#E2603F`. عنوان عريض (`IBM Plex Sans Arabic Bold`): **`استوديو الفيديو AI`** بالأبيض + **`بشخصيات ثابتة`** بلون `#FF8A68`.

---

## 7. أمر التنفيذ الجاهز للنسخ (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Build and render MaxP Season 2 feature video `S2_F1_019_ai-video-studio` (`60.0s` / `3600 frames @ 60fps`) strictly from `scenarios/features/S2_F1_019_ai-video-studio.md`, importing `assets/tokens.css` and shared assets `AST-01` through `AST-07`.

Mandatory Execution Spec:
1. Composition & Direction: `<html lang="ar" dir="rtl">`. Fonts: `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs. Every tab indicator, progress hairline, drawer, and slide MUST animate strictly Right-to-Left (`R->L`).
2. Palette Lock (Petrol & Persimmon ONLY): `#081110`, `#0E1A19`, `#1C2E2C`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero banned legacy purple/gold colors, zero glitch effects, zero spin/bounce, zero OS cursor, zero human faces.
3. Exact 8-Segment Timeline (`60.0s`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): Render 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). Strictly ZERO music and ZERO logo.
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card into full lifecycle + enter `-18dB` music at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01_TourMontage_12s`** verbatim (`6` stations x `2.0s`, zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="11.0"`): Implement `F019_D_VideoStudio_4Tabs_SceneStory_RTL` using `assets/raw-screens/raw_ai_video_studio.mp4` (`00:00–00:11`) showing `/advertising/video-studio` 4 tabs (`مشهد مفرد`, `قصة`, `شخصيات`, `المكتبة`).
   - Segment E (`data-start="29.0" data-duration="11.0"`): Implement `F019_E_CharacterSheet_And_Library_RTL` (`00:11–00:22`) showing `شخصيات` character-sheet consistency and `المكتبة` library renders.
   - Segment F (`data-start="40.0" data-duration="10.0"`): Implement `F019_F_BYOK_And_WalletDrawer_RTL` (`00:22–00:31`) showing `المفتاح والرصيد` (`StudioSettingsDrawer`) with BYOK and Company Wallet options.
   - Segment G (`data-start="50.0" data-duration="7.0"`): Explicit Limit (`الحد الصريح`) Night Surface card (`#0E1A19`) clarifying video generation consumes real wallet credits or BYOK key and lives exclusively in Video Studio (not Storefront Studio), plus "حساب مجاني بدون بطاقة" and keyword pill `فيديو` (`#FF8A68`).
   - Segment H (`data-start="57.0" data-duration="3.0"`): Embed shared **`AST-02_EndCard_3s`** (`#013735` bg, `assets/logos/maxp-logo-petrol-dark.svg`, CTA keyword `فيديو` in `#FF8A68`, URL `maxp.online` in `#3EC8B7`).
4. Truth & Privacy Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration URL strictly `/auth/register`. Strictly blur any real API keys or live company wallet balances. Keep all `AST-06` captions inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`). Render labeled RTL placeholders if raw clip is absent.
5. QA & Render: Run `npx hyperframes check` and confirm zero errors and exact `60.0s` duration, then export `out/S2_F1_019_ai-video-studio_v1.mp4` (`9:16` + Hook B/C variants), `out/S2_F1_019_ai-video-studio_1x1_v1.mp4`, and `out/S2_F1_019_ai-video-studio_16x9_v1.mp4`.
```
