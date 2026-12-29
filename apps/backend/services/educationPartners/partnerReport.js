/**
 * Per-partner report for a date range: students brought, money their students
 * paid, commission earned on it (by payment date), and payouts made.
 * Due and held balances are as of now, whatever the range.
 */
const { round2 } = require('./commissionRules');
const { partnerBalances } = require('./partnerLedger');

const CHUNK = 1000;

async function paymentIdsInRange(prisma, companyId, ids, from, to) {
  const found = new Set();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const rows = await prisma.educationPayment.findMany({
      where: { companyId, id: { in: ids.slice(i, i + CHUNK) }, paidAt: { gte: from, lte: to } },
      select: { id: true },
    });
    rows.forEach((r) => found.add(r.id));
  }
  return found;
}

async function buildPartnerReport(prisma, companyId, { from, to, now = new Date() }) {
  const [partners, links, entries, payouts, balances] = await Promise.all([
    prisma.educationPartner.findMany({
      where: { companyId },
      select: { id: true, name: true, kind: true, code: true, isActive: true, contractStatus: true, contractEnd: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.educationPartnerStudent.findMany({ where: { companyId }, select: { partnerId: true, attributedAt: true } }),
    prisma.educationPartnerCommission.findMany({
      where: { companyId, status: { not: 'CANCELLED' } },
      select: { partnerId: true, paymentId: true, entryType: true, baseAmount: true, amount: true },
    }),
    prisma.educationPartnerPayout.findMany({
      where: { companyId, paidAt: { gte: from, lte: to } },
      select: { partnerId: true, amount: true },
    }),
    partnerBalances(prisma, companyId, { now }),
  ]);

  const inRange = await paymentIdsInRange(prisma, companyId, [...new Set(entries.map((e) => e.paymentId))], from, to);

  const rows = new Map(
    partners.map((p) => [
      p.id,
      { ...p, students: 0, newStudents: 0, payments: 0, collected: 0, commission: 0, paidOut: 0, due: 0, pending: 0 },
    ])
  );
  for (const link of links) {
    const row = rows.get(link.partnerId);
    if (!row) continue;
    row.students += 1;
    if (link.attributedAt >= from && link.attributedAt <= to) row.newStudents += 1;
  }
  for (const entry of entries) {
    const row = rows.get(entry.partnerId);
    if (!row || !inRange.has(entry.paymentId)) continue;
    if (entry.entryType === 'EARNING') row.payments += 1;
    row.collected += Number(entry.baseAmount) || 0;
    row.commission += Number(entry.amount) || 0;
  }
  payouts.forEach((p) => {
    const row = rows.get(p.partnerId);
    if (row) row.paidOut += Number(p.amount) || 0;
  });

  const list = [...rows.values()].map((row) => ({
    ...row,
    collected: round2(row.collected),
    commission: round2(row.commission),
    paidOut: round2(row.paidOut),
    due: balances[row.id]?.due || 0,
    pending: balances[row.id]?.pending || 0,
  }));
  const sum = (key) => round2(list.reduce((total, row) => total + row[key], 0));
  const totals = {
    students: sum('students'),
    newStudents: sum('newStudents'),
    payments: sum('payments'),
    collected: sum('collected'),
    commission: sum('commission'),
    paidOut: sum('paidOut'),
    due: sum('due'),
    pending: sum('pending'),
  };
  return { from, to, rows: list, totals };
}

module.exports = { buildPartnerReport };
