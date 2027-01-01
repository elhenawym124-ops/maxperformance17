/**
 * @module agentControlRoutes
 * @description Merchant-facing control-plane routes.
 * 9 routes proxy to Python, 12 routes Node-only.
 */

const express = require('express');
const verifyToken = require('../utils/verifyToken');
const { agentManagersOnly } = require('../middleware/agentManagersOnly');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const aiServiceAdminClient = require('../services/aiServiceAdminClient');
const aiSdkClient = require('../services/aiSdkClient');
const agentMarketplaceCatalogService = require('../services/agentMarketplaceCatalogService');
const { getCategoryForRole } = require('../services/agentCategoryService');
const agentChangeLogService = require('../services/agentChangeLogService');
const teamRoomSessionService = require('../services/teamRoomSessionService');
const teamRoomScheduleService = require('../services/teamRoomScheduleService');
const teamRoomEventBus = require('../services/teamRoomEventBus');
const teamRoomOrchestratorService = require('../services/teamRoomOrchestratorService');

const TEAM_CLIENT_RUN_ID_REGEX = /^run_[a-zA-Z0-9_-]{8,40}$/;
const TEAM_IMAGE_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,\s*[A-Za-z0-9+/=][A-Za-z0-9+/=\s]*$/;
const TEAM_MAX_SINGLE_IMAGE_CHARS = 2 * 1024 * 1024;
const TEAM_MAX_TOTAL_ATTACHMENTS_CHARS = 4 * 1024 * 1024;
const TEAM_MAX_CONCURRENT_RUNS_PER_COMPANY = 3;
// Synchronous in-process slot reservation so parallel burst requests cannot bypass max-3 cap (M6)
const inFlightTeamRoomSlots = new Map(); // companyId -> count

function sanitizeTeamTelemetryForEmit(tel) {
  if (!tel || typeof tel !== 'object') return tel;
  if (!tel.runOptions || typeof tel.runOptions !== 'object' || !('documentContext' in tel.runOptions)) {
    return tel;
  }
  const { documentContext: _stripped, ...safeRunOptions } = tel.runOptions;
  return { ...tel, runOptions: safeRunOptions };
}

function validateAndSanitizeTeamAttachments(rawAttachments) {
  if (!Array.isArray(rawAttachments)) return { ok: true, attachments: [] };
  if (rawAttachments.length > 4) {
    return { ok: false, status: 400, error: 'الحد الأقصى للمرفقات هو 4 ملفات أو صور فقط' };
  }
  let totalChars = 0;
  const sanitized = [];
  for (const att of rawAttachments) {
    if (!att || typeof att !== 'object') continue;
    const kind = String(att.type || '').trim().toLowerCase();
    const dataUrl = typeof att.data_url === 'string' ? att.data_url.trim() : '';

    if (kind === 'image' || dataUrl.startsWith('data:')) {
      // Strip raw att.url / att.base64_data to prevent SSRF pass-through
      if (!dataUrl) continue;
      if (!TEAM_IMAGE_DATA_URL_REGEX.test(dataUrl)) {
        return {
          ok: false,
          status: 400,
          error: 'صيغة الصورة غير مدعومة — يُسمح فقط بصور PNG أو JPEG أو WebP أو GIF بصيغة base64.',
        };
      }
      if (dataUrl.length > TEAM_MAX_SINGLE_IMAGE_CHARS) {
        return {
          ok: false,
          status: 413,
          error: 'حجم الصورة يتجاوز الحد الأقصى المسموح (2 ميجابايت للصورة الواحدة).',
        };
      }
      totalChars += dataUrl.length;
      if (totalChars > TEAM_MAX_TOTAL_ATTACHMENTS_CHARS) {
        return {
          ok: false,
          status: 413,
          error: 'الحجم الإجمالي للمرفقات يتجاوز الحد الأقصى المسموح (4 ميجابايت).',
        };
      }
      const cleanImg = { type: 'image', data_url: dataUrl };
      if (typeof att.mime_type === 'string' && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(att.mime_type.trim())) {
        cleanImg.mime_type = att.mime_type.trim().toLowerCase();
      }
      if (typeof att.name === 'string' && att.name.trim()) {
        cleanImg.name = att.name.trim().slice(0, 120);
      }
      sanitized.push(cleanImg);
      continue;
    }

    if (kind === 'document' && typeof att.text === 'string' && att.text.trim()) {
      const trimmedText = att.text.trim().slice(0, 14_000);
      totalChars += trimmedText.length;
      if (totalChars > TEAM_MAX_TOTAL_ATTACHMENTS_CHARS) {
        return {
          ok: false,
          status: 413,
          error: 'الحجم الإجمالي للمرفقات يتجاوز الحد الأقصى المسموح (4 ميجابايت).',
        };
      }
      sanitized.push({
        type: 'document',
        name: String(att.name || 'ملف مرفق').slice(0, 120),
        text: trimmedText,
      });
    }
  }
  return { ok: true, attachments: sanitized };
}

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
  const isSuperAdmin = String(req.user?.role || '').toUpperCase() === 'SUPER_ADMIN';
  // The company chosen on screen wins over the super admin's own.
  if (isSuperAdmin && req.query?.companyId) return String(req.query.companyId);
  if (req.user?.companyId) return req.user.companyId;
  if (req.companyId) return req.companyId;
  if (isSuperAdmin) return req.headers?.['x-company-id'] || null;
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

router.delete('/agents/:id', agentManagersOnly, async (req, res) => {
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
    if (typeof description !== 'string') {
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

router.post('/skills', agentManagersOnly, async (req, res) => {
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

router.delete('/skills/:id', agentManagersOnly, async (req, res) => {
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

router.post('/agents', agentManagersOnly, async (req, res) => {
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

router.patch('/agents/:id/status', agentManagersOnly, async (req, res) => {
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

router.post('/agents/:id/guardrails', agentManagersOnly, async (req, res) => {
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

router.put('/agents/:id/guardrails/:ruleId', agentManagersOnly, async (req, res) => {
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

router.delete('/agents/:id/guardrails/:ruleId', agentManagersOnly, async (req, res) => {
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

router.put('/agents/:id/persona', agentManagersOnly, async (req, res) => {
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

router.put('/agents/:id/files', agentManagersOnly, async (req, res) => {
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
      merchantRules: files['MERCHANT_RULES.md'] ?? req.body?.merchantRules,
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
      // The list an app sends can be an old copy: log what the agent holds after the save.
      body: req.body?.allowedTools && Array.isArray(result?.held_tools)
        ? { ...req.body, allowedTools: result.held_tools }
        : req.body,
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

router.post('/agents/orchestrate', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiServiceAdminClient.chatWithAgent({
      companyId, agentId: 'executive-assistant-agent',
      customerId: req.user?.id || req.user?.userId || undefined,
      message: req.body?.goal || 'أنجز المهمة الموكلة',
      threadId: `orchestrate-${Date.now()}`,
    });
    return res.json(result || { success: true, result: {} });
  } catch (error) {
    return res.status(502).json({ success: false, error: 'AI service unreachable: ' + (error.message || 'connection failed') });
  }
});

// ── Team Room Persistent Sessions & Runs ─────────────────────────────────

router.get('/team-rooms', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const rooms = await teamRoomSessionService.listRooms(companyId, { limit: req.query?.limit });
    return res.json({ success: true, rooms, count: rooms.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر تحميل غرف الفريق' });
  }
});

// ── Team Room Telemetry & Cost Observability (Super Admin + Company Managers) ──
router.get('/team-rooms/telemetry', agentManagersOnly, async (req, res) => {
  try {
    const isSuperAdmin = String(req.user?.role || '').toUpperCase() === 'SUPER_ADMIN';
    const wantAll = String(req.query?.scope || '').toLowerCase() === 'all' && isSuperAdmin;
    const companyId = wantAll ? null : getCompanyId(req);
    if (!wantAll && !companyId) {
      return res.status(400).json({ success: false, error: 'companyId is required' });
    }
    const summary = await teamRoomSessionService.getTelemetrySummary({
      companyId,
      days: req.query?.days,
      limit: req.query?.limit,
    });
    return res.json({ success: true, telemetry: summary });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر تحميل إحصائيات غرفة الفريق' });
  }
});

// ── Scheduled Recurring Team Room Runs ──────────────────────────────────
router.get('/team-rooms/schedules', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const schedules = await teamRoomScheduleService.listSchedules(companyId);
    return res.json({ success: true, schedules, count: schedules.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر تحميل الجولات المجدولة' });
  }
});

router.post('/team-rooms/schedules', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const goal = String(req.body?.goal || '').trim();
    if (!goal) return res.status(400).json({ success: false, error: 'اكتب هدف الجولة المجدولة' });
    if (goal.length > 8_000) return res.status(413).json({ success: false, error: 'هدف الجولة أطول من الحد المسموح (8,000 حرف)' });
    const schedule = await teamRoomScheduleService.createSchedule({
      companyId,
      userId: req.user?.id || req.user?.userId || null,
      title: req.body?.title,
      goal,
      cadence: req.body?.cadence,
      timeOfDay: req.body?.timeOfDay,
      dayOfWeek: req.body?.dayOfWeek,
      dayOfMonth: req.body?.dayOfMonth,
      agentIds: req.body?.agentIds,
      effort: req.body?.effort,
      peerReview: Boolean(req.body?.peerReview),
      pauseForApprovals: Boolean(req.body?.pauseForApprovals),
      enabled: req.body?.enabled !== false,
    });
    return res.status(201).json({ success: true, schedule });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message || 'تعذر حفظ الجولة المجدولة' });
  }
});

router.patch('/team-rooms/schedules/:scheduleId', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const schedule = await teamRoomScheduleService.updateSchedule(companyId, req.params.scheduleId, req.body || {});
    if (!schedule) return res.status(404).json({ success: false, error: 'الجولة المجدولة غير موجودة' });
    return res.json({ success: true, schedule });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message || 'تعذر تحديث الجولة المجدولة' });
  }
});

router.delete('/team-rooms/schedules/:scheduleId', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await teamRoomScheduleService.deleteSchedule(companyId, req.params.scheduleId);
    if (!result.deleted) return res.status(404).json({ success: false, error: 'الجولة المجدولة غير موجودة' });
    return res.json({ success: true, deleted: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر حذف الجولة المجدولة' });
  }
});

router.post('/team-rooms/schedules/:scheduleId/run-now', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await teamRoomScheduleService.executeScheduleNow(companyId, req.params.scheduleId, {
      userId: req.user?.id || req.user?.userId || null,
      awaitCompletion: false,
    });
    if (!result) return res.status(404).json({ success: false, error: 'الجولة المجدولة غير موجودة' });
    return res.status(202).json({ success: true, ...result });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر تشغيل الجولة المجدولة الآن' });
  }
});

router.get('/team-rooms/:roomId', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const room = await teamRoomSessionService.getRoom(companyId, req.params.roomId);
    if (!room) return res.status(404).json({ success: false, error: 'غرفة الفريق غير موجودة' });
    return res.json({ success: true, room });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر تحميل غرفة الفريق' });
  }
});

router.patch('/team-rooms/:roomId', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ success: false, error: 'العنوان مطلوب' });
    const room = await teamRoomSessionService.renameRoom(companyId, req.params.roomId, title);
    if (!room) return res.status(404).json({ success: false, error: 'غرفة الفريق غير موجودة' });
    return res.json({ success: true, room });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر تعديل عنوان الغرفة' });
  }
});

router.delete('/team-rooms/:roomId', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await teamRoomSessionService.deleteRoom(companyId, req.params.roomId);
    if (!result.deleted) return res.status(404).json({ success: false, error: 'غرفة الفريق غير موجودة' });
    return res.json({ success: true, deleted: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر حذف غرفة الفريق' });
  }
});

router.post('/team-rooms/runs/:runId/stop', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await teamRoomOrchestratorService.stopTeamRun(companyId, req.params.runId, {
      store: teamRoomSessionService,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر إيقاف التشغيل' });
  }
});

router.delete('/team-rooms/runs/:runId', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await teamRoomSessionService.cancelPlannedRun(companyId, req.params.runId);
    if (result?.stopped) {
      await teamRoomEventBus.updateRunMetaStatus?.(req.params.runId, 'stopped').catch(() => null);
    }
    return res.json({ success: true, ...result });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر إلغاء الخطة' });
  }
});

router.patch('/team-rooms/runs/:runId/drafts/:draftId', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const status = String(req.body?.status || '').trim().toLowerCase();
    if (!['approved', 'rejected', 'failed', 'pending'].includes(status)) {
      return res.status(400).json({ success: false, error: 'حالة الاعتماد غير صالحة' });
    }

    // R2-C1: Fail-closed authoritative verification for EVERY status change ('approved' | 'rejected' | 'failed' | 'pending').
    const lookupDraft =
      typeof aiSdkClient.getDraft === 'function'
        ? () => aiSdkClient.getDraft({ companyId, draftId: req.params.draftId })
        : typeof aiServiceAdminClient.getDraft === 'function'
          ? () => aiServiceAdminClient.getDraft(companyId, req.params.draftId)
          : null;

    if (!lookupDraft) {
      return res.status(503).json({
        success: false,
        error: 'APPROVAL_VERIFICATION_UNAVAILABLE',
        message: 'تعذر التحقق من حالة المسودة لدى خدمة الذكاء الاصطناعي حاليًا.',
      });
    }

    let remoteDraft;
    try {
      remoteDraft = await lookupDraft();
    } catch (_) {
      return res.status(503).json({
        success: false,
        error: 'APPROVAL_VERIFICATION_UNAVAILABLE',
        message: 'تعذر التحقق من حالة المسودة لدى خدمة الذكاء الاصطناعي حاليًا.',
      });
    }

    if (!remoteDraft) {
      return res.status(404).json({
        success: false,
        error: 'DRAFT_NOT_FOUND',
        message: 'المسودة غير موجودة.',
      });
    }

    const authoritativeStatus = String(remoteDraft.status || '').trim().toLowerCase();
    const APPROVED_REMOTE = new Set(['approved', 'executing', 'completed', 'executed']);
    const REJECTED_REMOTE = new Set(['rejected', 'cancelled', 'expired']);
    const FAILED_REMOTE = new Set(['failed', 'error']);
    const PENDING_REMOTE = new Set(['pending', 'awaiting_approval']);
    const REMOTE_BUCKETS = {
      approved: APPROVED_REMOTE,
      rejected: REJECTED_REMOTE,
      failed: FAILED_REMOTE,
      pending: PENDING_REMOTE,
    };

    const allowedRemote = REMOTE_BUCKETS[status];
    if (!allowedRemote || !allowedRemote.has(authoritativeStatus)) {
      return res.status(409).json({
        success: false,
        error: status === 'approved' ? 'DRAFT_NOT_APPROVED' : 'DRAFT_STATUS_MISMATCH',
        authoritativeStatus: authoritativeStatus || null,
        message:
          status === 'approved'
            ? 'لا يمكن تعليم المسودة كمعتمدة قبل اعتمادها فعليًا من بوابة الموافقات.'
            : 'لا يمكن تغيير حالة المسودة بما يخالف حالتها المعتمدة لدى خدمة الذكاء الاصطناعي.',
      });
    }

    const run = await teamRoomSessionService.updateDraftDecision(companyId, req.params.runId, req.params.draftId, {
      status,
      note: req.body?.note ? String(req.body.note).slice(0, 500) : null,
      decidedBy: req.user?.id || req.user?.userId || null,
    });
    if (!run) return res.status(404).json({ success: false, error: 'الجولة غير موجودة' });
    return res.json({ success: true, run });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'تعذر تحديث حالة الاعتماد' });
  }
});

// ── Live Reconnect / Resume Stream for an Active or Completed Team Room Run ──
router.get('/team-rooms/runs/:runId/stream', agentManagersOnly, async (req, res) => {
  const companyId = getCompanyId(req);
  if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
  const runId = String(req.params.runId || '').trim();
  if (!runId) return res.status(400).json({ success: false, error: 'runId is required' });

  // Compound "${epoch}:${seq}" cursor (or legacy numeric seq) — NEVER cast to Number()!
  const lastEventId = String(req.query?.lastEventId || req.headers['last-event-id'] || '').trim();

  let sseOpened = false;
  const openSse = () => {
    if (sseOpened) return;
    sseOpened = true;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
  };

  let closed = false;
  res.on('close', () => {
    closed = true;
  });

  const emit = (type, data = {}) => {
    if (closed || res.writableEnded) return;
    openSse();
    try {
      const idLine = data.eventId ? `id: ${data.eventId}\n` : '';
      res.write(`${idLine}event: ${type}\ndata: ${JSON.stringify({ ...data, type })}\n\n`);
    } catch (_) {}
  };

  const emitDbSnapshot = (run) => {
    if (!run) return;
    emit('room_created', { roomId: run.roomId, runId: run.id, bundleId: run.id, traceId: run.traceId || null, title: run.goal?.slice(0, 72) || 'غرفة الفريق' });
    if (Array.isArray(run.plan) && run.plan.length > 0) {
      emit('plan_updated', { bundleId: run.id, runId: run.id, roomId: run.roomId, plan: run.plan, rationale: run.rationale || '' });
    }
    for (const c of run.contributions || []) {
      emit('agent_step_result', { bundleId: run.id, runId: run.id, roomId: run.roomId, ...c, drafts: [] });
    }
    if (run.blackboard && Object.keys(run.blackboard).length > 0) {
      emit('blackboard_updated', { bundleId: run.id, runId: run.id, roomId: run.roomId, blackboard: run.blackboard });
    }
    for (const wd of run.waveDecisions || []) {
      emit('wave_decision', { bundleId: run.id, runId: run.id, roomId: run.roomId, ...wd });
    }
    if (run.telemetry && Object.keys(run.telemetry).length > 0) {
      emit('budget_updated', { bundleId: run.id, runId: run.id, roomId: run.roomId, telemetry: sanitizeTeamTelemetryForEmit(run.telemetry) });
    }
    if (run.synthesis) {
      emit('synthesis_result', {
        bundleId: run.id,
        runId: run.id,
        roomId: run.roomId,
        summary: run.synthesis,
        conflicts: run.conflicts || [],
        nextSteps: run.nextSteps || [],
      });
    }
    if (Array.isArray(run.drafts) && run.drafts.length > 0) {
      emit('approval_bundle_created', { bundleId: run.id, runId: run.id, roomId: run.roomId, drafts: run.drafts });
    }
  };

  try {
    // 1. Attach to live run stream (works both on this worker and cross-worker via Redis Streams/PubSub)
    const subFn =
      typeof teamRoomOrchestratorService.subscribeToTeamRunDistributed === 'function'
        ? teamRoomOrchestratorService.subscribeToTeamRunDistributed
        : teamRoomOrchestratorService.subscribeToTeamRun;
    if (typeof subFn === 'function') {
      let bufferingReplay = true;
      const bufferedReplayFrames = [];
      const subEmit = (type, data = {}) => {
        if (bufferingReplay) {
          bufferedReplayFrames.push([type, data]);
          return;
        }
        emit(type, data);
      };
      const sub = await Promise.resolve(subFn(companyId, runId, subEmit, { lastEventId }));
      if (sub) {
        if (closed || res.writableEnded) {
          sub.unsubscribe();
          return;
        }
        openSse();
        // M4: If evicted stream frames caused a replayGap, replay persisted DB snapshot + resync_required first
        if (sub.replayGap) {
          emit('resync_required', { bundleId: runId, runId, reason: 'replay_gap' });
          const snapshotRun = await teamRoomSessionService.getRun?.(companyId, runId).catch(() => null);
          if (snapshotRun) emitDbSnapshot(snapshotRun);
        }
        bufferingReplay = false;
        for (const [fType, fData] of bufferedReplayFrames) {
          emit(fType, fData);
        }
        bufferedReplayFrames.length = 0;

        const heartbeat = setInterval(() => {
          if (closed || res.writableEnded) return;
          try { res.write(': keepalive\n\n'); } catch (_) {}
        }, 20_000);
        res.on('close', () => {
          clearInterval(heartbeat);
          sub.unsubscribe();
        });
        try {
          await sub.donePromise;
        } finally {
          clearInterval(heartbeat);
          sub.unsubscribe();
          if (!res.writableEnded) res.end();
        }
        return;
      }
    }

    // 2. Otherwise replay the persisted DB run snapshot cleanly
    const run = await teamRoomSessionService.getRun(companyId, runId);
    if (!run) return res.status(404).json({ success: false, error: 'الجولة غير موجودة' });
    openSse();
    emitDbSnapshot(run);
    if (run.status === 'awaiting_plan') {
      emit('plan_ready', { bundleId: run.id, runId: run.id, roomId: run.roomId, rationale: run.rationale || '', plan: run.plan || [], tasks: (run.plan || []).filter((s) => Boolean(s.agentId)) });
    } else if (run.status === 'awaiting_approval') {
      emit('checkpoint_paused', {
        bundleId: run.id,
        runId: run.id,
        roomId: run.roomId,
        traceId: run.traceId || null,
        plan: run.plan || [],
        drafts: run.drafts || [],
        blackboard: run.blackboard || {},
        telemetry: sanitizeTeamTelemetryForEmit(run.telemetry || {}),
        waveDecisions: run.waveDecisions || [],
      });
    } else if (run.status === 'running' || run.status === 'planning') {
      // R2-H7: Safe orphan detection — ONLY mark failed when Redis state is trustworthy (healthy or single-process),
      // no distributed lock / active meta exists, AND updatedAt is stale (>60s).
      const redisConfigured =
        typeof teamRoomEventBus.isRedisConfigured === 'function'
          ? teamRoomEventBus.isRedisConfigured()
          : false;
      const redisHealthy =
        typeof teamRoomEventBus.isRedisReady === 'function'
          ? teamRoomEventBus.isRedisReady()
          : !redisConfigured;
      const canTrustClusterAbsence = !redisConfigured || redisHealthy;
      const hasActiveLock =
        typeof teamRoomEventBus.hasRunLock === 'function'
          ? await teamRoomEventBus.hasRunLock(run.id).catch(() => true)
          : false;
      const busMeta =
        typeof teamRoomEventBus.getRunMeta === 'function'
          ? await teamRoomEventBus.getRunMeta(run.id).catch(() => null)
          : null;
      const hasActiveMeta = Boolean(
        busMeta && (busMeta.status === 'running' || busMeta.status === 'planning'),
      );
      const rawTs = run.updatedAt || run.createdAt || null;
      const parsedTs = rawTs ? Date.parse(rawTs) : 0;
      const isStale = Number.isFinite(parsedTs) ? Date.now() - parsedTs > 60_000 : true;

      if (canTrustClusterAbsence && !hasActiveLock && !hasActiveMeta && isStale) {
        const orphanMsg = 'انقطع تنفيذ الجولة بشكل غير متوقع على الخادم — يمكنك إعادة المحاولة.';
        await teamRoomSessionService.updateRun?.(companyId, run.id, { status: 'failed', error: orphanMsg }).catch(() => null);
        emit('team_error', { bundleId: run.id, runId: run.id, roomId: run.roomId, error: orphanMsg });
      } else {
        emit('resync_required', {
          bundleId: run.id,
          runId: run.id,
          roomId: run.roomId,
          status: run.status,
          reason: !canTrustClusterAbsence ? 'redis_reconnecting' : 'run_in_progress',
        });
      }
    } else if (run.status === 'failed') {
      emit('team_error', { bundleId: run.id, runId: run.id, roomId: run.roomId, error: run.error || 'تعذر إكمال الجولة' });
    } else {
      emit('team_finished', {
        bundleId: run.id,
        runId: run.id,
        roomId: run.roomId,
        traceId: run.traceId || null,
        plan: run.plan || [],
        summaries: run.contributions || [],
        synthesis: run.synthesis || '',
        conflicts: run.conflicts || [],
        nextSteps: run.nextSteps || [],
        drafts: run.drafts || [],
        blackboard: run.blackboard || {},
        telemetry: sanitizeTeamTelemetryForEmit(run.telemetry || {}),
        waveDecisions: run.waveDecisions || [],
        stopped: run.status === 'stopped',
      });
    }
    if (!res.writableEnded) res.end();
  } catch (error) {
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: error.message || 'تعذر استئناف بث الجولة' });
    }
    emit('team_error', { runId, error: error.message || 'تعذر استئناف بث الجولة' });
    if (!res.writableEnded) res.end();
  }
});

// ── Streaming Multi-Agent Team Room Orchestrator (DAG Waves + Live SSE) ──
router.post('/agents/orchestrate/stream', agentManagersOnly, async (req, res) => {
  const companyId = getCompanyId(req);
  if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

  const goal = String(req.body?.goal || '').trim();
  const retryRunId = req.body?.retryRunId ? String(req.body.retryRunId).trim() : null;
  const retryAgentId = req.body?.retryAgentId ? String(req.body.retryAgentId).trim() : null;
  const resumeRunId = req.body?.resumeRunId ? String(req.body.resumeRunId).trim() : null;
  const resumeCheckpointRunId = req.body?.resumeCheckpointRunId ? String(req.body.resumeCheckpointRunId).trim() : null;
  const clientRunId = req.body?.clientRunId ? String(req.body.clientRunId).trim() : null;
  const isRetry = Boolean(retryRunId && retryAgentId);

  // Reject malformed retryRunId without retryAgentId (H7)
  if (retryRunId && !retryAgentId) {
    return res.status(400).json({ success: false, error: 'يجب تحديد الوكيل المطلوب إعادة تشغيله (retryAgentId)' });
  }

  if (!goal && !isRetry && !resumeCheckpointRunId) {
    return res.status(400).json({ success: false, error: 'اكتب الهدف المطلوب من الفريق' });
  }
  if (goal.length > 12_000) {
    return res.status(413).json({ success: false, error: 'نص الهدف أطول من الحد المسموح (12,000 حرف)' });
  }

  const approvedPlan = Array.isArray(req.body?.approvedPlan) ? req.body.approvedPlan : null;
  if (approvedPlan && approvedPlan.length > 20) {
    return res.status(400).json({ success: false, error: 'الحد الأقصى لمهام الخطة المعتمدة هو 20 مهمة' });
  }

  const rawAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
  const attCheck = validateAndSanitizeTeamAttachments(rawAttachments);
  if (!attCheck.ok) {
    return res.status(attCheck.status || 400).json({ success: false, error: attCheck.error });
  }

  if (clientRunId && !TEAM_CLIENT_RUN_ID_REGEX.test(clientRunId)) {
    return res.status(400).json({ success: false, error: 'صيغة معرّف الجولة (clientRunId) غير صالحة' });
  }

  // M6: Synchronously reserve an in-process slot BEFORE any await so burst requests cannot bypass max-3 cap
  const cidKey = String(companyId);
  const localActiveCount =
    typeof teamRoomOrchestratorService.countActiveRunsForCompany === 'function'
      ? teamRoomOrchestratorService.countActiveRunsForCompany(companyId)
      : 0;
  const currentInFlight = inFlightTeamRoomSlots.get(cidKey) || 0;
  if (Math.max(localActiveCount, currentInFlight) >= TEAM_MAX_CONCURRENT_RUNS_PER_COMPANY) {
    return res.status(429).json({
      success: false,
      error: 'CONCURRENT_RUN_LIMIT',
      message: 'الحد الأقصى هو 3 جولات فريق نشطة في نفس الوقت — انتظر انتهاء جولة أو أوقفها أولًا.',
    });
  }
  const reservedSlotNumber = currentInFlight + 1;
  inFlightTeamRoomSlots.set(cidKey, reservedSlotNumber);
  let slotReleased = false;
  const releaseSlot = () => {
    if (slotReleased) return;
    slotReleased = true;
    const cur = inFlightTeamRoomSlots.get(cidKey) || 0;
    if (cur <= 1) inFlightTeamRoomSlots.delete(cidKey);
    else inFlightTeamRoomSlots.set(cidKey, cur - 1);
  };

  let heartbeat = null;
  try {
    // R2-H9: Validate optional clientRunId globally across all tenants to prevent historical PK collision
    if (clientRunId && !resumeRunId && !resumeCheckpointRunId && !isRetry) {
      const existsGlobally =
        typeof teamRoomSessionService.runIdExists === 'function'
          ? await teamRoomSessionService.runIdExists(clientRunId).catch(() => false)
          : false;
      const existingDb = !existsGlobally
        ? await teamRoomSessionService.getRun?.(companyId, clientRunId).catch(() => null)
        : null;
      const existingBus = await teamRoomEventBus.getRunMeta?.(clientRunId).catch(() => null);
      if (existsGlobally || existingDb || existingBus || teamRoomOrchestratorService._activeRuns?.has?.(clientRunId)) {
        return res.status(409).json({
          success: false,
          error: 'RUN_ID_CONFLICT',
          message: 'معرّف الجولة مستخدم بالفعل — أعد المحاولة.',
        });
      }
    }

    // Cross-worker DB active count check (H11 / M6)
    const dbActiveCount =
      typeof teamRoomSessionService.countActiveRuns === 'function'
        ? await teamRoomSessionService.countActiveRuns(companyId).catch(() => 0)
        : 0;
    const estimatedTotal = Math.max(
      localActiveCount + 1,
      reservedSlotNumber,
      dbActiveCount + Math.max(1, reservedSlotNumber - localActiveCount),
    );
    if (estimatedTotal > TEAM_MAX_CONCURRENT_RUNS_PER_COMPANY) {
      return res.status(429).json({
        success: false,
        error: 'CONCURRENT_RUN_LIMIT',
        message: 'الحد الأقصى هو 3 جولات فريق نشطة في نفس الوقت — انتظر انتهاء جولة أو أوقفها أولًا.',
      });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    // Do NOT abort the backend run when the browser tab closes/reloads — let it finish & persist
    // so the client can reconnect seamlessly via GET /team-rooms/runs/:runId/stream.
    // Explicit user cancellation goes through POST /team-rooms/runs/:runId/stop.
    let clientClosed = false;
    res.on('close', () => {
      clientClosed = true;
    });

    const emit = (type, data = {}) => {
      if (clientClosed || res.writableEnded) return;
      try {
        const idLine = data.eventId ? `id: ${data.eventId}\n` : '';
        res.write(`${idLine}event: ${type}\ndata: ${JSON.stringify({ ...data, type })}\n\n`);
      } catch (_) {}
    };

    heartbeat = setInterval(() => {
      if (clientClosed || res.writableEnded) return;
      try {
        res.write(': keepalive\n\n');
      } catch (_) {}
    }, 20_000);

    try {
      await teamRoomOrchestratorService.runTeamOrchestration({
        companyId,
        userId: req.user?.id || req.user?.userId || null,
        goal,
        agentIds: Array.isArray(req.body?.agentIds) ? req.body.agentIds.map(String).filter(Boolean) : [],
        roomId: req.body?.roomId ? String(req.body.roomId).trim() : null,
        mode: req.body?.mode === 'plan' ? 'plan' : 'execute',
        peerReview: req.body?.peerReview !== undefined ? Boolean(req.body.peerReview) : undefined,
        effort: req.body?.effort ? String(req.body.effort).trim() : null,
        budgetTokens: req.body?.budgetTokens ? Number(req.body.budgetTokens) : null,
        pauseForApprovals: req.body?.pauseForApprovals !== undefined ? Boolean(req.body.pauseForApprovals) : undefined,
        approvedPlan,
        clientRunId,
        resumeRunId,
        resumeCheckpointRunId,
        retryRunId,
        retryAgentId,
        attachments: attCheck.attachments,
        emit,
      });
    } catch (error) {
      emit('team_error', { error: error.message || 'تعذر تشغيل غرفة الفريق' });
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    releaseSlot();
    if (res.headersSent && !res.writableEnded) res.end();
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

router.post('/scheduler/jobs', agentManagersOnly, async (req, res) => {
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

router.delete('/scheduler/jobs/:id', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiCronSchedulerService.deleteJob(companyId, req.params.id);
    return res.json(result);
  } catch (error) {
    return res.status(404).json({ success: false, error: error.message });
  }
});

router.post('/scheduler/jobs/:id/run', agentManagersOnly, async (req, res) => {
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
    if (error.statusCode === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error(`[AgentSchedules] ${req.method} ${req.path} failed:`, error.message);
    return res.status(500).json({ success: false, message: 'تعذر تنفيذ الطلب، أعد المحاولة' });
  }
};
const SCHEDULE_SOURCES = ['agent', 'job', 'event'];

router.get('/schedules', forCompany(async (companyId) => [200, { success: true, schedules: await agentSchedulesService.listSchedules(companyId) }]));

router.get('/schedules/results', forCompany(async (companyId) => [200, { success: true, results: await agentSchedulesService.listResults(companyId) }]));

router.patch('/schedules/:source/:id', agentManagersOnly, forCompany(async (companyId, { params, body }) => {
  if (!SCHEDULE_SOURCES.includes(params.source)) return [400, { success: false, error: 'INVALID_REQUEST' }];
  const done = typeof body?.enabled === 'boolean'
    ? await agentSchedulesService.setEnabled(companyId, params.source, params.id, body.enabled)
    : await agentSchedulesService.updateSchedule(companyId, params.source, params.id, body);
  return done ? [200, { success: true }] : [404, { success: false, message: 'المهمة غير موجودة' }];
}));

router.delete('/schedules/:source/:id', agentManagersOnly, forCompany(async (companyId, { params }) => {
  if (!SCHEDULE_SOURCES.includes(params.source)) return [400, { success: false, error: 'INVALID_REQUEST' }];
  const deleted = await agentSchedulesService.deleteSchedule(companyId, params.source, params.id);
  return deleted ? [200, { success: true }] : [404, { success: false, message: 'المهمة غير موجودة' }];
}));

router.post('/schedules/:source/:id/run', agentManagersOnly, forCompany(async (companyId, { params }) => {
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

router.put('/settings', agentManagersOnly, async (req, res) => {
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

router.post('/conflicts/:id/resolve', agentManagersOnly, async (req, res) => {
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

// ── v2.9.0: Owner/Admin guard for sensitive governance controls ──────────────
const OWNER_ADMIN_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN']);
function requireOwnerOrAdmin(req, res, next) {
  const role = String(req.user?.role || '').toUpperCase();
  if (OWNER_ADMIN_ROLES.has(role)) return next();
  return res.status(403).json({
    success: false,
    code: 'OWNER_OR_ADMIN_REQUIRED',
    error: 'هذا الإجراء متاح لمالك الشركة أو المدير العام فقط',
  });
}

function requireServiceOrOwnerAdmin(req, res, next) {
  const role = String(req.user?.role || '').toUpperCase();
  if (req.user?.service || OWNER_ADMIN_ROLES.has(role)) return next();
  return res.status(403).json({
    success: false,
    code: 'OWNER_OR_ADMIN_REQUIRED',
    error: 'هذا الإجراء متاح لمالك الشركة أو المدير العام أو خدمة الوكلاء فقط',
  });
}

// ── v2.9.0: Multi-company Realtime SSE Stream (Desktop + Web) ────────────────
router.get('/events/stream', async (req, res) => {
  try {
    const primaryCompanyId = getCompanyId(req);
    const userId = req.user?.id;
    const role = String(req.user?.role || '').toUpperCase();
    const requested = String(req.query?.companyIds || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const verifiedIds = new Set(primaryCompanyId ? [String(primaryCompanyId)] : []);
    if (requested.length && userId && role !== 'SUPER_ADMIN') {
      const prisma = getSharedPrismaClient();
      const memberships = await prisma.userCompany.findMany({
        where: { userId, companyId: { in: requested }, isActive: true },
        select: { companyId: true },
      });
      for (const m of memberships) verifiedIds.add(String(m.companyId));
    } else if (role === 'SUPER_ADMIN') {
      for (const id of requested) verifiedIds.add(id);
    }

    if (!verifiedIds.size) {
      return res.status(400).json({ success: false, error: 'companyId is required' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    const writeFrame = (eventName, payload) => {
      try {
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
      } catch (_) {}
    };

    writeFrame('connected', { companies: [...verifiedIds], timestamp: new Date().toISOString() });

    const agentRealtimeBus = require('../services/agentRealtimeBus');
    const unsubscribe = agentRealtimeBus.subscribeCompanies([...verifiedIds], (evt) => {
      if (!agentDesktopBridgeService.isForListener(evt, userId)) return;
      writeFrame(evt.type || 'agent:event', evt);
    });
    const heartbeat = setInterval(() => {
      try { res.write(': keepalive\n\n'); } catch (_) {}
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  } catch (error) {
    if (!res.headersSent) return res.status(500).json({ success: false, error: error.message });
  }
});

// ── v2.9.0: Create schedule or Event-Driven Trigger ──────────────────────────
router.post('/schedules', requireServiceOrOwnerAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const schedule = await agentSchedulesService.createSchedule(companyId, req.body || {});
    return res.status(201).json({ success: true, schedule });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

// ── v2.9.0: Conditional Auto-Approve Trust Policies (OWNER/COMPANY_ADMIN) ────
const agentTrustPolicyService = require('../services/agentTrustPolicyService');

router.get('/trust-policies', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const [policies, autoApprovedToday] = await Promise.all([
      agentTrustPolicyService.listPolicies(companyId),
      agentTrustPolicyService.listAutoApprovedToday(companyId),
    ]);
    return res.json({
      success: true,
      policies,
      autoApprovedToday,
      profiles: agentTrustPolicyService.listToolPolicyProfiles(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/trust-policies/profile', async (req, res) => {
  const tool = String(req.query?.tool || '').trim();
  return res.json({
    success: true,
    profile: agentTrustPolicyService.getToolPolicyProfile(tool),
  });
});

router.post('/events/dispatch', requireServiceOrOwnerAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const eventType = String(req.body?.eventType || '').trim();
    const result = await agentSchedulesService.dispatchEventTrigger(companyId, eventType, req.body?.payload || {});
    return res.json({ success: true, ...result });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/trust-policies', requireOwnerOrAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const policy = await agentTrustPolicyService.createPolicy(companyId, {
      ...(req.body || {}),
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, policy });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

router.patch('/trust-policies/:id', requireOwnerOrAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const ok = await agentTrustPolicyService.togglePolicy(companyId, req.params.id, req.body?.enabled !== false);
    if (!ok) return res.status(404).json({ success: false, error: 'هذا الاعتماد التلقائي لم يعد موجودًا' });
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/trust-policies/:id', requireOwnerOrAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const ok = await agentTrustPolicyService.deletePolicy(companyId, req.params.id);
    return res.json({ success: ok });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ── The rules the agents follow (ai-service owns them) ───────────────────────
router.get('/learned-rules', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    return res.json({ success: true, rules: await aiServiceAdminClient.listLearnedRules(companyId) });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

router.patch('/learned-rules/:id', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ success: false, error: 'enabled is required' });
    await aiServiceAdminClient.setLearnedRuleEnabled(companyId, req.params.id, req.body.enabled);
    return res.json({ success: true });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

// ── v4.5.0: Curated Memory & Context CRUD (ai-service owns ai.agentic_memory_fact) ──
router.get('/memory', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const data = await aiServiceAdminClient.listMemoryFacts(companyId, {
      q: typeof req.query?.q === 'string' ? req.query.q.slice(0, 120) : '',
      scope: typeof req.query?.scope === 'string' ? req.query.scope : '',
      limit: Number(req.query?.limit) || 80,
    });
    return res.json({ success: true, facts: data?.facts || [], capacity: data?.capacity || null });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

router.post('/memory', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const content = String(req.body?.content || '').trim();
    if (!content) return res.status(400).json({ success: false, error: 'المحتوى مطلوب' });
    const data = await aiServiceAdminClient.createMemoryFact(companyId, {
      content,
      scope: req.body?.scope || 'AGENT_NOTE',
      agentId: req.body?.agentId || null,
      customerId: req.body?.customerId || null,
      importance: Number(req.body?.importance) || 3,
    });
    return res.json({ success: true, fact: data?.fact || null });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

router.patch('/memory/:id', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const content = String(req.body?.content || '').trim();
    if (!content) return res.status(400).json({ success: false, error: 'المحتوى مطلوب' });
    const data = await aiServiceAdminClient.updateMemoryFact(companyId, req.params.id, {
      content,
      oldText: typeof req.body?.oldText === 'string' ? req.body.oldText : null,
    });
    return res.json({ success: true, fact: data?.fact || null });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

router.delete('/memory/:id', agentManagersOnly, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    await aiServiceAdminClient.deleteMemoryFact(companyId, req.params.id);
    return res.json({ success: true, id: req.params.id });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message });
  }
});

// ── v2.9.0: Skills Hub SKILL.md Importer & Security Gate (OWNER/COMPANY_ADMIN)
const skillHubImportService = require('../services/skillHubImportService');

router.post('/skills/import-preview', requireOwnerOrAdmin, async (req, res) => {
  try {
    const report = await skillHubImportService.previewImport({
      markdown: req.body?.markdown,
      url: req.body?.url,
    });
    return res.json({ success: true, report });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

router.post('/skills/import', requireOwnerOrAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await skillHubImportService.commitImport(companyId, {
      markdown: req.body?.markdown,
      url: req.body?.url,
      nameOverride: req.body?.name,
    });
    return res.status(201).json({ success: true, ...result });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      error: error.message,
      ...(error.findings ? { findings: error.findings } : {}),
    });
  }
});

// ── v2.9.0+: Company Connectors Hub (Google Sheets/Drive/Cal/Email/Remote MCP)
const agentConnectionsService = require('../services/agentConnectionsService');
const marketplaceHubOpsService = require('../services/marketplaceHubOpsService');
const { EMAIL_RE, sendCompanyEmail } = require('../services/companyEmailService');

router.get('/connections', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const [connections, salesChannels] = await Promise.all([
      agentConnectionsService.listConnections(companyId),
      marketplaceHubOpsService.listChannelAccountSummaries(companyId).catch(() => []),
    ]);
    const gmailAvailable = require('../services/companyEmailService').canLinkGmail(companyId);
    return res.json({ success: true, connections, salesChannels, gmailAvailable });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/connections', requireOwnerOrAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const connection = await agentConnectionsService.upsertConnection(companyId, {
      ...(req.body || {}),
      createdBy: req.user?.id,
    });
    return res.status(201).json({ success: true, connection });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

router.post('/connections/gmail/start', requireOwnerOrAdmin, (req, res) => {
  const companyId = getCompanyId(req);
  if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
  return require('../controller/gmailConnectController').start(req, res, companyId);
});

router.delete('/connections/:id', requireOwnerOrAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const ok = await agentConnectionsService.deleteConnection(companyId, req.params.id);
    return res.json({ success: ok });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ── The assistant over all of a person's companies, on their own WhatsApp ────
const assistantLink = require('../services/assistantWhatsAppLinkService');
const forOwner = (work) => async (req, res) => {
  const companyId = getCompanyId(req);
  if (!companyId || String(req.user?.role || '').toUpperCase() !== 'OWNER') {
    return res.status(403).json({ success: false, code: 'OWNER_REQUIRED', error: 'الربط متاح لمالك الشركة من حسابه.' });
  }
  try {
    return res.json({ success: true, ...(await work({ userId: req.user.id, companyId })) });
  } catch (error) {
    if (!error.statusCode) console.error('[ASSISTANT-LINK]', error.message);
    return res.status(error.statusCode || 500).json({ success: false, error: error.statusCode ? error.message : 'تعذر الربط، جرّب تاني.' });
  }
};
router.get('/whatsapp-link', forOwner(assistantLink.status));
router.post('/whatsapp-link', forOwner(assistantLink.start));
router.delete('/whatsapp-link', forOwner(async (who) => { await assistantLink.unlink(who); return {}; }));

const assistantTelegramLink = require('../services/assistantTelegramLinkService');
const telegramBotService = require('../services/TelegramBotService');
router.get('/telegram-link', forOwner((who) => assistantTelegramLink.status({ ...who, botService: telegramBotService })));
router.post('/telegram-link', forOwner(assistantTelegramLink.start));
router.post('/telegram-link/setup-bot', async (req, res) => {
  const companyId = getCompanyId(req);
  if (!companyId || String(req.user?.role || '').toUpperCase() !== 'OWNER') {
    return res.status(403).json({
      success: false,
      code: 'OWNER_REQUIRED',
      error: 'الربط الآمن لتليجرام متاح لمالك الشركة فقط.',
    });
  }
  try {
    const result = await assistantTelegramLink.setupBotAndLink({
      userId: req.user.id,
      companyId,
      botToken: req.body?.botToken,
      label: req.body?.label,
      botService: telegramBotService,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    if (!error.statusCode) console.error('[ASSISTANT-TELEGRAM-SETUP]', error.message);
    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code || 'TELEGRAM_SETUP_FAILED',
      error: error.statusCode ? error.message : 'تعذر التحقق من توكن البوت أو ربط تليجرام.',
    });
  }
});
router.get('/telegram-link/internal-status', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const isAi = String(req.user?.role || '').toUpperCase() === 'AI_SERVICE';
    const askingUserId = isAi
      ? String(req.headers['x-asking-user-id'] || req.query?.userId || '').trim()
      : String(req.user?.id || '').trim();
    const isOwnerRole = String(req.user?.role || '').toUpperCase() === 'OWNER';
    let isOwner = isOwnerRole;
    if (isAi && askingUserId) {
      isOwner = Boolean(await assistantTelegramLink.verifyActiveOwner({ userId: askingUserId, companyId }));
    }
    const statusData = await assistantTelegramLink.status({
      userId: askingUserId || null,
      companyId,
      botService: telegramBotService,
    });
    return res.json({ success: true, isOwner, ...statusData });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'تعذر فحص حالة تليجرام.' });
  }
});
router.delete('/telegram-link', forOwner(async (who) => { await assistantTelegramLink.unlink(who); return {}; }));

// ── v3.1.0: Isolated Inbound Email + Remote MCP Health Ping ──────────────────
const agentInboundEmailService = require('../services/agentInboundEmailService');

router.get('/inbound-emails', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const includeSafeBody = String(req.query?.includeBody || '') === '1';
    const [emails, forwardingAddress] = await Promise.all([
      agentInboundEmailService.listEmails(companyId, Number(req.query?.limit) || 30, { includeSafeBody }),
      Promise.resolve(agentInboundEmailService.getForwardingAddress(companyId)),
    ]);
    return res.json({ success: true, forwardingAddress, emails });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/inbound-emails/ingest', requireOwnerOrAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await agentInboundEmailService.ingestEmail(companyId, req.body || {});
    return res.status(201).json({ success: true, ...result });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

// ── v3.2.0: Company-scoped runtime execution proxy for Google Sheets/Drive/Cal & Remote MCP ──
const { assertSafeOutboundUrl } = require('../utils/safeOutboundUrl');

router.post('/connections/execute/sheets-read', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const rows = await agentConnectionsService.listConnectionsRaw(companyId, 'google_sheets');
    const conn = req.body?.connectionId ? rows.find((r) => r.id === req.body.connectionId) : rows[0];
    if (!conn) return res.status(404).json({ success: false, error: 'لا يوجد ربط Google Sheets مفعّل لهذه الشركة' });
    const sheetUrl = String(conn.config?.sheetUrl || conn.config?.spreadsheetId || '').trim();
    const idMatch = /\/spreadsheets\/d\/([A-Za-z0-9-_]+)/.exec(sheetUrl);
    const spreadsheetId = idMatch ? idMatch[1] : sheetUrl;
    const range = String(req.body?.range || 'A1:Z50').trim();
    const axios = require('axios');
    const csvUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=csv`;
    await assertSafeOutboundUrl(csvUrl);
    const resp = await axios.get(csvUrl, { timeout: 10_000, maxContentLength: 512 * 1024, responseType: 'text' });
    const lines = String(resp.data || '').split(/\r?\n/).filter(Boolean).slice(0, 60);
    return res.json({ success: true, connectionId: conn.id, label: conn.label, spreadsheetId, range, rowCount: lines.length, rows: lines });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message || 'تعذر قراءة Google Sheet' });
  }
});

const remoteMcpClientService = require('../services/remoteMcpClientService');

router.post('/connections/execute/mcp-call', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const method = String(req.body?.method || 'tools/list').trim();
    const role = String(req.user?.role || '').toUpperCase();
    if (method !== 'tools/list' && !req.user?.service && !OWNER_ADMIN_ROLES.has(role)) {
      return res.status(403).json({ success: false, code: 'OWNER_OR_ADMIN_REQUIRED', error: 'تشغيل أدوات MCP الخارجية يتطلب اعتماد المالك أو خدمة الوكلاء' });
    }
    const rows = await agentConnectionsService.listConnectionsRaw(companyId, 'remote_mcp');
    const conn = req.body?.connectionId ? rows.find((r) => r.id === req.body.connectionId) : rows[0];
    if (!conn) return res.status(404).json({ success: false, error: 'لا يوجد خادم MCP سحابي مفعّل لهذه الشركة' });
    const url = String(conn.config?.url || '').trim();
    const params = req.body?.params && typeof req.body.params === 'object' ? req.body.params : {};
    const rpc = await remoteMcpClientService.callRemoteMcp({
      url,
      method,
      params,
      apiKey: conn.config?.apiKey || conn.config?.accessToken || conn.config?.token || null,
      customHeaders: conn.config?.headers || null,
      sessionKey: `${companyId}:${conn.id}`,
      timeoutMs: 18_000,
    });
    return res.json({ success: true, connectionId: conn.id, label: conn.label, sessionId: rpc.sessionId, result: rpc.result });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message || 'تعذر استدعاء خادم MCP السحابي' });
  }
});

router.post('/ads/meta-mcp', requireServiceOrOwnerAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const method = String(req.body?.method || 'tools/list').trim();
    const params = req.body?.params && typeof req.body.params === 'object' ? req.body.params : {};
    const { getCompanyAdsAccessToken } = require('../controller/facebookAds/_shared/tokens');
    let token = await getCompanyAdsAccessToken(companyId);
    if (!token) {
      const prisma = getSharedPrismaClient();
      const company = await prisma.company.findUnique({
        where: { id: companyId },
        select: { facebookAdsAccessToken: true, facebookUserAccessToken: true },
      });
      token = company?.facebookAdsAccessToken || company?.facebookUserAccessToken || null;
    }
    if (!token) {
      return res.status(400).json({ success: false, error: 'لا يوجد توكن Meta Ads نشط لهذه الشركة — جدّد ربط إعلانات فيسبوك أولاً' });
    }
    const rpc = await remoteMcpClientService.callRemoteMcp({
      url: remoteMcpClientService.META_OFFICIAL_MCP_URL,
      method,
      params,
      apiKey: token,
      sessionKey: `meta:${companyId}`,
      timeoutMs: 20_000,
    });
    return res.json({ success: true, server: 'meta-ads', sessionId: rpc.sessionId, result: rpc.result });
  } catch (error) {
    const msg = String(error.message || '');
    if (error.statusCode === 401 && /restricted to certain users|Authorization Error/i.test(msg)) {
      return res.status(401).json({
        success: false,
        code: 'META_MCP_RESTRICTED',
        error:
          'خادم Meta Official Ads MCP (mcp.facebook.com/ads) مقيّد حالياً من جهة Meta لقائمة محدودة (closed beta) — هذا لا يعني أن توكن إعلاناتك تالف. استخدم أدوات Meta Graph API المباشرة (facebook_ad_accounts_discover / facebook_ad_account_connect / facebook_ad_bulk_action / facebook_ad_get_decision) بدلاً منه.',
      });
    }
    return res.status(error.statusCode || 502).json({ success: false, error: msg || 'تعذر استدعاء Meta Official Ads MCP' });
  }
});

router.post('/connections/execute/email-send', requireServiceOrOwnerAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const to = String(req.body?.to || '').trim();
    const subject = String(req.body?.subject || '').trim().slice(0, 200);
    const body = String(req.body?.body || '').trim().slice(0, 10_000);
    if (!EMAIL_RE.test(to)) {
      return res.status(400).json({ success: false, error: 'عنوان البريد الإلكتروني للمستلم غير صالح' });
    }
    if (!subject || !body) {
      return res.status(400).json({ success: false, error: 'العنوان ونص الرسالة مطلوبان' });
    }

    const [smtp] = await agentConnectionsService.listConnectionsRaw(companyId, 'email_smtp');
    const sent = await sendCompanyEmail(smtp?.config, { to, subject, body });
    return res.json({ success: true, ...sent, to, subject });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message || 'تعذر إرسال البريد الإلكتروني' });
  }
});

router.post('/connections/execute/drive-list', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const rows = await agentConnectionsService.listConnectionsRaw(companyId, 'google_drive');
    if (!rows.length) {
      return res.status(404).json({ success: false, error: 'لا يوجد مجلد Google Drive مربوط لهذه الشركة' });
    }
    return res.json({
      success: true,
      folders: rows.map((r) => ({
        id: r.id,
        label: r.label,
        folderUrl: r.config?.folderUrl || r.config?.folderId || '',
        scope: 'drive.file',
      })),
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/connections/execute/calendar-list', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const rows = await agentConnectionsService.listConnectionsRaw(companyId, 'google_calendar');
    if (!rows.length) {
      return res.status(404).json({ success: false, error: 'لا يوجد تقويم Google Calendar مربوط لهذه الشركة' });
    }
    const conn = rows[0];
    const calRef = String(conn.config?.calendarId || '').trim();
    const events = [];
    if (/^https:\/\/.*\.ics(\?.*)?$/i.test(calRef)) {
      try {
        await assertSafeOutboundUrl(calRef);
        const axios = require('axios');
        const ics = await axios.get(calRef, { timeout: 8_000, maxContentLength: 256 * 1024, responseType: 'text' });
        const blocks = String(ics.data || '').split('BEGIN:VEVENT').slice(1, 25);
        for (const blk of blocks) {
          const summary = /SUMMARY[^:]*:([^\r\n]+)/.exec(blk)?.[1]?.trim() || 'موعد';
          const dtstart = /DTSTART[^:]*:([^\r\n]+)/.exec(blk)?.[1]?.trim() || '';
          events.push({ summary, start: dtstart });
        }
      } catch (_) {}
    }
    return res.json({
      success: true,
      calendars: rows.map((r) => ({ id: r.id, label: r.label, calendarId: r.config?.calendarId || 'primary' })),
      events,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/mcp/ping', requireOwnerOrAdmin, async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const url = String(req.body?.url || '').trim();
    let apiKey = req.body?.apiKey || null;
    let customHeaders = null;
    if (!apiKey && companyId) {
      const rows = await agentConnectionsService.listConnectionsRaw(companyId, 'remote_mcp');
      const matched = req.body?.connectionId
        ? rows.find((r) => r.id === req.body.connectionId)
        : rows.find((r) => String(r.config?.url || '').trim() === url);
      if (matched) {
        apiKey = matched.config?.apiKey || matched.config?.accessToken || matched.config?.token || null;
        customHeaders = matched.config?.headers || null;
      }
    }
    const ping = await remoteMcpClientService.pingRemoteMcp({
      url,
      apiKey,
      customHeaders,
    });
    return res.json({ success: true, status: 200, latencyMs: ping.latencyMs, serverInfo: ping.serverInfo });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.message || 'تعذر الوصول إلى خادم MCP' });
  }
});

// ── v3.5.0: Desktop Execution Bridge (Per-Client Browser + Persistent Local MCP) ──
const agentDesktopBridgeService = require('../services/agentDesktopBridgeService');

async function resolveVerifiedDesktopCompanyId(req) {
  const primaryCompanyId = getCompanyId(req);
  const requested = String(req.headers?.['x-company-id'] || req.headers?.['X-Company-Id'] || '').trim();
  if (!requested || requested === String(primaryCompanyId || '')) {
    return primaryCompanyId ? String(primaryCompanyId) : null;
  }
  const role = String(req.user?.role || '').toUpperCase();
  if (req.user?.service || role === 'SUPER_ADMIN') {
    return requested;
  }
  if (!req.user?.id) return null;
  const prisma = getSharedPrismaClient();
  const membership = await prisma.userCompany.findFirst({
    where: { userId: req.user.id, companyId: requested, isActive: true },
    select: { companyId: true },
  });
  return membership ? String(membership.companyId) : null;
}

router.post('/desktop/register', async (req, res) => {
  try {
    const companyId = await resolveVerifiedDesktopCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح بتسجيل جهاز لهذه الشركة' });
    const record = await agentDesktopBridgeService.registerBridgeAsync({
      companyId,
      deviceId: req.body?.deviceId,
      deviceName: req.body?.deviceName,
      connectReason: req.body?.connectReason,
      userId: req.user?.id || null,
      appVersion: req.body?.appVersion,
      platform: req.body?.platform,
      capabilities: req.body?.capabilities,
      localMcpServers: req.body?.localMcpServers,
      browserProfiles: req.body?.browserProfiles,
      remoteControlEnabled:
        typeof req.body?.remoteControlEnabled === 'boolean' ? req.body.remoteControlEnabled : undefined,
    });
    const policy = req.user?.id
      ? await agentDesktopBridgeService.getUserDesktopPolicyAsync(companyId, req.user.id)
      : null;
    const [enriched] = await agentDesktopBridgeService.enrichBridgesWithPolicyAsync([record], policy, companyId);
    return res.json({ success: true, bridge: enriched || record, policy });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

router.post('/desktop/unregister', async (req, res) => {
  try {
    const companyId = await resolveVerifiedDesktopCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const removed = await agentDesktopBridgeService.signOutBridge({ companyId, deviceId: req.body?.deviceId, userId: req.user?.id });
    return res.json({ success: true, removed });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/desktop/status', async (req, res) => {
  try {
    const companyId = await resolveVerifiedDesktopCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'companyId is required' });
    const status = await agentDesktopBridgeService.getBridgeStatusAsync(companyId);
    // The computers a command could run on, by the same rule: the asker's own.
    const asker = (req.user?.service ? req.query?.userId : req.user?.id) || null;
    const rawOwn = agentDesktopBridgeService.bridgesOfAsker(status.bridges, asker);
    const ownerId = asker || rawOwn[0]?.userId || null;
    const policy = ownerId ? await agentDesktopBridgeService.getUserDesktopPolicyAsync(companyId, ownerId) : null;
    const enriched = (await agentDesktopBridgeService.enrichBridgesWithPolicyAsync(rawOwn, policy, companyId))
      // Whose computer it is stays here: an agent that could name a person could aim a command at them.
      .map(({ userId: _owner, ...rest }) => rest);
    const routing = agentDesktopBridgeService.computeDesktopRoutingSummary(enriched, policy);
    return res.json({
      success: true,
      online: enriched.length > 0,
      count: enriched.length,
      bridges: enriched,
      routing,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.patch('/desktop/policy', async (req, res) => {
  try {
    const companyId = await resolveVerifiedDesktopCompanyId(req);
    const userId = req.user?.id;
    if (!companyId || !userId) {
      return res.status(403).json({ success: false, error: 'غير مصرح بتعديل سياسة الأجهزة' });
    }
    const { multiDeviceMode, activeDeviceId = null } = req.body || {};
    const result = await agentDesktopBridgeService.setUserDesktopPolicyAsync({
      companyId,
      userId,
      multiDeviceMode,
      activeDeviceId,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

router.patch('/desktop/devices/:deviceId', async (req, res) => {
  try {
    const companyId = await resolveVerifiedDesktopCompanyId(req);
    const userId = req.user?.id;
    if (!companyId || !userId) {
      return res.status(403).json({ success: false, error: 'غير مصرح بتعديل إعدادات الجهاز' });
    }
    const { deviceName, isDefault, remoteControlEnabled, multiDeviceMode } = req.body || {};
    const result = await agentDesktopBridgeService.updateDesktopDeviceOptionsAsync({
      companyId,
      userId,
      deviceId: req.params.deviceId,
      deviceName,
      isDefault,
      remoteControlEnabled,
      multiDeviceMode,
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      code: error.code || 'DESKTOP_DEVICE_UPDATE_FAILED',
      error: error.message,
    });
  }
});

router.post('/desktop/commands', requireServiceOrOwnerAdmin, async (req, res) => {
  try {
    const companyId = await resolveVerifiedDesktopCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'companyId is required' });
    const result = await agentDesktopBridgeService.dispatchCommand({
      companyId,
      kind: req.body?.kind,
      action: req.body?.action,
      payload: req.body?.payload || {},
      // The agent service names whoever is talking to the agent; anyone else acts for themselves.
      userId: (req.user?.service ? req.body?.userId : req.user?.id) || null,
      // Only the agent service knows which agent is asking.
      agentName: req.user?.service ? req.body?.agentName : null,
      targetDeviceId: req.body?.deviceId || null,
      timeoutMs: req.body?.timeoutMs,
    });
    return res.json({ success: Boolean(result.ok), ...result });
  } catch (error) {
    return res.status(error.statusCode || 502).json({
      success: false,
      code: error.code || 'DESKTOP_COMMAND_FAILED',
      error: error.message || 'تعذر تنفيذ الأمر على تطبيق الديسكتوب',
      ...(Array.isArray(error.devices) ? { devices: error.devices } : {}),
    });
  }
});

router.post('/desktop/commands/:commandId/result', async (req, res) => {
  try {
    const companyId = await resolveVerifiedDesktopCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح بالرد على أمر هذه الشركة' });
    const outcome = await agentDesktopBridgeService.resolveCommandAsync({
      companyId,
      commandId: req.params.commandId,
      deviceId: req.body?.deviceId || null,
      ok: Boolean(req.body?.ok),
      data: req.body?.data ?? null,
      error: req.body?.error ?? null,
    });
    if (!outcome.accepted) {
      const codeStatus = outcome.code === 'CROSS_TENANT_FORBIDDEN' ? 403 : outcome.code === 'PAYLOAD_TOO_LARGE' ? 413 : 404;
      return res.status(codeStatus).json({ success: false, code: outcome.code, error: outcome.error });
    }
    return res.json({ success: true, commandId: outcome.commandId });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
