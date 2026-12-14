# `S1_F1_026` — ربط القنوات والمصادر: `TikTok Shop` + مزامنة `WooCommerce` الثنائية + استيراد `EasyOrders` + `Google Sheets`

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S1_F1_026_tiktok-woo-easyorders-sync` |
| **ملف الرندر النهائي** | `S1_F1_026_tiktok-woo-easyorders-sync_v1.mp4` |
| **الموسم (Season)** | الموسم الثاني (`Season 2`) |
| **الشريحة المستهدفة (Segment)** | `S1` — التجار متعددو القنوات (WooCommerce · EasyOrders · TikTok Shop · شيتات جوجل) |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_tiktok_woo_easyorders_sync.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/tiktok/shop` + `/orders/woocommerce-sync` + `/products/import-easy-orders` + `/platform-integrations` |
| **الأرقام المعتمدة المستخدمة** | `4` (تكاملات نشطة في الحلقة: TikTok Shop · WooCommerce 2-Way · EasyOrders · Google Sheets) · `2` (اتجاهي مزامنة WooCommerce) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM) |
| **الكلمة المفتاحية (Keyword CTA)** | **`ربط`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_026` |
| **تحذير مصداقية حرج (CRITICAL TRUTH GUARD)** | **ممنوع نهائياً ادعاء وجود مزامنة حية لـ `Shopify` — تكامل `Shopify` معروض داخل `/platform-integrations` بحالة «قيد التجهيز / قريباً (Coming Soon)» فقط! صفر نسب مئوية مخترعة · صفر أسعار اشتراك.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط `R→L` بلون `#FF8A68`. **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + `single_click` واحد فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(ألم تشتت المتاجر — توصية أولى)* | **متجرك على ووكومرس**<br>**وأوردراتك في مكان واحد** | عندك ووكومرس أو EasyOrders وتيك توك؟<br>ومحتاج كل طلباتك تتجمع.<br>اربطهم على MaxP وشغّلهم سوا. | `4` شارات قنوات (`TikTok` · `Woo` · `EasyOrders` · `Sheets`) تتجمع بخطوط `#3EC8B7` تتحرك `R→L` نحو قلب واحد `#FF8A68`. |
| **Hook B** *(زاوية النقل من EasyOrders بدون تعب)* | **انقل من EasyOrders**<br>**بدون إعادة كتابة** | عايز تنقل منتجاتك من EasyOrders؟<br>استيراد مباشر بدون كوبي وبيست.<br>واشتغل على نفس الكتالوج. | بطاقة استيراد تتجه `R→L` وتتحول لصفوف كتالوج جاهزة بشارة `#45C28E`. |
| **Hook C** *(زاوية المزامنة الثنائية لـ WooCommerce)* | **مزامنة WooCommerce**<br>**في الاتجاهين** | لسه بتنقل طلبات ووكومرس بإيدك؟<br>مزامنة ثنائية للطلبات والمنتجات.<br>ومعاها Google Sheets وTikTok Shop. | سهمان متوازيان رفيعان بلون `#3EC8B7` و`#FF8A68` ينزلقان `R→L` فوق بطاقة `#0E1A19`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · ممنوع ادعاء ربط Shopify حي · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | عندك ووكومرس أو EasyOrders وتيك توك؟<br>ومحتاج كل طلباتك تتجمع.<br>اربطهم على MaxP وشغّلهم سوا. | **كل قنواتك**<br>**في نظام واحد** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `Link2` بلون `#3EC8B7` | دخول البطاقة `R→L` (`220ms`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | أول ما الطلب يدخل.<br>يبدأ يمشي في نفس النظام.<br>شوف الرحلة الأول. | **مصادر متعددة**<br>**تشغيل موحد** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار `R→L` يمهد لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (مزامنة `WooCommerce` الثنائية)** | `18.0` | `11.0s` | أول ربط هو WooCommerce.<br>بتدخل رابط متجرك ومفاتيح الربط.<br>وتشغل مزامنة في الاتجاهين.<br>الطلبات والمنتجات تتحدث بين الاتنين.<br>بدون نقل يدوي كل يوم. | **WooCommerce**<br>**مزامنة ثنائية** | `/orders/woocommerce-sync` (`raw_tiktok_woo_easyorders_sync.mp4` جزء 1) · إعداد ربط WooCommerce ومزامنة الطلبات والكتالوج ثنائية الاتجاه مع سجل المزامنة | زووم ناعم `1.00 → 1.14` على مفتاح المزامنة الثنائية · `AST-04` ينقر «مزامنة الآن» ← شريط `#0F8A5F` يمسح `R→L` · `single_click` @ `21.5s` + `soft_tick` @ `26.2s` |
| **E — عمق الميزة 2 (`TikTok Shop` + استيراد `EasyOrders`)** | `29.0` | `11.0s` | تاني ربط هو TikTok Shop.<br>تتابع منتجاتك وطلبات المتجر.<br>ولو كنت على EasyOrders.<br>تستورد منتجاتك وطلباتك مباشرة.<br>وتكمل شغلك من غير بداية جديدة. | **`TikTok Shop`**<br>**واستيراد `EasyOrders`** | `/tiktok/shop` + `/products/import-easy-orders` (`raw_tiktok_woo_easyorders_sync.mp4` جزء 2) · لوحة TikTok Shop ثم شاشة استيراد كتالوج وطلبات EasyOrders بضغطة | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · هايلايت `#3EC8B7` يمر `R→L` على بطاقة TikTok Shop ثم زر استيراد EasyOrders · `swoosh_200ms` @ `29.0s` + `single_click` @ `36.0s` |
| **F — عمق الميزة 3 (ربط `Google Sheets` في التكاملات)** | `40.0` | `10.0s` | وكمان داخل شاشة التكاملات.<br>عندك ربط مباشر مع Google Sheets.<br>تزامن وتصدر جداولك بسهولة.<br>وتختار اللي يناسب فريقك.<br>من نفس مركز الربط. | **مزامنة مباشرة**<br>**مع Google Sheets** | `/platform-integrations` (`raw_tiktok_woo_easyorders_sync.mp4` جزء 3) · تبويب `Google Sheets` داخل مركز التكاملات (مع إظهار شارة `Shopify` كـ «قيد التجهيز / قريباً» بوضوح وعدم فتحه كربط حي) | انتقال `RTL Slide` (`200ms`) · `AST-04` يضغط تبويب `Google Sheets` ← خط `#E2603F` يمتد `R→L` فوق خيارات المزامنة · `clean_coin` @ `47.5s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا مهم جداً.**<br>ربط Shopify لسه قيد التجهيز.<br>لسه مش مزامنة حية دلوقتي.<br>المتاح فعلياً ووكومرس وتيك توك وإيزي وشيتس.<br>ابدأ بحساب مجاني بدون بطاقة. | **`Shopify` قريباً**<br>**وليس ربطاً حياً**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` + أيقونة `Clock` (`#FF8A68`) لتوضيح أن `Shopify` قريباً (`Coming Soon`) و`CheckCircle2` (`#45C28E`) للمنصات المتاحة الآن | قطع نظيف (`Clean Cut`) · ظهور السطور متتابعة `R→L` (`180ms`) · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة ربط.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «ربط»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`ربط`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_tiktok_woo_easyorders_sync.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · بدون مؤشر نظام OS · متاجر وحسابات ديمو فقط).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/orders/woocommerce-sync` | فتح شاشة مزامنة WooCommerce، إظهار إعدادات المزامنة الثنائية للطلبات والمنتجات، والضغط على تشغيل المزامنة لظهور حالة التحديث الخضراء. | `10–11ث` | **طمس مفاتيح API إلزامي:** Blur `16px` كامل على `Consumer Key` و`Consumer Secret` وأي رابط متجر حقيقي أو بيانات عملاء. |
| **2** | `/tiktok/shop` و`/products/import-easy-orders` | لقطة واضحة على لوحة `TikTok Shop`، ثم انتقال لشاشة استيراد `EasyOrders` لإظهار معاينة استيراد المنتجات والطلبات بنجاح. | `10–11ث` | طمس (Blur `12px`) لأي `Shop ID` أو `API Token` أو أرقام هواتف في صفوف طلبات ديمو. |
| **3** | `/platform-integrations` | فتح مركز التكاملات والانتقال لتبويب `Google Sheets` وإظهار خيارات ربط ومزامنة الجداول. **ممنوع نهائياً تصوير تبويب Shopify وكأنه يعمل أو متصل.** | `9–10ث` | طمس (Blur `12px`) لعنوان بريد حساب Google Drive ومعرف الـ Spreadsheet. تأكيد أن `Shopify` يظهر كـ «قيد التجهيز / قريباً» فقط. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F026_D_WooCommerce_TwoWaySync
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_tiktok_woo_easyorders_sync.mp4 [00:00.0 - 00:11.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) inside Night Canvas (#081110) frame. Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Sync progress indicator, status badges, and captions animate strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.14 onto the 2-way sync controls inside /orders/woocommerce-sync.
SUBJECT: Bidirectional WooCommerce order and product synchronization keeping storefront and MaxP aligned.
MOTION:
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) clicks "مزامنة الآن" -> 2px #0F8A5F sync bar sweeps strictly R->L over 20f.
  - Synced log rows highlight sequentially R->L with clean Lucide RefreshCw icon.
CAPTION_OVERLAY (AST-06 inside safe zones): "WooCommerce" / "مزامنة ثنائية" (highlight "WooCommerce" in #3EC8B7, "ثنائية" in #FF8A68).
CONSTRAINTS: Heavily blur Consumer Key/Secret and store URLs; zero invented percentages; NEVER claim Shopify live sync; no OS cursor; zero logo.
```

```text
SHOT: F026_E_TikTokShop_And_EasyOrders
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_tiktok_woo_easyorders_sync.mp4 [00:11.0 - 00:22.0]
PALETTE: Day UI (#F4F6F5 / #FFFFFF / #013735 / #E2603F / #0F8A5F) framed in Night Canvas (#081110).
RTL_RULE: Whip cut and import progress highlight sweep strictly R->L.
CAMERA: RTL whip slide (200ms ease-maxp) + 2f white micro-flash (opacity 0.08) across /tiktok/shop, then clean RTL cut to /products/import-easy-orders at 1.08 framing.
SUBJECT: Managing TikTok Shop catalog/orders alongside direct product and order import from EasyOrders.
MOTION:
  - Subtle #3EC8B7 hairline traces R->L beneath TikTok Shop sync status pill.
  - AST-04 clicks EasyOrders Import button -> imported product rows illuminate R->L with #0F8A5F confirmation ticks.
CAPTION_OVERLAY (AST-06): "TikTok Shop" / "واستيراد EasyOrders" (highlight "TikTok Shop" in #3EC8B7, "EasyOrders" in #45C28E).
CONSTRAINTS: Blur any Shop IDs, tokens, or customer phones; zero invented percentages; no OS cursor; zero logo.
```

```text
SHOT: F026_F_GoogleSheets_PlatformIntegrations
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_tiktok_woo_easyorders_sync.mp4 [00:22.0 - 00:32.0]
PALETTE: Day UI (#FFFFFF / #013735 / #E2603F / #0F8A5F) + Night caption pill (#081110 @ 0.88 opacity).
RTL_RULE: Tab transition and sheet-sync confirmation bar animate strictly R->L.
CAMERA: Clean RTL slide (200ms) into /platform-integrations focusing strictly on the Google Sheets tab; micro punch 1.00 -> 1.08 on sync toggle.
SUBJECT: Syncing and exporting operational tables directly with Google Sheets inside Platform Integrations.
MOTION:
  - AST-04 clicks Google Sheets tab -> 2px #E2603F active border slides R->L.
  - Synced table confirmation badge settles in #0F8A5F with Lucide Table icon.
CAPTION_OVERLAY (AST-06): "مزامنة مباشرة" / "مع Google Sheets" (highlight "Google Sheets" in #45C28E).
CONSTRAINTS: Blur Google email and Sheet ID; strictly NEVER depict Shopify as active/live (Coming Soon only); no OS cursor; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `اربط متجرك في مكان واحد: مزامنة WooCommerce الثنائية + TikTok Shop + استيراد EasyOrders + Google Sheets | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  شغّال على أكتر من قناة وتايه بين لوحات مختلفة؟ جمع مصادر طلباتك داخل MaxP.
  مزامنة ثنائية مع WooCommerce، متابعة TikTok Shop، استيراد مباشر من EasyOrders، وربط جداول Google Sheets.
  وبكل صراحة: تكامل Shopify المباشر لسه قيد التجهيز وقريباً، أما الأربعة دول فشغالين وتقدر تربطهم دلوقتي.
  اكتب كلمة «ربط» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `ربط`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تربط WooCommerce (مزامنة ثنائية) وTikTok Shop وتستورد من EasyOrders وتزامن مع Google Sheets (ضمن منظومة الـ 144 تطبيق اللي فيها 23 تطبيق مجاني — وتكامل Shopify المباشر قيد التجهيز قريباً):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S1_F1_026
  قولنا شغال على أنهي منصة حالياً وهنساعدك في الربط خطوة بخطوة.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #WooCommerce #EasyOrders #TikTokShop #GoogleSheets #ربط_المتاجر #التجارة_الإلكترونية #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. `4` شارات مرتبة على اليمين (`WooCommerce` · `TikTok Shop` · `EasyOrders` · `Google Sheets`) بإطار `#1C2E2C` تتدفق منها خطوط رفيعة بلون `#3EC8B7` من اليمين لليسار (`R→L`) نحو بطاقة مركزية بإطار `#FF8A68`. عنوان علوي `IBM Plex Sans Arabic Bold`: **«اربط قنواتك»** وتحته بلون `#FF8A68`: **«في شاشة واحدة»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S1_F1_026_tiktok-woo-easyorders-sync.md` to build and render the complete MaxP feature video (`60.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero distortion/glitch effects, zero spin/bounce.
3. Timeline (`60.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card showing multi-source orders flowing into one system + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–29.0s`): Implement `F026_D_WooCommerce_TwoWaySync` referencing `assets/raw-screens/raw_tiktok_woo_easyorders_sync.mp4` (`00:00–00:11`) showing `/orders/woocommerce-sync` with heavily blurred API keys.
   - Segment E (`29.0–40.0s`): Implement `F026_E_TikTokShop_And_EasyOrders` referencing `raw_tiktok_woo_easyorders_sync.mp4` (`00:11–00:22`) showing `/tiktok/shop` and `/products/import-easy-orders`.
   - Segment F (`40.0–50.0s`): Implement `F026_F_GoogleSheets_PlatformIntegrations` referencing `raw_tiktok_woo_easyorders_sync.mp4` (`00:22–00:32`) showing `/platform-integrations` Google Sheets tab.
   - Segment G (`50.0–57.0s`): Explicit Limit (`الحد الصريح`) Night card explicitly stating Shopify direct sync is Coming Soon (NOT live yet), listing the 4 active integrations, plus "حساب مجاني بدون بطاقة".
   - Segment H (`57.0–60.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"ربط"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: CRITICAL — NEVER claim Shopify live sync (strictly Coming Soon). Only approved numbers `4` and `2` (plus `AST-01` 12s) in copy. Zero prices, zero trial-day claims, zero refund/promise claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands. Blur all API keys, secrets, tokens, emails, and phone numbers.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S1_F1_026_tiktok-woo-easyorders-sync_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
