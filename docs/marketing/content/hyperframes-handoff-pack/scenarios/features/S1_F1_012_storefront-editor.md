# `S1_F1_012` — استوديو المتجر بدون مبرمج (سحب وإفلات + تعديل مباشر + معاينة موبايل ونشر)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S1_F1_012_storefront-editor` |
| **ملف الرندر النهائي** | `S1_F1_012_storefront-editor_v1.mp4` |
| **الشريحة المستهدفة (Segment)** | `S1` — أصحاب البراندات والمتاجر الإلكترونية (الدفعة الأولى الذهبية) |
| **المدة الكلية (Duration)** | `58.0s` (`3480` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`55.0–58.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_storefront_editor.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسار المعتمد (Verified Route)** | `/settings/storefront/editor` |
| **الكلمة المفتاحية (Keyword CTA)** | **`متجر`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_012` |
| **تحذير مصداقية حرج (CRITICAL TRUTH GUARD)** | **ممنوع نهائياً ادعاء توليد صور أو نصوص بالذكاء الاصطناعي داخل استوديو المتجر (مغلقة بـ `coming_soon` في `aiCapabilities.ts` — المتاح فقط «اقتراح أقسام جاهزة» و«قوالب نصوص جاهزة للعربي»). ممنوع ذكر عدد ثيمات محدد. التسجيل على نسخة متجر تجريبية (Demo Store) فقط!** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، نص `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط تقدم `R→L` بلون `#FF8A68`. **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + `single_click` واحد فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(ألم انتظار المبرمج — توصية أولى)* | **عدّل متجرك بنفسك**<br>**بدون سطر كود** | مستني المبرمج يغيّر بانر المتجر؟<br>اسحب القسم.<br>عدّل النص وانشر فوراً. | بطاقتان للـ Storefront تتحركان سحباً وإفلاتاً مع مؤشر `AST-04` وشريط `#FF8A68` يمتد `R→L`. |
| **Hook B** *(زاوية شكل الموبايل)* | **شكله على الموبايل**<br>**قدامك لحظة بلحظة** | عدّلت الصفحة وخايف تبوظ ع الموبايل؟<br>بدّل المعاينة بضغطة.<br>واتأكد قبل ما تنشر. | إطار ديسكتوب ينكمش بنعومة `R→L` إلى إطار موبايل نظيف بلون `#0E1A19` وإطار `#3EC8B7`. |
| **Hook C** *(زاوية العروض السريعة)* | **موسم جديد نزل؟**<br>**غيّر الواجهة بنفسك** | عايز تغيّر واجهة المتجر للعرض الجديد؟<br>رتّب الأقسام بإيدك.<br>وانشر في وقتها. | سهم سحب `R→L` مع لمعة زر «نشر» باللون الأخضر Mint (`#45C28E`). |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `58.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر لوجو قبل `AST-02` · صفر ادعاء AI داخل استوديو المتجر · صفر عدد ثيمات.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | مستني المبرمج يغيّر بانر المتجر؟<br>اسحب القسم.<br>عدّل النص وانشر فوراً. | **عدّل متجرك بنفسك**<br>**بدون سطر كود** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `LayoutTemplate` بلون `#3EC8B7` | دخول البطاقة `R→L` (`220ms`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | المتجر مش بس واجهة حلوة.<br>لازم يربط بالمخزن والطلبات.<br>شوف المنظومة الأول. | **واجهة مربوطة**<br>**بباقي التشغيل** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار أفقي `R→L` نحو `AST-01` | دخول موسيقى `100 BPM` هادئة (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` مع حركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (سحب وإفلات وترتيب الأقسام)** | `18.0` | `11.0s` | نفتح استوديو المتجر.<br>دي كل أقسام صفحتك قدامك.<br>عايز تطلع قسم العروض فوق؟<br>امسكه واسحبه لمكانه.<br>الترتيب بيتحدث فوراً. | **سحب وإفلات**<br>**لترتيب الأقسام** | `/settings/storefront/editor` (`raw_storefront_editor.mp4` جزء 1) · قائمة الأقسام + الـ Canvas الحي أثناء سحب Block وإفلاته في ترتيب جديد | زووم ناعم `1.00 → 1.12` على مقبض السحب · `AST-04` يمسك القسم ويسحبه لأعلى فيستقر بخط تحديد `#E2603F` يمتد `R→L` (`200ms`) · `single_click` @ `21.0s` + `soft_tick` @ `25.5s` |
| **E — عمق الميزة 2 (تعديل النص مباشرة على الـ Canvas)** | `29.0` | `10.0s` | عايز تغيّر عنوان العرض؟<br>اضغط على النص مباشرة.<br>اكتب كلامك بالعربي.<br>وبدون ما تفتح أي كود.<br>ولا تستنى مبرمج. | **تعديل مباشر**<br>**على الصفحة** | `/settings/storefront/editor` (`raw_storefront_editor.mp4` جزء 2) · نقرة مباشرة على عنوان الـ Hero داخل الـ Canvas + كتابة عنوان عربي جديد (أو اختيار من قوالب النصوص العربية الجاهزة) | تركيز ماكرو `1.08 → 1.18` على العنوان داخل الـ Canvas · مؤشر `AST-04` ينقر العنوان فيظهر إطار `#013735` رفيع · الكتابة العربية تظهر بانسيابية `RTL` · `single_click` @ `31.0s` |
| **F — عمق الميزة 3 (معاينة ديسكتوب وموبايل + نشر)** | `39.0` | `9.0s` | قبل ما تنشر، راجع الموبايل.<br>بضغطة بتقلب المعاينة.<br>تطمن إن كل حاجة مظبوطة.<br>تضغط نشر، والمتجر اتحدث. | **معاينة موبايل**<br>**ونشر فوري** | `/settings/storefront/editor` (`raw_storefront_editor.mp4` جزء 3) · شريط التبديل `Desktop / Mobile` ← عرض الموبايل `RTL` ← الضغط على زر «نشر» وظهور إشعار النجاح على متجر الديمو | `AST-04` يضغط أيقونة الموبايل فينكمش إطار العرض بنعومة (`240ms`) · نقرة ثانية على زر «نشر» ← شريط `#0F8A5F` يمتلئ `R→L` مع علامة صح نظيفة · `single_click` @ `41.0s` + `soft_tick` @ `46.0s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `48.0` | `7.0s` | **الحد الصريح بوضوح.**<br>الاستوديو فيه أقسام وقوالب عربي جاهزة.<br>مفيهوش توليد صور بالذكاء الاصطناعي.<br>تشتغل بإيدك وتنشر فوراً.<br>افتح حساب مجاني بدون بطاقة. | **أقسام وقوالب جاهزة**<br>**بدون مبالغة**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` مع أيقونة `CheckCircle2` (`#45C28E`) و`Info` (`#FF8A68`) — بدون ذكر أي عدد ثيمات أو ميزات معطلة | قطع نظيف (`Clean Cut`) · ظهور السطور متتابعة `R→L` (`180ms`) · `soft_tick` @ `51.5s` |
| **H — `AST-02` كارت النهاية** | `55.0` | `3.0s` | اكتب كلمة متجر.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «متجر»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`متجر`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `55.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_storefront_editor.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Truth Guard) |
|---|---|---|---|---|
| **1** | `/settings/storefront/editor` | فتح محرر المتجر على **نسخة متجر تجريبية (Demo Store)** ببيانات وصور منتجات وهمية نظيفة. استعراض قائمة الأقسام (Blocks)، الإمساك ببلوك وسحبه لإعادة ترتيبه وإفلاته مع رؤية التحديث المباشر في الـ Canvas. | `10–12ث` | **شرط أمان حرج:** العمل على متجر ديمو مستقل فقط — **ممنوع التصوير على متجر إنتاج حي (مثل swan أو أي متجر تاجر حقيقي)**. |
| **2** | `/settings/storefront/editor` | الضغط مباشرة داخل نص عنوان في الـ Canvas (Inline Text Edit) وتعديله لعنوان عرض عربي جديد بشكل مباشر وسلس. يمكن اختيارياً لمح «قوالب نصوص جاهزة للعربي» أو «اقتراح أقسام جاهزة» فقط. | `8–10ث` | **حارس المصداقية (من `aiCapabilities.ts`):** **ممنوع تماماً** فتح أو تصوير أو ذكر «توليد صور»، «تصميم تلقائي للصفحة»، أو «إعادة صياغة المحتوى» لأنها تحمل حالة `coming_soon`. **ممنوع ذكر عدد ثيمات محدد.** |
| **3** | `/settings/storefront/editor` | الضغط على زر تبديل المعاينة من **ديسكتوب** إلى **موبايل** والتمرير الهادئ للتأكد من تناسق العرض `RTL`، ثم الضغط على زر **نشر (Publish)** وظهور توست الحفظ/النشر الأخضر على متجر الديمو. | `7–8ث` | التأكد من عدم ظهور دومين شخصي أو رقم هاتف حقيقي في الفوتر أو شريط العنوان (طمس أي دومين تجريبي غير `maxp.online` أو استبداله باسم متجر ديمو نظيف). |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F012_D_Storefront_DragDropBlocks
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_storefront_editor.mp4 [00:00.0 - 00:11.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon) inside Night Canvas (#081110) frame with 1px #1C2E2C border. Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Every drop indicator, highlight underline, and transition moves strictly Right-to-Left (R->L).
CAMERA: Smooth zoom 1.00 -> 1.12 (ease-maxp) toward the section handle inside /settings/storefront/editor; subtle upward follow tracking the dragged block; settle back to 1.04 on drop.
SUBJECT: Live Storefront Studio canvas showing Arabic homepage blocks being reordered via drag-and-drop.
MOTION:
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) hovers 6f on drag handle, depresses (scale 0.84), drags block smoothly upward.
  - 2px #E2603F insertion guide line draws strictly R->L at the drop target over 10f.
  - Block snaps cleanly into place with subtle 1px #013735 confirmation outline (zero cartoon bounce).
CAPTION_OVERLAY (AST-06 inside safe zones): "سحب وإفلات" / "لترتيب الأقسام" (highlight "سحب وإفلات" in #FF8A68).
CONSTRAINTS: Demo store only; zero AI generation buttons shown; no theme count badge; no faces/hands; zero logo.
```

```text
SHOT: F012_E_Storefront_InlineEdit
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="29.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_storefront_editor.mp4 [00:11.0 - 00:21.0]
PALETTE: Day UI (#FFFFFF / #013735 / #E2603F) + Night caption pill (#081110 @ 0.88 opacity).
RTL_RULE: Arabic inline typing flows naturally R->L with zero letter-spacing distortion.
CAMERA: Macro punch zoom 1.04 -> 1.18 (220ms ease-maxp) centered on editable Arabic hero headline directly on the storefront canvas.
SUBJECT: Direct inline Arabic text editing on the visual storefront canvas without code or modal switching.
MOTION:
  - AST-04 cursor clicks headline -> crisp 1px #013735 focus outline traces R->L around editable text box (12f).
  - Edited Arabic headline appears crisply; subtle Lucide Pencil badge in #3EC8B7 appears in top-right corner of the frame.
CAPTION_OVERLAY (AST-06): "تعديل مباشر" / "على الصفحة" (highlight "تعديل مباشر" in #3EC8B7).
CONSTRAINTS: Never show AI rewrite/image generation UI; no OS cursor; no glitch effects.
```

```text
SHOT: F012_F_Storefront_MobilePreviewPublish
FORMAT: 1080x1920 @ 60fps
DURATION: 9.0s (data-start="39.0" data-duration="9.0")
REFERENCE: assets/raw-screens/raw_storefront_editor.mp4 [00:21.0 - 00:30.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #0F8A5F Mint) + Night Canvas framing (#081110).
RTL_RULE: Publish progress bar and success toast enter strictly R->L.
CAMERA: Pull back to 1.00 to show top viewport toolbar -> click Mobile toggle -> smooth viewport morph to mobile canvas -> micro punch 1.06 on Publish button.
SUBJECT: Desktop-to-mobile responsive preview switcher inside /settings/storefront/editor followed by one-click Publish on demo store.
MOTION:
  - AST-04 clicks Mobile icon (Lucide Smartphone) -> viewport frame contracts smoothly (240ms ease-maxp).
  - AST-04 clicks "نشر" -> button fills #0F8A5F in 8f; crisp #0F8A5F status bar sweeps R->L with Lucide Check icon.
CAPTION_OVERLAY (AST-06): "معاينة موبايل" / "ونشر فوري" (highlight "ونشر فوري" in #45C28E).
CONSTRAINTS: No exact theme count; no AI claims; no OS cursor; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `عدّل واجهة متجرك الإلكتروني بنفسك بدون مبرمج (سحب وإفلات + معاينة موبايل) | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  مش لازم تستنى مبرمج كل مرة تغيّر فيها عرض أو ترتيب أقسام متجرك الإلكتروني.
  مع استوديو المتجر في MaxP تسحب الأقسام وتعدّل النصوص العربية مباشرة على الصفحة.
  تراجع شكل المتجر على الديسكتوب والموبايل قبل النشر، وتنشر التحديث بضغطة واحدة.
  اكتب كلمة «متجر» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `متجر`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تبني وتعدّل متجرك باستوديو السحب والإفلات والمربوط مباشرة بالطلبات والشحن (من ضمن 144 تطبيق منهم 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_012
  لو محتاج مساعدة في تجهيز أول صفحة لمتجرك ابعتلنا هنا وهنكون معاك.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #متجر_إلكتروني #تصميم_متجر #بدون_كود #التجارة_الإلكترونية #براندات_مصرية #بناء_متجر #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه أو أيادي Stock. في المنتصف إطاران متجاوران لمتجر عربي نظيف: إطار ديسكتوب في اليمين وإطار موبايل أصغر في اليسار يربطهما سهم رفيع `R→L` بلون `#FF8A68`، مع مؤشر دائري Persimmon (`AST-04`) يسحب بلوك عرض. نص عربي ضخم `IBM Plex Sans Arabic Bold` في الأعلى: **«عدّل متجرك»** والسطر الثاني بلون `#3EC8B7`: **«بدون مبرمج»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S1_F1_012_storefront-editor.md` to build and render the complete MaxP feature video (`58.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero glitch effects, zero spin/bounce.
3. Timeline (`58.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card connecting storefront to operations + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–29.0s`): Implement `F012_D_Storefront_DragDropBlocks` referencing `assets/raw-screens/raw_storefront_editor.mp4` (`00:00–00:11`) with `AST-04` cursor and strict `R->L` drop guide line.
   - Segment E (`29.0–39.0s`): Implement `F012_E_Storefront_InlineEdit` referencing `raw_storefront_editor.mp4` (`00:11–00:21`) showing direct inline Arabic headline editing on canvas.
   - Segment F (`39.0–48.0s`): Implement `F012_F_Storefront_MobilePreviewPublish` referencing `raw_storefront_editor.mp4` (`00:21–00:30`) showing Desktop/Mobile preview switch and Publish confirmation on demo store.
   - Segment G (`48.0–55.0s`): Explicit Limit (`الحد الصريح`) Night card clarifying ready Arabic sections/templates only — NO AI image/copy generation inside Storefront Studio, NO exact theme count, plus "حساب مجاني بدون بطاقة".
   - Segment H (`55.0–58.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"متجر"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: CRITICAL — NEVER claim AI image generation, auto-layout, or content rewrite inside Storefront Studio (disabled in `aiCapabilities.ts`). NEVER claim an exact theme count. Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S1_F1_012_storefront-editor_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
