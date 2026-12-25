const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { getTicketAdapter } = require('../services/shippingProviderService');
const ticketThreadService = require('../services/shipping/ticketThreadService');
const autonomousSupportService = require('../services/shipping/autonomousSupportService');
const { isTicketClosed, mapTurboTicketMessage } = require('../services/shipping/adapters/turboTicketMessageMapper');

const TICK_MS = 2 * 60 * 1000;
const FULL_SYNC_EVERY = 5; // full pass every 10 min; the ticks between only chase new carrier replies
const LIST_DEPTH = 50; // tracked tickets are followed this deep; `limit` only caps newly imported ones
const MAX_SYNCS_PER_PASS = 25; // Turbo rate-limits: the rest waits for the next tick
const LOCAL_REPLY_ID = /^(turbo-)?out-/;

let cronInterval = null;
let isRunning = false;

const SHIPPING_APP_SLUGS = [
  'order-shipping-hub',
  'order-shipping-turbo',
  'order-shipping-bosta',
  'order-shipping-qpexpress',
  'order-shipping',
];

async function collectSyncCompanyIds(prisma) {
  const ids = new Set();

  if (prisma.companyApp?.findMany) {
    const appRows = await prisma.companyApp
      .findMany({
        where: {
          status: 'ACTIVE',
          app: { slug: { in: SHIPPING_APP_SLUGS } },
        },
        select: { companyId: true },
        distinct: ['companyId'],
      })
      .catch(() => []);
    for (const row of appRows || []) {
      if (row?.companyId) ids.add(row.companyId);
    }
  }

  if (prisma.company?.findMany) {
    const activeCompanies = await prisma.company
      .findMany({
        where: { isActive: true },
        select: { id: true, settings: true },
      })
      .catch(() => []);
    for (const company of activeCompanies || []) {
      try {
        const parsed = typeof company.settings === 'object' ? company.settings : JSON.parse(company.settings || '{}');
        if (parsed?.shipping_agent_threads?.enabled === true) {
          ids.add(company.id);
        }
      } catch {
        // ignore malformed settings JSON
      }
    }
  }

  return [...ids].map((cId) => ({ companyId: cId }));
}

async function companyHasTurbo(prisma, companyId) {
  if (!prisma.company?.findUnique) return true;
  try {
    const comp = await prisma.company.findUnique({
      where: { id: companyId },
      select: { turboApiKey: true, turboMainClientCode: true, turboEnabled: true },
    });
    if (!comp) return true;
    return Boolean((comp.turboApiKey || comp.turboMainClientCode) && comp.turboEnabled !== false);
  } catch {
    return true;
  }
}

/** Fire-and-forget realtime hint so an open inbox refreshes without polling. */
function notifyThreadUpdated(companyId, threadId, newMessagesCount = 0) {
  try {
    const socketService = require('../services/socketService');
    if (typeof socketService.emitToCompany === 'function') {
      socketService.emitToCompany(companyId, 'carrier:ticket:updated', { threadId, newMessagesCount });
    }
  } catch (err) {
    console.warn('[CARRIER-SYNC] socket notify failed:', err.message);
  }
}

async function syncThreadMessages({ prisma, companyId, thread, adapter, settings }) {
  const messagesResult = await adapter.getMessages({
    companyId,
    ticketId: thread.externalId,
  });

  if (!messagesResult || !messagesResult.success || !Array.isArray(messagesResult.messages)) {
    return { newMessagesCount: 0 };
  }

  const stored = await prisma.carrierTicketMessage.findMany({
    where: { ticketId: thread.id, companyId },
    select: { id: true, externalId: true, direction: true, body: true },
  });
  const storedById = new Map(stored.map((row) => [row.externalId, row]));
  const localReplies = stored.filter((row) => LOCAL_REPLY_ID.test(row.externalId));

  let newMessagesCount = 0;

  for (const msg of messagesResult.messages) {
    const known = storedById.get(msg.externalId);
    if (known) {
      // Rows saved before the sender was recognised show our own words as the carrier's.
      if (msg.direction === 'OUTBOUND' && known.direction === 'INBOUND') {
        await prisma.carrierTicketMessage.update({
          where: { id: known.id },
          data: { direction: 'OUTBOUND', authorName: msg.authorName },
        });
      }
      continue;
    }

    // A reply sent from here was stored under a local id: adopt the carrier's id, never store it twice.
    const twin = msg.direction === 'OUTBOUND'
      ? localReplies.findIndex((row) => row.body.trim() === msg.body)
      : -1;
    if (twin !== -1) {
      const [row] = localReplies.splice(twin, 1);
      await prisma.carrierTicketMessage.update({ where: { id: row.id }, data: { externalId: msg.externalId, sentAt: msg.sentAt } });
      continue;
    }

    // 1) Append message to DB (P2002 handles dedupe at table level)
    const appendResult = await ticketThreadService.appendMessage(thread.id, {
      companyId,
      direction: msg.direction || 'INBOUND',
      externalId: msg.externalId,
      body: msg.body,
      authorName: msg.authorName,
      sentAt: msg.sentAt,
    });

    if (appendResult.duplicate) {
      continue;
    }

    newMessagesCount++;

    // Only process automation/notifications for INBOUND messages
    if (msg.direction !== 'INBOUND') {
      continue;
    }

    const idempotencyKey = `shipticketmsg:${companyId}:${thread.id}:${msg.externalId}`;

    // 2) Atomic claim in ai_runtime_ledger before taking any external/notification action (T00 §2.3)
    let claimed = false;
    try {
      await prisma.aiRuntimeLedger.create({
        data: {
          companyId,
          idempotencyKey,
          channel: 'CARRIER_SYNC',
          status: 'RUNNING',
          metadata: JSON.stringify({
            threadId: thread.id,
            externalId: msg.externalId,
            code: thread.code,
          }),
        },
      });
      claimed = true;
    } catch (err) {
      if (err.code === 'P2002') {
        // Another worker or run already claimed this message
        continue;
      }
      console.warn(`[CARRIER-SYNC] Ledger claim failed for ${idempotencyKey}:`, err.message);
      continue;
    }

    if (!claimed) continue;

    // 3) Create platform notification once claimed
    try {
      await prisma.aiNotification.create({
        data: {
          companyId,
          type: 'AGENT_SHIPPING_CARRIER_REPLY',
          severity: 'medium',
          title: `رد جديد من ${thread.providerKey}`,
          message: String(msg.body || '').slice(0, 150),
          metadata: JSON.stringify({
            threadId: thread.id,
            orderId: thread.orderId,
            code: thread.code,
            externalId: msg.externalId,
          }),
        },
      });
    } catch (notifErr) {
      console.warn(`[CARRIER-SYNC] Notification creation failed:`, notifErr.message);
    }

    // 4) Apply reply policy (deterministic): defer intelligent replies to Yasmin autonomous support cycle
    const policy = ticketThreadService.applyReplyPolicy(thread, msg, settings);

    const agentReplies =
      settings.enabled === true &&
      settings.autoReply === true &&
      !autonomousSupportService.FINANCIAL_PROHIBITION_RE.test(String(msg.body || ''));

    if (agentReplies) {
      await prisma.carrierTicket.update({
        where: { id: thread.id },
        data: { status: 'OPEN' },
      });

      await prisma.aiRuntimeLedger.update({
        where: { idempotencyKey },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
    } else if (policy === 'AUTO_REPLY') {
      try {
        const replyText = 'العنوان ورقم الهاتف مؤكد، التسليم متاح غداً.';
        const replyRes = await adapter.reply({
          companyId,
          ticketId: thread.externalId,
          message: replyText,
        });

        await ticketThreadService.appendMessage(thread.id, {
          companyId,
          direction: 'OUTBOUND',
          externalId: replyRes?.externalId || `out-${Date.now()}`,
          body: replyText,
          authorName: 'الوكيل الذكي للشحن (رد تلقائي)',
          sentAt: new Date(),
        });

        await prisma.aiRuntimeLedger.update({
          where: { idempotencyKey },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
      } catch (replyErr) {
        console.error(`[CARRIER-SYNC] Auto-reply failed for thread ${thread.id}:`, replyErr.message);
        await prisma.aiRuntimeLedger.update({
          where: { idempotencyKey },
          data: { status: 'FAILED' },
        });
      }
    } else {
      // NEEDS_APPROVAL: update status to PENDING_MERCHANT
      await prisma.carrierTicket.update({
        where: { id: thread.id },
        data: { status: 'PENDING_MERCHANT' },
      });

      await prisma.aiRuntimeLedger.update({
        where: { idempotencyKey },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
    }
  }

  if (messagesResult.closed === true) {
    await prisma.carrierTicket.update({ where: { id: thread.id }, data: { status: 'CLOSED' } });
  }

  return { newMessagesCount };
}

async function syncTickets(options = {}) {
  const prisma = getSharedPrismaClient();
  const { companyId = null, providerKey = null, code = null, threadId = null, repliesOnly = false } = options;

  let totalNewMessages = 0;
  let syncedThreads = 0;

  // Single-thread or manual test sync
  if (threadId) {
    const thread = await prisma.carrierTicket.findUnique({ where: { id: threadId } });
    if (!thread) return { success: false, error: 'Thread not found' };
    // Never sync a thread that belongs to another tenant
    if (companyId && thread.companyId !== companyId) {
      return { success: false, error: 'Thread not found' };
    }

    const settings = await ticketThreadService.getSettings(thread.companyId);
    const adapter = getTicketAdapter({ providerKey: thread.providerKey });
    const res = await syncThreadMessages({ prisma, companyId: thread.companyId, thread, adapter, settings });
    if (res.newMessagesCount > 0) {
      notifyThreadUpdated(thread.companyId, thread.id, res.newMessagesCount);
    }
    return { success: true, syncedThreads: 1, newMessagesCount: res.newMessagesCount };
  }

  // DEMO carrier targeted sync (for tests and local QA verification)
  if (providerKey === 'DEMO' && companyId) {
    const settings = await ticketThreadService.getSettings(companyId);
    const adapter = getTicketAdapter({ providerKey: 'DEMO' });

    // Seed/upsert demo thread
    const demoThread = await ticketThreadService.upsertThread({
      companyId,
      providerKey: 'DEMO',
      externalId: 'demo-ticket-001',
      code: code || 'QA-SHIP-001',
      subject: 'استفسار عن عنوان الشحنة ورقم هاتف العميل',
    });

    const res = await syncThreadMessages({ prisma, companyId, thread: demoThread, adapter, settings });
    return { success: true, syncedThreads: 1, newMessagesCount: res.newMessagesCount, threadId: demoThread.id };
  }

  // General multi-carrier company sync (any shipping app OR enabled autonomous support)
  const companyQuery = companyId
    ? [{ companyId }]
    : await collectSyncCompanyIds(prisma);

  for (const item of companyQuery) {
    const cId = item.companyId;
    const settings = await ticketThreadService.getSettings(cId);
    if (repliesOnly && !(settings.enabled === true && settings.autoReply === true)) continue;

    if (settings.enabled === true && settings.autoDiscover === true && (await companyHasTurbo(prisma, cId))) {
      try {
        await discoverTickets({ companyId: cId, providerKey: 'TURBO', limit: Math.min(settings.maxPerRun || 15, 25) });
      } catch (discErr) {
        console.warn(`[CARRIER-SYNC] Auto-discover error for ${cId}:`, discErr.message);
      }
    }

    if (repliesOnly) {
      await autonomousSupportService
        .runCompanyCycle(cId, { force: true, autoReturns: false })
        .catch((err) => console.warn(`[CARRIER-SYNC] Quick reply cycle failed for ${cId}:`, err.message));
      continue;
    }

    const maxPerRun = settings.maxPerRun || 25;
    const openThreads = await prisma.carrierTicket.findMany({
      where: {
        companyId: cId,
        status: { notIn: ['RESOLVED', 'CLOSED'] },
      },
      take: maxPerRun,
      orderBy: { updatedAt: 'desc' },
    });

    for (const thread of openThreads) {
      try {
        const adapter = getTicketAdapter({ providerKey: thread.providerKey });
        const res = await syncThreadMessages({ prisma, companyId: cId, thread, adapter, settings });
        syncedThreads++;
        totalNewMessages += res.newMessagesCount;
      } catch (threadErr) {
        console.warn(`[CARRIER-SYNC] Error syncing thread ${thread.id}:`, threadErr.message);
      }
    }
  }

  if (repliesOnly) return { success: true };

  let autonomous = null;
  try {
    if (companyId) {
      autonomous = await autonomousSupportService.runCompanyCycle(companyId);
    } else {
      autonomous = await autonomousSupportService.runEnabledCompanies();
    }
  } catch (autoErr) {
    console.warn('[CARRIER-SYNC] Autonomous support cycle failed:', autoErr.message);
  }

  return { success: true, syncedThreads, totalNewMessages, autonomous };
}

/**
 * Pull the carrier's own ticket list and register any ticket we do not track yet.
 * Without this the inbox only ever shows tickets created from inside MaxP, which is
 * why a merchant opening the page usually saw an empty list.
 * It also catches carrier follow-ups on tickets already answered here: one list request
 * tells which tickets changed, so only those are fetched.
 */
async function discoverTickets({ companyId, providerKey = 'TURBO', limit = 10 } = {}) {
  const prisma = getSharedPrismaClient();
  if (!companyId) return { success: false, error: 'companyId is required' };

  const manualTicketAdapter = require('../services/shipping/adapters/manualTicketAdapter');
  const adapter = getTicketAdapter({ providerKey });
  if (!adapter || adapter === manualTicketAdapter || typeof adapter.listTickets !== 'function') {
    return {
      success: false,
      code: 'PROVIDER_UNSUPPORTED',
      error: 'شركة الشحن هذه لا تدعم جلب التذاكر تلقائياً',
    };
  }

  const importLimit = Math.min(Math.max(Number(limit) || 10, 1), LIST_DEPTH);
  let listed;
  try {
    listed = await adapter.listTickets({ companyId, page: 1, perPage: LIST_DEPTH });
  } catch (listErr) {
    return { success: false, code: 'LIST_FAILED', error: listErr.message };
  }

  if (!listed || listed.success !== true || !Array.isArray(listed.tickets)) {
    return { success: false, code: 'LIST_FAILED', error: listed?.error || 'تعذر جلب تذاكر شركة الشحن' };
  }

  const settings = await ticketThreadService.getSettings(companyId);
  let scanned = 0;
  let created = 0;
  let newMessagesCount = 0;
  let synced = 0;

  for (const ticket of listed.tickets) {
    const externalId = String(ticket?.id ?? ticket?.ticket_id ?? ticket?.externalId ?? '').trim();
    if (!externalId) continue;
    scanned++;

    const existing = await prisma.carrierTicket.findUnique({
      where: { companyId_providerKey_externalId: { companyId, providerKey, externalId } },
      select: { id: true, status: true },
    });

    if (!existing && scanned > importLimit) continue;

    if (existing) {
      if (isTicketClosed(ticket)) {
        if (existing.status !== 'CLOSED') {
          await prisma.carrierTicket.update({ where: { id: existing.id }, data: { status: 'CLOSED' } });
        }
        continue;
      }
      // Already tracked: only worth a sync when its last message is one we have not stored.
      const lastMessage = mapTurboTicketMessage(ticket?.last_message);
      if (!lastMessage) continue;
      const seen = await prisma.carrierTicketMessage.findFirst({
        where: { companyId, ticketId: existing.id, externalId: lastMessage.externalId },
        select: { id: true },
      });
      if (seen) continue;
    }

    if (++synced > MAX_SYNCS_PER_PASS) break;

    const thread = await ticketThreadService.upsertThread({
      companyId,
      providerKey,
      externalId,
      code: ticket?.code ? String(ticket.code) : null,
      subject: String(ticket?.subject || ticket?.title || '').trim().slice(0, 120) || null,
    });

    if (!existing) created++;

    try {
      const res = await syncThreadMessages({ prisma, companyId, thread, adapter, settings });
      newMessagesCount += res.newMessagesCount;
    } catch (msgErr) {
      console.warn(`[CARRIER-SYNC] Message sync failed for ticket ${externalId}:`, msgErr.message);
    }
  }

  if (created > 0 || newMessagesCount > 0) notifyThreadUpdated(companyId, null, newMessagesCount);

  return { success: true, scanned, created, newMessagesCount };
}

function start() {
  if (cronInterval) return;
  console.log('🚀 [CARRIER-SYNC] Starting carrier sync & autonomous support cron (replies every 2 min, full every 10)...');
  let tick = 0;

  cronInterval = setInterval(async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      tick += 1;
      await syncTickets({ repliesOnly: tick % FULL_SYNC_EVERY !== 0 });
    } catch (err) {
      console.error('❌ [CARRIER-SYNC] Cron cycle error:', err);
    } finally {
      isRunning = false;
    }
  }, TICK_MS);
}

function stop() {
  if (cronInterval) {
    clearInterval(cronInterval);
    cronInterval = null;
    console.log('🛑 [CARRIER-SYNC] Carrier ticket sync cron stopped.');
  }
}

module.exports = {
  start,
  stop,
  syncTickets,
  discoverTickets,
};
