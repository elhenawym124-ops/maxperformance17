# T5 — جولة المشتريات والمخزون والمحاسبة التلقائية (Procurement, Warehouse & Auto-Accounting Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T5` — `S2_T5_procurement-warehouse-accounting-tour` |
| **الموسم (Season)** | **الموسم الثاني (`Season 2`)** — جولات القطاعات والعمليات المتقدمة |
| **الشريحة المستهدفة (Segment)** | شركات التجارة والموزعون ومديرو المخازن والمحاسبون الذين يريدون ربط أوامر الشراء ودفعات الموردين والمخزون بالترحيل المحاسبي الآلي وقائمة الدخل والضريبة |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_t5_purchase_orders.mp4` · `raw_t5_supplier_payments.mp4` · `raw_t5_reorder_points.mp4` · `raw_t5_auto_posting_entries.mp4` · `raw_t5_income_vat.mp4` |
| **المسارات والواجهات الحقيقية** | `/procurement/purchase-orders` ← `/procurement/supplier-payments` ← `/inventory/reorder-points` ← `/accounting/settings` (`Auto-Posting`) ← `/accounting/entries` ← `/accounting/income-statement` و`/accounting/vat-report` |
| **الجملة الختامية المقفلة** | «أمر الشراء والمخزن والقيد المحاسبي. في دورة واحدة.» |
| **الأرقام المعتمدة فقط** | `6` محطات تشغيلية · `12` ثانية (`AST-01`) — صفر نسب مئوية مخترعة |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`محاسبة`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T5` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري سريع وواضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones · صفر ادعاء لتصدير PDF/Excel.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Auto-Posting Chain` — الأساسية) | ربط الشراء والمخزن بالمحاسبة آلياً | من أمر الشراء لقائمة الدخل. بدون قيد يدوي. | <span dir="rtl">من الشراء <span style="color:#FF8A68">للقيد الآلي</span></span> | مسار نقطي أفقي من 6 عقد بلون `#1C2E2C` يضيء خط `#FF8A68` عبره `R→L` في `0.35s` من «أمر شراء» إلى «قائمة الدخل» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Accounting Pain`) | فوضى مراجعة الفواتير والقيود آخر الشهر | بتقفل قيود المشتريات والمخزن بإيدك آخر الشهر؟ | <span dir="rtl">قيودك بتترحل <span style="color:#3EC8B7">لوحدها لايف</span></span> | بطاقة أمر شراء يميناً تتصل بخط hairline `#E2603F` ينسحب `R→L` نحو بطاقة قيد يومية متوازن (`مدين / دائن`) يساراً · `single_click @ 0.5s`. |
| **Hook C** (`Stock & VAT Visibility`) | مراقبة نفاد المخزون وضريبة القيمة المضافة | المخزن ناقص والضريبة مش واضحة؟ شوف الربط. | <span dir="rtl">مخزنك وحساباتك <span style="color:#FF8A68">في شاشة واحدة</span></span> | مؤشر نقطة إعادة الطلب يتحول بمسح `R→L` بلون `#3EC8B7` إلى شارة تقرير القيمة المضافة وقائمة الدخل على `#081110` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | من أمر الشراء لقائمة الدخل. بدون قيد يدوي. | من الشراء للقيد الآلي | `HookCard` (A/B/C) على `#081110` | مسار 6 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Purchase_Orders` | `3.0` | `16.0` | نبدأ الدورة من `/procurement/purchase-orders`. بتعمل أمر الشراء للمورد بالأصناف والكميات. ومع الاستلام الفعلي الرصيد بيزيد في المخزن. كل فاتورة شراء متوثقة برقمها وتاريخها. مفيش ورقة تضيع بين المخزن والمكتب. | 1 · أوامر الشراء | `raw_t5_purchase_orders.mp4` (`/procurement/purchase-orders`) + شريط تقدم `R→L` (`1/6`) + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على اعتماد أمر الشراء · `swoosh_200ms @ 3.0s` · `single_click @ 10.0s` |
| `S03_Supplier_Payments` | `19.0` | `15.0` | المحطة التانية: `/procurement/supplier-payments`. بتسجل دفعات الموردين من نفس الدورة. تشوف المتبقي لكل مورد لحظة بلحظة. كل دفعة مربوطة بأمر الشراء بتاعها. كشف حساب المورد قدامك جاهز على طول. | 2 · دفعات الموردين | `raw_t5_supplier_payments.mp4` (`/procurement/supplier-payments`) + `AST-04` + `AST-03` | `RTL Slide` (`200ms`) · `AST-04` ينقر تسجيل دفعة · شارة الحالة تتحول `#0F8A5F` · `single_click @ 25.0s` |
| `S04_Reorder_Points` | `34.0` | `15.0` | والمخزن مش بيستنى البضاعة تخلص. في `/inventory/reorder-points` بتحدد الحد الأدنى لكل صنف. أول ما الرصيد يقرب يخلص يطلع تنبيه. تعرف تشتري إيه وإمتى قبل النفاد. | 3 · نقاط إعادة الطلب | `raw_t5_reorder_points.mp4` (`/inventory/reorder-points`) + `AST-03` | انتقال `RTL Whip` (`200ms`) · شريط مستوى المخزون يمسح `R→L` بلون `#E2603F` عند حد التنبيه · `swoosh_200ms @ 34.0s` · `soft_tick @ 42.0s` |
| `S05_AutoPosting_Settings` | `49.0` | `14.0` | دلوقتي السر اللي بيريّح المحاسب. في `/accounting/settings` بتفعّل الترحيل الآلي. بتختار حسابات المشتريات والموردين والمخزون مرة واحدة. بعدها أي حركة تشغيل بتترحل أوتوماتيك. | 4 · الترحيل الآلي | `raw_t5_auto_posting_entries.mp4` (جزء `/accounting/settings` — `Auto-Posting`) + `AST-04` | انتقال `2f white flash` (`0.08`) · `AST-04` يفعل مفتاح `Auto-Posting` فيتحول إلى `#013735` · `single_click @ 55.0s` |
| `S06_Journal_Entries` | `63.0` | `15.0` | نروح على `/accounting/entries` نشوف النتيجة. القيد المحاسبي اتكوّن لوحده متوازن بالكامل. مدين ودائن مربوطين برقم المستند الأصلي. المحاسب بيراجع بدل ما يعيد الإدخال. | 5 · القيود المرحّلة | `raw_t5_auto_posting_entries.mp4` (جزء `/accounting/entries`) + `AST-03` | `RTL Slide` (`200ms`) · تظليل سطري المدين والدائن بمسح `R→L` `1px #3EC8B7` · `soft_tick @ 70.0s` |
| `S07_Income_And_VAT` | `78.0` | `16.0` | وفي الآخر كله بيسمّع على الشاشة. `/accounting/income-statement` يعرض قائمة الدخل لايف. وتقرير `/accounting/vat-report` يجمع ضريبة القيمة المضافة. بتقرأ أرقامك المباشرة في أي وقت. | 6 · قائمة الدخل والضريبة | `raw_t5_income_vat.mp4` (`/accounting/income-statement` + `/accounting/vat-report`) + `AST-03` | انتقال `2f white flash` (`0.08`) · أرقام `tabular-nums` تستقر `1.20 -> 1.00` + خط `1px #E2603F` `R→L` · `clean_coin @ 86.0s` |
| `S08_Closing_Manifesto` | `94.0` | `8.0` | أمر الشراء والمخزن والقيد المحاسبي. في دورة واحدة. ابدأ بحساب مجاني بدون بطاقة. واكتب كلمة «محاسبة» في التعليقات. | اكتب كلمة محاسبة | شريط الـ 6 محطات كامل مضاء `#3EC8B7` على `#081110` مع إبراز الجملة الختامية و`محاسبة` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر الست محطات · `soft_tick @ 96.0s, 99.0s` |
| `S09_EndCard` | `102.0` | `3.0` | — | اكتب «محاسبة» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | من أمر الشراء لقائمة الدخل. بدون قيد يدوي. | من الشراء للقيد الآلي | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 6 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Context` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | دورة واحدة متكاملة | **`AST-01` (`12.0s` المونتاج الثابت)** | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` المقفلة `R→L` بدون لوجو |
| `R03_Procurement_Stock` | `15.0` | `12.0` | أمر الشراء في `/procurement/purchase-orders` ودفعته في `/procurement/supplier-payments`. والتنبيه شغال في `/inventory/reorder-points`. | مشتريات وموردين ومخزون | قصّ `9:16` لـ `raw_t5_purchase_orders.mp4` + `raw_t5_supplier_payments.mp4` + `raw_t5_reorder_points.mp4` | `RTL Slide` (`200ms`) · شريط تنبيه المخزون يمسح `R→L` · `single_click @ 20.0s` |
| `R04_AutoPosting_Entries` | `27.0` | `11.0` | تفعّل الترحيل الآلي من `/accounting/settings`. وتلاقي القيد متوازن جاهز في `/accounting/entries`. | ترحيل قيود آلي | قصّ `9:16` لـ `raw_t5_auto_posting_entries.mp4` + `AST-04` | `RTL Whip` (`200ms`) · تفعيل مفتاح الترحيل الآلي · `swoosh_200ms @ 27.0s` · `soft_tick @ 34.0s` |
| `R05_Income_VAT` | `38.0` | `11.0` | وفي `/accounting/income-statement` و`/accounting/vat-report`. قائمة الدخل وضريبة القيمة المضافة قدامك لايف. | قائمة الدخل والضريبة | قصّ `9:16` لـ `raw_t5_income_vat.mp4` + `AST-03` | استقرار أرقام `tabular-nums` + خط `1px #E2603F` `R→L` · `clean_coin @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | أمر الشراء والمخزن والقيد المحاسبي. في دورة واحدة. اكتب «محاسبة» لحساب مجاني بدون بطاقة. | اكتب كلمة محاسبة | بطاقة الجملة الختامية على `#081110` + إبراز `محاسبة` بلون `#FF8A68` | خط `R→L` نهائي · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «محاسبة» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. شاشات `/accounting/income-statement` و`/accounting/vat-report` ومكوّن `ReportDetailsViewer` تعرض التقارير التفاعلية مباشرة على الشاشة فقط — **ممنوع تماماً ادعاء تصدير PDF أو Excel من `ReportDetailsViewer` أو إظهار أي زر تصدير غير مفعّل**.
> 2. الترحيل الآلي (`Auto-Posting`) في `/accounting/settings` يعتمد على ربط الحسابات المحدد مسبقاً في شجرة الحسابات؛ جميع الأرقام والقيود المعروضة في الفيديو من حساب ديمو ببيانات تجريبية.
> 3. لا يُعرض أي ربط مباشر بالمنظومة الضريبية الحكومية (ETA) كإرسال إلكتروني تلقائي ما لم يكن مفعّلاً في الشاشة المصوّرة؛ العرض يقتصر على تقرير القيمة المضافة داخل المنصة.
> 4. ممنوع ذكر أسعار أو فترات تجربة بالأيام أو وعود ضمان أو نسب مئوية مخترعة.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** استخدم حساب ديمو ببيانات تجريبية 100% فقط. طبّق `Blur (12px)` على أرقام الهواتف، أرقام السجل التجاري/البطاقة الضريبية، وأرقام الحسابات البنكية في بيانات الموردين. أخفِ مؤشر النظام (`OS Cursor`).

1. **`raw_t5_purchase_orders.mp4` (`20–25s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/procurement/purchase-orders`**، استعرض قائمة أوامر الشراء، افتح أمر شراء لمورد ديمو بأصناف واضحة، وانقر اعتماد/استلام الكمية لتتحدث حالة الأمر.
2. **`raw_t5_supplier_payments.mp4` (`15–20s`):**
   - افتح **`/procurement/supplier-payments`**، أظهر سجل دفعات الموردين والرصيد المتبقي، ثم سجّل دفعة تجريبية مرتبطة بنفس أمر الشراء.
3. **`raw_t5_reorder_points.mp4` (`15–20s`):**
   - افتح **`/inventory/reorder-points`**، أظهر جدول الأصناف والرصيد الحالي مقابل نقطة إعادة الطلب، مع إبراز صف صنف وصل لحد التنبيه.
4. **`raw_t5_auto_posting_entries.mp4` (`25–30s`):**
   - **الجزء A:** افتح **`/accounting/settings`** وأظهر قسم إعدادات الترحيل الآلي (`Auto-Posting`) وربط حسابات المشتريات والموردين والمخزون.
   - **الجزء B:** افتح **`/accounting/entries`** وأظهر القيد اليومي المرحّل تلقائياً بأطراف المدين والدائن متوازنة ومربوطة برقم المستند.
5. **`raw_t5_income_vat.mp4` (`20–25s`):**
   - **الجزء A:** افتح **`/accounting/income-statement`** واستعرض بنود الإيرادات والتكاليف وصافي الدخل مباشرة على الشاشة (بدون لمس أو عرض أي زر تصدير PDF/Excel).
   - **الجزء B:** افتح **`/accounting/vat-report`** وأظهر ملخص ضريبة القيمة المضافة للمدخلات والمخرجات على الشاشة مباشرة.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T5_Shot01_Six_Station_Procurement_To_Accounting_Rail
PALETTE: Night #081110 backdrop, Petrol #013735 / #3EC8B7, Persimmon #E2603F / #FF8A68, Hairline #1C2E2C
TOKENS: import ../../assets/tokens.css
REFERENCE: Persistent top RTL progress rail across T5 stations
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked architectural header bar inside top safe zone (16:9 top 32px; 9:16 top 180px).
SUBJECT: 6 clean minimalist nodes linked by a 2px hairline rail labeled R->L: "شراء" -> "مورد" -> "مخزون" -> "ترحيل" -> "قيود" -> "دخل وضريبة".
MOTION: Active 2px #E2603F bar fills R->L in 16f cubic-bezier(0.16, 1, 0.3, 1) as each station enters; completed nodes switch to #3EC8B7 with a single 1px settle ring.
CONSTRAINTS: Strict R->L progression, IBM Plex Sans Arabic Bold, letter-spacing normal, zero emojis, zero logo, zero #9F59FF or #F5D48A.
AUDIO: soft_tick on each station unlock.
```

```text
SHOT: T5_Shot02_PO_To_Supplier_Payment_And_Reorder_Alert
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t5_purchase_orders.mp4 + ../../assets/raw-screens/raw_t5_supplier_payments.mp4 + ../../assets/raw-screens/raw_t5_reorder_points.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Zoom 1.00 -> 1.10 on purchase order receive button, RTL Slide (200ms) into supplier payment row, then RTL Whip into reorder point alert row.
SUBJECT: Approved PO status flipping to #0F8A5F, supplier balance updating in tabular-nums, and low-stock reorder threshold row highlighted cleanly.
MOTION: AST-04 24px #E2603F ring cursor hovers 6f and clicks receive; 2px #E2603F accent wipes R->L across the reorder alert bar in 10f ease-maxp.
CONSTRAINTS: Blur supplier tax/bank/phone fields 12px, tabular-nums on all quantities and totals, zero OS cursor, zero faces, zero glitch.
AUDIO: single_click on PO & payment confirm, swoosh_200ms on whip, soft_tick on reorder alert.
```

```text
SHOT: T5_Shot03_AutoPosting_Toggle_To_Balanced_Entry
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Night Petrol #3EC8B7, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t5_auto_posting_entries.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro punch 1.00 -> 1.08 on Auto-Posting toggle in `/accounting/settings`, followed by clean RTL Slide into the balanced journal entry in `/accounting/entries`.
SUBJECT: Auto-Posting switch activating in `#013735` and a balanced Debit/Credit entry row linked to the PO reference number.
MOTION: AST-04 clicks Auto-Posting toggle (6f pulse); RTL Slide reveals `/accounting/entries` where a crisp 1px #3EC8B7 hairline underlines Debit and Credit totals R->L in 12f.
CONSTRAINTS: Strict R->L motion, IBM Plex Mono tabular-nums for account codes and amounts, zero OS cursor, zero spin/bounce.
AUDIO: single_click on toggle, soft_tick on balanced journal settle.
```

```text
SHOT: T5_Shot04_Income_VAT_OnScreen_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash to Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t5_income_vat.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on net income and VAT summary figures on screen, then centered locked frame for closing manifesto and AST-02.
SUBJECT: On-screen `/accounting/income-statement` and `/accounting/vat-report` numbers settling cleanly (zero export buttons), followed by "أمر الشراء والمخزن والقيد المحاسبي. في دورة واحدة." and AST-02 with keyword "محاسبة".
MOTION: Summary figures settle 1.20 -> 1.00 in 6f with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card, then AST-02 executes its exact 3.0s choreography.
CONSTRAINTS: Strictly NO PDF/Excel export icons or claims in ReportDetailsViewer, logo ONLY inside final 3.0s AST-02, zero prices, zero invented %, zero emojis.
AUDIO: clean_coin on report settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `من أمر الشراء إلى قائمة الدخل وتقرير القيمة المضافة: دورة المشتريات والمخزون والمحاسبة التلقائية في MaxP`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  أمر الشراء والمخزن والقيد المحاسبي. في دورة واحدة.
  شاهد كيف يبدأ أمر الشراء في /procurement/purchase-orders، وتُتابع دفعات الموردين وتنبيهات إعادة الطلب في المخزون بدون أوراق متفرقة.
  ومع تفعيل الترحيل الآلي في /accounting/settings تتكوّن القيود اليومية تلقائياً وتظهر قائمة الدخل وتقرير ضريبة القيمة المضافة أمامك مباشرة على الشاشة.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «محاسبة» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «محاسبة»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة دورة المشتريات والمخزون والترحيل المحاسبي الآلي:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T5
  ابدأ من /procurement/purchase-orders وفعّل الترحيل الآلي في /accounting/settings لمتابعة قيودك وقائمة الدخل وتقرير القيمة المضافة من مكان واحد.
  ```
- **الهاشتاجات:**
  `#MaxP #المحاسبة_التلقائية #إدارة_المشتريات #إدارة_المخزون #قائمة_الدخل #ضريبة_القيمة_المضافة #نظام_ERP`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) يتوسطها مسار `RTL (R→L)` مضيء باللون `#FF8A68` يربط بطاقة أمر شراء ومخزون يميناً بقيد محاسبي متوازن ومؤشر قائمة دخل رقمي (`IBM Plex Mono`) يساراً، وفوق المسار عنوان أبيض جريء: `من الشراء` وتحته بلون `#FF8A68`: `للقيد الآلي` بدون أي وجوه أو أسعار أو أيقونات PDF/Excel أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce Season 2 Full-Cycle Authority Tour `T5` (`S2_T5_procurement-warehouse-accounting-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T5-procurement-warehouse-accounting-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_t5_purchase_orders.mp4`, `raw_t5_supplier_payments.mp4`, `raw_t5_reorder_points.mp4`, `raw_t5_auto_posting_entries.mp4`, `raw_t5_income_vat.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for account codes, totals, and URLs.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact contiguous `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) rail fills, transitions, and underlines using `AST-04` 24px Persimmon ring cursor (blur supplier tax/bank/phone PII 12px; hide OS cursor).
5. Preserve the exact closing line «أمر الشراء والمخزن والقيد المحاسبي. في دورة واحدة.» and finish with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة محاسبة — حساب مجاني بدون بطاقة» (`محاسبة` in `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Truth & Brand Guardrails: DO NOT claim or depict PDF or Excel export inside `ReportDetailsViewer` or `/accounting/income-statement` or `/accounting/vat-report`. ZERO prices, ZERO 14-day trial claims, ZERO guarantees, ZERO invented percentages, ZERO `/register/merchant`, ZERO `#9F59FF`/`#F5D48A`, ZERO RGB Glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_T5_procurement-warehouse-accounting-tour_16x9_v1.mp4`
   - `output/S2_T5_procurement-warehouse-accounting-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_T5_procurement-warehouse-accounting-tour_1x1_v1.mp4`
```
