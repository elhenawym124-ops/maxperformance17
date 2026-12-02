# إعداد TikTok للنشر الفعلي — دليل التشغيل

**آخر تحديث:** 2026-12-02
**المسار في المنصة:** `/publishing/channels` → كارت TikTok
**الكود:** `apps/backend/controller/tiktokAuthController.js`, `services/tiktok/tiktokOAuthService.js`

---

## 1) قبل ما تبدأ

| المطلوب | ملاحظات |
|---|---|
| حساب TikTok Developer | https://developers.tiktok.com — سجل بنفس حساب TikTok أو Business |
| بريد شركة | يفضل domain رسمي (`@maxp.online`) |
| موقع/تطبيق منشور | رابط عام يعمل |
| Privacy Policy | صفحة عامة مطلوبة في الـAudit |
| Terms of Service | صفحة عامة مطلوبة |
| Demo Video | فيديو يوضح الربط والنشر (مطلوب في Content Posting API audit) |
| دومين HTTPS | `https://maxp.online` — لازم يكون عام |
| `PUBLIC_APP_URL` | مضبوط في `.env` |

---

## 2) إنشاء التطبيق

1. افتح https://developers.tiktok.com/apps/
2. **Create app**.
3. اختار اسم واضح: `MaxP Social` أو `MaxP`.
4. Category: Business / Productivity.
5. Website URL: `https://maxp.online`.
6. Privacy Policy URL وTerms of Service URL.
7. احفظ `Client Key` و`Client Secret`.

> `Client Key` مش سيكرت، لكن `Client Secret` سيكرت — متبعتوش في الشات.

---

## 3) إضافة المنتجات (Products)

من صفحة التطبيق → **Products**:

1. **Login Kit** — للـOAuth.
2. **Content Posting API** — للنشر.
3. (اختياري) **Display API** — لعرض فيديوهات الحساب.

### الصلاحيات (Scopes)

| Scope | ليه |
|---|---|
| `user.info.basic` | قراءة بيانات الحساب |
| `video.publish` | النشر المباشر |
| `video.upload` | الرفع كمسودة/صندوق الوارد |

الكود بيطلب الثلاثة مع بعض في `TIKTOK_PUBLISH_SCOPES`.

---

## 4) Redirect URI

في TikTok Developer Portal → **Login Kit** → Redirect URI:

```
https://maxp.online/api/v1/tiktok/auth/callback
```

لازم يطابق **حرفيًا** القيمة اللي الكود هيستخدمها.

الكود بيجيب القيمة بالترتيب:
1. `TIKTOK_REDIRECT_URI` من `.env` (لو موجود).
2. أو `PUBLIC_APP_URL + /api/v1/tiktok/auth/callback`.

يعني لو `PUBLIC_APP_URL=https://maxp.online` مضبوط، مش محتاج `TIKTOK_REDIRECT_URI` أصلًا.

---

## 5) Domain Verification

Content Posting API بـ`PULL_FROM_URL` بيشترط إن الدومين اللي الفيديو بيتسحب منه يكون موثّق.

1. TikTok Developer Portal → **Domain Verification**.
2. أضف `maxp.online`.
3. نزّل ملف التحقق أو أضف TXT record حسب التعليمات.
4. تأكد إن `https://maxp.online/uploads/...mp4` يفتح بدون تسجيل.

---

## 6) App Audit (أهم خطوة)

قبل الموافقة، TikTok غالبًا هيرفض النشر الفعلي حتى لو الربط نجح.

المطلوب في الـAudit:
- وصف واضح لاستخدام الـAPI.
- فيديو Demo يوضح:
  - تسجيل الدخول وربط الحساب.
  - إنشاء بوست واختيار فيديو.
  - النشر أو رفع مسودة.
- Privacy Policy وTerms.
- تأكيد إن التطبيق يستخدم الصلاحيات دي فقط.

مدة المراجعة عادة **1–3 أسابيع**. استخدم حساب TikTok تجريبي أثناء الانتظار.

---

## 7) إدخال المفاتيح

### الوضع الافتراضي (تطبيق MaxP)

على السيرفر في `.env`:

```env
PUBLIC_APP_URL=https://maxp.online

TIKTOK_CLIENT_KEY=xxxxxxxxxxxxxxxx
TIKTOK_CLIENT_SECRET=xxxxxxxxxxxxxxxx
# اختياري لو PUBLIC_APP_URL مش مضبوط:
# TIKTOK_REDIRECT_URI=https://maxp.online/api/v1/tiktok/auth/callback
```

ثم أعد تشغيل الباك اند.

### وضع "تطبيقي الخاص" (شركة عندها تطبيق)

من `/publishing/channels` → كارت TikTok:
1. اختار **تطبيقي الخاص**.
2. أدخل Client Key/Secret.
3. احفظ.
4. اضغط **ربط للنشر**.

> الفورم يظهر للمدراء فقط (Owner / Company Admin / Super Admin).

---

## 8) الربط والاختبار

1. افتح `/publishing/channels`.
2. كارت TikTok لازم يقول:
   - `تطبيق MaxP مهيأ` (في الوضع الافتراضي)، أو
   - `تطبيقك: Client Key/Secret` (في وضع own).
3. اضغط **ربط للنشر**.
4. وافق على الصلاحيات.
5. بعد الرجوع، لازم تشوف:
   - حساب متصل.
   - `صلاحية video.publish` ✅.
6. اعمل بوست فيديو تجريبي من `/publishing`:
   - فيديو MP4 عام HTTPS.
   - وصف أقل من 2200 حرف.
7. راقب حالة البوست في `/publishing` (PUBLISHED / FAILED مع السبب).

---

## 9) أخطاء شائعة

| الخطأ | السبب | الحل |
|---|---|---|
| `scope_not_authorized` / `video.publish` ناقص | التطبيق لم يُعتمد أو المستخدم لم يوافق | أعد الربط بعد App Audit |
| `redirect_uri` mismatch | Redirect في TikTok مختلف عن الكود | طابق القيمة حرفيًا |
| `url_ownership_unverified` | دومين الفيديو غير موثّق | Domain Verification |
| `video URL not accessible` | `/uploads` محمي أو الدومين غلط | اختبر الرابط في متصفح خارجي |
| `spam_risk_too_many_posts` | حدود النشر | قلل التكرار/استخدم حساب اختبار |
| `access_token_invalid` | التوكن انتهى | أعد الربط (refresh تلقائي عند وجود refresh_token) |

---

## 10) المطلوب منك الآن

1. `PUBLIC_APP_URL` — مثال `https://maxp.online`.
2. TikTok Client Key + Client Secret (من Developer Portal).
3. تأكيد إن Redirect URI متسجل بنفس القيمة.
4. بدء App Audit + Domain Verification.
5. بعد الموافقة: اضغط "ربط للنشر" واعمل بوست تجريبي.

بعد ما تحط القيم، صفحة `/publishing/channels` هتقولك بالظبط إيه الناقص.
