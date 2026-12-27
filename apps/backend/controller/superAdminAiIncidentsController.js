const { getSharedPrismaClient } = require('../services/sharedDatabase');
const inboxNotificationService = require('../services/inboxNotificationService');
const aiServiceAdminClient = require('../services/aiServiceAdminClient');

const ALL_COMPANIES = '*';
const COMPANY_ADMIN_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER']);

const isSuperAdminUser = (req) => req.user?.role === 'SUPER_ADMIN';
const canManageTools = (req) =>
  isSuperAdminUser(req) || COMPANY_ADMIN_ROLES.has(String(req.user?.role || '').toUpperCase());

/** The name agents know a tool by, whichever way it was written down. */
const canonicalToolName = (name) => String(name || '').trim().replace(/\./g, '_').toLowerCase();

const parseContext = (incident) => {
  try {
    return incident.context ? JSON.parse(incident.context) : {};
  } catch {
    return {};
  }
};

/** Tools that are really switched off, read from the table the agents obey. */
async function listToolBlocks(prisma, companyId = null) {
  try {
    return await prisma.$queryRaw`
      SELECT company_id AS "companyId", tool_name AS "toolName", updated_by AS "updatedBy", updated_at AS "updatedAt"
      FROM ai.tool_controls
      WHERE blocked AND (${companyId}::text IS NULL OR company_id IN ('*', ${companyId}::text))
      ORDER BY updated_at DESC
    `;
  } catch (error) {
    console.error('[AI-INCIDENTS] tool blocks read failed:', error.message);
    return [];
  }
}

/** Real 95th percentile of the failing tools' calls. Null when nothing was measured. */
async function readToolP95(prisma, { companyIds, toolNames, since }) {
  if (!companyIds.length || !toolNames.length) return null;
  try {
    const rows = await prisma.$queryRaw`
      SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95
      FROM ai.tool_calls
      WHERE company_id = ANY(${companyIds}::text[])
        AND created_at >= ${since}
        AND replace(lower(tool_name), '.', '_') = ANY(${toolNames}::text[])
        AND latency_ms IS NOT NULL
    `;
    const p95 = rows?.[0]?.p95;
    return p95 === null || p95 === undefined ? null : Math.round(Number(p95));
  } catch (error) {
    console.error('[AI-INCIDENTS] tool latency read failed:', error.message);
    return null;
  }
}

/** The incident, if this user may act on it. Answers the request itself otherwise. */
async function loadManagedIncident(req, res, prisma) {
  const incident = await prisma.aiFailureLog.findUnique({ where: { id: req.params.id } });
  if (!incident) {
    res.status(404).json({ success: false, error: 'البلاغ غير موجود' });
    return null;
  }
  if (!canManageTools(req) || (!isSuperAdminUser(req) && incident.companyId !== req.user?.companyId)) {
    res.status(403).json({ success: false, error: 'غير مصرح بتعديل هذا البلاغ' });
    return null;
  }
  return incident;
}

/**
 * Record an AI Agent / Tool incident into the persistent ledger
 */
async function recordToolIncident({
  companyId,
  conversationId = null,
  customerId = null,
  errorType = 'TOOL_EXECUTION_FAILURE',
  errorMessage,
  toolName = null,
  toolArguments = null,
  agentId = null,
  model = null,
  latencyMs = 0,
  userMessage = null,
  category = 'SYSTEM_ERROR',
  stack = null,
}) {
  try {
    const prisma = getSharedPrismaClient();
    if (!companyId) return null;

    const structuredContext = {
      toolName: toolName || 'unknown_tool',
      arguments: toolArguments || {},
      userMessage: userMessage ? String(userMessage).slice(0, 500) : null,
      category: category || categorizeError(errorMessage),
      agentId: agentId || 'executive-assistant-agent',
      model: model || null,
      latencyMs: Number(latencyMs) || 0,
      stack: stack ? String(stack).slice(0, 1000) : null,
      resolved: false,
    };

    const incident = await prisma.aiFailureLog.create({
      data: {
        companyId: String(companyId),
        conversationId: conversationId ? String(conversationId) : null,
        customerId: customerId ? String(customerId) : null,
        errorType: String(errorType),
        errorMessage: String(errorMessage || 'Unknown tool failure').slice(0, 1000),
        context: JSON.stringify(structuredContext),
      },
    });

    return incident;
  } catch (err) {
    console.error('[AI-INCIDENTS] Failed to record incident:', err.message);
    return null;
  }
}

/**
 * Categorize error into operational failure modes (2026 Observability standard)
 */
function categorizeError(message = '') {
  const m = String(message).toLowerCase();
  if (m.includes('auth') || m.includes('token') || m.includes('unauthorized') || m.includes('401') || m.includes('forbidden') || m.includes('403') || m.includes('key')) {
    return 'AUTH_FAIL';
  }
  if (m.includes('timeout') || m.includes('timed out') || m.includes('504') || m.includes('econnreset') || m.includes('etimedout')) {
    return 'UPSTREAM_TIMEOUT';
  }
  if (m.includes('validation') || m.includes('schema') || m.includes('required') || m.includes('pydantic') || m.includes('invalid argument')) {
    return 'SCHEMA_MISMATCH';
  }
  if (m.includes('policy') || m.includes('limit') || m.includes('budget') || m.includes('exceeded') || m.includes('cap') || m.includes('permission')) {
    return 'POLICY_BLOCKED';
  }
  return 'SYSTEM_ERROR';
}

/** Adds the company name each switched-off tool belongs to. */
async function nameToolBlocks(prisma, blocks, companyMap) {
  const missing = [...new Set(blocks.map((b) => b.companyId))].filter((id) => id !== ALL_COMPANIES && !companyMap.has(id));
  const extra = missing.length
    ? await prisma.company.findMany({ where: { id: { in: missing } }, select: { id: true, name: true } })
    : [];
  const names = new Map([...companyMap, ...extra.map((c) => [c.id, c])]);
  return blocks.map((b) => ({
    companyId: b.companyId,
    companyName: b.companyId === ALL_COMPANIES ? 'كل الشركات' : names.get(b.companyId)?.name || b.companyId,
    toolName: b.toolName,
    byPlatform: String(b.updatedBy || '').startsWith('platform:'),
    updatedAt: b.updatedAt,
  }));
}

/**
 * GET /api/v1/super-admin/ai/incidents
 */
async function getIncidents(req, res) {
  try {
    const prisma = getSharedPrismaClient();
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN';
    const userCompanyId = req.user?.companyId;

    const {
      page = 1,
      limit = 30,
      timeHorizon = '24h',
      category,
      companyId,
      agentId,
      toolName,
      search,
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const take = Math.min(100, Math.max(1, parseInt(limit, 10) || 30));
    const skip = (pageNum - 1) * take;

    // Time horizon calculation
    const now = new Date();
    let since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    if (timeHorizon === '1h') since = new Date(now.getTime() - 60 * 60 * 1000);
    else if (timeHorizon === '7d') since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    else if (timeHorizon === '30d') since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const where = {
      createdAt: { gte: since },
    };

    if (isSuperAdmin) {
      if (companyId) where.companyId = String(companyId);
    } else {
      if (!userCompanyId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      where.companyId = String(userCompanyId);
    }

    const [rawLogs, totalCount] = await Promise.all([
      prisma.aiFailureLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      prisma.aiFailureLog.count({ where }),
    ]);

    // Enrich with company names
    const companyIds = [...new Set(rawLogs.map((l) => l.companyId).filter(Boolean))];
    const companies = await prisma.company.findMany({
      where: { id: { in: companyIds } },
      select: {
        id: true,
        name: true,
        logo: true,
        businessSpecialty: { select: { nameAr: true, nameEn: true } },
      },
    });
    const companyMap = new Map(companies.map((c) => [c.id, c]));

    const blocks = await listToolBlocks(prisma, isSuperAdmin ? null : String(userCompanyId));
    const blockedKeys = new Set(blocks.map((b) => `${b.companyId}|${b.toolName}`));

    // Parse and structure telemetry
    const incidents = rawLogs.map((log) => {
      let parsedContext = {};
      try {
        parsedContext = log.context ? JSON.parse(log.context) : {};
      } catch {
        parsedContext = { raw: log.context };
      }

      const comp = companyMap.get(log.companyId);
      const cat = parsedContext.category || categorizeError(log.errorMessage);

      return {
        id: log.id,
        companyId: log.companyId,
        companyName: comp?.name || `شركة #${log.companyId.slice(0, 8)}`,
        companySpecialty: comp?.businessSpecialty?.nameAr || comp?.businessSpecialty?.nameEn || null,
        conversationId: log.conversationId,
        errorType: log.errorType,
        errorMessage: log.errorMessage,
        createdAt: log.createdAt,
        category: cat,
        toolName: parsedContext.toolName || 'system_call',
        arguments: parsedContext.arguments || {},
        userMessage: parsedContext.userMessage || null,
        agentId: parsedContext.agentId || 'executive-assistant-agent',
        model: parsedContext.model || null,
        latencyMs: parsedContext.latencyMs || 0,
        stack: parsedContext.stack || null,
        resolved: Boolean(parsedContext.resolved),
        isolated: [ALL_COMPANIES, log.companyId].some((id) =>
          blockedKeys.has(`${id}|${canonicalToolName(parsedContext.toolName)}`)),
      };
    });

    // Apply in-memory secondary filters if provided
    let filteredIncidents = incidents;
    if (category && category !== 'ALL') {
      filteredIncidents = filteredIncidents.filter((i) => i.category === category);
    }
    if (agentId) {
      filteredIncidents = filteredIncidents.filter((i) => i.agentId === agentId);
    }
    if (toolName) {
      filteredIncidents = filteredIncidents.filter((i) => i.toolName.toLowerCase().includes(toolName.toLowerCase()));
    }
    if (search) {
      const q = search.toLowerCase();
      filteredIncidents = filteredIncidents.filter(
        (i) =>
          i.toolName.toLowerCase().includes(q) ||
          i.companyName.toLowerCase().includes(q) ||
          (i.errorMessage && i.errorMessage.toLowerCase().includes(q))
      );
    }

    // Telemetry Aggregate Calculations (Hard Telemetry for Cockpit Header)
    const p95Latency = await readToolP95(prisma, {
      companyIds,
      toolNames: [...new Set(incidents.map((i) => canonicalToolName(i.toolName)))],
      since,
    });

    const toolFrequencies = {};
    for (const inc of incidents) {
      toolFrequencies[inc.toolName] = (toolFrequencies[inc.toolName] || 0) + 1;
    }
    const topDegradedTools = Object.entries(toolFrequencies)
      .map(([name, count]) => ({ toolName: name, failureCount: count }))
      .sort((a, b) => b.failureCount - a.failureCount)
      .slice(0, 5);

    const categoryBreakdown = {
      AUTH_FAIL: 0,
      UPSTREAM_TIMEOUT: 0,
      SCHEMA_MISMATCH: 0,
      POLICY_BLOCKED: 0,
      SYSTEM_ERROR: 0,
    };
    for (const inc of incidents) {
      if (categoryBreakdown[inc.category] !== undefined) {
        categoryBreakdown[inc.category]++;
      } else {
        categoryBreakdown.SYSTEM_ERROR++;
      }
    }

    return res.json({
      success: true,
      data: {
        incidents: filteredIncidents,
        toolBlocks: await nameToolBlocks(prisma, blocks, companyMap),
        pagination: {
          total: totalCount,
          page: pageNum,
          limit: take,
          totalPages: Math.ceil(totalCount / take),
        },
        telemetry: {
          totalIncidents: totalCount,
          p95LatencyMs: p95Latency,
          degradedToolsCount: Object.keys(toolFrequencies).length,
          topDegradedTools,
          categoryBreakdown,
          timeHorizon,
        },
      },
    });
  } catch (error) {
    console.error('[AI-INCIDENTS] getIncidents error:', error.message);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * GET /api/v1/super-admin/ai/incidents/:id/tool-status
 * How the tool has really behaved for this company since the incident.
 */
async function getToolStatus(req, res) {
  try {
    const prisma = getSharedPrismaClient();
    const incident = await loadManagedIncident(req, res, prisma);
    if (!incident) return undefined;

    const toolName = canonicalToolName(parseContext(incident).toolName);
    const rows = await prisma.$queryRaw`
      SELECT count(*) FILTER (WHERE status = 'success')::int AS "okCount",
             count(*) FILTER (WHERE status <> 'success')::int AS "failedCount",
             max(created_at) AS "lastAt",
             (array_agg(status ORDER BY created_at DESC))[1] AS "lastStatus",
             (array_agg(error_message ORDER BY created_at DESC))[1] AS "lastError"
      FROM ai.tool_calls
      WHERE company_id = ${incident.companyId}
        AND created_at > ${incident.createdAt}
        AND replace(lower(tool_name), '.', '_') = ${toolName}
    `;
    const row = rows?.[0] || {};
    const used = Boolean(row.okCount || row.failedCount);

    return res.json({
      success: true,
      status: {
        toolName,
        state: !used ? 'unused' : row.lastStatus === 'success' ? 'working' : 'failing',
        okCount: row.okCount || 0,
        failedCount: row.failedCount || 0,
        lastAt: row.lastAt || null,
        lastError: row.lastError || null,
      },
    });
  } catch (error) {
    console.error('[AI-INCIDENTS] tool status error:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر قراءة حالة الأداة' });
  }
}

/**
 * POST /api/v1/super-admin/ai/incidents/:id/notify-tenant
 * Send direct action alert to the tenant about the broken integration
 */
async function notifyTenant(req, res) {
  try {
    const { id } = req.params;
    const { note } = req.body;
    const prisma = getSharedPrismaClient();

    const incident = await loadManagedIncident(req, res, prisma);
    if (!incident) return undefined;

    const parsedContext = parseContext(incident);
    const toolName = parsedContext.toolName || 'أداة تشغيلية';
    const category = parsedContext.category || 'SYSTEM_ERROR';

    // Find company admin user
    const companyAdmin = await prisma.user.findFirst({
      where: { companyId: incident.companyId, role: { in: ['OWNER', 'COMPANY_ADMIN', 'ADMIN'] } },
      select: { id: true, email: true, firstName: true, lastName: true },
    });

    const alertTitle = `تنبيه تكامل ذكي: تعطل استدعاء [${toolName}]`;
    const alertBody =
      note ||
      `لاحظت منصة MaxP تعذر تنفيذ الوكيل الذكي للأداة (${toolName}) في متجرك بسبب (${category}). يرجى التحقق من صحة ربط الحساب وتجديد صلاحيات المفاتيح أو مراجعة الدعم الفني.`;

    if (!companyAdmin) {
      return res.status(404).json({ success: false, error: 'الشركة دي مالهاش مدير مسجل، فالتنبيه ماتبعتش' });
    }
    await inboxNotificationService.createNotification(
      incident.companyId,
      companyAdmin.id,
      'SYSTEM_ALERT',
      alertTitle,
      alertBody,
      null,
      null,
      { incidentId: id, toolName, category }
    );

    return res.json({
      success: true,
      notifiedUser: companyAdmin.email,
      message: 'تم إرسال التنبيه التشغيلي لإدارة المتجر بنجاح.',
    });
  } catch (error) {
    console.error('[AI-INCIDENTS] notifyTenant error:', error.message);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * A stop placed by the platform team belongs to them: the company may neither lift
 * it nor take it over by stopping the tool again under its own name.
 */
async function refusedForCompany(req, res, { companyId, toolName, blocked }) {
  if (isSuperAdminUser(req)) return false;
  const blocks = await listToolBlocks(getSharedPrismaClient(), companyId);
  const own = blocks.find((b) => b.companyId === companyId && b.toolName === toolName);
  const byPlatform = String(own?.updatedBy || '').startsWith('platform:');
  if (!byPlatform && (own || blocked)) return false;
  res.status(403).json({ success: false, error: 'الأداة دي وقفها فريق المنصة، وهما اللي يرجعوها' });
  return true;
}

/** Switches a tool off or on in the ai-service, and answers with what is now true. */
async function applyToolBlock(req, res, { companyId, toolName, blocked, reason }) {
  try {
    await aiServiceAdminClient.setToolBlock(toolName, {
      company_id: companyId,
      blocked,
      reason,
      updated_by: `${isSuperAdminUser(req) ? 'platform' : 'company'}:${req.user?.id || ''}`,
    });
  } catch (error) {
    console.error('[AI-INCIDENTS] tool block failed:', error.message);
    // A bare 404 is a service without this switch yet, not an unknown tool.
    return error.statusCode === 404 && /^Tool /.test(error.message)
      ? res.status(404).json({ success: false, error: 'العطل ده مش في أداة من أدوات الوكلاء، فمفيش حاجة تتوقف' })
      : res.status(502).json({ success: false, error: 'خدمة الذكاء الاصطناعي ماردتش، وحالة الأداة زي ما هي' });
  }
  const scope = companyId === ALL_COMPANIES ? 'كل الشركات' : 'الشركة';
  return res.json({
    success: true,
    toolName,
    companyId,
    isIsolated: blocked,
    message: blocked
      ? `الأداة ${toolName} اتوقفت عن ${scope}، والوكلاء هيلتزموا خلال 30 ثانية`
      : `الأداة ${toolName} رجعت تشتغل لـ${scope}`,
  });
}

/**
 * POST /api/v1/super-admin/ai/incidents/:id/kill-switch
 * Body: { disableTool, allCompanies? } — only the platform may stop a tool for everyone.
 */
async function toggleKillSwitch(req, res) {
  try {
    const { disableTool, allCompanies } = req.body || {};
    const incident = await loadManagedIncident(req, res, getSharedPrismaClient());
    if (!incident) return undefined;
    if (allCompanies && !isSuperAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'إيقاف الأداة عن كل الشركات للسوبر أدمن بس' });
    }
    const change = {
      companyId: allCompanies ? ALL_COMPANIES : incident.companyId,
      toolName: canonicalToolName(parseContext(incident).toolName),
      blocked: Boolean(disableTool),
      reason: incident.errorMessage ? String(incident.errorMessage).slice(0, 500) : null,
    };
    if (await refusedForCompany(req, res, change)) return undefined;
    return await applyToolBlock(req, res, change);
  } catch (error) {
    console.error('[AI-INCIDENTS] kill switch error:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر تغيير حالة الأداة' });
  }
}

/**
 * POST /api/v1/super-admin/ai/tool-blocks/lift
 * Body: { toolName, companyId } — brings a tool back after its incident left the list.
 */
async function liftToolBlock(req, res) {
  try {
    if (!canManageTools(req)) {
      return res.status(403).json({ success: false, error: 'غير مصرح بتشغيل الأداة' });
    }
    const toolName = canonicalToolName(req.body?.toolName);
    const companyId = isSuperAdminUser(req) ? String(req.body?.companyId || '') : String(req.user?.companyId || '');
    if (!toolName || !companyId) {
      return res.status(400).json({ success: false, error: 'الأداة والشركة مطلوبين' });
    }
    const change = { companyId, toolName, blocked: false, reason: null };
    if (await refusedForCompany(req, res, change)) return undefined;
    return await applyToolBlock(req, res, change);
  } catch (error) {
    console.error('[AI-INCIDENTS] lift tool block error:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر تغيير حالة الأداة' });
  }
}

module.exports = {
  recordToolIncident,
  getIncidents,
  getToolStatus,
  notifyTenant,
  toggleKillSwitch,
  liftToolBlock,
};
