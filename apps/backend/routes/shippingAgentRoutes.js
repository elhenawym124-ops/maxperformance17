const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const { checkAppAccess } = require('../middleware/checkAppAccess');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { getTicketAdapter } = require('../services/shippingProviderService');
const ticketThreadService = require('../services/shipping/ticketThreadService');
const carrierTicketSyncCron = require('../cron/carrierTicketSyncCron');
const autonomousSupportService = require('../services/shipping/autonomousSupportService');
const manualTicketAdapter = require('../services/shipping/adapters/manualTicketAdapter');
const { extractVerifiedAgentIdentity, appendAgentSignature } = require('../utils/agentAttribution');

const ALLOWED_ROLES = ['OWNER', 'COMPANY_ADMIN', 'MANAGER', 'AGENT', 'SUPER_ADMIN', 'AI_SERVICE'];

function requireShippingAgentRole(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Authentication required' });
  }
  const userRole = req.user.role;
  if (ALLOWED_ROLES.includes(userRole) || req.user.service === true) {
    return next();
  }
  return res.status(403).json({ success: false, error: 'Insufficient role permissions' });
}

/**
 * TURBO is the only carrier with a live messaging adapter today. DEMO answers with
 * canned data. Everything else resolves to the manual adapter, which reports
 * `supported: false` — replying there used to look successful while nothing was sent.
 */
function resolveTicketAdapter(providerKey) {
  const adapter = getTicketAdapter({ providerKey });
  return { adapter, supported: adapter !== manualTicketAdapter };
}

/** Fire-and-forget realtime hint; never blocks or fails the HTTP response. */
function notifyInbox(companyId, eventName, payload) {
  try {
    const socketService = require('../services/socketService');
    if (typeof socketService.emitToCompany === 'function') {
      socketService.emitToCompany(companyId, eventName, payload);
    }
  } catch (err) {
    console.warn('[SHIPPING-AGENT-ROUTE] socket notify failed:', err.message);
  }
}

// Global middlewares for shipping agent router (multi-carrier: unlocked for any shipping or store app)
router.use(verifyToken.authenticateToken);
router.use(requireShippingAgentRole);
router.use(checkAppAccess('order-shipping-hub'));

/**
 * GET /api/v1/shipping-agent/threads
 * List threads for current user company
 */
router.get('/threads', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const { status, unreadOnly, limit, cursor, search, providerKey } = req.query;
    const result = await ticketThreadService.listThreads(companyId, {
      status,
      unreadOnly,
      limit,
      cursor,
      search,
      providerKey,
    });

    let providers = [];
    try {
      const rows = await getSharedPrismaClient().carrierTicket.groupBy({
        by: ['providerKey'],
        where: { companyId },
        _count: { _all: true },
      });
      providers = rows.map((row) => ({ providerKey: row.providerKey, count: row._count?._all || 0 }));
    } catch (groupErr) {
      console.warn('[SHIPPING-AGENT-ROUTE] provider list failed:', groupErr.message);
    }

    return res.json({ ...result, providers });
  } catch (err) {
    console.error('[SHIPPING-AGENT-ROUTE] Error listing threads:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/v1/shipping-agent/threads/:id
 * Get thread details, latest 50 messages, linked order/shipment and reply capability
 */
router.get('/threads/:id', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const { id } = req.params;
    const result = await ticketThreadService.getThread(companyId, id);
    if (!result.success) {
      return res.status(result.status || 404).json(result);
    }

    const { supported } = resolveTicketAdapter(result.thread.providerKey);
    // No reply API (e.g. Mega): hand the merchant the carrier's own support number instead.
    let supportContact = null;
    if (!supported && result.thread.providerKey) {
      try {
        const carrier = await getSharedPrismaClient().shippingCompany.findFirst({
          where: { companyId, providerKey: String(result.thread.providerKey).toUpperCase() },
          select: { name: true, phone: true },
        });
        if (carrier?.phone && String(carrier.phone).trim()) {
          supportContact = { name: carrier.name || null, phone: String(carrier.phone).trim() };
        }
      } catch (contactErr) {
        console.warn('[SHIPPING-AGENT-ROUTE] carrier support contact lookup failed:', contactErr.message);
      }
    }
    return res.json({
      ...result,
      capabilities: {
        canReply: supported && result.thread.status !== 'CLOSED',
        canSync: supported,
        canClose: result.thread.status !== 'CLOSED',
        reason: supported ? null : 'PROVIDER_UNSUPPORTED',
        supportContact,
      },
    });
  } catch (err) {
    console.error('[SHIPPING-AGENT-ROUTE] Error fetching thread:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/v1/shipping-agent/threads/:id/read
 * Persist the read state so the unread counter survives a refresh
 */
router.post('/threads/:id/read', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const thread = await getSharedPrismaClient().carrierTicket.findFirst({
      where: { id: req.params.id, companyId },
      select: { id: true },
    });
    if (!thread) {
      return res.status(404).json({ success: false, error: 'المحادثة غير موجودة' });
    }
    await ticketThreadService.markRead(companyId, thread.id);
    notifyInbox(companyId, 'carrier:ticket:read', { threadId: thread.id });
    return res.json({ success: true, unreadCount: 0 });
  } catch (err) {
    console.error('[SHIPPING-AGENT-ROUTE] Error marking thread read:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/v1/shipping-agent/threads/:id/reply
 * Send a reply to the carrier and record outbound message
 */
router.post('/threads/:id/reply', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const { id } = req.params;
    const { message } = req.body;

    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, error: 'نص الرد مطلوب' });
    }

    const threadRes = await ticketThreadService.getThread(companyId, id);
    if (!threadRes.success || !threadRes.thread) {
      return res.status(404).json({ success: false, error: 'المحادثة غير موجودة' });
    }

    const thread = threadRes.thread;

    if (thread.status === 'CLOSED') {
      return res.status(409).json({ success: false, code: 'THREAD_CLOSED', error: 'المحادثة مغلقة' });
    }

    const { adapter, supported } = resolveTicketAdapter(thread.providerKey);
    if (!supported) {
      return res.status(409).json({
        success: false,
        code: 'PROVIDER_UNSUPPORTED',
        error: 'شركة الشحن هذه غير مربوطة برد آلي — تواصل معها من قناتها الرسمية',
      });
    }

    const agentAttr = extractVerifiedAgentIdentity(req);
    const outboundMessage =
      agentAttr.isAiAgent && agentAttr.agentName
        ? appendAgentSignature(message, agentAttr.agentName)
        : String(message).trim();
    const authorName =
      agentAttr.isAiAgent && agentAttr.agentName
        ? `${agentAttr.agentName} (AI)`
        : req.user.name || 'المتجر';

    // 1) Send reply via carrier adapter — a failed send must never be recorded as sent
    let replyResult = null;
    try {
      replyResult = await adapter.reply({
        companyId,
        ticketId: thread.externalId,
        message: outboundMessage,
      });
    } catch (sendErr) {
      console.error('[SHIPPING-AGENT-ROUTE] Carrier reply threw:', sendErr.message);
      return res.status(502).json({
        success: false,
        code: 'REPLY_FAILED',
        error: sendErr.message || 'فشل إرسال الرد إلى شركة الشحن',
      });
    }

    if (!replyResult || replyResult.success !== true) {
      return res.status(502).json({
        success: false,
        code: 'REPLY_FAILED',
        error: replyResult?.error || 'شركة الشحن لم تؤكد استلام الرد',
      });
    }

    // 2) Append outbound message to local database
    const appendResult = await ticketThreadService.appendMessage(thread.id, {
      companyId,
      direction: 'OUTBOUND',
      externalId: replyResult?.externalId || `out-${Date.now()}`,
      body: outboundMessage,
      authorName,
      sentAt: new Date(),
    });

    // 3) Mark thread as read & update status
    await ticketThreadService.markRead(companyId, id);

    const prisma = getSharedPrismaClient();
    await prisma.carrierTicket.update({
      where: { id: thread.id },
      data: { status: 'RESOLVED' },
    });

    notifyInbox(companyId, 'carrier:ticket:updated', {
      threadId: thread.id,
      status: 'RESOLVED',
      direction: 'OUTBOUND',
    });

    return res.json({
      success: true,
      message: 'تم إرسال الرد بنجاح',
      sentMessage: appendResult.message,
      replyResult,
    });
  } catch (err) {
    console.error('[SHIPPING-AGENT-ROUTE] Error replying to thread:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/v1/shipping-agent/threads/:id/close
 * Close a thread
 */
router.post('/threads/:id/close', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const { id } = req.params;
    const prisma = getSharedPrismaClient();

    const thread = await prisma.carrierTicket.findFirst({
      where: { id, companyId },
    });

    if (!thread) {
      return res.status(404).json({ success: false, error: 'المحادثة غير موجودة' });
    }

    await prisma.carrierTicket.update({
      where: { id },
      data: { status: 'CLOSED' },
    });

    notifyInbox(companyId, 'carrier:ticket:updated', { threadId: id, status: 'CLOSED' });

    return res.json({ success: true, message: 'تم إغلاق المحادثة', status: 'CLOSED' });
  } catch (err) {
    console.error('[SHIPPING-AGENT-ROUTE] Error closing thread:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/v1/shipping-agent/threads/sync
 * Sync messages for one thread, or for every open thread of the company.
 * `discover: true` additionally pulls the carrier's own ticket list (TURBO only).
 *
 * NOTE: this route used to inject a hardcoded DEMO ticket into every tenant that
 * pressed the button. Demo data is now only reachable through an explicit
 * providerKey=DEMO request, never as a side effect.
 */
router.post('/threads/sync', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const { providerKey = null, code = null, threadId = null, discover = false } = req.body || {};

    if (threadId) {
      const thread = await getSharedPrismaClient().carrierTicket.findFirst({
        where: { id: threadId, companyId },
        select: { id: true },
      });
      if (!thread) {
        return res.status(404).json({ success: false, error: 'المحادثة غير موجودة' });
      }
    }

    if (discover === true) {
      const discovery = await carrierTicketSyncCron.discoverTickets({
        companyId,
        providerKey: providerKey || 'TURBO',
        limit: 10,
      });
      return res.json({ success: true, ...discovery });
    }

    const syncResult = await carrierTicketSyncCron.syncTickets({
      companyId,
      providerKey,
      code,
      threadId,
    });

    return res.json({
      success: true,
      ...syncResult,
    });
  } catch (err) {
    console.error('[SHIPPING-AGENT-ROUTE] Error syncing tickets:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/v1/shipping-agent/agents
 * Active support/shipping agents available for autonomous assignment on this company
 */
router.get('/agents', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const aiServiceAdminClient = require('../services/aiServiceAdminClient');
    const raw = await aiServiceAdminClient.listAgents(companyId, 'ACTIVE').catch(() => []);
    const list = Array.isArray(raw) ? raw : (raw?.agents || raw?.data || []);
    const agents = list
      .filter((a) => a && String(a.status || '').toUpperCase() === 'ACTIVE')
      .map((a) => ({
        id: a.id,
        name: a.name || a.id,
        role: a.role || null,
        templateSlug: a.template_slug || a.templateSlug || a.templateId || null,
      }))
      .sort((a, b) => {
        const score = (x) =>
          x.templateSlug === 'whatsapp-support-agent' ? 0
            : ['SUPPORT', 'CUSTOMER_SUPPORT', 'SHIPPING'].includes(String(x.role || '').toUpperCase()) ? 1 : 2;
        return score(a) - score(b);
      });
    return res.json({ success: true, agents });
  } catch (err) {
    return res.json({ success: true, agents: [] });
  }
});

/**
 * GET /api/v1/shipping-agent/settings
 */
router.get('/settings', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const settings = await ticketThreadService.getSettings(companyId);
    return res.json({ success: true, settings });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * PUT /api/v1/shipping-agent/settings
 */
router.put('/settings', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const body = req.body || {};
    const updates = {};

    if (typeof body.enabled === 'boolean') updates.enabled = body.enabled;
    if (typeof body.autoReply === 'boolean') updates.autoReply = body.autoReply;
    if (typeof body.autoDiscover === 'boolean') updates.autoDiscover = body.autoDiscover;
    if (typeof body.autoReturns === 'boolean') updates.autoReturns = body.autoReturns;
    if (typeof body.autoShipmentConversations === 'boolean') {
      updates.autoShipmentConversations = body.autoShipmentConversations;
    }
    if (body.autonomousAgentId !== undefined) {
      updates.autonomousAgentId = body.autonomousAgentId ? String(body.autonomousAgentId).trim() : null;
    }
    if (Array.isArray(body.autoReplyIntents)) {
      const allowed = ['ADDRESS', 'APPOINTMENT', 'POSTPONE_CONFIRM', 'RETURN_CHECK'];
      updates.autoReplyIntents = body.autoReplyIntents.filter((intent) => allowed.includes(intent));
    }
    if (body.maxPerRun !== undefined) {
      const maxPerRun = Number(body.maxPerRun);
      if (!Number.isFinite(maxPerRun) || maxPerRun < 1 || maxPerRun > 100) {
        return res.status(400).json({ success: false, error: 'maxPerRun يجب أن يكون بين 1 و 100' });
      }
      updates.maxPerRun = Math.floor(maxPerRun);
    }
    if (body.cancelMaxTotal !== undefined) {
      if (body.cancelMaxTotal === null || body.cancelMaxTotal === '') {
        updates.cancelMaxTotal = null;
      } else {
        const val = Number(body.cancelMaxTotal);
        if (!Number.isFinite(val) || val < 0) {
          return res.status(400).json({ success: false, error: 'cancelMaxTotal يجب أن يكون رقماً موجباً أو 0' });
        }
        updates.cancelMaxTotal = val;
      }
    }
    if (body.cancelDailyLimit !== undefined) {
      if (body.cancelDailyLimit === null || body.cancelDailyLimit === '') {
        updates.cancelDailyLimit = null;
      } else {
        const val = Number(body.cancelDailyLimit);
        if (!Number.isFinite(val) || val < 0 || val > 500) {
          return res.status(400).json({ success: false, error: 'cancelDailyLimit يجب أن يكون بين 0 و 500' });
        }
        updates.cancelDailyLimit = Math.floor(val);
      }
    }

    const updated = await ticketThreadService.updateSettings(companyId, updates);
    return res.json({ success: true, settings: updated });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/v1/shipping-agent/run-autonomous
 * Run one guarded autonomous support cycle immediately (returns + carrier tickets + shipment conversations)
 */
router.post('/run-autonomous', async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const { discover } = req.body || {};
    if (discover === true) {
      const prisma = getSharedPrismaClient();
      const comp = prisma.company?.findUnique
        ? await prisma.company
            .findUnique({
              where: { id: companyId },
              select: { turboApiKey: true, turboMainClientCode: true, turboEnabled: true },
            })
            .catch(() => null)
        : null;
      const hasTurbo = !comp || Boolean((comp.turboApiKey || comp.turboMainClientCode) && comp.turboEnabled !== false);
      if (hasTurbo) {
        await carrierTicketSyncCron.discoverTickets({ companyId, providerKey: 'TURBO', limit: 15 }).catch(() => null);
      }
    }
    const result = await autonomousSupportService.runCompanyCycle(companyId, {
      force: true,
      manual: true,
    });
    return res.json(result);
  } catch (err) {
    console.error('[SHIPPING-AGENT-ROUTE] Error running autonomous support:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
