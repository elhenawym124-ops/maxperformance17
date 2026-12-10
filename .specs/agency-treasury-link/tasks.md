# Tasks — Agency ↔ Treasury Bridge

> كل مهمة ذرّية. مفيش مهمة تبدأ قبل اللي قبلها في نفس المرحلة.
> **قاعدة:** P0 لا يغيّر أي رصيد خزينة. أي مرحلة تُنشر لوحدها.
>
> **الحالة (2026-12-09):** P0 + P1 منفّذين ومتحققين (21 اختبار وحدة + 26 فحص HTTP E2E على تينانت `sofy@gmail.com` + فحص توازي حقيقي على Postgres). P2–P4 لسه.

---

## P0 — أساس آمن بدون حركة فلوس (بدون Migration) ✅

- [x] **T0.1** `apps/backend/services/agencyFinanceBridgeService.js`: `getPolicy`, `resolveMode`, `withAgencyLock`, `recordCollection`, `reverseCollection`, `getPaymentStatusMap`, `listCollections`, `SOURCE_TYPES`.
  - التحقق: `npx jest __tests__/agencyFinanceBridge.test.js` → 21/21.
  - تحقق: `node scripts/check_requires.js` بدون أخطاء.

- [x] **T0.2** `withAgencyLock` = `pg_advisory_xact_lock(hashtext($companyId))` داخل معاملة + إعادة قراءة `company.settings`.
  - **ملاحظة تنفيذ:** `pg_advisory_xact_lock` بيرجع `void` وPrisma مش بيفكّه → لازم `SELECT 1 ... FROM (SELECT pg_advisory_xact_lock(...))`.
  - التحقق: فحص حقيقي على Postgres — الكتابة المتوازية بتحافظ على كل المفاتيح.

- [x] **T0.3** `addClientPayment` داخل القفل + إعادة قراءة (بدل read-modify-write على المستند كله).
  - التحقق: E2E — الدفعة تُحفظ 201 في كل الأوضاع.

- [ ] **T0.4** نفس القفل على `addExtraService` / `deleteExtraService` / `toggleInvoiceStatus` ⏳ **مؤجل** (لسه بالمسار القديم).
- [ ] **T0.5** `syncClientMetaSpend` / `importClientCsv` بيقروا الإعدادات → نداء Meta → يكتبوا المستند كامل. لو دفعة اتسجلت أثناء النداء، الكتابة القديمة بتمسحها. **الحل المقترح (P0.5):** كتابة موجّهة لعميل واحد بدمج حقول الأداء فقط + القفل. مذكور كخطر معروف في proposal §8.

- [x] **T0.6** `recordCollection` بوضع SUGGEST: سجل `PENDING_CONFIRM` بدون أي حركة رصيد.
  - التحقق: رصيد `1000` قبل/بعد + `financial_postings` صف واحد.

- [x] **T0.7** مسارات `GET/PUT /agency/finance/policy` + `GET /agency/finance/collections`.
  - التحقق: `401` بدون توكن، `200` بعقد مطابق لـ spec §7. `PUT` محمي بـ `settings.manage`.

- [x] **T0.8** شارة الحالة + عدّاد المعلّق في `AgencyInvoicesTab` / `AgencyInvoiceCard`.
  - التحقق: حدّثناها في البناء + مراجعة يدوية للكود (تحقق المتصفح في بوابة النشر أدناه).

- [x] **T0.9** `AgencyFinancePolicyDialog.tsx` (وضع + خزينة افتراضية + نموذج دفع الإعلانات + تحذير Grace).

**بوابة P0:** `npx jest __tests__/agencyFinanceBridge.test.js` أخضر ✅ + صفر صفوف جديدة في `treasury_transactions` مع `mode=OFF` ✅ (متحقق).

---

## P1 — تأكيد ورفض الترحيل ✅

- [x] **T1.1** `POST /agency/finance/collections/:paymentId/confirm` → `confirmFinancialPosting` مع `treasuryTransactionType:'COLLECTION'`.
  - التحقق E2E: الرصيد `5000 → 5400`، حركة واحدة `COLLECTION`، تأكيد تاني = `409 ALREADY_POSTED` وبدون أي تغيير في الرصيد.
- [x] **T1.2** `POST /agency/finance/collections/:paymentId/void` → `voidFinancialPosting` (`PENDING_CONFIRM → VOID` فقط، `POSTED` = 409).
- [x] **T1.3** بارامتر `treasuryTransactionType` الاختياري في `financialPostingService.confirmFinancialPosting` (بدون تمرير = سلوك قديم).
- [x] **T1.4** حالات `COLLECTION` / `COLLECTION_REVERSAL` في `TreasuryCapitalTab` (`typeLabel` + شارة + فلتر التحصيلات).
- [x] **T1.5** حذف الدفعة بيعكس المال أولاً (`COLLECTION_REVERSAL` + سجل عكس) وبعدها يحذف السجل.
  - التحقق E2E: الرصيد رجع `5000`، وحركة `-400` اتسجلت، وحذف تاني آمن.

**بوابة P1:** اختبار الاتساق (spec §10.2) أخضر ✅ + فحص التوازي (10 دفعات متوازية = رصيد 1000 بالظبط) ✅.

### التحقق المنفَّذ (أدلة)

| نوع التحقق | النتيجة |
|---|---|
| Jest — `__tests__/agencyFinanceBridge.test.js` | ✅ 21/21 |
| Jest — حارس الأرشيف المالي `__tests__/agencyArchiveFinanceGuard.test.js` | ✅ 17/17 |
| Jest انحدار — `accountingAutoPosting` + `supplierPaymentService` | ✅ 20/20 |
| تكامل على Postgres حقيقي (SUGGEST → confirm → reverse → isolation) | ✅ الأرصدة `1000 → 1000 → 1250 → 1000` |
| تكامل حارس الحذف على Postgres حقيقي | ✅ محمي بعد التحصيل، بيتحرر بعد العكس |
| توازي حقيقي — 10 دفعات متزامنة | ✅ رصيد `1000` + 10 حركات + 10 سجلات (صفر Lost Update) |
| HTTP E2E على تينانت `sofy@gmail.com` (57 فحص) | ✅ كلها ناجحة (تشمل حارس الحذف النهائي) |
| تعايش مع الأرشيف: عميل مؤرشف وفلوسه في الخزينة | ✅ الدفعة فضلت ظاهرة `archived=true` والتدقيق سليم |
| المتصفح — Playwright (ديسكتوب 1440 + موبايل 390) | ✅ 11/11، صفر console errors، تحويل فعلي من "بانتظار الترحيل" إلى "في الخزينة" |
| `prepush-gate --selftest` | ✅ 3/3 (يكشف ولا يطلع false positives) |
| `node --check` + `check_requires` + oxlint | ✅ نظيف |

---

## P0.5 / P2 — المتبقي

- [ ] **P0.5** قفل + دمج موجّه لـ `syncClientMetaSpend` / `importClientCsv` (خطر ضياع دفعة أثناء المزامنة).
- [ ] **T2.1**已验证: `AUTO_CONFIRM` + Grace 7 أيام (`SEVEN_DAY_GRACE`) + `NO_ACTIVE_TREASURY` → SUGGEST. متحقق في وحدة + E2E.
- [ ] **T2.2** `AccountingAutoPostingService.postCollection` (قيد `110101 / 4101` + طابور الفترات المقفولة).
- [ ] **T2.3** هوك GL بعد الـ commit + إضافة النوع في `retryUnpostedEntry`.
- [ ] **T3.x** المصروف على حساب العميل (`referenceType/referenceId` + migration idempotent + `adSpendModel` لكل عميل).
- [ ] **T4.x** Backfill بـ `--dry-run`.

---

## P3 — المصروف على حساب العميل (يحتاج Migration)

- [ ] **T3.1** Migration idempotent: `referenceType`/`referenceId` على `company_expenses` + UNIQUE جزئي — في `prisma/schema/treasury_expenses.prisma` **و** `DDL_STATEMENTS` (treasuryExpensesController.js:25).
  - التحقق: `npm run prestart` (db push) ثم `\d company_expenses` — الأعمدة موجودة، والصفوف القديمة سليمة.
  - تحقق انحدار: شاشة النفقات الحالية بتعمل CRUD عادي.

- [ ] **T3.2** `recordAgencyExpense` لبند `EXTERNAL_EXPENSE` لما `adSpendModel='AGENCY_PAID'`: `company_expenses` (كاتيجوري "تسويق وحملات إعلانية") + `treasury OUT` + `posting`.
  - التحقق: بند 1,000 → مصروف واحد، حركة `EXPENSE` واحدة، إعادة المحاولة لا تكرر (UNIQUE).

- [ ] **T3.3** تحديث `ExpenseModal`/`ExpensesTab` لعدم السماح بتعديل/حذف صف مرتبط (`referenceId != null`) إلا بعكس صريح.
  - التحقق: محاولة حذف مصروف مرتبط → 409 رسالة عربية.

- [ ] **T3.4** عرض صافي ربح الوكالة = الفواتير − المصروفات المرتبطة (في `getAgencyOverview`).
  - التحقق: رقم مطابق لحساب يدوي على تينانت تجريبي.

**بوابة P3:** مراجعة محاسبية يدوية لـ 5 حالات + تأكيد إن `mode='OFF'` لا ينتج أي مصروف.

---

## P4 — Backfill (اختياري، بموافقة)

- [ ] **T4.1** سكربت `apps/backend/scripts/backfill_agency_treasury.js` بـ `--companyId` + `--dry-run` (default) + `--since`.
  - التحقق: `--dry-run` يطبع عدد الدفعات والفرق المتوقع بدون كتابة.

- [ ] **T4.2** تنفيذ فعلي idempotent (المفتاح = `payment.id`)، مع تقرير `before/after` للأرصدة.
  - التحقق: تشغيل مرتين → عدد الصفوف زي ما هو.

- [ ] **T4.3** توثيق في `docs/` + إضافة سطر في `ACCOUNTING_PLAN.md` إن وُجد.

---

## الموجة 3 — خطة 2026-12-10 (تنفيذ متوازٍ مع وكيل تاني)

> نفس الريبو عليه وكيل تاني شغال على ملفات `agencyController` · `agencyFinanceBridgeService`
> · `accountingAutoPostingService` · `agencyClientExpensesController` (المهام P2/P3).
> عشان كده الموجة دي مقسومة بالملكية لمنع التضارب.

| # | المهمة | المالك | الملفات | الحالة |
|---|---|---|---|---|
| W3.1 | **P0.5** — خدمة دمج المزامنة `agencySyncMergeService` + 10 اختبارات | lead (أنا) | `services/agencySyncMergeService.js` + `__tests__/agencySyncMerge.test.js` | ✅ خلصت |
| W3.2 | **P0.5** — ربط `syncClientMetaSpend` + `importClientCsv` بمسار الدمج داخل قفل الشركة | lead (أنا) | `controller/agencyController.js` | ⏳ محجوزة لحد ما قفل الوكيل التاني يتحرر |
| W3.3 | **P0.5** — هارنس سباق `sync-race-check.js` (إثبات سباق + فحص متزامن HTTP) | lead (أنا) | `scripts/agency-treasury/sync-race-check.js` | ⏳ |
| W3.4 | **P2** — قيد GL للتحصيل + idempotency الدفعات + بوابة المحاسبة | وكيل تاني | `accountingAutoPostingService.js` · `agencyController` · الواجهة | 🔄 شغال (WIP غير مرفوع) |
| W3.5 | **P3** — مصاريف عميل الوكالة → خزينة + GL (شحن أمانة/مصروف/رد) | وكيل تاني | `agencyClientExpensesController.js` · bridge | 🔄 شغال (WIP غير مرفوع) |
| W3.6 | **تكامل** — تدقيق `reconcile` + **فحص GL** (قيد مدين/دائن + idempotency + عكس) | lead (أنا) | `scripts/agency-treasury/gl-check.js` | ✅ خلص — 12/12 + ملاحظة C.06 |
| W3.7 | **تحقق إنتاجي** — `prod-smoke` + `prod-browser` على H2m بعد النشر | lead (أنا) | scripts | ✅ 30/30 + 24/24 بعد النشر |
| W3.8 | **P4.1** — `backfill-dry-run` (قراءة فقط، يقيس الفجوة التاريخية) | lead (أنا) | `scripts/agency-treasury/backfill-dry-run.js` | ✅ (تينانت الاختبار: دفعة 4,000 بلا ترحيل) |
| W3.9 | **P4.2** — منفّذ الـ backfill (`--apply` صريح، dry-run افتراضي، idempotent) | lead (أنا) | `scripts/agency-treasury/backfill-apply.js` | ✅ جاهز ومتحقق على تينانت الاختبار |
| W3.10 | تشغيل الـ backfill على تينانت إنتاجي | مالك الشركة | — | ⏳ محتاج موافقة صريحة + اختيار الوضع (SUGGEST آمن / AUTO_CONFIRM بفلوس) |
| W3.11 | **تدقيق تصنيف القيود القديمة** (`gl-reclass-audit`: 4101→4103، مصروف على 5301، غير متوازن) | lead (أنا) | `scripts/agency-treasury/gl-reclass-audit.js` | ✅ متحقق: كشف قيدين مزروعين، وصفر ملاحظات بعد التنظيف |

### نتائج الموجة 3 (أدلة)

| البند | النتيجة |
|---|---|
| P0.5 خدمة الدمج + اختبارات | ✅ 10/10 (idempotent، isPaid محفوظ، ملاحظات يدوية محفوظة) |
| P0.5 إثبات السباق قبل الإصلاح | 🔴 15 دفعة متزامنة → **12 لحقت** (3 ضاعت) |
| P0.5 بعد الإصلاح | ✅ 15/15 لحقت · `sync-race-check` 11/11 |
| P2 فحص GL (شغل وكيل تاني) | ✅ قيد POSTED متوازن 250/250 · مدين `110101` · idempotent · العكس بيرجع الصافي صفر |
| **ملاحظة C.06** | ✅ **اتصلحت:** إيراد الأتعاب بقى `4103` (إيرادات خدمات) بدل `4101` — `postAgencyCollection` مابقاش يقدّم `defaultSalesAccountId` |
| **C.07/C.08** | ✅ **اتصلحت:** تصنيف المصروف حسب الكاتيجوري بقى يتقدّم على الحساب الافتراضي `5301` في مسار الوكالة وفي مسار الخزينة العام · 4 اختبارات جديدة (18/18) |
| انحدار | ✅ 81/81 jest · `api-e2e` 57/57 · `check_requires` نظيف |
| نشر إنتاجي | ✅ الـ policy على الإنتاج بيرجّع `accountingAppActive` + `glPostingActive` (الكود منشور) · H2m: `accountingAppActive=false` → القيد المحاسبي متوقف عليها لحد تفعيل تطبيق المحاسبة |
| تحقق إنتاجي بعد النشر | ✅ `prod-smoke` 30/30 · `prod-browser` 24/24 · صفر بقايا |

**قواعد W3:** ممنوع لمس ملفات مملوكة للوكيل التاني وهي dirty. أي تسليم منهم = إعادة تشغيل
`api-e2e` + `reconcile` فورًا (تغيّر مسار الدفعات ممكن يكسر الترحيل).

---

## بوابة النشر (لكل مرحلة)

- [ ] `node scripts/agent-coord/coord.cjs claim --agent lead --task "agency-treasury Px" --scope "..."` قبل التعديل.
- [ ] `npm test` للـ scope المتأثر + `node scripts/check_requires.js`.
- [ ] تحقق بالمتصفح على `sofy@gmail.com` فقط (390px + ديسكتوب، صفر console errors).
- [ ] `node scripts/agent-coord/coord.cjs guard --agent lead --push`.
