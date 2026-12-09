# Google Sign-In (دخول وتسجيل بجوجل) — 2026-12-09

## نظرة سريعة

- المستخدم الموجود: يدخل بجوجل من صفحة `/auth/login` بنفس جلسته العادية (JWT + refresh cookie).
- البريد غير المسجّل: يتحوّل لشاشة `/auth/google-signup` ويأسس شركة + تجربة بنفس منطق `/auth/register`.
- لو `GOOGLE_CLIENT_ID` فاضي: الزر بيختفي بالكامل، ولا حاجة بتتكسر.

## الإعداد

1. Google Cloud Console → OAuth consent screen (External) → scopes: `openid`, `email`, `profile`.
2. Credentials → OAuth client ID → Web application.
3. Authorized JavaScript origins: `https://maxp.online`، `https://www.maxp.online` (لو مستخدم)، وأصل الديف (`http://localhost:3001`).
4. حط الـ Client ID في `apps/backend/.env`:
   ```
   GOOGLE_CLIENT_ID="....apps.googleusercontent.com"
   ```
   وأعد تشغيل الباك إند. مفيش redirect URI مطلوب (Google Identity Services popup + ID token، مفيش code flow).
5. الفرونت مش محتاج Environment variable — بياخد الـ Client ID من `/api/v1/public/platform/google-auth`.

## المسارات

| Method | Path | Body | النتيجة |
| --- | --- | --- | --- |
| GET | `/api/v1/public/platform/google-auth` | — | `{ enabled, clientId }` |
| POST | `/api/v1/auth/google` | `{ idToken }` | `mode: "login"` + توكن، أو `mode: "signup_required"` + `profile` |
| POST | `/api/v1/auth/google/register` | `{ idToken, companyName, phone, timezone?, businessSpecialtySlug? }` | نفس رد `/auth/register` |

## قواعد الأمان

- التحقق عبر `google-auth-library` بـ `audience = GOOGLE_CLIENT_ID` (توقيع + مُصدر + صلاحية).
- ممنوع أي بريد `email_verified !== true` من جوجل.
- مطابقة الحساب بالبريد فقط، مع نفس شروط الدخول العادي: `isActive`، وشركة مفعّلة، واستثناء أدوار النظام.
- `/auth/google/register` بيعيد استخدام `authController.register` (شركة + تجربة + أبلكيشنز + إشعارات) بباسورد عشوائي غير معروف لأحد، ثم بيعلّم البريد كموثّق.
- المسارين تحت `authRateLimiter` (10 محاولات/دقيقة لكل IP) وكل دخول بيتسجل في `activityLog` بمصدر `google`.

## الملفات

- `apps/backend/services/googleIdentity.js`
- `apps/backend/controller/googleAuthController.js`
- `apps/backend/routes/authRoutes.js`، `apps/backend/routes/publicPlatformRoutes.js`
- `apps/frontend/src/components/auth/GoogleAuthButton.tsx`
- `apps/frontend/src/pages/auth/GoogleSignup.tsx`
- `apps/frontend/src/hooks/useAuthSimple.tsx` (`loginWithGoogle` / `registerWithGoogle`)
- الاختبارات: `apps/backend/tests/googleAuth.test.js`

## حدود معروفة

- تطبيق Capacitor: جوجل بترفض OAuth جوه WebView → الزر مخفي على الموبايل الأصلي لحد ما نستخدم المتصفح النظامي.
- `/auth/google` بيرجّع `signup_required` للبريد غير المسجّل (كشف بسيط لوجود الحساب، متاح بس لمين بيملك البريد).
