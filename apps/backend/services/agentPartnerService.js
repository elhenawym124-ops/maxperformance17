/**
 * @module agentPartnerService
 * @description External agent-partner program. Partners (developers/agencies)
 * join after approval, submit agent contracts, and approved agents are
 * published to the marketplace with a revenue share per hired subscription.
 *
 * Storage: SystemSettings JSON documents (no schema migration):
 *  - agent_partners             → { partners: { [companyId]: partner } }
 *  - agent_partner_submissions  → { submissions: { [id]: submission } }
 *
 * Publishing creates a DB-only template via ai-service (is_active toggled by
 * review) and merges an entry into the marketplace catalog.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');
const aiServiceAdminClient = require('./aiServiceAdminClient');

const PARTNERS_SETTINGS_NAME = 'agent_partners';
const SUBMISSIONS_SETTINGS_NAME = 'agent_partner_submissions';
const DEFAULT_REVENUE_SHARE_PCT = 20;

const PARTNER_STATUSES = ['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED'];
const SUBMISSION_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED'];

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

function serializePartner(partner) {
  const { contactEmail, ...rest } = partner;
  return rest;
}

async function getPartnerByCompany(companyId, prisma) {
  if (!companyId) return null;
  const { partners } = await getPartnersStore(prisma);
  return partners[String(companyId)] || null;
}

async function listPartners(prisma) {
  const { partners } = await getPartnersStore(prisma);
  return Object.values(partners).sort((a, b) =>
    String(a.requestedAt || '').localeCompare(String(b.requestedAt || '')),
  );
}

async function requestJoin({ companyId, userId, contactName, contactEmail, companyName, portfolio }, prisma) {
  if (!companyId) throw Object.assign(new Error('companyId is required'), { statusCode: 400 });
  const store = await getPartnersStore(prisma);
  const key = String(companyId);
  const existing = store.partners[key];
  if (existing && existing.status === 'ACTIVE') {
    return existing;
  }
  if (existing && existing.status === 'PENDING') {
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
  return serializePartner(partner);
}

async function decideJoin({ companyId, approve, rate, notes }, prisma) {
  const store = await getPartnersStore(prisma);
  const partner = store.partners[String(companyId)];
  if (!partner) throw Object.assign(new Error('طلب الانضمام غير موجود'), { statusCode: 404 });
  partner.status = approve ? 'ACTIVE' : 'REJECTED';
  partner.decidedAt = new Date().toISOString();
  if (typeof rate === 'number' && rate >= 0 && rate <= 90) partner.revenueSharePct = rate;
  if (notes) partner.notes = String(notes).slice(0, 1000);
  await savePartnersStore(store, prisma);
  return serializePartner(partner);
}

async function updatePartner({ companyId, status, rate, notes }, prisma) {
  const store = await getPartnersStore(prisma);
  const partner = store.partners[String(companyId)];
  if (!partner) throw Object.assign(new Error('الشريك غير موجود'), { statusCode: 404 });
  if (status && PARTNER_STATUSES.includes(status) && status !== 'PENDING') partner.status = status;
  if (typeof rate === 'number' && rate >= 0 && rate <= 90) partner.revenueSharePct = rate;
  if (typeof notes === 'string') partner.notes = notes.slice(0, 1000);
  await savePartnersStore(store, prisma);
  return serializePartner(partner);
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

async function validateContract(contract) {
  const result = await aiServiceAdminClient.validateAgentContract(contract);
  if (!result || typeof result.valid !== 'boolean') {
    throw Object.assign(new Error('فاحص العقود غير متاح حاليًا'), { statusCode: 503 });
  }
  return result;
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
  // Strip the heavy prompt payload unless explicitly requested.
  const { contract, ...rest } = submission;
  return { ...rest, contractSummary: contract ? { slug: contract.slug, name: contract.name, role: contract.role } : null };
}

async function createSubmission({ companyId, contract }, prisma) {
  if (!companyId) throw Object.assign(new Error('companyId is required'), { statusCode: 400 });
  if (!contract || typeof contract !== 'object') {
    throw Object.assign(new Error('عقد الإيجنت مطلوب'), { statusCode: 400 });
  }
  const validation = await validateContract(contract);
  if (!validation.valid) {
    return { ok: false, validation };
  }

  const store = await getSubmissionsStore(prisma);
  const slug = String(contract.slug);
  const clash = Object.values(store.submissions).find(
    (s) => s.contract?.slug === slug && ['PENDING_REVIEW', 'APPROVED'].includes(s.status),
  );
  if (clash) {
    throw Object.assign(new Error(`المعرّف ${slug} محجوز لتقديم آخر`), { statusCode: 409 });
  }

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
    createdAt: now,
    updatedAt: now,
    submittedAt: null,
    decidedAt: null,
  };
  await saveSubmissionsStore(store, prisma);
  return { ok: true, submission: store.submissions[id], validation };
}

async function updateSubmission({ companyId, id, contract }, prisma) {
  const store = await getSubmissionsStore(prisma);
  const submission = store.submissions[String(id)];
  if (!submission || submission.companyId !== String(companyId)) {
    throw Object.assign(new Error('التقديم غير موجود'), { statusCode: 404 });
  }
  if (submission.status === 'APPROVED') {
    throw Object.assign(new Error('التقديم المعتمد لا يمكن تعديله'), { statusCode: 400 });
  }
  const validation = await validateContract(contract);
  if (!validation.valid) {
    submission.validation = validation;
    submission.updatedAt = new Date().toISOString();
    await saveSubmissionsStore(store, prisma);
    return { ok: false, validation };
  }
  submission.contract = contract;
  submission.validation = validation;
  if (submission.status === 'REJECTED') submission.status = 'DRAFT';
  submission.updatedAt = new Date().toISOString();
  await saveSubmissionsStore(store, prisma);
  return { ok: true, submission, validation };
}

async function submitForReview({ companyId, id }, prisma) {
  const store = await getSubmissionsStore(prisma);
  const submission = store.submissions[String(id)];
  if (!submission || submission.companyId !== String(companyId)) {
    throw Object.assign(new Error('التقديم غير موجود'), { statusCode: 404 });
  }
  if (submission.status !== 'DRAFT') {
    throw Object.assign(new Error('التقديم ليس في حالة مسودة'), { statusCode: 400 });
  }
  const validation = await validateContract(submission.contract);
  if (!validation.valid) {
    submission.validation = validation;
    await saveSubmissionsStore(store, prisma);
    return { ok: false, validation };
  }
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
  if (!submission) throw Object.assign(new Error('التقديم غير موجود'), { statusCode: 404 });
  if (submission.status !== 'PENDING_REVIEW') {
    throw Object.assign(new Error('التقديم ليس بانتظار المراجعة'), { statusCode: 400 });
  }

  if (!approve) {
    submission.status = 'REJECTED';
    submission.reviewNotes = String(notes || '').slice(0, 1000);
    submission.decidedAt = new Date().toISOString();
    await saveSubmissionsStore(store, prisma);
    return publicSubmission(submission);
  }

  const contract = submission.contract || {};
  const category =
    (pricing && pricing.category) || contract.marketplace?.category || null;
  const tier = (pricing && pricing.tier) || contract.marketplace?.tier || 'free';
  const priceMonthly =
    (pricing && Number(pricing.priceMonthly)) || contract.marketplace?.priceMonthly || 0;

  // Create the DB-only template (published state depends on tier/visibility).
  const templatePayload = {
    slug: contract.slug,
    role: contract.role,
    name: contract.name,
    version: contract.version || '1.0.0',
    modelPolicy: contract.modelPolicy || {},
    allowedTools: contract.allowedTools || [],
    allowedSkills: contract.allowedSkills || [],
    channels: contract.marketplace?.channels || ['dashboard'],
    guardrails: contract.guardrails || {},
    personaMeta: contract.personaMeta || {},
    soulInstructions: contract.files?.['SOUL.md'] || '',
    personaInstructions: contract.files?.['PERSONA.md'] || '',
    toolsInstructions: contract.files?.['TOOLS.md'] || '',
    agentInstructions: contract.files?.['AGENTS.md'] || '',
    humanApproval: contract.humanApproval || {},
    handoffs: contract.handoffs || [],
    mcpServers: contract.mcpServers || [],
    budget: contract.budget || {},
    config: contract.config || {},
    isActive: true,
  };
  const createRes = await aiServiceAdminClient.createAgentTemplate(templatePayload).catch((err) => {
    if (String(err?.message || '').includes('409')) return { already: true };
    throw err;
  });

  submission.status = 'APPROVED';
  submission.pricing = {
    category: category || 'executive',
    tier,
    priceMonthly: tier === 'pro' ? priceMonthly : 0,
  };
  submission.revenueSharePct =
    typeof revenueSharePct === 'number' ? revenueSharePct : DEFAULT_REVENUE_SHARE_PCT;
  submission.reviewNotes = String(notes || '').slice(0, 1000);
  submission.decidedAt = new Date().toISOString();
  submission.publishedTemplate = { created: !createRes?.already, slug: contract.slug };
  submission.updatedAt = submission.decidedAt;
  await saveSubmissionsStore(store, prisma);

  try {
    const catalogService = require('./agentMarketplaceCatalogService');
    catalogService.invalidateCache();
  } catch (_) {}

  return publicSubmission(submission);
}

async function rejectSubmissionCleanup({ id }, prisma) {
  // Optional post-rejection cleanup: delete the hidden template if it was created.
  const submission = await getSubmission(id, prisma);
  if (!submission?.publishedTemplate?.slug) return null;
  return aiServiceAdminClient.deleteAgentTemplate(submission.publishedTemplate.slug).catch(() => null);
}

// ─── Catalog merge + earnings ────────────────────────────────────────────────

async function listApprovedCatalogEntries(prisma) {
  const approved = await listSubmissions({ status: 'APPROVED' }, prisma);
  return approved.map((submission) => {
    const contract = submission.contract || {};
    const slug = contract.slug;
    const channels = submission.pricing?.tier === 'pro'
      ? contract.marketplace?.channels || ['dashboard']
      : contract.marketplace?.channels || ['dashboard'];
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
      channelLabels: channels,
      department: 'partner',
      requiredAppSlug: null,
      allowedCompanyIds: [],
      squadMembers: [],
      governance: 'human_in_loop',
      toolsCount: (contract.allowedTools || []).length,
      capabilities: ['وكيل من شريك معتمد — تُراجع قدراته عند التحديث'],
      boundaries: [
        'يعمل داخل أدوار وصلاحيات الدور المعتمد فقط.',
        'يلتزم ببيانات المتجر الفعلية دون اختلاق معلومات.',
      ],
      cv: {
        headline: contract.marketplace?.position || contract.name || slug,
        bio: contract.marketplace?.summary || '',
        communicationStyle: ['يرد بالعربية ضمن لهجة متجرك.'],
        availability: 'دوام كامل ٢٤/٧',
        workMode: 'يعرض المسودات لاعتمادك قبل التنفيذ',
        responsibilities: ['تنفيذ مهام الدور المعتمد'],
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
  const subscriptions = await catalogService.getSubscriptionsStore(prisma);
  const approved = await listSubmissions({ status: 'APPROVED', companyId }, prisma);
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
  const monthlyEarnings = active.reduce((sum, r) => sum + r.shareAmount, 0);
  const lifetimeEarnings = rows.reduce((sum, r) => sum + r.shareAmount, 0);

  return {
    revenueSharePct: pct,
    activeAgents: active.length,
    activeMerchants: new Set(active.map((r) => r.companyId)).size,
    monthlyEarnings,
    lifetimeEarnings,
    rows,
  };
}

module.exports = {
  DEFAULT_REVENUE_SHARE_PCT,
  PARTNER_STATUSES,
  SUBMISSION_STATUSES,
  getPartnerByCompany,
  listPartners,
  requestJoin,
  decideJoin,
  updatePartner,
  listSubmissions,
  getSubmission,
  createSubmission,
  updateSubmission,
  submitForReview,
  decideSubmission,
  rejectSubmissionCleanup,
  publicSubmission,
  listApprovedCatalogEntries,
  getPartnerEarnings,
  validateContract,
};
