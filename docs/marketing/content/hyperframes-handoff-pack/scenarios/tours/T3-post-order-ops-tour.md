# T3 — جولة تشغيل ما بعد الأوردر: التجهيز والشحن والمرتجعات والتسوية (Post-Order Ops Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T3` — `S3_F1_T3_post-order-ops-tour` |
| **الشريحة المستهدفة (Segment)** | مديرو التشغيل والمخازن وأصحاب المتاجر الذين يعانون من أخطاء التجهيز وتشتت المناديب والمرتجعات وتسوية الشحن |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_preparation_qc.mp4` · `tour_04_shipping_ops.mp4` · `raw_shipping_couriers_settle.mp4` · `raw_returns_and_pnl.mp4` |
| **المسارات والواجهات الحقيقية** | `/orders/preparation` (`Checklist فحص الجودة`) ← `/shipping-ops` ← `/shipping/couriers` ← `/returns` ← `/shipping-settlement` |
| **الجملة الختامية المقفلة** | «اللي بيحصل بعد ما العميل يقول تم.» |
| **الأرقام المعتمدة فقط** | `100` طلب · `3` كليكات · `12` ثانية |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`تشغيل`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T3` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري واضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`After Yes` — الأساسية) | الحقيقة التشغيلية بعد تأكيد العميل | الشغل الحقيقي بيبدأ بعد «تم». شوف إزاي. | <span dir="rtl">بعد كلمة <span style="color:#FF8A68">«تم»</span></span> | شارة «تم» بلون `#0F8A5F` يميناً يتفرع منها خط `#FF8A68` يتحرك `R→L` إلى 5 نقاط تشغيل (تجهيز ← شحن ← مناديب ← مرتجع ← تسوية) · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`QC Angle`) | منع خطأ التغليف والمقاس الغلط | غلط في مقاس واحد بيضيع شحنة كاملة. | <span dir="rtl">فحص جودة <span style="color:#3EC8B7">قبل الشحن</span></span> | قائمة `Checklist فحص الجودة` مصغرة على `#0E1A19` تنرسم فيها 3 علامات صح `#45C28E` بالتتابع `R→L` · `single_click @ 0.5s`. |
| **Hook C** (`Settlement Pain`) | ضبط حساب شركات الشحن والمرتجعات | فلوسك عند شركة الشحن. عارفها بالمليم؟ | <span dir="rtl">حساب الشحن <span style="color:#FF8A68">بالمليم قدامك</span></span> | بطاقة تسوية `#0E1A19` يمسحها شعاع `#E2603F` `R→L` ليظهر صف التسوية مطابقاً بعلامة `#45C28E` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | الشغل الحقيقي بيبدأ بعد «تم». شوف إزاي. | بعد كلمة «تم» | `HookCard` (A/B/C) على `#081110` | شريط تشغيل 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Prep_QC` | `3.0` | `19.0` | أول محطة بعد التأكيد: التجهيز والفحص. ندخل `/orders/preparation` على شاشة المخزن. الموظف بيراجع `Checklist فحص الجودة` بند ببند. المقاس واللون والعدد قبل قفل الكرتونة. عشان مفيش أوردر يطلع غلط. | Checklist فحص الجودة | `raw_preparation_qc.mp4` (`/orders/preparation` — التعليم على بنود `Checklist فحص الجودة`) + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · `RTL Slide` (`200ms`) · نقرات `AST-04` على بنود الفحص وتحولها إلى `#0F8A5F` · `single_click @ 10.0s, 13.5s, 17.0s` |
| `S03_Shipping_Ops` | `22.0` | `18.0` | خلص الفحص؟ نروح على `/shipping-ops`. هنا مركز تشغيل الشحن بالكامل. تجهيز البوليصة وتجميع الشحنات بالباركود. كل شحنة خارجة معروف وقتها وحالتها. من غير ما تسأل المخزن على الواتساب. | تشغيل الشحن والباركود | `tour_04_shipping_ops.mp4` (`/shipping-ops` — لوحة الشحنات والباركود) | انتقال `RTL Whip` (`200ms`) · شعاع `#E2603F` (`2px`) يمسح الباركود `R→L` في `10f` · `swoosh_200ms @ 22.0s` · `soft_tick @ 31.0s` |
| `S04_Couriers` | `40.0` | `17.0` | ولو عندك مناديبك أو شركات متعددة. افتح `/shipping/couriers` وتابع التوزيع. مين المندوب اللي شايل الشحنة. وإيه اللي اتسلم وإيه اللي لسه في الطريق. كله متحدث في شاشة واحدة. | متابعة المناديب | `raw_shipping_couriers_settle.mp4` (الجزء 1: `/shipping/couriers` — قائمة المناديب وحالات التسليم) + `AST-04` | انتقال `2f white flash` (`0.08`) · زووم `1.00 -> 1.12` على بطاقة المندوب وحالة العهدة · `single_click @ 48.0s` |
| `S05_Returns` | `57.0` | `17.0` | طب لو شحنة رجعت من عميل؟ بندخل على `/returns` مش نسيبها تايهة. بتسجل سبب المرتجع وتستلم القطعة للمخزن. رصيد المخزن بيتحدث تلقائياً قدامك. عشان مفيش بضاعة تضيع في النص. | إدارة المرتجعات | `raw_returns_and_pnl.mp4` (الجزء 1: `/returns` — تسجيل وفحص مرتجع وإرجاعه للمخزن) + `AST-04` | انتقال `RTL Slide` (`200ms`) · شارة المرتجع تنتقل بمسار `R→L` من `#C92A2A` إلى تم الاستلام `#0F8A5F` · `soft_tick @ 66.0s` |
| `S06_Shipping_Settlement` | `74.0` | `20.0` | وآخر محطة تقفل الدورة صح: التسوية. `/shipping-settlement` بيطابق شيت شركة الشحن. تشوف اللي اتسلم واللي رجع واللي ليك. تقفل التسوية وتراجع الأرقام بالمليم. من غير ما تضيع في شيتات متضاربة. | تسوية شركات الشحن | `raw_shipping_couriers_settle.mp4` (الجزء 2: `/shipping-settlement` — مطابقة التسوية وإغلاقها) + `AST-03` | انتقال `2f white flash` (`0.08`) · خط `1px #E2603F` يمتد `R→L` تحت إجمالي التسوية `tabular-nums` · `clean_coin @ 85.0s` |
| `S07_Closing_Line` | `94.0` | `8.0` | اللي بيحصل بعد ما العميل يقول تم. كله شغال بنظام واحد جوه MaxP. حساب مجاني بدون بطاقة. اكتب كلمة «تشغيل». | اكتب كلمة تشغيل | بطاقة الجملة الختامية «اللي بيحصل بعد ما العميل يقول تم.» على `#081110` مع إبراز `تشغيل` بلون `#FF8A68` | اكتمال مسار التشغيل الـ 5 محطات `R→L` بلون `#3EC8B7` · `soft_tick @ 96.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «تشغيل» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | الشغل الحقيقي بيبدأ بعد «تم». شوف إزاي. | بعد كلمة «تم» | `HookCard A/B/C` (`#081110` · Safe Zone) | شريط تشغيل 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Context` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | دورة تشغيل مترابطة | **`AST-01` (`12.0s` المونتاج الثابت)** | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` المقفلة `R→L` بدون لوجو |
| `R03_QC_Prep` | `15.0` | `11.0` | في `/orders/preparation` الموظف بيراجع `Checklist فحص الجودة`. قبل ما الكرتونة تتقفل. | Checklist فحص الجودة | قصّ `9:16` لـ `raw_preparation_qc.mp4` + `AST-04` | `RTL Slide` (`200ms`) · 3 نقرات فحص `#0F8A5F` · `single_click @ 19.0s, 22.0s` |
| `R04_Ops_And_Couriers` | `26.0` | `12.0` | تطلع الشحنة من `/shipping-ops` بباركود. وتتابع المناديب من `/shipping/couriers`. | شحن ومناديب لايف | قصّ `9:16` لـ `tour_04_shipping_ops.mp4` + `raw_shipping_couriers_settle.mp4` (قسم المناديب) | `RTL Whip` (`200ms`) · شعاع باركود `#E2603F` `R→L` · `swoosh_200ms @ 26.0s` |
| `R05_Returns_Settlement` | `38.0` | `11.0` | أي مرتجع بيتسجل في `/returns`. وفلوسك بتطابقها في `/shipping-settlement`. | مرتجعات وتسوية بالمليم | قصّ `9:16` لـ `raw_returns_and_pnl.mp4` (`/returns`) + `raw_shipping_couriers_settle.mp4` (`/shipping-settlement`) | خط تسوية `#E2603F` `R→L` · `clean_coin @ 45.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | اللي بيحصل بعد ما العميل يقول تم. حساب مجاني بدون بطاقة. اكتب «تشغيل». | اكتب كلمة تشغيل | بطاقة الجملة الختامية على `#081110` + إبراز `تشغيل` `#FF8A68` | خط `R→L` نهائي · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «تشغيل» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:** شاشات `/orders/preparation` (`Checklist فحص الجودة`) و`/shipping-ops` و`/shipping/couriers` و`/returns` و`/shipping-settlement` تعتمد على تسجيل وتحديث حالات التجهيز والتسليم والمرتجعات داخل النظام لتظهر التسوية دقيقة. ممنوع ادعاء تصدير تقارير PDF/Excel أو نسب تقليل مرتجعات مخترعة أو أسعار باقات أو ضمانات.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** صوّر من حساب ديمو عربي ببيانات وهمية 100% فقط (أسماء عملاء ومناديب وعناوين وأرقام هواتف وهمية). أضف قناع `Gaussian Blur (12px)` على أي رقم هاتف أو عنوان عميل أو رقم بوليصة حقيقية. أخفِ مؤشر النظام (`OS Cursor`).

1. **`raw_preparation_qc.mp4` (`25–30s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/orders/preparation`**، اختر طلباً جاهزاً للتغليف، وأظهر قائمة **`Checklist فحص الجودة`** بوضوح.
   - علّم على بنود الفحص بالترتيب (المقاس، اللون، الكمية، سلامة التغليف) ثم أكمل التجهيز.
2. **`tour_04_shipping_ops.mp4` (`20–30s`):**
   - افتح **`/shipping-ops`** وأظهر جدول عمليات الشحن، تصفية الشحنات الجاهزة للخروج، وبطاقة البوليصة والباركود.
3. **`raw_shipping_couriers_settle.mp4` (`25–30s`):**
   - **الجزء 1:** افتح **`/shipping/couriers`** وأظهر شاشة أسطول المناديب، توزيع الشحنات على المندوب التجريبي، وحالة العهدة والتسليم.
   - **الجزء 2:** افتح **`/shipping-settlement`** وأظهر شاشة مطابقة تسوية شركات الشحن (المسلَّم مقابل المرتجع وصافي المستحق) واعتماد التسوية.
4. **`raw_returns_and_pnl.mp4` (`15s` — جزء المرتجعات لـ `T3`):**
   - افتح **`/returns`** وأظهر تسجيل حالة مرتجع تجريبي، اختيار السبب، واستلام القطعة وعودتها لرصيد المخزن.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T3_Shot01_QC_Checklist_Execution
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_preparation_qc.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.14 anchored on the "Checklist فحص الجودة" panel inside `/orders/preparation`.
SUBJECT: Three quality-control checkboxes checked sequentially with crisp #0F8A5F completion bars and an active progress indicator at the top of the card.
MOTION: AST-04 24px #E2603F ring cursor moves cleanly down the RTL checklist, pausing 6f per item before clicking (scale 1.00 -> 0.84 -> 1.00 + 48px pulse); top progress bar fills R->L in 10f per check using cubic-bezier(0.16, 1, 0.3, 1).
CONSTRAINTS: Blur any demo customer phone/address 12px, zero OS cursor, zero faces, zero glitch, zero emojis.
AUDIO: single_click on each QC item check, soft_tick on checklist completion.
```

```text
SHOT: T3_Shot02_Shipping_Barcode_To_Couriers
PALETTE: Day #F4F6F5, Deep Petrol #013735, Warm Persimmon #E2603F, Night Petrol #3EC8B7 accent
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/tour_04_shipping_ops.mp4 + ../../assets/raw-screens/raw_shipping_couriers_settle.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked crop on shipment barcode row in `/shipping-ops`, transitioning via 6f RTL whip pan into the courier dispatch row in `/shipping/couriers`.
SUBJECT: Shipment barcode scan confirming dispatch, followed by active courier card showing assigned demo shipments in IBM Plex Mono tabular-nums.
MOTION: 2px #E2603F laser hairline scans R->L across the barcode in 10f; RTL whip lands on courier panel where a 2px #013735 highlight traces the active courier row R->L in 12f.
CONSTRAINTS: Strict R->L scanner and row reveal, tabular-nums on shipment counts and IDs, zero OS cursor, zero spin/bounce.
AUDIO: swoosh_200ms on whip, soft_tick on barcode scan and courier lock.
```

```text
SHOT: T3_Shot03_Returns_To_Settlement_Reconcile
PALETTE: Day #F4F6F5, Deep Petrol #013735, Signal Red #C92A2A, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_returns_and_pnl.mp4 (/returns) + ../../assets/raw-screens/raw_shipping_couriers_settle.mp4 (/shipping-settlement)
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean 2f 0.08 white flash bridging `/returns` restock confirmation into `/shipping-settlement` net total row.
SUBJECT: Return item restocked back into inventory (status shifting #C92A2A -> #0F8A5F), followed by shipping settlement net balance settling via AST-03 tabular-nums.
MOTION: Return status pill animates R->L fill to #0F8A5F in 10f; in `/shipping-settlement`, AST-03 total figure settles 1.20 -> 1.00 in 6f while a 1px #E2603F underline sweeps R->L in 10f.
CONSTRAINTS: Mask PII 12px, zero PDF/Excel export UI mentions, zero invented percentages, zero purple/gold.
AUDIO: single_click on restock, clean_coin on settlement reconcile.
```

```text
SHOT: T3_Shot04_PostOrder_Manifesto_And_EndCard
PALETTE: Night Canvas #081110 transitioning to Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: AST-02 (../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) + ../../assets/logos/maxp-logo-petrol-dark.svg
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Centered locked frame respecting 9:16 safe zones (top 180px, bottom 360px, right 120px, left 60px) and 16:9 margins.
SUBJECT: Five-node RTL ops strip ("تجهيز" -> "شحن" -> "مناديب" -> "مرتجع" -> "تسوية") crowning the exact closing line "اللي بيحصل بعد ما العميل يقول تم.", resolving into AST-02 End Card with keyword "تشغيل" in #FF8A68.
MOTION: 2px #3EC8B7 connector line lights all 5 nodes R->L in 16f; AST-02 executes exact 3.0s sequence (logo rise 10px -> CTA rise 12px -> maxp.online + 1px #E2603F hairline R->L).
CONSTRAINTS: Logo appears ONLY inside final 3.0s AST-02; zero prices; zero extra badges; zero sparkles.
AUDIO: soft_tick on closing line, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `ما بعد تأكيد الطلب في MaxP: من فحص الجودة وتشغيل الشحن والمناديب حتى المرتجعات وتسوية الحسابات`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  اللي بيحصل بعد ما العميل يقول تم هو الذي يصنع استقرار المتجر أو يضيع أرباحه.
  داخل MaxP يبدأ الأوردر بـ Checklist فحص الجودة في شاشة التجهيز، ثم يخرج بالباركود عبر تشغيل الشحن ومتابعة أسطول المناديب.
  وأي مرتجع يعود للمخزن مسجلاً بسببه، لتغلق الدورة بمطابقة تسوية شركات الشحن بالمليم دون فوضى شيتات.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «تشغيل» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «تشغيل»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة دورة ما بعد الطلب كاملة:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T3
  ابدأ بشاشة /orders/preparation لـ Checklist فحص الجودة، وتابع الشحن والتسوية عبر /shipping-ops و/shipping-settlement.
  ```
- **الهاشتاجات:**
  `#MaxP #تشغيل_المتاجر #إدارة_الشحن #فحص_الجودة #المرتجعات #تسوية_الشحن #التجارة_الإلكترونية`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بتقسيم نظيف `#1C2E2C`: يميناً نص أبيض جريء `بعد كلمة` وتحتها بلون `#FF8A68` `«تم»` مع 5 عقد تشغيل مضاءة `R→L` بلون `#3EC8B7`، ويساراً لقطة مكبرة نظيفة لبطاقة `Checklist فحص الجودة` متبوعة بشارة `تسوية الشحن` بلون `#0F8A5F` بدون أي وجوه أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Full-Cycle Authority Tour `T3` (`S3_F1_T3_post-order-ops-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T3-post-order-ops-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_preparation_qc.mp4`, `tour_04_shipping_ops.mp4`, `raw_shipping_couriers_settle.mp4`, `raw_returns_and_pnl.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for figures/IDs.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) QC progress, barcode sweep, return restock, and settlement underline using `AST-04` 24px Persimmon ring cursor (blur PII 12px; hide OS cursor).
5. Preserve the exact closing line «اللي بيحصل بعد ما العميل يقول تم.» and end with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة تشغيل — حساب مجاني بدون بطاقة» (`تشغيل` in `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Guardrails: ZERO prices, ZERO trial-day claims, ZERO guarantees, ZERO invented percentages, ZERO PDF/Excel export claims, ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S3_F1_T3_post-order-ops-tour_16x9_v1.mp4`
   - `output/S3_F1_T3_post-order-ops-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S3_F1_T3_post-order-ops-tour_1x1_v1.mp4`
```
