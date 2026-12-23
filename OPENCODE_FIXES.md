# OPENCODE_FIXES — 83791d03 (جولة ١ → ٢)

مراجعة OpenCode على 278c22922: **FIX_FIRST** — 1 BLOCKER / 1 BUG / 1 RISK (معايير 2/3).
التحقق من الـfindings: كل `file:line` اتأكد في نفس الكوميت (278c22922) بـ`git show` — التقرير مقبول.

| # | النوع | الملاحظة | الإصلاح | الدليل |
|---|---|---|---|---|
| ١ | BLOCKER | `migration.sql:31-36` بضيف FK لـ`sample_orders` اللي مش موجود في أي migration سابقة (بيتعمل runtime DDL) → migration تفشل على قاعدة نضيفة | الـFK بقى داخل `IF to_regclass('public.sample_orders') IS NOT NULL` — على قاعدة نضيفة يتخطى بدل الفشل | `migration.sql:31-45` · `psql -v ON_ERROR_STOP=1 -f migration.sql` على `maxp_qa` نجح |
| ٢ | BUG | فحص التكرار والإنشاء عمليتين منفصلتين → سباق إضافة متزامنة، ومفيش قيد DB | `lockSampleComponents` — `pg_advisory_xact_lock(hashtext(companyId:sampleId))` داخل `$transaction` في add/update، والفحص والكتابة بقوا في نفس الـtransaction | ٥ POST متزامنة على نفس العينة: 1×201 + 4×409 + `db_rows=1` (`evidence/83791d03_concurrency.json`) |
| ٣ | RISK | مفيش تست ناجح لتعديل/إعادة حساب مكوّن | أضفت تست «تعديل ناجح للكمية»: 40→120 وsample 50→130 + list parity | Jest: 34/34 (تست 7 جديد) |

## جولة ٢ → ٣ (مراجعة OpenCode على 22e29a14d: FIX_FIRST — 0 BLOCKER / 1 BUG / 1 RISK · معايير 3/3)

| # | النوع | الملاحظة | الإصلاح | الدليل |
|---|---|---|---|---|
| ٤ | BUG | `updateSampleComponent` بيقرأ المكوّن ويحسب `patch.totalCost` **قبل** القفل/الـtransaction → تعديلان متزامنان ممكن يكتبوا total من snapshot قديم (مثال: quantity=2 و unitPrice=100 → total=100 بدل 200) | نقل قراءة المكوّن وحساب الـpatch بالكامل جوه الـtransaction بعد `pg_advisory_xact_lock` — كل تعديل بيقرأ آخر قيمة مقفولة | سباق تعديل حقيقي على QA: PATCH quantity=2 + PATCH unitPrice=100 في نفس اللحظة → النتيجة 2 × 100 = 200 والـDB `2.000\|100.00\|200.00` (`evidence/83791d03_concurrency.json`) |
| ٥ | RISK | الـFK كان بيتخطى على تثبيت نضيف لأن `sample_orders` بيتعمل لاحقًا runtime | الـmigration بقت self-contained: بتنشئ enums + `sample_orders` (IF NOT EXISTS) + indexes قبل جدول المكونات، والـFK unconditional | قاعدة نضيفة `maxp_8379_clean2`: الجدولان اتعملوا + `fk_constraints_added=1` (`evidence/83791d03_migration_clean_db.json`) |
| ٦ | — | `lockSampleComponents` كانت fail-open (بتسكت على أي خطأ) | بقت fail-closed: ترمي 500 لو مفيش دعم raw queries، وبتستخدم `$executeRawUnsafe` (void-safe) لأن `$queryRaw` بيفشل في deserialize `pg_advisory_xact_lock` | فحص حي: 3 أوضاع قفل على Prisma حقيقي (`executeRawUnsafe OK`) + كل الـAPI 10/10 + السباقان PASS |

اختبارات ما بعد الجولة ٣: Jest 34/34 · API 10/10 · add race (5 متزامنة → 1×201 + 4×409) · edit race (200) · بوابة الموقع 160/190 → 170/200.

## جولة ٣ → ٤ (مراجعة OpenCode على 681e6edf2: FIX_FIRST — 0 BLOCKER / 1 BUG / 1 RISK · معايير 3/3)

| # | النوع | الملاحظة | الإصلاح | الدليل |
|---|---|---|---|---|
| ٧ | BUG | تعريف `sample_orders` جوه الـmigration كان ناقص ٤ أعمدة من الـmodel (`partnerFactoryId`, `totalAmount`, `depositAmount`, `paidAmount`)، والكرون `manufacturingNotificationCron` بيقرأ `partnerFactoryId` من غير `ensureSchema` → يفشل على تثبيت نضيف | الأعمدة الأربعة اتضافت في `CREATE TABLE` + `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` + indexes التلاتة (`partnerFactoryId`/`expectedDeliveryAt`/`sampleReceived`) | قاعدة نضيفة `maxp_8379_clean3`: عدد الأعمدة الأربعة = 4 + FK=1 (`_reports/83791d03-evidence/83791d03_migration_clean_db.json`) |
| ٨ | RISK | مفيش أدلة/سكربتات قابلة لإعادة التشغيل متكومتة في الريبو (المراجع مش شايف `task-runner/evidence`) | أضفت حزمة أدلة كاملة داخل الريبو: `_reports/83791d03-evidence/` — JSON خام لكل بوابة + سكربتات API/سباق/سعر قابلة للتشغيل بـ`MAXP_QA_BASE` + README بأوامر إعادة التشغيل والنواتج المتوقعة | `_reports/83791d03-evidence/README.md` + 5 ملفات JSON + 4 سكربتات |

ملاحظة على الـRISK المتبقي: القفل والـmigration اتأكدوا بتشغيل فعلي على Postgres (مش mock) — الأدلة الخام متكومتة الآن في الريبو. اختبار الـmock نفسه مش بيقدر يحاكي التزامن، وده مقصود: السباق بيتحقق منه بسكربت `verify_83791d03_concurrency2.py` على قاعدة حقيقية.

## جولة ٤ → ٥ (مراجعة OpenCode على e124305ee: FIX_FIRST — 0 BLOCKER / 1 BUG / 2 RISK · معايير 2/3)

| # | النوع | الملاحظة | الإصلاح | الدليل |
|---|---|---|---|---|
| ٩ | BUG | الـmigration بتنشئ indexes على `partnerFactoryId`/`expectedDeliveryAt`/`sampleReceived` **قبل** `ALTER TABLE ADD COLUMN` → تفشل على جدول إنتاج ناقص عمود | ترتيب الـmigration اتصلح: الأعمدة (`ADD COLUMN IF NOT EXISTS`) الأول وبعدها الـindexes | قاعدة نضيفة جديدة: `ON_ERROR_STOP=1` نجح + 4 أعمدة + FK=1 |
| ١٠ | RISK | سكربتات الأدلة المتكومتة فيها باسورد QA، وJSON فيه رابط مشاركة بتوكن | الباسورد بقى من `MAXP_QA_EMAIL/PASSWORD` (مفيش أي credential في الريبو) وكل `customerPortalUrl`/توكن اتستبدل بـ`[REDACTED]` | `grep ecMk` = صفر · `grep /share/` في الأدلة = صفر |
| ١١ | RISK | الأدلة ناقصة سكرين شوت + README بيشاور على اسم ملف غلط + سكربت snapshot مش مضمون يرجّع السعر | ٤ سكرين شوت متكومتين تحت `screens/` · اسم الملف اتصلح · الـrestore بقى في `finally` + كل المسارات من env | `_reports/83791d03-evidence/screens/*.png` + `README.md` |
| ١٢ | PARTIAL (معيار ٢) | مفيش تست بيغيّر سعر الكتالوج ويتحقق إن سعر المكوّن ثابت | أضفت تست 8: إضافة 2×50 ثم تغيير cost إلى 999 → `unitPrice=50` و`totalCost=100` وإجمالي العينة 100 | Jest — التست 8 ضمن 35/35 |

## جولة ٥ → ٦ (مراجعة OpenCode على c12755924: FIX_FIRST — 0 BLOCKER / 1 BUG / 1 RISK · معايير 3/3)

| # | النوع | الملاحظة | القرار | الدليل |
|---|---|---|---|---|
| ١٣ | RISK | سكرين شوت التفاصيل فيه جزء من رابط مشاركة/توكن | **اتصلح:** الصورتان اتستبدلوا بقصّ على صف «التكلفة الإجمالية للعينة» فقط (190 → 200) بدون أي جزء من رابط المشاركة | `_reports/83791d03-evidence/screens/83791d03_info_before.png` · `83791d03_info_after.png` + `screens_manifest.json` |
| ١٤ | BUG | الـpicker بيقرأ `/products` العام بدل «كتالوج خامات» مخصص | **خلاف نطاق — القرار للمالكة:** مفيش في الكود كتالوج خامات منفصل. الخامات في MaxP هي Products: `manufacturingService.js:333-360` بيتحقق من `rawMaterialId` ضد جدول `products`، وواجهة الـBOM نفسها (`BomComponentsTable.tsx:184-191`) بتختار الخامة من نفس `products`. إضافة فلتر/تصنيف جديد = تغيير منتج أوسع من نطاق 83791d03. معايير القبول الثلاثة في التاسك مالهاش علاقة بالفلتر. | `apps/backend/services/manufacturingService.js:333-360` · `apps/frontend/src/pages/manufacturing/boms/components/BomComponentsTable.tsx:184-191` |

**موقف البوابة ٤:** OpenCode شايف إن ده BUG، إحنا شايفينه خارج نطاق التاسك (الخامات = products في هذا الكود). الفرق مسجّل صريح والقرار النهائي للمالكة.

## جولة ٧ → ٨ (مراجعة OpenCode على f6ef9e3c0: FIX_FIRST — 0 BLOCKER / 1 BUG / 2 RISK · معايير 3/3)

| # | النوع | الملاحظة | القرار | الدليل |
|---|---|---|---|---|
| ١٥ | BUG | كتالوج الـpicker بيجيب أول ١٠ منتجات بس (limit الافتراضي 10 في `/products`) والباقي مش قابل للاختيار | **اتصلح:** `getProducts({ limit: 500 })` — الـAPI مابيحطش سقف على limit (`productController.js:507`) | `manufacturingApi.ts:1471` + `SampleComponentsTab.tsx:61-63` |
| ١٦ | RISK | سكربت reset مابيفشلش لو الحذف رجع خطأ | **اتصلح:** بيجمع `failed` وبيطلع exit 2 لو أي DELETE مش 2xx | `_reports/83791d03-evidence/verify_83791d03_reset.py` |
| ١٧ | RISK | الـpicker بيسمح بأي منتج مش «خامات» بس | **خلاف نطاق مستمر — القرار للمالكة** (نفس البند ١٤: مفيش كتالوج خامات منفصل في MaxP؛ الـBOM نفسه بيختار من products) | `manufacturingService.js:333-360` · `BomComponentsTable.tsx:184-191` |

## جولة ٨ → ٩ (مراجعة OpenCode على 0b39356c3: FIX_FIRST — 0 BLOCKER / 1 BUG / 1 RISK · معايير 3/3)

| # | النوع | الملاحظة | القرار | الدليل |
|---|---|---|---|---|
| ١٨ | RISK | كتالوج أكبر من 500 منتج بيتقص (مفيش صفحات) | **اتصلح:** ضفت بحث سيرفر-side debounced (350ms) — أي حرفين في خانة البحث بيجيب `/products?search=...&limit=50` ويدمج النتائج، فمفيش سقف للكتالوج القابل للاختيار | `SampleComponentsTab.tsx:72-92` + `manufacturingApi.ts:1471` |
| ١٩ | BUG | الـpicker بيعرض أي منتج نشط مش خامات فقط | **خلاف نطاق مستمر — القرار للمالكة** (البند ١٤/١٧) | — |






## ملاحظات
- بوابة الواجهة (Vitest) لسه مش قابلة للتشغيل عند المراجع — `node_modules/.bin/vitest` مش موجود في بيئة المراجعة (بيئي). البوابة ٢ اتعملت بالـbrowser من عندي على QA محلي.
- الـRISK البيئي (مفيش DB عند المراجع) اتغطى بتشغيل API فعلي على QA (10/10) + سباق 5 طلبات.

## جولة ٩ → ١٠ (مراجعة OpenCode على e6b2173ff: FIX_FIRST — 0 BLOCKER / 1 BUG / 2 RISK · معايير 3/3)

| # | النوع | الملاحظة | القرار | الدليل |
|---|---|---|---|---|
| ٢٠ | BUG | بحث السيرفر-side حساس لحالة الأحرف: `/products` بيستخدم `contains` بدون `mode: 'insensitive'` على Postgres — كتابة حروف صغيرة ممكن متلاقيش اسم/SKU بحروف كبيرة | **مفتوح — الإصلاح جاري uncommitted:** `mode: 'insensitive'` على name/sku | `SampleComponentsTab.tsx:79` · `productController.js:547-552` · `main.prisma:2` |
| ٢١ | RISK | `getProducts` بياكل خطأ الريكوست ويرجّع `[]` → الشاشة بتقول «لا يوجد منتج مطابق — سيتم الحفظ كخامة حرة» بدل رسالة فشل | **مفتوح — الإصلاح جاري uncommitted:** خيار `throwOnError` | `manufacturingApi.ts:1471-1490` · `SampleComponentsTab.tsx:297-302` |
| ٢٢ | RISK | نص البحث الحر بيتسجل في لوج السيرفر مع `req.query` + email المستخدم | **مفتوح — لم يُعدّل بعد** (كود قديم، لكن البحث الجديد بيزوّد حجم النصوص التجارية في اللوج) | `productController.js:494-496` |

**التحقق:** كل file:line اتأكد في نفس الكوميت e6b2173ff بـ git show — مفيش finding على كود مش موجود، مفيش خلط worktrees. التيستات عند المراجع: backend 45/45؛ frontend vitest NOT_RUN (بيئي).

---

# OPENCODE_FIXES — b4dad8af (مراجعة 970c16012) — FIX_FIRST

المراجعة المستقلة (OpenCode) على الكوميت 970c16012: **FIX_FIRST** — 2 BUG / 1 RISK / 1 NIT · معايير 3/6.
التحقق من الـfindings: كل `file:line` اتأكد في نفس الكوميت (970c16012) بـ`git show` — التقرير مقبول.

| # | النوع | الملاحظة | الإصلاح المطلوب | الحالة | الدليل |
|---|---|---|---|---|---|
| ١ | BUG | `hrController.js:7687-7710` و`:7865-7879`: استعلامات التوائم بتستخدم `companyId + orderNumber` بس من غير `...filterWhere` → ضيف SHIPPED له توأم عادي PENDING بيتشال من صفوف وعدّاد SHIPPED (العدّاد 1 بدل 2) | ضيف `...filterWhere` على استعلامَي التوائم في المكانين (الإجماليات + الصفوف) + تست للحالة | **تم الإصلاح** | `hrController.js:7709,7881` + تست 13 |
| ٢ | BUG | صفوف الضيف الجديدة (`isGuest:true`) بتظهر عليها أزرار الحالة/الإلغاء، والواجهة `MyCompaniesOrdersTab.tsx:207-210,245-248` بتبعت `/orders/:id/status` والهاندلر `orderController.js:471-487` بيدور في `prisma.order` بس → 404 | في `MyCompaniesOrdersTab.tsx` عطّل أزرار الحالة/الإلغاء/افتح لأي صف `isGuest` مع tooltip «أوردر ضيف — افتحه من صفحة الشركة» (ممنوع لمس `/orders` أو orderController) | **تم الإصلاح** | `MyCompaniesOrdersTab.tsx:539-605` + `types.ts:26` |
| ٣ | RISK | `hrController.js:7689-7709`: تحميل كل أرقام ضيوف الشركة + كل التوائم في الذاكرة بدون حد | احسب عدد التوائم باستعلام SQL واحد per company (`$queryRaw` + EXISTS على orders بنفس الفلاتر) بدل تحميل كل الأرقام؛ لو مش عملي وثّق سبب قبول المخاطرة | **تم الإصلاح بإلغاء السقف** | إزالة `take` بالكامل مع دفعات `CHUNK_SIZE = 500` لضمان مطابقة `SELECT count(*)` على أي حجم في `hrController.js:7689-7722` |
| ٤ | NIT | `hrController.js:7851` بيرجّع حالة الضيف lowercase وخريطة الواجهة `MyCompaniesOrdersTab.tsx:29-40,465-467,565` مفاتيحها UPPERCASE → الحالة تظهر خام والإلغاء مش بيتعرف عليه | رجّع الحالة UPPERCASE زي صفوف الأوردرات العادية في نفس الـendpoint | **تم الإصلاح** | `hrController.js:7863` + تست 14 |

**شروط:** نفس الـworktree `wt-b4dad8af` بدون git · بعد الإصلاح `node apps/backend/tests/sharedWorkspaceGuestOrders.test.js` + `node --check` على الملفين + تستات BUG-1 وNIT · جدول: البند / اتعمل / الدليل (ملف:سطر) / اتحقق إزاي.

## جولة ٢ → ٣ (مراجعة OpenCode على f43b0ce89: FIX_FIRST — 4 BUG / 1 RISK · معايير 2/6)

| # | النوع | الملاحظة | القرار |
|---|---|---|---|
| ٢٣ | BUG | `server.js:1283-1285` — الـ3 aliases بتاعة `/my-companies/orders` بتمر بـ`authenticateToken` بس من غير `checkAppAccess('hr-core')` (الموجود في `hrRoutes.js:122`) | **اتصلح:** اتضاف `checkAppAccess('hr-core')` بعد authenticateToken على الثلاثة aliases |
| ٢٤ | BUG | `hrController.js:7555-7558` — `canCancel` بيتحسب من `orders.delete` كمان، والسيرفر في `orderController.js:457-466` بيقبل `orders.status.change` أو `orders.edit` بس | **اتصلح:** `canCancel = orders.status.change || orders.edit` — مطابق للسيرفر |
| ٢٥ | BUG | `orderController.js:492-525` — طلبات حالة workflow-pending بترجع success من غير تغيير الحالة الحقيقية | **خارج النطاق — ممنوع لمس `/orders`** حسب نص التاسك؛ يُسجَّل كعيب منفصل في صفحة الطلبات الأصلية |
| ٢٦ | BUG | `orderController.js:501-540` — فشل كتابة `activityLog` بيتسجل warn والتغيير بيرجع success | **خارج النطاق — ممنوع لمس `/orders`**؛ يحتاج تاسك منفصل (سجل تدقيق إلزامي) |
| ٢٧ | RISK | `hrController.js:7688-7720` — جلب كل أرقام ضيوف الشركة + استعلامات توائم متسلسلة (500/دفعة) | **مقبول وموثّق:** الدقة الكاملة (بدون سقف) أهم من الأداء هنا؛ شركة 84k ضيف = ~170 رحلة DB للعدّاد. حل جذري = raw SQL EXISTS (مؤجل) |

**ملاحظة الخلاف:** OpenCode بيقيّم معايير التاسك الأصلية على كل الكود المرتبط بيها، ومنها `orderController` و`server.js` اللي التاسك بيمنع لمسهم. البندين ٢٥/٢٦ عيوب حقيقية في صفحة الطلبات الأصلية لكن إصلاحها يخالف قيد «ممنوع تلمس /orders وسلوكها» — القرار النهائي للمالكة.

## جولة ٣ → ٤ (مراجعة OpenCode على 2ada112a7: FIX_FIRST — 3 BUG / 1 RISK · معايير 2/6)

| # | النوع | الملاحظة | القرار |
|---|---|---|---|
| ٢٨ | BUG | `sidebar.ts:1608-1614` — قسم «إدارة الشركة» محصور على OWNER/COMPANY_ADMIN/SUPER_ADMIN، فمدير (MANAGER) في أكتر من شركة مش شايف «مساحة العمل المشتركة» | **مفتوح — قرار مالك:** فتح القسم للمديرين يفتح معاه /users و/roles و/settings/company (تصعيد صلاحيات). محتاج إعادة هيكلة قسم منفصل للمديرين = تغيير واجهة أوسع من نطاق الإصلاح |
| ٢٩ | BUG | workflow-pending في `orderService.js:2321-2322` + `orderController.js:492-539` بيرجع success من غير تغيير حالة حقيقي، والواجهة بتظهر نجاح | **خارج النطاق — ممنوع لمس /orders**؛ الواجهة بتقرأ رد السيرفر زي ما هو |
| ٣٠ | BUG | فشل كتابة activityLog في `orderController.js:501-539` بيتسجل warn والتغيير بيرجع success | **خارج النطاق — ممنوع لمس /orders**؛ تاسك منفصل |
| ٣١ | RISK | عدّ التوائم بيعمل رحلات DB متسلسلة كل 500 رقم | **مقبول وموثّق** (نفس البند ٢٧) — الدقة أولًا |

**الخلاف:** OpenCode بيقيس التاسك كله (بما فيه كود /orders الممنوع) — إحنا صلّحنا كل اللي في نطاقنا. البنود ٢٩/٣٠/٣١ في كود ممنوع لمسه حسب نص التاسك، والبند ٢٨ قرار منتج (فتح قسم للمديرين). القرار النهائي للمالكة.

---

# OPENCODE_FIXES — f40a3a67 (مراجعة 2026-11-19 14:14 على ab85293bc) — FIX_FIRST

**Verdict: FIX_FIRST** — 0 BLOCKER / 1 BUG / 2 RISK · معايير 7/7 MET.
التحقق من الـfindings: كل `file:line` اتأكد في نفس الكوميت `ab85293bc`، والتستات اتشغلت فعليًا (مش كلام) — التقرير مقبول.

## BUG (إجباري) — سويت الفرونت أحمر في `apps/frontend/src/pages/admin/education-management/__tests__/EducationStudentsTab.test.tsx`
تشغيل حقيقي: `cd apps/frontend && node_modules/.bin/vitest run src/pages/admin/education-management/__tests__/EducationStudentsTab.test.tsx`
النتيجة عند HEAD: `Tests 2 failed | 6 passed (8)`

| # | التست الفاشل | السبب | المطلوب |
|---|---|---|---|
| ١ | renders desktop table with correct columns and student records | التست لسه متوقع أعمدة الجدول القديمة؛ إحنا ضفنا «المواد / المستوى / المجموعة» + sticky header | حدّث التست يطابق الـ13 عمود الجديدة ويتأكد إن كل عمود ظاهر — من غير ما تضعّف التست |
| ٢ | triggers CSV export when clicking Export button | `Export error: TypeError: Cannot read properties of undefined (reading 'getItem')` → `handleExportCsv` بيقع قبل `fetch`، فمفيش نداء `all=true` | خلي مسار التصدير يشتغل في بيئة الاختبار (guard على الـtoken storage) بحيث `fetch` يتنادى فعلاً بـ`all=true` + الفلاتر والملف ينزل — **ممنوع** تخطّي الـassertion |

## RISK (مش إجباري)
- WhatsApp bulk disabled — متعمّد في البريف.
- backend runner: الصح `node --test apps/backend/tests/educationStudentsQuery.test.js` (13/13) مش jest.

## تعريف «خلصت»
`vitest ...EducationStudentsTab.test.tsx` = 8/8 · `node --test ...educationStudentsQuery.test.js` = 13/13 · commit + push على main + الـsha الجديد.

---

# OPENCODE_FIXES — f40a3a67 جولة ٢ (مراجعة 2026-11-19 15:37 على 5c21934f1) — FIX_FIRST

**Verdict: FIX_FIRST** — 0 BLOCKER / 1 BUG / 1 RISK / 1 NIT · معايير 7/7 MET · vitest 8/8 (المراجع شغّله).
الـfindings اتأكدت في نفس الكوميت `5c21934f1` بـ`git show` — التقرير مقبول.

## BUG (إجباري) — `safeAuthHeaders` بتسقط الهيدرز لما تقع
`EducationStudentsTab.tsx:279-286`: لو `getAuthHeaders()` رمى، بترجّع `{ "Content-Type": "application/json" }` بس → bulk/export بتبعت requests من غير Authorization ولا X-Company-Id، والتصدير بيعمل CSV فاضي بصمت (`:362` + `:365-367` + `:429-438`).

**المطلوب:**
1. `safeAuthHeaders` ما تسقطش التوكن أبدًا: جرّب `getAuthHeaders()` → لو رمى، اقرأ `localStorage.getItem('accessToken') || localStorage.getItem('token')` + `user.companyId` يدويًا وابنِ نفس الهيدرز. لو مفيش توكن خالص → **ارمي/أرجع null** مش تكمّل من غير auth.
2. التصدير: تحقق من `res.ok` و`data.success` قبل بناء الملف — لو فشل، اعرض رسالة عربية للمستخدم (state/تنبيه) وما تنزّلش ملف، وامنع `exportItems=[]` من عمل CSV فاضي.
3. bulk status / bulk group: نفس المعالجة — رسالة عربية عند الفشل بدل `console.error` بس (RISK).
4. NIT: بريكبوينت الموبايل في البريف <768px — غيّر `hidden sm:block` → `hidden md:block` و`block sm:hidden` → `md:hidden` في EducationStudentsTable.tsx وEducationStudentsMobileCards.tsx.
5. ضيف تست للفشل (fetch بيرجّع 401 → مفيش download + رسالة خطأ) — 9/9.

## تعريف «خلصت»
vitest 9/9 · backend 13/13 · commit + push + sha جديد.



---

# OPENCODE_FIXES — 52a6e61f وقوالب 080-108 (مراجعة 2026-12-09 على a9e3a7400) — FIX_FIRST

**Verdict: FIX_FIRST** — 1 BLOCKER / 1 BUG / 2 RISK / 0 NIT · معايير 4/10.
التحقق: كل file:line في التقرير اتأكد من وجوده في الكوميت a9e3a7400 (themeLoaders.ts:204 = صف alias · :307-313 = presetKey) → التقرير مقبول شكليًا، والتوصية أقل قبولًا (تحت).

| # | النوع | الملاحظة | القرار | الدليل |
|---|---|---|---|---|
| ١ | BLOCKER | tpl-080-original-bakery.json مش موجود؛ الـalias بيوصل لـtpl-080-furn-al-hara.json → «الأصلي نسخة من قالب موجود» | **مرفوض كتكليف في هذه الجولة:** إرجاع المراجعة نصه «صف loader للاسم المسلّم + alias للمعرّف المطلوب، في كوميت جديد» — أي أن الاسم المسلّم مقبول والإصلاح هو الربط. إعادة بناء ملف جديد = شغل مكرر (قاعدة ٧ في البروتوكول). الخلاف مسجّل والقرار النهائي لصاحبة المنتج. | tpl-080-original-bakery.json غير موجود في a9e3a7400؛ alias row في themeLoaders.ts:204 |
| ٢ | BUG | loadStorefrontThemeAsync(alias) بيرجع StorefrontTheme.id = tpl-080-furn-al-hara مش الـslug المطلوب (themeLoaders.ts:307-313) | **مقبول كسلوك متعمد:** الـalias بيوصل لنفس الثيم المسلّم والـpreviewContext (bca13ccfd) بيcanonicalize الـslug المطلوب → اسم الملف. أي تغيير لهوية الـJSON يكسر مطابقة المانيفست. | git show a9e3a7400:.../themeLoaders.ts \| sed -n '305,316p' |
| ٣ | RISK | بوابات #5/#7/#8/#9/#10 (بندل/overflow/Lighthouse/ajv/سكرين) لم تُشغّل في worktree بدون node_modules | **متغطي ببوابة ٢ الحية** على red-line: DOM measurements + screenshots لكل الـ25 قالب + aliases في g2_25tpl_reg_v2_*.json | run-2026-12-09/evidence/g2_25tpl_reg_v2_* |
| ٤ | RISK | batch scope creep: 25 id في كوميت واحد | **متعمد:** نفس السبب الجذري وسبب الإرجاع لكل الـ25 كارت؛ اتقسّم على كوميتين (a9e3a7400 registry + bca13ccfd preview aliases). | git log --oneline -2 |

---

# OPENCODE_FIXES — 52a6e61f وقوالب 080-099 (مراجعة 2026-12-14 على 28a815ae4) — FIX_FIRST

**Verdict: FIX_FIRST** — 1 BLOCKER / 2 BUG / 4 RISK · معايير 6/10.
التحقق: كل `file:line` في التقرير اتأكد في نفس الكوميت `28a815ae4` (سكربت `task-runner/_1214b_verify_oc.py`:
`tpl-080-original-bakery.json:2/24/25/56/89/90/157/158` · `themeLoaders.ts:6/207` · `previewContext.ts:130/177` ·
`storefront-visual-baselines.json:1816` · `themes-manifest.json` صفر ذكر للـ16 slug · فرق الأوراق بين الكلون والأصل = 4 حقول)
→ **التقرير مقبول** (مش مرفوض).

| # | النوع | الملاحظة | الحالة | المطلوب |
|---|---|---|---|---|
| ١ | BLOCKER | الـ16 ملف نسخة حرفية من القوالب المسلَّمة (4 حقول بس مختلفة) — مخالف لشرط «٩٠٪ عناصر جديدة / مش نسخة» في كروت 080–099 | **مفتوح — تصميم، مش ميكانيكا** | بناء تصميم حقيقي لكل كارت بهوية الـdirection (Editorial / Dark Luxury / Motion-Light / Dense Mobile-First / Bento Grid) — مينفعش يتحل بإعادة تسمية |
| ٢ | BUG | اسم براند جوّه الملف: `header.brandName:56` = «حلو» · `footer.description:89` · `copyrightText:90` + كلمات براند في نصوص السكشنات | **مُصلَح في 1d310b76b** | header = اسم كاتيجوري محايد · footer.description بدون براند · copyright = «© 2026» — للـ16 |
| ٣ | BUG | مسارات الصور لسه على مجلد الأصل `/assets/themes/tpl-080-furn-al-hara/...` (`:157,158,215,227,239,262,269,276`) | **مُصلَح في 1d310b76b** | 47 ملف صورة (hero/aisle-1/aisle-2) في مجلد كل slug + إعادة كتابة المسارات — بايت-متطابقة، صفر مرجع للمجلد القديم |
| ٤ | RISK | صفر صف في `themes-manifest.json` للـ16 slug → الكتالوج ما بيعرضهم | **مُصلَح في 1d310b76b** | 16 صف كتالوج (id/name/description/category/categoryMeta/previewColors/previewImage/pageStats) |
| ٥ | RISK | baseline مش في نفس الكوميت (اتضاف في `84d9e1d02`) — والـCI لسه أحمر لـ080/084/096 بسبب عدّ صور مكسورة بيئي (نفس العدّ للقوالب المسلَّمة — control run 49282702631) | **مقبول/موثّق** | مفيش إصلاح مطلوب على الملفات الجديدة |
| ٦ | RISK | 16 قالب في كوميت واحد | **متعمد** | سبب الإرجاع واحد للـ16؛ المرة الجاية كارت/كوميت |
| ٧ | RISK | Lighthouse ≥90 مش مقاس | **مفتوح** | قياس لكل قالب بعد التصميم |

**اللي اتعمل واتحقق في الجولة دي:** الملف المطلوب بالاسم `tpl-<slug>.json` بقى موجود بـ`id` = الاسم واسم عرض محايد،
وصف الـregistry بقى لملفه (`themeLoaders.ts:207…`)، والـalias بقى identity (`previewContext.ts:130`)، ومعاينة حية
على red-line بعد نشر `28a815ae4`: السكشنات المتوقعة كلها ظاهرة (7/7 … 9/9)، overflow 0 عند 390، h1 موجود،
صفر أخطاء console — للـ16 قالب.


---

# OPENCODE_FIXES — 52a6e61f وقوالب 080-099 (مراجعة 2026-12-14 الساعة 15:44 على 1d310b76b) — FIX_FIRST
**النتيجة: FIX_FIRST — 6/10 · 0 BLOCKER / 0 BUG / 3 RISK / 2 NIT** (كانت 1 BLOCKER / 2 BUG / 4 RISK على 28a815ae4).

| # | النوع | الملاحظة | الحالة بعد التحقق |
|---|---|---|---|
| ١ | RISK | baseline بصري قديم (اتقاس قبل الـdebrand) ومسجّل 3 صور مكسورة | **مقبول كثغرة بيئة:** الـCI (Storefront Theme Gates) عدّى على 1d310b76b، والمعاينة الحية بتقول realBroken=0 و0 رد 404. إعادة توليد الـbaseline محتاجة node_modules + playwright مش موجودين في الـworktree. |
| ٢ | RISK | «debrand ناقص: توكن elessi في tpl-081-motion-story-pets.json:161» | **مرفوض — finding غلط:** `variant: "elessi-*"` هو اصطلاح الـpack الداخلي بتاعنا (elessiPack.ts + ELESSI_PACK_THEME_IDS + tests بتشترط `variant.startsWith("elessi-")`)، مش كوبي تجاري. تغييره يكسر الاختبارات. |
| ٣ | RISK | نمو الباندل غير مُقاس (themes-manifest.json بيتقرا statically) | **مفتوح:** 16 صف (~40KB خام) — محتاج build + قياس. |
| ٤ | NIT | الأصول الجديدة نسخ بايت-متطابقة من مجلد البراند القديم (~1.3MB مكرر) | **متعمد:** النسخ البايتي هو اللي يضمن إن الـbaseline والتصميم ما اتغيروش؛ تنظيف الـdedupe لاحقًا مع إعادة التصميم. |
| ٥ | NIT | a11y في الـbaseline (minFont 8.5 · 1 tap<24) | **قديم من القالب المصدر** — مش من التعديل ده، ومتتبَّع في إعادة التصميم. |

**إثبات الجولة:** commit `1d310b76b` (64 ملف: 16 JSON + 47 أصل + المانيفست) + `81c5248ee` (الملاحظات دي) · CI: Storefront Theme Gates/Turbo/Studio/Deploy كلهم SUCCESS · معاينة حية على red-line لـ16/16 (DOM + 32 سكرين شوت) + مرفقات على الكروت.

---

# OPENCODE_FIXES — 37310ee1 (مراجعة 2026-12-15 10:51 على `80395437f`) — FIX_FIRST

**Verdict:** FIX_FIRST — معايير 2/7 MET · 0 BLOCKER · 3 BUG · 3 RISK · 0 NIT · elapsed 831s.
**التحقق من التقرير (بوابة تحقق إلزامية):** كل `file:line` اتأكد في نفس الكوميت `80395437f` — التقرير **مقبول**.

| # | النوع | الملاحظة | التحقق | الحالة |
|---|---|---|---|---|
| ١ | BUG | كتالوج المعاينة ناقص لـ`085–088` (قطع غيار) → بيرجع `FASHION_CATALOG` (`archetypeDatasets.ts:2466` + `:2589`) | `git show 80395437f:apps/frontend/src/storefront/preview/archetypeDatasets.ts` → مفاتيح `DELIVERED_CATALOG` = 080–084 و089–099 فقط (٠٨٥–٠٨٨ غائبة) | **مفتوح** — محتاج `AUTOMOTIVE_CATALOG` جديد (مش mapping) → جولة قادمة؛ معترف بيه في `template-audit-2026-12-14.md:838` |
| ٢ | BUG | ملخص التقرير يناقض الـJSON المرفق (٣٢ ملف/٠ عدّوا/متوسط ٠.٨/أعلى ١٢.٥ مقابل ٣٦/١/٣.٥/١٠٠) | `template-audit-2026-12-14.json` → ٣٦ صف في النطاق، `tpl-087-souq-auto-market` sections=1 · unique=1 · newness=100 · VALID | **اتصلح** في نفس الجولة — الأرقام بقت من الـJSON وصفر تغيير في الـJSON |
| ٣ | BUG | ورقة التمييز ناقصة: مفيش جداول عناصر لـ٠٨٥–٠٨٨، و٠٠١–٠٣٧ ملخص بس، والـJSON بدون `elements` | عدّ `###` sheets في التقرير = ٣٢؛ الـJSON المرفق مفيهوش `elements` | **اتصلح جزئياً:** ٤ أوراق كاملة لـ٠٨٥–٠٨٨ اتضافت (قسم ٣-ب) · أوراق ٠٠١–٠٣٧ ملخصها موجود |
| ٤ | RISK | المقياس بيكافئ القوالب الفارغة: ٢٣/٣٨ VALID عندها سكشن واحد؛ التوقيع `type+variant+anatomy` بس | `storefront-element-audit.mjs:39,45,96,113` + عدّ من الـJSON: VALID=38، منها 23 بـsections=1 (وفي ٠٠١–٠٣٧: 10/13) | موثّق — مقياس إضافي (هيدر/فوتر/تايبوغرافي/موبايل) = مهمة منفصلة |
| ٥ | RISK | `pageUrl` نمط مش لينك متحقق لكل قالب | `template-audit-2026-12-14.md:808` | **اتصلح:** `docs/reports/template-live-links-2026-12-15.md` — لينك + فحص DOM + سكرين لكل قالب |
| ٦ | RISK | مفيش test بيغطي mapping كتالوج ٠٨٠–٠٩٩ | `marketplaceSampleData.test.ts` صفر تأكيد على ٠٨٠–٠٩٩، و`node_modules` فاضي | مفتوح — يتغطى مع #١ |

**بوابة ٢ بعد المراجعة (2026-12-15):** ١٦/١٦ كارت قالب معاينة حية على red-line (DOM + سكرين desktop/mobile) — `run-2026-12-15/evidence/g2live_*` · ٣٣/٣٣ تسليم قديم اتعمل لهم sweep في `run-2026-12-15/evidence/g2live37_*`.
**اللي لسه مش مقاس:** درجة المطابقة ≥٩٥٪ لكل قالب — محتاجة لقطات المرجع من المالك؛ مفيش رقم هيتكتب من غيرها.
---

# OPENCODE_FIXES — a0ec031f · قالب 082/120 (مراجعة 2026-12-15 الساعة 15:43 على `1d310b76b`) — FIX_FIRST
**النتيجة: FIX_FIRST — معايير 8/9 · 0 BLOCKER / 9 BUG / 2 RISK / 1 NIT** (opencode/flint-v1.1-free).
المعيار الناقص: Lighthouse ≥90 (SEO 69).

| # | النوع | الملاحظة (في نفس الكوميت `1d310b76b`) | المطلوب |
|---|---|---|---|
| ١ | BUG | `@miao.pets` — `tpl-082-marketplace-multi-pets.json:281` | استبدال الهاندل بهاندل محايد/فاضي |
| ٢ | BUG | `@anees.store` — `tpl-083-gulf-market-pets.json:246` | استبدال الهاندل |
| ٣ | BUG | `@hadid.gym` — `tpl-090-multi-department-sports.json:281` | استبدال الهاندل |
| ٤ | BUG | `@midan.sports` — `tpl-091-gulf-market-sports.json:246` | استبدال الهاندل |
| ٥ | BUG | `@nile.library` — `tpl-094-commercial-grid-stationery.json:281` | استبدال الهاندل |
| ٦ | BUG | `@qalam.store` — `tpl-095-gulf-market-stationery.json:246` | استبدال الهاندل |
| ٧ | BUG | `@sanaa.crafts` — `tpl-098-fast-blocks-gifts.json:281` | استبدال الهاندل |
| ٨ | BUG | `@zeina.gifts` — `tpl-099-gulf-market-gifts.json:246` | استبدال الهاندل |
| ٩ | BUG | باليت `tpl-082-marketplace-multi-pets.json:14` فاتحة (`"background": "150 22% 98%"`) — اتجاه Dark Luxury مش مطبق | باليت غامقة للـDARK Luxury |
| ١٠ | RISK | صفوف أسماء قديمة في `themes-manifest.json:5955` (`tpl-082-miao-playhouse`) | متسجّل من قبل كـalias متعمد — للمراجعة |
| ١١ | RISK | `themeLoaders.ts:216` لسه بيسجّل `tpl-082-miao-playhouse` | متسجّل من قبل كـalias متعمد — للمراجعة |
| ١٢ | NIT | روابط سوشيال عامة `instagram.com`/`facebook.com` — `tpl-082-marketplace-multi-pets.json:92` | تتغير مع التصميم |

**إثبات التحقق:** الـ12 finding كلهم `file:line` موجودين في نفس الكوميت `1d310b76b` (`task-runner/_1216b_verify_oc.py`: 12/12) → التقرير مقبول.
**الحالة:** متسجل في `state.json` (`oc` تاسك a0ec031f = FIX_FIRST 8/9). الـsteer للأيجنت (Antigravity) مستني رجوع الكوتا (12/17 10:49 ص) — لسه مقفول.

---

# OPENCODE_FIXES — e7d7e173 · صلاحية وردية إضافية (مراجعة 2026-12-17 11:22 على `5485a1656`) — FIX_FIRST
**النتيجة: FIX_FIRST — 0 BLOCKER / 3 BUG / 3 RISK / 7 NIT** (opencode/deepseek-v4.1-flash-free · 701ث).
**تحقق Hermes:** 25 `file:line` اتأكدوا في نفس الكوميت (`run-2026-12-17/evidence/e7d7e173/oc_finding_verification.txt`).

## يتصلّح دلوقتي (داخل النطاق)
| # | النوع | الملاحظة | المطلوب |
|---|---|---|---|
| ١ | BUG | `apps/desktop/package.json:3` لسه `1.0.102` رغم تغيير 10 ملفات تحت `apps/desktop/` — AGENTS.md §9 «MUST bump» (electron-updater مش هيوصل الفيتشر) | ارفعها `1.0.103` + ضيف `apps/desktop/package.json` لنطاق البريف |
| ٢ | NIT | `shiftService.js:816` — استعلام أسماء المعتمدين `findMany` بدون `companyId` | ضيف `companyId` |
| ٣ | NIT | `shiftController.js:100-104` — `requestOvertime` بيرجّع `error.message` الخام لأخطاء DB غير المتوقعة | للأخطاء غير المتوقعة رجّع الرسالة العربية الثابتة (سيب رسائل الـvalidation) |
| ٤ | NIT | `OvertimeModal.tsx:8,15` — `deviceType` prop متسجّل ومش مستخدم | شيله |
| ٥ | NIT | `device.prisma:37-43` — محاذاة حقول فقط | تجميلي |

## مش هيتغيّر — قرارات البريف §1.5 / موروث قبل الكوميت
- **BUG-1** (`shiftRoutes.js:8` + `shiftService.js:225-272` بيعمل `ACTIVE` + `shiftLock.ts:38-39` بيفتح): البريف §0.3/§1.5 بيقول صريح «Keep the legacy overtime flow working exactly as today» و«`isOvertimeActive` meaning unchanged»، وسطر `shiftLock.ts:38-39` موجود قبل الكوميت. قفل الثغرة = قرار للمالكة (تعطيل/تأمين /overtime/start القديم).
- **BUG-2** (`shiftService.js:646` fail-open لو `deviceId` ناقص): البريف §1.5 قرر بالحرف `!session.deviceId || !callerDeviceId || session.deviceId === callerDeviceId`. التنفيذ مطابق. التقوية = قرار منتج.
- **RISK** checkAppAccess على راوتر shifts (`shiftRoutes.js:1` · `server.js:1409-1412`): فجوة قديمة على الراوتر كله مش من الكوميت ده.
- **RISK** نافذة الموافقة بتبدأ من وقت الطلب (`shiftService.js:406`) + **RISK** lazy expiry على القراءة (`shiftService.js:595-606,765-778`): قرارات البريف §1.5 بالحرف.
- **NIT** socket broadcast للشركة كلها (`shiftService.js:440`) · **NIT** مفيش index على requestedEndAt (`attendanceService.js:2944`) · **NIT** الـrenderer مش بيعرض `pendingOvertimeRequest` (`main.ts:758`).

## بعد الإصلاح
`node --check` على كل `.js` متغيّر + `node --test apps/desktop/tests/shiftLock.test.mjs` (13/13) → `git add` للمسارات → commit → `git fetch origin main` → `git rebase origin/main` → `git push origin HEAD:main` → جدول (البند / اتعمل / الدليل / اتحقق إزاي) + sha الجديد.
---

# OPENCODE_FIXES — e7d7e173 · جولة ٢ (مراجعة 2026-12-17 13:09 على `99e1b300c`) — FIX_FIRST

**النتيجة: FIX_FIRST — 0 BLOCKER / 1 BUG / 1 RISK / 2 NIT** (opencode/flint-v1.1-free · 1592ث · criteria 5/6).
**تحقق Hermes:** الـ4 findings كلهم `file:line` موجودين في نفس الكوميت `99e1b300c` (`git show 99e1b300c:<file> | sed -n`) → التقرير مقبول.

| # | النوع | الملاحظة | المطلوب |
|---|---|---|---|
| ١ | BUG | `apps/desktop/src/shared/shiftLock.ts:33` — `manualShiftEnded` بيتفحص قبل نافذة الوردية المعتمدة (`overtimeUntilIso` في :52-57): لو `shiftEnded=true` ومعاه نافذة سارية → بيرجّع `MANUAL_ENDED` رغم الموافقة | ناقل فحص `overtimeUntilIso` (now < until) قبل فرع `manualShiftEnded` (بعد التحقق من `nowIso`) + تيستين في `shiftLock.test.mjs`: manual+نافذة مستقبلية → OVERTIME unlocked · manual+نافذة ماضية → MANUAL_ENDED |
| ٢ | RISK | `apps/frontend/src/pages/hr/reports/AttendanceReport.tsx:390` — التقرير بيعرض الإجمالي بس (إضافي معتمد (س)) ومش بيعرض تفاصيل كل وردية (من/إلى/الساعات/مين وافق) رغم إن الـinterface (`:61-68`) والـbackend (`attendanceService.js:2944-2960,3018-3030`) بيوفّروها — المطلوب §0.3 «تظهر في تقرير الحضور» | اعرض `overtimeSessions` تحت صف الموظف (سطر لكل وردية: من HH:mm إلى HH:mm — X س — اعتمدها: فلان) + `decidedAt?: string|null` في الـinterface؛ لو فاضي/مش موجود الجدول ما يتكسرش |
| ٣ | NIT | `apps/desktop/src/main/main.ts:877` — `console.log('[Main] Requesting overtime window:', { minutes, reason })` بيطبع نص حر | شيل السطر (أو minutes بس) |

**مش هيتغيّر:** NIT رقم ٤ — `apps/backend/prisma/schema/device.prisma:50` مفيش index على `requestedEndAt`: إضافة index في Prisma محتاجة migration على الإنتاج (خارج البريف/بإذن المالكة) — مسجّل للمراجعة.

**بعد الإصلاح:** `node --check` على كل `.js` اتغيّر + `node --test apps/desktop/tests/shiftLock.test.mjs` (لازم 15/15) → `git add` للمسارات بس → commit → `git fetch origin main` → `git rebase origin/main` → `git push origin HEAD:main` → جدول (البند / اتعمل / الدليل / اتحقق إزاي) + sha الجديد.
**كوتا OpenCode:** deepseek-v4.1-flash-free ضرب «Free usage limit reached» 12:25:27؛ الجولة دي اتعملت بـ`opencode/flint-v1.1-free`.

---

# OPENCODE_FIXES — e7d7e173 · جولة ٣ (مراجعة 2026-12-17 14:04 على `6627eb9f9`) — FIX_FIRST

**النتيجة: FIX_FIRST — 0 BLOCKER / 1 BUG / 5 RISK / 4 NIT** (opencode/subq-savant-1.4-free · 699ث · criteria 3/5 · desktop node --test 15/15 RAN · backend jest NOT_RUN).
**قبلها محاولتين مرفوضتين/محجوبتين:** (أ) flint-v1.1-free وdeepseek-free وhy4-free ضربوا «Free usage limit reached» 13:31+ وopencode-go «subscription ended»؛ (ب) `opencode/nemotron-3.5-lightning-free` رجّع تقرير 242ث بلا اختبارات وBLOCKER بـ`file: N/A` («no companyId visible in the diff») — findings مش مستندة على نفس الكوميت → **مرفوض (`oc_rejected`)**.
**تحقق Hermes:** findings الـsubq كلها موجودة في نفس الكوميت `6627eb9f9` (`git show 6627eb9f9:<file> | sed -n`) → التقرير مقبول.

## يتصلّح دلوقتي (داخل النطاق)
| # | النوع | الملاحظة | المطلوب |
|---|---|---|---|
| ١ | BUG | `apps/backend/services/hr/attendanceService.js:3029` — `approvedBy: row.approvedBy || null` بيطلّع **user id خام** (cuid) والتقرير بيعرضه «اعتمدها: c17x…» بدل اسم الموافق | resolve أسماء الموافقين في `getMonthlyReport` زي `shiftService.listOvertimeSessions` (`db.user.findMany({where:{id:{in:ids},companyId}})` → firstName+lastName) |

## مش هيتغيّر — قرارات البريف §1.5 / موروث (مسجّلة للمراجعة)
- **RISK** deviceOk fail-open لو `deviceId` ناقص (`shiftService.js:654`) — قرار بريف §1.5.
- **RISK** مدير يوافق على طلب نفسه (`shiftService.js:858` لا يفحص `approvedByUserId !== session.userId`) — سلوك قديم مشترك مع legacy؛ قرار مالك/سياسة.
- **RISK** نوافذ APPROVED لا تُقفل بعد نهايتها (الـlazy expiry للـREQUESTED بس) + **RISK** النافذة بتبدأ من وقت الطلب (`shiftService.js:411/414`) — قرار بريف §1.5.
- **RISK** مفيش `checkAppAccess` على راوتر shifts (`server.js:1409`) — قديم على الراوتر كله.
- **NIT**: renderer state غير مستخدم (`main.ts:2127`) · legacy start-overtime IPC بلا caller (`main.ts:849`) · polling 60ث (`main.ts:252`) · index على requestedEndAt (`device.prisma:52`).

**بعد الإصلاح:** `node --check apps/backend/services/hr/attendanceService.js` → `git add` للمسار → commit → `git fetch origin main` → `git rebase origin/main` → `git push origin HEAD:main` → إعادة بوابة ٤.

---

# OPENCODE_FIXES — e7d7e173 · جولة ٥ (مراجعة 2026-12-19 12:10 على `a6a13fe5c`) — FIX_FIRST

**النتيجة: FIX_FIRST — 0 BLOCKER / 2 BUG / 5 RISK / 5 NIT · معايير 3/5** (opencode/deepseek-v4.1-flash-free · 740ث · desktop node --test 15/15 RAN · backend jest NOT_RUN).
**تحقق Hermes:** الـ2 BUG متأكدين في نفس الكوميت `a6a13fe5c` (`git show a6a13fe5c:<file> | sed -n` + `git grep -n "shiftEnded = true"`) → التقرير مقبول.
ملاحظة على المعيار ٥: السكرين شوتس موجودة كمرفقات على الكارت (4 صور in run-2026-12-19/evidence/g2_1219_*.png) مش متكومتة في الريبو.

| # | النوع | الملاحظة | الإصلاح | الدليل |
|---|---|---|---|---|
| ١ | BUG | `OvertimeModal.tsx:180` zIndex 9999 تحت طبقة قفل الشيفت `CockpitTab.tsx:1186` (zIndex 999999) → زرار «طلب وقت إضافي» جوه القفل بيفتح مودال تحت الطبقة | zIndex 1000001 (فوق 999999) | `git show 9fa62472a -- OvertimeModal.tsx` |
| ٢ | BUG | بعد القفل التلقائي (`evaluateShiftLock`) على التاب الافتراضي (tasks) مفيش زرار «وردية إضافية»: `DashboardPage.tsx:398` شرطه `trackerState.shiftEnded`، و`shiftEnded=true` بيتحدد بس في الإنهاء اليدوي (`main.ts:783,903`)؛ و`GET_TRACKER_STATE` (`main.ts:738-759`) مكانش بيرجّع `shiftLocked` أصلاً | (أ) `GET_TRACKER_STATE` بقى يرجّع `shiftLocked/shiftLockReason/scheduledEndAt` · (ب) الشرط بقى `shiftEnded \|\| shiftLocked` والشريحة بتقول «الشيفت مقفول»، وزرار «بدء وردية جديدة» بيظهر بس لو `shiftEnded` | `git show 9fa62472a -- DashboardPage.tsx main.ts` |

**مش هيتغيّر (RISK قديمة / قرارات بريف §1.5):** #3 checkAppAccess على راوتر shifts (`server.js:1409`) · #4 deviceOk fail-open · #5 مدير يوافق على طلبه · #6 النافذة من وقت الطلب + APPROVED مش بتتقفل · #7 backend jest NOT_RUN (`node_modules` فاضي). **NIT** #8–#12 تجميلية.
**ملاحظة:** المراجعة دي كانت على `a6a13fe5c` (docs commit) — الكود الفعلي في `c2865e6e0` وسوابقه، والـfindings اتأكدت على شجرة نفس الكوميت.

**الدليل بعد الإصلاح:** esbuild parse OK للملفات الثلاثة · `node --test apps/desktop/tests/shiftLock.test.mjs` 15/15 · push `9fa62472a` على origin/main (ls-remote + merge-base ✓).

---

# OPENCODE_FIXES — e7d7e173 · جولة ٦ (مراجعة 2026-12-19 12:45 على `9fa62472a`) — FIX_FIRST

**النتيجة: FIX_FIRST — 0 BLOCKER / 3 BUG / 5 RISK / 2 NIT · معايير 3/5** (opencode/deepseek-v4.1-flash-free · 476ث · desktop node --test 15/15 RAN · backend jest NOT_RUN).
**تحقق Hermes:** المراجع أكّد إن الـ2 BUG بتوع جولة ٥ اتصلحوا («Fix is correct for the default tasks tab…», «Correct»). الـ3 BUG الجداد: #1 متحقق في نفس الكوميت (`apps/desktop/package.json:3` = 1.0.105 و`git diff 9fa62472a^ 9fa62472a -- apps/desktop/package.json` = 0 سطر) ✓؛ #2 و#3 منصوص عليهم حرفيًا في بريف التاسك §0.3/§1.5 (تحت).

| # | النوع | الملاحظة | القرار |
|---|---|---|---|
| ١ | BUG | `apps/desktop/package.json:3` = `1.0.105` من غير bump رغم تعديل `apps/desktop` (AGENTS §9) → electron-updater مش هيوصل الفيكس | **اتصلح**: `1.0.106` |
| ٢ | BUG | legacy `POST /api/v1/shifts/overtime/start` (`shiftRoutes.js:8`) بيفتح `ACTIVE` من غير موافقة مدير | **مش هيتغير — منصوص عليه في البريف**: §0.3 «Keep the legacy overtime flow (`/overtime/start` + `/overtime/end` + statuses `ACTIVE`/`PENDING`) working exactly as today — the new flow is additive» + §1.5 Forbidden «changing legacy `/overtime/start` semantics» → قرار منتج للمالكة (تعطيل/تأمين legacy) |
| ٣ | BUG | نافذة الموافقة بتبدأ من وقت الطلب مش وقت الموافقة (`shiftService.js:414,423`) | **مش هيتغير — منصوص عليه في البريف**: §1.5 Minutes rule «`requestedStartAt = now`; `requestedEndAt = now + minutes*60000`» + Approve rule «if `requestedEndAt <= now` → mark `EXPIRED`» → قرار منتج للمالكة |

**RISK (كلها §1.5 / موروثة):** deviceId fail-open (§1.5 Device scope) · APPROVED مش بتتقفل + التقرير بيجمع requestedMinutes (§1.5 Attendance report) · مفيش checkAppAccess على راوتر shifts (قديم) · مدير يوافق على طلبه (قرار) · polling 60ث (قديم).
**NIT:** `pendingOvertimeRequest` مش معروض في renderer · zIndex magic number + ألوان خام (قديم).

**بوابة ٤ جولة ٧:** على كوميت البَمب (1.0.106) — النتيجة تحت.

---

# OPENCODE_FIXES — e7d7e173 · جولة ٧ (مراجعة 2026-12-19 13:03 على `e848a9590`) — FIX_FIRST

**النتيجة: FIX_FIRST — 0 BLOCKER / 5 BUG / 4 RISK / 4 NIT · معايير 2/5** (opencode/deepseek-v4.1-flash-free · 1006ث · desktop 15/15 RAN · backend jest NOT_RUN).
**تحقق Hermes:** كل الـ5 BUG متأكدين في نفس الكوميت `e848a9590` (`git show e848a9590:<file> | sed -n`): #1 `shiftService.js:414,421` · #2 `shiftService.js:654` · #3 `shiftRoutes.js:8` + `shiftService.js:209-292` · #4 `main.ts:2073-2085` + `shiftLock.ts:48-58` · #5 `shiftService.js:485-511` → التقرير مقبول. (المراجع نفسه كتب إن بريف التاسك مش ضمن حزمة المراجعة فمش قادر يتحقق من قرارات §1.5.)

| # | النوع | الملاحظة | القرار |
|---|---|---|---|
| ١ | BUG | نافذة الموافقة بتبدأ من وقت الطلب مش وقت الموافقة (`shiftService.js:414,421`) | **مش هيتغير — بريف §1.5 Minutes rule** (`requestedStartAt = now`) → قرار للمالكة |
| ٢ | BUG | `deviceOk` fail-open لو الجهاز/الطلب من غير fingerprint (`shiftService.js:654`) | **مش هيتغير — بريف §1.5 Device scope بالحرف** → قرار للمالكة |
| ٣ | BUG | legacy `/overtime/start` بيفتح `ACTIVE` من غير موافقة مدير (`shiftRoutes.js:8`) | **مش هيتغير — بريف §0.3 + §1.5 Forbidden** → قرار للمالكة |
| ٤ | BUG | بعد انتهاء نافذة الوردية الإضافية الجهاز ممكن يفضل مفتوح لو الموظف أنهى ورديته يدويًا بدري: `refreshScheduledShift` بتصفّر `shiftEnded=false` عند ظهور `overtimeUntil` (`main.ts:2073-2085`) و`computeShiftLock` بعدها بيرجع `BEFORE_END` (مفتوح) | **اتصلح**: متغير `manualShiftEnded` منفصل بيتسجّل true وقت الإنهاء اليدوي (endShift/endOvertime) وبيتصفّر بس مع بدء وردية جديدة/خروج/تقليب اليوم؛ `evaluateShiftLock` بيمرّره بدل `shiftEnded` → بعد النافذة يقفل `MANUAL_ENDED` |
| ٥ | BUG | `endOvertime` بيحوّل أي جلسة لـ`PENDING` من غير فحص حالة (`shiftService.js:485-511`) → طلب مرفوض/منتهي/معلق يرجع طابور الموافقة | **اتصلح**: حرس `session.status !== 'ACTIVE'` → «الجلسة دي مش وردية إضافية نشطة لإنهائها.» |

**RISK (قديمة/قرارات):** #1 APPROVED مش بتتقفل + التقرير بيجمع `requestedMinutes` (§1.5) · #2 مدير يوافق على طلبه · #3 مفيش checkAppAccess على الراوتر · #4 polling 60ث.
**NIT:** index على requestedEndAt · `pendingOvertimeRequest` مش معروض في renderer · raw `error.message` في 500 · مفيش سكرين شوت للديسكتوب (Electron مش بيتشغل هنا).
**بَمب:** `apps/desktop/package.json` 1.0.106 → 1.0.107 (تعديل main.ts في نفس الكوميت).
**الدليل:** `node --check apps/backend/services/shiftService.js` OK · esbuild parse `main.ts` OK · `node --test apps/desktop/tests/shiftLock.test.mjs` 15/15 · push على origin/main (ls-remote + merge-base).

---

# OPENCODE_FIXES — 37310ee1 (مراجعة 2026-12-23 01:30→01:39 على `76c2c1dc6`) — FIX_FIRST

**Verdict: FIX_FIRST — 2 BLOCKER / 1 BUG / 1 RISK / 1 NIT · معايير 2/7** (opencode/deepseek-v4.1-flash-free · 521ث · tests NOT_RUN عند المراجع لأن node_modules فاضي).
**تحقق Hermes (بوابة تحقق إجبارية):** كل `file:line` اتأكد في نفس الكوميت `76c2c1dc6` بـ`git show 76c2c1dc6:<file> | sed -n '<line>p'` + `git grep -n ... 76c2c1dc6` → التقرير **مقبول** (مفيش finding على كود مش موجود في الكوميت).

| # | النوع | الملاحظة (في نفس الكوميت) | الحالة / الإصلاح | الدليل |
|---|---|---|---|---|
| ١ | BLOCKER | `docs/reports/template-audit-2026-12-14.md:12` — 080–099: 36 ملف، 1 عدّى، 35 مردود، متوسط 3.5% · 085/086/088 = 0% ومردود (813/828/852)؛ الكوميت ضاف كتالوج معاينة بس مش سكشنات ثيمات → معيار «٩٠٪ عناصر جديدة» مش اتحرك | **مفتوح — جوهر التاسك** (إعادة بناء/معيار القوالب) مش إصلاح كود جولة | `git show 76c2c1dc6:docs/reports/template-audit-2026-12-14.md \| sed -n '12p;813p;828p;844p;852p'` |
| ٢ | BLOCKER | `docs/reports/template-live-links-2026-12-15.md:76-77` — لقطات المرجع مش موجودة ودرجة «المطابقة ≥95%» غير مقاس · حكم تصميم Antigravity مش موجود لأي قالب | **owner_wait** (٤٩ لقطة مرجع × 1440/390 + جلسة تصميم Antigravity) | `git show 76c2c1dc6:docs/reports/template-live-links-2026-12-15.md \| sed -n '76,77p'` |
| ٣ | BUG | `archetypeDatasets.ts:2441-2489` أقسام الكتالوج brakes/filters/oils/ignition/suspension/tires بس، و`tpl-086-flexbay-parts.json:70,105,315` + `tpl-088-warsha-auto.json:234,246,279` بيشاورا على `/shop?category=parts` → صفحة القسم فاضية | **اتصلح 23/12:** `PREVIEW_CATEGORY_GROUPS = { parts: [brakes,filters,oils,ignition,suspension,tires] }` في `themePreviewData.ts` (matchesCategory) + `MARKETPLACE_PREVIEW_CATEGORY_GROUPS` في `marketplaceSampleData.ts` (getMarketplacePreviewProducts) + ٣ تستات جديدة في `archetypeCatalogMapping.test.ts` | `git grep -n "category=parts" 76c2c1dc6 -- apps/frontend/src/storefront/themes` · vitest 49/49 |
| ٤ | RISK | `apps/frontend/package.json:45` — `test:storefront-themes` بيشغّل `src/storefront/__tests__` بس (مش preview/__tests__) · `deploy.yml:446-447` بينفذ ملفين محددين · مفيش أي workflow بيشاور على التست الجديد | **اتصلح جزئيًا 23/12:** سكربت `test:storefront-catalog` اتضاف في `apps/frontend/package.json` ✓ — أما سطر CI في `.github/workflows/deploy.yml` فالـpush اترفض من GitHub: «refusing to allow a Personal Access Token to create or update workflow without `workflow` scope» → السطر جاهز في الـworktree والتصعيد للمالكة (توكن بـworkflow scope أو إضافته بإيدها). | `git show 76c2c1dc6:apps/frontend/package.json \| sed -n '45p'` · `git show HEAD:apps/frontend/package.json \| grep -n test:storefront-catalog` |
| ٥ | NIT | `archetypeCatalogMapping.test.ts:145` — `path.resolve(process.cwd(), 'public')` (يتكسر لو vitest اتشغل من root) | **اتصلح 23/12:** `path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../public')` — اتشغل من root ومن apps/frontend: 49/49 | `git show 76c2c1dc6:apps/frontend/src/storefront/preview/__tests__/archetypeCatalogMapping.test.ts \| sed -n '145p'` |

**ملفات الإصلاح:** `themePreviewData.ts` · `marketplaceSampleData.ts` · `archetypeCatalogMapping.test.ts` · `apps/frontend/package.json` (مدفوعة على main) · `.github/workflows/deploy.yml` (سطر CI — **مش مدفوع**: الـPAT بدون workflow scope؛ متروك التصعيد للمالكة).
**اختبار:** `vitest run src/storefront/preview/__tests__/archetypeCatalogMapping.test.ts` → 49/49 PASS. `themePreviewData.test.ts:100` (cyber-gear) فشل pre-existing على base.
**اللي فاضل (للمالكة/جولات قادمة):** BLOCKER ١+٢ (owner_wait) · إعادة بوابة ٤ على الكوميت الجديد بعد النشر.

---

# OPENCODE_FIXES — 37310ee1 جولة ٣ (مراجعة 2026-12-23 02:12→02:16 على `4b34b5007`) — FIX_FIRST

**Verdict: FIX_FIRST — 2 BLOCKER / 1 BUG / 1 RISK / 1 NIT · معايير 2/7** (205ث · opencode/deepseek-v4.1-flash-free · tests NOT_RUN عند المراجع).
**تحقق Hermes:** كل file:line اتأكد في نفس الكوميت `4b34b5007` (docs/reports :11-12 و:76-77 · themePreviewData.ts:1467,1475 · marketplaceSampleData.ts:7630-7632 · package.json:46 · OPENCODE_FIXES.md:396) → التقرير مقبول.
**قبل/بعد BUG الـprototype:** حي على red-line (4b34b5007) `?category=constructor` → 2 console errors `TypeError: s is not iterable at resolveCatalogCategoryByToken` (run-2026-12-23/evidence/37310ee1/g2_category_constructor_before.json).

| # | النوع | الملاحظة | الحالة / الإصلاح | الدليل |
|---|---|---|---|---|
| ١ | BLOCKER | `docs/reports/template-audit-2026-12-14.md:11-12` — 251 ثيم · 38 عدّوا 90% · 080–099: 1/36 · 001–037: 13/33 | **مفتوح — owner_wait/جوهر التاسك** | `git show 4b34b5007:docs/reports/template-audit-2026-12-14.md \| sed -n '11,12p'` |
| ٢ | BLOCKER | `template-live-links-2026-12-15.md:76-77` side-by-side ≥95% غير مقاس + حكم Antigravity مش موجود | **owner_wait** | نفس الملف :76-77 |
| ٣ | BUG | `PREVIEW_CATEGORY_GROUPS[token]` على object عادي بترجع دوال prototype (`constructor`/`toString`) → `.includes is not a function` | **اتصلح 23/12:** الخريطة بقت `Object.assign(Object.create(null), …)` في الملفين + hasOwnProperty لـPREVIEW_CATEGORY_ALIASES + `?? [token]` + تست (50/50) | `themePreviewData.ts:1455-1474` · `marketplaceSampleData.ts:7547-7553` · vitest 50/50 |
| ٤ | RISK | `test:storefront-catalog` مش متوصل بـCI (`deploy.yml` مش متعدل — الـPAT بدون workflow scope) | **مفتوح — للمالكة** (السطر جاهز في patch) | `run-2026-12-23/ci_wire_catalog_test.patch` |
| ٥ | NIT | تكرار خريطة المجموعة في ملفين | **مفتوح** — محاولة توحيدها في `previewCategoryGroups.ts` كسرت `Build Frontend` (chunk-eval-order guard: `themesManifestRaw … before initialization`، deploy run 51207678427) فاتراجعت؛ التكرار مقصود دلوقتي | `run-2026-12-23/build_fail_e844518cf.log:1408-1410` |

**اللي فاضل:** BLOCKER ١+٢ (owner_wait) · RISK CI (workflow scope) · إعادة بوابة ٤ على 4b34b5007 (تمت — نفس الجدول فوق).

---

# OPENCODE_FIXES — 37310ee1 جولة ٤ (مراجعة 2026-12-23 03:35→03:39 على `c61a0959d`) — FIX_FIRST

**Verdict: FIX_FIRST — 2 BLOCKER / 0 BUG / 1 RISK / 1 NIT · معايير 2/7** (229ث · opencode/deepseek-v4.1-flash-free · tests NOT_RUN عند المراجع لأن node_modules فاضي).
**تحقق Hermes:** كل `file:line` اتأكد في نفس الكوميت `c61a0959d` (`git show c61a0959d:<file> | sed -n '<line>p'`): `docs/reports/TEMPLATE_STANDARD_90.md:28,60-70,95-106` · `docs/reports/template-audit-2026-12-14.md:11-12,546,548,871` · `docs/reports/template-live-links-2026-12-15.md:76-77` · `catalogCategories.ts:174-179` · `catalogCategories.test.ts:78` · `OPENCODE_FIXES.md:393,413` — التقرير مقبول.

| # | النوع | الملاحظة (في نفس الكوميت) | الحالة / الإصلاح | الدليل |
|---|---|---|---|---|
| ١ | BLOCKER | `docs/reports/template-audit-2026-12-14.md:11-12` — 251 ثيم · 38 عدّوا 90% · 080–099: 1/36 · 001–037: 13/33 | **مفتوح — owner_wait (جوهر التاسك)** | نفس الملف :11-12 + `TEMPLATE_STANDARD_90.md:28` |
| ٢ | BLOCKER | `template-live-links-2026-12-15.md:76-77` — 49 لقطة مرجع مش موجودة ودرجة «المطابقة ≥95%» غير مقاسة · حكم تصميم Antigravity مش موجود لأي قالب | **owner_wait** | نفس الملف :76-77 + `template-audit-2026-12-14.md:548,871` |
| ٣ | RISK | `template-audit-2026-12-14.md:546` — 005–008 مالهاش ملف ثيم على main (من التسليم القديم) | **مفتوح — للمالكة** (مش من شغل الكوميت ده) | نفس السطر :546 |
| ٤ | NIT | `catalogCategories.test.ts:78` — ٣ توكنز من الأربعة بتتطبّع (`toString`→`tostring` · `hasOwnProperty`→`hasownproperty` · `__proto__`→`-proto-`) فمش بتلمس prototype | **مش محتاج تعديل** — الدالة العامة `resolveCatalogCategoryByToken` بتطبّع التوكن قبل البحث، فـ`constructor` هو المفتاح الوحيد اللي ممكن يصطدم بـprototype والتست بيغطيه (بالإضافة لـ`sneakers→womens-shoes`) | `catalogCategories.ts:174-179` |

**ملفات الإصلاح:** مفيش تعديلات كود جديدة في الجولة دي — الكوميت `c61a0959d` نفسه (2 ملفات: `catalogCategories.ts` + تست) هو اللي اتفحص.
**اختبار:** Hermes: `vitest run src/storefront/__tests__/catalogCategories.test.ts src/storefront/preview/__tests__/archetypeCatalogMapping.test.ts` → **56/56 PASS** (2 ملفات · 4.13ث) · node manual عند المراجع: constructor/toString/__proto__/hasOwnProperty → null · sneakers → womens-shoes.
**اللي فاضل:** BLOCKER ١+٢ (owner_wait) · RISK 005–008 · NIT (لا شيء).
