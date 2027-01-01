/**
 * Copies an agent into another company: who it is and how it works, never what it knows.
 *
 * Only what `prepareCopy` names is taken, so a field added to agents later stays behind until someone
 * decides otherwise. Left behind on purpose: memory and conversations, the company's own skills and
 * learned rules, its channels, and its settings, which hold its AI key and may let the agent act
 * without approval.
 */
const { getSharedPrismaClient } = require('./sharedDatabase');
const tenantContext = require('./tenantContext');
const aiServiceAdminClient = require('./aiServiceAdminClient');
const agentMarketplaceCatalogService = require('./agentMarketplaceCatalogService');
const agentChangeLogService = require('./agentChangeLogService');
const { findCompanyDetails, linesOf, replaceLines } = require('../utils/companyDetails');

const INSTRUCTION_FILES = {
  'SOUL.md': 'soulInstructions',
  'AGENTS.md': 'agentInstructions',
  'TOOLS.md': 'toolsInstructions',
  'PERSONA.md': 'personaInstructions',
};
/** Owner of the skills every company shares. */
const SHARED_SKILLS_OWNER = 'global';

const refuse = (statusCode, code, message, details) => Object.assign(new Error(message), { statusCode, code, details });

/** The caller's context is one company's, and this reads two. */
const acrossCompanies = (read) => tenantContext.bypass(async () => await read());

/** Skills by id, without the ones a company wrote or its agents learned from its customers. */
async function pickSharedSkills(skillIds, prisma) {
  if (!skillIds.length) return [];
  const owned = await acrossCompanies(() => Promise.all([
    prisma.$queryRaw`SELECT id FROM ai.skills WHERE id = ANY(${skillIds}::text[]) AND company_id <> ${SHARED_SKILLS_OWNER}`,
    prisma.companySkill.findMany({ where: { id: { in: skillIds } }, select: { id: true } }),
  ]));
  const ownedIds = new Set(owned.flat().map((skill) => skill.id));
  return skillIds.filter((id) => !ownedIds.has(id));
}

function whyNot({ agent, catalogEntry, targetAgents, targetCompanyId, isSuperAdmin }) {
  if (agent.role === 'CEO') return 'مدير الوكلاء خاص بكل شركة ولا يُنسخ';
  const isShipping = (one) => one.role === 'SHIPPING' || (one.templateSlug || one.template_slug) === 'shipping-agent';
  if (isShipping(agent) && targetAgents.some(isShipping)) return 'الشركة عندها وكيل شحن بالفعل';
  const allowed = catalogEntry?.allowedCompanyIds || [];
  const isOffered = !catalogEntry || (catalogEntry.visible && (!allowed.length || allowed.includes(String(targetCompanyId))));
  return isSuperAdmin || isOffered ? null : 'هذا الوكيل غير متاح لهذه الشركة';
}

/** Everything the copy will be made of, and what its owner should know first. */
async function prepareCopy({ agentId, sourceCompanyId, targetCompanyId, isSuperAdmin = false }) {
  if (sourceCompanyId === targetCompanyId) throw refuse(400, 'SAME_COMPANY', 'اختر شركة أخرى');
  const prisma = getSharedPrismaClient();
  const source = await aiServiceAdminClient.getAgentFiles(agentId, sourceCompanyId).catch((error) => {
    if (error.statusCode === 404) return null;
    throw error;
  });
  const agent = source?.agent;
  if (!agent?.id) throw refuse(404, 'AGENT_NOT_FOUND', 'الوكيل غير موجود');

  const templateSlug = agent.templateSlug || null;
  const [listed, rules, catalogEntry, template, company, allowedSkills] = await Promise.all([
    aiServiceAdminClient.listAgents(targetCompanyId),
    aiServiceAdminClient.listAgentGuardrails(agentId),
    templateSlug ? agentMarketplaceCatalogService.resolveCompanyCatalogEntry(templateSlug) : null,
    templateSlug ? aiServiceAdminClient.getAgentTemplate(templateSlug).catch(() => null) : null,
    acrossCompanies(() => prisma.company.findUnique({
      where: { id: sourceCompanyId },
      select: { name: true, slug: true, customDomain: true, website: true },
    })),
    pickSharedSkills(agent.allowedSkills || [], prisma),
  ]);
  const targetAgents = (listed || []).filter((other) => other.status !== 'ARCHIVED');
  const persona = Object.fromEntries(Object.entries(INSTRUCTION_FILES).map(([file, key]) => [key, source.files?.[file] || '']));
  // Every company that hires this agent gets the template's own lines, examples and all.
  const fromTemplate = new Set(linesOf(Object.keys(template || {}).filter((key) => key.startsWith('instructions_')).map((key) => template[key])));
  const review = findCompanyDetails([agent.description, ...Object.values(persona)], company || {}).filter((line) => !fromTemplate.has(line));
  const isPaid = catalogEntry?.tier === 'pro' && Number(catalogEntry.priceMonthly) > 0;

  return {
    preview: {
      name: agent.name,
      monthlyPrice: isPaid ? Number(catalogEntry.priceMonthly) : 0,
      review,
      leftBehind: { skills: (agent.allowedSkills || []).length - allowedSkills.length, rules: (rules || []).length },
      blocked: whyNot({ agent, catalogEntry, targetAgents, targetCompanyId, isSuperAdmin }),
    },
    takenNames: targetAgents.map((other) => other.name),
    copy: {
      role: agent.role,
      templateSlug,
      description: agent.description || undefined,
      icon: agent.icon || undefined,
      persona,
      // Its own list only: the rest follows the template and the role in the other company too.
      allowedTools: agent.ownTools || agent.allowedTools || [],
      removedTools: agent.removedTools || [],
      allowedSkills,
      guardrails: agent.policies?.guardrails,
    },
  };
}

const previewCopy = async (request) => (await prepareCopy(request)).preview;

/**
 * An AI service that does not know `paused` yet would start the copy on its template's channels and
 * take them from the company's own agents. The channel named here is nobody's, so even then it answers
 * no one until it is stopped.
 */
async function spawnStopped(agent) {
  const created = await aiServiceAdminClient.spawnAgent({ ...agent, paused: true, allowedChannels: ['none'] });
  if (created?.id && created.status !== 'INACTIVE') {
    await aiServiceAdminClient.updateAgentStatus(created.id, 'INACTIVE', agent.companyId);
  }
  return created;
}

/** The user's new wording for the lines they were shown; the rest of the instructions is not theirs to change here. */
function readEdits(edits, review) {
  const shown = new Set(review);
  return new Map(
    (Array.isArray(edits) ? edits : [])
      .filter((edit) => shown.has(edit?.line) && typeof edit.text === 'string')
      .map((edit) => [edit.line, edit.text.trim()]),
  );
}

/**
 * Makes the copy, stopped and on no channel. `monthlyPrice` is what the user was shown: the
 * subscription is taken from the other company's wallet, so any other price is refused.
 */
async function copyAgent({ name, monthlyPrice, edits, userId, ...request }) {
  const { agentId, sourceCompanyId, targetCompanyId, isSuperAdmin = false } = request;
  const { preview, takenNames, copy } = await prepareCopy(request);
  if (preview.blocked) throw refuse(409, 'COPY_NOT_ALLOWED', preview.blocked);
  if (Number(monthlyPrice || 0) !== preview.monthlyPrice) {
    throw refuse(409, 'PRICE_CHANGED', 'تغير سعر الاشتراك، راجعه قبل النسخ', { monthlyPrice: preview.monthlyPrice });
  }
  const chosenName = String(name || '').trim() || preview.name;
  if (takenNames.includes(chosenName)) throw refuse(409, 'AGENT_NAME_TAKEN', `يوجد وكيل باسم «${chosenName}» في هذه الشركة`);

  const wording = readEdits(edits, preview.review);
  const persona = Object.fromEntries(Object.entries(copy.persona).map(([key, text]) => [key, replaceLines(text, wording)]));
  const rewritten = {
    ...copy,
    persona,
    soul: persona.soulInstructions || undefined,
    description: replaceLines(copy.description, wording) || undefined,
  };

  return tenantContext.run(targetCompanyId, async () => {
    const created = await agentMarketplaceCatalogService.executeGovernedAgentHire({
      companyId: targetCompanyId,
      userId,
      isSuperAdmin,
      templateSlug: copy.templateSlug,
      spawnFn: () => spawnStopped({ companyId: targetCompanyId, name: chosenName, ...rewritten }),
    });
    await agentChangeLogService.recordAgentEvent({
      prisma: getSharedPrismaClient(),
      companyId: targetCompanyId,
      agentId: created.id,
      userId,
      action: 'AGENT_CREATED',
      description: `تم إنشاء الوكيل «${chosenName}» نسخةً من وكيل في شركة أخرى`,
      source: 'agent-copy',
      metadata: { templateSlug: copy.templateSlug, copiedFromAgentId: agentId, copiedFromCompanyId: sourceCompanyId },
    });
    return { id: created.id, name: chosenName };
  });
}

module.exports = { previewCopy, copyAgent };
