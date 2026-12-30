// Payout requests: the signed-in partner asks or cancels, staff refuse. Paying goes through the normal payout.
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { logEducationEvent } = require('../services/educationAuditService');
const { PartnerLedgerError } = require('../services/educationPartners/partnerLedger');
const requests = require('../services/educationPartners/payoutRequests');
const { notifyRejected } = require('../services/educationPartners/partnerMessages');

const handleError = (res, error, fallback) => {
  const known = error instanceof PartnerLedgerError;
  if (!known) console.error(`[EDU-PARTNER-REQUESTS] ${fallback}:`, error);
  const message = known ? error.message : fallback;
  return res.status(known ? error.status : 500).json({ success: false, message, error: message });
};

const audit = (event) => {
  Promise.resolve(logEducationEvent({ entityType: 'EducationPartner', ...event })).catch((error) =>
    console.error('[EDU-PARTNER-REQUESTS] audit failed:', error.message)
  );
};

/** Tell the managers inside the system; the request is saved whatever happens here. */
async function tellManagers(prisma, { companyId, partnerId, request }) {
  try {
    const notificationService = require('../services/notificationService');
    const partner = await prisma.educationPartner.findFirst({ where: { id: partnerId, companyId }, select: { name: true } });
    for (const userId of await notificationService.resolveCompanyRecipientUserIds(companyId)) {
      await notificationService.createNotification({
        companyId,
        userId,
        type: 'EDUCATION_PARTNER_PAYOUT_REQUEST',
        title: `${partner?.name || 'شريك'} طلب صرف مستحقه`,
        message: `المبلغ ${request.amount} ج.م`,
        metadata: { kind: 'education_partner_payout_request', partnerId, requestId: request.id, url: `/admin/education/partners/${partnerId}` },
      });
    }
  } catch (error) {
    console.error('[EDU-PARTNER-REQUESTS] manager notification failed:', error.message);
  }
}

const createRequest = async (req, res) => {
  const { companyId, partnerId } = req.partnerLogin;
  try {
    const prisma = getSharedPrismaClient();
    const request = await requests.requestPayout(prisma, { companyId, partnerId, method: req.body?.method, account: req.body?.account });
    audit({
      companyId, req, action: 'PARTNER_PAYOUT_REQUEST', entityId: partnerId,
      description: `الشريك طلب صرف ${request.amount} ج.م`, userRole: 'PARTNER', actorType: 'PARTNER',
    });
    await tellManagers(prisma, { companyId, partnerId, request });
    res.status(201).json({ success: true, data: requests.publicRequest(request) });
  } catch (error) {
    handleError(res, error, 'تعذر إرسال الطلب');
  }
};

const cancelRequest = async (req, res) => {
  const { companyId, partnerId } = req.partnerLogin;
  try {
    await requests.cancelRequest(getSharedPrismaClient(), { companyId, partnerId });
    audit({
      companyId, req, action: 'PARTNER_PAYOUT_REQUEST_CANCELLED', entityId: partnerId,
      description: 'الشريك ألغى طلب الصرف', userRole: 'PARTNER', actorType: 'PARTNER',
    });
    res.json({ success: true });
  } catch (error) {
    handleError(res, error, 'تعذر إلغاء الطلب');
  }
};

const rejectRequest = async (req, res) => {
  try {
    const companyId = req.user?.effectiveCompanyId || req.user?.companyId || null;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    const request = await requests.rejectRequest(prisma, {
      companyId, partnerId: req.params.id, reason: req.body?.reason, actorId: req.user?.id,
    });
    audit({
      companyId, action: 'PARTNER_PAYOUT_REQUEST_REJECTED', entityId: req.params.id,
      description: `رفض طلب صرف ${request.amount} ج.م: ${request.reason}`, userId: req.user?.id,
    });
    void notifyRejected(prisma, { companyId, request });
    res.json({ success: true, data: requests.publicRequest(request) });
  } catch (error) {
    handleError(res, error, 'تعذر رفض الطلب');
  }
};

module.exports = { createRequest, cancelRequest, rejectRequest };
