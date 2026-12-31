/**
 * @module teamRoomOrchestratorService
 * @description Real Multi-Agent Team Room Orchestrator:
 *   1. Active-only smart agent resolution (never runs archived/paused or random slice(0,4))
 *   2. Intelligent Planner (AI DAG decomposition with deterministic keyword/stage fallback)
 *   3. Optional Plan Review mode (`mode: 'plan'`) + editable execution (`approvedPlan`)
 *   4. Parallel topological wave execution with upstream context chaining & live AG-UI SSE streaming
 *   5. Accurate approval draft extraction (live `approval_required` + `tool_calls` + `draft_id`)
 *   6. Real Executive Synthesizer (unified plan + conflict detection + next steps)
 *   7. True cancellation (`stopTeamRun` aborts workers & cancels Python tasks) + Single-agent retry + Follow-up context
 */

const crypto = require('crypto');
const aiServiceAdminClient = require('./aiServiceAdminClient');
const aiSdkClient = require('./aiSdkClient');
const teamRoomSessionService = require('./teamRoomSessionService');
const defaultEventBus = require('./teamRoomEventBus');
const { parseEventCursor } = require('./teamRoomEventBus');
const {
  classifyGoalEffort,
  getEffortPreset,
  createRunTelemetry,
  addUsageToTelemetry,
  recordTelemetrySpan,
  createEmptyBlackboard,
  extractBlackboardEntry,
  mergeBlackboard,
  formatBlackboardForPrompt,
  detectDraftConflicts,
  MULTI_VERTICAL_KEYWORDS,
  MULTI_VERTICAL_STAGE_1,
  MULTI_VERTICAL_STAGE_2,
} = require('./teamRoomHelpers');

const CUSTOMER_ONLY_ROLES = new Set(['SUPPORT', 'SALES', 'SAS_SALES', 'CUSTOMER_SUPPORT']);
const STAGE_1_DATA_ROLES = new Set([
  'INVENTORY',
  'COMPETITOR',
  'SHIPPING',
  'ORDER_CONFIRMATION',
  'CONTENT_ANALYST',
  'HR_ASSISTANT',
  'SUPPORT',
  'SALES',
  ...MULTI_VERTICAL_STAGE_1,
]);
const STAGE_2_ACTION_ROLES = new Set([
  'MEDIA_BUYER',
  'MARKETING',
  'PRICING',
  'STORE_DESIGNER',
  'PRODUCT_CREATOR',
  'STORE_MANAGER',
  'CEO',
  'MANAGER',
  ...MULTI_VERTICAL_STAGE_2,
]);

const ROLE_KEYWORDS = {
  INVENTORY: ['مخزون', 'راكد', 'أصناف', 'كميات', 'منتج', 'منتجات', 'مقاسات', 'نواقص', 'stock', 'inventory', 'sku', 'product'],
  PRICING: ['سعر', 'تسعير', 'خصم', 'كوبون', 'هامش', 'ربح', 'عرض', 'تخفيض', 'price', 'discount', 'coupon', 'margin'],
  MEDIA_BUYER: ['إعلان', 'إعلانات', 'حمل', 'ميديا', 'فيسبوك', 'ميتا', 'تيك توك', 'ميزانية', 'roas', 'cpa', 'ads', 'campaign', 'meta'],
  MARKETING: ['تسويق', 'عرض', 'برودكاست', 'رسالة', 'متابعة', 'مبيعات', 'موسم', 'نهاية الأسبوع', 'marketing', 'offer', 'promo', 'broadcast'],
  SHIPPING: ['شحن', 'شحنات', 'بوليصة', 'مرتجع', 'مرتجعات', 'تأخير', 'توربو', 'بوسطة', 'مندوب', 'shipping', 'carrier', 'return', 'delivery'],
  ORDER_CONFIRMATION: ['طلب', 'طلبات', 'أوردر', 'تأكيد', 'مرتجع', 'مرتجعات', 'عملاء', 'order', 'confirm', 'cod'],
  COMPETITOR: ['منافس', 'منافسين', 'سوق', 'مقارنة', 'أسعار السوق', 'competitor', 'market', 'benchmark'],
  CONTENT_ANALYST: ['محتوى', 'بوست', 'نشر', 'تفاعل', 'صفحة', 'تعليقات', 'content', 'post', 'engagement'],
  STORE_DESIGNER: ['متجر', 'تصميم', 'بانر', 'ثيم', 'واجهة', 'صفحة هبوط', 'theme', 'banner', 'design', 'landing'],
  PRODUCT_CREATOR: ['إضافة منتج', 'وصف منتج', 'كتالوج', 'catalog', 'listing'],
  HR_ASSISTANT: ['موظف', 'موظفين', 'حضور', 'مرتب', 'رواتب', 'إجازة', 'hr', 'attendance', 'payroll'],
  STORE_MANAGER: ['خطة', 'أداء', 'تقرير', 'متجر', 'إدارة', 'تشغيل', 'manager', 'report', 'overview'],
  CEO: ['استراتيجية', 'شامل', 'إدارة', 'خطة', 'أداء', 'strategy', 'executive'],
  SUPPORT: ['دعم', 'شكاوى', 'استفسار', 'ردود', 'خدمة عملاء', 'support', 'complaint', 'ticket'],
  SALES: ['مبيعات عملاء', 'رسائل مبيعات', 'تحويل المحادثات', 'sales chat'],
  ...MULTI_VERTICAL_KEYWORDS,
};

const ROLE_SUBTASK_TEMPLATES = {
  INVENTORY: (goal) => `افحص بيانات المخزون والمنتجات المرتبطة بهذا الهدف وقدّم أرقامًا دقيقة للكميات والأصناف المعنية: ${goal}`,
  PRICING: (goal) => `راجع الأسعار وهوامش الربح واقترح هيكل الخصم أو الكوبون الأنسب (مع تجهيز مسودة إجراء للاعتماد إن لزم): ${goal}`,
  MEDIA_BUYER: (goal) => `حلّل الأداء الإعلاني واقترح خطة الحملة والميزانية والجمهور المستهدف مع تجهيز المسودات المطلوبة للاعتماد: ${goal}`,
  MARKETING: (goal) => `صمّم خطة العرض والرسائل التسويقية والمتابعة المناسبة للجمهور بناءً على البيانات المتاحة: ${goal}`,
  SHIPPING: (goal) => `افحص الشحنات المتأخرة وأداء شركات الشحن وأسباب المرتجعات اللوجستية وقدّم خطة معالجة عملية: ${goal}`,
  ORDER_CONFIRMATION: (goal) => `راجع حالة الطلبات ومعدلات التأكيد والمرتجعات واقترح خطوات تحسين فورية: ${goal}`,
  COMPETITOR: (goal) => `قارن الأسعار والعروض مع بيانات المنافسين المسجلة وحدد نقاط التفوق والفجوات السعرية: ${goal}`,
  CONTENT_ANALYST: (goal) => `حلّل أداء المحتوى والنشر والتفاعل واقترح زوايا محتوى تدعم الهدف: ${goal}`,
  STORE_DESIGNER: (goal) => `اقترح تعديلات واجهة المتجر والبانرات وصفحات الهبوط اللازمة لإبراز الهدف: ${goal}`,
  HR_ASSISTANT: (goal) => `افحص بيانات الفريق والحضور والمهام الداخلية المرتبطة بالهدف وقدّم توصياتك: ${goal}`,
  STORE_MANAGER: (goal) => `نسّق الجوانب التشغيلية للمتجر وحدد الأولويات والإجراءات المطلوبة لتحقيق الهدف: ${goal}`,
};

const CUSTOMER_GOAL_HINT = /(خدمة عملاء|شكوى|شكاوى|استفسار|ردود العملاء|دعم فني|رسائل العملاء|support|customer service|ticket)/i;
const CLIENT_RUN_ID_REGEX = /^run_[a-zA-Z0-9_-]{8,40}$/;
const IMAGE_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,\s*[A-Za-z0-9+/=][A-Za-z0-9+/=\s]*$/;
const MAX_SINGLE_IMAGE_DATA_URL_CHARS = 2 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENTS_CHARS = 4 * 1024 * 1024;
const RETRYABLE_RUN_STATUSES = ['completed', 'failed', 'stopped'];

/** Strip large `runOptions.documentContext` (up to 28KB) from SSE telemetry frames while keeping it in DB persistence (M4). */
function sanitizeTelemetryForEmit(tel) {
  if (!tel || typeof tel !== 'object') return tel;
  if (!tel.runOptions || typeof tel.runOptions !== 'object' || !('documentContext' in tel.runOptions)) {
    return tel;
  }
  const { documentContext: _stripped, ...safeRunOptions } = tel.runOptions;
  return {
    ...tel,
    runOptions: safeRunOptions,
  };
}

/** Active runs registry for true mid-flight cancellation (tenant-checked). */
const activeRuns = new Map();

function countActiveRunsForCompany(companyId) {
  if (!companyId) return 0;
  const cid = String(companyId);
  let count = 0;
  for (const run of activeRuns.values()) {
    if (run && run.companyId === cid) count += 1;
  }
  return count;
}

function normalizeRole(role) {
  return String(role || '').trim().toUpperCase();
}

/**
 * Filter company agents to ACTIVE-only and apply smart inclusion rules.
 */
function filterEligibleAgents(allAgents, requestedIds = [], goal = '') {
  const list = Array.isArray(allAgents) ? allAgents : [];
  const active = list.filter((a) => {
    if (!a || !a.id) return false;
    const status = String(a.status || 'ACTIVE').trim().toUpperCase();
    return status === 'ACTIVE';
  });

  const cleanRequested = Array.isArray(requestedIds)
    ? [...new Set(requestedIds.map((id) => String(id || '').trim()).filter(Boolean))]
    : [];

  if (cleanRequested.length > 0) {
    const byId = new Map(active.map((a) => [String(a.id), a]));
    return cleanRequested.map((id) => byId.get(id)).filter(Boolean);
  }

  const wantsCustomerBots = CUSTOMER_GOAL_HINT.test(String(goal || ''));
  const operational = active.filter((a) => !CUSTOMER_ONLY_ROLES.has(normalizeRole(a.role)));
  if (wantsCustomerBots || operational.length === 0) {
    return active;
  }
  return operational;
}

/**
 * Deterministic fallback planner when AI planner is unavailable or returns invalid JSON.
 * Selects the most relevant agents by domain keywords and wires Stage 1 -> Stage 2 dependencies.
 */
function buildDeterministicPlan(goal, candidates, requestedIds = [], maxAgents = 4) {
  const list = Array.isArray(candidates) ? candidates : [];
  if (list.length === 0) return { rationale: '', tasks: [] };

  const text = String(goal || '').toLowerCase();
  const explicit = Array.isArray(requestedIds) && requestedIds.length > 0;

  let chosen;
  if (explicit) {
    chosen = list;
  } else {
    const scored = list.map((agent, idx) => {
      const role = normalizeRole(agent.role);
      const keywords = ROLE_KEYWORDS[role] || [];
      let score = 0;
      for (const kw of keywords) {
        if (text.includes(kw.toLowerCase())) score += 3;
      }
      const nameAndDesc = `${agent.name || ''} ${agent.description || ''}`.toLowerCase();
      for (const token of text.split(/\s+/).filter((w) => w.length >= 3).slice(0, 20)) {
        if (nameAndDesc.includes(token)) score += 1;
      }
      const agentTools = Array.isArray(agent.allowed_tools || agent.allowedTools || agent.tools)
        ? (agent.allowed_tools || agent.allowedTools || agent.tools)
        : [];
      for (const toolName of agentTools.slice(0, 15)) {
        for (const seg of String(toolName || '').toLowerCase().split('_')) {
          if (seg.length >= 4 && text.includes(seg)) score += 1;
        }
      }
      if (role === 'STORE_MANAGER' || role === 'CEO') score += 0.5;
      return { agent, score, idx };
    });

    const matched = scored.filter((s) => s.score >= 3).sort((a, b) => b.score - a.score || a.idx - b.idx);
    if (matched.length > 0) {
      chosen = matched.slice(0, maxAgents).map((s) => s.agent);
    } else {
      // Pick diverse roles rather than arbitrary newest rows
      const seenRoles = new Set();
      chosen = [];
      for (const item of scored.sort((a, b) => b.score - a.score || a.idx - b.idx)) {
        const r = normalizeRole(item.agent.role) || item.agent.id;
        if (seenRoles.has(r) && list.length > maxAgents) continue;
        seenRoles.add(r);
        chosen.push(item.agent);
        if (chosen.length >= Math.min(maxAgents, 3)) break;
      }
    }
  }

  const stage1Ids = chosen
    .filter((a) => STAGE_1_DATA_ROLES.has(normalizeRole(a.role)))
    .map((a) => String(a.id));

  const tasks = chosen.map((agent) => {
    const aid = String(agent.id);
    const role = normalizeRole(agent.role);
    const subtaskFn = ROLE_SUBTASK_TEMPLATES[role];
    const rawSubtask = subtaskFn ? subtaskFn(goal) : `قدّم مساهمتك العملية ضمن تخصصك (${agent.name}) لتحقيق الهدف: ${goal}`;
    const subtask = String(rawSubtask).slice(0, 4000);
    const dependsOn =
      STAGE_2_ACTION_ROLES.has(role) && stage1Ids.length > 0
        ? stage1Ids.filter((depId) => depId !== aid)
        : [];

    return {
      id: `agent_${aid}`,
      agentId: aid,
      agentName: String(agent.name || aid),
      role,
      title: `مهمة ${agent.name || aid}`,
      subtask,
      dependsOn,
      status: 'pending',
    };
  });

  const rationale = explicit
    ? `تم توزيع الهدف على ${tasks.length} وكلاء محددين بناءً على اختيارك مع ترتيب الاعتماديات تلقائيًا.`
    : `تم اختيار ${tasks.length} وكلاء الأنسب للهدف حسب التخصص وتوزيع التنفيذ على موجات متوازية.`;

  return { rationale, tasks };
}

/**
 * Topological wave scheduler: groups independent tasks to run in parallel
 * while preserving upstream dependencies. Safely breaks any cycles.
 */
function buildExecutionWaves(tasks) {
  const list = Array.isArray(tasks) ? tasks : [];
  if (list.length === 0) return [];

  const validIds = new Set(list.map((t) => String(t.agentId)));
  const remaining = new Map(
    list.map((t) => [
      String(t.agentId),
      {
        ...t,
        agentId: String(t.agentId),
        dependsOn: [...new Set((t.dependsOn || []).map(String).filter((d) => validIds.has(d) && d !== String(t.agentId)))],
      },
    ]),
  );

  const completed = new Set();
  const waves = [];

  while (remaining.size > 0) {
    const ready = [];
    for (const task of remaining.values()) {
      if (task.dependsOn.every((dep) => completed.has(dep))) {
        ready.push(task);
      }
    }

    if (ready.length === 0) {
      // Break any cycle by scheduling the remaining task with fewest unresolved dependencies
      const sorted = [...remaining.values()].sort(
        (a, b) =>
          a.dependsOn.filter((d) => !completed.has(d)).length -
          b.dependsOn.filter((d) => !completed.has(d)).length,
      );
      const fallbackTask = { ...sorted[0], dependsOn: sorted[0].dependsOn.filter((d) => completed.has(d)) };
      ready.push(fallbackTask);
    }

    const waveIdx = waves.length + 1;
    waves.push(ready.map((t) => ({ ...t, wave: waveIdx })));
    for (const t of ready) {
      remaining.delete(t.agentId);
      completed.add(t.agentId);
    }
  }

  return waves;
}

/**
 * Extract real approval drafts from ALL sources returned by Python ai-service:
 * - live `approval_required` SSE frames
 * - `run_finished.tool_calls` entries with `draft_id` or `status === 'awaiting_approval'`
 * - top-level `draft_id` / legacy `drafts` array
 */
function extractDraftsFromOutcome({
  toolCalls = [],
  draftId = null,
  legacyDrafts = [],
  streamedDrafts = [],
  agentId,
  agentName,
  threadId,
}) {
  const byId = new Map();

  const register = (raw) => {
    if (!raw || typeof raw !== 'object') return;
    const id = String(raw.draft_id || raw.draftId || raw.id || '').trim();
    if (!id) return;
    const actionType = String(raw.action_type || raw.tool || raw.name || '').trim();
    const actionArgs =
      raw.action_args && typeof raw.action_args === 'object'
        ? raw.action_args
        : raw.args && typeof raw.args === 'object'
          ? raw.args
          : raw.arguments && typeof raw.arguments === 'object'
            ? raw.arguments
            : {};

    const prev = byId.get(id);
    const rawStatus = String(raw.status || '').trim().toLowerCase();
    let normalizedStatus = 'pending';
    if (['approved', 'executed', 'completed'].includes(rawStatus)) {
      normalizedStatus = 'approved';
    } else if (['rejected', 'cancelled', 'expired'].includes(rawStatus)) {
      normalizedStatus = 'rejected';
    } else if (['failed', 'error'].includes(rawStatus)) {
      normalizedStatus = 'failed';
    } else if (prev?.status && prev.status !== 'pending') {
      normalizedStatus = prev.status;
    }

    byId.set(id, {
      id,
      draftId: id,
      tool: actionType || prev?.tool || 'إجراء',
      action_type: actionType || prev?.action_type || 'إجراء',
      action_args: Object.keys(actionArgs).length > 0 ? actionArgs : prev?.action_args || {},
      agentId: String(raw.agentId || agentId || prev?.agentId || ''),
      agentName: String(raw.agentName || agentName || prev?.agentName || ''),
      threadId: String(raw.threadId || threadId || prev?.threadId || ''),
      status: normalizedStatus,
    });
  };

  if (Array.isArray(streamedDrafts)) {
    for (const d of streamedDrafts) register(d);
  }
  if (Array.isArray(legacyDrafts)) {
    for (const d of legacyDrafts) register(d);
  }
  if (Array.isArray(toolCalls)) {
    for (const tc of toolCalls) {
      if (!tc || typeof tc !== 'object') continue;
      const st = String(tc.status || '').toLowerCase();
      if (tc.draft_id || tc.draftId || st === 'awaiting_approval') {
        register(tc);
      }
    }
  }
  if (draftId && !byId.has(String(draftId))) {
    register({ draft_id: draftId, action_type: 'إجراء يحتاج اعتماد', action_args: {} });
  }

  return [...byId.values()];
}

/**
 * Parse SSE stream from Python `/admin/agents/chat/stream` with live activity callbacks
 * and graceful fallback to non-stream `chatWithAgent`.
 */
async function runSingleAgentStream({
  companyId,
  agent,
  prompt,
  threadId,
  customerId,
  attachments,
  traceId = null,
  signal,
  onActivity,
  aiClient = aiServiceAdminClient,
}) {
  const startedAt = Date.now();
  const toolsUsed = new Set();
  const streamedDrafts = [];
  let streamedText = '';
  let finishedPayload = null;
  let streamError = null;
  let streamOpened = false;

  const tryStream = typeof aiClient.streamChatWithAgent === 'function';
  if (tryStream) {
    try {
      const response = await aiClient.streamChatWithAgent({
        companyId,
        agentId: String(agent.id),
        customerId,
        message: prompt,
        threadId,
        channel: 'dashboard',
        attachments,
        traceId,
        signal,
      });

      if (signal?.aborted) {
        return {
          stopped: true,
          summary: streamedText.trim(),
          toolsUsed: [...toolsUsed],
          toolCalls: [],
          telemetry: null,
          drafts: extractDraftsFromOutcome({
            streamedDrafts,
            agentId: agent.id,
            agentName: agent.name,
            threadId,
          }),
          durationMs: Date.now() - startedAt,
        };
      }

      // Never fall back to non-stream chatWithAgent on HTTP 4xx/429/5xx (avoids duplicate billing/execution)
      if (response && !response.ok && typeof response.status === 'number' && response.status >= 400) {
        let detail = '';
        if (typeof response.text === 'function') {
          try {
            detail = String(await response.text()).slice(0, 300);
          } catch (_) {}
        }
        const httpErr = new Error(detail || `AI service stream error (${response.status})`);
        httpErr.statusCode = response.status;
        httpErr.noFallback = true;
        throw httpErr;
      }

      const contentType = response?.headers?.get ? String(response.headers.get('content-type') || '') : '';
      if (response && response.ok && response.body && contentType.includes('text/event-stream')) {
        streamOpened = true;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        const handleFrame = (rawFrame) => {
          const dataLines = rawFrame
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (dataLines.length === 0) return;
          let evt;
          try {
            evt = JSON.parse(dataLines.join('\n'));
          } catch (_) {
            return;
          }
          if (!evt || !evt.type) return;

          if (evt.type === 'tool_call_start') {
            const toolName = String(evt.tool || evt.name || '').trim();
            if (toolName) toolsUsed.add(toolName);
            onActivity?.({ kind: 'tool_start', tool: toolName });
          } else if (evt.type === 'tool_call_end') {
            const toolName = String(evt.tool || evt.name || '').trim();
            if (toolName) toolsUsed.add(toolName);
            onActivity?.({ kind: 'tool_end', tool: toolName, status: evt.status || 'ok' });
          } else if (evt.type === 'text_delta' && typeof evt.delta === 'string') {
            streamedText = evt.replace ? evt.delta : `${streamedText}${evt.delta}`;
            onActivity?.({ kind: 'text_delta', delta: evt.delta, replace: Boolean(evt.replace) });
          } else if (evt.type === 'approval_required') {
            streamedDrafts.push(evt);
            onActivity?.({ kind: 'approval_required', tool: evt.action_type || '', draftId: evt.draft_id });
          } else if (evt.type === 'run_finished') {
            finishedPayload = evt;
          } else if (evt.type === 'run_error') {
            streamError = String(evt.error || 'تعذر توليد رد من الوكيل');
          }
        };

        const drainBuffer = () => {
          buffer = buffer.replace(/\r\n/g, '\n');
          let sep = buffer.indexOf('\n\n');
          while (sep !== -1) {
            const frame = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            if (frame.trim()) handleFrame(frame);
            sep = buffer.indexOf('\n\n');
          }
        };

        try {
          for (;;) {
            if (signal?.aborted) break;
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            drainBuffer();
          }
          buffer += decoder.decode();
          drainBuffer();
          if (buffer.trim()) handleFrame(buffer);
        } finally {
          try {
            reader.releaseLock();
          } catch (_) {}
        }

        if (signal?.aborted) {
          return {
            stopped: true,
            summary: streamedText.trim(),
            toolsUsed: [...toolsUsed],
            drafts: extractDraftsFromOutcome({
              streamedDrafts,
              agentId: agent.id,
              agentName: agent.name,
              threadId,
            }),
            durationMs: Date.now() - startedAt,
          };
        }

        if (streamError && !finishedPayload) {
          throw new Error(streamError);
        }

        if (streamOpened && !finishedPayload && !signal?.aborted) {
          throw new Error('انقطع البث المباشر للوكيل قبل استلام النتيجة النهائية (stream interrupted)');
        }

        const toolCalls = Array.isArray(finishedPayload?.tool_calls) ? finishedPayload.tool_calls : [];
        for (const tc of toolCalls) {
          const n = String(tc?.tool || tc?.name || tc?.action_type || '').trim();
          if (n) toolsUsed.add(n);
        }
        const reply = String(finishedPayload?.reply || streamedText || '').trim();
        const failed = finishedPayload?.status === 'error' || (!reply && Boolean(finishedPayload?.error));
        const drafts = extractDraftsFromOutcome({
          toolCalls,
          draftId: finishedPayload?.draft_id || null,
          streamedDrafts,
          agentId: agent.id,
          agentName: agent.name,
          threadId,
        });

        if (failed && !reply) {
          throw new Error(String(finishedPayload?.error || 'تعذر إكمال مساهمة هذا الوكيل'));
        }

        return {
          stopped: false,
          failed,
          error: failed ? String(finishedPayload?.error || '') : null,
          summary: reply || 'تمت المراجعة.',
          toolsUsed: [...toolsUsed],
          toolCalls,
          telemetry: finishedPayload?.telemetry || finishedPayload?.usage || null,
          drafts,
          durationMs: Date.now() - startedAt,
        };
      }
    } catch (err) {
      if (signal?.aborted) {
        return {
          stopped: true,
          summary: streamedText.trim(),
          toolsUsed: [...toolsUsed],
          toolCalls: [],
          telemetry: null,
          drafts: extractDraftsFromOutcome({
            streamedDrafts,
            agentId: agent.id,
            agentName: agent.name,
            threadId,
          }),
          durationMs: Date.now() - startedAt,
        };
      }
      // Never re-run the agent non-streaming if the SSE stream already opened, failed with HTTP 4xx/5xx, or produced an outcome/error
      if (
        err?.noFallback ||
        (typeof err?.statusCode === 'number' && err.statusCode >= 400) ||
        streamOpened ||
        streamError ||
        finishedPayload ||
        typeof aiClient.chatWithAgent !== 'function'
      ) {
        throw err;
      }
    }
  }

  // Non-streaming fallback path
  const outcome = await aiClient.chatWithAgent({
    companyId,
    agentId: String(agent.id),
    customerId,
    message: prompt,
    threadId,
    channel: 'dashboard',
    attachments,
    traceId,
    signal,
  });
  const toolCalls = Array.isArray(outcome?.tool_calls) ? outcome.tool_calls : [];
  for (const tc of toolCalls) {
    const n = String(tc?.tool || tc?.name || tc?.action_type || '').trim();
    if (n) toolsUsed.add(n);
  }
  const reply = String(outcome?.reply || outcome?.response || '').trim();
  const failed = outcome?.status === 'error';
  if (failed && !reply) {
    throw new Error(String(outcome?.error || 'تعذر إكمال مساهمة هذا الوكيل'));
  }

  return {
    stopped: false,
    failed,
    error: failed ? String(outcome?.error || '') : null,
    summary: reply || 'تمت المراجعة.',
    toolsUsed: [...toolsUsed],
    toolCalls,
    telemetry: outcome?.telemetry || outcome?.usage || null,
    drafts: extractDraftsFromOutcome({
      toolCalls,
      draftId: outcome?.draft_id || null,
      legacyDrafts: outcome?.drafts || [],
      agentId: agent.id,
      agentName: agent.name,
      threadId,
    }),
    durationMs: Date.now() - startedAt,
  };
}

/**
 * Deterministic executive summary fallback if AI synthesizer is unavailable.
 */
function buildFallbackSynthesis(goal, contributions = [], drafts = []) {
  const succeeded = contributions.filter((c) => !c.failed);
  const failed = contributions.filter((c) => c.failed);
  const lines = [`### ملخص خطة الفريق`, `**الهدف:** ${goal}`, ''];

  if (succeeded.length > 0) {
    lines.push('**أبرز مخرجات الوكلاء:**');
    for (const c of succeeded) {
      const firstLines = String(c.summary || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(' — ');
      lines.push(`- **${c.agentName}**: ${firstLines.slice(0, 280)}`);
    }
  }

  const conflicts = [];
  if (failed.length > 0) {
    conflicts.push(
      `لم يكتمل تنفيذ ${failed.map((f) => f.agentName).join('، ')} — يمكنك إعادة تشغيل الوكيل المتعثر فقط دون إعادة الجولة كاملة.`,
    );
  }

  const nextSteps = [];
  if (drafts.length > 0) {
    nextSteps.push(`مراجعة واعتماد ${drafts.length} إجراء جاهز في حزمة الاعتمادات أسفل التقرير.`);
  }
  if (failed.length > 0) {
    nextSteps.push('إعادة تشغيل الوكلاء الذين تعذر إكمال مساهمتهم لاستكمال الصورة الكاملة.');
  }
  if (nextSteps.length === 0) {
    nextSteps.push('يمكنك إرسال توجيه متابعة لتعديل أي بند أو الانتقال لشات أي وكيل للتنفيذ التفصيلي.');
  }

  return {
    summary: lines.join('\n'),
    conflicts,
    nextSteps,
  };
}

function buildWorkerPrompt({ goal, agent, subtask, upstreamContributions, blackboard, previousContext, documentContext }) {
  const parts = [
    `[غرفة الفريق — دورك: ${agent.name}${agent.role ? ` (${agent.role})` : ''}]`,
    `الهدف العام للمدير: ${goal}`,
    `مهمتك الفرعية المحددة: ${subtask}`,
  ];

  if (documentContext) {
    parts.push(`\n[مرفقات البيانات والملفات المرفوعة من المدير]:\n${documentContext}`);
  }

  if (previousContext) {
    parts.push(`\n[سياق جولات سابقة في نفس الغرفة]:\n${previousContext}`);
  }

  const upstreamIds = Array.isArray(upstreamContributions)
    ? upstreamContributions.map((u) => String(u.agentId)).filter(Boolean)
    : [];
  const blackboardJson = blackboard ? formatBlackboardForPrompt(blackboard, upstreamIds.length > 0 ? upstreamIds : null) : '';

  if (blackboardJson) {
    parts.push(`\n[البيانات المشتركة المهيكلة من الموجات السابقة (Blackboard JSON) — اعتمد عليها بدقة دون إعادة سحبها]:\n\`\`\`json\n${blackboardJson}\n\`\`\``);
  }

  if (Array.isArray(upstreamContributions) && upstreamContributions.length > 0) {
    const charBudget = blackboardJson ? 800 : 1500;
    const brief = upstreamContributions
      .map((u) => `• ${u.agentName} (${u.role || 'AGENT'}):\n${String(u.summary || '').slice(0, charBudget)}`)
      .join('\n\n');
    parts.push(`\n[ملخص تقارير زملائك التي يجب البناء عليها مباشرة دون إعادة العمل]:\n${brief}`);
  }

  parts.push(
    '\n[تعليمات الإخراج]: استخدم أدواتك لاستخراج الأرقام الحقيقية فقط، قدّم خلاصة عملية مركزة ومرتبة ضمن تخصصك فقط، وإذا تطلّب التنفيذ تعديلًا يحتاج موافقة المدير جهّز المسودة فورًا.',
  );

  return parts.join('\n');
}

/**
 * Validate and sanitize caller-supplied Team Room attachments (enforces strict image MIME prefix,
 * per-image 2MB cap, 4MB total cap, and strips any raw url/base64_data to prevent SSRF pass-through).
 */
function validateTeamAttachments(attachments = []) {
  if (!Array.isArray(attachments)) return { ok: true, sanitized: [] };
  if (attachments.length > 4) {
    return { ok: false, status: 400, error: 'الحد الأقصى للمرفقات هو 4 ملفات أو صور فقط' };
  }

  let totalChars = 0;
  const sanitized = [];

  for (const att of attachments) {
    if (!att || typeof att !== 'object') continue;
    const kind = String(att.type || '').trim().toLowerCase();
    const dataUrl = typeof att.data_url === 'string' ? att.data_url.trim() : '';

    if (kind === 'image' || dataUrl.startsWith('data:')) {
      if (!dataUrl) {
        // Silently drop image attachment missing data_url (never forward raw att.url / att.base64_data)
        continue;
      }
      if (!IMAGE_DATA_URL_REGEX.test(dataUrl)) {
        return {
          ok: false,
          status: 400,
          error: 'صيغة الصورة غير مدعومة — يُسمح فقط بصور PNG أو JPEG أو WebP أو GIF بصيغة base64.',
        };
      }
      if (dataUrl.length > MAX_SINGLE_IMAGE_DATA_URL_CHARS) {
        return {
          ok: false,
          status: 413,
          error: 'حجم الصورة يتجاوز الحد الأقصى المسموح (2 ميجابايت للصورة الواحدة).',
        };
      }
      totalChars += dataUrl.length;
      if (totalChars > MAX_TOTAL_ATTACHMENTS_CHARS) {
        return {
          ok: false,
          status: 413,
          error: 'الحجم الإجمالي للمرفقات يتجاوز الحد الأقصى المسموح (4 ميجابايت).',
        };
      }
      const cleanImg = {
        type: 'image',
        data_url: dataUrl,
      };
      if (typeof att.mime_type === 'string' && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(att.mime_type.trim())) {
        cleanImg.mime_type = att.mime_type.trim().toLowerCase();
      }
      if (typeof att.name === 'string' && att.name.trim()) {
        cleanImg.name = att.name.trim().slice(0, 120);
      }
      sanitized.push(cleanImg);
      continue;
    }

    if (kind === 'document' && typeof att.text === 'string' && att.text.trim()) {
      const trimmedText = att.text.trim().slice(0, 14_000);
      totalChars += trimmedText.length;
      if (totalChars > MAX_TOTAL_ATTACHMENTS_CHARS) {
        return {
          ok: false,
          status: 413,
          error: 'الحجم الإجمالي للمرفقات يتجاوز الحد الأقصى المسموح (4 ميجابايت).',
        };
      }
      sanitized.push({
        type: 'document',
        name: String(att.name || 'ملف مرفق').slice(0, 120),
        text: trimmedText,
      });
    }
  }

  return { ok: true, sanitized };
}

/**
 * Split uploaded attachments into multimodal image attachments and structured text/CSV/JSON documents.
 * Strips raw url/base64_data fields and enforces MIME + size caps defensively.
 */
function splitTeamAttachments(attachments = []) {
  const list = Array.isArray(attachments) ? attachments.slice(0, 4) : [];
  const imageAttachments = [];
  const docBlocks = [];
  let totalChars = 0;

  for (const att of list) {
    if (!att || typeof att !== 'object') continue;
    const kind = String(att.type || '').trim().toLowerCase();
    const dataUrl = typeof att.data_url === 'string' ? att.data_url.trim() : '';
    if (kind === 'image' || dataUrl.startsWith('data:image/')) {
      if (
        dataUrl &&
        IMAGE_DATA_URL_REGEX.test(dataUrl) &&
        dataUrl.length <= MAX_SINGLE_IMAGE_DATA_URL_CHARS &&
        totalChars + dataUrl.length <= MAX_TOTAL_ATTACHMENTS_CHARS
      ) {
        const cleanImg = {
          type: 'image',
          data_url: dataUrl,
          ...(typeof att.mime_type === 'string' && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(att.mime_type.trim())
            ? { mime_type: att.mime_type.trim().toLowerCase() }
            : {}),
          ...(typeof att.name === 'string' && att.name.trim() ? { name: att.name.trim().slice(0, 120) } : {}),
        };
        imageAttachments.push(cleanImg);
        totalChars += dataUrl.length;
      }
      continue;
    }
    if (kind === 'document' && typeof att.text === 'string' && att.text.trim()) {
      const name = String(att.name || 'ملف مرفق').slice(0, 120);
      const text = att.text.trim().slice(0, 14_000);
      if (totalChars + text.length <= MAX_TOTAL_ATTACHMENTS_CHARS) {
        docBlocks.push(`--- ملف: ${name} ---\n${text}`);
        totalChars += text.length;
      }
    }
  }

  return {
    imageAttachments,
    documentContext: docBlocks.join('\n\n').slice(0, 28_000),
  };
}

/**
 * Detect explicit active-agent mentions in the goal (`الوكيل «الاسم»` or `@الاسم`)
 * so follow-ups directed at specific agent(s) don't wake the entire team.
 */
function extractMentionedAgentIds(goal, activeAgents = []) {
  const text = String(goal || '');
  if (!text.trim() || !Array.isArray(activeAgents) || activeAgents.length === 0) return [];
  const lower = text.toLowerCase();
  const sorted = [...activeAgents]
    .filter((a) => a && a.id && String(a.name || '').trim().length >= 2)
    .sort((a, b) => String(b.name).trim().length - String(a.name).trim().length);

  const matched = [];
  const seen = new Set();
  for (const agent of sorted) {
    const name = String(agent.name).trim();
    const nameLower = name.toLowerCase();
    const hasStructured = lower.includes(`الوكيل «${nameLower}»`) || lower.includes(`الوكيل "${nameLower}"`);
    const escaped = nameLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const atRegex = new RegExp(`(^|\\s)@${escaped}(?=\\s|$|[،,.!?:؛])`, 'i');
    if ((hasStructured || atRegex.test(text)) && !seen.has(String(agent.id))) {
      seen.add(String(agent.id));
      matched.push(String(agent.id));
    }
  }
  return matched;
}

/**
 * Attach an SSE subscriber to an active in-flight run on THIS worker (sync fast-path, tenant-checked).
 */
function subscribeToTeamRun(companyId, runId, listener, { lastEventId = 0 } = {}) {
  if (!companyId || !runId || typeof listener !== 'function') return null;
  const active = activeRuns.get(String(runId));
  if (!active || active.companyId !== String(companyId)) return null;

  const safeSend = (type, data) => {
    try {
      listener(type, data);
    } catch (_) {}
  };

  const localRun = active.eventBus?._localRuns?.get?.(String(runId)) || null;
  const { afterSeq } = parseEventCursor(lastEventId, localRun?.epoch || 0);
  if (afterSeq > 0 && localRun && Array.isArray(localRun.events)) {
    const filtered = localRun.events.filter((evt) => evt.seq > afterSeq);
    const hasGap = filtered.length > 0 && filtered[0].seq > afterSeq + 1;
    if (!hasGap) {
      for (const evt of filtered) {
        safeSend(evt.type, evt.payload);
      }
      active.subscribers.add(listener);
      return {
        replayGap: false,
        donePromise: active.donePromise,
        unsubscribe: () => {
          active.subscribers.delete(listener);
        },
      };
    }
    // Eviction gap detected -> fall through to full state snapshot replay below
  }

  if (active.roomId) {
    safeSend('room_created', {
      roomId: active.roomId,
      runId: active.runId,
      bundleId: active.runId,
      traceId: active.traceId || null,
      title: active.title || 'غرفة الفريق',
    });
  }
  if (Array.isArray(active.plan) && active.plan.length > 0) {
    safeSend('plan_updated', {
      bundleId: active.runId,
      runId: active.runId,
      roomId: active.roomId,
      plan: active.plan.map((s) => ({ ...s })),
      rationale: active.rationale || '',
    });
  }
  for (const entry of active.contributions || []) {
    safeSend('agent_step_result', {
      bundleId: active.runId,
      runId: active.runId,
      roomId: active.roomId,
      ...entry,
      drafts: [],
    });
  }
  if (active.blackboard && Object.keys(active.blackboard).length > 0) {
    safeSend('blackboard_updated', {
      bundleId: active.runId,
      runId: active.runId,
      roomId: active.roomId,
      blackboard: active.blackboard,
    });
  }
  for (const wd of active.waveDecisions || []) {
    safeSend('wave_decision', {
      bundleId: active.runId,
      runId: active.runId,
      roomId: active.roomId,
      ...wd,
    });
  }
  if (active.telemetry) {
    safeSend('budget_updated', {
      bundleId: active.runId,
      runId: active.runId,
      roomId: active.roomId,
      telemetry: sanitizeTelemetryForEmit(active.telemetry),
    });
  }
  for (const act of Object.values(active.liveActivities || {})) {
    if (act.activeTool) {
      safeSend('agent_activity', {
        bundleId: active.runId,
        runId: active.runId,
        roomId: active.roomId,
        agentId: act.agentId,
        agentName: act.agentName,
        ...(act.isVerification ? { isVerification: true } : {}),
        kind: 'tool_start',
        tool: act.activeTool,
      });
    }
    if (act.streamText) {
      safeSend('agent_activity', {
        bundleId: active.runId,
        runId: active.runId,
        roomId: active.roomId,
        agentId: act.agentId,
        agentName: act.agentName,
        ...(act.isVerification ? { isVerification: true } : {}),
        kind: 'text_delta',
        delta: act.streamText,
        replace: true,
      });
    }
  }
  if (active.liveSynthesis) {
    safeSend('synthesis_delta', {
      bundleId: active.runId,
      runId: active.runId,
      roomId: active.roomId,
      delta: active.liveSynthesis,
      replace: true,
    });
  }
  if (Array.isArray(active.drafts) && active.drafts.length > 0) {
    safeSend('approval_bundle_created', {
      bundleId: active.runId,
      runId: active.runId,
      roomId: active.roomId,
      drafts: active.drafts,
    });
  }

  active.subscribers.add(listener);
  return {
    donePromise: active.donePromise,
    unsubscribe: () => {
      active.subscribers.delete(listener);
    },
  };
}

/**
 * Distributed SSE subscription: checks local activeRuns first, then attaches cross-worker via Redis Streams/PubSub.
 */
async function subscribeToTeamRunDistributed(companyId, runId, listener, { lastEventId = 0, eventBus = defaultEventBus } = {}) {
  const local = subscribeToTeamRun(companyId, runId, listener, { lastEventId });
  if (local) return local;
  if (!eventBus || typeof eventBus.subscribeRun !== 'function') return null;
  return eventBus.subscribeRun(companyId, runId, { lastEventId, onEvent: listener });
}

async function stopTeamRun(companyId, runId, { eventBus = defaultEventBus, store = null } = {}) {
  if (!companyId || !runId) return { stopped: false };
  const id = String(runId);
  const active = activeRuns.get(id);
  if (active) {
    if (active.companyId !== String(companyId)) {
      return { stopped: false };
    }
    active.stopped = true;
    try {
      active.abortController.abort();
    } catch (_) {}

    const stopCalls = [...active.activeThreads].map((threadId) =>
      aiServiceAdminClient.stopAgentChat({ companyId, threadId }).catch(() => null),
    );
    await Promise.allSettled(stopCalls);
    // Notify bus too so any remote subscribers observe cleanly
    await eventBus?.requestStop?.(companyId, id).catch(() => null);
    return { stopped: true, cancelledThreads: active.activeThreads.size };
  }

  // Cross-worker stop via Redis Pub/Sub (PM2 instances: 2)
  if (eventBus && typeof eventBus.requestStop === 'function') {
    const remoteRes = await eventBus.requestStop(companyId, id).catch(() => ({ stopped: false }));
    if (remoteRes?.stopped) {
      return { stopped: true, cancelledThreads: 0, remote: true };
    }
  }

  // Allow stopping paused awaiting_approval runs cleanly in DB (R2-H2)
  if (store) {
    try {
      if (typeof store.stopAwaitingApprovalRun === 'function') {
        const stoppedRun = await store.stopAwaitingApprovalRun(companyId, id);
        if (stoppedRun) {
          await eventBus?.updateRunMetaStatus?.(id, 'stopped').catch(() => null);
          return { stopped: true, cancelledThreads: 0, wasAwaitingApproval: true };
        }
      } else if (typeof store.getRun === 'function' && typeof store.updateRun === 'function') {
        const existing = await store.getRun(companyId, id);
        if (existing && existing.status === 'awaiting_approval') {
          await store.updateRun(companyId, id, { status: 'stopped' });
          await eventBus?.updateRunMetaStatus?.(id, 'stopped').catch(() => null);
          return { stopped: true, cancelledThreads: 0, wasAwaitingApproval: true };
        }
      }
    } catch (_) {}
  }

  return { stopped: false };
}

/**
 * Main streaming orchestration entrypoint (Team Room v4).
 */
async function runTeamOrchestration({
  companyId,
  userId = null,
  goal,
  agentIds = [],
  roomId = null,
  mode = 'execute', // 'execute' | 'plan'
  peerReview = undefined,
  effort = null,
  budgetTokens = null,
  pauseForApprovals = undefined,
  approvedPlan = null,
  clientRunId = null,
  resumeRunId = null,
  resumeCheckpointRunId = null,
  retryRunId = null,
  retryAgentId = null,
  attachments = [],
  emit: rawEmit,
  signal,
  deps = {},
}) {
  const aiClient = deps.aiClient || aiServiceAdminClient;
  const sdkClient = deps.aiSdkClient || aiSdkClient;
  const store = deps.store || teamRoomSessionService;
  const eventBus = deps.eventBus || defaultEventBus;
  const { imageAttachments, documentContext } = splitTeamAttachments(attachments);

  const safePersist = async (fn) => {
    try {
      return await fn();
    } catch (err) {
      const code = String(err?.code || err?.meta?.code || '');
      if (code === '23505' || code === 'RUN_ID_CONFLICT') {
        const conflictErr = new Error('معرّف الجولة مستخدم بالفعل — أعد المحاولة.');
        conflictErr.code = 'RUN_ID_CONFLICT';
        throw conflictErr;
      }
      console.warn('[TeamRoom] persistence skipped:', err?.message || err);
      return null;
    }
  };

  // Strictly serialized per-run DB write queue so mid-wave updates never race checkpoint/final saves
  let persistChain = Promise.resolve();
  const enqueuePersist = (fn) => {
    persistChain = persistChain
      .then(() => safePersist(fn))
      .catch(() => null);
    return persistChain;
  };
  const flushPersists = () => persistChain;

  if (retryRunId && !retryAgentId) {
    rawEmit('team_error', {
      bundleId: retryRunId,
      runId: retryRunId,
      error: 'يجب تحديد الوكيل المطلوب إعادة تشغيله (retryAgentId).',
    });
    return;
  }

  // Verify ownership of resumeRunId / resumeCheckpointRunId / retryRunId before accepting caller runId
  const rawResumeRun = resumeRunId ? await safePersist(() => store.getRun(companyId, resumeRunId)) : null;
  const verifiedResumeRun =
    rawResumeRun && (rawResumeRun.status === 'awaiting_plan' || rawResumeRun.status === 'planning')
      ? rawResumeRun
      : null;

  if (resumeRunId && !verifiedResumeRun) {
    rawEmit('team_error', {
      bundleId: resumeRunId,
      runId: resumeRunId,
      error: 'الخطة المطلوب استئنافها غير موجودة أو قيد التشغيل بالفعل.',
    });
    return;
  }

  const rawCheckpointRun = resumeCheckpointRunId
    ? await safePersist(() => store.getRun(companyId, resumeCheckpointRunId))
    : null;
  const verifiedCheckpointRun =
    rawCheckpointRun && rawCheckpointRun.status === 'awaiting_approval' ? rawCheckpointRun : null;

  if (resumeCheckpointRunId && !verifiedCheckpointRun) {
    rawEmit('team_error', {
      bundleId: resumeCheckpointRunId,
      runId: resumeCheckpointRunId,
      error: 'نقطة التوقف المطلوب استكمالها غير موجودة أو تم استكمالها بالفعل.',
    });
    return;
  }

  // Only load existingRetryRun when BOTH retryRunId and retryAgentId are present
  const existingRetryRun =
    retryRunId && retryAgentId ? await safePersist(() => store.getRun(companyId, retryRunId)) : null;

  if (retryRunId && retryAgentId && !existingRetryRun) {
    rawEmit('team_error', {
      bundleId: retryRunId,
      runId: retryRunId,
      error: 'الجولة المطلوب إعادة تشغيل الوكيل فيها غير موجودة أو لا تنتمي لهذه الشركة.',
    });
    return;
  }

  // R2-H8: Never allow single-agent retry on active, planning, awaiting_plan, or awaiting_approval runs
  if (
    existingRetryRun &&
    !RETRYABLE_RUN_STATUSES.includes(String(existingRetryRun.status || '').trim().toLowerCase())
  ) {
    rawEmit('team_error', {
      bundleId: existingRetryRun.id,
      runId: existingRetryRun.id,
      error: 'لا يمكن إعادة تشغيل وكيل لجولة لا تزال قيد التشغيل أو بانتظار اعتماد خطة أو نقطة توقف.',
    });
    return;
  }

  const cappedAgentIds = Array.isArray(agentIds) ? agentIds.map(String).filter(Boolean).slice(0, 8) : [];

  let validatedClientRunId = null;
  if (clientRunId && !verifiedCheckpointRun && !verifiedResumeRun && !existingRetryRun) {
    const cleanClientId = String(clientRunId).trim();
    if (!CLIENT_RUN_ID_REGEX.test(cleanClientId)) {
      rawEmit('team_error', {
        bundleId: cleanClientId,
        runId: cleanClientId,
        error: 'صيغة معرّف الجولة (clientRunId) غير صالحة.',
      });
      return;
    }
    const existsGlobally =
      typeof store.runIdExists === 'function'
        ? await safePersist(() => store.runIdExists(cleanClientId))
        : false;
    const existingDbRun = !existsGlobally
      ? await safePersist(() => store.getRun?.(companyId, cleanClientId))
      : null;
    const existingBusMeta = await eventBus?.getRunMeta?.(cleanClientId).catch(() => null);
    if (activeRuns.has(cleanClientId) || existsGlobally || existingDbRun || existingBusMeta) {
      rawEmit('team_error', {
        bundleId: cleanClientId,
        runId: cleanClientId,
        error: 'معرّف الجولة مستخدم بالفعل — أعد المحاولة.',
      });
      return;
    }
    validatedClientRunId = cleanClientId;
  }

  const runId =
    (verifiedCheckpointRun ? verifiedCheckpointRun.id : null) ||
    (verifiedResumeRun ? verifiedResumeRun.id : null) ||
    (existingRetryRun ? existingRetryRun.id : null) ||
    validatedClientRunId ||
    `run_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const bundleId = runId;
  const traceId =
    verifiedCheckpointRun?.traceId ||
    verifiedResumeRun?.traceId ||
    existingRetryRun?.traceId ||
    `tr_team_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

  if (activeRuns.has(runId)) {
    rawEmit('team_error', { bundleId, runId, traceId, error: 'هذه الجولة قيد التشغيل بالفعل — انتظر انتهاءها أو أوقفها أولًا.' });
    return;
  }

  // Acquire distributed lock before execution / claim to prevent cross-worker double execution (C3)
  let lockAcquired = false;
  let lockRenewTimer = null;
  if (typeof eventBus?.acquireRunLock === 'function') {
    lockAcquired = await eventBus.acquireRunLock(runId, 600).catch(() => false);
    if (!lockAcquired) {
      rawEmit('team_error', {
        bundleId,
        runId,
        traceId,
        error: 'هذه الجولة قيد التشغيل بالفعل على خادم آخر — انتظر انتهاءها أو أوقفها أولًا.',
      });
      return;
    }
    // R2-H8: Periodically renew distributed lock while the run is actively executing
    if (typeof eventBus.renewRunLock === 'function') {
      lockRenewTimer = setInterval(() => {
        if (!lockAcquired) return;
        eventBus.renewRunLock(runId, 600).catch(() => {});
      }, 200_000);
      lockRenewTimer.unref?.();
    }
  }

  const releaseLockSafe = async () => {
    if (lockRenewTimer) {
      clearInterval(lockRenewTimer);
      lockRenewTimer = null;
    }
    if (!lockAcquired) return;
    lockAcquired = false;
    if (typeof eventBus?.releaseRunLock === 'function') {
      await eventBus.releaseRunLock(runId).catch(() => {});
    }
  };

  // Atomically claim DB state for plan/checkpoint/retry resume so two workers can never double-execute (C3 / R2-H8)
  let claimedFromStatus = null;
  let runFinalized = false;

  if (verifiedResumeRun && typeof store.claimRunForExecution === 'function') {
    const prevStatus = verifiedResumeRun.status || 'awaiting_plan';
    const claimed = await safePersist(() => store.claimRunForExecution(companyId, runId, ['awaiting_plan']));
    if (!claimed) {
      await releaseLockSafe();
      rawEmit('team_error', {
        bundleId,
        runId,
        traceId,
        error: 'تعذر استئناف الخطة — تم استئنافها أو تعديلها بالفعل في جلسة أخرى.',
      });
      return;
    }
    claimedFromStatus = prevStatus;
  }
  if (verifiedCheckpointRun && typeof store.claimRunForExecution === 'function') {
    const claimed = await safePersist(() => store.claimRunForExecution(companyId, runId, ['awaiting_approval']));
    if (!claimed) {
      await releaseLockSafe();
      rawEmit('team_error', {
        bundleId,
        runId,
        traceId,
        error: 'نقطة التوقف المطلوب استكمالها قيد التشغيل بالفعل أو تم استكمالها.',
      });
      return;
    }
    claimedFromStatus = 'awaiting_approval';
  }
  if (existingRetryRun && typeof store.claimRunForExecution === 'function') {
    const prevStatus = existingRetryRun.status || 'completed';
    const claimed = await safePersist(() =>
      store.claimRunForExecution(companyId, runId, RETRYABLE_RUN_STATUSES),
    );
    if (!claimed) {
      await releaseLockSafe();
      rawEmit('team_error', {
        bundleId,
        runId,
        traceId,
        error: 'تعذر بدء إعادة تشغيل الوكيل — الجولة قيد التشغيل بالفعل أو تغيرت حالتها.',
      });
      return;
    }
    claimedFromStatus = prevStatus;
  }

  const revertClaimedStatusIfNeeded = async () => {
    if (!claimedFromStatus || runFinalized) return;
    const statusToRestore = claimedFromStatus;
    claimedFromStatus = null;
    await flushPersists();
    await safePersist(() => store.updateRun(companyId, runId, { status: statusToRestore }));
    await eventBus?.updateRunMetaStatus?.(runId, statusToRestore).catch(() => null);
  };

  const snapshotPlan = () => planSteps.map((s) => ({ ...s }));
  const dedupeDraftList = (list) => {
    const out = [];
    const seen = new Set();
    for (const d of list || []) {
      const key = String(d?.id || d?.draftId || '');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(d);
    }
    return out;
  };
  const abortController = new AbortController();

  const onExternalAbort = () => {
    abortController.abort();
    void stopTeamRun(companyId, runId, { eventBus });
  };
  if (signal) {
    if (signal.aborted) abortController.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let resolveDone;
  const donePromise = new Promise((resolve) => {
    resolveDone = resolve;
  });

  const runState = {
    companyId: String(companyId),
    runId,
    traceId,
    roomId: roomId || null,
    title: '',
    rationale: '',
    plan: [],
    contributions: [],
    drafts: [],
    blackboard: createEmptyBlackboard(),
    telemetry: null,
    waveDecisions: [],
    liveActivities: {},
    liveSynthesis: '',
    subscribers: new Set(),
    eventBus,
    donePromise,
    resolveDone,
    abortController,
    activeThreads: new Set(),
    stopped: false,
  };
  activeRuns.set(runId, runState);

  let cleanupRemoteStop = null;
  let currentRoom = null;
  let planSteps = [];
  let contributions = [];
  let drafts = [];
  let rationale = '';
  let blackboard = createEmptyBlackboard();
  let waveDecisions = [];
  let telemetry = createRunTelemetry({ traceId, effort: effort || 'standard', budgetTokens: budgetTokens || 60_000 });
  let resolvedRoomId = roomId || `room_${Date.now()}`;

  // Restore saved run options on checkpoint resume when omitted by caller
  const savedCheckpointOptions = verifiedCheckpointRun?.telemetry?.runOptions || {};
  let effectivePauseForApprovals =
    pauseForApprovals !== undefined
      ? Boolean(pauseForApprovals)
      : Boolean(verifiedCheckpointRun ? savedCheckpointOptions.pauseForApprovals : false);
  let effectivePeerReview =
    peerReview !== undefined
      ? Boolean(peerReview)
      : Boolean(verifiedCheckpointRun ? savedCheckpointOptions.peerReview : false);
  let effectiveDocumentContext =
    documentContext || (verifiedCheckpointRun && typeof savedCheckpointOptions.documentContext === 'string'
      ? savedCheckpointOptions.documentContext
      : '');

  const emit = (type, data = {}) => {
    const payload = { ...data, traceId };
    // M4: Strip bulky runOptions.documentContext from all emitted SSE telemetry payloads
    if (payload.telemetry && typeof payload.telemetry === 'object') {
      payload.telemetry = sanitizeTelemetryForEmit(payload.telemetry);
    }
    if (type === 'room_created') {
      runState.roomId = payload.roomId || runState.roomId;
      runState.title = payload.title || runState.title;
    } else if (type === 'plan_updated' || type === 'plan_ready') {
      if (Array.isArray(payload.plan)) runState.plan = payload.plan.map((s) => ({ ...s }));
      if (typeof payload.rationale === 'string') runState.rationale = payload.rationale;
    } else if (type === 'agent_activity' && payload.agentId) {
      const actKey = payload.isVerification ? `${payload.agentId}_verify` : String(payload.agentId);
      const cur = runState.liveActivities[actKey] || {
        agentId: payload.agentId,
        agentName: payload.agentName || payload.agentId,
        isVerification: Boolean(payload.isVerification),
        activeTool: null,
        streamText: '',
      };
      if (payload.kind === 'tool_start') cur.activeTool = payload.tool || null;
      else if (payload.kind === 'tool_end') cur.activeTool = null;
      else if (payload.kind === 'text_delta' && typeof payload.delta === 'string') {
        cur.streamText = payload.replace ? payload.delta : `${cur.streamText}${payload.delta}`;
      }
      runState.liveActivities[actKey] = cur;
    } else if (type === 'agent_step_result' && payload.agentId) {
      runState.contributions = [
        ...runState.contributions.filter((c) => String(c.agentId) !== String(payload.agentId) || Boolean(payload.isVerification)),
        {
          agentId: payload.agentId,
          agentName: payload.agentName,
          role: payload.role,
          subtask: payload.subtask,
          summary: payload.summary,
          failed: payload.failed,
          stopped: payload.stopped,
          error: payload.error,
          toolsUsed: payload.toolsUsed,
          durationMs: payload.durationMs,
          threadId: payload.threadId,
          ...(payload.isVerification ? { isVerification: true } : {}),
        },
      ];
      delete runState.liveActivities[payload.isVerification ? `${payload.agentId}_verify` : String(payload.agentId)];
    } else if (type === 'blackboard_updated' && payload.blackboard) {
      runState.blackboard = payload.blackboard;
    } else if (type === 'wave_decision') {
      runState.waveDecisions = [...runState.waveDecisions, payload];
    } else if (type === 'budget_updated' && payload.telemetry) {
      runState.telemetry = payload.telemetry;
    } else if (type === 'synthesis_delta' && typeof payload.delta === 'string') {
      runState.liveSynthesis = payload.replace ? payload.delta : `${runState.liveSynthesis}${payload.delta}`;
    } else if (type === 'synthesis_result') {
      runState.liveSynthesis = '';
    } else if (type === 'approval_bundle_created' && Array.isArray(payload.drafts)) {
      runState.drafts = payload.drafts;
    }

    const published = eventBus?.publishEvent?.(runId, type, { ...payload, companyId: String(companyId) });
    const stamped =
      published && published.eventId
        ? { ...payload, eventId: published.eventId, seq: published.seq, epoch: published.epoch }
        : published && published.epoch
          ? { ...payload, epoch: published.epoch }
          : payload;

    try {
      rawEmit(type, stamped);
    } catch (_) {}
    for (const sub of [...runState.subscribers]) {
      try {
        sub(type, stamped);
      } catch (_) {
        runState.subscribers.delete(sub);
      }
    }
  };

  /**
   * Reconcile in-memory pending drafts against persisted DB decisions and (when configured)
   * authoritative AI Service draft state so mid-run approvals or Trust-Policy auto-approvals
   * are never overwritten back to 'pending' or cause false checkpoint pauses (R2-H4).
   */
  const reconcileDraftStatuses = async (draftList) => {
    if (!Array.isArray(draftList) || draftList.length === 0) return draftList;
    const hasPending = draftList.some((d) => !d?.status || d.status === 'pending');
    if (!hasPending) return draftList;

    const dbRun = typeof store.getRun === 'function' ? await safePersist(() => store.getRun(companyId, runId)) : null;
    const dbById = new Map(
      (Array.isArray(dbRun?.drafts) ? dbRun.drafts : [])
        .map((d) => [String(d?.id || d?.draftId || ''), d])
        .filter(([k]) => Boolean(k)),
    );

    const canQueryRemote =
      typeof sdkClient?.getDraft === 'function' &&
      (Boolean(deps.aiSdkClient) || Boolean(process.env.AI_SERVICE_TOKEN || process.env.MAXP_SERVICE_TOKEN));

    return Promise.all(
      draftList.map(async (d) => {
        const id = String(d?.id || d?.draftId || '');
        if (!id || (d.status && d.status !== 'pending')) return d;

        const dbMatch = dbById.get(id);
        if (dbMatch && dbMatch.status && dbMatch.status !== 'pending') {
          return {
            ...d,
            status: dbMatch.status,
            ...(dbMatch.decidedBy != null ? { decidedBy: dbMatch.decidedBy } : {}),
            ...(dbMatch.decidedAt != null ? { decidedAt: dbMatch.decidedAt } : {}),
            ...(dbMatch.decisionNote != null ? { decisionNote: dbMatch.decisionNote } : {}),
            ...(dbMatch.note != null ? { note: dbMatch.note } : {}),
          };
        }

        if (canQueryRemote) {
          const remote = await sdkClient.getDraft({ companyId, draftId: id }).catch(() => null);
          const remoteStatus = String(remote?.status || '').trim().toLowerCase();
          if (['approved', 'executing', 'completed', 'executed'].includes(remoteStatus)) {
            return {
              ...d,
              status: 'approved',
              ...(remote?.decided_by || remote?.decidedBy ? { decidedBy: remote.decided_by || remote.decidedBy } : {}),
              ...(remote?.decided_at || remote?.decidedAt ? { decidedAt: remote.decided_at || remote.decidedAt } : {}),
            };
          }
          if (['rejected', 'cancelled', 'expired'].includes(remoteStatus)) {
            return { ...d, status: 'rejected' };
          }
          if (['failed', 'error'].includes(remoteStatus)) {
            return { ...d, status: 'failed' };
          }
        }
        return d;
      }),
    );
  };

  try {
    await eventBus?.registerRun?.(runId, companyId, { traceId, roomId: roomId || null }).catch(() => null);
    cleanupRemoteStop =
      (await eventBus?.onStopSignal?.(runId, () => {
        runState.stopped = true;
        try {
          abortController.abort();
        } catch (_) {}
        for (const threadId of [...runState.activeThreads]) {
          aiClient.stopAgentChat?.({ companyId, threadId }).catch(() => null);
        }
      }).catch(() => null)) || null;
    // 1. Load or create room + previous context (prefer authoritative run.roomId over caller roomId)
    const authoritativeRoomId =
      verifiedCheckpointRun?.roomId || existingRetryRun?.roomId || verifiedResumeRun?.roomId || roomId;
    if (authoritativeRoomId) {
      currentRoom = await safePersist(() => store.getRoom(companyId, authoritativeRoomId));
    }
    if (!currentRoom) {
      currentRoom = await safePersist(() =>
        store.createRoom({
          companyId,
          userId,
          title: goal || verifiedCheckpointRun?.goal || existingRetryRun?.goal || verifiedResumeRun?.goal || 'غرفة فريق جديدة',
          selectedAgentIds: cappedAgentIds,
        }),
      );
    }
    resolvedRoomId = currentRoom?.id || roomId || `room_${Date.now()}`;
    // R2-H8: Include verifiedResumeRun?.goal in effectiveGoal
    const effectiveGoal = String(
      goal || verifiedCheckpointRun?.goal || verifiedResumeRun?.goal || existingRetryRun?.goal || '',
    ).trim();
    if (!effectiveGoal) {
      await revertClaimedStatusIfNeeded();
      emit('team_error', { bundleId, runId, roomId: resolvedRoomId, error: 'اكتب الهدف المطلوب من الفريق' });
      return;
    }

    emit('room_created', {
      roomId: resolvedRoomId,
      runId,
      bundleId,
      title: currentRoom?.title || effectiveGoal.slice(0, 72),
    });

    const previousContext = currentRoom ? store.buildPreviousContext(currentRoom) : '';

    // 2. Fetch ACTIVE company agents only
    const rawAgents = (await aiClient.listAgents(companyId, 'ACTIVE').catch(() => null)) || [];
    const activeById = new Map(
      rawAgents
        .filter((a) => a && a.id && String(a.status || 'ACTIVE').toUpperCase() === 'ACTIVE')
        .map((a) => [String(a.id), a]),
    );

    // Resolve Effort Preset & Token Budget Guard
    const detectedMentions = cappedAgentIds.length === 0 ? extractMentionedAgentIds(effectiveGoal, [...activeById.values()]) : [];
    const effectiveEffort = classifyGoalEffort({
      goal: effectiveGoal,
      agentIds: cappedAgentIds,
      mentionedIds: detectedMentions,
      peerReview: effectivePeerReview,
      effort: effort || verifiedCheckpointRun?.telemetry?.effort || existingRetryRun?.telemetry?.effort || null,
    });
    const effortPreset = getEffortPreset(
      effectiveEffort,
      budgetTokens || verifiedCheckpointRun?.telemetry?.budgetTokens || existingRetryRun?.telemetry?.budgetTokens || null,
    );
    const priorTelemetry = verifiedCheckpointRun?.telemetry || existingRetryRun?.telemetry || null;
    telemetry =
      priorTelemetry && typeof priorTelemetry === 'object' && priorTelemetry.traceId
        ? { ...createRunTelemetry({ traceId, effort: effortPreset.effort, budgetTokens: effortPreset.budgetTokens }), ...priorTelemetry }
        : createRunTelemetry({ traceId, effort: effortPreset.effort, budgetTokens: effortPreset.budgetTokens });
    runState.telemetry = telemetry;
    emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });

    // ── SINGLE-AGENT RETRY FLOW (v4 Parity) ──
    if (retryRunId && retryAgentId && existingRetryRun) {
      const targetAgent = activeById.get(String(retryAgentId));
      if (!targetAgent) {
        await revertClaimedStatusIfNeeded();
        emit('team_error', { bundleId, runId, roomId: resolvedRoomId, error: 'الوكيل المطلوب إعادة تشغيله غير نشط أو غير موجود.' });
        return;
      }

      planSteps = Array.isArray(existingRetryRun.plan) ? existingRetryRun.plan.map((s) => ({ ...s })) : [];
      contributions = Array.isArray(existingRetryRun.contributions)
        ? existingRetryRun.contributions.filter((c) => String(c.agentId) !== String(retryAgentId))
        : [];
      // R2-H8: Preserve already-decided (approved/rejected/failed) drafts of retryAgentId
      drafts = Array.isArray(existingRetryRun.drafts)
        ? existingRetryRun.drafts.filter(
            (d) =>
              String(d.agentId) !== String(retryAgentId) ||
              (d.status && String(d.status).trim().toLowerCase() !== 'pending'),
          )
        : [];
      rationale = existingRetryRun.rationale || '';
      waveDecisions = Array.isArray(existingRetryRun.waveDecisions) ? [...existingRetryRun.waveDecisions] : [];
      blackboard =
        existingRetryRun.blackboard && typeof existingRetryRun.blackboard === 'object' && existingRetryRun.blackboard.version
          ? {
              ...createEmptyBlackboard(),
              ...existingRetryRun.blackboard,
              entries: Array.isArray(existingRetryRun.blackboard.entries)
                ? existingRetryRun.blackboard.entries.filter((e) => String(e.agentId) !== String(retryAgentId))
                : [],
            }
          : createEmptyBlackboard();

      // M4: Hydrate runState so local reconnect snapshots during Retry include prior contributions/drafts/decisions
      runState.plan = snapshotPlan();
      runState.rationale = rationale;
      runState.contributions = contributions.map((c) => ({ ...c }));
      runState.drafts = drafts.map((d) => ({ ...d }));
      runState.waveDecisions = [...waveDecisions];
      runState.blackboard = blackboard;

      emit('blackboard_updated', { bundleId, runId, roomId: resolvedRoomId, blackboard });

      const step = planSteps.find((s) => String(s.agentId) === String(retryAgentId));
      const subtask = String(step?.subtask || effectiveGoal).slice(0, 4000);
      const upstream = contributions.filter(
        (c) => !c.failed && (!step?.dependsOn?.length || step.dependsOn.includes(String(c.agentId))),
      );

      if (step) {
        step.status = 'running';
        step.activeTool = null;
      }
      const synthStep = planSteps.find((s) => s.id === 'synthesize');
      if (synthStep) synthStep.status = 'pending';
      emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });

      const threadId = `${runId}_${targetAgent.id}_retry_${Date.now()}`;
      runState.activeThreads.add(threadId);
      const workerPrompt = buildWorkerPrompt({
        goal: effectiveGoal,
        agent: targetAgent,
        subtask,
        upstreamContributions: upstream,
        blackboard,
        previousContext,
        documentContext: effectiveDocumentContext,
      });

      try {
        const result = await runSingleAgentStream({
          companyId,
          agent: targetAgent,
          prompt: workerPrompt,
          threadId,
          customerId: userId || undefined,
          attachments: imageAttachments,
          traceId,
          signal: abortController.signal,
          aiClient,
          onActivity: (act) => {
            if (step && act.kind === 'tool_start') {
              step.activeTool = act.tool;
              emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
            } else if (step && act.kind === 'tool_end') {
              step.activeTool = null;
              emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
            }
            emit('agent_activity', {
              bundleId,
              runId,
              roomId: resolvedRoomId,
              agentId: String(targetAgent.id),
              agentName: String(targetAgent.name),
              ...act,
            });
          },
        });

        if (result.stopped) {
          if (step) {
            step.status = 'stopped';
            step.activeTool = null;
          }
          if (result.summary) {
            const partialEntry = {
              agentId: String(targetAgent.id),
              agentName: String(targetAgent.name),
              role: normalizeRole(targetAgent.role),
              subtask,
              summary: `${result.summary}\n\n_(تم إيقاف التشغيل قبل الاكتمال)_`,
              failed: false,
              stopped: true,
              toolsUsed: result.toolsUsed || [],
              durationMs: result.durationMs || 0,
              threadId,
            };
            contributions.push(partialEntry);
            emit('agent_step_result', { bundleId, runId, roomId: resolvedRoomId, ...partialEntry, drafts: result.drafts || [] });
          }
          if (result.drafts?.length) drafts = dedupeDraftList([...drafts, ...result.drafts]);
        } else {
          const entry = {
            agentId: String(targetAgent.id),
            agentName: String(targetAgent.name),
            role: normalizeRole(targetAgent.role),
            subtask,
            summary: result.summary || 'تمت المراجعة.',
            failed: Boolean(result.failed),
            error: result.error || null,
            toolsUsed: result.toolsUsed || [],
            durationMs: result.durationMs || 0,
            threadId,
          };
          contributions.push(entry);
          if (result.drafts?.length) drafts = dedupeDraftList([...drafts, ...result.drafts]);

          blackboard = mergeBlackboard(
            blackboard,
            extractBlackboardEntry({
              agentId: String(targetAgent.id),
              agentName: String(targetAgent.name),
              role: entry.role,
              wave: Number(step?.wave || 1),
              summary: entry.summary,
              toolCalls: result.toolCalls || [],
              toolsUsed: entry.toolsUsed,
              drafts: result.drafts || [],
              failed: entry.failed,
            }),
          );
          emit('blackboard_updated', { bundleId, runId, roomId: resolvedRoomId, blackboard });

          const beforeTok = telemetry.totalTokens;
          addUsageToTelemetry(telemetry, result.telemetry, {
            promptChars: workerPrompt.length,
            outputChars: entry.summary.length,
          });
          recordTelemetrySpan(telemetry, {
            name: `retry:${targetAgent.name}`,
            status: entry.failed ? 'failed' : 'ok',
            durationMs: entry.durationMs,
            tokens: Math.max(0, telemetry.totalTokens - beforeTok),
            agentId: String(targetAgent.id),
          });
          emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });

          if (step) {
            step.status = result.failed ? 'failed' : 'done';
            step.activeTool = null;
            step.durationMs = result.durationMs;
            step.toolCount = (result.toolsUsed || []).length;
          }
          emit('agent_step_result', { bundleId, runId, roomId: resolvedRoomId, ...entry, drafts: result.drafts || [] });
        }
      } catch (err) {
        const failEntry = {
          agentId: String(targetAgent.id),
          agentName: String(targetAgent.name),
          role: normalizeRole(targetAgent.role),
          subtask,
          summary: err?.message || 'تعذر إكمال مساهمة هذا الوكيل.',
          failed: true,
          error: err?.message || 'failed',
          toolsUsed: [],
          durationMs: 0,
          threadId,
        };
        contributions.push(failEntry);
        recordTelemetrySpan(telemetry, {
          name: `retry:${targetAgent.name}`,
          status: 'failed',
          durationMs: 0,
          agentId: String(targetAgent.id),
          detail: failEntry.error,
        });
        if (step) {
          step.status = 'failed';
          step.activeTool = null;
        }
        emit('agent_step_result', { bundleId, runId, roomId: resolvedRoomId, ...failEntry, drafts: [] });
      } finally {
        runState.activeThreads.delete(threadId);
      }

      drafts = await reconcileDraftStatuses(dedupeDraftList(drafts));
      const conflictResult = detectDraftConflicts(drafts);
      drafts = conflictResult.drafts;

      const wasStopped = Boolean(runState.stopped || abortController.signal.aborted);
      let synth = {
        summary: existingRetryRun.synthesis || '',
        conflicts: existingRetryRun.conflicts || [],
        nextSteps: existingRetryRun.nextSteps || [],
      };
      if (!wasStopped) {
        if (synthStep) synthStep.status = 'running';
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
        emit('synthesis_started', { bundleId, runId, roomId: resolvedRoomId });

        const synthStart = Date.now();
        synth = await synthesizeWithFallback({
          aiClient,
          companyId,
          goal: effectiveGoal,
          contributions,
          drafts,
          previousContext,
          peerReview: effectivePeerReview,
          traceId,
          signal: abortController.signal,
          onDelta: (delta, replace) =>
            emit('synthesis_delta', { bundleId, runId, roomId: resolvedRoomId, delta, replace: Boolean(replace) }),
        });
        if (synth.usage) {
          addUsageToTelemetry(telemetry, synth.usage);
        }
        recordTelemetrySpan(telemetry, {
          name: 'synthesize_retry',
          status: 'ok',
          durationMs: Date.now() - synthStart,
          tokens: synth.usage?.total_tokens || 0,
        });
        emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });

        if (conflictResult.warnings.length > 0) {
          synth.conflicts = [...new Set([...(synth.conflicts || []), ...conflictResult.warnings])];
        }
        if (synthStep) synthStep.status = 'done';
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
        emit('synthesis_result', {
          bundleId,
          runId,
          roomId: resolvedRoomId,
          summary: synth.summary,
          conflicts: synth.conflicts,
          nextSteps: synth.nextSteps,
        });
      } else if (synthStep) {
        synthStep.status = 'stopped';
        if (conflictResult.warnings.length > 0) {
          synth.conflicts = [...new Set([...(synth.conflicts || []), ...conflictResult.warnings])];
        }
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
      }
      if (drafts.length > 0) {
        emit('approval_bundle_created', { bundleId, runId, roomId: resolvedRoomId, drafts });
      }

      telemetry.finishedAt = new Date().toISOString();
      runFinalized = true;
      await flushPersists();
      await enqueuePersist(() =>
        store.updateRun(companyId, runId, {
          status: wasStopped ? 'stopped' : 'completed',
          traceId,
          plan: snapshotPlan(),
          contributions,
          synthesis: synth.summary,
          conflicts: synth.conflicts,
          nextSteps: synth.nextSteps,
          drafts,
          blackboard,
          telemetry,
          waveDecisions,
        }),
      );

      emit('team_finished', {
        bundleId,
        runId,
        roomId: resolvedRoomId,
        plan: snapshotPlan(),
        summaries: contributions,
        synthesis: synth.summary,
        conflicts: synth.conflicts,
        nextSteps: synth.nextSteps,
        drafts,
        blackboard,
        telemetry,
        waveDecisions,
        stopped: wasStopped,
      });
      return;
    }

    // 3. Planning Phase (or Restore Mid-Run Checkpoint / Approved Plan)
    const isResumingCheckpoint = Boolean(verifiedCheckpointRun);
    const isResumingApproved = !isResumingCheckpoint && Array.isArray(approvedPlan) && approvedPlan.length > 0;
    let plannedTasks = [];
    const completedByAgentId = new Map();
    const waveQueue = [];

    if (isResumingCheckpoint) {
      rationale = verifiedCheckpointRun.rationale || '';
      planSteps = Array.isArray(verifiedCheckpointRun.plan)
        ? verifiedCheckpointRun.plan.map((s) => ({ ...s }))
        : [];
      contributions = Array.isArray(verifiedCheckpointRun.contributions)
        ? verifiedCheckpointRun.contributions.map((c) => ({ ...c }))
        : [];
      drafts = Array.isArray(verifiedCheckpointRun.drafts)
        ? verifiedCheckpointRun.drafts.map((d) => ({ ...d }))
        : [];
      blackboard =
        verifiedCheckpointRun.blackboard && typeof verifiedCheckpointRun.blackboard === 'object' && verifiedCheckpointRun.blackboard.version
          ? { ...createEmptyBlackboard(), ...verifiedCheckpointRun.blackboard }
          : createEmptyBlackboard();
      waveDecisions = Array.isArray(verifiedCheckpointRun.waveDecisions)
        ? [...verifiedCheckpointRun.waveDecisions]
        : [];

      // Inject decided draft outcomes into Blackboard (structured fields only — never untrusted free-text note!)
      const approvedDecisions = drafts
        .filter((d) => d.status && d.status !== 'pending')
        .map((d) => ({
          draftId: String(d.id || d.draftId || ''),
          actionType: String(d.action_type || d.tool || ''),
          status: String(d.status || ''),
        }))
        .filter((d) => d.draftId);
      blackboard = { ...blackboard, approvedDecisions, updatedAt: new Date().toISOString() };

      // M4: Hydrate runState at start of Checkpoint Resume so local reconnect snapshots include Wave 1
      runState.plan = snapshotPlan();
      runState.rationale = rationale;
      runState.contributions = contributions.map((c) => ({ ...c }));
      runState.drafts = drafts.map((d) => ({ ...d }));
      runState.waveDecisions = [...waveDecisions];
      runState.blackboard = blackboard;

      for (const c of contributions) {
        completedByAgentId.set(String(c.agentId), c);
      }

      // Queue ONLY remaining pending agent steps, grouped by their wave number
      const pendingByWave = new Map();
      for (const step of planSteps) {
        if (!step.agentId || step.status !== 'pending') continue;
        const wNum = Number(step.wave || 1);
        if (!pendingByWave.has(wNum)) pendingByWave.set(wNum, []);
        pendingByWave.get(wNum).push({
          id: step.id,
          agentId: String(step.agentId),
          agentName: step.agentName || String(step.agentId),
          role: step.role || '',
          title: step.title || '',
          subtask: String(step.subtask || effectiveGoal).slice(0, 4000),
          dependsOn: Array.isArray(step.dependsOn) ? step.dependsOn.map(String) : [],
          wave: wNum,
        });
      }
      for (const wKey of [...pendingByWave.keys()].sort((a, b) => a - b)) {
        waveQueue.push(pendingByWave.get(wKey));
      }

      emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
      emit('blackboard_updated', { bundleId, runId, roomId: resolvedRoomId, blackboard });
      await enqueuePersist(() =>
        store.updateRun(companyId, runId, {
          status: 'running',
          blackboard,
          telemetry,
        }),
      );
    } else {
      if (!isResumingApproved) {
        planSteps = [{ id: 'analyze', title: 'تحليل الهدف وتوزيع المهام على الوكلاء الأنسب', status: 'running' }];
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale: '' });
        if (!verifiedResumeRun) {
          // R2-H9: Do not swallow RUN_ID_CONFLICT / 23505 on createRun before spending LLM budget
          await safePersist(() =>
            store.createRun({
              id: runId,
              roomId: resolvedRoomId,
              companyId,
              userId,
              goal: effectiveGoal,
              mode,
              status: 'planning',
              traceId,
              plan: planSteps,
              blackboard,
              telemetry,
              waveDecisions,
              selectedAgentIds: cappedAgentIds,
            }),
          );
        }

        const mentionedIds = detectedMentions;
        const effectiveRequestedIds = cappedAgentIds.length > 0 ? cappedAgentIds : mentionedIds;
        const candidates = filterEligibleAgents(rawAgents, effectiveRequestedIds, effectiveGoal);
        if (candidates.length === 0) {
          plannedTasks = [
            {
              id: 'agent_executive-assistant-agent',
              agentId: 'executive-assistant-agent',
              agentName: 'المنسّق العام',
              role: 'EXECUTIVE_ASSISTANT',
              title: 'تنفيذ مباشر عبر المنسّق العام',
              subtask: String(effectiveGoal).slice(0, 4000),
              dependsOn: [],
              status: 'pending',
            },
          ];
          rationale = 'لا يوجد وكلاء نشطون حاليًا، تم توجيه الهدف للمنسّق العام.';
        } else {
          let aiPlan = null;
          const planStart = Date.now();
          if (typeof aiClient.planTeamGoal === 'function' && !abortController.signal.aborted) {
            const plannerGoal = (
              effectiveDocumentContext
                ? `${effectiveGoal}\n\n[ملفات مرفقة للتحليل]:\n${effectiveDocumentContext.slice(0, 3500)}`
                : effectiveGoal
            ).slice(0, 15_000);
            aiPlan = await aiClient
              .planTeamGoal({
                companyId,
                goal: plannerGoal,
                agents: candidates.slice(0, 40).map((a) => ({
                  id: String(a.id),
                  name: String(a.name || a.id).slice(0, 120),
                  role: normalizeRole(a.role),
                  description: String(a.description || '').slice(0, 200),
                  tools: Array.isArray(a.allowed_tools || a.allowedTools) ? (a.allowed_tools || a.allowedTools).slice(0, 15) : [],
                })),
                requestedAgentIds: effectiveRequestedIds.slice(0, 40),
                previousContext: previousContext ? String(previousContext).slice(0, 8000) : previousContext,
                maxAgents: effortPreset.maxAgents,
                includeManifestFallback: true,
                traceId,
                signal: abortController.signal,
              })
              .catch(() => null);
          }

          if (aiPlan?.usage) {
            addUsageToTelemetry(telemetry, aiPlan.usage);
            emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });
          }
          recordTelemetrySpan(telemetry, {
            name: 'plan',
            status: aiPlan?.tasks?.length ? 'ok' : 'fallback',
            durationMs: Date.now() - planStart,
            tokens: aiPlan?.usage?.total_tokens || 0,
            detail: aiPlan?.source || 'deterministic',
          });

          if (aiPlan && Array.isArray(aiPlan.tasks) && aiPlan.tasks.length > 0) {
            rationale = String(aiPlan.rationale || '').trim();
            const candidateById = new Map(candidates.map((c) => [String(c.id), c]));
            plannedTasks = aiPlan.tasks
              .filter((t) => t && candidateById.has(String(t.agent_id)))
              .slice(0, 8)
              .map((t) => {
                const c = candidateById.get(String(t.agent_id));
                return {
                  id: `agent_${c.id}`,
                  agentId: String(c.id),
                  agentName: String(c.name || c.id),
                  role: normalizeRole(c.role),
                  title: String(t.title || `مهمة ${c.name}`).trim().slice(0, 140),
                  subtask: String(t.subtask || effectiveGoal).trim().slice(0, 4000),
                  dependsOn: Array.isArray(t.depends_on) ? t.depends_on.map(String) : [],
                  status: 'pending',
                };
              });
          }

          if (plannedTasks.length === 0) {
            const det = buildDeterministicPlan(effectiveGoal, candidates, effectiveRequestedIds, Math.min(effortPreset.maxAgents, 4));
            plannedTasks = det.tasks;
            rationale = mentionedIds.length > 0
              ? `تم توجيه الجولة مباشرة إلى الوكلاء المشار إليهم: ${candidates.map((c) => c.name).join('، ')}.`
              : det.rationale;
          }
        }
      } else {
        plannedTasks = approvedPlan
          .filter((item) => item && item.enabled !== false && (activeById.has(String(item.agentId)) || String(item.agentId) === 'executive-assistant-agent' || String(item.agentId) === 'manager-ceo'))
          .slice(0, 8)
          .map((item) => {
            const a = activeById.get(String(item.agentId));
            return {
              id: `agent_${item.agentId}`,
              agentId: String(item.agentId),
              agentName: String(a?.name || item.agentName || item.agentId),
              role: normalizeRole(a?.role || item.role),
              title: String(item.title || `مهمة ${a?.name || item.agentId}`).trim().slice(0, 140),
              subtask: String(item.subtask || effectiveGoal).trim().slice(0, 4000),
              dependsOn: Array.isArray(item.dependsOn) ? item.dependsOn.map(String) : [],
              status: 'pending',
            };
          });

        if (plannedTasks.length === 0) {
          await revertClaimedStatusIfNeeded();
          emit('team_error', { bundleId, runId, roomId: resolvedRoomId, error: 'اختر وكيلًا نشطًا واحدًا على الأقل في الخطة قبل التنفيذ.' });
          return;
        }

        if (!verifiedResumeRun) {
          await safePersist(() =>
            store.createRun({
              id: runId,
              roomId: resolvedRoomId,
              companyId,
              userId,
              goal: effectiveGoal,
              mode: 'execute',
              status: 'running',
              traceId,
              plan: [],
              blackboard,
              telemetry,
              waveDecisions,
              selectedAgentIds: plannedTasks.map((t) => t.agentId),
            }),
          );
        }
      }

      const initialWaves = buildExecutionWaves(plannedTasks);
      const orderedTasks = initialWaves.flat();
      for (const w of initialWaves) waveQueue.push(w);

      planSteps = [
        { id: 'analyze', title: 'تحليل الهدف وتوزيع المهام على الفريق', status: 'done' },
        ...orderedTasks.map((t) => ({
          id: `agent_${t.agentId}`,
          agentId: t.agentId,
          agentName: t.agentName,
          role: t.role,
          title: t.title,
          subtask: t.subtask,
          dependsOn: t.dependsOn,
          wave: t.wave,
          status: 'pending',
        })),
        {
          id: 'synthesize',
          title: effectivePeerReview
            ? 'مراجعة متبادلة وتجميع المخرجات في خطة تنفيذية موحّدة وحزمة اعتمادات'
            : 'تجميع المخرجات في خطة تنفيذية موحّدة وحزمة اعتمادات',
          status: 'pending',
        },
      ];

      emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });

      // ── PLAN-REVIEW PAUSE MODE ──
      if (mode === 'plan' && !isResumingApproved) {
        if (runState.stopped || abortController.signal.aborted) {
          runFinalized = true;
          await flushPersists();
          await enqueuePersist(() => store.cancelPlannedRun?.(companyId, runId));
          emit('team_finished', {
            bundleId,
            runId,
            roomId: resolvedRoomId,
            plan: snapshotPlan(),
            summaries: [],
            synthesis: '',
            conflicts: [],
            nextSteps: [],
            drafts: [],
            blackboard,
            telemetry,
            waveDecisions,
            stopped: true,
          });
          return;
        }
        runFinalized = true;
        await flushPersists();
        await enqueuePersist(() =>
          store.updateRun(companyId, runId, {
            status: 'awaiting_plan',
            traceId,
            rationale,
            plan: snapshotPlan(),
            telemetry,
          }),
        );
        emit('plan_ready', {
          bundleId,
          runId,
          roomId: resolvedRoomId,
          rationale,
          plan: snapshotPlan(),
          tasks: orderedTasks,
          telemetry,
        });
        return;
      }

      await enqueuePersist(() =>
        store.updateRun(companyId, runId, {
          status: 'running',
          mode: 'execute',
          traceId,
          rationale,
          plan: snapshotPlan(),
          blackboard,
          telemetry,
          waveDecisions,
        }),
      );
    }

    // 4. Dynamic Wave Execution with Blackboard Handoff, Budget Guard, HITL Checkpoints, and Inter-Wave Replanning
    const extraConflicts = [];
    let waveIdx = 0;
    if (isResumingCheckpoint) {
      const savedNextWave = Number(savedCheckpointOptions.nextWaveIndex);
      const completedWaves = planSteps
        .filter((s) => s.agentId && s.status !== 'pending')
        .map((s) => Number(s.wave || 1));
      const inferredWaveIdx = completedWaves.length > 0 ? Math.max(...completedWaves) : 1;
      waveIdx = Number.isFinite(savedNextWave) && savedNextWave > 0 ? savedNextWave : inferredWaveIdx;

      // Deterministic checkpoint wave-review if Wave 1 drafts were rejected before resuming
      const rejectedDrafts = drafts.filter((d) => d.status === 'rejected');
      if (rejectedDrafts.length > 0 && waveQueue.length > 0) {
        const draftsByAgent = new Map();
        for (const d of drafts) {
          const aid = String(d.agentId || '');
          if (!aid) continue;
          if (!draftsByAgent.has(aid)) draftsByAgent.set(aid, []);
          draftsByAgent.get(aid).push(d);
        }
        const fullyRejectedAgentIds = new Set();
        for (const [aid, agentDrafts] of draftsByAgent.entries()) {
          if (agentDrafts.length > 0 && agentDrafts.every((d) => d.status === 'rejected')) {
            fullyRejectedAgentIds.add(aid);
          }
        }
        if (fullyRejectedAgentIds.size > 0) {
          const remainingFlat = waveQueue.flat();
          const dependentSkips = remainingFlat
            .filter(
              (t) =>
                Array.isArray(t.dependsOn) &&
                t.dependsOn.length > 0 &&
                t.dependsOn.some((dep) => fullyRejectedAgentIds.has(String(dep))),
            )
            .map((t) => String(t.agentId));

          if (dependentSkips.length > 0) {
            const skipSet = new Set(dependentSkips);
            const isFullHalt = dependentSkips.length === remainingFlat.length;
            const decisionEntry = {
              waveIndex: Math.max(0, waveIdx - 1),
              action: isFullHalt ? 'halt_early' : 'adjust',
              reason: isFullHalt
                ? 'تم إيقاف الموجات المتبقية تلقائيًا بعد رفض مسودات الاعتماد في الموجة السابقة.'
                : 'تم تخطي المهام المعتمدة على مسودات مرفوضة في الموجة السابقة.',
              skipAgentIds: [...skipSet],
              updatedAgentIds: [],
              spawnedAgentId: null,
              source: 'deterministic_checkpoint_review',
              ts: new Date().toISOString(),
            };
            waveDecisions.push(decisionEntry);
            if (isFullHalt) extraConflicts.push(decisionEntry.reason);
            emit('wave_decision', { bundleId, runId, roomId: resolvedRoomId, ...decisionEntry });

            for (let i = 0; i < waveQueue.length; i += 1) {
              waveQueue[i] = waveQueue[i].filter((t) => {
                if (skipSet.has(String(t.agentId))) {
                  const st = planSteps.find((s) => s.id === `agent_${t.agentId}`);
                  if (st && st.status === 'pending') st.status = 'skipped';
                  return false;
                }
                return true;
              });
            }
            for (let i = waveQueue.length - 1; i >= 0; i -= 1) {
              if (waveQueue[i].length === 0) waveQueue.splice(i, 1);
            }
            emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
          }
        }
      }
    }

    while (waveQueue.length > 0) {
      if (abortController.signal.aborted || runState.stopped) break;

      // Token Budget Guard before launching the next wave (Flaw #8)
      if (telemetry.totalTokens >= telemetry.budgetTokens && waveIdx > 0) {
        telemetry.budgetExceeded = true;
        for (const remWave of waveQueue) {
          for (const t of remWave) {
            const st = planSteps.find((s) => s.id === `agent_${t.agentId}`);
            if (st && st.status === 'pending') st.status = 'skipped';
          }
        }
        const budgetDecision = {
          waveIndex: waveIdx,
          action: 'halt_early',
          reason: `تم بلوغ سقف ميزانية التوكنز (${telemetry.totalTokens.toLocaleString('en-US')} / ${telemetry.budgetTokens.toLocaleString('en-US')}) — تم تخطي الموجات المتبقية والانتقال للخلاصة.`,
          source: 'budget_guard',
          ts: new Date().toISOString(),
        };
        waveDecisions.push(budgetDecision);
        extraConflicts.push(budgetDecision.reason);
        emit('wave_decision', { bundleId, runId, roomId: resolvedRoomId, ...budgetDecision });
        emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
        waveQueue.length = 0;
        break;
      }

      const wave = waveQueue.shift();
      const waveNewDrafts = [];

      await Promise.allSettled(
        wave.map(async (task) => {
          if (abortController.signal.aborted || runState.stopped) return;

          const step = planSteps.find((s) => s.id === `agent_${task.agentId}`);
          if (step && step.status === 'skipped') return;
          if (step) {
            step.status = 'running';
            step.activeTool = null;
          }
          emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
          emit('agent_delegated', {
            bundleId,
            runId,
            roomId: resolvedRoomId,
            fromAgent: 'المنسّق',
            toAgentId: task.agentId,
            toAgentName: task.agentName,
            subtask: task.subtask,
            wave: task.wave || waveIdx + 1,
          });

          const upstreamContributions = (task.dependsOn || [])
            .map((depId) => completedByAgentId.get(depId))
            .filter((c) => c && !c.failed);

          const agentObj = activeById.get(task.agentId) || {
            id: task.agentId,
            name: task.agentName,
            role: task.role,
          };

          const workerPrompt = buildWorkerPrompt({
            goal: effectiveGoal,
            agent: agentObj,
            subtask: task.subtask,
            upstreamContributions,
            blackboard,
            previousContext,
            documentContext: effectiveDocumentContext,
          });

          const threadId = `${runId}_${task.agentId}`;
          runState.activeThreads.add(threadId);

          try {
            const result = await runSingleAgentStream({
              companyId,
              agent: agentObj,
              prompt: workerPrompt,
              threadId,
              customerId: userId || undefined,
              attachments: imageAttachments,
              traceId,
              signal: abortController.signal,
              aiClient,
              onActivity: (act) => {
                if (step && act.kind === 'tool_start') {
                  step.activeTool = act.tool;
                  emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
                } else if (step && act.kind === 'tool_end') {
                  step.activeTool = null;
                  emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
                }
                emit('agent_activity', {
                  bundleId,
                  runId,
                  roomId: resolvedRoomId,
                  agentId: task.agentId,
                  agentName: task.agentName,
                  ...act,
                });
              },
            });

            if (result.stopped) {
              if (step) {
                step.status = 'stopped';
                step.activeTool = null;
              }
              if (result.summary) {
                const partialEntry = {
                  agentId: task.agentId,
                  agentName: task.agentName,
                  role: task.role,
                  subtask: task.subtask,
                  summary: `${result.summary}\n\n_(تم إيقاف التشغيل قبل الاكتمال)_`,
                  failed: false,
                  stopped: true,
                  toolsUsed: result.toolsUsed || [],
                  durationMs: result.durationMs || 0,
                  threadId,
                };
                contributions.push(partialEntry);
                emit('agent_step_result', { bundleId, runId, roomId: resolvedRoomId, ...partialEntry, drafts: result.drafts || [] });
              }
              if (result.drafts?.length) {
                drafts.push(...result.drafts);
                waveNewDrafts.push(...result.drafts);
              }
              return;
            }

            const entry = {
              agentId: task.agentId,
              agentName: task.agentName,
              role: task.role,
              subtask: task.subtask,
              summary: result.summary || 'تمت المراجعة.',
              failed: Boolean(result.failed),
              error: result.error || null,
              toolsUsed: result.toolsUsed || [],
              durationMs: result.durationMs || 0,
              threadId,
            };
            contributions.push(entry);
            completedByAgentId.set(task.agentId, entry);
            if (result.drafts?.length) {
              drafts.push(...result.drafts);
              waveNewDrafts.push(...result.drafts);
            }

            // Update Shared Typed Blackboard (Flaw #4)
            const bbEntry = extractBlackboardEntry({
              agentId: task.agentId,
              agentName: task.agentName,
              role: task.role,
              wave: task.wave || waveIdx + 1,
              summary: entry.summary,
              toolCalls: result.toolCalls || [],
              toolsUsed: entry.toolsUsed,
              drafts: result.drafts || [],
              failed: entry.failed,
            });
            blackboard = mergeBlackboard(blackboard, bbEntry);
            emit('blackboard_updated', { bundleId, runId, roomId: resolvedRoomId, blackboard });

            // Update Token Telemetry & Span (Flaws #8 & #9)
            const beforeTok = telemetry.totalTokens;
            addUsageToTelemetry(telemetry, result.telemetry, {
              promptChars: workerPrompt.length,
              outputChars: entry.summary.length,
            });
            recordTelemetrySpan(telemetry, {
              name: `agent:${task.agentName}`,
              status: entry.failed ? 'failed' : 'ok',
              durationMs: entry.durationMs,
              tokens: Math.max(0, telemetry.totalTokens - beforeTok),
              agentId: task.agentId,
            });
            emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });

            if (step) {
              step.status = entry.failed ? 'failed' : 'done';
              step.activeTool = null;
              step.durationMs = entry.durationMs;
              step.toolCount = entry.toolsUsed.length;
            }
            emit('agent_step_result', { bundleId, runId, roomId: resolvedRoomId, ...entry, drafts: result.drafts || [] });
          } catch (agentErr) {
            const failEntry = {
              agentId: task.agentId,
              agentName: task.agentName,
              role: task.role,
              subtask: task.subtask,
              summary: agentErr?.message || 'تعذر إكمال مساهمة هذا الوكيل في هذه الجولة.',
              failed: true,
              error: agentErr?.message || 'agent_error',
              toolsUsed: [],
              durationMs: 0,
              threadId,
            };
            contributions.push(failEntry);
            completedByAgentId.set(task.agentId, failEntry);
            recordTelemetrySpan(telemetry, {
              name: `agent:${task.agentName}`,
              status: 'failed',
              durationMs: 0,
              agentId: task.agentId,
              detail: failEntry.error,
            });
            if (step) {
              step.status = 'failed';
              step.activeTool = null;
            }
            emit('agent_step_result', { bundleId, runId, roomId: resolvedRoomId, ...failEntry, drafts: [] });
          } finally {
            runState.activeThreads.delete(threadId);
            emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
            const snapPlan = snapshotPlan();
            const snapContribs = contributions.map((c) => ({ ...c }));
            const snapDrafts = dedupeDraftList(drafts);
            const snapBlackboard = { ...blackboard };
            const snapTelemetry = { ...telemetry };
            const snapDecisions = [...waveDecisions];
            void enqueuePersist(() =>
              store.updateRun(companyId, runId, {
                status: 'running',
                plan: snapPlan,
                contributions: snapContribs,
                drafts: snapDrafts,
                blackboard: snapBlackboard,
                telemetry: snapTelemetry,
                waveDecisions: snapDecisions,
              }),
            );
          }
        }),
      );

      if (abortController.signal.aborted || runState.stopped) break;

      // ── Mid-Run HITL Approval Checkpoint (Flaw #3 / R2-H4) ──
      // Reconcile wave drafts against DB & authoritative AI Service first so Trust-Policy
      // auto-approved drafts don't trigger a false HITL checkpoint pause.
      let pendingWaveDrafts = waveNewDrafts.filter((d) => !d.status || d.status === 'pending');
      if (effectivePauseForApprovals && pendingWaveDrafts.length > 0 && waveQueue.length > 0) {
        await flushPersists();
        drafts = await reconcileDraftStatuses(dedupeDraftList(drafts));
        const reconciledById = new Map(drafts.map((d) => [String(d.id || d.draftId || ''), d]));
        pendingWaveDrafts = waveNewDrafts
          .map((d) => reconciledById.get(String(d.id || d.draftId || '')) || d)
          .filter((d) => !d.status || d.status === 'pending');
      }

      if (effectivePauseForApprovals && pendingWaveDrafts.length > 0 && waveQueue.length > 0) {
        const deduped = dedupeDraftList(drafts);
        const conflictCheck = detectDraftConflicts(deduped);
        drafts = conflictCheck.drafts;
        if (conflictCheck.warnings.length > 0) {
          extraConflicts.push(...conflictCheck.warnings);
        }
        emit('approval_bundle_created', { bundleId, runId, roomId: resolvedRoomId, drafts });

        const pauseDecision = {
          waveIndex: waveIdx,
          action: 'checkpoint_pause',
          reason: `تم إيقاف التنفيذ مؤقتًا بعد الموجة ${waveIdx + 1} لاعتماد ${pendingWaveDrafts.length} مسودة قبل استكمال الموجات التالية.`,
          source: 'hitl_checkpoint',
          ts: new Date().toISOString(),
        };
        waveDecisions.push(pauseDecision);
        emit('wave_decision', { bundleId, runId, roomId: resolvedRoomId, ...pauseDecision });

        // Persist runOptions inside telemetry so checkpoint resume restores waveIdx, pauseForApprovals, peerReview, documentContext
        telemetry.runOptions = {
          pauseForApprovals: effectivePauseForApprovals,
          peerReview: effectivePeerReview,
          nextWaveIndex: waveIdx + 1,
          documentContext: effectiveDocumentContext,
        };

        runFinalized = true;
        await flushPersists();
        await enqueuePersist(() =>
          store.updateRun(companyId, runId, {
            status: 'awaiting_approval',
            traceId,
            rationale,
            plan: snapshotPlan(),
            contributions,
            conflicts: extraConflicts,
            drafts,
            blackboard,
            telemetry,
            waveDecisions,
          }),
        );

        emit('checkpoint_paused', {
          bundleId,
          runId,
          roomId: resolvedRoomId,
          waveIndex: waveIdx,
          pendingDraftCount: pendingWaveDrafts.length,
          remainingTasksCount: waveQueue.flat().length,
          plan: snapshotPlan(),
          drafts,
          blackboard,
          telemetry,
          waveDecisions,
        });
        return;
      }

      // ── Dynamic Inter-Wave Review (Flaw #2 — LLM replans bounded to 1; deterministic all-deps-failed check runs on every wave) ──
      if (waveQueue.length > 0 && !telemetry.budgetExceeded) {
        const remainingFlat = waveQueue.flat();
        const unavailableIds = new Set([
          ...contributions.filter((c) => c.failed).map((c) => String(c.agentId)),
          ...planSteps
            .filter((s) => s.agentId && (s.status === 'failed' || s.status === 'skipped'))
            .map((s) => String(s.agentId)),
        ]);
        const deterministicSkipSet = new Set();
        let depChanged = true;
        while (depChanged) {
          depChanged = false;
          for (const t of remainingFlat) {
            const tid = String(t.agentId);
            if (deterministicSkipSet.has(tid)) continue;
            if (
              Array.isArray(t.dependsOn) &&
              t.dependsOn.length > 0 &&
              t.dependsOn.every((d) => unavailableIds.has(String(d)))
            ) {
              deterministicSkipSet.add(tid);
              unavailableIds.add(tid);
              depChanged = true;
            }
          }
        }
        const deterministicSkips = [...deterministicSkipSet];

        let reviewRes = null;
        if (deterministicSkips.length > 0 && deterministicSkips.length === remainingFlat.length) {
          reviewRes = {
            action: 'halt_early',
            reason: 'تم إيقاف الموجات المتبقية تلقائيًا لأن جميع مهام الاعتماد في الموجة السابقة فشلت.',
            skip_agent_ids: deterministicSkips,
            updated_subtasks: {},
            spawn_task: null,
            source: 'deterministic',
          };
        } else if (telemetry.replanCount < 1 && effortPreset.enableWaveReview && typeof aiClient.reviewTeamWave === 'function') {
          const revStart = Date.now();
          const scheduledOrDone = new Set([
            ...contributions.map((c) => String(c.agentId)),
            ...remainingFlat.map((t) => String(t.agentId)),
          ]);
          const availableForSpawn = [...activeById.values()]
            .filter((a) => !scheduledOrDone.has(String(a.id)))
            .slice(0, 8)
            .map((a) => ({
              id: String(a.id),
              name: String(a.name || a.id).slice(0, 120),
              role: normalizeRole(a.role),
              description: String(a.description || '').slice(0, 140),
              tools: Array.isArray(a.allowed_tools || a.allowedTools) ? (a.allowed_tools || a.allowedTools).slice(0, 10) : [],
            }));

          reviewRes = await aiClient
            .reviewTeamWave({
              companyId,
              goal: String(effectiveGoal).slice(0, 15_000),
              waveIndex: waveIdx,
              completedContributions: contributions.slice(0, 12).map((c) => ({
                agent_id: String(c.agentId || ''),
                agent_name: String(c.agentName || c.agentId || ''),
                role: String(c.role || ''),
                subtask: String(c.subtask || '').slice(0, 4000),
                summary: String(c.summary || '').slice(0, 15_000),
                failed: Boolean(c.failed),
                tools_used: Array.isArray(c.toolsUsed) ? c.toolsUsed.map(String).slice(0, 50) : [],
              })),
              remainingTasks: remainingFlat.slice(0, 12).map((t) => ({
                agent_id: String(t.agentId || ''),
                agent_name: String(t.agentName || t.agentId || ''),
                role: String(t.role || ''),
                title: String(t.title || '').slice(0, 200),
                subtask: String(t.subtask || '').slice(0, 4000),
                depends_on: Array.isArray(t.dependsOn) ? t.dependsOn.map(String).slice(0, 12) : [],
              })),
              availableAgents: availableForSpawn,
              blackboard,
              traceId,
              signal: abortController.signal,
            })
            .catch(() => null);

          if (reviewRes?.usage) {
            addUsageToTelemetry(telemetry, reviewRes.usage);
            emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });
          }
          recordTelemetrySpan(telemetry, {
            name: `wave_review:${waveIdx + 1}`,
            status: reviewRes ? 'ok' : 'skipped',
            durationMs: Date.now() - revStart,
            tokens: reviewRes?.usage?.total_tokens || 0,
            detail: reviewRes?.action || 'continue',
          });
        }

        // Synthesize deterministic skip review when partial upstream dependencies failed (runs on Wave 2+ even if replanCount >= 1)
        if (deterministicSkips.length > 0 && (!reviewRes || !reviewRes.action || reviewRes.action === 'continue')) {
          reviewRes = {
            action: 'adjust',
            reason: 'تم تخطي المهام التي فشلت جميع مهام الاعتماد المرتبطة بها في الموجة السابقة.',
            skip_agent_ids: deterministicSkips,
            updated_subtasks: {},
            spawn_task: null,
            source: 'deterministic',
          };
        }

        // Normalize legacy wave decision actions to 'adjust' (M7)
        if (reviewRes && (reviewRes.action === 'skip_tasks' || reviewRes.action === 'adjust_tasks')) {
          reviewRes = { ...reviewRes, action: 'adjust' };
        }

        // Validate spawn_task BEFORE incrementing replanCount or emitting wave_decision (M2)
        let validatedSpawnAgent = null;
        if (reviewRes && reviewRes.action === 'spawn_agent') {
          const totalAgentsInPlan = planSteps.filter((s) => Boolean(s.agentId)).length;
          const sid = reviewRes.spawn_task?.agent_id ? String(reviewRes.spawn_task.agent_id).trim() : '';
          const candidate = sid ? activeById.get(sid) : null;
          const alreadyInPlan = sid ? planSteps.some((s) => String(s.agentId) === sid) : false;
          if (candidate && !alreadyInPlan && totalAgentsInPlan < 8) {
            validatedSpawnAgent = candidate;
          } else {
            const hasOtherChanges =
              deterministicSkips.length > 0 ||
              (Array.isArray(reviewRes.skip_agent_ids) && reviewRes.skip_agent_ids.length > 0) ||
              (reviewRes.updated_subtasks && Object.keys(reviewRes.updated_subtasks).length > 0);
            reviewRes = hasOtherChanges
              ? { ...reviewRes, action: 'adjust', spawn_task: null }
              : null;
          }
        }

        if (reviewRes && reviewRes.action && reviewRes.action !== 'continue') {
          if (reviewRes.source !== 'deterministic') {
            telemetry.replanCount += 1;
          }
          const skipSet = new Set([
            ...deterministicSkips,
            ...(Array.isArray(reviewRes.skip_agent_ids) ? reviewRes.skip_agent_ids.map(String) : []),
          ]);
          const updatedMap = reviewRes.updated_subtasks && typeof reviewRes.updated_subtasks === 'object' ? reviewRes.updated_subtasks : {};

          const decisionEntry = {
            waveIndex: waveIdx,
            action: reviewRes.action,
            reason: String(reviewRes.reason || '').trim(),
            skipAgentIds: [...skipSet],
            updatedAgentIds: Object.keys(updatedMap),
            spawnedAgentId: validatedSpawnAgent ? String(validatedSpawnAgent.id) : null,
            source: reviewRes.source || 'llm',
            ts: new Date().toISOString(),
          };
          waveDecisions.push(decisionEntry);
          emit('wave_decision', { bundleId, runId, roomId: resolvedRoomId, ...decisionEntry });

          if (reviewRes.action === 'halt_early') {
            for (const remWave of waveQueue) {
              for (const t of remWave) {
                const st = planSteps.find((s) => s.id === `agent_${t.agentId}`);
                if (st && st.status === 'pending') st.status = 'skipped';
              }
            }
            if (decisionEntry.reason) extraConflicts.push(decisionEntry.reason);
            waveQueue.length = 0;
          } else {
            // Apply skip_agent_ids & updated_subtasks to queued waves
            for (let i = 0; i < waveQueue.length; i += 1) {
              waveQueue[i] = waveQueue[i].filter((t) => {
                if (skipSet.has(String(t.agentId))) {
                  const st = planSteps.find((s) => s.id === `agent_${t.agentId}`);
                  if (st && st.status === 'pending') st.status = 'skipped';
                  return false;
                }
                if (updatedMap[t.agentId]) {
                  t.subtask = String(updatedMap[t.agentId]).slice(0, 4000);
                  const st = planSteps.find((s) => s.id === `agent_${t.agentId}`);
                  if (st) st.subtask = t.subtask;
                }
                return true;
              });
            }
            // Drop emptied waves
            for (let i = waveQueue.length - 1; i >= 0; i -= 1) {
              if (waveQueue[i].length === 0) waveQueue.splice(i, 1);
            }

            // Apply pre-validated spawn_agent
            if (validatedSpawnAgent) {
              const sid = String(validatedSpawnAgent.id);
              const newTask = {
                id: `agent_${sid}`,
                agentId: sid,
                agentName: String(validatedSpawnAgent.name || sid),
                role: normalizeRole(validatedSpawnAgent.role),
                title: String(reviewRes.spawn_task.title || `مهمة إضافية — ${validatedSpawnAgent.name}`).slice(0, 140),
                subtask: String(reviewRes.spawn_task.subtask || effectiveGoal).slice(0, 4000),
                dependsOn: [],
                wave: waveIdx + 2,
              };
              const synthIdx = planSteps.findIndex((s) => s.id === 'synthesize');
              const newPlanStep = { ...newTask, status: 'pending' };
              if (synthIdx >= 0) planSteps.splice(synthIdx, 0, newPlanStep);
              else planSteps.push(newPlanStep);
              if (waveQueue.length > 0) waveQueue[0].push(newTask);
              else waveQueue.push([newTask]);
            }
          }
          emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
        }
      }

      waveIdx += 1;
    }

    // 4.5. True Bounded 1-Round Critic Verification (Flaw #5)
    const succeededContribs = contributions.filter((c) => !c.failed);
    if (
      effectivePeerReview &&
      succeededContribs.length >= 2 &&
      !runState.stopped &&
      !abortController.signal.aborted &&
      !telemetry.budgetExceeded &&
      typeof aiClient.checkTeamPeerConflicts === 'function'
    ) {
      const pcStart = Date.now();
      const peerCheck = await aiClient
        .checkTeamPeerConflicts({
          companyId,
          goal: String(effectiveGoal).slice(0, 15_000),
          contributions: succeededContribs.slice(0, 12).map((c) => ({
            agent_id: String(c.agentId || ''),
            agent_name: String(c.agentName || c.agentId || ''),
            role: String(c.role || ''),
            subtask: String(c.subtask || '').slice(0, 4000),
            summary: String(c.summary || '').slice(0, 15_000),
            failed: false,
            tools_used: Array.isArray(c.toolsUsed) ? c.toolsUsed.map(String).slice(0, 50) : [],
          })),
          blackboard,
          traceId,
          signal: abortController.signal,
        })
        .catch(() => null);

      if (peerCheck?.usage) {
        addUsageToTelemetry(telemetry, peerCheck.usage);
        emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });
      }
      recordTelemetrySpan(telemetry, {
        name: 'peer_check',
        status: peerCheck?.has_conflict ? 'conflict_detected' : 'ok',
        durationMs: Date.now() - pcStart,
        tokens: peerCheck?.usage?.total_tokens || 0,
        detail: peerCheck?.conflict_summary || '',
      });

      const verifierId = peerCheck?.has_conflict ? String(peerCheck.verifier_agent_id || '').trim() : '';
      const verifierAgent = verifierId ? activeById.get(verifierId) : null;
      if (peerCheck?.has_conflict && verifierAgent && peerCheck.verification_prompt) {
        telemetry.verificationRounds += 1;
        const verifyDecision = {
          waveIndex: waveIdx,
          action: 'peer_verify',
          reason: peerCheck.conflict_summary || `تم توجيه ${verifierAgent.name} للتحقق من تعارض بين تقارير الوكلاء.`,
          verifierAgentId: verifierId,
          source: 'peer_check',
          ts: new Date().toISOString(),
        };
        waveDecisions.push(verifyDecision);
        emit('wave_decision', { bundleId, runId, roomId: resolvedRoomId, ...verifyDecision });

        const verifyPrompt = buildWorkerPrompt({
          goal: effectiveGoal,
          agent: verifierAgent,
          subtask: `[تحقق وحسم تعارض قبل القرار النهائي]: ${peerCheck.verification_prompt}`,
          upstreamContributions: succeededContribs,
          blackboard,
          previousContext,
          documentContext: effectiveDocumentContext,
        });
        const verifyThreadId = `${runId}_${verifierId}_verify`;
        runState.activeThreads.add(verifyThreadId);
        try {
          const vRes = await runSingleAgentStream({
            companyId,
            agent: verifierAgent,
            prompt: verifyPrompt,
            threadId: verifyThreadId,
            customerId: userId || undefined,
            attachments: [],
            traceId,
            signal: abortController.signal,
            aiClient,
            onActivity: (act) =>
              emit('agent_activity', {
                bundleId,
                runId,
                roomId: resolvedRoomId,
                agentId: verifierId,
                agentName: `${verifierAgent.name} (تحقق)`,
                isVerification: true,
                ...act,
              }),
          });
          if (!vRes.stopped) {
            const verifyEntry = {
              agentId: verifierId,
              agentName: `${verifierAgent.name} (تحقق)`,
              role: normalizeRole(verifierAgent.role),
              subtask: peerCheck.verification_prompt,
              summary: vRes.summary || 'تمت مراجعة التعارض.',
              failed: Boolean(vRes.failed),
              error: vRes.error || null,
              toolsUsed: vRes.toolsUsed || [],
              durationMs: vRes.durationMs || 0,
              threadId: verifyThreadId,
              isVerification: true,
            };
            contributions.push(verifyEntry);
            if (vRes.drafts?.length) drafts.push(...vRes.drafts);

            blackboard = mergeBlackboard(
              blackboard,
              extractBlackboardEntry({
                agentId: `${verifierId}_verify`,
                agentName: verifyEntry.agentName,
                role: verifyEntry.role,
                wave: waveIdx + 1,
                summary: verifyEntry.summary,
                toolCalls: vRes.toolCalls || [],
                toolsUsed: verifyEntry.toolsUsed,
                drafts: vRes.drafts || [],
                failed: verifyEntry.failed,
              }),
            );
            emit('blackboard_updated', { bundleId, runId, roomId: resolvedRoomId, blackboard });

            const beforeTok = telemetry.totalTokens;
            addUsageToTelemetry(telemetry, vRes.telemetry, {
              promptChars: verifyPrompt.length,
              outputChars: verifyEntry.summary.length,
            });
            recordTelemetrySpan(telemetry, {
              name: `peer_verify:${verifierAgent.name}`,
              status: verifyEntry.failed ? 'failed' : 'ok',
              durationMs: verifyEntry.durationMs,
              tokens: Math.max(0, telemetry.totalTokens - beforeTok),
              agentId: verifierId,
            });
            emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });
            emit('agent_step_result', { bundleId, runId, roomId: resolvedRoomId, ...verifyEntry, drafts: vRes.drafts || [] });
          }
        } catch (_) {
          // Non-fatal: proceed to synthesis with existing contributions
        } finally {
          runState.activeThreads.delete(verifyThreadId);
        }
      }
    }

    // Reconcile mid-run decisions & detect conflicting sibling drafts before synthesis & approval bundle emission (Flaw #7 / R2-H4)
    drafts = await reconcileDraftStatuses(dedupeDraftList(drafts));
    const conflictResult = detectDraftConflicts(drafts);
    drafts = conflictResult.drafts;
    if (conflictResult.warnings.length > 0) {
      extraConflicts.push(...conflictResult.warnings);
    }

    // 5. Real Executive Synthesis Phase (with Fast-Path Single-Agent Skip when effort === 'fast')
    const synthStep = planSteps.find((s) => s.id === 'synthesize');
    let synthesis = { summary: '', conflicts: [], nextSteps: [] };
    const finalSucceeded = contributions.filter((c) => !c.failed);
    const finalFailed = contributions.filter((c) => c.failed);
    const useFastDirectSynth =
      effortPreset.skipSingleAgentSynth &&
      finalSucceeded.length === 1 &&
      finalFailed.length === 0 &&
      !effectivePeerReview &&
      extraConflicts.length === 0;

    if (!runState.stopped && !abortController.signal.aborted && contributions.length > 0) {
      if (useFastDirectSynth) {
        synthesis = {
          summary: finalSucceeded[0].summary,
          conflicts: [],
          nextSteps: drafts.length > 0 ? ['مراجعة واعتماد الإجراء المقترح في حزمة الاعتمادات.'] : [],
        };
        recordTelemetrySpan(telemetry, { name: 'synthesize_fast_skip', status: 'ok', durationMs: 0, tokens: 0 });
        if (synthStep) synthStep.status = 'done';
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
        emit('synthesis_result', {
          bundleId,
          runId,
          roomId: resolvedRoomId,
          summary: synthesis.summary,
          conflicts: synthesis.conflicts,
          nextSteps: synthesis.nextSteps,
        });
      } else {
        if (synthStep) synthStep.status = 'running';
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
        emit('synthesis_started', { bundleId, runId, roomId: resolvedRoomId });

        const synthStart = Date.now();
        synthesis = await synthesizeWithFallback({
          aiClient,
          companyId,
          goal: effectiveGoal,
          contributions,
          drafts,
          previousContext,
          peerReview: effectivePeerReview,
          traceId,
          signal: abortController.signal,
          onDelta: (delta, replace) =>
            emit('synthesis_delta', { bundleId, runId, roomId: resolvedRoomId, delta, replace: Boolean(replace) }),
        });

        if (synthesis.usage) {
          addUsageToTelemetry(telemetry, synthesis.usage);
        }
        recordTelemetrySpan(telemetry, {
          name: 'synthesize',
          status: 'ok',
          durationMs: Date.now() - synthStart,
          tokens: synthesis.usage?.total_tokens || 0,
        });
        emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });

        if (extraConflicts.length > 0) {
          synthesis.conflicts = [...new Set([...(synthesis.conflicts || []), ...extraConflicts])];
        }

        if (synthStep) synthStep.status = 'done';
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
        emit('synthesis_result', {
          bundleId,
          runId,
          roomId: resolvedRoomId,
          summary: synthesis.summary,
          conflicts: synthesis.conflicts,
          nextSteps: synthesis.nextSteps,
        });
      }
    } else if (synthStep) {
      synthStep.status = runState.stopped ? 'stopped' : 'done';
      if (contributions.length > 0) {
        synthesis = buildFallbackSynthesis(effectiveGoal, contributions, drafts);
        if (extraConflicts.length > 0) {
          synthesis.conflicts = [...new Set([...(synthesis.conflicts || []), ...extraConflicts])];
        }
      }
      emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
    }

    if (drafts.length > 0) {
      emit('approval_bundle_created', { bundleId, runId, roomId: resolvedRoomId, drafts });
    }

    const finalStatus = runState.stopped || abortController.signal.aborted ? 'stopped' : 'completed';
    telemetry.finishedAt = new Date().toISOString();

    runFinalized = true;
    await flushPersists();
    await enqueuePersist(() =>
      store.updateRun(companyId, runId, {
        status: finalStatus,
        traceId,
        rationale,
        plan: snapshotPlan(),
        contributions,
        synthesis: synthesis.summary,
        conflicts: synthesis.conflicts,
        nextSteps: synthesis.nextSteps,
        drafts,
        blackboard,
        telemetry,
        waveDecisions,
      }),
    );

    emit('team_finished', {
      bundleId,
      runId,
      roomId: resolvedRoomId,
      plan: snapshotPlan(),
      summaries: contributions,
      synthesis: synthesis.summary,
      conflicts: synthesis.conflicts,
      nextSteps: synthesis.nextSteps,
      drafts,
      blackboard,
      telemetry,
      waveDecisions,
      stopped: finalStatus === 'stopped',
    });
  } catch (error) {
    const message = error?.message || 'تعذر تشغيل غرفة الفريق';
    runFinalized = true;
    if (error?.code !== 'RUN_ID_CONFLICT') {
      await flushPersists();
      await enqueuePersist(() =>
        store.updateRun(companyId, runId, {
          status: 'failed',
          traceId,
          plan: snapshotPlan(),
          contributions,
          drafts,
          blackboard,
          telemetry,
          waveDecisions,
          error: message,
        }),
      );
    }
    emit('team_error', { bundleId, runId, error: message });
  } finally {
    await revertClaimedStatusIfNeeded();
    if (cleanupRemoteStop) {
      try {
        cleanupRemoteStop();
      } catch (_) {}
    }
    if (signal) {
      try {
        signal.removeEventListener('abort', onExternalAbort);
      } catch (_) {}
    }
    try {
      runState.resolveDone?.();
    } catch (_) {}
    activeRuns.delete(runId);
    await releaseLockSafe();
  }
}

async function synthesizeWithFallback({
  aiClient,
  companyId,
  goal,
  contributions,
  drafts,
  previousContext,
  peerReview = false,
  traceId = null,
  signal,
  onDelta,
}) {
  const safeGoal = String(goal || '').slice(0, 15_000);
  const safePreviousContext = previousContext ? String(previousContext).slice(0, 8000) : previousContext;

  if (signal?.aborted) {
    return buildFallbackSynthesis(safeGoal, contributions, drafts);
  }

  const mappedContributions = (Array.isArray(contributions) ? contributions : []).slice(0, 12).map((c) => ({
    agent_id: String(c.agentId || ''),
    agent_name: String(c.agentName || c.agentId || ''),
    role: String(c.role || ''),
    subtask: String(c.subtask || '').slice(0, 4000),
    summary: String(c.summary || '').slice(0, 15_000),
    failed: Boolean(c.failed),
    tools_used: Array.isArray(c.toolsUsed) ? c.toolsUsed.map(String).slice(0, 50) : [],
  }));
  const mappedDrafts = (Array.isArray(drafts) ? drafts : []).slice(0, 25).map((d) => ({
    id: String(d.id || d.draftId || ''),
    action_type: String(d.action_type || d.tool || ''),
    agent_name: String(d.agentName || ''),
    action_args: d.action_args && typeof d.action_args === 'object' ? d.action_args : {},
  }));

  if (typeof aiClient.streamSynthesizeTeamResults === 'function') {
    try {
      const response = await aiClient.streamSynthesizeTeamResults({
        companyId,
        goal: safeGoal,
        contributions: mappedContributions,
        drafts: mappedDrafts,
        previousContext: safePreviousContext,
        peerReview,
        traceId,
        signal,
      });
      if (signal?.aborted) {
        return buildFallbackSynthesis(safeGoal, contributions, drafts);
      }
      const contentType = response?.headers?.get ? String(response.headers.get('content-type') || '') : '';
      if (response && response.ok && response.body && contentType.includes('text/event-stream')) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let streamedText = '';
        let finalPayload = null;

        const handleFrame = (rawFrame) => {
          const dataLines = rawFrame
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (dataLines.length === 0) return;
          let evt;
          try {
            evt = JSON.parse(dataLines.join('\n'));
          } catch (_) {
            return;
          }
          if (!evt || !evt.type) return;
          if (evt.type === 'synthesis_delta' && typeof evt.delta === 'string') {
            streamedText = evt.replace ? evt.delta : `${streamedText}${evt.delta}`;
            onDelta?.(evt.delta, Boolean(evt.replace));
          } else if (evt.type === 'synthesis_result') {
            finalPayload = evt;
          }
        };

        const drain = () => {
          buffer = buffer.replace(/\r\n/g, '\n');
          let sep = buffer.indexOf('\n\n');
          while (sep !== -1) {
            const frame = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            if (frame.trim()) handleFrame(frame);
            sep = buffer.indexOf('\n\n');
          }
        };

        try {
          for (;;) {
            if (signal?.aborted) break;
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            drain();
          }
          buffer += decoder.decode();
          drain();
          if (buffer.trim()) handleFrame(buffer);
        } finally {
          try {
            reader.releaseLock();
          } catch (_) {}
        }

        if (signal?.aborted) {
          return buildFallbackSynthesis(safeGoal, contributions, drafts);
        }

        // M3: Require terminal synthesis_result (`finalPayload`) before accepting `streamedText`.
        // If stream closed without `finalPayload`, clear partial live delta and fall through to non-stream.
        if (!finalPayload) {
          onDelta?.('', true);
        } else {
          const isStreamAborted = finalPayload.error === 'stream_aborted';
          const summary = isStreamAborted
            ? String(finalPayload.summary || '').trim()
            : String(finalPayload.summary || streamedText || '').trim();

          // If streamSynthesizeTeamResults already returned a terminal fallback result, do NOT double-call non-stream synthesizeTeamResults
          if (finalPayload.source === 'fallback') {
            if (summary) {
              return {
                summary,
                conflicts: Array.isArray(finalPayload.conflicts) ? finalPayload.conflicts : [],
                nextSteps: Array.isArray(finalPayload.next_steps || finalPayload.nextSteps)
                  ? (finalPayload.next_steps || finalPayload.nextSteps)
                  : [],
                usage: finalPayload.usage || null,
              };
            }
            return {
              ...buildFallbackSynthesis(safeGoal, contributions, drafts),
              usage: finalPayload.usage || null,
            };
          }

          if (summary) {
            return {
              summary,
              conflicts: Array.isArray(finalPayload.conflicts) ? finalPayload.conflicts : [],
              nextSteps: Array.isArray(finalPayload.next_steps || finalPayload.nextSteps)
                ? (finalPayload.next_steps || finalPayload.nextSteps)
                : [],
              usage: finalPayload.usage || null,
            };
          }
          if (isStreamAborted) {
            onDelta?.('', true);
          }
        }
      }
    } catch (_) {
      if (signal?.aborted) {
        return buildFallbackSynthesis(safeGoal, contributions, drafts);
      }
      // fall through to non-stream synthesizeTeamResults
    }
  }

  if (signal?.aborted) {
    return buildFallbackSynthesis(safeGoal, contributions, drafts);
  }

  if (typeof aiClient.synthesizeTeamResults === 'function') {
    try {
      const res = await aiClient.synthesizeTeamResults({
        companyId,
        goal: safeGoal,
        contributions: mappedContributions,
        drafts: mappedDrafts,
        previousContext: safePreviousContext,
        peerReview,
        traceId,
        signal,
      });
      if (res && String(res.summary || '').trim()) {
        return {
          summary: String(res.summary).trim(),
          conflicts: Array.isArray(res.conflicts) ? res.conflicts : [],
          nextSteps: Array.isArray(res.next_steps || res.nextSteps) ? (res.next_steps || res.nextSteps) : [],
          usage: res.usage || null,
        };
      }
    } catch (_) {
      // fall through to deterministic fallback
    }
  }
  return buildFallbackSynthesis(safeGoal, contributions, drafts);
}

module.exports = {
  runTeamOrchestration,
  stopTeamRun,
  countActiveRunsForCompany,
  subscribeToTeamRun,
  subscribeToTeamRunDistributed,
  validateTeamAttachments,
  splitTeamAttachments,
  extractMentionedAgentIds,
  filterEligibleAgents,
  buildDeterministicPlan,
  buildExecutionWaves,
  extractDraftsFromOutcome,
  buildFallbackSynthesis,
  synthesizeWithFallback,
  runSingleAgentStream,
  detectDraftConflicts,
  classifyGoalEffort,
  CLIENT_RUN_ID_REGEX,
  _activeRuns: activeRuns,
};
