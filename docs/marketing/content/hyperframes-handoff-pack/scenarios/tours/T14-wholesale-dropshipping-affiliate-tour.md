# T14 — جولة تجارة الجملة والدروبشيبنج والأفلييت الكاملة (Wholesale, Dropshipping & Affiliate Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-02..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T14` — `S3_F1_T14_wholesale-dropshipping-affiliate-tour` |
| **الشريحة المستهدفة (Segment)** | تجار الجملة والموردون والموزعون وأصحاب شبكات الدروبشيبنج والتسويق بالعمولة الذين يديرون قوائم الأسعار والمديونيات والمخزون والعمولات بالدفاتر والمكالمات |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `t14_01_wholesale_price_lists.mp4` · `t14_02_wholesale_portal.mp4` · `t14_03_wholesale_debts.mp4` · `t14_04_merchant_portal.mp4` · `t14_05_affiliates_amazon.mp4` |
| **المسارات والواجهات الحقيقية** | `/wholesale/price-lists` ← `/wholesale-portal` (الطلب الذاتي لتاجر B2B) ← `/wholesale/debts` (أعمار الديون + تذكيرات واتساب) ← `/merchant-portal` (مزامنة مخزون الدروبشيبنج) ← `/affiliates/dashboard` و`/amazon-affiliate/products` |
| **الجملة الختامية المقفلة** | «بوابة للجملة، بوابة للمورد، وبوابة للمسوّق. كل قنوات التوزيع في منصة واحدة.» |
| **الأرقام المعتمدة فقط** | `5` محطات توزيع · `12` ثانية *(ممنوع أي نسب عمولة ثابتة مخترعة أو أرقام أسعار أو وعود عائد)* |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`جملة`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T14` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري مباشر (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Three Portals One Core` — الأساسية) | توحيد الجملة والمورد والمسوّق في منظومة واحدة | جملة ودروبشيبنج وأفلييت. في نفس المنصة. | <span dir="rtl">قنوات التوزيع <span style="color:#FF8A68">في منصة واحدة</span></span> | مسار نقطي أفقي من 5 عقد بلون `#1C2E2C` يضيء خط `#FF8A68` عبره `R→L` في `0.35s` من «قوائم الأسعار» إلى «الأفلييت» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Zero Phone Orders`) | إنهاء مكالمات تجار الجملة والمديونيات المنسية | تاجر الجملة يطلب بنفسه. والمديونية بتفكّره أوتوماتيك. | <span dir="rtl">طلب ذاتي <span style="color:#3EC8B7">وتحصيل منظم</span></span> | بطاقتان على `#0E1A19`: يميناً بوابة `/wholesale-portal` ويساراً أعمار الديون وتذكير واتساب في `/wholesale/debts`؛ خط `#E2603F` يربطهما `R→L` مع `single_click @ 0.5s`. |
| **Hook C** (`Live Inventory Sync`) | مزامنة مخزون المورد مع التجار والمسوقين | مخزونك بيتزامن لحظياً مع كل تاجر ومسوّق. | <span dir="rtl">مخزون المورد <span style="color:#FF8A68">متزامن لحظياً</span></span> | شريط مزامنة مخزون ينسحب `R→L` بلون `#3EC8B7` من `/merchant-portal` إلى `/affiliates/dashboard` على `#081110` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | جملة ودروبشيبنج وأفلييت. في نفس المنصة. | قنوات التوزيع في منصة واحدة | `HookCard` (A/B/C) على `#081110` | مسار 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Station1_PriceLists` | `3.0` | `18.0` | نبدأ من المحطة الأولى: `/wholesale/price-lists`. بتبني قوائم أسعار مخصصة لكل شريحة تجار. أسعار الجملة ونصف الجملة والموزعين متفرقة وواضحة. مفيش غلطة سعر في فاتورة أو رسالة واتساب. | 1 · قوائم أسعار الجملة | `t14_01_wholesale_price_lists.mp4` (`/wholesale/price-lists`) + شريط تقدم `R→L` (1/5) | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على جدول الشرائح وقوائم الأسعار · `swoosh_200ms @ 3.0s` |
| `S03_Station2_WholesalePortal` | `21.0` | `18.0` | المحطة التانية: بوابة تاجر الجملة `/wholesale-portal`. التاجر بيدخل يشوف المنتجات بأسعاره المخصصة بس. بيجمع طلبيته بالكراتين والكميات ويبعتها بنفسه. طلبات B2B بتوصلك منظمة من غير مكالمات طويلة. | 2 · طلب ذاتي B2B | `t14_02_wholesale_portal.mp4` (`/wholesale-portal`) + `AST-04` | `RTL Slide` (`200ms`) · `AST-04` يحدد كميات التاجر وينقر «إرسال الطلب» · شارة `#0F8A5F` تكتمل `R→L` · `single_click @ 32.0s` |
| `S04_Station3_Debts_Aging` | `39.0` | `19.0` | المحطة التالتة: المديونيات في `/wholesale/debts`. شرائح أعمار الديون `Aging Buckets` قدامك بالأرقام. مين عليه دفعة قريبة ومين متأخر في التحصيل. وتذكيرات الاستحقاق بتتبعت تلقائياً على واتساب في ميعادها. | 3 · أعمار الديون والتذكير | `t14_03_wholesale_debts.mp4` (`/wholesale/debts` — Aging Buckets + تذكير واتساب) + `AST-03` + `AST-04` | انتقال `2f white flash` (`0.08`) · إبراز أعمدة `Aging Buckets` بـ `tabular-nums` وشارة إرسال تذكير واتساب `R→L` · `clean_coin @ 52.0s` |
| `S05_Station4_MerchantPortal` | `58.0` | `18.0` | المحطة الرابعة: بوابة المورد `/merchant-portal`. شغال دروبشيبنج مع تجار ومتاجر مرتبطة؟ المورد بيحدّث الكميات في بوابته الخاصة. والمخزون بيتزامن فوراً عشان محدش يبيع قطعة خلصانة. | 4 · مزامنة مخزون المورد | `t14_04_merchant_portal.mp4` (`/merchant-portal`) + `AST-04` | `RTL Whip` (`200ms`) · تحديث كمية المخزون + خط مزامنة `#3EC8B7` يتحرك `R→L` · `single_click @ 66.0s` · `soft_tick @ 71.0s` |
| `S06_Station5_Affiliates_Amazon` | `76.0` | `18.0` | والمحطة الخامسة: التسويق بالعمولة. من `/affiliates/dashboard` المسوّق بيتابع روابطه وعمولاته لحظياً. ومع `/amazon-affiliate/products` بتدير منتجات وروابط أفلييت أمازون. شبكة توزيع كاملة شغالة تحت لوحة تحكم واحدة. | 5 · الأفلييت وأفلييت أمازون | `t14_05_affiliates_amazon.mp4` (`/affiliates/dashboard` + `/amazon-affiliate/products`) + `AST-03` | انتقال `2f white flash` (`0.08`) · أرقام طلبات وعمولات المسوق تستقر `tabular-nums` + مسح `R→L` لمنتجات أمازون · `soft_tick @ 85.0s, 90.0s` |
| `S07_Closing_Manifesto` | `94.0` | `8.0` | بوابة للجملة، بوابة للمورد، وبوابة للمسوّق. كل قنوات التوزيع في منصة واحدة. ابدأ بحساب مجاني بدون بطاقة واكتب «جملة». | اكتب كلمة جملة | شريط الـ 5 محطات مضاء `#3EC8B7` على `#081110` مع إبراز كلمة `جملة` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر المحطات الخمس · `soft_tick @ 96.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «جملة» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | جملة ودروبشيبنج وأفلييت. في نفس المنصة. | قنوات التوزيع في منصة واحدة | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_PriceLists_B2BPortal` | `3.0` | `12.0` | بتجهز شرائح الأسعار في `/wholesale/price-lists`. وتاجر الجملة يطلب بنفسه من `/wholesale-portal`. | أسعار وبوابة B2B | قصّ `9:16` لـ `t14_01_wholesale_price_lists.mp4` + `t14_02_wholesale_portal.mp4` + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · `RTL Slide` (`200ms`) · `single_click @ 10.0s` |
| `R03_Debts_WhatsApp` | `15.0` | `11.0` | في `/wholesale/debts` أعمار الديون قدامك. وتذكيرات الاستحقاق بتتبعت تلقائياً على واتساب. | أعمار الديون وتذكير | قصّ `9:16` لـ `t14_03_wholesale_debts.mp4` + `AST-03` | انتقال `2f white flash` (`0.08`) · أرقام `tabular-nums` + تذكير واتساب `R→L` · `clean_coin @ 22.0s` |
| `R04_Merchant_Dropship` | `26.0` | `11.0` | المورد بيدخل `/merchant-portal` يحدّث كمياته. ومخزون الدروبشيبنج بيتزامن لحظياً مع المتاجر. | مزامنة مخزون المورد | قصّ `9:16` لـ `t14_04_merchant_portal.mp4` + `AST-04` | `RTL Whip` (`200ms`) · نبضة مزامنة `#3EC8B7` `R→L` · `soft_tick @ 32.0s` |
| `R05_Affiliates_Amazon` | `37.0` | `12.0` | والمسوّقين بيتابعوا عمولاتهم في `/affiliates/dashboard`. مع إدارة منتجات `/amazon-affiliate/products`. | لوحة الأفلييت وأمازون | قصّ `9:16` لـ `t14_05_affiliates_amazon.mp4` + `AST-03` | `RTL Slide` (`200ms`) · استقرار أرقام العمولات وخط `#E2603F` `R→L` · `soft_tick @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | كل قنوات التوزيع في منصة واحدة. اكتب «جملة» لحساب مجاني بدون بطاقة. | اكتب كلمة جملة | بطاقة الجملة الختامية على `#081110` + إبراز `جملة` `#FF8A68` | خط اتصال نهائي `R→L` · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «جملة» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. تذكيرات استحقاق المديونيات التلقائية عبر واتساب من `/wholesale/debts` تتطلب ربط قناة واتساب مفعّلة واستخدام قوالب رسائل معتمدة عند الإرسال خارج نافذة الـ 24 ساعة.
> 2. مزامنة مخزون الدروبشيبنج في `/merchant-portal` تعكس التحديثات المسجلة من المورد داخل المتاجر المرتبطة على منصة MaxP.
> 3. شاشات `/affiliates/dashboard` و`/amazon-affiliate/products` مخصصة لإدارة الروابط وتتبع الطلبات والعمولات والمنتجات المرتبطة بحساب الشريك — ممنوع تماماً ذكر أسعار أو فترات تجربة محددة بالأيام أو وعود ضمان أو نسب أرباح/عمولات مخترعة.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** كل أسماء التجار، الموردين، المسوّقين، أرقام الهواتف، الأرصدة المدينة، ومعرّفات حسابات أمازون يجب أن تكون من **حساب ديمو وهمي 100%** مع قناع `Blur (12px)` إضافي على أرقام الهواتف والبيانات البنكية ومعرّفات الشركاء. أخفِ مؤشر النظام (`OS Cursor`).

1. **`t14_01_wholesale_price_lists.mp4` (`18–24s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/wholesale/price-lists`**، اعرض قوائم أسعار الجملة المتدرجة لشرائح التجار التجريبيين وافتح تفاصيل قائمة أسعار واحدة.
2. **`t14_02_wholesale_portal.mp4` (`20–25s`):**
   - افتح **`/wholesale-portal`** بحساب تاجر جملة ديمو، اعرض الأسعار المخصصة له، أضف كميات جملة للسلة واضغط إرسال طلب B2B.
3. **`t14_03_wholesale_debts.mp4` (`20–26s`):**
   - افتح **`/wholesale/debts`**، اعرض بطاقات أعمار الديون (`Aging Buckets`) وجدول المديونيات، ثم أظهر إعداد أو إرسال تذكير الاستحقاق التلقائي عبر واتساب.
4. **`t14_04_merchant_portal.mp4` (`18–24s`):**
   - افتح **`/merchant-portal`** بحساب مورد ديمو، حدّث كمية المخزون لأحد المنتجات وأظهر شارة المزامنة مع المتاجر المرتبطة.
5. **`t14_05_affiliates_amazon.mp4` (`22–28s`):**
   - **الجزء A:** افتح **`/affiliates/dashboard`** وأظهر لوحة المسوّق والروابط والعمولات التجريبية بـ `tabular-nums`.
   - **الجزء B:** افتح **`/amazon-affiliate/products`** واستعرض قائمة منتجات وروابط أفلييت أمازون التجريبية.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T14_Shot01_Distribution_Five_Station_RTL_Rail
PALETTE: Night #081110 backdrop, Petrol #013735 / #3EC8B7, Persimmon #E2603F / #FF8A68, Hairline #1C2E2C
TOKENS: import ../../assets/tokens.css
REFERENCE: Persistent top progress rail overlaid across all 5 B2B/distribution stations in T14
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked architectural header bar inside top safe zone (16:9 top 32px; 9:16 top 180px).
SUBJECT: 5 minimalist nodes connected by a 2px hairline rail labeled Right-to-Left: "قوائم الأسعار" -> "بوابة الجملة" -> "المديونيات" -> "بوابة المورد" -> "الأفلييت".
MOTION: On each station entry, active 2px #E2603F bar fills R->L in 16f cubic-bezier(0.16, 1, 0.3, 1); completed nodes turn #3EC8B7; active node pulses once with a 1px ring.
CONSTRAINTS: Strict R->L direction, IBM Plex Sans Arabic Bold, letter-spacing normal, zero emojis, zero logo, zero purple/gold.
AUDIO: soft_tick on each station unlock.
```

```text
SHOT: T14_Shot02_PriceLists_To_B2B_SelfOrder
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t14_01_wholesale_price_lists.mp4 + ../../assets/raw-screens/t14_02_wholesale_portal.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.10 on tiered price-list table in `/wholesale/price-lists`, then 200ms RTL Slide into `/wholesale-portal` self-order checkout.
SUBJECT: Wholesale tier pricing rules flowing directly into dealer-facing B2B order submission.
MOTION: AST-04 24px #E2603F ring cursor hovers 6f over the submit B2B order button, clicks (scale 1.00 -> 0.84 -> 1.00 + 48px ring fade); #0F8A5F submitted badge fills R->L in 8f.
CONSTRAINTS: Blur dealer phone/tax ID 12px, zero OS cursor, zero faces, zero glitch.
AUDIO: swoosh_200ms on slide, single_click on B2B order submit.
```

```text
SHOT: T14_Shot03_DebtAging_WhatsAppReminder_To_SupplierSync
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Night Petrol #3EC8B7, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t14_03_wholesale_debts.mp4 + ../../assets/raw-screens/t14_04_merchant_portal.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Static focus on aging bucket cards and WhatsApp reminder status in `/wholesale/debts`, followed by 6f RTL Whip into `/merchant-portal` stock quantity update.
SUBJECT: Aging debt buckets with tabular-nums totals and automated WhatsApp due reminder badge, cutting to real-time dropshipping supplier inventory sync.
MOTION: AST-03 aging totals settle 1.20 -> 1.00 in 6f with 2px #E2603F highlight wiping R->L; RTL Whip lands on `/merchant-portal` where a 2px #3EC8B7 sync line sweeps R->L across updated stock counts in 12f.
CONSTRAINTS: Strict R->L wipe, blur dealer/supplier phone 12px, zero OS cursor, zero spin/bounce.
AUDIO: clean_coin on debt ledger settle, swoosh_200ms on whip, soft_tick on stock sync.
```

```text
SHOT: T14_Shot04_Affiliates_AmazonProducts_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t14_05_affiliates_amazon.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on affiliate commission telemetry in `/affiliates/dashboard`, quick RTL pan to `/amazon-affiliate/products` catalog cards, then locked center frame for closing manifesto and AST-02.
SUBJECT: Affiliate dashboard figures in IBM Plex Mono tabular-nums and Amazon affiliate product cards, followed by "بوابة للجملة، بوابة للمورد، وبوابة للمسوّق. كل قنوات التوزيع في منصة واحدة." and AST-02 End Card with keyword "جملة".
MOTION: Commission counter settles 1.20 -> 1.00 in 6f with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card lighting all 5 nodes R->L, then AST-02 executes exact 3.0s choreography.
CONSTRAINTS: Logo appears ONLY inside final 3.0s AST-02; zero prices; zero invented %; zero emojis.
AUDIO: soft_tick on affiliate & manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `منظومة الجملة والدروبشيبنج والأفلييت في MaxP: قوائم الأسعار، بوابة B2B، أعمار الديون بتذكير واتساب، ومزامنة الموردين`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  بوابة للجملة، بوابة للمورد، وبوابة للمسوّق. كل قنوات التوزيع في منصة واحدة.
  في MaxP تضبط قوائم أسعار الجملة المتدرجة وتفتح لتجارك بوابة الطلب الذاتي (/wholesale-portal)، مع متابعة أعمار الديون وتذكيرات الاستحقاق التلقائية عبر واتساب من /wholesale/debts.
  والموردون يزامنون المخزون لحظياً عبر /merchant-portal، بينما يتابع المسوّقون روابطهم وعمولاتهم ومنتجات أفلييت أمازون من لوحة واحدة.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «جملة» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «جملة»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة الجملة والدروبشيبنج والتسويق بالعمولة:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T14
  ابدأ بإنشاء قوائم الأسعار في /wholesale/price-lists وجرّب /wholesale-portal و/wholesale/debts و/merchant-portal و/affiliates/dashboard.
  ```
- **الهاشتاجات:**
  `#MaxP #تجارة_الجملة #بوابة_B2B #دروبشيبنج #التسويق_بالعمولة #أفلييت #إدارة_الموردين`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بفاصل hairline `#1C2E2C`: يميناً نص أبيض جريء `قنوات التوزيع` وتحته بلون `#FF8A68` `في منصة واحدة`، ويساراً تركيبة نظيفة مترابطة بمسار `RTL (R→L)` بلون `#3EC8B7` بين بطاقة بوابة الجملة `B2B` وأعمار الديون وبوابة المورد ولوحة الأفلييت (`IBM Plex Mono tabular-nums`) بدون أي وجوه بشرية أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Full-Cycle Authority Tour `T14` (`S3_F1_T14_wholesale-dropshipping-affiliate-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T14-wholesale-dropshipping-affiliate-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-02` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `t14_01_wholesale_price_lists.mp4`, `t14_02_wholesale_portal.mp4`, `t14_03_wholesale_debts.mp4`, `t14_04_merchant_portal.mp4`, `t14_05_affiliates_amazon.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for aging buckets, stock counts, commissions, and routes.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) rail progression, B2B self-order click, aging bucket telemetry + WhatsApp reminder highlight, supplier inventory sync pulse, and affiliate/Amazon reveal using `AST-04` 24px Persimmon ring cursor (blur dealer/partner PII 12px; hide OS cursor).
5. Preserve the exact closing line «بوابة للجملة، بوابة للمورد، وبوابة للمسوّق. كل قنوات التوزيع في منصة واحدة.» and finish with `AST-02` (`3.0s` End Card) featuring `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة جملة — حساب مجاني بدون بطاقة» (`جملة` highlighted `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Guardrails: ZERO prices, ZERO trial-day claims, ZERO guarantees, ZERO invented percentages or commission rates, ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S3_F1_T14_wholesale-dropshipping-affiliate-tour_16x9_v1.mp4`
   - `output/S3_F1_T14_wholesale-dropshipping-affiliate-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S3_F1_T14_wholesale-dropshipping-affiliate-tour_1x1_v1.mp4`
```
