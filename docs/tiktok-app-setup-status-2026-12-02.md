# TikTok App — حالة الإعداد الفعلية

**آخر تحديث:** 2026-12-27
**التاريخ الأصلي:** 2026-12-02
**App name:** MaxP Social
**حالة التطبيق:** ✅ **Live in production** — تمت الموافقة في App Review بتاريخ **2026-12-25 7:18 AM**
**Content Posting Audit:** ❌ **لسه مطلوب** — من غيره النشر المباشر متاح فقط للحسابات الخاصة (`SELF_ONLY`) ولحد **5 مستخدمين في 24 ساعة**
**الـScopes المعتمدة:** `user.info.basic`, `video.publish`, `video.upload`
**Products:** Login Kit + Content Posting API (Direct Post + Upload)

---

## ما تم إنجازه

| البند | الحالة |
|---|---|
| إنشاء حساب TikTok for Developers | ✅ |
| إنشاء Organization | ✅ |
| إنشاء تطبيق MaxP Social | ✅ |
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
| Content Posting Audit | ❌ **لسه مطلوب** — النشر حاليًا من الحسابات الخاصة فقط ولحد 5 مستخدمين في 24 ساعة |

---

## ملف التحقق على السيرفر

- **المسار:** `/var/www/frontend2/dist/`
- **الرابط:** `https://maxp.online/` (ملف تحقق الدومين)
- **الحالة:** 200 OK ومُتحقق منه في TikTok.

---

## بعد اعتماد App Review — قواعد التشغيل

1. **الوضع الافتراضي:** الشركات تستخدم صف `social_platform_apps` (TikTok — MaxP Social) بوضع `platform`، مش مفاتيح Sandbox. الشركات اللي لسه على `appMode = own` لازم تتحول إلى `platform` وتعيد ربط الحساب.
2. **الخصوصية لكل بوست:** مفيش قيمة عامة افتراضية على السيرفر.
   - شاشة `/publishing` بتجيب خيارات الخصوصية من `creator_info` (`privacy_level_options`) للحساب المرتبط.
   - المستخدم لازم يختار الخصوصية بنفسه قبل النشر/الجدولة/المسودة، ومفيش اختيار "عام" متحدد مسبقًا.
   - القيمة تتخزن في `SocialPostTarget.privacyLevel` وتوصل للـadapter.
   - السيرفر يرفض أي قيمة مش ضمن خيارات الحساب من TikTok.
3. **خيارات الـpost_info لكل بوست:** شاشة النشر بتبعت `publishOptions` (تعليقات/Duet/Stitch/محتوى إعلاني) للسيرفر، والسيرفر يتحقق منها مقابل `creator_info`.
   - البوستات القديمة اللي بدون `publishOptions` تتبعت بنفس شكل الطلب القديم بدون الحقول الجديدة.
4. **محتاج موافقة إضافية منفصلة (Content Posting Audit):**
   - لحد ما يتم الاعتماد، TikTok بيرفض النشر المباشر على الحسابات العامة بكود `unaudited_client_can_only_post_to_private_accounts`، والمسموح حسابات خاصة فقط وبحد أقصى 5 مستخدمين نشطين كل 24 ساعة.
   - بعد الاعتماد: النشر المباشر للحسابات العامة هيشتغل.
5. **قدرات تحتاج موافقة/Scope إضافي:**
   - Display API (`video.list`) — مش ضمن الـScopes المعتمدة حاليًا.
   - Business Messaging (DM)، TikTok Shop، TikTok Ads، Events API — تكاملات منفصلة بمتطلبات اعتماد خاصة بها.

---

## المطلوب لتشغيل النشر من MaxP

**DB-first (القرار المعماري):**

1. صفحة `/super-admin/social-platform-apps` → كارت TikTok.
2. تأكد من إدخال **Client Key** و**Client Secret** من TikTok Developer Portal (Credentials)، مع:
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
- يوجد Organization ثانية فاضية — يمكن حذفها لاحقًا إن أمكن.
