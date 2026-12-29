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
const redisCacheService = require('./redisCacheService');
const { computeFacebookWindow } = require('../utils/facebookWindow');
const { computeWindowStatus } = require('./whatsapp/WhatsAppWindowService');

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
  // A failed reply never reached the customer, so it does not end their turn.
  const messages = (Array.isArray(rows) ? rows : []).filter((row) => row && row.deliveryStatus !== 'FAILED');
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
        lastCustomerMessageAt: true,
        whatsAppSession: { select: { provider: true } },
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
      // Baileys sessions have no Meta window; only Cloud API enforces 24h.
      isMetaCloud: String(contact.whatsAppSession?.provider || 'BAILEYS').toUpperCase() !== 'BAILEYS',
      lastInboundAt: contact.lastCustomerMessageAt || null,
    };
  }

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId },
    select: {
      id: true,
      channel: true,
      customerId: true,
      lastMessageIsFromCustomer: true,
      lastMessageAt: true,
      customer: { select: { id: true, firstName: true, lastName: true } },
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { content: true, isFromCustomer: true, createdAt: true, deliveryStatus: true },
      },
    },
  });
  if (!conversation) return null;

  const rows = conversation.messages || [];
  const lastInbound = rows.find((row) => row.isFromCustomer);
  const lastInboundAt = lastInbound?.createdAt
    || (conversation.lastMessageIsFromCustomer ? conversation.lastMessageAt : null)
    || null;

  const customerId = conversation.customerId || conversation.customer?.id || null;
  const channel = channelForConversation(conversation.channel);

  // WhatsApp threads also arrive as a Conversation id (WhatsApp chat page).
  // Outbound for WhatsApp needs the contact's session/jid, so resolve them here.
  if (channel === 'WHATSAPP' && customerId) {
    const contact = await prisma.whatsAppContact.findFirst({
      where: { whatsAppSession: { companyId }, customerId },
      orderBy: { lastMessageAt: 'desc' },
      select: {
        id: true,
        jid: true,
        sessionId: true,
        lastCustomerMessageAt: true,
        whatsAppSession: { select: { provider: true } },
      },
    });
    if (contact) {
      return {
        channel: 'WHATSAPP',
        channelAccountId: null,
        customerId,
        customerName:
          [conversation.customer?.firstName, conversation.customer?.lastName].filter(Boolean).join(' ').trim() || null,
        threadId: conversation.id,
        messageSource: 'whatsapp',
        contactId: contact.id,
        sessionId: contact.sessionId,
        jid: contact.jid,
        isMetaCloud: String(contact.whatsAppSession?.provider || 'BAILEYS').toUpperCase() !== 'BAILEYS',
        lastInboundAt: contact.lastCustomerMessageAt || lastInboundAt,
      };
    }
  }

  return {
    channel,
    channelAccountId: null,
    customerId,
    customerName:
      [conversation.customer?.firstName, conversation.customer?.lastName].filter(Boolean).join(' ').trim() || null,
    threadId: conversation.id,
    messageSource: 'conversation',
    rows,
    lastInboundAt,
  };
}

/** Meta's 24h customer-service window for a resolved thread. */
function resolveWindow(thread, now = Date.now()) {
  const channel = String(thread?.channel || '').toUpperCase();
  if (channel === 'WHATSAPP') {
    if (!thread.isMetaCloud) return { open: true, expiresAt: null, remainingSec: null };
    const status = computeWindowStatus({ lastCustomerMessageAt: thread.lastInboundAt });
    return { open: status.isOpen, expiresAt: status.windowExpiresAt, remainingSec: status.remainingSeconds };
  }
  if (channel === 'FACEBOOK' || channel === 'INSTAGRAM') {
    const window = computeFacebookWindow({ lastInboundAt: thread?.lastInboundAt, now });
    return {
      open: !window.isWindowExpired,
      expiresAt: window.windowExpiresAt ? window.windowExpiresAt.toISOString() : null,
      remainingSec: Math.floor(window.msRemaining / 1000),
    };
  }
  // Telegram / web chat / TikTok have no Meta service window.
  return { open: true, expiresAt: null, remainingSec: null };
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

/**
 * Send an already-composed AI reply through the inbox outbound path.
 *
 * Dispatch intentionally reuses `sendUnifiedMessage` (synthetic request) so the
 * platform plumbing, message persistence, socket fan-out and the AI-pause rules
 * stay in ONE place instead of being re-implemented per channel.
 */
async function sendAiReply({ companyId, userId = null, userName = null, conversationId, text, prisma = null }) {
  if (!companyId) return { ok: false, reason: 'NO_COMPANY', message: 'companyId is required' };
  const body = String(text || '').trim();
  if (!body) return { ok: false, reason: 'EMPTY_TEXT', message: 'مفيش نص للإرسال' };

  const db = prisma || getSharedPrismaClient();
  const thread = await resolveThread({ prisma: db, companyId, conversationId });
  if (!thread) return { ok: false, reason: 'NOT_FOUND', message: 'المحادثة غير موجودة' };

  const window = resolveWindow(thread);
  if (!window.open) {
    return {
      ok: false,
      reason: 'WINDOW_CLOSED',
      message: 'نافذة الـ24 ساعة مقفولة على القناة دي — مينفعش نبعت نص حر، لازم تمبلت',
      windowExpiresAt: window.expiresAt,
    };
  }

  // The outbound path keys WhatsApp threads by the `wa_` contact id.
  const outboundThreadId = thread.messageSource === 'whatsapp' ? `wa_${thread.contactId}` : thread.threadId;

  const { sendUnifiedMessage } = require('../controller/unifiedInboxController');
  const result = await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const fakeRes = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { finish({ statusCode: this.statusCode, payload }); return this; },
    };
    const fakeReq = {
      params: { id: outboundThreadId },
      body: {
        content: body,
        type: 'text',
        aiReply: true,
        ...(thread.messageSource === 'whatsapp' ? { platform: 'whatsapp', sessionId: thread.sessionId, jid: thread.jid } : {}),
      },
      user: { id: userId, companyId, firstName: userName || 'الذكاء الاصطناعي' },
    };

    const timer = setTimeout(() => finish({ statusCode: 504, payload: { success: false, message: 'انتهت مهلة الإرسال' } }), 30000);
    if (typeof timer.unref === 'function') timer.unref();

    Promise.resolve(sendUnifiedMessage(fakeReq, fakeRes))
      .then(() => finish({ statusCode: 200, payload: { success: false, message: 'no response' } }))
      .catch(reject);
  });

  if (!result.payload?.success) {
    return { ok: false, reason: 'SEND_FAILED', message: result.payload?.message || result.payload?.error || 'فشل الإرسال' };
  }

  // The outbound path answers success with warnings when the platform refused the
  // message. That is not a sent reply: the customer never saw it.
  const warnings = result.payload.warnings || [];
  if (warnings.length > 0) {
    return { ok: false, reason: 'SEND_FAILED', message: String(warnings[0]) };
  }

  return { ok: true, message: result.payload.data, warnings };
}

/**
 * Conversations where the customer spoke last and nobody answered, inside the
 * requested time window — the candidate list for the catch-up sheet.
 *
 * The window is ALSO reported per row: Meta rejects free text after 24h, so the
 * UI must show "closed" instead of letting the merchant fire doomed sends.
 */
async function listMissedThreads({ companyId, windowHours = 24, limit = 50, prisma = null } = {}) {
  if (!companyId) return { ok: false, reason: 'NO_COMPANY', items: [] };

  const db = prisma || getSharedPrismaClient();
  const hours = Math.min(Math.max(Number(windowHours) || 24, 1), 24 * 7);
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  const take = Math.min(Math.max(Number(limit) || 50, 1), 100);

  const [conversations, contacts] = await Promise.all([
    db.conversation.findMany({
      where: {
        companyId,
        lastMessageIsFromCustomer: true,
        status: { in: ['ACTIVE', 'PENDING'] },
        lastMessageAt: { gte: since },
        channel: { in: ['FACEBOOK', 'MESSENGER', 'INSTAGRAM', 'TELEGRAM', 'TIKTOK'] },
      },
      orderBy: { lastMessageAt: 'desc' },
      take,
      select: {
        id: true,
        channel: true,
        lastMessageAt: true,
        lastMessagePreview: true,
        customer: { select: { firstName: true, lastName: true } },
      },
    }),
    db.whatsAppContact.findMany({
      where: {
        whatsAppSession: { companyId },
        lastMessageIsFromMe: false,
        lastCustomerMessageAt: { gte: since },
        isArchived: false,
      },
      orderBy: { lastCustomerMessageAt: 'desc' },
      take,
      select: {
        id: true,
        name: true,
        pushName: true,
        lastCustomerMessageAt: true,
        lastMessagePreview: true,
        whatsAppSession: { select: { provider: true } },
      },
    }),
  ]);

  const items = [];

  for (const row of conversations) {
    const window = resolveWindow({ channel: channelForConversation(row.channel), lastInboundAt: row.lastMessageAt });
    items.push({
      id: row.id,
      channel: channelForConversation(row.channel),
      name: [row.customer?.firstName, row.customer?.lastName].filter(Boolean).join(' ').trim() || 'عميل',
      preview: row.lastMessagePreview || '',
      lastMessageAt: row.lastMessageAt,
      windowOpen: window.open,
      windowExpiresAt: window.expiresAt,
      remainingSec: window.remainingSec,
    });
  }

  for (const contact of contacts) {
    const isMetaCloud = String(contact.whatsAppSession?.provider || 'BAILEYS').toUpperCase() !== 'BAILEYS';
    const window = resolveWindow({
      channel: 'WHATSAPP',
      isMetaCloud,
      lastInboundAt: contact.lastCustomerMessageAt,
    });
    items.push({
      id: `wa_${contact.id}`,
      channel: 'WHATSAPP',
      name: contact.name || contact.pushName || 'عميل واتساب',
      preview: contact.lastMessagePreview || '',
      lastMessageAt: contact.lastCustomerMessageAt,
      windowOpen: window.open,
      windowExpiresAt: window.expiresAt,
      remainingSec: window.remainingSec,
    });
  }

  items.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());

  return {
    ok: true,
    windowHours: hours,
    items: items.slice(0, take),
    closedCount: items.filter((item) => !item.windowOpen).length,
  };
}

/** True while the customer still has the last word (nobody replied meanwhile). */
async function isStillUnanswered({ prisma, companyId, conversationId }) {
  if (isWhatsAppThreadId(conversationId)) {
    const contact = await prisma.whatsAppContact.findFirst({
      where: { id: String(conversationId).slice(3), whatsAppSession: { companyId } },
      select: { lastMessageIsFromMe: true },
    });
    return contact?.lastMessageIsFromMe !== true;
  }
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId },
    select: { lastMessageIsFromCustomer: true },
  });
  return conversation?.lastMessageIsFromCustomer !== false;
}

// ── Catch-up runs (one active run per company) ───────────────────────────────
// The backend runs as several processes and the progress polls land on any of
// them, so the run state and the "already running" lock live in Redis. The map
// only holds the runs this process is executing.

const CATCHUP_TTL_MS = 30 * 60 * 1000;
const CATCHUP_MAX = 50;
const CATCHUP_SEND_DELAY_MS = 4000;
// Longer than one compose + send + pause; renewed after every item, so a run
// killed by a restart frees the company by itself.
const CATCHUP_STALE_MS = 5 * 60 * 1000;
const catchUpRuns = new Map();

const runKey = (runId) => `ai_catchup_run:${runId}`;
const activeKey = (companyId) => `ai_catchup_active:${companyId}`;

async function saveRun(run) {
  await redisCacheService.set(runKey(run.id), run, CATCHUP_TTL_MS / 1000);
  if (run.status === 'running') {
    await redisCacheService.set(activeKey(run.companyId), run.id, CATCHUP_STALE_MS / 1000);
  } else {
    await redisCacheService.del(activeKey(run.companyId));
  }
}

function pruneRuns(now = Date.now()) {
  for (const [id, run] of catchUpRuns) {
    if (now - run.updatedAt > CATCHUP_TTL_MS && run.status !== 'running') catchUpRuns.delete(id);
  }
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, Math.max(0, ms)).unref?.(); });

/**
 * Start a catch-up run over the missed threads.
 *
 * mode 'preview' composes the replies only (nothing is sent); mode 'send'
 * composes and sends, and paces the sends so a burst of agent replies never
 * looks like spam to Meta. Both cap at CATCHUP_MAX, the size of the sheet's list.
 */
async function startCatchUp({
  companyId,
  userId = null,
  userName = null,
  windowHours = 24,
  ids = null,
  mode = 'preview',
  max = null,
  prisma = null,
} = {}) {
  if (!companyId) return { ok: false, reason: 'NO_COMPANY' };

  const db = prisma || getSharedPrismaClient();
  const now = Date.now();
  pruneRuns(now);

  const runId = `catchup_${now}_${Math.random().toString(36).slice(2, 8)}`;
  if (!(await redisCacheService.setIfAbsent(activeKey(companyId), runId, CATCHUP_STALE_MS / 1000))) {
    const activeId = await redisCacheService.get(activeKey(companyId));
    return { ok: false, reason: 'ALREADY_RUNNING', runId: activeId || null };
  }

  let listing;
  try {
    listing = await listMissedThreads({ companyId, windowHours, limit: 100, prisma: db });
  } catch (error) {
    await redisCacheService.del(activeKey(companyId));
    throw error;
  }

  const wanted = Array.isArray(ids) && ids.length > 0 ? new Set(ids) : null;
  const sendMode = mode === 'send';
  const cap = Math.min(Number(max) || CATCHUP_MAX, CATCHUP_MAX);

  const targets = listing.items
    .filter((item) => (wanted ? wanted.has(item.id) : true))
    .slice(0, cap);

  const run = {
    id: runId,
    companyId,
    mode: sendMode ? 'send' : 'preview',
    status: 'running',
    total: targets.length,
    done: 0,
    sent: 0,
    previewed: 0,
    skipped: 0,
    failed: 0,
    windowHours: listing.windowHours,
    items: [],
    startedAt: now,
    updatedAt: now,
  };
  catchUpRuns.set(runId, run);
  await saveRun(run);

  const execute = async () => {
    for (const target of targets) {
      const item = { id: target.id, name: target.name, channel: target.channel, windowOpen: target.windowOpen, status: 'pending' };
      try {
        if (!target.windowOpen) {
          item.status = 'skipped_window';
          run.skipped += 1;
          run.items.push(item);
          continue;
        }

        const composed = await composeReply({ companyId, conversationId: target.id, prisma: db });
        if (!composed.ok) {
          item.status = composed.reason === 'NO_CUSTOMER_TEXT' ? 'skipped_no_text' : 'failed';
          item.error = composed.message;
          if (item.status === 'failed') run.failed += 1;
          else run.skipped += 1;
          run.items.push(item);
          continue;
        }

        if (!sendMode) {
          item.status = 'preview';
          item.text = composed.text;
          run.previewed += 1;
          run.items.push(item);
          continue;
        }

        // Composing takes a while: a colleague may have answered in the meantime.
        if (!(await isStillUnanswered({ prisma: db, companyId, conversationId: target.id }))) {
          item.status = 'skipped_answered';
          run.skipped += 1;
          run.items.push(item);
          continue;
        }

        const sent = await sendAiReply({
          companyId,
          userId,
          userName,
          conversationId: target.id,
          text: composed.text,
          prisma: db,
        });

        if (!sent.ok) {
          item.status = sent.reason === 'WINDOW_CLOSED' ? 'skipped_window' : 'failed';
          item.error = sent.message;
          if (item.status === 'failed') run.failed += 1;
          else run.skipped += 1;
        } else {
          item.status = 'sent';
          item.text = composed.text;
          run.sent += 1;
        }
        run.items.push(item);
      } catch (error) {
        item.status = 'failed';
        item.error = error.message;
        run.failed += 1;
        run.items.push(item);
      } finally {
        run.done += 1;
        run.updatedAt = Date.now();
        await saveRun(run);
      }
      if (item.status === 'sent' && run.done < run.total) await sleep(CATCHUP_SEND_DELAY_MS);
    }
    run.status = 'done';
    run.updatedAt = Date.now();
    await saveRun(run);
  };

  setImmediate(() => { execute().catch(() => {}); });

  return { ok: true, runId, total: run.total, mode: run.mode };
}

async function getCatchUpRun({ companyId, runId }) {
  const id = String(runId || '');
  const run = catchUpRuns.get(id) || (await redisCacheService.get(runKey(id)));
  if (!run || run.companyId !== companyId) return { ok: false, reason: 'NOT_FOUND' };
  if (run.status === 'running' && Date.now() - run.updatedAt > CATCHUP_STALE_MS) {
    // The process running it was restarted: say so instead of spinning forever.
    return { ok: true, run: { ...run, status: 'done', interrupted: true } };
  }
  return { ok: true, run };
}

module.exports = {
  CHANNEL_BY_CONVERSATION,
  composeReply,
  sendAiReply,
  listMissedThreads,
  startCatchUp,
  getCatchUpRun,
  // exported for tests
  buildCustomerTurn,
  channelForConversation,
  resolveThread,
  resolveWindow,
};
