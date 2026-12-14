# T6 — جولة حماية الهامش من المرتجعات وشكاوى الشحن (Returns, Support & Margin Protection Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T6` — `S2_T6_returns-support-margin-tour` |
| **الموسم (Season)** | **الموسم الثاني (`Season 2`)** — جولات القطاعات والعمليات المتقدمة |
| **الشريحة المستهدفة (Segment)** | متاجر التجارة الإلكترونية عالية الطلبات (COD) ومديرو التشغيل وخدمة العملاء الذين يريدون ضبط المرتجعات ومنع الطلبات الوهمية وربط الدعم بصندوق شركات الشحن |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_t6_customer_blocks.mp4` · `raw_t6_returns_hub.mp4` · `raw_t6_employee_performance.mp4` · `raw_t6_support_carrier_inbox.mp4` · `raw_t6_returns_reasons.mp4` |
| **المسارات والواجهات الحقيقية** | `/customer-blocks` ← `/returns` ← `/returns/employee-performance` ← `/support/tickets` و`/shipping/carrier-inbox` ← `/analytics/orders/returns-reasons` |
| **الجملة الختامية المقفلة** | «كل مرتجع ليه سبب. وكل سبب ليه حل.» |
| **الأرقام المعتمدة فقط** | `5` شاشات حماية هامش · `12` ثانية (`AST-01`) — صفر نسب مئوية مخترعة |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`مرتجعات`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T6` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري سريع وواضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones · صفر نسب تقليل مرتجعات مخترعة.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Margin Leak` — الأساسية) | كشف نزيف الهامش من المرتجعات قبل الشحن | المرتجع مش بيكلفك شحن بس. بياكل هامشك. | <span dir="rtl">احمي هامشك <span style="color:#FF8A68">من المرتجعات</span></span> | خط hairline `#E2603F` ينسحب `R→L` عبر 5 عقد حماية (حظر ← مرتجعات ← أداء ← دعم ← أسباب) على `#081110` · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Repeat Refuser`) | إيقاف العميل المتكرر الرفض قبل خروج الشحنة | نفس العميل بيرفض الاستلام وبتشحنله تاني؟ | <span dir="rtl">اوقف الوهمي <span style="color:#3EC8B7">قبل الشحن</span></span> | بطاقة تحذير حظر `#E2603F` يميناً تتحول بمسح `R→L` إلى درع حماية خطي `#3EC8B7` على `#0E1A19` · `single_click @ 0.5s`. |
| **Hook C** (`Root Cause`) | معرفة سبب كل مرتجع بدل التخمين | عارف المرتجع راجع ليه؟ ولا بتخمن؟ | <span dir="rtl">اعرف سبب <span style="color:#FF8A68">كل مرتجع</span></span> | أعمدة تحليل أسباب المرتجعات تنبثق `R→L` بتدرج `#013735` و`#FF8A68` على `#081110` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | المرتجع مش بيكلفك شحن بس. بياكل هامشك. | احمي هامشك من المرتجعات | `HookCard` (A/B/C) على `#081110` | مسار 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Customer_Blocks` | `3.0` | `17.0` | الحماية بتبدأ قبل ما الشحنة تخرج أصلاً. في `/customer-blocks` بتسجل أرقام العملاء متكرري الرفض. أول ما يطلب تاني النظام ينبه فريقك. تمنع تكرار الخسارة قبل دفع مصاريف الشحن. | 1 · حظر الوهميين | `raw_t6_customer_blocks.mp4` (`/customer-blocks`) + شريط تقدم `R→L` (`1/5`) + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على إضافة سجل حظر · `swoosh_200ms @ 3.0s` · `single_click @ 11.0s` |
| `S03_Returns_Hub` | `20.0` | `18.0` | طب لو أوردر رجع فعلاً؟ بندخل على `/returns`. كل طلب مرتجع متسجل بحالته والسبب بتاعه. بتستلم القطعة وتراجع سلامتها قبل ردها للمخزن. مفيش مرتجع يضيع في الطريق أو يتنسي. كل قطعة راجعة ليها أثر واضح قدامك. | 2 · إدارة المرتجعات | `raw_t6_returns_hub.mp4` (`/returns`) + `AST-04` + `AST-03` | `RTL Slide` (`200ms`) · `AST-04` يحدث حالة المرتجع إلى مستلم `#0F8A5F` · `single_click @ 28.0s` |
| `S04_Employee_Performance` | `38.0` | `17.0` | والسؤال الأهم: مين بيتابع المرتجعات صح؟ في `/returns/employee-performance` بتشوف أداء كل موظف. كام حالة اتقفلت وكام أوردر اتنقذ قبل الرجوع. المتابعة هنا بأرقام حقيقية مش بالكلام. | 3 · أداء الموظفين | `raw_t6_employee_performance.mp4` (`/returns/employee-performance`) + `AST-03` | انتقال `RTL Whip` (`200ms`) · عدادات `AST-03` (`tabular-nums`) تستقر على جدول الأداء · `swoosh_200ms @ 38.0s` · `soft_tick @ 47.0s` |
| `S05_Support_Carrier_Inbox` | `55.0` | `21.0` | وساعات المشكلة بتكون شكاوى عملاء أو شحن. في `/support/tickets` بتفتح تذكرة لكل شكوى. وجنبها `/shipping/carrier-inbox` يجمع مراسلات شركات الشحن. ترد على العميل وتتابع شركة الشحن من نفس المنصة. من غير ما تلف بين عشر جروبات واتساب. | 4 · الدعم وشركات الشحن | `raw_t6_support_carrier_inbox.mp4` (`/support/tickets` + `/shipping/carrier-inbox`) + `AST-04` | انتقال `2f white flash` (`0.08`) · `RTL Slide` بين التذاكر وصندوق شركات الشحن · `single_click @ 62.0s` · `swoosh_200ms @ 66.0s` |
| `S06_Returns_Reasons` | `76.0` | `18.0` | والخطوة اللي بتصلّح الأصل: `/analytics/orders/returns-reasons`. تقرير أسباب المرتجعات بيكشفلك الخلل فين بالضبط. مقاس مش مظبوط ولا تأخير شحن ولا تأكيد ناقص. لما تشوف السبب الحقيقي تعرف توقفه من جذوره. | 5 · تحليل أسباب المرتجعات | `raw_t6_returns_reasons.mp4` (`/analytics/orders/returns-reasons`) + `AST-03` | انتقال `2f white flash` (`0.08`) · أشرطة الأسباب تمسح `R→L` بلون `#013735` و`#E2603F` + خط `1px #E2603F` · `clean_coin @ 86.0s` |
| `S07_Closing_Manifesto` | `94.0` | `8.0` | كل مرتجع ليه سبب. وكل سبب ليه حل. ابدأ بحساب مجاني بدون بطاقة. واكتب كلمة «مرتجعات» في التعليقات. | اكتب كلمة مرتجعات | شريط الـ 5 شاشات مضاء `#3EC8B7` على `#081110` مع إبراز الجملة الختامية و`مرتجعات` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر الخمس محطات · `soft_tick @ 96.0s, 99.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «مرتجعات» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | المرتجع مش بيكلفك شحن بس. بياكل هامشك. | احمي هامشك من المرتجعات | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Context` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | دورة محمية بالكامل | **`AST-01` (`12.0s` المونتاج الثابت)** | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` المقفلة `R→L` بدون لوجو |
| `R03_Blocks_Returns` | `15.0` | `12.0` | تمنع تكرار الرفض من `/customer-blocks`. وتدير كل قطعة راجعة من `/returns` وأداء الموظفين. | حظر وإدارة المرتجعات | قصّ `9:16` لـ `raw_t6_customer_blocks.mp4` + `raw_t6_returns_hub.mp4` + `raw_t6_employee_performance.mp4` | `RTL Slide` (`200ms`) · تحديث شارة الحظر والاستلام · `single_click @ 21.0s` |
| `R04_Support_Carrier` | `27.0` | `11.0` | تذاكر العملاء في `/support/tickets`. ومراسلات شركات الشحن في `/shipping/carrier-inbox`. | دعم وصندوق الشحن | قصّ `9:16` لـ `raw_t6_support_carrier_inbox.mp4` + `AST-04` | `RTL Whip` (`200ms`) · انتقال سريع بين التذكرة وصندوق الشحن · `swoosh_200ms @ 27.0s` · `soft_tick @ 34.0s` |
| `R05_Reasons_Analytics` | `38.0` | `11.0` | وفي `/analytics/orders/returns-reasons`. تعرف السبب الحقيقي لكل مرتجع وتوقفه من جذوره. | أسباب المرتجعات لايف | قصّ `9:16` لـ `raw_t6_returns_reasons.mp4` + `AST-03` | أشرطة أسباب تمسح `R→L` + خط `1px #E2603F` · `clean_coin @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | كل مرتجع ليه سبب. وكل سبب ليه حل. اكتب «مرتجعات» لحساب مجاني بدون بطاقة. | اكتب كلمة مرتجعات | بطاقة الجملة الختامية على `#081110` + إبراز `مرتجعات` بلون `#FF8A68` | خط `R→L` نهائي · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «مرتجعات» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. قوائم الحظر في `/customer-blocks` وتقارير `/returns/employee-performance` و`/analytics/orders/returns-reasons` تعتمد على البيانات المسجّلة داخل حساب المتجر على MaxP؛ كل السجلات والأرقام المعروضة هي بيانات ديمو تجريبية.
> 2. صندوق `/shipping/carrier-inbox` يعرض رسائل وتحديثات شركات الشحن المرتبطة بالحساب داخل المنصة، ولا يُوعد بإلغاء المرتجعات تماماً أو بنسبة مئوية محددة.
> 3. شاشات التحليلات والتقارير تُعرض مباشرة على الشاشة دون ادعاء تصدير PDF/Excel غير مفعّل.
> 4. ممنوع ذكر أسعار أو فترات تجربة بالأيام أو وعود ضمان أو نسب مئوية مخترعة.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** كل أرقام الهواتف في قائمة الحظر، أسماء العملاء، عناوين التوصيل، وأسماء الموظفين يجب أن تكون من **حساب ديمو وهمي 100%** مع تطبيق `Blur (12px)` على خانات رقم الهاتف والعنوان التفصيلي والبريد الإلكتروني. أخفِ مؤشر النظام (`OS Cursor`).

1. **`raw_t6_customer_blocks.mp4` (`18–22s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/customer-blocks`**، أظهر قائمة الأرقام المحظورة وسبب الحظر (مثل تكرار رفض الاستلام)، ثم افتح نموذج إضافة حظر جديد لرقم ديمو.
2. **`raw_t6_returns_hub.mp4` (`20–25s`):**
   - افتح **`/returns`**، استعرض قائمة طلبات المرتجعات مع الحالات والأسباب، وافتح تفاصيل مرتجع تجريبي لتأكيد استلامه ومراجعته.
3. **`raw_t6_employee_performance.mp4` (`18–22s`):**
   - افتح **`/returns/employee-performance`**، أظهر جدول أداء الموظفين التجريبيين في متابعة حالات المرتجعات وإغلاقها بأرقام `tabular-nums` واضحة.
4. **`raw_t6_support_carrier_inbox.mp4` (`25–30s`):**
   - **الجزء A:** افتح **`/support/tickets`** وأظهر تذكرة دعم عميل مرتبطة بشحنة وحالتها.
   - **الجزء B:** افتح **`/shipping/carrier-inbox`** وأظهر صندوق مراسلات ومتابعة شركات الشحن داخل نفس المنصة.
5. **`raw_t6_returns_reasons.mp4` (`20–25s`):**
   - افتح **`/analytics/orders/returns-reasons`** وأظهر توزيع أسباب المرتجعات على الشاشة بوضوح (مقاس، تأخير، عدم رد، إلخ) ببيانات ديمو مرتبة.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T6_Shot01_Customer_Block_Shield_To_Returns
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t6_customer_blocks.mp4 + ../../assets/raw-screens/raw_t6_returns_hub.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Zoom 1.00 -> 1.10 on the block action in `/customer-blocks`, then smooth 200ms RTL Slide into the return status row in `/returns`.
SUBJECT: Repeat-refuser block badge locking in `#E2603F` followed by a returned shipment marked received in `#0F8A5F`.
MOTION: AST-04 24px #E2603F ring cursor hovers 6f and clicks block save; 2px #E2603F bar wipes R->L across the row; RTL Slide settles on `/returns` where status pill fills `#013735` and `#0F8A5F` check draws in 6f.
CONSTRAINTS: Blur all phone numbers and customer addresses 12px, zero OS cursor, zero faces, zero invented %.
AUDIO: single_click on block and return confirm, swoosh_200ms on RTL Slide.
```

```text
SHOT: T6_Shot02_Employee_Performance_Telemetry
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Night Petrol #3EC8B7, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t6_employee_performance.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked architectural crop with gentle 1.00 -> 1.06 push across `/returns/employee-performance` rows.
SUBJECT: Staff returns-handling table displaying handled cases and resolution counts in IBM Plex Mono tabular-nums.
MOTION: 1px #3EC8B7 highlight rule sweeps R->L across the top employee row in 14f ease-maxp; AST-03 pill counts settle cleanly without bounce.
CONSTRAINTS: Demo staff names only, zero percentage improvement claims, zero OS cursor, zero #9F59FF or #F5D48A.
AUDIO: soft_tick on row highlight.
```

```text
SHOT: T6_Shot03_Support_Tickets_To_Carrier_Inbox
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t6_support_carrier_inbox.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp split-beat transition: macro crop on `/support/tickets` ticket status, followed by 6f RTL Whip into `/shipping/carrier-inbox`.
SUBJECT: Customer support ticket thread connecting directly to carrier dispute/follow-up messages inside the same workspace.
MOTION: AST-04 clicks ticket assignment; 6f RTL Whip lands on `/shipping/carrier-inbox` with a 2px #E2603F focus indicator sweeping R->L across the active carrier thread.
CONSTRAINTS: Blur customer phones, emails, and carrier tracking contact details 12px, zero OS cursor, zero RGB Glitch.
AUDIO: single_click on ticket update, swoosh_200ms on RTL Whip.
```

```text
SHOT: T6_Shot04_Return_Reasons_RootCause_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t6_returns_reasons.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on top return-reason bars in `/analytics/orders/returns-reasons`, then locked center frame for closing manifesto and AST-02.
SUBJECT: Horizontal RTL return-reason analytics bars in `#013735` and `#E2603F`, followed by "كل مرتجع ليه سبب. وكل سبب ليه حل." and AST-02 End Card with keyword "مرتجعات".
MOTION: Reason bars extend R->L in 16f cubic-bezier(0.16, 1, 0.3, 1) with 1px #E2603F accent underline; 2f white flash brings Night #081110 closing card, then AST-02 executes its 3.0s sequence.
CONSTRAINTS: Zero invented % callouts, logo ONLY inside final 3.0s AST-02, zero prices, zero emojis, zero faces.
AUDIO: clean_coin on analytics settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `كيف تحمي هامش ربح متجرك من المرتجعات في MaxP: من حظر الطلبات الوهمية إلى تحليل أسباب المرتجعات`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  كل مرتجع ليه سبب. وكل سبب ليه حل.
  في MaxP تبدأ حماية هامشك قبل خروج الشحنة عبر /customer-blocks، وتدير كل قطعة راجعة وتتابع أداء الموظفين من /returns و/returns/employee-performance.
  وتجمع تذاكر العملاء في /support/tickets ومراسلات شركات الشحن في /shipping/carrier-inbox، ثم تكشف جذور المشكلة من /analytics/orders/returns-reasons.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «مرتجعات» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «مرتجعات»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة إدارة المرتجعات والدعم وتحليل الأسباب:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T6
  ابدأ بضبط /customer-blocks وتابع المرتجعات وأسبابها من /returns و/analytics/orders/returns-reasons.
  ```
- **الهاشتاجات:**
  `#MaxP #إدارة_المرتجعات #حماية_الهامش #الدفع_عند_الاستلام #خدمة_العملاء #شركات_الشحن #التجارة_الإلكترونية`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بفاصل hairline `#1C2E2C`: يميناً نص أبيض جريء `احمي هامشك` وتحته بلون `#FF8A68` `من المرتجعات`، ويساراً أشرطة تحليل أسباب المرتجعات الممتدة `R→L` بلوني `#3EC8B7` و`#E2603F` مربوطة بشارة حظر العملاء وصندوق الشحن بدون وجوه أو نسب مئوية أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce Season 2 Full-Cycle Authority Tour `T6` (`S2_T6_returns-support-margin-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T6-returns-support-margin-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_t6_customer_blocks.mp4`, `raw_t6_returns_hub.mp4`, `raw_t6_employee_performance.mp4`, `raw_t6_support_carrier_inbox.mp4`, `raw_t6_returns_reasons.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for ticket IDs, metrics, and URLs.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact contiguous `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) motion, wipes, and bar reveals using `AST-04` 24px Persimmon ring cursor (blur customer phones/addresses/emails 12px; hide OS cursor).
5. Preserve the exact closing line «كل مرتجع ليه سبب. وكل سبب ليه حل.» and finish with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة مرتجعات — حساب مجاني بدون بطاقة» (`مرتجعات` in `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Truth & Brand Guardrails: ZERO prices, ZERO 14-day trial claims, ZERO guarantees, ZERO invented return-reduction percentages, ZERO `/register/merchant`, ZERO `#9F59FF`/`#F5D48A`, ZERO RGB Glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_T6_returns-support-margin-tour_16x9_v1.mp4`
   - `output/S2_T6_returns-support-margin-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_T6_returns-support-margin-tour_1x1_v1.mp4`
```
