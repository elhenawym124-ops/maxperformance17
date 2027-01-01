> **DRAFT — غير نافذة حتى يعتمدها المالك — not in force until approved by the owner.**

# خطة الاستجابة للحوادث الأمنية | Incident Response Plan

## 1. النطاق

تنطبق هذه الخطة على أي حادث أمني يمس **معلومات أمازون (Amazon Information)** أو **بيانات العملاء** المرتبطة بتكامل أمازون عبر تطبيق OmniSeller، بما في ذلك:

- رموز الاتصال (Connection Tokens) وبيانات الاعتماد المخزنة لتكامل أمازون.
- بيانات الحساب والطلبات والمبيعات التي تمر عبر التكامل.
- أي بيانات شخصية للمشترين أو البائعين تتم معالجتها ضمن التكامل.

## 2. الأدوار

| الدور | الاسم | جهة الاتصال |
| --- | --- | --- |
| مسؤول الحادث (Incident Owner) | [ ] | [ ] |
| مسؤول الأمن (Security Lead) | [ ] | [ ] |
| مسؤول الهندسة (Engineering Lead) | [ ] | [ ] |
| مسؤول التواصل (Communications Lead) | [ ] | [ ] |

## 3. مستويات الخطورة

| المستوى | الوصف |
| --- | --- |
| حرج (Critical) | وصول غير مصرح به إلى رموز الاتصال أو بيانات العملاء أو تسريبها. |
| مرتفع (High) | تعرض رموز الاتصال أو بيانات الحساب للخطر دون تأكيد وصول غير مصرح به. |
| متوسط (Medium) | حادث محدود الأثر على التكامل أو الاتصال. |
| منخفض (Low) | ضعف أو ملاحظة أمنية بدون أثر مؤكد على البيانات. |

## 4. الاكتشاف

تُرصد الحوادث من أي من المصادر التالية:

- تنبيهات المراقبة والأنظمة.
- بلاغ من بائع أو مستخدم.
- بلاغ من أمازون.
- فحص أمني دوري.

عند اكتشاف حادث محتمل يتم تصنيفه وفق مستويات الخطورة أعلاه وتفعيل الأدوار المعنية.

## 5. الاحتواء

- إبطال رموز الاتصال المتأثرة (Revoke Tokens).
- فصل الاتصالات المتأثرة من MaxP.
- تدوير المفاتيح المستخدمة في تشفير رموز الاتصال (Rotate Keys).
- تقييد الوصول إلى النظم المتأثرة حتى استكمال التحقيق.

## 6. الإشعار

- إرسال إشعار إلى أمازون عبر البريد الإلكتروني **security@amazon.com** خلال **24 ساعة** من اكتشاف الحادث.
- إشعار المالك والأدوار المعنية داخل MaxP.
- أي إشعارات أخرى مطلوبة نظامًا أو قانونًا.

## 7. التعافي

- استعادة الخدمة والبيانات من النسخ الاحتياطية المعتمدة عند الحاجة.
- التحقق من سلامة التكامل والبيانات قبل إعادة التشغيل.
- إعادة ربط الحسابات المتأثرة بأمان بعد تأكيد الاحتواء.

## 8. المراجعة بعد الحادث

- توثيق سبب الحادث الجذري والأثر والإجراءات المتخذة.
- تحديد إجراءات تصحيحية ووقائية مع مسؤول وتاريخ استحقاق لكل إجراء: [ ].
- مشاركة الدروس المستفادة مع الأدوار المعنية.

## 9. المراجعة الدورية

تُراجع هذه الخطة كل **6 أشهر** (ستة أشهر) ويُسجَّل كل مراجعة في الجدول التالي:

| تاريخ المراجعة | المراجع | ملاحظات |
| --- | --- | --- |
| [ ] | [ ] | [ ] |
| [ ] | [ ] | [ ] |
| [ ] | [ ] | [ ] |

## 10. جهات الاتصال

| الاسم | الدور | البريد الإلكتروني | الهاتف |
| --- | --- | --- | --- |
| [ ] | [ ] | [ ] | [ ] |
| [ ] | [ ] | [ ] | [ ] |
| [ ] | [ ] | [ ] | [ ] |
| Amazon Security | External | security@amazon.com | [ ] |

---

# Incident Response Plan (English Copy)

## 1. Scope

This plan applies to any security incident affecting **Amazon Information** or **customer data** associated with the Amazon integration through the OmniSeller app, including:

- Connection tokens and credentials stored for the Amazon integration.
- Account, order and sales data processed through the integration.
- Any buyer or seller personal data processed within the integration.

## 2. Roles

| Role | Name | Contact |
| --- | --- | --- |
| Incident Owner | [ ] | [ ] |
| Security Lead | [ ] | [ ] |
| Engineering Lead | [ ] | [ ] |
| Communications Lead | [ ] | [ ] |

## 3. Severity Levels

| Level | Description |
| --- | --- |
| Critical | Unauthorized access to connection tokens or customer data, or their disclosure. |
| High | Exposure of connection tokens or account data without confirmed unauthorized access. |
| Medium | Incident with limited impact on the integration or connection. |
| Low | Security weakness or observation with no confirmed data impact. |

## 4. Detection

Incidents may be detected from any of the following sources:

- Monitoring and system alerts.
- A report from a seller or user.
- A report from Amazon.
- Periodic security review.

When a potential incident is detected, it is classified using the severity levels above and the relevant roles are activated.

## 5. Containment

- Revoke affected connection tokens.
- Disconnect affected connections in MaxP.
- Rotate keys used to encrypt connection tokens.
- Restrict access to affected systems until investigation is complete.

## 6. Notification

- Notify Amazon by email at **security@amazon.com** within **24 hours** of detection.
- Notify the owner and relevant roles inside MaxP.
- Send any other notifications required by applicable law or policy.

## 7. Recovery

- Restore service and data from approved backups when needed.
- Verify integration and data integrity before restoring operations.
- Reconnect affected accounts securely after containment is confirmed.

## 8. Post-Incident Review

- Document the root cause, impact and actions taken.
- Define corrective and preventive actions with an owner and due date for each action: [ ].
- Share lessons learned with the relevant roles.

## 9. Periodic Review

This plan is reviewed every **6 months** and each review is recorded in the table below:

| Review Date | Reviewer | Notes |
| --- | --- | --- |
| [ ] | [ ] | [ ] |
| [ ] | [ ] | [ ] |
| [ ] | [ ] | [ ] |

## 10. Contacts

| Name | Role | Email | Phone |
| --- | --- | --- | --- |
| [ ] | [ ] | [ ] | [ ] |
| [ ] | [ ] | [ ] | [ ] |
| [ ] | [ ] | [ ] | [ ] |
| Amazon Security | External | security@amazon.com | [ ] |
