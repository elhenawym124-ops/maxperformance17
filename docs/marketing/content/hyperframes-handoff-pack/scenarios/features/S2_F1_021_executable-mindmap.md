# `S2_F1_021` — الخريطة الذهنية التنفيذية ومسار التشغيل الحي (`Executable Mindmap`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (`File Code`)** | `S2_F1_021_executable-mindmap` |
| **ملف الرندر النهائي** | `S2_F1_021_executable-mindmap_v1.mp4` |
| **الموسم (`Season`)** | `Season 2` |
| **الشريحة المستهدفة (`Segment`)** | `S2` — أصحاب الشركات، مديرو التشغيل (COO/Ops)، وفرق بناء المتاجر وتدريب الموظفين |
| **المدة الكلية (`Duration`)** | `58.0s` (`3480 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s` ثابت `12.0s`) · `AST-02` (`55.0–58.0s` ثابت `3.0s`) · `AST-03..AST-07` |
| **مسارات الواجهة والمكونات الموثّقة (`Verified Routes`)** | `/mindmap` (`MindMapPage`: `MindMapCanvasView` + `MindMapTimelineView` + `3` أوضاع تشغيل: `plan` التخطيط · `train` التدريب · `exec` التنفيذ + ربط مباشر بمسارات المنصة الحية ووكيل `product-creator-agent`) |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_executable_mindmap.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الأرقام المعتمدة المستخدمة** | `3` (`3` أوضاع تشغيل: `plan` / `train` / `exec`) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM فقط) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`خريطة`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_021_executable-mindmap` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`3 HookCard Variants` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونة `Lucide SVG` (`GitBranch` / `Play` / `Map`) · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية مخترعة** · حركة `RTL (R→L)` حصراً.

| النسخة | الزاوية | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|---|
| **Hook A** *(الأساسي — خريطة بتتنفذ مش رسمة ثابتة)* | الفرق بين خريطة PDF وخريطة تنفيذية حية | «خريطة شغلك مرمية في PDF؟<br>في MaxP خريطتك الذهنية بتتنفذ.<br>وبتربط كل خطوة بشاشتها الحقيقية.» | `خريطة ذهنية` / `بتتنفذ فعلياً` *(تمييز «بتتنفذ» بـ `#FF8A68`)* | عقدة متصلة بـ 3 عقد عبر خطوط `2px #3EC8B7` تضيء تباعاً `R→L` · **صفر موسيقى** · `soft_tick @ 0.5s` |
| **Hook B** *(زاوية الأوضاع الـ `3`: تخطيط · تدريب · تنفيذ)* | خريطة واحدة بـ `3` أوضاع للفريق | «تخطيط، تدريب، وتنفيذ.<br>`3` أوضاع جوه خريطة واحدة.<br>عشان فريقك يمشي على نفس المسار.» | **`3`** `أوضاع تشغيل` / `تخطيط، تدريب، تنفيذ` *(رقم `3` في `.maxp-number-pill`)* | 3 شارات أوضاع (`plan` ← `train` ← `exec`) تتبدل بحركة `RTL Slide (R→L)` · `single_click @ 1.3s` |
| **Hook C** *(زاوية وكيل إنشاء المنتجات داخل المسار)* | ربط الخريطة بالمسارات الحية ووكيل المنتجات | «بتدرب موظف جديد على المنصة؟<br>الخريطة بتفتحله الشاشة الصح.<br>ووكيل المنتجات يساعده ينفذ.» | `تدريب وتنفيذ` / `من نفس الخريطة` | سهم `2px #E2603F` يمتد `R→L` من عقدة في `/mindmap` إلى بطاقة شاشة حية · `single_click @ 1.4s` |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8-Segment Scene Sheet` · `A`–`H` · الإجمالي `58.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الواجهة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0` | «خريطة شغلك مرمية في PDF؟<br>في MaxP خريطتك الذهنية بتتنفذ.<br>وبتربط كل خطوة بشاشتها الحقيقية.» *(أو Hook B/C)* | `خريطة ذهنية` / `بتتنفذ فعلياً` | `HookCard` (`#081110` + أيقونة Lucide `GitBranch` `#3EC8B7` + 3 عقد RTL) | خطوط ربط `2px #3EC8B7` تتتبع `R→L` في `18f` (`ease-maxp`) · **صفر موسيقى** · **صفر لوجو** · `soft_tick @ 0.5s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «الخريطة بتربط كل محطات تشغيلك.<br>شوف رحلة الأوردر الكاملة في MaxP.» | `مسار التشغيل كله` / `في خريطة واحدة` | بطاقة جسر `#0E1A19` بحد `#1C2E2C` + خط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0` | «رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) + مؤثرات `AST-01` الأصلية |
| **D — كانفاس `RTL` وخط الزمن (`Canvas` & `Timeline`)** | `18.0` | `10.0` | «في `/mindmap` قدامك كانفاس عربي `RTL` كامل.<br>تبني عليه مراحل متجرك عقدة ورا عقدة.<br>وتقدر تقلبه بخط زمني `Timeline` بضغطة.<br>عشان الصورة تفضل واضحة لفريقك.» | `كانفاس RTL` / `وعرض Timeline` | `/mindmap` (`MindMapCanvasView` + `MindMapTimelineView` + `MindMapHeader` · `raw_executable_mindmap.mp4` جزء 1) | `Zoom` `1.00→1.14` على العقد المتصلة في الكانفاس · `AST-04` يبدّل من `Canvas` إلى `Timeline` بحركة `RTL Slide (200ms)` · `single_click @ 22.5s`, `soft_tick @ 26.0s` |
| **E — الأوضاع الـ `3`: `plan` · `train` · `exec`** | `28.0` | `10.0` | «وعندك `3` أوضاع في نفس الخريطة.<br>وضع `plan` للتخطيط وترتيب الخطوات.<br>وضع `train` لتدريب الفريق خطوة بخطوة.<br>ووضع `exec` للتشغيل الفعلي.» | **`3`** `أوضاع تشغيل` / `تخطيط، تدريب، تنفيذ` | `/mindmap` (`MindMapHeader` mode switcher: `plan` / `train` / `exec` · `raw_executable_mindmap.mp4` جزء 2) | `RTL Whip` (`200ms`) + فلاش أبيض `2f` (`0.08`) · كبسولة `AST-03` (`3`) تصعد بـ `tabular-nums` · `AST-04` يمر `R→L` على `plan` ← `train` ← `exec` · `swoosh_200ms @ 28.0s`, `single_click @ 33.8s` |
| **F — فتح المسار الحي + وكيل `product-creator-agent`** | `38.0` | `10.0` | «كل عقدة مربوطة بمسار حقيقي جوه MaxP.<br>تضغط على العقدة، تفتح شاشتها فوراً.<br>ومع وكيل `product-creator-agent`.<br>تجهّز مسودة منتجاتك وتكمل تنفيذك أسرع.» | `ربط بالمسار الحي` / `+ وكيل المنتجات` | `/mindmap` (`raw_executable_mindmap.mp4` جزء 3) — النقر على عقدة مرتبطة بمسار حي في المنصة + استدعاء `product-creator-agent` | `Zoom` `1.00→1.16` على بطاقة العقدة وزر الانتقال للمسار الحي · `AST-04` ينقر العقدة ← خط `2px #0F8A5F` يسحب `R→L` ويفتح الشاشة المربوطة · `single_click @ 42.0s`, `clean_coin @ 46.2s` |
| **G — الحد الصريح + الـ CTA** | `48.0` | `7.0` | «**الحد الصريح:** الخريطة بتعتمد على المسارات والصلاحيات المفعلة في حسابك.<br>ومهام وكيل المنتجات بتحتاج مراجعة بيانات المنتج قبل النشر.<br>ابدأ **حساب مجاني بدون بطاقة**.<br>واكتب **`خريطة`** في تعليق.» | `الحد الصريح` / `راجع قبل النشر` *(ثم)* `اكتب كلمة:` **`خريطة`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» بحد أيمن `#E2603F` + شارة **`خريطة`** (`#FF8A68`) | شريط `2px #3EC8B7` يرسم `R→L` · `2f 8% white flash` قبل `AST-02` · `soft_tick @ 48.6s`, `swoosh_200ms @ 54.8s` |
| **H — `AST-02` كارت النهاية** | `55.0` | `3.0` | «اكتب **`خريطة`** والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`خريطة`** + `maxp.online` | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`#013735` · `maxp-logo-petrol-dark.svg` · `maxp.online` بـ `#3EC8B7`) | ظهور اللوجو (`0.0–0.2s`) ← CTA وتمييز **`خريطة`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 55.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_executable_mindmap.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · إخفاء مؤشر النظام الحقيقي · بيانات ومخطط متجر ديمو نظيف).
- **ملاحظة تصميمية أثناء التصوير:** شاشة `/mindmap` تعمل بطابع داكن منظم (`dir="rtl"`) — تأكد من وضوح النص العربي وتكبير العقد بشكل مقروء قبل قص إطار `9:16`.
- **ضوابط الخصوصية (`PII Blur` الإلزامي):**
  - طمس أي أسماء موظفين حقيقيين أو روابط عملاء داخل ملاحظات العقد (`12px Gaussian Blur`) واستخدام خريطة تشغيل ديمو قياسية.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/mindmap` *(الكانفاس والخط الزمني)* | فتح `/mindmap` واستعراض العقد المترابطة في `MindMapCanvasView`، ثم الضغط على زر التبديل إلى `MindMapTimelineView` لإظهار المراحل مرتبة زمنياً. | `10s` |
| **2** | `/mindmap` *(أوضاع التشغيل الـ `3`)* | التبديل السلس في `MindMapHeader` بين الأوضاع الـ `3`: `plan` (تخطيط) ← `train` (تدريب) ← `exec` (تنفيذ) مع إظهار تفاعل العقد في كل وضع. | `10s` |
| **3** | `/mindmap` *(المسار الحي + `product-creator-agent`)* | النقر على عقدة مرتبطة بمسار حي داخل المنصة لفتح شاشتها مباشرة، وإظهار تشغيل/ربط `product-creator-agent` لإنشاء مسودة منتج تجريبي. | `10s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F021_D_Mindmap_CanvasToTimeline_RTL
FORMAT: 1080x1920 @ 60fps (plus 1:1 and 16:9 responsive presets)
DURATION: 10.0s (data-start="18.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_executable_mindmap.mp4 [00:00.0 - 00:10.0]
TOKENS: import assets/tokens.css
PALETTE: Night Canvas #081110 + #0E1A19 + #013735 Deep Petrol + #3EC8B7 Night Petrol + #E2603F Persimmon
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.14 panning R->L across connected Arabic RTL workflow nodes in MindMapCanvasView, then switching to MindMapTimelineView
SUBJECT: Interactive RTL canvas and timeline toggle inside /mindmap
MOTION:
  - AST-04 24px #E2603F ring clicks the Timeline view switcher -> timeline rows glide in strictly R->L (200ms ease-maxp).
  - 2px #3EC8B7 connector highlight traces R->L across stages.
CAPTION_OVERLAY (AST-06 inside safe zones): "كانفاس RTL" / "وعرض Timeline"
CONSTRAINTS: Zero OS cursor; zero faces; zero legacy purple/gold colors; zero glitch effects; zero logo.
```

```text
SHOT: F021_E_ThreeModes_PlanTrainExec_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="28.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_executable_mindmap.mp4 [00:10.0 - 00:20.0]
TOKENS: import assets/tokens.css
PALETTE: Night Surface #0E1A19 + #1C2E2C hairline + #3EC8B7 (plan) + #FF8A68 (train) + #45C28E (exec)
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp RTL whip slide (200ms) + 2f 8% white flash focusing on the 3-mode switcher in MindMapHeader
SUBJECT: Switching live between plan, train, and exec modes on the same executable mindmap
MOTION:
  - AST-03 Number Pill displays "3" in IBM Plex Mono tabular-nums (16f rollup).
  - AST-04 steps R->L across plan -> train -> exec pills; a 2px active indicator sweeps R->L beneath each selected mode.
CAPTION_OVERLAY (AST-06): "3 أوضاع تشغيل" / "تخطيط، تدريب، تنفيذ"
CONSTRAINTS: Zero invented productivity percentages; zero OS arrow cursor; strict IBM Plex Sans Arabic typography; zero logo.
```

```text
SHOT: F021_F_LiveRoute_And_ProductCreatorAgent_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="38.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_executable_mindmap.mp4 [00:20.0 - 00:30.0]
TOKENS: import assets/tokens.css
PALETTE: #081110 Night framing + #013735 Deep Petrol + #0F8A5F Signal Mint + #E2603F Warm Persimmon
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight zoom 1.02 -> 1.16 onto an executable node action button launching its linked live MaxP route alongside product-creator-agent
SUBJECT: Turning a mindmap node into immediate live execution linked to platform routes and product-creator-agent
MOTION:
  - AST-04 clicks the linked node action -> 2px #0F8A5F execution beam wipes R->L in 12f opening the live workspace screen cleanly.
CAPTION_OVERLAY (AST-06): "ربط بالمسار الحي" / "+ وكيل المنتجات"
CONSTRAINTS: Blur any real tenant notes or staff names; zero prices; zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `الخريطة الذهنية التنفيذية في MaxP: تخطيط وتدريب وتشغيل مربوط بشاشات المنصة الحية`

- **كابشن النشر (4 أسطر جاهزة):**
  ```text
  خطط التشغيل اللي بتتكتب في ملفات ثابتة بتتنسي تاني يوم لما الشغل يبدأ.
  في /mindmap داخل MaxP عندك خريطة ذهنية تنفيذية عربية RTL بوضعين عرض (Canvas وTimeline) و3 أوضاع: تخطيط (plan)، تدريب (train)، وتنفيذ (exec).
  وكل عقدة مربوطة بشاشتها الحقيقية في المنصة مع دعم وكيل product-creator-agent (مربوطة بصلاحيات حسابك ومراجعة بيانات المنتج قبل النشر).
  اكتب كلمة «خريطة» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `خريطة`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تجرب الخريطة الذهنية التنفيذية (/mindmap) بأوضاع التخطيط والتدريب والتنفيذ المربوطة بشاشات المنصة الحية (ضمن 144 تطبيق منهم 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_021_executable-mindmap
  قولي حجم فريقك إيه وهنساعدك تبني أول مسار تدريب وتشغيل على الخريطة.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #خريطة_ذهنية #تشغيل_المتاجر #تدريب_الفريق #أتمتة_الأعمال #التجارة_الإلكترونية #مصر`

- **فكرة الصورة المصغرة (`Thumbnail Concept`):**
  خلفية `Night Canvas` (`#081110`) بدون وجوه. عقد مترابطة بخطوط `2px #3EC8B7` من اليمين لليسار (`R→L`) وفوقها 3 شارات رفيعة: `plan` · `train` · `exec` (بتمييز `#FF8A68` على `exec`). عنوان عريض (`IBM Plex Sans Arabic Bold`): **`خريطة بتتنفذ`** بالأبيض + **`في 3 أوضاع`** بلون `#FF8A68`.

---

## 7. أمر التنفيذ الجاهز للنسخ (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Build and render MaxP Season 2 feature video `S2_F1_021_executable-mindmap` (`58.0s` / `3480 frames @ 60fps`) strictly from `scenarios/features/S2_F1_021_executable-mindmap.md`, importing `assets/tokens.css` and shared assets `AST-01` through `AST-07`.

Mandatory Execution Spec:
1. Composition & Direction: `<html lang="ar" dir="rtl">`. Fonts: `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs. Every connector trace, mode indicator, slide, and execution beam MUST animate strictly Right-to-Left (`R->L`).
2. Palette Lock (Petrol & Persimmon ONLY): `#081110`, `#0E1A19`, `#1C2E2C`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero banned legacy purple/gold colors, zero glitch effects, zero spin/bounce, zero OS cursor, zero faces.
3. Exact 8-Segment Timeline (`58.0s`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): Render 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). Strictly ZERO music and ZERO logo.
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card into full lifecycle + enter `-18dB` music at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01_TourMontage_12s`** verbatim (`6` stations x `2.0s`, zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="10.0"`): Implement `F021_D_Mindmap_CanvasToTimeline_RTL` using `assets/raw-screens/raw_executable_mindmap.mp4` (`00:00–00:10`) showing `/mindmap` RTL canvas & timeline switch.
   - Segment E (`data-start="28.0" data-duration="10.0"`): Implement `F021_E_ThreeModes_PlanTrainExec_RTL` (`00:10–00:20`) showing the 3 modes (`plan` / `train` / `exec`) with `AST-03` pill (`3`).
   - Segment F (`data-start="38.0" data-duration="10.0"`): Implement `F021_F_LiveRoute_And_ProductCreatorAgent_RTL` (`00:20–00:30`) showing node-to-live-route execution and `product-creator-agent`.
   - Segment G (`data-start="48.0" data-duration="7.0"`): Explicit Limit (`الحد الصريح`) Night Surface card (`#0E1A19`) clarifying routes follow active account permissions and product-creator-agent drafts require review before publishing, plus "حساب مجاني بدون بطاقة" and keyword pill `خريطة` (`#FF8A68`).
   - Segment H (`data-start="55.0" data-duration="3.0"`): Embed shared **`AST-02_EndCard_3s`** (`#013735` bg, `assets/logos/maxp-logo-petrol-dark.svg`, CTA keyword `خريطة` in `#FF8A68`, URL `maxp.online` in `#3EC8B7`).
4. Truth & Privacy Guard: Only approved number `3` (plus `AST-01` 12s) in copy. Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration URL strictly `/auth/register`. Blur real staff names/notes. Keep all `AST-06` captions inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`). Render labeled RTL placeholders if raw clip is absent.
5. QA & Render: Run `npx hyperframes check` and confirm zero errors and exact `58.0s` duration, then export `out/S2_F1_021_executable-mindmap_v1.mp4` (`9:16` + Hook B/C variants), `out/S2_F1_021_executable-mindmap_1x1_v1.mp4`, and `out/S2_F1_021_executable-mindmap_16x9_v1.mp4`.
```
