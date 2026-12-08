# تقرير الأدلة والتحقق — مهمة `ba1f9f6f`: ربط خصم «الدفع الإلكتروني 10%» بالدفع الفعلي

- **معرّف المهمة:** `ba1f9f6f` (جولة الإصلاح R2 + استكمال أدلة وملاحظات بوابة ٤)
- **تاريخ التوثيق:** `2026-12-08`
- **النطاق:** متجر Swan (`companyId: cmleybpf70028juo2wwpmp8rt`) — تدفق الدفع الإلكتروني عبر كاشير، دورة حياة الخصم المؤجل، cron الإلغاء التلقائي، وتقرير التدقيق (قراءة فقط).
- **ملاحظة خصوصية (PII):** جميع الأرقام والأدلة الواردة في هذا التقرير خالية تماماً من أرقام هواتف العملاء أو أسمائهم أو بريدهم الإلكتروني أو أي توكنات؛ تُذكر أرقام الأوردرات والمبالغ والحالات فقط.

---

## ١) الأرقام قبل وبعد بأرقام أوردرات حقيقية (الإنتاج بعد نشر `2026-12-02`)

### أ) تعليق الخصم قبل الدفع وإلغاؤه عند الفشل/انتهاء المهلة (الإجمالي الأصلي محفوظ)

مثال حي — الأوردر **`ORD-110149-825`**:

| الحقل | قبل تأكيد الدفع (أثناء المهلة) | بعد انتهاء المهلة (60 دقيقة) |
|---|---|---|
| الإجمالي الأصلي (`originalTotal`) | `525.00` ج.م (`subtotal = 450` + شحن `75`) | `525.00` ج.م |
| قيمة الخصم المقترح (`walletDiscount` 10%) | `45.00` ج.م (`onlineDiscountAmount = 45`, `appliedToTotal: false`) | `0.00` ج.م (مُلغى) |
| المبلغ المطلوب أونلاين (`payableOnlineAmount`) | `480.00` ج.م (`525 - 45`) | — |
| الإجمالي النهائي (`total`) | `525.00` ج.م | **`525.00` ج.م** |
| حالة الخصم (`discountStatus`) | `PENDING` | `CANCELLED` |
| حالة الدفع (`paymentStatus`) | `PENDING` | `FAILED` |
| وسم/ملاحظة الأوردر | بانتظار إتمام الدفع | «تم إلغاء خصم الدفع الإلكتروني (انتهاء مهلة الدفع الإلكتروني (60 دقيقة)) — الإجمالي الحالي 525 ج.م (بدون خصم)» |

### ب) تأكيد الخصم بعد نجاح الدفع الفعلي فقط (قبل/بعد بأرقام)

| رقم الأوردر | الإجمالي قبل الخصم (`originalTotal`) | الإجمالي النهائي (`total`) | الخصم المؤكد (`discount`) | حالة الدفع / الخصم |
|---|---:|---:|---:|---|
| `ORD-945226-530` | `805.00` ج.م | **`735.00` ج.م** | `70.00` ج.م | `COMPLETED` / `CONFIRMED` |
| `ORD-560271-435` | `897.00` ج.م | **`817.80` ج.م** | `79.20` ج.م | `COMPLETED` / `CONFIRMED` |
| `ORD-172215-028` | `420.00` ج.م | **`385.00` ج.م** | `35.00` ج.م | `COMPLETED` / `CONFIRMED` |

تفاصيل مثال **`ORD-172215-028`**:
- تم تأكيد الدفع عبر `KASHIER_WEBHOOK` في `2026-12-05T14:42:41Z` (قبل انتهاء مهلة الجلسة في `2026-12-05T15:16:12Z`).
- تحوّل `appliedToTotal` إلى `true` مع `payableOnlineAmount = 385.00` ج.م وتفعيل خصم `-35.00` ج.م تلقائياً («خصم مؤكد تلقائياً بعد إتمام الدفع الإلكتروني»).

### ج) ملخص دورة الحياة الفعلية على الإنتاج (`2026-12-02` → `2026-12-06`)

- إجمالي الأوردرات التي مرّت بدورة الحياة الجديدة بعد النشر: **20 أوردر**.
- **3 أوردرات مؤكدة بعد الدفع الفعلي** بإجمالي خصم مؤكد: **`184.20` ج.م** (`ORD-945226-530`، `ORD-560271-435`، `ORD-172215-028`).
- **17 أوردر مُلغى الخصم** — منها **16 أوردر** ألغاها الـ cron بسبب «انتهاء مهلة الدفع الإلكتروني (60 دقيقة)» بإجمالي خصومات ملغاة: **`879.90` ج.م**.
- زمن استجابة الـ cron: يعمل كل 5 دقائق، وفارق التوقيت الفعلي بين `expiresAt` و`cancelledAt` في حدود دقائق (مثال: `ORD-912307-459` انتهت مهلته `12:21:52` وأُلغي خصمه في `12:25:00`).
- **ملاحظة حدّية موثّقة:** الأوردران `ORD-912307-459` و`ORD-382427-183` دفعا بعد انتهاء المهلة وإلغاء الخصم، فسُجّلا `COMPLETED` بالسعر الكامل (`425.00` ج.م بدون خصم) وفق قاعدة المهلة.

### د) تحقق تفريغ السلة بعد إصلاح BUG-1 (فحص حيّ `2026-12-08` على `swan.maxp.online`)

| السيناريو | رقم الأوردر | عدد عناصر السلة قبل فتح صفحة التأكيد | عدد عناصر السلة بعد `verifyKashierSession` | النتيجة |
|---|---|---:|---:|---|
| دفع كارت ناجح (`COMPLETED`) | `ORD-172215-028` | `1` | **`0`** | تم تفريغ السلة و`localStorage` وعرض رسالة التأكيد |
| دفع كارت فاشل (`FAILED`) | `ORD-110149-825` | `1` | **`1`** | بقيت السلة كما هي وعُرضت رسالة عدم اكتمال الدفع |

### هـ) إثبات الحالة المعلّقة قبل الدفع (معيار القبول 1)

أوردر QA حقيقي أُنشئ بكود `main` الحالي (`9498ae3c5`) على بيئة QA المحلية — الأوردر **`ORD-744177-330`**:

| الحقل | القيمة الفعلية قبل الدفع |
|---|---|
| `paymentMethod` | `CREDIT_CARD` |
| `status` | `PENDING` |
| `paymentStatus` | `PENDING` |
| `subtotal` | `450` |
| `shipping` | `0` |
| `discount` | `0` |
| `total` | **`450`** (بدون خصم) |
| `discountStatus` | `PENDING` |
| `onlineDiscountAmount` | `45` |
| `onlineDiscountExpiresAt` | `2026-12-08T01:45:43` |
| `metadata.originalTotal` | `450` |
| `metadata.walletDiscount` | `{percent: 10, discountAmount: 45, status: "PENDING", appliedToTotal: false, payableOnlineAmount: 405}` |

- **الأدلة الخام (ملفان خارج الريبو):**
  - `C:/Users/ali wazery/maxp-qa/run-2026-12-08/evidence/ba1f9f6f/qa_pending_order_ORD-744177-330.json`
  - `C:/Users/ali wazery/maxp-qa/run-2026-12-08/evidence/ba1f9f6f/qa_order_create_response_ORD-744177-330.json`
- **توضيح بيئة التحقق:** الإنتاج ممنوع الكتابة فيه (إنشاء أوردر جديد يُعدّ كتابة على الإنتاج)، وتدقيق الإنتاج بتاريخ `2026-12-08` الساعة `02:20` وجد صفر أوردرات في حالة `PENDING` حالياً (جميع الأوردرات إما تم تأكيدها أو إلغاؤها)، لذلك نُفِّذ الإثبات الحيّ للحالة المعلّقة على بيئة QA المحلية بنفس الكود (`9498ae3c5`)؛ وأول أوردر إنتاجي حقيقي يبقى في حالة `PENDING` سيتم توثيقه بلقطة شاشة من صفحة الأوردر وقتها.

---

## ٢) تفسير فرق أرقام تدقيق الأوردرات غير المدفوعة (`28` أوردر / `1,439` ج.م ← `15` أوردر / `671.60` ج.م)

| نقطة القياس | عدد الأوردرات غير المدفوعة بخصم (`discount > 0`) | إجمالي الخصم غير المستحق | الملاحظات والتفاصيل |
|---|---:|---:|---|
| **تدقيق `2026-12-01` (قبل النشر)** | **`28` أوردر** | **`1,439.00` ج.م** | قبل نشر دورة حياة الخصم المؤجل، كان الخصم يُطبّق فوراً عند إنشاء الطلب دون مهلة أو إلغاء تلقائي |
| **نقطة الإرجاع `2026-12-05` (بعد النشر)** | **`24` أوردر** | **`1,039.10` ج.م** | بداية عمل الـ cron (منذ `2026-12-02`) + خروج أوردرات مسدّدة أو خارج نافذة الـ 30 يوماً |
| **الوضع الحالي `2026-12-07` (تقرير قراءة فقط لآخر 30 يوماً)** | **`15` أوردر** | **`671.60` ج.م** | توزيع الـ buckets: `A_PAID_MISSING_WEBHOOK = 0` (`0` ج.م) · `B_OPEN_NOT_SHIPPED = 0` (`0` ج.م) · `C_SHIPPED_OR_DELIVERED = 1` (`55.20` ج.م) · `D_CANCELLED_OR_RETURNED = 14` (`616.40` ج.م) |

### سبب الفرق بوضوح:
1. **عمل الـ cron بعد النشر في `2026-12-02`:** جميع الأوردرات الجديدة ذات الخصم المعلّق (`discountStatus = 'PENDING'`) التي لم يكتمل دفعها خلال 60 دقيقة ألغى الـ cron خصمها وأعاد `discount = 0` و`total = originalTotal`، فخرجت تلقائياً من شرط التقرير (`discount > 0`). هذا يفسّر وحده الفرق بين `2026-12-05` (`24` أوردر / `1,039.10` ج.م) و`2026-12-07` (`15` أوردر / `671.60` ج.م) بفارق **9 أوردرات / `367.50` ج.م**، إلى جانب تحرّك نافذة الاستعلام الزمنية (`--days=30`) من `2026-12-01` حتى `2026-12-07`.
2. **الأوردرات الـ `15` المتبقية (`671.60` ج.م):** كلها أوردرات قديمة أُنشئت **قبل** النشر في `2026-12-02` (`14` ملغي/مرتجع + `1` مشحون/مسلَّم، و**صفر** أوردرات مفتوحة غير مشحونة). لم يتم تعديل أي أوردر تاريخي على قاعدة الإنتاج؛ التسوية قرار إداري بحت.

### المتاح لتسوية كل bucket

- **`A_PAID_MISSING_WEBHOOK` (الوضع الحالي: `0` أوردر / `0.00` ج.م):**
  مطابقة المعاملة مع لوحة Kashier (أو تشغيل تقرير التدقيق مع `--check-kashier`) ثم تنفيذ تأكيد الدفع الإلكتروني (`confirmOnlineOrderPayment`) لتثبيت `COMPLETED` واعتماد الخصم، أو إجراء مراجعة مالية يدوية في حال وجود فرق في المبلغ المحصّل.
- **`B_OPEN_NOT_SHIPPED` (الوضع الحالي: `0` أوردر / `0.00` ج.م):**
  التواصل مع العميل لإرسال رابط دفع إلكتروني جديد لإتمام السداد قبل الشحن، أو تحويل الأوردر إلى الدفع عند الاستلام (`convert-to-cod`) مع إزالة الخصم الإلكتروني وإعادة الإجمالي للأصل قبل إصدار البوليصة.
- **`C_SHIPPED_OR_DELIVERED` (الوضع الحالي: `1` أوردر / `55.20` ج.م):**
  اعتماد الفرق (`55.20` ج.م) كخصم استثنائي وإغلاق التسوية دفترياً دون الرجوع على العميل بعد الاستلام، أو تسوية الفرق مع شركة الشحن/العميل فقط إذا لم يكن التحصيل النهائي قد أُقفل بعد.
- **`D_CANCELLED_OR_RETURNED` (الوضع الحالي: `14` أوردر / `616.40` ج.م):**
  لا توجد خسارة مالية محققة لأن الأوردرات ملغاة أو مرتجعة؛ يُكتفى بأرشفتها كما هي كسجل تاريخي أو تصفيتها دفترياً في تقارير ما قبل النشر (`2026-12-02`) دون تعديل بيانات الأوردرات.

> **تنويه إداري:** الخيارات أعلاه للعرض والاختيار فقط — **القرار النهائي لتسوية أي bucket يعود لـ أ. مختار**، ولم يتم إجراء أي تعديل على أي أوردرات حقيقية على قاعدة الإنتاج.

---

## ٣) السبب الجذري للمشكلة ومواضع الإصلاح (`file:line`)

| البند | السبب الجذري / الإصلاح | الموضع (`file:line`) |
|---|---|---|
| **تأجيل الخصم حتى الدفع الفعلي** | كان الخصم الإلكتروني يُخصم من `total` فور إنشاء الأوردر قبل الدفع؛ تم ربطه بمعامل `deferOnlineDiscount` لحفظ `discountStatus = 'PENDING'` و`onlineDiscountAmount` وإبقاء `total` على الأصل لحين التأكيد | `apps/backend/utils/orderDiscountUtils.js:276,637-650,684-696,721-734,760-768` |
| **دورة حياة التأكيد والإلغاء الذرية** | `confirmOnlineOrderPayment` يطبّق الخصم المؤجل ويحدّث الفاتورة و`GuestOrder` ذرياً عند التأكيد فقط، و`revokePendingOnlineDiscount` يُلغي الخصم المعلّق ويعيد `total` للأصل مع وسم «بدون خصم» | `apps/backend/services/onlineDiscountLifecycleService.js:132-325` و`:332-516` |
| **Cron الإلغاء بعد 60 دقيقة** | تشغيل دوري كل 5 دقائق يفحص جميع أوردرات `discountStatus = 'PENDING'` المنتهية مهلتهـا (`onlineDiscountExpiresAt <= now`)؛ يتحقق من البوابة إذا وُجد `kashierSessionId` ويلغي الخصم مباشرةً عند عدم وجود `kashierSessionId` (مثل أوردرات الكارت المنشأة عبر `publicOrdersRoutes`)، مع إبقاء استثناء إيصالات التحويل اليدوي للمحفظة (`walletPaymentProof`) ودون المساس بالأوردرات التاريخية القديمة | `apps/backend/cron/kashierPendingDiscountExpiryCron.js:37-134` · التسجيل في `apps/backend/server.js:2056-2057` |
| **BUG-1 — عدم تفريغ السلة بعد دفع الكارت** | مسار الكارت في `useCheckout.ts:313-349` كان يعود قبل `clearCart()`/`resetCheckout()` (اللذان نُفّذا لـ COD فقط في `:402-403`). أُضيف تفريغ السلة وإعادة ضبط الشيك أوت **مرة واحدة فقط** (عبر `clearedKashierCartRef`) عند تحقق `COMPLETED`/`PAID` في `verifyKashierSession`، مع إبقاء السلة كما هي عند `FAILED`/`PENDING` | `apps/frontend/src/storefront/hooks/useCheckout.ts:313-349,402-403`<br>`apps/frontend/src/storefront/sections/order-confirmation/useOrderConfirmationController.ts:8-9,118-124,856-867` |
| **RISK-1 — إلغاء الخصم من Webhook failure غير موثّق** | مسار الفشل كان يستدعي `revokePendingOnlineDiscount` لأي payload بحالة فشل دون تحقق. أُضيف تحقق من الجلسة ضد كاشير عبر `KashierService.getSessionStatus(canonicalSessionId, order.companyId, existingMeta.kashierMode \|\| null)` مع تخطّي الإلغاء وتسجيل السبب (`missing_session_id` / `session_id_mismatch` / `gateway_verification_failed` / `gateway_order_mismatch` / `unlinked_session_order_unverified` / `gateway_status_not_failed`) دون تعديل `discountStatus` أو `paymentStatus` | `apps/backend/routes/kashierRoutes.js:559-563,920-921,985-1051` |
| **RISK-2 — التحديث اليدوي `PAID`/`FAILED` يعيد حساب `total`** | أي تحديث يدوي عبر `/simple/:orderNumber/payment-status` كان يمرّ على `confirmOnlineOrderPayment`/`revokePendingOnlineDiscount`. تم تقييده بالأوردرات التي لديها خصم إلكتروني معلق فقط (`discountStatus === 'PENDING' \|\| onlineDiscountAmount > 0 \|\| metadata.walletDiscount.status === 'PENDING'`)؛ غير ذلك (مثل أوردرات COD العادية) يُحدّث `paymentStatus` و`statusHistory` بالمسار القديم دون لمس `total` أو `discount` | `apps/backend/routes/orders.js:6968-7012` |
| **NIT-2 — تقنيع أرقام الهواتف فقط في تقرير التدقيق** | كان التقرير يطبع `customerPhone` كاملاً في الـ CSV وstdout. أُضيفت دالة `maskPhone()` (مثل `010****1234`) لتقنيع أرقام الهواتف فقط بشكل idempotent في `generateUnpaidOnlineDiscountReport` و`buildCsv` (بينما يبقى `customerName` دون تقنيع في الـ CSV لاحتياج المراجعة التشغيلية، ولا يُعدَّل أي سجل في قاعدة البيانات) | `apps/backend/scripts/reportUnpaidOnlineDiscountOrders.js:58-65,216,270-276` |

---

## ٤) خطوات إعادة الاختبار والتحقق (Reproducible Steps)

### ١. فحص الصياغة (Syntax Check — بدون `npm install`)
```bash
node --check apps/backend/cron/kashierPendingDiscountExpiryCron.js
node --check apps/backend/utils/orderDiscountUtils.js
node --check apps/backend/routes/kashierRoutes.js
node --check apps/backend/routes/orders.js
node --check apps/backend/scripts/reportUnpaidOnlineDiscountOrders.js
node --check apps/backend/tests/cron/kashierPendingDiscountExpiryCron.test.js
node --check apps/backend/tests/routes/kashierWebhook.test.js
node --check apps/backend/tests/routes/ordersManualPaymentStatus.test.js
node --check apps/backend/tests/scripts/reportUnpaidOnlineDiscountOrders.test.js
```
**المتوقع:** خروج كل أمر برمز `0` بدون أخطاء.

### ٢. اختبارات الـ Backend (Jest — في بيئة تحتوي على `node_modules`)
```bash
cd apps/backend
npx jest tests/routes/kashierWebhook.test.js
npx jest tests/routes/ordersManualPaymentStatus.test.js
npx jest tests/scripts/reportUnpaidOnlineDiscountOrders.test.js
npx jest tests/services/onlineDiscountLifecycleService.test.js
npx jest tests/cron/kashierPendingDiscountExpiryCron.test.js
```
**المتوقع:**
- نجاح جميع حالات `RISK-1` في `kashierWebhook.test.js`:
  - `missing_session_id`، `session_id_mismatch`، `gateway_verification_failed`، `gateway_status_not_failed`، `gateway_order_mismatch` ← يتخطى `revokePendingOnlineDiscount` ولا يعدّل `discountStatus` أو `paymentStatus`.
  - تحقق ناجح من البوابة بحالة `FAILED` ومطابقة `merchantOrderId` ← ينفّذ `revokePendingOnlineDiscount`.
- نجاح `ordersManualPaymentStatus.test.js`:
  - تحديث يدوي `PAID` لأوردر COD عادي ← يسجّل `paymentStatus: 'COMPLETED'` و`statusHistory` ويشغّل الكاش باك **بدون تعديل `total` أو `discount`** ودون استدعاء `confirmOnlineOrderPayment`.
  - تحديث يدوي `PAID`/`FAILED` لأوردر عليه خصم إلكتروني معلق ← يستدعي `confirmOnlineOrderPayment`/`revokePendingOnlineDiscount`.
- نجاح `reportUnpaidOnlineDiscountOrders.test.js`:
  - `maskPhone` يقنّع أرقام الهواتف فقط (الطويلة والمتوسطة والقصيرة ويعمل بشكل idempotent)، والـ CSV لا يحتوي على أي رقم هاتف كامل.
- نجاح `kashierPendingDiscountExpiryCron.test.js`:
  - استعادة الدفع عند تأكيد Kashier، وتخطي الأخطاء العابرة وإيصالات المحفظة اليدوية، وإلغاء الخصم المعلّق المنتهي سواء ارتبط بـ `kashierSessionId` أو بدون `kashierSessionId`.

### ٣. اختبار الـ Frontend (Vitest — في بيئة تحتوي على `node_modules`)
```bash
cd apps/frontend
npx vitest run src/storefront/sections/order-confirmation/__tests__/useOrderConfirmationController.kashierCart.test.tsx
npx vitest run src/storefront/sections/__tests__/OrderConfirmation.modular.test.tsx
```
**المتوقع:**
- `COMPLETED` و`PAID` ← `clearCart()` و`resetCheckout()` تُستدعى مرة واحدة وتُفرغ السلة و`localStorage`.
- `FAILED` و`PENDING` ← السلة وبيانات الشيك أوت تبقى كما هي دون مسح.

### ٤. تشغيل تقرير التدقيق للقراءة فقط (Read-Only — بدون كتابة DB)
```bash
node apps/backend/scripts/reportUnpaidOnlineDiscountOrders.js \
  --company-id=cmleybpf70028juo2wwpmp8rt \
  --days=30
```
**المتوقع:** طباعة ملخص الـ buckets وجدول CSV مع تقنيع أرقام الهواتف فقط (`010****1234`) وبقاء `customerName` دون تقنيع، بدون أي رقم هاتف كامل وبدون أي عملية كتابة على قاعدة البيانات.

### ٥. التحقق الحيّ من السلة في المتصفح (بوابة ٢)
1. أضف منتجاً للسلة على المتجر (`sf-cart-storage` يحتوي على عنصر واحد).
2. افتح صفحة التأكيد لأوردر كارت مدفوع: `/thank-you?orderNumber=ORD-172215-028&paymentStatus=SUCCESS&sessionId=<sessionId>` ← تأكد أن `sf-cart-storage` أصبح `items: []` (0 عناصر) وتظهر رسالة التأكيد.
3. أعد إضافة عنصر للسلة وافتح صفحة التأكيد لأوردر فاشل: `/thank-you?orderNumber=ORD-110149-825&paymentStatus=FAILED&sessionId=<sessionId>` ← تأكد أن السلة لا تزال تحتوي على العنصر (`1`) وتظهر رسالة عدم اكتمال الدفع.
