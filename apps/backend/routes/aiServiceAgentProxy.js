/**
 * @module aiServiceAgentProxy
 * @description Frontend-facing proxy routes that forward agent requests to the ai-service.
 */

const express = require('express');
const verifyToken = require('../utils/verifyToken');
const { agentManagersOnly } = require('../middleware/agentManagersOnly');
const aiServiceAdminClient = require('../services/aiServiceAdminClient');

const router = express.Router();
const agentMarketplaceCatalogService = require('../services/agentMarketplaceCatalogService');

router.use(verifyToken.authenticateToken);

const FORBIDDEN_CONSUMER_ROLES = new Set(['CUSTOMER', 'COURIER', 'STUDENT', 'PATIENT', 'PARENT']);
router.use((req, res, next) => {
  const role = String(req.user?.role || '').toUpperCase();
  if (role && FORBIDDEN_CONSUMER_ROLES.has(role)) {
    return res.status(403).json({ success: false, error: 'FORBIDDEN_ROLE' });
  }
  next();
});

const getCompanyId = (req) => req.user?.companyId || req.companyId;

const ROLE_ALIASES = { customer: 'customer', ai: 'ai', human: 'human', agent: 'human' };
const MAX_SERVER_TRANSCRIPT = 200;

/** Keep only well-formed turns, oldest first, mapped to customer | ai | human. */
const normalizeTranscript = (messages) =>
  (Array.isArray(messages) ? messages : [])
    .filter(
      (m) =>
        m &&
        ROLE_ALIASES[m.role] &&
        typeof m.text === 'string' &&
        m.text.trim(),
    )
    .slice(-MAX_SERVER_TRANSCRIPT)
    .map((m) => ({
      role: ROLE_ALIASES[m.role],
      text: m.text.trim().slice(0, 2000),
      at: typeof m.at === 'string' ? m.at.slice(0, 40) : null,
    }));

/**
 * One conversation, one review key.
 *
 * Reviews used to be stored under whatever id each screen happened to have:
 * the WhatsApp jid on /whatsapp, the order id in the orders workspace. That
 * split the same thread across several histories. Every caller key is resolved
 * here to the canonical `conversation.id`; unknown keys keep their old value so
 * nothing is ever written to a key that cannot be read back.
 */
async function resolveCanonicalThreadId({ companyId, threadId, conversationId }) {
  const explicit = typeof conversationId === 'string' ? conversationId.trim() : '';
  if (explicit) return explicit;

  const key = typeof threadId === 'string' ? threadId.trim() : '';
  if (!key || key.includes('@')) return null;

  try {
    const { getSharedPrismaClient } = require('../services/sharedDatabase');
    const prisma = getSharedPrismaClient();

    const conversation = await prisma.conversation.findFirst({
      where: { id: key, companyId },
      select: { id: true },
    });
    if (conversation?.id) return conversation.id;

    const order = await prisma.order.findFirst({
      where: { id: key, companyId },
      select: { conversationId: true },
    });
    return order?.conversationId || null;
  } catch (error) {
    console.warn('[ai-proxy] canonical thread resolution failed:', error.message);
    return null;
  }
}

/** Canonical key first, legacy caller key second — read both so old reviews stay visible. */
const reviewKeysFor = (canonical, threadId) => {
  const keys = [canonical, threadId]
    .filter((key) => typeof key === 'string' && key.trim())
    .map((key) => key.trim());
  return [...new Set(keys)];
};

/** Merge review lists fetched per key into one chronological history. */
const mergeReviewLists = (responses, limit) => {
  const byId = new Map();
  for (const response of responses) {
    const rows = Array.isArray(response?.data) ? response.data : [];
    for (const row of rows) {
      if (row && row.id && !byId.has(row.id)) byId.set(row.id, row);
    }
  }
  return [...byId.values()]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, limit);
};

/**
 * Resolve the tenant-safe conversation a merchant command targets. Accepts a
 * conversation id, or an order id (the orders workspace only knows that one).
 */
async function loadConversationContext({ companyId, conversationId }) {
  try {
    const { getSharedPrismaClient } = require('../services/sharedDatabase');
    const prisma = getSharedPrismaClient();

    const select = { id: true, customerId: true, channel: true };
    const conversation = await prisma.conversation.findFirst({
      where: { id: conversationId, companyId },
      select,
    });
    if (conversation) {
      return {
        conversationId: conversation.id,
        customerId: conversation.customerId,
        channel: String(conversation.channel || '').toLowerCase() || 'merchant',
      };
    }

    const order = await prisma.order.findFirst({
      where: { id: conversationId, companyId },
      select: { conversationId: true },
    });
    if (!order?.conversationId) return null;

    const linked = await prisma.conversation.findFirst({
      where: { id: order.conversationId, companyId },
      select,
    });
    if (!linked) return null;
    return {
      conversationId: linked.id,
      customerId: linked.customerId,
      channel: String(linked.channel || '').toLowerCase() || 'merchant',
    };
  } catch (error) {
    console.warn('[ai-proxy] conversation context resolution failed:', error.message);
    return null;
  }
}

/**
 * Rebuild a conversation transcript straight from the messages table. Needed for
 * every channel that has a `conversation` row (unified inbox, Facebook, …) but no
 * WhatsApp jid/session, so the judge still sees the whole thread.
 */
async function loadConversationTranscript({ companyId, conversationId, limit = MAX_SERVER_TRANSCRIPT }) {
  if (!conversationId) return null;

  const { getSharedPrismaClient } = require('../services/sharedDatabase');
  const prisma = getSharedPrismaClient();

  const owned = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId },
    select: { id: true },
  });
  if (!owned) return null;

  const [total, rows] = await Promise.all([
    prisma.message.count({ where: { conversationId } }),
    prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        content: true,
        type: true,
        isFromCustomer: true,
        senderId: true,
        metadata: true,
        createdAt: true,
      },
    }),
  ]);

  const messages = rows
    .slice()
    .reverse()
    .map((row) => {
      let metadata = {};
      try {
        metadata = row.metadata ? JSON.parse(row.metadata) : {};
      } catch {
        metadata = {};
      }
      const isAI = metadata?.isAIResponse === true || (!row.isFromCustomer && !row.senderId);
      return {
        role: row.isFromCustomer ? 'customer' : isAI ? 'ai' : 'human',
        text: String(row.content || '').trim() || `[${row.type || 'MEDIA'}]`,
        at: row.createdAt ? new Date(row.createdAt).toISOString() : null,
      };
    })
    .filter((message) => message.text);

  return { messages, total: Number(total) || messages.length };
}

/**
 * One transcript builder for every caller: WhatsApp session when we have it,
 * conversation row otherwise, client payload as the last resort.
 */
async function buildReviewTranscript({ companyId, sessionId, jid, conversationId, messages }) {
  let transcript = normalizeTranscript(messages);
  let coverage = null;

  const loaders = [];
  if (sessionId && jid) {
    loaders.push(() => loadThreadTranscript({ companyId, sessionId, jid }));
  }
  if (conversationId) {
    loaders.push(() => loadConversationTranscript({ companyId, conversationId }));
  }

  for (const load of loaders) {
    try {
      const server = await load();
      if (server && server.messages.length > 0) {
        return {
          transcript: server.messages,
          coverage: { total: server.total, included: server.messages.length },
        };
      }
    } catch (error) {
      console.warn('[ai-proxy] transcript assembly failed:', error.message);
    }
  }

  return { transcript, coverage };
}

/**
 * Rebuild the whole thread server-side so the judge never depends on which
 * pages the UI happened to load. AI replies are flagged by `isAIResponse`;
 * every other outbound message belongs to a human staff member.
 */
async function loadThreadTranscript({ companyId, sessionId, jid }) {
  if (!jid) return null;

  const { getSharedPrismaClient } = require('../services/sharedDatabase');
  const prisma = getSharedPrismaClient();

  let resolvedSessionId = sessionId;
  if (!resolvedSessionId || resolvedSessionId === 'all') {
    const anySession = await prisma.whatsAppSession.findFirst({
      where: { companyId },
      orderBy: { lastConnectedAt: 'desc' },
      select: { id: true },
    });
    resolvedSessionId = anySession?.id || null;
  } else {
    const owned = await prisma.whatsAppSession.findFirst({
      where: { id: resolvedSessionId, companyId },
      select: { id: true },
    });
    resolvedSessionId = owned?.id || null;
  }
  if (!resolvedSessionId) return null;

  const { getMessages } = require('../services/whatsapp/WhatsAppMessageHandler');
  const result = await getMessages(resolvedSessionId, jid, {
    page: 1,
    limit: MAX_SERVER_TRANSCRIPT,
  });
  const rows = Array.isArray(result?.messages) ? result.messages : [];

  const messages = rows
    .slice()
    .reverse()
    .map((row) => ({
      role: !row.fromMe ? 'customer' : row.isAIResponse ? 'ai' : 'human',
      text: String(row.content || '').trim() || `[${row.messageType || 'MEDIA'}]`,
      at: row.timestamp ? new Date(row.timestamp).toISOString() : null,
    }))
    .filter((message) => message.text);

  return {
    messages,
    total: Number(result?.total) || messages.length,
  };
}

// GET /agents — list agents from ai-service
router.get('/agents', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const result = await aiServiceAdminClient.listAgents(companyId);
    if (result === null || result === undefined) {
      return res.status(502).json({ success: false, error: 'ai-service unreachable' });
    }
    // Python /admin/agents returns an array directly, not {success, agents}
    return res.json(Array.isArray(result) ? { success: true, agents: result } : result);
  } catch (error) {
    console.error('[ai-proxy] list agents failed:', error.message);
    return res.status(502).json({ success: false, error: error.message });
  }
});

// POST /agents/chat — send message to a specific agent on ai-service
router.post('/agents/chat', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const { message, agentId, threadId, attachments, images } = req.body || {};
    const rawImages = attachments || images || [];
    const incomingImages = Array.isArray(rawImages) ? rawImages : (rawImages ? [rawImages] : []);
    const trimmedMessage = typeof message === 'string' ? message.trim() : '';

    if (!trimmedMessage && incomingImages.length === 0) {
      return res.status(400).json({ success: false, error: 'message is required' });
    }
    if (!agentId) return res.status(400).json({ success: false, error: 'agentId is required' });

    const effectiveMessage = trimmedMessage || 'يرجى مراجعة وفحص الصورة المرفقة والإفادة بالتحليل والإجراء المقترح.';
    const normalizedAttachments = incomingImages.map((img) => {
      if (typeof img === 'string') {
        return {
          type: 'image',
          url: img,
          data_url: img.startsWith('data:') ? img : undefined,
        };
      }
      return img;
    });

    const result = await aiServiceAdminClient.chatWithAgent({
      companyId,
      agentId,
      message: effectiveMessage,
      threadId,
      attachments: normalizedAttachments.length > 0 ? normalizedAttachments : undefined,
    });
    if (!result) {
      return res.status(502).json({ success: false, error: 'ai-service unreachable or returned an error' });
    }
    return res.json(result);
  } catch (error) {
    console.error('[ai-proxy] agent chat failed:', error.message);
    return res.status(502).json({ success: false, error: error.message });
  }
});

// POST /agents/conversations/:conversationId/command — merchant tells the agent
// to do something on one specific conversation ("سجّل الأوردر").
router.post('/agents/conversations/:conversationId/command', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const conversationId = String(req.params.conversationId || '').trim();
    if (!conversationId) {
      return res.status(400).json({ success: false, error: 'conversationId is required' });
    }

    const { message, agentId } = req.body || {};
    if (typeof message !== 'string' || message.trim().length < 2) {
      return res.status(400).json({ success: false, error: 'message is required' });
    }

    const context = await loadConversationContext({ companyId, conversationId });
    if (!context) {
      return res.status(404).json({ success: false, error: 'CONVERSATION_NOT_FOUND' });
    }

    const result = await aiServiceAdminClient.sendConversationCommand({
      companyId,
      conversationId: context.conversationId,
      message: message.trim().slice(0, 2000),
      customerId: context.customerId || 'merchant_admin',
      channel: context.channel || 'merchant',
      agentId: typeof agentId === 'string' ? agentId.slice(0, 120) : null,
    });
    if (!result) {
      return res.status(502).json({ success: false, error: 'ai-service unreachable or returned an error' });
    }
    return res.json(result);
  } catch (error) {
    console.error('[ai-proxy] conversation command failed:', error.message);
    return res.status(502).json({ success: false, error: error.message });
  }
});

// POST /agents/re-evaluate — post-action conversation re-evaluation (non-blocking)
router.post('/agents/re-evaluate', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const {
      threadId,
      conversationId,
      sessionId,
      scope,
      trigger,
      activityLabel,
      messages,
      orderContext,
      agentName,
    } = req.body || {};
    if (!threadId) return res.status(400).json({ success: false, error: 'threadId is required' });

    const canonicalThreadId = await resolveCanonicalThreadId({ companyId, threadId, conversationId });

    const { transcript, coverage } = await buildReviewTranscript({
      companyId,
      sessionId,
      jid: threadId,
      conversationId: canonicalThreadId || conversationId,
      messages,
    });

    const result = await aiServiceAdminClient.reEvaluateConversation({
      companyId,
      threadId: canonicalThreadId || String(threadId),
      scope: ['ai', 'human', 'conversation'].includes(scope) ? scope : 'conversation',
      trigger: ['message_sent', 'site_action', 'manual'].includes(trigger) ? trigger : 'manual',
      activityLabel: typeof activityLabel === 'string' ? activityLabel.slice(0, 200) : null,
      messages: transcript,
      orderContext,
      agentName: typeof agentName === 'string' ? agentName.slice(0, 160) : null,
      reviewerUserId: req.user?.id || null,
    });
    if (!result) {
      return res.status(502).json({ success: false, error: 'ai-service unreachable or returned an error' });
    }
    return res.json(coverage ? { ...result, coverage } : result);
  } catch (error) {
    console.error('[ai-proxy] re-evaluate failed:', error.message);
    return res.status(502).json({ success: false, error: error.message });
  }
});

// GET /agents/re-evaluate?threadId=... — recorded re-evaluations for one thread
router.get('/agents/re-evaluate', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const threadId = typeof req.query.threadId === 'string' ? req.query.threadId : '';
    if (!threadId) return res.status(400).json({ success: false, error: 'threadId is required' });

    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const canonicalThreadId = await resolveCanonicalThreadId({
      companyId,
      threadId,
      conversationId: typeof req.query.conversationId === 'string' ? req.query.conversationId : null,
    });
    const keys = reviewKeysFor(canonicalThreadId, threadId);

    const responses = await Promise.all(
      keys.map((key) => aiServiceAdminClient.listConversationReviews({ companyId, threadId: key, limit })),
    );
    if (responses.every((response) => response === null || response === undefined)) {
      return res.status(502).json({ success: false, error: 'ai-service unreachable or returned an error' });
    }
    return res.json({ success: true, data: mergeReviewLists(responses, limit), threadIds: keys });
  } catch (error) {
    console.error('[ai-proxy] list re-evaluations failed:', error.message);
    return res.status(502).json({ success: false, error: error.message });
  }
});

// POST /agents/re-evaluate/coach — merchant corrects the agent about this conversation
router.post('/agents/re-evaluate/coach', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const { threadId, conversationId, sessionId, message, messages, history, review, orderContext } =
      req.body || {};
    if (!threadId) return res.status(400).json({ success: false, error: 'threadId is required' });
    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ success: false, error: 'message is required' });
    }

    const canonicalThreadId = await resolveCanonicalThreadId({ companyId, threadId, conversationId });

    const { transcript } = await buildReviewTranscript({
      companyId,
      sessionId,
      jid: threadId,
      conversationId: canonicalThreadId || conversationId,
      messages,
    });

    const normalizedHistory = (Array.isArray(history) ? history : [])
      .filter(
        (turn) =>
          turn &&
          (turn.role === 'merchant' || turn.role === 'agent') &&
          typeof turn.text === 'string' &&
          turn.text.trim(),
      )
      .slice(-20)
      .map((turn) => ({ role: turn.role, text: turn.text.trim().slice(0, 2000) }));

    const result = await aiServiceAdminClient.coachConversation({
      companyId,
      threadId: canonicalThreadId || String(threadId),
      message: message.trim().slice(0, 2000),
      messages: transcript,
      history: normalizedHistory,
      review,
      orderContext,
    });
    if (!result) {
      return res.status(502).json({ success: false, error: 'ai-service unreachable or returned an error' });
    }
    return res.json(result);
  } catch (error) {
    console.error('[ai-proxy] coach failed:', error.message);
    return res.status(502).json({ success: false, error: error.message });
  }
});

// POST /agents/re-evaluate/learn — merchant approved the correction: store it as a tenant rule
router.post('/agents/re-evaluate/learn', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const { threadId, conversationId, title, instructions, category, reviewId } = req.body || {};
    if (!threadId) return res.status(400).json({ success: false, error: 'threadId is required' });
    if (typeof title !== 'string' || title.trim().length < 3) {
      return res.status(400).json({ success: false, error: 'title is required' });
    }
    if (typeof instructions !== 'string' || instructions.trim().length < 3) {
      return res.status(400).json({ success: false, error: 'instructions is required' });
    }

    const canonicalThreadId = await resolveCanonicalThreadId({ companyId, threadId, conversationId });
    const result = await aiServiceAdminClient.learnFromConversation({
      companyId,
      threadId: canonicalThreadId || String(threadId),
      title: title.trim().slice(0, 120),
      instructions: instructions.trim().slice(0, 1000),
      category: typeof category === 'string' ? category.toUpperCase().slice(0, 40) : 'GENERAL',
      reviewId: typeof reviewId === 'string' ? reviewId.slice(0, 64) : null,
      reviewerUserId: req.user?.id || null,
    });
    if (!result) {
      return res.status(502).json({ success: false, error: 'ai-service unreachable or returned an error' });
    }
    return res.json(result);
  } catch (error) {
    console.error('[ai-proxy] learn failed:', error.message);
    return res.status(502).json({ success: false, error: error.message });
  }
});

// POST /seed-template — Super Admin only; re-seed an agent template from filesystem safely
router.post('/seed-template', async (req, res) => {
  try {
    if (String(req.user?.role || '').toUpperCase() !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'SUPER_ADMIN required' });
    }
    const { slug } = req.body || {};
    if (!slug || typeof slug !== 'string' || !/^[a-z0-9-]+$/i.test(slug)) {
      return res.status(400).json({ success: false, error: 'Valid slug is required' });
    }

    const { readFileSync, existsSync } = require('fs');
    const { join, resolve, sep } = require('path');

    const agentsRoot = resolve(__dirname, '..', 'agents');
    const agentsDir = resolve(agentsRoot, slug);
    if (!agentsDir.startsWith(agentsRoot + sep)) {
      return res.status(400).json({ success: false, error: 'Invalid template path' });
    }
    const agentJsonPath = join(agentsDir, 'agent.json');
    if (!existsSync(agentJsonPath)) return res.status(404).json({ success: false, error: `Agent ${slug} not found` });

    const config = JSON.parse(readFileSync(agentJsonPath, 'utf8'));
    const readMd = (name) => {
      if (!name || typeof name !== 'string') return '';
      const p = resolve(agentsDir, name);
      if (!p.startsWith(agentsDir + sep)) return '';
      return existsSync(p) ? readFileSync(p, 'utf8') : '';
    };

    const data = {
      slug: config.slug, role: config.role, name: config.name, version: config.version,
      model_policy: config.modelPolicy, allowed_tools: config.allowedTools,
      allowed_skills: config.allowedSkills, channels: config.channels,
      guardrails: config.guardrails, persona_meta: config.personaMeta,
      instructions_soul: readMd(config.instructions?.soul),
      instructions_agents: readMd(config.instructions?.agents),
      instructions_tools: readMd(config.instructions?.tools),
      instructions_persona: readMd(config.instructions?.persona),
      human_approval: config.humanApproval, handoffs: config.handoffs,
      mcp_servers: config.mcpServers, budget: config.budget,
      output_schema: config.outputSchema, is_active: true
    };

    const result = await aiServiceAdminClient.updateAgentTemplate(slug, data);
    res.json({ success: true, message: `Template ${slug} updated`, data: result });
  } catch (error) {
    console.error('[ai-proxy] seed-template failed:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /agents/spawn — governed spawn (enforces Pro billing & marketplace allowlist)
router.post('/agents/spawn', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const { template_slug, name, role, ...rest } = req.body || {};
    if (!template_slug) return res.status(400).json({ success: false, error: 'template_slug is required' });
    if (!name) return res.status(400).json({ success: false, error: 'name is required' });

    const result = await agentMarketplaceCatalogService.executeGovernedAgentHire({
      companyId,
      userId: req.user?.id || null,
      templateSlug: template_slug,
      spawnFn: () => aiServiceAdminClient.spawnAgent({
        companyId, role: role || undefined, template_slug, name, ...rest,
      }),
    });
    if (!result) return res.status(502).json({ success: false, error: 'ai-service unreachable or returned an error' });
    return res.json({ success: true, agent: result });
  } catch (error) {
    console.error('[ai-proxy] agent spawn failed:', error.message);
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

module.exports = router;
