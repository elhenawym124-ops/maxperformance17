/**
 * A partner asks the center to pay what is due. Only a signed-in partner can
 * ask, never the private link: whoever holds a leaked link could name their own
 * account. Paying the partner closes the request (partnerLedger.createPayout).
 */
const { round2 } = require('./commissionRules');
const { PartnerLedgerError, lockCompany, syncCompanyCommissions } = require('./partnerLedger');

const MAX_A_DAY = 5; // each one notifies the managers
const METHODS = ['INSTAPAY', 'WALLET', 'TRANSFER', 'CASH'];

const publicRequest = (row) =>
  row
    ? { id: row.id, amount: row.amount, method: row.method, account: row.account, status: row.status, reason: row.reason, createdAt: row.createdAt }
    : null;

const findPending = (db, companyId, partnerId) =>
  db.educationPartnerPayoutRequest.findFirst({ where: { companyId, partnerId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });

function readAccount(method, value) {
  const cleanMethod = String(method || '').toUpperCase();
  if (!METHODS.includes(cleanMethod)) throw new PartnerLedgerError('اختار طريقة الصرف');
  if (cleanMethod === 'CASH') return { method: cleanMethod, account: null };
  const account = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!account) throw new PartnerLedgerError('اكتب الحساب اللي هيتحول عليه');
  if (account.length < 4 || account.length > 100) throw new PartnerLedgerError('الحساب مكتوب غلط');
  return { method: cleanMethod, account };
}

async function requestPayout(prisma, { companyId, partnerId, method, account, now = new Date() }) {
  const target = readAccount(method, account);
  await syncCompanyCommissions(prisma, companyId, { now });
  return prisma.$transaction(async (tx) => {
    await lockCompany(tx, companyId);
    if (await findPending(tx, companyId, partnerId)) throw new PartnerLedgerError('طلبك اللي فات لسه عند المركز', 409);
    const today = await tx.educationPartnerPayoutRequest.count({
      where: { companyId, partnerId, createdAt: { gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    });
    if (today >= MAX_A_DAY) throw new PartnerLedgerError('طلبات كتير النهارده، جرّب بكرة', 429);
    const due = await tx.educationPartnerCommission.findMany({
      where: { companyId, partnerId, status: 'OPEN', availableAt: { lte: now } },
      select: { amount: true },
    });
    const amount = round2(due.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
    if (amount <= 0) throw new PartnerLedgerError('مفيش مبلغ مستحق دلوقتي');
    return tx.educationPartnerPayoutRequest.create({ data: { companyId, partnerId, amount, ...target } });
  });
}

async function closeRequest(prisma, { companyId, partnerId, data, now }) {
  return prisma.$transaction(async (tx) => {
    await lockCompany(tx, companyId);
    const pending = await findPending(tx, companyId, partnerId);
    if (!pending) throw new PartnerLedgerError('مفيش طلب صرف مفتوح', 404);
    return tx.educationPartnerPayoutRequest.update({ where: { id: pending.id }, data: { ...data, decidedAt: now } });
  });
}

const cancelRequest = (prisma, { companyId, partnerId, now = new Date() }) =>
  closeRequest(prisma, { companyId, partnerId, now, data: { status: 'CANCELLED' } });

async function rejectRequest(prisma, { companyId, partnerId, reason, actorId, now = new Date() }) {
  const text = String(reason ?? '').trim().slice(0, 300);
  if (!text) throw new PartnerLedgerError('اكتب سبب الرفض');
  return closeRequest(prisma, { companyId, partnerId, now, data: { status: 'REJECTED', reason: text, decidedById: actorId || null } });
}

/** What the partner sees: the open request, or a refusal nothing came after, and the account to offer again. */
async function requestForPartner(prisma, { companyId, partnerId }) {
  const [latest, last, payout] = await Promise.all([
    prisma.educationPartnerPayoutRequest.findFirst({ where: { companyId, partnerId }, orderBy: { createdAt: 'desc' } }),
    prisma.educationPartnerPayoutRequest.findFirst({
      where: { companyId, partnerId, status: { not: 'CANCELLED' } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.educationPartnerPayout.findFirst({ where: { companyId, partnerId }, orderBy: { paidAt: 'desc' }, select: { paidAt: true } }),
  ]);
  const refusedSincePayout = latest?.status === 'REJECTED' && !(payout && new Date(payout.paidAt) > new Date(latest.decidedAt));
  return {
    payoutRequest: latest?.status === 'PENDING' || refusedSincePayout ? publicRequest(latest) : null,
    lastAccount: last ? { method: last.method, account: last.account } : null,
  };
}

/** What staff see: the open request, and whether the account differs from the one paid before. */
async function requestForStaff(prisma, { companyId, partnerId }) {
  const pending = await findPending(prisma, companyId, partnerId);
  if (!pending) return null;
  const paid = await prisma.educationPartnerPayoutRequest.findFirst({
    where: { companyId, partnerId, status: 'PAID' },
    orderBy: { decidedAt: 'desc' },
  });
  const accountChanged = Boolean(paid && pending.account && (paid.account !== pending.account || paid.method !== pending.method));
  return { ...publicRequest(pending), accountChanged };
}

/** { [partnerId]: { amount, createdAt } } of a company's open requests. */
async function pendingByPartner(prisma, companyId) {
  const rows = await prisma.educationPartnerPayoutRequest.findMany({
    where: { companyId, status: 'PENDING' },
    select: { partnerId: true, amount: true, createdAt: true },
  });
  return Object.fromEntries(rows.map((r) => [r.partnerId, { amount: r.amount, createdAt: r.createdAt }]));
}

module.exports = {
  publicRequest,
  requestPayout,
  cancelRequest,
  rejectRequest,
  requestForPartner,
  requestForStaff,
  pendingByPartner,
};
