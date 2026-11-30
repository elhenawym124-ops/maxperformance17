# ARC-1 — المرحلة 1: تقرير تسليم

**التاريخ:** 2026-11-30 · **الشجرة:** `C:\maxp-arc1` · **الفرع:** `feat/agent-reports-cycle` → `origin/main`
**النطاق:** المرحلة 1 فقط (P1 + P2 + P6 + الاختبارات + خطوة CI).

---

## 1) إيه اللي اتبنى

### P1 — نموذج البيانات
- `apps/backend/prisma/schema/agent_reports.prisma`: أُضيف `metrics Json?` و`tags String[] @default([])` على `AgentReport`.
- `apps/backend/prisma/migrations/202611300220_agent_reports_metrics/migration.sql`:
  `ADD COLUMN IF NOT EXISTS "metrics" JSONB` + `ADD COLUMN IF NOT EXISTS "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`.
- `apps/backend/services/agentReports/metricsSchema.js`:
  - `validateMetrics(metrics)` → `{ok, errors[]}` (period + kpis/items/sources + coverage إلزامي بأرقام غير سالبة).
  - `validateTags(tags)` → ≤20 عنصر × ≤40 حرف، trim، غير مصفوفة = خطأ.
  - `deriveMetricsFromHtml(html, meta)` → period من meta، items من `<a href>`، sources من الدومينات الخارجية الفريدة، coverage (itemsNew/windowHours=24).
- `POST /reports`: `metrics` إلزامي (422 + `errors[]`)، `tags` اختيارية، `createdBy = req.user?.name || 'وكيل'` (ممنوع email).

### P2 — الـAPI
- `GET /reports`: فلاتر `from`/`to` (ISO أو `YYYY-MM-DD`، `to` = نهاية اليوم UTC) · `tag` (متكرر أو مفصول بفواصل → `tags hasSome`) · `page` (pageSize = limit، skip = (page-1)*limit) أو `offset` · `q` (title/summary/periodLabel + `tags has`) · ترتيب ثابت `[{createdAt:'desc'},{id:'desc'}]` · استجابة فيها `pagination {page,pageSize,total,totalPages,limit,offset}` مع الحفاظ على `limit`/`offset` للتوافق · كل عنصر فيه `tags` و`metrics` **ملخص KPIs فقط** (`{period, kpis}` بدون items/sources).
- `GET /reports/:id`: يرجّع `metrics` كاملة و`tags` كما هي.
- `GET /reports/:id/export?format=csv|md`:
  - csv: `text/csv; charset=utf-8` + `Content-Disposition: attachment; filename="..."` + هيدر ثابت `id,title,type_slug,type_name,period_label,status,tags,created_at,summary,kpis,items_count,sources_ok,sources_total` + escaping كامل (فواصل/اقتباسات/سطور).
  - md: `text/markdown; charset=utf-8` — عنوان + KPIs + items بالروابط + sources + coverage.
  - `format` غير معروف → 400 · تقرير غير موجود → 404.
  - **إضافة (متوافقة مع التكت):** `:id = all` يصدّر المجموعة المفلترة بنفس الفلاتر (`/reports/all/export?format=csv`) — عشان «عدد السطور = عدد التقارير + 1» في قبول المرحلة يتحقق.
- `GET /changes?from&to&limit`: يجمع `metrics.items` من كل الأنواع + **fallback** entry واحد لكل تقرير قديم بلا metrics (عنوان/ملخص/تاريخ) · dedupe بـ`item.id || url || reportId+title` · ترتيب `date desc` · `limit` افتراضي 50 (أقصى 200) · استجابة `{items, totals:{changes,byType}, range:{from,to}}` (متاحة أيضًا في `data` للتوافق مع نمط باقي الراوتس).

### P6 — الحوكمة
- `POST/PATCH/DELETE /types` → 403 لأي دور غير `SUPER_ADMIN`/`COMPANY_ADMIN` عبر `rbacMiddleware.normalizeRole`.
- `sanitizeCreatedBy` في كل استجابات القراءة/الكتابة: أي قيمة فيها `@` → `'وكيل'`.
- `PATCH /reports/:id` على تقرير `PUBLISHED` → 409 إلا لو SUPER_ADMIN أو الطلب بيحوّله لـ`DRAFT`.

### الاختبارات + CI
- `tests/agent-reports/metricsSchema.test.js` (7 حالات) — valid/invalid + `deriveMetricsFromHtml` على 3 روابط خارجية (items=3، sources=عدد الدومينات الفريدة=2).
- `tests/agent-reports/agentReports.test.js` (32 حالة) — كل بوابات AR-1 القديمة + 422 بدون metrics / 422 coverage ناقص / 422 tags غلط / 201 بـmetrics صالح مع deep-equal read-back / from,to,tag,page + تكرار الطلب / q على tags / export csv (فردي ومجموعة) وmd + 400 و404 / changes ≥3 من ≥2 أنواع (legacy fallback) + dedupe / 403 لأنواع بـSTAFF وTEAM_LEADER / 201 لـCOMPANY_ADMIN / 409 لتعديل PUBLISHED / 200 لتحويل DRAFT ولـSUPER_ADMIN / إخفاء الإيميل في الكتابة والقراءة.
- `.github/workflows/deploy.yml`: output `ar-changed` في `Check Component Changes` (يشمل controller/routes/services/agent-reports/schema/agent_reports) + شرط `ar-changed` أُضيف لخطوة `Install Backend Test Dependencies` + خطوة `Run Agent Reports Regression Tests` تشغّل `npm test -- --testPathPattern="tests/agent-reports"`.

---

## 2) مخرج البوابات (نص فعلي)

من `C:/maxp-arc1/apps/backend`:

```
$ node scripts/check_syntax.js
Checking syntax for 1771 backend JS file(s)...
All 1771 backend files passed syntax check.
EXIT=0
```

```
$ node scripts/check_requires.js
🔎 Scanning 1492 backend runtime JS file(s) for broken relative require/import paths...
✅ All 1492 backend runtime JS file(s) passed relative require checks (0 broken requires).
EXIT=0
```

```
$ POSTGRES_URL="postgresql://u:p@localhost:5432/db" DIRECT_URL="postgresql://u:p@localhost:5432/db" npx prisma validate --schema=prisma/schema
Prisma schema loaded from prisma\schema

Prisma schema warning:
- Preview feature "prismaSchemaFolder" is deprecated. The functionality can be used without specifying it as a preview feature.
The schemas at prisma\schema are valid 🚀
EXIT=0
```

```
$ npx jest tests/agent-reports --runInBand
PASS tests/agent-reports/metricsSchema.test.js
PASS tests/agent-reports/agentReports.test.js
Test Suites: 2 passed, 2 total
Tests:       39 passed, 39 total
Snapshots:   0 total
Time:        3.465 s
```
(تحذير فقط: `Force exiting Jest` — نفس سلوك باقي سويتات الريبو.)

---

## 3) الانحرافات / ملاحظات صريحة

1. **`GET /changes` شكلين للاستجابة**: `{success, data:{items,totals,range}}` + نفس الحقول على المستوى الأعلى (`items`,`totals`,`range`) لتطابق نص التكت مع نمط الـAPI الحالي. مفيش تغيير في أي راوت قديم.
2. **collection export** (`/reports/all/export`) إضافة فوق المطلوب — لتغطية بند قبول «عدد السطور = عدد التقارير + 1». لو الإدارة مش عايزاها تتشال بسطرين.
3. **`PATCH /reports/:id` كمان بيحدّث `metrics`/`tags`** (بتحقق 422) — إضافة additive جوّه نفس قاعدة الـ409 على المنشور.
4. **`list export` و`changes` مسقوفين على 500 تقرير للمسح** (كفاءة) — أعلى من احتياج الإنتاج الحالي (65 تقرير).
5. **مفيش** لمس لأي بيانات إنتاج، ولا أي تعديل في `C:\maxp-platform-13`، ولا `npm install`/`npm ci`.
6. **لم يتم** حذف النوع الخرب «555» ولا الـbackfill — دول مش نطاق المرحلة 1 (زي التكت).

---

## 4) الكوميت والنشر

- **SHA النهائي بعد الـrebase:** `ab84d85deff3f81f077e4d90574be20bbd00bfda` (رسالة: `feat(agent-reports): metrics+tags schema, search/export/changes API, governance (ARC-1 P1+P2+P6)`).
- **الـpush:** `git -c http.proxy= push origin HEAD:main` → `ca4bedc4f..ab84d85de  HEAD -> main`. (الـpush الأول اترفض: remote كان فيه 3 كوميتات جديدة → `git pull --rebase origin main` نجح بدون تعارض، وأُعيد تشغيل البوابات الأربع بعد الـrebase وكلها خضراء.)
- **Deploy run:** `46330358702` — **completed success**.
  - `Run Agent Reports Regression Tests` → **success**
  - `Run Deployment Script on Server` → **success** (not skipped)
- **فحص حي (بعد النشر):**
  - `GET https://api.maxp.online/api/v1/health` → `build.gitSha: "ab84d85de"` · `database: Connected` · `integrity: OK`.
  - `GET /api/v1/agent-reports/changes?from=2026-11-01&to=2026-11-29&limit=50` → 200 · **50 عنصر** · `byType: {ai-update:6, github-daily:6, agent-skills:5, competitor-daily:17, competitor-analysis:16}` · `range: 2026-11-01T00:00:00Z → 2026-11-29T23:59:59.999Z` (fallback التقارير القديمة شغال على بيانات الإنتاج).
  - `GET /api/v1/agent-reports/reports?from=2026-11-01&to=2026-11-29&page=1&limit=3` → 200 · `pagination {page:1, pageSize:3, total:65, totalPages:22}`.
  - `GET /api/v1/agent-reports/reports/all/export?format=csv` → 200 · `Content-Type: text/csv; charset=utf-8` · `content-disposition: attachment; filename="agent-reports.csv"` · 66 سطر (هيدر + 65 تقرير) والهيدر مطابق للتكت حرفيًا.

