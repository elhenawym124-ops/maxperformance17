/**
 * Pure rules for education partner commissions (no database access).
 *
 * A partner (marketer or school) earns on every payment a linked student makes
 * while the partner's contract is active. Each payment gets one EARNING entry;
 * reversals add ADJUSTMENT entries so the ledger always sums to the commission
 * on what was really kept. Paid entries are never edited: a reversal after
 * payout becomes a negative entry that the next payout deducts.
 */

const DEFAULT_HOLD_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

/** Amount the center kept from a payment after reversals. */
function netCollected(payment) {
  if (!payment || payment.status === 'REVERSED') return 0;
  return Math.max(0, round2((Number(payment.amount) || 0) - (Number(payment.reversedAmount) || 0)));
}

/** Commission on a kept amount. FIXED is per payment and never above the amount kept. */
function commissionFor(net, commissionType, commissionValue) {
  const value = Math.max(0, Number(commissionValue) || 0);
  if (net <= 0) return 0;
  if (commissionType === 'FIXED') return round2(Math.min(value, net));
  return round2((net * value) / 100);
}

/** Whether a payment with no commission yet may start one for this partner. */
function isEligible({ payment, student, partner }) {
  if (!payment || !student || !partner) return false;
  if (!student.partnerId || student.partnerId !== partner.id) return false;
  if (payment.source === 'BACKFILL') return false;
  if (!earnsNow(partner)) return false;
  const paidAt = new Date(payment.paidAt);
  if (student.partnerAttributedAt && paidAt < new Date(student.partnerAttributedAt)) return false;
  if (partner.contractStart && paidAt < new Date(partner.contractStart)) return false;
  if (partner.contractEnd) {
    const end = new Date(partner.contractEnd);
    end.setHours(23, 59, 59, 999);
    if (paidAt > end) return false;
  }
  return netCollected(payment) > 0;
}

/** Whether the partner earns at the moment: not paused, and the contract is running. */
const earnsNow = (partner) => Boolean(partner?.isActive) && partner.contractStatus === 'ACTIVE';

/**
 * The entry a payment needs now, or null when its ledger is already right.
 * A payment taken while the partner is paused gets a CANCELLED entry of zero, so
 * it does not start earning when the partner is switched on again.
 * `entries` are the payment's existing commission rows.
 */
function planPaymentEntry({ payment, student, partner, entries = [], holdDays = DEFAULT_HOLD_DAYS, now = new Date() }) {
  const live = entries.filter((e) => e.status !== 'CANCELLED');
  const net = netCollected(payment);
  const hold = Math.max(0, Number.isFinite(Number(holdDays)) ? Number(holdDays) : DEFAULT_HOLD_DAYS);

  if (live.length === 0) {
    // Closed for good: it was taken while the partner was not earning.
    if (entries.length > 0) return null;
    if (partner && student?.partnerId === partner.id && !earnsNow(partner)) {
      const active = { ...partner, isActive: true, contractStatus: 'ACTIVE' };
      if (!isEligible({ payment, student, partner: active })) return null;
      return {
        partnerId: partner.id,
        studentId: payment.studentId || null,
        paymentId: payment.id,
        entryType: 'EARNING',
        baseAmount: 0,
        commissionType: partner.commissionType === 'FIXED' ? 'FIXED' : 'PERCENTAGE',
        commissionValue: Number(partner.commissionValue) || 0,
        amount: 0,
        status: 'CANCELLED',
        availableAt: new Date(payment.paidAt),
      };
    }
    if (!isEligible({ payment, student, partner })) return null;
    const amount = commissionFor(net, partner.commissionType, partner.commissionValue);
    if (amount <= 0) return null;
    const availableAt = new Date(new Date(payment.paidAt).getTime() + hold * DAY_MS);
    return {
      partnerId: partner.id,
      studentId: payment.studentId || null,
      paymentId: payment.id,
      entryType: 'EARNING',
      baseAmount: net,
      commissionType: partner.commissionType === 'FIXED' ? 'FIXED' : 'PERCENTAGE',
      commissionValue: Number(partner.commissionValue) || 0,
      amount,
      availableAt,
    };
  }

  // Keep the terms and the partner of the original earning, whatever changed since.
  const earning = live.find((e) => e.entryType === 'EARNING') || live[0];
  const target = commissionFor(net, earning.commissionType, earning.commissionValue);
  const current = round2(live.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
  const delta = round2(target - current);
  if (Math.abs(delta) < 0.01) return null;
  const baseSoFar = round2(live.reduce((sum, e) => sum + (Number(e.baseAmount) || 0), 0));
  return {
    partnerId: earning.partnerId,
    studentId: payment.studentId || earning.studentId || null,
    paymentId: payment.id,
    entryType: 'ADJUSTMENT',
    baseAmount: round2(net - baseSoFar),
    commissionType: earning.commissionType,
    commissionValue: earning.commissionValue,
    amount: delta,
    availableAt: adjustmentAvailableAt({ delta, earning, now, hold }),
  };
}

/**
 * A deduction on a commission that is still unpaid falls due with it, so the two
 * cancel out; a deduction on a paid one is due at once. An increase waits like
 * any earning.
 */
function adjustmentAvailableAt({ delta, earning, now, hold }) {
  if (delta > 0) return new Date(new Date(now).getTime() + hold * DAY_MS);
  if (earning.status === 'OPEN' && earning.availableAt && new Date(earning.availableAt) > new Date(now)) {
    return new Date(earning.availableAt);
  }
  return new Date(now);
}

/** Due, waiting and paid totals for a partner from its commission rows and payouts. */
function summarizeBalance(entries = [], payouts = [], now = new Date()) {
  let due = 0;
  let pending = 0;
  let earned = 0;
  for (const e of entries) {
    if (e.status === 'CANCELLED') continue;
    const amount = Number(e.amount) || 0;
    earned += amount;
    if (e.status !== 'OPEN') continue;
    if (new Date(e.availableAt) <= now) due += amount;
    else pending += amount;
  }
  const paid = payouts.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  return { due: round2(due), pending: round2(pending), earned: round2(earned), paid: round2(paid) };
}

const SETTING_LIMITS = {
  holdDays: { min: 0, max: 90, fallback: DEFAULT_HOLD_DAYS },
  defaultMarketerRate: { min: 0, max: 100, fallback: 10 },
  defaultSchoolRate: { min: 0, max: 100, fallback: 10 },
  contractAlertDays: { min: 0, max: 90, fallback: 30 },
};

/** Clamp each partner setting to its range; a missing or broken value takes the default. */
function cleanPartnerSettings(saved = {}) {
  const result = {};
  for (const [key, { min, max, fallback }] of Object.entries(SETTING_LIMITS)) {
    const raw = saved?.[key];
    const value = raw === '' || raw === null || raw === undefined ? NaN : Number(raw);
    result[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, round2(value))) : fallback;
  }
  result.holdDays = Math.round(result.holdDays);
  result.contractAlertDays = Math.round(result.contractAlertDays);
  // Messages to partners are off until a manager turns them on; `notifySince` is when that was.
  result.notifyPartners = saved?.notifyPartners === true;
  const since = saved?.notifySince ? new Date(saved.notifySince) : null;
  result.notifySince = result.notifyPartners && since && !Number.isNaN(since.getTime()) ? since.toISOString() : null;
  return result;
}

/** Partner settings live in company.settings.educationPartnerSettings (older key: educationSettings.partners). */
function readPartnerSettings(companySettings) {
  let parsed = {};
  try {
    parsed = typeof companySettings === 'string' ? JSON.parse(companySettings || '{}') : companySettings || {};
  } catch {
    parsed = {};
  }
  return cleanPartnerSettings(parsed?.educationPartnerSettings || parsed?.educationSettings?.partners || {});
}

module.exports = {
  DEFAULT_HOLD_DAYS,
  round2,
  netCollected,
  commissionFor,
  isEligible,
  planPaymentEntry,
  summarizeBalance,
  readPartnerSettings,
  cleanPartnerSettings,
  SETTING_LIMITS,
};
