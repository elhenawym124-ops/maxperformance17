# Runbook — ربط الوكالة بالخزينة والمحاسبة

> دليل التشغيل لصاحب المنصة / فريق العمليات. مكمّل لـ `proposal.md` و`spec.md` و`tasks.md`.

---

## 1. في سطر واحد

تحصيل العميل في `/agency` بيتحوّل لسجل مالي ثابت (`financial_postings`) + حركة خزينة + (اختياري) قيد محاسبي — بمفتاح `payment.id` فمفيش تكرار، وبوضع افتراضي `OFF` فمفيش أثر على أي تينانت مش مفعّل.

---

## 2. تدفّق الحركة

```
دفعة عميل (settings.agencyData.clients[].payments[])
        │  POST /agency/clients/:id/payments
        ▼
   وضع الترحيل (agencyData.settings.finance.mode)
        │ OFF            → مفيش أي سجل (سلوك قديم حرفياً)
        │ SUGGEST        → financial_posting[PENDING_CONFIRM]  (صفر فلوس)
        │ AUTO_CONFIRM   → financial_posting[POSTED] + treasury_transaction(COLLECTION) + رصيد الخزينة
        ▼
   قيد محاسبي (لو تطبيق accounting مفعّل + autoPostingEnabled)
        مدين 110101 نقدية / دائن 4103 إيرادات خدمات   (FEES)
        مدين 110101 نقدية / دائن 210206 أمانات عملاء  (AD_CUSTODY)
        ▼
   حذف الدفعة → عكس: COLLECTION_REVERSAL + posting AGENCY_PAYMENT_REVERSAL + قيد عكسي
```

**مفاتيح منع التكرار:** `financial_postings(companyId, sourceType, sourceId)` حيث `sourceId = payment.id`.
**الأقفال:** كل كتابة على `company.settings` بتمر عبر `pg_advisory_xact_lock(companyId)`.

---

## 3. التفعيل لكل تينانت (بالترتيب الآمن)

| الخطوة | الأمر/الشاشة | النتيجة |
|---|---|---|
| 1 | `/agency?tab=invoices` → شيب **الخزينة: مقفول** | التأكد إن الوضع `OFF` |
| 2 | نفس الشيب → اختيار **اقتراح** + خزينة افتراضية | `mode=SUGGEST` — كل دفعة جديدة تبقى اقتراح بدون فلوس |
| 3 | مراجعة الاقتراحات: كارت الفاتورة → **ترحيل للخزينة** أو **رفض** | فلوس تتحرك فقط عند التأكيد اليدوي |
| 4 | بعد ما الفريق يتعود → **تلقائي** | `AUTO_CONFIRM` + **فترة سماح 7 أيام** بتشتغل اقتراح تلقائياً |

> **رجوع:** تغيير الوضع لـ `OFF` يوقف الترحيل الجديد فقط؛ السجلات القديمة ورصيد الخزينة **مش بيتغيروش**.

---

## 4. تفعيل القيد المحاسبي (اختياري)

القيد بيشتغل لو شرطين اتحققوا:
1. تطبيق `accounting` مثبّت ونشط للشركة.
2. `AccountingSettings.autoPostingEnabled = true` ودليل الحسابات مزروع.

فحص سريع: `GET /agency/finance/policy` بيرجّع `accountingAppActive` و`autoPostingEnabled` و`glPostingActive`.
في الواجهة: حوار الربط بيحذّر لو المحاسبة مش مفعّلة (شغل أساسي متسجل في الخزينة بدون قيد محاسبي).

| الحدث | مدين | دائن |
|---|---|---|
| تحصيل أتعاب (FEES) | 110101 نقدية | 4103 إيرادات خدمات |
| استلام أمانة إعلانات (AD_CUSTODY) | 110101 نقدية | 210206 أمانات/دفعات مقدمة |
| مصروف وكالة — إعلانات | 5201 | 110101 |
| مصروف وكالة — أدوات | 5304 | 110101 |
| مصروف وكالة — فريلانسر | 5104 | 110101 |
| مصروف وكالة بدون كاتيجوري | الحساب الافتراضي للشركة | 110101 |
| شحن حساب إعلاني من أمانة | 110501 مدفوعات مقدمة | 110101 |
| رد أمانة للعميل | 210206 | 110101 |

---

## 5. الـ Backfill (دفعات قديمة قبل التفعيل)

```powershell
npm run audit:agency-treasury:backfill          # قراءة فقط: الفجوة بالشهور والمبالغ
npm run backfill:agency-treasury -- --apply --mode=SUGGEST           # سجلات اقتراح، صفر فلوس (آمن)
npm run backfill:agency-treasury -- --apply --mode=AUTO_CONFIRM --i-understand   # يحرّك فلوس فعلاً
```

**قبل التنفيذ الإنتاجي:**
1. `reconcile` = صفر فروق.
2. نسخة احتياطية من `companies.settings` و`treasury_accounts` للشركة.
3. `--limit=10` أول مرة، راجع النتائج، بعدها كمّل.
4. أي تشغيل متكرر آمن (idempotent) — اللي اترحّل بيتعدّى.

**بعد التنفيذ:** `npm run audit:agency-treasury` لازم يطلع صفر فروق، وشوف رصيد الخزينة اتغيّر بالمبلغ المتوقع.

---

## 6. التدقيق والمراقبة

| الأمر | بيجاوب على |
|---|---|
| `npm run audit:agency-treasury -- --company=<id>` | هل كل تحصيل له حركة خزينة بنفس المبلغ؟ مفيش سجل بلا حركة؟ مفيش فلوس بلا مصدر؟ |
| `npm run audit:agency-treasury:backfill` | كام دفعة قديمة لسه بلا ترحيل؟ |
| `npm run audit:agency-treasury:reclass -- --company=<id>` | القيود القديمة اللي اتصنّفت غلط (إيراد 4101 بدل 4103 / مصروف على 5301 / قيود غير متوازنة) — قراءة فقط، وخروج بـ 1 لو فيه ملاحظات |
| `GET /agency/finance/collections` | قائمة كل الدفعات وحالة كل واحدة (`NONE/PENDING_CONFIRM/POSTED/VOID`) |

**القاعدة:** أي فرق = توقف عن أي backfill/تفعيل وراجع السجل ده الأول.

---

## 7. سلوك الحذف والأرشيف (حماية الفلوس)

- **حذف دفعة عادية:** بيعكس المال أولاً (لو مُرحّل)، وبعدين يحذف السجل. فشل العكس = الحذف ما بيحصلش (409).
- **حذف عميل:** أرشفة (30 يوم) — **التحصيلات بتفضل ظاهرة** في `/finance/collections` بـ `archived=true`.
- **حذف نهائي بعد 30 يوم:** ممنوع لأي سجل فيه دفعة صافيها ≠ 0 (`409 ARCHIVE_FINANCE_LOCKED`) — لازم عكس الترحيل الأول.
- **كريم التنظيف اليومي:** بيحمي نفس الدفعات، ولو استعلام المالية فشل بيحمي كل الأرشيف (fail-safe).

---

## 8. المخاطر المعروفة والحدود

| البند | الحالة |
|---|---|
| مزامنة ميتا أثناء تسجيل دفعة | ✅ **مغلق** — دمج حقول الأداء فقط جوّه القفل (`agencySyncMergeService`) |
| تصنيف إيراد الأتعاب كإيراد خدمات | ✅ **مغلق** — 4103 بدل 4101 |
| تصنيف المصروف حسب الكاتيجوري | ✅ **مغلق** — كاتيجوري > الحساب الافتراضي |
| القيود القديمة قبل الإصلاح | ⚠️ مش بتتعدّل بأثر رجعي — استخدم `audit:agency-treasury:reclass` للكشف، ولكل قيد: اعكسه وأعد ترحيله بالكود الحالي لو المبلغ جوهري |
| أمانات الإعلانات (استهلاك/رد/شحن) | ✅ مغطاة بقيد مزدوج في `accountingAutoPostingService` |
| أدوات الخزينة بدون محاسبة | ⚠️ شغالة (رصيد + دفتر) بس بدون قيد GL — الشاشة بتحذّر |

---

## 9. الأوامر المرجعية

```powershell
# تحقق
npm run test:agency-treasury                    # 21 اختبار وحدة للجسر
npm run verify:agency-treasury                  # 57 فحص API على تينانت الاختبار
npm run verify:agency-treasury:race             # 11 فحص سباق المزامنة
npm run verify:agency-treasury:gl               # 12 فحص قيد محاسبي
npm run smoke:agency-treasury:prod              # 30 فحص إنتاجي (حارس تينانت إجباري)
npm run smoke:agency-treasury:browser:prod      # 24 فحص متصفح إنتاجي

# عمليات
npm run audit:agency-treasury -- --company=<id> # تدقيق مالي
npm run audit:agency-treasury:backfill          # قياس الفجوة
npm run backfill:agency-treasury -- --apply --mode=SUGGEST
```

**متغيرات البيئة:** `MAXP_TEST_EMAIL`, `MAXP_TEST_PASSWORD`, `MAXP_TEST_COMPANY_ID`, `MAXP_API_BASE`, `TARGET_COMPANY_ID`, `TARGET_COMPANY_SLUG`, `PROD_BASE`.
مفيش أي باسورد في الكود أو في git — بتتقرأ من البيئة أو من `.opencode/memory/saved-accounts.md`.
