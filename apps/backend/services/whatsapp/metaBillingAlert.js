/**
 * Meta stops EVERY outgoing WhatsApp message (templates and replies) while the
 * WhatsApp account itself has a payment problem. Nobody was told: each message
 * only turned FAILED in the logs. This raises one in-app alert per cause.
 *
 * No WhatsApp message is sent for it: the company's own number is the blocked one.
 */
const redisCacheService = require('../redisCacheService');
const systemIncidentAlertService = require('../systemIncidentAlertService');

const BILLING_CODES = new Set(['131042', '141006']);
const ALERT_EVERY_SECONDS = 6 * 60 * 60;
const lastAlertAt = new Map();

const CAUSES = {
  ADD_CARD: {
    title: 'رسائل واتساب متوقفة: لا توجد وسيلة دفع على حساب واتساب',
    message: 'ميتا ترفض كل الرسائل حتى تُضاف بطاقة على حساب واتساب للأعمال نفسه. بطاقة الحساب الإعلاني لا تكفي.',
  },
  PAY_DUE: {
    title: 'رسائل واتساب متوقفة: مستحقات غير مدفوعة على حساب واتساب',
    message: 'ميتا ترفض كل الرسائل حتى تُدفع المستحقات على حساب واتساب للأعمال.',
  },
  CARD_PROBLEM: {
    title: 'رسائل واتساب متوقفة: مشكلة في الدفع على حساب واتساب',
    message: 'ميتا ترفض كل الرسائل حتى تُحل مشكلة الدفع على حساب واتساب للأعمال.',
  },
};

function getBillingCause(errors = []) {
  const error = errors.find((e) => BILLING_CODES.has(String(e?.code)));
  if (!error) return null;
  const text = `${error.error_data?.details || ''} ${error.message || ''}`;
  if (/wizard_name=ADD_PM|no payment method/i.test(text)) return 'ADD_CARD';
  if (/wizard_name=PAY_NOW|unsettled/i.test(text)) return 'PAY_DUE';
  return 'CARD_PROBLEM';
}

async function reportMetaBillingBlock({ companyId, sessionId, errors }) {
  const cause = getBillingCause(errors);
  if (!companyId || !cause) return false;

  // Failures arrive in bursts, on two processes: memory first, then Redis.
  const key = `wa_billing_alert:${companyId}:${sessionId || 'any'}:${cause}`;
  if (Date.now() - (lastAlertAt.get(key) || 0) < ALERT_EVERY_SECONDS * 1000) return false;
  lastAlertAt.set(key, Date.now());

  try {
    if (!(await redisCacheService.setIfAbsent(key, 1, ALERT_EVERY_SECONDS))) return false;
    await systemIncidentAlertService.dispatchIncident({
      companyId,
      incidentType: systemIncidentAlertService.INCIDENT_TYPES.WHATSAPP_DISCONNECTED,
      ...CAUSES[cause],
      severity: systemIncidentAlertService.SEVERITIES.CRITICAL,
      entityId: key,
      url: '/whatsapp/notification-logs',
      force: true,
      skipWhatsApp: true,
    });
    return true;
  } catch (error) {
    console.error('❌ [META-BILLING] Could not raise the alert:', error.message);
    return false;
  }
}

module.exports = { getBillingCause, reportMetaBillingBlock };
