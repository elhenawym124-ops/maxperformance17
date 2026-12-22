# تحديثات النظام على واتساب (إيه الجديد + مين عمله)

تقرير يومي بيتبعت على واتساب فيه كوميتات آخر 24 ساعة: عنوان كل تحديث + اللي عمله + الهاش.

لو التقرير أطول من حد ميتا (4096 حرف) بيتقسم لرسائل مرقمة `(1/2)`، `(2/2)` ... وكل جزء بيتسلم لوحده. التقرير بيتسجل ناجح بس لو كل الأجزاء اتبعتت.

## الأرقام

- الافتراضي: `201555256213`.
- تغيير/إضافة أرقام: `DEV_UPDATES_WHATSAPP_PHONES` في `apps/backend/.env` (CSV بصيغة دولية بدون `+`).
- أرقام إدارة المنصة الحالية (`WHATSAPP_ADMIN_PHONE` / `INCIDENT_ALERT_WHATSAPP_PHONE`) بتتضاف تلقائيًا — فالرقم القديم يفضل يستقبل.

## الجدول

| المتغير | الافتراضي | الوظيفة |
|---|---|---|
| `DEV_UPDATES_DIGEST_SCHEDULE` | `0 21 * * *` | معادلة الكرون (Africa/Cairo) |
| `DEV_UPDATES_DIGEST_HOURS` | `24` | نافذة التجميع بالساعات |
| `DEV_UPDATES_DIGEST_CRON` | — | `false` يوقف الكرون |

## التشغيل اليدوي

```bash
cd apps/backend
node scripts/send-dev-updates-digest.js --dry-run          # يطبع الرسالة بس
node scripts/send-dev-updates-digest.js                    # إرسال فعلي لآخر 24 ساعة
node scripts/send-dev-updates-digest.js --hours=72 --force # نافذة أوسع / إرسال حتى لو فاضي
node scripts/send-dev-updates-digest.js --phones=2010...,2011...
```

## من فين بيقرأ التحديثات

1. `git log` داخل الشيكآوت (محلي / أي سيرفر فيه `.git`).
2. وإلا اللقطة `apps/backend/data/recent-commits.txt` لو موجودة.
3. وإلا GitHub API للريبو (`elhenawym124-ops/maxperformance17`) — ده مسار الإنتاج لأن النشر tarball بدون `.git`.
   التوكن اختياري لرفع الـ rate limit: `DEV_UPDATES_GITHUB_TOKEN`.

## الإرسال

جلسة Baileys النشطة، وإلا أول جلسة `CONNECTED` في `whatsapp_sessions` (نفس مسار `systemIncidentAlertService`). من غير جلسة متصلة الرسالة بتفشل وبتتسجل في اللوج — مفيش إرسال وهمي.
