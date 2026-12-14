# T1 — جولة رحلة الأوردر الكاملة من الرسالة إلى الخزنة (Order-to-Treasury Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T1` — `S1_F1_T1_order-to-treasury-tour` |
| **الشريحة المستهدفة (Segment)** | تجار السوشيال ميديا والتجارة الإلكترونية الذين ينسخون الطلبات يدوياً بين الشات والإكسيل وشركات الشحن |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (المونتاج المرجعي `12.0s` للـ 6 محطات) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `tour_01_unified_inbox.mp4` · `tour_02_quick_order.mp4` · `tour_03_orders_workspace.mp4` · `tour_04_shipping_ops.mp4` · `tour_05_points_center.mp4` · `tour_06_treasury.mp4` |
| **المسارات والواجهات الحقيقية** | `/unified-inbox` ← `طلب سريع` ← `/orders/workspace` ← `/orders/shipments` ← `/customers/points-center` ← `/treasury-expenses` |
| **الجملة الختامية المقفلة** | «أوردر واحد. ست شاشات. صفر إكسيل.» |
| **الأرقام المعتمدة فقط** | `4` قنوات · `3` كليكات · `12` ثانية · `100` طلب |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`خزنة`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T1` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري سريع وواضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Zero Excel` — الأساسية) | التخلص من النسخ اليدوي والإكسيل | أوردر واحد بيمشي ست شاشات. من غير إكسيل. | <span dir="rtl">ست شاشات. <span style="color:#FF8A68">صفر إكسيل</span></span> | مسار نقطي أفقي من 6 عقد بلون `#1C2E2C` يضيء خط `#FF8A68` عبره `R→L` في `0.35s` من «رسالة» إلى «خزنة» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Speed Angle`) | سرعة التحويل من الشات للأوردر | من رسالة على الشات لرصيد الخزنة. قدامك لايف. | <span dir="rtl">من الرسالة <span style="color:#3EC8B7">للخزنة لايف</span></span> | بطاقتان متقابلتان على `#0E1A19`: يميناً أيقونة شات `4` قنوات، ويساراً بطاقة رصيد الخزنة؛ سهم hairline `#E2603F` ينسحب `R→L` ليربطهما مع `single_click @ 0.5s`. |
| **Hook C** (`Pain Mirror`) | وجع الأوردرات الضايعة بين الصفحات | كام أوردر ضاع منك بين الشات والشحن؟ | <span dir="rtl">بلاش أوردر <span style="color:#FF8A68">يضيع تاني</span></span> | شريط حالة مقطوع يتحول فوراً بمسح `R→L` إلى شريط متصل بلون `#3EC8B7` مع 6 نقاط محطات متصلة بوضوح · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | أوردر واحد بيمشي ست شاشات. من غير إكسيل. | ست شاشات. صفر إكسيل | `HookCard` (A/B/C) على `#081110` | مسار 6 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Station1_Inbox` | `3.0` | `15.0` | نبدأ من المحطة الأولى: الصندوق الموحد. رسائل 4 قنوات قدامك في شاشة واحدة. فيسبوك وإنستجرام وواتساب وتليجرام. عميل سأل على منتج وقرر يشتري. مش محتاج تفتح شيت خارجي. | 1 · الصندوق الموحد | `tour_01_unified_inbox.mp4` (`/unified-inbox`) + شريط تقدم `R→L` (1/6) | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.12` على المحادثة وشارات الـ `4` قنوات · `swoosh_200ms @ 3.0s` |
| `S03_Station2_QuickOrder` | `18.0` | `16.0` | من نفس الشات نضغط «طلب سريع». درج الطلب بيفتحلك جنب المحادثة. بتختار المنتج والكمية والعنوان في 3 كليكات. الرسالة اتحولت لأوردر رسمي فوراً. من غير ما تنسخ حرف واحد. | 2 · طلب سريع | `tour_02_quick_order.mp4` (`/unified-inbox` → درج `طلب سريع`) + `AST-04` + `AST-03` (`3`) | `RTL Whip` (`200ms`) · درج `طلب سريع` ينزلق `R→L` · `AST-04` ينقر حفظ · `single_click @ 22.0s, 30.0s` |
| `S04_Station3_Workspace` | `34.0` | `16.0` | المحطة التالتة: مساحة عمل الطلبات. `/orders/workspace` بيجيب الأوردر في لحظتها. فريق التأكيد بيراجع البيانات ويضغط تأكيد. الحالة بتتقلب مؤكد قدام الكل. والمخزن بيشوفها في نفس الثانية. | 3 · تأكيد الطلب | `tour_03_orders_workspace.mp4` (`/orders/workspace`) + `AST-04` | انتقال `2f white flash` (`0.08`) · زووم `1.00 -> 1.08` على زر التأكيد · تعبئة الشارة `#013735` وعلامة `#0F8A5F` · `single_click @ 42.0s` |
| `S05_Station4_Shipments` | `50.0` | `16.0` | ندخل على المحطة الرابعة: الشحنات. `/orders/shipments` بيجهز بوليصة الشحنة والباركود. تتابع خروج الأوردر وحالة التوصيل. مفيش مكالمات عشان تعرف الشحنة فين. كل تحديث مربوط بنفس رقم الأوردر. | 4 · متابعة الشحنة | `tour_04_shipping_ops.mp4` (`/orders/shipments`) + مسح باركود `#E2603F` | انزلاق `RTL Slide` (`200ms`) · شعاع `#E2603F` (`2px`) يمسح الباركود `R→L` في `10f` · `swoosh_200ms @ 50.0s` · `soft_tick @ 58.0s` |
| `S06_Station5_Loyalty` | `66.0` | `13.0` | العميل استلم؟ بتشتغل المحطة الخامسة. نقاط الولاء بتتسجل للعميل تلقائياً. عشان يرجع يشتري منك تاني. من غير ما تحسبها بإيدك. | 5 · نقاط الولاء | `tour_05_points_center.mp4` (`/customers/points-center`) + `AST-03` | انتقال `RTL Slide` · عداد النقاط `tabular-nums` يصعد في `16f` + 6 نقاط `#45C28E` ترتفع وتتلاشى · `soft_tick @ 72.0s` |
| `S07_Station6_Treasury` | `79.0` | `15.0` | والمحطة السادسة والأهم: الخزنة والمصروفات. `/treasury-expenses` بيسمّع فيه التحصيل. تشوف رصيدك الحقيقي لحظة بلحظة. كل قرش داخل مربوط بأوردرو. مش تخمين آخر الشهر. | 6 · رصيد الخزنة | `tour_06_treasury.mp4` (`/treasury-expenses`) + `AST-03` | انتقال `2f white flash` (`0.08`) · رقم الخزنة يستقر `1.20 -> 1.00` في `6f` + خط `1px #E2603F` يرسم `R→L` · `clean_coin @ 85.0s` |
| `S08_Closing_Manifesto` | `94.0` | `8.0` | أوردر واحد. ست شاشات. صفر إكسيل. ابدأ بحساب مجاني بدون بطاقة. واكتب كلمة «خزنة» في التعليقات. | أوردر واحد. صفر إكسيل | شريط الـ 6 محطات كامل مضاء `#3EC8B7` على `#081110` مع إبراز الجملة الختامية و`خزنة` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر الست محطات · `soft_tick @ 96.0s, 99.0s` |
| `S09_EndCard` | `102.0` | `3.0` | — | اكتب «خزنة» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | أوردر واحد بيمشي ست شاشات. من غير إكسيل. | ست شاشات. صفر إكسيل | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 6 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Montage` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | رسالة · طلب · خزنة | **`AST-01` (`12.0s` المونتاج الثابت)** — `6` محطات × `2.0s` | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` الموحدة `R→L` بدون لوجو · مؤثرات `AST-01` المقفلة |
| `R03_Inbox_To_QuickOrder` | `15.0` | `12.0` | جوه `/unified-inbox` بترد على 4 قنوات. تضغط «طلب سريع» وتقفل الأوردر في 3 كليكات. | طلب سريع في 3 كليكات | قصّ `9:16` لـ `tour_01_unified_inbox.mp4` + `tour_02_quick_order.mp4` + `AST-04` | انزلاق الدرج `R→L` + عداد `AST-03` (`3`) · `single_click @ 20.0s` |
| `R04_Workspace_To_Ship` | `27.0` | `12.0` | بيسمّع فوراً في `/orders/workspace`. يتأكد ويطلع بوليصة من `/orders/shipments`. | تأكيد وشحنة مربوطين | قصّ `9:16` لـ `tour_03_orders_workspace.mp4` + `tour_04_shipping_ops.mp4` | `RTL Whip` (`200ms`) + شعاع باركود `#E2603F` `R→L` · `swoosh_200ms @ 33.0s` |
| `R05_Treasury_Settle` | `39.0` | `10.0` | ومع التسليم النقاط بتنزل للعميل. والتحصيل بيسمّع في `/treasury-expenses`. | التحصيل في الخزنة | قصّ `9:16` لـ `tour_06_treasury.mp4` + `AST-03` | استقرار الرقم `tabular-nums` + خط `1px #E2603F` `R→L` · `clean_coin @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | أوردر واحد. ست شاشات. صفر إكسيل. اكتب «خزنة» لحساب مجاني بدون بطاقة. | أوردر واحد. صفر إكسيل | بطاقة الجملة الختامية على `#081110` + إبراز `خزنة` بلون `#FF8A68` | مسح خط نهائي `R→L` · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «خزنة» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:** تَظهر رحلة الطلب من `/unified-inbox` ودرج `طلب سريع` إلى `/orders/workspace` و`/orders/shipments` و`/customers/points-center` و`/treasury-expenses` باستخدام حساب ديمو ببيانات تجريبية. تحصيل المبالغ النقدية الفعلي من شركات الشحن يعتمد على تحديث حالة التسليم أو التسوية المالية، ولا يُعرض أي ربط بنكي خارجي غير مفعّل ولا أي تصدير PDF/Excel. ممنوع ذكر أسعار أو نسب مئوية مخترعة أو وعود ضمان.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** كل المحادثات، أسماء العملاء، أرقام الهواتف، عناوين التوصيل، وأرصدة الخزنة في اللقطات الـ 6 يجب أن تكون من **حساب ديمو وهمي 100%** مع قناع `Blur (12px)` إضافي على خانات الهاتف والعنوان التفصيلي. أخفِ مؤشر النظام (`OS Cursor`).

1. **`tour_01_unified_inbox.mp4` (`15–25s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/unified-inbox`** وأظهر شارات الـ `4` قنوات (فيسبوك، إنستجرام، واتساب، تليجرام) على محادثات ديمو واضحة، ثم افتح محادثة عميل يطلب منتجاً.
2. **`tour_02_quick_order.mp4` (`15–20s`):**
   - من داخل المحادثة المفتوحة في `/unified-inbox`، انقر زر **`طلب سريع`** لفتح درج إنشاء الطلب بجانب الرسائل، اختر المنتج والمقاس والكمية وانقر حفظ الطلب.
3. **`tour_03_orders_workspace.mp4` (`20–30s`):**
   - افتح **`/orders/workspace`** وأظهر ظهور نفس الطلب الجديد في أعلى القائمة، افتح تفاصيله وانقر **`تأكيد الطلب`** لتتغير الشارة إلى حالة مؤكد.
4. **`tour_04_shipping_ops.mp4` (`20–30s`):**
   - افتح **`/orders/shipments`** وأظهر صف الشحنة الخاص بالطلب مع رقم التتبع والباركود وتحديث حالة الشحن.
5. **`tour_05_points_center.mp4` (`15–20s`):**
   - افتح **`/customers/points-center`** وأظهر بطاقة رصيد نقاط الولاء المرتبطة بنفس العميل التجريبي بعد إتمام الطلب.
6. **`tour_06_treasury.mp4` (`10–15s`):**
   - افتح **`/treasury-expenses`** وأظهر رصيد الخزنة وسجل حركة الإيراد/التحصيل المرتبطة بالطلب (أرقام تجريبية واضحة بـ `tabular-nums`).

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T1_Shot01_Six_Station_RTL_Rail
PALETTE: Night #081110 backdrop, Petrol #013735 / #3EC8B7, Persimmon #E2603F / #FF8A68, Hairline #1C2E2C
TOKENS: import ../../assets/tokens.css
REFERENCE: Persistent top progress rail overlaid across all 6 stations in T1
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked architectural header bar anchored cleanly inside top safe zone (16:9 top 32px; 9:16 top 180px).
SUBJECT: 6 minimalist nodes connected by a 2px hairline rail labeled Right-to-Left: "رسالة" -> "طلب" -> "تأكيد" -> "شحنة" -> "ولاء" -> "خزنة".
MOTION: As each station enters, the active 2px #E2603F bar fills R->L in 16f cubic-bezier(0.16, 1, 0.3, 1), completed nodes switch to #3EC8B7, active node pulses once with a 1px ring.
CONSTRAINTS: Strict R->L direction, IBM Plex Sans Arabic Bold, letter-spacing normal, zero emojis, zero logo, zero purple/gold.
AUDIO: soft_tick on each station unlock.
```

```text
SHOT: T1_Shot02_Inbox_To_QuickOrder_Drawer
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/tour_01_unified_inbox.mp4 + ../../assets/raw-screens/tour_02_quick_order.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Zoom 1.00 -> 1.12 on active conversation with 4 platform badges, then smooth RTL pan into the "طلب سريع" drawer.
SUBJECT: Chat thread on the right, "طلب سريع" quick-order drawer sliding open cleanly beside it with AST-03 pill displaying "3" ("3 كليكات").
MOTION: AST-04 24px #E2603F ring cursor hovers 6f over "طلب سريع", clicks (scale 1.00 -> 0.84 -> 1.00 + 48px ring fade), drawer slides open in 12f ease-maxp, 2px #E2603F accent wipes R->L across the confirm button.
CONSTRAINTS: Blur any customer phone/address at 12px, no OS cursor, no faces, no glitch.
AUDIO: single_click on drawer open and order save.
```

```text
SHOT: T1_Shot03_Workspace_Confirm_To_Barcode_Scan
PALETTE: Day #F4F6F5, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/tour_03_orders_workspace.mp4 + ../../assets/raw-screens/tour_04_shipping_ops.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Static macro punch 1.00 -> 1.06 on "تأكيد الطلب", followed by 6f RTL whip transition into the shipment row barcode.
SUBJECT: Order confirmation badge flipping to confirmed #0F8A5F with checkmark draw, then shipment tracking row in `/orders/shipments`.
MOTION: AST-04 clicks "تأكيد الطلب"; badge fills #013735 in 8f and #0F8A5F checkmark strokes in 6f; RTL whip cut lands on shipment row where a crisp 2px #E2603F scanner beam sweeps R->L across the barcode in 10f.
CONSTRAINTS: Strict R->L scanner wipe, tabular-nums on order and tracking IDs, zero OS cursor, zero spin/bounce.
AUDIO: single_click on confirm, swoosh_200ms on RTL whip, soft_tick on barcode completion.
```

```text
SHOT: T1_Shot04_Treasury_Settle_And_Closing_Line
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash to Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/tour_06_treasury.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on treasury figure in `/treasury-expenses`, then locked center frame for the closing manifesto and AST-02.
SUBJECT: Treasury balance figure settling via AST-03 tabular-nums, followed by the exact closing manifesto "أوردر واحد. ست شاشات. صفر إكسيل." and AST-02 End Card with keyword "خزنة".
MOTION: Treasury number scales 1.20 -> 1.00 in 6f with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card where the 6-station rail lights up fully R->L in #3EC8B7, then AST-02 runs its exact 3.0s choreography.
CONSTRAINTS: Logo appears ONLY inside the final 3.0s AST-02; zero prices; zero invented %; zero emojis.
AUDIO: clean_coin on treasury settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `رحلة الطلب الكاملة في MaxP: من رسالة العميل إلى رصيد الخزنة عبر ست شاشات بدون إكسيل`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  أوردر واحد. ست شاشات. صفر إكسيل.
  شاهد كيف تتحول رسالة العميل من 4 قنوات داخل الصندوق الموحد إلى «طلب سريع»، ثم تتأكد في مساحة عمل الطلبات وتخرج للشحن بباركود متتبع.
  وبعد التسليم تُضاف نقاط الولاء للعميل ويُقيَّد التحصيل مباشرة في الخزنة والمصروفات دون نسخ يدوي واحد.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «خزنة» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «خزنة»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة رحلة الطلب الكاملة من الصندوق الموحد حتى الخزنة:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T1
  ابدأ بربط قنواتك في /unified-inbox وجرّب إنشاء أول «طلب سريع» وتتبعه حتى /treasury-expenses.
  ```
- **الهاشتاجات:**
  `#MaxP #رحلة_الأوردر #إدارة_الطلبات #الخزنة #التجارة_الإلكترونية #صفر_إكسيل #متاجر_مصر`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) يتوسطها مسار `RTL (R→L)` مضيء باللون `#FF8A68` يربط أيقونة شات `4` قنوات يميناً برصيد خزنة رقمي نظيف يساراً (`IBM Plex Mono`)، وفوق المسار عنوان أبيض جريء: `ست شاشات` وتحته بلون `#FF8A68`: `صفر إكسيل` بدون أي وجوه بشرية أو أرقام أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Full-Cycle Authority Tour `T1` (`S1_F1_T1_order-to-treasury-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T1-order-to-treasury-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `tour_01_unified_inbox.mp4`, `tour_02_quick_order.mp4`, `tour_03_orders_workspace.mp4`, `tour_04_shipping_ops.mp4`, `tour_05_points_center.mp4`, `tour_06_treasury.mp4` (render clean RTL placeholder cards with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for numeric telemetry.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` verbatim at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) rail progression, barcode scanner beam, and underline draws using `AST-04` 24px Persimmon ring cursor (blur PII 12px; hide OS cursor).
5. Preserve the exact closing line «أوردر واحد. ست شاشات. صفر إكسيل.» and finish with `AST-02` (`3.0s` End Card) featuring `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة خزنة — حساب مجاني بدون بطاقة» (`خزنة` highlighted `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Guardrails: ZERO prices, ZERO trial-day claims, ZERO guarantees, ZERO invented percentages, ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S1_F1_T1_order-to-treasury-tour_16x9_v1.mp4`
   - `output/S1_F1_T1_order-to-treasury-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S1_F1_T1_order-to-treasury-tour_1x1_v1.mp4`
```
