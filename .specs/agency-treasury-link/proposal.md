# Proposal — ربط أداة وكالة التسويق بأداة الخزينة والنفقات

> **الحالة:** مسودة معتمدة للتنفيذ على مراحل — P0 فقط قابلة للبدء فور الموافقة.
> **النطاق الزمني:** 5 مراحل، كل مرحلة قابلة للتراجع لوحدها.

---

## 1. المشكلة (Pain Point)

`marketing-agency-pro` و`treasury-expenses-pro` أداتان منفصلتان تماماً في MaxP:

- **الوكالة** تحسب فلوسها بس — مفيش أي أثر لأي جنيه في الخزينة.
- **الخزينة** بتسجل نفقات وإيداعات رأس مال بس — مفيش أي إيراد أو تحصيل.

النتيجة التجارية: صاحب الوكالة عنده *عرض* إيرادات في `/agency` و*رصيد* مختلف في `/treasury-expenses`، والتقارير الضريبية و P&L ناقصة، ومحدش يقدر يجاوب "العميل الفلاني دفع ولا لأ" من مكان واحد.

**المشكلة التقنية الجذرية:** فلوس الوكالة محفوظة كـ JSON في `companies.settings.agencyData` — مش صفوف في قاعدة البيانات. يعني:
1. مفيش Transaction Boundary بين "تسجيل الدفعة" و"نزول الفلوس الخزينة".
2. مفيش هوية ثابتة للفاتورة (بتتحسب لحظياً في `getInvoices` من بيانات Meta الحية).
3. الكتابة كلها Last-Write-Wins: `saveAgencyData` (agencyController.js:24) بتقرأ الإعدادات كاملة وتكتبها — كتابتين متوازيتين = دفعة بتضيع.

---

## 2. الوضع الحالي — مصفوفة الفجوات

| # | الحدث في الوكالة | مكان الحدث | أثر في الخزينة حالياً | أثر في دفتر الأستاذ (GL) |
|---|---|---|---|---|
| 1 | تحصيل دفعة من عميل | `POST /agency/clients/:id/payments` (agencyController.js:747) | ❌ صفر | ❌ صفر |
| 2 | حذف دفعة | `DELETE .../payments/:paymentId` (:812) | ❌ صفر (مفيش أثر أصلاً) | ❌ صفر |
| 3 | تحصيل فاتورة (علامة) | `PATCH .../invoices/:month/status` (:1094) | ❌ صفر | ❌ صفر |
| 4 | بند إضافي (خدمة) | `POST .../extra-services` (:605) | ❌ صفر | ❌ صفر |
| 5 | بند `EXTERNAL_EXPENSE` (مصروف إعلاني/اشتراك أدوات) | نفس المسار | ❌ **مصروف حقيقي متسجل كإيراد** | ❌ صفر |
| 6 | إنفاق إعلاني (ad spend من Meta) | `sync-meta` / `import-csv` | ❌ صفر (وهو أصلاً مش فلوس الوكالة) | ❌ صفر |
| 7 | مصروف تشغيلي للوكالة | — | ✅ بس من شاشة الخزينة يدوي | ✅ `AccountingAutoPostingService.postExpense` |

### اللي موجود وجاهز لإعادة الاستخدام (مهم — مش هنعيد اختراعه)

| المكوّن | الملف | اللي بيقدمه |
|---|---|---|
| `financial_postings` (UNIQUE `companyId+sourceType+sourceId`) | `prisma/schema/treasury_expenses.prisma:127` | مفتاح Idempotency جاهز = صفر تكرار عند الـ retry/double-click |
| `createOrGetFinancialPosting` / `confirmFinancialPosting` / `voidFinancialPosting` | `services/financialPostingService.js` | ترحيل IN/OUT آمن مع Lock على الخزينة + PENDING_CONFIRM |
| `PENDING_CONFIRM` + تأكيد لاحق | نفس الملف + `dentalFinancialController.confirmPosting` | نموذج "اقتراح ← مراجعة ← ترحيل" مطبّق بالفعل في المعمل |
| `treasury_transactions.runningBalance` | `treasuryExpensesController.createExpense` | نمط الحركة النقدية الصحيح |
| `AccountingAutoPostingService.postExpense` / `reverseDocument` | `services/accountingAutoPostingService.js` | ترحيل GL idempotent + عكس آلي + طابور الفترات المقفولة |
| `resolveTreasuryAccount` | `financialPostingService.js:91` | اختيار خزينة افتراضية/نشطة بأمان |

**الخلاصة:** البنية التحتية موجودة بالكامل. الناقص هو *طبقة وسيطة واحدة* بين الوكالة والمالية.

---

## 3. الحل المقترح — مبدأ "الأحداث النقدية فقط"

> **قاعدة صارمة:** لا يعبر الحدود شيء *لم يتحقق نقداً*. الفواتير المحسوبة والاستحقاقات (Accrual) ممنوعة في P0–P2.

يعبر الحدود 3 أنواع أحداث فقط:

1. **تحصيل** من عميل → `treasury IN` (+ GL إيراد).
2. **مصروف على حساب عميل** (إعلان مدفوع من الوكالة / اشتراك أدوات) → `company_expenses` + `treasury OUT` (+ GL مصروف).
3. **عكس** لأي من الاثنين عند الحذف/الإلغاء.

كل حدث يكتب 3 سجلات ذرّياً في نفس `prisma.$transaction`:

```
treasury_transactions  →  movement + runningBalance
treasury_accounts      →  balance (مع SELECT ... FOR UPDATE)
financial_postings     →  هوية الحدث + الحالة (POSTED | PENDING_CONFIRM | VOID)
```

وبعد الـ commit (Non-blocking) → `accountingAutoPostingService` للـ GL.

### القيم الافتراضية = صفر تغيير سلوك

السياسة في `agencyData.settings.finance` وافتراضها `OFF`:

| وضع | السلوك |
|---|---|
| `OFF` (default) | زي النهاردة بالحرف. مفيش أي سطر زيادة في الخزينة. |
| `SUGGEST` | نسجل `financial_postings` بحالة `PENDING_CONFIRM` (مفيش فلوس بتتحرك) + شارة في الشاشة. |
| `AUTO_CONFIRM` | ترحيل تلقائي فور التسجيل. |
| `AUTO_CONFIRM` + Grace 7 أيام | زي المعمل بالظبط (`autoEnabledAt`). |

يعني **أي تينانت مش مفعّل هيفضل شغال بنفس الكود الحالي** — وده أهم ضمان "ميحصلش مشاكل".

---

## 4. القرارات الهندسية (Trade-offs)

| القرار | البديل المرفوض | السبب |
|---|---|---|
| ترحيل التحصيلات فقط، لا الفواتير المحسوبة | ترحيل الفاتورة عند العرض | المبلغ بيتغير بعد `sync-meta` → إيراد مضاعف/غلط |
| مفتاح `AGENCY_PAYMENT:<paymentId>` | `clientId:month` | الدفعة كيان ثابت، الشهر بيتكرر عليه أكتر من دفعة |
| سجل `financial_postings` هو "مصدر الحقيقة المالية" | الاعتماد على JSON | JSON مالوش Transaction ولا مراجعة ولا عكس |
| تعديل `company_expenses` بإضافة `referenceType/referenceId` | جدول جديد | صفر Migration خطر + نفس الشاشة والتقارير |
| قفل `pg_advisory_xact_lock(companyId)` | `SELECT FOR UPDATE` على `companies` | قفل الجدول بيحتاج تغيير DB؛ والـ advisory قفل نطاقه الجلسة |
| endpoint تحت `/agency/finance/*` | استخدام `/api/v1/treasury/*` داخلياً | `treasuryRoutes` بتحمي كل مساراتها بـ app + permission (treasury-expensesRoutes.js:9-11) → هتكسر شغل الوكالة |
| إعادة استخدام مفاتيح صلاحيات `treasury.*` | صلاحية جديدة `agency.finance.*` | الصلاحيات بتتزرع في DB؛ مفتاح جديد = seed + mapping لكل تينانت |

---

## 5. الحدود (Scope) وغير الحدود (Non-Goals)

**داخل النطاق:**
- `apps/backend/services/agencyFinanceBridgeService.js` (جديد).
- `agencyController.js`: 4 مسارات لمسها فقط (payments add/delete، extras add/delete) + 2 endpoints جديدة.
- `treasury_expenses.prisma`: 2 عمود اختياري + index.
- `treasuryExpensesController.js`: DDL idempotent للأعمدة الجديدة.
- `financialPostingService.js`: بارامتر اختياري واحد (`treasuryTransactionType`) بدون تغيير الافتراضي.
- `TreasuryCapitalTab.tsx`: حالات نوع حركة جديد في الـ switch (سطر واحد لكل switch).
- `AgencyInvoicesTab` / `AgencyInvoiceCard` / `AgencyPaymentDialog`: شارة + حالة ترحيل.

**خارج النطاق (صريحاً):**
- ❌ نقل `agencyData` من JSON إلى جداول.
- ❌ ترحيل استحقاقات AR على الفواتير المحسوبة.
- ❌ أي كتابة من الخزينة إلى الوكالة (الاتجاه واحد في P0–P3).
- ❌ تعديل سلوك `financialPostingService` للمعمل أو الموردين.
- ❌ عملات أجنبية (الوكالة `ج.م` = `EGP` الافتراضية في الخزينة).
- ❌ صلاحيات/أدوار جديدة.
- ❌ ربط إنفاق Meta كتكلفة للوكالة (يستنى قرار العمل في P3).

---

## 6. حدود الأمان والعزل بين المستأجرين

- كل استعلام في الـ bridge يبدأ بـ `companyId` من `req.user.companyId` — مفيش `id` واحد بيتقرأ من غير شرط الشركة.
- `financial_postings` UNIQUE مقيّد بالشركة → نفس `sourceId` في تينانتين مختلفين = سجلين منفصلين (مفيش تسريب).
- مسارات `/agency/finance/*` محمية بـ `checkAppAccess('marketing-agency-pro')` + `requirePermission('treasury.view')` (OWNER بيمرق تلقائي — rbacMiddleware.js:422).
- الخزينة **مش** شرط لتسجيل الدفعة: لو الأداة مش مفعّلة → نحفظ الدفعة ونسجل `financial_postings` كـ `PENDING_CONFIRM` مع `guardTriggered='TREASURY_APP_INACTIVE'`. مفيش 403 ومفيش 500 ومفيش فلوس بتضيع.

---

## 7. الأداء

- عمود جديد على `company_expenses` + index فريد جزئي → لا تأثير على الاستعلامات الحالية (الأعمدة nullable).
- Advisory lock نطاقه صف واحد لكل شركة → التنافس على نفس التينانت فقط، والزمن داخل القفل < 15ms.
- كل قراءات شاشة الوكالة الجديدة استعلام واحد (`/agency/finance/collections`) مع `companyId` + index على `financial_postings(companyId, sourceType, sourceId)` الموجود.
- حجم إضافي في `agencyData`: حقل `treasury` صغير جوه كل دفعة (~120 بايت) — negligible أمام حدود `settings` الحالية.

---

## 8. المخاطر المتبقية وقرار التعامل

| الخطر | الاحتمال | التعامل |
|---|---|---|
| تعديل مبلغ الفاتورة بعد التحصيل (Meta sync) | عالي | المبلغ بيتجمّد في `financial_postings.amount` وقت الترحيل؛ الفرق يظهر كـ "فرق أداء" في الشاشة ولا يتم تعديل الخزينة تلقائياً |
| حذف دفعة نقد سُحب فعلاً | متوسط | عكس مسموح دائماً (رصيد الخزينة يقبل سالب زي `createExpense`) + إشعار صريح "الخزينة هتنقص" |
| مستخدم بدون صلاحية يحاول الترحيل | متوسط | 403 برسالة عربية واضحة (`INSUFFICIENT_PERMISSIONS`) بدون كسر تسجيل الدفعة |
| دفعات قديمة قبل التفعيل | عالي | مفيش Backfill تلقائي. سكربت `--dry-run` لكل تينانت، بموافقة صريحة، idempotent بالـ `paymentId` |
| شركة عندها خزينة برصيد سالب بالفعل | منخفض | الترحيل مسموح؛ التنبيه موجود أصلاً في شاشة الخزينة |
