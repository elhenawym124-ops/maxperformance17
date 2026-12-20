/**
 * Autonomous Support & Shipping Operations Service
 *
 * Periodically inspects pending/unreviewed returns, unread Turbo shipment conversations,
 * and unread/pending carrier tickets for opted-in companies. Only wakes the company's
 * active support AI agent (e.g., ياسمين) when actionable, un-processed work exists,
 * guarding every item with ai_runtime_ledger idempotency keys.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const aiServiceAdminClient = require('../aiServiceAdminClient');
const ticketThreadService = require('./ticketThreadService');

let _cachedTurboService = null;
function getTurboServiceClass() {
  if (!_cachedTurboService) {
    _cachedTurboService = require('../turboService');
  }
  return _cachedTurboService;
}

const FINANCIAL_PROHIBITION_RE =
  /(مبلغ|تعويض|فلوس|استرداد|خصم|refund|compensation|money|penalty)/i;
const COOLDOWN_HOURS = 12;
const MAX_RETURNS_PER_CYCLE = 3;
const MAX_SHIP_CONVS_PER_CYCLE = 4;
const MAX_TICKETS_PER_CYCLE = 4;

const inFlightCompanies = new Set();
const scheduledCompanyTimers = new Map();

function parseSettingsObject(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function resolveSupportAgentFromList(agents = [], preferredId = null) {
  const active = (Array.isArray(agents) ? agents : []).filter(
    (a) => a && String(a.status || '').toUpperCase() === 'ACTIVE'
  );
  if (active.length === 0) return null;

  if (preferredId) {
    const exact = active.find((a) => a.id === preferredId);
    if (exact) return exact;
    return null;
  }

  return (
    active.find((a) => ['CUSTOMER_SUPPORT', 'SUPPORT'].includes(String(a.role || '').toUpperCase())) ||
    active.find((a) => a.templateId === 'whatsapp-support-agent') ||
    null
  );
}

async function resolveSupportAgent(companyId, settings = {}, deps = {}) {
  const listAgents = deps.listAgents || aiServiceAdminClient.listAgents;
  const agents = await listAgents(companyId, 'ACTIVE');
  return resolveSupportAgentFromList(agents, settings.autonomousAgentId || null);
}

async function collectPendingWork(companyId, settings = {}, deps = {}) {
  const prisma = deps.prisma || getSharedPrismaClient();
  const threadSvc = deps.ticketThreadService || ticketThreadService;
  const sinceCooldown = new Date(Date.now() - COOLDOWN_HOURS * 60 * 60 * 1000);
  const returns = [];
  const tickets = [];
  const shipmentConversations = [];

  // 1) Unreviewed PENDING returns on /returns
  if (settings.autoReturns === true && prisma.returnRequest?.findMany) {
    const candidates = await prisma.returnRequest.findMany({
      where: {
        companyId,
        status: 'PENDING',
        isReviewed: false,
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        order: { select: { orderNumber: true, turboTrackingNumber: true } },
      },
    });

    for (const reqRow of candidates) {
      if (returns.length >= MAX_RETURNS_PER_CYCLE) break;
      const key = `autosupport:ret:${companyId}:${reqRow.id}`;
      const existing = prisma.aiRuntimeLedger?.findFirst
        ? await prisma.aiRuntimeLedger.findFirst({
            where: {
              idempotencyKey: key,
              OR: [
                { status: 'RUNNING' },
                { status: 'COMPLETED', updatedAt: { gte: sinceCooldown } },
              ],
            },
            select: { id: true },
          }).catch(() => null)
        : null;
      if (existing) continue;

      returns.push({
        id: reqRow.id,
        orderNumber: reqRow.order?.orderNumber || reqRow.id,
        trackingNumber: reqRow.trackingNumber || reqRow.order?.turboTrackingNumber || null,
        ledgerKey: key,
      });
    }
  }

  // 2) Unread / pending carrier tickets (excluding financial/compensation disputes)
  if (settings.autoReply === true && prisma.carrierTicket?.findMany) {
    const openTickets = await prisma.carrierTicket.findMany({
      where: {
        companyId,
        status: { notIn: ['RESOLVED', 'CLOSED'] },
      },
      orderBy: [{ unreadCount: 'desc' }, { lastMessageAt: 'desc' }],
      take: 12,
    });

    for (const ticket of openTickets) {
      if (tickets.length >= MAX_TICKETS_PER_CYCLE) break;
      const latestMsg = prisma.carrierTicketMessage?.findFirst
        ? await prisma.carrierTicketMessage.findFirst({
            where: { ticketId: ticket.id },
            orderBy: [{ sentAt: 'desc' }, { createdAt: 'desc' }],
          })
        : null;
      if (!latestMsg || latestMsg.direction !== 'INBOUND') continue;

      const policy = threadSvc.applyReplyPolicy(ticket, latestMsg, settings);
      if (policy !== 'AUTO_REPLY' && FINANCIAL_PROHIBITION_RE.test(String(latestMsg.body || ''))) {
        continue;
      }

      const msgStamp = latestMsg.externalId || latestMsg.id;
      const key = `autosupport:ticket:${companyId}:${ticket.id}:${msgStamp}`;
      const existing = prisma.aiRuntimeLedger?.findUnique
        ? await prisma.aiRuntimeLedger.findUnique({ where: { idempotencyKey: key }, select: { id: true } }).catch(() => null)
        : null;
      if (existing) continue;

      tickets.push({
        id: ticket.id,
        externalId: ticket.externalId,
        code: ticket.code || null,
        subject: ticket.subject || null,
        latestMessagePreview: String(latestMsg.body || '').slice(0, 140),
        ledgerKey: key,
      });
    }
  }

  // 3) Unread Turbo shipment conversations
  if (settings.autoShipmentConversations === true) {
    try {
      const company = prisma.company?.findUnique
        ? await prisma.company.findUnique({
            where: { id: companyId },
            select: { turboApiKey: true, turboMainClientCode: true, turboEnabled: true },
          })
        : null;

      if (company && (company.turboApiKey || company.turboMainClientCode) && company.turboEnabled !== false) {
        const TurboSvc = deps.TurboService || getTurboServiceClass();
        const turboService = new TurboSvc(null, companyId);
        const convRes = await turboService.getConversations({ page: 1, isRead: 0 });
        const rawList = Array.isArray(convRes?.conversations) ? convRes.conversations : [];
        for (const conv of rawList) {
          if (shipmentConversations.length >= MAX_SHIP_CONVS_PER_CYCLE) break;
          const code = String(conv.code || conv.shipment_code || conv.tracking_code || '').trim();
          if (!code) continue;
          const unreadCount = Number(
            conv.un_read_messages_count ?? conv.unread_messages_count ?? conv.unread_count ?? (conv.is_seen === false || conv.is_read === 0 ? 1 : 0)
          );
          if (unreadCount <= 0) continue;

          const lastMsgObj = conv.last_message && typeof conv.last_message === 'object' ? conv.last_message : null;
          const stamp = String(
            lastMsgObj?.id || lastMsgObj?.created_at || conv.updated_at || conv.last_message_at || 'unread'
          )
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .slice(0, 40);
          const key = `autosupport:shipconv:${companyId}:${code}:${stamp || 'u'}`;
          const existing = prisma.aiRuntimeLedger?.findUnique
            ? await prisma.aiRuntimeLedger.findUnique({ where: { idempotencyKey: key }, select: { id: true } }).catch(() => null)
            : null;
          if (existing) continue;

          shipmentConversations.push({
            code,
            lastMessagePreview: String(
              lastMsgObj?.message || lastMsgObj?.content || conv.last_message || conv.message || ''
            ).slice(0, 140),
            ledgerKey: key,
          });
        }
      }
    } catch (convErr) {
      console.warn(`[AUTONOMOUS-SUPPORT] Unread shipment conversation scan failed for ${companyId}:`, convErr.message);
    }
  }

  return { returns, tickets, shipmentConversations };
}

async function claimLedgerItems(prisma, companyId, items, kind) {
  const claimed = [];
  for (const item of items) {
    if (!prisma.aiRuntimeLedger?.upsert && !prisma.aiRuntimeLedger?.create) {
      claimed.push(item);
      continue;
    }
    try {
      const existing = await prisma.aiRuntimeLedger.findUnique({
        where: { idempotencyKey: item.ledgerKey },
        select: { id: true, status: true },
      }).catch(() => null);

      if (existing) {
        if (existing.status === 'RUNNING') continue;
        await prisma.aiRuntimeLedger.update({
          where: { id: existing.id },
          data: { status: 'RUNNING', lockedAt: new Date(), completedAt: null },
        });
      } else {
        await prisma.aiRuntimeLedger.create({
          data: {
            companyId,
            idempotencyKey: item.ledgerKey,
            channel: 'AUTONOMOUS_SUPPORT',
            status: 'RUNNING',
            metadata: JSON.stringify({ kind, itemId: item.id || item.code }),
          },
        });
      }
      claimed.push(item);
    } catch (err) {
      if (err.code === 'P2002') continue;
      console.warn(`[AUTONOMOUS-SUPPORT] Ledger claim error (${item.ledgerKey}):`, err.message);
    }
  }
  return claimed;
}

async function finalizeLedgerItems(prisma, keys, status) {
  if (!keys.length || !prisma.aiRuntimeLedger?.updateMany) return;
  try {
    await prisma.aiRuntimeLedger.updateMany({
      where: { idempotencyKey: { in: keys } },
      data: {
        status,
        ...(status === 'COMPLETED' ? { completedAt: new Date() } : {}),
      },
    });
  } catch (err) {
    console.warn('[AUTONOMOUS-SUPPORT] Failed updating ledger status:', err.message);
  }
}

function buildAutonomousPrompt({ returns, tickets, shipmentConversations }) {
  const sections = [
    'تشغيل تلقائي مجدول للوكيل — نفّذي المهام المحددة بدقة وبدون سؤال المالك إلا إذا كانت حالة مالية متنازع عليها تحتاج اعتماد بشري:',
  ];

  if (returns.length > 0) {
    const retLines = returns
      .map((r) => `- ${r.orderNumber}${r.trackingNumber ? ` (شحنة ${r.trackingNumber})` : ''}`)
      .join('\n');
    sections.push(
      `1) المرتجعات غير المُراجَعة في /returns (تجنبي تماماً تعديل الطلبات المُراجَعة سابقاً):\n${retLines}\nلكل طلب: افحصي return_request_get و return_options_list و return_courier_audit و customer_chat_history، ثم حدّثي الطلب عبر return_request_update (تحديد الجهة المسؤولة، السبب، نوع المرتجع، ملاحظات إدارية توثق دليل الواتساب وتيربو أو أي تلاعب من المندوب، و is_reviewed: true إذا كان القرار واضحاً ومؤكداً؛ ولو هناك نزاع مالي أو التباس اكتبي ملاحظة توضيحية واتركي is_reviewed: false).`
    );
  }

  if (shipmentConversations.length > 0) {
    const convLines = shipmentConversations
      .map((c) => `- شحنة ${c.code}${c.lastMessagePreview ? `: "${c.lastMessagePreview}"` : ''}`)
      .join('\n');
    sections.push(
      `2) محادثات الشحنات غير المقروءة (Turbo):\n${convLines}\nلكل شحنة: اقرئي shipment_conversation_get و shipment_track و customer_chat_history أولاً، ثم ردّي فعلياً عبر shipment_conversation_send برد مهني موثق بحقائق شات العميل (تأكيد المواعيد، الاعتراض وطلب سجل المكالمات إذا كذّب المندوب العميل، أو إيقاف التسليم إذا ألغى العميل في الشات).`
    );
  }

  if (tickets.length > 0) {
    const ticketLines = tickets
      .map((t) => `- تذكرة ${t.externalId || t.id}${t.code ? ` (شحنة ${t.code})` : ''}${t.latestMessagePreview ? `: "${t.latestMessagePreview}"` : ''}`)
      .join('\n');
    sections.push(
      `3) تذاكر شركة الشحن المفتوحة/الواردة:\n${ticketLines}\nلكل تذكرة: راجعي shipping_ticket_get و customer_chat_history، وردّي عبر shipping_ticket_reply بالمعلومات/التأكيدات/الاعتراضات المطلوبة، ولا توافقي تلقائياً على أي تعويضات مالية أو خصومات.`
    );
  }

  sections.push('اختمي بملخص قصير بالأرقام لما تم تنفيذه وما يحتاج متابعة بشرية إن وجد.');
  return sections.join('\n\n');
}

async function runCompanyCycle(companyId, options = {}, deps = {}) {
  if (!companyId) return { success: false, error: 'companyId is required' };
  if (inFlightCompanies.has(companyId)) {
    return { success: true, skipped: true, reason: 'ALREADY_RUNNING' };
  }

  inFlightCompanies.add(companyId);
  const prisma = deps.prisma || getSharedPrismaClient();
  const threadSvc = deps.ticketThreadService || ticketThreadService;
  const chatWithAgent = deps.chatWithAgent || aiServiceAdminClient.chatWithAgent;

  try {
    const settings = await threadSvc.getSettings(companyId);
    if (!options.force && settings.enabled !== true) {
      return { success: true, skipped: true, reason: 'AUTOMATION_DISABLED' };
    }

    const effectiveSettings = options.force
      ? {
          ...settings,
          autoReturns: options.autoReturns ?? settings.autoReturns,
          autoReply: options.autoReply ?? settings.autoReply,
          autoShipmentConversations:
            options.autoShipmentConversations ?? settings.autoShipmentConversations,
        }
      : settings;

    if (
      !effectiveSettings.autoReturns &&
      !effectiveSettings.autoReply &&
      !effectiveSettings.autoShipmentConversations
    ) {
      return { success: true, skipped: true, reason: 'NO_QUEUES_ENABLED' };
    }

    const agent = await resolveSupportAgent(companyId, effectiveSettings, deps);
    if (!agent) {
      return { success: true, skipped: true, reason: 'NO_ACTIVE_SUPPORT_AGENT' };
    }

    const pending = await collectPendingWork(companyId, effectiveSettings, deps);
    if (
      pending.returns.length === 0 &&
      pending.tickets.length === 0 &&
      pending.shipmentConversations.length === 0
    ) {
      return { success: true, skipped: true, reason: 'NO_PENDING_WORK' };
    }

    const claimedReturns = await claimLedgerItems(prisma, companyId, pending.returns, 'return');
    const claimedTickets = await claimLedgerItems(prisma, companyId, pending.tickets, 'ticket');
    const claimedConvs = await claimLedgerItems(
      prisma,
      companyId,
      pending.shipmentConversations,
      'shipconv'
    );

    if (claimedReturns.length === 0 && claimedTickets.length === 0 && claimedConvs.length === 0) {
      return { success: true, skipped: true, reason: 'ALL_CLAIMED' };
    }

    const allKeys = [
      ...claimedReturns.map((i) => i.ledgerKey),
      ...claimedTickets.map((i) => i.ledgerKey),
      ...claimedConvs.map((i) => i.ledgerKey),
    ];

    const dayKey = new Date().toISOString().slice(0, 10);
    const threadId = `autonomous-support-${companyId}-${dayKey}`;
    const prompt = buildAutonomousPrompt({
      returns: claimedReturns,
      tickets: claimedTickets,
      shipmentConversations: claimedConvs,
    });

    try {
      const agentRes = await chatWithAgent({
        companyId,
        agentId: agent.id,
        message: prompt,
        threadId,
        conversationId: threadId,
        customerId: 'autonomous-cron',
        channel: 'dashboard',
        memoryContext: { chatMode: 'manager', source: 'autonomous_cron' },
      });

      await finalizeLedgerItems(prisma, allKeys, 'COMPLETED');

      const summary = String(agentRes?.reply || agentRes?.result?.reply || '').slice(0, 300);
      if (prisma.aiNotification?.create) {
        await prisma.aiNotification
          .create({
            data: {
              companyId,
              type: 'AGENT_AUTONOMOUS_SUPPORT_RUN',
              severity: 'info',
              title: `تشغيل تلقائي: ${agent.name || 'وكيل الدعم'}`,
              message:
                summary ||
                `تمت معالجة ${claimedReturns.length} مرتجع، ${claimedConvs.length} محادثة شحنة، ${claimedTickets.length} تذكرة.`,
              metadata: JSON.stringify({
                agentId: agent.id,
                agentName: agent.name,
                returns: claimedReturns.map((r) => r.orderNumber),
                shipmentConversations: claimedConvs.map((c) => c.code),
                tickets: claimedTickets.map((t) => t.externalId || t.id),
              }),
            },
          })
          .catch(() => null);
      }

      return {
        success: true,
        skipped: false,
        agentId: agent.id,
        agentName: agent.name,
        processed: {
          returns: claimedReturns.length,
          shipmentConversations: claimedConvs.length,
          tickets: claimedTickets.length,
        },
        reply: summary,
      };
    } catch (execErr) {
      await finalizeLedgerItems(prisma, allKeys, 'FAILED');
      console.error(`[AUTONOMOUS-SUPPORT] Agent execution failed for ${companyId}:`, execErr.message);
      return { success: false, error: execErr.message };
    }
  } finally {
    inFlightCompanies.delete(companyId);
  }
}

async function runEnabledCompanies(deps = {}) {
  const prisma = deps.prisma || getSharedPrismaClient();
  const threadSvc = deps.ticketThreadService || ticketThreadService;

  const companies = await prisma.company.findMany({
    where: { isActive: true },
    select: { id: true, settings: true },
  });

  const results = [];
  for (const company of companies) {
    const parsed = parseSettingsObject(company.settings);
    const threadSettings = parsed.shipping_agent_threads || {};
    if (
      threadSettings.enabled !== true ||
      (!threadSettings.autoReturns &&
        !threadSettings.autoReply &&
        !threadSettings.autoShipmentConversations)
    ) {
      continue;
    }

    const res = await runCompanyCycle(company.id, {}, { ...deps, prisma, ticketThreadService: threadSvc });
    results.push({ companyId: company.id, ...res });
  }

  return { success: true, ranCompanies: results.length, results };
}

function scheduleCompanyCycle(companyId, options = {}, deps = {}) {
  if (!companyId) return false;
  if (scheduledCompanyTimers.has(companyId) || inFlightCompanies.has(companyId)) {
    return false;
  }

  const delayMs = Math.max(0, Math.min(Number(options.delayMs) || 5000, 60000));
  const timer = setTimeout(() => {
    scheduledCompanyTimers.delete(companyId);
    runCompanyCycle(companyId, options, deps).catch((err) => {
      console.warn(`[AUTONOMOUS-SUPPORT] Scheduled cycle failed for ${companyId}:`, err.message);
    });
  }, delayMs);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  scheduledCompanyTimers.set(companyId, timer);
  return true;
}

module.exports = {
  resolveSupportAgentFromList,
  resolveSupportAgent,
  collectPendingWork,
  buildAutonomousPrompt,
  runCompanyCycle,
  runEnabledCompanies,
  scheduleCompanyCycle,
};
