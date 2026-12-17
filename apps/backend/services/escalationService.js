/**
 * @module escalationService
 * @description Single path for every human escalation: the agent tool, a silent
 * AI failure, the SLA bump, and the manual button all land here — flag,
 * dedupe, pause the AI, notify the team, and write the audit trail once.
 *
 * Sources: 'tool' | 'silent' | 'sla' | 'manual'.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');

const DEFAULT_PAUSE_HOURS = 24;
const DEDUPE_WINDOW_MINUTES = 30;
const MAX_REASON = 200;

const ACTION_BY_SOURCE = {
  tool: 'AGENT_HUMAN_ESCALATION',
  manual: 'AGENT_HUMAN_ESCALATION',
  silent: 'AI_SILENT_ESCALATION',
  sla: 'AI_HANDOVER_ESCALATED',
};

function parseMetadata(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function isDuplicate(meta, reason, nowMs) {
  if (meta.needsHumanReview !== true) return false;
  if (String(meta.needsHumanReason || '') !== reason) return false;
  const flaggedAt = Date.parse(meta.needsHumanAt || '');
  if (!Number.isFinite(flaggedAt)) return true;
  return nowMs - flaggedAt < DEDUPE_WINDOW_MINUTES * 60 * 1000;
}

function computePauseUntil(meta, nowMs, pauseHours) {
  if (!pauseHours || pauseHours <= 0) return meta.aiPausedUntil || null;
  const next = new Date(nowMs + pauseHours * 60 * 60 * 1000).toISOString();
  const current = Date.parse(meta.aiPausedUntil || '');
  return Number.isFinite(current) && current > Date.parse(next) ? meta.aiPausedUntil : next;
}

function buildMetadata(meta, { reason, source, nowIso, isBump, pauseHours, nowMs }) {
  const next = {
    ...meta,
    needsHumanReview: true,
    needsHumanReason: reason,
    needsHumanSource: source,
  };
  if (!isBump || !meta.needsHumanAt) next.needsHumanAt = meta.needsHumanAt || nowIso;
  const pauseUntil = computePauseUntil(meta, nowMs, pauseHours);
  if (pauseUntil) next.aiPausedUntil = pauseUntil;
  return next;
}

function buildReviewUrl({ conversationId, meta }) {
  const base = String(process.env.FRONTEND_URL || 'https://maxp.online').replace(/\/+$/, '');
  const remoteJid = meta?.remoteJid || meta?.jid || '';
  const sessionId = meta?.sessionId || meta?.whatsappSessionId || '';
  if (remoteJid && sessionId) {
    return `${base}/whatsapp/chat?session=${encodeURIComponent(sessionId)}&jid=${encodeURIComponent(remoteJid)}`;
  }
  return `${base}/unified-inbox?conversation=${encodeURIComponent(conversationId)}`;
}

function buildStandaloneReviewUrl({ conversationId = '', reason = '', customerRequest = '' } = {}) {
  const base = String(process.env.FRONTEND_URL || 'https://maxp.online').replace(/\/+$/, '');
  const hay = `${reason || ''} ${customerRequest || ''} ${conversationId || ''}`;
  const orderMatch = hay.match(/\bORD-[A-Z0-9-]+\b/i);
  if (orderMatch) {
    return `${base}/orders?search=${encodeURIComponent(orderMatch[0].toUpperCase())}`;
  }
  return `${base}/unified-inbox`;
}

/** Official escalation template — always carries the review link. */
function buildEscalationMessage({ customerName, reason, channel, flaggedAt, reviewUrl }) {
  const lines = ['🔔 تصعيد بشرى — محادثة تحتاج مراجعة'];
  if (customerName) lines.push(`العميل: ${String(customerName).slice(0, 120)}`);
  lines.push(`السبب: ${String(reason || 'طلب متابعة').slice(0, 200)}`);
  if (channel) lines.push(`القناة: ${channel}`);
  if (flaggedAt) lines.push(`وقت التصعيد: ${flaggedAt}`);
  if (reviewUrl) lines.push(`رابط المحادثة: ${reviewUrl}`);
  return lines.join('\n');
}

function emitEscalation({ emit, companyId, source, conversationId, reason, channel, customerMessage, nowIso, reviewUrl, messageText }) {
  if (typeof emit !== 'function') return;
  try {
    emit(companyId, 'ai:escalation', {
      type: source === 'silent' ? 'SILENT_ESCALATION' : 'HUMAN_ESCALATION',
      source,
      conversationId: conversationId || null,
      reason,
      channel: channel || null,
      customerMessage: customerMessage ? String(customerMessage).slice(0, 200) : null,
      timestamp: nowIso,
      reviewUrl: reviewUrl || null,
      message: messageText || (source === 'silent'
        ? '⚠️ الذكاء الاصطناعي لم يتمكن من الرد — المحادثة تحتاج تدخل بشري'
        : '🔔 الوكيل طلب متابعة بشرية للمحادثة دي'),
    });
  } catch (_) {
    // realtime is best-effort; persistence already happened
  }
}

async function logEscalation({ prisma, companyId, conversationId, source, reason, channel, customerMessage, nowIso, userId, reviewUrl }) {
  try {
    await prisma.activityLog.create({
      data: {
        userId: userId || null,
        companyId,
        category: 'AI',
        action: ACTION_BY_SOURCE[source] || 'AGENT_HUMAN_ESCALATION',
        description: `Human escalation (${source}): ${String(reason).slice(0, 120)}`,
        targetType: 'CONVERSATION',
        targetId: conversationId,
        metadata: JSON.stringify({
          conversationId,
          reason,
          source,
          channel: channel || null,
          customerMessage: customerMessage ? String(customerMessage).slice(0, 500) : null,
          reviewUrl: reviewUrl || null,
          timestamp: nowIso,
        }),
      },
    });
  } catch (_) {
    // audit must never break the escalation itself
  }
}

/**
 * @returns {Promise<{ok:boolean, flagged:boolean, notified:boolean, duplicate:boolean, reason:string, conversationId?:string}>}
 */
/**
 * A teammate answered → drop the escalation flag so the inbox badge disappears.
 * Returns the mutated metadata plus a small summary for the realtime event.
 */
function clearEscalation(meta, { handledBy = null, now = Date.now() } = {}) {
  const next = { ...(meta || {}) };
  const wasFlagged = next.needsHumanReview === true;
  if (!wasFlagged) return { meta: next, cleared: false, handledBy: null, handledAt: null };
  delete next.needsHumanReview;
  delete next.needsHumanReason;
  delete next.needsHumanSource;
  delete next.needsHumanAt;
  delete next.reviewUrl;
  next.humanHandledAt = new Date(now).toISOString();
  next.humanHandledBy = handledBy || null;
  return { meta: next, cleared: true, handledBy: next.humanHandledBy, handledAt: next.humanHandledAt };
}
async function escalate({
  companyId,
  conversationId,
  reason = 'agent_requested',
  assignedUserId = null,
  source = 'tool',
  channel = null,
  customerMessage = null,
  userId = null,
  customerId = null,
  customerRequest = null,
  targetRole = null,
  allowStandalone = false,
  isBump = false,
  pauseHours = DEFAULT_PAUSE_HOURS,
  prisma: prismaOverride = null,
  notifier = null,
  emit = null,
  now = Date.now(),
} = {}) {
  const cleanReason = String(reason || 'agent_requested').trim().slice(0, MAX_REASON) || 'agent_requested';
  const safeSource = ACTION_BY_SOURCE[source] ? source : 'tool';

  if (!companyId || !conversationId) {
    return { ok: false, flagged: false, notified: false, duplicate: false, reason: 'invalid_params' };
  }

  const prisma = prismaOverride || getSharedPrismaClient();
  const nowIso = new Date(now).toISOString();

  let conversation = null;
  try {
    conversation = await prisma.conversation.findFirst({
      where: { id: conversationId, companyId },
      select: { id: true, metadata: true, assignedUserId: true, channel: true },
    });
    // Fallback lookup by customerId when called with an external/worker thread ID (e.g. ai.threads.id or job_id)
    if (!conversation && customerId && !String(customerId).startsWith('order_')) {
      conversation = await prisma.conversation.findFirst({
        where: { companyId, customerId: String(customerId) },
        orderBy: { updatedAt: 'desc' },
        select: { id: true, metadata: true, assignedUserId: true, channel: true },
      });
    }
  } catch (error) {
    return { ok: false, flagged: false, notified: false, duplicate: false, reason: 'lookup_failed', error: error.message };
  }

  if (!conversation && !allowStandalone) {
    return { ok: false, flagged: false, notified: false, duplicate: false, reason: 'not_found' };
  }

  let emitFn = emit;
  if (!emitFn) {
    const socketService = require('./socketService');
    emitFn = (cid, event, data) => socketService.emitToCompany(cid, event, data);
  }

  if (!conversation) {
    const standaloneReason = customerRequest
      ? `${cleanReason} — ${String(customerRequest).trim()}`.slice(0, MAX_REASON)
      : cleanReason;
    const reviewUrl = buildStandaloneReviewUrl({
      conversationId,
      reason: cleanReason,
      customerRequest,
    });
    const messageText = buildEscalationMessage({
      customerName: '',
      reason: standaloneReason,
      channel: channel || targetRole || 'whatsapp',
      flaggedAt: nowIso,
      reviewUrl,
    });

    emitEscalation({
      emit: emitFn,
      companyId,
      source: safeSource,
      conversationId,
      reason: standaloneReason,
      channel: channel || 'whatsapp',
      customerMessage: customerMessage || customerRequest,
      nowIso,
      reviewUrl,
      messageText,
    });

    await logEscalation({
      prisma,
      companyId,
      conversationId,
      source: safeSource,
      reason: standaloneReason,
      channel: channel || 'whatsapp',
      customerMessage: customerMessage || customerRequest,
      nowIso,
      userId,
      reviewUrl,
    });

    let notified = false;
    try {
      const handover = notifier || require('./handoverNotifier');
      const result = await handover.notifyEscalation({
        companyId,
        conversationId: null,
        reason: standaloneReason,
        assignedUserId: assignedUserId || null,
        link: reviewUrl,
        messageText,
      });
      notified = Boolean(result && result.ok);
    } catch (_) {
      // notification failure must not break standalone escalation
    }

    return {
      ok: true,
      flagged: true,
      standalone: true,
      notified,
      duplicate: false,
      source: safeSource,
      conversationId,
      reviewUrl,
    };
  }

  const resolvedConversationId = conversation.id;
  const meta = parseMetadata(conversation.metadata);
  const effectiveChannel = channel || conversation.channel || null;

  if (!isBump && isDuplicate(meta, cleanReason, now)) {
    return {
      ok: true,
      flagged: true,
      notified: false,
      duplicate: true,
      reason: 'duplicate',
      conversationId: resolvedConversationId,
    };
  }

  const nextMeta = buildMetadata(meta, {
    reason: cleanReason,
    source: safeSource,
    nowIso,
    isBump,
    pauseHours,
    nowMs: now,
  });
  const reviewUrl = buildReviewUrl({ conversationId: resolvedConversationId, meta: nextMeta });
  nextMeta.reviewUrl = reviewUrl;
  const messageText = buildEscalationMessage({
    customerName: nextMeta.customerName || meta.customerName || '',
    reason: cleanReason,
    channel: effectiveChannel,
    flaggedAt: nextMeta.needsHumanAt,
    reviewUrl,
  });

  await prisma.conversation.update({
    where: { id: resolvedConversationId },
    data: { metadata: JSON.stringify(nextMeta) },
  });

  emitEscalation({
    emit: emitFn,
    companyId,
    source: safeSource,
    conversationId: resolvedConversationId,
    reason: cleanReason,
    channel: effectiveChannel,
    customerMessage,
    nowIso,
    reviewUrl,
    messageText,
  });

  await logEscalation({
    prisma,
    companyId,
    conversationId: resolvedConversationId,
    source: safeSource,
    reason: cleanReason,
    channel: effectiveChannel,
    customerMessage,
    nowIso,
    userId,
    reviewUrl,
  });

  let notified = false;
  try {
    const handover = notifier || require('./handoverNotifier');
    const result = await handover.notifyEscalation({
      companyId,
      conversationId: resolvedConversationId,
      reason: cleanReason,
      assignedUserId: assignedUserId || conversation.assignedUserId || null,
      link: reviewUrl,
      messageText,
    });
    notified = Boolean(result && result.ok);
  } catch (_) {
    // notification failure must not lose the flag
  }

  return {
    ok: true,
    flagged: true,
    notified,
    duplicate: false,
    source: safeSource,
    conversationId: resolvedConversationId,
    reviewUrl,
  };
}

module.exports = {
  DEFAULT_PAUSE_HOURS,
  DEDUPE_WINDOW_MINUTES,
  ACTION_BY_SOURCE,
  parseMetadata,
  isDuplicate,
  computePauseUntil,
  buildMetadata,
  clearEscalation,
  buildReviewUrl,
  buildEscalationMessage,
  escalate,
};
