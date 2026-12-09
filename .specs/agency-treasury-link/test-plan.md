# خطة الاختبار — ربط أداة التسويق بأداة الخزينة والنفقات

> **النطاق:** كل ما يعبر الحدود بين `marketing-agency-pro` و`treasury-expenses-pro`:
> تحصيل دفعة، تأكيد الترحيل، رفضه، حذف/عكس، عرض الحالة، وسلامة الأرصدة.
> **خارج النطاق (حتى تُبنى):** مصروف على حساب العميل (P3)، قيد دفتر الأستاذ (P2)، Backfill (P4).

---

## 1. هرم الاختبار (6 مستويات)

| # | المستوى | بيئة | الأداة | الزمن |
|---|---|---|---|---|
| L1 | وحدة — منطق السياسة والوضع والعكس | بدون DB | Jest | ~1s |
| L2 | تكامل DB — قفل، Decimal، UNIQUE، توازي | Postgres محلي | Node | ~5s |
| L3 | API — مسارات حقيقية + صلاحيات + حالات سلبية | خادم شغّال | HTTPS | ~15s |
| L4 | متصفح — RTL، 390px/1440px، صفر أخطاء | Vite/dev أو dist | Playwright | ~40s |
| L5 | تدقيق مالي — مطابقة كل حركة بسجلها | أي بيئة (قراءة فقط) | Node | ~2s |
| L6 | انحدار — المعمل + الموردين + شاشة الخزينة | Jest | Jest | ~10s |

**قاعدة:** L5 بيشتغل قبل **وبعد** أي اختبار تاني، وممنوع أي عملية كتابة جواه.

---

## 2. مصفوفة السيناريوهات (معرّفات ثابتة)

### A — المصادقة والوصول
| ID | السيناريو | المتوقع |
|---|---|---|
| A.01 | طلب بدون توكن لأي `/agency/finance/*` | 401 |
| A.02 | دخول بحساب التينانت الرسمي | توكن صالح |
| A.03 | عامل بصلاحية `treasury.expenses.create` = false يحاول التأكيد | 403 `INSUFFICIENT_PERMISSIONS` |
| A.04 | تطبيق الوكالة ملغي (`CANCELLED`) | 403 عربي واضح، مفيش 500 |

### B — السياسة
| ID | السيناريو | المتوقع |
|---|---|---|
| B.01 | قراءة السياسة أول مرة (مفيش Finance في JSON) | 200 + `mode=OFF` |
| B.02 | `modeEffective` و`treasuryAppActive` موجودين | boolean صريح |
| B.03 | حفظ وضع `SUGGEST` | 200 + الحفظ الفوري |
| B.04 | حفظ وضع غير معروف (`AUTO_LOOT`) | يُتجاهل → `OFF` |
| B.05 | `AUTO_CONFIRM` جديد | `modeEffective=SUGGEST` + `guard=SEVEN_DAY_GRACE` + `daysRemaining` |
| B.06 | `AUTO_CONFIRM` بعد 9 أيام | `modeEffective=AUTO_CONFIRM` |
| B.07 | `AUTO_CONFIRM` بدون حساب خزينة نشط | `SUGGEST` + `guard=NO_ACTIVE_TREASURY` |
| B.08 | إيقاف الوضع (OFF) | صفر كتابة في المستقبل، البيانات القديمة كما هي |

### C — العميل
| ID | السيناريو | المتوقع |
|---|---|---|
| C.01 | إنشاء عميل باسم فقط | 201 |
| C.02 | عميل غير موجود | 404 |

### D — تسجيل الدفعة (وضع OFF)
| ID | السيناريو | المتوقع |
|---|---|---|
| D.01 | دفعة صحيحة و`mode=OFF` | 201 + `treasury.status=OFF` |
| D.02 | صفر صفوف `financial_postings` | 0 |
| D.03 | شهر غير صالح `2026-13-99` | 400 |
| D.04 | مبلغ صفر / سالب | 400 |
| D.05 | عميل غير موجود | 404 |
| D.06 | مبلغ ضخم (1e9) | مسموح + تسجيل سليم |
| D.07 | JSON إعدادات تالف | الدفعة تتحفظ، السياسة = OFF |

### E — وضع الاقتراح (SUGGEST)
| ID | السيناريو | المتوقع |
|---|---|---|
| E.01 | دفعة → اقتراح | `PENDING_CONFIRM` + `postingId` |
| E.02 | رصيد الخزينة | **ميتحركش** |
| E.03 | `/finance/collections` | العنصر موجود بحالة `PENDING_CONFIRM` |
| E.04 | ملخص العدادات | `pendingCount ≥ 1` |
| E.05 | دفعة سابقة بدون سجل (NONE) | تظهر `NONE` لا `PENDING` |

### F — التأكيد
| ID | السيناريو | المتوقع |
|---|---|---|
| F.01 | تأكيد اقتراح | 200 + `POSTED` |
| F.02 | رصيد الخزينة | `+المبلغ` بالظبط |
| F.03 | حركة الدفتر | نوعها `COLLECTION` |
| F.04 | `referenceType` | `AGENCY_CLIENT_PAYMENT` (مطابق للـ posting) |
| F.05 | تأكيد تاني | 409 `ALREADY_POSTED` |
| F.06 | الرصيد بعد التكرار | **ميتحركش** |
| F.07 | `void` بعد الترحيل | 409 `CANNOT_VOID_POSTED` |
| F.08 | تأكيد دفعة غير موجودة | 404 `POSTING_NOT_FOUND` |
| F.09 | مفيش حساب خزينة نشط | 422 `NO_TREASURY_ACCOUNT` |

### G — الشاشة والكشف
| ID | السيناريو | المتوقع |
|---|---|---|
| G.01 | `payments[].treasuryStatus` | `POSTED` |
| G.02 | `statement.treasury.postedCount` | 1 |
| G.03 | `totalAmount` للفاتورة | **ميتأثرش** بالترحيل |
| G.04 | `/agency/finance/collections` | `posted` و`pending` مطابقين |

### H — التدقيق المالي (L5)
| ID | السيناريو | المتوقع |
|---|---|---|
| H.01 | كل `POSTED IN` له حركة `COLLECTION` بنفس المبلغ | صفر فروق |
| H.02 | مفيش حركة بدون سجل | صفر فروق |
| H.03 | مفيش سجل بدون حركة | صفر فروق |
| H.04 | `net = Σ IN − Σ OUT` | يساوي صافي التحصيلات |

### I — الحذف والعكس
| ID | السيناريو | المتوقع |
|---|---|---|
| I.01 | حذف دفعة `POSTED` | 200 + `reversed=true` |
| I.02 | حركة `COLLECTION_REVERSAL` | `-المبلغ` |
| I.03 | الرصيد | يرجع لقيمته الأصلية |
| I.04 | حذف تاني | `ALREADY_REVERSED` بدون أثر |
| I.05 | حذف دفعة `PENDING` | `voidedOnly=true` وصفر فلوس |
| I.06 | فشل العكس (DB) | 409 + **الدفعة ما بتتحذفش** |

### J — الرفض (VOID)
| ID | السيناريو | المتوقع |
|---|---|---|
| J.01 | رفض اقتراح | 200 + `VOID` |
| J.02 | السجل في DB | `VOID` |
| J.03 | الرصيد | ميتحركش |

### K — الترحيل التلقائي
| ID | السيناريو | المتوقع |
|---|---|---|
| K.01 | `AUTO_CONFIRM` بعد فترة السماح | `POSTED` فور التسجيل |
| K.02 | الرصيد | `+المبلغ` |
| K.03 | تدقيق مالي بعد التلقائي | صفر فروق |

### L — العزل والأمان
| ID | السيناريو | المتوقع |
|---|---|---|
| L.01 | نفس `paymentId` في شركة تانية | سجل منفصل، صفر تسريب |
| L.02 | تينانت B يقرأ ترحيلات A | 404 / قائمة فارغة |
| L.03 | تلاعب بـ `paymentId` من شركة تانية في `confirm` | 404 |
| L.04 | تينانت بدون تطبيق الخزينة | الدفعة تتحفظ، صفر 500 |

### M — المتصفح (L4)
| ID | السيناريو | المتوقع |
|---|---|---|
| M.01 | فتح `/agency?tab=invoices` | العنوان + الشيب ظاهرين |
| M.02 | شارة `بانتظار الترحيل` | ظاهرة |
| M.03 | ضغط `ترحيل للخزينة` | الشارة تتحول `في الخزينة` |
| M.04 | حوار سياسة المالية | يفتح ويحفظ |
| M.05 | 390px | مفيش Overflow أفقي |
| M.06 | Console | صفر أخطاء |
| M.07 | RTL والأرقام | `tabular-nums`، مفيش `ml/mr` |

---

## 3. الأدوات والتشغيل

```powershell
# 0) متغيرات (من الملف المحلي فقط — ممنوع في git)
$doc = Get-Content $repo/.opencode/memory/saved-accounts.md -Raw
$env:MAXP_TEST_EMAIL    = [regex]::Match($doc,'Email:\*\*\s*([^\s]+)').Groups[1].Value
$env:MAXP_TEST_PASSWORD = [regex]::Match($doc,'Password:\*\*\s*([^\s]+)').Groups[1].Value
$env:MAXP_TEST_COMPANY_ID = '<companyId>'
$env:MAXP_API_BASE = 'http://127.0.0.1:3007'   # اختياري
$env:MAXP_UI_BASE  = 'http://127.0.0.1:3001'   # اختياري (متصفح)

cd apps/backend
npm run test:agency-treasury            # L1 — وحدة
node scripts/agency-treasury/api-e2e.js       # L2+L3+L5 — تكامل و API
node scripts/agency-treasury/browser-e2e.js   # L4 — متصفح (SKIP لو مفيش UI)
node scripts/agency-treasury/reconcile.js --company=<id>   # L5 — تدقيق فقط
npm run test:accounting                 # L6 — انحدار (نفس أوامر الـ CI)
```

**الملفات:** `apps/backend/scripts/agency-treasury/{harness,api-e2e,browser-e2e,reconcile}.js`

---

## 4. البيانات والتنظيف (قاعدة صارمة)

1. **تينانت واحد فقط:** `sofy@gmail.com` (قانون AGENTS.md §10). ممنوع أي تينانت عميل.
2. أي اختبار بيعمل Fixture لازم:
   - ياخد **snapshot** لـ `companies.settings` قبل، ويرجّعه بعد (نفس الحقل بلا زيادة).
   - يسجّل IDs اللي أنشأها (app / companyApp / account / payments) ويمسحها في `finally`.
3. مفيش أي اختبار بيلمس بيانات شركة حقيقية أو يعدّل رصيد خزينة إنتاج.
4. أي فشل لازم يسيب أثر واضح في اللوج + دالة تنظيف تانية تمسحه يدوي.

---

## 5. معايير القبول (Gates)

| بوابة | الشرط |
|---|---|
| **G0** | `npm run test:agency-treasury` = 21/21 |
| **G1** | `api-e2e` = 47/47 (كل A–L) |
| **G2** | `browser-e2e` = 11/11، صفر console errors، مفيش Overflow @390 |
| **G3** | `reconcile` = 0 فروق قبل وبعد السيناريو |
| **G4** | انحدار: `accountingAutoPosting` + `supplierPaymentService` أخضر |
| **G5** | سيناريو OFF Parity: تشغيل نفس الدورة بـ `mode=OFF` = **صفر** صفوف جديدة في `treasury_transactions` |
| **G6** | مفيش أي تغيير في `totalAmount` / `paidAmount` في `/agency/invoices` (تساوي قبل وبعد الربط) |

**أي بوابة حمراء = ممنوع الـ push.**

---

## 6. مصفوفة الانحدار (ممنوع يتأثر)

| السطح | الاختبار | ملاحظة |
|---|---|---|
| معمل الأسنان — ترحيلات | `__tests__/accountingAutoPosting.test.js` | التأكيد بقى بياخد بارامتر اختياري |
| الموردين — سداد | `tests/services/supplierPaymentService.test.js` | نفس السبب |
| شاشة النفقات (CRUD) | يدوي: إضافة/تعديل/حذف نفقة | أعمدة الإضافة لسه مش موجودة (P3) |
| دفتر الخزينة | عرض `DEPOSIT` / `EXPENSE` / `TRANSFER_*` | ألوان وأنواع قديمة زي ما هي |
| فواتير الوكالة | أرقام `totalInvoiced/totalPaid/totalUnpaid` | متأثرش تربوياً |
| بوابة العميل العامة | `/agency/client-portal/:token` | ملمسناهاش |

---

## 7. الفجوات المعروفة (اختبارات فاشلة مقصودة لحد ما تتصلح)

| الفجوة | اختبار كان لازم يفشل | الحل |
|---|---|---|
| **P0.5** مزامنة Meta + دفعة في نفس اللحظة = دفعة ممكن تضيع | محاكاة: `addClientPayment` أثناء `sync-meta` | كتابة موجّهة لعميل واحد بدمج حقول الأداء + القفل |
| **P2** مفيش قيد GL للتحصيل | فحص `journal_entries` بعد الترحيل = 0 حالياً | `postCollection` + idempotency على `(AGENCY_CLIENT_PAYMENT, paymentId)` |
| **P3** بند `EXTERNAL_EXPENSE` بيتسجل إيراد فقط | فحص `company_expenses` = 0 | Migration للأعمدة + `adSpendModel` لكل عميل |
| **P4** الدفعات القديمة قبل التفعيل | — | سكربت `--dry-run` + idempotent |

**قاعدة:** الفجوة المتعرف عليها بتتحول لاختبار معلّم `test.failing`/`todo` — مش بتتساب ملاحظة في الكود.

---

## 8. جدول التنفيذ

| التكرار | الأوامر |
|---|---|
| قبل كل push لمس الوكالة/الخزينة | L1 + L3 + L5 |
| قبل أي نشر (deploy) | كل الهرم (L1–L6) |
| بعد أي تغيير في `financialPostingService` | L6 إجباري |
| أسبوعياً على تينانت الاختبار | `reconcile` فقط |
| قبل تفعيل `AUTO_CONFIRM` لتينانت حقيقي | L5 + سيناريو B.05/B.06 + مراجعة دفتر الخزينة يدوياً |

---

## 9. الأدلة المطلوبة في التقرير

- مخرجات `api-e2e` (47 سطر PASS) و`browser-e2e` (11 سطر PASS).
- صورة `agency-invoices-desktop-posted.png` + `agency-invoices-mobile.png`.
- مخرج `reconcile` = `RECONCILED — صفر فروق`.
- رقم الـ commit + التينانت المستخدم.
