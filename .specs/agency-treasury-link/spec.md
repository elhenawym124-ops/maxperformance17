# Spec — Agency ↔ Treasury Bridge (Delta Spec)

> مرجع التنفيذ. أي سلوك مش مكتوب هنا = بره النطاق.

---

## 1. المكوّن الجديد

`apps/backend/services/agencyFinanceBridgeService.js`

```js
module.exports = {
  getFinancePolicy,          // (prisma, companyId) -> Policy
  resolveMode,               // (policy, hasTreasury) -> 'OFF'|'SUGGEST'|'AUTO_CONFIRM' + guard
  recordCollection,          // (tx, {companyId, client, payment, userId}) -> {posting, treasuryTx, mode}
  reverseCollection,         // (tx, {companyId, paymentId, userId, reason}) -> {reversal, posting}
  recordAgencyExpense,       // (tx, {companyId, client, extraService, userId}) -> {expense, posting}  [P3]
  listCollections,           // (prisma, {companyId, clientId?, month?}) -> rows
  withAgencyLock,            // (prisma, companyId, fn) -> fn(tx)
  SOURCE_TYPES: { AGENCY_CLIENT_PAYMENT, AGENCY_PAYMENT_REVERSAL, AGENCY_EXTRA_EXPENSE },
};
```

**قاعدة إلزامية:** كل دوال `tx` بتاخد transaction client — الـ service **لا** يفتح `$transaction` بنفسه. صاحب القرار هو الـ controller.

---

## 2. سياسة المالية (Data Contract)

`companies.settings.agencyData.settings.finance`

```ts
type AgencyFinancePolicy = {
  mode: "OFF" | "SUGGEST" | "AUTO_CONFIRM"; // default "OFF"
  defaultTreasuryAccountId: string | null;   // null => resolveTreasuryAccount
  autoPostEnabledAt: string | null;          // ISO — 7-day grace guard
  includeExtras: boolean;                    // default true  (بند إضافي = إيراد محصّل)
  adSpendModel: "CLIENT_DIRECT" | "AGENCY_PAID"; // default CLIENT_DIRECT — بلا ترحيل
  expenseCategoryId: string | null;          // كاتيجوري "تسويق وحملات إعلانية" لو موجودة
  updatedAt: string;
  updatedBy: string | null;
};
```

قراءة السياسة: دمج الافتراضيات مع المحفوظ + `try/catch` يرجع `OFF` عند أي JSON تالف (نفس نمط `parseAgencyData`).

**تجاوز لكل عميل:** `client.adSpendModel` (اختياري) بيتقدّم على سياسة الشركة — العميل اللي الوكالة بتدفع عنه إعلاناته بيتحدد لوحده، والباقي `CLIENT_DIRECT`. الحقل ده بيتقرأ في P3 فقط (ترحيل المصروف)؛ مفيش أثر ليه في P0/P1.

`resolveMode(policy, hasTreasury)`:

| شرط | النتيجة |
|---|---|
| `mode === 'OFF'` | `{ mode:'OFF', guard:null }` |
| `mode === 'AUTO_CONFIRM'` و`!hasTreasury` | `{ mode:'SUGGEST', guard:'NO_ACTIVE_TREASURY' }` |
| `mode === 'AUTO_CONFIRM'` و`autoPostEnabledAt` أقل من 7 أيام | `{ mode:'SUGGEST', guard:'SEVEN_DAY_GRACE', daysRemaining }` |
| غير ذلك | `{ mode, guard:null }` |

---

## 3. آلة الحالة (Posting State Machine)

```
                 recordCollection
                        │
        ┌───────────────┼────────────────┐
        │               │                │
   mode=OFF        mode=SUGGEST     mode=AUTO_CONFIRM
        │               │                │
   (لا سجل)      PENDING_CONFIRM      POSTED
                        │                │
             confirm ───┘                │
                │                        │
             POSTED  ────── reverse ─────┘
                │                 │
              VOID  ◄─────────────┘ (سجل عكس منفصل، الأصل يفضل POSTED)
```

- `PENDING_CONFIRM → VOID`: مسموح (رفض الاقتراح، مفيش فلوس).
- `POSTED → VOID`: **ممنوع** (`financialPostingService.voidFinancialPosting` بيرفض — سليم محاسبياً). العكس بيتم بسجل معاكس `AGENCY_PAYMENT_REVERSAL` + حركة خزينة `WITHDRAWAL`/`COLLECTION_REVERSAL`.
- `PENDING_CONFIRM → POSTED`: مرة واحدة فقط. تأكيد تاني = `no-op` يرجع `alreadyPosted:true`.

---

## 4. مفتاح الهوية (Idempotency Keys)

| الحدث | `sourceType` | `sourceId` |
|---|---|---|
| تحصيل دفعة | `AGENCY_CLIENT_PAYMENT` | `payment.id` |
| عكس تحصيل | `AGENCY_PAYMENT_REVERSAL` | `payment.id` |
| مصروف على حساب عميل (P3) | `AGENCY_EXTRA_EXPENSE` | `extraService.id` |

`financial_postings` عنده `@@unique([companyId, sourceType, sourceId])` — التكرار مستحيل على مستوى الـ DB، مش على مستوى الكود.

---

## 5. الترتيب الذرّي (Mandatory Order)

**مهم:** `pg_advisory_xact_lock` بيمسك معاملة واحدة. لو أي استعلام جواها فشل، Postgres بيلغي المعاملة كلها —
فمستحيل نعمل `try/catch` جوه نفس المعاملة ونكمّل. عشان كده المال والـ JSON في معاملتين منفصلتين،
وكل واحدة ذرّية لوحدها:

**أ. حفظ الدفعة (معاملة 1):**

```
1. await tx.$queryRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', companyId)
2. اقرأ company.settings جوّه الـ tx (fresh — مش من الذاكرة)
3. عدّل JSON في الذاكرة (payments push)
4. company.update({ settings })   ← الحفظ بيحصل هنا وبس
```

**ب. ترحيل المال (معاملة 2 — `agencyFinanceBridge.recordCollection`):**

```
1. findUnique(financialPosting, AGENCY_CLIENT_PAYMENT, payment.id)  ← موجود؟ ارجع (idempotent)
2. resolveTreasuryAccount(policy.defaultTreasuryAccountId)
3. mode = resolveMode(policy, hasTreasury)
   - OFF            => ارجع بدون أي كتابة
   - AUTO_CONFIRM   => balance += amount + treasuryTransaction{ type:'COLLECTION' } + posting POSTED
   - SUGGEST        => posting PENDING_CONFIRM فقط (صفر فلوس)
```

**قاعدة الفشل:** فشل (ب) **لا يرجّع** الدفعة — بيرجع `treasury.status='PENDING_RETRY'` ويتسجل في اللوج،
وإعادة المحاولة آمنة لأن المفتاح `payment.id` (لو الصف اتكتب في محاولة سابقة، بيرجع الموجود).

**ج. حذف دفعة (العكس أولاً):**

```
1. reverseCollection (معاملة مستقلة) — فشلها = 409 والحذف ما بيحصلش
   - PENDING_CONFIRM => VOID (صفر فلوس)
   - POSTED          => حركة COLLECTION_REVERSAL + سجل AGENCY_PAYMENT_REVERSAL
2. withAgencyLock: امسح الدفعة من JSON
```

**بعد الـ commit (غير حاجز):**

```
AccountingAutoPostingService.postCollection(companyId, paymentId, {userId})  // P2
```

---

## 6. تغييرات المخطط (Schema Delta)

`apps/backend/prisma/schema/treasury_expenses.prisma`:

```prisma
model CompanyExpense {
  // ... الحقول الحالية كما هي
  referenceType String?   /// AGENCY_EXTRA_EXPENSE, ...
  referenceId   String?

  @@unique([companyId, referenceType, referenceId], name: "company_expense_ref_key")
  @@index([referenceType])
}
```

⚠️ **قيد مهم:** `company_expenses` بتُنشأ في مكانين — Prisma schema + `DDL_STATEMENTS` الخام (treasuryExpensesController.js:25). لازم التغيير يتكرر في الاتنين، بصيغة idempotent:

```sql
ALTER TABLE "company_expenses" ADD COLUMN IF NOT EXISTS "referenceType" TEXT;
ALTER TABLE "company_expenses" ADD COLUMN IF NOT EXISTS "referenceId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "company_expense_ref_key"
  ON "company_expenses" ("companyId","referenceType","referenceId")
  WHERE "referenceId" IS NOT NULL;
```

(UNIQUE جزئي — لأن الصفوف القديمة كلها `NULL`.)

`treasury_transactions.type` قيم جديدة (العمود نص حر، مفيش Enum):

| type | المعنى | الإشارة |
|---|---|---|
| `COLLECTION` | تحصيل من عميل | `+` |
| `COLLECTION_REVERSAL` | عكس تحصيل | `-` |

`financialPostingService` delta: بارامتر اختياري واحد

```js
async function confirmFinancialPosting(companyId, postingId, { treasuryAccountId, userId, treasuryTransactionType = null })
// type: treasuryTransactionType || (direction === 'IN' ? 'DEPOSIT' : 'WITHDRAWAL')
```

بدون تمرير البارامتر = نفس السلوك الحالي حرفياً (صفر تأثير على المعمل/الموردين).

---

## 7. الـ API الجديد (تحت `/api/v1/agency`)

كل المسارات: `verifyToken.authenticateToken` + `checkAppAccess('marketing-agency-pro')`.

| Method | Path | الصلاحية | الوظيفة |
|---|---|---|---|
| `GET` | `/finance/policy` | — | السياسة الحالية + هل الخزينة مفعّلة |
| `PUT` | `/finance/policy` | `settings.manage` | تعديل السياسة |
| `GET` | `/finance/collections?clientId&month` | — (أداة الوكالة فقط) | قائمة الترحيلات + الحالة |
| `POST` | `/finance/collections/:paymentId/confirm` | `treasury.expenses.create` | ترحيل اقتراح |
| `POST` | `/finance/collections/:paymentId/void` | `treasury.expenses.approve` | رفض اقتراح |
| `POST` | `/finance/sync?dryRun=1` | `treasury.capital.manage` | Backfill يدوي (P4) |

**عقود الاستجابة** (ثابتة — الواجهة بتعتمد عليها):

```ts
// GET /finance/policy
{ success:true, data:{ policy:AgencyFinancePolicy, treasuryAppActive:boolean,
                       treasuryAccounts:{id,name,type,currency,balance}[], modeEffective:"OFF"|"SUGGEST"|"AUTO_CONFIRM" } }

// GET /finance/collections
{ success:true, data:{ items:[{ paymentId, clientId, clientName, month, amount, method,
                                status:"OFF"|"PENDING_CONFIRM"|"POSTED"|"VOID",
                                postingId, treasuryAccountId, postedAt, guard }],
                       summary:{ collected, posted, pending } } }

// POST .../confirm
{ success:true, data:{ postingId, status:"POSTED", treasuryAccountId, newBalance } }
// 404 POSTING_NOT_FOUND | 409 ALREADY_POSTED | 409 ALREADY_VOID | 403 INSUFFICIENT_PERMISSIONS
// 422 NO_TREASURY_ACCOUNT
```

---

## 8. تعديلات الواجهة (UI Contract)

| الشاشة | الملف | التغيير |
|---|---|---|
| تبويب الفواتير | `pages/agency/dashboard/AgencyInvoicesTab.tsx` | شارة صغيرة في هيدر التبويب: `خزينة: 12 مرّحل / 3 معلّق` + زرار فتح `AgencyFinancePolicyDialog` |
| كارت الفاتورة | `AgencyInvoiceCard.tsx` | chip حالة: `في الخزينة ✓` (success) / `بانتظار الترحيل` (warning) / مفيش (off) |
| حوار الدفعة | `client-detail/AgencyPaymentDialog.tsx` | تحت الحفظ: سطر واحد "هتترحّل للخزينة: نعم/اقتراح/لا" — نص فقط، بدون تحكم جديد |
| سياسة المالية | `dashboard/AgencyFinancePolicyDialog.tsx` (جديد ~120 سطر) | وضع + خزينة افتراضية + تحذير Grace |
| دفتر الخزينة | `treasury-expenses/TreasuryCapitalTab.tsx` | إضافة حالتين في `typeLabel` + switch الشارة فقط. (`isPositive` مبني على إشارة `amount` أصلاً — مفيش تغيير) |

**قوانين التصميم:** توكنز فقط (`text-success`, `bg-warning/10`)، `tabular-nums` للأرقام، RTL منطقي (`ms-`/`me-`)، بدون subtitles شرح، بدون emoji في العناوين.

---

## 9. مصفوفة الحالات الحديّة

| السيناريو | المتوقع |
|---|---|
| double-click على "تسجيل الدفعة" | دفعة واحدة، `financial_postings` واحد، حركة خزينة واحدة (`P2002` يتم التقاطه ويرجع السجل الموجود) |
| تطبيق الخزينة مش مفعّل | الدفعة تُحفظ 201، `mode='OFF'/'SUGGEST'`، صفر 403/500 |
| مفيش ولا حساب خزينة نشط | `mode='SUGGEST'` + `guard='NO_ACTIVE_TREASURY'` |
| `amount` بتاع الدفعة > المتبقي | نفس السلوك الحالي (دفعة مقدمة) — الخزينة بتستلم المبلغ الفعلي |
| تعديل مبلغ الفاتورة بعد الترحيل (Meta sync) | `financial_postings.amount` ثابت. الشاشة تعرض `variation` ولا تعدّل الخزينة |
| حذف دفعة `PENDING_CONFIRM` | الدفعة تُحذف + الـ posting يتحول `VOID` (مفيش فلوس) |
| حذف دفعة `POSTED` | الدفعة تُحذف + `AGENCY_PAYMENT_REVERSAL` posting + حركة `COLLECTION_REVERSAL` + GL revers |
| عكس مرتين | المرة التانية `no-op` (`alreadyReversed`) |
| تينانت A يحاول قراءة posting تينانت B | 404 (الفلترة بـ companyId قبل الـ id) |
| `settings` JSON تالف | السياسة = `OFF` + الدفعة تُحفظ عادي |
| الخزينة رصيدها أقل من المبلغ | مسموح (رصيد سالب)، مع تنبيه في الرد `warning:'NEGATIVE_BALANCE'` |
| كتابتين متوازيتين لنفس الشركة | Advisory lock → الاثنين بيتحفظوا، المجموع صحيح |

---

## 10. معايير القبول (Acceptance)

1. **Idempotency:** 10 طلبات متتالية لنفس الدفعة = صف واحد في `financial_postings` + حركة واحدة.
2. **الاتساق:** `sum(financial_postings WHERE status=POSTED AND direction=IN)` = `sum(treasury_transactions WHERE type=COLLECTION)` لنفس الشركة — اختبار آلي.
3. **العزل:** شركتين بنفس `paymentId` = سجلين منفصلين، ومفيش تداخل في الأرصدة.
4. **صفر تراجع:** مع `mode='OFF'` (كل التينانتس الحالية) — عدد صفوف `treasury_transactions` قبل وبعد 6 عمليات وكالة = نفسه.
5. **عدم الكسر:** تسجيل الدفعة بيرجع 201 حتى لو تطبيق الخزينة `CANCELLED` أو `EXPIRED`.
6. **الواجهة:** 390px + ديسكتوب، صفر console errors، الرقم بلاتيني `tabular-nums`.
7. **GL:** مع تفعيل `accounting`، `postCollection` ينتج قيد `مدين: 110101 / دائن: 4101` مرة واحدة، وعند الفترة المقفولة يدخل `unposted_entries`.
