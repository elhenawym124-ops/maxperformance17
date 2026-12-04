# استقبال Leads تيك توك (Instant Form) في MaxP

نقطة نهاية عامة (External Marketing API) تستقبل أي ليد من تيك توك أو أي مصدر إعلاني مدفوع،
وتُنشئ `Customer` بـ `leadStage = NEW_LEAD` مع نسبة المصدر تلقائيًا.

---

## 1) نقطة النهاية

```
POST https://maxp.online/api/v1/external/marketing/leads
X-API-Key: ext_xxxxxxxx_yyyyyyyy
Content-Type: application/json
```

| الحقل | إلزامي | النوع | الوصف |
|---|---|---|---|
| `phone` | شرط | string | مطلوب إذا لم يوجد `email`. يُطبَّع إلى E.164 (`+201012345678`) |
| `email` | شرط | string | مطلوب إذا لم يوجد `phone` |
| `name` | لا | string | الاسم الكامل — يُقسَّم إلى `firstName` + `lastName` |
| `message` | لا | string | نص الرسالة/الإجابة → يُخزَّن في `Customer.notes` |
| `source` | لا | string | الافتراضي `tiktok_instant_form`. يُخزَّن كما هو في `metadata.source` |
| `campaignId` | لا | string | يُخزَّن في `metadata.campaignId` |
| `adId` | لا | string | يُخزَّن في `metadata.adId` |
| `raw` | لا | object | الحمولة الأصلية (حتى 4000 حرف) → `metadata.raw` |
| `companyId` | لا | string | لمفاتيح المنصة فقط (`platform:read` أو `*`). مفاتيح المستأجر تُقيَّد بشركتها |

### مثال curl

```bash
curl -X POST "https://maxp.online/api/v1/external/marketing/leads" \
  -H "X-API-Key: ext_your_key" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "سارة أحمد",
    "phone": "01012345678",
    "email": "sara@example.com",
    "message": "مهتمة بعرض الساعة",
    "source": "tiktok_instant_form",
    "campaignId": "1799999999999",
    "adId": "1798888888888",
    "raw": { "form_id": "tt_form_1" }
  }'
```

### الاستجابات

**201 — أُنشئ ليد جديد**

```json
{
  "success": true,
  "customerId": "clx...",
  "deduped": false,
  "idempotent": false,
  "leadStage": "NEW_LEAD",
  "leadSource": "TIKTOK",
  "source": "tiktok_instant_form",
  "createdAt": "2026-12-04T18:00:00.000Z"
}
```

**200 — مكرر (لم يُنشأ صف جديد)**

```json
{
  "success": true,
  "customerId": "clx...",
  "deduped": true,
  "idempotent": true,
  "source": "tiktok_instant_form"
}
```

- `idempotent: true` = نفس الرقم وصل خلال 10 دقائق من إنشاء العميل.
- `idempotent: false` = عميل قديم، لكن البيانات الناقصة فقط (اسم/إيميل/ملاحظات) تم ملؤها،
  ولم يُكتب فوق أي بيانات حقيقية.

**أخطاء**

| الكود | المعنى |
|---|---|
| `400 CONTACT_REQUIRED` | لا `phone` ولا `email` |
| `400 COMPANY_REQUIRED` | مفتاح منصة بدون `companyId` |
| `403` | المفتاح لا يملك `leads:write` (أو IP غير مسموح) |
| `429` | تجاوز 60 طلب/دقيقة لكل مفتاح |
| `500 LEAD_INTAKE_FAILED` | خطأ داخلي — التفاصيل في اللوج فقط، لا تُعاد للعميل |

---

## 2) نسبة المصدر (Lead source)

لا يوجد عمود جديد: `Customer.leadSource` موجود أصلًا كـ enum (`LeadSource` في
`apps/backend/prisma/schema/enums.prisma`) مع `@@index([companyId, leadStage])` و
`@@index([companyId, status])`، فتم إعادة استخدامه بدل تكرار عمود.

- `LEAD_SOURCE` يحمل التصنيف القابل للفلترة: `TIKTOK` / `FACEBOOK` / `INSTAGRAM` /
  `WHATSAPP` / `WEBSITE` / `REFERRAL` / `WALK_IN` / `CALL` / `OTHER`.
- النص الخام (`tiktok_instant_form`) و`campaignId` و`adId` و`raw` تُحفظ في
  `Customer.metadata` (نص JSON)، والرسالة في `Customer.notes`.
- التحويل: أي `source` يبدأ بـ `tiktok` → `TIKTOK`، وبالمنطق نفسه لبقية المصادر،
  وأي قيمة غير معروفة → `OTHER`.

---

## 3) ربط Zapier / Make / LeadsBridge

TikTok Lead Gen (Instant Form) يرسل الحقول بأسماء مثل `full_name` و`phone_number`
و`email` و`ad_id` و`campaign_id`. أسماء الحقول تختلف قليلًا بين الأدوات، والربط كالتالي:

| حقل MaxP | Zapier / Make / LeadsBridge |
|---|---|
| `name` | `full_name` (أو `name`) |
| `phone` | `phone_number` (أو `phone`) |
| `email` | `email` |
| `message` | `message` / `question` / أي إجابة حرة |
| `campaignId` | `campaign_id` |
| `adId` | `ad_id` (أو `adgroup_id` لو مش متاح) |
| `source` | ثابت: `tiktok_instant_form` |
| `raw` | جسم الليد كامل (Object) |

**Zapier:** Trigger = TikTok Lead Generation → New Lead. Action = Webhooks by Zapier →
POST، `Payload Type: json`، URL كما أعلى، وأضف هيدر `X-API-Key` في Custom Headers.

**Make:** Module = Webhooks → Custom webhook للاستقبال من تيك توك، ثم HTTP → Make a request
(`Method: POST`، `Body type: Raw/JSON`، `Parse response: Yes`). لو المسار محتاج خطوتين،
استخدم Router بدل تحويل الجسم كامل مرة واحدة.

**LeadsBridge:** Destination = Custom API / Webhook، الطريقة POST، Content-Type
`application/json`، واربط الحقول بالجدول أعلاه، وضع `leads:write` في المفتاح.

ملاحظات تشغيلية:

- الـ endpoint idempotent لمدة 10 دقائق لنفس الرقم، فأعد المحاولة بأمان عند timeout
  (Zapier/Make بيعيدوا الإرسال تلقائيًا).
- لا ترسل `+` كنص غير مشفّر في query — الـ body JSON آمن.
- لا حاجة لأي secret جديد في `.env`؛ المفتاح يُدار من لوحة Super Admin.

---

## 4) إنشاء المفتاح والصلاحية

`leads:write` **ليست** ضمن الصلاحيات الافتراضية، لازم تُمنح صراحة:

```bash
curl -X POST "https://maxp.online/api/v1/super-admin/external-api/credentials" \
  -H "Authorization: Bearer <super_admin_jwt>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "TikTok Lead Intake",
    "label": "Zapier → MaxP leads",
    "scopes": ["leads:write"],
    "expiresAt": "2027-12-31T23:59:59.000Z",
    "allowedIps": []
  }'
```

- الاستجابة `201` تحتوي `secret.apiKey` بصيغة `ext_<public>_<secret>` — تُعرض مرة واحدة فقط.
- أضف `leads:read` لو نفس المفتاح هيقرأ تقارير الليدز، وأضف IPs في `allowedIps` لو التكامل
  بيرسل من عنوان ثابت.
- الإلغاء الفوري: `DELETE /api/v1/super-admin/external-api/credentials/:credentialId`.
- كل طلب يُسجَّل في `external_api_audit_logs` (المسار + الحالة + الـ IP).

---

## 5) التحقق من وصول الليد

1. **الشاشة:** `المنصة → العملاء → Leads Pipeline` (المسار `/leads/pipeline`، يحتاج صلاحية
   `customers.view`). الليد يظهر في عمود **`NEW_LEAD`**.
2. **بياناته:** من كارت الليد → التفاصيل: `leadSource = TIKTOK`، والرسالة في الملاحظات،
   و`metadata` تحتوي `source/campaignId/adId`.
3. **API:** `GET /api/v1/external/leads/summary` (يحتاج `leads:read`) — يرجّع أعدادًا مجمّعة فقط
   بدون أي PII.
4. **قاعدة البيانات:**

```sql
SELECT id, "firstName", "leadSource", "leadStage", "createdAt", metadata
FROM customers
WHERE "companyId" = 'YOUR_COMPANY_ID'
ORDER BY "createdAt" DESC
LIMIT 5;
```

---

## 6) ما لم يُنفَّذ

رسالة واتساب ترحيبية تلقائية **لا** تُرسل عند إنشاء الليد: تحتاج جلسة `META_CLOUD` خاصة
بالشركة + قالب معتمد (Template ID)، ومفيش أي secrets جديدة في `.env`.
الـ helper الموجود للتوصيل لاحقًا:
`WhatsAppMessageHandler.sendTemplateMessage(sessionId, phoneNormalized, templateId, { '1': firstName }, {})`
— انظر تعليق `TODO(whatsapp)` في `externalMarketingApiController.js`.
