/**
 * Agency Archive ↔ Finance Guard
 *
 * المشكلة: أرشيف الوكالة بيحذف السجلات نهائيًا بعد 30 يوم. لو السجل فيه دفعة
 * اتحصّلت فعلاً وفلوسها لسه في الخزينة، الحذف بيسيب فلوس بلا مصدر (مين دفع؟).
 *
 * الحل: قبل أي حذف نهائي، نحسب الدفعات اللي ليها رصيد صافي ≠ 0 في
 * financial_postings، ونمنع حذف السجلات اللي فيها الدفعات دي.
 *
 * فشل الاستعلام = نحمي كل حاجة (fail-safe): التنظيف يتأجل، الفلوس ما تضيعش.
 */

const agencyArchive = require('./agencyArchiveService');

const SOURCE_COLLECTION = 'AGENCY_CLIENT_PAYMENT';
const SOURCE_REVERSAL = 'AGENCY_PAYMENT_REVERSAL';
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

/**
 * @param {object} prisma
 * @param {string} companyId
 * @param {Array} entries سجلات الأرشيف
 * @returns {Promise<Set<string>>} paymentIds ممنوع حذفها
 */
async function collectProtectedPaymentIds(prisma, companyId, entries) {
  const paymentIds = new Set();
  for (const entry of Array.isArray(entries) ? entries : []) {
    for (const id of agencyArchive.entryPaymentIds(entry)) paymentIds.add(id);
  }
  if (paymentIds.size === 0) return new Set();

  let postings;
  try {
    postings = await prisma.financialPosting.findMany({
      where: {
        companyId,
        sourceType: { in: [SOURCE_COLLECTION, SOURCE_REVERSAL] },
        status: 'POSTED',
        sourceId: { in: [...paymentIds] },
      },
      select: { sourceType: true, sourceId: true, amount: true },
    });
  } catch (error) {
    console.warn('[agency-archive-guard] finance check failed — protecting whole archive:', error.message);
    return new Set(paymentIds);
  }

  const net = new Map();
  for (const posting of postings) {
    const amount = Number(posting.amount) || 0;
    const signed = posting.sourceType === SOURCE_COLLECTION ? amount : -amount;
    net.set(posting.sourceId, (net.get(posting.sourceId) || 0) + signed);
  }

  const protectedIds = new Set();
  for (const [id, value] of net) {
    if (round2(value) !== 0) protectedIds.add(id);
  }
  return protectedIds;
}

/**
 * تنقيح الأرشيف مع الحماية المالية — الواجهة الموحّدة لأي مسار حذف نهائي.
 * @returns {Promise<{removed:number, protectedCount:number}>}
 */
async function purgeExpiredSafely(prisma, companyId, agencyData, now = Date.now()) {
  const entries = Array.isArray(agencyData?.archive) ? agencyData.archive : [];
  if (entries.length === 0) return { removed: 0, protectedCount: 0 };

  const protectedIds = await collectProtectedPaymentIds(prisma, companyId, entries);
  const removed = agencyArchive.purgeExpired(agencyData, now, protectedIds);
  return { removed, protectedCount: protectedIds.size };
}

module.exports = {
  SOURCE_COLLECTION,
  SOURCE_REVERSAL,
  collectProtectedPaymentIds,
  purgeExpiredSafely,
};
