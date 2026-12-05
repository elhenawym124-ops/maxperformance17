# RUNBOOK — Storefront Theme Marketplace (vertical slice)

الهدف: تشغيل القالب الخارجي من الرفع → الفحص → المراجعة → النشر → التفعيل على المتجر، بدون Build للفرونت.

## الحالة الحالية

- الـ Backend JavaScript عدّى `node --check` على كل الملفات.
- الـ Validator شغال: يقبل `tpl-065-qassab-noir` (score 98) ويرفض Injection.
- تم اختبار الحلقة كاملة على الإنتاج بقالب خارجي حقيقي:
  `community-qassab-noir` → نشر `1.0.0` → تفعيل → تشغيل من `theme.json` →
  نشر `1.0.1` → ترقية → رجوع إلى `1.0.0`.
- الـ Storefront بيقرأ الإصدار المثبّت من `designTokens.themeReleaseId`.
- معاينة القالب العام (`/themes/:slug/demo`) بتحوّل لمتجر المعاينة مع
  `previewTheme` و`previewSource=marketplace` و`previewReleaseId` للقوالب الخارجية.

## المتطلبات

- Node 20 (الموصى به في `deploy.yml`).
- Postgres + Redis (زي باقي المنصة).
- `.env` للـ backend (زي `.env.example`).

## خطوات التشغيل على Staging

```bash
# 1) الداتابيز
cd apps/backend
npm install
npm run schema:build        # يدمج prisma/schema/*.prisma في schema.prisma
npm run schema:generate     # يبني Prisma Client

# 2) طبق الجداول الجديدة (أو اسمح لـ prisma db push)
psql "$DATABASE_URL" -f ../docs/theme-marketplace/migration.sql

# 3) سيّد القالب التجريبي كإصدار منشور
node ../scripts/seed-theme-release.js \
  ../apps/frontend/src/storefront/themes/tpl-065-qassab-noir.json \
  --version=1.0.0 --write

# 4) الفرونت
cd ../frontend
npm install
npm run build
```

## فحص الفكرة (إثبات الشغل)

```bash
node scripts/validate-theme-release.js apps/frontend/src/storefront/themes/tpl-065-qassab-noir.json
node scripts/seed-theme-release.js apps/frontend/src/storefront/themes/tpl-065-qassab-noir.json --version=1.0.0
```

## مسار الاختبار اليدوي

1. **مطور:** `/theme-developer` → تقديم قالب → رفع `.json` أو `.zip` يحتوي ملف القالب → فحص → إرسال للمراجعة.
2. **أدمن:** `/super-admin/theme-marketplace` → قبول → نشر.
3. **تاجر:** `/marketplace/themes` → يشوف القالب → تفاصيل → تفعيل.
4. **المتجر:** يقرأ `themeReleaseId` من الإعدادات ويحمّل الإصدار من
   `GET /api/v1/themes/releases/:id/theme.json`.

## Endpoints

| المسار | الوظيفة |
|---|---|
| `POST/GET /api/v1/super-admin/theme-marketplace/releases` | إنشاء/سرد |
| `POST .../:id/publish` | نشر |
| `POST .../:id/approve` / `reject` / `request-changes` | مراجعة |
| `GET/PUT /api/v1/theme-developer/profile` | بيانات المطور (Display name / Slug / Support) |
| `GET /api/v1/theme-developer/releases` + `submit` | بوابة المطور |
| `POST /api/v1/theme-developer/releases/:id/preview-token` | معاينة إصدار غير منشور للمطور |
| `GET/POST /api/v1/super-admin/theme-marketplace/developers` | قائمة/اعتماد/إيقاف المطورين |
| `POST /api/v1/super-admin/theme-marketplace/releases/:id/preview-token` | معاينة إصدار غير منشور للمراجع |
| `GET /themes/:slug/demo` | معاينة عامة للقالب (Demo Store) |
| `GET /api/v1/public/themes/:slug/releases` | إصدارات القالب المنشورة |
| `GET /api/v1/public/themes/:slug/reviews` | مراجعات القالب |
| `POST /api/v1/marketplace/themes/:themeId/reviews` | إضافة/تعديل مراجعة المتجر |
| `POST /api/v1/marketplace/themes/:themeId/apply` | تفعيل/تثبيت إصدار (`releaseId`) |
| `GET /api/v1/public/themes/releases/:id/theme.json` | الـ Runtime (Cache immutable) |

## الحالات (Release Status)

`DRAFT → IN_REVIEW → APPROVED → PUBLISHED` (و `CHANGES_REQUESTED` / `REJECTED` / `YANKED`).

## قواعد الأمان قبل النشر

- `createDraft` يمنع استخدام slug لأي قالب MaxP رسمي.
- `createDraft` يمنع تعديل إصدار حالته `IN_REVIEW` أو `APPROVED` أو `PUBLISHED`.
- ملكية الـ slug محفوظة لأول مطور؛ لا يمكن لمطور آخر إصدار نسخة جديدة منه.
- رفع قالب جديد يتطلب ملف مطور بحالة `ACTIVE` (مالك المنصة يتم تفعيله تلقائيًا عند حفظ الملف).
- معاينة إصدار غير منشور تتم بـ token موقّع صالح 30 دقيقة، والـ runtime يمنع كاش المعاينات.

## Version pinning / Rollback

- كل إصدار منشور له `releaseId` مستقل في `theme_releases`.
- التاجر يختار الإصدار من `/marketplace/themes/:slug` ويضغط «تثبيت الإصدار».
- الـ Backend يحدّث `designTokens.themeReleaseId` + `theme_installations.releaseId`.
- المتجر يحمّل نفس الإصدار من `GET /api/v1/public/themes/releases/:id/theme.json`.
- لو الإصدار الخارجي فشل، الـ Runtime بيرجع للقالب الافتراضي (fallback موجود).
- بعد التبديل، انتظر انتهاء كاش إعدادات المتجر (`s-maxage=180`) أو أعد تحميل الصفحة.

## مؤجل (مراحل تانية)

- دفع وأرباح وPayouts.
- رفع الأصول وصور القالب + CDN.
- بوابة عامة + CLI + GitHub.
- Sandbox للـ Extensions.

## ملاحظات أمان

- القوالب JSON فقط، ممنوع JS/React خارجي في نفس الـ Origin.
- الـ Validator بيمنع `javascript:` / `<script>` / `<iframe>` / External Hosts.
- التفعيل والمراجعة متسجلين في الـ DB.
