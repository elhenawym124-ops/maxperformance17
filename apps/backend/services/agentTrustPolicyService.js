/**
 * Conditional auto-approve ("Trust Policy") & Full-Permissions service for agent actions.
 *
 * Single source of truth for:
 *  - Per-tool policy profiles (`never` | `count_only` | `amount` | `amount_and_percent` | `full_permissions`)
 *  - Separate EGP amount vs percentage ceilings (closing the `100% <= 1500` confusion)
 *  - Cumulative daily spend cap (`dailyAmountLimit`) alongside daily operation count (`dailyLimit`)
 *  - Wildcard full-permissions policies (`tool = '*'`) with optional `allowAllTools` override
 *  - Actor-role & customer-channel privilege-escalation guards
 */
const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');

const FULL_PERMISSIONS_TOOL = '*';

const APPROVER_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER', 'SUPER_ADMIN']);
const CONSUMER_ROLES = new Set(['CUSTOMER', 'COURIER', 'STUDENT', 'PATIENT', 'PARENT']);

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
  'agency_payment_record',
  'agency_payment_reverse',
  'agency_publish_client_ad',
]);

// Tools that cannot be auto-approved via a regular per-tool policy.
// Only an explicit owner-created full-permissions policy (`tool = '*'` with `allowAllTools = true`)
// on a non-customer channel by an approver role may override this floor.
const NEVER_AUTO_APPROVE_TOOLS = new Set([
  'payment_execute',
  'facebook_broadcast_24h_manage',
  'manage_agent_skill',
  'update_agent_instructions',
  'update_agent_capabilities',
  'email_send',
]);

// Tools that accept both percentage and monetary EGP parameters.
const AMOUNT_AND_PERCENT_TOOLS = new Set([
  'discount_create',
  'product_update_price',
]);

// Monetary tools (EGP amounts) — optional or required numeric ceiling.
const AMOUNT_TOOLS = new Set([
  'order_refund',
  'returns_request_review',
  'facebook_ad_update_budget',
  'facebook_ad_publish_draft',
  'facebook_ad_bulk_action',
  'ads_manage',
  'ads_bulk',
  'agency_payment_record',
  'agency_client_create',
  'agency_client_update',
  'agency_performance_record',
  'agency_create_client_ad_draft',
  'agency_execute_client_ad_action',
  'agency_execute_pending_actions',
]);

// Tools where creating a per-tool policy requires an explicit ceiling (amount, percent, or daily amount).
const CEILING_REQUIRED_TOOLS = new Set([
  'order_refund',
  'returns_request_review',
  'product_update_price',
  'discount_create',
  'facebook_ad_publish_draft',
  'facebook_ad_update_budget',
  'agency_payment_record',
]);

// Moving money without saying how much: a refund with no amount is the whole order.
const VALUE_REQUIRED_TOOLS = new Set([
  'order_refund',
  'facebook_ad_update_budget',
  'product_update_price',
  'discount_create',
  'agency_payment_record',
]);

const MONETARY_KEYS = new Set([
  'discount_value',
  'amount',
  'refund_amount',
  'total',
  'budget',
  'daily_budget',
  'new_daily_budget',
  'new_price',
  'price',
  'base_retainer',
  'monthly_budget',
  'ad_spend',
  'sales_revenue',
  'per_order_fee',
]);

const PERCENT_KEYS = new Set([
  'discount_percent',
  'cashback_percent',
  'commission_rate',
  'percent',
  'percentage',
]);

function toSnakeCase(key) {
  return String(key || '').replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * Authoritative policy profile for a given tool name.
 * Used by both server validation and the desktop/web policy dialog.
 */
function getToolPolicyProfile(tool) {
  const norm = String(tool || '').trim().toLowerCase();
  if (norm === FULL_PERMISSIONS_TOOL) {
    return {
      tool: FULL_PERMISSIONS_TOOL,
      kind: 'full_permissions',
      requiresCeiling: false,
      supportsAmount: true,
      supportsPercent: true,
      supportsDailyAmount: true,
    };
  }
  if (!norm || NEVER_AUTO_APPROVE_TOOLS.has(norm)) {
    return {
      tool: norm,
      kind: 'never',
      requiresCeiling: false,
      supportsAmount: false,
      supportsPercent: false,
      supportsDailyAmount: false,
    };
  }
  if (AMOUNT_AND_PERCENT_TOOLS.has(norm)) {
    return {
      tool: norm,
      kind: 'amount_and_percent',
      requiresCeiling: CEILING_REQUIRED_TOOLS.has(norm),
      supportsAmount: true,
      supportsPercent: true,
      supportsDailyAmount: norm === 'discount_create',
    };
  }
  if (AMOUNT_TOOLS.has(norm)) {
    return {
      tool: norm,
      kind: 'amount',
      requiresCeiling: CEILING_REQUIRED_TOOLS.has(norm),
      supportsAmount: true,
      supportsPercent: false,
      supportsDailyAmount: true,
    };
  }
  return {
    tool: norm,
    kind: 'count_only',
    requiresCeiling: false,
    supportsAmount: false,
    supportsPercent: false,
    supportsDailyAmount: false,
  };
}

function listToolPolicyProfiles() {
  const names = new Set([
    FULL_PERMISSIONS_TOOL,
    ...NEVER_AUTO_APPROVE_TOOLS,
    ...AMOUNT_AND_PERCENT_TOOLS,
    ...AMOUNT_TOOLS,
    ...SENSITIVE_TOOLS,
    'report_platform_request',
  ]);
  const map = {};
  for (const name of names) {
    map[name] = getToolPolicyProfile(name);
  }
  return map;
}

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
          "maxPercent" DOUBLE PRECISION,
          "dailyAmountLimit" DOUBLE PRECISION,
          "dailyLimit" INTEGER DEFAULT 20,
          "allowAllTools" BOOLEAN NOT NULL DEFAULT FALSE,
          enabled BOOLEAN NOT NULL DEFAULT TRUE,
          "createdBy" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE public.agent_approval_policies
          ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3),
          ADD COLUMN IF NOT EXISTS "maxPercent" DOUBLE PRECISION,
          ADD COLUMN IF NOT EXISTS "dailyAmountLimit" DOUBLE PRECISION,
          ADD COLUMN IF NOT EXISTS "allowAllTools" BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE public.agent_approval_policies
          ALTER COLUMN "dailyLimit" DROP NOT NULL;
      `).catch(() => {});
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
          amount DOUBLE PRECISION NOT NULL DEFAULT 0,
          "actorUserId" TEXT,
          "actorRole" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE public.agent_auto_approved_log
          ADD COLUMN IF NOT EXISTS amount DOUBLE PRECISION NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS "actorUserId" TEXT,
          ADD COLUMN IF NOT EXISTS "actorRole" TEXT;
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
    `SELECT id, "companyId", "agentId", tool, "maxValue", "maxPercent", "dailyAmountLimit", "dailyLimit", "allowAllTools", enabled, "expiresAt", "createdBy", "createdAt", "updatedAt"
     FROM public.agent_approval_policies
     WHERE "companyId" = $1
     ORDER BY (tool = '*') DESC, "createdAt" DESC`,
    String(companyId),
  );
}

function parseOptionalPositiveNumber(raw, { max = 100_000_000 } = {}) {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return NaN;
  return Math.min(max, num);
}

async function createPolicy(companyId, input = {}) {
  await ensureTables();
  const tool = String(input.tool || '').trim().toLowerCase();
  if (!tool) {
    const err = new Error('يجب تحديد اسم الأداة');
    err.statusCode = 400;
    throw err;
  }

  const isFullPermissions = tool === FULL_PERMISSIONS_TOOL;
  if (!isFullPermissions && NEVER_AUTO_APPROVE_TOOLS.has(tool)) {
    const err = new Error('هذه الأداة حساسة جدًا ولا يُسمح باعتمادها تلقائيًا كقاعدة منفردة');
    err.statusCode = 400;
    throw err;
  }

  const profile = getToolPolicyProfile(tool);
  const rawMaxValue = parseOptionalPositiveNumber(input.maxValue);
  const rawMaxPercent = parseOptionalPositiveNumber(input.maxPercent, { max: 100 });
  const rawDailyAmountLimit = parseOptionalPositiveNumber(input.dailyAmountLimit);

  if (Number.isNaN(rawMaxValue)) {
    const err = new Error('السقف المالي يجب أن يكون رقمًا أكبر من صفر');
    err.statusCode = 400;
    throw err;
  }
  if (Number.isNaN(rawMaxPercent) || (rawMaxPercent !== null && (rawMaxPercent <= 0 || rawMaxPercent > 100))) {
    const err = new Error('الحد الأقصى للنسبة يجب أن يكون بين 1% و 100%');
    err.statusCode = 400;
    throw err;
  }
  if (Number.isNaN(rawDailyAmountLimit)) {
    const err = new Error('السقف الإجمالي اليومي يجب أن يكون رقمًا أكبر من صفر');
    err.statusCode = 400;
    throw err;
  }

  const maxValue = profile.supportsAmount ? rawMaxValue : null;
  const maxPercent = profile.supportsPercent ? rawMaxPercent : null;
  const dailyAmountLimit = profile.supportsDailyAmount ? rawDailyAmountLimit : null;
  const allowAllTools = isFullPermissions ? Boolean(input.allowAllTools) : false;

  if (!isFullPermissions && profile.requiresCeiling && maxValue === null && maxPercent === null && dailyAmountLimit === null) {
    const err = new Error('الأدوات المالية والتشغيلية الحساسة تتطلب حدًا أقصى رقميًا صريحًا (أكبر من صفر)');
    err.statusCode = 400;
    throw err;
  }

  let dailyLimit;
  if (input.unlimitedDaily === true || input.dailyLimit === null || input.dailyLimit === '') {
    dailyLimit = null;
  } else if (input.dailyLimit === undefined) {
    dailyLimit = isFullPermissions ? null : 20;
  } else {
    const parsedDaily = Number(input.dailyLimit);
    dailyLimit = Number.isFinite(parsedDaily) && parsedDaily > 0
      ? Math.min(500, Math.max(1, Math.round(parsedDaily)))
      : (isFullPermissions ? null : 20);
  }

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
  // Replace any older active wildcard policy for the same scope (same agentId or company-wide)
  // so an agent has one clear, authoritative full-permissions policy.
  if (isFullPermissions) {
    await prisma.$executeRawUnsafe(
      `DELETE FROM public.agent_approval_policies
       WHERE "companyId" = $1 AND tool = '*'
         AND (($2::text IS NULL AND "agentId" IS NULL) OR "agentId" = $2)`,
      String(companyId),
      agentId,
    ).catch(() => {});
  }

  await prisma.$executeRawUnsafe(
    `INSERT INTO public.agent_approval_policies (id, "companyId", "agentId", tool, "maxValue", "maxPercent", "dailyAmountLimit", "dailyLimit", "allowAllTools", enabled, "expiresAt", "createdBy")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10, $11)`,
    id,
    String(companyId),
    agentId,
    tool,
    maxValue,
    maxPercent,
    dailyAmountLimit,
    dailyLimit,
    allowAllTools,
    expiresAt,
    createdBy,
  );
  return {
    id,
    companyId: String(companyId),
    agentId,
    tool,
    maxValue,
    maxPercent,
    dailyAmountLimit,
    dailyLimit,
    allowAllTools,
    enabled: true,
    expiresAt,
    createdBy,
  };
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

/** The largest monetary EGP value the call would apply, also inside lists such as budget_updates. */
function extractMonetaryAmount(args) {
  if (!args || typeof args !== 'object') return 0;
  return Math.max(0, ...Object.entries(args).map(([key, value]) => {
    if (value && typeof value === 'object') return extractMonetaryAmount(value);
    const num = MONETARY_KEYS.has(toSnakeCase(key)) ? Number(value) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  }));
}

/** The largest percentage value the call would apply (or % price delta for product_update_price). */
function extractPercentValue(args, tool = '') {
  if (!args || typeof args !== 'object') return 0;
  let maxPct = Math.max(0, ...Object.entries(args).map(([key, value]) => {
    if (value && typeof value === 'object') return extractPercentValue(value, tool);
    const num = PERCENT_KEYS.has(toSnakeCase(key)) ? Number(value) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  }));

  if (tool === 'product_update_price') {
    const newPrice = Number(args.new_price ?? args.newPrice ?? args.price);
    const oldPrice = Number(args.old_price ?? args.oldPrice ?? args.current_price ?? args.currentPrice ?? args.previous_price ?? args.previousPrice);
    if (Number.isFinite(newPrice) && newPrice >= 0 && Number.isFinite(oldPrice) && oldPrice > 0) {
      const deltaPct = (Math.abs(newPrice - oldPrice) / oldPrice) * 100;
      if (deltaPct > maxPct) maxPct = deltaPct;
    }
  }
  return maxPct;
}

function isApproverRole(role) {
  return APPROVER_ROLES.has(String(role || '').trim().toUpperCase());
}

/** Checks whether a tool call matches an active trust policy and stays within all caps & context guards. */
async function evaluatePolicy(
  companyId,
  {
    tool,
    args = {},
    agentId = null,
    actorRole = null,
    channelType = null,
    allowFullAccessOverride = false,
  },
) {
  const normTool = String(tool || '').trim().toLowerCase();
  if (!normTool) return { allowed: false };

  const normChannel = String(channelType || '').trim().toLowerCase();
  const normRole = String(actorRole || '').trim().toUpperCase();

  // Consumer roles can never invoke owner trust policies.
  if (normRole && CONSUMER_ROLES.has(normRole)) {
    return { allowed: false };
  }

  const isCriticalTool = NEVER_AUTO_APPROVE_TOOLS.has(normTool);
  if (isCriticalTool && !allowFullAccessOverride) {
    return { allowed: false };
  }
  // Even with full-access override, customer channels can NEVER run critical tools unattended.
  if (isCriticalTool && normChannel === 'customer') {
    return { allowed: false };
  }

  await ensureTables();
  const prisma = getSharedPrismaClient();
  const policies = await prisma.$queryRawUnsafe(
    `SELECT * FROM public.agent_approval_policies
     WHERE "companyId" = $1
       AND tool IN ($2, '*')
       AND enabled = TRUE
       AND ("expiresAt" IS NULL OR "expiresAt" > CURRENT_TIMESTAMP)
       AND ("agentId" IS NULL OR "agentId" = $3)
     ORDER BY (tool = '*') ASC, "agentId" NULLS LAST, "createdAt" DESC`,
    String(companyId),
    normTool,
    agentId ? String(agentId) : null,
  );
  if (!Array.isArray(policies) || !policies.length) return { allowed: false };

  const monetaryVal = extractMonetaryAmount(args);
  const percentVal = extractPercentValue(args, normTool);

  for (const policy of policies) {
    const isWildcard = policy.tool === FULL_PERMISSIONS_TOOL;
    const grantsAll = isWildcard && Boolean(policy.allowAllTools);

    // 1. Critical-tool safety floor: only explicit wildcard with allowAllTools=true may pass.
    if (isCriticalTool && !grantsAll) continue;

    // 2. Wildcard ("full permissions") safety guards:
    //    - NEVER on customer channels.
    //    - When actor role is known, NEVER allow non-approver staff to inherit owner full permissions.
    if (isWildcard) {
      if (normChannel === 'customer') continue;
      if (normRole && !isApproverRole(normRole)) continue;
    }

    // 3. Separate percentage ceiling check (closes `100% <= 1500 EGP` bug).
    const hasMaxPercent = policy.maxPercent !== null && policy.maxPercent !== undefined;
    const hasMaxValue = policy.maxValue !== null && policy.maxValue !== undefined;

    if (hasMaxPercent) {
      if (percentVal > Number(policy.maxPercent)) continue;
      // For product price updates governed by a percent-change cap, fail closed if baseline price is unknown.
      if (normTool === 'product_update_price' && percentVal === 0 && monetaryVal > 0) continue;
    } else if (percentVal > 0 && hasMaxValue) {
      // Legacy policies with maxValue <= 100 (e.g. 20%) stay compatible; monetary ceilings (> 100 EGP) never approve percentages.
      if (Number(policy.maxValue) > 100) continue;
      if (percentVal > Number(policy.maxValue)) continue;
    }

    // 4. Monetary per-action ceiling check.
    if (hasMaxValue) {
      if (monetaryVal > Number(policy.maxValue)) continue;
      if (monetaryVal === 0 && percentVal === 0 && VALUE_REQUIRED_TOOLS.has(normTool)) continue;
    }

    // 5. Daily count + cumulative daily spend cap check (prevents salami split attacks).
    const hasDailyLimit = policy.dailyLimit !== null && policy.dailyLimit !== undefined && Number(policy.dailyLimit) > 0;
    const hasDailyAmount = policy.dailyAmountLimit !== null && policy.dailyAmountLimit !== undefined && Number(policy.dailyAmountLimit) > 0;

    if (hasDailyLimit || hasDailyAmount) {
      const [usageRow] = await prisma.$queryRawUnsafe(
        `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(amount), 0)::double precision AS total_amount
         FROM public.agent_auto_approved_log
         WHERE "policyId" = $1 AND "createdAt" >= CURRENT_DATE`,
        policy.id,
      );
      const usedCount = Number(usageRow?.cnt || 0);
      const usedAmount = Number(usageRow?.total_amount || 0);

      if (hasDailyLimit && usedCount >= Number(policy.dailyLimit)) continue;
      if (hasDailyAmount && monetaryVal > 0 && (usedAmount + monetaryVal) > Number(policy.dailyAmountLimit)) continue;
    }

    return { allowed: true, policy, amount: monetaryVal };
  }
  return { allowed: false };
}

async function recordAutoApproval(
  companyId,
  { policyId, tool, draftId = null, summary = '', amount = 0, actorUserId = null, actorRole = null },
) {
  await ensureTables();
  const id = `auto_${crypto.randomBytes(6).toString('hex')}`;
  const safeAmount = Number.isFinite(Number(amount)) && Number(amount) > 0 ? Number(amount) : 0;
  await getSharedPrismaClient().$executeRawUnsafe(
    `INSERT INTO public.agent_auto_approved_log (id, "companyId", "policyId", tool, "draftId", summary, amount, "actorUserId", "actorRole")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    id,
    String(companyId),
    String(policyId),
    String(tool || ''),
    draftId ? String(draftId) : null,
    String(summary || '').slice(0, 300),
    safeAmount,
    actorUserId ? String(actorUserId) : null,
    actorRole ? String(actorRole) : null,
  );
  return { id };
}

/**
 * For an action about to run inside the agent's turn: is it covered, and if so count this use.
 * Counted before it runs, so a policy's daily count and daily spend caps hold even if the action fails.
 */
async function evaluateAndRecord(
  companyId,
  { tool, args = {}, agentId = null, summary = '', actorUserId = null, actorRole = null, channelType = null },
) {
  const result = await evaluatePolicy(companyId, {
    tool,
    args,
    agentId,
    actorRole,
    channelType,
    allowFullAccessOverride: true,
  });
  if (!result.allowed || !result.policy) return { allowed: false };
  await recordAutoApproval(companyId, {
    policyId: result.policy.id,
    tool,
    summary,
    amount: result.amount || 0,
    actorUserId,
    actorRole,
  });
  return { allowed: true, policyId: result.policy.id, isWildcard: result.policy.tool === FULL_PERMISSIONS_TOOL };
}

async function listAutoApprovedToday(companyId, limit = 40) {
  await ensureTables();
  return getSharedPrismaClient().$queryRawUnsafe(
    `SELECT id, "policyId", tool, "draftId", summary, amount, "actorUserId", "actorRole", "createdAt"
     FROM public.agent_auto_approved_log
     WHERE "companyId" = $1 AND "createdAt" >= CURRENT_DATE
     ORDER BY "createdAt" DESC
     LIMIT $2`,
    String(companyId),
    Math.min(100, Math.max(1, Number(limit) || 40)),
  );
}

module.exports = {
  FULL_PERMISSIONS_TOOL,
  APPROVER_ROLES,
  SENSITIVE_TOOLS,
  NEVER_AUTO_APPROVE_TOOLS,
  AMOUNT_AND_PERCENT_TOOLS,
  AMOUNT_TOOLS,
  CEILING_REQUIRED_TOOLS,
  getToolPolicyProfile,
  listToolPolicyProfiles,
  extractMonetaryAmount,
  extractPercentValue,
  listPolicies,
  createPolicy,
  togglePolicy,
  deletePolicy,
  evaluatePolicy,
  evaluateAndRecord,
  recordAutoApproval,
  listAutoApprovedToday,
};
