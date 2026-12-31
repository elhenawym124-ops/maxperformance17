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
const teamRoomSessionService = require('./teamRoomSessionService');
const defaultEventBus = require('./teamRoomEventBus');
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

/** Active runs registry for true mid-flight cancellation (tenant-checked). */
const activeRuns = new Map();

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
    const subtask = subtaskFn ? subtaskFn(goal) : `قدّم مساهمتك العملية ضمن تخصصك (${agent.name}) لتحقيق الهدف: ${goal}`;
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
    byId.set(id, {
      id,
      draftId: id,
      tool: actionType || prev?.tool || 'إجراء',
      action_type: actionType || prev?.action_type || 'إجراء',
      action_args: Object.keys(actionArgs).length > 0 ? actionArgs : prev?.action_args || {},
      agentId: String(raw.agentId || agentId || prev?.agentId || ''),
      agentName: String(raw.agentName || agentName || prev?.agentName || ''),
      threadId: String(raw.threadId || threadId || prev?.threadId || ''),
      status: raw.status && ['approved', 'rejected', 'failed'].includes(raw.status) ? raw.status : 'pending',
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
      // Never re-run the agent non-streaming if the SSE stream already opened or produced an outcome/error
      if (streamOpened || streamError || finishedPayload || typeof aiClient.chatWithAgent !== 'function') {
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
 * Split uploaded attachments into multimodal image attachments and structured text/CSV/JSON documents.
 */
function splitTeamAttachments(attachments = []) {
  const list = Array.isArray(attachments) ? attachments.slice(0, 4) : [];
  const imageAttachments = [];
  const docBlocks = [];

  for (const att of list) {
    if (!att || typeof att !== 'object') continue;
    const kind = String(att.type || '').toLowerCase();
    const dataUrl = typeof att.data_url === 'string' ? att.data_url : '';
    if (kind === 'image' || dataUrl.startsWith('data:image/')) {
      if (dataUrl) imageAttachments.push(att);
      continue;
    }
    if (kind === 'document' && typeof att.text === 'string' && att.text.trim()) {
      const name = String(att.name || 'ملف مرفق').slice(0, 120);
      const text = att.text.trim().slice(0, 14_000);
      docBlocks.push(`--- ملف: ${name} ---\n${text}`);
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

  if (Number(lastEventId) > 0 && active.eventBus) {
    const localRun = active.eventBus._localRuns?.get?.(String(runId));
    if (localRun && Array.isArray(localRun.events)) {
      for (const evt of localRun.events) {
        if (evt.seq > Number(lastEventId)) {
          safeSend(evt.type, evt.payload);
        }
      }
      active.subscribers.add(listener);
      return {
        donePromise: active.donePromise,
        unsubscribe: () => {
          active.subscribers.delete(listener);
        },
      };
    }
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
      telemetry: active.telemetry,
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

async function stopTeamRun(companyId, runId, { eventBus = defaultEventBus } = {}) {
  if (!companyId || !runId) return { stopped: false };
  const active = activeRuns.get(String(runId));
  if (active && active.companyId === String(companyId)) {
    active.stopped = true;
    try {
      active.abortController.abort();
    } catch (_) {}

    const stopCalls = [...active.activeThreads].map((threadId) =>
      aiServiceAdminClient.stopAgentChat({ companyId, threadId }).catch(() => null),
    );
    await Promise.allSettled(stopCalls);
    // Notify bus too so any remote subscribers observe cleanly
    await eventBus?.requestStop?.(companyId, runId).catch(() => null);
    return { stopped: true, cancelledThreads: active.activeThreads.size };
  }

  // Cross-worker stop via Redis Pub/Sub (PM2 instances: 2)
  if (eventBus && typeof eventBus.requestStop === 'function') {
    const remoteRes = await eventBus.requestStop(companyId, runId).catch(() => ({ stopped: false }));
    if (remoteRes?.stopped) {
      return { stopped: true, cancelledThreads: 0, remote: true };
    }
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
  peerReview = false,
  effort = null,
  budgetTokens = null,
  pauseForApprovals = false,
  approvedPlan = null,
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
  const store = deps.store || teamRoomSessionService;
  const eventBus = deps.eventBus || defaultEventBus;
  const { imageAttachments, documentContext } = splitTeamAttachments(attachments);

  const safePersist = async (fn) => {
    try {
      return await fn();
    } catch (err) {
      console.warn('[TeamRoom] persistence skipped:', err?.message || err);
      return null;
    }
  };

  // Verify ownership of resumeRunId / resumeCheckpointRunId / retryRunId before accepting caller runId
  const rawResumeRun = resumeRunId ? await safePersist(() => store.getRun(companyId, resumeRunId)) : null;
  const verifiedResumeRun =
    rawResumeRun && (rawResumeRun.status === 'awaiting_plan' || rawResumeRun.status === 'planning')
      ? rawResumeRun
      : null;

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

  const existingRetryRun = retryRunId ? await safePersist(() => store.getRun(companyId, retryRunId)) : null;

  if (retryRunId && retryAgentId && !existingRetryRun) {
    rawEmit('team_error', {
      bundleId: retryRunId,
      runId: retryRunId,
      error: 'الجولة المطلوب إعادة تشغيل الوكيل فيها غير موجودة أو لا تنتمي لهذه الشركة.',
    });
    return;
  }

  const cappedAgentIds = Array.isArray(agentIds) ? agentIds.map(String).filter(Boolean).slice(0, 8) : [];

  const runId =
    (verifiedCheckpointRun ? verifiedCheckpointRun.id : null) ||
    (verifiedResumeRun ? verifiedResumeRun.id : null) ||
    (existingRetryRun ? existingRetryRun.id : null) ||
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

  await eventBus?.registerRun?.(runId, companyId, { traceId, roomId: roomId || null }).catch(() => null);
  const cleanupRemoteStop =
    (await eventBus?.onStopSignal?.(runId, () => {
      runState.stopped = true;
      try {
        abortController.abort();
      } catch (_) {}
      for (const threadId of [...runState.activeThreads]) {
        aiClient.stopAgentChat?.({ companyId, threadId }).catch(() => null);
      }
    }).catch(() => null)) || null;

  const emit = (type, data = {}) => {
    const payload = { ...data, traceId };
    if (type === 'room_created') {
      runState.roomId = payload.roomId || runState.roomId;
      runState.title = payload.title || runState.title;
    } else if (type === 'plan_updated' || type === 'plan_ready') {
      if (Array.isArray(payload.plan)) runState.plan = payload.plan.map((s) => ({ ...s }));
      if (typeof payload.rationale === 'string') runState.rationale = payload.rationale;
    } else if (type === 'agent_activity' && payload.agentId) {
      const cur = runState.liveActivities[payload.agentId] || {
        agentId: payload.agentId,
        agentName: payload.agentName || payload.agentId,
        activeTool: null,
        streamText: '',
      };
      if (payload.kind === 'tool_start') cur.activeTool = payload.tool || null;
      else if (payload.kind === 'tool_end') cur.activeTool = null;
      else if (payload.kind === 'text_delta' && typeof payload.delta === 'string') {
        cur.streamText = payload.replace ? payload.delta : `${cur.streamText}${payload.delta}`;
      }
      runState.liveActivities[payload.agentId] = cur;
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
      delete runState.liveActivities[payload.agentId];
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
    const stamped = published ? { ...payload, eventId: published.eventId, seq: published.seq } : payload;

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

  let currentRoom = null;
  let planSteps = [];
  let contributions = [];
  let drafts = [];
  let rationale = '';
  let blackboard = createEmptyBlackboard();
  let waveDecisions = [];
  let telemetry = createRunTelemetry({ traceId, effort: effort || 'standard', budgetTokens: budgetTokens || 60_000 });
  let resolvedRoomId = roomId || `room_${Date.now()}`;

  try {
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
    const effectiveGoal = String(goal || verifiedCheckpointRun?.goal || existingRetryRun?.goal || '').trim();
    if (!effectiveGoal) {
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
      peerReview: Boolean(peerReview),
      effort: effort || verifiedCheckpointRun?.telemetry?.effort || null,
    });
    const effortPreset = getEffortPreset(
      effectiveEffort,
      budgetTokens || verifiedCheckpointRun?.telemetry?.budgetTokens || null,
    );
    telemetry =
      verifiedCheckpointRun?.telemetry && typeof verifiedCheckpointRun.telemetry === 'object' && verifiedCheckpointRun.telemetry.traceId
        ? { ...createRunTelemetry({ traceId, effort: effortPreset.effort, budgetTokens: effortPreset.budgetTokens }), ...verifiedCheckpointRun.telemetry }
        : createRunTelemetry({ traceId, effort: effortPreset.effort, budgetTokens: effortPreset.budgetTokens });
    runState.telemetry = telemetry;
    emit('budget_updated', { bundleId, runId, roomId: resolvedRoomId, telemetry });

    // ── SINGLE-AGENT RETRY FLOW ──
    if (retryRunId && retryAgentId && existingRetryRun) {
      const targetAgent = activeById.get(String(retryAgentId));
      if (!targetAgent) {
        emit('team_error', { bundleId, runId, roomId: resolvedRoomId, error: 'الوكيل المطلوب إعادة تشغيله غير نشط أو غير موجود.' });
        return;
      }

      planSteps = Array.isArray(existingRetryRun.plan) ? existingRetryRun.plan.map((s) => ({ ...s })) : [];
      contributions = Array.isArray(existingRetryRun.contributions)
        ? existingRetryRun.contributions.filter((c) => String(c.agentId) !== String(retryAgentId))
        : [];
      drafts = Array.isArray(existingRetryRun.drafts)
        ? existingRetryRun.drafts.filter((d) => String(d.agentId) !== String(retryAgentId))
        : [];
      rationale = existingRetryRun.rationale || '';

      const step = planSteps.find((s) => String(s.agentId) === String(retryAgentId));
      const subtask = step?.subtask || effectiveGoal;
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
        previousContext,
        documentContext,
      });

      try {
        const result = await runSingleAgentStream({
          companyId,
          agent: targetAgent,
          prompt: workerPrompt,
          threadId,
          customerId: userId || undefined,
          attachments: imageAttachments,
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
        if (step) {
          step.status = 'failed';
          step.activeTool = null;
        }
        emit('agent_step_result', { bundleId, runId, roomId: resolvedRoomId, ...failEntry, drafts: [] });
      } finally {
        runState.activeThreads.delete(threadId);
      }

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

        synth = await synthesizeWithFallback({
          aiClient,
          companyId,
          goal: effectiveGoal,
          contributions,
          drafts,
          previousContext,
          peerReview: Boolean(peerReview),
          signal: abortController.signal,
          onDelta: (delta, replace) =>
            emit('synthesis_delta', { bundleId, runId, roomId: resolvedRoomId, delta, replace: Boolean(replace) }),
        });
        if (synthStep) synthStep.status = 'done';
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
        emit('synthesis_result', { bundleId, runId, roomId: resolvedRoomId, ...synth });
      } else if (synthStep) {
        synthStep.status = 'stopped';
        emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
      }
      if (drafts.length > 0) {
        emit('approval_bundle_created', { bundleId, runId, roomId: resolvedRoomId, drafts });
      }

      await safePersist(() =>
        store.updateRun(companyId, runId, {
          status: wasStopped ? 'stopped' : 'completed',
          plan: snapshotPlan(),
          contributions,
          synthesis: synth.summary,
          conflicts: synth.conflicts,
          nextSteps: synth.nextSteps,
          drafts,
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

      // Inject decided draft outcomes into Blackboard so downstream waves respect merchant approvals/rejections
      const approvedDecisions = drafts
        .filter((d) => d.status && d.status !== 'pending')
        .map((d) => ({
          draftId: d.id || d.draftId,
          actionType: d.action_type || d.tool || '',
          status: d.status,
          ...(d.decisionNote ? { note: d.decisionNote } : {}),
        }));
      blackboard = { ...blackboard, approvedDecisions, updatedAt: new Date().toISOString() };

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
          subtask: step.subtask || effectiveGoal,
          dependsOn: Array.isArray(step.dependsOn) ? step.dependsOn.map(String) : [],
          wave: wNum,
        });
      }
      for (const wKey of [...pendingByWave.keys()].sort((a, b) => a - b)) {
        waveQueue.push(pendingByWave.get(wKey));
      }

      emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
      emit('blackboard_updated', { bundleId, runId, roomId: resolvedRoomId, blackboard });
      await safePersist(() =>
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
              subtask: effectiveGoal,
              dependsOn: [],
              status: 'pending',
            },
          ];
          rationale = 'لا يوجد وكلاء نشطون حاليًا، تم توجيه الهدف للمنسّق العام.';
        } else {
          let aiPlan = null;
          const planStart = Date.now();
          if (typeof aiClient.planTeamGoal === 'function' && !abortController.signal.aborted) {
            const plannerGoal = documentContext
              ? `${effectiveGoal}\n\n[ملفات مرفقة للتحليل]:\n${documentContext.slice(0, 3500)}`
              : effectiveGoal;
            aiPlan = await aiClient
              .planTeamGoal({
                companyId,
                goal: plannerGoal,
                agents: candidates.map((a) => ({
                  id: String(a.id),
                  name: String(a.name || a.id),
                  role: normalizeRole(a.role),
                  description: String(a.description || '').slice(0, 200),
                  tools: Array.isArray(a.allowed_tools || a.allowedTools) ? (a.allowed_tools || a.allowedTools).slice(0, 15) : [],
                })),
                requestedAgentIds: effectiveRequestedIds,
                previousContext,
                maxAgents: effortPreset.maxAgents,
                includeManifestFallback: true,
                traceId,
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
          title: peerReview
            ? 'مراجعة متبادلة وتجميع المخرجات في خطة تنفيذية موحّدة وحزمة اعتمادات'
            : 'تجميع المخرجات في خطة تنفيذية موحّدة وحزمة اعتمادات',
          status: 'pending',
        },
      ];

      emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });

      // ── PLAN-REVIEW PAUSE MODE ──
      if (mode === 'plan' && !isResumingApproved) {
        if (runState.stopped || abortController.signal.aborted) {
          await safePersist(() => store.cancelPlannedRun?.(companyId, runId));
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
        await safePersist(() =>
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

      await safePersist(() =>
        store.updateRun(companyId, runId, {
          status: 'running',
          mode: 'execute',
          traceId,
          rationale,
          plan: planSteps,
          blackboard,
          telemetry,
          waveDecisions,
        }),
      );
    }

    // 4. Dynamic Wave Execution with Blackboard Handoff, Budget Guard, HITL Checkpoints, and Inter-Wave Replanning
    const extraConflicts = [];
    let waveIdx = 0;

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
            documentContext,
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
            void safePersist(() =>
              store.updateRun(companyId, runId, {
                status: 'running',
                plan: snapshotPlan(),
                contributions,
                drafts: dedupeDraftList(drafts),
                blackboard,
                telemetry,
                waveDecisions,
              }),
            );
          }
        }),
      );

      if (abortController.signal.aborted || runState.stopped) break;

      // ── Mid-Run HITL Approval Checkpoint (Flaw #3) ──
      const pendingWaveDrafts = waveNewDrafts.filter((d) => !d.status || d.status === 'pending');
      if (pauseForApprovals && pendingWaveDrafts.length > 0 && waveQueue.length > 0) {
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

        await safePersist(() =>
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

      // ── Dynamic Inter-Wave Review (Flaw #2 — bounded max_replans = 1) ──
      if (waveQueue.length > 0 && telemetry.replanCount < 1 && !telemetry.budgetExceeded) {
        const remainingFlat = waveQueue.flat();
        const failedIds = new Set(contributions.filter((c) => c.failed).map((c) => String(c.agentId)));
        const deterministicSkips = remainingFlat
          .filter((t) => Array.isArray(t.dependsOn) && t.dependsOn.length > 0 && t.dependsOn.every((d) => failedIds.has(String(d))))
          .map((t) => String(t.agentId));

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
        } else if (effortPreset.enableWaveReview && typeof aiClient.reviewTeamWave === 'function') {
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
              name: String(a.name || a.id),
              role: normalizeRole(a.role),
              description: String(a.description || '').slice(0, 140),
              tools: Array.isArray(a.allowed_tools || a.allowedTools) ? (a.allowed_tools || a.allowedTools).slice(0, 10) : [],
            }));

          reviewRes = await aiClient
            .reviewTeamWave({
              companyId,
              goal: effectiveGoal,
              waveIndex: waveIdx,
              completedContributions: contributions.map((c) => ({
                agent_id: c.agentId,
                agent_name: c.agentName,
                role: c.role || '',
                subtask: c.subtask || '',
                summary: c.summary || '',
                failed: Boolean(c.failed),
                tools_used: c.toolsUsed || [],
              })),
              remainingTasks: remainingFlat.map((t) => ({
                agent_id: t.agentId,
                agent_name: t.agentName,
                role: t.role || '',
                title: t.title || '',
                subtask: t.subtask || '',
                depends_on: t.dependsOn || [],
              })),
              availableAgents: availableForSpawn,
              blackboard,
              traceId,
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

        if (reviewRes && reviewRes.action && reviewRes.action !== 'continue') {
          telemetry.replanCount += 1;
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
            spawnedAgentId: reviewRes.spawn_task?.agent_id ? String(reviewRes.spawn_task.agent_id) : null,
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

            // Apply bounded spawn_agent (strictly validated active agent, total agents <= 8)
            const totalAgentsInPlan = planSteps.filter((s) => Boolean(s.agentId)).length;
            if (reviewRes.action === 'spawn_agent' && reviewRes.spawn_task?.agent_id && totalAgentsInPlan < 8) {
              const sid = String(reviewRes.spawn_task.agent_id);
              const spawnAgentObj = activeById.get(sid);
              const alreadyInPlan = planSteps.some((s) => String(s.agentId) === sid);
              if (spawnAgentObj && !alreadyInPlan) {
                const newTask = {
                  id: `agent_${sid}`,
                  agentId: sid,
                  agentName: String(spawnAgentObj.name || sid),
                  role: normalizeRole(spawnAgentObj.role),
                  title: String(reviewRes.spawn_task.title || `مهمة إضافية — ${spawnAgentObj.name}`).slice(0, 140),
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
          }
          emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
        }
      }

      waveIdx += 1;
    }

    // 4.5. True Bounded 1-Round Critic Verification (Flaw #5)
    const succeededContribs = contributions.filter((c) => !c.failed);
    if (
      peerReview &&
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
          goal: effectiveGoal,
          contributions: succeededContribs.map((c) => ({
            agent_id: c.agentId,
            agent_name: c.agentName,
            role: c.role || '',
            subtask: c.subtask || '',
            summary: c.summary || '',
            failed: false,
            tools_used: c.toolsUsed || [],
          })),
          blackboard,
          traceId,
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
          documentContext,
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

    // Detect conflicting sibling drafts before synthesis & approval bundle emission (Flaw #7)
    const conflictResult = detectDraftConflicts(dedupeDraftList(drafts));
    drafts = conflictResult.drafts;
    if (conflictResult.warnings.length > 0) {
      extraConflicts.push(...conflictResult.warnings);
    }

    // 5. Real Executive Synthesis Phase (with Fast-Path Single-Agent Skip when effort === 'fast')
    const synthStep = planSteps[planSteps.length - 1];
    let synthesis = { summary: '', conflicts: [], nextSteps: [] };
    const finalSucceeded = contributions.filter((c) => !c.failed);
    const finalFailed = contributions.filter((c) => c.failed);
    const useFastDirectSynth =
      effortPreset.skipSingleAgentSynth &&
      finalSucceeded.length === 1 &&
      finalFailed.length === 0 &&
      !peerReview &&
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
          peerReview: Boolean(peerReview),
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

    await safePersist(() =>
      store.updateRun(companyId, runId, {
        status: finalStatus,
        traceId,
        rationale,
        plan: planSteps,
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
      plan: planSteps,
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
    await safePersist(() =>
      store.updateRun(companyId, runId, {
        status: 'failed',
        traceId,
        plan: planSteps,
        contributions,
        drafts,
        blackboard,
        telemetry,
        waveDecisions,
        error: message,
      }),
    );
    emit('team_error', { bundleId, runId, error: message });
  } finally {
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
  const mappedContributions = contributions.map((c) => ({
    agent_id: c.agentId,
    agent_name: c.agentName,
    role: c.role || '',
    subtask: c.subtask || '',
    summary: c.summary || '',
    failed: Boolean(c.failed),
    tools_used: Array.isArray(c.toolsUsed) ? c.toolsUsed : [],
  }));
  const mappedDrafts = drafts.map((d) => ({
    id: d.id,
    action_type: d.action_type || d.tool || '',
    agent_name: d.agentName || '',
    action_args: d.action_args || {},
  }));

  if (typeof aiClient.streamSynthesizeTeamResults === 'function') {
    try {
      const response = await aiClient.streamSynthesizeTeamResults({
        companyId,
        goal,
        contributions: mappedContributions,
        drafts: mappedDrafts,
        previousContext,
        peerReview,
        traceId,
        signal,
      });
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

        const summary = String(finalPayload?.summary || streamedText || '').trim();
        if (summary) {
          return {
            summary,
            conflicts: Array.isArray(finalPayload?.conflicts) ? finalPayload.conflicts : [],
            nextSteps: Array.isArray(finalPayload?.next_steps || finalPayload?.nextSteps)
              ? (finalPayload.next_steps || finalPayload.nextSteps)
              : [],
            usage: finalPayload?.usage || null,
          };
        }
      }
    } catch (_) {
      // fall through to non-stream synthesizeTeamResults
    }
  }

  if (typeof aiClient.synthesizeTeamResults === 'function') {
    try {
      const res = await aiClient.synthesizeTeamResults({
        companyId,
        goal,
        contributions: mappedContributions,
        drafts: mappedDrafts,
        previousContext,
        peerReview,
        traceId,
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
  return buildFallbackSynthesis(goal, contributions, drafts);
}

module.exports = {
  runTeamOrchestration,
  stopTeamRun,
  subscribeToTeamRun,
  subscribeToTeamRunDistributed,
  splitTeamAttachments,
  extractMentionedAgentIds,
  filterEligibleAgents,
  buildDeterministicPlan,
  buildExecutionWaves,
  extractDraftsFromOutcome,
  buildFallbackSynthesis,
  runSingleAgentStream,
  detectDraftConflicts,
  classifyGoalEffort,
  _activeRuns: activeRuns,
};
