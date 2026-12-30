/**
 * Internal (service-token) customer write used by the ai-service agent tools.
 *
 * The agent has no tenant JWT, so phone-first lead capture is delegated to the
 * same utils the webhook hook uses — one dedupe path, one source of truth.
 */
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { upsertCustomerByPhone } = require('../utils/customerPhoneCapture');
const { ensureChatLeadRequest } = require('../services/educationChatLeadService');

/**
 * POST /api/v1/internal/customers/upsert-by-phone
 * body: { companyId, phone, name?, conversationId?, childName?, childAge?,
 *         demoDayId?, channel?, note? }
 */
async function upsertByPhone(req, res) {
  try {
    const companyId = String(req.body?.companyId || req.get('x-company-id') || '').trim();
    const phone = String(req.body?.phone || '').replace(/[^\d+]/g, '').trim();

    if (!companyId) {
      return res.status(400).json({ success: false, error: 'companyId مطلوب', code: 'COMPANY_REQUIRED' });
    }
    if (!phone) {
      return res.status(400).json({ success: false, error: 'phone مطلوب', code: 'PHONE_REQUIRED' });
    }

    const result = await upsertCustomerByPhone(getSharedPrismaClient(), {
      companyId,
      phone,
      name: req.body?.name || '',
      conversationId: req.body?.conversationId || null,
      childName: req.body?.childName || '',
      childAge: req.body?.childAge ?? null,
      demoDayId: req.body?.demoDayId || '',
      channel: req.body?.channel || 'facebook',
      note: req.body?.note || '',
    });

    if (!result.ok) {
      return res.status(400).json({
        success: false,
        error: result.code === 'INVALID_PHONE' ? 'رقم الموبايل غير صالح' : 'تعذر تسجيل الرقم',
        code: result.code,
      });
    }

    // The agent may promise a call only when the team's list really holds this customer.
    const followUp = await ensureChatLeadRequest(getSharedPrismaClient(), {
      companyId,
      phone,
      conversationId: req.body?.conversationId || null,
      customerId: result.customerId,
      channel: req.body?.channel || 'facebook',
      childName: req.body?.childName || '',
      childAge: req.body?.childAge ?? null,
    }).catch((err) => {
      console.error('❌ [INTERNAL-CUSTOMER-UPSERT] follow-up request failed:', err.message);
      return { status: 'failed' };
    });

    return res.json({ success: true, data: { ...result, followUp: followUp.status } });
  } catch (error) {
    console.error('❌ [INTERNAL-CUSTOMER-UPSERT] failed:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر تسجيل الرقم، حاول تاني', code: 'INTERNAL_ERROR' });
  }
}

module.exports = { upsertByPhone };
