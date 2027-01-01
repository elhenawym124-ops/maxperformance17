/**
 * @module aiServiceAdminClient
 * @description HTTP client for the maxp-ai-service admin API.
 */

const http = require('http');
const https = require('https');

function getBaseUrl() {
  return (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, '');
}

function getToken() {
  return process.env.AI_SERVICE_TOKEN || process.env.MAXP_SERVICE_TOKEN || '';
}

async function request(method, path, body, extraHeaders = {}, { signal = null } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('Request aborted');
      abortErr.name = 'AbortError';
      return reject(abortErr);
    }

    const base = getBaseUrl();
    const url = new URL(`${base}${path}`);
    const isHttps = url.protocol === 'https:';
    const lib = isHttps ? https : http;

    const payload = body ? JSON.stringify(body) : null;
    const options = {
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname + url.search,
      method,
      headers: {
        'Authorization': `Bearer ${getToken()}`,
        'Content-Type': 'application/json',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...(extraHeaders || {}),
      },
    };

    let settled = false;
    let onAbort = null;
    const cleanup = () => {
      if (signal && onAbort) {
        try { signal.removeEventListener('abort', onAbort); } catch (_) {}
      }
    };
    const doneResolve = (val) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };
    const doneReject = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const req = lib.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          if (res.statusCode >= 400) {
            let detail = parsed.detail;
            if (Array.isArray(detail)) {
              detail = detail
                .map((d) => `${d.loc ? d.loc.join('.') : ''}: ${d.msg || d.message || JSON.stringify(d)}`)
                .join('; ');
            } else if (typeof detail === 'object' && detail !== null) {
              detail = JSON.stringify(detail);
            }
            const err = new Error(detail || parsed.message || parsed.error || `AI service error (${res.statusCode})`);
            err.statusCode = res.statusCode;
            return doneReject(err);
          }
          doneResolve(parsed);
        } catch (e) {
          doneReject(new Error(res.statusCode >= 400 ? `AI service error (${res.statusCode})` : 'Invalid JSON from AI service'));
        }
      });
    });

    onAbort = () => {
      try { req.destroy(); } catch (_) {}
      const abortErr = new Error('Request aborted');
      abortErr.name = 'AbortError';
      doneReject(abortErr);
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    req.on('error', doneReject);
    const responseTimeoutMs = parseInt(process.env.AI_RESPONSE_TIMEOUT || '600000', 10) || 600000;
    req.setTimeout(responseTimeoutMs, () => {
      req.destroy();
      doneReject(new Error('Request timeout'));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

async function listTools() {
  return request('GET', '/admin/tools') || [];
}

async function listSkills() {
  return request('GET', '/admin/skills') || [];
}

async function updateToolMeta(toolName, data) {
  return request('PUT', `/admin/tools/${encodeURIComponent(toolName)}`, data);
}

async function setToolBlock(toolName, data) {
  return request('PUT', `/admin/tools/${encodeURIComponent(toolName)}/block`, data);
}

/** Callers read allowed_tools as the tools it has; its own list alone misses those of its template and role. */
const withHeldTools = (agent) => (
  Array.isArray(agent?.held_tools) ? { ...agent, allowed_tools: agent.held_tools } : agent
);

async function listAgents(companyId, status) {
  const params = [];
  if (companyId) params.push(`company_id=${encodeURIComponent(companyId)}`);
  if (status) params.push(`status=${encodeURIComponent(status)}`);
  const qs = params.length > 0 ? `?${params.join('&')}` : '';
  const agents = await request('GET', `/admin/agents${qs}`);
  return Array.isArray(agents) ? agents.map(withHeldTools) : agents || [];
}

/**
 * Coerce raw caller-supplied attachment objects into the strict
 * AgentChatAttachment schema (ai-service agents_schemas.py). Any stray field
 * — e.g. a frontend `detail` outside low/high/auto/original or a string
 * `metadata` — otherwise 422s the whole request and silently downgrades the
 * copilot to the generic chat fallback.
 */
function sanitizeAgentChatAttachments(attachments) {
  if (!Array.isArray(attachments)) return undefined;
  const DETAIL_VALUES = new Set(['low', 'high', 'auto', 'original']);
  const sanitized = [];
  for (const raw of attachments) {
    if (!raw || typeof raw !== 'object') continue;
    const item = {
      type: typeof raw.type === 'string' && raw.type.trim() ? raw.type.trim() : 'image',
    };
    for (const key of ['mime_type', 'url', 'data_url', 'base64_data', 'file_id', 'name']) {
      const value = raw[key];
      if (typeof value === 'string' && value.length > 0) item[key] = value;
    }
    if (typeof raw.detail === 'string' && DETAIL_VALUES.has(raw.detail)) item.detail = raw.detail;
    if (raw.metadata && typeof raw.metadata === 'object' && !Array.isArray(raw.metadata)) {
      item.metadata = raw.metadata;
    }
    if (item.url || item.data_url || item.base64_data || item.file_id) sanitized.push(item);
  }
  return sanitized;
}

/**
 * Build the /admin/agents/chat request body. Pure and exported so the
 * regression suite can assert that attachments pass through the sanitizer at
 * the actual call-site, not just in isolation.
 */
function buildAgentChatRequestBody({ companyId, agentId, message, threadId, conversationId, customerId, channel, agentConfig, memoryContext, attachments, requestId, resumeRunId, lastEventId }) {
  const body = {
    company_id: companyId,
    agent_id: agentId,
    thread_id: threadId,
  };
  // Resume turns replay an existing run; the message belongs to the original one.
  if (resumeRunId) {
    body.resume_run_id = resumeRunId;
    if (Number.isFinite(lastEventId)) body.last_event_id = lastEventId;
  } else {
    body.message = message;
  }
  if (requestId) body.request_id = requestId;
  if (conversationId) body.conversation_id = conversationId;
  if (customerId) body.customer_id = customerId;
  body.channel = channel || 'dashboard';
  if (agentConfig) body.agent_config = agentConfig;
  if (memoryContext && Object.keys(memoryContext).length > 0) body.memory_context = memoryContext;
  const safeAttachments = sanitizeAgentChatAttachments(attachments);
  if (safeAttachments && safeAttachments.length > 0) body.attachments = safeAttachments;
  return body;
}

async function chatWithAgent({ companyId, agentId, message, threadId, conversationId, customerId, channel, agentConfig, memoryContext, memory_context, attachments, requestId, traceId, signal = null }) {
  const incomingMemoryContext = memoryContext || memory_context || null;
  const { enrichMemoryContextWithPostProduct } = require('../utils/postProductMappingHelper');
  const enrichedContext = await enrichMemoryContextWithPostProduct(companyId, threadId || conversationId, incomingMemoryContext);
  const body = buildAgentChatRequestBody({
    companyId, agentId, message, threadId, conversationId, customerId,
    channel, agentConfig, memoryContext: enrichedContext, attachments, requestId,
  });
  const headers = {
    ...(requestId ? { 'X-Request-Id': requestId } : {}),
    ...(traceId ? { 'X-Trace-Id': String(traceId) } : {}),
  };
  return request('POST', '/admin/agents/chat', body, Object.keys(headers).length ? headers : undefined, { signal });
}

/**
 * Stream an agent chat turn via Python /admin/agents/chat/stream (AG-UI SSE).
 */
async function streamChatWithAgent({
  companyId,
  agentId,
  message,
  threadId,
  conversationId,
  customerId,
  channel,
  agentConfig,
  memoryContext,
  memory_context,
  attachments,
  requestId,
  traceId,
  signal,
  resumeRunId,
  lastEventId,
}) {
  const incomingMemoryContext = memoryContext || memory_context || null;
  const { enrichMemoryContextWithPostProduct } = require('../utils/postProductMappingHelper');
  const enrichedContext = await enrichMemoryContextWithPostProduct(companyId, threadId || conversationId, incomingMemoryContext);
  const body = buildAgentChatRequestBody({
    companyId, agentId, message, threadId, conversationId, customerId,
    channel, agentConfig, memoryContext: enrichedContext, attachments, requestId,
    resumeRunId, lastEventId,
  });
  const url = `${getBaseUrl()}/admin/agents/chat/stream`;
  // Match the non-stream timeout: agent turns that write drafts or run several
  // tools routinely take longer than three minutes.
  const streamTimeoutMs = parseInt(process.env.AI_RESPONSE_TIMEOUT || '600000', 10) || 600000;
  const timeoutSignal = AbortSignal.timeout(streamTimeoutMs);
  const combinedSignal =
    signal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([signal, timeoutSignal])
      : signal || timeoutSignal;

  return fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${getToken()}`,
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
      ...(requestId ? { 'X-Request-Id': requestId } : {}),
      ...(traceId ? { 'X-Trace-Id': String(traceId) } : {}),
    },
    body: JSON.stringify(body),
    signal: combinedSignal,
  });
}

/** Stop the streamed turn running in one conversation. */
async function stopAgentChat({ companyId, threadId }) {
  return request('POST', '/admin/agents/chat/stop', { company_id: companyId, thread_id: threadId });
}

/**
 * Post-action conversation re-evaluation for the orders agent chat.
 * Non-blocking: the caller fires it after the action already succeeded.
 */
async function reEvaluateConversation({ companyId, threadId, scope, trigger, activityLabel, messages, orderContext, agentName, reviewerUserId }) {
  const body = {
    thread_id: threadId,
    scope: scope || 'conversation',
    trigger: trigger || 'manual',
    activity_label: activityLabel || null,
    messages: Array.isArray(messages) ? messages : [],
    order_context: orderContext && typeof orderContext === 'object' ? orderContext : {},
    agent_name: agentName || null,
    reviewer_user_id: reviewerUserId || null,
  };
  return request('POST', '/agents/re-evaluate', body, { 'X-Company-Id': String(companyId) });
}

async function listConversationReviews({ companyId, threadId, limit = 10 }) {
  const qs = new URLSearchParams({
    thread_id: String(threadId),
    limit: String(limit),
  }).toString();
  return request('GET', `/agents/re-evaluate?${qs}`, null, { 'X-Company-Id': String(companyId) });
}

/** Coaching turn: merchant corrects the agent about the current conversation. */
async function coachConversation({ companyId, threadId, message, messages, history, review, orderContext }) {
  return request(
    'POST',
    '/agents/re-evaluate/coach',
    {
      thread_id: threadId,
      message,
      messages: Array.isArray(messages) ? messages : [],
      history: Array.isArray(history) ? history : [],
      review: review && typeof review === 'object' ? review : null,
      order_context: orderContext && typeof orderContext === 'object' ? orderContext : {},
    },
    { 'X-Company-Id': String(companyId) },
  );
}

/** Persist a merchant-approved correction as a tenant rule (training). */
async function learnFromConversation({ companyId, threadId, title, instructions, category, reviewId, reviewerUserId }) {
  return request(
    'POST',
    '/agents/re-evaluate/learn',
    {
      thread_id: threadId,
      title,
      instructions,
      category: category || 'GENERAL',
      review_id: reviewId || null,
      reviewer_user_id: reviewerUserId || null,
    },
    { 'X-Company-Id': String(companyId) },
  );
}

/** Merchant instruction executed against one conversation's transcript. */
async function sendConversationCommand({ companyId, conversationId, message, customerId, channel, agentId }) {
  return request(
    'POST',
    '/agents/command',
    {
      conversation_id: conversationId,
      message,
      customer_id: customerId || 'merchant_admin',
      channel: channel || 'merchant',
      agent_id: agentId || null,
    },
    { 'X-Company-Id': String(companyId) },
  );
}

async function runAgentConversationAudit(companyId, agentId, { lookbackHours, maxConversations } = {}) {
  const qs = new URLSearchParams({ company_id: String(companyId) });
  if (lookbackHours != null) qs.set('lookback_hours', String(lookbackHours));
  if (maxConversations != null) qs.set('max_conversations', String(maxConversations));
  return request('POST', `/admin/agents/${encodeURIComponent(agentId)}/audit/run?${qs.toString()}`);
}

async function listAgentAuditFindings(companyId, agentId, { status = 'OPEN', limit = 30 } = {}) {
  const qs = new URLSearchParams({
    company_id: String(companyId),
    status: String(status),
    limit: String(limit),
  });
  return request('GET', `/admin/agents/${encodeURIComponent(agentId)}/audit/findings?${qs.toString()}`);
}

async function updateAgentAuditFinding(companyId, agentId, findingId, { status, note, resolvedBy } = {}) {
  const qs = new URLSearchParams({ company_id: String(companyId) });
  return request(
    'PATCH',
    `/admin/agents/${encodeURIComponent(agentId)}/audit/findings/${encodeURIComponent(findingId)}?${qs.toString()}`,
    { status, note, resolved_by: resolvedBy },
  );
}

async function evaluateSandboxResponse({ companyId, message, response, toolCalls, criteria, provider, model, keyId }) {
  return request('POST', '/admin/sandbox/evaluate-response', {
    company_id: companyId,
    message,
    response,
    tool_calls: Array.isArray(toolCalls) ? toolCalls : [],
    criteria: Array.isArray(criteria) ? criteria : [],
    provider,
    model,
    key_id: keyId,
  });
}

async function planTeamGoal({ companyId, goal, agents, requestedAgentIds, previousContext, maxAgents = 5, includeManifestFallback = true, traceId = null, signal = null }) {
  return request(
    'POST',
    '/admin/team/plan',
    {
      company_id: companyId,
      goal,
      agents: Array.isArray(agents) ? agents : [],
      requested_agent_ids: Array.isArray(requestedAgentIds) ? requestedAgentIds : [],
      previous_context: previousContext || null,
      max_agents: maxAgents,
      include_manifest_fallback: Boolean(includeManifestFallback),
    },
    traceId ? { 'X-Trace-Id': String(traceId) } : undefined,
    { signal },
  );
}

async function reviewTeamWave({
  companyId,
  goal,
  waveIndex = 0,
  completedContributions = [],
  remainingTasks = [],
  availableAgents = [],
  blackboard = {},
  traceId = null,
  signal = null,
}) {
  return request(
    'POST',
    '/admin/team/wave-review',
    {
      company_id: companyId,
      goal,
      wave_index: Number(waveIndex) || 0,
      completed_contributions: Array.isArray(completedContributions) ? completedContributions : [],
      remaining_tasks: Array.isArray(remainingTasks) ? remainingTasks : [],
      available_agents: Array.isArray(availableAgents) ? availableAgents : [],
      blackboard: blackboard && typeof blackboard === 'object' ? blackboard : {},
    },
    traceId ? { 'X-Trace-Id': String(traceId) } : undefined,
    { signal },
  );
}

async function checkTeamPeerConflicts({ companyId, goal, contributions = [], blackboard = {}, traceId = null, signal = null }) {
  return request(
    'POST',
    '/admin/team/peer-check',
    {
      company_id: companyId,
      goal,
      contributions: Array.isArray(contributions) ? contributions : [],
      blackboard: blackboard && typeof blackboard === 'object' ? blackboard : {},
    },
    traceId ? { 'X-Trace-Id': String(traceId) } : undefined,
    { signal },
  );
}

async function synthesizeTeamResults({ companyId, goal, contributions, drafts, previousContext, peerReview = false, traceId = null, signal = null }) {
  return request(
    'POST',
    '/admin/team/synthesize',
    {
      company_id: companyId,
      goal,
      contributions: Array.isArray(contributions) ? contributions : [],
      drafts: Array.isArray(drafts) ? drafts : [],
      previous_context: previousContext || null,
      peer_review: Boolean(peerReview),
    },
    traceId ? { 'X-Trace-Id': String(traceId) } : undefined,
    { signal },
  );
}

async function streamSynthesizeTeamResults({ companyId, goal, contributions, drafts, previousContext, peerReview = false, traceId = null, signal }) {
  const url = `${getBaseUrl()}/admin/team/synthesize/stream`;
  const timeoutSignal = AbortSignal.timeout(180_000);
  const combinedSignal =
    signal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([signal, timeoutSignal])
      : signal || timeoutSignal;

  return fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${getToken()}`,
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
      ...(traceId ? { 'X-Trace-Id': String(traceId) } : {}),
    },
    body: JSON.stringify({
      company_id: companyId,
      goal,
      contributions: Array.isArray(contributions) ? contributions : [],
      drafts: Array.isArray(drafts) ? drafts : [],
      previous_context: previousContext || null,
      peer_review: Boolean(peerReview),
    }),
    signal: combinedSignal,
  });
}

async function updateGlobalConfig(config) {
  return request('PATCH', '/admin/config', config);
}

async function setProviderPriority(providers) {
  return request('POST', '/admin/provider-priority', { providers });
}

async function createKey(key) {
  return request('POST', '/admin/keys', key);
}

async function deleteKey(id) {
  return request('DELETE', `/admin/keys/${encodeURIComponent(id)}`);
}

async function setKeyStatus(id, isActive) {
  return request('PATCH', `/admin/keys/${encodeURIComponent(id)}/status`, { is_active: isActive });
}

function normalizeAgentPayload(data = {}) {
  const fieldMap = {
    companyId: 'company_id',
    templateSlug: 'template_slug',
    parentId: 'parent_id',
    allowedTools: 'allowed_tools',
    removedTools: 'removed_tools',
    allowedSkills: 'allowed_skills',
    allowedChannels: 'allowed_channels',
    keyId: 'key_id',
  };
  return Object.entries(data).reduce((body, [key, value]) => {
    if (value === undefined) return body;
    body[fieldMap[key] || key] = value;
    return body;
  }, {});
}

async function spawnAgent({ companyId, role, ...rest }) {
  return request('POST', '/admin/agents/spawn', normalizeAgentPayload({ companyId, role, ...rest }));
}

async function getAgent(companyId, agentId) {
  const qs = companyId ? `?company_id=${encodeURIComponent(companyId)}` : '';
  return withHeldTools(await request('GET', `/admin/agents/${encodeURIComponent(agentId)}${qs}`));
}

/**
 * Tools this agent can actually call in a chat turn.
 *
 * The manager-chat manifest must never be built from a second, hand-maintained
 * list: on 2026-12-12 it advertised two tools the chat path does not bind and
 * omitted one it always binds, and the agent contradicted itself four times
 * about its own capabilities.
 */
async function getAgentRuntimeTools(companyId, agentId, threadId = null) {
  if (!companyId || !agentId) return null;
  const qs = `?company_id=${encodeURIComponent(companyId)}${threadId ? `&thread_id=${encodeURIComponent(threadId)}` : ''}`;
  return request('GET', `/admin/agents/${encodeURIComponent(agentId)}/runtime-tools${qs}`);
}

/** How many customer threads this agent answered (threads carry their own attribution). */
async function getAgentThreadStats(companyId, agentId) {
  const qs = companyId ? `?company_id=${encodeURIComponent(companyId)}` : '';
  return request('GET', `/admin/agents/${encodeURIComponent(agentId)}/threads/stats${qs}`);
}

async function updateAgentStatus(agentId, status, companyId = null) {
  const qs = companyId ? `?company_id=${encodeURIComponent(companyId)}` : '';
  return request('PATCH', `/admin/agents/${encodeURIComponent(agentId)}/status${qs}`, { status });
}

async function getManagerContext(companyId) {
  return request('GET', `/admin/manager/context?company_id=${encodeURIComponent(companyId)}`);
}

async function getTeamMap(companyId) {
  return request('GET', `/admin/team-map?company_id=${encodeURIComponent(companyId)}`);
}

async function archiveAgent(agentId, companyId) {
  return request('DELETE', `/admin/agents/${encodeURIComponent(agentId)}?company_id=${encodeURIComponent(companyId)}`);
}

async function deleteAgentPermanently(agentId, companyId) {
  return request('DELETE', `/admin/agents/${encodeURIComponent(agentId)}?company_id=${encodeURIComponent(companyId)}&permanent=true`);
}

async function getAgentFiles(agentId, companyId) {
  return request('GET', `/admin/agents/${encodeURIComponent(agentId)}/files?company_id=${encodeURIComponent(companyId)}`);
}

async function saveAgentFiles(agentId, companyId, data) {
  const qs = companyId ? `?company_id=${encodeURIComponent(companyId)}` : '';
  return request('PUT', `/admin/agents/${encodeURIComponent(agentId)}/files${qs}`, data);
}

async function updateAgent(agentId, companyId, data) {
  const body = normalizeAgentPayload(data);
  return request('PUT', `/admin/agents/${encodeURIComponent(agentId)}?company_id=${encodeURIComponent(companyId)}`, body);
}

/**
 * Copy the template contract onto an agent instance.
 * keepPersona=true (merchant "update" flow) keeps the merchant's own
 * soul/rules/persona edits; the default (super-admin reset) clears them.
 */
async function reconcileCompanyAgent(agentId, companyId, { keepPersona = false } = {}) {
  const qs = new URLSearchParams();
  if (companyId) qs.set('company_id', companyId);
  if (keepPersona) qs.set('keep_persona', 'true');
  const search = qs.toString();
  return request('POST', `/admin/agents/${encodeURIComponent(agentId)}/reconcile${search ? `?${search}` : ''}`);
}

/** What the agent would gain from its template: the same answer the update itself works from. */
async function getAgentTemplateUpdate(agentId, companyId) {
  return request('GET', `/admin/agents/${encodeURIComponent(agentId)}/template-update?company_id=${encodeURIComponent(companyId)}`);
}

/** Structure-only validation of a partner-submitted agent contract. */
async function validateAgentContract(contract) {
  return request('POST', '/admin/agent-templates/validate', contract);
}

async function getProductEmbeddingStatus(companyId) {
  const qs = companyId ? `?company_id=${encodeURIComponent(companyId)}` : '';
  return request('GET', `/admin/product-embeddings/status${qs}`);
}

async function triggerProductEmbeddingSync(companyId) {
  return request('POST', '/admin/product-embeddings/sync', { company_id: companyId || null });
}

async function getKnowledgeEmbeddingStatus(companyId) {
  const qs = companyId ? `?company_id=${encodeURIComponent(companyId)}` : '';
  return request('GET', `/admin/knowledge-embeddings/status${qs}`);
}

async function triggerKnowledgeEmbeddingSync(companyId) {
  return request('POST', '/admin/knowledge-embeddings/sync', { company_id: companyId || null });
}

async function embedKnowledgeItem({ sourceId, sourceType, companyId, title, content, category = '', tags = '' }) {
  return request('POST', '/admin/knowledge-embeddings/embed-item', {
    source_id: sourceId,
    source_type: sourceType,
    company_id: companyId,
    title,
    content,
    category: category || '',
    tags: tags || '',
  });
}

async function deleteKnowledgeEmbeddingItem(sourceId, sourceType) {
  return request('DELETE', '/admin/knowledge-embeddings/item', {
    source_id: sourceId,
    source_type: sourceType,
  });
}

// ── Agent Template Management (2026 unified approach) ──────────────

async function getTemplateCompanies(slug) {
  return request('GET', `/admin/agent-templates/${encodeURIComponent(slug)}/companies`);
}

async function listAgentTemplates(params = {}) {
  const query = Object.entries(params)
    .filter(([_, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return request('GET', `/admin/agent-templates${query ? '?' + query : ''}`);
}

async function getAgentTemplate(slug) {
  return request('GET', `/admin/agent-templates/${encodeURIComponent(slug)}`);
}

async function createAgentTemplate(data) {
  return request('POST', '/admin/agent-templates', data);
}

async function updateAgentTemplate(slug, data) {
  return request('PUT', `/admin/agent-templates/${encodeURIComponent(slug)}`, data);
}

async function deleteAgentTemplate(slug) {
  return request('DELETE', `/admin/agent-templates/${encodeURIComponent(slug)}`);
}

async function resetAgentTemplate(slug) {
  return request('POST', `/admin/agent-templates/${encodeURIComponent(slug)}/reset`);
}

/** `action`: "publish" gives every company the newest texts, "take_back" gives every company the texts from before them. */
async function moveTemplateTexts(slug, action) {
  return request('POST', `/admin/agent-templates/${encodeURIComponent(slug)}/text-release`, { action });
}

async function seedAgentTemplates() {
  return request('POST', '/admin/templates/seed');
}

async function bulkUpdateAgentTemplatesStatus(slugs, isActive) {
  return request('PATCH', '/admin/agent-templates/bulk-status', { slugs, is_active: isActive });
}

async function listDepartments(companyId) {
  const qs = companyId ? `?company_id=${encodeURIComponent(companyId)}` : '';
  return request('GET', `/admin/departments${qs}`) || [];
}

async function getGuardrails(companyId) {
  return request('GET', `/admin/settings/guardrails?company_id=${encodeURIComponent(companyId)}`);
}

async function updateGuardrails(companyId, data) {
  return request('PUT', `/admin/settings/guardrails?company_id=${encodeURIComponent(companyId)}`, data);
}

async function updateAutoReply(companyId, enabled) {
  return request('PUT', `/admin/settings/auto-reply?company_id=${encodeURIComponent(companyId)}`, { autoReplyEnabled: enabled });
}

async function getChannelReply(companyId) {
  return request('GET', `/admin/settings/channel-reply?company_id=${encodeURIComponent(companyId)}`);
}

async function updateChannelReply(companyId, channels) {
  return request('PUT', `/admin/settings/channel-reply?company_id=${encodeURIComponent(companyId)}`, { channels });
}

async function getAgentPause(companyId) {
  return request('GET', `/admin/settings/pause?company_id=${encodeURIComponent(companyId)}`);
}

async function updateAgentPause(companyId, paused, reason) {
  return request('PUT', `/admin/settings/pause?company_id=${encodeURIComponent(companyId)}`, { paused, reason });
}

async function listWhatsappAIIgnoreList(companyId) {
  return request('GET', `/admin/whatsapp-ai-ignore-list?company_id=${encodeURIComponent(companyId)}`);
}

async function getWhatsappAIIgnoreStats(companyId) {
  return request('GET', `/admin/whatsapp-ai-ignore-list/stats?company_id=${encodeURIComponent(companyId)}`);
}

async function addWhatsappAIIgnoreEntry(companyId, phoneNumber, label, notes, addedByUserId) {
  return request('POST', '/admin/whatsapp-ai-ignore-list', {
    companyId,
    phoneNumber,
    label: label || null,
    notes: notes || null,
    addedByUserId: addedByUserId || null,
  });
}

async function bulkAddWhatsappAIIgnoreEntries(companyId, items, addedByUserId) {
  return request('POST', '/admin/whatsapp-ai-ignore-list/bulk', {
    companyId,
    items,
    addedByUserId: addedByUserId || null,
  });
}

async function updateWhatsappAIIgnoreEntry(companyId, entryId, patch) {
  return request('PATCH', `/admin/whatsapp-ai-ignore-list/${encodeURIComponent(entryId)}?company_id=${encodeURIComponent(companyId)}`, patch);
}

async function deleteWhatsappAIIgnoreEntry(companyId, entryId) {
  return request('DELETE', `/admin/whatsapp-ai-ignore-list/${encodeURIComponent(entryId)}?company_id=${encodeURIComponent(companyId)}`);
}

async function getGlobalFilterSettings(companyId) {
  return request('GET', `/admin/settings/filters?company_id=${encodeURIComponent(companyId)}`);
}

async function updateGlobalFilterSettings(companyId, data) {
  return request('PUT', `/admin/settings/filters?company_id=${encodeURIComponent(companyId)}`, data);
}

async function visualSearch({ company_id, query, image_base64, mime_type, top_k, min_score }) {
  return request('POST', '/admin/search/visual', {
    company_id,
    query: query || '',
    image_base64: image_base64 || null,
    mime_type: mime_type || 'image/jpeg',
    top_k: top_k || 5,
    min_score: min_score != null ? min_score : 0.30,
  });
}

async function playgroundChat({ provider, model, prompt, systemPrompt, temperature, maxTokens }) {
  return request('POST', '/admin/playground/chat', {
    provider,
    model: model || undefined,
    prompt,
    systemPrompt: systemPrompt || undefined,
    temperature: temperature != null ? temperature : undefined,
    maxTokens: maxTokens || undefined,
  });
}

async function listAgentGuardrails(agentId) {
  return request('GET', `/admin/agents/${encodeURIComponent(agentId)}/guardrails`);
}

async function checkAgentGuardrailConflict(agentId, payload) {
  return request('POST', `/admin/agents/${encodeURIComponent(agentId)}/guardrails/conflict-check`, payload);
}

async function createAgentGuardrail(agentId, payload) {
  return request('POST', `/admin/agents/${encodeURIComponent(agentId)}/guardrails`, payload);
}

async function updateAgentGuardrail(agentId, ruleId, payload) {
  return request('PUT', `/admin/agents/${encodeURIComponent(agentId)}/guardrails/${encodeURIComponent(ruleId)}`, payload);
}

async function deleteAgentGuardrail(agentId, ruleId) {
  return request('DELETE', `/admin/agents/${encodeURIComponent(agentId)}/guardrails/${encodeURIComponent(ruleId)}`);
}

/** The rules and playbooks a company's agents really follow (ai.skills, not public.company_skills). */
async function listLearnedRules(companyId) {
  return request('GET', `/admin/learned-rules?company_id=${encodeURIComponent(companyId)}`);
}

async function setLearnedRuleEnabled(companyId, ruleId, enabled) {
  return request('PATCH', `/admin/learned-rules/${encodeURIComponent(ruleId)}`, { company_id: companyId, enabled });
}

async function listMemoryFacts(companyId, { q = '', scope = '', limit = 80 } = {}) {
  const qs = new URLSearchParams({ company_id: companyId, limit: String(limit) });
  if (q) qs.set('q', q);
  if (scope) qs.set('scope', scope);
  return request('GET', `/admin/memory/facts?${qs.toString()}`);
}

async function createMemoryFact(companyId, { content, scope = 'AGENT_NOTE', agentId = null, customerId = null, importance = 3 } = {}) {
  return request('POST', '/admin/memory/facts', {
    company_id: companyId,
    content,
    scope,
    agent_id: agentId || null,
    customer_id: customerId || null,
    importance,
  });
}

async function updateMemoryFact(companyId, factId, { content, oldText = null } = {}) {
  return request('PATCH', `/admin/memory/facts/${encodeURIComponent(factId)}`, {
    company_id: companyId,
    content,
    old_text: oldText || null,
  });
}

async function deleteMemoryFact(companyId, factId) {
  return request('DELETE', `/admin/memory/facts/${encodeURIComponent(factId)}?company_id=${encodeURIComponent(companyId)}`);
}

async function notifyOrderCreated(data) {
  return request('POST', '/admin/orders/created', data);
}

async function syncApp({ companyId, appSlug, action = 'install' }) {
  return request('POST', '/admin/apps/sync', {
    company_id: companyId,
    app_slug: appSlug || null,
    action,
  });
}

async function listPlatformEscalations(params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v));
    }
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return request('GET', `/admin/platform-escalations${suffix}`);
}

async function getPlatformEscalation(escalationId) {
  return request('GET', `/admin/platform-escalations/${encodeURIComponent(escalationId)}`);
}

async function triagePlatformEscalation(escalationId) {
  return request('POST', `/admin/platform-escalations/${encodeURIComponent(escalationId)}/triage`, {});
}

async function decidePlatformEscalation(escalationId, body = {}) {
  return request('PATCH', `/admin/platform-escalations/${encodeURIComponent(escalationId)}`, body);
}

async function streamPlatformEscalations({ signal } = {}) {
  const url = `${getBaseUrl()}/admin/platform-escalations/stream`;
  return fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${getToken()}`,
      'Accept': 'text/event-stream',
    },
    signal,
  });
}

module.exports = {
  request,
  sanitizeAgentChatAttachments,
  buildAgentChatRequestBody,
  listTools,
  listSkills,
  updateToolMeta,
  setToolBlock,
  listAgentTemplates,
  getTemplateCompanies,
  getAgentTemplate,
  createAgentTemplate,
  updateAgentTemplate,
  deleteAgentTemplate,
  resetAgentTemplate,
  moveTemplateTexts,
  seedAgentTemplates,
  bulkUpdateAgentTemplatesStatus,
  listDepartments,
  listAgents,
  chatWithAgent,
  streamChatWithAgent,
  stopAgentChat,
  evaluateSandboxResponse,
  planTeamGoal,
  reviewTeamWave,
  checkTeamPeerConflicts,
  synthesizeTeamResults,
  streamSynthesizeTeamResults,
  updateGlobalConfig,
  setProviderPriority,
  createKey,
  deleteKey,
  setKeyStatus,
  spawnAgent,
  getAgent,
  getAgentRuntimeTools,
  getAgentThreadStats,
  updateAgentStatus,
  getManagerContext,
  getTeamMap,
  archiveAgent,
  deleteAgentPermanently,
  getAgentFiles,
  saveAgentFiles,
  updateAgent,
  reconcileCompanyAgent,
  getAgentTemplateUpdate,
  validateAgentContract,
  getProductEmbeddingStatus,
  triggerProductEmbeddingSync,
  getKnowledgeEmbeddingStatus,
  triggerKnowledgeEmbeddingSync,
  embedKnowledgeItem,
  deleteKnowledgeEmbeddingItem,
  playgroundChat,
  getGuardrails,
  updateGuardrails,
  updateAutoReply,
  getChannelReply,
  updateChannelReply,
  getAgentPause,
  listWhatsappAIIgnoreList,
  getWhatsappAIIgnoreStats,
  addWhatsappAIIgnoreEntry,
  bulkAddWhatsappAIIgnoreEntries,
  updateWhatsappAIIgnoreEntry,
  deleteWhatsappAIIgnoreEntry,
  updateAgentPause,
  visualSearch,
  getGlobalFilterSettings,
  updateGlobalFilterSettings,
  listAgentGuardrails,
  checkAgentGuardrailConflict,
  createAgentGuardrail,
  updateAgentGuardrail,
  deleteAgentGuardrail,
  notifyOrderCreated,
  syncApp,
  reEvaluateConversation,
  listConversationReviews,
  coachConversation,
  learnFromConversation,
  listLearnedRules,
  setLearnedRuleEnabled,
  listMemoryFacts,
  createMemoryFact,
  updateMemoryFact,
  deleteMemoryFact,
  sendConversationCommand,
  runAgentConversationAudit,
  listAgentAuditFindings,
  updateAgentAuditFinding,
  listPlatformEscalations,
  getPlatformEscalation,
  triagePlatformEscalation,
  decidePlatformEscalation,
  streamPlatformEscalations,
};
