const express = require('express');
const router = express.Router();
const { getSharedPrismaClient, safeQuery } = require('../services/sharedDatabase');
const BostaService = require('../services/bostaService');
const { applyCarrierStatus } = require('../services/shipping/carrierStatusSync');
const { isReplacedBostaParcel } = require('../services/shipping/bostaAccounts');

router.post('/webhook', async (req, res) => {
  try {
    const webhookData = req.body;
    const authHeader = req.headers.authorization || req.headers['Authorization'];
    const webhookToken = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : null;

    const prisma = getSharedPrismaClient();
    let companyId = null;

    if (webhookToken) {
      const company = await safeQuery(() =>
        prisma.company.findFirst({ where: { bostaWebhookToken: webhookToken }, select: { id: true, name: true } })
      , 3);

      if (!company) {
        return res.status(401).json({ error: 'Invalid token', code: 'INVALID_TOKEN' });
      }
      companyId = company.id;
    } else {
      // 🔐 بدون توكن لا نعرف المستأجر — في الإنتاج نرفض بدل تعديل شحنة أي شركة (CWE-306/639).
      // في التطوير/الاختبار نسمح مع تحذير عشان ما نكسرش اختبارات التكامل.
      const isProduction = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
      if (isProduction) {
        console.warn('[BOSTA-WEBHOOK] Rejected unsigned webhook in production (missing Authorization token).');
        return res.status(401).json({ error: 'Webhook token required', code: 'TOKEN_REQUIRED' });
      }
      console.warn('[BOSTA-WEBHOOK] Unsigned webhook accepted in non-production — tenant unknown.');
    }

    res.status(200).json({ success: true, received: true });

    const trackingNumber = webhookData.trackingNumber;
    const status = webhookData.status;

    if (!trackingNumber || !status) {
      console.warn('[BOSTA-WEBHOOK] Missing trackingNumber or status');
      return;
    }

    const bostaService = new BostaService(null, companyId);
    const mappedStatus = String(bostaService.mapStatus(status) || '').toUpperCase();

    const where = {
      trackingNumber,
      OR: [
        { carrierType: 'BOSTA' },
        { carrierType: { equals: null } },
      ],
    };
    if (companyId) where['companyId'] = companyId;

    const shipment = await safeQuery(() =>
      prisma.shipment.findFirst({ where })
    , 2);

    if (!shipment) {
      console.warn(`[BOSTA-WEBHOOK] Shipment not found for tracking: ${trackingNumber}`);
      return;
    }

    if (await isReplacedBostaParcel(prisma, shipment)) {
      console.log(`[BOSTA-WEBHOOK] Ignored ${trackingNumber}: its order was shipped again on another account`);
      return;
    }

    // نفس الفانل الموحّد: تحديث الشحنة + سجل الشحنة + مزامنة الطلب (كان البوستا
    // يحدّث الشحنة فقط فلا يُقفل الأوردر أبداً ولا يصل إشعار للعميل).
    const result = await applyCarrierStatus({
      providerKey: 'BOSTA',
      shipment,
      status: mappedStatus,
      source: 'webhook',
      notes: `تحديث آلي من بوسطة (${status})`,
      payload: { bostaStatus: status, raw: webhookData },
      companyId: shipment.companyId || companyId,
    }, prisma);

    console.log(`[BOSTA-WEBHOOK] ${result.changed ? 'Updated' : 'Ignored'} shipment ${shipment.id} (${result.reason || mappedStatus})`);
  } catch (error) {
    console.error('[BOSTA-WEBHOOK] Error:', error);
  }
});

module.exports = router;
