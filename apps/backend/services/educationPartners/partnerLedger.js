/**
 * Database side of education partner commissions: bring the ledger in line
 * with the payments, pay partners out, and link students to partners.
 * Every write for one company runs under one advisory lock, so the scheduled
 * pass and a manager's screen can never write the same commission twice.
 */
const rules = require('./commissionRules');
const { autoAttributeStudents } = require('./autoAttribution');
const { recordPartnerPayoutInTx } = require('../educationFinancialIntegrationService');

const LOCK_PREFIX = 'edu-partner-ledger:';

async function lockCompany(tx, companyId) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_PREFIX + companyId}))`;
}

async function loadPartnerSettings(db, companyId) {
  const company = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  return rules.readPartnerSettings(company?.settings);
}

/**
 * Create the missing EARNING and ADJUSTMENT rows for one company.
 * Safe to run any number of times: it only writes what the ledger lacks.
 */
async function syncCompanyCommissions(prisma, companyId, { now = new Date() } = {}) {
  return prisma.$transaction(
    async (tx) => {
      await lockCompany(tx, companyId);
      const settings = await loadPartnerSettings(tx, companyId);

      const partners = await tx.educationPartner.findMany({ where: { companyId } });
      const linked = await autoAttributeStudents(tx, companyId, partners);
      const [links, entries] = await Promise.all([
        tx.educationPartnerStudent.findMany({
          where: { companyId },
          select: { studentId: true, partnerId: true, attributedAt: true },
        }),
        tx.educationPartnerCommission.findMany({
          where: { companyId },
          select: {
            paymentId: true, partnerId: true, studentId: true, entryType: true, status: true,
            amount: true, baseAmount: true, commissionType: true, commissionValue: true, availableAt: true,
          },
        }),
      ]);
      if (links.length === 0 && entries.length === 0) return { created: 0, checked: 0, linked };
      const students = links.map((l) => ({ id: l.studentId, partnerId: l.partnerId, partnerAttributedAt: l.attributedAt }));

      const partnerById = new Map(partners.map((p) => [p.id, p]));
      const studentById = new Map(students.map((s) => [s.id, s]));
      const entriesByPayment = new Map();
      for (const e of entries) {
        if (!entriesByPayment.has(e.paymentId)) entriesByPayment.set(e.paymentId, []);
        entriesByPayment.get(e.paymentId).push(e);
      }

      const or = [];
      if (students.length) or.push({ studentId: { in: students.map((s) => s.id) } });
      if (entriesByPayment.size) or.push({ id: { in: [...entriesByPayment.keys()] } });
      const payments = await tx.educationPayment.findMany({
        where: { companyId, OR: or },
        select: {
          id: true, studentId: true, amount: true, reversedAmount: true,
          status: true, source: true, paidAt: true,
        },
      });

      const toCreate = [];
      for (const payment of payments) {
        const student = payment.studentId ? studentById.get(payment.studentId) : null;
        const partner = student ? partnerById.get(student.partnerId) : null;
        const entry = rules.planPaymentEntry({
          payment,
          student,
          partner,
          entries: entriesByPayment.get(payment.id) || [],
          holdDays: settings.holdDays,
          now,
        });
        if (entry) toCreate.push({ status: 'OPEN', ...entry, companyId });
      }
      if (toCreate.length) await tx.educationPartnerCommission.createMany({ data: toCreate });
      return { created: toCreate.filter((e) => e.status === 'OPEN').length, checked: payments.length, linked };
    },
    { timeout: 60000, maxWait: 15000 }
  );
}

/** Totals per partner for one company: { [partnerId]: { due, pending, earned, paid, students } }. */
async function partnerBalances(prisma, companyId, { now = new Date() } = {}) {
  const [entries, payouts, studentCounts] = await Promise.all([
    prisma.educationPartnerCommission.findMany({
      where: { companyId, status: { not: 'CANCELLED' } },
      select: { partnerId: true, amount: true, status: true, availableAt: true },
    }),
    prisma.educationPartnerPayout.findMany({ where: { companyId }, select: { partnerId: true, amount: true } }),
    prisma.educationPartnerStudent.groupBy({
      by: ['partnerId'],
      where: { companyId },
      _count: { _all: true },
    }),
  ]);
  const byPartner = {};
  const bucket = (id) => (byPartner[id] = byPartner[id] || { entries: [], payouts: [], students: 0 });
  entries.forEach((e) => bucket(e.partnerId).entries.push(e));
  payouts.forEach((p) => bucket(p.partnerId).payouts.push(p));
  studentCounts.forEach((row) => {
    bucket(row.partnerId).students = row._count._all;
  });
  const result = {};
  for (const [id, data] of Object.entries(byPartner)) {
    result[id] = { ...rules.summarizeBalance(data.entries, data.payouts, now), students: data.students };
  }
  return result;
}

class PartnerLedgerError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Pay a partner everything due now (deductions included) in one payout. */
async function createPayout(prisma, { companyId, partnerId, method, reference, notes, actorId, now = new Date() }) {
  return prisma.$transaction(
    async (tx) => {
      await lockCompany(tx, companyId);
      const partner = await tx.educationPartner.findFirst({ where: { id: partnerId, companyId }, select: { id: true, name: true } });
      if (!partner) throw new PartnerLedgerError('الشريك غير موجود', 404);

      const due = await tx.educationPartnerCommission.findMany({
        where: { companyId, partnerId, status: 'OPEN', availableAt: { lte: now } },
        select: { id: true, amount: true },
      });
      const amount = rules.round2(due.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
      if (due.length === 0 || amount <= 0) throw new PartnerLedgerError('لا يوجد مبلغ مستحق للصرف');

      const payout = await tx.educationPartnerPayout.create({
        data: {
          companyId,
          partnerId,
          amount,
          method: method || 'CASH',
          reference: reference || null,
          notes: notes || null,
          paidAt: now,
          createdById: actorId || null,
        },
      });
      await tx.educationPartnerCommission.updateMany({
        where: { id: { in: due.map((e) => e.id) } },
        data: { status: 'PAID', payoutId: payout.id, paidAt: now },
      });
      // Paying answers the partner's open request, if there is one.
      await tx.educationPartnerPayoutRequest.updateMany({
        where: { companyId, partnerId, status: 'PENDING' },
        data: { status: 'PAID', payoutId: payout.id, decidedById: actorId || null, decidedAt: now },
      });
      await recordPartnerPayoutInTx(tx, {
        companyId,
        payoutId: payout.id,
        partnerName: partner.name,
        amount,
        createdById: actorId,
        date: now,
      });
      return { payout, entries: due.length };
    },
    { timeout: 30000, maxWait: 15000 }
  );
}

/**
 * Link a student to a partner, move it, or clear it. Moving or clearing an
 * existing link needs a reason; every change is logged. Commissions already
 * earned stay with the partner who earned them.
 */
async function setStudentPartner(prisma, { companyId, studentId, partnerId, channel, reason, actorId, now = new Date() }) {
  const nextPartnerId = partnerId || null;
  return prisma.$transaction(async (tx) => {
    await lockCompany(tx, companyId);
    const student = await tx.educationStudent.findFirst({ where: { id: studentId, companyId }, select: { id: true } });
    if (!student) throw new PartnerLedgerError('الطالب غير موجود', 404);
    const link = await tx.educationPartnerStudent.findUnique({
      where: { companyId_studentId: { companyId, studentId } },
    });
    const view = (row) => ({
      studentId,
      partnerId: row?.partnerId || null,
      partnerAttributedAt: row?.attributedAt || null,
      partnerChannel: row?.channel || null,
    });
    if ((link?.partnerId || null) === nextPartnerId) return { changed: false, student: view(link) };

    if (nextPartnerId) {
      const partner = await tx.educationPartner.findFirst({
        where: { id: nextPartnerId, companyId },
        select: { id: true, isActive: true },
      });
      if (!partner) throw new PartnerLedgerError('الشريك غير موجود', 404);
      if (!partner.isActive) throw new PartnerLedgerError('الشريك موقوف');
    }
    const cleanReason = String(reason || '').trim();
    if (link && !cleanReason) throw new PartnerLedgerError('اكتب سبب تغيير الشريك');

    let saved = null;
    if (nextPartnerId) {
      const data = { partnerId: nextPartnerId, attributedAt: now, channel: channel || 'MANUAL' };
      saved = link
        ? await tx.educationPartnerStudent.update({ where: { id: link.id }, data })
        : await tx.educationPartnerStudent.create({ data: { ...data, companyId, studentId } });
    } else {
      await tx.educationPartnerStudent.delete({ where: { id: link.id } });
    }
    await tx.educationPartnerAttributionLog.create({
      data: {
        companyId,
        studentId,
        fromPartnerId: link?.partnerId || null,
        toPartnerId: nextPartnerId,
        channel: nextPartnerId ? channel || 'MANUAL' : null,
        reason: cleanReason || null,
        actorUserId: actorId || null,
      },
    });
    return { changed: true, student: view(saved) };
  });
}

module.exports = {
  PartnerLedgerError,
  lockCompany,
  syncCompanyCommissions,
  partnerBalances,
  createPayout,
  setStudentPartner,
  loadPartnerSettings,
};
