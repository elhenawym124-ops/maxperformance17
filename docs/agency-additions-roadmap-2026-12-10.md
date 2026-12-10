# وكالة التسويق — الإضافات الممكنة (تحليل 2026-12-10)

## 1. الحالة الحالية (مرجع سريع)

| البند | الواقع |
|---|---|
| الشاشات | 10 تابات في `/agency` (نظرة/عروض/عملاء/فواتير/موافقات/نشاط/أرشيف/أدوات/هوية/إعدادات) + 7 تابات لكل عميل في `/agency/clients/:id` |
| الـAPI | 57 endpoint في `apps/backend/routes/agencyRoutes.js` |
| الحجم | ~14,300 سطر فرونت في `apps/frontend/src/pages/agency` |
| البيانات | كلها JSON في `companies.settings.agencyData` — محمية بـ `pg_advisory_xact_lock` عبر `agencyFinanceBridge.withAgencyLock` |
| الفلوس | الاستحقاقات بتترحّل للخزينة (`financial_postings`, idempotent) عبر `agencyFinanceBridgeService` |
| الملفات | PDF/XLSX على السيرفر (PDFKit + ExcelJS + تشكيل عربي) عبر `agencyInvoiceExportService` |
| Cron | `agencyArchivePurgeCron` فقط |

الموجود فعلاً: تسعير بـ6 نماذج، أمانة إعلانات (إيداع/استهلاك/رد)، مزامنة Meta + CSV، فواتير + تصدير + رابط عام، موافقات برابط عميل، عروض تفاعلية بصفحة عامة، سجل نشاط، أرشيف، ربط الخزينة، هوية بصرية.

---

## 2. أ — وعود غير منفّذة (الكتالوج بيبيعها ومش موجودة)

| # | الإضافة | الدليل | يلمس | الحجم |
|---|---|---|---|---|
| A1 | **تقرير أداء العميل (White-label)** — نسخة مطبوعة + PDF + رابط عام موقّع، باللوجو والهوية | كتالوج `marketing-agency-pro` بيعلن `whiteLabelReports` («تقرير أداء بنقرة») — مفيش أي كود ليه. الموجود: تصدير فواتير بس | `agencyInvoiceExportService` (يتوسّع)، controller + service جديد، تاب في client-detail | M |
| A2 | **بوابة عميل حقيقية** — مسار `/agency/client-portal/:token` حالياً = صفحة موافقة واحدة (`AgencyClientPortal.tsx` بيقرأ `public-approval`)، مش بوابة | المسار موجود باسم بوابة وفاضل منه كل حاجة | token مجمّع لكل عميل، شاشة تجمع: فواتير + موافقات + تقرير أداء | M |
| A3 | **تسعير صحيح عند قبول العرض** — الأرقام مثبّتة في الكود: `baseRetainer: selectedPkg?.price \|\| 10000`, `monthlyBudget \|\| 15000`, `pricingModel: 'RETAINER'` دايماً | `agencyProposalController.js` L1916-1928 | نفس الملف + `types.ts` | S |
| A4 | **ضريبة القيمة المضافة + العملة من الإعدادات** — الفاتورة فيها `taxId` بس مفيش سطر ضريبة ولا نسبة؛ و`AGENCY_CURRENCY = "ج.م"` مثبّتة في client-detail بينما `settings.billing.currency` موجود | `useAgencyClientDetail.ts` L16، `AgencyInvoiceSheet.tsx` | حساب واحد للفاتورة (`buildClientStatement`) + الإعدادات + ورقة الفاتورة + PDF | M |

## 3. ب — تشغيل الوكالة اليومي

| # | الإضافة | الدليل | الحجم |
|---|---|---|---|
| B1 | **مسؤول/فريق لكل عميل** — مفيش `assignedTo`/`accountManager` في أي مكان: كل العملاء ملك الجميع، ومفيش فلتر «عملائي» | صفر matches لـ `assignedTo\|mediaBuyer\|accountManager` في الوحدة | M |
| B2 | **جولات اعتماد (Revision rounds)** — الموافقة سجل واحد: `clientFeedback` بس، مفيش نسخ/تعليقات متسلسلة/`v2` | `createApproval` (سطر 2178) + `AgencyApprovalDialog` | M |
| B3 | **مرحلة المراجعة الداخلية** — `INTERNAL_REVIEW` متعدّد في عدّاد النظرة العامة بس **مفيش مكان بيحطه**؛ يعني تصميم بيتبعت للعميل من غير مراجعة داخلية | `agencyController.js` L584، صفر استخدام في الفرونت | S |
| B4 | **تقادم المستحقات + تذكير** — مفيش أي `aging/overdue/reminder/تذكير`: الفواتير بتعدّ «غير مسددة» كعدد ومبلغ فقط | صفر matches؛ المنصة عندها واتساب/إنبوكس جاهز لإعادة الاستخدام | M |
| B5 | **تنفيذ مجدول للوكالة** — كشف الشهر بيتحسب وقت فتح الشاشة بس؛ مفيش cron يولّد الفواتير ويبعت إشعار/تذكير موافقات. الوحيد cron الأرشيف | `apps/backend/cron/` (50+ cron لمنصات تانية، ولا واحد للوكالة غير الأرشيف) | M |

## 4. ج — تحليل وربح

| # | الإضافة | الدليل | الحجم |
|---|---|---|---|
| C1 | **هامش ربح لكل عميل + ترتيب** — في تاب «المصروفات والأرباح» لكل عميل، مفيش تجميع على مستوى الوكالة/ترتيب العملاء بالهامش أو نشاط الشهر | `client-detail/finance/` | M |
| C2 | **هدف مقابل فعلي** — العرض فيه `targets` (CPL/ROAS…) والعميل مالوش هدف محفوظ، فمفيش «إحنا فين من الهدف» على الداشبورد | `proposal/types.ts` فيه `targets`؛ `AgencyClient` مفيهوش | M |
| C3 | **توقع إيراد + صحة العميل** — النظرة العامة بتحسب الشهر الحالي فقط: مفيش توقع لباقي الشهر، ولا اتجاه نمو، ولا مؤشر خطر تسرّب | `getAgencyOverview` (سطر 493) | M |

## 5. د — بنية

| # | الإضافة | ليه | الحجم |
|---|---|---|---|
| D1 | **ترحيل `agencyData` إلى جداول Prisma** (`AgencyClient`/`AgencyInvoice`/`AgencyPayment`/`AgencyApproval`) بكتابة مزدوجة + backfill | كل تقرير عابر للعملاء دلوقتي بيقرأ/يفك JSON كامل تحت قفل واحد → الكتابة المتزامنة بتتزاحم، والاستعلام مفيش له فهارس | L |

---

## 6. ترتيب مقترح

1. **A3 + B3** (يوم تقريباً): أرقام غلط بتتحفظ، وحالة ميتة في العدّاد.
2. **A1** تقرير الأداء — أقوى إضافة بيعية وأرخص واحدة على البنية الموجودة (PDF عربي شغّال بالفعل).
3. **A4** ضريبة + عملة موحّدة قبل أي فاتورة رسمية تطلع لعميل.
4. **B4 + B5** تحصيل تلقائي — الوكالات بتوجعها المستحقات أكتر من أي حاجة.
5. **B1 + B2** فريق وجولات اعتماد.
6. **A2** بوابة العميل (بتعتمد على A1 وتكمل معاها).
7. **C1–C3** ثم **D1** لما الاستعلامات تبدأ توجع.

## 7. حالة التنفيذ (2026-12-10)

| # | الإضافة | الحالة | المكان |
|---|---|---|---|
| A1 | تقرير أداء White-label | ✅ شاشة + PDF + رابط عام موقّع | `services/agencyReportService.js`، `/agency/clients/:id/report[/pdf|/share-link]`، `/agency/report/:token`، تاب «التقرير» |
| A2 | بوابة عميل حقيقية | ✅ تقرير + فواتير + موافقات على توكن واحد | `/agency/public/portal/:token`، `/agency/clients/:id/portal-link`، صفحة `/agency/portal/:token` |
| A3 | تسعير قبول العرض | ✅ من الباقة نفسها + `pricingPending` | `agencyProposalController.acceptPublicProposal` |
| A4 | العملة من الإعدادات | ✅ شاشة العميل + PDF/Excel | `agencyInvoiceExportService` (currency param) + props العملة |
| A4 | ضريبة القيمة المضافة | ⏸️ مستثناة بطلب صريح | — |
| B1 | مسؤول/فريق لكل عميل | ✅ + `GET /agency/team` + فلتر «عملائي» | `createClient/updateClient`، `AgencyClientDialog`، `AgencyClientsTab` |
| B2 | جولات اعتماد | ✅ `round` + `rounds[]` + «جولة جديدة» | `createApproval/updateApproval/respondPublicApproval` |
| B3 | مراجعة داخلية | ✅ `INTERNAL_REVIEW` افتراضي + منع الرابط العام قبل الإرسال | `normalizeApprovalStatus` + `AgencyApprovalsTab` |
| B4 | تقادم مستحقات + تذكير | ✅ سلال تقادم + شارة تأخر + زر واتساب | `dashboard/aging.ts`، `AgencyInvoicesTab`، `AgencyInvoiceCard` |
| B5 | تنفيذ مجدول | ✅ كرون يومي 09:30 (متأخرات + اعتمادات معلّقة) | `cron/agencyOperationsCron.js` |
| C1 | هامش وترتيب العملاء | ✅ جدول «أداء العملاء بالهامش والصحة» | `getAgencyOverview.clientRows` |
| C2 | هدف مقابل فعلي | ✅ أهداف ROAS/CPA للعميل + مقارنة | `client.targets` + `clientRows[].targets` |
| C3 | توقع إيراد وصحة | ✅ forecast + healthScore | `metrics.forecastRevenue/forecastSpend` |
| D1 | ترحيل JSON → جداول | ⏸️ مؤجّل — وكيل متزامن يبني `agency_client_accounts` على نفس الملفات | `prisma/schema/agency_accounts.prisma` |

**إصلاحات جانبية ظهرت أثناء التنفيذ:** `ReferenceError: prisma is not defined` في قبول العرض (كان يرجّع 500 لكل عرض حقيقي)، وأرقام الشهور القديمة كانت تكرر أرقام الشهر الحالي، و`createApproval` كان يتجاهل المراجعة الداخلية بسبب default في الـdestructuring.

## 8. المتبقي في D1 (عند العودة إليه)

1. جداول `AgencyClient` / `AgencyInvoice` / `AgencyPayment` / `AgencyApproval` بجانب `agency_client_accounts` الموجود.
2. كتابة مزدوجة (JSON + جداول) خلف علم `agencyDataDualWrite`، ثم backfill بـ`--dry-run` وتقرير انحراف صفري.
3. تحويل القراءات للجداول تدريجياً (القراءة من الجداول لو موجودة، وإلا JSON) قبل أي حذف للمفتاح القديم.
4. القفل الحالي (`withAgencyLock`) يفضل شغّال لحد ما القراءات تتحول بالكامل.

