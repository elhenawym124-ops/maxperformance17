# T2 — جولة بناء المتجر بدون كود وتحويل الطلبات (Storefront No-Code Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T2` — `S2_F1_T2_storefront-no-code-tour` |
| **الشريحة المستهدفة (Segment)** | تجار السوشيال ميديا والعلامات المحلية الراغبون في امتلاك متجر إلكتروني متكامل مرتبط بإدارة الطلبات بدون مبرمج |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_storefront_editor.mp4` · `raw_cod_upsell_incomplete.mp4` · `tour_03_orders_workspace.mp4` |
| **المسارات والواجهات الحقيقية** | `/settings/storefront/editor` ← إضافة منتج ← إنشاء كوبون ← `/settings/post-purchase-offer` (`1-Click Upsell`) ← `/settings/cod-deposit` |
| **الجملة الختامية المقفلة** | «غيّر شكل متجرك من غير مبرمج، من نفس الشاشة اللي بتدير بيها الأوردر.» |
| **الأرقام المعتمدة فقط** | `144` تطبيق · `23` تطبيق مجاني · `3` كليكات · `12` ثانية *(ممنوع تماماً ذكر عدد قوالب أو ثيمات)* |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`متجرك`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T2` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري مباشر (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) · صفر ادعاء لذكاء اصطناعي داخل الاستوديو وصفر أرقام قوالب.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`No-Code Control` — الأساسية) | تعديل المتجر بنفسك بدون انتظار مبرمج | متجرك بيتغير في دقائق. من غير مبرمج. | <span dir="rtl">غيّر متجرك <span style="color:#FF8A68">بدون مبرمج</span></span> | كتلة إعدادات متجر على `#0E1A19` تنسحب بمسح `R→L` لتحدّث معاينة الواجهة فوراً بخط `#FF8A68` (`2px`) · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Same Screen`) | توحيد واجهة المتجر مع شاشة الأوردرات | ليه متجرك في حتة. وأوردراتك في حتة؟ | <span dir="rtl">متجرك وأوردرك <span style="color:#3EC8B7">شاشة واحدة</span></span> | بطاقتان منفصلتان (المتجر / الطلبات) تندمجان في سطح واحد بحركة `RTL Slide` عبر hairline `#3EC8B7` · `single_click @ 0.5s`. |
| **Hook C** (`Checkout Protection`) | العربون والعرض بعد الشراء | قبل ما العميل يقفل. في خطوتين مهمين. | <span dir="rtl">عرض إضافي <span style="color:#FF8A68">وعربون واضح</span></span> | أيقونتا `Lucide SVG` (سلة + درع) متصلتان بمسار `R→L` بلون `#E2603F` على `#081110` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | متجرك بيتغير في دقائق. من غير مبرمج. | غيّر متجرك بدون مبرمج | `HookCard` (A/B/C) على `#081110` | مسح خط `#FF8A68` `R→L` في `16f` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Storefront_Editor` | `3.0` | `20.0` | نبدأ من محرر المتجر: `/settings/storefront/editor`. هنا بتتحكم في شكل متجرك بإيدك. تغير الأقسام والألوان والبانرات لايف. وتشوف النتيجة قدامك على طول. من غير سطر كود واحد. | محرر المتجر الحي | `raw_storefront_editor.mp4` (`/settings/storefront/editor` — تعديل قسم ومعاينة مباشرة) + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · `RTL Slide` (`200ms`) · `AST-04` ينقر تعديل القسم ويمسح المعاينة `R→L` · `single_click @ 10.0s, 17.0s` |
| `S03_Product_And_Coupon` | `23.0` | `20.0` | من نفس لوحة التحكم تضيف منتجك. صور ومقاسات ومخزون واضح ومربوط. وتجهز كوبون خصم لحملتك في ثواني. الكوبون بيسمّع فوراً على سلة الشراء. من غير ربط خارجي ولا صداع. | منتج وكوبون مترابطين | `raw_storefront_editor.mp4` (إضافة/عرض المنتج والكوبون على المتجر التجريبي) + `AST-04` | انتقال `2f white flash` (`0.08`) · زووم `1.00 -> 1.12` على تفعيل الكوبون · خط `#0F8A5F` يمتد `R→L` · `single_click @ 33.0s` |
| `S04_Post_Purchase_Upsell` | `43.0` | `20.0` | العميل كمّل الطلب؟ الرحلة لسه ما خلصتش. ندخل على `/settings/post-purchase-offer`. هنا بتفعّل عرض ما بعد الشراء `1-Click Upsell`. بيظهر للعميل منتج مكمل بضغطة واحدة. ويتضاف على نفس الأوردر من غير بيانات جديدة. | عرض بضغطة واحدة | `raw_cod_upsell_incomplete.mp4` (الجزء 1: `/settings/post-purchase-offer` إعداد عرض `1-Click Upsell`) + `AST-04` | انتقال `RTL Whip` (`200ms`) · إبراز بطاقة العرض بحدود `#E2603F` تمتد `R→L` · `swoosh_200ms @ 43.0s` · `single_click @ 54.0s` |
| `S05_COD_Deposit` | `63.0` | `20.0` | ولو شغال دفع عند الاستلام. ادخل على `/settings/cod-deposit`. تقدر تشغل إعداد عربون الدفع عند الاستلام. تحدد قواعد العربون حسب الطلب أو المنطقة. عشان تفلتر الطلبات الجادة من بدري. | إعداد عربون الطلب | `raw_cod_upsell_incomplete.mp4` (الجزء 2: `/settings/cod-deposit` تفعيل قواعد العربون) + `AST-04` | انتقال `RTL Slide` (`200ms`) · مفتاح التفعيل يتحول `#013735` مع شارة `#0F8A5F` · `single_click @ 72.0s` · `soft_tick @ 78.0s` |
| `S06_Order_Sync_Proof` | `83.0` | `11.0` | وأول ما العميل يأكد على متجرك. الطلب بينزل فوراً في `/orders/workspace`. نفس الشاشة اللي بتدير بيها كل أوردراتك. | الطلب ينزل فوراً | `tour_03_orders_workspace.mp4` (`/orders/workspace` صف الطلب القادم من المتجر) | انتقال `2f white flash` (`0.08`) · زووم `1.00 -> 1.08` على صف الطلب الجديد · `clean_coin @ 89.0s` |
| `S07_Closing_Line` | `94.0` | `8.0` | غيّر شكل متجرك من غير مبرمج، من نفس الشاشة اللي بتدير بيها الأوردر. حساب مجاني بدون بطاقة. اكتب كلمة «متجرك». | اكتب كلمة متجرك | بطاقة الجملة الختامية على `#081110` مع إبراز كلمة `متجرك` بلون `#FF8A68` | خط `2px #3EC8B7` يرسم `R→L` تحت الجملة الختامية · `soft_tick @ 96.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «متجرك» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | متجرك بيتغير في دقائق. من غير مبرمج. | غيّر متجرك بدون مبرمج | `HookCard A/B/C` (`#081110` · Safe Zone) | مسح خط `#FF8A68` `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Context` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | نظام واحد متكامل | **`AST-01` (`12.0s` المونتاج الثابت)** | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` المقفلة `R→L` بدون لوجو |
| `R03_Editor_Product` | `15.0` | `13.0` | جوه `/settings/storefront/editor` بتعدل متجرك لايف. وتضيف منتجاتك وكوبوناتك من نفس المكان. | محرر المتجر والمنتجات | قصّ `9:16` لـ `raw_storefront_editor.mp4` + `AST-04` | `RTL Slide` (`200ms`) · زووم على المعاينة الحية · `single_click @ 21.0s` |
| `R04_Upsell_1Click` | `28.0` | `11.0` | وبعد الطلب بتشغل `/settings/post-purchase-offer`. عرض `1-Click Upsell` بيتضاف بضغطة واحدة. | عرض ما بعد الشراء | قصّ `9:16` لـ `raw_cod_upsell_incomplete.mp4` (قسم Upsell) + `AST-04` | `RTL Whip` (`200ms`) · إبراز بطاقة العرض `#E2603F` · `swoosh_200ms @ 28.0s` · `single_click @ 34.0s` |
| `R05_COD_Deposit` | `39.0` | `10.0` | ومن `/settings/cod-deposit` تفعل عربون الدفع. وكل طلب بينزل على أوردراتك فوراً. | عربون الدفع عند الاستلام | قصّ `9:16` لـ `raw_cod_upsell_incomplete.mp4` (قسم COD) + `tour_03_orders_workspace.mp4` | تفعيل زر `#0F8A5F` + `clean_coin @ 45.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | غيّر شكل متجرك من غير مبرمج، من نفس الشاشة اللي بتدير بيها الأوردر. اكتب «متجرك». | اكتب كلمة متجرك | بطاقة الجملة الختامية على `#081110` + إبراز `متجرك` `#FF8A68` | خط `R→L` يغلق البطاقة · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «متجرك» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:** محرر المتجر (`/settings/storefront/editor`) يعمل بالتعديل اليدوي المباشر للأقسام والإعدادات والمعاينة الحية **ولا يُدَّعى وجود أي توليد بالذكاء الاصطناعي داخل استوديو المتجر**. ممنوع ذكر عدد قوالب أو ثيمات، وممنوع ذكر أي ربط مباشر مع Shopify، وممنوع ذكر أي نسب زيادة مبيعات مخترعة لعرض `1-Click Upsell` أو نسب تقليل مرتجعات لعربون `COD`. صوّر دائماً على نسخة متجر تجريبية غير حية.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية وتشغيل الديمو (PII Blur & Demo Guard):** اشتغل حصرياً على **نسخة متجر تجريبية** (وليس متجراً حياً لعملاء فعليين). طبّق `Blur (12px)` على أي بيانات عميل أو هاتف أو عنوان تظهر في معاينة الطلبات. أخفِ مؤشر النظام (`OS Cursor`) تماماً.

1. **`raw_storefront_editor.mp4` (`25–30s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/settings/storefront/editor`** على المتجر التجريبي، عدّل ترتيباً أو قسماً ولوناً واحفظ التغييرات مع إظهار المعاينة المباشرة (بدون فتح أو إظهار أي أزرار AI).
   - انتقل سريعاً لبطاقة **منتج تجريبي** (الاسم، الصور، المخزون) ثم لصفحة **إنشاء/عرض كوبون خصم** فعّال على السلة.
2. **`raw_cod_upsell_incomplete.mp4` (`30s`):**
   - **الجزء 1:** افتح **`/settings/post-purchase-offer`** وأظهر إعداد وتفعيل عرض **`1-Click Upsell`** (اختيار المنتج المكمل وتوقيت الظهور بعد إتمام الطلب).
   - **الجزء 2:** افتح **`/settings/cod-deposit`** وأظهر تفعيل قواعد **عربون الدفع عند الاستلام** (قيمة/قاعدة العربون وشروط التطبيق على الطلبات).
3. **`tour_03_orders_workspace.mp4` (`10–15s` لقطة ربط):**
   - افتح **`/orders/workspace`** وأظهر وصول الطلب الصادر من المتجر التجريبي مباشرة داخل قائمة الطلبات الموحدة.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T2_Shot01_Storefront_Editor_Live_Update
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_storefront_editor.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Balanced 16:9 framing showing RTL settings sidebar on the right and live storefront preview on the left; subtle push-in 1.00 -> 1.10 on section reorder and save.
SUBJECT: No-code block toggle and color token update in `/settings/storefront/editor` reflected instantaneously in the live storefront preview without any code editor or AI prompt UI.
MOTION: AST-04 24px #E2603F ring cursor pauses 6f on the section control, clicks (scale 1.00 -> 0.84 -> 1.00 + 48px ring), a clean 2px #013735 refresh sweep wipes R->L across the live preview in 12f ease-maxp.
CONSTRAINTS: Zero AI icons/labels in editor, zero theme count badges, zero OS cursor, zero faces, zero glitch.
AUDIO: single_click on toggle and save, soft_tick on live preview settle.
```

```text
SHOT: T2_Shot02_Product_Coupon_Linkage
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_storefront_editor.mp4 (product & coupon clip)
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro crop on product inventory pill transitioning via 2f 0.08 white flash into the active coupon card.
SUBJECT: Demo product stock badge linking cleanly to an active discount coupon code rendered in IBM Plex Mono (`direction: ltr; unicode-bidi: isolate;`).
MOTION: AST-04 clicks coupon activation switch; 2px #0F8A5F confirmation bar draws R->L in 10f; AST-06 caption pill enters inside bottom safe zone.
CONSTRAINTS: Zero price claims, zero invented discount percentages in VO/overlays, strict RTL layout, no emojis.
AUDIO: single_click on activation, soft_tick on confirmation bar.
```

```text
SHOT: T2_Shot03_OneClick_Upsell_And_COD_Deposit
PALETTE: Day #F4F6F5, Deep Petrol #013735, Warm Persimmon #E2603F, Signal Mint #0F8A5F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_cod_upsell_incomplete.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: RTL whip pan (6f) from `/settings/post-purchase-offer` ("1-Click Upsell") card into `/settings/cod-deposit` rule toggle.
SUBJECT: Two conversion-protection modules side by side in sequence: post-purchase 1-Click Upsell rule card, then COD deposit toggle switching active (#0F8A5F).
MOTION: 2px #E2603F focus outline draws R->L around the Upsell offer preview in 12f; whip transition lands on COD deposit switch where AST-04 clicks and a crisp #0F8A5F shield Lucide icon fades in (6f).
CONSTRAINTS: Blur any demo customer/account details 12px, zero invented conversion/return percentages, zero OS cursor.
AUDIO: swoosh_200ms on whip, single_click on switch, clean_coin on order sync handoff.
```

```text
SHOT: T2_Shot04_SameScreen_Closing_And_EndCard
PALETTE: Night Canvas #081110 transitioning to Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/tour_03_orders_workspace.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked editorial typography frame inside 9:16 safe zones (top 180px, bottom 360px, right 120px, left 60px) and centered 16:9 canvas.
SUBJECT: Exact closing line "غيّر شكل متجرك من غير مبرمج، من نفس الشاشة اللي بتدير بيها الأوردر." followed by AST-02 End Card highlighting keyword "متجرك" in #FF8A68 and "maxp.online" in #3EC8B7.
MOTION: 2px #3EC8B7 underline sweeps R->L beneath the closing manifesto in 14f; AST-02 executes exact 3.0s sequence with `assets/logos/maxp-logo-petrol-dark.svg`.
CONSTRAINTS: Logo strictly restricted to final 3.0s AST-02; zero prices; zero trial claims; zero purple/gold.
AUDIO: soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `كيف تبني متجرك الإلكتروني بدون مبرمج وتربطه بالطلبات وعرض ما بعد الشراء وعربون COD في MaxP؟`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  غيّر شكل متجرك من غير مبرمج، من نفس الشاشة اللي بتدير بيها الأوردر.
  داخل محرر المتجر في MaxP تعدّل الأقسام وتضيف منتجاتك وكوبوناتك مباشرة دون سطر كود واحد.
  وتفعّل من نفس اللوحة عرض ما بعد الشراء بضغطة واحدة (1-Click Upsell) وقواعد عربون الدفع عند الاستلام (COD Deposit) ليصل كل طلب مباشرة إلى شاشة الأوردرات.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «متجرك» في التعليقات وسنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «متجرك»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة محرر المتجر بدون كود وربطه المباشر بشاشة الطلبات:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T2
  بعد التسجيل افتح /settings/storefront/editor لتخصيص متجرك، وجرّب /settings/post-purchase-offer و/settings/cod-deposit.
  ```
- **الهاشتاجات:**
  `#MaxP #متجر_إلكتروني #بدون_كود #التجارة_الإلكترونية #إدارة_المتاجر #عربون_COD #متاجر_مصر`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) منقسمة بخط `#1C2E2C`: يميناً نص عريض `IBM Plex Sans Arabic Bold` بالأبيض `غيّر متجرك` وتحتها بلون `#FF8A68` `بدون مبرمج`، ويساراً لقطة نظيفة لمحرر `/settings/storefront/editor` متصلة بسهم `R→L` بلون `#3EC8B7` مع بطاقة `1-Click Upsell` و`COD Deposit` بدون أي وجوه أو إيموجي أو أرقام قوالب.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Full-Cycle Authority Tour `T2` (`S2_F1_T2_storefront-no-code-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T2-storefront-no-code-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_storefront_editor.mp4`, `raw_cod_upsell_incomplete.mp4`, `tour_03_orders_workspace.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are not placed yet).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for codes/URLs.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) motion and `AST-04` 24px Persimmon ring cursor (mask any PII with 12px blur; hide OS cursor).
5. Preserve the exact closing line «غيّر شكل متجرك من غير مبرمج، من نفس الشاشة اللي بتدير بيها الأوردر.» and end with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة متجرك — حساب مجاني بدون بطاقة» (`متجرك` in `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Truth & Brand Guardrails: DO NOT claim or display AI inside storefront studio, ZERO theme count claims, ZERO Shopify direct sync claims, ZERO prices, ZERO trial claims, ZERO guarantees, ZERO invented percentages, ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_F1_T2_storefront-no-code-tour_16x9_v1.mp4`
   - `output/S2_F1_T2_storefront-no-code-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_F1_T2_storefront-no-code-tour_1x1_v1.mp4`
```
