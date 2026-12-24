/**
 * @module agentControlRoutes
 * @description Merchant-facing control-plane routes.
 * 9 routes proxy to Python, 12 routes Node-only.
 */

const express = require('express');
const verifyToken = require('../utils/verifyToken');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const aiServiceAdminClient = require('../services/aiServiceAdminClient');
const agentMarketplaceCatalogService = require('../services/agentMarketplaceCatalogService');
const { getCategoryForRole } = require('../services/agentCategoryService');
const agentChangeLogService = require('../services/agentChangeLogService');

const router = express.Router();
router.use(verifyToken.authenticateToken);

const FORBIDDEN_CONSUMER_ROLES = new Set(['CUSTOMER', 'COURIER', 'STUDENT', 'PATIENT', 'PARENT']);
router.use((req, res, next) => {
  const role = String(req.user?.role || '').toUpperCase();
  if (role && FORBIDDEN_CONSUMER_ROLES.has(role)) {
    return res.status(403).json({
      success: false,
      message: 'غير مصرح للعملاء أو الحسابات الخارجية بالوصول إلى لوحة تحكم وكلاء الذكاء الاصطناعي',
      code: 'FORBIDDEN_ROLE',
    });
  }
  next();
});
const getCompanyId = (req) => {
  if (req.user?.companyId) return req.user.companyId;
  if (req.companyId) return req.companyId;
  if (String(req.user?.role || '').toUpperCase() === 'SUPER_ADMIN') {
    return req.headers?.['x-company-id'] || req.headers?.['X-Company-Id'] || req.query?.companyId || null;
  }
  return null;
};
const parseJson = (value, fallback = {}) => {
  if (!value) return fallback;
  try { return JSON.parse(value); } catch (_) { return fallback; }
};

// ── 9 Proxy routes (Python is source of truth) ──────────────────────────

router.get('/agents', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const { status } = req.query;
    const withCategory = (list = []) =>
      (list || []).map((a) => ({ ...a, category: getCategoryForRole(a.role) }));
    if (status === 'ARCHIVED') {
      const archivedAgents = await aiServiceAdminClient.listAgents(companyId, 'ARCHIVED');
      return res.json({ success: true, agents: withCategory(archivedAgents), count: archivedAgents?.length || 0 });
    }
    const context = await aiServiceAdminClient.getManagerContext(companyId);
    const agents = withCategory(context?.agents);
    return res.json({ success: true, agents, count: agents.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/agents/:id', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const isArchive = req.query.archive === 'true';
    let result;
    if (!isArchive) {
      result = await aiServiceAdminClient.deleteAgentPermanently(req.params.id, companyId);
      console.log('[AGENT] Agent permanently deleted via ai-service:', req.params.id);
    } else {
      result = await aiServiceAdminClient.archiveAgent(req.params.id, companyId);
      if (result && result.id) {
        console.log('[AGENT] Agent archived via ai-service:', result.id);
      }
    }
    await agentMarketplaceCatalogService.cancelAgentSubscription({ companyId, agentId: req.params.id });
    await agentChangeLogService.recordAgentEvent({
      prisma: getSharedPrismaClient(),
      companyId,
      agentId: req.params.id,
      userId: req.user?.id,
      action: isArchive ? 'AGENT_ARCHIVED' : 'AGENT_DELETED',
      description: isArchive ? 'تمت أرشفة الوكيل' : 'تم حذف الوكيل نهائياً',
      severity: isArchive ? 'MEDIUM' : 'HIGH',
      source: 'agent-profile',
    });
    return res.json(result);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

router.get('/team-map', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiServiceAdminClient.getTeamMap(companyId);
    return res.json(result || { success: true, tree: [], agents: [], count: 0 });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/profiles', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const context = await aiServiceAdminClient.getManagerContext(companyId);
    return res.json({ success: true, profiles: context?.profiles || [], count: context?.profiles?.length || 0 });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/tools', async (req, res) => {
  try {
    const result = await aiServiceAdminClient.listTools();
    if (Array.isArray(result)) {
      return res.json({ success: true, tools: result, count: result.length, catalogSource: 'python_tool_registry' });
    }
    return res.json({ success: true, tools: [], count: 0, catalogSource: 'python_tool_registry' });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/tools/:name', async (req, res) => {
  try {
    if (String(req.user?.role || '').toUpperCase() !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'SUPER_ADMIN required to modify global tool metadata' });
    }
    const { name } = req.params;
    const { description } = req.body;
    if (!description || !description.trim()) {
      return res.status(422).json({ success: false, error: 'description is required' });
    }
    const result = await aiServiceAdminClient.updateToolMeta(name, { description: description.trim() });
    return res.json({ success: true, ...result });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/skills', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    let skills = [];
    if (companyId) {
      const context = await aiServiceAdminClient.getManagerContext(companyId);
      skills = (context && context.skills) || [];
    } else {
      skills = await aiServiceAdminClient.listSkills();
    }
    return res.json({ success: true, skills, count: skills.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/skills/company', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const prisma = getSharedPrismaClient();
    const allRows = await prisma.companySkill.findMany({
      where: { companyId },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });
    // Exclude internal cron schedule records stored in company_skills
    const rows = allRows.filter((r) => !String(r.name || '').startsWith('[CRON]'));

    let aiSkills = [];
    try {
      aiSkills = await prisma.$queryRaw`
        SELECT id, name, description, instructions, 
               "allowed_tools"::text AS tools, 
               channels::text AS channels, 
               priority, enabled, "created_at" AS "createdAt"
        FROM ai.skills 
        WHERE company_id = ${companyId}
        ORDER BY priority DESC, created_at ASC
      `;
    } catch (e) {
      console.warn('[agentControl] Could not query ai.skills:', e.message);
    }

    const existingIds = new Set(rows.map((r) => r.id));
    const combined = rows.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description || '',
      instructions: s.instructions,
      tools: parseJson(s.tools, []),
      channels: parseJson(s.channels, []),
      priority: s.priority,
      enabled: s.enabled,
      createdAt: s.createdAt,
    }));

    for (const s of aiSkills) {
      if (!existingIds.has(s.id)) {
        combined.push({
          id: s.id,
          name: s.name,
          description: s.description || '',
          instructions: s.instructions,
          tools: parseJson(s.tools, []),
          channels: parseJson(s.channels, []),
          priority: s.priority,
          enabled: s.enabled,
          createdAt: s.createdAt,
        });
      }
    }

    return res.json({
      success: true,
      skills: combined,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/skills', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const { name, description, instructions, tools, channels, priority, enabled } = req.body;
    if (!name || !instructions) {
      return res.status(400).json({ success: false, error: 'name and instructions are required' });
    }
    const prisma = getSharedPrismaClient();
    const skill = await prisma.companySkill.create({
      data: {
        companyId,
        name: name.trim(),
        description: description || '',
        instructions: instructions.trim(),
        tools: JSON.stringify(Array.isArray(tools) ? tools : []),
        channels: JSON.stringify(Array.isArray(channels) ? channels : []),
        priority: Number(priority) || 0,
        enabled: enabled !== false,
      },
    });
    return res.status(201).json({
      success: true,
      skill: {
        ...skill,
        tools: parseJson(skill.tools, []),
        channels: parseJson(skill.channels, []),
      },
    });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(400).json({ success: false, error: 'اسم المهارة مستخدم بالفعل' });
    }
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/skills/:id', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const prisma = getSharedPrismaClient();
    let deletedCount = 0;
    try {
      const deleted = await prisma.companySkill.deleteMany({
        where: { id: req.params.id, companyId },
      });
      deletedCount += deleted.count;
    } catch (_) {}

    try {
      const deletedAi = await prisma.$executeRaw`
        DELETE FROM ai.skills 
        WHERE id = ${req.params.id} AND company_id = ${companyId}
      `;
      deletedCount += Number(deletedAi || 0);
    } catch (_) {}

    if (deletedCount === 0) return res.status(404).json({ success: false, error: 'Skill not found' });
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/agents', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const templateSlug = req.body?.templateSlug || null;
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN';

    const result = await agentMarketplaceCatalogService.executeGovernedAgentHire({
      companyId,
      userId: req.user?.id || null,
      isSuperAdmin,
      templateSlug,
      spawnFn: () =>
        aiServiceAdminClient.spawnAgent({
          companyId, name: req.body?.name, role: req.body?.role,
          description: req.body?.description, icon: req.body?.icon,
          templateSlug, model: req.body?.model,
          parentId: req.body?.parentId, allowedTools: req.body?.allowedTools,
          allowedSkills: req.body?.allowedSkills, allowedChannels: req.body?.allowedChannels,
          persona: req.body?.persona, guardrails: req.body?.guardrails,
          budget: req.body?.budget, config: req.body?.config,
        }),
    });
    if (result && result.id) {
      console.log('[AGENT] Agent spawned via ai-service:', result.id);
      await agentChangeLogService.recordAgentEvent({
        prisma: getSharedPrismaClient(),
        companyId,
        agentId: result.id,
        userId: req.user?.id,
        action: 'AGENT_CREATED',
        description: `تم إنشاء الوكيل «${result.name || req.body?.name || ''}»`,
        source: 'agent-profile',
        metadata: { templateSlug: templateSlug || null },
      });
    }
    return res.status(201).json(result);
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      ...(error.code ? { code: error.code } : {}),
      ...(error.details ? error.details : {}),
      error: error.message,
    });
  }
});

router.patch('/agents/:id/status', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    // Enforce tenant ownership before mutating agent status
    const ownedAgents = await aiServiceAdminClient.listAgents(companyId);
    const ownsAgent = Array.isArray(ownedAgents) && ownedAgents.some((a) => a && a.id === req.params.id);
    if (!ownsAgent && String(req.user?.role || '').toUpperCase() !== 'SUPER_ADMIN') {
      return res.status(404).json({ success: false, error: 'Agent not found for this company' });
    }
    const nextStatus = req.body?.status === 'PAUSED' || req.body?.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const pyResult = await aiServiceAdminClient.updateAgentStatus(req.params.id, nextStatus, companyId);
    if (!pyResult) return res.status(502).json({ success: false, error: 'AI service unreachable' });
    await agentChangeLogService.recordAgentEvent({
      prisma: getSharedPrismaClient(),
      companyId,
      agentId: req.params.id,
      userId: req.user?.id,
      action: 'AGENT_STATUS_CHANGED',
      description: nextStatus === 'ACTIVE' ? 'تم تشغيل الوكيل' : 'تم إيقاف الوكيل',
      source: 'agent-profile',
      metadata: { status: nextStatus },
    });
    try {
      const socketService = require('../services/socketService');
      socketService.emitToCompany(companyId, 'agent:global_ai_status_changed', {
        companyId,
        agentId: req.params.id,
        status: pyResult.status,
        timestamp: new Date().toISOString()
      });
    } catch (sockErr) {
      console.warn('⚠️ [AGENT-CONTROL] Failed to emit global AI agent status change socket:', sockErr.message);
    }
    return res.json({
      success: true,
      agent: {
        id: pyResult.id, name: pyResult.name, role: pyResult.role,
        status: pyResult.status === 'INACTIVE' ? 'PAUSED' : pyResult.status,
        model: pyResult.model, templateSlug: pyResult.template_slug,
        persona: pyResult.persona || {},
      },
    });
  } catch (error) {
    return res.status(502).json({ success: false, error: 'AI service unreachable: ' + (error.message || 'connection failed') });
  }
});

// ── Merchant-scoped Agent Guardrails proxy routes (fixes 403 for merchants) ──
async function assertAgentBelongsToCompany(req, companyId, agentId) {
  if (String(req.user?.role || '').toUpperCase() === 'SUPER_ADMIN') return true;
  const owned = await aiServiceAdminClient.listAgents(companyId);
  return Array.isArray(owned) && owned.some((a) => a && a.id === agentId);
}

router.get('/agents/:id/guardrails', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    if (!(await assertAgentBelongsToCompany(req, companyId, req.params.id))) {
      return res.status(404).json({ success: false, error: 'Agent not found for this company' });
    }
    const rules = await aiServiceAdminClient.listAgentGuardrails(req.params.id);
    return res.json(rules || []);
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

router.post('/agents/:id/guardrails/conflict-check', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    if (!(await assertAgentBelongsToCompany(req, companyId, req.params.id))) {
      return res.status(404).json({ success: false, error: 'Agent not found for this company' });
    }
    const result = await aiServiceAdminClient.checkAgentGuardrailConflict(req.params.id, {
      ...(req.body || {}),
      companyId,
    });
    return res.json(result);
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

router.post('/agents/:id/guardrails', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    if (!(await assertAgentBelongsToCompany(req, companyId, req.params.id))) {
      return res.status(404).json({ success: false, error: 'Agent not found for this company' });
    }
    const result = await aiServiceAdminClient.createAgentGuardrail(req.params.id, {
      ...(req.body || {}),
      companyId,
    });
    return res.status(201).json(result);
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

router.put('/agents/:id/guardrails/:ruleId', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    if (!(await assertAgentBelongsToCompany(req, companyId, req.params.id))) {
      return res.status(404).json({ success: false, error: 'Agent not found for this company' });
    }
    const result = await aiServiceAdminClient.updateAgentGuardrail(req.params.id, req.params.ruleId, req.body || {});
    return res.json(result);
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

router.delete('/agents/:id/guardrails/:ruleId', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    if (!(await assertAgentBelongsToCompany(req, companyId, req.params.id))) {
      return res.status(404).json({ success: false, error: 'Agent not found for this company' });
    }
    const result = await aiServiceAdminClient.deleteAgentGuardrail(req.params.id, req.params.ruleId);
    return res.json(result);
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

router.put('/agents/:id/persona', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiServiceAdminClient.updateAgent(req.params.id, companyId, {
      persona: { soulInstructions: req.body?.soulInstructions || '' },
    });
    await agentChangeLogService.recordAgentEvent({
      prisma: getSharedPrismaClient(),
      companyId,
      agentId: req.params.id,
      userId: req.user?.id,
      action: 'AGENT_PERSONA_UPDATED',
      description: 'تم تحديث تعليمات شخصية الوكيل',
      source: 'agent-profile',
    });
    return res.json(result || { success: true });
  } catch (error) {
    return res.status(502).json({ success: false, error: 'AI service unreachable: ' + (error.message || 'connection failed') });
  }
});

// ── 12 Node-only routes (no Python equivalent yet) ─────────────────────

router.get('/available-models', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const prisma = getSharedPrismaClient();
    const models = await prisma.aiModelConfig.findMany({
      where: { isEnabled: true, aiKey: { isActive: true, OR: [{ companyId }, { keyType: 'CENTRAL' }] } },
      include: { aiKey: { select: { id: true, name: true, provider: true, keyType: true, companyId: true, priority: true } } },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });
    return res.json({
      success: true,
      models: models.map(m => ({
        id: m.id, modelName: m.modelName, provider: m.aiKey.provider,
        keyId: m.aiKey.id, keyName: m.aiKey.name, keyType: m.aiKey.keyType,
        priority: m.priority, scope: m.aiKey.companyId === companyId ? 'company' : 'central',
      })),
      count: models.length,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/agents/:id/files', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiServiceAdminClient.getAgentFiles(req.params.id, companyId);
    return res.json(result || { success: true, agent: {}, files: {}, tools: [], skills: [] });
  } catch (error) {
    return res.status(502).json({ success: false, error: 'AI service unreachable: ' + (error.message || 'connection failed') });
  }
});

router.put('/agents/:id/files', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const files = req.body?.files || {};
    const payload = {
      name: req.body?.name, role: req.body?.role, model: req.body?.model,
      description: req.body?.description, icon: req.body?.icon, config: req.body?.config,
      allowedTools: req.body?.allowedTools, allowedSkills: req.body?.allowedSkills,
      allowedChannels: req.body?.allowedChannels,
      soulInstructions: files['SOUL.md'] ?? req.body?.soulInstructions,
      agentInstructions: files['AGENTS.md'] ?? req.body?.agentInstructions,
      toolsInstructions: files['TOOLS.md'] ?? req.body?.toolsInstructions,
      personaInstructions: files['PERSONA.md'] ?? req.body?.personaInstructions,
      persona: req.body?.persona,
      style: req.body?.style, policies: req.body?.policies,
      guardrails: req.body?.guardrails, budget: req.body?.budget,
      model_policy: req.body?.modelPolicy || req.body?.model_policy,
      custom_instructions: req.body?.customInstructions,
    };
    // Snapshot before the write so the change log carries a real before→after
    // diff; a failed snapshot must never block the save itself.
    const before = await aiServiceAdminClient.getAgentFiles(req.params.id, companyId).catch(() => null);
    const result = await aiServiceAdminClient.updateAgent(req.params.id, companyId, payload);
    // 2026: ai-service manages agents; no dual-write to public.company_agents
    if (result && result.id) {
      console.log('[AGENT] Agent updated via ai-service:', result.id);
    }
    await agentChangeLogService.recordAgentConfigChange({
      prisma: getSharedPrismaClient(),
      companyId,
      agentId: req.params.id,
      userId: req.user?.id,
      before,
      body: req.body,
      source: 'agent-control',
    });
    return res.json(result || { success: true, agent: {}, files: {}, tools: [], skills: [] });
  } catch (error) {
    return res.status(502).json({ success: false, error: 'AI service unreachable: ' + (error.message || 'connection failed') });
  }
});

// GET /agents/:id/changelog — append-only change history for one agent
router.get('/agents/:id/changelog', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const entries = await agentChangeLogService.listAgentChangelog({
      prisma: getSharedPrismaClient(),
      companyId,
      agentId: req.params.id,
      take: req.query.take,
    });
    return res.json({ success: true, entries, count: entries.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/agents/:id/run-task', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiServiceAdminClient.chatWithAgent({
      companyId, agentId: req.params.id,
      customerId: req.user?.id || req.user?.userId || undefined,
      message: req.body?.task || req.body?.title || '',
      threadId: req.body?.traceId || `run-task-${Date.now()}`,
    });
    return res.json(result || { success: true });
  } catch (error) {
    return res.status(502).json({ success: false, error: 'AI service unreachable: ' + (error.message || 'connection failed') });
  }
});

router.post('/agents/orchestrate', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiServiceAdminClient.chatWithAgent({
      companyId, agentId: 'manager-ceo',
      customerId: req.user?.id || req.user?.userId || undefined,
      message: req.body?.goal || 'أنجز المهمة الموكلة',
      threadId: `orchestrate-${Date.now()}`,
    });
    return res.json(result || { success: true, result: {} });
  } catch (error) {
    return res.status(502).json({ success: false, error: 'AI service unreachable: ' + (error.message || 'connection failed') });
  }
});

// ── Scheduler (in-memory) ──────────────────────────────────────────────

const aiCronSchedulerService = require('../services/aiCronSchedulerService');

router.get('/scheduler/jobs', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const jobs = await aiCronSchedulerService.listJobs(companyId);
    return res.json({ success: true, jobs });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/scheduler/jobs', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const job = await aiCronSchedulerService.createJob(companyId, {
      description: req.body?.description,
      naturalInput: req.body?.naturalInput,
      taskType: req.body?.taskType,
      payload: req.body?.payload || {},
    });
    return res.status(201).json({ success: true, job });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

router.delete('/scheduler/jobs/:id', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiCronSchedulerService.deleteJob(companyId, req.params.id);
    return res.json(result);
  } catch (error) {
    return res.status(404).json({ success: false, error: error.message });
  }
});

router.post('/scheduler/jobs/:id/run', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiCronSchedulerService.executeJob(companyId, req.params.id);
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ── What agents do on a timetable, from every scheduler ─────────────────

const agentSchedulesService = require('../services/agentSchedulesService');

/** Answers with what `work` returns, for the signed-in company. */
const forCompany = (work) => async (req, res) => {
  const companyId = getCompanyId(req);
  if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
  try {
    const [status, body] = await work(companyId, req);
    return res.status(status).json(body);
  } catch (error) {
    console.error(`[AgentSchedules] ${req.method} ${req.path} failed:`, error.message);
    return res.status(500).json({ success: false, message: 'تعذر تنفيذ الطلب، أعد المحاولة' });
  }
};
const SCHEDULE_SOURCES = ['agent', 'job'];

router.get('/schedules', forCompany(async (companyId) => [200, { success: true, schedules: await agentSchedulesService.listSchedules(companyId) }]));

router.get('/schedules/results', forCompany(async (companyId) => [200, { success: true, results: await agentSchedulesService.listResults(companyId) }]));

router.patch('/schedules/:source/:id', forCompany(async (companyId, { params, body }) => {
  if (!SCHEDULE_SOURCES.includes(params.source) || typeof body?.enabled !== 'boolean') return [400, { success: false, error: 'INVALID_REQUEST' }];
  const done = await agentSchedulesService.setEnabled(companyId, params.source, params.id, body.enabled);
  return done ? [200, { success: true }] : [404, { success: false, message: 'المهمة غير موجودة' }];
}));

router.post('/schedules/:source/:id/run', forCompany(async (companyId, { params }) => {
  if (!SCHEDULE_SOURCES.includes(params.source)) return [400, { success: false, error: 'INVALID_REQUEST' }];
  const started = await agentSchedulesService.runNow(companyId, params.source, params.id);
  return started ? [202, { success: true }] : [409, { success: false, message: 'المهمة متوقفة أو غير موجودة' }];
}));

// ── Settings & Audit ────────────────────────────────────────────────────

router.get('/settings', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const data = await aiServiceAdminClient.getGuardrails(companyId);
    const ms = data?.modelSettings || {};
    const ws = data?.writeToolScopes || {};
    const p = ms.agenticPolicies || {};
    return res.json({ success: true, settings: {
      maxDiscountPercent: ws.maxDiscountPercent ?? p.maxDiscountPercent ?? 20,
      maxPriceIncreasePercent: p.maxPriceIncreasePercent ?? ws.maxPriceChangePercent ?? 15,
      maxPriceDecreasePercent: p.maxPriceDecreasePercent ?? ws.maxPriceChangePercent ?? 25,
      dailyBudgetUSD: ms.dailyCostLimit ?? p.dailyBudgetUSD ?? 5,
      requireApprovalForWrite: data?.humanApprovalRequiredForWrite ?? true,
      emergencyStopActive: Boolean(p.emergencyStopActive),
      blockedProducts: Array.isArray(ws.blockedProducts) ? ws.blockedProducts : [],
      blockedActions: Array.isArray(ws.blockedActions) ? ws.blockedActions : [],
      maxRepliesPerCustomer: data?.maxRepliesPerCustomer ?? 5,
    } });
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message });
  }
});

router.put('/settings', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const inc = req.body || {};
    const numOr = (val, fallback) => {
      if (val === undefined || val === null || val === '') return fallback;
      const n = Number(val);
      return Number.isFinite(n) ? n : fallback;
    };
    const dailyBudgetUSD = numOr(inc.dailyBudgetUSD, 5);
    const maxPriceIncreasePercent = numOr(inc.maxPriceIncreasePercent, 15);
    const maxPriceDecreasePercent = numOr(inc.maxPriceDecreasePercent, 25);
    const maxDiscountPercent = numOr(inc.maxDiscountPercent, 20);
    const maxRepliesPerCustomer = numOr(inc.maxRepliesPerCustomer, 5);
    const result = await aiServiceAdminClient.updateGuardrails(companyId, {
      modelSettings: {
        dailyCostLimit: dailyBudgetUSD,
        agenticPolicies: {
          maxPriceIncreasePercent,
          maxPriceDecreasePercent,
          dailyBudgetUSD,
          emergencyStopActive: Boolean(inc.emergencyStopActive),
        },
      },
      writeToolScopes: {
        maxDiscountPercent,
        maxPriceChangePercent: Math.max(maxPriceIncreasePercent, maxPriceDecreasePercent),
        blockedProducts: Array.isArray(inc.blockedProducts) ? inc.blockedProducts : [],
        blockedActions: Array.isArray(inc.blockedActions) ? inc.blockedActions : [],
      },
      humanApprovalRequiredForWrite: inc.requireApprovalForWrite !== false,
      maxRepliesPerCustomer,
    });
    return res.json({ success: true, settings: req.body });
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message });
  }
});

router.get('/audit-trail', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const prisma = getSharedPrismaClient();
    const limit = Math.min(Number(req.query.limit) || 50, 100);

    let logs = [];
    try {
      logs = await prisma.activityLog.findMany({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
    } catch (_) {
      try {
        logs = await prisma.$queryRaw`
          SELECT id, "companyId", action, category, description, severity, "isSuccess", "createdAt", metadata
          FROM activity_logs
          WHERE "companyId" = ${companyId}
          ORDER BY "createdAt" DESC
          LIMIT ${limit}
        `;
      } catch (err) {
        console.warn('[agentControl] Could not query activity_logs:', err.message);
      }
    }

    const formatted = (logs || []).map((l) => ({
      id: l.id,
      action: l.action,
      category: l.category || 'AI_AGENT',
      description: l.description,
      severity: l.severity || 'INFO',
      isSuccess: l.isSuccess !== false,
      createdAt: l.createdAt,
      metadata: typeof l.metadata === 'string' ? parseJson(l.metadata, {}) : (l.metadata || {}),
    }));

    return res.json({
      success: true,
      logs: formatted,
      count: formatted.length,
      summary: {
        total: formatted.length,
        aiAgentEvents: formatted.filter((l) => l.category === 'AI_AGENT').length,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ── Agent Data Conflicts Routes (كاشف تعارض بيانات الوكيل وقرار التاجر) ──

router.get('/conflicts', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const prisma = getSharedPrismaClient();
    const status = req.query.status || 'OPEN';

    let conflicts = [];
    try {
      if (prisma.agentDataConflict) {
        const whereClause = { companyId };
        if (status !== 'ALL') whereClause.status = status;
        conflicts = await prisma.agentDataConflict.findMany({
          where: whereClause,
          orderBy: { createdAt: 'desc' },
        });
      } else if (status !== 'ALL') {
        conflicts = await prisma.$queryRaw`
          SELECT * FROM public.agent_data_conflicts
          WHERE "companyId" = ${companyId} AND status = ${String(status)}
          ORDER BY "createdAt" DESC
        `;
      } else {
        conflicts = await prisma.$queryRaw`
          SELECT * FROM public.agent_data_conflicts
          WHERE "companyId" = ${companyId}
          ORDER BY "createdAt" DESC
        `;
      }
    } catch (dbErr) {
      console.warn('[agentControl] Could not query agent_data_conflicts:', dbErr.message);
    }

    return res.json({
      success: true,
      conflicts,
      count: conflicts.length,
      openCount: conflicts.filter(c => c.status === 'OPEN').length,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/conflicts/:id/resolve', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const { id } = req.params;
    const { decision, notes, correctedValue } = req.body;
    const prisma = getSharedPrismaClient();

    let conflict = null;
    try {
      const rows = await prisma.$queryRaw`
        SELECT * FROM public.agent_data_conflicts
        WHERE id = ${id} AND "companyId" = ${companyId}
        LIMIT 1
      `;
      conflict = rows && rows[0];
    } catch (_) {}

    if (!conflict) {
      return res.status(404).json({ success: false, error: 'Conflict not found' });
    }

    const newStatus = decision === 'CORRECT_WRITTEN' ? 'RESOLVED_CORRECTED' : (decision === 'IGNORE' ? 'RESOLVED_IGNORED' : 'RESOLVED_DATA_CONFIRMED');
    const targetVal = correctedValue || conflict.liveValue;

    if (decision === 'CORRECT_WRITTEN' && conflict.surface === 'skill' && conflict.sourceRowId) {
      try {
        await prisma.$executeRaw`
          UPDATE public.company_skills
          SET instructions = regexp_replace(instructions, ${conflict.writtenValue}, ${targetVal}, 'g'),
              "updatedAt" = NOW()
          WHERE "companyId" = ${companyId} AND (id = ${conflict.sourceRowId} OR name = ${conflict.sourceRowId})
        `;
      } catch (err) {
        console.warn('[agentControl] Update skill instructions on conflict resolution failed:', err.message);
      }
    }

    await prisma.$executeRaw`
      UPDATE public.agent_data_conflicts
      SET status = ${newStatus},
          "resolvedBy" = ${req.user?.name || req.user?.email || 'merchant'},
          "resolvedAt" = NOW(),
          "resolutionNotes" = ${notes || decision},
          "updatedAt" = NOW()
      WHERE id = ${id} AND "companyId" = ${companyId}
    `;

    return res.json({
      success: true,
      conflictId: id,
      status: newStatus,
      decision,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
