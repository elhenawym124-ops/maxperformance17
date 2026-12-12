# تنبيهات واتساب للمنصة — المستلمون ومنين تتعدل الأرقام

## 1) تنبيهات أعطال ومشاكل النظام (System Incidents)

بتتبعت لأرقام إدارة الشركة + رقم إضافي ثابت للمنصة.

| المصدر | القيمة |
|---|---|
| الرقم الافتراضي الثابت | `201555256213` |
| متغير البيئة (الأولوية الأعلى) | `INCIDENT_ALERT_EXTRA_WHATSAPP_PHONES` — CSV بصيغة دولية بدون `+` |
| إعداد قاعدة البيانات | جدول `system_settings` → `systemName = 'incident_alert_whatsapp_phones'` → `config = {"phones":["201555256213"]}` |
| الكود | `apps/backend/services/systemIncidentAlertService.js` → `DEFAULT_EXTRA_ADMIN_PHONES` |

- الإنذارات الحرجة (CRITICAL) بتوصل فورًا، والتحذيرات (WARNING/INFO) بتتجمّع في ملخص كل ساعة.
- في منع تكرار 30 دقيقة لكل (نوع العطل + الشركة).
- الرقم الإضافي بياخد تنبيهات كل الشركات.

## 2) تذاكر الدعم الفني (Support Tickets)

الرقم بيوصله إشعار واتساب عند **فتح تذكرة جديدة** أو **رد العميل على تذكرة**.

| المصدر | القيمة |
|---|---|
| متغير البيئة (الأولوية الأعلى) | `SUPPORT_TICKET_WHATSAPP_PHONES` — CSV |
| إعداد قاعدة البيانات | `system_settings` → `systemName = 'support_ticket_whatsapp_phones'` → `config = {"phones":["..."]}` |
| لو الاتنين فاضيين | رقم الدعم المركزي (`support_whatsapp`) + أرقام تنبيهات النظام الإضافية |

- رقم الدعم المركزي بيتعدل من شاشة السوبر أدمن: `/super-admin/support-settings`.
- الخدمة: `apps/backend/services/supportTicketAlertService.js`.
- الإرسال fire-and-forget — إنشاء التذكرة ما بيستناش واتساب.

## 3) شرط وصول أي رسالة

لازم يكون فيه جلسة واتساب متصلة (Baileys أو Meta Cloud). من غير جلسة متصلة الرسالة بتفشل وبتتسجل في اللوج بس. ده نفس شرط تقرير تحديثات النظام اليومي (`DEV_UPDATES_WHATSAPP_PHONES`).
