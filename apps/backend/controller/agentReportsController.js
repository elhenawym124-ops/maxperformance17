const { getSharedPrismaClient } = require('../services/sharedDatabase');
const crypto = require('crypto');
const { normalizeRole } = require('../middleware/rbacMiddleware');
const { validateMetrics, validateTags } = require('../services/agentReports/metricsSchema');
const {
  CSV_HEADER,
  resolveCreatedBy,
  sanitizeCreatedBy,
  parseDateBoundary,
  parseTagsFilter,
  formatReportCsv,
  formatReportCsvRow,
  formatReportMarkdown,
  collectReportChanges,
} = require('../services/agentReports/reportHelpers');

const getPrisma = () => getSharedPrismaClient();

// 🛡️ ARC-1 P6 — report type governance is company-admin only
const ADMIN_ROLES = new Set(['SUPER_ADMIN', 'COMPANY_ADMIN']);

function isCompanyAdmin(user) {
  return ADMIN_ROLES.has(normalizeRole(user?.role));
}

function isSuperAdmin(user) {
  return normalizeRole(user?.role) === 'SUPER_ADMIN';
}

function denyNonAdmin(req, res) {
  if (isCompanyAdmin(req.user)) return false;
  res.status(403).json({
    success: false,
    message: 'إدارة أنواع التقارير متاحة لمدير الشركة فقط',
  });
  return true;
}

function summarizeMetrics(metrics) {
  if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) return null;
  return {
    period: metrics.period ?? null,
    kpis: Array.isArray(metrics.kpis) ? metrics.kpis : [],
  };
}

// Default types to lazily seed per company (AR-1)
const DEFAULT_TYPES = [
  {
    slug: 'ai-update',
    name: 'إبديت الذكاء الاصطناعي',
    description: 'تقارير ونماذج الذكاء الاصطناعي',
    icon: 'sparkles',
    sortOrder: 1,
  },
  {
    slug: 'github-daily',
    name: 'الإبديت اليومي للجت هاب',
    description: 'تقارير نشاط وتحديثات مستودعات الأكواد',
    icon: 'git-commit',
    sortOrder: 2,
  },
  {
    slug: 'shipping',
    name: 'تقارير الشحن',
    description: 'تقارير عمليات الشحن والطرود اليومية',
    icon: 'truck',
    sortOrder: 3,
  },
];

/**
 * Resolves the tenant companyId from req.
 * If user is SUPER_ADMIN, allows companyId from query or body.
 */
function resolveCompanyId(req) {
  if (req.user?.role === 'SUPER_ADMIN') {
    const override = req.query?.companyId || req.body?.companyId;
    if (override && typeof override === 'string' && override.trim()) {
      return override.trim();
    }
  }
  return req.user?.companyId || null;
}

/**
 * Ensures default report types exist for the company lazily.
 */
async function ensureDefaultTypes(companyId) {
  if (!companyId) return;
  const count = await getPrisma().agentReportType.count({
    where: { companyId },
  });
  if (count === 0) {
    for (const dt of DEFAULT_TYPES) {
      await getPrisma().agentReportType.create({
        data: {
          companyId,
          slug: dt.slug,
          name: dt.name,
          description: dt.description,
          icon: dt.icon,
          sortOrder: dt.sortOrder,
          isActive: true,
        },
      }).catch((err) => {
        // Ignore potential concurrency conflict
      });
    }
  }
}

/**
 * GET /api/v1/agent-reports/types
 * List all report types with count of reports
 */
async function getTypes(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    await ensureDefaultTypes(companyId);

    const types = await getPrisma().agentReportType.findMany({
      where: { companyId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        _count: {
          select: { reports: true },
        },
      },
    });

    const data = types.map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      description: t.description,
      icon: t.icon,
      sortOrder: t.sortOrder,
      isActive: t.isActive,
      reportsCount: t._count?.reports || 0,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    }));

    return res.json({ success: true, data });
  } catch (error) {
    console.error('❌ [AgentReports] Error fetching types:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في جلب أنواع التقارير',
      error: error.message,
    });
  }
}

/**
 * POST /api/v1/agent-reports/types
 * Create new report type
 */
async function createType(req, res) {
  try {
    if (denyNonAdmin(req, res)) return;
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { name, slug, description, icon, sortOrder } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, message: 'اسم نوع التقرير مطلوب' });
    }

    const cleanSlug = (slug || name)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\u0621-\u064A-]+/g, '-')
      .replace(/^-+|-+$/g, '') || `type-${Date.now()}`;

    const existing = await getPrisma().agentReportType.findFirst({
      where: { companyId, slug: cleanSlug },
    });
    if (existing) {
      return res.status(409).json({ success: false, message: 'نوع التقرير بهذا الرمز (slug) موجود بالفعل' });
    }

    const created = await getPrisma().agentReportType.create({
      data: {
        companyId,
        name: name.trim(),
        slug: cleanSlug,
        description: description?.trim() || null,
        icon: icon?.trim() || 'file-text',
        sortOrder: Number(sortOrder) || 0,
        isActive: true,
      },
    });

    return res.status(201).json({
      success: true,
      data: {
        ...created,
        reportsCount: 0,
      },
      message: 'تم إنشاء نوع التقرير بنجاح',
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error creating type:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في إنشاء نوع التقرير',
      error: error.message,
    });
  }
}

/**
 * PATCH /api/v1/agent-reports/types/:id
 * Update report type
 */
async function updateType(req, res) {
  try {
    if (denyNonAdmin(req, res)) return;
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { id } = req.params;
    const existing = await getPrisma().agentReportType.findFirst({
      where: { id, companyId },
    });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'نوع التقرير غير موجود' });
    }

    const { name, icon, sortOrder, isActive, description } = req.body || {};
    const dataToUpdate = {};
    if (name !== undefined) dataToUpdate.name = String(name).trim();
    if (icon !== undefined) dataToUpdate.icon = String(icon).trim();
    if (description !== undefined) dataToUpdate.description = description ? String(description).trim() : null;
    if (sortOrder !== undefined) dataToUpdate.sortOrder = Number(sortOrder) || 0;
    if (isActive !== undefined) dataToUpdate.isActive = Boolean(isActive);

    const updated = await getPrisma().agentReportType.update({
      where: { id },
      data: dataToUpdate,
      include: { _count: { select: { reports: true } } },
    });

    return res.json({
      success: true,
      data: {
        ...updated,
        reportsCount: updated._count?.reports || 0,
      },
      message: 'تم تحديث نوع التقرير بنجاح',
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error updating type:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في تحديث نوع التقرير',
      error: error.message,
    });
  }
}

/**
 * DELETE /api/v1/agent-reports/types/:id
 * Delete report type (409 if has reports)
 */
async function deleteType(req, res) {
  try {
    if (denyNonAdmin(req, res)) return;
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { id } = req.params;
    const existing = await getPrisma().agentReportType.findFirst({
      where: { id, companyId },
      include: { _count: { select: { reports: true } } },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'نوع التقرير غير موجود' });
    }

    if (existing._count?.reports > 0) {
      return res.status(409).json({
        success: false,
        message: 'لا يمكن حذف نوع التقرير لوجود تقارير مرتبطة به',
      });
    }

    await getPrisma().agentReportType.delete({
      where: { id },
    });

    return res.json({ success: true, message: 'تم حذف نوع التقرير بنجاح' });
  } catch (error) {
    console.error('❌ [AgentReports] Error deleting type:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في حذف نوع التقرير',
      error: error.message,
    });
  }
}

/**
 * GET /api/v1/agent-reports/reports
 * List reports without full html
 */
async function getReports(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { typeId, q, limit = 50, offset = 0, page, from, to } = req.query || {};

    const where = { companyId };
    if (typeId && String(typeId).trim()) {
      where.typeId = String(typeId).trim();
    }

    const fromDate = parseDateBoundary(from, false);
    const toDate = parseDateBoundary(to, true);
    if (fromDate || toDate) {
      where.createdAt = {};
      if (fromDate) where.createdAt.gte = fromDate;
      if (toDate) where.createdAt.lte = toDate;
    }

    const tagList = parseTagsFilter(req.query?.tag);
    if (tagList.length > 0) {
      where.tags = { hasSome: tagList };
    }

    if (q && String(q).trim()) {
      const search = String(q).trim();
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { summary: { contains: search, mode: 'insensitive' } },
        { periodLabel: { contains: search, mode: 'insensitive' } },
        { tags: { has: search } },
      ];
    }

    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const requestedPage = Math.max(Number(page) || 0, 0);
    const requestedOffset = Math.max(Number(offset) || 0, 0);
    const skip = requestedPage > 0 ? (requestedPage - 1) * take : requestedOffset;
    const currentPage = requestedPage > 0 ? requestedPage : Math.floor(skip / take) + 1;

    const [rows, total] = await Promise.all([
      getPrisma().agentReport.findMany({
        where,
        select: {
          id: true,
          companyId: true,
          typeId: true,
          title: true,
          slug: true,
          periodLabel: true,
          summary: true,
          sizeBytes: true,
          metrics: true,
          tags: true,
          status: true,
          createdBy: true,
          createdAt: true,
          updatedAt: true,
          type: {
            select: {
              id: true,
              slug: true,
              name: true,
              icon: true,
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take,
        skip,
      }),
      getPrisma().agentReport.count({ where }),
    ]);

    const items = rows.map((row) => ({
      ...row,
      createdBy: sanitizeCreatedBy(row.createdBy),
      tags: Array.isArray(row.tags) ? row.tags : [],
      // List payload keeps only the KPI summary — full items/sources stay on the detail endpoint.
      metrics: summarizeMetrics(row.metrics),
    }));

    const totalPages = total > 0 ? Math.ceil(total / take) : 0;

    return res.json({
      success: true,
      data: {
        items,
        total,
        limit: take,
        offset: skip,
        page: currentPage,
        pagination: {
          page: currentPage,
          pageSize: take,
          total,
          totalPages,
          limit: take,
          offset: skip,
        },
      },
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error listing reports:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في جلب قائمة التقارير',
      error: error.message,
    });
  }
}

/**
 * GET /api/v1/agent-reports/reports/:id
 * Get single report metadata and html
 */
async function getReportById(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { id } = req.params;
    const report = await getPrisma().agentReport.findFirst({
      where: { id, companyId },
      include: {
        type: {
          select: {
            id: true,
            slug: true,
            name: true,
            icon: true,
          },
        },
      },
    });

    if (!report) {
      return res.status(404).json({ success: false, message: 'التقرير غير موجود' });
    }

    return res.json({
      success: true,
      data: {
        ...report,
        createdBy: sanitizeCreatedBy(report.createdBy),
        tags: Array.isArray(report.tags) ? report.tags : [],
        metrics: report.metrics ?? null,
      },
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error getting report:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في جلب التقرير',
      error: error.message,
    });
  }
}

/**
 * GET /api/v1/agent-reports/reports/:id/html
 * Returns raw text/html for direct browser view or download
 */
async function getReportHtml(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { id } = req.params;
    const report = await getPrisma().agentReport.findFirst({
      where: { id, companyId },
      select: {
        id: true,
        slug: true,
        html: true,
      },
    });

    if (!report) {
      return res.status(404).json({ success: false, message: 'التقرير غير موجود' });
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${report.slug}.html"`);
    return res.send(report.html);
  } catch (error) {
    console.error('❌ [AgentReports] Error returning HTML:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في استرجاع محتوى التقرير',
      error: error.message,
    });
  }
}

/**
 * POST /api/v1/agent-reports/reports
 * Upload/create a report
 */
async function createReport(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { typeId, typeSlug, title, periodLabel, summary, html, status, metrics, tags } =
      req.body || {};

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ success: false, message: 'عنوان التقرير مطلوب' });
    }

    if (!html || typeof html !== 'string' || !html.trim()) {
      return res.status(400).json({
        success: false,
        message: 'محتوى التقرير (HTML) مطلوب ولا يمكن أن يكون فارغاً',
      });
    }

    const sizeBytes = Buffer.byteLength(html, 'utf8');
    const MAX_BYTES = 12 * 1024 * 1024; // 12MB
    if (sizeBytes > MAX_BYTES) {
      return res.status(400).json({
        success: false,
        message: 'حجم ملف التقرير يتجاوز الحد الأقصى المسموح به (12 ميجابايت)',
      });
    }

    // 📊 ARC-1 P1 — structured metrics are mandatory; html is display-only
    const metricsCheck = validateMetrics(metrics);
    if (!metricsCheck.ok) {
      return res.status(422).json({
        success: false,
        message: 'metrics مطلوب بصيغة صحيحة',
        errors: metricsCheck.errors,
      });
    }

    const tagsCheck = validateTags(tags);
    if (!tagsCheck.ok) {
      return res.status(422).json({
        success: false,
        message: 'وسوم التقرير غير صالحة',
        errors: tagsCheck.errors,
      });
    }

    // Resolve type
    const typeWhere = { companyId };
    if (typeId) {
      typeWhere.id = String(typeId).trim();
    } else if (typeSlug) {
      typeWhere.slug = String(typeSlug).trim();
    } else {
      return res.status(400).json({
        success: false,
        message: 'نوع التقرير (typeId أو typeSlug) مطلوب',
      });
    }

    const reportType = await getPrisma().agentReportType.findFirst({
      where: typeWhere,
    });

    if (!reportType) {
      return res.status(404).json({ success: false, message: 'نوع التقرير غير موجود' });
    }

    // Generate unique slug
    const dateStr = new Date().toISOString().slice(0, 10);
    const randomHex = crypto.randomBytes(3).toString('hex');
    const slug = `${reportType.slug}-${dateStr}-${randomHex}`;

    const created = await getPrisma().agentReport.create({
      data: {
        companyId,
        typeId: reportType.id,
        title: title.trim(),
        slug,
        periodLabel: periodLabel?.trim() || null,
        summary: summary?.trim() || null,
        html,
        sizeBytes,
        metrics,
        tags: tagsCheck.tags,
        status: status || 'PUBLISHED',
        createdBy: resolveCreatedBy(req.user),
      },
      include: {
        type: {
          select: {
            id: true,
            slug: true,
            name: true,
            icon: true,
          },
        },
      },
    });

    return res.status(201).json({
      success: true,
      data: {
        ...created,
        createdBy: sanitizeCreatedBy(created.createdBy),
        tags: Array.isArray(created.tags) ? created.tags : [],
      },
      message: 'تم رفع التقرير بنجاح',
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error creating report:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في إنشاء التقرير',
      error: error.message,
    });
  }
}

/**
 * PATCH /api/v1/agent-reports/reports/:id
 * Update report metadata
 */
async function updateReport(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { id } = req.params;
    const existing = await getPrisma().agentReport.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'التقرير غير موجود' });
    }

    const { title, summary, periodLabel, typeId, status, metrics, tags } = req.body || {};

    // 🛡️ ARC-1 P6 — a published report is immutable until it is moved back to DRAFT
    // (SUPER_ADMIN may edit in place).
    const currentStatus = String(existing.status || 'PUBLISHED').toUpperCase();
    const requestedStatus = status !== undefined ? String(status).trim().toUpperCase() : null;
    if (currentStatus === 'PUBLISHED' && !isSuperAdmin(req.user) && requestedStatus !== 'DRAFT') {
      return res.status(409).json({
        success: false,
        message: 'التقرير منشور — حوّله إلى مسودة (DRAFT) قبل التعديل',
      });
    }

    const dataToUpdate = {};
    if (title !== undefined) dataToUpdate.title = String(title).trim();
    if (summary !== undefined) dataToUpdate.summary = summary ? String(summary).trim() : null;
    if (periodLabel !== undefined) dataToUpdate.periodLabel = periodLabel ? String(periodLabel).trim() : null;
    if (status !== undefined) dataToUpdate.status = String(status).trim();

    if (metrics !== undefined) {
      const metricsCheck = validateMetrics(metrics);
      if (!metricsCheck.ok) {
        return res.status(422).json({
          success: false,
          message: 'metrics مطلوب بصيغة صحيحة',
          errors: metricsCheck.errors,
        });
      }
      dataToUpdate.metrics = metrics;
    }

    if (tags !== undefined) {
      const tagsCheck = validateTags(tags);
      if (!tagsCheck.ok) {
        return res.status(422).json({
          success: false,
          message: 'وسوم التقرير غير صالحة',
          errors: tagsCheck.errors,
        });
      }
      dataToUpdate.tags = tagsCheck.tags;
    }

    if (typeId && typeId !== existing.typeId) {
      const reportType = await getPrisma().agentReportType.findFirst({
        where: { id: String(typeId).trim(), companyId },
      });
      if (!reportType) {
        return res.status(404).json({ success: false, message: 'نوع التقرير الجديد غير موجود' });
      }
      dataToUpdate.typeId = reportType.id;
    }

    const updated = await getPrisma().agentReport.update({
      where: { id },
      data: dataToUpdate,
      include: {
        type: {
          select: {
            id: true,
            slug: true,
            name: true,
            icon: true,
          },
        },
      },
    });

    return res.json({
      success: true,
      data: {
        ...updated,
        createdBy: sanitizeCreatedBy(updated?.createdBy),
        tags: Array.isArray(updated?.tags) ? updated.tags : [],
      },
      message: 'تم تحديث التقرير بنجاح',
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error updating report:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في تحديث التقرير',
      error: error.message,
    });
  }
}

/**
 * DELETE /api/v1/agent-reports/reports/:id
 * Delete report
 */
async function deleteReport(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { id } = req.params;
    const existing = await getPrisma().agentReport.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'التقرير غير موجود' });
    }

    await getPrisma().agentReport.delete({
      where: { id },
    });

    return res.json({ success: true, message: 'تم حذف التقرير بنجاح' });
  } catch (error) {
    console.error('❌ [AgentReports] Error deleting report:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في حذف التقرير',
      error: error.message,
    });
  }
}

/**
 * GET /api/v1/agent-reports/changes?from=..&to=..&limit=..
 * Cross-type change feed: structured metrics.items when present, one legacy
 * fallback entry per report that has no metrics yet.
 */
async function getChanges(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const toDate = parseDateBoundary(req.query?.to, true) || new Date();
    const fromDate =
      parseDateBoundary(req.query?.from, false) ||
      new Date(toDate.getTime() - 7 * 24 * 60 * 60 * 1000);
    const limit = Math.min(Math.max(Number(req.query?.limit) || 50, 1), 200);

    const where = { companyId, createdAt: { gte: fromDate, lte: toDate } };
    const typeId = req.query?.typeId;
    if (typeId && String(typeId).trim()) {
      where.typeId = String(typeId).trim();
    }

    const reports = await getPrisma().agentReport.findMany({
      where,
      select: {
        id: true,
        title: true,
        summary: true,
        metrics: true,
        createdAt: true,
        type: { select: { slug: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 500,
    });

    const result = collectReportChanges(reports || [], { fromDate, toDate, limit });

    return res.json({
      success: true,
      data: result,
      items: result.items,
      totals: result.totals,
      range: result.range,
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error building changes feed:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في جلب أهم التغييرات',
      error: error.message,
    });
  }
}

const EXPORT_SELECT = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  periodLabel: true,
  status: true,
  metrics: true,
  tags: true,
  createdBy: true,
  createdAt: true,
  type: { select: { id: true, slug: true, name: true } },
};

function safeFilenamePart(value, fallback = 'report') {
  const cleaned = String(value || '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

/**
 * GET /api/v1/agent-reports/reports/:id/export?format=csv|md|png|pdf
 * `:id = all` exports every report matching the same list filters (csv|md only).
 */
async function exportReport(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const format = String(req.query?.format || 'csv')
      .trim()
      .toLowerCase();
    if (!['csv', 'md', 'png', 'pdf'].includes(format)) {
      return res.status(400).json({
        success: false,
        message: 'صيغة التصدير غير مدعومة — استخدم csv أو md أو png أو pdf',
      });
    }

    const { id } = req.params;
    const isCollection = id === 'all';

    if (isCollection && (format === 'png' || format === 'pdf')) {
      return res.status(400).json({
        success: false,
        message: 'التصدير البصري (PNG / PDF) متاح لتقرير واحد محدد فقط',
      });
    }

    if (format === 'png' || format === 'pdf') {
      const prisma = getPrisma();
      const report = await prisma.agentReport.findFirst({
        where: { id, companyId },
        include: { type: { select: { id: true, slug: true, name: true } } },
      });
      if (!report) {
        return res.status(404).json({ success: false, message: 'التقرير غير موجود' });
      }
      const company = prisma?.company?.findUnique
        ? await prisma.company
            .findUnique({
              where: { id: companyId },
              select: { id: true, name: true, currency: true, timezone: true },
            })
            .catch(() => null)
        : null;

      const {
        extractReportSpecFromAgentReport,
        renderReportVisualPng,
        renderReportVisualPdf,
      } = require('../services/agentReports/reportVisualExportService');

      const spec = extractReportSpecFromAgentReport(report, company || {});
      const buffer =
        format === 'png' ? await renderReportVisualPng(spec) : await renderReportVisualPdf(spec);
      const filenameBase = `agent-report-${safeFilenamePart(report.slug, report.id)}`;

      res.setHeader('Content-Type', format === 'png' ? 'image/png' : 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.${format}"`);
      return res.send(buffer);
    }

    let reports;
    let filenameBase;

    if (isCollection) {
      const where = { companyId };
      const fromDate = parseDateBoundary(req.query?.from, false);
      const toDate = parseDateBoundary(req.query?.to, true);
      if (fromDate || toDate) {
        where.createdAt = {};
        if (fromDate) where.createdAt.gte = fromDate;
        if (toDate) where.createdAt.lte = toDate;
      }
      const typeId = req.query?.typeId;
      if (typeId && String(typeId).trim()) where.typeId = String(typeId).trim();
      const tagList = parseTagsFilter(req.query?.tag);
      if (tagList.length > 0) where.tags = { hasSome: tagList };

      reports = await getPrisma().agentReport.findMany({
        where,
        select: EXPORT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500,
      });
      filenameBase = 'agent-reports';
    } else {
      const report = await getPrisma().agentReport.findFirst({
        where: { id, companyId },
        select: EXPORT_SELECT,
      });
      if (!report) {
        return res.status(404).json({ success: false, message: 'التقرير غير موجود' });
      }
      reports = [report];
      filenameBase = `agent-report-${safeFilenamePart(report.slug, report.id)}`;
    }

    const safeReports = (reports || []).map((report) => ({
      ...report,
      createdBy: sanitizeCreatedBy(report.createdBy),
    }));

    const body =
      format === 'csv'
        ? [CSV_HEADER, ...safeReports.map((report) => formatReportCsvRow(report))].join('\n')
        : safeReports.map((report) => formatReportMarkdown(report)).join('\n\n---\n\n');

    res.setHeader(
      'Content-Type',
      format === 'csv' ? 'text/csv; charset=utf-8' : 'text/markdown; charset=utf-8',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filenameBase}.${format}"`,
    );
    return res.send(body);
  } catch (error) {
    console.error('❌ [AgentReports] Error exporting report:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في تصدير التقرير',
      error: error.message,
    });
  }
}

/**
 * GET /api/v1/agent-reports/runs?typeSlug=&limit=&offset=
 * ARC-1 P3 — execution history of the daily cycle (same guards as the rest, no super admin).
 */
async function getRuns(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const where = { companyId };
    const typeSlug = req.query?.typeSlug;
    if (typeSlug && String(typeSlug).trim()) {
      where.typeSlug = String(typeSlug).trim();
    }
    const status = req.query?.status;
    if (status && String(status).trim()) {
      where.status = String(status).trim().toUpperCase();
    }

    const take = Math.min(Math.max(Number(req.query?.limit) || 20, 1), 100);
    const skip = Math.max(Number(req.query?.offset) || 0, 0);

    const [items, total] = await Promise.all([
      getPrisma().agentReportRun.findMany({
        where,
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        take,
        skip,
      }),
      getPrisma().agentReportRun.count({ where }),
    ]);

    const pagination = {
      page: Math.floor(skip / take) + 1,
      pageSize: take,
      total,
      totalPages: total > 0 ? Math.ceil(total / take) : 0,
      limit: take,
      offset: skip,
    };

    return res.json({
      success: true,
      items,
      total,
      pagination,
      data: { items, total, pagination },
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error listing runs:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في جلب تشغيلات التقارير',
      error: error.message,
    });
  }
}

/**
 * POST /api/v1/agent-reports/runs/trigger — COMPANY_ADMIN only.
 * Runs a single report type now (also the entry point for external generators).
 */
async function triggerRun(req, res) {
  try {
    if (!isCompanyAdmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'تشغيل التقارير متاح لمدير الشركة فقط',
      });
    }

    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { typeSlug, from, to } = req.body || {};
    const slug = typeof typeSlug === 'string' ? typeSlug.trim() : '';
    if (!slug) {
      return res.status(400).json({ success: false, message: 'typeSlug مطلوب' });
    }

    const { getGenerator } = require('../services/agentReports/generators');
    if (!getGenerator(slug)) {
      return res.status(404).json({ success: false, message: 'نوع التقرير غير معروف' });
    }

    const { runType } = require('../services/agentReports/runCoordinator');
    const result = await runType({
      companyId,
      typeSlug: slug,
      from: from || null,
      to: to || null,
      trigger: 'manual',
    });

    return res.json({
      success: true,
      data: result,
      message:
        result.status === 'SKIPPED'
          ? 'المولّد غير مفعّل — تم تسجيل التشغيل كـSKIPPED'
          : 'تم تنفيذ التشغيل',
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error triggering run:', error);
    return res.status(500).json({
      success: false,
      message: 'فشل في تشغيل دورة التقارير',
      error: error.message,
    });
  }
}

/**
 * POST /api/v1/agent-reports/backfill — COMPANY_ADMIN only.
 * ARC-1 P4 — derives `metrics` from legacy html (max 10 reports per call).
 */
async function backfillReports(req, res) {
  try {
    if (!isCompanyAdmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'إعادة احتساب المؤشرات متاحة لمدير الشركة فقط',
      });
    }

    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const { typeSlug, from, to, limit } = req.body || {};
    const { backfillMetrics } = require('../services/agentReports/backfillMetrics');

    const result = await backfillMetrics({
      companyId,
      typeSlug: typeSlug ? String(typeSlug).trim() : undefined,
      from: from ? String(from).trim() : undefined,
      to: to ? String(to).trim() : undefined,
      limit: limit !== undefined ? limit : undefined,
    });

    return res.json({
      success: true,
      data: result,
      message: `تم احتساب المؤشرات لـ${result.updated} تقرير — متبقي ${result.remaining}`,
    });
  } catch (error) {
    console.error('❌ [AgentReports] Error running metrics backfill:', error);
    return res.status(400).json({
      success: false,
      message: 'فشل في تنفيذ إعادة احتساب المؤشرات',
      error: error.message,
    });
  }
}

/**
 * POST /api/v1/agent-reports/reports/:id/share
 * Render PNG/PDF for a saved report and share it to merchant inbox and/or WhatsApp.
 */
async function shareReport(req, res) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }
    const { id } = req.params;
    const { format = 'both', shareToInbox = true, whatsappPhone = null } = req.body || {};
    const { exportAndShareReport } = require('../services/agentReports/reportVisualExportService');

    const result = await exportAndShareReport({
      companyId,
      reportId: id,
      format,
      shareToInbox: Boolean(shareToInbox),
      whatsappPhone,
      req,
    });

    return res.json({
      success: true,
      data: {
        pngUrl: result.pngUrl,
        pdfUrl: result.pdfUrl,
        pngRelativeUrl: result.pngRelativeUrl,
        pdfRelativeUrl: result.pdfRelativeUrl,
        sharedInbox: result.sharedInbox,
        whatsapp: result.whatsapp,
        generatedAt: result.generatedAt,
      },
    });
  } catch (error) {
    const status = error.statusCode || 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'فشل في مشاركة التقرير',
    });
  }
}

module.exports = {
  getTypes,
  createType,
  updateType,
  deleteType,
  getReports,
  getReportById,
  getReportHtml,
  createReport,
  updateReport,
  deleteReport,
  getChanges,
  exportReport,
  shareReport,
  getRuns,
  triggerRun,
  backfillReports,
  resolveCompanyId,
  ensureDefaultTypes,
};
