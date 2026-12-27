const { getSharedPrismaClient } = require('../services/sharedDatabase');
const inboxNotificationService = require('../services/inboxNotificationService');
const aiServiceAdminClient = require('../services/aiServiceAdminClient');
const { CUSTOMER_REPLY_FAILED, listFailures, findFailure, recordToolIncident } = require('../services/aiIncidentsService');

const ALL_COMPANIES = '*';
const HOURS = { '1h': 1, '24h': 24, '7d': 7 * 24, '30d': 30 * 24 };
const COMPANY_ADMIN_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER']);

const isSuperAdminUser = (req) => req.user?.role === 'SUPER_ADMIN';
const canManageTools = (req) =>
  isSuperAdminUser(req) || COMPANY_ADMIN_ROLES.has(String(req.user?.role || '').toUpperCase());

/** The name agents know a tool by, whichever way it was written down. */
const canonicalToolName = (name) => String(name || '').trim().replace(/\./g, '_').toLowerCase();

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
async function readToolP95(prisma, { companyId, toolNames, hours }) {
  if (!toolNames.length) return null;
  try {
    const rows = await prisma.$queryRaw`
      SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95
      FROM ai.tool_calls
      WHERE (${companyId}::text IS NULL OR company_id = ${companyId}::text)
        AND created_at >= now() - make_interval(hours => ${hours}::int)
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
async function loadManagedIncident(req, res) {
  const incident = await findFailure(req.params.id);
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

/** Adds the company name each switched-off tool belongs to. */
async function nameToolBlocks(prisma, blocks) {
  const ids = [...new Set(blocks.map((b) => b.companyId))].filter((id) => id !== ALL_COMPANIES);
  const companies = ids.length
    ? await prisma.company.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const names = new Map(companies.map((c) => [c.id, c.name]));
  return blocks.map((b) => ({
    companyId: b.companyId,
    companyName: b.companyId === ALL_COMPANIES ? 'كل الشركات' : names.get(b.companyId) || b.companyId,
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
    const isSuperAdmin = isSuperAdminUser(req);
    const { page = 1, limit = 30, timeHorizon = '24h', category, channel, companyId, search } = req.query;
    const company = isSuperAdmin ? (companyId ? String(companyId) : null) : req.user?.companyId || null;
    if (!isSuperAdmin && !company) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const take = Math.min(300, Math.max(1, parseInt(limit, 10) || 30));
    const hours = HOURS[timeHorizon] || HOURS['24h'];

    const [found, blocks] = await Promise.all([
      listFailures({
        hours,
        companyId: company,
        // What customers asked for is for the people who run the company, not for every employee.
        customerChannels: canManageTools(req),
        category: category && category !== 'ALL' ? String(category) : null,
        channel: channel && channel !== 'ALL' ? String(channel) : null,
        search: search ? String(search).trim().slice(0, 100) || null : null,
        take,
        skip: (pageNum - 1) * take,
      }),
      listToolBlocks(prisma, company),
    ]);
    const blockedKeys = new Set(blocks.map((b) => `${b.companyId}|${b.toolName}`));

    const [toolBlocks, p95LatencyMs] = await Promise.all([
      nameToolBlocks(prisma, blocks),
      readToolP95(prisma, { companyId: company, toolNames: found.tools.map((t) => t.toolName), hours }),
    ]);

    return res.json({
      success: true,
      data: {
        incidents: found.incidents.map(({ tool, ...incident }) => ({
          ...incident,
          isolated: [ALL_COMPANIES, incident.companyId].some((id) => blockedKeys.has(`${id}|${tool}`)),
        })),
        toolBlocks,
        pagination: { total: found.listed, page: pageNum, limit: take, totalPages: Math.ceil(found.listed / take) },
        telemetry: {
          totalIncidents: found.faults,
          p95LatencyMs,
          degradedToolsCount: found.tools.length,
          topDegradedTools: found.tools.slice(0, 5),
          categoryBreakdown: found.categories,
          channelBreakdown: found.channels,
          timeHorizon,
        },
      },
    });
  } catch (error) {
    console.error('[AI-INCIDENTS] getIncidents error:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر تحميل الأعطال' });
  }
}

/**
 * GET /api/v1/super-admin/ai/incidents/:id/tool-status
 * How the tool has really behaved for this company since the incident.
 */
async function getToolStatus(req, res) {
  try {
    const prisma = getSharedPrismaClient();
    const incident = await loadManagedIncident(req, res);
    if (!incident) return undefined;

    const toolName = canonicalToolName(incident.toolName);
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

    const incident = await loadManagedIncident(req, res);
    if (!incident) return undefined;

    const replyFailed = incident.errorType === CUSTOMER_REPLY_FAILED;
    const toolName = incident.toolName || 'أداة تشغيلية';

    // Find company admin user
    const companyAdmin = await prisma.user.findFirst({
      where: { companyId: incident.companyId, role: { in: ['OWNER', 'COMPANY_ADMIN', 'ADMIN'] } },
      select: { id: true, email: true, firstName: true, lastName: true },
    });

    const alertTitle = replyFailed ? 'عميل ماوصلهوش رد من الوكيل' : `تنبيه تكامل ذكي: تعطل استدعاء [${toolName}]`;
    const alertBody =
      note ||
      (replyFailed
        ? 'الوكيل ماقدرش يرد على عميل. راجع المحادثات اللي محتاجة متابعة في صندوق الرسائل.'
        : `لاحظت منصة MaxP تعذر تنفيذ الوكيل الذكي للأداة (${toolName}) في متجرك. يرجى التحقق من صحة ربط الحساب وتجديد صلاحيات المفاتيح أو مراجعة الدعم الفني.`);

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
      { incidentId: id, toolName }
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
    const incident = await loadManagedIncident(req, res);
    if (!incident) return undefined;
    if (allCompanies && !isSuperAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'إيقاف الأداة عن كل الشركات للسوبر أدمن بس' });
    }
    const change = {
      companyId: allCompanies ? ALL_COMPANIES : incident.companyId,
      toolName: canonicalToolName(incident.toolName),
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
