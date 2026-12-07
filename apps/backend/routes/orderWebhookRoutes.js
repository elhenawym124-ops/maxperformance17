const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const verifyToken = require('../utils/verifyToken');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const orderWebhookService = require('../services/orderWebhookService');

// Apply authentication + management authorization to all webhook management endpoints
const requireWebhookAccess = verifyToken.requireRole(
  ['OWNER', 'COMPANY_ADMIN'],
  'settings.manage',
);

const forbidScopedUserKeyMutation = (req, res, next) => {
  if (req.user?.permissionMode === 'SCOPED') {
    return res.status(403).json({
      success: false,
      code: 'SCOPED_KEY_FORBIDDEN',
      message: 'لا يمكن لمفتاح مقيّد الصلاحيات تعديل إعدادات الويب هوك',
    });
  }
  return next();
};

const getEffectiveCompanyId = (req) => {
  return req.user?.effectiveCompanyId || req.user?.companyId;
};

const requireCompany = (req, res, next) => {
  if (!getEffectiveCompanyId(req)) {
    return res.status(403).json({ success: false, error: 'معرف الشركة مطلوب' });
  }
  return next();
};

router.use(verifyToken.authenticateToken, verifyToken.requireCompanyAccess, requireCompany, requireWebhookAccess);

// ── GET /api/v1/order-webhooks/topics ───────────────────────────────────
router.get('/topics', (_req, res) => {
  res.json({ success: true, data: orderWebhookService.WEBHOOK_TOPICS });
});

// ── GET /api/v1/order-webhooks ──────────────────────────────────────────
// List all webhook configurations for the current company (secret ALWAYS masked)
router.get('/', async (req, res) => {
  try {
    const companyId = getEffectiveCompanyId(req);
    const data = await orderWebhookService.listWebhookConfigs(companyId);
    res.json({ success: true, data });
  } catch (error) {
    console.error('❌ [ORDER-WEBHOOK-ROUTES] GET / error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ── POST /api/v1/order-webhooks/generate-secret ────────────────────────
// Generate a new secure secret
router.post('/generate-secret', forbidScopedUserKeyMutation, (req, res) => {
  try {
    const secret = orderWebhookService.generateSecret();
    res.json({ success: true, data: { secret } });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ── POST /api/v1/order-webhooks ─────────────────────────────────────────
// Create a new webhook configuration (secret shown once in response)
router.post('/', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const companyId = getEffectiveCompanyId(req);
    const { url, secret, name, events, isActive, includeFields, filters } = req.body || {};
    const created = await orderWebhookService.createWebhookConfig({
      companyId,
      url,
      secret,
      name,
      events,
      isActive,
      includeFields,
      filters,
    });
    res.status(201).json({
      success: true,
      message: 'تم إضافة الويب هوك بنجاح — احفظ مفتاح التوقيع الآن فلن يُعرض مرة أخرى',
      data: created,
    });
  } catch (error) {
    console.error('❌ [ORDER-WEBHOOK-ROUTES] POST / error:', error.message);
    res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

// ── POST /api/v1/order-webhooks/:id/rotate-secret ───────────────────────
// Rotate signing secret and return the new secret once
router.post('/:id/rotate-secret', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const companyId = getEffectiveCompanyId(req);
    const updated = await orderWebhookService.rotateWebhookSecret({ companyId, id: req.params.id });
    if (!updated) {
      return res.status(404).json({ success: false, error: 'الويب هوك غير موجود' });
    }
    return res.json({
      success: true,
      message: 'تم تدوير مفتاح التوقيع — انسخه الآن فلن يُعرض مرة أخرى',
      data: updated,
    });
  } catch (error) {
    console.error('❌ [ORDER-WEBHOOK-ROUTES] POST /:id/rotate-secret error:', error.message);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ── PUT /api/v1/order-webhooks/:id ──────────────────────────────────────
// Update an existing webhook configuration (never exposes raw secret)
router.put('/:id', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const companyId = getEffectiveCompanyId(req);
    const { url, secret, name, events, isActive, includeFields, filters } = req.body || {};
    const updated = await orderWebhookService.updateWebhookConfig({
      companyId,
      id: req.params.id,
      url,
      secret,
      name,
      events,
      isActive,
      includeFields,
      filters,
    });
    if (!updated) {
      return res.status(404).json({ success: false, error: 'الويب هوك غير موجود' });
    }
    res.json({
      success: true,
      message: 'تم تحديث الويب هوك بنجاح',
      data: updated,
    });
  } catch (error) {
    console.error('❌ [ORDER-WEBHOOK-ROUTES] PUT /:id error:', error.message);
    res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

// ── DELETE /api/v1/order-webhooks/:id ───────────────────────────────────
// Delete a webhook configuration
router.delete('/:id', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const companyId = getEffectiveCompanyId(req);
    await orderWebhookService.deleteWebhookConfig({ companyId, id: req.params.id });
    res.json({ success: true, message: 'تم حذف الويب هوك بنجاح' });
  } catch (error) {
    console.error('❌ [ORDER-WEBHOOK-ROUTES] DELETE /:id error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ── POST /api/v1/order-webhooks/:id/rotate-secret ───────────────────────
// Rotate signing secret immediately and reveal the new secret once
router.post('/:id/rotate-secret', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const companyId = getEffectiveCompanyId(req);
    const rotated = await orderWebhookService.rotateWebhookSecret({
      companyId,
      id: req.params.id,
    });
    if (!rotated) {
      return res.status(404).json({ success: false, error: 'الويب هوك غير موجود' });
    }
    res.json({
      success: true,
      message: 'تم تدوير مفتاح التوقيع بنجاح — احفظه الآن فلن يُعرض مرة أخرى',
      data: rotated,
    });
  } catch (error) {
    console.error('❌ [ORDER-WEBHOOK-ROUTES] POST /:id/rotate-secret error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ── POST /api/v1/order-webhooks/:id/test ────────────────────────────────
// Send a test ping payload to verify webhook endpoint and signature
router.post('/:id/test', forbidScopedUserKeyMutation, async (req, res) => {
  try {
    const companyId = getEffectiveCompanyId(req);
    const { id } = req.params;

    const result = await orderWebhookService.testWebhook(id, companyId);

    res.json({
      success: true,
      message: result.isSuccess ? 'تم اختبار الويب هوك واستلام الرد بنجاح' : 'تم إرسال الطلب ولكن حدث خطأ في الرد',
      data: result,
    });
  } catch (error) {
    console.error('❌ [ORDER-WEBHOOK-ROUTES] POST /:id/test error:', error.message);
    res.status(400).json({ success: false, error: error.message });
  }
});

// ── GET /api/v1/order-webhooks/:id/logs ─────────────────────────────────
// Get recent delivery logs for a specific webhook
router.get('/:id/logs', async (req, res) => {
  try {
    const companyId = getEffectiveCompanyId(req);
    const { id } = req.params;
    const limit = Math.min(100, parseInt(req.query.limit, 10) || 30);

    await orderWebhookService.ensureTablesExist();
    const prisma = getSharedPrismaClient();

    let logs = [];
    try {
      logs = await prisma.orderWebhookLog.findMany({
        where: { webhookId: id, companyId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
    } catch (_) {
      logs = await prisma.$queryRawUnsafe(`
        SELECT * FROM "order_webhook_logs"
        WHERE "webhookId" = $1 AND "companyId" = $2
        ORDER BY "createdAt" DESC
        LIMIT $3
      `, id, companyId, limit);
    }

    res.json({
      success: true,
      data: logs,
    });
  } catch (error) {
    console.error('❌ [ORDER-WEBHOOK-ROUTES] GET /:id/logs error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
