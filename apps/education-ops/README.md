# MaxP Education Ops — v1.10.0

تطبيق ديسكتوب مستقل (Electron 33 + React 18 + Vite) لتشغيل اليوم داخل المركز التعليمي، فوق بيانات تطبيق `education-app` في منصة MaxP.

## الشاشات الحالية (v1.10.0)
- **تسجيل الدخول + بوابة التفعيل:** حساب MaxP، والوصول مقصور على الشركات المفعّل لها `education-app`.
- **لوحة اليوم:** حصص اليوم، القاعات الآن، تحصيل اليوم، الأقساط المتأخرة، و**مهام اليوم** (حضور مجموعات غير مسجل، أقساط متأخرة، تجديدات مجموعات، اشتراكات تنتهي خلال 7 أيام) مع إجراء مباشر لكل مهمة.
- **الحصص:** تصفية بالتاريخ/النوع/الحالة، تأكيد وإلغاء الحصص الفردية، وتسجيل حضور المجموعات مع خيار إشعار الغياب واتساب.
- **دخول/خروج الطفل (حصص اليوم):** من داخل شاشة الحضور — تسجيل وقت الدخول، ثم تسجيل الخروج باسم مستلم الطفل، مع المحافظة على الأوقات عند إعادة حفظ الحضور.
- **مدرس بديل:** من أي حصة مجدولة (فردية أو جماعية) — اختيار مدرس بديل لنفس الحصة عند غياب المدرس، مع تسجيل التغيير في سجل التدقيق بالباكند.
- **وعود السداد:** «وعد» من أي مستحق (اشتراك/مجموعة) بتسجيل المبلغ وتاريخ الوعد وملاحظات؛ تاب «وعود السداد» بيعرض المتأخر/اليوم/القادم مع «تم الالتزام / لم يلتزم / إلغاء»، ومهمة «وعود سداد مستحقة» في لوحة اليوم.
- **تقرير إغلاق اليوم:** زر «تقرير اليوم» بيفتح تقرير قابل للطباعة (CSS خاص بالطباعة): الحصص والحضور، التحصيل وطرق الدفع، المتابعات ووعود السداد، وقائمة مدفوعات اليوم، مع **تصدير PDF مباشر** (بدون نافذة طباعة) و**تصدير Excel (CSV)**.
- **متابعة الديمو داي:** مهمة في لوحة اليوم لما يكون فيه حضور ديمو لسه متحولش لطلاب؛ زر «عرض» بيفتح درج فيه الفعاليات والمهتمين بأرقام هواتفهم، مع زر **«تحويل لطالب»** لاختيار باقة (اختياري) والمبلغ المدفوع وإنشاء الطالب/الاشتراك مباشرة.
- **شكاوى وملاحظات:** تاب في المتابعات لإضافة/عرض/حل شكاوى وملاحظات الأوبريشن (شكوى/ملاحظة/صيانة/أخرى، بأهمية عالية/متوسطة/منخفضة)، ومهمة «شكاوى وملاحظات مفتوحة» في لوحة اليوم. **ربط الطالب:** اختيار طالب من نافذة الملاحظة أو إضافة ملاحظة من ملف الطالب فتظهر تلقائيًا في ملفه.
- **وردية الكاشير:** في صفحة التحصيل — فتح وردية برصيد افتتاحي، عرض الكاشير والمحصّل والمتوقع لحظيًا، وإغلاق بجرد الرصيد وحساب الفرق.
- **تذكير واتساب:** زر «تذكير» لكل مستحق على الاشتراكات (تذكير كشف الحساب) وفي تجديدات المجموعات (تذكير التجديد)، مع رسالة توضح المرسل/المتخطى/الفاشل.
- **الغياب المتكرر:** مهمة «غياب متكرر يحتاج متابعة» في لوحة اليوم تفتح درج ببيانات الطالب والمجموعة وعدد الغياب المتتالي وهاتف ولي الأمر.
- **الاستقبال:** بحث بالاسم/الكود/الهاتف، ملف الطالب واشتراكاته والملاحظات المرتبطة بيه، تحصيل دفعة، و**تسجيل طالب جديد** (يربط تلقائيًا بولي أمر موجود بنفس الرقم أو ينشئه).
- **التحصيل:** ملخص اليوم/الشهر/المستحق/المتأخر + دفتر المدفوعات والبحث.
- **المتابعات:** مستحقات الاشتراكات وتجديدات المجموعات، MRR والاشتراكات النشطة والمنتهية قريبًا، وتحصيل المستحقات.

## الأمان
- `contextIsolation` + `sandbox` و`nodeIntegration: false`.
- كل الاتصالات الشبكية من الـmain process عبر بروكسي يسمح فقط بمسارات `/api/v1/education/*` المستخدمة؛ أي مسار آخر يُرفض.
- التوكن مخزّن مشفّرًا عبر `safeStorage` (DPAPI على ويندوز).
- CSP صارم في نسخة الإنتاج (`connect-src 'none'`).

## التطوير والبناء
```bash
npm install
npm run dev:renderer   # واجهة على http://localhost:5188 مع mock للتطوير فقط
npm run build          # build:main + build:renderer
npm start              # تشغيل من dist
npm test               # اختبار allowlist
npm run pack           # مجلد win-unpacked
npm run build:installer
```

اختبارات الواجهة (تحتاج `npm run dev:renderer` شغال):
```bash
node scripts/ui-smoke.cjs        # المتصفح + dev mock
node scripts/electron-smoke.cjs  # تطبيق Electron المبني عبر CDP + لوجين حقيقي
```

`electron-smoke.cjs` يحتاج `OPS_TEST_EMAIL` و`OPS_TEST_PASSWORD` لحساب شركة تجريبية، وتشغيل التطبيق بـ`--remote-debugging-port=9237`.
ملاحظة: على الأجهزة التي يكون فيها `ELECTRON_RUN_AS_NODE=1` لازم إزالته قبل تشغيل التطبيق.

## التحديث التلقائي
- `electron-updater` يقرأ من `https://maxp.online/download/education-ops/`.
- أي تغيير في التطبيق لازم يرفع `version` في `package.json` ثم tag بصيغة `education-ops-v<version>`؛ الـworkflow `.github/workflows/release-education-ops.yml` يبني المثبّت ويرفعه مع `latest.yml`.

## Backend المطلوب لتسجيل الدخول/الخروج (v1.3.0)
- أعمدة جديدة nullable في `education_group_attendance`: `checkInAt`, `checkOutAt`, `pickedUpBy` (في Prisma schema + `ensureTablesExist` يضيفها تلقائيًا بـ`ADD COLUMN IF NOT EXISTS`).
- مسارات جديدة تحت `/api/v1/education/groups`:
  - `GET /sessions/:sessionId/attendance`
  - `POST /sessions/:sessionId/attendance/check-in` بجسم `{ studentId }`
  - `POST /sessions/:sessionId/attendance/check-out` بجسم `{ studentId, pickedUpBy }`
- لازم نشر الباكند (وإعادة توليد Prisma Client) قبل استخدام الميزة على الإنتاج.

## Backend المطلوب للمدرس البديل (v1.4.0)
- `POST /api/v1/education/sessions/:id/reassign-teacher` بجسم `{ teacherId, sessionType: 'PRIVATE' | 'GROUP' }` (صلاحية `education.sessions.manage`).
- بيسمح بالحصة المجدولة الفردية، والحصة الجماعية غير المكتملة؛ والتحقق من أن المدرس البديل نشط وبنفس الشركة.
- ملاحظة محاسبية: بديل المجموعة يتغيّر على مستوى الحصة فقط؛ تسوية أرباح المجموعة الحالية مبنية على مدرس المجموعة الأساسي.

## Backend المطلوب لوعود السداد (v1.5.0)
- جدول `education_payment_promises` (موديل Prisma `EducationPaymentPromise` + إنشاء تلقائي `CREATE TABLE IF NOT EXISTS` عند أول استخدام).
- مسارات تحت `/api/v1/education/finance/promises`:
  - `GET /promises?status=OPEN|KEPT|BROKEN|CANCELLED|ALL` (بيرجع `isOverdue` لكل وعد مفتوح).
  - `POST /promises` بجسم `{ enrollmentId | groupMemberId, amount, promisedDate, notes? }`.
  - `PATCH /promises/:id` بجسم `{ status }` (بيحدّث `resolvedAt`).
- الصلاحيات: عرض `education.financials.view`، وإنشاء/تحديث `education.financials.collect` أو `education.financials.manage`.

## Backend المطلوب للشكاوى والملاحظات (v1.7.0)
- جدول `education_ops_issues` (موديل Prisma `EducationOpsIssue` + إنشاء تلقائي `CREATE TABLE IF NOT EXISTS`).
- مسارات (تحت راوتر المجموعات المثبّت أصلًا):
  - `GET /api/v1/education/groups/ops-issues?status=OPEN|RESOLVED|ALL`
  - `POST /api/v1/education/groups/ops-issues` بجسم `{ title, category, severity, studentName?, phone?, description? }`
  - `PATCH /api/v1/education/groups/ops-issues/:id` بجسم `{ status, resolutionNote? }`
- متابعة الديمو بتستخدم `GET /api/v1/education/demo-day` و`GET /api/v1/education/demo-day/:id` الموجودة أصلًا.

## v1.8.0 بدون تعديلات backend جديدة
- وردية الكاشير: `GET /api/v1/education/finance/shifts/current`، `POST /finance/shifts/open`، `POST /finance/shifts/:id/close`.
- تذكير الاشتراكات: `POST /api/v1/education/finance/statement-due/notify` بجسم `{ studentId }`.
- تذكير المجموعات: `POST /api/v1/education/groups/:id/remind-due`.
- الغياب المتكرر: `GET /api/v1/education/finance/absence-alerts`.

## v1.9.0 (بدون تعديلات backend جديدة)
- تحويل مهتم الديمو: `GET /api/v1/education/packages` (قراءة فقط) و`POST /api/v1/education/demo-day/attendees/:id/convert` — البروكسي يسمح بـGET لكل مسارات demo-day، وPOST لمسار convert فقط.
- تصدير تقرير اليوم CSV: حفظ محلي عبر IPC في Electron (`file:save-csv`) بعد اختيار مكان الحفظ من النظام.

## v1.9.1 (تصحيح نشر)
- تصحيح مسار نشر المثبت وملف التحديث على السيرفر إلى `/var/www/maxp-downloads/education-ops` (المسار اللي يخدمه nginx فعلًا على `https://maxp.online/download/`).

## v1.10.0
- **تصدير التقرير PDF مباشرة:** زر «تصدير PDF» يحوّل التقرير عبر `webContents.printToPDF` ويحفظه من نافذة حفظ النظام (IPC `file:save-pdf`) بدون نافذة الطباعة؛ تنسيق A4 وCSS الطباعة، والتقرير يُعرض عبر Portal خارج هيكل التطبيق لضمان طباعة نظيفة.
- **ربط الملاحظات بملف الطالب:** بحث واختيار طالب (بالاسم/الكود/الهاتف) من نافذة الملاحظة، أو «ملاحظة جديدة» من ملف الطالب. الباكند يتحقق أن الطالب ضمن نفس الشركة ويملأ الاسم/الهاتف منه، والملاحظات المرتبطة تظهر في ملف الطالب.
- **رسالة بوابة التفعيل:** بتفرّق بين عدم الاشتراك وانتهاء التفعيل/الفترة التجريبية بدل رسالة «غير مشتركة» الثابتة.
- **Backend المطلوب:** عمود `studentId` وفهرس `(companyId, studentId)` في `education_ops_issues` (Prisma + `ensureIssueTable` يضيفهم تلقائيًا). `GET /api/v1/education/groups/ops-issues?studentId=...` للفلترة، و`POST ...` يقبل `studentId`.
