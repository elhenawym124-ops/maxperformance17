# صندوق رسايل فيسبوك — الرسايل وقفت عند امبارح (Root cause 2026-12-03)

## العرض
الرسايل الجديدة مش بتظهر في صندوق الوارد؛ آخر رسالة معروضة بتاريخ 2026-12-02
15:42Z (17:42 القاهرة). الـ API بيرجع نفس الشيء، يعني المشكلة مش في المتصفح.

## السبب الجذري
اتصال فيسبوك للشركة بقى **مش قادر يوصّل رسايل**:

- `pageAccessToken` لكل صفحة/metadata بقى مرفوض من Meta.
- الشركة عندها توكن مستخدم صالح، لكنه ناقص صلاحيات المراسلة:
  `pages_messaging` و `pages_manage_metadata` (وغيرها) حالتها `declined`.
- نتيجة لذلك:
  - ميتا وقفت تسليم webhook للصفحات (الـ subscription بقى مش فعّال).
  - أي محاولة `subscribed_apps` أو `/conversations` بترجع
    `(#200) Requires pages_manage_metadata permission` أو
    `Any of the pages_read_engagement, pages_manage_metadata, ... pages_messaging permission(s) must be granted`.

الرسايل نفسها **لسه بتوصل للصفحات التانية على نفس السيرفر** (Swan / دكانزا
test استلموا مئات الرسايل في آخر 72 ساعة)، والـ webhook dedupe بيسجل وصول
رسائل كل ساعة — يعني المشكلة في اتصال الصفحة مش في السيرفر.

## الدليل (production, 2026-12-03)
- `GET /api/v1/facebook/oauth/inbox-health?fresh=1` →
  `needsReconnect: true`، ثلاث صفحات (`Beta 50`, `Star MooD`, `Stor For Fun`)
  كلها `reason: "permission"`، و `lastInboundAt = 2026-12-02T15:42:26Z`.
- `GET /api/v1/facebook/oauth/status?companyId=...&validateTokens=true` →
  `unhealthyPagesCount = 370 / 370`.
- `GET /me/permissions` بتوكن الشركة → `pages_messaging: declined`,
  `pages_manage_metadata: declined`.
- `POST /api/v1/conversations/:id/sync-messages` →
  `Any of the pages_read_engagement, pages_manage_metadata, ... pages_messaging permission(s) must be granted`.

## الإصلاح
1. **إعادة ربط فيسبوك من `/settings/facebook-oauth`** واختيار كل الصلاحيات
   (خصوصًا: `pages_messaging`, `pages_manage_metadata`, `pages_read_engagement`,
   `pages_show_list`). ده بيعيد توليد page tokens وبيعيد اشتراك الصفحات في
   الـ webhooks.
2. الرسايل اللي فاتت مش بترجع تلقائي؛ بعد إعادة الربط استخدم
   `POST /api/v1/conversations/:id/sync-messages` لكل محادثة ناقصة، أو سكربت
   backfill بيقرأ `/pageId/conversations` لكل صفحة.

## الوقاية (الكود في نفس الـ commit)
- `GET /api/v1/facebook/oauth/inbox-health` — فحص خفيف (كاش 5 دقايق) لتوكنهن
  الصفحات اللي عليها المحادثات الأخيرة + آخر رسالة داخلة.
- بانر في صفحة `/facebook-inbox` بيظهر أول ما `needsReconnect = true`،
  فيه سبب + آخر رسالة مستلمة + زرار "إعادة ربط فيسبوك".
  الهدف: مفيش صندوق وارد يفضل يعرض رسايل امبارح من غير ما حد يعرف.
