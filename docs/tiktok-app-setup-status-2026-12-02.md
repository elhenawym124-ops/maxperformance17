# TikTok App — حالة الإعداد الفعلية

**التاريخ:** 2026-12-02
**الحساب:** elhenawym124@gmail.com
**App name:** MaxP Social
**App ID:** `7714649061856413716`
**Organization:** MaxP — `7714642942027236372`
**Client Key:** `awrxfw97v6fx3045`
**حالة التطبيق:** Draft — ناقص Demo Video قبل Submit for review

---

## ما تم إنجازه

| البند | الحالة |
|---|---|
| إنشاء حساب TikTok for Developers | ✅ |
| إنشاء Organization باسم MaxP | ✅ (اتعملت مرتين بالغلط — واحدة فاضية) |
| إنشاء تطبيق MaxP Social (Other) | ✅ |
| Login Kit | ✅ |
| Content Posting API | ✅ |
| Direct Post | ✅ مفعّل |
| Scopes | ✅ `user.info.basic`, `video.publish`, `video.upload` |
| Redirect URI | ✅ `https://maxp.online/api/v1/tiktok/auth/callback` |
| App Icon | ✅ مرفوع (`icons/logo.png` 1024×1024) |
| Terms URL | ✅ `https://maxp.online/terms` — متحقق |
| Privacy URL | ✅ `https://maxp.online/privacy` — متحقق |
| Web/Desktop URL | ✅ `https://maxp.online/` — متحقق |
| URL prefix verification | ✅ ملف التحقق مرفوع على السيرفر |
| App review explanation | ✅ مكتوب ومحفوظ |
| Demo Video | ❌ مطلوب |
| Submit for review | ❌ بعد الفيديو |

---

## ملف التحقق على السيرفر

- **الملف:** `tiktok7aDr7dtfriJur6HE2l8IhDhDbousYPDo.txt`
- **المسار:** `/var/www/frontend2/dist/`
- **الرابط:** `https://maxp.online/tiktok7aDr7dtfriJur6HE2l8IhDhDbousYPDo.txt`
- **الحالة:** 200 OK ومُتحقق منه في TikTok.

---

## المطلوب قبل الإرسال

1. **Demo Video** (MP4/MOV، ≤50MB، حتى 5 ملفات) يوضح:
   - تسجيل الدخول بـTikTok.
   - ربط الحساب.
   - إنشاء بوست فيديو.
   - النشر المباشر أو رفع Draft.
   - حالة النشر.
2. مراجعة البيانات ثم **Submit for review**.

---

## المطلوب لتشغيل النشر من MaxP

**DB-first (القرار المعماري):**

1. صفحة `/super-admin/social-platform-apps` → كارت TikTok.
2. أدخل:
   - `Client Key`: `awrxfw97v6fx3045`
   - `Client Secret`: من Credentials → Show Client secret A
   - `Redirect URI`: `https://maxp.online/api/v1/tiktok/auth/callback`
   - `Scopes`: `user.info.basic,video.publish,video.upload`
3. احفظ. السيكرت يُخزَّن مشفّرًا.
4. انشر كود MaxP اللي فيه `/api/v1/tiktok/auth/publish-url` و`/settings` و`video.publish`.
5. `/publishing/channels` → كارت TikTok → **ربط للنشر**.
6. اختبار نشر فيديو.

> `.env` لا يحتاج `TIKTOK_CLIENT_*` بعد إضافة التطبيق في الداتا بيز. يبقى `PUBLIC_APP_URL` فقط.

---

## ملاحظات أمان

- الباسورد اتشارك في الشات — **غيّره فورًا** وفعّل 2FA.
- Client Secret لا يُخزّن في هذا الملف ولا في الشات.
- يوجد Organization ثانية فاضية باسم MaxP (ID: 7714648272710878228) — يمكن حذفها لاحقًا إن أمكن.
