# TikTok App — حالة الإعداد الفعلية

**آخر تحديث:** 2026-12-27
**التاريخ الأصلي:** 2026-12-02
**الحساب:** elhenawym124@gmail.com
**App name:** MaxP Social
**App ID:** `7714649061856413716`
**Organization:** MaxP — `7714642942027236372`
**Client Key:** `awrxfw97v6fx3045`
**حالة التطبيق:** ✅ **Live in production** — تمت الموافقة بتاريخ **2026-12-25 7:18 AM** (TikTok Admin)
**الـScopes المعتمدة:** `user.info.basic`, `video.publish`, `video.upload`
**Products:** Login Kit + Content Posting API (Direct Post + Upload)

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
| Demo Video | ✅ `demo-final.mp4` (38.5s — ربط + نشر + حالة) |
| Submit for review | ✅ تم التقديم (2026-12-03) |
| App Review | ✅ **Live in production** (2026-12-25 7:18 AM) |

---

## ملف التحقق على السيرفر

- **الملف:** `tiktok7aDr7dtfriJur6HE2l8IhDhDbousYPDo.txt`
- **المسار:** `/var/www/frontend2/dist/`
- **الرابط:** `https://maxp.online/tiktok7aDr7dtfriJur6HE2l8IhDhDbousYPDo.txt`
- **الحالة:** 200 OK ومُتحقق منه في TikTok.

---

## بعد الاعتماد — قواعد التشغيل

1. **الوضع الافتراضي:** الشركات تستخدم صف `social_platform_apps` (TikTok — MaxP Social) بوضع `platform`، مش مفاتيح Sandbox. الشركات اللي لسه على `appMode = own` بمفاتيح Sandbox لازم تتحول إلى `platform` وتعيد ربط الحساب.
2. **الخصوصية لكل بوست:** مفيش قيمة عامة افتراضية على السيرفر.
   - شاشة `/publishing` بتجيب خيارات الخصوصية من `creator_info` (`privacy_level_options`) للحساب المرتبط.
   - المستخدم لازم يختار الخصوصية بنفسه قبل النشر/الجدولة/المسودة، ومفيش اختيار "عام" متحدد مسبقًا.
   - القيمة تتخزن في `SocialPostTarget.privacyLevel` وتوصل للـadapter.
   - السيرفر يرفض أي قيمة مش ضمن خيارات الحساب من TikTok.
   - المنشورات القديمة/المجدولة اللي بدون قيمة تفضل على السلوك القديم (`TIKTOK_PRIVACY_LEVEL` أو `SELF_ONLY`).
3. **Sandbox:** لم يعد مستخدمًا للنشر الفعلي؛ موجود فقط لمرجع إعداد سابق.
4. **قدرات تحتاج موافقة/Scope إضافي:**
   - Display API (`video.list`) — مش ضمن الـScopes المعتمدة حاليًا.
   - Business Messaging (DM)، TikTok Shop، TikTok Ads، Events API — تكاملات منفصلة بمتطلبات اعتماد خاصة بها.

---

## المطلوب لتشغيل النشر من MaxP

**DB-first (القرار المعماري):**

1. صفحة `/super-admin/social-platform-apps` → كارت TikTok.
2. تأكد من:
   - `Client Key`: `awrxfw97v6fx3045`
   - `Client Secret`: من Credentials → Show Client secret A
   - `Redirect URI`: `https://maxp.online/api/v1/tiktok/auth/callback`
   - `Scopes`: `user.info.basic,video.publish,video.upload`
3. احفظ. السيكرت يُخزَّن مشفّرًا.
4. تأكد أن كود MaxP المنشور فيه `/api/v1/tiktok/auth/publish-url` و`/settings` و`/publish/creator-info` و`video.publish`.
5. `/publishing/channels` → كارت TikTok → **ربط للنشر** (وضع `platform`).
6. `/publishing` → اختر حساب TikTok واختر الخصوصية من الخيارات اللي رجعت من الحساب → انشر فيديو تجريبي.

> `.env` لا يحتاج `TIKTOK_CLIENT_*` بعد إضافة التطبيق في الداتا بيز. يبقى `PUBLIC_APP_URL` فقط. لا حاجة لضبط `TIKTOK_PRIVACY_LEVEL=PUBLIC_TO_EVERYONE`.

---

## ملاحظات أمان

- الباسورد اتشارك في الشات — **غيّره فورًا** وفعّل 2FA.
- Client Secret لا يُخزّن في هذا الملف ولا في الشات.
- يوجد Organization ثانية فاضية باسم MaxP (ID: 7714648272710878228) — يمكن حذفها لاحقًا إن أمكن.
