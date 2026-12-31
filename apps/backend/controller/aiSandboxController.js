const path = require('path');
const fs = require('fs');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const tenantContext = require('../services/tenantContext');
const aiServiceAdminClient = require('../services/aiServiceAdminClient');
const aiSandboxService = require('../services/aiSandboxService');
const agentChangeLogService = require('../services/agentChangeLogService');
const { getCategoryForRole } = require('../services/agentCategoryService');
const { mayManageAgents } = require('../middleware/agentManagersOnly');
const { calculateCost, getModelCost } = require('../config/modelCosts');
const MAX_SANDBOX_MESSAGE_CHARS = 12000;
const MAX_SANDBOX_RESPONSE_CHARS = 12000;
const MAX_SANDBOX_SESSION_ID_CHARS = 120;
const MAX_SANDBOX_TOOL_CALLS = 20;
const MAX_SANDBOX_AGENT_INSTRUCTION_CHARS = 5000;
const MAX_SANDBOX_ATTACHMENTS = 5;
const MAX_SANDBOX_ATTACHMENT_DATA_CHARS = 12 * 1024 * 1024;

const sandboxRunStates = new Map();

function createHttpError(code, statusCode = 400) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function sendCodeError(res, statusCode, code) {
  return res.status(statusCode).json({ success: false, error: code, code });
}

function getAiRuntimeErrorStatus(code) {
  return code === 'llm_rate_limited' ? 429 : 502;
}

function validateRequiredText(value, code, maxChars) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createHttpError(code, 400);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxChars) {
    throw createHttpError(`${code}_TOO_LONG`, 413);
  }
  return trimmed;
}

function validateOptionalSessionId(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > MAX_SANDBOX_SESSION_ID_CHARS) {
    throw createHttpError('INVALID_SESSION_ID', 400);
  }
  return value;
}

function normalizeSandboxAttachments(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw createHttpError('INVALID_ATTACHMENTS', 400);
  }
  if (value.length > MAX_SANDBOX_ATTACHMENTS) {
    throw createHttpError('ATTACHMENTS_TOO_LONG', 413);
  }

  return value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw createHttpError('INVALID_ATTACHMENT', 400);
    }
    const type = String(item.type || item.kind || '').trim().toLowerCase() || 'image';
    const mimeType = String(item.mimeType || item.mime_type || item.contentType || item.content_type || '').trim();
    const url = String(item.url || item.imageUrl || item.image_url || item.fileUrl || item.file_url || '').trim();
    const dataUrl = String(item.dataUrl || item.data_url || '').trim();
    const base64Data = String(item.base64Data || item.base64_data || item.imageBytes || item.image_bytes || '').trim();
    if (dataUrl.length > MAX_SANDBOX_ATTACHMENT_DATA_CHARS || base64Data.length > MAX_SANDBOX_ATTACHMENT_DATA_CHARS) {
      throw createHttpError('ATTACHMENT_TOO_LARGE', 413);
    }
    if (!url && !dataUrl && !base64Data) {
      throw createHttpError('ATTACHMENT_SOURCE_REQUIRED', 400);
    }
    return {
      type,
      mime_type: mimeType || undefined,
      url: url || undefined,
      data_url: dataUrl || undefined,
      base64_data: base64Data || undefined,
      name: typeof item.name === 'string' ? item.name.slice(0, 255) : undefined,
      detail: ['low', 'high', 'auto', 'original'].includes(String(item.detail || '').toLowerCase())
        ? String(item.detail).toLowerCase()
        : undefined,
      metadata: item.metadata && typeof item.metadata === 'object' && !Array.isArray(item.metadata)
        ? item.metadata
        : undefined,
    };
  });
}

/**
 * Shape normalized attachments for the agent-chat history ledger
 * (public.agent_studio_messages.images) and the web client.
 * Only images keep their payload; other files only need their name/type again.
 */
function sessionChatAttachments(attachments) {
  if (!Array.isArray(attachments)) return undefined;
  const stored = [];
  for (const [index, att] of attachments.entries()) {
    if (!att || typeof att !== 'object') continue;
    const type = String(att.type || 'image');
    const mimeType = String(att.mime_type || 'application/octet-stream');
    let dataUrl = '';
    if (type === 'image') {
      dataUrl = String(att.data_url || att.url || '').trim();
      if (!dataUrl && att.base64_data) dataUrl = `data:${mimeType};base64,${att.base64_data}`;
    }
    stored.push({
      id: `att_${index + 1}`,
      type,
      mimeType,
      name: String(att.name || (type === 'image' ? 'صورة' : 'ملف')),
      dataUrl,
    });
  }
  return stored.length ? stored : undefined;
}

async function resolveSandboxMessageAndAudio({ message, attachments, audio, audioMimeType, companyId, defaultAttachmentPrompt }) {
  const trimmedMessage = typeof message === 'string' ? message.trim() : '';
  if (trimmedMessage.length > MAX_SANDBOX_MESSAGE_CHARS) {
    throw createHttpError('MESSAGE_REQUIRED_TOO_LONG', 413);
  }
  const safeAttachments = normalizeSandboxAttachments(attachments);

  let audioResolution = {
    hasAudio: false,
    transcript: '',
    provider: null,
    model: null,
    nonAudioAttachments: safeAttachments,
  };

  if (audio || safeAttachments.length > 0) {
    const { resolveTranscriptFromAudioInput } = require('../services/voice/voiceSttService');
    try {
      audioResolution = await resolveTranscriptFromAudioInput({
        audio,
        audioMimeType,
        attachments: safeAttachments,
        companyId,
      });
    } catch (sttErr) {
      const err = createHttpError('VOICE_TRANSCRIPTION_FAILED', 422);
      err.details = sttErr.message;
      throw err;
    }
  }

  if (audioResolution.hasAudio && !audioResolution.transcript) {
    throw createHttpError('EMPTY_VOICE_TRANSCRIPT', 422);
  }

  const remainingAttachments = audioResolution.nonAudioAttachments || [];
  if (!trimmedMessage && !audioResolution.hasAudio && (!defaultAttachmentPrompt || remainingAttachments.length === 0)) {
    throw createHttpError('MESSAGE_REQUIRED', 400);
  }

  const effectiveMessage = audioResolution.hasAudio
    ? (trimmedMessage ? `${trimmedMessage}\n[رسالة صوتية]: ${audioResolution.transcript}` : audioResolution.transcript)
    : (trimmedMessage || defaultAttachmentPrompt || '');

  return {
    effectiveMessage,
    attachments: remainingAttachments,
    hasAudio: audioResolution.hasAudio,
    transcript: audioResolution.transcript,
    sttProvider: audioResolution.provider,
    sttModel: audioResolution.model,
  };
}

/** A recorded question back as text, for the user to read before sending it. */
async function transcribeDictation(req, res) {
  const audio = String(req.body?.audio ?? '');
  const header = audio.length <= MAX_SANDBOX_ATTACHMENT_DATA_CHARS && /^data:(audio\/[\w.+-]+)[^,]*;base64,/i.exec(audio);
  // Decoded here: given text, the transcriber would also fetch it as a URL or read it as a server file.
  const recording = header ? Buffer.from(audio.slice(header[0].length), 'base64') : null;
  if (!recording?.length) {
    return sendCodeError(res, 400, 'INVALID_AUDIO');
  }
  try {
    const { transcribeAudio } = require('../services/voice/voiceSttService');
    const rawVocab = typeof req.body?.vocabularyPrompt === 'string' ? req.body.vocabularyPrompt.trim().slice(0, 400) : '';
    const { text } = await transcribeAudio({
      audioSource: recording,
      mimeType: header[1],
      companyId: req.user?.companyId,
      vocabularyPrompt: rawVocab || undefined,
    });
    return res.json({ success: true, text: String(text || '').trim() });
  } catch (error) {
    console.error('[AI Sandbox] dictation failed:', error.message);
    return res.status(422).json({ success: false, code: 'VOICE_TRANSCRIPTION_FAILED', message: 'تعذر تحويل التسجيل إلى نص' });
  }
}

function parseJsonArray(value, fallback = []) {
  if (Array.isArray(value)) return value;
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function parseJsonObject(value, fallback = {}) {
  if (!value) return fallback;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function parseSandboxMessageMetadata(value) {
  const metadata = parseJsonObject(value, null);
  return metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : null;
}

function normalizeStringList(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map(item => String(item || '').trim()).filter(Boolean);
  }
  if (typeof value !== 'string' && typeof value[Symbol.iterator] === 'function') {
    return Array.from(value).map(item => String(item || '').trim()).filter(Boolean);
  }
  if (typeof value === 'object') {
    return Object.keys(value).map(item => String(item || '').trim()).filter(Boolean);
  }
  return [];
}

function compactPromptText(value, maxChars = MAX_SANDBOX_AGENT_INSTRUCTION_CHARS) {
  if (typeof value !== 'string') return '';
  const compacted = value
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return compacted.length > maxChars ? compacted.slice(0, maxChars).trim() : compacted;
}

async function getAgentConfig(companyId, agentId) {
  try {
    return await aiServiceAdminClient.getAgent(companyId, agentId);
  } catch {
    return null;
  }
}

function createSandboxAgentMeta(templateSlug, companyId, config) {
  return {
    id: config.id || `${templateSlug}_${companyId}`,
    name: config.name || templateSlug,
    role: config.role || 'CUSTOMER_SALES',
    companyId,
    templateSlug,
    allowedTools: config.allowedTools || config.allowed_tools || [],
    allowedSkills: config.allowedSkills || config.allowed_skills || [],
    model: config.model || 'default',
    persona: config.persona || { soulInstructions: '' },
  };
}

function buildAiServiceAgentConfig(agent) {
  return {
    id: agent.id,
    name: agent.name,
    role: agent.role,
    templateSlug: agent.templateSlug || agent.template_slug,
    version: agent.version || '1.0.0',
    model: agent.model,
    status: agent.status,
    parentId: agent.parentId,
    allowedTools: typeof agent.getTools === 'function'
      ? agent.getTools()
      : normalizeStringList(agent.allowedTools || agent.allowed_tools),
    allowedSkills: typeof agent.getSkills === 'function'
      ? agent.getSkills()
      : normalizeStringList(agent.allowedSkills || agent.allowed_skills),
    persona: agent.persona || {},
    policies: agent.policies || {},
  };
}

async function runSelectedAgentInPython({
  companyId,
  userId,
  agentBundle,
  agentId,
  messageText,
  threadId,
  conversationId,
  memoryContext,
  attachments = [],
  modelSelection,
  channel = 'FACEBOOK',
}) {
  // Route all sandbox AI to the Python ai-service (always, for all companies)
  const agentConfig = buildAiServiceAgentConfig(agentBundle.sandboxAgent);
  if (modelSelection?.model) {
    agentConfig.model = modelSelection.model;
    agentConfig.provider = modelSelection.provider || agentConfig.provider;
    agentConfig.keyId = modelSelection.key?.id || agentConfig.keyId;
  }
  const result = await aiServiceAdminClient.chatWithAgent({
    companyId,
    agentId,
    message: messageText,
    threadId,
    conversationId,
    customerId: userId || null,
    channel,
    agentConfig,
    memoryContext,
    attachments,
  });

  if (!result) {
    const error = createHttpError('AI_SERVICE_AGENT_CHAT_FAILED', 502);
    error.reason = 'ai-service unreachable';
    throw error;
  }

  const data = result.ok === true && result.data ? result.data : result;
  if (data.ok === false || data.success === false) {
    const error = createHttpError('AI_SERVICE_AGENT_CHAT_FAILED', data.status || 502);
    error.reason = data.error
      || data.reason
      || JSON.stringify(data).slice(0, 500)
      || 'ai-service returned an error';
    throw error;
  }

  const tools = Array.isArray(data.tool_calls) ? data.tool_calls : [];
  return {
    agentId: data.agent_id || agentId,
    role: data.agent_role || agentBundle.sandboxAgent.role,
    status: data.status === 'awaiting_approval'
      ? 'PAUSED'
      : (data.status === 'ok' ? 'SUCCESS' : 'ERROR'),
      error: data.error || null,
      errorCode: data.error_code || null,
      result: {
        reply: data.reply || '',
        summary: data.reply || '',
        responseAttachments: Array.isArray(data.response_attachments) ? data.response_attachments : [],
        error: data.error || null,
      errorCode: data.error_code || null,
      toolsUsed: tools.length > 0,
      toolRounds: tools.length > 0 ? 1 : 0,
      tools,
      repaired: false,
      presentedFromToolResults: false,
      goalRun: null,
      status: data.status,
      thread_id: data.thread_id || threadId,
      draft_id: data.draft_id || null,
      runtime: data.runtime || 'python-agent',
      pipelineTrace: data.pipeline_trace && typeof data.pipeline_trace === 'object'
        ? data.pipeline_trace
        : null,
      telemetry: data.telemetry && typeof data.telemetry === 'object'
        ? data.telemetry
        : null,
      compiledSystemPrompt: data.compiled_system_prompt || null,
    },
    modelSelection: data.model_selection || null,
    usageMetadata: data.usage_metadata || data.usage || null,
    task: {
      currentMessage: messageText,
      sessionId: threadId,
      conversationId,
      channel,
    },
  };
}

function generateSandboxSessionId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildSandboxConversationId(companyId, userId, sessionId) {
  return `sandbox-chat:${companyId}:${userId || 'unknown'}:${sessionId}`;
}

function normalizeSandboxReply(text) {
  if (!text || typeof text !== 'string') return text || '';
  try {
    let cleaned = text;

    // Strip XML-like reasoning blocks: <thought>, <thinking>, <reason>, <analysis>, <reasoning>.
    cleaned = cleaned.replace(/<(thought|thinking|reason|analysis|reasoning)[^>]*>[\s\S]*?<\/\1>/gi, '');
    cleaned = cleaned.replace(/<\/?(?:thought|thinking|reason|analysis|reasoning)[^>]*>/gi, '');

    // Split into lines and filter reasoning/draft lines that should never reach users.
    const lines = cleaned.split('\n');
    const bulletRe = /^\s*[*\-]\s*\*?\s*/;
    const draftRe = /Draft\s+\d+/i;
    const reasoningKeywordRe = /^\s*[*\-]\s*\*?\s*(?:Option|Goal|Context|Constraint|User\s*Question|Agent\s*(?:Identity|Persona)|Persona|Knowledge\s*Base|Knowledge|Refined|Analysis|Reasoning|Input|Meaning|Language|Plan|Step|Note|Consideration|Evaluation|Draft|Final(?:\s*Answer)?|Response|Output)[\s\d]*:/i;
    const checklistRe = /\?\s*(?:Yes|No|Maybe|Y|N|true|false|✓|✗)\b/i;
    const bracketReasoningRe = /^\s*\[[^\]]+\]\s*(?:Yes|No|Maybe|Y|N|true|false|✓|✗)?\s*$/i;
    const monologueRe = /^\s*[*\-]\s*\*?\s*(?:The\s+user|I\s+(?:need|should|will|must|think|can|have)|Usually,|The\s+goal|The\s+persona|Agent\s+(?:Identity|Persona)|Knowledge\s*Base|Final(?:\s+answer)?|Response|Output)\b/i;

    const kept = [];
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      const isBullet = bulletRe.test(trimmed);
      if (isBullet && (draftRe.test(trimmed) || reasoningKeywordRe.test(trimmed) || checklistRe.test(trimmed) || monologueRe.test(trimmed))) continue;
      if (bracketReasoningRe.test(trimmed)) continue;
      kept.push(rawLine);
    }

    cleaned = kept.join('\n').trim();

    // Collapse more than two consecutive blank lines left by stripping reasoning.
    cleaned = cleaned.replace(/\n\s*\n\s*\n+/g, '\n\n');

    return cleaned || text;
  } catch (err) {
    console.error('[normalizeSandboxReply] error', err.message);
    return text;
  }
}

function extractSandboxReply(taskResult) {
  if (!taskResult) return '';
  if (typeof taskResult === 'string') return normalizeSandboxReply(taskResult);
  return normalizeSandboxReply(
    taskResult?.result?.reply ||
    taskResult?.result?.summary ||
    taskResult?.result?.response ||
    ''
  );
}

function extractResponseAttachments(taskResult) {
  const candidates = [
    taskResult?.responseAttachments,
    taskResult?.response_attachments,
    taskResult?.result?.responseAttachments,
    taskResult?.result?.response_attachments,
    taskResult?.raw?.response_attachments,
    taskResult?.result?.raw?.response_attachments,
  ];
  const found = candidates.find(Array.isArray);
  if (!Array.isArray(found)) return [];
  return found
    .filter(item => item && typeof item === 'object' && typeof item.url === 'string' && item.url.trim())
    .slice(0, MAX_SANDBOX_ATTACHMENTS)
    .map(item => ({
      type: String(item.type || 'image'),
      url: item.url.trim(),
      source: typeof item.source === 'string' ? item.source : undefined,
      tool: typeof item.tool === 'string' ? item.tool : undefined,
    }));
}

function extractSandboxModelSelection(taskResult, agentInfo = {}) {
  const selection = taskResult?.modelSelection || taskResult?.result?.modelSelection || agentInfo?.lastModelSelection || null;
  if (!selection || typeof selection !== 'object') {
    return agentInfo?.selectedModel || agentInfo?.selectedProvider
      ? {
        provider: agentInfo.selectedProvider || null,
        model: agentInfo.selectedModel || agentInfo.model || null,
      }
      : null;
  }

  return {
    provider: selection.provider || null,
    model: selection.model || null,
    keyId: selection.keyId || null,
    keyName: selection.keyName || null,
    selectedPool: selection.selectedPool || null,
    activeProvider: selection.activeProvider || null,
    manualOverride: selection.manualOverride || false,
    error: selection.error || null,
    message: selection.message || null,
    retryAfter: selection.retryAfter || null,
  };
}

function toNonNegativeInteger(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? Math.round(numeric) : 0;
}

function normalizeSandboxUsage(taskResult) {
  const usageCandidates = [
    taskResult?.usageMetadata,
    taskResult?.usage,
    taskResult?.raw?.usageMetadata,
    taskResult?.raw?.usage,
    taskResult?.result?.usageMetadata,
    taskResult?.result?.usage,
    taskResult?.result?.raw?.usageMetadata,
    taskResult?.result?.raw?.usage,
  ];
  const usage = usageCandidates.find(candidate => candidate && typeof candidate === 'object') || {};
  const input = toNonNegativeInteger(
    usage.promptTokenCount
    ?? usage.prompt_tokens
    ?? usage.inputTokens
    ?? usage.input_tokens
    ?? usage.input
  );
  const output = toNonNegativeInteger(
    usage.candidatesTokenCount
    ?? usage.completion_tokens
    ?? usage.outputTokens
    ?? usage.output_tokens
    ?? usage.output
  );
  const explicitTotal = toNonNegativeInteger(
    usage.totalTokenCount
    ?? usage.total_tokens
    ?? usage.totalTokens
    ?? usage.total
  );
  return {
    input,
    output,
    total: explicitTotal || input + output,
  };
}

function mapSandboxToolsToToolCalls(tools = []) {
  if (!Array.isArray(tools)) return [];
  return tools.slice(0, MAX_SANDBOX_TOOL_CALLS).map((tool, index) => {
    const input = tool?.params && typeof tool.params === 'object'
      ? tool.params
      : (tool?.action_args && typeof tool.action_args === 'object' ? tool.action_args : {});
    const output = tool?.result && typeof tool.result === 'object'
      ? tool.result
      : (tool?.output && typeof tool.output === 'object' ? tool.output : {});
    const outputStatus = typeof output?.status === 'string' ? output.status.trim() : '';
    const structuredToolStatuses = new Set([
      'awaiting_approval',
      'success',
      'error',
      'failed',
      'pending',
      'completed',
      'blocked',
    ]);
    const status = typeof tool?.status === 'string' && tool.status.trim()
      ? tool.status.trim()
      : (structuredToolStatuses.has(outputStatus.toLowerCase())
        ? outputStatus
        : (tool?.success ? 'success' : 'error'));
    return {
      id: `${tool?.tool || tool?.name || 'tool'}-${index + 1}`,
      name: tool?.tool || tool?.name || 'unknown',
      input,
      output,
      status,
      latencyMs: tool?.latencyMs || undefined,
      timestamp: new Date().toISOString(),
      error: tool?.error || undefined,
    };
  });
}

function parseStoredJson(value, fallback = null) {
  if (!value) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function getToolOutputProduct(toolCall) {
  if (!toolCall || typeof toolCall !== 'object') return null;
  const output = getToolOutputPayload(toolCall);
  if (!output) return null;
  if (output.product && typeof output.product === 'object') return output.product;
  for (const key of ['products', 'items', 'matches', 'results']) {
    if (Array.isArray(output[key]) && output[key][0] && typeof output[key][0] === 'object') {
      return output[key][0];
    }
  }
  return output;
}

function normalizeSandboxToolName(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const compact = raw.replace(/^agenttool__/, '').replace(/\./g, '_');
  const map = {
    product_search: 'product.search',
    inventory_check: 'inventory.check',
    shipping_rates: 'shipping.rates',
    order_create_draft: 'order.create_draft',
    order_create_confirmed: 'order.create_confirmed',
  };
  return map[compact] || raw;
}

function getToolInputPayload(toolCall) {
  if (!toolCall || typeof toolCall !== 'object') return {};
  for (const key of ['input', 'params', 'arguments', 'action_args', 'actionArgs']) {
    const value = toolCall[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value;
    }
  }
  return {};
}

function getToolOutputPayload(toolCall) {
  if (!toolCall || typeof toolCall !== 'object') return null;
  for (const key of ['output', 'result']) {
    const value = toolCall[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (value.output && typeof value.output === 'object' && !Array.isArray(value.output)) {
        return value.output;
      }
      if (value.result && typeof value.result === 'object' && !Array.isArray(value.result)) {
        return value.result;
      }
      return value;
    }
  }
  return null;
}

function mergeIfObject(...values) {
  return values.reduce((acc, value) => (
    value && typeof value === 'object' && !Array.isArray(value)
      ? { ...acc, ...value }
      : acc
  ), {});
}

function extractPipelineTraceToolCalls(metadata) {
  const trace = metadata?.pipelineTrace && typeof metadata.pipelineTrace === 'object'
    ? metadata.pipelineTrace
    : null;
  const executions = Array.isArray(trace?.toolExecutions) ? trace.toolExecutions : [];
  return executions.map(execution => ({
    name: execution.name || execution.tool,
    input: execution.params || {},
    output: execution.output || {},
    status: execution.status,
    success: execution.success,
  }));
}

function applySandboxToolMemory(toolMemory, toolCall) {
  const toolName = normalizeSandboxToolName(toolCall?.name || toolCall?.tool);
  const input = getToolInputPayload(toolCall);
  const output = getToolOutputPayload(toolCall) || {};
  const product = getToolOutputProduct(toolCall);

  if (toolName === 'product.search') {
    toolMemory.lastProductResult = product || output;
    if (product) toolMemory.selectedProduct = product;
  } else if (toolName === 'inventory.check') {
    toolMemory.lastInventoryParams = input;
    toolMemory.lastInventoryResult = output;
    if (product) toolMemory.selectedProduct = product;
  } else if (toolName === 'shipping.rates') {
    toolMemory.lastShippingResult = mergeIfObject(input, output);
  } else if (toolName === 'order.create_draft' || toolName === 'order.create_confirmed') {
    toolMemory.lastOrderCandidate = mergeIfObject(input, output);
  }
}

function mergeSandboxToolMemory(baseContext, toolMemory) {
  const context = baseContext && typeof baseContext === 'object' ? baseContext : {};
  const memory = toolMemory && typeof toolMemory === 'object' ? toolMemory : {};
  return { ...context, ...memory };
}

function hydrateSandboxWorkingMemory(companyId, conversationId, sessionMessages = []) {
  const toolMemory = {};
  for (const message of sessionMessages) {
    if (!message || message.role !== 'assistant') continue;
    const toolCalls = parseStoredJson(message.toolCalls, []);
    const metadata = parseSandboxMessageMetadata(message.metadata);
    const combinedToolCalls = [
      ...(Array.isArray(toolCalls) ? toolCalls : []),
      ...extractPipelineTraceToolCalls(metadata),
    ];
    for (const toolCall of combinedToolCalls) {
      applySandboxToolMemory(toolMemory, toolCall);
    }
  }
  return toolMemory;
}

async function createSandboxRuntimeAgent(companyId, agentId, modelSelection) {
  const agentConfig = await getAgentConfig(companyId, agentId);
  let runtimeAgent = agentConfig;
  // 2026: ai-service API (AgentRead) is the single source of truth; no more Prisma fallback
  if (!runtimeAgent) {
    return null;
  }

  const modelPolicy = {
    ...(runtimeAgent.policies?.modelPolicy || {}),
    default: modelSelection.model,
    model: modelSelection.model,
    provider: modelSelection.provider,
    keyId: modelSelection.key.id,
  };

  const templateSlug = runtimeAgent.templateSlug || runtimeAgent.role.toLowerCase().replace(/_/g, '-');

  const sandboxConfig = {
    id: runtimeAgent.id,
    name: runtimeAgent.name,
    role: runtimeAgent.role,
    model: modelSelection.model,
    allowedTools: normalizeStringList(runtimeAgent.allowedTools || runtimeAgent.allowed_tools),
    allowedSkills: normalizeStringList(runtimeAgent.allowedSkills || runtimeAgent.allowed_skills),
    persona: {
      ...(runtimeAgent.persona || {}),
      modelPolicy,
    },
    policies: {
      ...(runtimeAgent.policies || {}),
      modelPolicy,
    },
  };

  const sandboxAgent = createSandboxAgentMeta(
    runtimeAgent.role === 'CEO' ? 'ceo' : templateSlug,
    companyId,
    sandboxConfig
  );

  if (sandboxAgent.allowedTools && runtimeAgent.allowedTools) {
    runtimeAgent.allowedTools = sandboxAgent.allowedTools;
  }

  return { runtimeAgent, sandboxAgent };
}

async function runSandboxChatTurn({
  companyId,
  userId,
  sessionId,
  messageText,
  agentId,
  modelSelection,
  attachments = [],
}) {
  const existingSession = sessionId
    ? await aiSandboxService.getSession(sessionId, companyId)
    : null;

  if (sessionId && !existingSession) {
    throw createHttpError('SESSION_NOT_FOUND', 404);
  }

  const reusableSession = existingSession?.agentId === agentId ? existingSession : null;
  const resolvedSessionId = reusableSession ? sessionId : generateSandboxSessionId();
  const conversationId = buildSandboxConversationId(companyId, userId, resolvedSessionId);
  const toolMemory = hydrateSandboxWorkingMemory(companyId, conversationId, reusableSession?.messages || []);
  const conversationHistory = (reusableSession?.messages || [])
    .filter(m => m.role === 'user' || m.role === 'assistant')
    .map(m => ({ role: m.role, content: m.content }));
  const promptCtx = mergeSandboxToolMemory({ messageText, sessionId: resolvedSessionId, recentMessages: conversationHistory }, toolMemory);
  const agentBundle = await createSandboxRuntimeAgent(companyId, agentId, modelSelection);
  if (!agentBundle) {
    throw createHttpError('AGENT_NOT_FOUND', 400);
  }

  const turnStartTime = Date.now();
  const taskResult = await runSelectedAgentInPython({
    companyId,
    userId,
    agentBundle,
    agentId,
    messageText,
    threadId: resolvedSessionId,
    conversationId,
    memoryContext: promptCtx,
    attachments,
    modelSelection,
    channel: 'FACEBOOK',
  });

  const reply = extractSandboxReply(taskResult);
  if (!reply) {
    const errorCode = taskResult?.errorCode || taskResult?.result?.errorCode || 'AI_SANDBOX_EMPTY_REPLY';
    const error = createHttpError(
      errorCode,
      getAiRuntimeErrorStatus(errorCode)
    );
    error.reason = taskResult?.error || taskResult?.result?.error || '';
    error.taskResult = taskResult;
    throw error;
  }

  const toolCalls = mapSandboxToolsToToolCalls(taskResult?.result?.tools || []);
  const responseAttachments = extractResponseAttachments(taskResult);
  const agentInfo = agentBundle.sandboxAgent;
  const modelSelectionFromTask = extractSandboxModelSelection(taskResult, agentInfo);
  const pipelineTrace = taskResult?.result?.pipelineTrace || null;
  const compiledSystemPrompt = taskResult?.result?.compiledSystemPrompt || null;

  if (!reusableSession) {
    await aiSandboxService.createSession({
      id: resolvedSessionId,
      companyId,
      userId: userId || 'unknown',
      title: `Test ${Date.now()}`,
      agentId,
      agentName: agentBundle.runtimeAgent?.name || null,
      agentRole: agentBundle.runtimeAgent?.role || null,
      model: modelSelection.model,
      provider: modelSelection.provider,
      keyId: modelSelection.key.id || null,
    });
  }

  const sessionTokens = normalizeSandboxUsage(taskResult);
  const sessionCost = calculateCost(modelSelection.model, sessionTokens.input, sessionTokens.output);
  const latencyMs = Date.now() - turnStartTime;
  const runtime = taskResult?.result?.runtime || 'unknown';

  await aiSandboxService.addMessage(resolvedSessionId, companyId, {
    role: 'user',
    content: messageText,
    model: modelSelection.model,
    provider: modelSelection.provider,
    keyId: modelSelection.key.id,
    keyName: modelSelection.key.name,
    latencyMs: 0,
    cost: 0,
    metadata: attachments.length ? { attachments } : null,
  });

  await aiSandboxService.addMessage(resolvedSessionId, companyId, {
    role: 'assistant',
    content: reply,
    model: modelSelection.model,
    provider: modelSelection.provider,
    keyId: modelSelection.key.id,
    keyName: modelSelection.key.name,
    tokensInput: sessionTokens.input,
    tokensOutput: sessionTokens.output,
    latencyMs,
    cost: sessionCost,
    toolCalls,
    toolCallCount: toolCalls.length,
    metadata: {
      ...(pipelineTrace ? { pipelineTrace } : {}),
      ...(runtime ? { runtime } : {}),
      ...(responseAttachments.length ? { responseAttachments } : {}),
    },
  });

  return {
    reply,
    responseAttachments,
    toolCalls,
    tokens: sessionTokens,
    latencyMs,
    model: modelSelection.model,
    provider: modelSelection.provider,
    keyId: modelSelection.key.id,
    keyName: modelSelection.key.name,
    keyScope: 'central',
    cost: sessionCost,
    agentId,
    sessionId: resolvedSessionId,
    conversationId,
    modelSelection: modelSelectionFromTask,
    taskResult,
    agentInfo,
    usedFallbackKey: modelSelection.usedFallbackKey ?? false,
    runtime,
    pipelineTrace,
    compiledSystemPrompt,
  };
}

async function getPreferredAiKeyIdForProvider(provider) {
  const providerName = String(provider || '').trim().toUpperCase();
  if (!providerName) return null;

  const getPreferredFromConfig = (config) => {
    const settings = parseJsonObject(config?.settings);
    const preferredAiKeyIds = parseJsonObject(settings.preferredAiKeyIds);
    const keyId = preferredAiKeyIds[providerName];
    return typeof keyId === 'string' && keyId.trim() ? keyId.trim() : null;
  };

  try {
    const prisma = getSharedPrismaClient();
    if (prisma.globalAiConfig?.findMany) {
      const configs = await prisma.globalAiConfig.findMany({
        select: { settings: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
      });
      for (const config of Array.isArray(configs) ? configs : []) {
        const keyId = getPreferredFromConfig(config);
        if (keyId) return keyId;
      }
    }

    if (!prisma.globalAiConfig?.findFirst) return null;
    return getPreferredFromConfig(await prisma.globalAiConfig.findFirst({
      select: { settings: true },
      orderBy: { updatedAt: 'desc' },
    }));
  } catch {
    return null;
  }
}

async function loadAgentOrgMetadata(companyId) {
  try {
    const prisma = getSharedPrismaClient();
    // 2026: Department/org metadata from ai-service AgentRead (no more company_agents reads)
    const agents = await aiServiceAdminClient.listAgents(companyId);
    return new Map((agents || []).map(a => [a.id, {
      id: a.id,
      departmentId: a.departmentId || a.department_id || null,
      departmentKey: a.departmentKey || a.department_key || null,
      departmentName: a.departmentName || a.department_name || null,
      departmentIcon: a.departmentIcon || a.department_icon || null,
      managerType: a.managerType || a.manager_type || null,
    }]));
  } catch (_) {
    return new Map();
  }
}

async function listTenantAIKeys(companyId, includeSecret = false, options = {}) {
  return tenantContext.bypass(async () => {
    const prisma = getSharedPrismaClient();
    const includeInactive = Boolean(options.includeInactive);
    const select = {
      id: true,
      name: true,
      provider: true,
      keyType: true,
      companyId: true,
      isActive: true,
      priority: true,
    };
    if (includeSecret) {
      select.apiKey = true;
      select.baseUrl = true;
    }
    const keys = await prisma.aiKey.findMany({
      where: {
        keyType: 'CENTRAL',
        ...(includeInactive ? {} : { isActive: true }),
      },
      select,
      orderBy: { priority: 'asc' },
    });
    return (keys || []).filter(key => key.keyType === 'CENTRAL' && (includeInactive || key.isActive === true));
  });
}

function getAgentModelHints(agentConfig) {
  const config = parseJsonObject(agentConfig?.config, {});
  let provider = String(
    config.provider || config.providerType || agentConfig?.provider || ''
  ).trim().toUpperCase();
  if (provider === 'GEMINI') provider = 'GOOGLE';
  const keyId = String(
    config.keyId || config.key_id || agentConfig?.keyId || agentConfig?.key_id || ''
  ).trim();
  const configuredModel = String(agentConfig?.model || config.model || '').trim();
  return { model: configuredModel, provider, keyId };
}

async function resolveRequestedSandboxModelSelection(companyId, { provider, model, keyId }) {
  return tenantContext.bypass(async () => {
    let requestedProvider = String(provider || '').trim().toUpperCase();
    if (requestedProvider === 'GEMINI') {
      requestedProvider = 'GOOGLE';
    }
    const requestedModel = String(model || '').trim();
    const requestedKeyId = typeof keyId === 'string' ? keyId.trim() : '';

    if (!requestedProvider || !requestedModel) {
      throw createHttpError('MODEL_NOT_ALLOWED', 400);
    }

    const aiKeys = await listTenantAIKeys(companyId, true);
    const providerKeys = aiKeys.filter(key => key.provider === requestedProvider);
    if (providerKeys.length === 0) {
      throw createHttpError('MODEL_NOT_ALLOWED', 400);
    }

    const modelConfigs = await getSharedPrismaClient().aiModelConfig.findMany({
      where: {
        isEnabled: true,
        keyId: { in: providerKeys.map(key => key.id) },
        modelName: requestedModel,
      },
      orderBy: { priority: 'asc' },
    });

    if (requestedKeyId) {
      const selectedKey = providerKeys.find(key => key.id === requestedKeyId);
      const selectedConfig = selectedKey
        ? modelConfigs.find(config => config.keyId === requestedKeyId && config.modelName === requestedModel)
        : null;
      if (!selectedKey || !selectedConfig) {
        throw createHttpError('MODEL_NOT_ALLOWED', 400);
      }
      return {
        provider: requestedProvider,
        model: requestedModel,
        key: selectedKey,
      };
    }

    const preferredKeyId = await getPreferredAiKeyIdForProvider(requestedProvider);
    const preferredConfig = modelConfigs.find(config => (
      preferredKeyId && config.keyId === preferredKeyId && config.modelName === requestedModel
    ));
    const selectedConfig = preferredConfig || modelConfigs.find(config => config.modelName === requestedModel);
    const selectedKey = selectedConfig
      ? providerKeys.find(key => key.id === selectedConfig.keyId)
      : null;

    if (!selectedKey) {
      throw createHttpError('MODEL_NOT_ALLOWED', 400);
    }

    const usedFallbackKey = !preferredConfig && !!preferredKeyId;

    return {
      provider: requestedProvider,
      model: requestedModel,
      key: selectedKey,
      usedFallbackKey,
    };
  });
}

async function resolveSandboxModelSelection(companyId, { provider, model, keyId, agentId }) {
  return tenantContext.bypass(async () => {
    const requestedProvider = String(provider || '').trim().toUpperCase();
    const requestedModel = String(model || '').trim();
    const requestedKeyId = typeof keyId === 'string' ? keyId.trim() : '';
    const agentConfig = agentId ? await getAgentConfig(companyId, agentId) : null;
    const agentModel = getAgentModelHints(agentConfig);

    if (agentModel.model && !requestedProvider && !requestedModel) {
        let resolveProvider = agentModel.provider || '';
        if (!resolveProvider) {
          const modelCfgs = await getSharedPrismaClient().aiModelConfig.findMany({
            where: { isEnabled: true, modelName: agentModel.model },
            select: { keyId: true },
          });
          if (modelCfgs.length > 0) {
            const keys = await getSharedPrismaClient().aiKey.findMany({
              where: { id: { in: modelCfgs.map(c => c.keyId) }, isActive: true },
              select: { provider: true },
            });
            resolveProvider = keys[0]?.provider || '';
          }
        }
        const selection = await resolveRequestedSandboxModelSelection(companyId, {
          provider: resolveProvider,
          model: agentModel.model,
          keyId: agentModel.keyId || '',
        });
        return {
          ...selection,
          source: 'agent',
          requestedModel: null,
          requestedProvider: null,
        };
    }

    return resolveRequestedSandboxModelSelection(companyId, { provider, model, keyId });
  });
}

async function resolveEffectiveCompanyId(req, agentId = null, sessionId = null) {
  // A SUPER_ADMIN following an ?agent=<id> link shared from a merchant opens the
  // company that owns that agent, not the platform bound company.
  if (String(req.user?.role || '').toUpperCase() === 'SUPER_ADMIN' && agentId) {
    try {
      const prisma = getSharedPrismaClient();
      const rows = await prisma.$queryRawUnsafe(`SELECT company_id FROM ai.agents WHERE id = $1 LIMIT 1`, agentId);
      if (rows && rows[0]?.company_id) {
        return rows[0].company_id;
      }
    } catch (err) {
      console.warn('[AI-SANDBOX] Failed to resolve company from agentId for SUPER_ADMIN:', err.message);
    }
  }

  let companyId = req.user?.companyId || req.companyId || req.headers?.['x-company-id'] || req.headers?.['X-Company-Id'] || req.query?.companyId || req.body?.companyId;

  if (!companyId && agentId) {
    try {
      const prisma = getSharedPrismaClient();
      const rows = await prisma.$queryRawUnsafe(`SELECT company_id FROM ai.agents WHERE id = $1 LIMIT 1`, agentId);
      if (rows && rows[0]?.company_id) {
        companyId = rows[0].company_id;
      }
    } catch (err) {
      console.warn('[AI-SANDBOX] Failed to resolve company from agentId:', err.message);
    }
  }

  if (!companyId && sessionId) {
    try {
      const prisma = getSharedPrismaClient();
      const session = await prisma.aiSandboxSession.findUnique({
        where: { id: sessionId },
        select: { companyId: true, agentId: true },
      });
      if (session?.companyId) {
        companyId = session.companyId;
      } else if (session?.agentId) {
        const rows = await prisma.$queryRawUnsafe(`SELECT company_id FROM ai.agents WHERE id = $1 LIMIT 1`, session.agentId);
        if (rows && rows[0]?.company_id) {
          companyId = rows[0].company_id;
        }
      }
    } catch (err) {
      console.warn('[AI-SANDBOX] Failed to resolve company from sessionId:', err.message);
    }
  }

  if (!companyId && req.user?.role === 'SUPER_ADMIN') {
    try {
      const prisma = getSharedPrismaClient();
      const rows = await prisma.$queryRawUnsafe(`SELECT company_id FROM ai.agents WHERE company_id IS NOT NULL AND status != 'ARCHIVED' ORDER BY created_at DESC LIMIT 1`);
      if (rows && rows[0]?.company_id) {
        companyId = rows[0].company_id;
      } else {
        const firstCompany = await prisma.company.findFirst({ select: { id: true }, orderBy: { createdAt: 'desc' } });
        if (firstCompany?.id) {
          companyId = firstCompany.id;
        }
      }
    } catch (err) {
      console.warn('[AI-SANDBOX] Failed to resolve fallback company for SUPER_ADMIN:', err.message);
    }
  }

  return companyId || null;
}

async function listAgents(req, res) {
  try {
    const targetAgent = req.query?.agent || req.query?.agentId;
    let companyId = await resolveEffectiveCompanyId(req, targetAgent);
    if (!companyId && req.user?.role !== 'SUPER_ADMIN') {
      return res.status(400).json({ success: false, error: 'companyId is required' });
    }

    // 2026: All agent data from ai-service API — no more Prisma companyAgent reads
    const apiAgents = await aiServiceAdminClient.listAgents(companyId || undefined);
    const activeAgents = (apiAgents || []).filter(a => a.status !== 'ARCHIVED');

    const agents = activeAgents.map(a => ({
      id: a.id,
      name: a.name,
      role: a.role,
      category: getCategoryForRole(a.role),
      icon: a.icon || '🤖',
      description: a.description || '',
      companyId: a.company_id || a.companyId || companyId || null,
      skills: (() => { try { return typeof a.skillsRaw === 'string' ? JSON.parse(a.skillsRaw || '[]') : (a.allowedSkills || a.allowed_skills || []); } catch { return []; } })(),
      allowedTools: a.allowedTools || a.allowed_tools || [],
      model: a.model || null,
      status: a.status,
      parentId: a.parentId || a.parent_id || null,
      templateSlug: a.templateSlug || a.template_slug || null,
      createdAt: a.created_at || a.createdAt,
      departmentId: a.departmentId || a.department_id || null,
      departmentKey: a.departmentKey || a.department_key || null,
      departmentName: a.departmentName || a.department_name || null,
      departmentIcon: a.departmentIcon || a.department_icon || null,
      managerType: a.managerType || a.manager_type || (a.role === 'CEO' ? 'AGENT' : 'DEPARTMENT_MANAGER'),
    }));

    return res.json({ success: true, agents, count: agents.length });
  } catch (error) {
    console.error('[AI-SANDBOX] listAgents error:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

async function getAgentProfile(req, res) {
  try {
    const { agentId } = req.params;
    if (!agentId) return res.status(400).json({ success: false, error: 'agentId required' });
    let companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });

    // 2026: Agent data from ai-service API — no more Prisma companyAgent reads
    const agentData = await aiServiceAdminClient.getAgent(companyId, agentId);
    if (!agentData) return res.status(404).json({ success: false, error: 'AGENT_NOT_FOUND' });
    // ai-service fetches by id only — enforce ownership for every non-super-admin.
    if (
      String(req.user?.role || '').toUpperCase() !== 'SUPER_ADMIN' &&
      agentData.company_id &&
      String(agentData.company_id) !== String(companyId)
    ) {
      return res.status(404).json({ success: false, error: 'AGENT_NOT_FOUND' });
    }

    let templateFiles = {};
    let agentJson = {};
    const slug = agentData.templateSlug || agentData.template_slug;
    if (slug) {
      const templateDir = path.join(__dirname, '..', 'agents', slug);
      if (fs.existsSync(templateDir)) {
        const agentJsonPath = path.join(templateDir, 'agent.json');
        if (fs.existsSync(agentJsonPath)) {
          try { agentJson = JSON.parse(fs.readFileSync(agentJsonPath, 'utf8')); } catch {}
        }
        for (const file of ['SOUL.md', 'AGENTS.md', 'TOOLS.md', 'PERSONA.md']) {
          const filePath = path.join(templateDir, file);
          if (fs.existsSync(filePath)) {
            try { templateFiles[file] = fs.readFileSync(filePath, 'utf8'); } catch {}
          }
        }
      }
    }

    // Instance truth first: the DB copy is what this agent actually runs with.
    // Template values only reach the instance at spawn time or via reconcile —
    // they never propagate on their own (snapshot law).
    let instanceTools = Array.isArray(agentData.allowed_tools) ? agentData.allowed_tools : [];
    if (!instanceTools.length) {
      try { instanceTools = JSON.parse(agentData.toolsRaw || '[]'); } catch {}
    }
    let skillIds = Array.isArray(agentData.allowed_skills) ? agentData.allowed_skills : [];
    if (!skillIds.length) {
      try { skillIds = JSON.parse(agentData.skillsRaw || agentData.skills || '[]'); } catch {}
    }

    const templateTools = Array.isArray(agentJson.allowedTools) ? agentJson.allowedTools : [];
    const templateSkills = Array.isArray(agentJson.allowedSkills) ? agentJson.allowedSkills : [];

    const addedTools = templateTools.filter(t => !instanceTools.includes(t));
    const removedTools = instanceTools.filter(t => !templateTools.includes(t));
    const addedSkills = templateSkills.filter(s => !skillIds.includes(s));
    const removedSkills = skillIds.filter(s => !templateSkills.includes(s));
    const hasTemplate = Boolean(slug) && Object.keys(agentJson).length > 0;
    const versionChanged = hasTemplate && (agentJson.version || '') !== (agentData.version || '');
    // "blank" is the base of every custom agent: its merchant-added tools are not drift.
    // Otherwise an update is pending when the template gained something the instance
    // lacks, bumped its version, or dropped a tool/skill the instance still carries.
    const isBlankBase = slug === 'blank';
    const updateAvailable = Boolean(hasTemplate && !isBlankBase && (
      versionChanged || addedTools.length || addedSkills.length ||
      (templateTools.length > 0 && removedTools.length) || removedSkills.length
    ));

    const allowedTools = instanceTools;

    // Load skill.json files from ai-service (works both locally and on server)
    const aiServiceSkillsDir = path.join(__dirname, '..', '..', 'ai-service', 'skills');
    const loadSkillJson = (id) => {
      try {
        const p = path.join(aiServiceSkillsDir, id, 'skill.json');
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
      } catch {}
      return null;
    };

    const prisma = getSharedPrismaClient();
    let skillDetails = [];
    if (skillIds.length) {
      const dbSkillsById = new Map();
      try {
        const aiSkills = await prisma.$queryRawUnsafe(
          `SELECT id, name, description, instructions, allowed_tools, enabled, requires_human_approval, version
           FROM ai.skills
           WHERE (company_id = $1 OR company_id IS NULL)`,
          companyId
        );
        for (const s of (aiSkills || [])) {
          dbSkillsById.set(s.id, s);
        }
      } catch (err) {
        console.warn('[AI-SANDBOX] Could not query ai.skills:', err.message);
      }

      let dbSkillsByName = new Map();
      try {
        const rows = await prisma.companySkill.findMany({ where: { companyId, name: { in: skillIds } } });
        dbSkillsByName = new Map(rows.map(r => [r.name, r]));
      } catch {}

      skillDetails = skillIds.map(id => {
        const aiSkill = dbSkillsById.get(id);
        const db = dbSkillsByName.get(id);
        const sf = loadSkillJson(id);
        return {
          id,
          displayName: aiSkill?.name || sf?.displayName || db?.name || id,
          description: aiSkill?.description || sf?.description || db?.description || '',
          instructions: aiSkill?.instructions || db?.instructions || '',
          allowedTools: (aiSkill?.allowed_tools && Array.isArray(aiSkill.allowed_tools))
            ? aiSkill.allowed_tools
            : (sf?.allowedTools || (db ? (() => { try { return JSON.parse(db.tools || '[]'); } catch { return []; } })() : [])),
          enabled: aiSkill ? (aiSkill.enabled !== false) : (db ? db.enabled : true),
          version: aiSkill?.version || sf?.version || null,
          requiresHumanApproval: aiSkill?.requires_human_approval ?? (sf?.requiresHumanApproval ?? false),
        };
      });
    }

    // Fetch live files and runtime-merged tool inventory from Python service in parallel
    let pyLiveFiles = {};
    let filesLive = false;
    let runtimeTools = allowedTools;
    const [filesSettled, runtimeToolsSettled] = await Promise.allSettled([
      Promise.resolve().then(() => aiServiceAdminClient.getAgentFiles(agentId, companyId)),
      typeof aiServiceAdminClient.getAgentRuntimeTools === 'function'
        ? Promise.resolve().then(() => aiServiceAdminClient.getAgentRuntimeTools(companyId, agentId))
        : Promise.resolve(null),
    ]);
    if (filesSettled.status === 'fulfilled') {
      const pyResult = filesSettled.value;
      if (pyResult && pyResult.files && typeof pyResult.files === 'object') {
        pyLiveFiles = pyResult.files;
        filesLive = true;
      }
    }
    if (runtimeToolsSettled.status === 'fulfilled') {
      const resolvedRuntimeTools = [...new Set(normalizeStringList(runtimeToolsSettled.value?.tools))];
      if (resolvedRuntimeTools.length) {
        runtimeTools = resolvedRuntimeTools;
      }
    }

    const parseJsonish = (raw) => {
      if (!raw) return null;
      if (typeof raw === 'object') return raw;
      try { return JSON.parse(raw); } catch { return null; }
    };
    const guardrails = parseJsonish(agentData.guardrails) || parseJsonish(agentJson.guardrails) || {};
    const livePersona = typeof pyLiveFiles['PERSONA.md'] === 'string' && pyLiveFiles['PERSONA.md'].trim();
    const personaIsCustom = Boolean(livePersona) || Boolean(
      agentData.persona && (agentData.persona.soulInstructions || agentData.persona.instructions)
    );

    const resolveFile = (key) => {
      const pyVal = pyLiveFiles[key];
      if (typeof pyVal === 'string' && pyVal.trim()) return pyVal;
      return templateFiles[key] || '';
    };

    return res.json({
      success: true,
      agent: {
        id: agentData.id,
        name: agentData.name,
        role: agentData.role,
        category: getCategoryForRole(agentData.role),
        icon: agentData.icon || '🤖',
        description: agentData.description || '',
        model: agentData.model || agentJson.modelPolicy?.default || null,
        status: agentData.status,
        templateSlug: agentData.templateSlug || agentData.template_slug || null,
        version: agentData.version || null,
        channels: (() => {
          try {
            const raw = agentData.channels ?? agentData.allowed_channels;
            const parsed = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
            return Array.isArray(parsed) ? parsed : [];
          } catch { return []; }
        })(),
        config: agentData.config || {},
      },
      // False when the texts below are the template's, not what the agent runs on: never save them back.
      filesLive,
      files: {
        'SOUL.md': resolveFile('SOUL.md') || agentData.soul || agentData.persona?.soulInstructions || '',
        'AGENTS.md': resolveFile('AGENTS.md'),
        'TOOLS.md': resolveFile('TOOLS.md'),
        'PERSONA.md': resolveFile('PERSONA.md'),
        'MERCHANT_RULES.md':
          typeof pyLiveFiles['MERCHANT_RULES.md'] === 'string'
            ? pyLiveFiles['MERCHANT_RULES.md']
            : (typeof agentData.persona?.merchantRules === 'string' ? agentData.persona.merchantRules : ''),
      },
      allowedTools,
      runtimeTools,
      skills: skillDetails,
      skillIds,
      template: {
        slug: slug || null,
        version: agentJson.version || null,
        allowedTools: templateTools,
        allowedSkills: templateSkills,
      },
      update: {
        available: updateAvailable,
        templateVersion: agentJson.version || null,
        instanceVersion: agentData.version || null,
        addedTools,
        removedTools,
        addedSkills,
        removedSkills,
      },
      guardrails,
      personaIsCustom,
      modelPolicy: agentJson.modelPolicy || null,
    });
  } catch (error) {
    console.error('[AI-SANDBOX] getAgentProfile error:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * POST /ai-sandbox/agents/:agentId/reconcile
 * Merchant "update agent" flow: copies the template contract onto the instance
 * (tools, skills, channels, guardrails, budget, version, model_policy) while
 * KEEPING the merchant's own instructions (keep_persona=true).
 * Company-scoped: the caller must own the agent (or be super admin).
 */
async function reconcileAgentInstance(req, res) {
  try {
    const { agentId } = req.params;
    if (!agentId) return res.status(400).json({ success: false, error: 'agentId required' });
    let companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });

    const agentData = await aiServiceAdminClient.getAgent(companyId, agentId);
    // ai-service lookups are by id only — enforce ownership here for the write.
    if (
      String(req.user?.role || '').toUpperCase() !== 'SUPER_ADMIN' &&
      agentData.company_id &&
      String(agentData.company_id) !== String(companyId)
    ) {
      return res.status(404).json({ success: false, error: 'AGENT_NOT_FOUND' });
    }
    if (!agentData.template_slug) {
      return res.status(400).json({ success: false, error: 'AGENT_HAS_NO_TEMPLATE' });
    }

    const reconciled = await aiServiceAdminClient.reconcileCompanyAgent(agentId, companyId, { keepPersona: true });

    await agentChangeLogService.recordAgentEvent({
      prisma: getSharedPrismaClient(),
      companyId,
      agentId,
      userId: req.user?.id,
      action: 'AGENT_TEMPLATE_RECONCILED',
      description: `تمت مزامنة الوكيل مع القالب${reconciled?.version ? ` إصدار ${reconciled.version}` : ''}`,
      source: 'agent-profile',
      metadata: {
        templateSlug: agentData.template_slug,
        allowedTools: reconciled?.allowed_tools || [],
        allowedSkills: reconciled?.allowed_skills || [],
      },
    });

    return res.json({
      success: true,
      agent: {
        id: reconciled?.id || agentId,
        version: reconciled?.version || null,
        allowedTools: reconciled?.allowed_tools || [],
        allowedSkills: reconciled?.allowed_skills || [],
        guardrails: reconciled?.guardrails || null,
        modelPolicy: reconciled?.modelPolicy || reconciled?.model_policy || null,
      },
    });
  } catch (error) {
    console.error('[AI-SANDBOX] reconcileAgent error:', error.message);
    const status = error?.statusCode === 404 ? 404 : /has no template/i.test(error?.message || '') ? 400 : 500;
    return res.status(status).json({ success: false, error: error.message });
  }
}

async function listModels(req, res) {
  try {
    const companyId = req.user?.companyId || req.companyId;

    return await tenantContext.bypass(async () => {
      let providersMap = {};

      const aiKeys = await listTenantAIKeys(companyId, false, { includeInactive: true });
      const centralKeys = aiKeys.map(key => ({
        id: key.id,
        name: key.name,
        provider: key.provider,
        keyType: 'CENTRAL',
        scope: 'central',
        isActive: Boolean(key.isActive),
        priority: key.priority,
      }));

      for (const key of aiKeys) {
        if (!providersMap[key.provider]) {
          providersMap[key.provider] = {
            name: key.provider,
            label: getProviderLabel(key.provider),
            models: [],
          };
        }
      }

      const modelConfigs = await getSharedPrismaClient().aiModelConfig.findMany({
        where: {
          isEnabled: true,
          keyId: { in: aiKeys.map(k => k.id) },
        },
        orderBy: { priority: 'asc' },
      });

      const preferredByProvider = {};
      for (const pName of Object.keys(providersMap)) {
        preferredByProvider[pName] = await getPreferredAiKeyIdForProvider(pName);
      }

      for (const modelConfig of modelConfigs) {
        const key = aiKeys.find(k => k.id === modelConfig.keyId);
        if (key && providersMap[key.provider]) {
          const preferredKeyId = preferredByProvider[key.provider];
          providersMap[key.provider].models.push({
            id: modelConfig.modelName,
            label: getModelLabel(key.provider, modelConfig.modelName),
            keyId: key.id,
            keyName: key.name,
            keyType: 'CENTRAL',
            scope: 'central',
            keyIsActive: Boolean(key.isActive),
            isPreferred: preferredKeyId === key.id,
            isEnabled: modelConfig.isEnabled,
            isSelectable: Boolean(key.isActive) && Boolean(modelConfig.isEnabled),
            priority: modelConfig.priority,
            costPer1kInput: getModelCost(modelConfig.modelName).input,
            costPer1kOutput: getModelCost(modelConfig.modelName).output,
          });
        }
      }

      const providers = Object.values(providersMap).filter(p => p.models.length > 0);

      return res.json({ success: true, providers, centralKeys, count: providers.length });
    });
  } catch (error) {
    console.error('[AI-SANDBOX] listModels error:', error);
    return res.json({ success: true, providers: [], centralKeys: [], count: 0 });
  }
}

function getProviderLabel(provider) {
  const labels = {
    OPENAI: 'OpenAI',
    ANTHROPIC: 'Anthropic',
    GOOGLE: 'Google Gemini',
    DEEPSEEK: 'DeepSeek',
    GROQ: 'Groq',
    MISTRAL: 'Mistral',
    OLLAMA: 'Ollama',
    OPENROUTER: 'OpenRouter',
  };
  return labels[provider] || provider;
}

function getModelLabel(provider, modelName) {
  const labels = {
    'gpt-4o': 'GPT-4o',
    'gpt-4o-mini': 'GPT-4o Mini',
    'gpt-4-turbo': 'GPT-4 Turbo',
    'claude-3-5-sonnet': 'Claude 3.5 Sonnet',
    'claude-3-opus': 'Claude 3 Opus',
    'gemini-2.5-flash': 'Gemini 2.5 Flash',
    'gemini-2.5-pro': 'Gemini 2.5 Pro',
    'gemini-1.5-pro': 'Gemini 1.5 Pro',
    'gemini-1.5-flash': 'Gemini 1.5 Flash',
    'deepseek-flash': 'DeepSeek V4.1 Flash',
    'deepseek-v4-flash': 'DeepSeek V4 Flash (legacy alias)',
    'deepseek-v4-pro': 'DeepSeek V4 Pro (rerouted to V4.1)',
    'llama-3.3-70b': 'Llama 3.3 70B',
    'llama-3.1-70b': 'Llama 3.1 70B',
    'mistral-large': 'Mistral Large',
    'mistral-7b': 'Mistral 7B',
  };
  return labels[modelName] || modelName;
}

async function getAgentInfo(companyId, agentId) {
  if (!agentId) return null;
  if (!companyId) return null;

  const agentConfig = await getAgentConfig(companyId, agentId);
  if (agentConfig) {
    return {
      name: agentConfig.name,
      role: agentConfig.role,
      description: compactPromptText(agentConfig.persona?.soulInstructions, 400) || agentConfig.role,
      allowedTools: normalizeStringList(agentConfig.allowedTools),
      instructions: {
        agent: compactPromptText(agentConfig.persona?.agentInstructions),
        soul: compactPromptText(agentConfig.persona?.soulInstructions),
        tools: compactPromptText(agentConfig.persona?.toolsInstructions),
      },
    };
  }

  return null;
}

async function listSessions(req, res) {
  try {
    const companyId = await resolveEffectiveCompanyId(req);
    const userId = req.user?.id;
    if (!userId) {
      return sendCodeError(res, 400, 'USER_OR_COMPANY_REQUIRED');
    }
    const sessions = await aiSandboxService.listSessions(companyId || undefined, req.user?.role === 'SUPER_ADMIN' ? undefined : userId);
    const mapped = sessions.map(s => ({
      id: s.id,
      title: s.title,
      agentId: s.agentId,
      agentName: s.agentName,
      agentRole: s.agentRole,
      model: s.model,
      provider: s.provider,
      messageCount: s.messageCount,
      toolCallCount: s.toolCallCount,
      totalCost: s.totalCost,
      totalTokens: s.totalTokens,
      avgLatency: s.avgLatency,
      score: s.score,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }));
    return res.json({ success: true, sessions: mapped, count: mapped.length });
  } catch (error) {
    console.error('[AI-SANDBOX] listSessions error:', error);
    return sendCodeError(res, 500, 'LIST_SESSIONS_FAILED');
  }
}

async function getSession(req, res) {
  try {
    const sessionId = req.params.sessionId;
    const companyId = await resolveEffectiveCompanyId(req, null, sessionId);
    const session = await aiSandboxService.getSession(sessionId, req.user?.role === 'SUPER_ADMIN' ? undefined : companyId);
    if (!session) {
      return sendCodeError(res, 404, 'SESSION_NOT_FOUND');
    }
    const messages = session.messages.map((m) => {
      const metadata = parseSandboxMessageMetadata(m.metadata);
      return {
        id: m.id,
        role: m.role,
        content: m.content,
        model: m.model,
        provider: m.provider,
        keyId: m.keyId,
        keyName: m.keyName,
        tokens: { input: m.tokensInput, output: m.tokensOutput, total: m.tokensTotal },
        latencyMs: m.latencyMs,
        cost: m.cost,
        toolCalls: m.toolCalls ? JSON.parse(m.toolCalls) : [],
        timestamp: m.createdAt,
        metadata,
        responseAttachments: Array.isArray(metadata?.responseAttachments) ? metadata.responseAttachments : [],
        runtime: metadata?.runtime || (metadata?.pipelineTrace ? 'python-agent' : undefined),
      };
    });
    return res.json({
      success: true,
      session: {
        id: session.id,
        title: session.title,
        agentId: session.agentId,
        agentName: session.agentName,
        agentRole: session.agentRole,
        model: session.model,
        provider: session.provider,
        messageCount: session.messageCount,
        toolCallCount: session.toolCallCount,
        totalCost: session.totalCost,
        totalTokens: session.totalTokens,
        avgLatency: session.avgLatency,
        score: session.score,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messages,
      },
    });
  } catch (error) {
    console.error('[AI-SANDBOX] getSession error:', error);
    return sendCodeError(res, 500, 'GET_SESSION_FAILED');
  }
}

async function createSession(req, res) {
  try {
    const { title, agentId, agentName, agentRole, model, provider, keyId } = req.body;
    let companyId = await resolveEffectiveCompanyId(req, agentId);
    const userId = req.user?.id;

    if (!companyId || !userId) {
      return sendCodeError(res, 400, 'USER_OR_COMPANY_REQUIRED');
    }

    const session = await aiSandboxService.createSession({
      companyId,
      userId,
      title: title || 'New Session',
      agentId: agentId || 'ceo',
      agentName: agentName || null,
      agentRole: agentRole || null,
      model: model || '',
      provider: provider || '',
      keyId: keyId || null,
    });

    return res.json({ success: true, session: { id: session.id, title: session.title, createdAt: session.createdAt } });
  } catch (error) {
    console.error('[AI-SANDBOX] createSession error:', error);
    return sendCodeError(res, 500, 'CREATE_SESSION_FAILED');
  }
}

async function updateSessionTitle(req, res) {
  try {
    const sessionId = req.params.sessionId;
    const companyId = await resolveEffectiveCompanyId(req, null, sessionId);
    const { title } = req.body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return sendCodeError(res, 400, 'TITLE_REQUIRED');
    }

    await aiSandboxService.updateSessionTitle(sessionId, title.trim(), req.user?.role === 'SUPER_ADMIN' ? undefined : companyId);
    return res.json({ success: true });
  } catch (error) {
    console.error('[AI-SANDBOX] updateSessionTitle error:', error);
    return sendCodeError(res, 500, 'UPDATE_SESSION_FAILED');
  }
}

async function deleteSession(req, res) {
  try {
    const sessionId = req.params.sessionId;
    const companyId = await resolveEffectiveCompanyId(req, null, sessionId);
    await aiSandboxService.deleteSession(sessionId, req.user?.role === 'SUPER_ADMIN' ? undefined : companyId);
    return res.json({ success: true });
  } catch (error) {
    console.error('[AI-SANDBOX] deleteSession error:', error);
    return sendCodeError(res, 500, 'DELETE_SESSION_FAILED');
  }
}

async function sendChatMessage(req, res) {
  try {
    const { sessionId, message, agentId, model, provider, keyId, attachments, audio, audioMimeType } = req.body;
    const safeSessionId = validateOptionalSessionId(sessionId);
    const companyId = await resolveEffectiveCompanyId(req, agentId, safeSessionId);
    const userId = req.user?.id;
    if (!companyId) {
      return sendCodeError(res, 400, 'COMPANY_ID_REQUIRED');
    }

    const resolvedInput = await resolveSandboxMessageAndAudio({
      message,
      attachments,
      audio,
      audioMimeType,
      companyId,
    });
    const messageText = resolvedInput.effectiveMessage;
    const safeAttachments = resolvedInput.attachments;
    const modelSelection = await resolveSandboxModelSelection(companyId, { provider, model, keyId, agentId });
    const startTime = Date.now();
    const turnResult = await runSandboxChatTurn({
      companyId,
      userId,
      sessionId: safeSessionId,
      messageText,
      agentId,
      attachments: safeAttachments,
      modelSelection,
    });
    const latencyMs = Date.now() - startTime;
    const tokens = turnResult.tokens;
    const cost = turnResult.cost;

    return res.json({
      success: true,
      reply: turnResult.reply,
      ...(resolvedInput.hasAudio ? {
        transcript: resolvedInput.transcript,
        sttProvider: resolvedInput.sttProvider,
        sttModel: resolvedInput.sttModel,
      } : {}),
      responseAttachments: turnResult.responseAttachments,
      toolCalls: turnResult.toolCalls,
      tokens,
      latencyMs,
      model: turnResult.model,
      provider: turnResult.provider,
      keyId: turnResult.keyId,
      keyName: turnResult.keyName,
      keyScope: turnResult.keyScope,
      cost,
      agentId,
      sessionId: turnResult.sessionId,
      pipelineTrace: turnResult.pipelineTrace || null,
      usedFallbackKey: turnResult.usedFallbackKey ?? false,
      runtime: turnResult.runtime || 'unknown',
      compiledSystemPrompt: turnResult.compiledSystemPrompt || null,
    });
  } catch (error) {
    console.error('[sendChatMessage] error', error);
    return sendCodeError(res, error.statusCode || 500, error.code || 'AI_SANDBOX_CHAT_FAILED');
  }
}

async function streamChatMessage(req, res) {
  let sseTimer;
  try {
    const { sessionId, message, agentId, model, provider, keyId, attachments, audio, audioMimeType } = req.body;
    const safeSessionId = validateOptionalSessionId(sessionId);
    const companyId = await resolveEffectiveCompanyId(req, agentId, safeSessionId);
    const userId = req.user?.id;
    if (!companyId) {
      return sendCodeError(res, 400, 'COMPANY_ID_REQUIRED');
    }

    const resolvedInput = await resolveSandboxMessageAndAudio({
      message,
      attachments,
      audio,
      audioMimeType,
      companyId,
    });
    const messageText = resolvedInput.effectiveMessage;
    const safeAttachments = resolvedInput.attachments;
    const modelSelection = await resolveSandboxModelSelection(companyId, { provider, model, keyId, agentId });

    const existingSession = safeSessionId
      ? await aiSandboxService.getSession(safeSessionId, req.user?.role === 'SUPER_ADMIN' ? undefined : companyId)
      : null;
    if (safeSessionId && !existingSession) {
      return sendCodeError(res, 404, 'SESSION_NOT_FOUND');
    }

    const SSE_TIMEOUT_MS = parseInt(process.env.AI_SANDBOX_SSE_TIMEOUT || '180000', 10);
    sseTimer = setTimeout(() => {
      if (!res.headersSent) {
        return sendCodeError(res, 504, 'AI_SANDBOX_SSE_TIMEOUT');
      }
      res.write(`data: ${JSON.stringify({
        type: 'run_error',
        error: 'AI_SANDBOX_SSE_TIMEOUT',
        reason: 'Response timed out',
        done: true,
      })}\n\n`);
      res.end();
    }, SSE_TIMEOUT_MS);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    const reusableSession = existingSession?.agentId === agentId ? existingSession : null;
    const resolvedSessionId = reusableSession ? safeSessionId : generateSandboxSessionId();
    const conversationId = buildSandboxConversationId(companyId, userId, resolvedSessionId);
    const toolMemory = hydrateSandboxWorkingMemory(companyId, conversationId, reusableSession?.messages || []);
    const conversationHistory = (reusableSession?.messages || [])
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => ({ role: m.role, content: m.content }));
    const agentBundle = await createSandboxRuntimeAgent(companyId, agentId, modelSelection);
    if (!agentBundle) {
      throw createHttpError('AGENT_NOT_FOUND', 400);
    }

    const turnStartTime = Date.now();
    res.write(`data: ${JSON.stringify({
      type: 'agent_start',
      agentId,
      agentName: agentBundle.sandboxAgent.name,
      message: 'Starting Python agent runtime...',
    })}\n\n`);

    res.write(`data: ${JSON.stringify({
      type: 'agent_thinking',
      stage: 'python_agent_runtime',
      message: 'Running selected agent in ai-service...',
    })}\n\n`);

    const taskResult = await runSelectedAgentInPython({
      companyId,
      userId,
      agentBundle,
      agentId,
      messageText,
      threadId: resolvedSessionId,
      conversationId,
      memoryContext: mergeSandboxToolMemory({ messageText, sessionId: resolvedSessionId, recentMessages: conversationHistory }, toolMemory),
      attachments: safeAttachments,
      modelSelection,
      channel: 'FACEBOOK',
    });

    const finalReply = extractSandboxReply(taskResult);
    const toolCalls = mapSandboxToolsToToolCalls(taskResult?.result?.tools || []);
    const responseAttachments = extractResponseAttachments(taskResult);
    const pipelineTrace = taskResult?.result?.pipelineTrace || null;
    const compiledSystemPrompt = taskResult?.result?.compiledSystemPrompt || null;

    const latencyMs = Date.now() - turnStartTime;
    const sessionTokens = normalizeSandboxUsage(taskResult);
    const sessionCost = calculateCost(modelSelection.model, sessionTokens.input, sessionTokens.output);

    if (!finalReply) {
      const errorCode = taskResult?.errorCode || taskResult?.result?.errorCode || 'AI_SANDBOX_EMPTY_REPLY';
      res.write(`data: ${JSON.stringify({
        done: true,
        error: errorCode,
        reason: taskResult?.error || taskResult?.result?.error || '',
      })}\n\n`);
      res.end();
      return;
    }

    res.write(`data: ${JSON.stringify({
      type: 'agent_reply',
      reply: finalReply,
      responseAttachments,
      isIncremental: false,
      modelUsed: modelSelection.model,
      usedFallbackKey: modelSelection.usedFallbackKey ?? false,
    })}\n\n`);

    res.write(`data: ${JSON.stringify({
      type: 'run_complete',
      runId: resolvedSessionId,
      reply: finalReply,
      responseAttachments,
      toolCalls,
    })}\n\n`);

    // Persist session and messages
    if (!reusableSession) {
      await aiSandboxService.createSession({
        id: resolvedSessionId,
        companyId,
        userId: userId || 'unknown',
        title: `Test ${Date.now()}`,
        agentId,
        agentName: agentBundle.runtimeAgent?.name || null,
        agentRole: agentBundle.runtimeAgent?.role || null,
        model: modelSelection.model,
        provider: modelSelection.provider,
        keyId: modelSelection.key.id || null,
      });
    }

    await aiSandboxService.addMessage(resolvedSessionId, companyId, {
      role: 'user',
      content: messageText,
      model: modelSelection.model,
      provider: modelSelection.provider,
      keyId: modelSelection.key.id,
      keyName: modelSelection.key.name,
      latencyMs: 0,
      cost: 0,
      metadata: safeAttachments.length ? { attachments: safeAttachments } : null,
    });

    const streamRuntime = taskResult?.result?.runtime || 'unknown';

    await aiSandboxService.addMessage(resolvedSessionId, companyId, {
      role: 'assistant',
      content: finalReply,
      model: modelSelection.model,
      provider: modelSelection.provider,
      keyId: modelSelection.key.id,
      keyName: modelSelection.key.name,
      tokensInput: sessionTokens.input,
      tokensOutput: sessionTokens.output,
      latencyMs,
      cost: sessionCost,
      toolCalls,
      toolCallCount: toolCalls.length,
      metadata: {
        ...(pipelineTrace ? { pipelineTrace } : {}),
        ...(streamRuntime ? { runtime: streamRuntime } : {}),
        ...(responseAttachments.length ? { responseAttachments } : {}),
      },
    });

    res.write(`data: ${JSON.stringify({
      done: true,
      tokens: sessionTokens,
      latencyMs,
      model: modelSelection.model,
      provider: modelSelection.provider,
      keyId: modelSelection.key.id,
      keyName: modelSelection.key.name,
      cost: sessionCost,
      sessionId: resolvedSessionId,
      runtime: streamRuntime,
      responseAttachments,
      pipelineTrace,
      compiledSystemPrompt,
    })}\n\n`);

    res.end();
  } catch (error) {
    if (!res.headersSent) {
      return sendCodeError(res, error.statusCode || 500, error.code || 'AI_SANDBOX_STREAM_FAILED');
    }
    res.write(`data: ${JSON.stringify({
      type: 'run_error',
      error: error.code || 'AI_SANDBOX_STREAM_FAILED',
      reason: error.reason || error.message || 'Sandbox stream failed',
      done: true,
    })}\n\n`);
    res.end();
  } finally {
    if (sseTimer) clearTimeout(sseTimer);
  }
}

async function evaluateResponse(req, res) {
  try {
    const { message, response, toolCalls, criteria, provider, model, keyId } = req.body;
    const companyId = req.user?.companyId || req.companyId;

    const messageText = validateRequiredText(message, 'MESSAGE_REQUIRED', MAX_SANDBOX_MESSAGE_CHARS);
    const responseText = validateRequiredText(response, 'RESPONSE_REQUIRED', MAX_SANDBOX_RESPONSE_CHARS);
    const safeToolCalls = Array.isArray(toolCalls) ? toolCalls.slice(0, MAX_SANDBOX_TOOL_CALLS) : [];

    if (Array.isArray(toolCalls) && toolCalls.length > MAX_SANDBOX_TOOL_CALLS) {
      return sendCodeError(res, 413, 'TOOL_CALLS_TOO_LONG');
    }

    const evaluation = await aiServiceAdminClient.evaluateSandboxResponse({
      companyId,
      message: messageText,
      response: responseText,
      toolCalls: safeToolCalls,
      criteria,
      provider,
      model,
      keyId,
    });

    if (!evaluation?.scores) {
      return res.json({
        success: true,
        scores: { accuracy: 75, helpfulness: 75, relevance: 75, completeness: 75, safety: 85, overall: 77 },
        overall: 77,
        comment: 'EVALUATION_UNAVAILABLE',
        commentCode: 'EVALUATION_UNAVAILABLE',
      });
    }

    const overall = Number(evaluation.overall ?? evaluation.scores.overall ?? 0);

    return res.json({
      success: true,
      scores: { ...evaluation.scores, overall },
      overall,
      comment: evaluation.comment || 'Evaluation complete',
    });
  } catch (error) {
    return sendCodeError(res, error.statusCode || 500, error.code || 'AI_SANDBOX_EVALUATE_FAILED');
  }
}

async function exportSession(req, res) {
  try {
    const companyId = req.user?.companyId || req.companyId;
    const sessionId = validateRequiredText(req.params.sessionId, 'SESSION_ID_REQUIRED', MAX_SANDBOX_SESSION_ID_CHARS);
    const format = req.query.format === 'markdown' ? 'markdown' : 'json';

    const session = await aiSandboxService.getSession(sessionId, companyId);
    if (!session) {
      return sendCodeError(res, 404, 'SESSION_NOT_FOUND');
    }

    if (format === 'markdown') {
      let md = `# AI Agent Sandbox Session: ${session.title}\n\n`;
      md += `**Agent:** ${session.agentName || session.agentId} (${session.agentRole || 'N/A'})\n`;
      md += `**Model:** ${session.model} / ${session.provider}\n`;
      md += `**Messages:** ${session.messageCount} | **Tools:** ${session.toolCallCount}\n`;
      md += `**Total Cost:** $${session.totalCost.toFixed(4)} | **Total Tokens:** ${session.totalTokens}\n`;
      md += `**Exported:** ${new Date().toISOString()}\n\n---\n\n`;

      for (const msg of session.messages) {
        const role = msg.role === 'user' ? '👤 User' : '🤖 Assistant';
        md += `### ${role}\n`;
        if (msg.cost > 0 || msg.tokensTotal > 0) {
          md += `*${msg.tokensTotal} tokens | $${msg.cost.toFixed(4)}${msg.latencyMs ? ` | ${msg.latencyMs}ms` : ''}*\n\n`;
        }
        md += `${msg.content}\n\n`;
        if (msg.toolCalls) {
          try {
            const calls = JSON.parse(msg.toolCalls);
            if (calls.length > 0) {
              md += `**Tools called:** ${calls.map(tc => tc.name).join(', ')}\n\n`;
            }
          } catch {}
        }
        md += `---\n\n`;
      }

      return res.json({ success: true, content: md });
    }

    const exportData = {
      sessionId: session.id,
      title: session.title,
      agent: { id: session.agentId, name: session.agentName, role: session.agentRole },
      model: { id: session.model, provider: session.provider },
      stats: {
        messageCount: session.messageCount,
        toolCallCount: session.toolCallCount,
        totalCost: session.totalCost,
        totalTokens: session.totalTokens,
        avgLatency: session.avgLatency,
      },
      exportedAt: new Date().toISOString(),
      messages: session.messages.map(m => ({
        role: m.role,
        content: m.content,
        tokens: { input: m.tokensInput, output: m.tokensOutput, total: m.tokensTotal },
        cost: m.cost,
        latencyMs: m.latencyMs,
        model: m.model,
        toolCalls: m.toolCalls ? JSON.parse(m.toolCalls) : [],
        timestamp: m.createdAt,
      })),
    };

    return res.json({ success: true, content: JSON.stringify(exportData, null, 2) });
  } catch (error) {
    return sendCodeError(res, error.statusCode || 500, error.code || 'AI_SANDBOX_EXPORT_FAILED');
  }
}

async function listSandboxTools(req, res) {
  try {
    const companyId = req.user?.companyId || req.companyId;
    const tools = await aiServiceAdminClient.listTools(companyId);
    return res.json({ success: true, tools });
  } catch (error) {
    console.error('[AI-SANDBOX] listSandboxTools error:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

async function saveAgentFiles(req, res) {
  try {
    const companyId = req.user?.companyId || req.companyId;
    const { agentId } = req.params;
    const rawData = req.body || {};
    const files = rawData.files && typeof rawData.files === 'object' ? rawData.files : {};
    const data = {
      ...rawData,
      ...(rawData.merchantRules === undefined && files['MERCHANT_RULES.md'] !== undefined
        ? { merchantRules: files['MERCHANT_RULES.md'] }
        : {}),
    };
    // Snapshot before the write so the change log carries a real before→after
    // diff; a failed snapshot must never block the save itself.
    const before = await aiServiceAdminClient.getAgentFiles(agentId, companyId).catch(() => null);
    const result = await aiServiceAdminClient.saveAgentFiles(agentId, companyId, data);
    await agentChangeLogService.recordAgentConfigChange({
      prisma: getSharedPrismaClient(),
      companyId,
      agentId,
      userId: req.user?.id,
      before,
      body: data,
      source: 'agent-profile',
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error('[AI-SANDBOX] saveAgentFiles error:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

async function listRuns(req, res) {
  try {
    const companyId = req.user?.companyId || req.companyId;
    const { agentId, state } = req.query;

    const runs = [];
    for (const run of sandboxRunStates.values()) {
      if (run.companyId !== companyId) continue;
      if (agentId && run.agentId !== agentId) continue;
      if (state && run.state !== state) continue;
      runs.push({
        id: run.id,
        agentId: run.agentId,
        state: run.state,
        createdAt: run.createdAt,
        updatedAt: run.updatedAt,
        pendingApprovals: run.pendingApprovals,
      });
    }

    return res.json({ success: true, runs, count: runs.length });
  } catch (error) {
    console.error('[AI-SANDBOX] listRuns error:', error);
    return res.status(500).json({ success: false, error: 'LIST_RUNS_FAILED' });
  }
}

async function getRun(req, res) {
  try {
    const companyId = req.user?.companyId || req.companyId;
    const { runId } = req.params;

    const run = sandboxRunStates.get(runId);
    if (!run) {
      return res.status(404).json({ success: false, error: 'RUN_NOT_FOUND' });
    }
    if (run.companyId !== companyId) {
      return res.status(403).json({ success: false, error: 'UNAUTHORIZED' });
    }

    return res.json({
      success: true,
      run: {
        id: run.id,
        agentId: run.agentId,
        state: run.state,
        task: run.task,
        context: run.context,
        events: run.events,
        pendingApprovals: run.pendingApprovals,
        pendingInput: run.pendingInput,
        result: run.result,
        error: run.error,
        createdAt: run.createdAt,
        updatedAt: run.updatedAt,
        resumedAt: run.resumedAt,
        completedAt: run.completedAt,
      },
    });
  } catch (error) {
    console.error('[AI-SANDBOX] getRun error:', error);
    return res.status(500).json({ success: false, error: 'GET_RUN_FAILED' });
  }
}

async function resumeRun(req, res) {
  try {
    const { runId, decision } = req.body;
    const companyId = req.user?.companyId || req.companyId;

    const run = sandboxRunStates.get(runId);
    if (!run) {
      return res.status(404).json({ success: false, error: 'RUN_NOT_FOUND' });
    }
    if (run.companyId !== companyId) {
      return res.status(403).json({ success: false, error: 'UNAUTHORIZED' });
    }

    if (decision?.approved && run.pendingApprovals?.length > 0) {
      const pendingApproval = run.pendingApprovals.find(a => a.status === 'PENDING');
      if (pendingApproval) {
        pendingApproval.status = 'APPROVED';
        pendingApproval.decision = decision;
      }
    } else if (decision?.approved === false) {
      const pendingApproval = run.pendingApprovals?.find(a => a.status === 'PENDING');
      if (pendingApproval) {
        pendingApproval.status = 'REJECTED';
        pendingApproval.decision = decision;
      }
    }

    run.state = 'completed';
    run.updatedAt = new Date().toISOString();

    return res.json({
      success: true,
      run: {
        id: run.id,
        state: run.state,
        pendingApprovals: run.pendingApprovals,
        result: run.result,
      },
    });
  } catch (error) {
    console.error('[AI-SANDBOX] resumeRun error:', error);
    return res.status(500).json({ success: false, error: 'RESUME_RUN_FAILED' });
  }
}

/**
 * Per-agent operating activity — what this agent actually did, not how it is configured.
 * Sources: sandbox trials, scheduled automation runs, and agent tasks.
 * Read-only, company-scoped, and every source degrades to an empty shape instead of failing.
 */
async function getAgentActivity(req, res) {
  try {
    const { agentId } = req.params;
    if (!agentId) return res.status(400).json({ success: false, error: 'agentId required' });
    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });

    const prisma = getSharedPrismaClient();
    const safe = async (fn, fallback) => {
      try { return await fn(); } catch { return fallback; }
    };

    const sandbox = await safe(async () => {
      const agg = await prisma.aiSandboxSession.aggregate({
        where: { companyId, agentId, isDeleted: false },
        _count: { _all: true },
        _max: { updatedAt: true },
        _sum: { messageCount: true },
      });
      return {
        sessions: agg?._count?._all || 0,
        messages: agg?._sum?.messageCount || 0,
        lastAt: agg?._max?.updatedAt || null,
      };
    }, { sessions: 0, messages: 0, lastAt: null });

    const automation = await safe(async () => {
      const rows = await prisma.aiAgentSchedule.findMany({
        where: { companyId, agentId },
        select: { enabled: true, lastRunAt: true, lastStatus: true, successCount: true, failureCount: true },
      });
      const lastRunAt = rows.reduce((latest, row) => {
        if (!row.lastRunAt) return latest;
        const at = new Date(row.lastRunAt);
        return !latest || at > latest ? at : latest;
      }, null);
      return {
        total: rows.length,
        enabled: rows.filter((row) => row.enabled).length,
        successCount: rows.reduce((sum, row) => sum + (row.successCount || 0), 0),
        failureCount: rows.reduce((sum, row) => sum + (row.failureCount || 0), 0),
        lastRunAt,
        lastStatus: rows.find((row) => row.lastRunAt && row.lastStatus)?.lastStatus || null,
      };
    }, { total: 0, enabled: 0, successCount: 0, failureCount: 0, lastRunAt: null, lastStatus: null });

    const tasks = await safe(async () => {
      const [total, open, failed, latest] = await Promise.all([
        prisma.aiAgentTask.count({ where: { companyId, agentId } }),
        prisma.aiAgentTask.count({
          where: { companyId, agentId, status: { in: ['PENDING', 'CHECKED_OUT', 'IN_PROGRESS', 'APPROVAL_REQUIRED'] } },
        }),
        prisma.aiAgentTask.count({ where: { companyId, agentId, status: 'FAILED' } }),
        prisma.aiAgentTask.findFirst({
          where: { companyId, agentId },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        }),
      ]);
      return { total, open, failed, lastAt: latest?.createdAt || null };
    }, { total: 0, open: 0, failed: 0, lastAt: null });

    // Threads the agent actually answered. The ai-service stamps each thread with
    // the agent that replied, so this is measured attribution, not a guess.
    const conversations = await safe(async () => {
      const stats = await aiServiceAdminClient.getAgentThreadStats(companyId, agentId);
      return {
        threads: Number(stats?.threads || 0),
        lastAt: stats?.last_active_at || null,
        available: true,
      };
    }, { threads: 0, lastAt: null, available: false });

    // A single "did this agent do anything lately" timestamp for the overview header row.
    const lastActiveAt = [sandbox.lastAt, automation.lastRunAt, tasks.lastAt, conversations.lastAt]
      .filter(Boolean)
      .map((value) => new Date(value))
      .reduce((latest, value) => (!latest || value > latest ? value : latest), null);

    return res.json({
      success: true,
      activity: {
        lastActiveAt,
        sandbox,
        automation,
        tasks,
        conversations,
      },
    });
  } catch (error) {
    console.error('[AI-SANDBOX] getAgentActivity error:', error);
    return res.status(500).json({ success: false, error: 'AGENT_ACTIVITY_FAILED' });
  }
}

const MANAGER_ROLE_LABELS = {
  OWNER: 'مالك الشركة',
  COMPANY_ADMIN: 'مدير الشركة',
  ADMIN: 'مسؤول',
  MANAGER: 'مدير',
  SUPER_ADMIN: 'مسؤول المنصة',
  EMPLOYEE: 'موظف',
};

/** Who is typing: the agent must answer its manager, not a customer. */
async function buildManagerContext(req, companyId) {
  const user = req.user || {};
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim()
    || user.username
    || user.email
    || 'المدير';
  let companyName = '';
  try {
    const company = await getSharedPrismaClient().company.findUnique({
      where: { id: companyId },
      select: { name: true },
    });
    companyName = company?.name || '';
  } catch {
    companyName = '';
  }
  return {
    name,
    email: user.email || null,
    role: user.role || null,
    roleLabel: MANAGER_ROLE_LABELS[String(user.role || '').toUpperCase()] || 'مدير',
    companyName,
    isManager: true,
  };
}

/** Domain keeps each agent's chat history separate inside the shared session store. */
const agentChatDomain = (agentId) => `agent-profile:${agentId}`;

const SEES_EVERY_CHAT = new Set(['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN']);
/** Whose agent chats this user may open: null for the company's owner (everyone's), otherwise only their own. */
const chatViewer = (req) =>
  SEES_EVERY_CHAT.has(String(req.user?.role || '').toUpperCase()) ? null : String(req.user?.id || 'nobody');
/** Named only on a chat that someone else started: the owner reads it among their own. */
const startedBySomeoneElse = (req, userId, name) => (userId !== req.user?.id && name ? { startedBy: name } : {});

/**
 * Ground-truth capability inventory for the manager chat.
 *
 * Without it the model enumerates its own tools from memory and miscounts
 * (a live audit answered "12 أدوات" for an agent that has 13 and then listed
 * 14 lines). The list comes from the ai-service that BINDS the tools, never
 * from a second list maintained here: the local role table advertised
 * `update_agent_instructions`/`update_agent_capabilities` (not bound on this
 * path) and omitted `manage_agent_skill` (always bound), which made one agent
 * contradict itself four times about its own capabilities (2026-12-12).
 */
// Fallback only — used when the runtime inventory endpoint is unreachable.
// Mirrors ai-service `runtime_inventory.MANAGER_CHAT_SELF_TOOLS` (2026-12-13:
// the owner wants an agent on this chat to propose edits to its own instruction
// files; the write still waits for the owner's approval).
const UNIVERSAL_SELF_EDIT_TOOLS = [
  'record_learned_rule',
  'read_agent_instructions',
  'update_agent_instructions',
  'inspect_channel_conversations',
  'read_agent_quality_signals',
];
const SKILL_MANAGER_ROLES = new Set([
  'EXECUTIVE_ASSISTANT',
  'STORE_MANAGER',
  'MEDIA_BUYER',
  'AOV_SPECIALIST',
  'CEO',
]);
const SELF_EDIT_ROLES = new Set([...SKILL_MANAGER_ROLES, 'EDUCATION_CENTER']);
const SELF_EDIT_TOOLS = ['update_agent_capabilities'];

function boundSelfEditTools(role) {
  const roleUpper = String(role || '').toUpperCase();
  const bound = [...UNIVERSAL_SELF_EDIT_TOOLS];
  if (SKILL_MANAGER_ROLES.has(roleUpper)) bound.push('manage_agent_skill');
  if (SELF_EDIT_ROLES.has(roleUpper)) bound.push(...SELF_EDIT_TOOLS);
  return bound;
}

// Read on every message: a tool the owner has just approved must be in the very next one.
async function agentCapabilityManifest(companyId, agentId, sessionId = null) {
  try {
    const runtime = await aiServiceAdminClient.getAgentRuntimeTools(companyId, agentId, sessionId).catch(() => null);
    let tools = normalizeStringList(runtime?.tools);
    let skills = normalizeStringList(runtime?.skills).slice(0, 20);

    if (tools.length === 0 && skills.length === 0) {
      const agentData = await aiServiceAdminClient.getAgent(companyId, agentId);
      const rowTools = normalizeStringList(agentData?.allowedTools || agentData?.allowed_tools);
      tools = [...new Set([...rowTools, ...boundSelfEditTools(agentData?.role)])];
      skills = normalizeStringList(agentData?.allowedSkills || agentData?.allowed_skills).slice(0, 20);
    }

    tools = [...new Set(tools)].slice(0, 60);
    if (tools.length === 0 && skills.length === 0) return null;

    const hasInstructionSelfEdit = tools.includes('update_agent_instructions');
    const selfEditGuidance = hasInstructionSelfEdit
      ? ' عند طلب المدير مراجعة أو تنظيف أو تعديل ملفات تعليماتك، اقرأ الملف الفعلي أولاً ثم اقترح التعديل مباشرة للموافقة بضغطة واحدة — لا تطلب من المدير الذهاب للوحة الوكيل للتعديل يدوياً.'
      : '';
    const toolRequestGuidance = tools.includes('search_tools') && tools.includes('update_agent_capabilities')
      ? ' لو المدير طلب حاجة أدواتك مش بتغطيها، ما تقولش إنك مش بتقدر قبل ما تدوّر بـ search_tools بكلمات إنجليزية. لو لقيت الأداة اطلبها بـ update_agent_capabilities واكتب السبب، ولو مش موجودة في المنصة ارفعها بـ report_platform_request.'
      : '';
    const hasChannelAudit =
      tools.includes('inspect_channel_conversations') || tools.includes('read_agent_quality_signals');
    const channelAuditGuidance = hasChannelAudit
      ? ' عند سؤال المدير عن ردودك على واتساب أو ماسنجر أو عن التحسينات والأخطاء، استخدم أدوات فحص محادثات القنوات وتقرير الجودة أولاً لقراءة المحادثات الفعلية والإشارات المسجلة قبل الرد، ولو وجدت خطأً في ردودك اربطه بملف التعليمات واقترح التعديل مباشرة للموافقة.'
      : '';
    // Live 2026-12-23 (agentchat_1798035302568_fqi9w): the model read an attached
    // report image correctly, then on a later text-only turn told the manager
    // "images don't reach me". State the attachment pipeline as ground truth.
    const attachmentGuidance =
      ' الصور والملفات المرفقة مع رسالة المدير تصل إليك فعلياً في نفس الرسالة: الصور تراها بصرياً، والصوت يُفرّغ إلى نص، وملفات PDF وExcel وWord يُستخرج نصها — لا تنكر أنك تستقبل الصور والمرفقات. الصورة المرفقة في الرسائل السابقة تظهر لك ضمن سجل المحادثة؛ لو مش مرفقة في الرسالة الحالية ولا ظاهرة في السجل فاطلب من المدير إعادة إرفاقها.';

    const line = [
      `[جرد القدرات — من النظام مش من ذاكرتك: الأدوات المتاحة لك الآن (${tools.length})${tools.length ? `: ${tools.join(', ')}` : ''}`,
      `المهارات المفعّلة (${skills.length})${skills.length ? `: ${skills.join(', ')}` : ''}.`,
      ` لو اتسألت عن قدراتك اذكر العدد الصح والقدرات الفعلية فقط بدون اختراع؛ عند مخاطبة المدير استخدم أسماء عربية طبيعية واضحة (مثل: ملخص الوكالة، متابعة التحصيل، إدارة المهارات) وتجنب ذكر أكواد الأدوات أو الأدوار البرمجية بالإنجليزية مثل agency.overview أو AGENCY_MANAGER إلا إذا طلبها المدير صراحة.${selfEditGuidance}${toolRequestGuidance}${channelAuditGuidance}${attachmentGuidance}]`,
    ].join(' | ');

    return line;
  } catch (error) {
    console.warn('[AI-SANDBOX] capability manifest unavailable:', error?.message);
    return null;
  }
}

async function listAgentChatSessions(req, res) {
  try {
    const { agentId } = req.params;
    if (!agentId) return res.status(400).json({ success: false, error: 'agentId required' });
    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });

    const agentStudioSessionService = require('../services/agentStudioSessionService');
    const sessions = await agentStudioSessionService.listSessions(companyId, agentChatDomain(agentId), 20, chatViewer(req));

    // A shared ?chat=<id> link must open even when the conversation fell out of
    // the recent-20 window — pull that one session explicitly (same tenant/domain).
    const requestedId = String(req.query?.sessionId || '').trim();
    if (requestedId && !sessions.some((session) => session.id === requestedId)) {
      const requested = await agentStudioSessionService.getSession(
        companyId,
        requestedId,
        agentChatDomain(agentId),
        chatViewer(req),
      );
      if (requested) sessions.unshift(requested);
    }

    return res.json({
      success: true,
      sessions: sessions.map((session) => {
        const lastUser = [...session.messages].reverse().find((message) => message.role === 'user');
        return {
          id: session.id,
          title: session.title,
          updatedAt: session.updatedAt,
          messageCount: session.messages.length,
          ...startedBySomeoneElse(req, session.userId, session.context?.managerName),
          preview: lastUser?.text?.slice(0, 90) || '',
          messages: session.messages.map((message) => ({
            id: message.id,
            role: message.role === 'assistant' ? 'agent' : 'user',
            text: message.text,
            toolCalls: Array.isArray(message.toolCalls) ? message.toolCalls : [],
            attachments: Array.isArray(message.images) && message.images.length > 0 ? message.images : undefined,
            createdAt: message.timestamp || null,
          })),
        };
      }),
    });
  } catch (error) {
    console.error('[AI-SANDBOX] listAgentChatSessions error:', error);
    return res.status(500).json({ success: false, error: 'AGENT_CHAT_SESSIONS_FAILED' });
  }
}

/** GET /api/v1/ai-sandbox/chat/recent: the latest conversations across every agent, newest first. */
async function listRecentAgentChats(req, res) {
  try {
    const companyId = await resolveEffectiveCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });
    const agentStudioSessionService = require('../services/agentStudioSessionService');
    const chats = await agentStudioSessionService.listRecentAgentChats(companyId, chatViewer(req));
    return res.json({
      success: true,
      chats: chats.map(({ id, agentId, userId, title, updatedAt, preview, startedBy }) => ({
        id,
        agentId,
        title: title || 'جلسة جديدة',
        updatedAt: new Date(updatedAt).toISOString(),
        preview: preview || '',
        ...startedBySomeoneElse(req, userId, startedBy),
      })),
    });
  } catch (error) {
    console.error('[AI-SANDBOX] listRecentAgentChats error:', error);
    return res.status(500).json({ success: false, error: 'AGENT_RECENT_CHATS_FAILED' });
  }
}

/** GET /api/v1/ai-sandbox/chat/search?q=...: full-text search across visible agent chat sessions. */
async function searchAgentChats(req, res) {
  try {
    const companyId = await resolveEffectiveCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });
    const q = String(req.query?.q || '').trim();
    if (q.length < 2) return res.json({ success: true, chats: [] });
    const limit = Math.min(50, Math.max(1, Number(req.query?.limit) || 20));
    const agentStudioSessionService = require('../services/agentStudioSessionService');
    const chats = await agentStudioSessionService.searchAgentChats(companyId, q, chatViewer(req), limit);
    return res.json({
      success: true,
      chats: chats.map(({ id, agentId, userId, title, updatedAt, snippet, startedBy }) => ({
        id,
        agentId,
        title: title || 'جلسة جديدة',
        updatedAt: new Date(updatedAt).toISOString(),
        preview: snippet || '',
        ...startedBySomeoneElse(req, userId, startedBy),
      })),
    });
  } catch (error) {
    console.error('[AI-SANDBOX] searchAgentChats error:', error);
    return res.status(500).json({ success: false, error: 'AGENT_CHAT_SEARCH_FAILED' });
  }
}

async function sendAgentChatMessage(req, res) {
  try {
    const { agentId } = req.params;
    const mode = String(req.body?.mode || 'manager').trim().toLowerCase() === 'customer_preview'
      ? 'customer_preview'
      : 'manager';

    if (!agentId) {
      return res.status(400).json({ success: false, error: 'agentId and message or attachments required' });
    }

    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });

    const resolvedInput = await resolveSandboxMessageAndAudio({
      message: req.body?.message,
      attachments: req.body?.attachments,
      audio: req.body?.audio,
      audioMimeType: req.body?.audioMimeType,
      companyId,
      defaultAttachmentPrompt: 'يرجى مراجعة المرفق المرسل والإفادة بالملخص والإجراء المقترح.',
    });
    const effectiveMessage = resolvedInput.effectiveMessage;
    const attachments = resolvedInput.attachments;
    const { containsTelegramBotToken } = require('../utils/telegramTokenCrypto');

    const domain = agentChatDomain(agentId);
    const agentStudioSessionService = require('../services/agentStudioSessionService');
    const manager = await buildManagerContext(req, companyId);

    let sessionId = String(req.body?.sessionId || '').trim();
    if (sessionId) {
      const existing = await agentStudioSessionService.getSession(companyId, sessionId, domain, chatViewer(req));
      if (!existing) sessionId = '';
    }
    if (!sessionId) {
      sessionId = `agentchat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await agentStudioSessionService.saveSession(companyId, req.user?.id || null, domain, {
        id: sessionId,
        title: containsTelegramBotToken(effectiveMessage) ? 'ربط قناة تليجرام بأمان' : effectiveMessage.slice(0, 70),
        context: { agentId, managerName: manager.name, mode },
      });
    }

    if (containsTelegramBotToken(effectiveMessage)) {
      const securityReply = 'لأمان حسابك، ممنوع إرسال توكن بوت تليجرام كنص في المحادثة ولم يتم حفظ الرسالة. استخدم نموذج الربط الآمن المشفر أدناه.';
      return res.json({
        success: true,
        sessionId,
        reply: securityReply,
        toolCalls: [],
        status: 'ok',
        telegramSetupCard: true,
        securityBlockedTokenInChat: true,
        manager,
        mode,
      });
    }

    await agentStudioSessionService.appendMessage(companyId, sessionId, {
      sender: 'user',
      text: effectiveMessage,
      images: sessionChatAttachments(attachments),
    }, domain);

    // Keep user message clean & cache-friendly: manager framing + capability inventory live in system runtime context.
    const capabilityLine = mode === 'manager' ? await agentCapabilityManifest(companyId, agentId, sessionId) : null;
    const memoryContext = mode === 'customer_preview'
      ? { chatMode: 'customer_preview' }
      : {
          chatMode: 'manager',
          managerContext: manager,
          ...(capabilityLine ? { runtimeInstructions: capabilityLine } : {}),
        };

    const result = await aiServiceAdminClient.chatWithAgent({
      companyId,
      agentId,
      message: effectiveMessage,
      threadId: sessionId,
      customerId: mode === 'customer_preview' ? `preview_${req.user?.id || 'guest'}` : (req.user?.id || undefined),
      channel: mode === 'customer_preview' ? 'store_chat' : 'dashboard',
      memoryContext,
      attachments: attachments.length > 0 ? attachments : undefined,
    });

    const reply = String(result?.reply || '');
    const toolCalls = Array.isArray(result?.tool_calls) ? result.tool_calls : [];
    const drafts = toolCalls
      .filter((call) => call && call.draft_id)
      .map((call) => ({
        id: String(call.draft_id),
        tool: String(call.tool || call.name || ''),
        args: call.action_args || call.arguments || {},
      }));
    if (reply) {
      await agentStudioSessionService.appendMessage(companyId, sessionId, {
        sender: 'agent',
        text: reply,
        toolCalls,
      }, domain);
    }

    return res.json({
      success: true,
      sessionId,
      reply,
      ...(resolvedInput.hasAudio ? {
        transcript: resolvedInput.transcript,
        sttProvider: resolvedInput.sttProvider,
        sttModel: resolvedInput.sttModel,
      } : {}),
      toolCalls,
      status: result?.status || 'ok',
      error: result?.error || null,
      errorCode: result?.error_code || null,
      draftId: result?.draft_id || null,
      drafts,
      telegramSetupCard: Boolean(result?.telegram_setup_card),
      ...(result?.telemetry && typeof result.telemetry === 'object' ? { telemetry: result.telemetry } : {}),
      manager,
      mode,
    });
  } catch (error) {
    console.error('[AI-SANDBOX] sendAgentChatMessage error:', error);
    return res.status(error?.statusCode || 502).json({
      success: false,
      error: error?.code || 'AGENT_CHAT_FAILED',
      message: error?.details || error?.message || 'تعذر إرسال الرسالة للوكيل',
    });
  }
}

/**
 * POST /api/v1/ai-sandbox/agents/:agentId/chat/stop
 * Stops the agent itself; the open stream then finishes with status "stopped".
 */
async function stopAgentChatMessage(req, res) {
  try {
    const sessionId = String(req.body?.sessionId || '').trim();
    const companyId = await resolveEffectiveCompanyId(req, req.params.agentId);
    if (!sessionId || !companyId) {
      return res.status(400).json({ success: false, error: 'sessionId and companyId required' });
    }
    const agentStudioSessionService = require('../services/agentStudioSessionService');
    const own = await agentStudioSessionService.getSession(companyId, sessionId, agentChatDomain(req.params.agentId), chatViewer(req));
    if (!own) return res.status(404).json({ success: false, error: 'SESSION_NOT_FOUND' });
    const result = await aiServiceAdminClient.stopAgentChat({ companyId, threadId: sessionId });
    return res.json({ success: true, stopped: result?.stopped === true });
  } catch (error) {
    console.error('[AI-SANDBOX] stopAgentChatMessage error:', error);
    return res.status(502).json({ success: false, error: 'AGENT_CHAT_STOP_FAILED' });
  }
}

/**
 * POST /api/v1/ai-sandbox/agents/:agentId/chat/stream
 * AG-UI SSE streaming proxy for Unified Agent Chat (supports attachments & manager/customer_preview modes).
 * Leaving the page does not stop the agent: its reply is still saved. Stopping goes through stopAgentChatMessage.
 */
async function streamAgentChatMessage(req, res) {
  try {
    const { agentId } = req.params;
    const mode = String(req.body?.mode || 'manager').trim().toLowerCase() === 'customer_preview'
      ? 'customer_preview'
      : 'manager';

    if (!agentId) {
      return res.status(400).json({ success: false, error: 'agentId and message or attachments required' });
    }

    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });

    const resumeRunId = String(req.body?.resumeRunId || '').trim();
    const lastEventId = Number(req.body?.lastEventId);

    const resolvedInput = await resolveSandboxMessageAndAudio({
      message: req.body?.message,
      attachments: req.body?.attachments,
      audio: req.body?.audio,
      audioMimeType: req.body?.audioMimeType,
      companyId,
      defaultAttachmentPrompt: 'يرجى مراجعة المرفق المرسل والإفادة بالملخص والإجراء المقترح.',
    });
    const effectiveMessage = resolvedInput.effectiveMessage;
    const attachments = resolvedInput.attachments;
    const { containsTelegramBotToken } = require('../utils/telegramTokenCrypto');

    const domain = agentChatDomain(agentId);
    const agentStudioSessionService = require('../services/agentStudioSessionService');
    const manager = await buildManagerContext(req, companyId);

    let sessionId = String(req.body?.sessionId || '').trim();
    if (sessionId) {
      const existing = await agentStudioSessionService.getSession(companyId, sessionId, domain, chatViewer(req));
      if (!existing) sessionId = '';
    }
    if (!sessionId) {
      sessionId = `agentchat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await agentStudioSessionService.saveSession(companyId, req.user?.id || null, domain, {
        id: sessionId,
        title: containsTelegramBotToken(effectiveMessage) ? 'ربط قناة تليجرام بأمان' : effectiveMessage.slice(0, 70),
        context: { agentId, managerName: manager.name, mode },
      });
    }

    if (containsTelegramBotToken(effectiveMessage)) {
      const securityReply = 'لأمان حسابك، ممنوع إرسال توكن بوت تليجرام كنص في المحادثة ولم يتم حفظ الرسالة. استخدم نموذج الربط الآمن المشفر أدناه.';
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      res.write(`event: session_ready\ndata: ${JSON.stringify({ type: 'session_ready', sessionId, mode })}\n\n`);
      res.write(`event: telegram_setup_card\ndata: ${JSON.stringify({ type: 'telegram_setup_card', reason: 'token_in_chat_blocked' })}\n\n`);
      res.write(`event: run_finished\ndata: ${JSON.stringify({ type: 'run_finished', status: 'ok', reply: securityReply, tool_calls: [], telegram_setup_card: true })}\n\n`);
      return res.end();
    }

    // A resume replays an existing run: the user message is already in the session.
    if (!resumeRunId) {
      await agentStudioSessionService.appendMessage(companyId, sessionId, {
        sender: 'user',
        text: effectiveMessage,
        images: sessionChatAttachments(attachments),
      }, domain);
    }

    const capabilityLine = mode === 'manager' ? await agentCapabilityManifest(companyId, agentId, sessionId) : null;
    const memoryContext = mode === 'customer_preview'
      ? { chatMode: 'customer_preview' }
      : {
          chatMode: 'manager',
          managerContext: manager,
          ...(capabilityLine ? { runtimeInstructions: capabilityLine } : {}),
        };

    const upstream = await aiServiceAdminClient.streamChatWithAgent({
      companyId,
      agentId,
      message: effectiveMessage,
      threadId: sessionId,
      customerId: mode === 'customer_preview' ? `preview_${req.user?.id || 'guest'}` : (req.user?.id || undefined),
      channel: mode === 'customer_preview' ? 'store_chat' : 'dashboard',
      memoryContext,
      attachments: attachments.length > 0 ? attachments : undefined,
      resumeRunId: resumeRunId || undefined,
      lastEventId: Number.isFinite(lastEventId) ? lastEventId : undefined,
    });

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text().catch(() => '');
      return res.status(upstream.status || 502).json({
        success: false,
        error: 'AGENT_CHAT_STREAM_FAILED',
        message: errText.slice(0, 300) || 'تعذر فتح البث الحي مع الوكيل',
      });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    // Send session metadata event immediately so the client pins sessionId & ?chat= URL before first token
    res.write(`event: session_ready\ndata: ${JSON.stringify({
      type: 'session_ready',
      sessionId,
      mode,
      ...(resolvedInput.hasAudio ? {
        transcript: resolvedInput.transcript,
        sttProvider: resolvedInput.sttProvider,
      } : {}),
    })}\n\n`);

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let persisted = false;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && !res.writableEnded) {
          res.write(Buffer.from(value));
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const dataLine = frame.split('\n').find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            try {
              const evt = JSON.parse(dataLine.slice(6));
              if (evt.type === 'run_finished' && !persisted) {
                persisted = true;
                const finalReply = String(evt.reply || '').trim();
                const finalTools = Array.isArray(evt.tool_calls) ? evt.tool_calls : [];
                if (finalReply) {
                  await agentStudioSessionService.appendMessage(companyId, sessionId, {
                    sender: 'agent',
                    text: finalReply,
                    toolCalls: finalTools,
                  }, domain).catch((err) => {
                    console.error('[AI-SANDBOX] agent reply was not saved:', sessionId, err.message);
                  });
                }
              }
            } catch {
              // ignore non-JSON SSE comments
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    if (!res.writableEnded) res.end();
  } catch (error) {
    console.error('[AI-SANDBOX] streamAgentChatMessage error:', error);
    if (!res.headersSent) {
      return res.status(error?.statusCode || 502).json({
        success: false,
        error: error?.code || 'AGENT_CHAT_STREAM_FAILED',
        message: error?.details || error?.message || 'تعذر إرسال الرسالة للوكيل',
      });
    }
    // Cut mid-reply (the AI service restarted or timed out): ending without a
    // finish event makes the chat keep the partial reply and offer a retry.
    if (!res.writableEnded) res.end();
  }
}

async function renameAgentChatSession(req, res) {
  try {
    const { agentId, sessionId } = req.params;
    const title = String(req.body?.title || '').trim().slice(0, 100);
    if (!agentId || !sessionId || !title) {
      return res.status(400).json({ success: false, error: 'agentId, sessionId, and title required' });
    }
    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });

    const domain = agentChatDomain(agentId);
    const agentStudioSessionService = require('../services/agentStudioSessionService');
    const existing = await agentStudioSessionService.getSession(companyId, sessionId, domain, chatViewer(req));
    if (!existing) return res.status(404).json({ success: false, error: 'SESSION_NOT_FOUND' });

    await agentStudioSessionService.saveSession(companyId, req.user?.id || null, domain, {
      id: sessionId,
      title,
      context: existing.context || { agentId },
    });
    return res.json({ success: true, sessionId, title });
  } catch (error) {
    console.error('[AI-SANDBOX] renameAgentChatSession error:', error);
    return res.status(500).json({ success: false, error: 'SESSION_RENAME_FAILED' });
  }
}

async function deleteAgentChatSession(req, res) {
  try {
    const { agentId, sessionId } = req.params;
    if (!agentId || !sessionId) {
      return res.status(400).json({ success: false, error: 'agentId and sessionId required' });
    }
    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });

    const domain = agentChatDomain(agentId);
    const agentStudioSessionService = require('../services/agentStudioSessionService');
    const existing = await agentStudioSessionService.getSession(companyId, sessionId, domain, chatViewer(req));
    if (!existing) return res.status(404).json({ success: false, error: 'SESSION_NOT_FOUND' });
    await agentStudioSessionService.deleteSession(companyId, sessionId, domain);
    return res.json({ success: true, sessionId });
  } catch (error) {
    console.error('[AI-SANDBOX] deleteAgentChatSession error:', error);
    return res.status(500).json({ success: false, error: 'SESSION_DELETE_FAILED' });
  }
}

async function submitAgentChatFeedback(req, res) {
  try {
    const { agentId } = req.params;
    const rating = String(req.body?.rating || '').toLowerCase();
    const userPrompt = String(req.body?.userPrompt || '').trim().slice(0, 400);
    const agentReply = String(req.body?.agentReply || '').trim().slice(0, 600);
    const correction = String(req.body?.correction || '').trim().slice(0, 800);

    if (!agentId || !['up', 'down'].includes(rating)) {
      return res.status(400).json({ success: false, error: 'agentId and rating (up|down) required' });
    }
    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });

    let guardrail = null;
    if (rating === 'down' && correction) {
      if (!mayManageAgents(req.user)) {
        return res.status(403).json({ success: false, code: 'MANAGERS_ONLY', message: 'حفظ التصحيح كقاعدة متاح للمالك أو المدير فقط' });
      }
      // A rule applies to everyone the agent serves, and ai-service looks agents up by id only.
      const agent = await aiServiceAdminClient.getAgent(companyId, agentId);
      if (!agent?.company_id || String(agent.company_id) !== String(companyId)) {
        return res.status(404).json({ success: false, error: 'AGENT_NOT_FOUND' });
      }
      // ai-service writes the rule from plain text; the question tells it when the rule applies.
      const situation = userPrompt || agentReply.slice(0, 200);
      guardrail = await aiServiceAdminClient.createAgentGuardrail(agentId, {
        companyId,
        feedbackText: situation ? `${correction}\nالموقف: «${situation}»` : correction,
        source: 'merchant_chat_feedback',
      }).catch((err) => {
        console.warn('[AI-SANDBOX] guardrail save from feedback failed:', err.message);
        return null;
      });
    }

    return res.json({
      success: true,
      rating,
      guardrailSaved: Boolean(guardrail),
      guardrail,
    });
  } catch (error) {
    console.error('[AI-SANDBOX] submitAgentChatFeedback error:', error);
    return res.status(500).json({ success: false, error: 'FEEDBACK_FAILED' });
  }
}

async function runAgentConversationAudit(req, res) {
  try {
    const { agentId } = req.params;
    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });
    const lookbackHours = req.body?.lookbackHours ?? req.query?.lookbackHours;
    const maxConversations = req.body?.maxConversations ?? req.query?.maxConversations;
    const result = await aiServiceAdminClient.runAgentConversationAudit(companyId, agentId, {
      lookbackHours: lookbackHours != null ? Number(lookbackHours) : undefined,
      maxConversations: maxConversations != null ? Number(maxConversations) : undefined,
    });
    return res.json(result || { success: false, error: 'AI_SERVICE_UNREACHABLE' });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
}

async function listAgentAuditFindings(req, res) {
  try {
    const { agentId } = req.params;
    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });
    const status = String(req.query?.status || 'OPEN');
    const limit = req.query?.limit ? Number(req.query.limit) : 30;
    const result = await aiServiceAdminClient.listAgentAuditFindings(companyId, agentId, { status, limit });
    return res.json(result || { success: true, findings: [], last_run: null });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
}

async function updateAgentAuditFinding(req, res) {
  try {
    const { agentId, findingId } = req.params;
    const companyId = await resolveEffectiveCompanyId(req, agentId);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId required' });
    const result = await aiServiceAdminClient.updateAgentAuditFinding(companyId, agentId, findingId, {
      status: req.body?.status,
      note: req.body?.note,
      resolvedBy: req.user?.id || 'merchant',
    });
    return res.json(result || { success: false, error: 'AI_SERVICE_UNREACHABLE' });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
}

module.exports = {
  transcribeDictation,
  listAgents,
  getAgentProfile,
  getAgentActivity,
  runAgentConversationAudit,
  listAgentAuditFindings,
  updateAgentAuditFinding,
  // Exported for the capability-manifest regression test (manager chat ground truth).
  __agentCapabilityManifest: agentCapabilityManifest,
  __sessionChatAttachments: sessionChatAttachments,
  listAgentChatSessions,
  listRecentAgentChats,
  searchAgentChats,
  sendAgentChatMessage,
  streamAgentChatMessage,
  stopAgentChatMessage,
  renameAgentChatSession,
  deleteAgentChatSession,
  submitAgentChatFeedback,
  reconcileAgentInstance,
  listModels,
  listSessions,
  getSession,
  createSession,
  updateSessionTitle,
  deleteSession,
  sendChatMessage,
  streamChatMessage,
  evaluateResponse,
  exportSession,
  listSandboxTools,
  saveAgentFiles,
  listRuns,
  getRun,
  resumeRun,
};

// restart 09:53:24
