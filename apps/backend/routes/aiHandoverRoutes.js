const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../utils/verifyToken');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const {
  getHandoverPageContext,
  saveHandoverSettings,
  validateHandoverSettings,
} = require('../services/handoverSettingsService');
const handoverNotifier = require('../services/handoverNotifier');
const { getAlertTemplateStatus, submitAlertTemplate } = require('../services/whatsapp/agentAlertTemplate');
const { alertNewOrder } = require('../services/orderStatusAlertService');

const SETTINGS_ROLES = new Set(['SUPER_ADMIN', 'AI_SERVICE', 'OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER']);

function hasSettingsAccess(user) {
  if (!user) return false;
  const role = String(user.role || '').trim().toUpperCase();
  if (SETTINGS_ROLES.has(role)) return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes('settings.manage') || perms.includes('ai.agents.manage');
}

function resolveCompanyId(req) {
  return req.user?.companyId || req.headers['x-company-id'] || req.body?.companyId || null;
}

router.use(authenticateToken);

// GET /api/v1/ai-handover/settings
router.get('/settings', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, message: 'companyId is required' });
    if (!hasSettingsAccess(req.user)) {
      return res.status(403).json({ success: false, message: 'غير مصرح لك بعرض إعدادات التصعيد' });
    }
    const [context, alertTemplate] = await Promise.all([
      getHandoverPageContext(companyId),
      getAlertTemplateStatus(companyId).catch(() => null),
    ]);
    return res.json({
      success: true,
      data: context.settings,
      meta: { teamUsers: context.teamUsers, channels: context.channels, alertTemplate },
    });
  } catch (error) {
    console.error('❌ [AI-HANDOVER] GET settings failed:', error);
    return res.status(500).json({ success: false, message: 'Failed to load handover settings' });
  }
});

// PUT /api/v1/ai-handover/settings
router.put('/settings', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, message: 'companyId is required' });
    if (!hasSettingsAccess(req.user)) {
      return res.status(403).json({ success: false, message: 'غير مصرح لك بتعديل إعدادات التصعيد' });
    }
    const validation = validateHandoverSettings(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ success: false, message: validation.message });
    }
    const userIdentifier = req.user?.id || req.user?.email || 'system';
    const saved = await saveHandoverSettings(companyId, req.body, userIdentifier);
    return res.json({ success: true, message: 'تم حفظ إعدادات التصعيد', data: saved });
  } catch (error) {
    console.error('❌ [AI-HANDOVER] PUT settings failed:', error);
    return res.status(500).json({ success: false, message: 'Failed to save handover settings' });
  }
});

// POST /api/v1/ai-handover/alert-template — submit for Meta review, or refresh its status
router.post('/alert-template', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, message: 'companyId is required' });
    if (!hasSettingsAccess(req.user)) {
      return res.status(403).json({ success: false, message: 'غير مصرح' });
    }
    const result = await submitAlertTemplate(companyId);
    if (!result.ok) return res.status(400).json({ success: false, message: result.message });
    return res.json({ success: true, data: { status: result.status } });
  } catch (error) {
    console.error('❌ [AI-HANDOVER] alert-template failed:', error.message);
    return res.status(502).json({ success: false, message: 'ميتا ما قبلتش القالب، جرّب تاني' });
  }
});

// POST /api/v1/ai-handover/test
router.post('/test', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, message: 'companyId is required' });
    if (!hasSettingsAccess(req.user)) {
      return res.status(403).json({ success: false, message: 'غير مصرح' });
    }
    const result = await handoverNotifier.deliver({
      companyId,
      kind: 'escalation',
      title: 'رسالة تجريبية — تصعيد المحادثات',
      body: 'لو وصلتك الرسالة دي يبقى إعدادات المستلمين شغالة.',
      log: false,
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [AI-HANDOVER] test failed:', error);
    return res.status(500).json({ success: false, message: 'Failed to send test notification' });
  }
});

// POST /api/v1/ai-handover/notify-question — called by the AI service after
// knowledge_ask_merchant inserts a pending question.
router.post('/notify-question', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const questionId = String(req.body?.questionId || '').trim();
    if (!companyId || !questionId) {
      return res.status(400).json({ success: false, message: 'companyId and questionId are required' });
    }
    if (!hasSettingsAccess(req.user)) {
      return res.status(403).json({ success: false, message: 'غير مصرح' });
    }
    const result = await handoverNotifier.notifyKnowledgeQuestion({
      companyId,
      questionId,
      question: req.body?.question || '',
      conversationId: req.body?.conversationId || null,
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [AI-HANDOVER] notify-question failed:', error);
    return res.status(500).json({ success: false, message: 'Failed to notify knowledge question' });
  }
});

// POST /api/v1/ai-handover/notify-new-order — called by the AI service after
// order_create_pending registers a new PENDING order from a customer conversation.
router.post('/notify-new-order', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const orderNumber = String(req.body?.orderNumber || '').trim();
    if (!companyId || !orderNumber) {
      return res.status(400).json({ success: false, message: 'companyId and orderNumber are required' });
    }
    if (!hasSettingsAccess(req.user)) {
      return res.status(403).json({ success: false, message: 'غير مصرح' });
    }
    const prisma = getSharedPrismaClient();
    const order = await prisma.order.findFirst({
      where: { companyId, orderNumber },
      include: { orderItems: true },
    });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const result = await alertNewOrder({
      companyId,
      order,
      orderId: order.id,
      source: String(req.body?.source || 'conversation').trim() || 'conversation',
      prisma,
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [AI-HANDOVER] notify-new-order failed:', error);
    return res.status(500).json({ success: false, message: 'Failed to notify new order' });
  }
});

// GET /api/v1/ai-handover/events
router.get('/events', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, message: 'companyId is required' });
    if (!hasSettingsAccess(req.user)) {
      return res.status(403).json({ success: false, message: 'غير مصرح' });
    }
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const prisma = getSharedPrismaClient();
    const events = await prisma.activityLog.findMany({
      where: {
        companyId,
        action: {
          in: ['AI_KNOWLEDGE_QUESTION_NOTIFIED', 'AI_KNOWLEDGE_ANSWER_CAPTURED', 'AI_HANDOVER_ESCALATED', 'AGENT_HUMAN_ESCALATION'],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { id: true, action: true, description: true, metadata: true, targetId: true, createdAt: true },
    });
    return res.json({ success: true, data: events });
  } catch (error) {
    console.error('❌ [AI-HANDOVER] events failed:', error);
    return res.status(500).json({ success: false, message: 'Failed to load handover events' });
  }
});

module.exports = router;
