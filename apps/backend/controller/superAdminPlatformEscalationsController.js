const aiServiceAdminClient = require('../services/aiServiceAdminClient');
const agentStudioSessionService = require('../services/agentStudioSessionService');
const socketService = require('../services/socketService');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

async function enrichWithCompanyNames(items = []) {
  if (!Array.isArray(items) || items.length === 0) return items;
  try {
    const prisma = getSharedPrismaClient();
    const companyIds = [...new Set(items.map((i) => i.company_id).filter(Boolean))];
    if (companyIds.length === 0) return items;

    const companies = await prisma.company.findMany({
      where: { id: { in: companyIds } },
      select: { id: true, name: true },
    });
    const map = new Map(companies.map((c) => [c.id, c.name]));
    return items.map((item) => ({
      ...item,
      companyName: map.get(item.company_id) || `شركة #${String(item.company_id || '').slice(0, 8)}`,
    }));
  } catch (err) {
    console.warn('[PLATFORM-ESCALATIONS] Company enrichment failed:', err.message);
    return items;
  }
}

async function listEscalations(req, res) {
  try {
    const { status, category, verdict, companyId, search, grouped, limit, offset } = req.query || {};
    const data = await aiServiceAdminClient.listPlatformEscalations({
      status,
      category,
      verdict,
      company_id: companyId,
      search,
      grouped: grouped === 'true' || grouped === '1' ? 'true' : undefined,
      limit,
      offset,
    });
    const items = await enrichWithCompanyNames(data?.items || []);
    return res.json({
      success: true,
      data: {
        items,
        summary: data?.summary || { total: items.length, submitted: 0, answered: 0, confirmed_for_devs: 0, shipped: 0, rejected: 0 },
        grouped: data?.grouped || [],
      },
    });
  } catch (err) {
    console.error('[PLATFORM-ESCALATIONS] listEscalations error:', err.message);
    return res.status(err.statusCode || 502).json({
      success: false,
      error: err.message || 'تعذر تحميل طلبات وتقييمات المنصة',
    });
  }
}

async function triageEscalation(req, res) {
  try {
    const data = await aiServiceAdminClient.triagePlatformEscalation(req.params.id);
    const [enriched] = await enrichWithCompanyNames(data?.item ? [data.item] : []);
    return res.json({ success: true, data: enriched || data?.item });
  } catch (err) {
    console.error('[PLATFORM-ESCALATIONS] triageEscalation error:', err.message);
    return res.status(err.statusCode || 502).json({
      success: false,
      error: err.message || 'تعذر تشغيل التقييم الذكي للطلب',
    });
  }
}

async function decideEscalation(req, res) {
  try {
    const { status, platformReply, platform_reply } = req.body || {};
    const resolvedBy = req.user?.email || req.user?.username || req.user?.id || 'super_admin';
    const data = await aiServiceAdminClient.decidePlatformEscalation(req.params.id, {
      status: status || undefined,
      platform_reply: platformReply !== undefined ? platformReply : platform_reply,
      resolved_by: String(resolvedBy),
    });
    const [enriched] = await enrichWithCompanyNames(data?.item ? [data.item] : []);
    return res.json({ success: true, data: enriched || data?.item });
  } catch (err) {
    console.error('[PLATFORM-ESCALATIONS] decideEscalation error:', err.message);
    return res.status(err.statusCode || 502).json({
      success: false,
      error: err.message || 'تعذر تحديث حالة الطلب',
    });
  }
}

async function getEscalationById(req, res) {
  try {
    const id = String(req.params.id || '').trim();
    const data = await aiServiceAdminClient.getPlatformEscalation(id);
    const match = data?.item;
    if (!match) {
      return res.status(404).json({ success: false, error: 'Platform escalation not found' });
    }
    const [enriched] = await enrichWithCompanyNames([match]);
    return res.json({ success: true, data: enriched || match });
  } catch (err) {
    if (err.statusCode === 404) {
      return res.status(404).json({ success: false, error: 'Platform escalation not found' });
    }
    console.error('[PLATFORM-ESCALATIONS] getEscalationById error:', err.message);
    return res.status(err.statusCode || 502).json({
      success: false,
      error: err.message || 'تعذر تحميل تفاصيل البلاغ',
    });
  }
}

async function streamEscalations(req, res) {
  if (typeof req.setTimeout === 'function') req.setTimeout(0);
  if (typeof res.setTimeout === 'function') res.setTimeout(0);

  const ac = new AbortController();
  let closed = false;
  const closeStream = () => {
    if (closed) return;
    closed = true;
    ac.abort();
    if (!res.writableEnded) {
      try { res.end(); } catch (_) {}
    }
  };

  req.on('close', closeStream);
  process.once('SIGTERM', closeStream);
  process.once('SIGINT', closeStream);

  let reader = null;
  try {
    const upstream = await aiServiceAdminClient.streamPlatformEscalations({ signal: ac.signal });
    if (!upstream || !upstream.ok || !upstream.body) {
      const status = upstream?.status || 502;
      const errText = upstream && typeof upstream.text === 'function'
        ? await upstream.text().catch(() => '')
        : '';
      if (!res.headersSent) {
        return res.status(status).json({
          success: false,
          error: errText.slice(0, 300) || 'تعذر فتح البث الحي لتصعيدات المنصة',
        });
      }
      return closeStream();
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    reader = upstream.body.getReader();
    while (!closed && !res.writableEnded) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && !closed && !res.writableEnded) {
        res.write(Buffer.from(value));
      }
    }
  } catch (err) {
    if (!closed && err?.name !== 'AbortError') {
      console.error('[PLATFORM-ESCALATIONS] streamEscalations error:', err.message);
      if (!res.headersSent) {
        return res.status(err.statusCode || 502).json({
          success: false,
          error: err.message || 'تعذر فتح البث الحي لتصعيدات المنصة',
        });
      }
    }
  } finally {
    if (reader) {
      try { await reader.cancel(); } catch (_) {}
    }
    req.off?.('close', closeStream);
    process.off?.('SIGTERM', closeStream);
    process.off?.('SIGINT', closeStream);
    if (!res.writableEnded) {
      try { res.end(); } catch (_) {}
    }
  }
}

async function sendProactiveAgentMessage(req, res) {
  try {
    const agentId = String(req.params?.agentId || '').trim();
    const companyId = String(req.body?.companyId || '').trim();
    const message = String(req.body?.message || '').trim();
    const requestedSessionId = String(req.body?.sessionId || '').trim();
    const requestedMessageId = String(req.body?.messageId || '').trim();
    const notifyOwner = req.body?.notifyOwner !== false;
    const markEscalationsNotified = req.body?.markEscalationsNotified === true;
    const rawTitle = String(req.body?.title || '').trim();

    if (!agentId) {
      return res.status(400).json({ success: false, error: 'agentId is required' });
    }
    if (!companyId) {
      return res.status(400).json({ success: false, error: 'companyId is required' });
    }
    if (!message || message.length > 8000) {
      return res.status(400).json({ success: false, error: 'message is required (max 8000 chars)' });
    }

    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true },
    });
    if (!company) {
      return res.status(404).json({ success: false, error: 'Company not found' });
    }

    if (typeof prisma.$queryRawUnsafe === 'function') {
      const agentRows = await prisma.$queryRawUnsafe(
        'SELECT company_id FROM ai.agents WHERE id = $1 LIMIT 1',
        agentId,
      );
      if (!Array.isArray(agentRows) || agentRows.length === 0 || agentRows[0]?.company_id !== companyId) {
        return res.status(404).json({ success: false, error: 'Agent not found in target company' });
      }
    }

    const domain = `agent-profile:${agentId}`;
    let sessionId = requestedSessionId;
    let targetUserId = null;

    if (sessionId) {
      const check = await agentStudioSessionService.getSessionWithSecurityCheck(companyId, sessionId, domain);
      if (check.status === 'FORBIDDEN') {
        return res.status(403).json({ success: false, error: 'Session belongs to another company' });
      }
      if (check.status !== 'OK' || !check.session) {
        return res.status(404).json({ success: false, error: 'Agent chat session not found' });
      }
      targetUserId = check.session.userId || null;
    } else {
      const existing = await agentStudioSessionService.listSessions(companyId, domain, 1);
      if (Array.isArray(existing) && existing.length > 0) {
        sessionId = existing[0].id;
        targetUserId = existing[0].userId || null;
      } else {
        const owner = await prisma.user.findFirst({
          where: { companyId, role: { in: ['OWNER', 'COMPANY_ADMIN', 'ADMIN'] } },
          orderBy: { createdAt: 'asc' },
          select: { id: true, firstName: true, lastName: true },
        });
        targetUserId = owner?.id || null;
        sessionId = `agentchat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const managerName = [owner?.firstName, owner?.lastName].filter(Boolean).join(' ').trim() || undefined;
        await agentStudioSessionService.saveSession(companyId, targetUserId, domain, {
          id: sessionId,
          title: (rawTitle || 'تحديث من الوكيل').slice(0, 80),
          context: { agentId, mode: 'manager', ...(managerName ? { managerName } : {}) },
        });
      }
    }

    if (!targetUserId) {
      const owner = await prisma.user.findFirst({
        where: { companyId, role: { in: ['OWNER', 'COMPANY_ADMIN', 'ADMIN'] } },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      targetUserId = owner?.id || null;
    }

    const messageId = requestedMessageId || `msg_proactive_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await agentStudioSessionService.appendMessage(
      companyId,
      sessionId,
      { id: messageId, sender: 'agent', text: message },
      domain,
    );

    let escalationsMarked = 0;
    if (markEscalationsNotified && typeof prisma.$executeRawUnsafe === 'function') {
      try {
        escalationsMarked = Number(
          await prisma.$executeRawUnsafe(
            `UPDATE ai.platform_escalations
             SET notified_merchant_at = NOW(), updated_at = NOW()
             WHERE company_id = $1
               AND (thread_id = $2 OR agent_id = $3)
               AND status IN ('answered', 'confirmed_for_devs', 'shipped')
               AND notified_merchant_at IS NULL`,
            companyId,
            sessionId,
            agentId,
          ),
        ) || 0;
      } catch (escErr) {
        console.warn('[PROACTIVE-AGENT-MSG] markEscalationsNotified warning:', escErr.message);
      }
    }

    let notificationId = null;
    const chatUrl = `/admin/agent-profiles?agent=${encodeURIComponent(agentId)}&chat=${encodeURIComponent(sessionId)}`;
    if (notifyOwner && prisma.notification && typeof prisma.notification.create === 'function') {
      try {
        const notifTitle = (rawTitle || 'رسالة جديدة من وكيلك الذكي').slice(0, 140);
        const notifBody = message.replace(/\s+/g, ' ').trim().slice(0, 220);
        const notif = await prisma.notification.create({
          data: {
            companyId,
            userId: targetUserId,
            type: 'AGENT_PROACTIVE_MESSAGE',
            title: notifTitle,
            message: notifBody,
            data: { url: chatUrl, agentId, sessionId, messageId, source: 'agent_proactive_message' },
            isRead: false,
          },
        });
        notificationId = notif?.id || null;

        const io = typeof socketService?.getIO === 'function' ? socketService.getIO() : null;
        if (io && targetUserId) {
          io.to(`user_${targetUserId}`).emit('notification:new', {
            id: notificationId,
            type: 'AGENT_PROACTIVE_MESSAGE',
            title: notifTitle,
            message: notifBody,
            data: { url: chatUrl, agentId, sessionId, messageId },
            isRead: false,
            createdAt: notif?.createdAt || new Date().toISOString(),
          });
        }
      } catch (notifErr) {
        console.warn('[PROACTIVE-AGENT-MSG] notification warning:', notifErr.message);
      }
    }

    return res.json({
      success: true,
      data: {
        companyId,
        companyName: company.name,
        agentId,
        sessionId,
        messageId,
        targetUserId,
        notificationId,
        escalationsMarked,
        chatUrl,
      },
    });
  } catch (err) {
    console.error('[PROACTIVE-AGENT-MSG] sendProactiveAgentMessage error:', err.message);
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'تعذر إرسال رسالة الوكيل الاستباقية',
    });
  }
}

module.exports = {
  listEscalations,
  getEscalationById,
  triageEscalation,
  decideEscalation,
  streamEscalations,
  sendProactiveAgentMessage,
};
