# Google Sign-In (دخول وتسجيل بجوجل) — 2026-12-09

## نظرة سريعة

- المستخدم الموجود: يدخل بجوجل من صفحة `/auth/login` بنفس جلسته العادية (JWT + refresh cookie).
- البريد غير المسجّل: يتحوّل لشاشة `/auth/google-signup` ويأسس شركة + تجربة بنفس منطق `/auth/register`.
- لو الإعداد ناقص: الزر بيختفي بالكامل، ولا حاجة بتتكسر.

## ليه redirect مش Google Identity Services (GIS)؟

جوجل بترفض الـ popup لو أصل الموقع مش مسجّل في **Authorized JavaScript origins**
على الـ OAuth client (`The given origin is not allowed for the given client ID`)،
ومفيش API عام لتعديل الـ origins — لازم Google Cloud Console.

تدفّق الـ **redirect** محتاج بس **Redirect URI** مسجّل، فبنستخدم نفس الـ URI المسجّل
بتاع تكامل Google Ads: `https://maxp.online/api/v1/google-ads/oauth/callback`،
ومن غير أي تعديل على Google Cloud. لو حبيت ترجع للـ popup مستقبلًا: ضيف الأصل في
Console واستخدم `POST /api/v1/auth/google` (جاهز ومختبر).

## الإعداد

```
GOOGLE_SIGNIN_CLIENT_ID="....apps.googleusercontent.com"
GOOGLE_SIGNIN_CLIENT_SECRET="...."
# اختياري — الافتراضي: https://maxp.online/api/v1/google-ads/oauth/callback
# GOOGLE_SIGNIN_REDIRECT_URI=""
```

- الاختيار بيرجع بالترتيب: `GOOGLE_SIGNIN_*` ثم `GOOGLE_CLIENT_ID` / `GOOGLE_ADS_*`.
- الـ scopes المطلوبة `openid email profile` فقط — غير حساسة، مش محتاجة verification من جوجل.
- الفرونت مش محتاج Environment variable — بياخد الإعداد من `/api/v1/public/platform/google-auth`.

## CSP (إلزامي)

الـ nginx لازم يسمح لإطار/نافذة جوجل:

```
frame-src 'self' https://accounts.google.com https://*.maxp.online ...;
```

اتظبط في `nginx_configs/maxp.online.conf` (وفي `/etc/nginx/sites-available/maxp.online.conf`
على السيرفر). من غيرها Google بتتمنع حتى لو الـ client صحيح.

## Public route allowlist (إلزامي)

globalSecurity بيرفض أي مسار API مش مسجّل في PUBLIC_ROUTES بـ 401 قبل ما يوصل
للراوتر (المتصفح مش بيبعت Authorization في التنقلات). المسارات الأربعة مسجّلة في
pps/backend/middleware/globalSecurity.js ومعاها اختبار
	ests/auth/globalSecurity.googleSignin.test.js — أي مسار جوجل جديد لازم يتضاف هناك.

## المسارات

| Method | Path | الوظيفة |
| --- | --- | --- |
| GET | `/api/v1/public/platform/google-auth` | `{ enabled, mode, clientId, startUrl }` |
| GET | `/api/v1/auth/google/start?next=/path` | يحوّل المستخدم على شاشة جوجل (state موقّع + nonce cookie) |
| GET | `/api/v1/google-ads/oauth/callback` | يلتقط رد جوجل *لو* الـ state بتاعنا، غير كده يكمّل مسار Google Ads |
| POST | `/api/v1/auth/google/register` | `{ signupToken, companyName, phone, timezone?, businessSpecialtySlug? }` |
| POST | `/api/v1/auth/google` | `{ idToken }` — مسار GIS الجاهز لو الـ origins اتظبطت |

## التدفّق

1. الزر في `/auth/login` → `/auth/google/start?next=...`.
2. جوجل → `/api/v1/google-ads/oauth/callback?code=...&state=...`.
3. السيرفر يبدّل الكود بـ tokens، يتحقق من الـ `id_token` (audience = client id، و`email_verified`).
4. مستخدم موجود → refresh cookie httpOnly + تحويل على `/auth/google/callback` (الفرونت بيستبدل الكوكي بتوكن وصول).
5. بريد جديد → `signupToken` (JWT 15 دقيقة) + تحويل على `/auth/google-signup?signup=...`.
6. أي خطأ → `/auth/login?google_error=<code>` والفرونت بيترجمه لرسالة عربية.

## قواعد الأمان

- تحقق كامل من الـ `id_token` عبر `google-auth-library` (توقيع + audience + صلاحية).
- ممنوع أي بريد `email_verified !== true`.
- الـ state موقّع بـ `JWT_SECRET` ومعاه nonce cookie (`SameSite=Lax`) لمنع login CSRF.
- `next` بيتحقق: مسار داخلي يبدأ بـ `/` فقط، وإلا يتلغي (منع open redirect).
- مطابقة الحساب بالبريد مع نفس شروط الدخول العادي (`isActive` + شركة مفعّلة + استثناء أدوار النظام).
- التسجيل بيعيد استخدام `authController.register` بباسورد عشوائي غير معروف لأحد، ثم بيعلّم البريد موثّق.
- كل دخول بيتسجل في `activityLog` بمصدر `google` و`mode: redirect`.

## الملفات

- `apps/backend/services/googleIdentity.js` — التحقق من الـ ID token.
- `apps/backend/services/googleSignin.js` — state/URL/token exchange/signup token.
- `apps/backend/controller/googleAuthController.js` — مسار الـ ID token + `resolveGoogleUser` (مشترك).
- `apps/backend/controller/googleSigninController.js` — start + callback.
- `apps/backend/routes/authRoutes.js`، `apps/backend/routes/googleAdsRoutes.js`، `apps/backend/routes/publicPlatformRoutes.js`.
- `apps/frontend/src/components/auth/GoogleAuthButton.tsx` — الزر.
- `apps/frontend/src/pages/auth/GoogleSignup.tsx`، `GoogleAuthCallback.tsx`.
- الاختبارات: `apps/backend/tests/googleAuth.test.js`.

## حدود معروفة

- تطبيق Capacitor: جوجل بترفض OAuth جوه WebView → الزر مخفي على الموبايل الأصلي.
- لو الـ OAuth consent screen في وضع Testing، الدخول مسموح لمستخدمي اختبار فقط.
