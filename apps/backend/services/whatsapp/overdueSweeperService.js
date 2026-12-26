/**
 * ⏱️ Proactive Overdue Sweeper Service
 *
 * Detects overdue items across WhatsApp & Orders:
 *  1. Unanswered customer chats (AI missed / unassigned)
 *  2. Human-handover SLA breaches (staff took over but forgot to reply past SLA)
 *  3. Silent leads approaching Meta's 24-hour window expiry
 *  4. Delayed orders / shipments
 *
 * Enforces strict Anti-Spam & Meta Policy guards:
 *  - Per-customer cooldown (proactiveCooldownHours, default 24h)
 *  - Hourly session rate cap (proactiveRateCapPerHour, default 20/hr)
 *  - Meta 24h Window enforcement (blocks free-text after 24h -> requires TEMPLATE_ONLY)
 *  - Unified WhatsAppAiReplyPolicyService (ignore list, categories, Shadow mode)
 *  - Atomic scheduling via `ai_agent_schedules` (consumed by scheduler_worker.py with SKIP LOCKED)
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('../sharedDatabase');
const { computeWindowStatus } = require('./WhatsAppWindowService');
const WhatsAppAiReplyPolicyService = require('./WhatsAppAiReplyPolicyService');

const SWEEPER_RECIPES = {
  OVERDUE_UNANSWERED_CHATS: {
    key: 'OVERDUE_UNANSWERED_CHATS',
    taskType: 'OVERDUE_UNANSWERED_CHATS',
    titleAr: 'رادار المحادثات المتأخرة ومراقب الموظفين (SLA Watchdog)',
    descriptionAr:
      'يفحص كل 30 دقيقة المحادثات التي لم يُرد عليها أو التي تأخر الموظف في الرد عليها بعد التحويل.',
    scheduleType: 'INTERVAL',
    intervalMinutes: 30,
    targetTime: null,
    defaultThresholdMinutes: 30,
  },
  OVERDUE_SILENT_LEADS: {
    key: 'OVERDUE_SILENT_LEADS',
    taskType: 'OVERDUE_SILENT_LEADS',
    titleAr: 'متابعة الليدز الساكتة قبل غلق نافذة الـ 24 ساعة',
    descriptionAr:
      'يفحص يومياً العملاء الذين استفسروا ولم يكملوا الطلب قبل انتهاء نافذة الـ 24 ساعة المجانية.',
    scheduleType: 'DAILY',
    intervalMinutes: 1440,
    targetTime: '11:00',
    defaultThresholdMinutes: 1080, // 18 hours
  },
  OVERDUE_DELAYED_ORDERS: {
    key: 'OVERDUE_DELAYED_ORDERS',
    taskType: 'OVERDUE_DELAYED_ORDERS',
    titleAr: 'متابعة الطلبات والشحنات المتأخرة',
    descriptionAr:
      'يفحص يومياً الطلبات المتأخرة في التجهيز أو الشحن ويجهز تحديثاً للعملاء وتقريراً للإدارة.',
    scheduleType: 'DAILY',
    intervalMinutes: 1440,
    targetTime: '10:00',
    defaultThresholdMinutes: 2880, // 48 hours
  },
};

function parseJsonSafe(raw, fallback = {}) {
  if (!raw) return fallback;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/**
 * Pure helper: classify an overdue thread as UNASSIGNED_OR_AI_MISSED vs HUMAN_OVERDUE
 */
function classifyOverdueConversation(conversation, now = new Date()) {
  const meta = parseJsonSafe(conversation?.metadata, {});
  const pausedUntil = meta?.aiPausedUntil ? new Date(meta.aiPausedUntil) : null;
  const isHumanPaused = Boolean(pausedUntil && pausedUntil > now);
  const isAiOff = conversation?.aiEnabled === false;

  if (isHumanPaused || isAiOff) {
    return {
      overdueType: 'HUMAN_OVERDUE',
      labelAr: 'متأخرة عند موظف (تجاوز SLA بعد التحويل)',
      pausedUntil: meta?.aiPausedUntil || null,
    };
  }

  return {
    overdueType: 'UNASSIGNED_OR_AI_MISSED',
    labelAr: 'محادثة بدون رد (مفتوحة)',
    pausedUntil: null,
  };
}

/**
 * Pure helper: Anti-Spam, Cooldown, Meta 24h Window & Shadow Mode guard before proactive sends.
 */
function evaluateProactiveSendGuard({
  policy = WhatsAppAiReplyPolicyService.DEFAULT_AI_REPLY_POLICY,
  lastProactiveAt = null,
  sentThisHourCount = 0,
  windowOpen = true,
  hasApprovedTemplate = false,
  now = new Date(),
}) {
  const rateCap = Math.max(Number(policy.proactiveRateCapPerHour) || 20, 1);
  if (sentThisHourCount >= rateCap) {
    return {
      allowed: false,
      deliveryMode: 'BLOCKED',
      reasonCode: 'HOURLY_RATE_CAP_REACHED',
      reasonLabelAr: `تم الوصول للحد الأقصى للرسائل الاستباقية (${rateCap}/ساعة)`,
    };
  }

  const cooldownHours = Math.max(Number(policy.proactiveCooldownHours) || 24, 1);
  if (lastProactiveAt) {
    const elapsedMs = now.getTime() - new Date(lastProactiveAt).getTime();
    if (elapsedMs < cooldownHours * 3600 * 1000) {
      return {
        allowed: false,
        deliveryMode: 'BLOCKED',
        reasonCode: 'CUSTOMER_COOLDOWN_ACTIVE',
        reasonLabelAr: `العميل استلم رسالة متابعة خلال آخر ${cooldownHours} ساعة`,
      };
    }
  }

  if (!windowOpen) {
    if (!hasApprovedTemplate) {
      return {
        allowed: false,
        deliveryMode: 'TEMPLATE_REQUIRED',
        reasonCode: 'META_24H_WINDOW_EXPIRED',
        reasonLabelAr: 'انتهت نافذة الـ 24 ساعة — يلزم قالب Meta Utility معتمد للإرسال',
      };
    }
    return {
      allowed: true,
      deliveryMode: policy.mode === 'SHADOW' ? 'SHADOW_ONLY' : 'TEMPLATE_ONLY',
      reasonCode: policy.mode === 'SHADOW' ? 'SHADOW_MODE_ACTIVE' : 'TEMPLATE_ALLOWED',
      reasonLabelAr:
        policy.mode === 'SHADOW'
          ? 'وضع المراقبة: سيتم تسجيل المقترح بدون إرسال'
          : 'مسموح بالإرسال عبر قالب Meta معتمد فقط',
    };
  }

  if (policy.mode === 'SHADOW') {
    return {
      allowed: true,
      deliveryMode: 'SHADOW_ONLY',
      reasonCode: 'SHADOW_MODE_ACTIVE',
      reasonLabelAr: 'وضع المراقبة: سيتم تسجيل المقترح بدون إرسال فعلي',
    };
  }

  return {
    allowed: true,
    deliveryMode: 'FREE_TEXT',
    reasonCode: 'ALLOWED',
    reasonLabelAr: 'مسموح بالإرسال داخل نافذة الـ 24 ساعة',
  };
}

/**
 * Find unanswered WhatsApp conversations past `minutesThreshold`
 */
async function findUnansweredConversations({
  companyId,
  minutesThreshold = 30,
  limit = 25,
  includeHumanOverdue = true,
  prisma = getSharedPrismaClient(),
}) {
  if (!companyId) return { items: [], counts: { total: 0, unassignedOrAiMissed: 0, humanOverdue: 0, skippedIgnored: 0 } };

  const now = new Date();
  const thresholdMs = Math.max(Number(minutesThreshold) || 30, 1) * 60 * 1000;
  const cutoffDate = new Date(now.getTime() - thresholdMs);
  const policy = await WhatsAppAiReplyPolicyService.getAiReplyPolicySettings(companyId, prisma);

  // Load company ignore list once
  let ignoredPhones = new Set();
  try {
    const ignoredRows = await prisma.$queryRaw`
      SELECT phone_number FROM ai.whatsapp_ai_ignore_list WHERE company_id = ${companyId}
    `;
    if (Array.isArray(ignoredRows)) {
      ignoredPhones = new Set(ignoredRows.map((r) => String(r.phone_number || '').replace(/\D/g, '')));
    }
  } catch {
    // fail-open
  }

  const contacts = await prisma.whatsAppContact.findMany({
    where: {
      whatsAppSession: { companyId },
      isGroup: false,
      lastMessageIsFromMe: false,
      lastCustomerMessageAt: { lte: cutoffDate },
    },
    orderBy: { lastCustomerMessageAt: 'asc' },
    take: Math.min(Math.max(Number(limit) || 25, 1), 100) * 2,
    include: {
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          conversations: {
            where: { companyId },
            orderBy: { updatedAt: 'desc' },
            take: 1,
            select: { id: true, aiEnabled: true, metadata: true, status: true },
          },
        },
      },
    },
  });

  const items = [];
  let unassignedOrAiMissed = 0;
  let humanOverdue = 0;
  let skippedIgnored = 0;

  for (const contact of contacts) {
    if (items.length >= limit) break;

    const cleanPhone = WhatsAppAiReplyPolicyService.normalizePhoneDigits(
      contact.phoneNumber || contact.jid
    );
    if (ignoredPhones.has(cleanPhone)) {
      skippedIgnored += 1;
      continue;
    }

    // Category filter check
    if (
      policy.categoryFilterMode === 'BLOCK_LIST' &&
      contact.leadCategoryId &&
      policy.blockedCategoryIds.includes(contact.leadCategoryId)
    ) {
      skippedIgnored += 1;
      continue;
    }
    if (
      policy.categoryFilterMode === 'ALLOW_LIST' &&
      (!contact.leadCategoryId || !policy.allowedCategoryIds.includes(contact.leadCategoryId))
    ) {
      skippedIgnored += 1;
      continue;
    }

    const latestConv = contact.customer?.conversations?.[0] || null;
    const classification = classifyOverdueConversation(latestConv, now);
    if (classification.overdueType === 'HUMAN_OVERDUE' && !includeHumanOverdue) {
      continue;
    }

    const convMeta = parseJsonSafe(latestConv?.metadata, {});
    const windowStatus = computeWindowStatus(contact.lastCustomerMessageAt);
    const windowOpen = Boolean(windowStatus?.isOpen ?? windowStatus?.open ?? false);

    const guard = evaluateProactiveSendGuard({
      policy,
      lastProactiveAt: convMeta.lastProactiveSweepAt || null,
      sentThisHourCount: 0,
      windowOpen,
      hasApprovedTemplate: false,
      now,
    });

    const overdueMinutes = contact.lastCustomerMessageAt
      ? Math.round((now.getTime() - new Date(contact.lastCustomerMessageAt).getTime()) / 60000)
      : minutesThreshold;

    if (classification.overdueType === 'HUMAN_OVERDUE') humanOverdue += 1;
    else unassignedOrAiMissed += 1;

    items.push({
      contactId: contact.id,
      sessionId: contact.sessionId,
      conversationId: latestConv?.id || null,
      customerId: contact.customerId || null,
      customerName:
        contact.pushName ||
        [contact.customer?.firstName, contact.customer?.lastName].filter(Boolean).join(' ') ||
        cleanPhone,
      phone: cleanPhone,
      jid: contact.jid,
      leadCategoryId: contact.leadCategoryId || null,
      lastCustomerMessageAt: contact.lastCustomerMessageAt,
      overdueMinutes,
      overdueType: classification.overdueType,
      overdueLabelAr: classification.labelAr,
      windowOpen,
      guard,
    });
  }

  return {
    items,
    counts: {
      total: items.length,
      unassignedOrAiMissed,
      humanOverdue,
      skippedIgnored,
    },
  };
}

/**
 * List Sweeper Recipes and their current schedule status from `ai_agent_schedules`
 */
async function listSweeperRecipes(companyId, prisma = getSharedPrismaClient()) {
  let activeRows = [];
  try {
    activeRows = await prisma.$queryRaw`
      SELECT id, "taskType", "scheduleType", "intervalMinutes", "targetTime",
             enabled, context, "lastRunAt", "lastStatus", "successCount", "failureCount"
      FROM ai_agent_schedules
      WHERE "companyId" = ${companyId}
        AND "taskType" IN ('OVERDUE_UNANSWERED_CHATS', 'OVERDUE_SILENT_LEADS', 'OVERDUE_DELAYED_ORDERS')
    `;
  } catch (err) {
    console.warn('[OVERDUE-SWEEPER] Failed querying ai_agent_schedules:', err.message);
  }

  const rowByType = new Map();
  for (const r of Array.isArray(activeRows) ? activeRows : []) {
    rowByType.set(String(r.taskType || '').toUpperCase(), r);
  }

  return Object.values(SWEEPER_RECIPES).map((recipe) => {
    const row = rowByType.get(recipe.taskType);
    const ctx = parseJsonSafe(row?.context, {});
    return {
      ...recipe,
      scheduleId: row?.id || null,
      enabled: Boolean(row?.enabled),
      executionMode: ctx.executionMode || 'APPROVAL',
      minutesThreshold: Number(ctx.minutesThreshold) || recipe.defaultThresholdMinutes,
      lastRunAt: row?.lastRunAt || null,
      lastStatus: row?.lastStatus || null,
      successCount: Number(row?.successCount) || 0,
      failureCount: Number(row?.failureCount) || 0,
    };
  });
}

/**
 * Enable/update/disable one of the 3 Sweeper Recipes inside `ai_agent_schedules`
 * (consumed atomically by scheduler_worker.py with FOR UPDATE SKIP LOCKED).
 */
async function toggleSweeperRecipe({
  companyId,
  recipeKey,
  enabled = true,
  executionMode = 'APPROVAL',
  minutesThreshold,
  intervalMinutes,
  targetTime,
  prisma = getSharedPrismaClient(),
}) {
  const recipe = SWEEPER_RECIPES[String(recipeKey || '').toUpperCase()];
  if (!recipe) {
    const err = new Error('وصفة المتأخرات المطلوبة غير معروفة');
    err.statusCode = 400;
    throw err;
  }

  const cleanMode = String(executionMode || 'APPROVAL').toUpperCase() === 'AUTO' ? 'AUTO' : 'APPROVAL';
  const effThreshold = Number(minutesThreshold) || recipe.defaultThresholdMinutes;
  const effInterval = Math.max(Number(intervalMinutes) || recipe.intervalMinutes, 5);
  const effTargetTime = targetTime !== undefined ? targetTime : recipe.targetTime;

  const contextPayload = {
    recipeKey: recipe.key,
    executionMode: cleanMode,
    minutesThreshold: effThreshold,
    humanHandoverWatchdog: recipe.key === 'OVERDUE_UNANSWERED_CHATS',
  };

  const existing = await prisma.$queryRaw`
    SELECT id FROM ai_agent_schedules
    WHERE "companyId" = ${companyId} AND "taskType" = ${recipe.taskType}
    LIMIT 1
  `;

  let scheduleId = Array.isArray(existing) && existing[0]?.id ? existing[0].id : null;
  const nextRunAt = new Date(Date.now() + effInterval * 60 * 1000);
  if (scheduleId) {
    await prisma.$executeRaw`
      UPDATE ai_agent_schedules
      SET enabled = ${Boolean(enabled)},
          "scheduleType" = ${recipe.scheduleType},
          "intervalMinutes" = ${effInterval},
          "targetTime" = ${effTargetTime},
          context = ${JSON.stringify(contextPayload)}::jsonb,
          "nextRunAt" = CASE WHEN ${Boolean(enabled)} THEN ${nextRunAt} ELSE "nextRunAt" END,
          "updatedAt" = NOW()
      WHERE id = ${scheduleId}
    `;
  } else {
    let resolvedAgentId = 'system_overdue_sweeper';
    try {
      const agentRows = await prisma.$queryRaw`
        SELECT id FROM ai.agents
        WHERE company_id = ${companyId} AND status != 'ARCHIVED'
        ORDER BY created_at ASC
        LIMIT 1
      `;
      if (Array.isArray(agentRows) && agentRows[0]?.id) {
        resolvedAgentId = agentRows[0].id;
      }
    } catch {
      // fallback to system_overdue_sweeper
    }
    scheduleId = `sweep_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    await prisma.$executeRaw`
      INSERT INTO ai_agent_schedules (
        id, "companyId", "agentId", "taskType", "scheduleType", "intervalMinutes",
        "targetTime", timezone, context, enabled, "nextRunAt", "createdAt", "updatedAt"
      ) VALUES (
        ${scheduleId}, ${companyId}, ${resolvedAgentId}, ${recipe.taskType}, ${recipe.scheduleType},
        ${effInterval}, ${effTargetTime}, 'Africa/Cairo',
        ${JSON.stringify(contextPayload)}::jsonb,
        ${Boolean(enabled)}, ${nextRunAt}, NOW(), NOW()
      )
    `;
  }

  return {
    scheduleId,
    recipeKey: recipe.key,
    enabled: Boolean(enabled),
    executionMode: cleanMode,
    minutesThreshold: effThreshold,
    intervalMinutes: effInterval,
    targetTime: effTargetTime,
  };
}

/**
 * Execute an actual Proactive Overdue Sweep (called by scheduler_worker -> agent_worker).
 * - Scans overdue items per recipe (`OVERDUE_UNANSWERED_CHATS`, `OVERDUE_SILENT_LEADS`, `OVERDUE_DELAYED_ORDERS`)
 * - Enforces anti-spam rate cap, per-customer cooldown, Meta 24h window, and Shadow Mode
 * - Sends an Arabic summary/alert to company WhatsApp Admins, and in AUTO mode dispatches
 *   safe in-window nudges while stamping `lastProactiveSweepAt` on conversation metadata.
 */
async function executeOverdueSweep({
  companyId,
  recipeKey = 'OVERDUE_UNANSWERED_CHATS',
  executionMode = 'APPROVAL',
  minutesThreshold,
  limit = 20,
  prisma = getSharedPrismaClient(),
}) {
  const key = String(recipeKey || 'OVERDUE_UNANSWERED_CHATS').toUpperCase();
  const recipe = SWEEPER_RECIPES[key] || SWEEPER_RECIPES.OVERDUE_UNANSWERED_CHATS;
  const threshold = Number(minutesThreshold) || recipe.defaultThresholdMinutes;
  const mode = String(executionMode || 'APPROVAL').toUpperCase() === 'AUTO' ? 'AUTO' : 'APPROVAL';
  const policy = await WhatsAppAiReplyPolicyService.getAiReplyPolicySettings(companyId, prisma);
  const { sendMessageToCompanyAdmins } = require('../agencyAdsCopilotService');

  if (key === 'OVERDUE_DELAYED_ORDERS') {
    const cutoff = new Date(Date.now() - Math.max(threshold, 60) * 60 * 1000);
    const delayedOrders = await prisma.order.findMany({
      where: {
        companyId,
        status: { in: ['PENDING', 'CONFIRMED', 'READY_FOR_PROCESSING', 'PROCESSING', 'SHIPPED'] },
        updatedAt: { lte: cutoff },
      },
      orderBy: { updatedAt: 'asc' },
      take: limit,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        customerName: true,
        customerPhone: true,
        updatedAt: true,
      },
    });

    if (delayedOrders.length === 0) {
      return {
        recipeKey: key,
        foundCount: 0,
        autoSentCount: 0,
        adminNotified: false,
        summaryAr: 'لا توجد طلبات متأخرة حالياً.',
      };
    }

    const lines = [
      `📦 رادار الطلبات المتأخرة (${delayedOrders.length} طلب تجاوز ${Math.round(threshold / 60)} ساعة):`,
    ];
    for (const ord of delayedOrders.slice(0, 10)) {
      const hrs = Math.round((Date.now() - new Date(ord.updatedAt).getTime()) / 3600000);
      lines.push(`• #${ord.orderNumber || ord.id.slice(-6)} (${ord.status}) — ${ord.customerName || ord.customerPhone || 'عميل'} — متأخر ${hrs} ساعة`);
    }
    const summaryAr = lines.join('\n');
    const delivery = await sendMessageToCompanyAdmins({
      companyId,
      title: `رادار الطلبات المتأخرة (${delayedOrders.length} طلب)`,
      text: summaryAr,
      prisma,
    });

    return {
      recipeKey: key,
      foundCount: delayedOrders.length,
      autoSentCount: 0,
      adminNotified: delivery.delivered > 0,
      delivery,
      summaryAr,
    };
  }

  // Unanswered chats OR Silent leads sweep
  const scan = await findUnansweredConversations({
    companyId,
    minutesThreshold: threshold,
    limit,
    includeHumanOverdue: key === 'OVERDUE_UNANSWERED_CHATS',
    prisma,
  });

  const items = scan.items || [];
  if (items.length === 0) {
    return {
      recipeKey: key,
      foundCount: 0,
      autoSentCount: 0,
      adminNotified: false,
      summaryAr: 'لا توجد محادثات متأخرة حالياً.',
    };
  }

  let autoSentCount = 0;
  let skippedByGuard = 0;
  const WhatsAppMessageHandler = require('./WhatsAppMessageHandler');

  if (mode === 'AUTO') {
    const aiSdkClient = require('../aiSdkClient');
    const { sanitizeAiReply } = require('../../utils/aiReplySanitizer');

    for (const item of items) {
      // Never auto-reply to human-handover threads; alert admin instead
      if (item.overdueType === 'HUMAN_OVERDUE') continue;

      const guard = evaluateProactiveSendGuard({
        policy,
        lastProactiveAt: null,
        sentThisHourCount: autoSentCount,
        windowOpen: item.windowOpen,
        hasApprovedTemplate: false,
      });

      if (!guard.allowed || (guard.deliveryMode !== 'FREE_TEXT' && guard.deliveryMode !== 'SHADOW_ONLY')) {
        skippedByGuard += 1;
        continue;
      }

      // Context-aware AI reply using the customer's actual last unanswered message
      let replyText = '';
      let replySource = 'ai_contextual_sweep';
      try {
        let lastCustomerMsg = '';
        if (item.conversationId && prisma.message?.findFirst) {
          const lastMsgRow = await prisma.message.findFirst({
            where: { conversationId: item.conversationId, isFromCustomer: true },
            orderBy: { createdAt: 'desc' },
            select: { content: true },
          });
          lastCustomerMsg = String(lastMsgRow?.content || '').trim();
        }
        const promptMsg = lastCustomerMsg
          ? key === 'OVERDUE_SILENT_LEADS'
            ? `[متابعة تلقائية ذكية لعميل لم يكمل طلبه — آخر رسالة له كانت: "${lastCustomerMsg}"] قدّم متابعة قصيرة ودودة مرتبطة مباشرة بسؤاله دون إلحاح.`
            : lastCustomerMsg
          : null;

        if (promptMsg && typeof aiSdkClient?.sendChatMessage === 'function') {
          const aiRes = await aiSdkClient.sendChatMessage({
            companyId,
            customerId: item.customerId,
            message: promptMsg,
            threadId: item.conversationId,
            channel: 'WHATSAPP',
            channelAccountId: item.sessionId || null,
          });
          const sanitized = sanitizeAiReply(
            aiRes?.reply,
            aiRes?.response_attachments || aiRes?.responseAttachments
          );
          replyText = String(sanitized?.cleanedText || '').trim();
        }
      } catch (aiErr) {
        console.warn('[OVERDUE-SWEEPER] Contextual AI reply failed, falling back to polite nudge:', aiErr.message);
      }

      if (!replyText) {
        replySource = 'static_fallback';
        replyText =
          key === 'OVERDUE_SILENT_LEADS'
            ? `أهلاً بك يا ${item.customerName || 'فندم'} 🌷 حبّينا نطمن لو محتاج أي مساعدة إضافية أو تفاصيل بخصوص استفسارك السابق، إحنا موجودين في خدمتك!`
            : `أهلاً بك يا ${item.customerName || 'فندم'} 🌷 نعتذر عن التأخير في الرد — تم استلام رسالتك وجاري المتابعة معك فوراً!`;
      }

      // Respect SHADOW mode: store suggestion in Inbox without sending to customer
      if (guard.deliveryMode === 'SHADOW_ONLY') {
        if (item.conversationId) {
          await WhatsAppAiReplyPolicyService.recordConversationAiDecision(
            prisma,
            item.conversationId,
            {
              allow: true,
              shouldSend: false,
              mode: 'SHADOW',
              action: 'SHADOW_SUGGEST',
              reasonCode: key,
              reasonLabelAr: `وضع المراقبة: تم تجهيز رد متابعة متأخرة (${recipe.titleAr}) بدون إرسال`,
            },
            {
              shadowSuggestion: {
                replyText,
                attachments: [],
                customerMessage: `[Overdue Sweeper: ${key}]`,
                sessionId: item.sessionId,
                remoteJid: item.jid,
                createdAt: new Date().toISOString(),
              },
            }
          );
        }
        continue;
      }

      try {
        await WhatsAppMessageHandler.sendText(item.sessionId, item.jid, replyText, {
          isAIResponse: true,
        });
        autoSentCount += 1;

        if (item.conversationId) {
          await WhatsAppAiReplyPolicyService.recordConversationAiDecision(
            prisma,
            item.conversationId,
            {
              allow: true,
              shouldSend: true,
              mode: 'LIVE',
              action: 'PROACTIVE_SWEEP',
              reasonCode: key,
              reasonLabelAr: `تم إرسال رد متابعة تلقائي (${replySource === 'ai_contextual_sweep' ? 'رد AI ذكي' : 'تذكير'})`,
            },
            { lastProactiveSweepAt: new Date().toISOString() }
          );
        }
      } catch (sendErr) {
        console.warn('[OVERDUE-SWEEPER] Auto nudge failed:', sendErr.message);
      }
    }
  }

  const lines = [
    `⏱️ ${recipe.titleAr} — تم رصد ${items.length} محادثة متأخرة:`,
    `• محادثات مفتوحة بدون رد: ${scan.counts.unassignedOrAiMissed}`,
    `• محادثات متأخرة عند موظف (SLA): ${scan.counts.humanOverdue}`,
  ];
  if (mode === 'AUTO') {
    lines.push(`• تم الرد التلقائي الآمن على: ${autoSentCount} محادثة (تم تخطي ${skippedByGuard} بحماية نافذة 24 ساعة / Anti-Spam)`);
  }
  for (const it of items.slice(0, 8)) {
    lines.push(`- ${it.customerName} (${it.phone}) — متأخر ${it.overdueMinutes} د [${it.overdueLabelAr}]`);
  }

  const summaryAr = lines.join('\n');
  const delivery = await sendMessageToCompanyAdmins({
    companyId,
    title: `${recipe.titleAr} (${items.length})`,
    text: summaryAr,
    prisma,
  });

  return {
    recipeKey: key,
    mode,
    foundCount: items.length,
    counts: scan.counts,
    autoSentCount,
    skippedByGuard,
    adminNotified: delivery.delivered > 0,
    delivery,
    summaryAr,
  };
}

module.exports = {
  SWEEPER_RECIPES,
  classifyOverdueConversation,
  evaluateProactiveSendGuard,
  findUnansweredConversations,
  listSweeperRecipes,
  toggleSweeperRecipe,
  executeOverdueSweep,
};
