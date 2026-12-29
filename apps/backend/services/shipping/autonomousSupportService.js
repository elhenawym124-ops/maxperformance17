/**
 * Autonomous Support & Shipping Operations Service
 *
 * Inspects pending/unreviewed returns, unread Turbo shipment conversations,
 * and unread/pending carrier tickets for opted-in companies. Executes each item
 * as a small focused micro-task against the active support agent (e.g. ياسمين)
 * so the per-turn tool limit is never exhausted before saving writes, and verifies
 * persisted DB writes before marking ledger keys COMPLETED.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const aiServiceAdminClient = require('../aiServiceAdminClient');
const ticketThreadService = require('./ticketThreadService');
const { listTurboServices } = require('../turbo/turboAccounts');

let _cachedShippingProvider = null;
function supportsCarrierTicketReply(providerKey) {
  if (!providerKey) return true; // legacy rows/tests without providerKey default to supported
  const key = String(providerKey).trim().toUpperCase();
  if (key === 'TURBO' || key === 'DEMO' || key.endsWith('_DEMO')) return true;
  try {
    if (!_cachedShippingProvider) {
      _cachedShippingProvider = {
        getTicketAdapter: require('../shippingProviderService').getTicketAdapter,
        manualTicketAdapter: require('./adapters/manualTicketAdapter'),
      };
    }
    const adapter = _cachedShippingProvider.getTicketAdapter({ providerKey: key });
    return Boolean(adapter && adapter !== _cachedShippingProvider.manualTicketAdapter);
  } catch {
    return false;
  }
}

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
const RETURNS_SCAN_LIMIT = 50; // returns waiting for the owner must not hide the older ones
const MAX_SHIP_CONVS_PER_CYCLE = 10;
const MAX_TICKETS_PER_CYCLE = 10;
const REPLY_CONCURRENCY = 3;
const MAX_REPLIES_PER_TICKET_PER_DAY = 8; // the carrier has a bot too: never let the two chat forever
const MAX_REPLY_ATTEMPTS = 3;
const STALE_RUN_MS = 15 * 60 * 1000;

function ledgerAttempts(row) {
  return Number(parseSettingsObject(row?.metadata).attempts) || 1;
}

/** A reply cut off by a server restart stays RUNNING forever: treat it as failed. */
function isStaleRun(row) {
  return row?.status === 'RUNNING' && Boolean(row.lockedAt) && Date.now() - new Date(row.lockedAt).getTime() > STALE_RUN_MS;
}

/** A FAILED reply is retried on later cycles until MAX_REPLY_ATTEMPTS. */
function isRetryableReply(row) {
  return (row?.status === 'FAILED' || isStaleRun(row)) && ledgerAttempts(row) < MAX_REPLY_ATTEMPTS;
}

/** A return is reviewed again when its last run failed or was cut off, or once its cooldown is over. */
function isReturnDue(row, sinceCooldown) {
  if (!row || isRetryableReply(row)) return true;
  if (row.status === 'RUNNING' && !isStaleRun(row)) return false;
  return new Date(row.updatedAt).getTime() < sinceCooldown.getTime();
}

/**
 * True only when the agent really ran `toolName` and the backend accepted it.
 * Write tools wrap their output as {status:'EXECUTED', result:{success}}, so the
 * pipeline's own status says "success" even when the send failed.
 */
function toolCallSucceeded(res, toolName) {
  const calls = Array.isArray(res?.tool_calls) ? res.tool_calls : [];
  return calls.some((tc) => {
    if (!tc || (tc.tool || tc.name) !== toolName) return false;
    if (tc.status && tc.status !== 'success') return false;
    const out = tc.result && typeof tc.result === 'object' ? tc.result : {};
    const inner = out.result && typeof out.result === 'object' ? out.result : out;
    return inner.success === true;
  });
}

/** Carrier that really holds the ticket's shipment, when it is not the one the ticket was opened with. */
async function findOtherCarrier(prisma, companyId, ticket) {
  if (!prisma.shipment?.findMany) return null;
  const inSubject = String(ticket.subject || '').match(/ORD-[\d-]+|\b[A-Z]{2}\d{6,}\b/g) || [];
  const refs = [...new Set([ticket.code, ...inSubject])].filter((ref) => ref && String(ref) !== String(ticket.externalId));
  if (refs.length === 0) return null;
  const shipments = await prisma.shipment
    .findMany({
      where: { companyId, OR: [{ trackingNumber: { in: refs } }, { order: { orderNumber: { in: refs } } }] },
      select: { carrierType: true, order: { select: { turboTrackingNumber: true } } },
    })
    .catch(() => []);
  const carriers = shipments.flatMap((row) => [
    String(row.carrierType || 'MANUAL').toUpperCase(),
    ...(row.order?.turboTrackingNumber ? ['TURBO'] : []),
  ]);
  const own = String(ticket.providerKey || 'TURBO').toUpperCase();
  return carriers.length === 0 || carriers.includes(own) || carriers.includes('MANUAL') ? null : carriers[0];
}

const CLOSE_REQUEST_RE =
  /(?:(?:برجاء|نرجو|[أا]رجو|رجاء|ياريت|ممكن)\s+(?:من\s+\S+\s+)?(?:غلق|[إا]غلاق|قفل|تقفلوا?)|(?:^|\s)(?:[أا]قفلوا?|[أا]غلقوا?))\s+(?:ال)?تذكر/;
const AI_MESSAGE_RE = /\(AI\)\s*$/;

/** The store asked the carrier to close this ticket, and no person has written anything else since. */
async function isCloseRequested(prisma, ticketId) {
  if (!prisma.carrierTicketMessage?.findMany) return false;
  const sent = await prisma.carrierTicketMessage
    .findMany({
      where: { ticketId, direction: 'OUTBOUND' },
      orderBy: [{ sentAt: 'desc' }, { createdAt: 'desc' }],
      take: 20,
      select: { body: true, authorName: true },
    })
    .catch(() => []);
  const decisive = sent.find((msg) => CLOSE_REQUEST_RE.test(msg.body || '') || !AI_MESSAGE_RE.test(msg.authorName || ''));
  return Boolean(decisive) && CLOSE_REQUEST_RE.test(decisive.body || '');
}

async function runInBatches(items, worker) {
  for (let i = 0; i < items.length; i += REPLY_CONCURRENCY) {
    await Promise.all(items.slice(i, i + REPLY_CONCURRENCY).map(worker));
  }
}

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

function getAgentTemplateSlug(agent) {
  return String(agent?.template_slug || agent?.templateSlug || agent?.templateId || '').trim().toLowerCase();
}

function resolveSupportAgentFromList(agents = [], preferredId = null) {
  const active = (Array.isArray(agents) ? agents : []).filter(
    (a) => a && String(a.status || '').toUpperCase() === 'ACTIVE'
  );
  if (active.length === 0) return null;

  if (preferredId) {
    const exact = active.find((a) => a.id === preferredId);
    return exact || null;
  }

  // Prefer the dedicated operations/support template (whatsapp-support-agent) over
  // unrelated SUPPORT agents (e.g. HR/internal support agents on the same tenant).
  return (
    active.find((a) => getAgentTemplateSlug(a) === 'whatsapp-support-agent') ||
    active.find((a) => ['CUSTOMER_SUPPORT', 'SUPPORT'].includes(String(a.role || '').toUpperCase())) ||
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

  // 1) Unreviewed PENDING returns on /returns (sync missed shipping returns first when running live)
  if (settings.autoReturns === true && deps.syncShippingReturns !== false && !deps.prisma) {
    try {
      const { ensureShippingReturnRequestsSynced } = require('../../controller/returnController');
      if (typeof ensureShippingReturnRequestsSynced === 'function') {
        await ensureShippingReturnRequestsSynced(companyId);
      }
    } catch (syncErr) {
      console.warn(`[AUTONOMOUS-SUPPORT] Sync shipping returns failed for ${companyId}:`, syncErr.message);
    }
  }

  if (settings.autoReturns === true && prisma.returnRequest?.findMany) {
    const candidates = await prisma.returnRequest.findMany({
      where: {
        companyId,
        status: 'PENDING',
        isReviewed: false,
      },
      orderBy: { createdAt: 'desc' },
      take: RETURNS_SCAN_LIMIT,
      include: {
        order: { select: { orderNumber: true, trackingNumber: true, turboTrackingNumber: true, providerKey: true } },
      },
    });

    for (const reqRow of candidates) {
      if (returns.length >= MAX_RETURNS_PER_CYCLE) break;
      const key = `autosupport:v2:ret:${companyId}:${reqRow.id}`;
      const existing = prisma.aiRuntimeLedger?.findUnique
        ? await prisma.aiRuntimeLedger.findUnique({ where: { idempotencyKey: key }, select: { status: true, lockedAt: true, updatedAt: true, metadata: true } }).catch(() => null)
        : null;
      if (!isReturnDue(existing, sinceCooldown)) continue;

      returns.push({
        id: reqRow.id,
        orderNumber: reqRow.order?.orderNumber || reqRow.id,
        trackingNumber: reqRow.trackingNumber || reqRow.order?.trackingNumber || reqRow.order?.turboTrackingNumber || null,
        providerKey: reqRow.order?.providerKey || null,
        prevAdminNotes: reqRow.adminNotes || '',
        ledgerKey: key,
      });
    }
  }

  // 2) Unread / fresh open carrier tickets (excluding financial/compensation disputes)
  if (settings.autoReply === true && prisma.carrierTicket?.findMany) {
    const openTickets = await prisma.carrierTicket.findMany({
      where: {
        companyId,
        status: { notIn: ['RESOLVED', 'CLOSED'] },
        OR: [{ unreadCount: { gt: 0 } }, { status: 'OPEN' }],
      },
      orderBy: [{ unreadCount: 'desc' }, { lastMessageAt: 'desc' }],
      take: 40,
    });

    for (const ticket of openTickets) {
      if (tickets.length >= MAX_TICKETS_PER_CYCLE) break;
      // Skip tickets belonging to carriers without a live ticket-reply API (e.g. BOSTA/MEGA/MANUAL)
      // so the autonomous runner never wastes LLM cycles on guaranteed PROVIDER_UNSUPPORTED calls.
      if (!supportsCarrierTicketReply(ticket.providerKey)) continue;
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
      const key = `autosupport:v2:ticket:${companyId}:${ticket.id}:${msgStamp}`;
      const existing = prisma.aiRuntimeLedger?.findUnique
        ? await prisma.aiRuntimeLedger.findUnique({ where: { idempotencyKey: key }, select: { id: true, status: true, lockedAt: true, metadata: true } }).catch(() => null)
        : null;
      if (existing && !isRetryableReply(existing)) continue;

      const repliesToday = prisma.aiRuntimeLedger?.count
        ? await prisma.aiRuntimeLedger.count({
            where: {
              companyId,
              idempotencyKey: { startsWith: `autosupport:v2:ticket:${companyId}:${ticket.id}:` },
              createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
            },
          })
        : 0;
      if (repliesToday >= MAX_REPLIES_PER_TICKET_PER_DAY) continue;

      tickets.push({
        id: ticket.id,
        externalId: ticket.externalId,
        code: ticket.code || null,
        subject: ticket.subject || null,
        otherCarrier: await findOtherCarrier(prisma, companyId, ticket),
        closeRequested: await isCloseRequested(prisma, ticket.id),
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
        const rawList = [];
        for (const { service } of await listTurboServices(prisma, { companyId, TurboService: TurboSvc })) {
          const convRes = await service.getConversations({ page: 1, isRead: 0 });
          if (Array.isArray(convRes?.conversations)) rawList.push(...convRes.conversations);
        }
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
          const key = `autosupport:v2:shipconv:${companyId}:${code}:${stamp || 'u'}`;
          const existing = prisma.aiRuntimeLedger?.findUnique
            ? await prisma.aiRuntimeLedger.findUnique({ where: { idempotencyKey: key }, select: { id: true, status: true, lockedAt: true, metadata: true } }).catch(() => null)
            : null;
          if (existing && !isRetryableReply(existing)) continue;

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

async function claimLedgerItem(prisma, companyId, item, kind) {
  if (!prisma.aiRuntimeLedger?.create) return true;
  try {
    const existing = await prisma.aiRuntimeLedger.findUnique({
      where: { idempotencyKey: item.ledgerKey },
      select: { id: true, status: true, lockedAt: true, metadata: true },
    }).catch(() => null);

    if (existing) {
      if (existing.status === 'RUNNING' && !isStaleRun(existing)) return false;
      await prisma.aiRuntimeLedger.update({
        where: { id: existing.id },
        data: {
          status: 'RUNNING',
          lockedAt: new Date(),
          completedAt: null,
          metadata: JSON.stringify({
            ...parseSettingsObject(existing.metadata),
            attempts: ledgerAttempts(existing) + 1,
          }),
        },
      });
    } else {
      await prisma.aiRuntimeLedger.create({
        data: {
          companyId,
          idempotencyKey: item.ledgerKey,
          channel: 'AUTONOMOUS_SUPPORT',
          status: 'RUNNING',
          metadata: JSON.stringify({ kind, itemId: item.id || item.code, attempts: 1 }),
        },
      });
    }
    return true;
  } catch (err) {
    if (err.code === 'P2002') return false;
    console.warn(`[AUTONOMOUS-SUPPORT] Ledger claim error (${item.ledgerKey}):`, err.message);
    return false;
  }
}

async function finalizeLedgerItem(prisma, key, status) {
  if (!key || !prisma.aiRuntimeLedger?.updateMany) return;
  try {
    await prisma.aiRuntimeLedger.updateMany({
      where: { idempotencyKey: key },
      data: {
        status,
        ...(status === 'COMPLETED' ? { completedAt: new Date() } : {}),
      },
    });
  } catch (err) {
    console.warn('[AUTONOMOUS-SUPPORT] Failed updating ledger status:', err.message);
  }
}

function buildReturnMicroPrompt(ret) {
  const carrierLabel = ret.providerKey ? ` — شركة الشحن: ${ret.providerKey}` : '';
  return [
    `مهمة تلقائية لمرتجع واحد فقط على /returns: ${ret.orderNumber}${ret.trackingNumber ? ` (شحنة ${ret.trackingNumber})` : ''}${carrierLabel}.`,
    'الخطوات المطلوبة فوراً بالترتيب:',
    '1) استدعي return_request_get و return_options_list و return_courier_audit و customer_chat_history لهذا الطلب.',
    '2) حدّدي قرارين منفصلين من شات العميل (واتساب/ماسنجر) وبيانات شركة الشحن:',
    '   أ) responsible_party = مين السبب في المرتجع:',
    '     • SHIPPING: تقصير أو تلاعب أو عدم تواصل من المندوب/شركة الشحن رغم تأكيد العميل.',
    '     • STORE: منتج غلط أو ناقص أو فيه عيب أو مختلف عن المطلوب.',
    '     • CUSTOMER: العميل رفض أو ألغى أو تعذّر الوصول إليه.',
    '   ب) return_type_id = مين دفع الشحن، مش مين الغلطان. ممنوع تستنتجيه من responsible_party:',
    '     • خدي suggestedReturnType.id من نتيجة return_courier_audit زي ما هو.',
    '     • لو مفيش suggestedReturnType: العميل قال في الشات إنه دفع الشحن للمندوب = النوع بكود RECIPIENT_PAYS، غير كده = SENDER_PAYS.',
    '     • مثال: عميل رفض الاستلام ومدفعش حاجة = responsible_party "CUSTOMER" ونوع المرتجع SENDER_PAYS.',
    '     • ممنوع EXCHANGE/استبدال نهائياً لأن الاستبدال يُسجّل تلقائياً من طلب الاستبدال.',
    '   - reason_id إجباري دائماً (اختاري أنسب سبب من return_options_list.reasons الفعلية للمتجر، وفضّلي السبب اللي تصنيفه defaultRole مطابق لـ responsible_party ولا تتركيه فارغاً أبداً):',
    '     • لو المرتجع بسبب تقصير/تأخير/خطأ من الشحن: اختاري السبب المطابق للشحن من القائمة (وممنوع اختيار «استبدال» لمشاكل الشحن!).',
    '     • لو مرتجع جزئي: اختاري سبب المرتجع الجزئي إن وُجد في قائمة المتجر.',
    '     • لو العميل ألغى أو رفض أو لا يرد / مغلق: اختاري السبب المطابق من قائمة reasons الخاصة بالمتجر.',
    '     • لا تختاري «استبدال» إلا إذا طلب العميل صراحةً استبدال مقاس/منتج في شات العميل.',
    '3) يجب تنفيذ return_request_update الآن حفظاً للنتيجة: مرري responsible_party و reason_id و return_type_id و admin_notes (ملخص الدليل) و is_reviewed: true (إلا لو يوجد نزاع مالي يحتاج المالك فقط، وقتها اكتبي التنبيه في admin_notes مع is_reviewed: false). شركة الشحن وتكلفة الشحن الراجع بيتسجلوا تلقائياً من المرتجع ونوعه: متبعتيهمش.',
  ].join('\n');
}

function buildShipConvMicroPrompt(conv) {
  return [
    `مهمة تلقائية لمحادثة شحنة واحدة على Turbo: كود الشحنة ${conv.code}${conv.lastMessagePreview ? ` ("${conv.lastMessagePreview}")` : ''}.`,
    '1) اقرئي shipment_conversation_get و shipment_track و customer_chat_history.',
    '2) ردّي فوراً عبر shipment_conversation_send برد مهني ومباشر وفق حقيقة شات العميل (تزويد رقم العميل/تأكيد الموعد المتفق عليه، الاعتراض وطلب سجل المكالمات إذا كذّب المندوب، أو إيقاف التسليم لو ألغى العميل)، بدون وعود مالية.',
  ].join('\n');
}

/** Turbo echoes the ticket number as `code` when the ticket has no shipment. */
function hasShipmentCode(ticket) {
  return Boolean(ticket.code) && String(ticket.code) !== String(ticket.externalId);
}

/** What only the merchant can settle. The agent has no conversation to escalate from in a background task. */
function merchantActionFor(ticket) {
  if (ticket.closeRequested) return null;
  if (ticket.otherCarrier) return `الشحنة مع شركة ${ticket.otherCarrier} والتذكرة مفتوحة عند شركة شحن تانية. تابع المشكلة مع ${ticket.otherCarrier}.`;
  if (!hasShipmentCode(ticket) && /كود|بوليص/.test(String(ticket.latestMessagePreview || ''))) {
    return 'شركة الشحن طالبة كود الشحنة، والتذكرة مفتوحة من غير كود. ابعت الكود في التذكرة.';
  }
  return null;
}

async function notifyMerchantAction(prisma, companyId, ticket) {
  const action = merchantActionFor(ticket);
  if (!action || !prisma.aiNotification?.create) return;
  await prisma.aiNotification
    .create({
      data: {
        companyId,
        type: 'AGENT_SHIPPING_CARRIER_REPLY',
        severity: 'high',
        title: `تذكرة ${ticket.externalId} محتاجة تدخلك`,
        message: `${action}${ticket.subject ? ` (${ticket.subject})` : ''}`,
        metadata: JSON.stringify({ threadId: ticket.id, code: ticket.code, externalId: ticket.externalId }),
      },
    })
    .catch(() => null);
}

function buildTicketMicroPrompt(ticket) {
  if (ticket.closeRequested) {
    return [
      `مهمة تلقائية لتذكرة شحن واحدة: تذكرة ${ticket.externalId || ticket.id}. المتجر طلب من شركة الشحن غلق التذكرة دي.`,
      'ردّي مرة واحدة عبر shipping_ticket_reply بسطر واحد: أكّدي إن المتجر عايز التذكرة تتقفل واشكريهم. ممنوع تطلبي إنها تفضل مفتوحة، وممنوع تبعتي كود أو طلب جديد حتى لو الشركة سألت.',
    ].join('\n');
  }
  if (ticket.otherCarrier) {
    return [
      `مهمة تلقائية لتذكرة شحن واحدة: تذكرة ${ticket.externalId || ticket.id}. الشحنة مع شركة ${ticket.otherCarrier}، والتذكرة اتفتحت عند شركة شحن تانية بالغلط.`,
      'ردّي مرة واحدة عبر shipping_ticket_reply: اعتذري إن الشحنة مش عندهم واطلبي غلق التذكرة، من غير أي طلب أو كود. المتجر بيتبلّغ تلقائي.',
    ].join('\n');
  }
  const shipment = hasShipmentCode(ticket)
    ? ` (شحنة ${ticket.code})`
    : ' (مفيش كود شحنة مسجل؛ رقم التذكرة مش كود شحنة. لو الكود مش موجود في رسايل التذكرة أو طلب العميل، متخمنيهوش: قولي للشركة إن المتجر هيبعته. المتجر بيتبلّغ تلقائي)';
  return [
    `مهمة تلقائية لتذكرة شحن واحدة: تذكرة ${ticket.externalId || ticket.id}${shipment}${ticket.latestMessagePreview ? ` ("${ticket.latestMessagePreview}")` : ''}.`,
    '1) راجعي shipping_ticket_get و customer_chat_history.',
    '2) ردّي عبر shipping_ticket_reply بالمعلومات أو التأكيدات أو الاعتراض المطلوب (بدون الموافقة على أي خصم أو تعويض مالي).',
    '3) ممنوع ترك التذكرة بدون رد: لو الشركة طلبت انتظار أو نبّهت إن التذكرة هتتقفل، ردّي بسطر متابعة واحد يفضّلها مفتوحة. إلا لو المتجر طلب غلقها في رسايل التذكرة: ساعتها أكّدي الغلق.',
  ].join('\n');
}

async function runSingleMicroTask({ prisma, companyId, agent, item, kind, prompt, threadPrefix, chatWithAgent, verifyFn }) {
  const claimed = await claimLedgerItem(prisma, companyId, item, kind);
  if (!claimed) return { executed: false, verified: false };

  const threadId = `${threadPrefix}-${companyId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    const res = await chatWithAgent({
      companyId,
      agentId: agent.id,
      message: prompt,
      threadId,
      conversationId: threadId,
      customerId: 'autonomous-cron',
      channel: 'dashboard',
      memoryContext: { chatMode: 'manager', source: 'autonomous_cron' },
    });

    const verified = verifyFn
      ? await verifyFn(res)
      : Boolean(res && res.success !== false && res.status !== 'error');
    await finalizeLedgerItem(prisma, item.ledgerKey, verified ? 'COMPLETED' : 'FAILED');
    return { executed: true, verified, reply: res?.reply || res?.result?.reply || '' };
  } catch (err) {
    await finalizeLedgerItem(prisma, item.ledgerKey, 'FAILED');
    console.warn(`[AUTONOMOUS-SUPPORT] Micro-task ${kind} failed (${item.id || item.code}):`, err.message);
    return { executed: true, verified: false, error: err.message };
  }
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

    let returnsDone = 0;
    let convsDone = 0;
    let ticketsDone = 0;
    const notesSummary = [];

    // Carrier replies first: an unanswered ticket is closed by the carrier after 24h.
    await runInBatches(pending.tickets, async (ticket) => {
      const outcome = await runSingleMicroTask({
        prisma,
        companyId,
        agent,
        item: ticket,
        kind: 'ticket',
        prompt: buildTicketMicroPrompt(ticket),
        threadPrefix: 'auto-tk',
        chatWithAgent,
        verifyFn: async (res) => toolCallSucceeded(res, 'shipping_ticket_reply'),
      });
      if (outcome.executed) await notifyMerchantAction(prisma, companyId, ticket);
      if (outcome.verified) {
        ticketsDone++;
        notesSummary.push(`تذكرة ${ticket.externalId || ticket.id}`);
      }
    });

    await runInBatches(pending.shipmentConversations, async (conv) => {
      const outcome = await runSingleMicroTask({
        prisma,
        companyId,
        agent,
        item: conv,
        kind: 'shipconv',
        prompt: buildShipConvMicroPrompt(conv),
        threadPrefix: 'auto-sc',
        chatWithAgent,
        verifyFn: async (res) => toolCallSucceeded(res, 'shipment_conversation_send'),
      });
      if (outcome.verified) {
        convsDone++;
        notesSummary.push(`شحنة ${conv.code}`);
      }
    });

    for (const ret of pending.returns) {
      const outcome = await runSingleMicroTask({
        prisma,
        companyId,
        agent,
        item: ret,
        kind: 'return',
        prompt: buildReturnMicroPrompt(ret),
        threadPrefix: 'auto-ret',
        chatWithAgent,
        verifyFn: async () => {
          if (!prisma.returnRequest?.findUnique) return true;
          const fresh = await prisma.returnRequest.findUnique({
            where: { id: ret.id },
            select: { isReviewed: true, adminNotes: true },
          }).catch(() => null);
          if (!fresh) return false;
          return Boolean(fresh.isReviewed) || String(fresh.adminNotes || '') !== String(ret.prevAdminNotes || '');
        },
      });
      if (outcome.verified) {
        returnsDone++;
        notesSummary.push(`مرتجع ${ret.orderNumber}`);
      }
    }

    const totalDone = returnsDone + convsDone + ticketsDone;
    if (totalDone > 0 && prisma.aiNotification?.create) {
      await prisma.aiNotification
        .create({
          data: {
            companyId,
            type: 'AGENT_AUTONOMOUS_SUPPORT_RUN',
            severity: 'info',
            title: `تشغيل تلقائي: ${agent.name || 'وكيل الدعم والشحن'}`,
            message: `تمت المعالجة والحفظ: ${returnsDone} مرتجع، ${convsDone} محادثة شحنة، ${ticketsDone} تذكرة (${notesSummary.join('، ')}).`,
            metadata: JSON.stringify({
              agentId: agent.id,
              agentName: agent.name,
              returnsDone,
              convsDone,
              ticketsDone,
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
        returns: returnsDone,
        shipmentConversations: convsDone,
        tickets: ticketsDone,
      },
      summary: notesSummary,
    };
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
  FINANCIAL_PROHIBITION_RE,
  resolveSupportAgentFromList,
  resolveSupportAgent,
  toolCallSucceeded,
  collectPendingWork,
  buildReturnMicroPrompt,
  buildShipConvMicroPrompt,
  buildTicketMicroPrompt,
  runCompanyCycle,
  runEnabledCompanies,
  scheduleCompanyCycle,
};
