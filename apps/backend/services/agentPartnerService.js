/**
 * @module agentPartnerService
 * @description External agent-partner program. Partners (developers/agencies)
 * join after approval, submit agent contracts, test them on a private instance,
 * and approved agents are published to the marketplace with a revenue share.
 *
 * Storage: SystemSettings JSON documents (no schema migration):
 *  - agent_partners             → { partners: { [companyId]: partner } }
 *  - agent_partner_submissions  → { submissions: { [id]: submission } }
 *
 * A valid draft gets a HIDDEN template (is_active=false) + a test instance under
 * the partner's company. Approval activates the template and merges a catalog
 * entry. Partner MCP servers / config are never trusted (forced empty).
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');
const aiServiceAdminClient = require('./aiServiceAdminClient');

const PARTNERS_SETTINGS_NAME = 'agent_partners';
const SUBMISSIONS_SETTINGS_NAME = 'agent_partner_submissions';
const DEFAULT_REVENUE_SHARE_PCT = 20;

const PARTNER_STATUSES = ['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED'];
const SUBMISSION_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED'];
const CHANNEL_LABELS = {
  whatsapp: 'واتساب',
  facebook: 'فيسبوك وإنستغرام',
  voice: 'مكالمات صوتية',
  dashboard: 'لوحة التحكم',
  storefront: 'المتجر الإلكتروني',
  browser: 'إضافة المتصفح',
};

// ─── Settings store helpers (same pattern as agentMarketplaceCatalogService) ──

async function readSettings(name, fallback, prisma = getSharedPrismaClient()) {
  if (!prisma?.systemSettings?.findUnique) return fallback;
  try {
    const row = await prisma.systemSettings.findUnique({ where: { systemName: name } });
    if (!row?.config) return fallback;
    const parsed = JSON.parse(row.config);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch (_) {
    return fallback;
  }
}

async function writeSettings(name, displayName, description, config, prisma = getSharedPrismaClient()) {
  if (!prisma?.systemSettings?.upsert) {
    throw Object.assign(new Error('قاعدة البيانات غير متاحة'), { statusCode: 503 });
  }
  const serialized = JSON.stringify(config);
  await prisma.systemSettings.upsert({
    where: { systemName: name },
    update: { config: serialized, lastStatusChange: new Date() },
    create: {
      systemName: name,
      displayName,
      description,
      category: 'agents',
      isEnabled: true,
      config: serialized,
      lastStatusChange: new Date(),
    },
  });
  return config;
}

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

// ─── Partners registry ───────────────────────────────────────────────────────

async function getPartnersStore(prisma) {
  const doc = await readSettings(PARTNERS_SETTINGS_NAME, { partners: {} }, prisma);
  return { partners: doc.partners && typeof doc.partners === 'object' ? doc.partners : {} };
}

async function savePartnersStore(store, prisma) {
  await writeSettings(
    PARTNERS_SETTINGS_NAME,
    'Agent Partners Registry',
    'External agent partners (builders) — approval status and revenue share',
    store,
    prisma,
  );
  return store;
}

async function getPartnerByCompany(companyId, prisma) {
  if (!companyId) return null;
  const { partners } = await getPartnersStore(prisma);
  return partners[String(companyId)] || null;
}

function isApprovedAgentPartner(partner) {
  return Boolean(partner && partner.status === 'ACTIVE');
}

async function listPartners(prisma) {
  const { partners } = await getPartnersStore(prisma);
  return Object.values(partners).sort((a, b) =>
    String(a.requestedAt || '').localeCompare(String(b.requestedAt || '')),
  );
}

async function requestJoin({ companyId, userId, contactName, contactEmail, companyName, portfolio }, prisma) {
  if (!companyId) throw httpError('companyId is required', 400);
  const store = await getPartnersStore(prisma);
  const key = String(companyId);
  const existing = store.partners[key];
  if (existing && (existing.status === 'ACTIVE' || existing.status === 'PENDING')) {
    return existing;
  }
  const partner = {
    companyId: key,
    userId: userId || null,
    contactName: String(contactName || '').slice(0, 120),
    contactEmail: String(contactEmail || '').slice(0, 160),
    companyName: String(companyName || '').slice(0, 160),
    portfolio: String(portfolio || '').slice(0, 2000),
    revenueSharePct: existing?.revenueSharePct ?? DEFAULT_REVENUE_SHARE_PCT,
    status: 'PENDING',
    requestedAt: new Date().toISOString(),
    decidedAt: null,
    notes: '',
  };
  store.partners[key] = partner;
  await savePartnersStore(store, prisma);
  return partner;
}

async function decideJoin({ companyId, approve, rate, notes }, prisma) {
  const store = await getPartnersStore(prisma);
  const partner = store.partners[String(companyId)];
  if (!partner) throw httpError('طلب الانضمام غير موجود', 404);
  partner.status = approve ? 'ACTIVE' : 'REJECTED';
  partner.decidedAt = new Date().toISOString();
  if (typeof rate === 'number' && rate >= 0 && rate <= 90) partner.revenueSharePct = rate;
  if (notes) partner.notes = String(notes).slice(0, 1000);
  await savePartnersStore(store, prisma);
  return partner;
}

async function updatePartner({ companyId, status, rate, notes }, prisma) {
  const store = await getPartnersStore(prisma);
  const partner = store.partners[String(companyId)];
  if (!partner) throw httpError('الشريك غير موجود', 404);
  if (status && PARTNER_STATUSES.includes(status) && status !== 'PENDING') partner.status = status;
  if (typeof rate === 'number' && rate >= 0 && rate <= 90) partner.revenueSharePct = rate;
  if (typeof notes === 'string') partner.notes = notes.slice(0, 1000);
  await savePartnersStore(store, prisma);
  return partner;
}

// ─── Contract validation ─────────────────────────────────────────────────────

async function validateContract(contract) {
  const result = await aiServiceAdminClient.validateAgentContract(contract);
  if (!result || typeof result.valid !== 'boolean') {
    throw httpError('فاحص العقود غير متاح حاليًا', 503);
  }
  return result;
}

async function templateExistsInDb(slug) {
  try {
    const tpl = await aiServiceAdminClient.getAgentTemplate(slug);
    return Boolean(tpl && typeof tpl === 'object');
  } catch (err) {
    if (err?.statusCode === 404) return false;
    throw httpError('خدمة القوالب غير متاحة', 503);
  }
}

/**
 * A partner slug must never collide with a built-in agent (repo folder or any
 * existing DB template) or with another live submission — otherwise the partner
 * would shadow the built-in catalog entry and earn its subscriptions.
 */
async function assertSlugAvailable(slug, { ownSubmissionId = null } = {}, prisma) {
  let disk = [];
  try {
    disk = require('./agentMarketplaceCatalogService').loadDiskAgents();
  } catch (_) {
    disk = [];
  }
  if (disk.some((a) => a.slug === slug)) {
    throw httpError(`المعرّف ${slug} محجوز لوكيل أساسي`, 409);
  }
  const { submissions } = await getSubmissionsStore(prisma);
  const own = ownSubmissionId ? submissions[ownSubmissionId] : null;
  const clash = Object.values(submissions).find(
    (s) =>
      s.id !== ownSubmissionId &&
      s.contract?.slug === slug &&
      s.status !== 'REJECTED',
  );
  if (clash) throw httpError(`المعرّف ${slug} محجوز لتقديم آخر`, 409);
  if (!own?.templateCreated && (await templateExistsInDb(slug))) {
    throw httpError(`المعرّف ${slug} مستخدم بالفعل`, 409);
  }
}

// ─── Submissions ─────────────────────────────────────────────────────────────

async function getSubmissionsStore(prisma) {
  const doc = await readSettings(SUBMISSIONS_SETTINGS_NAME, { submissions: {} }, prisma);
  return { submissions: doc.submissions && typeof doc.submissions === 'object' ? doc.submissions : {} };
}

async function saveSubmissionsStore(store, prisma) {
  await writeSettings(
    SUBMISSIONS_SETTINGS_NAME,
    'Agent Partner Submissions',
    'Partner-built agent contracts pending marketplace review',
    store,
    prisma,
  );
  return store;
}

async function listSubmissions({ companyId = null, status = null } = {}, prisma) {
  const { submissions } = await getSubmissionsStore(prisma);
  let list = Object.values(submissions);
  if (companyId) list = list.filter((s) => s.companyId === String(companyId));
  if (status && SUBMISSION_STATUSES.includes(status)) {
    list = list.filter((s) => s.status === status);
  }
  return list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

async function getSubmission(id, prisma) {
  const { submissions } = await getSubmissionsStore(prisma);
  return submissions[String(id)] || null;
}

function publicSubmission(submission) {
  const { contract, ...rest } = submission;
  const c = contract || {};
  return {
    ...rest,
    contractSummary: {
      slug: c.slug,
      name: c.name,
      role: c.role,
      toolsCount: Array.isArray(c.allowedTools) ? c.allowedTools.length : 0,
      skillsCount: Array.isArray(c.allowedSkills) ? c.allowedSkills.length : 0,
    },
  };
}

// POST /admin/agent-templates expects camelCase; PUT expects snake_case + camelCase instructions.
// Safety fields (guardrails/budget/humanApproval/mcpServers/config) are pinned by the
// platform — a partner can never weaken approvals, raise budgets, or wire MCP servers.
const PLATFORM_GUARDRAILS = {
  requireExplicitConfirmation: true,
  strictNoHallucination: true,
  mandatoryEscalationOnAnger: true,
  mandatoryEscalationOnLegal: true,
  mandatoryEscalationOnRefund: true,
};
const PLATFORM_BUDGET = { dailyUsd: 3, maxToolCallsPerRun: 6 };

function buildTemplatePayload(contract, isActive, { forUpdate = false } = {}) {
  const files = contract.files || {};
  const base = {
    name: contract.name,
    role: contract.role,
    version: contract.version || '1.0.0',
    channels: contract.marketplace?.channels || ['dashboard'],
    guardrails: PLATFORM_GUARDRAILS,
    handoffs: [],
    isActive,
  };
  if (forUpdate) {
    return {
      ...base,
      model_policy: { default: contract.modelPolicy?.default },
      allowed_tools: contract.allowedTools || [],
      allowed_skills: contract.allowedSkills || [],
      persona_meta: contract.personaMeta || {},
      human_approval: {},
      mcp_servers: [],
      budget: PLATFORM_BUDGET,
      is_active: isActive,
      config: {},
      soulInstructions: files['SOUL.md'] || '',
      personaInstructions: files['PERSONA.md'] || '',
      toolsInstructions: files['TOOLS.md'] || '',
      agentInstructions: files['AGENTS.md'] || '',
    };
  }
  return {
    slug: contract.slug,
    ...base,
    modelPolicy: { default: contract.modelPolicy?.default },
    allowedTools: contract.allowedTools || [],
    allowedSkills: contract.allowedSkills || [],
    personaMeta: contract.personaMeta || {},
    humanApproval: {},
    mcpServers: [],
    budget: PLATFORM_BUDGET,
    config: {},
    soulInstructions: files['SOUL.md'] || '',
    personaInstructions: files['PERSONA.md'] || '',
    toolsInstructions: files['TOOLS.md'] || '',
    agentInstructions: files['AGENTS.md'] || '',
  };
}

/**
 * Hidden template + private test instance under the partner's company.
 * Failures are recorded on the submission (testError) and never block saving.
 */
async function ensureTestEnvironment(submission, prisma) {
  const contract = submission.contract;
  const companyId = submission.companyId;
  const slug = contract.slug;
  try {
    if (submission.templateCreated) {
      await aiServiceAdminClient.updateAgentTemplate(slug, buildTemplatePayload(contract, false, { forUpdate: true }));
    } else {
      try {
        await aiServiceAdminClient.createAgentTemplate(buildTemplatePayload(contract, false));
      } catch (err) {
        if (err?.statusCode !== 409) throw err;
        await aiServiceAdminClient.updateAgentTemplate(slug, buildTemplatePayload(contract, false, { forUpdate: true }));
      }
      submission.templateCreated = true;
    }

    const testName = `${String(contract.name).slice(0, 60)} — تجربة`;
    if (submission.testAgentId) {
      await aiServiceAdminClient
        .reconcileCompanyAgent(submission.testAgentId, companyId, { keepPersona: false })
        .catch(() => null);
    } else {
      try {
        const spawned = await aiServiceAdminClient.spawnAgent({
          companyId,
          role: contract.role,
          templateSlug: slug,
          name: testName,
          description: contract.marketplace?.summary || contract.name,
        });
        submission.testAgentId = spawned?.id || null;
      } catch (err) {
        if (err?.statusCode !== 409) throw err;
        const existing = (await aiServiceAdminClient.listAgents(companyId)).find((a) => a.name === testName);
        submission.testAgentId = existing?.id || null;
      }
    }
    submission.testError = null;
  } catch (err) {
    submission.testError = err?.message ? String(err.message).slice(0, 300) : 'بيئة التجربة غير متاحة';
  }
}

async function createSubmission({ companyId, contract }, prisma) {
  if (!companyId) throw httpError('companyId is required', 400);
  if (!contract || typeof contract !== 'object') throw httpError('عقد الإيجنت مطلوب', 400);

  const validation = await validateContract(contract);
  if (!validation.valid) return { ok: false, validation };
  await assertSlugAvailable(String(contract.slug), {}, prisma);

  const store = await getSubmissionsStore(prisma);
  const now = new Date().toISOString();
  const id = `sub_${crypto.randomBytes(8).toString('hex')}`;
  store.submissions[id] = {
    id,
    companyId: String(companyId),
    contract,
    validation,
    status: 'DRAFT',
    reviewNotes: '',
    pricing: {
      category: contract.marketplace?.category || null,
      tier: contract.marketplace?.tier || 'free',
      priceMonthly: contract.marketplace?.priceMonthly || 0,
    },
    revenueSharePct: null,
    templateCreated: false,
    testAgentId: null,
    testError: null,
    createdAt: now,
    updatedAt: now,
    submittedAt: null,
    decidedAt: null,
  };
  await ensureTestEnvironment(store.submissions[id], prisma);
  await saveSubmissionsStore(store, prisma);
  return { ok: true, submission: store.submissions[id], validation };
}

async function updateSubmission({ companyId, id, contract }, prisma) {
  const store = await getSubmissionsStore(prisma);
  const submission = store.submissions[String(id)];
  if (!submission || submission.companyId !== String(companyId)) {
    throw httpError('التقديم غير موجود', 404);
  }
  if (submission.status === 'APPROVED' || submission.status === 'PENDING_REVIEW') {
    throw httpError('التقديم المعتمد أو قيد المراجعة لا يمكن تعديله', 400);
  }
  if (!contract || typeof contract !== 'object') throw httpError('عقد الإيجنت مطلوب', 400);
  if (submission.templateCreated && contract.slug !== submission.contract.slug) {
    throw httpError('لا يمكن تغيير المعرّف بعد الحفظ — احذف التقديم وابدأ من جديد', 400);
  }

  const validation = await validateContract(contract);
  if (!validation.valid) {
    submission.validation = validation;
    submission.updatedAt = new Date().toISOString();
    await saveSubmissionsStore(store, prisma);
    return { ok: false, validation };
  }
  await assertSlugAvailable(String(contract.slug), { ownSubmissionId: submission.id }, prisma);

  submission.contract = contract;
  submission.validation = validation;
  submission.pricing = {
    category: contract.marketplace?.category || null,
    tier: contract.marketplace?.tier || 'free',
    priceMonthly: contract.marketplace?.priceMonthly || 0,
  };
  submission.status = 'DRAFT';
  submission.updatedAt = new Date().toISOString();
  await ensureTestEnvironment(submission, prisma);
  await saveSubmissionsStore(store, prisma);
  return { ok: true, submission, validation };
}

async function submitForReview({ companyId, id }, prisma) {
  const store = await getSubmissionsStore(prisma);
  const submission = store.submissions[String(id)];
  if (!submission || submission.companyId !== String(companyId)) {
    throw httpError('التقديم غير موجود', 404);
  }
  if (submission.status !== 'DRAFT') throw httpError('التقديم ليس في حالة مسودة', 400);

  const validation = await validateContract(submission.contract);
  if (!validation.valid) {
    submission.validation = validation;
    await saveSubmissionsStore(store, prisma);
    return { ok: false, validation };
  }
  await assertSlugAvailable(String(submission.contract.slug), { ownSubmissionId: submission.id }, prisma);

  submission.status = 'PENDING_REVIEW';
  submission.validation = validation;
  submission.submittedAt = new Date().toISOString();
  submission.updatedAt = submission.submittedAt;
  await saveSubmissionsStore(store, prisma);
  return { ok: true, submission: publicSubmission(submission) };
}

async function decideSubmission({ id, approve, pricing, revenueSharePct, notes }, prisma) {
  const store = await getSubmissionsStore(prisma);
  const submission = store.submissions[String(id)];
  if (!submission) throw httpError('التقديم غير موجود', 404);
  if (submission.status !== 'PENDING_REVIEW') {
    throw httpError('التقديم ليس بانتظار المراجعة', 400);
  }

  if (!approve) {
    submission.status = 'REJECTED';
    submission.reviewNotes = String(notes || '').slice(0, 1000);
    submission.decidedAt = new Date().toISOString();
    submission.updatedAt = submission.decidedAt;
    await saveSubmissionsStore(store, prisma);
    return publicSubmission(submission);
  }

  const contract = submission.contract || {};
  // Built-in slugs can never be published over, whatever reached the queue.
  let disk = [];
  try {
    disk = require('./agentMarketplaceCatalogService').loadDiskAgents();
  } catch (_) {
    disk = [];
  }
  if (disk.some((a) => a.slug === contract.slug)) {
    throw httpError('المعرّف محجوز لوكيل أساسي', 409);
  }

  try {
    await aiServiceAdminClient.createAgentTemplate(buildTemplatePayload(contract, true));
    submission.templateCreated = true;
  } catch (err) {
    // 409 = our own hidden template from the test step → activate it in place.
    if (submission.templateCreated || err?.statusCode === 409) {
      await aiServiceAdminClient.updateAgentTemplate(
        contract.slug,
        buildTemplatePayload(contract, true, { forUpdate: true }),
      );
      submission.templateCreated = true;
    } else {
      throw err;
    }
  }

  const category = (pricing && pricing.category) || contract.marketplace?.category || 'executive';
  const tier = (pricing && pricing.tier) || contract.marketplace?.tier || 'free';
  submission.status = 'APPROVED';
  submission.pricing = {
    category,
    tier,
    priceMonthly: tier === 'pro' ? Number((pricing && pricing.priceMonthly)) || contract.marketplace?.priceMonthly || 0 : 0,
  };
  submission.revenueSharePct =
    typeof revenueSharePct === 'number' ? revenueSharePct : DEFAULT_REVENUE_SHARE_PCT;
  submission.reviewNotes = String(notes || '').slice(0, 1000);
  submission.decidedAt = new Date().toISOString();
  submission.updatedAt = submission.decidedAt;
  await saveSubmissionsStore(store, prisma);

  try {
    require('./agentMarketplaceCatalogService').invalidateCache();
  } catch (_) {}
  return publicSubmission(submission);
}

/** Owner deletes a draft/rejected submission: removes its test instance + hidden template. */
async function deleteSubmission({ companyId, id }, prisma) {
  const store = await getSubmissionsStore(prisma);
  const submission = store.submissions[String(id)];
  if (!submission || submission.companyId !== String(companyId)) {
    throw httpError('التقديم غير موجود', 404);
  }
  if (submission.status === 'APPROVED' || submission.status === 'PENDING_REVIEW') {
    throw httpError('لا يمكن حذف تقديم منشور أو قيد المراجعة', 400);
  }
  if (submission.testAgentId) {
    await aiServiceAdminClient.deleteAgentPermanently(submission.testAgentId, submission.companyId).catch(() => null);
  }
  if (submission.templateCreated) {
    await aiServiceAdminClient
      .deleteAgentTemplate(submission.contract.slug)
      .catch(() => aiServiceAdminClient.bulkUpdateAgentTemplatesStatus([submission.contract.slug], false).catch(() => null));
  }
  delete store.submissions[String(id)];
  await saveSubmissionsStore(store, prisma);
  return { deleted: true };
}

// ─── Catalog merge + earnings ────────────────────────────────────────────────

async function listApprovedCatalogEntries(prisma) {
  const approved = await listSubmissions({ status: 'APPROVED' }, prisma);
  return approved.map((submission) => {
    const contract = submission.contract || {};
    const slug = contract.slug;
    const channels = Array.isArray(contract.marketplace?.channels) && contract.marketplace.channels.length
      ? contract.marketplace.channels
      : ['dashboard'];
    const tools = Array.isArray(contract.allowedTools) ? contract.allowedTools : [];
    return {
      id: `agent_${String(slug).replace(/[^a-z0-9]+/gi, '_')}`,
      slug,
      name: contract.name || slug,
      role: contract.role || 'CUSTOM',
      version: contract.version || '1.0.0',
      position: contract.marketplace?.position || contract.name || slug,
      summary: contract.marketplace?.summary || '',
      category: submission.pricing?.category || contract.marketplace?.category || 'executive',
      kind: 'solo',
      tier: submission.pricing?.tier || 'free',
      priceMonthly: submission.pricing?.priceMonthly || 0,
      currency: 'ج.م',
      featured: false,
      sortOrder: 600,
      channels,
      channelLabels: channels.map((c) => CHANNEL_LABELS[c] || c),
      department: 'partner',
      requiredAppSlug: null,
      allowedCompanyIds: [],
      squadMembers: [],
      governance: 'human_in_loop',
      toolsCount: tools.length,
      capabilities: [`وكيل من شريك معتمد — ${tools.length} أداة`],
      boundaries: [
        'يعمل داخل قائمة الأدوات المعتمدة له فقط.',
        'يلتزم ببيانات المتجر الفعلية دون اختلاق معلومات.',
      ],
      cv: {
        headline: contract.marketplace?.position || contract.name || slug,
        bio: contract.marketplace?.summary || '',
        communicationStyle: ['يرد بالعربية ضمن لهجة متجرك.'],
        availability: 'دوام كامل ٢٤/٧',
        workMode: 'يعرض المسودات لاعتمادك قبل التنفيذ',
        responsibilities: [`تنفيذ مهام الدور ${contract.role || ''}`],
      },
      dialect: 'العربية',
      explicitDefaultVisible: true,
      isDiscoveredBuiltin: false,
      partnerSubmissionId: submission.id,
      partnerCompanyId: submission.companyId,
    };
  });
}

async function getPartnerEarnings(companyId, prisma) {
  const partner = await getPartnerByCompany(companyId, prisma);
  if (!partner) return null;
  const catalogService = require('./agentMarketplaceCatalogService');
  const [subscriptions, approved] = await Promise.all([
    catalogService.getSubscriptionsStore(prisma),
    listSubmissions({ status: 'APPROVED', companyId }, prisma),
  ]);
  const partnerSlugs = new Set(approved.map((s) => s.contract?.slug).filter(Boolean));
  const pct = Number(partner.revenueSharePct ?? DEFAULT_REVENUE_SHARE_PCT);

  const rows = (subscriptions || [])
    .filter((s) => partnerSlugs.has(s.templateSlug))
    .map((s) => ({
      companyId: s.companyId,
      agentId: s.agentId,
      templateSlug: s.templateSlug,
      agentName: s.agentName || s.templateSlug,
      monthlyPrice: Number(s.monthlyPrice) || 0,
      status: s.status,
      startedAt: s.startedAt || s.createdAt || null,
      shareAmount: Math.round((Number(s.monthlyPrice) || 0) * (pct / 100)),
    }));

  const active = rows.filter((r) => String(r.status).toUpperCase() === 'ACTIVE');
  return {
    revenueSharePct: pct,
    activeAgents: active.length,
    activeMerchants: new Set(active.map((r) => r.companyId)).size,
    monthlyEarnings: active.reduce((sum, r) => sum + r.shareAmount, 0),
    lifetimeEarnings: rows.reduce((sum, r) => sum + r.shareAmount, 0),
    rows,
  };
}

module.exports = {
  DEFAULT_REVENUE_SHARE_PCT,
  PARTNER_STATUSES,
  SUBMISSION_STATUSES,
  isApprovedAgentPartner,
  getPartnerByCompany,
  listPartners,
  requestJoin,
  decideJoin,
  updatePartner,
  assertSlugAvailable,
  listSubmissions,
  getSubmission,
  createSubmission,
  updateSubmission,
  submitForReview,
  decideSubmission,
  deleteSubmission,
  publicSubmission,
  listApprovedCatalogEntries,
  getPartnerEarnings,
  validateContract,
};
