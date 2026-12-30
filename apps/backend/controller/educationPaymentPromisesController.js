/**
 * Education payment promises (وعود السداد)
 * Ops registers a guardian's promise to pay an amount by a date for an
 * enrollment or a group membership, then marks it kept / broken / cancelled.
 */
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { logEducationEvent } = require('../services/educationAuditService');

const STATUSES = ['OPEN', 'KEPT', 'BROKEN', 'CANCELLED'];
const getCompanyId = (req) => req.user?.effectiveCompanyId || req.user?.companyId || null;
const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

let tableReady = false;
const ensurePromiseTable = async (prisma) => {
  if (tableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "education_payment_promises" (
      "id" TEXT PRIMARY KEY,
      "companyId" TEXT NOT NULL,
      "studentId" TEXT,
      "studentName" TEXT,
      "enrollmentId" TEXT,
      "groupMemberId" TEXT,
      "amount" DOUBLE PRECISION NOT NULL,
      "promisedDate" TIMESTAMP WITH TIME ZONE NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'OPEN',
      "notes" TEXT,
      "createdById" TEXT,
      "createdByName" TEXT,
      "resolvedAt" TIMESTAMP WITH TIME ZONE,
      "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    )
  `);
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "idx_edu_promise_company_status" ON "education_payment_promises"("companyId","status")`
  );
  tableReady = true;
};

const actorName = (user) =>
  user?.name ||
  [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
  user?.email ||
  null;

const listPromises = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const rawStatus = String(req.query.status || 'OPEN').toUpperCase();
    if (rawStatus !== 'ALL' && !STATUSES.includes(rawStatus)) {
      return res.status(400).json({ success: false, error: 'حالة وعد السداد غير صالحة' });
    }

    const prisma = getSharedPrismaClient();
    await ensurePromiseTable(prisma);

    const where = { companyId };
    if (rawStatus !== 'ALL') where.status = rawStatus;
    const rows = await prisma.educationPaymentPromise.findMany({
      where,
      orderBy: { promisedDate: 'asc' },
      take: 300,
    });
    const todayMs = startOfToday().getTime();
    const data = (rows || []).map((row) => ({
      ...row,
      isOverdue: row.status === 'OPEN' && new Date(row.promisedDate).getTime() < todayMs,
    }));
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Error listing payment promises:', error);
    return res.status(500).json({ success: false, error: 'تعذر جلب وعود السداد' });
  }
};

const createPromise = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const body = req.body || {};
    const enrollmentId = body.enrollmentId ? String(body.enrollmentId).trim() : null;
    const groupMemberId = body.groupMemberId ? String(body.groupMemberId).trim() : null;
    const amount = money(body.amount);
    if (!amount || amount <= 0) return res.status(400).json({ success: false, error: 'المبلغ غير صحيح' });
    if (Boolean(enrollmentId) === Boolean(groupMemberId)) {
      return res.status(400).json({ success: false, error: 'حدد الاشتراك أو عضوية المجموعة (واحد فقط)' });
    }
    const promisedDate = body.promisedDate ? new Date(body.promisedDate) : null;
    if (!promisedDate || Number.isNaN(promisedDate.getTime())) {
      return res.status(400).json({ success: false, error: 'تاريخ الوعد غير صالح' });
    }

    const prisma = getSharedPrismaClient();
    await ensurePromiseTable(prisma);

    let studentId = null;
    let studentName = '';
    if (enrollmentId) {
      const enrollment = await prisma.educationEnrollment.findFirst({
        where: { id: enrollmentId, companyId, isActive: true },
        include: { student: { select: { id: true, firstName: true, lastName: true } } },
      });
      if (!enrollment) return res.status(404).json({ success: false, error: 'الاشتراك غير موجود' });
      studentId = enrollment.studentId;
      studentName = `${enrollment.student?.firstName || ''} ${enrollment.student?.lastName || ''}`.trim();
    } else {
      const member = await prisma.educationGroupMember.findFirst({
        where: { id: groupMemberId, companyId, status: 'ACTIVE' },
      });
      if (!member) return res.status(404).json({ success: false, error: 'عضوية المجموعة غير موجودة' });
      const student = await prisma.educationStudent.findFirst({
        where: { id: member.studentId, companyId },
        select: { id: true, firstName: true, lastName: true },
      });
      if (!student) return res.status(404).json({ success: false, error: 'الطالب غير موجود' });
      studentId = student.id;
      studentName = `${student.firstName || ''} ${student.lastName || ''}`.trim();
    }

    const created = await prisma.educationPaymentPromise.create({
      data: {
        companyId,
        studentId,
        studentName,
        enrollmentId,
        groupMemberId,
        amount,
        promisedDate,
        status: 'OPEN',
        notes: body.notes ? String(body.notes).trim() : null,
        createdById: req.user?.id || null,
        createdByName: actorName(req.user),
      },
    });

    logEducationEvent({
      companyId,
      action: 'CREATE_PAYMENT_PROMISE',
      entityType: 'PAYMENT_PROMISE',
      entityId: created.id,
      entityName: studentName,
      description: `تم تسجيل وعد سداد بمبلغ ${amount} للطالب ${studentName}`,
      details: { enrollmentId, groupMemberId, amount, promisedDate },
      severity: 'LOW',
      req,
    }).catch(() => {});

    return res.status(201).json({ success: true, data: created, message: 'تم تسجيل وعد السداد' });
  } catch (error) {
    console.error('Error creating payment promise:', error);
    return res.status(500).json({ success: false, error: 'تعذر تسجيل وعد السداد' });
  }
};

const updatePromiseStatus = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const status = String(req.body?.status || '').toUpperCase();
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: 'حالة وعد السداد غير صالحة' });
    }

    const prisma = getSharedPrismaClient();
    await ensurePromiseTable(prisma);

    const promise = await prisma.educationPaymentPromise.findFirst({ where: { id, companyId } });
    if (!promise) return res.status(404).json({ success: false, error: 'وعد السداد غير موجود' });

    const updated = await prisma.educationPaymentPromise.update({
      where: { id: promise.id },
      data: { status, resolvedAt: status === 'OPEN' ? null : new Date() },
    });

    logEducationEvent({
      companyId,
      action: 'UPDATE_PAYMENT_PROMISE',
      entityType: 'PAYMENT_PROMISE',
      entityId: promise.id,
      entityName: promise.studentName || '',
      description: `تم تحديث حالة وعد السداد إلى ${status} للطالب ${promise.studentName || ''}`.trim(),
      details: { from: promise.status, to: status },
      severity: 'LOW',
      req,
    }).catch(() => {});

    return res.json({ success: true, data: updated, message: 'تم تحديث وعد السداد' });
  } catch (error) {
    console.error('Error updating payment promise:', error);
    return res.status(500).json({ success: false, error: 'تعذر تحديث وعد السداد' });
  }
};

module.exports = { listPromises, createPromise, updatePromiseStatus };
