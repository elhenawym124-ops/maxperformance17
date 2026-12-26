/**
 * @module agentChangeLogService
 * @description Merchant-facing agent config change log.
 *
 * Writes structured before/after diffs into public.activity_logs so the agent
 * profile "سجل التغييرات" tab can answer: who changed what, when, and from
 * which surface. Rows are append-only — the merchant never rewrites them.
 *
 * Every helper is best-effort: a logging failure must never fail the save that
 * triggered it.
 */

const TRACKED_FILES = ['SOUL.md', 'AGENTS.md', 'TOOLS.md', 'PERSONA.md', 'MERCHANT_RULES.md'];
const TRACKED_FIELDS = ['name', 'description', 'icon', 'model'];
const TRACKED_LISTS = ['allowedSkills', 'allowedTools', 'allowedChannels'];
const MAX_VALUE_CHARS = 4000;

function clip(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? null);
  if (text == null) return { value: '', truncated: false };
  if (text.length <= MAX_VALUE_CHARS) return { value: text, truncated: false };
  return { value: text.slice(0, MAX_VALUE_CHARS), truncated: true };
}

function pushChange(changes, field, before, after) {
  if (before === after) return;
  const next = clip(after);
  const entry = { field, before: clip(before).value, after: next.value };
  if (next.truncated) entry.truncated = true;
  changes.push(entry);
}

/**
 * Diff the four prompt files + the agent's identity fields + config keys.
 * `before` is the payload returned by aiServiceAdminClient.getAgentFiles.
 */
function computeChanges(before = {}, body = {}) {
  const changes = [];
  const beforeFiles = before.files || {};
  const beforeAgent = before.agent || {};
  const afterFiles = body.files || {};

  for (const file of TRACKED_FILES) {
    if (afterFiles[file] === undefined) continue;
    pushChange(changes, file, beforeFiles[file] || '', afterFiles[file] || '');
  }

  for (const field of TRACKED_FIELDS) {
    if (body[field] === undefined) continue;
    pushChange(changes, field, beforeAgent[field] || '', body[field] || '');
  }

  if (body.config && typeof body.config === 'object') {
    const beforeConfig = beforeAgent.config && typeof beforeAgent.config === 'object' ? beforeAgent.config : {};
    const keys = new Set([...Object.keys(beforeConfig), ...Object.keys(body.config)]);
    for (const key of keys) {
      pushChange(changes, `config.${key}`, beforeConfig[key] ?? '', body.config[key] ?? '');
    }
  }

  // Skills/tools/channels are licence changes, not prose: track them as lists.
  for (const list of TRACKED_LISTS) {
    if (!Array.isArray(body[list])) continue;
    if (!Array.isArray(beforeAgent[list])) continue; // no baseline → cannot diff
    const beforeList = beforeAgent[list];
    const nextList = body[list];
    const added = nextList.filter((item) => !beforeList.includes(item));
    const removed = beforeList.filter((item) => !nextList.includes(item));
    if (!added.length && !removed.length) continue;
    changes.push({
      field: list,
      before: beforeList.join(', '),
      after: nextList.join(', '),
      added,
      removed,
    });
  }

  return changes;
}

const FIELD_LABELS = {
  'SOUL.md': 'الهوية',
  'AGENTS.md': 'قواعد التنسيق',
  'TOOLS.md': 'تعليمات الأدوات',
  'PERSONA.md': 'تعليمات المتجر',
  'MERCHANT_RULES.md': 'قواعد المتجر الخاصة',
  name: 'الاسم',
  description: 'الوصف',
  icon: 'الأيقونة',
  model: 'الموديل',
  allowedSkills: 'المهارات',
  allowedTools: 'الأدوات',
  allowedChannels: 'قنوات الرد',
};

function describeChanges(changes) {
  if (!changes.length) return 'تعديل إعدادات الوكيل';
  const labels = [...new Set(changes.map((c) => FIELD_LABELS[c.field] || c.field))];
  return `تعديل إعدادات الوكيل: ${labels.join('، ')}`;
}

/**
 * Append one change-log row. Returns true when a row was written.
 * Never throws.
 */
async function recordAgentConfigChange({ prisma, companyId, agentId, userId, before, body, source = 'ui' }) {
  try {
    if (!prisma || !companyId || !agentId || !body) return false;
    const changes = computeChanges(before || {}, body);
    if (!changes.length) return false;

    await prisma.activityLog.create({
      data: {
        companyId,
        userId: userId || null,
        category: 'AI_AGENT',
        action: 'AGENT_CONFIG_UPDATED',
        description: describeChanges(changes),
        targetType: 'AGENT',
        targetId: agentId,
        severity: 'MEDIUM',
        isSuccess: true,
        metadata: JSON.stringify({
          agentId,
          source,
          count: changes.length,
          fields: changes.map((c) => c.field),
          changes,
        }),
      },
    });
    return true;
  } catch (error) {
    console.warn('[AgentChangeLog] failed to record change:', error.message);
    return false;
  }
}

/**
 * Append one lifecycle event (status, archive, create, reconcile…).
 * Config edits go through `recordAgentConfigChange`; everything else lands here.
 * Never throws.
 */
async function recordAgentEvent({
  prisma,
  companyId,
  agentId,
  userId,
  action,
  description,
  severity = 'MEDIUM',
  source = 'ui',
  metadata = {},
}) {
  try {
    if (!prisma || !companyId || !agentId || !action) return false;
    await prisma.activityLog.create({
      data: {
        companyId,
        userId: userId || null,
        category: 'AI_AGENT',
        action,
        description: description || action,
        targetType: 'AGENT',
        targetId: agentId,
        severity,
        isSuccess: true,
        metadata: JSON.stringify({ agentId, source, ...metadata }),
      },
    });
    return true;
  } catch (error) {
    console.warn('[AgentChangeLog] failed to record event:', error.message);
    return false;
  }
}

/**
 * Human labels for the arguments the self-edit tools store on approvals.
 * The change log must answer "what exactly changed" — not just "an approval".
 */
const DETAIL_FIELD_LABELS = {
  action: 'الإجراء',
  mode: 'نوع التعديل',
  target: 'الملف',
  rationale: 'السبب',
  revisions_available: 'النسخ المحفوظة',
  name: 'الاسم',
  title: 'المسمى',
  description: 'الوصف',
  skill_id: 'معرّف المهارة',
  skill_name: 'المهارة',
  rule_title: 'عنوان القاعدة',
  rule_category: 'تصنيف القاعدة',
  role: 'الدور',
  agent_role: 'دور الوكيل',
  old_name: 'الاسم قبل',
  new_name: 'الاسم بعد',
  playbook_id: 'الكتيب',
  total_rules: 'عدد قواعد الكتيب',
};

const DETAIL_ACTION_LABELS = {
  create: 'إنشاء',
  update: 'تعديل',
  delete: 'حذف',
  revert: 'استرجاع',
  patch: 'تعديل جزئي',
  append: 'إضافة',
  replace: 'استبدال',
};

const clipDetail = (value, max = 800) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? null);
  if (text == null) return '';
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

/**
 * Turn a raw activity_logs metadata blob into a stable, renderable detail
 * object: short key/value fields, the learned rule text, and failure reason.
 * Unknown metadata shapes degrade to an empty object, never throw.
 */
function buildChangeDetails(meta = {}) {
  if (!meta || typeof meta !== 'object') return null;
  // Approval rows nest values under `args`; the pipeline's pending-approval
  // audit writes them under `arguments`. Read both so old rows are readable.
  const rawArgs =
    meta.args && typeof meta.args === 'object'
      ? meta.args
      : meta.arguments && typeof meta.arguments === 'object'
        ? meta.arguments
        : {};
  const result = meta.result && typeof meta.result === 'object' ? meta.result : {};
  const merged = { ...rawArgs, ...result };

  const fields = [];
  for (const [key, label] of Object.entries(DETAIL_FIELD_LABELS)) {
    // Some loggers write the values at the top level of metadata (skill / rule
    // events), others nest them under `args` (approval events). Read both.
    const value =
      merged[key] ??
      meta[key] ??
      (key === 'rule_category' ? meta.category : undefined);
    if (value === undefined || value === null || value === '') continue;
    const rendered =
      (key === 'action' || key === 'mode') && DETAIL_ACTION_LABELS[value]
        ? DETAIL_ACTION_LABELS[value]
        : clipDetail(value, 220);
    fields.push({ key, label, value: rendered });
  }

  const ruleTitle = clipDetail(meta.rule_title ?? merged.rule_title ?? '', 300);
  const ruleInstructions = clipDetail(
    meta.instructions ?? merged.rule_instructions ?? merged.instructions ?? '',
    4000,
  );

  const details = {
    tool: meta.tool || meta.action_type || null,
    draftId: meta.draftId || meta.draft_id || null,
    agentId: meta.agentId || meta.agent_id || null,
    agentRole: meta.agent_role || meta.role || null,
    fields,
    ruleTitle: ruleTitle || null,
    ruleInstructions: ruleInstructions || null,
    playbookId: meta.playbook_id || merged.skill_id || null,
    error: meta.error ? clipDetail(meta.error, 1200) : null,
    decidedBy: meta.decidedBy || null,
    reason: meta.reason ? clipDetail(meta.reason, 300) : null,
  };

  const hasContent =
    fields.length > 0 ||
    Boolean(details.ruleTitle || details.ruleInstructions || details.error || details.draftId);
  return hasContent ? details : null;
}

/**
 * Read the agent's history, newest first. `activity_logs.userId` is resolved
 * through the User relation so the UI can name the actor without extra calls.
 */
async function listAgentChangelog({ prisma, companyId, agentId, take = 50 }) {
  if (!prisma || !companyId || !agentId) return [];
  const limit = Math.min(Math.max(Number(take) || 50, 1), 200);

  let rows = [];
  try {
    rows = await prisma.$queryRaw`
      SELECT l.id, l."userId", l.action, l.description, l."targetType", l."targetId",
             l.metadata, l.severity, l."isSuccess", l."createdAt",
             u."firstName" AS "userFirstName", u."lastName" AS "userLastName", u."email" AS "userEmail"
      FROM activity_logs l
      LEFT JOIN users u ON u.id = l."userId"
      WHERE l."companyId" = ${companyId}
        AND l.category IN ('AI_AGENT', 'GOVERNANCE')
        AND (
          (l."targetType" = 'AGENT' AND l."targetId" = ${agentId})
          OR l.metadata LIKE ${`%${agentId}%`}
        )
      ORDER BY l."createdAt" DESC
      LIMIT ${limit}
    `;
  } catch (error) {
    console.warn('[AgentChangeLog] changelog query failed:', error.message);
    return [];
  }

  return (rows || []).map((row) => {
    let meta = {};
    try {
      meta = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata || {};
    } catch (_) {
      meta = {};
    }
    return {
      id: row.id,
      action: row.action,
      description: row.description,
      severity: row.severity,
      success: row.isSuccess,
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      actor: {
        id: row.userId || null,
        name:
          [row.userFirstName, row.userLastName].filter(Boolean).join(' ').trim() || null,
        email: row.userEmail || null,
      },
      source: meta.source || null,
      changes: Array.isArray(meta.changes) ? meta.changes : [],
      details: buildChangeDetails(meta),
    };
  });
}

module.exports = {
  TRACKED_FILES,
  TRACKED_FIELDS,
  computeChanges,
  recordAgentConfigChange,
  recordAgentEvent,
  listAgentChangelog,
  buildChangeDetails,
};
