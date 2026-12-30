/**
 * Warn company managers before a partner contract ends: commission stops on
 * payments after the end date, so the center should renew or close it in time.
 * One notification per partner, contract end and manager.
 */
const notificationService = require('../notificationService');
const { loadPartnerSettings } = require('./partnerLedger');

const DAY_MS = 24 * 60 * 60 * 1000;
const ALERT_TYPE = 'EDUCATION_PARTNER_CONTRACT_ENDING';
const MAX_ALERT_DAYS = 90;

const cairoDate = (date) => new Date(date).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

/** Whole days from today (Cairo) to the contract end day; negative once it has passed. */
function contractDaysLeft(contractEnd, now = new Date()) {
  if (!contractEnd) return null;
  const end = Date.parse(`${cairoDate(contractEnd)}T00:00:00Z`);
  const today = Date.parse(`${cairoDate(now)}T00:00:00Z`);
  return Math.round((end - today) / DAY_MS);
}

/** Active partners whose running contract ends within `days` (today included). */
function partnersEndingSoon(partners, days, now = new Date()) {
  if (!days) return [];
  return partners
    .filter((p) => p.isActive && p.contractStatus === 'ACTIVE')
    .map((p) => ({ partner: p, daysLeft: contractDaysLeft(p.contractEnd, now) }))
    .filter(({ daysLeft }) => daysLeft !== null && daysLeft >= 0 && daysLeft <= days);
}

function alertText(partner, daysLeft) {
  const endDay = cairoDate(partner.contractEnd);
  const title = `عقد الشريك ${partner.name} ينتهي يوم ${endDay}`;
  const when = daysLeft === 0 ? 'ينتهي النهارده' : `باقي ${daysLeft} يوم`;
  return { title, message: `${when}. العمولة بتقف على الدفعات اللي بعد التاريخ ده لو العقد ما اتجددش.` };
}

async function sendContractAlerts(prisma, { now = new Date() } = {}) {
  const horizon = new Date(now.getTime() + (MAX_ALERT_DAYS + 1) * DAY_MS);
  const candidates = await prisma.educationPartner.findMany({
    where: {
      isActive: true,
      contractStatus: 'ACTIVE',
      contractEnd: { gte: new Date(now.getTime() - DAY_MS), lte: horizon },
    },
    select: { id: true, companyId: true, name: true, isActive: true, contractStatus: true, contractEnd: true },
  });
  const byCompany = new Map();
  candidates.forEach((p) => byCompany.set(p.companyId, [...(byCompany.get(p.companyId) || []), p]));

  let sent = 0;
  for (const [companyId, partners] of byCompany) {
    try {
      const { contractAlertDays } = await loadPartnerSettings(prisma, companyId);
      const ending = partnersEndingSoon(partners, contractAlertDays, now);
      if (!ending.length) continue;
      const recipients = await notificationService.resolveCompanyRecipientUserIds(companyId);
      for (const { partner, daysLeft } of ending) {
        const { title, message } = alertText(partner, daysLeft);
        for (const userId of recipients) {
          const already = await prisma.notification.findFirst({
            where: { companyId, userId, type: ALERT_TYPE, title },
            select: { id: true },
          });
          if (already) continue;
          const created = await notificationService.createNotification({
            companyId,
            userId,
            type: ALERT_TYPE,
            title,
            message,
            metadata: { kind: 'education_partner_contract_ending', partnerId: partner.id, daysLeft, url: `/admin/education/partners/${partner.id}` },
          });
          if (created) sent += 1;
        }
      }
    } catch (error) {
      console.error('[EDU-PARTNER-CONTRACTS] company pass failed:', companyId, error.message);
    }
  }
  return { companies: byCompany.size, sent };
}

module.exports = { ALERT_TYPE, cairoDate, contractDaysLeft, partnersEndingSoon, alertText, sendContractAlerts };
