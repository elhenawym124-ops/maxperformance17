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

function buildWorkerPrompt({ goal, agent, subtask, upstreamContributions, previousContext }) {
  const parts = [
    `[غرفة الفريق — دورك: ${agent.name}${agent.role ? ` (${agent.role})` : ''}]`,
    `الهدف العام للمدير: ${goal}`,
    `مهمتك الفرعية المحددة: ${subtask}`,
  ];

  if (previousContext) {
    parts.push(`\n[سياق جولات سابقة في نفس الغرفة]:\n${previousContext}`);
  }

  if (Array.isArray(upstreamContributions) && upstreamContributions.length > 0) {
    const brief = upstreamContributions
      .map((u) => `• ${u.agentName} (${u.role || 'AGENT'}):\n${String(u.summary || '').slice(0, 1500)}`)
      .join('\n\n');
    parts.push(`\n[نتائج زملائك التي يجب البناء عليها مباشرة دون إعادة العمل]:\n${brief}`);
  }

  parts.push(
    '\n[تعليمات الإخراج]: استخدم أدواتك لاستخراج الأرقام الحقيقية فقط، قدّم خلاصة عملية مركزة ومرتبة ضمن تخصصك فقط، وإذا تطلّب التنفيذ تعديلًا يحتاج موافقة المدير جهّز المسودة فورًا.',
  );

  return parts.join('\n');
}

async function stopTeamRun(companyId, runId) {
  if (!companyId || !runId) return { stopped: false };
  const active = activeRuns.get(String(runId));
  if (!active || active.companyId !== String(companyId)) {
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
  return { stopped: true, cancelledThreads: active.activeThreads.size };
}

/**
 * Main streaming orchestration entrypoint.
 */
async function runTeamOrchestration({
  companyId,
  userId = null,
  goal,
  agentIds = [],
  roomId = null,
  mode = 'execute', // 'execute' | 'plan'
  approvedPlan = null,
  resumeRunId = null,
  retryRunId = null,
  retryAgentId = null,
  attachments = [],
  emit,
  signal,
  deps = {},
}) {
  const aiClient = deps.aiClient || aiServiceAdminClient;
  const store = deps.store || teamRoomSessionService;

  const safePersist = async (fn) => {
    try {
      return await fn();
    } catch (err) {
      console.warn('[TeamRoom] persistence skipped:', err?.message || err);
      return null;
    }
  };

  // Verify ownership of resumeRunId / retryRunId before accepting a caller-supplied runId
  const rawResumeRun = resumeRunId ? await safePersist(() => store.getRun(companyId, resumeRunId)) : null;
  const verifiedResumeRun =
    rawResumeRun && (rawResumeRun.status === 'awaiting_plan' || rawResumeRun.status === 'planning')
      ? rawResumeRun
      : null;
  const existingRetryRun = retryRunId ? await safePersist(() => store.getRun(companyId, retryRunId)) : null;

  if (retryRunId && retryAgentId && !existingRetryRun) {
    emit('team_error', {
      bundleId: retryRunId,
      runId: retryRunId,
      error: 'الجولة المطلوب إعادة تشغيل الوكيل فيها غير موجودة أو لا تنتمي لهذه الشركة.',
    });
    return;
  }

  const cappedAgentIds = Array.isArray(agentIds) ? agentIds.map(String).filter(Boolean).slice(0, 8) : [];

  const runId =
    (verifiedResumeRun ? verifiedResumeRun.id : null) ||
    (existingRetryRun ? existingRetryRun.id : null) ||
    `run_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const bundleId = runId;

  if (activeRuns.has(runId)) {
    emit('team_error', { bundleId, runId, error: 'هذه الجولة قيد التشغيل بالفعل — انتظر انتهاءها أو أوقفها أولًا.' });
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
    void stopTeamRun(companyId, runId);
  };
  if (signal) {
    if (signal.aborted) abortController.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const runState = {
    companyId: String(companyId),
    abortController,
    activeThreads: new Set(),
    stopped: false,
  };
  activeRuns.set(runId, runState);

  let currentRoom = null;
  let planSteps = [];
  let contributions = [];
  let drafts = [];
  let rationale = '';

  try {
    // 1. Load or create room + previous context (prefer authoritative run.roomId over caller roomId)
    const authoritativeRoomId = existingRetryRun?.roomId || verifiedResumeRun?.roomId || roomId;
    if (authoritativeRoomId) {
      currentRoom = await safePersist(() => store.getRoom(companyId, authoritativeRoomId));
    }
    if (!currentRoom) {
      currentRoom = await safePersist(() =>
        store.createRoom({
          companyId,
          userId,
          title: goal || existingRetryRun?.goal || verifiedResumeRun?.goal || 'غرفة فريق جديدة',
          selectedAgentIds: cappedAgentIds,
        }),
      );
    }
    const resolvedRoomId = currentRoom?.id || roomId || `room_${Date.now()}`;
    const effectiveGoal = String(goal || existingRetryRun?.goal || '').trim();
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
      });

      try {
        const result = await runSingleAgentStream({
          companyId,
          agent: targetAgent,
          prompt: workerPrompt,
          threadId,
          customerId: userId || undefined,
          attachments,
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

    // 3. Planning Phase (use approvedPlan if resuming from review, else run AI Planner + fallback)
    const isResumingApproved = Array.isArray(approvedPlan) && approvedPlan.length > 0;
    let plannedTasks = [];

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
            plan: planSteps,
            selectedAgentIds: cappedAgentIds,
          }),
        );
      }

      const candidates = filterEligibleAgents(rawAgents, cappedAgentIds, effectiveGoal);
      if (candidates.length === 0) {
        // Zero active agents in this company — fall back cleanly to executive-assistant-agent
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
        // Try AI Planner first, fall back to deterministic role/keyword DAG planner
        let aiPlan = null;
        if (typeof aiClient.planTeamGoal === 'function' && !abortController.signal.aborted) {
          aiPlan = await aiClient
            .planTeamGoal({
              companyId,
              goal: effectiveGoal,
              agents: candidates.map((a) => ({
                id: String(a.id),
                name: String(a.name || a.id),
                role: normalizeRole(a.role),
                description: String(a.description || '').slice(0, 200),
                tools: Array.isArray(a.allowed_tools || a.allowedTools) ? (a.allowed_tools || a.allowedTools).slice(0, 15) : [],
              })),
              requestedAgentIds: cappedAgentIds,
              previousContext,
              maxAgents: 5,
            })
            .catch(() => null);
        }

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
          const det = buildDeterministicPlan(effectiveGoal, candidates, cappedAgentIds, 4);
          plannedTasks = det.tasks;
          rationale = det.rationale;
        }
      }
    } else {
      // Strictly validate user-edited approvedPlan against this company's active agents (capped to 8)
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
            plan: [],
            selectedAgentIds: plannedTasks.map((t) => t.agentId),
          }),
        );
      }
    }

    const waves = buildExecutionWaves(plannedTasks);
    const orderedTasks = waves.flat();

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
      { id: 'synthesize', title: 'تجميع المخرجات في خطة تنفيذية موحّدة وحزمة اعتمادات', status: 'pending' },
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
          stopped: true,
        });
        return;
      }
      await safePersist(() =>
        store.updateRun(companyId, runId, {
          status: 'awaiting_plan',
          rationale,
          plan: snapshotPlan(),
        }),
      );
      emit('plan_ready', {
        bundleId,
        runId,
        roomId: resolvedRoomId,
        rationale,
        plan: snapshotPlan(),
        tasks: orderedTasks,
      });
      return;
    }

    await safePersist(() =>
      store.updateRun(companyId, runId, {
        status: 'running',
        mode: 'execute',
        rationale,
        plan: planSteps,
      }),
    );

    // 4. Execute Waves in Parallel with Upstream Context Chaining & Live Streaming
    const completedByAgentId = new Map();

    for (const wave of waves) {
      if (abortController.signal.aborted || runState.stopped) break;

      await Promise.allSettled(
        wave.map(async (task) => {
          if (abortController.signal.aborted || runState.stopped) return;

          const step = planSteps.find((s) => s.id === `agent_${task.agentId}`);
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
            wave: task.wave,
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
            previousContext,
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
              attachments,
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
              if (result.drafts?.length) drafts.push(...result.drafts);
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
            if (result.drafts?.length) drafts.push(...result.drafts);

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
            if (step) {
              step.status = 'failed';
              step.activeTool = null;
            }
            emit('agent_step_result', { bundleId, runId, roomId: resolvedRoomId, ...failEntry, drafts: [] });
          } finally {
            runState.activeThreads.delete(threadId);
            emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
          }
        }),
      );
    }

    drafts = dedupeDraftList(drafts);

    // 5. Real Executive Synthesis Phase
    const synthStep = planSteps[planSteps.length - 1];
    let synthesis = { summary: '', conflicts: [], nextSteps: [] };

    if (!runState.stopped && !abortController.signal.aborted && contributions.length > 0) {
      if (synthStep) synthStep.status = 'running';
      emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
      emit('synthesis_started', { bundleId, runId, roomId: resolvedRoomId });

      synthesis = await synthesizeWithFallback({
        aiClient,
        companyId,
        goal: effectiveGoal,
        contributions,
        drafts,
        previousContext,
      });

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
    } else if (synthStep) {
      synthStep.status = runState.stopped ? 'stopped' : 'done';
      if (contributions.length > 0) {
        synthesis = buildFallbackSynthesis(effectiveGoal, contributions, drafts);
      }
      emit('plan_updated', { bundleId, runId, roomId: resolvedRoomId, plan: snapshotPlan(), rationale });
    }

    if (drafts.length > 0) {
      emit('approval_bundle_created', { bundleId, runId, roomId: resolvedRoomId, drafts });
    }

    const finalStatus = runState.stopped || abortController.signal.aborted ? 'stopped' : 'completed';
    await safePersist(() =>
      store.updateRun(companyId, runId, {
        status: finalStatus,
        rationale,
        plan: planSteps,
        contributions,
        synthesis: synthesis.summary,
        conflicts: synthesis.conflicts,
        nextSteps: synthesis.nextSteps,
        drafts,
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
      stopped: finalStatus === 'stopped',
    });
  } catch (error) {
    const message = error?.message || 'تعذر تشغيل غرفة الفريق';
    await safePersist(() =>
      store.updateRun(companyId, runId, {
        status: 'failed',
        plan: planSteps,
        contributions,
        drafts,
        error: message,
      }),
    );
    emit('team_error', { bundleId, runId, error: message });
  } finally {
    if (signal) {
      try {
        signal.removeEventListener('abort', onExternalAbort);
      } catch (_) {}
    }
    activeRuns.delete(runId);
  }
}

async function synthesizeWithFallback({ aiClient, companyId, goal, contributions, drafts, previousContext }) {
  if (typeof aiClient.synthesizeTeamResults === 'function') {
    try {
      const res = await aiClient.synthesizeTeamResults({
        companyId,
        goal,
        contributions: contributions.map((c) => ({
          agent_id: c.agentId,
          agent_name: c.agentName,
          role: c.role || '',
          subtask: c.subtask || '',
          summary: c.summary || '',
          failed: Boolean(c.failed),
          tools_used: Array.isArray(c.toolsUsed) ? c.toolsUsed : [],
        })),
        drafts: drafts.map((d) => ({
          id: d.id,
          action_type: d.action_type || d.tool || '',
          agent_name: d.agentName || '',
          action_args: d.action_args || {},
        })),
        previousContext,
      });
      if (res && String(res.summary || '').trim()) {
        return {
          summary: String(res.summary).trim(),
          conflicts: Array.isArray(res.conflicts) ? res.conflicts : [],
          nextSteps: Array.isArray(res.next_steps || res.nextSteps) ? (res.next_steps || res.nextSteps) : [],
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
  filterEligibleAgents,
  buildDeterministicPlan,
  buildExecutionWaves,
  extractDraftsFromOutcome,
  buildFallbackSynthesis,
  runSingleAgentStream,
  _activeRuns: activeRuns,
};
