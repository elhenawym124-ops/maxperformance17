/**
 * 🛡️ WhatsApp AI Reply Policy Service
 * Single source of truth for deciding whether the AI agent should reply to an
 * inbound WhatsApp message across ALL ingress paths:
 *  - Meta Cloud API (WhatsAppInboundService text & voice)
 *  - Baileys (WhatsAppManager)
 *  - Proactive Overdue Sweeper (pre-send safety check)
 *
 * Also handles:
 *  - Shadow Mode (evaluate + record suggested reply without sending)
 *  - Decision Trace persistence (`conversation.metadata.lastAiDecision`)
 *  - Configurable human-takeover auto-pause duration
 */

const { getSharedPrismaClient, safeQuery } = require('../sharedDatabase');
const { getEffectiveAiAutoReplySetting } = require('../aiSettingsResolver');
const aiReplyPolicy = require('../aiReplyPolicy');

const DEFAULT_STOP_KEYWORDS = [
  'شكوى',
  'مرتجع',
  'استرجاع',
  'المدير',
  'نصب',
  'احتيال',
  'جملة',
];

const DEFAULT_AI_REPLY_POLICY = {
  mode: 'LIVE', // 'LIVE' | 'SHADOW'
  groupPolicy: 'IGNORE_ALL', // 'IGNORE_ALL' | 'MENTION_ONLY' | 'REPLY_ALL'
  autoPauseOnHumanMinutes: 120, // 0 = off, -1 = permanent until resumed, >0 = minutes
  stopKeywords: [...DEFAULT_STOP_KEYWORDS],
  stopKeywordAction: 'ESCALATE_HUMAN', // 'ESCALATE_HUMAN' | 'SKIP'
  categoryFilterMode: 'ALL', // 'ALL' | 'ALLOW_LIST' | 'BLOCK_LIST'
  allowedCategoryIds: [],
  blockedCategoryIds: [],
  outsideHoursAutoMessage: '',
  outsideHoursCooldownHours: 12,
  proactiveRateCapPerHour: 20,
  proactiveCooldownHours: 24,
};

const VALID_MODES = new Set(['LIVE', 'SHADOW']);
const VALID_GROUP_POLICIES = new Set(['IGNORE_ALL', 'MENTION_ONLY', 'REPLY_ALL']);
const VALID_STOP_ACTIONS = new Set(['ESCALATE_HUMAN', 'SKIP']);
const VALID_CATEGORY_MODES = new Set(['ALL', 'ALLOW_LIST', 'BLOCK_LIST']);

function parseJsonSafe(raw, fallback = {}) {
  if (!raw) return fallback;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Normalize Arabic/Latin text for reliable keyword matching
 * (handles alef variants, taa marbuta, yaa/alef maqsura, diacritics).
 */
function normalizeMatchText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePhoneDigits(raw) {
  return String(raw || '').split('@')[0].replace(/\D/g, '');
}

function sanitizePolicyPatch(incoming = {}, current = DEFAULT_AI_REPLY_POLICY) {
  const merged = {
    ...DEFAULT_AI_REPLY_POLICY,
    ...(current || {}),
  };

  if (incoming.mode && VALID_MODES.has(String(incoming.mode).toUpperCase())) {
    merged.mode = String(incoming.mode).toUpperCase();
  }
  if (incoming.groupPolicy && VALID_GROUP_POLICIES.has(String(incoming.groupPolicy).toUpperCase())) {
    merged.groupPolicy = String(incoming.groupPolicy).toUpperCase();
  }
  if (incoming.autoPauseOnHumanMinutes !== undefined && incoming.autoPauseOnHumanMinutes !== null) {
    const mins = Number(incoming.autoPauseOnHumanMinutes);
    if (Number.isFinite(mins)) {
      merged.autoPauseOnHumanMinutes = mins < 0 ? -1 : Math.min(Math.max(Math.round(mins), 0), 10080);
    }
  }
  if (Array.isArray(incoming.stopKeywords)) {
    const seen = new Set();
    merged.stopKeywords = incoming.stopKeywords
      .map((k) => String(k || '').trim())
      .filter((k) => {
        const norm = normalizeMatchText(k);
        if (!norm || seen.has(norm)) return false;
        seen.add(norm);
        return true;
      })
      .slice(0, 100);
  }
  if (incoming.stopKeywordAction && VALID_STOP_ACTIONS.has(String(incoming.stopKeywordAction).toUpperCase())) {
    merged.stopKeywordAction = String(incoming.stopKeywordAction).toUpperCase();
  }
  if (incoming.categoryFilterMode && VALID_CATEGORY_MODES.has(String(incoming.categoryFilterMode).toUpperCase())) {
    merged.categoryFilterMode = String(incoming.categoryFilterMode).toUpperCase();
  }
  if (Array.isArray(incoming.allowedCategoryIds)) {
    merged.allowedCategoryIds = [...new Set(incoming.allowedCategoryIds.map((id) => String(id).trim()).filter(Boolean))];
  }
  if (Array.isArray(incoming.blockedCategoryIds)) {
    merged.blockedCategoryIds = [...new Set(incoming.blockedCategoryIds.map((id) => String(id).trim()).filter(Boolean))];
  }
  if (typeof incoming.outsideHoursAutoMessage === 'string') {
    merged.outsideHoursAutoMessage = incoming.outsideHoursAutoMessage.trim().slice(0, 1000);
  }
  if (incoming.outsideHoursCooldownHours !== undefined) {
    const h = Number(incoming.outsideHoursCooldownHours);
    if (Number.isFinite(h)) {
      merged.outsideHoursCooldownHours = Math.min(Math.max(Math.round(h), 1), 168);
    }
  }
  if (incoming.proactiveRateCapPerHour !== undefined) {
    const cap = Number(incoming.proactiveRateCapPerHour);
    if (Number.isFinite(cap)) {
      merged.proactiveRateCapPerHour = Math.min(Math.max(Math.round(cap), 1), 200);
    }
  }
  if (incoming.proactiveCooldownHours !== undefined) {
    const cd = Number(incoming.proactiveCooldownHours);
    if (Number.isFinite(cd)) {
      merged.proactiveCooldownHours = Math.min(Math.max(Math.round(cd), 1), 168);
    }
  }

  return merged;
}

/**
 * Load company's AI reply policy from whatsAppSettings.metadata.aiReplyPolicyConfig
 * and synchronize timing (`autoPauseOnHumanMinutes`) with canonical `aiReplyPolicy.js`
 * (`public.ai_settings.channelReplyPolicy.WHATSAPP`) so Cloud API, Baileys, and Channel Routing
 * share a single source of truth.
 */
async function getAiReplyPolicySettings(companyId, prisma = null) {
  if (!companyId) return { ...DEFAULT_AI_REPLY_POLICY };
  try {
    const db = prisma || getSharedPrismaClient();
    const readRow = () =>
      db.whatsAppSettings.findUnique({
        where: { companyId },
        select: { metadata: true },
      });
    const [row, canonicalPauseMinutes] = await Promise.all([
      prisma ? readRow() : safeQuery(readRow),
      aiReplyPolicy.getHumanPauseMinutes(companyId, 'WHATSAPP', db).catch(() => null),
    ]);
    const meta = parseJsonSafe(row?.metadata, {});
    const saved = sanitizePolicyPatch(meta.aiReplyPolicyConfig || {}, DEFAULT_AI_REPLY_POLICY);
    // Prefer canonical aiReplyPolicy timing unless explicitly set to permanent (-1)
    if (
      saved.autoPauseOnHumanMinutes !== -1 &&
      typeof canonicalPauseMinutes === 'number' &&
      Number.isFinite(canonicalPauseMinutes)
    ) {
      saved.autoPauseOnHumanMinutes = canonicalPauseMinutes;
    }
    return saved;
  } catch (err) {
    console.warn(`⚠️ [WA-AI-POLICY] Failed loading policy for ${companyId}:`, err.message);
    return { ...DEFAULT_AI_REPLY_POLICY };
  }
}

/**
 * Sync WHATSAPP channel `humanPauseMinutes` into canonical `public.ai_settings.channelReplyPolicy`
 * so Baileys (`WhatsAppManager.js`), Cloud API (`resolveAiGate`), and Channel Routing stay in sync.
 */
async function syncHumanPauseToCanonicalPolicy(companyId, autoPauseOnHumanMinutes, prisma) {
  if (!companyId || !prisma?.aiSetting?.findUnique) return;
  try {
    const minutes =
      autoPauseOnHumanMinutes < 0
        ? aiReplyPolicy.MAX_HUMAN_PAUSE_MINUTES
        : Math.min(Math.max(Math.round(Number(autoPauseOnHumanMinutes) || 0), 0), aiReplyPolicy.MAX_HUMAN_PAUSE_MINUTES);

    const existing = await prisma.aiSetting.findUnique({
      where: { companyId },
      select: { id: true, channelReplyPolicy: true },
    });
    if (!existing) return;

    const currentMap = aiReplyPolicy.parseChannelPolicyMap(existing.channelReplyPolicy);
    const prevWa = currentMap.WHATSAPP && typeof currentMap.WHATSAPP === 'object' ? currentMap.WHATSAPP : {};
    const nextMap = {
      ...currentMap,
      WHATSAPP: {
        ...prevWa,
        humanPauseMinutes: minutes,
      },
    };
    await prisma.aiSetting.update({
      where: { companyId },
      data: { channelReplyPolicy: JSON.stringify(nextMap) },
    });
  } catch (err) {
    console.warn('[WA-AI-POLICY] Failed syncing humanPauseMinutes to ai_settings:', err.message);
  }
}

/**
 * Update company's AI reply policy inside whatsAppSettings.metadata.aiReplyPolicyConfig
 * and mirror `autoPauseOnHumanMinutes` to canonical `aiReplyPolicy.js` (`ai_settings`).
 */
async function updateAiReplyPolicySettings(companyId, incomingPatch = {}, prisma = null) {
  if (!companyId) throw new Error('companyId is required');

  const db = prisma || getSharedPrismaClient();
  const readRow = () =>
    db.whatsAppSettings.findUnique({
      where: { companyId },
      select: { metadata: true },
    });
  const currentRow = prisma ? await readRow() : await safeQuery(readRow);
  const existingMeta = parseJsonSafe(currentRow?.metadata, {});
  const nextPolicy = sanitizePolicyPatch(incomingPatch, existingMeta.aiReplyPolicyConfig || DEFAULT_AI_REPLY_POLICY);

  const nextMeta = {
    ...existingMeta,
    aiReplyPolicyConfig: nextPolicy,
  };

  if (currentRow) {
    await db.whatsAppSettings.update({
      where: { companyId },
      data: { metadata: JSON.stringify(nextMeta) },
    });
  } else {
    await db.whatsAppSettings.create({
      data: {
        companyId,
        metadata: JSON.stringify(nextMeta),
      },
    });
  }

  if (incomingPatch.autoPauseOnHumanMinutes !== undefined) {
    await syncHumanPauseToCanonicalPolicy(companyId, nextPolicy.autoPauseOnHumanMinutes, db);
  }

  return nextPolicy;
}

/**
 * Check if `now` falls inside configured working hours (Africa/Cairo by default).
 */
function checkWorkingHours(aiSetting, now = new Date()) {
  if (!aiSetting?.workingHoursEnabled || !aiSetting?.workingHours) {
    return { allowed: true };
  }
  const hours = parseJsonSafe(aiSetting.workingHours, null);
  if (!hours) return { allowed: true };

  try {
    const tz = aiSetting.timezone || 'Africa/Cairo';
    const dayName = now.toLocaleString('en-US', { weekday: 'long', timeZone: tz }).toLowerCase();
    const today = hours[dayName];
    if (today && today.enabled === false) {
      return { allowed: false, detail: `اليوم (${dayName}) خارج أيام العمل` };
    }
    if (today && today.start && today.end) {
      const timeStr = now.toLocaleTimeString('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      const [curH, curM] = timeStr.split(':').map(Number);
      const [startH, startM] = String(today.start).split(':').map(Number);
      const [endH, endM] = String(today.end).split(':').map(Number);
      const curMin = curH * 60 + curM;
      const startMin = startH * 60 + startM;
      const endMin = endH * 60 + endM;

      const inside = startMin <= endMin
        ? curMin >= startMin && curMin <= endMin
        : curMin >= startMin || curMin <= endMin;

      if (!inside) {
        return { allowed: false, detail: `خارج ساعات العمل (${today.start} - ${today.end})` };
      }
    }
  } catch {
    return { allowed: true };
  }
  return { allowed: true };
}

/**
 * Match message text against configured stop keywords.
 * Returns the first matched keyword or null.
 */
function findMatchedStopKeyword(messageText, stopKeywords = []) {
  const normMsg = normalizeMatchText(messageText);
  if (!normMsg || !Array.isArray(stopKeywords) || stopKeywords.length === 0) {
    return null;
  }
  for (const kw of stopKeywords) {
    const normKw = normalizeMatchText(kw);
    if (normKw && normMsg.includes(normKw)) {
      return kw;
    }
  }
  return null;
}

/**
 * Pure deterministic policy evaluator (easy to unit-test and simulate).
 */
function evaluatePolicyRules({
  policy = DEFAULT_AI_REPLY_POLICY,
  aiSetting = { autoReplyEnabled: true },
  session = null,
  conversation = null,
  isGroup = false,
  isMentioned = false,
  isIgnoredNumber = false,
  channel = 'WHATSAPP',
  messageText = '',
  leadCategoryId = null,
  now = new Date(),
}) {
  const effectivePolicy = sanitizePolicyPatch(policy, DEFAULT_AI_REPLY_POLICY);
  const ts = now.toISOString();

  // Admin channel always bypasses customer-facing filters (ignore list, working hours, categories, shadow)
  if (channel === 'WHATSAPP_ADMIN') {
    return {
      allow: true,
      shouldSend: true,
      mode: 'LIVE',
      action: 'REPLY',
      reasonCode: 'ADMIN_CHANNEL_ALLOWED',
      reasonLabelAr: 'قناة الأدمن — الرد مسموح دائماً',
      evaluatedAt: ts,
    };
  }

  // 1. Company-level AI auto-reply
  if (!aiSetting?.autoReplyEnabled) {
    return {
      allow: false,
      shouldSend: false,
      mode: effectivePolicy.mode,
      action: 'SKIP',
      reasonCode: 'COMPANY_AI_DISABLED',
      reasonLabelAr: 'الرد التلقائي للذكاء الاصطناعي متوقف على مستوى الشركة',
      evaluatedAt: ts,
    };
  }

  // 2. Session-level AI / autoReply
  if (session && (session.aiEnabled === false || session.autoReply === false)) {
    return {
      allow: false,
      shouldSend: false,
      mode: effectivePolicy.mode,
      action: 'SKIP',
      reasonCode: 'SESSION_AI_DISABLED',
      reasonLabelAr: 'الرد التلقائي متوقف على جلسة الواتساب هذه',
      evaluatedAt: ts,
    };
  }

  // 3. Group policy
  if (isGroup) {
    if (effectivePolicy.groupPolicy === 'IGNORE_ALL') {
      return {
        allow: false,
        shouldSend: false,
        mode: effectivePolicy.mode,
        action: 'SKIP',
        reasonCode: 'GROUP_POLICY_SKIP',
        reasonLabelAr: 'تم التجاهل: سياسة الجروبات تمنع الرد التلقائي في المجموعات',
        evaluatedAt: ts,
      };
    }
    if (effectivePolicy.groupPolicy === 'MENTION_ONLY' && !isMentioned) {
      return {
        allow: false,
        shouldSend: false,
        mode: effectivePolicy.mode,
        action: 'SKIP',
        reasonCode: 'GROUP_MENTION_REQUIRED',
        reasonLabelAr: 'تم التجاهل: الرد في الجروبات مفعّل عند الإشارة (Mention) فقط',
        evaluatedAt: ts,
      };
    }
  }

  // 4. Conversation-level AI disabled
  if (conversation && conversation.aiEnabled === false) {
    const convMeta = parseJsonSafe(conversation.metadata, {});
    const pausedUntil = convMeta?.aiPausedUntil ? new Date(convMeta.aiPausedUntil) : null;
    if (pausedUntil && pausedUntil > now) {
      const remainingMins = Math.max(1, Math.ceil((pausedUntil.getTime() - now.getTime()) / 60000));
      return {
        allow: false,
        shouldSend: false,
        mode: effectivePolicy.mode,
        action: 'SKIP',
        reasonCode: 'HUMAN_TAKEOVER_PAUSED',
        reasonLabelAr: `متوقف مؤقتاً بسبب تدخل موظف (متبقي ${remainingMins} دقيقة)`,
        pausedUntil: convMeta.aiPausedUntil,
        evaluatedAt: ts,
      };
    }
    return {
      allow: false,
      shouldSend: false,
      mode: effectivePolicy.mode,
      action: 'SKIP',
      reasonCode: 'CONVERSATION_AI_DISABLED',
      reasonLabelAr: 'الرد الآلي متوقف يدوياً لهذه المحادثة',
      evaluatedAt: ts,
    };
  }

  // 5. Human handover pause (even if aiEnabled remained true)
  if (conversation?.metadata) {
    const convMeta = parseJsonSafe(conversation.metadata, {});
    if (convMeta?.aiPausedUntil && new Date(convMeta.aiPausedUntil) > now) {
      const remainingMins = Math.max(1, Math.ceil((new Date(convMeta.aiPausedUntil).getTime() - now.getTime()) / 60000));
      return {
        allow: false,
        shouldSend: false,
        mode: effectivePolicy.mode,
        action: 'SKIP',
        reasonCode: 'HUMAN_TAKEOVER_PAUSED',
        reasonLabelAr: `متوقف مؤقتاً بسبب تدخل موظف (متبقي ${remainingMins} دقيقة)`,
        pausedUntil: convMeta.aiPausedUntil,
        evaluatedAt: ts,
      };
    }
  }

  // 6. Do-Not-Reply ignore list
  if (isIgnoredNumber) {
    return {
      allow: false,
      shouldSend: false,
      mode: effectivePolicy.mode,
      action: 'SKIP',
      reasonCode: 'IGNORE_LIST_MATCH',
      reasonLabelAr: 'تم التجاهل: الرقم موجود في قائمة عدم الرد (Ignore List)',
      evaluatedAt: ts,
    };
  }

  // 7. Working hours
  const wh = checkWorkingHours(aiSetting, now);
  if (!wh.allowed) {
    return {
      allow: false,
      shouldSend: false,
      mode: effectivePolicy.mode,
      action: 'SKIP',
      reasonCode: 'WORKING_HOURS_OUTSIDE',
      reasonLabelAr: `تم التجاهل: ${wh.detail || 'خارج مواعيد العمل'}`,
      outsideHoursAutoMessage: effectivePolicy.outsideHoursAutoMessage || null,
      evaluatedAt: ts,
    };
  }

  // 8. Stop keywords / escalation triggers
  const matchedKeyword = findMatchedStopKeyword(messageText, effectivePolicy.stopKeywords);
  if (matchedKeyword) {
    const escalate = effectivePolicy.stopKeywordAction === 'ESCALATE_HUMAN';
    return {
      allow: false,
      shouldSend: false,
      mode: effectivePolicy.mode,
      action: escalate ? 'ESCALATE_HUMAN' : 'SKIP',
      reasonCode: 'STOP_KEYWORD_MATCH',
      matchedKeyword,
      reasonLabelAr: escalate
        ? `تم التحويل لبشري: الرسالة تحتوي على كلمة إيقاف ("${matchedKeyword}")`
        : `تم التجاهل: الرسالة تحتوي على كلمة إيقاف ("${matchedKeyword}")`,
      evaluatedAt: ts,
    };
  }

  // 9. LeadCategory filter
  if (effectivePolicy.categoryFilterMode === 'ALLOW_LIST') {
    if (!leadCategoryId || !effectivePolicy.allowedCategoryIds.includes(leadCategoryId)) {
      return {
        allow: false,
        shouldSend: false,
        mode: effectivePolicy.mode,
        action: 'SKIP',
        reasonCode: 'CATEGORY_NOT_ALLOWED',
        reasonLabelAr: 'تم التجاهل: تصنيف العميل غير مدرج في التصنيفات المسموح للـ AI بالرد عليها',
        evaluatedAt: ts,
      };
    }
  } else if (effectivePolicy.categoryFilterMode === 'BLOCK_LIST') {
    if (leadCategoryId && effectivePolicy.blockedCategoryIds.includes(leadCategoryId)) {
      return {
        allow: false,
        shouldSend: false,
        mode: effectivePolicy.mode,
        action: 'SKIP',
        reasonCode: 'CATEGORY_BLOCKED',
        reasonLabelAr: 'تم التجاهل: تصنيف العميل مستثنى من الرد الآلي',
        evaluatedAt: ts,
      };
    }
  }

  // 10. Shadow Mode vs Live Mode
  if (effectivePolicy.mode === 'SHADOW') {
    return {
      allow: true,
      shouldSend: false,
      mode: 'SHADOW',
      action: 'SHADOW_SUGGEST',
      reasonCode: 'SHADOW_MODE_ACTIVE',
      reasonLabelAr: 'وضع المراقبة (Shadow Mode): تم تجهيز رد مقترح بدون إرساله للعميل',
      evaluatedAt: ts,
    };
  }

  return {
    allow: true,
    shouldSend: true,
    mode: 'LIVE',
    action: 'REPLY',
    reasonCode: 'ALLOWED',
    reasonLabelAr: 'تم السماح بالرد الآلي',
    evaluatedAt: ts,
  };
}

/**
 * Full async evaluation against DB for live inbound WhatsApp traffic.
 */
async function evaluateInboundAiReply({
  companyId,
  sessionId = null,
  conversationId = null,
  senderPhone = '',
  remoteJid = '',
  messageText = '',
  isGroup = false,
  isMentioned = false,
  channel = 'WHATSAPP',
  prisma = getSharedPrismaClient(),
}) {
  const [aiSetting, policy] = await Promise.all([
    getEffectiveAiAutoReplySetting(companyId, prisma),
    getAiReplyPolicySettings(companyId, prisma),
  ]);

  let session = null;
  let sessionAgentId = null;
  if (sessionId) {
    try {
      session = await prisma.whatsAppSession.findUnique({
        where: { id: sessionId },
        select: { autoReply: true, aiEnabled: true, metadata: true },
      });
      const sMeta = parseJsonSafe(session?.metadata, {});
      if (sMeta?.agentId) sessionAgentId = sMeta.agentId;
    } catch (err) {
      console.warn('[WA-AI-POLICY] Session lookup failed:', err.message);
    }
  }

  let conversation = null;
  if (conversationId) {
    try {
      conversation = await prisma.conversation.findUnique({
        where: { id: conversationId },
        select: { aiEnabled: true, metadata: true },
      });
    } catch (err) {
      console.warn('[WA-AI-POLICY] Conversation lookup failed:', err.message);
    }
  }

  // Ignore list lookup (fail-open on DB error)
  let isIgnoredNumber = false;
  const cleanPhone = normalizePhoneDigits(senderPhone || remoteJid);
  if (cleanPhone && channel !== 'WHATSAPP_ADMIN') {
    try {
      const rows = await prisma.$queryRaw`
        SELECT 1 FROM ai.whatsapp_ai_ignore_list
        WHERE company_id = ${companyId} AND phone_number = ${cleanPhone}
        LIMIT 1
      `;
      if (Array.isArray(rows) && rows.length > 0) {
        isIgnoredNumber = true;
        prisma.$executeRaw`
          INSERT INTO ai.whatsapp_ai_ignore_log (id, company_id, phone_number, thread_id, message_mid)
          VALUES (gen_random_uuid(), ${companyId}, ${cleanPhone}, ${String(conversationId || '')}, null)
        `.catch((e) => console.warn('[WA-AI-POLICY] ignore log insert failed:', e.message));
      }
    } catch (err) {
      console.warn('[WA-AI-POLICY] Ignore list lookup failed (fail-open):', err.message);
    }
  }

  // LeadCategory lookup only if category filtering is active
  let leadCategoryId = null;
  if (policy.categoryFilterMode !== 'ALL' && sessionId && (remoteJid || cleanPhone)) {
    try {
      const contact = await prisma.whatsAppContact.findFirst({
        where: {
          sessionId,
          OR: [
            ...(remoteJid ? [{ jid: remoteJid }] : []),
            ...(cleanPhone ? [{ phoneNumber: cleanPhone }] : []),
          ],
        },
        select: { leadCategoryId: true },
      });
      leadCategoryId = contact?.leadCategoryId || null;
    } catch (err) {
      console.warn('[WA-AI-POLICY] Contact category lookup failed:', err.message);
    }
  }

  const decision = evaluatePolicyRules({
    policy,
    aiSetting,
    session,
    conversation,
    isGroup: Boolean(isGroup || String(remoteJid).endsWith('@g.us')),
    isMentioned,
    isIgnoredNumber,
    channel,
    messageText,
    leadCategoryId,
  });

  // Record decision trace on conversation metadata (best-effort)
  if (conversationId && channel !== 'WHATSAPP_ADMIN') {
    recordConversationAiDecision(prisma, conversationId, decision).catch(() => {});
  }

  return {
    ...decision,
    policy,
    sessionAgentId,
  };
}

/**
 * Persist Decision Trace (and optional Shadow Mode suggestion) onto conversation.metadata
 */
async function recordConversationAiDecision(
  prisma,
  conversationId,
  decision,
  extraMeta = {}
) {
  if (!prisma || !conversationId) return;
  try {
    const existing = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { metadata: true },
    });
    const meta = parseJsonSafe(existing?.metadata, {});
    meta.lastAiDecision = {
      allow: decision.allow,
      shouldSend: decision.shouldSend,
      mode: decision.mode,
      action: decision.action,
      reasonCode: decision.reasonCode,
      reasonLabelAr: decision.reasonLabelAr,
      matchedKeyword: decision.matchedKeyword || null,
      evaluatedAt: decision.evaluatedAt || new Date().toISOString(),
    };
    if (extraMeta && typeof extraMeta === 'object') {
      Object.assign(meta, extraMeta);
    }
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { metadata: JSON.stringify(meta) },
    });
  } catch (err) {
    console.warn('[WA-AI-POLICY] Failed recording decision trace:', err.message);
  }
}

/**
 * Compute configured human-takeover pause window for a company.
 * Returns { shouldPause: boolean, permanent: boolean, pauseUntilIso: string | null, minutes: number }
 */
async function resolveHumanHandoverPause(companyId, prisma = getSharedPrismaClient()) {
  const policy = await getAiReplyPolicySettings(companyId, prisma);
  const mins = Number(policy.autoPauseOnHumanMinutes ?? 120);
  if (mins === 0) {
    return { shouldPause: false, permanent: false, pauseUntilIso: null, minutes: 0 };
  }
  if (mins < 0) {
    return { shouldPause: true, permanent: true, pauseUntilIso: null, minutes: -1 };
  }
  return {
    shouldPause: true,
    permanent: false,
    pauseUntilIso: new Date(Date.now() + mins * 60 * 1000).toISOString(),
    minutes: mins,
  };
}

module.exports = {
  DEFAULT_AI_REPLY_POLICY,
  DEFAULT_STOP_KEYWORDS,
  normalizeMatchText,
  normalizePhoneDigits,
  sanitizePolicyPatch,
  checkWorkingHours,
  findMatchedStopKeyword,
  evaluatePolicyRules,
  evaluateInboundAiReply,
  getAiReplyPolicySettings,
  updateAiReplyPolicySettings,
  recordConversationAiDecision,
  resolveHumanHandoverPause,
};
