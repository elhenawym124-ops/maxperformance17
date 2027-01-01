/**
 * @module handoverNotifier
 * @description Delivers AI handover events (knowledge questions / conversation
 * escalations) to the people configured in `company.settings.handover`.
 *
 * Channels reuse the order-alert plumbing: WhatsApp over the company's
 * connected session, Telegram over the company bot, and in-app to a specific
 * user socket room. Never throws — a failed notification must not break the
 * conversation or the agent reply.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');
const {
  resolveAlertTargets,
  dispatchTelegramAlert,
  mapWhatsAppFailureReason,
} = require('./orderStatusAlertService');
const { getHandoverSettings, buildQuestionCode } = require('./handoverSettingsService');
const { deliverAgentAlert, ALERT_SOURCE, HELD } = require('./whatsapp/agentAlertTemplate');

const KINDS = new Set(['knowledge_question', 'escalation']);
const ACTION_BY_KIND = {
  knowledge_question: 'AI_KNOWLEDGE_QUESTION_NOTIFIED',
  escalation: 'AI_HANDOVER_ESCALATED',
  // Sent and logged by cron/agentApprovalNoticeCron.js; here only for a refusal that arrives later.
  approvals: 'AGENT_APPROVALS_OWNER_NOTIFIED',
};
const SOCKET_EVENT = 'ai:handover';
const DAY_MS = 24 * 60 * 60 * 1000;

function buildLink(path) {
  const base = String(process.env.FRONTEND_URL || 'https://maxp.online').replace(/\/+$/, '');
  return `${base}${path}`;
}

function sectionSettings(settings, kind) {
  return kind === 'knowledge_question' ? settings?.knowledge : settings?.escalation;
}

function buildOutboundText({ kind, title, body, link, questionCode }) {
  const lines = [];
  if (kind === 'knowledge_question') {
    lines.push(`❓ سؤال من الإيجنت${questionCode ? ` (${questionCode})` : ''}`);
  } else {
    lines.push('🔔 محادثة تحتاج متابعة بشرية');
  }
  if (title) lines.push(String(title).slice(0, 300));
  if (body) lines.push(String(body).slice(0, 800));
  if (link) lines.push(`افتح: ${link}`);
  if (kind === 'knowledge_question') {
    lines.push('ردّ هنا بالجواب وهيتسجل في معرفة الإيجنت تلقائيًا.');
  }
  return lines.join('\n');
}

function emitInApp(userIds, payload) {
  if (!Array.isArray(userIds) || userIds.length === 0) return 0;
  let sent = 0;
  try {
    const socketService = require('./socketService');
    const io = typeof socketService?.getIO === 'function' ? socketService.getIO() : null;
    if (!io) return 0;
    for (const uid of userIds) {
      try {
        socketService.sendToUser(uid, SOCKET_EVENT, payload);
        sent += 1;
      } catch (_) {}
    }
  } catch (_) {}
  return sent;
}

async function logEvent({ companyId, kind, title, targetUserIds, questionCode, conversationId, results, prisma }) {
  const action = ACTION_BY_KIND[kind] || 'AI_HANDOVER_NOTIFIED';
  const what = kind === 'knowledge_question'
    ? `سؤال معرفة${questionCode ? ` (${questionCode})` : ''}`
    : 'تصعيد بشري';
  const held = !results?.whatsapp?.success && results?.whatsapp?.results?.some((r) => r.reason === HELD);
  const description = held
    ? `في انتظار فتح التنبيهات على واتساب — ${what}`
    : kind === 'knowledge_question'
      ? `تم إرسال ${what} للمتابعة`
      : 'تم إرسال تصعيد بشري لفريق الشركة';
  const metadata = {
    kind,
    title: title || null,
    questionCode: questionCode || null,
    conversationId: conversationId || null,
    userIds: targetUserIds || [],
    whatsapp: results?.whatsapp || null,
    telegram: results?.telegram || null,
    inApp: results?.inApp ?? 0,
  };
  try {
    await prisma.activityLog.create({
      data: {
        companyId,
        category: 'AI',
        action,
        description,
        targetType: conversationId ? 'CONVERSATION' : 'AI',
        targetId: conversationId || null,
        metadata: JSON.stringify(metadata),
      },
    });
  } catch (error) {
    console.warn('[HANDOVER-NOTIFIER] activity log failed:', error.message);
  }
}

/**
 * WhatsApp accepts a message first and refuses it seconds later through the
 * status webhook (e.g. 131047, outside the 24h window). The activity log was
 * written as sent by then, so correct it once the refusal arrives.
 */
async function recordAlertDeliveryFailure({ companyId, messageId, reason, prisma: prismaOverride = null, retryDelayMs = 3000 }) {
  if (!companyId || !messageId) return false;
  try {
    const prisma = prismaOverride || getSharedPrismaClient();
    const findLog = () => prisma.activityLog.findFirst({
      where: {
        companyId,
        createdAt: { gte: new Date(Date.now() - 2 * DAY_MS) },
        action: { in: Object.values(ACTION_BY_KIND) },
        metadata: { contains: messageId },
      },
      select: { id: true, action: true, metadata: true },
    });
    let entry = await findLog();
    if (!entry) {
      // The refusal can beat the log write by a moment.
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      entry = await findLog();
    }
    if (!entry) return false;

    const metadata = JSON.parse(entry.metadata);
    const results = metadata.whatsapp?.results || [];
    // Re-read every recipient, so two refusals arriving together don't undo each other.
    const failed = await prisma.whatsAppMessage.findMany({
      where: { messageId: { in: results.map((r) => r.messageId).filter(Boolean) }, status: 'FAILED' },
      select: { messageId: true },
    });
    const failedIds = new Set([messageId, ...failed.map((m) => m.messageId)]);
    const mappedReason = mapWhatsAppFailureReason(reason);
    for (const result of results) {
      if (failedIds.has(result.messageId)) {
        result.ok = false;
        result.reason = result.reason || mappedReason;
      }
    }
    const sent = results.filter((r) => r.ok).length;
    metadata.whatsapp = {
      ...metadata.whatsapp,
      success: sent > 0,
      sent,
      reason: sent > 0 ? null : mappedReason,
      results,
    };

    const reachedSomeone = sent > 0 || Number(metadata.inApp || 0) > 0 || Boolean(metadata.telegram?.success);
    const what = entry.action === ACTION_BY_KIND.knowledge_question
      ? `سؤال معرفة${metadata.questionCode ? ` (${metadata.questionCode})` : ''}`
      : entry.action === ACTION_BY_KIND.approvals ? 'طلبات مستنية موافقة' : 'تصعيد بشري';
    const why = mappedReason === 'outside_24h_window' ? ': آخر رسالة من المستلم أقدم من 24 ساعة' : '';
    await prisma.activityLog.update({
      where: { id: entry.id },
      data: {
        metadata: JSON.stringify(metadata),
        ...(sent > 0 ? {} : { description: `لم يصل على واتساب — ${what}${why}` }),
        ...(reachedSomeone ? {} : { isSuccess: false, errorMessage: mappedReason }),
      },
    });
    return true;
  } catch (error) {
    console.warn('[HANDOVER-NOTIFIER] delivery failure not recorded:', error.message);
    return false;
  }
}

/**
 * Deliver a handover event to the configured recipients.
 *
 * @param {object} params
 * @param {string} params.companyId
 * @param {'knowledge_question'|'escalation'} params.kind
 * @param {string} [params.title]
 * @param {string} [params.body]
 * @param {string} [params.questionId] - knowledge question id (builds the KQ code + link)
 * @param {string} [params.conversationId]
 * @param {string} [params.assignedUserId] - conversation assignee, takes precedence for escalation
 * @param {object} [params.settings] - pre-loaded settings (avoids a second read)
 * @param {object} [params.prisma]
 * @param {boolean} [params.log=true]
 */
async function deliver(params = {}) {
  const {
    companyId,
    kind,
    title = '',
    body = '',
    questionId = null,
    conversationId = null,
    assignedUserId = null,
    link = null,
    messageText = null,
    prisma: prismaOverride = null,
    log = true,
  } = params;

  const emptyResult = {
    ok: false,
    kind,
    skipped: true,
    reason: 'invalid_params',
    targets: { userIds: [], whatsAppRecipients: [], telegramChatIds: [] },
    results: {},
  };

  if (!companyId || !KINDS.has(kind)) return emptyResult;

  try {
    const prisma = prismaOverride || getSharedPrismaClient();
    const settings = params.settings || (await getHandoverSettings(companyId, prisma));
    if (!settings.enabled) {
      return { ...emptyResult, reason: 'disabled_by_settings' };
    }

    const section = sectionSettings(settings, kind);
    const questionCode = questionId ? buildQuestionCode(questionId) : '';
    const resolvedLink = link || (questionId
      ? buildLink('/admin/ai-knowledge-questions')
      : conversationId
        ? buildLink(`/unified-inbox?conversation=${encodeURIComponent(conversationId)}`)
        : buildLink('/unified-inbox'));

    const targets = await resolveAlertTargets({
      companyId,
      settings: { recipients: section?.recipients },
      prisma,
    });

    // The conversation assignee always outranks the company-wide default.
    const userIds = [...(targets.userIds || [])];
    const whatsAppRecipients = [...(targets.whatsAppRecipients || [])];
    if (assignedUserId) {
      if (!userIds.includes(assignedUserId)) userIds.unshift(assignedUserId);
      try {
        const assignee = await prisma.user.findUnique({
          where: { id: assignedUserId },
          select: { id: true, phone: true, firstName: true, lastName: true },
        });
        if (assignee?.phone) {
          const name = [assignee.firstName, assignee.lastName].filter(Boolean).join(' ').trim();
          whatsAppRecipients.unshift({ phone: assignee.phone, name: name || 'المسؤول' });
        }
      } catch (_) {}
    }

    const payload = {
      type: kind === 'knowledge_question' ? 'KNOWLEDGE_QUESTION' : 'HUMAN_ESCALATION',
      kind,
      conversationId: conversationId || null,
      questionId: questionId || null,
      questionCode: questionCode || null,
      title,
      body,
      link: resolvedLink,
      timestamp: new Date().toISOString(),
    };

    const outboundText = messageText || buildOutboundText({ kind, title, body, link: resolvedLink, questionCode });
    const results = {};

    if (settings.channels?.inApp) {
      results.inApp = emitInApp(userIds, payload);
    }

    if (settings.channels?.whatsapp && whatsAppRecipients.length > 0) {
      results.whatsapp = await deliverAgentAlert({
        companyId,
        title: payload.title,
        content: outboundText,
        recipients: whatsAppRecipients,
        prisma,
      });
    }

    if (settings.channels?.telegram && Array.isArray(targets.telegramChatIds) && targets.telegramChatIds.length > 0) {
      results.telegram = await dispatchTelegramAlert({
        companyId,
        chatIds: targets.telegramChatIds,
        messageText: outboundText,
        prisma,
      });
    }

    const delivered =
      Number(results.inApp || 0) > 0 ||
      Boolean(results.whatsapp?.success) ||
      Boolean(results.telegram?.success);

    if (log) {
      await logEvent({
        companyId,
        kind,
        title,
        targetUserIds: userIds,
        questionCode: questionCode || null,
        conversationId,
        results,
        prisma,
      });
    }

    return { ok: delivered, kind, targets: { ...targets, userIds }, results, questionCode };
  } catch (error) {
    console.warn('[HANDOVER-NOTIFIER] deliver failed:', error.message);
    return { ...emptyResult, reason: 'error', error: error.message };
  }
}

async function notifyKnowledgeQuestion({ companyId, questionId, question, conversationId }) {
  return deliver({
    companyId,
    kind: 'knowledge_question',
    title: String(question || '').slice(0, 300),
    body: 'الإيجنت مش عارف الإجابة، محتاج ردك عشان يكمّل مع العميل.',
    questionId,
    conversationId,
  });
}

async function notifyEscalation({ companyId, conversationId, reason, assignedUserId, link = null, messageText = null }) {
  return deliver({
    companyId,
    kind: 'escalation',
    title: `تصعيد: ${String(reason || 'المحادثة تحتاج متابعة').slice(0, 200)}`,
    body: 'الوكيل طلب تدخل بشري — المحادثة متوقفة عليه.',
    conversationId,
    assignedUserId,
    link,
    messageText,
  });
}

module.exports = {
  KINDS,
  ACTION_BY_KIND,
  SOCKET_EVENT,
  ALERT_SOURCE,
  recordAlertDeliveryFailure,
  buildLink,
  buildOutboundText,
  deliver,
  notifyKnowledgeQuestion,
  notifyEscalation,
};
