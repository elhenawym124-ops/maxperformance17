# T8 — جولة شركات الشحن والأسطول من بوابة التاجر حتى التسويات (Shipping, 3PL & Fleet Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T8` — `S2_T8_shipping-3pl-fleet-tour` |
| **الموسم (Season)** | **الموسم الثاني (`Season 2`)** — جولات القطاعات والعمليات المتقدمة |
| **الشريحة المستهدفة (Segment)** | شركات الشحن والتوصيل (3PL) والتجار أصحاب أساطيل المناديب الذين يديرون بوابة العملاء والتسعير والمخزن الرئيسي وتوزيع المناديب وتسويات الـ COD ومرتبات المناديب |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_t8_shipping_client.mp4` · `raw_t8_rate_cards.mp4` · `raw_t8_hub_receive.mp4` · `raw_t8_auto_assign.mp4` · `raw_t8_courier_portal.mp4` · `raw_t8_settlements_payroll.mp4` |
| **المسارات والواجهات الحقيقية** | `/shipping-client` ← `/shipping-ops/rate-cards` ← `/shipping-ops/hub-receive` (`باركود وفرق الوزن`) ← `/shipping-ops/auto-assign` ← `/courier-portal` و`courier-mobile` ← `/shipping-ops/settlements` و`/shipping/courier-payroll` |
| **الجملة الختامية المقفلة** | «من باب التاجر لتسوية المندوب. شحنة واحدة.» |
| **الأرقام المعتمدة فقط** | `6` محطات تشغيل أسطول · `12` ثانية (`AST-01`) — صفر نسب مئوية مخترعة |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`اسطول`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T8` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري سريع وواضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`3PL Full Cycle` — الأساسية) | ربط التاجر والمخزن والمندوب والتسوية في دورة واحدة | من بوابة التاجر لتسوية المندوب. نظام واحد. | <span dir="rtl">من التاجر <span style="color:#FF8A68">لتسوية المندوب</span></span> | مسار نقطي أفقي من 6 عقد بلون `#1C2E2C` يضيء خط `#FF8A68` عبره `R→L` في `0.35s` من «تاجر» إلى «تسوية» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Weight & Dispatch Leak`) | كشف فرق الوزن والتوزيع العشوائي على المناديب | فرق وزن وتوزيع مناديب بالورقة والقلم؟ | <span dir="rtl">باركود وتوزيع <span style="color:#3EC8B7">تلقائي لايف</span></span> | شعاع باركود `2px #E2603F` يمسح `R→L` ليكشف بطاقة توزيع تلقائي وموبايل المندوب بلون `#3EC8B7` · `single_click @ 0.5s`. |
| **Hook C** (`COD & Payroll Chaos`) | فوضى تسويات التجار وعمولات المناديب آخر الأسبوع | تسويات التجار وحسابات المناديب بتاخد يوم كامل؟ | <span dir="rtl">تسوياتك ومرتباتك <span style="color:#FF8A68">متقفلة لايف</span></span> | بطاقة تحصيل مندوب يميناً تتصل بخط hairline `#E2603F` ينسحب `R→L` إلى بطاقتي التسويات والرواتب يساراً · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | من بوابة التاجر لتسوية المندوب. نظام واحد. | من التاجر لتسوية المندوب | `HookCard` (A/B/C) على `#081110` | مسار 6 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Shipping_Client` | `3.0` | `15.0` | الدورة بتبدأ من التاجر نفسه في `/shipping-client`. بوابة خاصة بيدخل عليها شحناته بسهولة. يطبع البوليصة ويتابع كل طرد لحظة بلحظة. من غير ما يكلمك كل ساعة يسأل. | 1 · بوابة التاجر | `raw_t8_shipping_client.mp4` (`/shipping-client`) + شريط تقدم `R→L` (`1/6`) + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على إنشاء شحنة جديدة · `swoosh_200ms @ 3.0s` · `single_click @ 10.0s` |
| `S03_Rate_Cards` | `18.0` | `14.0` | وكل تاجر ليه شرائح تسعيره في `/shipping-ops/rate-cards`. حسب المحافظة والوزن وطريقة التحصيل. النظام بيحسب تكلفة الشحن أوتوماتيك بدون جدال. مفيش شيتات تسعير متفرقة بين الموظفين. | 2 · بطاقات الأسعار | `raw_t8_rate_cards.mp4` (`/shipping-ops/rate-cards`) + `AST-03` | `RTL Slide` (`200ms`) · تظليل صفوف المحافظات والأوزان بمسح `R→L` بلون `#3EC8B7` · `soft_tick @ 25.0s` |
| `S04_Hub_Receive` | `32.0` | `16.0` | الطرد وصل المخزن الرئيسي؟ نفتح `/shipping-ops/hub-receive`. بتسحب الباركود وتوزن الطرد على الميزان. لو فيه فرق وزن النظام بيكشفه فوراً. ويعدّل حساب الشحنة قبل ما تخرج للتسليم. | 3 · استلام وفرق وزن | `raw_t8_hub_receive.mp4` (`/shipping-ops/hub-receive` — مسح باركود + فرق الوزن) + `AST-03` | انتقال `RTL Whip` (`200ms`) · شعاع باركود `2px #E2603F` يمسح `R→L` في `10f` + إبراز فرق الوزن · `swoosh_200ms @ 32.0s` · `soft_tick @ 41.0s` |
| `S05_Auto_Assign` | `48.0` | `15.0` | بدل الفرز اليدوي نفتح `/shipping-ops/auto-assign`. النظام بيوزع الشحنات تلقائياً على المناديب. حسب المنطقة والقدرة الاستيعابية لكل مندوب. في ثواني الشيتات بتتحول لمسارات جاهزة. | 4 · توزيع تلقائي | `raw_t8_auto_assign.mp4` (`/shipping-ops/auto-assign`) + `AST-04` | انتقال `2f white flash` (`0.08`) · `AST-04` ينقر تشغيل التوزيع التلقائي فتضيء شارات المناديب `#0F8A5F` · `single_click @ 55.0s` |
| `S06_Courier_Portal` | `63.0` | `15.0` | والمندوب في الشارع شغال على `/courier-portal` و`courier-mobile`. قدامه مساره وأرقام العملاء ومبلغ التحصيل. يسجّل التسليم أو التأجيل لحظياً من موبايله. وكل تحديث بيسمّع عندك وعند التاجر فوراً. | 5 · بوابة وموبايل المندوب | `raw_t8_courier_portal.mp4` (`/courier-portal` + عرض `courier-mobile` مؤطّر) + `AST-04` | `RTL Slide` (`200ms`) · إطار هاتف `courier-mobile` ينزلق `R→L` بشارة تسليم `#0F8A5F` · `single_click @ 71.0s` |
| `S07_Settlements_Payroll` | `78.0` | `16.0` | ومع نهاية اليوم كله بيتقفل بأرقام واضحة. `/shipping-ops/settlements` بيجهز تسوية كل تاجر بالتحصيل. و`/shipping/courier-payroll` بيحسب عمولات ومرتبات المناديب. كل شحنة متقفلة من أولها لآخرها. | 6 · التسويات ومرتبات المناديب | `raw_t8_settlements_payroll.mp4` (`/shipping-ops/settlements` + `/shipping/courier-payroll`) + `AST-03` | انتقال `2f white flash` (`0.08`) · أرقام التسوية والرواتب `tabular-nums` تستقر `1.20 -> 1.00` + خط `1px #E2603F` `R→L` · `clean_coin @ 86.0s` |
| `S08_Closing_Manifesto` | `94.0` | `8.0` | من باب التاجر لتسوية المندوب. شحنة واحدة. ابدأ بحساب مجاني بدون بطاقة. واكتب كلمة «اسطول» في التعليقات. | اكتب كلمة اسطول | شريط الـ 6 محطات كامل مضاء `#3EC8B7` على `#081110` مع إبراز الجملة الختامية و`اسطول` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر الست محطات · `soft_tick @ 96.0s, 99.0s` |
| `S09_EndCard` | `102.0` | `3.0` | — | اكتب «اسطول» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | من بوابة التاجر لتسوية المندوب. نظام واحد. | من التاجر لتسوية المندوب | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 6 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Context` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | تشغيل شحن متكامل | **`AST-01` (`12.0s` المونتاج الثابت)** | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` المقفلة `R→L` بدون لوجو |
| `R03_Client_Rates_Hub` | `15.0` | `11.0` | التاجر يدخّل طرده في `/shipping-client` حسب `/shipping-ops/rate-cards`. و`/shipping-ops/hub-receive` يكشف فرق الوزن بالباركود. | بوابة وتسعير وفرق وزن | قصّ `9:16` لـ `raw_t8_shipping_client.mp4` + `raw_t8_rate_cards.mp4` + `raw_t8_hub_receive.mp4` | `RTL Slide` (`200ms`) · شعاع باركود `#E2603F` `R→L` · `single_click @ 20.0s` |
| `R04_AutoAssign_Courier` | `26.0` | `12.0` | `/shipping-ops/auto-assign` يوزع على المناديب تلقائياً. والمندوب يحدّث التسليم من `/courier-portal` و`courier-mobile`. | توزيع وموبايل المندوب | قصّ `9:16` لـ `raw_t8_auto_assign.mp4` + `raw_t8_courier_portal.mp4` + `AST-04` | `RTL Whip` (`200ms`) · تحديث شارة التسليم `#0F8A5F` · `swoosh_200ms @ 26.0s` · `soft_tick @ 34.0s` |
| `R05_Settlements_Payroll` | `38.0` | `11.0` | وآخر اليوم تقفل `/shipping-ops/settlements` للتجار. و`/shipping/courier-payroll` لعمولات ومرتبات المناديب. | تسويات ومرتبات المناديب | قصّ `9:16` لـ `raw_t8_settlements_payroll.mp4` + `AST-03` | أرقام التسويات `tabular-nums` + خط `1px #E2603F` `R→L` · `clean_coin @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | من باب التاجر لتسوية المندوب. شحنة واحدة. اكتب «اسطول» لحساب مجاني بدون بطاقة. | اكتب كلمة اسطول | بطاقة الجملة الختامية على `#081110` + إبراز `اسطول` بلون `#FF8A68` | خط `R→L` نهائي · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «اسطول» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. مسح الباركود في `/shipping-ops/hub-receive` يعمل بقارئ الباركود المتصل أو الإدخال المباشر، وإدخال الوزن الفعلي يعتمد على قراءة الميزان المسجّلة؛ جميع الشحنات والأسعار في اللقطات هي بيانات ديمو تجريبية.
> 2. التحويلات البنكية الفعلية لتسويات التجار ومرتبات المناديب تُنفّذ عبر قنوات الصرف الخاصة بشركة الشحن، بينما يتولى MaxP حساب التسويات والعمولات وكشوف الحساب بدقة داخل `/shipping-ops/settlements` و`/shipping/courier-payroll`.
> 3. لا يُعرض أي ادعاء بنسبة توفير محددة في الوقود أو الوقت، وممنوع ذكر أسعار أو فترات تجربة بالأيام أو وعود ضمان أو تصدير PDF/Excel غير مفعّل.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** كل أسماء التجار، المناديب، العملاء المستلمين، أرقام الهواتف، وعناوين الشوارع يجب أن تكون من **حساب 3PL ديمو وهمي 100%** مع تطبيق `Blur (12px)` على أرقام الهواتف والعناوين التفصيلية وبيانات التحويل البنكي. أخفِ مؤشر النظام (`OS Cursor`).

1. **`raw_t8_shipping_client.mp4` (`18–22s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/shipping-client`**، أظهر لوحة التاجر، أنشئ شحنة تجريبية جديدة وأظهر ظهور رقم البوليصة في قائمة الشحنات.
2. **`raw_t8_rate_cards.mp4` (`15–20s`):**
   - افتح **`/shipping-ops/rate-cards`**، استعرض جدول بطاقات الأسعار المقسّم بالمحافظات والوزن الأساسي والوزن الإضافي (بيانات ديمو تجريبية بدون ذكر أسعار اشتراك MaxP).
3. **`raw_t8_hub_receive.mp4` (`20–25s`):**
   - افتح **`/shipping-ops/hub-receive`**، أدخل/امسح باركود طرد تجريبي وأدخل الوزن الفعلي لإظهار تنبيه **فرق الوزن** وحساب التعديل فوراً.
4. **`raw_t8_auto_assign.mp4` (`18–22s`):**
   - افتح **`/shipping-ops/auto-assign`**، أظهر قائمة الشحنات الجاهزة للتوزيع وانقر التوزيع التلقائي لتسند كل شحنة لمندوب منطقتها.
5. **`raw_t8_courier_portal.mp4` (`18–22s`):**
   - افتح **`/courier-portal`** (ولقطة واجهة الهاتف **`courier-mobile`** بحجم موبايل نظيف)، أظهر قائمة تسليمات المندوب التجريبي وتحديث حالة شحنة إلى «تم التسليم».
6. **`raw_t8_settlements_payroll.mp4` (`20–25s`):**
   - **الجزء A:** افتح **`/shipping-ops/settlements`** وأظهر كشف تسوية تاجر تجريبي بمبالغ التحصيل والرسوم والصافي.
   - **الجزء B:** افتح **`/shipping/courier-payroll`** وأظهر كشف عمولات ومرتبات المناديب بناءً على الشحنات المسلّمة.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T8_Shot01_Client_Portal_To_RateCards
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Night Petrol #3EC8B7, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t8_shipping_client.mp4 + ../../assets/raw-screens/raw_t8_rate_cards.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Zoom 1.00 -> 1.10 on shipment creation confirmation in `/shipping-client`, followed by 200ms RTL Slide into zone rows in `/shipping-ops/rate-cards`.
SUBJECT: Merchant shipment entry generating a tracking ID, then matching automatically against zone/weight rate-card rows.
MOTION: AST-04 24px #E2603F ring cursor clicks create shipment; 1px #3EC8B7 rule sweeps R->L across the active rate-card tier in 14f ease-maxp.
CONSTRAINTS: Blur merchant phone and recipient address 12px, tabular-nums on tracking IDs and weights, zero OS cursor, zero faces, zero #9F59FF or #F5D48A.
AUDIO: single_click on shipment create, swoosh_200ms on RTL Slide, soft_tick on rate tier lock.
```

```text
SHOT: T8_Shot02_Hub_Barcode_Scan_Weight_Diff
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t8_hub_receive.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked macro crop on `/shipping-ops/hub-receive` barcode input and weight-variance comparison badge.
SUBJECT: Parcel barcode scanned at the hub revealing declared weight vs. actual scale weight with variance highlighted in `#E2603F`.
MOTION: Crisp 2px #E2603F scanner beam sweeps R->L across the barcode in 10f; weight-difference pill pops via AST-03 (tabular-nums) with zero bounce.
CONSTRAINTS: Strict R->L scanner wipe, zero OS cursor, zero RGB Glitch, zero invented %.
AUDIO: swoosh_200ms on barcode pass, soft_tick on weight-diff flag.
```

```text
SHOT: T8_Shot03_AutoAssign_To_Courier_Mobile
PALETTE: Day #F4F6F5 transitioning via RTL Slide into crisp framed `courier-mobile` viewport on Night #081110 canvas
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t8_auto_assign.mp4 + ../../assets/raw-screens/raw_t8_courier_portal.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Punch 1.00 -> 1.08 on Auto-Assign execution in `/shipping-ops/auto-assign`, then clean RTL Slide revealing the framed `courier-mobile` screen with `#1C2E2C` hairline bezel.
SUBJECT: Zone-based courier assignment badges turning active (#0F8A5F), syncing directly into the courier's delivery screen.
MOTION: AST-04 clicks Auto-Assign; assigned courier badges fill `#013735` sequentially R->L in 12f; framed mobile viewport glides R->L into place as delivery status turns `#0F8A5F`.
CONSTRAINTS: Blur courier phone and customer street address 12px, zero OS cursor, zero faces, zero spin/bounce.
AUDIO: single_click on auto-assign and delivery mark, swoosh_200ms on mobile viewport slide.
```

```text
SHOT: T8_Shot04_Settlements_Payroll_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t8_settlements_payroll.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on net settlement and courier payroll summary figures, then locked center frame for closing manifesto and AST-02.
SUBJECT: `/shipping-ops/settlements` and `/shipping/courier-payroll` totals in IBM Plex Mono tabular-nums, followed by "من باب التاجر لتسوية المندوب. شحنة واحدة." and AST-02 End Card with keyword "اسطول".
MOTION: Totals settle 1.20 -> 1.00 in 6f with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card, then AST-02 executes its exact 3.0s choreography.
CONSTRAINTS: Logo ONLY inside final 3.0s AST-02, zero prices, zero invented %, zero emojis, zero faces.
AUDIO: clean_coin on settlement settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `منظومة شركات الشحن وأساطيل المناديب في MaxP: من بوابة التاجر وفرق الوزن إلى التوزيع التلقائي والتسويات`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  من باب التاجر لتسوية المندوب. شحنة واحدة.
  في MaxP يدخل التاجر شحناته من /shipping-client وفق شرائح /shipping-ops/rate-cards، ويكشف المخزن فرق الوزن بالباركود في /shipping-ops/hub-receive.
  ثم يوزّع /shipping-ops/auto-assign الطرود على المناديب عبر /courier-portal وcourier-mobile، وتُغلق الحسابات في /shipping-ops/settlements و/shipping/courier-payroll.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «اسطول» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «اسطول»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة شركات الشحن وأساطيل المناديب الكاملة:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T8
  ابدأ بضبط /shipping-ops/rate-cards وجرّب /shipping-client و/shipping-ops/hub-receive و/shipping-ops/auto-assign حتى التسويات والرواتب.
  ```
- **الهاشتاجات:**
  `#MaxP #شركات_الشحن #إدارة_الأسطول #لوجستيات_3PL #توزيع_المناديب #تسويات_الشحن #نظام_شحن`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) يتوسطها مسار `RTL (R→L)` مضيء باللون `#FF8A68` يربط باركود شحنة وميزان وزن يميناً بإطار `courier-mobile` ومؤشر تسوية مالي (`IBM Plex Mono`) يساراً، وفوق المسار عنوان أبيض جريء: `من التاجر` وتحته بلون `#FF8A68`: `لتسوية المندوب` بدون وجوه أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce Season 2 Full-Cycle Authority Tour `T8` (`S2_T8_shipping-3pl-fleet-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T8-shipping-3pl-fleet-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_t8_shipping_client.mp4`, `raw_t8_rate_cards.mp4`, `raw_t8_hub_receive.mp4`, `raw_t8_auto_assign.mp4`, `raw_t8_courier_portal.mp4`, `raw_t8_settlements_payroll.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for waybills, weights, settlements, and URLs.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact contiguous `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) barcode scan beam, courier-mobile reveal, and settlement underline using `AST-04` 24px Persimmon ring cursor (blur merchant/recipient/courier PII 12px; hide OS cursor).
5. Preserve the exact closing line «من باب التاجر لتسوية المندوب. شحنة واحدة.» and finish with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة اسطول — حساب مجاني بدون بطاقة» (`اسطول` in `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Truth & Brand Guardrails: ZERO prices, ZERO 14-day trial claims, ZERO guarantees, ZERO invented percentages, ZERO `/register/merchant`, ZERO `#9F59FF`/`#F5D48A`, ZERO RGB Glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_T8_shipping-3pl-fleet-tour_16x9_v1.mp4`
   - `output/S2_T8_shipping-3pl-fleet-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_T8_shipping-3pl-fleet-tour_1x1_v1.mp4`
```
