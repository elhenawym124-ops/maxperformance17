# MaxP Education Ops — v1.4.0

تطبيق ديسكتوب مستقل (Electron 33 + React 18 + Vite) لتشغيل اليوم داخل المركز التعليمي، فوق بيانات تطبيق `education-app` في منصة MaxP.

## الشاشات الحالية (v1.4.0)
- **تسجيل الدخول + بوابة التفعيل:** حساب MaxP، والوصول مقصور على الشركات المفعّل لها `education-app`.
- **لوحة اليوم:** حصص اليوم، القاعات الآن، تحصيل اليوم، الأقساط المتأخرة، و**مهام اليوم** (حضور مجموعات غير مسجل، أقساط متأخرة، تجديدات مجموعات، اشتراكات تنتهي خلال 7 أيام) مع إجراء مباشر لكل مهمة.
- **الحصص:** تصفية بالتاريخ/النوع/الحالة، تأكيد وإلغاء الحصص الفردية، وتسجيل حضور المجموعات مع خيار إشعار الغياب واتساب.
- **دخول/خروج الطفل (حصص اليوم):** من داخل شاشة الحضور — تسجيل وقت الدخول، ثم تسجيل الخروج باسم مستلم الطفل، مع المحافظة على الأوقات عند إعادة حفظ الحضور.
- **مدرس بديل:** من أي حصة مجدولة (فردية أو جماعية) — اختيار مدرس بديل لنفس الحصة عند غياب المدرس، مع تسجيل التغيير في سجل التدقيق بالباكند.
- **الاستقبال:** بحث بالاسم/الكود/الهاتف، ملف الطالب واشتراكاته، تحصيل دفعة، و**تسجيل طالب جديد** (يربط تلقائيًا بولي أمر موجود بنفس الرقم أو ينشئه).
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

## غير منفّذ بعد (المراحل القادمة)
- وعد السداد، تقرير إغلاق اليوم المجمّع.
- مهام إضافية: متابعة الديمو، الشكاوى، متابعة الغياب المتكرر بضغطة.
