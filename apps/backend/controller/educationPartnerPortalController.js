const { getSharedPrismaClient } = require('../services/sharedDatabase');
const ledger = require('../services/educationPartners/partnerLedger');

/**
 * What a partner sees from their private link, without signing in: their own
 * students (first name only), commissions, payouts and the upcoming Demo Days
 * they can share with their code. Nothing about other partners or payments.
 */
const getPortal = async (req, res) => {
  try {
    const token = String(req.params.token || '');
    if (token.length < 20 || token.length > 64) {
      return res.status(404).json({ success: false, error: 'الرابط غير صالح' });
    }
    const prisma = getSharedPrismaClient();
    const access = await prisma.educationPartnerAccess.findUnique({ where: { token } });
    if (!access || access.revokedAt) return res.status(404).json({ success: false, error: 'الرابط غير صالح' });
    const { companyId, partnerId } = access;

    const partner = await prisma.educationPartner.findFirst({ where: { id: partnerId, companyId } });
    if (!partner) return res.status(404).json({ success: false, error: 'الرابط غير صالح' });

    try {
      await ledger.syncCompanyCommissions(prisma, companyId);
    } catch (error) {
      console.error('[EDU-PARTNER-PORTAL] sync failed:', companyId, error.message);
    }

    const now = new Date();
    const [company, links, commissions, payouts, balances, demoDays, coupon] = await Promise.all([
      prisma.company.findUnique({ where: { id: companyId }, select: { name: true } }),
      prisma.educationPartnerStudent.findMany({
        where: { companyId, partnerId },
        orderBy: { attributedAt: 'desc' },
        take: 500,
      }),
      prisma.educationPartnerCommission.findMany({
        where: { companyId, partnerId, status: { not: 'CANCELLED' } },
        orderBy: { createdAt: 'desc' },
        take: 300,
        select: { id: true, entryType: true, amount: true, status: true, availableAt: true, paidAt: true, createdAt: true, studentId: true },
      }),
      prisma.educationPartnerPayout.findMany({
        where: { companyId, partnerId },
        orderBy: { paidAt: 'desc' },
        take: 100,
        select: { id: true, amount: true, method: true, paidAt: true },
      }),
      ledger.partnerBalances(prisma, companyId, { now }),
      prisma.educationDemoDay.findMany({
        where: { companyId, scheduledAt: { gte: now }, status: { notIn: ['CANCELLED', 'COMPLETED'] } },
        orderBy: { scheduledAt: 'asc' },
        take: 10,
        select: { id: true, title: true, scheduledAt: true },
      }),
      partner.couponId
        ? prisma.educationCoupon.findFirst({ where: { id: partner.couponId, companyId }, select: { code: true, isActive: true } })
        : null,
    ]);

    const studentIds = [...new Set([...links.map((l) => l.studentId), ...commissions.map((c) => c.studentId).filter(Boolean)])];
    const students = studentIds.length
      ? await prisma.educationStudent.findMany({
          where: { companyId, id: { in: studentIds } },
          select: { id: true, firstName: true, isActive: true },
        })
      : [];
    // A student converted from a booking has the whole name in firstName.
    const firstName = new Map(students.map((s) => [s.id, String(s.firstName || '').trim().split(/\s+/)[0]]));
    const active = new Map(students.map((s) => [s.id, s.isActive]));

    res.json({
      success: true,
      data: {
        companyName: company?.name || null,
        partner: {
          name: partner.name,
          kind: partner.kind,
          code: partner.code,
          commissionType: partner.commissionType,
          commissionValue: partner.commissionValue,
          contractStatus: partner.contractStatus,
          contractEnd: partner.contractEnd,
          isActive: partner.isActive,
          couponCode: coupon?.isActive ? coupon.code : null,
        },
        balance: balances[partnerId] || { due: 0, pending: 0, earned: 0, paid: 0, students: 0 },
        students: links
          .filter((l) => firstName.has(l.studentId))
          .map((l) => ({ firstName: firstName.get(l.studentId), linkedAt: l.attributedAt, channel: l.channel, isActive: active.get(l.studentId) })),
        commissions: commissions.map((c) => ({
          id: c.id,
          entryType: c.entryType,
          amount: c.amount,
          status: c.status,
          availableAt: c.availableAt,
          paidAt: c.paidAt,
          createdAt: c.createdAt,
          studentFirstName: c.studentId ? firstName.get(c.studentId) || null : null,
        })),
        payouts,
        demoDays,
      },
    });
  } catch (error) {
    console.error('[EDU-PARTNER-PORTAL] failed:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ، حاول مرة أخرى' });
  }
};

module.exports = { getPortal };
