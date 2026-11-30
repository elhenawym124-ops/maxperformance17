# ARC-1 — المرحلة 2 (P3 + P4): تشغيل مجدول + runs + retry/تنبيهات + backfill

**التاريخ:** 2026-11-30 · **التكت:** `_reports/2026-11-30-arc1-phase2-ticket.md` · **الشجرة:** `C:/maxp-arc1` (فرع `feat/agent-reports-cycle`)
**المنفّذ:** عامل Hermes headless واحد (manager session) — صفر تفويض، صفر إرسال لأي وكيل آخر.
**التقرير مش دليل قبول** — القبول بالتشغيل والفحص الحي من المدير.

---

## 1) إيه اللي اتبنى

### P3 — بيانات التشغيل + المجدول
| البند | الملف | ملاحظة |
|---|---|---|
| موديل `AgentReportRun` (additive) | `apps/backend/prisma/schema/agent_reports.prisma` | نفس الحقول المطلوبة في التكت حرفيًا + `@@map("agent_report_runs")` + الفهرسَيْن |
| migration | `prisma/migrations/202611301200_agent_report_runs/migration.sql` | `CREATE TABLE IF NOT EXISTS` + `CREATE INDEX IF NOT EXISTS` (additive) |
| خدمة التشغيلات | `services/agentReports/reportRuns.js` | `startRun` · `finishRun` · `withRetry` · `coverageRatio` · `isCoverageOk` · `notifyRunIssue` |
| retry/backoff | نفسه | 3 محاولات، backoff متزايد `[30000, 120000]` ms، قابل للتهيئة بـ`AGENT_REPORTS_RETRY_ATTEMPTS` / `AGENT_REPORTS_RETRY_BACKOFF_MS` |
| تنبيه داخلي | نفسه | `notificationService.createNotification` فقط عند FAILED أو coverage < 80% (`SOURCES/company/type` في metadata، dedupe 30 دقيقة، `whatsapp: not-configured`) |
| المنسّق | `services/agentReports/runCoordinator.js` | `runType` · `runAll` · `resolveTargetCompanies` (شركات عندها `agentReportType.isActive`) · الأسبوعي (competitor-analysis) يوم الأحد `i === 7` |
| السجل | `services/agentReports/generators/index.js` | 5 مداخل بالـslug المطلوبة — **كلها `enabled:false` + `reason`** (انظر الفجوات) |
| Cron | `cron/agentReportsDailyCron.js` | `'30 6 * * *'` + `timezone:'Africa/Cairo'`، حماية تسجيل مزدوج (`cronTask`) وحماية tick متزامن، لا يبدأ لو `NODE_ENV==='test'` أو `AGENT_REPORTS_DAILY_CRON==='false'` |
| التسجيل | `server.js` | سطر/بلوك إضافة واحد بنفس نمط باقي الـcron بعد SCHEDULED-REPORT |
| `GET /runs` | `controller/agentReportsController.js` + `routes/agentReportsRoutes.js` | نفس حماية المسارات (`authenticateToken` + `checkAppAccess('agent-reports')`) بدون سوبر أدمن — `{items,total,pagination}` (وأيضًا داخل `data`) |
| `POST /runs/trigger` | نفسه | `COMPANY_ADMIN`/`SUPER_ADMIN` فقط: `{typeSlug, from?, to?}` → يرجّع الـrun |
| `POST /backfill` | نفسه | `COMPANY_ADMIN`/`SUPER_ADMIN` فقط (P4) |

### P4 — backfill (metrics فقط)
| البند | التفصيل |
|---|---|
| الملف | `services/agentReports/backfillMetrics.js` |
| النطاق الافتراضي | `competitor-daily` · `2026-11-05` → `2026-11-16` · `limit ≤ 10` (مقصوص بالقوة على 10) |
| الفلترة | يوم التقرير = `periodLabel` (نطاق نصي) + fallback لـ`createdAt` للسجلات بدون `periodLabel` |
| idempotent | أي تقرير عنده `metrics` بيتخطّى (`skipped`) |
| html | بيتكتب `metrics` فقط — `update({ data: { metrics } })`؛ sha256 للـhtml قبل/بعد كل تقرير + `hashesOk` |
| الإخراج | `{updated, skipped, remaining, hashesOk, scanned, errors[], details[]}` |

### الاختبارات + CI
- `tests/agent-reports/reportRuns.test.js` (جديد): retry ×3 والنجاح من التالتة · فشل نهائي → FAILED + attempt=3 + تنبيه · backoff متزايد · coverage <80% → PARTIAL + تنبيه · 80% بالظبط → SUCCESS · مولّد معطّل → SKIPPED · unknown slug · الأسبوعي (إثنين SKIPPED / أحد SUCCESS) · شكل السجل.
- `tests/agent-reports/backfillMetrics.test.js` (جديد): حد 10/تشغيل · clamp · idempotency · html sha256 ثابت · كشف تغيّر html · metrics فقط · نطاق الاستعلام · companyId إجباري.
- `tests/agent-reports/agentReports.test.js` (موسّع): `GET /runs` + فلاتر/تقسيم · `POST /runs/trigger` (403 لغير الأدمن، 400 بدون typeSlug، 404 لنوع مجهول، 200 للأدمن مع `trigger=manual`) · `POST /backfill` (403 لغير الأدمن، 200 للأدمن).
- `.github/workflows/deploy.yml`: وسّعنا مسار `ar-changed` بـ`cron/agentReports` (services/tests/prisma كانوا موجودين).

---

## 2) الكوميتات و origin

```
e7d1bda40  feat(agent-reports): daily runs scheduler, retry/alerts, backfill metrics (ARC-1 P3+P4)
43fc8840f  fix(agent-reports): backfill window matches report day (periodLabel) not upload time
```
- الدفع عن طريق بوابة التنسيق: `PUSH OK: origin/main is now at 43fc8840f.`
- الكوميت الأول: 14 ملف (1589+/1-) · كوميت الإصلاح: 2 ملف (10+/3-).

---

## 3) مخرج البوابات الفعلي (من `C:/maxp-arc1/apps/backend`، بعد التعديل الأخير)

```
$ node scripts/check_syntax.js
Checking syntax for 1776 backend JS file(s)...
All 1776 backend files passed syntax check.

$ node scripts/check_requires.js
🔎 Scanning 1497 backend runtime JS file(s) for broken relative require/import paths...
✅ All 1497 backend runtime JS file(s) passed relative require checks (0 broken requires).

$ POSTGRES_URL=… DIRECT_URL=… npx prisma validate --schema=prisma/schema
Prisma schema warning:
- Preview feature "prismaSchemaFolder" is deprecated. The functionality can be used without specifying it as a preview feature.
The schemas at prisma\schema are valid 🚀

$ npx jest tests/agent-reports --runInBand
Test Suites: 4 passed, 4 total
Tests:       72 passed, 72 total
Time:        5.503 s
```
(قبل تعديل `periodLabel` كانت نفس النتيجة: 72/72 — تشغيل البوابات الأربع مرة لكل نسخة.)

---

## 4) النشر

| Run | headSha | Build & Verify | Run Agent Reports Regression Tests | Deploy to Server | Run Deployment Script on Server |
|---|---|---|---|---|---|
| `46354177168` | `e7d1bda40` | success | success | completed **success** | success |
| `46354685938` | `43fc8840f` | success | success | completed **success** | success |

- `skipped` في خطوة `Generate Prisma Client` = شرط `fb-changed` (مش مطلوب لمسار التقارير)؛ السيرفر بينفّذ `prisma generate` + `db push` عند تغيّر hash الـschema (scripts/deploy-remote.sh) — والجدول موجود حيًّا (تحقّق أدناه).

---

## 5) الفحص الحي (api.maxp.online · توكن التاجر — لم يُطبع)

| البند | النتيجة |
|---|---|
| `GET /api/v1/health` | 200 · `build.gitSha=43fc8840f` · `database=Connected` · `integrity=OK` |
| `GET /api/v1/agent-reports/runs?limit=5` | **200** · `{items:[],total:0,pagination:{page:1,pageSize:5,total:0,totalPages:0}}` → جدول `agent_report_runs` موجود وPrisma شغّال |
| `POST /agent-reports/runs/trigger {typeSlug:"competitor-daily"}` | **200** · `runId=cmx2stf9r003ajucni3zdhfp8` · `status=SKIPPED` · `trigger=manual` · `error="SKIPPED: لا يوجد مولّد داخل الريبو…"` |
| `GET /agent-reports/runs` بعد التشغيل | 200 · `total=1` · الصف ظاهر بـ`typeSlug=competitor-daily · SKIPPED · manual · 2026-11-30T04:59:21.616Z` |
| `POST /agent-reports/backfill {typeSlug:"competitor-daily",from:"2026-11-05",to:"2026-11-16"}` | **200** · `{scanned:0, updated:0, skipped:0, remaining:0, hashesOk:true, details:[]}` |

### إثبات الـhash
- التشغيل الحي على النطاق التعاقدي لمس **صفر** تقرير (`updated:0`)، فـ"الـhtml قبل/بعد" لم يتغيّر لأنه مفيش كتابة أصلًا.
- للمرجع: لقطة كاملة بعد النشر لكل تقارير `competitor-daily` (31 تقرير) — sha256 لكل html + `metrics` flag. النتيجة: **31/31 لسه بدون metrics، صفر تقرير داخل النطاق التعاقدي**.
- ثبات الـhash للمسار الفعلي مغطّى بالاختبارات (`backfillMetrics.test.js`: "writes metrics only — html hash is identical before and after" + "flags hashesOk=false when the stored html changed") لكن **مش متحقّق على صف إنتاجي حقيقي** — لأن النطاق فاضي (فجوة أدناه).

---

## 6) الفجوات (معلنة صريح)

### 6.1 المولّدات الخمسة: غير موجودة في الريبو → `enabled:false`
نتيجة بوابة «تحقق ثم نفّذ» (نفّذناها قبل أي كود):
```
$ grep -rn "competitor-daily\|competitorDaily\|ai-update\|github-daily\|agent-skills" apps --include=*.js --include=*.py -l | grep -v node_modules
apps/backend/controller/agentReportsController.js
apps/backend/tests/agent-reports/agentReports.test.js
apps/backend/tests/agents/executiveAssistantAgent.tools17.test.js
```
- `apps/ai-service/skills` = 42 مهارة، ولا واحدة منها تنتج هذه التقارير.
- `services/competitor*` = CRUD/تحليل منافسين لكل شركة، مفيش فيها مولّد تقرير قابل للنداء يرجّع `{reportId, itemsNew, coverage}`.
- التقارير في الإنتاج بتتكتب من **خارج الريبو** عبر `POST /api/v1/agent-reports/reports` (وكلها legacy بـ`metrics:null`).
- **البديل المقترح:** ربط مصدر التقارير الخارجي كـexternal generator (نفس مدخل `POST /runs/trigger`) أو كتابة 5 مولّدات داخل الريبو في مرحلة مستقلة — القرار لصاحب المشروع.

### 6.2 الواتساب
`whatsapp: not-configured` — مفيش قناة تنبيه خارجية معتمدة لتقارير الوكلاء. التنبيه الداخلي فقط (`notificationService` + لوج). صفر رسالة خارجية اتبعتت.

### 6.3 نطاق الـbackfill التعاقدي **فاضي في الإنتاج** (فجوة فرضية)
- المطلوب: `competitor-daily` من `2026-11-05` إلى `2026-11-16` (12 يوم).
- الواقع (لقطة حية): 31 تقرير `competitor-daily` بـ`periodLabel` من `2026-10-06` إلى `2026-11-29`، **مفيش ولا تقرير بين 11-05 و11-16** (فجوة 11-05 → 11-23). كلهم `metrics:null` (31/31).
- السبب: الدفعة القديمة (26 تقرير) اترفعت كلها `createdAt=2026-11-24` بـ`periodLabel` 10-06→11-04، فلو فلترنا بـ`createdAt` (حرفيًا زي صياغة التكت) كان الناتج برضه صفر.
- **البديل المقترح (محتاج موافقة مكتوبة قبل التنفيذ لأنه كتابة على بيانات إنتاج خارج النطاق التعاقدي):**
  3 تشغيلات على النطاق الحقيقي `2026-10-06` → `2026-11-04` (26 تقرير، ≤10/تشغيل):
  `POST /agent-reports/backfill {"typeSlug":"competitor-daily","from":"2026-10-06","to":"2026-11-04"}` ×3، مع لقطة sha256 قبل/بعد.
  + نطاق تاني للأنواع الأخرى (competitor-analysis 16 · ai-update 6 · github-daily 6 · agent-skills 5) لو مطلوب.

### 6.4 الـcron: التسجيل غير قابل للإثبات من الخارج
السيرفر بيبدأ الكرون داخل `try/catch` (نمط باقي الـcron) فمفيش فحص خارجي يثبت التسجيل. الإثبات المتاح: نفس المسار (`runType`) اشتغل حيًّا بنجاح عبر `POST /runs/trigger` وانتج صف `SKIPPED` صحيح. الإثبات النهائي هيبان بعد 06:30 القاهرة (صفوف `trigger=cron`) — أو من لوج السيرفر.

---

## 7) الانحرافات

1. **فلتر الـbackfill على `periodLabel` بدل `createdAt`** (مع fallback لـ`createdAt` للسجلات بدون periodLabel). السبب: `createdAt` عندنا = وقت الرفع (كل الدفعة القديمة 2026-11-24) مش يوم التقرير، فالنافذة اليومية كانت مستحيلة الاستهداف. مش مرتبط بالنتيجة (النطاق فاضي في الحالتين) لكنه يخلّي الميزة صحيحة.
2. **`status='RUNNING'` عند بداية التشغيل** ثم الحالة النهائية — التكت عدّد الحالات النهائية (SUCCESS|PARTIAL|FAILED|SKIPPED) والـRUNNING حالة وسيطة ضرورية لتسجيل بداية التشغيل.
3. **`runAll` بيسجّل SKIPPED لغير يوم الأسبوع بدون صف DB** (`reason:'not-scheduled-today'`) — عشان الأسبوعي مايزرعش 6 صفوف SKIPPED أسبوعيًا.
4. **`GET /runs`** بيرجّع `{items,total,pagination}` في الجذر **وكذلك** داخل `data` (توافق مع نمط باقي المسارات) — نفس البيانات، مش تغيير عقد.
5. **`POST /backfill`** بيرجّع 400 لو خطأ في المدخلات (مش 500) — قرار متعمّد.

---

## 8) ملفات التسليم
`prisma/schema/agent_reports.prisma` · `prisma/migrations/202611301200_agent_report_runs/migration.sql` · `services/agentReports/{reportRuns,runCoordinator,backfillMetrics}.js` · `services/agentReports/generators/index.js` · `cron/agentReportsDailyCron.js` · `controller/agentReportsController.js` · `routes/agentReportsRoutes.js` · `server.js` · `tests/agent-reports/{reportRuns,backfillMetrics,agentReports}.test.js` · `.github/workflows/deploy.yml`
