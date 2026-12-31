/**
 * @module teamRoomHelpers
 * @description Pure domain helpers for Team Room v4:
 *   - Effort & Token Budget Guard + Span Telemetry (Flaws #8 & #9)
 *   - Shared Typed Blackboard extraction & compact handoff (Flaw #4)
 *   - Approval Draft Conflict Grouping (Flaw #7)
 *   - Multi-vertical role & tool classification (Flaw #6)
 */

const EFFORT_PRESETS = {
  fast: {
    effort: 'fast',
    budgetTokens: 20_000,
    maxAgents: 2,
    enableWaveReview: false,
    skipSingleAgentSynth: true,
  },
  standard: {
    effort: 'standard',
    budgetTokens: 60_000,
    maxAgents: 5,
    enableWaveReview: true,
    skipSingleAgentSynth: false,
  },
  deep: {
    effort: 'deep',
    budgetTokens: 120_000,
    maxAgents: 8,
    enableWaveReview: true,
    skipSingleAgentSynth: false,
  },
};

const DEEP_GOAL_HINT = /(استراتيجي|خطة شاملة|تحليل شامل|مقارنة شاملة|حملة متكاملة|كامل الربع|مراجعة شاملة|audit|comprehensive|strategy)/i;

function classifyGoalEffort({
  goal = '',
  agentIds = [],
  mentionedIds = [],
  peerReview = false,
  effort = null,
} = {}) {
  const normalized = String(effort || '').trim().toLowerCase();
  if (normalized && EFFORT_PRESETS[normalized]) {
    return normalized;
  }
  const explicitCount = (Array.isArray(agentIds) ? agentIds.length : 0) || (Array.isArray(mentionedIds) ? mentionedIds.length : 0);
  const text = String(goal || '').trim();
  if (peerReview || explicitCount >= 4 || DEEP_GOAL_HINT.test(text) || text.length > 420) {
    return 'deep';
  }
  if (explicitCount === 1 && text.length <= 160) {
    return 'fast';
  }
  return 'standard';
}

function getEffortPreset(effort, customBudgetTokens = null) {
  const base = EFFORT_PRESETS[effort] || EFFORT_PRESETS.standard;
  const parsedBudget = Number(customBudgetTokens);
  const budgetTokens =
    Number.isFinite(parsedBudget) && parsedBudget >= 5_000 && parsedBudget <= 500_000
      ? Math.round(parsedBudget)
      : base.budgetTokens;
  return { ...base, budgetTokens };
}

function createRunTelemetry({ traceId, effort = 'standard', budgetTokens = 60_000 }) {
  return {
    traceId: String(traceId || ''),
    effort: String(effort || 'standard'),
    budgetTokens: Number(budgetTokens) || 60_000,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
    budgetExceeded: false,
    replanCount: 0,
    verificationRounds: 0,
    startedAt: new Date().toISOString(),
    spans: [],
  };
}

function estimateUsdFromTokens(promptTokens, completionTokens, model = '') {
  const m = String(model || '').toLowerCase();
  const [inRate, outRate] = /deepseek|flash|mini|haiku|nano/.test(m)
    ? [0.00015, 0.0006]
    : /\b(o1|o3)\b|pro|sonnet|opus|gpt-4o/.test(m)
      ? [0.0025, 0.01]
      : [0.0005, 0.0015];
  return Number((((promptTokens / 1000) * inRate) + ((completionTokens / 1000) * outRate)).toFixed(6));
}

function normalizeUsageObject(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const promptTokens = Number(raw.prompt_tokens ?? raw.promptTokens ?? raw.input_tokens ?? raw.inputTokens ?? 0) || 0;
  const completionTokens = Number(raw.completion_tokens ?? raw.completionTokens ?? raw.output_tokens ?? raw.outputTokens ?? 0) || 0;
  const totalTokens = Number(raw.total_tokens ?? raw.totalTokens ?? (promptTokens + completionTokens)) || 0;
  if (totalTokens <= 0 && promptTokens <= 0 && completionTokens <= 0) return null;
  const model = raw.model ? String(raw.model) : null;
  const rawCost = raw.cost_usd ?? raw.costUsd ?? raw.estimatedCostUsd;
  const costUsd =
    typeof rawCost === 'number' && Number.isFinite(rawCost) && rawCost >= 0
      ? Number(rawCost.toFixed(6))
      : estimateUsdFromTokens(promptTokens, completionTokens, model);
  return { promptTokens, completionTokens, totalTokens: totalTokens || (promptTokens + completionTokens), costUsd, model };
}

function addUsageToTelemetry(telemetry, rawUsage, fallbackChars = null) {
  if (!telemetry) return telemetry;
  let usage = normalizeUsageObject(rawUsage);
  if (!usage && fallbackChars && (fallbackChars.promptChars || fallbackChars.outputChars)) {
    const promptTokens = Math.max(1, Math.round((Number(fallbackChars.promptChars) || 0) / 4));
    const completionTokens = Math.max(1, Math.round((Number(fallbackChars.outputChars) || 0) / 4));
    usage = {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      costUsd: estimateUsdFromTokens(promptTokens, completionTokens, ''),
      model: null,
    };
  }
  if (!usage) return telemetry;
  telemetry.promptTokens += usage.promptTokens;
  telemetry.completionTokens += usage.completionTokens;
  telemetry.totalTokens += usage.totalTokens;
  telemetry.estimatedCostUsd = Number((telemetry.estimatedCostUsd + usage.costUsd).toFixed(6));
  if (telemetry.totalTokens >= telemetry.budgetTokens) {
    telemetry.budgetExceeded = true;
  }
  return telemetry;
}

function recordTelemetrySpan(telemetry, { name, status = 'ok', durationMs = 0, tokens = 0, agentId = null, detail = null }) {
  if (!telemetry) return;
  telemetry.spans.push({
    name: String(name || 'step'),
    status: String(status || 'ok'),
    durationMs: Math.max(0, Math.round(Number(durationMs) || 0)),
    tokens: Math.max(0, Math.round(Number(tokens) || 0)),
    ...(agentId ? { agentId: String(agentId) } : {}),
    ...(detail ? { detail: String(detail).slice(0, 200) } : {}),
    ts: new Date().toISOString(),
  });
  if (telemetry.spans.length > 60) {
    telemetry.spans = telemetry.spans.slice(-60);
  }
}

// ── Shared Typed Blackboard (Flaw #4) ──────────────────────────────────────

const ZERO_STOCK_REGEX = /(الكمية\s*[:=]?\s*0\b|رصيد\s*[:=]?\s*0\b|المخزون\s*[:=]?\s*0\b|نفد(?:ت)?\s+بالكامل|غير متوفر بالمخزون|stock\s*[:=]?\s*0\b|quantity\s*[:=]?\s*0\b|out\s+of\s+stock)/i;
const ENTITY_ID_REGEX = /\b(SKU[-_][A-Z0-9-]+|ORD[-_][A-Z0-9-]+|PROD[-_][A-Z0-9-]+|CAMP[-_][A-Z0-9-]+|CASE[-_][A-Z0-9-]+|#[0-9]{3,10})\b/gi;
const METRIC_LINE_REGEX = /([\u0600-\u06FFa-zA-Z0-9_\s]{2,32})[:=]\s*([0-9]+(?:[.,][0-9]+)?\s*(?:%|ج\.م|جنيه|ريال|دولار|USD|EGP|SAR|قطعة|طلب|عميل|طالب|حالة|يوم|أيام)?)/g;

function createEmptyBlackboard() {
  return {
    version: 0,
    updatedAt: null,
    signals: {
      zeroStockDetected: false,
      blockers: [],
    },
    entities: [],
    entries: [],
    approvedDecisions: [],
  };
}

function compactToolArtifact(tc) {
  if (!tc || typeof tc !== 'object') return null;
  const tool = String(tc.tool || tc.name || tc.action_type || '').trim();
  if (!tool) return null;
  const rawResult = tc.result ?? tc.output ?? tc.data ?? null;
  let snippet = null;
  if (rawResult !== null && rawResult !== undefined) {
    if (typeof rawResult === 'string') {
      snippet = rawResult.slice(0, 320);
    } else if (typeof rawResult === 'object') {
      try {
        snippet = JSON.stringify(rawResult).slice(0, 320);
      } catch (_) {}
    }
  }
  return {
    tool,
    status: String(tc.status || 'ok'),
    ...(tc.draft_id || tc.draftId ? { draftId: String(tc.draft_id || tc.draftId) } : {}),
    ...(snippet ? { output: snippet } : {}),
  };
}

function extractBlackboardEntry({ agentId, agentName, role, wave = 1, summary = '', toolCalls = [], toolsUsed = [], drafts = [], failed = false }) {
  const text = String(summary || '');
  const entities = [...new Set((text.match(ENTITY_ID_REGEX) || []).map((s) => s.trim()))].slice(0, 15);

  const metrics = {};
  let match;
  METRIC_LINE_REGEX.lastIndex = 0;
  while ((match = METRIC_LINE_REGEX.exec(text)) !== null && Object.keys(metrics).length < 10) {
    const label = match[1].trim().replace(/^[-•*\d.)\s]+/, '');
    const value = match[2].trim();
    if (label.length >= 2 && label.length <= 36) {
      metrics[label] = value;
    }
  }

  const keyFacts = text
    .split('\n')
    .map((l) => l.trim().replace(/^[-•*#]+\s*/, ''))
    .filter((l) => l.length >= 8)
    .slice(0, 4)
    .map((l) => l.slice(0, 220));

  const toolArtifacts = (Array.isArray(toolCalls) ? toolCalls : [])
    .map(compactToolArtifact)
    .filter(Boolean)
    .slice(0, 8);

  const zeroStock = !failed && ZERO_STOCK_REGEX.test(text);

  return {
    agentId: String(agentId || ''),
    agentName: String(agentName || ''),
    role: String(role || ''),
    wave: Number(wave) || 1,
    failed: Boolean(failed),
    zeroStock,
    entities,
    metrics,
    keyFacts,
    toolsUsed: Array.isArray(toolsUsed) ? toolsUsed.slice(0, 10) : [],
    toolArtifacts,
    draftIds: (Array.isArray(drafts) ? drafts : []).map((d) => String(d.id || d.draftId || '')).filter(Boolean),
    updatedAt: new Date().toISOString(),
  };
}

function mergeBlackboard(current, entry) {
  const base = current && typeof current === 'object' ? current : createEmptyBlackboard();
  const entries = [
    ...(Array.isArray(base.entries) ? base.entries.filter((e) => String(e.agentId) !== String(entry.agentId)) : []),
    entry,
  ];
  const allEntities = [...new Set([...(Array.isArray(base.entities) ? base.entities : []), ...(entry.entities || [])])].slice(0, 40);
  const blockers = [...(base.signals?.blockers || [])];
  if (entry.zeroStock) {
    const note = `${entry.agentName}: تم رصد نفاد مخزون (رصيد 0)`;
    if (!blockers.includes(note)) blockers.push(note);
  }
  return {
    version: (Number(base.version) || 0) + 1,
    updatedAt: new Date().toISOString(),
    signals: {
      zeroStockDetected: Boolean(base.signals?.zeroStockDetected || entry.zeroStock),
      blockers: blockers.slice(0, 10),
    },
    entities: allEntities,
    entries,
    approvedDecisions: Array.isArray(base.approvedDecisions) ? base.approvedDecisions : [],
  };
}

function formatBlackboardForPrompt(blackboard, filterAgentIds = null) {
  if (!blackboard || typeof blackboard !== 'object') return '';
  const allEntries = Array.isArray(blackboard.entries) ? blackboard.entries : [];
  const relevant = Array.isArray(filterAgentIds) && filterAgentIds.length > 0
    ? allEntries.filter((e) => !e.failed && filterAgentIds.includes(String(e.agentId)))
    : allEntries.filter((e) => !e.failed);

  // Strip untrusted free-text notes defensively; keep only structured decision metadata.
  const approvedDecisions = Array.isArray(blackboard.approvedDecisions)
    ? blackboard.approvedDecisions
        .map((d) => ({
          draftId: String(d?.draftId || d?.id || ''),
          actionType: String(d?.actionType || d?.action_type || ''),
          status: String(d?.status || ''),
        }))
        .filter((d) => d.draftId)
    : [];

  const signals = blackboard.signals && typeof blackboard.signals === 'object' ? blackboard.signals : {};
  const entities = Array.isArray(blackboard.entities) ? blackboard.entities.slice(0, 20) : [];

  if (relevant.length === 0 && approvedDecisions.length === 0) return '';

  const MAX_CHARS = 3800;

  const buildFindings = (includeArtifacts, maxFacts, maxFactLen) =>
    relevant.map((e) => ({
      agent: e.agentName,
      role: e.role,
      metrics: e.metrics || {},
      entities: Array.isArray(e.entities) ? e.entities.slice(0, 8) : [],
      keyFacts: Array.isArray(e.keyFacts)
        ? e.keyFacts.slice(0, maxFacts).map((f) => String(f).slice(0, maxFactLen))
        : [],
      ...(includeArtifacts && e.toolArtifacts?.length
        ? {
            toolArtifacts: e.toolArtifacts.slice(0, 4).map((a) => ({
              tool: a.tool,
              status: a.status,
              ...(a.draftId ? { draftId: a.draftId } : {}),
              ...(a.output ? { output: String(a.output).slice(0, 180) } : {}),
            })),
          }
        : {}),
    }));

  // Place approvedDecisions and signals FIRST so critical governance state is never truncated.
  const makePayload = (findings, entLimit = 20) => {
    const obj = {};
    if (approvedDecisions.length > 0) obj.approvedDecisions = approvedDecisions;
    obj.signals = signals;
    if (entities.length > 0 && entLimit > 0) obj.entities = entities.slice(0, entLimit);
    obj.findings = findings;
    return obj;
  };

  let out = JSON.stringify(makePayload(buildFindings(true, 4, 220)));
  if (out.length <= MAX_CHARS) return out;

  out = JSON.stringify(makePayload(buildFindings(false, 4, 180)));
  if (out.length <= MAX_CHARS) return out;

  out = JSON.stringify(makePayload(buildFindings(false, 2, 120), 12));
  if (out.length <= MAX_CHARS) return out;

  const minimalFindings = relevant.map((e) => ({
    agent: e.agentName,
    role: e.role,
    metrics: e.metrics || {},
    keyFacts: Array.isArray(e.keyFacts) && e.keyFacts[0] ? [String(e.keyFacts[0]).slice(0, 90)] : [],
  }));
  while (minimalFindings.length > 0) {
    out = JSON.stringify(makePayload(minimalFindings, 8));
    if (out.length <= MAX_CHARS) return out;
    minimalFindings.shift();
  }

  out = JSON.stringify(makePayload([], 5));
  if (out.length <= MAX_CHARS) return out;

  const keptDecisions = [...approvedDecisions];
  while (keptDecisions.length > 0) {
    const attempt = JSON.stringify({ approvedDecisions: keptDecisions, signals });
    if (attempt.length <= MAX_CHARS) return attempt;
    keptDecisions.pop();
  }
  return JSON.stringify({ signals: { zeroStockDetected: Boolean(signals.zeroStockDetected), blockers: [] } });
}

// ── Approval Draft Conflict Detection (Flaw #7) ────────────────────────────

function canonicalizeJson(value) {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function classifyActionFamily(actionType) {
  const t = String(actionType || '').toLowerCase();
  if (/discount|coupon|price|pricing|promo|offer/.test(t)) return 'pricing_offer';
  if (/facebook_ad|tiktok_ad|google_ad|campaign|ad_budget|ad_create/.test(t)) return 'ad_campaign';
  if (/inventory|stock|restock/.test(t)) return 'inventory_update';
  if (/order_cancel|order_status|shipping|shipment/.test(t)) return 'order_fulfillment';
  if (/theme|banner|storefront|landing/.test(t)) return 'storefront_edit';
  return t || 'generic_action';
}

function extractTargetEntityKey(actionArgs) {
  if (!actionArgs || typeof actionArgs !== 'object') return 'global';
  const keyGroups = [
    ['sku', ['sku']],
    ['product_id', ['product_id', 'productId']],
    ['product_name', ['product_name', 'productName']],
    ['campaign_id', ['campaign_id', 'campaignId']],
    ['order_id', ['order_id', 'orderId']],
    ['category_id', ['category_id', 'categoryId']],
    ['target_id', ['target_id', 'targetId']],
    ['code', ['code', 'coupon_code', 'couponCode', 'discount_code', 'discountCode']],
    ['campaign_name', ['campaign_name', 'campaignName']],
    ['name', ['name']],
    ['title', ['title']],
  ];
  for (const [canonicalKey, aliases] of keyGroups) {
    for (const k of aliases) {
      const val = actionArgs[k];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return `${canonicalKey}:${String(val).trim().toLowerCase()}`;
      }
    }
  }
  return 'global';
}

function detectDraftConflicts(drafts = []) {
  const list = Array.isArray(drafts) ? drafts.map((d) => ({ ...d })) : [];
  if (list.length < 2) {
    return { drafts: list, conflictGroups: [], warnings: [] };
  }

  // Clear previous transient conflict tags before recomputing cleanly
  for (const d of list) {
    delete d.conflictGroupId;
    delete d.conflictWarning;
  }

  const buckets = new Map();
  for (const draft of list) {
    // R2-H5: Bucket both 'pending' (or missing status) AND 'approved' drafts together
    // (skip only 'rejected' and 'failed') so approving sibling A never strips
    // conflictGroupId from pending sibling B on checkpoint resume or single-agent retry.
    const status = String(draft.status || 'pending').trim().toLowerCase();
    if (status === 'rejected' || status === 'failed') continue;
    const family = classifyActionFamily(draft.action_type || draft.tool);
    const target = extractTargetEntityKey(draft.action_args);
    const bucketKey = `${family}::${target}`;
    if (!buckets.has(bucketKey)) buckets.set(bucketKey, []);
    buckets.get(bucketKey).push(draft);
  }

  const conflictGroups = [];
  const warnings = [];
  let groupCounter = 0;

  for (const [bucketKey, items] of buckets.entries()) {
    if (items.length < 2) continue;
    const signatures = new Set(items.map((d) => canonicalizeJson(d.action_args || {})));
    const agentNames = [...new Set(items.map((d) => d.agentName || d.agentId).filter(Boolean))];
    // Conflict when >=2 drafts target the same entity/family with differing parameters or from different agents
    if (signatures.size >= 2 || agentNames.length >= 2) {
      groupCounter += 1;
      const groupId = `cg_${groupCounter}`;
      const familyLabel = bucketKey.split('::')[0];
      const warning = `تعارض في حزمة الاعتمادات (${familyLabel}): يوجد ${items.length} إجراءات متنافسة على نفس العنصر (${agentNames.join(' مقابل ')}) — اختر إجراءً واحدًا فقط للاعتماد.`;
      for (const item of items) {
        item.conflictGroupId = groupId;
        item.conflictWarning = warning;
      }
      conflictGroups.push({
        id: groupId,
        family: familyLabel,
        draftIds: items.map((i) => i.id || i.draftId),
        warning,
      });
      warnings.push(warning);
    }
  }

  return { drafts: list, conflictGroups, warnings };
}

// ── Multi-Vertical Role Metadata (Flaw #6 Node Fallback Parity) ────────────

const MULTI_VERTICAL_KEYWORDS = {
  EDUCATION_CENTER: ['طالب', 'طلاب', 'كورس', 'كورسات', 'دورة', 'أكاديمية', 'حضور', 'غياب', 'امتحان', 'student', 'course', 'education'],
  EDUCATION: ['طالب', 'طلاب', 'كورس', 'دورة', 'أكاديمية', 'education', 'course'],
  DENTAL_LAB: ['معمل', 'أسنان', 'اسنان', 'زيركون', 'زركون', 'تركيبة', 'تيجان', 'حالة', 'dental', 'lab', 'crown'],
  CLINIC: ['عيادة', 'مريض', 'مرضى', 'كشف', 'موعد', 'مواعيد', 'طبيب', 'clinic', 'patient', 'appointment'],
  HOTEL: ['فندق', 'غرفة', 'غرف', 'نزيل', 'إشغال', 'إقامة', 'حجز', 'hotel', 'room', 'guest', 'occupancy'],
  AGENCY: ['وكالة', 'أجينسي', 'عملاء الوكالة', 'تسليمات', 'مشروع', 'باقة', 'agency', 'client', 'deliverable'],
  HR: ['موظف', 'موظفين', 'موارد بشرية', 'رواتب', 'حضور', 'إجازة', 'hr', 'payroll', 'attendance'],
  AOV_SPECIALIST: ['متوسط الطلب', 'باندل', 'سلة', 'باقة', 'aov', 'bundle', 'upsell'],
  RETENTION: ['ولاء', 'احتفاظ', 'استرجاع', 'نقاط', 'retention', 'loyalty', 'winback'],
  GROWTH: ['نمو', 'توسع', 'قمع', 'funnel', 'growth'],
  ANALYTICS: ['تحليل', 'إحصائيات', 'إيراد', 'أرباح', 'kpi', 'analytics', 'revenue'],
  EXECUTIVE_ASSISTANT: ['تنفيذي', 'خطة', 'استراتيجية', 'قرار', 'أولوية', 'executive', 'strategy'],
};

const MULTI_VERTICAL_STAGE_1 = new Set([
  'EDUCATION_CENTER',
  'EDUCATION',
  'DENTAL_LAB',
  'CLINIC',
  'HOTEL',
  'HR',
  'ANALYTICS',
]);

const MULTI_VERTICAL_STAGE_2 = new Set([
  'AGENCY',
  'AOV_SPECIALIST',
  'RETENTION',
  'GROWTH',
  'EXECUTIVE_ASSISTANT',
]);

module.exports = {
  EFFORT_PRESETS,
  classifyGoalEffort,
  getEffortPreset,
  createRunTelemetry,
  estimateUsdFromTokens,
  addUsageToTelemetry,
  recordTelemetrySpan,
  normalizeUsageObject,
  createEmptyBlackboard,
  extractBlackboardEntry,
  mergeBlackboard,
  formatBlackboardForPrompt,
  canonicalizeJson,
  detectDraftConflicts,
  MULTI_VERTICAL_KEYWORDS,
  MULTI_VERTICAL_STAGE_1,
  MULTI_VERTICAL_STAGE_2,
};
