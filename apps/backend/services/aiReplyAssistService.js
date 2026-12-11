'use strict';

/**
 * AI reply assist — merchant-initiated reply composition in the unified inbox.
 *
 * composeReply() runs the SAME agent pipeline that answers customers (persona,
 * RAG, product matching, conversation history) but with `dry_run`, so nothing
 * is executed or persisted: no tools, no approval drafts, no working-memory
 * writes, no checkpoints. The result is a suggestion the merchant edits and
 * sends through the normal send path.
 *
 * Channel strings must match what the live inbound path passes to the AI
 * service, otherwise the draft lands in a different thread and the agent loses
 * the conversation history (threads are unique per company+customer+channel).
 */

const { getSharedPrismaClient } = require('./sharedDatabase');
const aiSdkClient = require('./aiSdkClient');

/** Conversation.channel → the channel string the live reply path uses. */
const CHANNEL_BY_CONVERSATION = {
  FACEBOOK: 'FACEBOOK',
  MESSENGER: 'FACEBOOK',
  INSTAGRAM: 'INSTAGRAM',
  TELEGRAM: 'TELEGRAM',
  WHATSAPP: 'WHATSAPP',
  TIKTOK: 'TIKTOK',
  WEBSITE: 'web_chat',
  TEST: 'chat',
};

/** How many unanswered customer messages to merge into one reply request. */
const MAX_UNANSWERED_MESSAGES = 5;

function isWhatsAppThreadId(id) {
  return String(id || '').startsWith('wa_');
}

function channelForConversation(channel) {
  const key = String(channel || '').toUpperCase();
  return CHANNEL_BY_CONVERSATION[key] || 'chat';
}

function messageText(row) {
  return String(row?.content || row?.body || row?.text || '').trim();
}

/** Merge the customer messages that arrived after the last outbound reply.
 *  Input is newest-first (Prisma `orderBy: createdAt desc`); output is
 *  oldest-first so the model reads the conversation the way it happened. */
function buildCustomerTurn(rows) {
  const messages = (Array.isArray(rows) ? rows : []).filter(Boolean);
  if (messages.length === 0) return { text: '', merged: 0 };

  const unanswered = [];
  for (const row of messages) {
    if (!row.isFromCustomer) break;
    const text = messageText(row);
    if (text) unanswered.push(text);
  }

  if (unanswered.length === 0) {
    const last = messages.find((row) => row.isFromCustomer && messageText(row));
    return last ? { text: messageText(last), merged: 1 } : { text: '', merged: 0 };
  }

  const trimmed = unanswered.slice(0, MAX_UNANSWERED_MESSAGES).reverse();
  return { text: trimmed.join('\n---\n'), merged: trimmed.length };
}

/**
 * Resolve an inbox thread id (Conversation id, or `wa_<contactId>`) into the
 * facts the AI service needs. Tenant-scoped: never leaks another company.
 */
async function resolveThread({ prisma, companyId, conversationId }) {
  if (isWhatsAppThreadId(conversationId)) {
    const contact = await prisma.whatsAppContact.findFirst({
      where: { id: String(conversationId).slice(3), whatsAppSession: { companyId } },
      select: {
        id: true,
        jid: true,
        sessionId: true,
        name: true,
        pushName: true,
        customerId: true,
        customer: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (!contact) return null;

    // WhatsApp AI threads are keyed by the shadow Conversation row when one
    // exists — same key the inbound debounce passes.
    let threadId = null;
    if (contact.customerId) {
      const shadow = await prisma.conversation.findFirst({
        where: { companyId, customerId: contact.customerId, channel: 'WHATSAPP' },
        select: { id: true },
        orderBy: { lastMessageAt: 'desc' },
      });
      threadId = shadow?.id || null;
    }

    return {
      channel: 'WHATSAPP',
      channelAccountId: null,
      customerId: contact.customerId || null,
      customerName:
        [contact.customer?.firstName, contact.customer?.lastName].filter(Boolean).join(' ').trim()
        || contact.name
        || contact.pushName
        || null,
      threadId,
      messageSource: 'whatsapp',
      contactId: contact.id,
      sessionId: contact.sessionId,
      jid: contact.jid,
    };
  }

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId },
    select: {
      id: true,
      channel: true,
      customerId: true,
      customer: { select: { id: true, firstName: true, lastName: true } },
      messages: { orderBy: { createdAt: 'desc' }, take: 8, select: { content: true, isFromCustomer: true } },
    },
  });
  if (!conversation) return null;

  return {
    channel: channelForConversation(conversation.channel),
    channelAccountId: null,
    customerId: conversation.customerId || conversation.customer?.id || null,
    customerName:
      [conversation.customer?.firstName, conversation.customer?.lastName].filter(Boolean).join(' ').trim() || null,
    threadId: conversation.id,
    messageSource: 'conversation',
    rows: conversation.messages || [],
  };
}

/** Last rows for the WhatsApp thread (newest first) — same shape as Message. */
async function loadWhatsAppRows(prisma, thread) {
  const rows = await prisma.whatsAppMessage.findMany({
    where: { sessionId: thread.sessionId, remoteJid: thread.jid },
    orderBy: { createdAt: 'desc' },
    take: 8,
    select: { content: true, fromMe: true },
  });
  return (rows || []).map((row) => ({ content: row.content, isFromCustomer: row.fromMe === false }));
}

/**
 * Compose a reply suggestion for one conversation. Never sends, never writes.
 *
 * @returns {Promise<{ok: boolean, text?: string, attachments?: Array, merged?: number,
 *                    reason?: string, message?: string, channel?: string}>}
 */
async function composeReply({ companyId, conversationId, hint = null, prisma = null }) {
  if (!companyId) return { ok: false, reason: 'NO_COMPANY', message: 'companyId is required' };
  if (!conversationId) return { ok: false, reason: 'NO_CONVERSATION', message: 'conversationId is required' };

  const db = prisma || getSharedPrismaClient();
  const thread = await resolveThread({ prisma: db, companyId, conversationId });
  if (!thread) return { ok: false, reason: 'NOT_FOUND', message: 'المحادثة غير موجودة' };
  if (!thread.customerId) {
    return {
      ok: false,
      reason: 'NO_CUSTOMER',
      message: 'المحادثة مش مربوطة بعميل — اربطها الأول عشان الوكيل يعرف يرد',
    };
  }

  const rows = thread.messageSource === 'whatsapp'
    ? await loadWhatsAppRows(db, thread)
    : thread.rows;
  const turn = buildCustomerTurn(rows);
  if (!turn.text) {
    return { ok: false, reason: 'NO_CUSTOMER_TEXT', message: 'مفيش رسالة نصية من العميل للرد عليها' };
  }

  const message = hint
    ? `${turn.text}\n\n[تعليمات التاجر للرد: ${String(hint).slice(0, 400)}]`
    : turn.text;

  let result;
  try {
    result = await aiSdkClient.sendChatMessage({
      companyId,
      customerId: thread.customerId,
      message,
      threadId: thread.threadId,
      channel: thread.channel,
      channelAccountId: thread.channelAccountId,
      memoryContext: {
        customerName: thread.customerName || undefined,
        inboxDraft: true,
      },
      dryRun: true,
    });
  } catch (error) {
    return { ok: false, reason: 'AI_UNAVAILABLE', message: error.message };
  }

  if (result?.escalation && !result?.reply) {
    return {
      ok: false,
      reason: 'ESCALATED',
      message: 'الوكيل مش قادر يرد على الرسالة دي — محتاج تدخل بشري',
    };
  }

  const text = String(result?.reply || '').trim();
  if (!text) {
    return { ok: false, reason: 'EMPTY_REPLY', message: 'الوكيل رجع رد فاضي — جرّب تاني' };
  }

  return {
    ok: true,
    text,
    attachments: Array.isArray(result.response_attachments) ? result.response_attachments : [],
    merged: turn.merged,
    channel: thread.channel,
    threadId: result.threadId || thread.threadId || null,
  };
}

module.exports = {
  CHANNEL_BY_CONVERSATION,
  composeReply,
  // exported for tests
  buildCustomerTurn,
  channelForConversation,
  resolveThread,
};
