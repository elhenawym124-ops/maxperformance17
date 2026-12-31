/**
 * Operational issues log (شكاوى وملاحظات الأوبريشن)
 * Lightweight per-tenant list staff can use for guardian complaints,
 * maintenance notes and follow-up items, with open/resolved states.
 */
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { logEducationEvent } = require('../services/educationAuditService');

const CATEGORIES = ['COMPLAINT', 'NOTE', 'MAINTENANCE', 'OTHER'];
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH'];
const STATUSES = ['OPEN', 'RESOLVED'];
const getCompanyId = (req) => req.user?.effectiveCompanyId || req.user?.companyId || null;

const actorName = (user) =>
  user?.name ||
  [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
  user?.email ||
  null;

let tableReady = false;
const ensureIssueTable = async (prisma) => {
  if (tableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "education_ops_issues" (
      "id" TEXT PRIMARY KEY,
      "companyId" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "description" TEXT,
      "category" TEXT NOT NULL DEFAULT 'NOTE',
      "severity" TEXT NOT NULL DEFAULT 'MEDIUM',
      "status" TEXT NOT NULL DEFAULT 'OPEN',
      "studentId" TEXT,
      "studentName" TEXT,
      "phone" TEXT,
      "dueDate" TIMESTAMP WITH TIME ZONE,
      "resolutionNote" TEXT,
      "createdById" TEXT,
      "createdByName" TEXT,
      "resolvedAt" TIMESTAMP WITH TIME ZONE,
      "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    )
  `);
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "education_ops_issues" ADD COLUMN IF NOT EXISTS "studentId" TEXT`
  );
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "idx_edu_ops_issue_company_status" ON "education_ops_issues"("companyId","status")`
  );
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "idx_edu_ops_issue_company_student" ON "education_ops_issues"("companyId","studentId")`
  );
  tableReady = true;
};

const listIssues = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const rawStatus = String(req.query.status || 'OPEN').toUpperCase();
    if (rawStatus !== 'ALL' && !STATUSES.includes(rawStatus)) {
      return res.status(400).json({ success: false, error: 'حالة الملاحظة غير صالحة' });
    }
    const prisma = getSharedPrismaClient();
    await ensureIssueTable(prisma);
    const studentId = String(req.query.studentId || '').trim();
    const where = { companyId };
    if (rawStatus !== 'ALL') where.status = rawStatus;
    if (studentId) where.studentId = studentId;
    const rows = await prisma.educationOpsIssue.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return res.json({ success: true, data: rows || [] });
  } catch (error) {
    console.error('Error listing ops issues:', error);
    return res.status(500).json({ success: false, error: 'تعذر جلب الشكاوى والملاحظات' });
  }
};

const createIssue = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const body = req.body || {};
    const title = String(body.title || '').trim();
    if (!title) return res.status(400).json({ success: false, error: 'العنوان مطلوب' });
    if (title.length > 200) return res.status(400).json({ success: false, error: 'العنوان طويل جدًا' });

    const category = String(body.category || 'NOTE').toUpperCase();
    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, error: 'نوع الملاحظة غير صالح' });
    }
    const severity = String(body.severity || 'MEDIUM').toUpperCase();
    if (!SEVERITIES.includes(severity)) {
      return res.status(400).json({ success: false, error: 'الأهمية غير صالحة' });
    }
    let dueDate = null;
    if (body.dueDate) {
      dueDate = new Date(body.dueDate);
      if (Number.isNaN(dueDate.getTime())) {
        return res.status(400).json({ success: false, error: 'تاريخ الاستحقاق غير صالح' });
      }
    }

    const studentId = body.studentId ? String(body.studentId).trim() : '';
    const prisma = getSharedPrismaClient();
    let linkedStudent = null;
    if (studentId) {
      linkedStudent = await prisma.educationStudent.findFirst({
        where: { id: studentId, companyId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          customer: { select: { phone: true } },
        },
      });
      if (!linkedStudent) {
        return res.status(400).json({ success: false, error: 'الطالب غير موجود' });
      }
    }
    await ensureIssueTable(prisma);
    const resolvedStudentName = linkedStudent
      ? [linkedStudent.firstName, linkedStudent.lastName].filter(Boolean).join(' ').trim()
      : body.studentName
        ? String(body.studentName).trim()
        : '';
    const resolvedPhone = linkedStudent
      ? linkedStudent.phone || linkedStudent.customer?.phone || ''
      : body.phone
        ? String(body.phone).trim()
        : '';
    const created = await prisma.educationOpsIssue.create({
      data: {
        companyId,
        title,
        description: body.description ? String(body.description).trim() : null,
        category,
        severity,
        status: 'OPEN',
        studentId: linkedStudent?.id || null,
        studentName: resolvedStudentName || null,
        phone: resolvedPhone || null,
        dueDate,
        createdById: req.user?.id || null,
        createdByName: actorName(req.user),
      },
    });
    logEducationEvent({
      companyId,
      action: 'CREATE_OPS_ISSUE',
      entityType: 'OPS_ISSUE',
      entityId: created.id,
      entityName: title,
      description: `تم تسجيل ملاحظة/شكوى: ${title}`,
      details: { category, severity, studentId: linkedStudent?.id || undefined },
      severity: severity === 'HIGH' ? 'HIGH' : 'LOW',
      req,
    }).catch(() => {});
    return res.status(201).json({ success: true, data: created, message: 'تم تسجيل الملاحظة' });
  } catch (error) {
    console.error('Error creating ops issue:', error);
    return res.status(500).json({ success: false, error: 'تعذر تسجيل الملاحظة' });
  }
};

const updateIssue = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { id } = req.params;
    const body = req.body || {};
    const data = {};
    if (body.status !== undefined) {
      const status = String(body.status).toUpperCase();
      if (!STATUSES.includes(status)) {
        return res.status(400).json({ success: false, error: 'حالة الملاحظة غير صالحة' });
      }
      data.status = status;
      data.resolvedAt = status === 'RESOLVED' ? new Date() : null;
    }
    if (body.resolutionNote !== undefined) {
      data.resolutionNote = body.resolutionNote ? String(body.resolutionNote).trim() : null;
    }
    if (Object.keys(data).length === 0) {
      return res.status(400).json({ success: false, error: 'لا يوجد تحديث' });
    }

    const prisma = getSharedPrismaClient();
    await ensureIssueTable(prisma);
    const issue = await prisma.educationOpsIssue.findFirst({ where: { id, companyId } });
    if (!issue) return res.status(404).json({ success: false, error: 'الملاحظة غير موجودة' });
    const updated = await prisma.educationOpsIssue.update({ where: { id: issue.id }, data });
    logEducationEvent({
      companyId,
      action: 'UPDATE_OPS_ISSUE',
      entityType: 'OPS_ISSUE',
      entityId: issue.id,
      entityName: issue.title,
      description: `تم تحديث ملاحظة/شكوى: ${issue.title}`,
      details: data,
      severity: 'LOW',
      req,
    }).catch(() => {});
    return res.json({ success: true, data: updated, message: 'تم تحديث الملاحظة' });
  } catch (error) {
    console.error('Error updating ops issue:', error);
    return res.status(500).json({ success: false, error: 'تعذر تحديث الملاحظة' });
  }
};

module.exports = { listIssues, createIssue, updateIssue };
