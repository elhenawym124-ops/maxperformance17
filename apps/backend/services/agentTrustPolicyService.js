/**
 * Conditional auto-approve ("Trust Policy") service for agent actions.
 * Sensitive tools always require an explicit numeric ceiling (maxValue > 0) and OWNER/COMPANY_ADMIN creation.
 */
const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');

const SENSITIVE_TOOLS = new Set([
  'order_cancel',
  'order_refund',
  'order_update_details',
  'shipping_update',
  'product_update_price',
  'discount_create',
  'payment_execute',
  'returns_request_review',
  'facebook_ad_publish_draft',
  'facebook_ad_update_budget',
  'facebook_broadcast_24h_manage',
  'manage_agent_skill',
  'update_agent_identity',
  'record_learned_rule',
  'update_agent_instructions',
  'update_agent_capabilities',
  'email_send',
]);

// Tools that can NEVER be auto-approved under any trust policy.
const NEVER_AUTO_APPROVE_TOOLS = new Set([
  'payment_execute',
  'facebook_broadcast_24h_manage',
  'manage_agent_skill',
  'update_agent_instructions',
  'update_agent_capabilities',
  'email_send',
]);

let ensurePromise = null;

async function ensureTables() {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      const prisma = getSharedPrismaClient();
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS public.agent_approval_policies (
          id TEXT PRIMARY KEY,
          "companyId" TEXT NOT NULL,
          "agentId" TEXT,
          tool TEXT NOT NULL,
          "maxValue" DOUBLE PRECISION,
          "dailyLimit" INTEGER NOT NULL DEFAULT 20,
          enabled BOOLEAN NOT NULL DEFAULT TRUE,
          "createdBy" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE public.agent_approval_policies
          ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS agent_approval_policies_company_idx
          ON public.agent_approval_policies ("companyId", tool, enabled);
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS public.agent_auto_approved_log (
          id TEXT PRIMARY KEY,
          "companyId" TEXT NOT NULL,
          "policyId" TEXT NOT NULL,
          tool TEXT NOT NULL,
          "draftId" TEXT,
          summary TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}

async function listPolicies(companyId) {
  await ensureTables();
  const prisma = getSharedPrismaClient();
  return prisma.$queryRawUnsafe(
    `SELECT id, "companyId", "agentId", tool, "maxValue", "dailyLimit", enabled, "expiresAt", "createdBy", "createdAt", "updatedAt"
     FROM public.agent_approval_policies
     WHERE "companyId" = $1
     ORDER BY "createdAt" DESC`,
    String(companyId),
  );
}

async function createPolicy(companyId, input = {}) {
  await ensureTables();
  const tool = String(input.tool || '').trim().toLowerCase();
  if (!tool) {
    const err = new Error('يجب تحديد اسم الأداة');
    err.statusCode = 400;
    throw err;
  }
  if (NEVER_AUTO_APPROVE_TOOLS.has(tool)) {
    const err = new Error('هذه الأداة حساسة جدًا ولا يُسمح باعتمادها تلقائيًا');
    err.statusCode = 400;
    throw err;
  }
  const maxValue = input.maxValue !== undefined && input.maxValue !== null && input.maxValue !== ''
    ? Number(input.maxValue)
    : null;
  if (SENSITIVE_TOOLS.has(tool) && (maxValue === null || !Number.isFinite(maxValue) || maxValue <= 0)) {
    const err = new Error('الأدوات المالية والتشغيلية الحساسة تتطلب حدًا أقصى رقميًا صريحًا (أكبر من صفر)');
    err.statusCode = 400;
    throw err;
  }
  const dailyLimit = Math.min(200, Math.max(1, Number(input.dailyLimit) || 20));
  const id = `pol_${crypto.randomBytes(6).toString('hex')}`;
  const agentId = input.agentId ? String(input.agentId).trim() : null;
  const createdBy = input.createdBy ? String(input.createdBy) : null;
  let expiresAt = null;
  if (input.expiresAt) {
    const parsed = new Date(input.expiresAt);
    if (!Number.isNaN(parsed.getTime())) expiresAt = parsed;
  } else if (Number(input.expiresInDays) > 0) {
    const days = Math.min(365, Math.max(1, Math.round(Number(input.expiresInDays))));
    expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  const prisma = getSharedPrismaClient();
  await prisma.$executeRawUnsafe(
    `INSERT INTO public.agent_approval_policies (id, "companyId", "agentId", tool, "maxValue", "dailyLimit", enabled, "expiresAt", "createdBy")
     VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, $8)`,
    id,
    String(companyId),
    agentId,
    tool,
    maxValue,
    dailyLimit,
    expiresAt,
    createdBy,
  );
  return { id, companyId: String(companyId), agentId, tool, maxValue, dailyLimit, enabled: true, expiresAt, createdBy };
}

async function togglePolicy(companyId, id, enabled) {
  await ensureTables();
  const prisma = getSharedPrismaClient();
  const count = await prisma.$executeRawUnsafe(
    `UPDATE public.agent_approval_policies SET enabled = $3, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $1 AND "companyId" = $2`,
    String(id),
    String(companyId),
    Boolean(enabled),
  );
  return count > 0;
}

async function deletePolicy(companyId, id) {
  await ensureTables();
  const prisma = getSharedPrismaClient();
  const count = await prisma.$executeRawUnsafe(
    `DELETE FROM public.agent_approval_policies WHERE id = $1 AND "companyId" = $2`,
    String(id),
    String(companyId),
  );
  return count > 0;
}

const VALUE_KEYS = new Set([
  'discount_percent', 'discount_value', 'amount', 'refund_amount', 'total', 'budget', 'daily_budget', 'new_daily_budget', 'new_price', 'price',
]);

// Moving money without saying how much: a refund with no amount is the whole order.
const VALUE_REQUIRED_TOOLS = new Set(['order_refund', 'facebook_ad_update_budget', 'product_update_price', 'discount_create']);

/** The largest value the call would apply, also inside lists such as budget_updates. */
function numericMagnitude(args) {
  if (!args || typeof args !== 'object') return 0;
  return Math.max(0, ...Object.entries(args).map(([key, value]) => {
    if (value && typeof value === 'object') return numericMagnitude(value);
    const number = VALUE_KEYS.has(key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)) ? Number(value) : 0;
    return Number.isFinite(number) ? number : 0;
  }));
}

/** Checks whether a tool call matches an active trust policy and stays within its daily cap. */
async function evaluatePolicy(companyId, { tool, args = {}, agentId = null }) {
  const normTool = String(tool || '').trim().toLowerCase();
  if (!normTool || NEVER_AUTO_APPROVE_TOOLS.has(normTool)) return { allowed: false };
  await ensureTables();
  const prisma = getSharedPrismaClient();
  const policies = await prisma.$queryRawUnsafe(
    `SELECT * FROM public.agent_approval_policies
     WHERE "companyId" = $1 AND tool = $2 AND enabled = TRUE
       AND ("expiresAt" IS NULL OR "expiresAt" > CURRENT_TIMESTAMP)
       AND ("agentId" IS NULL OR "agentId" = $3)
     ORDER BY "agentId" NULLS LAST, "createdAt" DESC`,
    String(companyId),
    normTool,
    agentId ? String(agentId) : null,
  );
  if (!policies.length) return { allowed: false };
  const magnitude = numericMagnitude(args);
  for (const policy of policies) {
    if (policy.maxValue !== null && magnitude > Number(policy.maxValue)) continue;
    if (policy.maxValue !== null && !magnitude && VALUE_REQUIRED_TOOLS.has(normTool)) continue;
    const [{ cnt }] = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS cnt FROM public.agent_auto_approved_log
       WHERE "policyId" = $1 AND "createdAt" >= CURRENT_DATE`,
      policy.id,
    );
    if (Number(cnt || 0) < Number(policy.dailyLimit || 20)) {
      return { allowed: true, policy };
    }
  }
  return { allowed: false };
}

async function recordAutoApproval(companyId, { policyId, tool, draftId = null, summary = '' }) {
  await ensureTables();
  const id = `auto_${crypto.randomBytes(6).toString('hex')}`;
  await getSharedPrismaClient().$executeRawUnsafe(
    `INSERT INTO public.agent_auto_approved_log (id, "companyId", "policyId", tool, "draftId", summary)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    id,
    String(companyId),
    String(policyId),
    String(tool || ''),
    draftId ? String(draftId) : null,
    String(summary || '').slice(0, 300),
  );
  return { id };
}

/**
 * For an action about to run inside the agent's turn: is it covered, and if so count this use.
 * Counted before it runs, so a policy's daily limit holds even when the action then fails.
 */
async function evaluateAndRecord(companyId, { tool, args = {}, agentId = null, summary = '' }) {
  const result = await evaluatePolicy(companyId, { tool, args, agentId });
  if (!result.allowed || !result.policy) return { allowed: false };
  await recordAutoApproval(companyId, { policyId: result.policy.id, tool, summary });
  return { allowed: true, policyId: result.policy.id };
}

async function listAutoApprovedToday(companyId, limit = 40) {
  await ensureTables();
  return getSharedPrismaClient().$queryRawUnsafe(
    `SELECT id, "policyId", tool, "draftId", summary, "createdAt"
     FROM public.agent_auto_approved_log
     WHERE "companyId" = $1 AND "createdAt" >= CURRENT_DATE
     ORDER BY "createdAt" DESC
     LIMIT $2`,
    String(companyId),
    Math.min(100, Math.max(1, Number(limit) || 40)),
  );
}

module.exports = {
  SENSITIVE_TOOLS,
  NEVER_AUTO_APPROVE_TOOLS,
  listPolicies,
  createPolicy,
  togglePolicy,
  deletePolicy,
  evaluatePolicy,
  evaluateAndRecord,
  recordAutoApproval,
  listAutoApprovedToday,
};
