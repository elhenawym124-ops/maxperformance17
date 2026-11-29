const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../utils/verifyToken');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const {
  getSettingsPageContext,
  normalizeStatusAlertSettings,
  validateStatusAlertSettings,
  sendTestAlert,
  sendOrderAlertNow,
} = require('../services/orderStatusAlertService');

const SETTINGS_READ_ROLES = new Set([
  'SUPER_ADMIN',
  'OWNER',
  'COMPANY_ADMIN',
  'ADMIN',
  'MANAGER',
]);

const SETTINGS_WRITE_ROLES = new Set([
  'SUPER_ADMIN',
  'OWNER',
  'COMPANY_ADMIN',
  'ADMIN',
  'MANAGER',
]);

function hasOrderSettingsAccess(user, write = false) {
  if (!user) return false;
  const role = String(user.role || '').trim().toUpperCase();
  const allowedRoles = write ? SETTINGS_WRITE_ROLES : SETTINGS_READ_ROLES;
  if (allowedRoles.has(role)) return true;

  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (write) {
    return perms.includes('orders.settings.manage') || perms.includes('settings.manage');
  }
  return (
    perms.includes('orders.settings.view') ||
    perms.includes('orders.settings.manage') ||
    perms.includes('settings.manage')
  );
}

router.use(authenticateToken);

function parseCompanySettings(rawSettings) {
  if (!rawSettings) return {};
  if (typeof rawSettings === 'string') {
    try {
      const parsed = JSON.parse(rawSettings);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  return typeof rawSettings === 'object' ? rawSettings : {};
}

// GET /api/v1/order-status-alerts
router.get('/', async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID is missing from token' });
    }
    if (!hasOrderSettingsAccess(req.user, false)) {
      return res.status(403).json({ success: false, message: 'غير مصرح لك بعرض إعدادات تنبيهات الحالات' });
    }

    const prisma = getSharedPrismaClient();
    const context = await getSettingsPageContext(companyId, prisma);
    res.json({
      success: true,
      data: context.settings,
      meta: {
        statuses: context.statuses,
        teamUsers: context.teamUsers,
        channelStatus: context.channelStatus,
      },
    });
  } catch (error) {
    console.error('Error fetching status alert settings:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch status alert settings',
    });
  }
});

// PUT /api/v1/order-status-alerts
router.put('/', async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID is missing from token' });
    }
    if (!hasOrderSettingsAccess(req.user, true)) {
      return res.status(403).json({ success: false, message: 'غير مصرح لك بتعديل إعدادات تنبيهات الحالات' });
    }

    const validation = validateStatusAlertSettings(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ success: false, message: validation.message });
    }

    const prisma = getSharedPrismaClient();
    const userIdentifier = req.user?.id || req.user?.userId || req.user?.email || req.user?.name || 'system';
    const nowIso = new Date().toISOString();

    const normalized = normalizeStatusAlertSettings({
      ...req.body,
      updatedBy: userIdentifier,
      updatedAt: nowIso,
    });

    const persistUpdate = async (tx) => {
      const company = await tx.company.findUnique({
        where: { id: companyId },
        select: { settings: true },
      });

      const companySettings = parseCompanySettings(company?.settings);
      companySettings.statusAlerts = normalized;

      if (Array.isArray(companySettings.auditTrail)) {
        companySettings.auditTrail.push({
          action: 'UPDATE_STATUS_ALERT_SETTINGS',
          updatedBy: userIdentifier,
          updatedAt: nowIso,
          settings: normalized,
        });
      }

      await tx.company.update({
        where: { id: companyId },
        data: { settings: JSON.stringify(companySettings) },
      });
    };

    if (typeof prisma.$transaction === 'function') {
      await prisma.$transaction(persistUpdate);
    } else {
      await persistUpdate(prisma);
    }

    res.json({
      success: true,
      message: 'تم حفظ إعدادات تنبيهات الحالات بنجاح',
      data: normalized,
    });
  } catch (error) {
    console.error('Error updating status alert settings:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update status alert settings',
    });
  }
});

// POST /api/v1/order-status-alerts/test
router.post('/test', async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID is missing from token' });
    }
    if (!hasOrderSettingsAccess(req.user, true)) {
      return res.status(403).json({ success: false, message: 'غير مصرح لك بتشغيل اختبار تنبيهات الحالات' });
    }

    let settingsOverride = null;
    const requestedEvent = req.body?.event === 'newOrder' ? 'newOrder' : 'statusChange';
    if (req.body && typeof req.body === 'object') {
      const { event: _event, ...settingsPayload } = req.body;
      if (Object.keys(settingsPayload).length > 0) {
        const validation = validateStatusAlertSettings(settingsPayload);
        if (!validation.isValid) {
          return res.status(400).json({ success: false, message: validation.message });
        }
        settingsOverride = settingsPayload;
      }
    }

    const prisma = getSharedPrismaClient();
    const result = await sendTestAlert({
      companyId,
      user: req.user,
      settingsOverride,
      event: requestedEvent,
      prisma,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Error sending test status alert:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send test status alert',
    });
  }
});

// GET /api/v1/order-status-alerts/logs — آخر محاولات إرسال تنبيهات الطلبات (واتساب/تيليجرام)
router.get('/logs', async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID is missing from token' });
    }
    if (!hasOrderSettingsAccess(req.user, false)) {
      return res.status(403).json({ success: false, message: 'غير مصرح لك بعرض سجل تنبيهات الطلبات' });
    }

    const parsedLimit = Number(req.query?.limit);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(Math.trunc(parsedLimit), 1), 100)
      : 30;

    const prisma = getSharedPrismaClient();
    const rows = await prisma.whatsAppNotificationLog.findMany({
      where: { companyId, recipientType: 'ADMIN' },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        messageType: true,
        recipientPhone: true,
        recipientName: true,
        status: true,
        failureReason: true,
        eventType: true,
        rawEventType: true,
        orderId: true,
        createdAt: true,
      },
    });

    res.json({
      success: true,
      data: (rows || []).map((row) => ({
        id: row.id,
        channel: String(row.messageType || '').toUpperCase() === 'TELEGRAM' ? 'telegram' : 'whatsapp',
        recipient: row.recipientPhone,
        recipientName: row.recipientName || null,
        status: row.status,
        reason: row.failureReason || null,
        eventType: row.eventType,
        orderId: row.orderId || null,
        createdAt: row.createdAt,
      })),
    });
  } catch (error) {
    console.error('Error fetching order alert logs:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch order alert logs' });
  }
});

// POST /api/v1/order-status-alerts/send/:orderNumber — إرسال يدوي لتفاصيل طلب
router.post('/send/:orderNumber', async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID is missing from token' });
    }
    if (!hasOrderSettingsAccess(req.user, false)) {
      return res.status(403).json({ success: false, message: 'غير مصرح لك بإرسال تنبيهات الطلبات' });
    }

    const orderNumber = String(req.params.orderNumber || '').trim();
    if (!orderNumber) {
      return res.status(400).json({ success: false, message: 'رقم الطلب مطلوب' });
    }

    const rawChannels = req.body?.channels && typeof req.body.channels === 'object' ? req.body.channels : null;
    const channels = {
      inApp: Boolean(rawChannels?.inApp),
      whatsapp: rawChannels?.whatsapp !== undefined ? Boolean(rawChannels.whatsapp) : true,
      telegram: Boolean(rawChannels?.telegram),
    };
    if (!channels.inApp && !channels.whatsapp && !channels.telegram) {
      return res.status(400).json({ success: false, message: 'اختر قناة إرسال واحدة على الأقل' });
    }

    const prisma = getSharedPrismaClient();
    const order = await prisma.order.findFirst({
      where: { companyId, orderNumber },
      include: { orderItems: true },
    });
    const guestOrder = order
      ? null
      : await prisma.guestOrder.findFirst({ where: { companyId, orderNumber } });
    const targetOrder = order || guestOrder;

    if (!targetOrder) {
      return res.status(404).json({ success: false, message: 'الطلب غير موجود' });
    }

    const result = await sendOrderAlertNow({
      companyId,
      order: targetOrder,
      orderId: order?.id || null,
      channels,
      prisma,
      source: 'manual',
    });

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('Error sending order alert manually:', error);
    res.status(500).json({ success: false, message: 'Failed to send order alert' });
  }
});

module.exports = router;
