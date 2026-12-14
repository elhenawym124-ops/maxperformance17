# `S3_F1_032` — إدارة شركات متعددة من لوحة واحدة + بوابة موردي الدروبشيبنج + مزامنة Amazon Associates

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S3_F1_032_multi-company-dropshipping` |
| **ملف الرندر النهائي** | `S3_F1_032_multi-company-dropshipping_v1.mp4` |
| **الموسم (Season)** | الموسم الثالث (`Season 3`) |
| **الشريحة المستهدفة (Segment)** | `S3` — أصحاب المجموعات ومتعددي البراندات، تجار الدروبشيبنج والموردين، ومسوقي عمولة أمازون |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_multi_company_dropshipping.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/my-companies` (لوحة مالك الشركات المتعددة: طلبات وHR وتقارير موحدة) + `/merchant-portal` (بوابة المورد ومزامنة مخزون الدروبشيبنج) + `/amazon-affiliate/products` (مزامنة منتجات Amazon Associates) |
| **الأرقام المعتمدة المستخدمة** | `12` (ثانية المونتاج الثابت `AST-01`) · `3` (نماذج توسع: شركات متعددة + موردين + عمولة أمازون) |
| **الكلمة المفتاحية (Keyword CTA)** | **`شركاتي`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_032` |
| **تحذير خصوصية ومصداقية (PII & TRUTH GUARD)** | **كل أسماء الشركات التجريبية، معرفات الموردين، وأوسمة `Amazon Associate Tag` في التسجيل وهمية بالكامل مع Blur `12px` على أي مفاتيح ربط أو أرقام مبيعات حقيقية. ممنوع ادعاء أرباح أو عمولات مضمونة.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط تقدم `R→L` بلون Persimmon (`#FF8A68`). **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + نقرة `single_click` واحدة فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(ألم تعدد البراندات — توصية أولى)* | **عندك أكتر من براند؟**<br>**كلهم في شاشة واحدة** | بتدير شركتين أو تلاتة؟<br>وتقفل وتفتح حسابات كل شوية؟<br>شوف لوحة شركاتك الموحدة. | ثلاث بطاقات شركات متراصة `R→L` على `#0E1A19` تنجمع في مؤشر موحد بلون `#3EC8B7` وخط `#FF8A68`. |
| **Hook B** *(زاوية الدروبشيبنج والموردين)* | **المخزون بيتحدّث**<br>**من المورد لمتجرك** | بتبيع دروبشيبنج والمخزون بيغلط؟<br>المورد يحدّث من بوابته.<br>ومتجرك يتزامن أوتوماتيك. | سهم مزامنة `R→L` بلون `#45C28E` يصل أيقونة Lucide `Warehouse` بأيقونة `ShoppingBag`. |
| **Hook C** *(زاوية التوسع وعمولة أمازون)* | **شركاتك ومورديك**<br>**وعمولة أمازون معاك** | عايز تتوسع بدون تعقيد؟<br>شركاتك، موردي الدروبشيبنج.<br>ومنتجات Amazon Associates معاك. | شريط `2px` بلون `#FF8A68` يمتد `R→L` كاشفاً 3 بطاقات نظيفة بحدود `#1C2E2C`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط ومسح وحركة `RTL (R→L)` حصراً · ألوان Petrol & Persimmon فقط · صفر لوجو قبل `AST-02` · صفر بيانات شركات حقيقية.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | بتدير شركتين أو تلاتة؟<br>وتقفل وتفتح حسابات كل شوية؟<br>شوف لوحة شركاتك الموحدة. | **أكتر من براند؟**<br>**شاشة مالك واحدة** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `Building2` بلون `#3EC8B7` | دخول بطاقات البراندات `R→L` (`220ms`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.4s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | كل شركة ليها خزنتها المعزولة.<br>بس ماشية على نفس النظام.<br>شوف الأساس الأول. | **عزل كامل**<br>**ونظام تشغيل واحد** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار أفقي `R→L` يقود لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (لوحة شركاتي الموحدة `/my-companies`)** | `18.0` | `11.0s` | في لوحة «شركاتي».<br>بتشوف كل برانداتك قدامك.<br>ملخص الأوردرات، الحضور، والتقارير.<br>وبتبدّل بين أي شركة بضغطة.<br>من غير خروج وتسجيل دخول. | **لوحة شركاتي**<br>**طلبات وHR وتقارير** | `/my-companies` (`raw_multi_company_dropshipping.mp4` جزء 1) · بطاقات الشركات المملوكة + نظرة موحدة للطلبات والـ HR والتقارير + التبديل السريع بين شركتين | زووم ناعم `1.00 → 1.12` على بطاقات الشركات (`240ms`) · `AST-04` يضغط «دخول للشركة» فتتحول لوحة السياق بانزلاق `R→L` · خط `#3EC8B7` يمتد `R→L` · `single_click` @ `21.6s` + `soft_tick` @ `26.2s` |
| **E — عمق الميزة 2 (بوابة المورد ومزامنة الدروبشيبنج `/merchant-portal`)** | `29.0` | `11.0s` | ولو شغال دروبشيبنج مع موردين.<br>كل مورد ليه بوابته.<br>يحدّث المخزون والطلبات من عنده.<br>والتحديث يتزامن مع متجرك فوراً.<br>عشان متبيعش منتج خلصان. | **بوابة المورد**<br>**مزامنة مخزون فورية** | `/merchant-portal` (`raw_multi_company_dropshipping.mp4` جزء 2) · جدول منتجات المورد وتحديث كمية مخزون + ظهور حالة المزامنة والطلبات الواردة للمورد | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · `AST-04` يحفظ تحديث الكمية فتضيء شارة «متزامن» بـ `#0F8A5F` بحركة `R→L` · `swoosh_200ms` @ `29.0s` + `single_click` @ `34.8s` |
| **F — عمق الميزة 3 (مزامنة منتجات Amazon Associates)** | `40.0` | `10.0s` | وكمان لمسوقي عمولة أمازون.<br>شاشة منتجات Amazon Associates.<br>تزامن المنتجات والروابط أوتوماتيك.<br>وتعرضها جاهزة جوه متجرك.<br>بتتبع منظم لكل منتج. | **Amazon Associates**<br>**مزامنة تلقائية للمتجر** | `/amazon-affiliate/products` (`raw_multi_company_dropshipping.mp4` جزء 3) · قائمة المنتجات المستوردة من Amazon Associates + زر المزامنة وحالة ربط المنتج بالمتجر | انتقال `RTL Slide` (`200ms`) · `AST-04` يضغط زر «مزامنة» ← شريط تقدم `#E2603F` يمتلئ `R→L` (`16f`) وتظهر شارة `#45C28E` · `single_click` @ `43.2s` + `soft_tick` @ `47.6s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا مهم.**<br>بيانات كل شركة معزولة بالكامل.<br>ومزامنة الموردين وأمازون محتاجة ربط حسابك.<br>مفيش عمولات بدون حسابك المفعل.<br>ابدأ بحساب مجاني بدون بطاقة. | **عزل كامل لكل شركة**<br>**وربط بحسابك المفعل**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` مع أيقونة `ShieldCheck` (`#45C28E`) — تأكيد عزل بيانات كل tenant واشتراط حساب Amazon Associates / المورد الفعلي | قطع نظيف (`Clean Cut`) · ظهور السطور متتابعة `R→L` (`180ms`) · `soft_tick` @ `53.6s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة شركاتي.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «شركاتي»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`شركاتي`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط فاصل `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_multi_company_dropshipping.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS · بيانات شركات وموردين ومنتجات وهمية بالكامل).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/my-companies` | عرض لوحة المالك وبها `2–3` شركات تجريبية: استعراض مؤشرات الأوردرات والـ HR والتقارير الموحدة لكل شركة، ثم التبديل السريع بين شركتين لإظهار العزل الفوري. | `10–12ث` | أسماء شركات تجريبية فقط («شركة مدار التجريبية»، «براند خطوة التجريبي») · Blur `12px` على أي بريد مالك أو معرفات حساب حقيقية. |
| **2** | `/merchant-portal` | فتح بوابة مورد الدروبشيبنج التجريبي: عرض قائمة المنتجات، تعديل كمية مخزون منتج تجريبي، وحفظ التغيير لإظهار شارة المزامنة مع المتجر وقائمة الطلبات الموجهة للمورد. | `10–12ث` | **طمس PII إلزامي:** Blur `12px` على هاتف المورد وبيانات تسوية الحسابات البنكية إن ظهرت. |
| **3** | `/amazon-affiliate/products` | فتح قائمة منتجات Amazon Associates: عرض المنتجات المتزامنة، الضغط على تحديث/مزامنة لإظهار حالة التحديث التلقائي وربط المنتج بالعرض في المتجر. | `9–10ث` | **حماية المفاتيح:** عدم إظهار `Access Key` أو `Secret Key` أو `Associate Tag` حقيقي أبداً (Blur `12px` إن ظهر أي معرف). |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F032_D_MyCompanies_UnifiedOwner
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_multi_company_dropshipping.mp4 [00:00.0 - 00:11.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) inside Night Canvas (#081110). Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Company card selection, KPI bar fills, and tenant switch transition move strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.12 on /my-companies multi-brand cards showing unified orders, HR attendance, and reports summary, then clean focus on one-click company switcher.
SUBJECT: Multi-company owner dashboard consolidating orders, HR, and financial reports across strictly isolated brand workspaces.
MOTION:
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) clicks a company card -> #013735 active hairline traces R->L in 10f.
  - Three KPI micro-badges (Orders, HR, Reports) highlight sequentially R->L with 6f stagger.
CAPTION_OVERLAY (AST-06 inside safe zones): "لوحة شركاتي" / "طلبات وHR وتقارير" (highlight "شركاتي" in #3EC8B7).
CONSTRAINTS: Synthetic demo brands only; no real financial figures; no OS cursor; no faces/hands; no glitch effects; zero logo.
```

```text
SHOT: F032_E_MerchantPortal_DropshippingSync
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_multi_company_dropshipping.mp4 [00:11.0 - 00:22.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #0F8A5F) with Night caption pill (#081110 @ 0.88 opacity).
RTL_RULE: Whip transition, stock update indicator, and sync progress pulse move strictly Right-to-Left (R->L).
CAMERA: RTL whip slide (200ms) + 2f white micro-flash (opacity 0.08) into /merchant-portal; tight 1.10 framing on supplier inventory row and instant stock sync confirmation.
SUBJECT: Dropshipping supplier portal updating SKU stock quantities and syncing live to the connected merchant storefront.
MOTION:
  - AST-04 clicks Save Stock -> 2px #0F8A5F sync beam wipes R->L across the product row (12f) and locks a Mint "متزامن" pill.
CAPTION_OVERLAY (AST-06): "بوابة المورد" / "مزامنة مخزون فورية" (highlight "مزامنة مخزون" in #45C28E).
CONSTRAINTS: Blur supplier contact info; zero invented percentages; no OS cursor; no glitch effects; zero logo.
```

```text
SHOT: F032_F_AmazonAffiliate_AutoSync
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_multi_company_dropshipping.mp4 [00:22.0 - 00:32.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #0F8A5F) framed in Night Canvas (#081110).
RTL_RULE: Sync progress bar and updated product badges reveal strictly Right-to-Left (R->L).
CAMERA: Clean RTL slide (200ms) into /amazon-affiliate/products; micro punch 1.00 -> 1.08 on the Auto-Sync trigger and synced catalog grid.
SUBJECT: Amazon Associates catalog sync page automatically refreshing product metadata and affiliate links inside MaxP.
MOTION:
  - AST-04 clicks Sync Now -> thin 2px #E2603F bar fills R->L over 16f, resolving into a clean #0F8A5F sync-complete pill.
CAPTION_OVERLAY (AST-06): "Amazon Associates" / "مزامنة تلقائية للمتجر" (highlight "مزامنة تلقائية" in #FF8A68).
CONSTRAINTS: Never show real API keys or Associate Tags; zero guaranteed earnings claims; no OS cursor; no glitch effects; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `إدارة أكتر من شركة من لوحة واحدة + بوابة موردي الدروبشيبنج ومزامنة Amazon Associates | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  لو بتدير أكتر من براند أو شغال دروبشيبنج مع موردين، التشتيت بين الحسابات والشيتات بيضيع وقتك.
  من لوحة «شركاتي» في MaxP بتتابع الأوردرات والـ HR والتقارير لكل شركة معزولة بضغطة واحدة.
  وكمان بوابة المورد بتزامن مخزون الدروبشيبنج فوراً، مع شاشة مزامنة تلقائية لمنتجات Amazon Associates.
  اكتب كلمة «شركاتي» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `شركاتي`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تدير أكتر من شركة من لوحة واحدة، وتفعّل بوابة موردي الدروبشيبنج ومزامنة Amazon Associates:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_032
  قولنا بتدير كام براند أو شغال بأي نموذج (دروبشيبنج / عمولة) وهنساعدك في التجهيز فوراً.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #إدارة_الشركات #دروبشيبنج #موردين #التسويق_بالعمولة #أمازون #التجارة_الإلكترونية #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. ثلاث بطاقات نظيفة مترابطة بخطوط رفيعة `#3EC8B7` تتجه من اليمين لليسار (`R→L`): بطاقة «شركاتي» (`Building2`)، بطاقة «بوابة المورد» (`Warehouse` مع نقطة مزامنة `#45C28E`)، وبطاقة «Amazon Associates» (`Link2`). عنوان علوي كبير `IBM Plex Sans Arabic Bold`: **«كل شركاتك»** والسطر الثاني بلون `#FF8A68`: **«في لوحة واحدة»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S3_F1_032_multi-company-dropshipping.md` to build and render the complete MaxP feature video (`60.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero glitch effects, zero spin/bounce.
3. Timeline (`60.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card highlighting strict tenant isolation on one operational OS + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–29.0s`): Implement `F032_D_MyCompanies_UnifiedOwner` referencing `assets/raw-screens/raw_multi_company_dropshipping.mp4` (`00:00–00:11`) showing `/my-companies` unified orders/HR/reports and fast switching.
   - Segment E (`29.0–40.0s`): Implement `F032_E_MerchantPortal_DropshippingSync` referencing `raw_multi_company_dropshipping.mp4` (`00:11–00:22`) showing `/merchant-portal` dropshipping supplier stock sync.
   - Segment F (`40.0–50.0s`): Implement `F032_F_AmazonAffiliate_AutoSync` referencing `raw_multi_company_dropshipping.mp4` (`00:22–00:32`) showing `/amazon-affiliate/products` Amazon Associates auto-sync.
   - Segment G (`50.0–57.0s`): Explicit Limit (`الحد الصريح`) Night card clarifying complete per-company data isolation and requirement of active supplier/Amazon Associates account credentials + "حساب مجاني بدون بطاقة".
   - Segment H (`57.0–60.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"شركاتي"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands. Blur all PII, keys, and tags.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S3_F1_032_multi-company-dropshipping_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
