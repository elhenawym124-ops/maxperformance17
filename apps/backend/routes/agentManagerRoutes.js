/**
 * @module agentManagerRoutes
 * @description Paperclip-style manager agent control plane.
 */

const express = require('express');
const verifyToken = require('../utils/verifyToken');
const aiServiceAdminClient = require('../services/aiServiceAdminClient');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const agentRuntimeSettingsController = require('../controller/agentRuntimeSettingsController');
const agentMarketplaceCatalogService = require('../services/agentMarketplaceCatalogService');
const aiReplyPolicy = require('../services/aiReplyPolicy');

const EMPTY_CONTEXT = () => ({ manager: null, agents: [], profiles: [], tools: [], skills: [], inbox: { active: 0, pending: 0 } });

const prisma = () => getSharedPrismaClient();

const agentManagerService = {
  getManagerContext: async (companyId) => {
    try {
      const [agentsRes, toolsRes] = await Promise.allSettled([
        aiServiceAdminClient.listAgents(companyId),
        aiServiceAdminClient.listTools(),
      ]);
      const agents = agentsRes.status === 'fulfilled' && Array.isArray(agentsRes.value) ? agentsRes.value : [];
      const tools = toolsRes.status === 'fulfilled' && Array.isArray(toolsRes.value) ? toolsRes.value : [];

      let profiles = [];
      let skills = [];
      let manager = null;
      try {
        const templates = await aiServiceAdminClient.listAgentTemplates();
        if (Array.isArray(templates)) {
          profiles = templates.map(t => ({ slug: t.slug, name: t.name, role: t.role, allowedSkills: t.allowed_skills || t.allowedSkills || [] }));
          const allSkills = profiles.flatMap(p => p.allowedSkills);
          const uniqueSkills = [...new Set(allSkills.filter(Boolean))];
          skills = uniqueSkills.map(s => ({ id: s, displayName: s }));
        }
      } catch (_) {}
      const ceo = agents.find(a => a.role === 'CEO' || a.managerType === 'CEO');
      if (ceo) manager = { id: ceo.id, name: ceo.name, status: ceo.status || 'ACTIVE', templateSlug: ceo.templateSlug || null };

      const taskCounts = await countAgentTasks(companyId);
      return { manager, agents, profiles, tools, skills, inbox: taskCounts };
    } catch (_) {
      return EMPTY_CONTEXT();
    }
  },
  chat: async (companyId, { message, userId }) => {
    try {
      const result = await aiServiceAdminClient.chatWithAgent({
        companyId, agentId: 'manager-ceo', customerId: userId || undefined, message, threadId: `manager_${companyId}`,
      });
      return result || { success: false, reply: '', context: null };
    } catch (_) {
      return { success: false, reply: '', error: 'فشل الاتصال بخدمة الذكاء الاصطناعي' };
    }
  },
  hireAgent: async (companyId, body) => {
    const payload = { ...body };
    // If role is a long or descriptive title (e.g. Arabic job title from marketplace),
    // map it to description and let ai-service use the canonical template role.
    if (payload.role && (payload.role.length > 50 || /[\s\u0600-\u06FF]/.test(payload.role))) {
      if (!payload.description) {
        payload.description = payload.role;
      }
      if (payload.templateSlug) {
        delete payload.role;
      }
    }
    const result = await aiServiceAdminClient.spawnAgent({ companyId, ...payload });
    // 2026: ai-service manages ai.agents table; no dual-write to public.company_agents
    if (result && result.id) {
      console.log('[MANAGER] Agent spawned via ai-service:', result.id, result.name);
    }
    return result || { success: false, error: 'فشل تعيين الوكيل' };
  },
  delegateGoal: async (companyId, body) => {
    try {
      const db = prisma();
      const task = await db.aiAgentTask.create({
        data: {
          companyId,
          agentId: body.agentId || (await resolveCeoAgentId(companyId)),
          title: body.title || body.goal || 'مهمة جديدة',
          description: body.description || body.goal || '',
          status: 'PENDING',
          priority: body.priority || 'medium',
          createdBy: body.requestedBy || null,
          metadata: body.metadata || {},
        },
      });
      return { success: true, task: { id: task.id, title: task.title, status: task.status, createdAt: task.createdAt } };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },
  archiveAgent: async (companyId, agentId) => {
    // 2026: delegate to ai-service API (single source of truth)
    try {
      const result = await aiServiceAdminClient.archiveAgent(agentId, companyId);
      return result || { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },
  listAgentDepartments: async (companyId) => {
    try {
      const departments = await aiServiceAdminClient.listDepartments(companyId);
      return (departments || []).map(d => ({
        id: d.id,
        companyId: d.company_id,
        key: d.key,
        name: d.name,
        description: d.description || null,
        icon: d.icon || '🤖',
        sortOrder: d.sort_order || 100,
      }));
    } catch (_) {
      return [];
    }
  },
};

async function countAgentTasks(companyId) {
  try {
    const db = prisma();
    const [active, pending] = await Promise.all([
      db.aiAgentTask.count({ where: { companyId, status: { in: ['PENDING', 'CHECKED_OUT', 'IN_PROGRESS'] } } }),
      db.aiAgentTask.count({ where: { companyId, status: 'PENDING' } }),
    ]);
    return { active, pending };
  } catch (_) {
    return { active: 0, pending: 0 };
  }
}

async function resolveCeoAgentId(companyId) {
  // 2026: use ai-service API instead of direct Prisma read
  try {
    const agents = await aiServiceAdminClient.listAgents(companyId);
    if (Array.isArray(agents)) {
      const ceo = agents.find(a => a.role === 'CEO' && a.status !== 'ARCHIVED');
      return ceo?.id || '';
    }
    return '';
  } catch (_) {
    return '';
  }
}

const agentInboxService = {
  listTasks: async (companyId, filters = {}) => {
    try {
      const db = prisma();
      const where = { companyId };
      if (filters.status) where.status = filters.status;
      if (filters.agentId) where.agentId = filters.agentId;
      if (filters.assignTo) where.checkedOutBy = filters.assignTo;
      if (filters.activeOnly) where.status = { in: ['PENDING', 'CHECKED_OUT', 'IN_PROGRESS'] };
      return await db.aiAgentTask.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 });
    } catch (_) {
      return [];
    }
  },
  checkoutTask: async (companyId, taskId, agentId) => {
    try {
      const db = prisma();
      const res = await db.aiAgentTask.updateMany({
        where: { id: taskId, companyId, status: 'PENDING' },
        data: { status: 'CHECKED_OUT', checkedOutBy: agentId || null, checkedOutAt: new Date() },
      });
      if (!res.count) return { success: false, error: 'المهمة محجوزة بالفعل أو غير موجودة' };
      const task = await db.aiAgentTask.findFirst({ where: { id: taskId, companyId } });
      return { success: true, task: task || { id: taskId, companyId, status: 'CHECKED_OUT', checkedOutBy: agentId || null } };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },
  completeTask: async (companyId, taskId, agentId, result) => {
    try {
      const db = prisma();
      const where = {
        id: taskId,
        companyId,
        status: { in: ['CHECKED_OUT', 'IN_PROGRESS'] },
      };
      if (agentId) where.checkedOutBy = agentId;
      const res = await db.aiAgentTask.updateMany({
        where,
        data: { status: 'COMPLETED', completedAt: new Date(), metadata: result || {} },
      });
      if (!res.count) return { success: false, error: 'المهمة غير موجودة أو ليست محجوزة لهذا الوكيل' };
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },
  failTask: async (companyId, taskId, agentId, error) => {
    try {
      const db = prisma();
      const where = {
        id: taskId,
        companyId,
        status: { in: ['CHECKED_OUT', 'IN_PROGRESS'] },
      };
      if (agentId) where.checkedOutBy = agentId;
      const res = await db.aiAgentTask.updateMany({
        where,
        data: { status: 'FAILED', metadata: { error: error || 'فشل غير معروف' } },
      });
      if (!res.count) return { success: false, error: 'المهمة غير موجودة أو ليست محجوزة لهذا الوكيل' };
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },
};

const toolOrchestratorService = {
  execute: async (companyId, body) => {
    try {
      const result = await aiServiceAdminClient.chatWithAgent({
        companyId, agentId: body.agentId || '', message: body.input || '',
        threadId: `tool_${companyId}_${Date.now()}`,
      });
      return result || { success: false, error: 'فشل تنفيذ الأداة' };
    } catch (_) {
      return { success: false, error: 'فشل الاتصال بخدمة الذكاء الاصطناعي' };
    }
  },
};

const router = express.Router();

router.use(verifyToken.authenticateToken);

const FORBIDDEN_CONSUMER_ROLES = new Set(['CUSTOMER', 'COURIER', 'STUDENT', 'PATIENT', 'PARENT']);
router.use((req, res, next) => {
  const role = String(req.user?.role || '').toUpperCase();
  if (role && FORBIDDEN_CONSUMER_ROLES.has(role)) {
    return res.status(403).json({
      success: false,
      message: 'غير مصرح للعملاء أو الحسابات الخارجية بالوصول إلى إدارة وكلاء الذكاء الاصطناعي',
      code: 'FORBIDDEN_ROLE',
    });
  }
  next();
});

const getCompanyId = (req) => req.user?.companyId || req.companyId;

// 2026: Department/org metadata now comes from ai-service AgentRead (departmentId, departmentKey, etc.)
// This function is kept as a thin wrapper for backward compatibility.
async function loadAgentOrgMetadata(companyId) {
  try {
    const agents = await aiServiceAdminClient.listAgents(companyId);
    return new Map((agents || []).map(a => [a.id, {
      id: a.id,
      departmentId: a.departmentId || a.department_id || null,
      departmentKey: a.departmentKey || a.department_key || null,
      departmentName: a.departmentName || a.department_name || null,
      departmentIcon: a.departmentIcon || a.department_icon || null,
      managerType: a.managerType || a.manager_type || null,
    }]));
  } catch (_) {
    return new Map();
  }
}

const handleManagerContext = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const context = await agentManagerService.getManagerContext(companyId);
    return res.json({ success: true, context });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

router.get('/me', handleManagerContext);
router.get('/context', handleManagerContext);

router.post('/chat', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await agentManagerService.chat(companyId, {
      message: req.body?.message || '',
      userId: req.user?.id || null,
    });
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/inbox', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const tasks = await agentInboxService.listTasks(companyId, {
      status: req.query.status || undefined,
      agentId: req.query.agentId || undefined,
      assignTo: req.query.assignTo || undefined,
      activeOnly: req.query.activeOnly === 'true',
    });
    return res.json({ success: true, tasks, count: tasks.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/runtime-settings', agentRuntimeSettingsController.getRuntimeSettings);
router.put('/runtime-settings', agentRuntimeSettingsController.updateRuntimeSettings);

router.get('/runtime', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const db = prisma();
    const counts = await db.aiRuntimeQueueJob.groupBy({
      by: ['status'],
      where: { companyId },
      _count: { id: true },
    });
    const map = {};
    (counts || []).forEach((c) => {
      map[c.status] = c._count.id;
    });
    const stuck = await db.aiRuntimeQueueJob.findMany({
      where: {
        companyId,
        status: 'RUNNING',
        lockExpiresAt: { lt: new Date() },
      },
      select: { id: true, agentId: true, lockExpiresAt: true },
      take: 50,
    });

    let agents = [];
    try {
      const perAgent = await db.aiRuntimeQueueJob.groupBy({
        by: ['agentId', 'status'],
        where: { companyId, agentId: { not: null } },
        _count: { id: true },
        _max: { startedAt: true },
      });

      const agentMap = {};
      for (const row of (perAgent || [])) {
        if (!row.agentId) continue;
        if (!agentMap[row.agentId]) {
          agentMap[row.agentId] = {
            agentId: row.agentId,
            running: 0,
            queued: 0,
            retrying: 0,
            dead: 0,
            lastRunAt: null,
          };
        }
        const entry = agentMap[row.agentId];
        const count = row._count?.id || 0;
        if (row.status === 'RUNNING') entry.running += count;
        else if (row.status === 'PENDING') entry.queued += count;
        else if (row.status === 'RETRY') entry.retrying += count;
        else if (row.status === 'DEAD') entry.dead += count;

        const started = row._max?.startedAt;
        if (started) {
          if (!entry.lastRunAt || new Date(started) > new Date(entry.lastRunAt)) {
            entry.lastRunAt = started;
          }
        }
      }
      agents = Object.values(agentMap);
    } catch (_) {
      agents = [];
    }

    return res.json({
      success: true,
      queued: map.PENDING || 0,
      running: map.RUNNING || 0,
      retrying: map.RETRY || 0,
      dead: map.DEAD || 0,
      stuck: stuck || [],
      agents,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/tasks/:id/checkout', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await agentInboxService.checkoutTask(companyId, req.params.id, req.body?.agentId);
    return res.status(result.success ? 200 : 409).json(result);
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/tasks/:id/complete', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await agentInboxService.completeTask(companyId, req.params.id, req.body?.agentId, req.body?.result || {});
    return res.status(result.success ? 200 : 409).json(result);
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/tasks/:id/fail', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await agentInboxService.failTask(companyId, req.params.id, req.body?.agentId, req.body?.error || '');
    return res.status(result.success ? 200 : 409).json(result);
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/catalog', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN';
    const includeHidden = isSuperAdmin && String(req.query?.includeHidden || '') === 'true';
    const catalog = await agentMarketplaceCatalogService.getCatalogForCompany(companyId, {
      includeHidden,
    });
    return res.json({ success: true, ...catalog, isSuperAdmin });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      error: error.message || 'تعذر تحميل كتالوج الوكلاء',
    });
  }
});

router.patch('/catalog-settings', async (req, res) => {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'صلاحية السوبر أدمن مطلوبة' });
    }
    const updated = await agentMarketplaceCatalogService.updateCatalogSettings(req.body || {});
    return res.json({ success: true, ...updated });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      error: error.message || 'تعذر تحديث إعدادات السوق',
    });
  }
});

router.patch('/catalog/:slug', async (req, res) => {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'صلاحية السوبر أدمن مطلوبة' });
    }
    const agent = await agentMarketplaceCatalogService.updateAgentOverride(
      req.params.slug,
      req.body || {}
    );
    return res.json({ success: true, agent });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      error: error.message || 'تعذر تحديث بيانات الوكيل في السوق',
    });
  }
});

router.get('/subscriptions', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const subscriptions = await agentMarketplaceCatalogService.listCompanyAgentSubscriptions(companyId);
    return res.json({ success: true, subscriptions });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/hire', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const templateSlug = req.body?.templateSlug;
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN';

    const responsePayload = await agentMarketplaceCatalogService.executeGovernedAgentHire({
      companyId,
      userId: req.user?.id || null,
      isSuperAdmin,
      templateSlug,
      spawnFn: () =>
        agentManagerService.hireAgent(companyId, {
          ...req.body,
          requestedBy: req.user?.id || null,
        }),
      onSquadMemberSpawn: (memberSlug, catalogEntry) =>
        agentManagerService.hireAgent(companyId, {
          templateSlug: memberSlug,
          department: req.body?.department || catalogEntry.department,
          safetyMode: req.body?.safetyMode || 'draft',
          requestedBy: req.user?.id || null,
        }),
    });

    return res.status(201).json(responsePayload);
  } catch (error) {
    const statusCode = error.statusCode || 400;
    return res.status(statusCode).json({
      success: false,
      ...(error.code ? { code: error.code } : {}),
      ...(error.details ? error.details : {}),
      error: error.message,
    });
  }
});

router.post('/delegate', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await agentManagerService.delegateGoal(companyId, req.body || {});
    return res.status(201).json(result);
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

router.post('/agents/ensure', async (req, res) => {
  const companyId = req.user?.companyId;
  const role = String(req.body?.role || '').toUpperCase();
  if (role !== 'HR_ASSISTANT') return res.status(400).json({ success: false, error: 'unsupported_role' });
  try {
    const hrApp = await prisma().companyApp.findFirst({ where: { companyId, status: 'ACTIVE', app: { slug: 'hr-core' } } });
    if (!hrApp) return res.json({ success: true, created: false, skipped: 'APP_NOT_INSTALLED' });
    const result = await aiServiceAdminClient.spawnAgent({ companyId, role, templateSlug: 'hr-assistant-agent' });
    return res.json({ success: true, created: Boolean(result?.id), agent: result });
  } catch (e) {
    return res.json({ success: true, created: false, skipped: 'AI_SERVICE_OFF' }); // لا 500
  }
});

router.get('/profiles', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const context = await agentManagerService.getManagerContext(companyId);
    return res.json({ success: true, profiles: context.profiles, count: context.profiles.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/tools', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const context = await agentManagerService.getManagerContext(companyId);
    return res.json({ success: true, tools: context.tools, count: context.tools.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/tools/execute', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await toolOrchestratorService.execute(companyId, req.body || {});
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/skills', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const context = await agentManagerService.getManagerContext(companyId);
    return res.json({ success: true, skills: context.skills, count: context.skills.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// GET /agents — all company agents from DB (DB-backed, persistent)
router.get('/agents', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const context = await agentManagerService.getManagerContext(companyId);
    const byId = new Map((context.agents || []).map(agent => [agent.id, agent]));
    // 2026: agent data (including department info) comes from ai-service API
    const agents = [...byId.values()].map(agent => ({
      ...agent,
      rules: agent.rules || [],
      skills: agent.allowed_skills || agent.skills || agent.allowedSkills || [],
      allowedChannels: agent.allowed_channels || agent.allowedChannels || [],
      allowedSkills: agent.allowed_skills || agent.skills || agent.allowedSkills || [],
      allowedTools: agent.allowed_tools || agent.allowedTools || [],
      departmentId: agent.departmentId || agent.department_id || null,
      departmentKey: agent.departmentKey || agent.department_key || null,
      departmentName: agent.departmentName || agent.department_name || null,
      departmentIcon: agent.departmentIcon || agent.department_icon || null,
      managerType: agent.managerType || agent.manager_type || (agent.role === 'CEO' ? 'CEO' : 'AGENT'),
    }));
    return res.json({ success: true, agents, count: agents.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /agents/:id — update agent fields via ai-service
router.put('/agents/:id', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const agentUpdateData = {};
    if (req.body?.allowedChannels !== undefined) agentUpdateData.allowedChannels = req.body.allowedChannels;
    if (req.body?.model !== undefined) agentUpdateData.model = req.body.model;
    if (req.body?.name !== undefined) agentUpdateData.name = req.body.name;
    if (req.body?.icon !== undefined) agentUpdateData.icon = req.body.icon;
    if (req.body?.description !== undefined) agentUpdateData.description = req.body.description;
    if (Object.keys(agentUpdateData).length > 0) {
      await aiServiceAdminClient.updateAgent(req.params.id, companyId, agentUpdateData);
    }
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// GET /auto-reply — read AI auto-reply state
router.get('/auto-reply', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const data = await aiServiceAdminClient.getAutoReply(companyId);
    return res.json({ success: true, autoReplyEnabled: data?.autoReplyEnabled === true });
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message });
  }
});

// PUT /auto-reply — enable/disable AI auto-reply globally (+ optional working-hours override)
router.put('/auto-reply', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const enabled = req.body?.enabled === true;
    // 2026-11-13: optional working-hours override — additive, omitted fields = unchanged.
    // Lets merchants go 24/7 or widen their AI window without direct DB access.
    const updateData = { autoReplyEnabled: enabled };
    const createData = { companyId, autoReplyEnabled: enabled };
    if (req.body?.workingHoursEnabled !== undefined) {
      const whEnabled = req.body.workingHoursEnabled === true;
      updateData.workingHoursEnabled = whEnabled;
      createData.workingHoursEnabled = whEnabled;
    }
    if (req.body?.workingHours !== undefined) {
      const wh = req.body.workingHours;
      const validDay = (d) => d && typeof d === 'object' && typeof d.enabled === 'boolean' &&
        (!d.start || /^\d{1,2}:\d{2}$/.test(String(d.start))) &&
        (!d.end || /^\d{1,2}:\d{2}$/.test(String(d.end)));
      const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
      if (wh && typeof wh === 'object' && !Array.isArray(wh) && days.every((day) => !wh[day] || validDay(wh[day]))) {
        updateData.workingHours = JSON.stringify(wh);
        createData.workingHours = JSON.stringify(wh);
      } else {
        return res.status(400).json({ success: false, error: 'Invalid workingHours shape' });
      }
    }
    await Promise.all([
      aiServiceAdminClient.updateAutoReply(companyId, enabled),
      prisma().aiSetting.upsert({
        where: { companyId },
        update: updateData,
        create: createData,
      }),
    ]);
    try {
      const socketService = require('../services/socketService');
      socketService.emitToCompany(companyId, 'agent:global_ai_status_changed', {
        companyId,
        autoReplyEnabled: enabled,
        timestamp: new Date().toISOString()
      });
    } catch (sockErr) {
      console.warn('⚠️ [AGENT-MANAGER] Failed to emit global AI status change socket:', sockErr.message);
    }
    return res.json({ success: true, autoReplyEnabled: enabled });
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message });
  }
});

// GET /reply-policy — reply timing per routing row (delay, human pause,
// follow-up takeover, working hours). `policy` is the company default,
// `channels` is every row resolved on top of it.
router.get('/reply-policy', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const db = prisma();
    const policy = await aiReplyPolicy.getReplyPolicy(companyId, db);
    const row = await db.aiSetting.findUnique({ where: { companyId } }).catch(() => null);
    const channels = Object.fromEntries(
      Object.entries(aiReplyPolicy.resolveAllChannelPolicies(row)).map(([key, value]) => [
        key,
        { ...value, isOpenNow: aiReplyPolicy.isWithinWorkingHours(value) },
      ]),
    );
    return res.json({
      success: true,
      policy: { ...policy, isOpenNow: aiReplyPolicy.isWithinWorkingHours(policy) },
      channels,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /reply-policy — save one routing row (`channel` + settings) or the
// company defaults (no `channel`). Partial updates allowed.
router.put('/reply-policy', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const db = prisma();

    const requestedChannel = req.body?.channel !== undefined && req.body?.channel !== null
      ? aiReplyPolicy.normalizeChannelKey(req.body.channel)
      : null;
    if (req.body?.channel && !aiReplyPolicy.CHANNEL_KEYS.includes(requestedChannel)) {
      return res.status(400).json({ success: false, error: 'Invalid channel' });
    }

    const { ok, value, error } = aiReplyPolicy.sanitizeChannelPolicyInput(req.body);
    if (!ok) return res.status(400).json({ success: false, error });

    const settings = {};
    if (value.replyDelaySeconds !== undefined) settings.replyDelaySeconds = value.replyDelaySeconds;
    if (value.humanPauseMinutes !== undefined) settings.humanPauseMinutes = value.humanPauseMinutes;
    if (value.followUpMinutes !== undefined) settings.followUpMinutes = value.followUpMinutes;
    if (value.workingHoursEnabled !== undefined) settings.workingHoursEnabled = value.workingHoursEnabled;
    if (value.workingHours !== undefined) settings.workingHours = value.workingHours || null;

    if (Object.keys(settings).length > 0) {
      if (requestedChannel) {
        const row = await db.aiSetting.findUnique({ where: { companyId } });
        const map = aiReplyPolicy.parseChannelPolicyMap(row?.channelReplyPolicy);
        map[requestedChannel] = { ...(map[requestedChannel] || {}), ...settings };
        const data = { channelReplyPolicy: JSON.stringify(map) };
        await db.aiSetting.upsert({
          where: { companyId },
          update: data,
          create: { companyId, ...data },
        });
      } else {
        await db.aiSetting.upsert({
          where: { companyId },
          update: settings,
          create: { companyId, ...settings },
        });
      }
    }

    const policy = await aiReplyPolicy.getReplyPolicy(companyId, db);
    const row = await db.aiSetting.findUnique({ where: { companyId } }).catch(() => null);
    const channels = Object.fromEntries(
      Object.entries(aiReplyPolicy.resolveAllChannelPolicies(row)).map(([key, entry]) => [
        key,
        { ...entry, isOpenNow: aiReplyPolicy.isWithinWorkingHours(entry) },
      ]),
    );
    return res.json({
      success: true,
      policy: { ...policy, isOpenNow: aiReplyPolicy.isWithinWorkingHours(policy) },
      channels,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// GET /channel-reply — per-channel auto-reply toggles
router.get('/channel-reply', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const data = await aiServiceAdminClient.getChannelReply(companyId);
    return res.json({ success: true, channels: data?.channels || {} });
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message });
  }
});

// PUT /channel-reply — save per-channel auto-reply toggles
router.put('/channel-reply', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const channels = req.body?.channels || {};
    const data = await aiServiceAdminClient.updateChannelReply(companyId, channels);
    return res.json({ success: true, channels: data?.channels || channels });
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message });
  }
});

// GET /pause — read agent pause state
router.get('/pause', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const data = await aiServiceAdminClient.getAgentPause(companyId);
    return res.json({ success: true, paused: data?.paused === true, pauseReason: data?.pauseReason || null });
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message });
  }
});

// PUT /pause — pause/resume the agent with an optional reason
router.put('/pause', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const paused = req.body?.paused === true;
    const reason = req.body?.reason || null;
    const data = await aiServiceAdminClient.updateAgentPause(companyId, paused, reason);
    await prisma().aiSetting.upsert({
      where: { companyId },
      update: { agentPaused: paused, pauseReason: paused ? reason : null },
      create: { companyId, agentPaused: paused, pauseReason: paused ? reason : null },
    });
    try {
      const socketService = require('../services/socketService');
      socketService.emitToCompany(companyId, 'agent:global_ai_status_changed', {
        companyId,
        paused,
        pauseReason: paused ? reason : null,
        timestamp: new Date().toISOString()
      });
    } catch (sockErr) {
      console.warn('⚠️ [AGENT-MANAGER] Failed to emit global AI pause socket:', sockErr.message);
    }
    return res.json({ success: true, paused: data?.paused === true, pauseReason: data?.pauseReason || null });
  } catch (error) {
    return res.status(502).json({ success: false, error: error.message });
  }
});

// DELETE /agents/:id — archive a sub-agent (not CEO)
router.delete('/agents/:id', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const result = await agentManagerService.archiveAgent(companyId, req.params.id);
    await agentMarketplaceCatalogService.cancelAgentSubscription({ companyId, agentId: req.params.id });
    return res.json(result);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

router.get('/departments', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const departments = await agentManagerService.listAgentDepartments(companyId);
    return res.json({ success: true, departments, count: departments.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// GET /whatsapp-sessions — list WhatsApp sessions with dedicated agent routing
router.get('/whatsapp-sessions', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const db = prisma();
    const sessions = await db.whatsAppSession.findMany({
      where: { companyId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        name: true,
        phoneNumber: true,
        status: true,
        autoReply: true,
        aiEnabled: true,
        isDefault: true,
        metadata: true,
        provider: true,
        createdAt: true,
      },
    });

    const mapped = sessions.map((s) => {
      let meta = {};
      try {
        meta = typeof s.metadata === 'string' ? JSON.parse(s.metadata) : (s.metadata || {});
      } catch (_) {}
      return {
        id: s.id,
        name: s.name,
        phoneNumber: s.phoneNumber,
        status: s.status,
        autoReply: s.autoReply !== false,
        aiEnabled: s.aiEnabled !== false,
        isDefault: s.isDefault === true,
        agentId: meta?.agentId || null,
        provider: s.provider,
      };
    });

    return res.json({ success: true, sessions: mapped, count: mapped.length });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ── Connect a channel account straight to one agent ──────────────────
// Telegram is fully inline (token → bot → binding). WhatsApp numbers are
// created here and finished with the QR flow on the WhatsApp screen, because
// pairing needs that socket lifecycle.
async function bindAccountToAgent({ companyId, agentId, channel, accountId, actorId }) {
  const existing = await aiServiceAdminClient
    .getChannelBindings(companyId)
    .catch(() => ({ bindings: [] }));
  const bindings = (existing.bindings || [])
    .filter((binding) => !(binding.channel === channel && binding.account_id === accountId))
    .map((binding) => ({
      channel: binding.channel,
      account_id: binding.account_id,
      agent_id: binding.agent_id,
      is_active: binding.is_active !== false,
    }));
  bindings.push({ channel, account_id: accountId, agent_id: agentId, is_active: true });
  return aiServiceAdminClient.replaceChannelBindings(companyId, bindings, actorId || null);
}

async function requireActiveAgent(companyId, agentId) {
  const agents = await aiServiceAdminClient.listAgents(companyId).catch(() => []);
  const agent = (agents || []).find((item) => item.id === agentId);
  if (!agent) return { error: 'الوكيل غير موجود' };
  if (String(agent.status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
    return { error: 'الوكيل غير نشط' };
  }
  return { agent };
}

router.post('/channel-accounts/telegram', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const { agentId, botToken, label } = req.body || {};
    if (!agentId) return res.status(400).json({ success: false, error: 'agentId is required' });

    const token = String(botToken || '').trim();
    if (!/^\d{6,}:[A-Za-z0-9_-]{30,}$/.test(token)) {
      return res.status(400).json({ success: false, error: 'توكن البوت غير صحيح' });
    }

    const { agent, error } = await requireActiveAgent(companyId, agentId);
    if (error) return res.status(400).json({ success: false, error });

    const config = await prisma().telegramConfig.create({
      data: {
        companyId,
        label: String(label || '').trim() || `بوت ${agent.name || 'الوكيل'}`,
        botToken: token,
        type: 'BOT',
        isActive: true,
      },
    });

    let started = false;
    try {
      const telegramBotService = require('../services/TelegramBotService');
      await telegramBotService.startBot(config.id, companyId, token);
      started = true;
    } catch (startError) {
      console.warn('[CHANNEL-ACCOUNTS] Telegram bot start failed:', startError.message);
    }

    await bindAccountToAgent({
      companyId,
      agentId,
      channel: 'telegram',
      accountId: config.id,
      actorId: req.user?.id || null,
    });

    return res.json({
      success: true,
      account: { channel: 'telegram', accountId: config.id, label: config.label },
      started,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/channel-accounts/whatsapp', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const { agentId, name } = req.body || {};
    if (!agentId) return res.status(400).json({ success: false, error: 'agentId is required' });

    const { agent, error } = await requireActiveAgent(companyId, agentId);
    if (error) return res.status(400).json({ success: false, error });

    const session = await prisma().whatsAppSession.create({
      data: {
        companyId,
        name: String(name || '').trim() || `رقم ${agent.name || 'الوكيل'}`,
        status: 'DISCONNECTED',
        autoReply: false,
        aiEnabled: true,
      },
    });

    await bindAccountToAgent({
      companyId,
      agentId,
      channel: 'whatsapp',
      accountId: session.id,
      actorId: req.user?.id || null,
    });

    return res.json({
      success: true,
      account: { channel: 'whatsapp', accountId: session.id, label: session.name },
      connectUrl: `/whatsapp?session=${encodeURIComponent(session.id)}`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /whatsapp-sessions/:id — update a WhatsApp session's assigned agent and autoReply toggle
router.put('/whatsapp-sessions/:id', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const { id } = req.params;
    const { agentId, autoReply, aiEnabled } = req.body || {};
    const db = prisma();

    const existingSession = await db.whatsAppSession.findFirst({
      where: { id, companyId },
    });
    if (!existingSession) {
      return res.status(404).json({ success: false, error: 'الجلسة غير موجودة' });
    }

    let meta = {};
    try {
      meta = typeof existingSession.metadata === 'string' ? JSON.parse(existingSession.metadata) : (existingSession.metadata || {});
    } catch (_) {}

    if (agentId !== undefined) {
      meta.agentId = agentId || null;
    }

    const updateData = {
      metadata: JSON.stringify(meta),
      updatedAt: new Date(),
    };
    if (autoReply !== undefined) updateData.autoReply = Boolean(autoReply);
    if (aiEnabled !== undefined) updateData.aiEnabled = Boolean(aiEnabled);

    const updated = await db.whatsAppSession.update({
      where: { id },
      data: updateData,
    });

    try {
      const WhatsAppManager = require('../services/whatsapp/WhatsAppManager');
      const active = WhatsAppManager.getSession(id);
      if (active) active.metadata = meta;
    } catch (_) {}

    return res.json({
      success: true,
      session: {
        id: updated.id,
        name: updated.name,
        phoneNumber: updated.phoneNumber,
        agentId: meta.agentId || null,
        autoReply: updated.autoReply,
        aiEnabled: updated.aiEnabled,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ── Per-agent channel bindings ───────────────────────────────────────
// One row per channel account answers "which agent replies here?". The
// ai-service table is the source of truth; this endpoint also lists the
// accounts the company actually connected so the profile tab can render them.
const BINDING_CHANNELS = [
  { key: 'whatsapp', label: 'واتساب' },
  { key: 'telegram', label: 'تيليجرام' },
  { key: 'messenger', label: 'ماسنجر' },
  { key: 'instagram', label: 'انستجرام' },
  { key: 'web_chat', label: 'شات الموقع' },
  { key: 'tiktok', label: 'تيك توك' },
  { key: 'dashboard', label: 'المساعد التنفيذي' },
];

router.get('/channel-bindings', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const db = prisma();

    const safe = (promise) => promise.catch(() => []);
    const [bindingsResponse, sessions, telegramBots, pages] = await Promise.all([
      aiServiceAdminClient.getChannelBindings(companyId).catch((error) => ({ bindings: [], error: error.message })),
      safe(db.whatsAppSession.findMany({
        where: { companyId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        select: { id: true, name: true, phoneNumber: true, status: true, metadata: true },
      })),
      safe(db.telegramConfig.findMany({
        where: { companyId, type: 'BOT' },
        select: { id: true, label: true, botUsername: true, isActive: true },
      })),
      safe(db.facebookPage.findMany({
        where: { companyId },
        select: { pageId: true, pageName: true, status: true, instagramAccountId: true, instagramAccountName: true },
      })),
    ]);

    const accounts = [];
    for (const session of sessions || []) {
      accounts.push({
        channel: 'whatsapp',
        accountId: session.id,
        label: session.phoneNumber ? `${session.name} — ${session.phoneNumber}` : session.name,
        status: session.status || null,
      });
    }
    for (const bot of telegramBots || []) {
      accounts.push({
        channel: 'telegram',
        accountId: bot.id,
        label: bot.botUsername ? `${bot.label} — @${bot.botUsername}` : bot.label,
        status: bot.isActive ? 'CONNECTED' : 'DISCONNECTED',
      });
    }
    for (const page of pages || []) {
      accounts.push({
        channel: 'messenger',
        accountId: page.pageId,
        label: page.pageName,
        status: page.status || null,
      });
      if (page.instagramAccountId) {
        accounts.push({
          channel: 'instagram',
          accountId: page.instagramAccountId,
          label: page.instagramAccountName || page.instagramAccountId,
          status: page.status || null,
        });
      }
    }

    return res.json({
      success: true,
      channels: BINDING_CHANNELS,
      channelsMap: Object.fromEntries(BINDING_CHANNELS.map((channel) => [channel.key, channel.label])),
      accounts,
      bindings: bindingsResponse?.bindings || [],
      warning: bindingsResponse?.error || null,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/channel-bindings', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const { bindings } = req.body || {};
    if (!Array.isArray(bindings)) {
      return res.status(400).json({ success: false, error: 'bindings must be an array' });
    }

    const result = await aiServiceAdminClient.replaceChannelBindings(
      companyId,
      bindings,
      req.user?.id || null,
    );

    // The legacy per-session override (whatsapp_sessions.metadata.agentId) wins
    // over channel routing at reply time. Mirror the saved bindings onto it so
    // the screen and the live routing can never disagree.
    let sessionSync = 0;
    try {
      const db = prisma();
      const whatsappBindings = bindings.filter((binding) => binding?.channel === 'whatsapp');
      const concrete = new Map(
        whatsappBindings
          .filter((binding) => binding.account_id && binding.account_id !== '*')
          .map((binding) => [binding.account_id, binding.agent_id]),
      );
      const cleared = whatsappBindings.some((binding) => !binding.account_id || binding.account_id === '*');

      const sessions = await db.whatsAppSession.findMany({
        where: { companyId },
        select: { id: true, metadata: true },
      });
      for (const session of sessions) {
        let meta = {};
        try {
          meta = typeof session.metadata === 'string' ? JSON.parse(session.metadata) : (session.metadata || {});
        } catch (_) { meta = {}; }

        const nextAgentId = concrete.has(session.id) ? concrete.get(session.id) : (cleared ? null : undefined);
        if (nextAgentId === undefined) continue;
        if ((meta.agentId || null) === nextAgentId) continue;

        meta.agentId = nextAgentId;
        await db.whatsAppSession.update({
          where: { id: session.id },
          data: { metadata: JSON.stringify(meta), updatedAt: new Date() },
        });
        try {
          const WhatsAppManager = require('../services/whatsapp/WhatsAppManager');
          const active = WhatsAppManager.getSession(session.id);
          if (active) active.metadata = meta;
        } catch (_) { /* session not running */ }
        sessionSync += 1;
      }
    } catch (syncError) {
      console.warn('[CHANNEL-BINDINGS] session sync failed (bindings still saved):', syncError.message);
    }

    return res.json({ success: true, ...result, sessionSync });
  } catch (error) {
    const status = error.statusCode === 400 ? 400 : 500;
    return res.status(status).json({ success: false, error: error.message });
  }
});

module.exports = router;
