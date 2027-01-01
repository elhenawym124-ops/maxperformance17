/**
 * 🧩 Agency Layered Blueprints, Live Sync, Workspace Provisioning & Day-1 Audit Service
 *
 * Allows a performance marketer / agency to:
 *  1. Capture a reusable Playbook (Agents + Rules + Guardrails + WA Reply Policy + Schedules + Ads Defaults)
 *  2. Provision or link a real MaxP Company workspace for any Agency client (via UserCompany)
 *  3. Apply a Playbook in 1 click with {{brand_name}} variable substitution
 *  4. Push Live Sync updates to all LINKED clients while strictly preserving `client_overrides`
 *  5. Run a Day-1 Onboarding Meta Audit (works for BOTH On-Platform & Off-Platform clients!)
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');
const WhatsAppAiReplyPolicyService = require('./whatsapp/WhatsAppAiReplyPolicyService');
const agencyMetaSync = require('./agencyMetaSyncService');
const FacebookAdsService = require('./facebookAdsService');
const { getDefaultSignupAppKey } = require('./metaAppRegistryService');

const ALLOWED_AGENCY_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'MANAGER', 'SUPER_ADMIN']);

function parseJsonSafe(raw, fallback = {}) {
  if (!raw) return fallback;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function parseAgencyData(settingsRaw) {
  const parsed = parseJsonSafe(settingsRaw, {});
  const agencyData = (parsed && typeof parsed.agencyData === 'object' && parsed.agencyData) || {};
  return {
    ...agencyData,
    clients: Array.isArray(agencyData.clients) ? agencyData.clients : [],
    approvals: Array.isArray(agencyData.approvals) ? agencyData.approvals : [],
    blueprints: Array.isArray(agencyData.blueprints) ? agencyData.blueprints : [],
    settings: (agencyData.settings && typeof agencyData.settings === 'object') ? agencyData.settings : {},
  };
}

async function saveAgencyData(prisma, companyId, patch) {
  const applyMerge = (settingsRaw) => {
    const currentSettings = parseJsonSafe(settingsRaw, {});
    const existing =
      currentSettings.agencyData && typeof currentSettings.agencyData === 'object'
        ? currentSettings.agencyData
        : {};
    currentSettings.agencyData = { ...existing, ...patch };
    return currentSettings;
  };

  // Use row-level lock inside a transaction when available to prevent lost JSON writes
  if (typeof prisma.$transaction === 'function') {
    return prisma.$transaction(async (tx) => {
      let settingsRaw = null;
      if (typeof tx.$queryRaw === 'function') {
        try {
          const rows = await tx.$queryRaw`
            SELECT settings FROM public.companies WHERE id = ${companyId} FOR UPDATE
          `;
          if (Array.isArray(rows) && rows[0]) {
            settingsRaw = rows[0].settings;
          }
        } catch {
          const comp = await tx.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
          });
          settingsRaw = comp?.settings;
        }
      } else {
        const comp = await tx.company.findUnique({
          where: { id: companyId },
          select: { settings: true },
        });
        settingsRaw = comp?.settings;
      }

      const nextSettings = applyMerge(settingsRaw);
      await tx.company.update({
        where: { id: companyId },
        data: { settings: JSON.stringify(nextSettings) },
      });
      return nextSettings.agencyData;
    });
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  const nextSettings = applyMerge(company?.settings);
  await prisma.company.update({
    where: { id: companyId },
    data: { settings: JSON.stringify(nextSettings) },
  });
  return nextSettings.agencyData;
}

/**
 * Pure helper: replace {{brand_name}}, {{store_url}}, {{ad_account_id}}, {{phone}}
 */
function renderTemplateVariables(text, vars = {}) {
  if (typeof text !== 'string' || !text) return text;
  const map = {
    brand_name: String(vars.brandName || vars.brand_name || '').trim(),
    store_url: String(vars.storeUrl || vars.store_url || '').trim(),
    ad_account_id: String(vars.adAccountId || vars.ad_account_id || '').trim(),
    phone: String(vars.phone || '').trim(),
  };
  return text.replace(/\{\{\s*(brand_name|store_url|ad_account_id|phone)\s*\}\}/gi, (match, key) => {
    const val = map[key.toLowerCase()];
    return val || match;
  });
}

/**
 * Pure helper: merge base playbook layer with existing client agent while preserving client_overrides.
 */
function mergeLayeredAgentConfig({
  baseAgent,
  existingAgent = null,
  blueprintId,
  blueprintVersion,
  brandVars = {},
  syncMode = 'LINKED',
}) {
  const existingMeta = parseJsonSafe(existingAgent?.metadata_, {});
  const currentSyncMode = existingMeta.sync_mode || syncMode;

  if (existingAgent && currentSyncMode === 'DETACHED') {
    return { skipped: true, reason: 'DETACHED', agent: existingAgent };
  }

  const clientOverrides = parseJsonSafe(existingMeta.client_overrides, {});
  const baseSoul = renderTemplateVariables(baseAgent.soul || '', brandVars);
  const baseRules = renderTemplateVariables(baseAgent.rules || '', brandVars);
  const baseSkills = renderTemplateVariables(baseAgent.skills || '', brandVars);

  const overrideRulesBlock = clientOverrides.custom_rules
    ? `\n\n### تخصيصات العميل (Client Overrides)\n${clientOverrides.custom_rules}`
    : '';
  const overrideSoulBlock = clientOverrides.brand_voice
    ? `\n\n### نبرة البراند الخاصة\n${clientOverrides.brand_voice}`
    : '';

  const mergedGuardrails = {
    ...(parseJsonSafe(baseAgent.guardrails, {})),
    ...(parseJsonSafe(clientOverrides.guardrails, {})),
  };

  const mergedMetadata = {
    ...existingMeta,
    source_blueprint_id: blueprintId,
    source_blueprint_version: blueprintVersion,
    sync_mode: currentSyncMode,
    client_overrides: clientOverrides,
    last_blueprint_sync_at: new Date().toISOString(),
  };

  return {
    skipped: false,
    preservedOverrides: Object.keys(clientOverrides).length > 0,
    payload: {
      name: clientOverrides.name || renderTemplateVariables(baseAgent.name || baseAgent.role, brandVars),
      role: baseAgent.role,
      description: renderTemplateVariables(baseAgent.description || '', brandVars),
      icon: baseAgent.icon || '🤖',
      soul: `${baseSoul}${overrideSoulBlock}`.trim() || null,
      rules: `${baseRules}${overrideRulesBlock}`.trim() || null,
      skills: baseSkills || null,
      template_slug: baseAgent.template_slug || null,
      model: baseAgent.model || null,
      model_policy: parseJsonSafe(baseAgent.model_policy, {}),
      allowed_tools: Array.isArray(baseAgent.allowed_tools) ? baseAgent.allowed_tools : [],
      allowed_skills: Array.isArray(baseAgent.allowed_skills) ? baseAgent.allowed_skills : [],
      channels: Array.isArray(baseAgent.channels) ? baseAgent.channels : [],
      guardrails: mergedGuardrails,
      metadata_: mergedMetadata,
    },
  };
}

/**
 * Security Guard: Verify user (or AI_SERVICE acting for an agency) has admin authority on targetCompanyId
 */
async function assertCompanyAccess({ userId, userRole, agencyCompanyId, targetCompanyId, prisma = getSharedPrismaClient() }) {
  if (!targetCompanyId) {
    throw new Error('targetCompanyId is required');
  }
  const roleUpper = String(userRole || '').toUpperCase();
  if (roleUpper === 'SUPER_ADMIN') {
    return true;
  }
  if (targetCompanyId === agencyCompanyId) {
    return true;
  }

  // When invoked by internal AI_SERVICE on behalf of an agency, verify strict portfolio link
  // AND that an active admin of the agency holds an active admin membership on targetCompanyId.
  if (roleUpper === 'AI_SERVICE') {
    const agencyCompany = await prisma.company.findUnique({
      where: { id: agencyCompanyId },
      select: { settings: true },
    });
    const agencyData = parseAgencyData(agencyCompany?.settings);
    const isLinkedClient = agencyData.clients.some((c) => c.linkedCompanyId === targetCompanyId);
    if (!isLinkedClient) {
      const err = new Error('الشركة المستهدفة غير مرتبطة ببورتفوليو هذه الوكالة');
      err.statusCode = 403;
      throw err;
    }
    if (prisma.user?.findMany && prisma.userCompany?.findFirst) {
      const agencyAdmins = await prisma.user.findMany({
        where: {
          companyId: agencyCompanyId,
          role: { in: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'] },
        },
        select: { id: true },
        take: 20,
      });
      const adminIds = agencyAdmins.map((u) => u.id);
      if (adminIds.length > 0) {
        const sharedMembership = await prisma.userCompany.findFirst({
          where: {
            userId: { in: adminIds },
            companyId: targetCompanyId,
            isActive: true,
          },
          select: { role: true },
        });
        if (!sharedMembership || !ALLOWED_AGENCY_ROLES.has(String(sharedMembership.role || '').toUpperCase())) {
          const err = new Error('لا توجد عضوية إدارية فعالة تربط أدمن الوكالة بمساحة عمل العميل');
          err.statusCode = 403;
          throw err;
        }
      }
    }
    return true;
  }

  const membership = await prisma.userCompany.findFirst({
    where: {
      userId,
      companyId: targetCompanyId,
      isActive: true,
    },
    select: { role: true },
  });
  if (!membership || !ALLOWED_AGENCY_ROLES.has(String(membership.role || '').toUpperCase())) {
    const err = new Error('ليس لديك صلاحية إدارية على مساحة عمل هذا العميل');
    err.statusCode = 403;
    throw err;
  }
  return true;
}

/**
 * Fetch active agents for a company directly from ai.agents table (fast & resilient)
 */
async function readCompanyAgentsFromDb(companyId, prisma = getSharedPrismaClient()) {
  try {
    const rows = await prisma.$queryRaw`
      SELECT id, company_id, name, role, description, icon, soul, rules, skills,
             template_slug, status, model, model_policy, allowed_tools, allowed_skills,
             channels, guardrails, metadata_
      FROM ai.agents
      WHERE company_id = ${companyId} AND status != 'ARCHIVED'
      ORDER BY created_at ASC
    `;
    return Array.isArray(rows) ? rows : [];
  } catch (err) {
    console.warn('[AGENCY-BLUEPRINT] Failed reading ai.agents:', err.message);
    return [];
  }
}

/**
 * Read active schedules for a company from ai_agent_schedules
 */
async function readCompanySchedulesFromDb(companyId, prisma = getSharedPrismaClient()) {
  try {
    const rows = await prisma.$queryRaw`
      SELECT "taskType", "scheduleType", "intervalMinutes", "targetTime", timezone, context, enabled
      FROM ai_agent_schedules
      WHERE "companyId" = ${companyId} AND enabled = true
      ORDER BY "createdAt" ASC
    `;
    return Array.isArray(rows) ? rows : [];
  } catch (err) {
    console.warn('[AGENCY-BLUEPRINT] Failed reading ai_agent_schedules:', err.message);
    return [];
  }
}

/**
 * Read active semantic guardrail rules (`ai.agent_guardrail_rules`) for a company
 */
async function readCompanyGuardrailRulesFromDb(companyId, prisma = getSharedPrismaClient()) {
  try {
    const rows = await prisma.$queryRaw`
      SELECT r.agent_id, a.role as agent_role, r.excuse, r.rebuttal, r.action, r.source
      FROM ai.agent_guardrail_rules r
      JOIN ai.agents a ON a.id = r.agent_id
      WHERE r.company_id = ${companyId} AND r.is_active = true
      ORDER BY r.created_at ASC
    `;
    return Array.isArray(rows) ? rows : [];
  } catch (err) {
    console.warn('[AGENCY-BLUEPRINT] Failed reading ai.agent_guardrail_rules:', err.message);
    return [];
  }
}

/**
 * 1. List Agency Blueprints
 */
async function listBlueprints(agencyCompanyId, prisma = getSharedPrismaClient()) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { settings: true },
  });
  const agencyData = parseAgencyData(company?.settings);
  return agencyData.blueprints;
}

/**
 * 2. Capture or create a Blueprint from an existing configured company (or manual payload)
 */
async function createBlueprint({
  agencyCompanyId,
  userId,
  userRole,
  sourceCompanyId,
  name,
  vertical = 'general',
  description = '',
  adsDefaults = {},
  includeRoles = null, // optional array of roles to include e.g. ['MEDIA_BUYER', 'SALES']
  prisma = getSharedPrismaClient(),
}) {
  if (!name || !String(name).trim()) {
    const err = new Error('اسم قالب الوكالة مطلوب');
    err.statusCode = 400;
    throw err;
  }

  const targetSource = sourceCompanyId || agencyCompanyId;
  await assertCompanyAccess({
    userId,
    userRole,
    agencyCompanyId,
    targetCompanyId: targetSource,
    prisma,
  });

  const [rawAgents, schedules, whatsappReplyPolicy, rawGuardrailRules] = await Promise.all([
    readCompanyAgentsFromDb(targetSource, prisma),
    readCompanySchedulesFromDb(targetSource, prisma),
    WhatsAppAiReplyPolicyService.getAiReplyPolicySettings(targetSource, prisma),
    readCompanyGuardrailRulesFromDb(targetSource, prisma),
  ]);

  const rulesByRole = new Map();
  for (const r of rawGuardrailRules) {
    const rk = String(r.agent_role || '').toUpperCase();
    if (!rulesByRole.has(rk)) rulesByRole.set(rk, []);
    rulesByRole.get(rk).push({
      excuse: r.excuse,
      rebuttal: r.rebuttal,
      action: r.action,
    });
  }

  const roleSet = Array.isArray(includeRoles) && includeRoles.length > 0
    ? new Set(includeRoles.map((r) => String(r).toUpperCase()))
    : null;

  const agentsSnapshot = rawAgents
    .filter((a) => !roleSet || roleSet.has(String(a.role || '').toUpperCase()))
    .map((a) => ({
      role: a.role,
      name: a.name,
      description: a.description || '',
      icon: a.icon || '🤖',
      soul: a.soul || '',
      rules: a.rules || '',
      skills: a.skills || '',
      template_slug: a.template_slug || null,
      model: a.model || null,
      model_policy: parseJsonSafe(a.model_policy, {}),
      allowed_tools: Array.isArray(a.allowed_tools) ? a.allowed_tools : [],
      allowed_skills: Array.isArray(a.allowed_skills) ? a.allowed_skills : [],
      channels: Array.isArray(a.channels) ? a.channels : [],
      guardrails: parseJsonSafe(a.guardrails, {}),
      guardrail_rules: rulesByRole.get(String(a.role || '').toUpperCase()) || [],
    }));

  const now = new Date().toISOString();
  const blueprint = {
    id: `bp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name: String(name).trim(),
    description: String(description || '').trim(),
    vertical: String(vertical || 'general').trim(),
    version: 1,
    sourceCompanyId: targetSource,
    agentsSnapshot,
    schedulesSnapshot: schedules.map((s) => ({
      taskType: s.taskType || 'GENERAL',
      scheduleType: s.scheduleType || 'INTERVAL',
      intervalMinutes: Number(s.intervalMinutes) || 60,
      targetTime: s.targetTime || null,
      timezone: s.timezone || 'Africa/Cairo',
      context: parseJsonSafe(s.context, {}),
      enabled: s.enabled !== false,
    })),
    whatsappReplyPolicy,
    adsDefaults: {
      targetRoas: Number(adsDefaults.targetRoas) || 3.0,
      targetCpa: Number(adsDefaults.targetCpa) || 0,
      excludedRegions: Array.isArray(adsDefaults.excludedRegions) ? adsDefaults.excludedRegions : [],
      budgetAlertThreshold: Number(adsDefaults.budgetAlertThreshold) || 500,
      maxAutoBudgetChangePercent: Number(adsDefaults.maxAutoBudgetChangePercent) || 25,
    },
    createdAt: now,
    updatedAt: now,
  };

  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { settings: true },
  });
  const agencyData = parseAgencyData(company?.settings);
  agencyData.blueprints.unshift(blueprint);
  await saveAgencyData(prisma, agencyCompanyId, { blueprints: agencyData.blueprints });

  return blueprint;
}

function foldCompanyName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

async function assertUserHasCompanyRole(prisma, userId, companyId, errorMessage) {
  if (!userId || !companyId) {
    const err = new Error(errorMessage || 'ليس لديك صلاحية إدارية على هذه الشركة');
    err.statusCode = 403;
    throw err;
  }
  const membership = await prisma.userCompany.findFirst({
    where: {
      userId,
      companyId,
      isActive: true,
    },
    select: { role: true },
  });
  if (!membership || !ALLOWED_AGENCY_ROLES.has(String(membership.role || '').toUpperCase())) {
    const err = new Error(errorMessage || 'ليس لديك صلاحية إدارية على مساحة عمل هذا العميل');
    err.statusCode = 403;
    throw err;
  }
  return true;
}

async function resolveCompanyIdByNameForUser(prisma, userId, companyName) {
  const wanted = foldCompanyName(companyName);
  if (!wanted) return null;
  const memberships = await prisma.userCompany.findMany({
    where: {
      userId,
      isActive: true,
      role: { in: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'] },
      company: { isActive: true },
    },
    select: {
      companyId: true,
      company: { select: { id: true, name: true } },
    },
    take: 50,
  });
  const eligible = (memberships || []).filter((m) => m.company && m.company.id);
  const exact = eligible.filter((m) => foldCompanyName(m.company.name) === wanted || m.company.id === String(companyName).trim());
  const matches = exact.length > 0 ? exact : eligible.filter((m) => foldCompanyName(m.company.name).includes(wanted));
  if (matches.length === 1) {
    return matches[0].company.id;
  }
  const names = eligible.map((m) => m.company.name).join('، ');
  const err = new Error(
    matches.length === 0
      ? `لم نجد شركة نشطة باسم "${companyName}" تملك صلاحية إدارتها.${names ? ` الشركات المتاحة لك: ${names}` : ''}`
      : `الاسم "${companyName}" يطابق أكثر من شركة (${matches.map((m) => m.company.name).join('، ')}). حدّد الاسم بدقة أو مرّر معرف الشركة.`
  );
  err.statusCode = 400;
  throw err;
}

/**
 * 3. Provision or link a real MaxP Company workspace for an Agency Client
 */
async function provisionClientWorkspace({
  agencyCompanyId,
  clientId,
  userId,
  userRole,
  askingUserId = null,
  linkExistingCompanyId = null,
  linkExistingCompanyName = null,
  currency = 'EGP',
  prisma = getSharedPrismaClient(),
}) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { settings: true, currency: true },
  });
  const agencyData = parseAgencyData(company?.settings);
  const idx = agencyData.clients.findIndex((c) => c.id === clientId);
  if (idx === -1) {
    const err = new Error('العميل غير موجود في بورتفوليو الوكالة');
    err.statusCode = 404;
    throw err;
  }

  const client = agencyData.clients[idx];
  const roleUpper = String(userRole || '').toUpperCase();
  const isAiService = roleUpper === 'AI_SERVICE';
  const effectiveUserId = isAiService
    ? (String(askingUserId || '').trim() || null)
    : (String(userId || '').trim() || null);

  if (isAiService && effectiveUserId) {
    await assertUserHasCompanyRole(
      prisma,
      effectiveUserId,
      agencyCompanyId,
      'ليس لديك صلاحية إدارية على مساحة عمل الوكالة لتنفيذ الربط'
    );
  }

  let linkedCompanyId = String(linkExistingCompanyId || '').trim() || null;
  const requestedName = String(linkExistingCompanyName || '').trim();
  if (!linkedCompanyId && requestedName) {
    if (!effectiveUserId) {
      const err = new Error('يلزم وجود مستخدم مسجّل بصلاحية مالك/مدير لربط شركة قائمة على المنصة');
      err.statusCode = 403;
      throw err;
    }
    linkedCompanyId = await resolveCompanyIdByNameForUser(prisma, effectiveUserId, requestedName);
  }
  if (!linkedCompanyId) {
    linkedCompanyId = client.linkedCompanyId || null;
  }

  if (linkedCompanyId) {
    if (isAiService) {
      if (!effectiveUserId) {
        const err = new Error('يلزم وجود مستخدم مسجّل بصلاحية مالك/مدير لربط شركة قائمة على المنصة');
        err.statusCode = 403;
        throw err;
      }
      await assertUserHasCompanyRole(
        prisma,
        effectiveUserId,
        linkedCompanyId,
        'ليس لديك صلاحية إدارية (OWNER/ADMIN/MANAGER) على الشركة المطلوب ربطها'
      );
    } else {
      await assertCompanyAccess({
        userId,
        userRole,
        agencyCompanyId,
        targetCompanyId: linkedCompanyId,
        prisma,
      });
    }
  } else {
    let ownerUserId = effectiveUserId;
    if (!ownerUserId && isAiService && prisma.userCompany?.findFirst) {
      const agencyOwner = await prisma.userCompany.findFirst({
        where: {
          companyId: agencyCompanyId,
          isActive: true,
          role: { in: ['OWNER', 'COMPANY_ADMIN'] },
        },
        orderBy: { createdAt: 'asc' },
        select: { userId: true },
      });
      ownerUserId = agencyOwner?.userId || null;
    }
    if (!ownerUserId) {
      const err = new Error('تعذر تحديد مالك الوكالة لتجهيز مساحة العمل الجديدة للعميل');
      err.statusCode = 400;
      throw err;
    }

    const slugBase = String(client.name || 'client')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'client';
    const slug = `${slugBase}-${crypto.randomBytes(3).toString('hex')}`;
    const email = client.email || `${slug}@agency.maxp.online`;

    const createdCompany = await prisma.company.create({
      data: {
        name: client.name,
        facebookAppKey: await getDefaultSignupAppKey(),
        slug,
        email,
        phone: client.phone || null,
        currency: currency || company?.currency || 'EGP',
        isActive: true,
      },
    });

    linkedCompanyId = createdCompany.id;

    // Link agency owner/admin as OWNER on the new client workspace
    await prisma.userCompany.upsert({
      where: {
        userId_companyId: {
          userId: ownerUserId,
          companyId: linkedCompanyId,
        },
      },
      update: { isActive: true, role: 'OWNER' },
      create: {
        userId: ownerUserId,
        companyId: linkedCompanyId,
        role: 'OWNER',
        isActive: true,
        isDefault: false,
      },
    });
  }

  agencyData.clients[idx] = {
    ...client,
    linkedCompanyId,
    isOffPlatform: false,
    updatedAt: new Date().toISOString(),
  };
  await saveAgencyData(prisma, agencyCompanyId, { clients: agencyData.clients });

  return {
    client: agencyData.clients[idx],
    linkedCompanyId,
  };
}

/**
 * Internal helper: upsert agents + WhatsApp policy + schedules onto targetCompanyId
 */
async function applyBlueprintPayloadToCompany({
  blueprint,
  targetCompanyId,
  brandVars = {},
  syncMode = 'LINKED',
  dryRun = false,
  prisma = getSharedPrismaClient(),
}) {
  const existingAgents = await readCompanyAgentsFromDb(targetCompanyId, prisma);
  const existingByRole = new Map();
  for (const ag of existingAgents) {
    existingByRole.set(String(ag.role || '').toUpperCase(), ag);
  }

  const report = {
    companyId: targetCompanyId,
    createdAgents: 0,
    updatedAgents: 0,
    skippedDetached: 0,
    preservedOverridesCount: 0,
    guardrailRulesSynced: 0,
    whatsappPolicyApplied: false,
    schedulesApplied: 0,
  };

  for (const baseAgent of blueprint.agentsSnapshot || []) {
    const roleKey = String(baseAgent.role || '').toUpperCase();
    const existing = existingByRole.get(roleKey) || null;
    const merged = mergeLayeredAgentConfig({
      baseAgent,
      existingAgent: existing,
      blueprintId: blueprint.id,
      blueprintVersion: blueprint.version,
      brandVars,
      syncMode,
    });

    if (merged.skipped) {
      report.skippedDetached += 1;
      continue;
    }
    if (merged.preservedOverrides) {
      report.preservedOverridesCount += 1;
    }

    if (dryRun) {
      if (existing) report.updatedAgents += 1;
      else report.createdAgents += 1;
      continue;
    }

    const p = merged.payload;
    let resolvedAgentId = existing ? existing.id : `agent_${crypto.randomBytes(12).toString('base64url')}`;
    if (existing) {
      await prisma.$executeRaw`
        UPDATE ai.agents
        SET name = ${p.name},
            description = ${p.description},
            icon = ${p.icon},
            soul = ${p.soul},
            rules = ${p.rules},
            skills = ${p.skills},
            model = ${p.model},
            model_policy = ${JSON.stringify(p.model_policy)}::jsonb,
            allowed_tools = ${JSON.stringify(p.allowed_tools)}::jsonb,
            allowed_skills = ${JSON.stringify(p.allowed_skills)}::jsonb,
            channels = ${JSON.stringify(p.channels)}::jsonb,
            guardrails = ${JSON.stringify(p.guardrails)}::jsonb,
            metadata_ = ${JSON.stringify(p.metadata_)}::jsonb,
            updated_at = NOW()
        WHERE id = ${existing.id} AND company_id = ${targetCompanyId}
      `;
      report.updatedAgents += 1;
    } else {
      await prisma.$executeRaw`
        INSERT INTO ai.agents (
          id, company_id, name, role, description, icon, soul, rules, skills,
          template_slug, status, model, model_policy, persona, custom_instructions,
          allowed_tools, allowed_skills, channels, guardrails, budget,
          version, config, metadata_, created_at, updated_at
        ) VALUES (
          ${resolvedAgentId}, ${targetCompanyId}, ${p.name}, ${p.role}, ${p.description}, ${p.icon},
          ${p.soul}, ${p.rules}, ${p.skills}, ${p.template_slug}, 'ACTIVE', ${p.model},
          ${JSON.stringify(p.model_policy)}::jsonb, '{}'::jsonb, '{}'::jsonb,
          ${JSON.stringify(p.allowed_tools)}::jsonb, ${JSON.stringify(p.allowed_skills)}::jsonb,
          ${JSON.stringify(p.channels)}::jsonb, ${JSON.stringify(p.guardrails)}::jsonb, '{}'::jsonb,
          '1.0.0', '{}'::jsonb, ${JSON.stringify(p.metadata_)}::jsonb, NOW(), NOW()
        )
      `;
      report.createdAgents += 1;
    }

    // Sync semantic guardrail rules (`ai.agent_guardrail_rules`) from blueprint without touching client's own manual rules
    const bpRules = Array.isArray(baseAgent.guardrail_rules) ? baseAgent.guardrail_rules : [];
    if (bpRules.length > 0) {
      try {
        await prisma.$executeRaw`
          DELETE FROM ai.agent_guardrail_rules
          WHERE agent_id = ${resolvedAgentId}
            AND company_id = ${targetCompanyId}
            AND source = 'agency_blueprint'
        `;
        for (const gr of bpRules) {
          const grId = `gr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
          await prisma.$executeRaw`
            INSERT INTO ai.agent_guardrail_rules (
              id, agent_id, company_id, excuse, rebuttal, action, source, is_active, embedding_provider, created_at, updated_at
            ) VALUES (
              ${grId}, ${resolvedAgentId}, ${targetCompanyId},
              ${renderTemplateVariables(gr.excuse || '', brandVars)},
              ${renderTemplateVariables(gr.rebuttal || '', brandVars)},
              ${renderTemplateVariables(gr.action || '', brandVars)},
              'agency_blueprint', true, 'gemini', NOW(), NOW()
            )
          `;
          report.guardrailRulesSynced += 1;
        }
      } catch (grErr) {
        console.warn('[AGENCY-BLUEPRINT] Guardrail rules sync skipped:', grErr.message);
      }
    }
  }

  // Apply WhatsApp AI Reply Policy
  if (blueprint.whatsappReplyPolicy) {
    if (!dryRun) {
      await WhatsAppAiReplyPolicyService.updateAiReplyPolicySettings(
        targetCompanyId,
        blueprint.whatsappReplyPolicy,
        prisma
      );
    }
    report.whatsappPolicyApplied = true;
  }

  // Seed scheduled routines idempotently (skip duplicates by taskType)
  if (Array.isArray(blueprint.schedulesSnapshot) && blueprint.schedulesSnapshot.length > 0) {
    const existingSchedules = await readCompanySchedulesFromDb(targetCompanyId, prisma);
    const existingTypes = new Set(existingSchedules.map((s) => String(s.taskType || '').toUpperCase()));
    const targetAgents = dryRun ? existingAgents : await readCompanyAgentsFromDb(targetCompanyId, prisma);
    const defaultAgentId = targetAgents[0]?.id || 'system_blueprint';

    for (const sched of blueprint.schedulesSnapshot) {
      const tType = String(sched.taskType || 'GENERAL').toUpperCase();
      if (existingTypes.has(tType)) continue;
      if (!dryRun) {
        const schedId = `sched_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const intervalMin = Math.max(Number(sched.intervalMinutes) || 60, 5);
        const nextRunAt = new Date(Date.now() + intervalMin * 60 * 1000);
        try {
          await prisma.$executeRaw`
            INSERT INTO ai_agent_schedules (
              id, "companyId", "agentId", "taskType", "scheduleType", "intervalMinutes",
              "targetTime", timezone, context, enabled, "nextRunAt", "createdAt", "updatedAt"
            ) VALUES (
              ${schedId}, ${targetCompanyId}, ${defaultAgentId}, ${tType}, ${sched.scheduleType || 'INTERVAL'},
              ${intervalMin}, ${sched.targetTime || null}, ${sched.timezone || 'Africa/Cairo'},
              ${JSON.stringify({ ...(sched.context || {}), sourceBlueprintId: blueprint.id })}::jsonb,
              ${sched.enabled !== false}, ${nextRunAt}, NOW(), NOW()
            )
          `;
        } catch (schedErr) {
          console.warn('[AGENCY-BLUEPRINT] Failed inserting schedule:', schedErr.message);
          continue;
        }
      }
      report.schedulesApplied += 1;
    }
  }

  return report;
}

/**
 * 4. Apply Blueprint to a specific Agency Client (1-Click Onboarding)
 */
async function applyBlueprintToClient({
  agencyCompanyId,
  clientId,
  blueprintId,
  userId,
  userRole,
  syncMode = 'LINKED',
  storeUrl = '',
  autoProvision = true,
  prisma = getSharedPrismaClient(),
}) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { settings: true },
  });
  const agencyData = parseAgencyData(company?.settings);
  const bp = agencyData.blueprints.find((b) => b.id === blueprintId);
  if (!bp) {
    const err = new Error('قالب الوكالة المطلوب غير موجود');
    err.statusCode = 404;
    throw err;
  }

  let clientIdx = agencyData.clients.findIndex((c) => c.id === clientId);
  if (clientIdx === -1) {
    const err = new Error('العميل غير موجود');
    err.statusCode = 404;
    throw err;
  }

  let client = agencyData.clients[clientIdx];
  if (!client.linkedCompanyId) {
    if (!autoProvision) {
      const err = new Error('العميل غير مرتبط بمساحة عمل على المنصة بعد');
      err.statusCode = 400;
      throw err;
    }
    const provisioned = await provisionClientWorkspace({
      agencyCompanyId,
      clientId,
      userId,
      userRole,
      prisma,
    });
    client = provisioned.client;
  }

  await assertCompanyAccess({
    userId,
    userRole,
    agencyCompanyId,
    targetCompanyId: client.linkedCompanyId,
    prisma,
  });

  const brandVars = {
    brandName: client.name,
    storeUrl: storeUrl || client.storeUrl || '',
    adAccountId: client.adAccountId || '',
    phone: client.phone || '',
  };

  const applyReport = await applyBlueprintPayloadToCompany({
    blueprint: bp,
    targetCompanyId: client.linkedCompanyId,
    brandVars,
    syncMode,
    dryRun: false,
    prisma,
  });

  // Refresh agencyData after potential workspace provisioning
  const refreshedCompany = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { settings: true },
  });
  const freshAgency = parseAgencyData(refreshedCompany?.settings);
  clientIdx = freshAgency.clients.findIndex((c) => c.id === clientId);
  if (clientIdx !== -1) {
    freshAgency.clients[clientIdx] = {
      ...freshAgency.clients[clientIdx],
      appliedBlueprintId: bp.id,
      appliedBlueprintVersion: bp.version,
      appliedBlueprintSyncMode: syncMode,
      appliedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveAgencyData(prisma, agencyCompanyId, { clients: freshAgency.clients });
  }

  return {
    blueprintId: bp.id,
    blueprintVersion: bp.version,
    clientId,
    linkedCompanyId: client.linkedCompanyId,
    report: applyReport,
  };
}

/**
 * 5. Push Live Sync Update from Blueprint to all LINKED Clients
 */
async function pushBlueprintUpdate({
  agencyCompanyId,
  blueprintId,
  userId,
  userRole,
  dryRun = false,
  prisma = getSharedPrismaClient(),
}) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { settings: true },
  });
  const agencyData = parseAgencyData(company?.settings);
  const bpIdx = agencyData.blueprints.findIndex((b) => b.id === blueprintId);
  if (bpIdx === -1) {
    const err = new Error('قالب الوكالة غير موجود');
    err.statusCode = 404;
    throw err;
  }

  const bp = { ...agencyData.blueprints[bpIdx] };
  if (!dryRun) {
    bp.version = Number(bp.version || 1) + 1;
    bp.updatedAt = new Date().toISOString();
    agencyData.blueprints[bpIdx] = bp;
  }

  const linkedClients = agencyData.clients.filter(
    (c) =>
      c.appliedBlueprintId === blueprintId &&
      c.linkedCompanyId &&
      c.appliedBlueprintSyncMode !== 'DETACHED'
  );

  const results = [];
  for (const client of linkedClients) {
    try {
      await assertCompanyAccess({
        userId,
        userRole,
        agencyCompanyId,
        targetCompanyId: client.linkedCompanyId,
        prisma,
      });
      const r = await applyBlueprintPayloadToCompany({
        blueprint: bp,
        targetCompanyId: client.linkedCompanyId,
        brandVars: {
          brandName: client.name,
          storeUrl: client.storeUrl || '',
          adAccountId: client.adAccountId || '',
          phone: client.phone || '',
        },
        syncMode: 'LINKED',
        dryRun,
        prisma,
      });
      results.push({ clientId: client.id, clientName: client.name, success: true, ...r });
      if (!dryRun) {
        const idx = agencyData.clients.findIndex((c) => c.id === client.id);
        if (idx !== -1) {
          agencyData.clients[idx] = {
            ...agencyData.clients[idx],
            appliedBlueprintVersion: bp.version,
            updatedAt: new Date().toISOString(),
          };
        }
      }
    } catch (err) {
      results.push({
        clientId: client.id,
        clientName: client.name,
        success: false,
        error: err.message,
      });
    }
  }

  if (!dryRun) {
    await saveAgencyData(prisma, agencyCompanyId, {
      blueprints: agencyData.blueprints,
      clients: agencyData.clients,
    });
  }

  return {
    dryRun,
    blueprintId: bp.id,
    version: bp.version,
    clientsTargeted: linkedClients.length,
    results,
  };
}

/**
 * Pure helper: compute Day-1 Onboarding Audit baseline metrics from daily insights
 */
function computeOnboardingAuditMetrics(dailyLogs = [], monthlyBudget = 0) {
  const rows = Array.isArray(dailyLogs) ? dailyLogs : [];
  const totalSpend = rows.reduce((s, r) => s + (Number(r.adSpend) || 0), 0);
  const totalPurchases = rows.reduce((s, r) => s + (Number(r.ordersCount) || 0), 0);
  const totalRevenue = rows.reduce((s, r) => s + (Number(r.salesRevenue) || 0), 0);
  const activeDays = rows.filter((r) => (Number(r.adSpend) || 0) > 0).length || 1;

  const avgDailySpend = Math.round((totalSpend / activeDays) * 100) / 100;
  const baselineCpa = totalPurchases > 0 ? Math.round((totalSpend / totalPurchases) * 100) / 100 : null;
  const baselineRoas = totalSpend > 0 && totalRevenue > 0 ? Math.round((totalRevenue / totalSpend) * 100) / 100 : null;

  const recommendedDailyBudget = baselineCpa
    ? Math.max(150, Math.round(baselineCpa * 3))
    : Math.max(200, Math.round((Number(monthlyBudget) || 6000) / 30));

  let healthStatus = 'NEW_ACCOUNT';
  if (totalSpend > 0) {
    if (baselineRoas !== null && baselineRoas >= 3) healthStatus = 'STRONG';
    else if (baselineRoas !== null && baselineRoas >= 1.8) healthStatus = 'STABLE';
    else if (totalPurchases === 0 && totalSpend >= 500) healthStatus = 'BLEEDING';
    else healthStatus = 'NEEDS_OPTIMIZATION';
  }

  const recommendations = [];
  if (totalSpend === 0) {
    recommendations.push('حساب جديد بدون إنفاق سابق — ابدأ بـ 3 زوايا اختبار بميزانية يومية مقترحة.');
  } else {
    if (baselineCpa) {
      recommendations.push(`الـ CPA التاريخي للحساب هو ${baselineCpa} ج.م — اجعل سقف الإيقاف التلقائي ${Math.round(baselineCpa * 1.35)} ج.م.`);
    }
    if (baselineRoas !== null) {
      recommendations.push(`متوسط العائد (ROAS) آخر ${activeDays} يوم هو ${baselineRoas}x.`);
    }
    if (healthStatus === 'BLEEDING') {
      recommendations.push('تحذير: يوجد إنفاق بدون مشتريات مسجلة — راجع البكسل وCAPI قبل إطلاق حملات جديدة.');
    }
  }

  return {
    daysAnalyzed: rows.length,
    activeDays,
    totalSpend: Math.round(totalSpend * 100) / 100,
    totalPurchases,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    avgDailySpend,
    baselineCpa,
    baselineRoas,
    recommendedDailyBudget,
    healthStatus,
    recommendations,
    auditedAt: new Date().toISOString(),
  };
}

/**
 * 6. Day-1 Onboarding Meta Audit (works for BOTH On-Platform and Off-Platform clients)
 */
async function runDay1OnboardingAudit({
  agencyCompanyId,
  clientId,
  days = 30,
  prisma = getSharedPrismaClient(),
}) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: {
      settings: true,
      facebookAdsAccessToken: true,
      facebookUserAccessToken: true,
    },
  });
  const agencyData = parseAgencyData(company?.settings);
  const idx = agencyData.clients.findIndex((c) => c.id === clientId);
  if (idx === -1) {
    const err = new Error('العميل غير موجود');
    err.statusCode = 404;
    throw err;
  }

  const client = agencyData.clients[idx];
  let dailyLogs = Array.isArray(client.dailyLogs) ? [...client.dailyLogs] : [];
  let source = 'EXISTING_LOGS';

  // Pull fresh 30-day insights from Meta if adAccountId + agency token exist
  const token = agencyMetaSync.pickCompanyAdsToken(company);
  if (client.adAccountId && token) {
    try {
      const endDate = new Date();
      const startDate = new Date(Date.now() - Math.max(Number(days) || 30, 1) * 86400000);
      const since = startDate.toISOString().slice(0, 10);
      const until = endDate.toISOString().slice(0, 10);
      const actId = agencyMetaSync.normalizeAdAccountId(client.adAccountId);
      const fbService = new FacebookAdsService(token, actId);
      if (typeof fbService.getAccountInsightsDaily === 'function') {
        const metaRows = await fbService.getAccountInsightsDaily({ since, until });
        if (Array.isArray(metaRows) && metaRows.length > 0) {
          dailyLogs = metaRows.map((r) => ({
            date: r.date_start || r.date,
            adSpend: Number(r.spend || r.adSpend || 0),
            ordersCount: Number(r.purchases || r.ordersCount || 0),
            salesRevenue: Number(r.purchase_value || r.salesRevenue || 0),
          }));
          source = 'META_LIVE_30D';
        }
      }
    } catch (metaErr) {
      console.warn('[AGENCY-AUDIT] Live Meta pull failed, falling back to stored dailyLogs:', metaErr.message);
    }
  }

  const cutoffIso = new Date(Date.now() - Math.max(Number(days) || 30, 1) * 86400000).toISOString().slice(0, 10);
  const windowLogs = dailyLogs.filter((r) => !r.date || String(r.date) >= cutoffIso);
  const metrics = {
    ...computeOnboardingAuditMetrics(windowLogs, client.monthlyBudget),
    source,
  };

  agencyData.clients[idx] = {
    ...client,
    baselineMetrics: metrics,
    lastOnboardingAuditAt: metrics.auditedAt,
    updatedAt: metrics.auditedAt,
  };
  await saveAgencyData(prisma, agencyCompanyId, { clients: agencyData.clients });

  // Auto-hydrate MEDIA_BUYER agent memory on linked client workspace
  if (client.linkedCompanyId) {
    try {
      await prisma.$executeRaw`
        UPDATE ai.agents
        SET metadata_ = COALESCE(metadata_, '{}'::jsonb) || ${JSON.stringify({ onboarding_audit: metrics })}::jsonb,
            updated_at = NOW()
        WHERE company_id = ${client.linkedCompanyId}
          AND UPPER(role) IN ('MEDIA_BUYER', 'MARKETING')
          AND status != 'ARCHIVED'
      `;
    } catch (err) {
      console.warn('[AGENCY-AUDIT] Failed hydrating MEDIA_BUYER agent metadata:', err.message);
    }
  }

  return {
    clientId,
    clientName: client.name,
    metrics,
  };
}

module.exports = {
  parseAgencyData,
  saveAgencyData,
  renderTemplateVariables,
  mergeLayeredAgentConfig,
  computeOnboardingAuditMetrics,
  assertCompanyAccess,
  listBlueprints,
  createBlueprint,
  provisionClientWorkspace,
  applyBlueprintToClient,
  pushBlueprintUpdate,
  runDay1OnboardingAudit,
};
