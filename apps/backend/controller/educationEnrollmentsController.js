const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { logEducationEvent } = require('../services/educationAuditService');
const { getSingularTeacherLabel } = require('../services/educationLabelService');
const educationNotificationService = require('../services/educationNotificationService');
const { settleInstallments, installmentDue, carriedTotal, renewTerm } = require('../services/educationInstallments');

const ALLOWED_PAYMENT_STATUSES = ['PENDING', 'COMPLETED', 'PARTIALLY_PAID', 'FAILED', 'REFUNDED'];

const normalizePaymentStatus = (status, fallback = 'PENDING') => {
  if (!status) return fallback;
  const upper = String(status).toUpperCase();
  if (upper === 'PAID') return 'COMPLETED';
  if (ALLOWED_PAYMENT_STATUSES.includes(upper)) return upper;
  return fallback;
};

const nextEducationPaymentNumber = async (db, companyId, date = new Date()) => {
  const prefix = `EDU-PAY-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}-`;
  const last = await db.educationPayment.findFirst({
    where: { companyId, paymentNumber: { startsWith: prefix } },
    orderBy: { paymentNumber: 'desc' },
    select: { paymentNumber: true },
  });
  let seq = 1;
  if (last?.paymentNumber) {
    const parsed = parseInt(String(last.paymentNumber).split('-').pop(), 10);
    if (!Number.isNaN(parsed)) seq = parsed + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
};

/**
 * كل تحصيل تعليمي لازم يظهر في دفتر المدفوعات (education_payments)،
 * وإلا تقارير الحسابات والتسوية تطلع فاضية رغم إن الفلوس اتقبضت.
 */
const createEducationLedgerEntry = async (db, payload) => {
  const now = payload.paidAt || new Date();
  const paymentNumber = await nextEducationPaymentNumber(db, payload.companyId, now);
  return db.educationPayment.create({
    data: {
      companyId: payload.companyId,
      paymentNumber,
      receiptNumber: paymentNumber.replace('EDU-PAY-', 'RCP-'),
      studentId: payload.studentId || null,
      enrollmentId: payload.enrollmentId || null,
      groupId: payload.groupId || null,
      groupMemberId: payload.groupMemberId || null,
      branchId: payload.branchId || null,
      packageId: payload.packageId || null,
      studentName: payload.studentName || null,
      amount: payload.amount,
      method: payload.method || 'CASH',
      status: 'COMPLETED',
      source: payload.source || 'ADMIN',
      notes: payload.notes || null,
      paidAt: now,
      cashierId: payload.cashierId || null,
      cashierName: payload.cashierName || null,
    },
  });
};

/**
 * تقرير التجديدات + الإيراد الشهري المتكرر (MRR) + الاشتراكات اللي بتنتهي قريب
 * GET /api/education/enrollments/renewals-report?months=6
 */
const renewalsReport = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    const months = Math.min(24, Math.max(1, parseInt(req.query.months, 10) || 6));
    const since = new Date();
    since.setMonth(since.getMonth() - (months - 1));
    since.setDate(1);
    since.setHours(0, 0, 0, 0);

    const payments = await prisma.educationPayment.findMany({
      where: { companyId, status: 'COMPLETED', source: 'RENEWAL', paidAt: { gte: since } },
      select: { amount: true, paidAt: true },
    });

    const buckets = new Map();
    for (let i = 0; i < months; i += 1) {
      const d = new Date(since);
      d.setMonth(d.getMonth() + i);
      buckets.set(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, { month: null, count: 0, amount: 0 });
    }
    buckets.forEach((_, key) => { buckets.get(key).month = key; });

    let totalRenewals = 0;
    let totalAmount = 0;
    for (const p of payments) {
      const d = new Date(p.paidAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const bucket = buckets.get(key);
      if (bucket) { bucket.count += 1; bucket.amount += Number(p.amount) || 0; }
      totalRenewals += 1;
      totalAmount += Number(p.amount) || 0;
    }

    // MRR: قيمة الاشتراك مقسومة على مدة الليفل، لكل اشتراك نشط
    const active = await prisma.$queryRawUnsafe(`
      SELECT COALESCE(p."durationMonths", 1) AS months,
             COALESCE(e."finalAmount", p.price, 0)::float AS price,
             e.installments
      FROM education_enrollments e
      JOIN education_packages p ON p.id = e."packageId"
      WHERE e."companyId" = $1 AND e."isActive" = true
    `, companyId);
    const mrr = Math.round(active.reduce((sum, row) => {
      const m = Number(row.months) > 0 ? Number(row.months) : 1;
      return sum + Math.max(0, (Number(row.price) || 0) - carriedTotal(row.installments)) / m;
    }, 0));

    // اشتراكات تنتهي خلال 7 أيام (نفس نافذة تذكير الواتساب)
    const soon = await prisma.$queryRawUnsafe(`
      SELECT count(*)::int AS c
      FROM education_enrollments
      WHERE "companyId" = $1 AND "isActive" = true AND "expiresAt" IS NOT NULL
        AND "expiresAt" >= NOW() AND "expiresAt" <= NOW() + interval '7 days'
    `, companyId);

    const missingExpiry = await prisma.$queryRawUnsafe(`
      SELECT count(*)::int AS c FROM education_enrollments
      WHERE "companyId" = $1 AND "isActive" = true AND "expiresAt" IS NULL
    `, companyId);

    res.json({
      success: true,
      data: {
        months,
        totals: { renewals: totalRenewals, amount: totalAmount },
        monthly: [...buckets.values()],
        mrr,
        activeSubscriptions: active.length,
        expiringIn7Days: Number(soon[0]?.c || 0),
        activeWithoutExpiry: Number(missingExpiry[0]?.c || 0),
      },
    });
  } catch (error) {
    console.error('Error building renewals report:', error);
    res.status(500).json({ success: false, error: 'تعذّر إنشاء تقرير التجديدات' });
  }
};

const getAll = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { studentId, teacherId, subjectId } = req.query;
    const where = { companyId };
    if (studentId) where.studentId = studentId;
    if (teacherId) where.teacherId = teacherId;
    if (subjectId) where.package = { subjectId };

    const data = await getSharedPrismaClient().educationEnrollment.findMany({
      where,
      include: {
        student: { select: { id: true, code: true, firstName: true, lastName: true } },
        package: { include: { subject: { select: { id: true, name: true } } } },
        teacher: { select: { id: true, name: true } }
      },
      orderBy: { enrollmentDate: 'desc' }
    });

    // تناغم الاشتراك مع المجموعات: نرفق المجموعة/المجموعات النشطة لكل طالب
    let groupsByStudent = new Map();
    try {
      const memberRows = await getSharedPrismaClient().$queryRawUnsafe(`
        SELECT m."studentId", g.id AS "groupId", g.name AS "groupName", g."teacherId"
        FROM "education_group_members" m
        JOIN "education_groups" g ON g.id = m."groupId" AND g."companyId" = m."companyId"
        WHERE m."companyId" = $1 AND m.status = 'ACTIVE'
      `, companyId);
      for (const row of memberRows || []) {
        const key = String(row.studentId);
        if (!groupsByStudent.has(key)) groupsByStudent.set(key, []);
        groupsByStudent.get(key).push({ id: row.groupId, name: row.groupName, teacherId: row.teacherId || null });
      }
    } catch (_) {
      groupsByStudent = new Map();
    }

    res.json({
      success: true,
      data: data.map((row) => ({
        ...row,
        installments: settleInstallments(row),
        groups: groupsByStudent.get(String(row.studentId)) || []
      }))
    });
  } catch (error) {
    console.error('Error fetching enrollments:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب التسجيلات' });
  }
};

const getById = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const data = await getSharedPrismaClient().educationEnrollment.findFirst({
      where: { id, companyId },
      include: {
        student: { select: { id: true, code: true, firstName: true, lastName: true, phone: true } },
        package: { include: { subject: { select: { id: true, name: true } } } },
        teacher: { select: { id: true, name: true, phone: true } },
        sessions: { orderBy: { scheduledAt: 'desc' } }
      }
    });
    if (!data) return res.status(404).json({ success: false, error: 'التسجيل غير موجود' });
    res.json({ success: true, data: { ...data, installments: settleInstallments(data) } });
  } catch (error) {
    console.error('Error fetching enrollment:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب التسجيل' });
  }
};

const create = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const {
      studentId,
      packageId,
      teacherId,
      amountPaid,
      paymentStatus,
      expiresAt,
      paymentMethod,
      installmentCount,
      installments,
      discountType,
      discountAmount,
      finalAmount,
      branchId,
      groupId,
      notes
    } = req.body;
    if (!studentId) return res.status(400).json({ success: false, error: 'الطالب مطلوب' });
    if (!packageId) return res.status(400).json({ success: false, error: 'الباقة مطلوبة' });

    // Multi-tenant validation: ensure student belongs to company
    const student = await getSharedPrismaClient().educationStudent.findFirst({
      where: { id: studentId, companyId }
    });
    if (!student) return res.status(400).json({ success: false, error: 'الطالب غير موجود' });

    // Multi-tenant validation: ensure package belongs to company
    const pkg = await getSharedPrismaClient().educationPackage.findFirst({
      where: { id: packageId, companyId },
      include: { subject: true }
    });
    if (!pkg) return res.status(400).json({ success: false, error: 'الباقة غير موجودة' });

    // Multi-tenant validation: ensure teacher belongs to company if assigned
    let safeTeacherId = teacherId || null;
    let teacher = null;
    if (safeTeacherId) {
      teacher = await getSharedPrismaClient().educationTeacher.findFirst({
        where: { id: safeTeacherId, companyId }
      });
      if (!teacher) return res.status(400).json({ success: false, error: 'المدرس المعين غير موجود' });
    }

    // ربط الاشتراك بالمجموعة: المدرس والفرع يتبعان المجموعة تلقائياً
    // (كان الاشتراك بيختار مدرس يدوي منفصل عن المجموعة الفعلية)
    let group = null;
    const safeGroupId = groupId ? String(groupId).trim() : null;
    if (safeGroupId) {
      const groupRows = await getSharedPrismaClient().$queryRawUnsafe(`
        SELECT g.id, g.name, g."teacherId", g."subjectId", g."branchId", g.capacity,
               (SELECT COUNT(*) FROM "education_group_members" m
                 WHERE m."groupId" = g.id AND m."companyId" = g."companyId" AND m.status = 'ACTIVE') AS active_count
        FROM "education_groups" g
        WHERE g.id = $1 AND g."companyId" = $2
        LIMIT 1
      `, safeGroupId, companyId);
      group = groupRows?.[0] || null;
      if (!group) {
        return res.status(400).json({ success: false, error: 'المجموعة غير موجودة أو لا تتبع هذه الشركة' });
      }
      if (pkg.subjectId && group.subjectId && String(pkg.subjectId) !== String(group.subjectId)) {
        return res.status(400).json({ success: false, error: 'المجموعة لا تتبع نفس مسار الباقة' });
      }
      if (group.teacherId) {
        const groupTeacher = await getSharedPrismaClient().educationTeacher.findFirst({
          where: { id: group.teacherId, companyId },
          select: { id: true, name: true }
        });
        if (groupTeacher) {
          teacher = groupTeacher;
          safeTeacherId = groupTeacher.id;
        }
      }
    }

    const resolvedBranchId = branchId || group?.branchId || null;

    // مدة الليفل تحدد تاريخ الانتهاء تلقائياً (لو المستخدم مامررهوش) — بيشغّل تذكير التجديد قبل أسبوع
    const packageMonths = Number(pkg.durationMonths) > 0 ? Number(pkg.durationMonths) : null;
    const parsedExpiresAt = (expiresAt && !isNaN(new Date(expiresAt).getTime()))
      ? new Date(expiresAt)
      : (packageMonths
        ? (() => { const d = new Date(); d.setMonth(d.getMonth() + packageMonths); return d; })()
        : null);

    let safeInstallments = [];
    if (Array.isArray(installments)) {
      safeInstallments = installments;
    } else if (typeof installments === 'string' && installments.trim()) {
      try { safeInstallments = JSON.parse(installments); } catch (_) { safeInstallments = []; }
    }

    const safeFinalAmount = finalAmount !== undefined
      ? parseFloat(finalAmount)
      : (parseFloat(amountPaid) || pkg.price);

    const safePaymentStatus = paymentStatus
      ? normalizePaymentStatus(paymentStatus, 'PENDING')
      : (Number(amountPaid) >= safeFinalAmount ? 'COMPLETED' : (Number(amountPaid) > 0 ? 'PARTIALLY_PAID' : 'PENDING'));

    // Ledger integrity: the payment status must always match the recorded amount.
    const paidNow = Number(amountPaid) || 0;
    const statusAlignedToAmount = ['REFUNDED', 'FAILED'].includes(safePaymentStatus)
      ? safePaymentStatus
      : (paidNow >= safeFinalAmount && safeFinalAmount > 0
        ? 'COMPLETED'
        : (paidNow > 0 ? 'PARTIALLY_PAID' : 'PENDING'));

    safeInstallments = settleInstallments(
      { installments: safeInstallments, finalAmount: safeFinalAmount, amountPaid: paidNow },
      { paidAt: new Date() }
    );

    const prisma = getSharedPrismaClient();
    const runInTx = typeof prisma.$transaction === 'function'
      ? (fn) => prisma.$transaction(fn)
      : (fn) => fn(prisma);

    const studentName = `${student.firstName} ${student.lastName || ''}`.trim();
    const teacherLabel = teacher ? await getSingularTeacherLabel(companyId, 'ar') : '';
    const paidAmount = Number(amountPaid) || 0;
    if (paidAmount > 0) {
      const { assertDayOpen } = require('../services/educationDailyClosingService');
      await assertDayOpen(prisma, companyId, new Date());
    }

    // The enrollment row and its treasury inflow commit together or not at all.
    const data = await runInTx(async (tx) => {
      const created = await tx.educationEnrollment.create({
        data: {
          companyId,
          studentId,
          packageId,
          teacherId: safeTeacherId,
          totalHours: Number(pkg.hoursCount) || 0,
          remainingHours: Number(pkg.hoursCount) || 0,
          amountPaid: Number(amountPaid) || 0,
          paymentStatus: statusAlignedToAmount,
          expiresAt: parsedExpiresAt,
          paymentMethod: paymentMethod || 'CASH',
          installmentCount: installmentCount ? parseInt(installmentCount, 10) : 1,
          installments: safeInstallments,
          discountType: discountType || 'NONE',
          discountAmount: discountAmount ? parseFloat(discountAmount) : 0,
          finalAmount: safeFinalAmount,
          branchId: resolvedBranchId,
          ...(notes !== undefined ? { notes: notes ? String(notes).trim() : null } : {})
        },
        include: {
          student: { select: { id: true, code: true, firstName: true, lastName: true } },
          package: { include: { subject: { select: { id: true, name: true } } } },
          teacher: { select: { id: true, name: true } }
        }
      });

      if (paidAmount > 0 && statusAlignedToAmount !== 'REFUNDED' && statusAlignedToAmount !== 'FAILED') {
        const educationFinancialService = require('../services/educationFinancialIntegrationService');
        await educationFinancialService.recordEducationRevenueInTx(tx, {
          companyId,
          sourceType: 'EDUCATION_PACKAGE_REVENUE',
          sourceId: created.id,
          studentName,
          title: `تحصيل باقة تعليمية (${pkg.name})`,
          amount: paidAmount,
          createdById: req.user?.id
        });

        await createEducationLedgerEntry(tx, {
          companyId,
          studentId,
          enrollmentId: created.id,
          branchId: resolvedBranchId,
          packageId,
          studentName,
          amount: paidAmount,
          method: 'CASH',
          source: 'ADMIN',
          notes: `دفعة عند تسجيل باقة ${pkg.name}`,
          cashierId: req.user?.id || null,
          cashierName: req.user?.name || [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ') || null,
        });
      }

      // إضافة الطالب لعضوية المجموعة بدون أي قيد مالي إضافي
      // (الفلوس اتسجلت مرة واحدة في دفتر المدفوعات فوق — منع العد المزدوج)
      if (group) {
        const existingMember = await tx.$queryRawUnsafe(`
          SELECT id FROM "education_group_members"
          WHERE "groupId" = $1 AND "studentId" = $2 AND "companyId" = $3
            AND status IN ('ACTIVE', 'WAITING_LIST')
          LIMIT 1
        `, group.id, studentId, companyId);
        if (!existingMember || existingMember.length === 0) {
          const { generateMemberId } = require('../services/educationGroupsService');
          const isFullGroup = Number(group.active_count || 0) >= Number(group.capacity || 0);
          // مدة الليفل بالشهور تحدد متى يصبح تجديد رسوم المجموعة مستحقاً
          const coveredMonths = Number(pkg.durationMonths) > 0 ? Number(pkg.durationMonths) : 1;
          const nextRenewalDate = paidAmount > 0
            ? (() => { const d = new Date(); d.setMonth(d.getMonth() + coveredMonths); return d; })()
            : null;
          await tx.$executeRawUnsafe(`
            INSERT INTO "education_group_members" (
              "id", "companyId", "groupId", "studentId", "status", "paymentStatus",
              "amountPaid", "nextRenewalDate", "notes", "joinedAt", "updatedAt"
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
          `,
            generateMemberId(),
            companyId,
            group.id,
            studentId,
            isFullGroup ? 'WAITING_LIST' : 'ACTIVE',
            paidAmount > 0 ? 'PAID' : 'PENDING',
            paidAmount,
            nextRenewalDate,
            `اشتراك باقة: ${pkg.name}`
          );
        }
      }

      return created;
    });
    logEducationEvent({
      companyId,
      action: 'CREATE_ENROLLMENT',
      entityType: 'ENROLLMENT',
      entityId: data.id,
      entityName: `${studentName} - ${pkg.name}`,
      description: `تم تسجيل الطالب ${studentName} في باقة ${pkg.name} (${pkg.hoursCount} ساعة - المدفوع: ${amountPaid || 0} ج.م${teacher ? ` - ${teacherLabel}: ${teacher.name}` : ''})`,
      details: {
        studentId,
        packageId,
        teacherId: safeTeacherId,
        hours: pkg.hoursCount,
        amountPaid,
        paymentStatus: statusAlignedToAmount,
      },
      req,
    }).catch(e => console.error('[EnrollmentAudit]', e.message));

    educationNotificationService.notifyEnrollmentCreated(companyId, data).catch(e =>
      console.error('[EnrollmentNotify]', e.message)
    );
    res.json({
      success: true,
      data: {
        ...data,
        group: group ? { id: group.id, name: group.name, teacherId: group.teacherId || null } : null
      }
    });
  } catch (error) {
    console.error('Error creating enrollment:', error);
    if (error.statusCode) {
      return res.status(error.statusCode).json({ success: false, error: error.message });
    }
    res.status(500).json({ success: false, error: 'حدث خطأ في إنشاء التسجيل' });
  }
};

const update = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const { teacherId, amountPaid, paymentStatus, remainingHours, expiresAt, isActive, notes } = req.body;

    const existing = await getSharedPrismaClient().educationEnrollment.findFirst({
      where: { id, companyId },
      include: {
        student: { select: { firstName: true, lastName: true } },
        package: { select: { name: true } },
        teacher: { select: { name: true } }
      }
    });
    if (!existing) return res.status(404).json({ success: false, error: 'التسجيل غير موجود' });

    // Validate teacher tenant isolation if teacherId is being updated
    let safeTeacherId = undefined;
    if (teacherId !== undefined) {
      safeTeacherId = teacherId || null;
      if (safeTeacherId) {
        const teacher = await getSharedPrismaClient().educationTeacher.findFirst({
          where: { id: safeTeacherId, companyId }
        });
        if (!teacher) return res.status(400).json({ success: false, error: 'المدرس المعين غير موجود' });
      }
    }

    const parsedExpiresAt = expiresAt !== undefined
      ? ((expiresAt && !isNaN(new Date(expiresAt).getTime())) ? new Date(expiresAt) : null)
      : undefined;

    // Ledger integrity: money only moves through the payment ledger, never through a plain edit.
    if (amountPaid !== undefined) {
      const requested = Number(amountPaid) || 0;
      const current = Number(existing.amountPaid) || 0;
      if (Math.abs(requested - current) > 0.009) {
        return res.status(400).json({
          success: false,
          error: 'لا يمكن تغيير المبلغ المدفوع من شاشة التعديل. استخدم صفحة المدفوعات لتسجيل دفعة أو إلغائها',
        });
      }
    }

    let safePaymentStatus;
    if (paymentStatus !== undefined) {
      safePaymentStatus = normalizePaymentStatus(paymentStatus, existing.paymentStatus);
      if (!['REFUNDED', 'FAILED'].includes(safePaymentStatus)) {
        const total = Number(existing.finalAmount ?? existing.package?.price ?? 0) || 0;
        const paid = Number(existing.amountPaid) || 0;
        const aligned = total > 0 && paid >= total - 0.009
          ? 'COMPLETED'
          : (paid > 0 ? 'PARTIALLY_PAID' : 'PENDING');
        if (safePaymentStatus !== aligned) {
          return res.status(400).json({
            success: false,
            error: 'حالة السداد لا تطابق المبلغ المدفوع. سجّل الدفعة من صفحة المدفوعات لتحديث الحالة تلقائياً',
          });
        }
      }
    }

    const data = await getSharedPrismaClient().educationEnrollment.update({
      where: { id },
      data: {
        teacherId: safeTeacherId,
        paymentStatus: safePaymentStatus,
        remainingHours: remainingHours !== undefined ? Number(remainingHours) || 0 : undefined,
        expiresAt: parsedExpiresAt,
        isActive: isActive !== undefined ? !!isActive : undefined,
        ...(notes !== undefined ? { notes: notes ? String(notes).trim() : null } : {}),
      },
      include: {
        student: { select: { id: true, code: true, firstName: true, lastName: true } },
        package: { include: { subject: { select: { id: true, name: true } } } },
        teacher: { select: { id: true, name: true } }
      }
    });

    const studentName = `${data.student?.firstName || ''} ${data.student?.lastName || ''}`.trim();
    logEducationEvent({
      companyId,
      action: 'UPDATE_ENROLLMENT',
      entityType: 'ENROLLMENT',
      entityId: data.id,
      entityName: `${studentName} - ${data.package?.name || ''}`,
      description: `تم تحديث اشتراك الطالب ${studentName} (الساعات المتبقية: ${data.remainingHours})`,
      details: {
        before: { remainingHours: existing.remainingHours, amountPaid: existing.amountPaid, teacher: existing.teacher?.name },
        after: { remainingHours: data.remainingHours, amountPaid: data.amountPaid, teacher: data.teacher?.name }
      },
      req,
    }).catch(e => console.error('[EnrollmentAudit]', e.message));

    res.json({ success: true, data });
  } catch (error) {
    console.error('Error updating enrollment:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث التسجيل' });
  }
};

const remove = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const existing = await getSharedPrismaClient().educationEnrollment.findFirst({
      where: { id, companyId },
      include: {
        student: { select: { firstName: true, lastName: true } },
        package: { select: { name: true } }
      }
    });
    if (!existing) return res.status(404).json({ success: false, error: 'التسجيل غير موجود' });

    await getSharedPrismaClient().educationEnrollment.delete({ where: { id } });

    const studentName = `${existing.student?.firstName || ''} ${existing.student?.lastName || ''}`.trim();
    logEducationEvent({
      companyId,
      action: 'DELETE_ENROLLMENT',
      entityType: 'ENROLLMENT',
      entityId: id,
      entityName: `${studentName} - ${existing.package?.name || ''}`,
      description: `تم حذف اشتراك الطالب ${studentName} في باقة ${existing.package?.name || ''}`,
      details: { deletedEnrollment: existing },
      severity: 'HIGH',
      req,
    }).catch(e => console.error('[EnrollmentAudit]', e.message));

    res.json({ success: true, message: 'تم حذف التسجيل' });
  } catch (error) {
    console.error('Error deleting enrollment:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في حذف التسجيل' });
  }
};

const payInstallment = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id, installmentNumber } = req.params;
    const num = parseInt(installmentNumber, 10);
    const prisma = getSharedPrismaClient();
    const { assertDayOpen } = require('../services/educationDailyClosingService');
    await assertDayOpen(prisma, companyId, new Date());
    const runInTx = typeof prisma.$transaction === 'function'
      ? (fn) => prisma.$transaction(fn)
      : (fn) => fn(prisma);

    const buildPaymentNumber = async (db, date = new Date()) => {
      const prefix = `EDU-PAY-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}-`;
      const lastPayment = await db.educationPayment.findFirst({
        where: { companyId, paymentNumber: { startsWith: prefix } },
        orderBy: { paymentNumber: 'desc' },
        select: { paymentNumber: true },
      });
      let seq = 1;
      if (lastPayment?.paymentNumber) {
        const parsed = parseInt(String(lastPayment.paymentNumber).split('-').pop(), 10);
        if (!Number.isNaN(parsed)) seq = parsed + 1;
      }
      return `${prefix}${String(seq).padStart(4, '0')}`;
    };

    // The installment, its ledger row and its treasury deposit commit together.
    const { updated, paidAmount: instAmount } = await runInTx(async (tx) => {
      const enrollment = await tx.educationEnrollment.findFirst({
        where: { id, companyId },
        include: { package: true, student: true }
      });
      if (!enrollment) {
        const err = new Error('التسجيل غير موجود');
        err.statusCode = 404;
        throw err;
      }

      const targetTotal = enrollment.finalAmount || enrollment.package?.price || 0;
      const currentInstallments = settleInstallments({ ...enrollment, finalAmount: targetTotal });

      let target = currentInstallments.find(i => Number(i.installmentNumber) === num);
      // توافق: بعض الخطط القديمة لا تحمل installmentNumber — نطابق بالترتيب
      if (!target && num >= 1 && num <= currentInstallments.length) {
        target = currentInstallments[num - 1];
        target.installmentNumber = num;
      }
      if (!target) {
        const err = new Error('القسط غير موجود');
        err.statusCode = 404;
        throw err;
      }
      if (String(target.status || '').toUpperCase() === 'PAID') {
        const err = new Error('هذا القسط مسدد بالفعل');
        err.statusCode = 409;
        throw err;
      }

      const paidNow = new Date();
      const amount = installmentDue(target);
      target.status = 'PAID';
      target.paidAt = paidNow.toISOString();

      // Added to what was paid before: money taken outside the installments counts too.
      const newAmountPaid = Math.round(((Number(enrollment.amountPaid) || 0) + amount) * 100) / 100;
      const isFullyPaid = newAmountPaid >= targetTotal;
      const newStatus = isFullyPaid ? 'COMPLETED' : 'PARTIALLY_PAID';

      const saved = await tx.educationEnrollment.update({
        where: { id },
        data: {
          installments: settleInstallments(
            { installments: currentInstallments, finalAmount: targetTotal, amountPaid: newAmountPaid },
            { paidAt: paidNow }
          ),
          amountPaid: newAmountPaid,
          paymentStatus: newStatus
        },
        include: {
          student: { select: { id: true, code: true, firstName: true, lastName: true } },
          package: { include: { subject: { select: { id: true, name: true } } } },
          teacher: { select: { id: true, name: true } }
        }
      });

      if (amount > 0) {
        const now = new Date();
        const paymentNumber = await buildPaymentNumber(tx, now);
        const studentName = `${saved.student?.firstName || ''} ${saved.student?.lastName || ''}`.trim();

        await tx.educationPayment.create({
          data: {
            companyId,
            paymentNumber,
            receiptNumber: paymentNumber.replace('EDU-PAY-', 'RCP-'),
            studentId: saved.studentId,
            enrollmentId: saved.id,
            branchId: saved.branchId || null,
            packageId: saved.packageId || null,
            studentName: studentName || null,
            amount,
            method: 'CASH',
            status: 'COMPLETED',
            source: 'INSTALLMENT',
            notes: target.carried
              ? `متأخر من فترة سابقة (قسط رقم ${num})`
              : `قسط رقم ${num}${num <= currentInstallments.length ? ` من ${currentInstallments.length}` : ''}`,
            paidAt: now,
            cashierId: req.user?.id || null,
            cashierName: req.user?.name || [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ') || null,
          },
        });

        const educationFinancialService = require('../services/educationFinancialIntegrationService');
        await educationFinancialService.recordEducationRevenueInTx(tx, {
          companyId,
          sourceType: 'EDUCATION_INSTALLMENT',
          // The same installment can be collected again after its payment is reversed.
          sourceId: `${enrollment.id}_inst_${num}_${paymentNumber}`,
          studentName,
          title: `تحصيل قسط تعليمي رقم ${num} (${saved.package?.name || ''})`,
          amount,
          createdById: req.user?.id
        });
      }

      return { updated: saved, paidAmount: amount };
    });

    res.json({
      success: true,
      message: `تم سداد القسط رقم ${num} بمبلغ ${instAmount} ج.م بنجاح`,
      data: updated
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ success: false, error: error.message });
    }
    console.error('Error paying installment:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ أثناء تحصيل القسط' });
  }
};

/**
 * تجديد اشتراك لمدة الليفل (شهور) + تسجيل الدفعة + تمديد تجديد المجموعة
 * POST /api/education/enrollments/:id/renew
 */
const renewEnrollment = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const prisma = getSharedPrismaClient();
    const { assertDayOpen } = require('../services/educationDailyClosingService');
    await assertDayOpen(prisma, companyId, new Date());
    const runInTx = typeof prisma.$transaction === 'function'
      ? (fn) => prisma.$transaction(fn)
      : (fn) => fn(prisma);

    const body = req.body || {};

    const result = await runInTx(async (tx) => {
      const enrollment = await tx.educationEnrollment.findFirst({
        where: { id, companyId },
        include: { package: true, student: true },
      });
      if (!enrollment) {
        const err = new Error('التسجيل غير موجود');
        err.statusCode = 404;
        throw err;
      }
      if (!enrollment.isActive) {
        const err = new Error('الاشتراك ملغى — أعد تفعيله قبل التجديد');
        err.statusCode = 409;
        throw err;
      }

      const months = Math.min(24, Math.max(1, Number(body.months) || Number(enrollment.package?.durationMonths) || 1));
      const { price: termPrice } = renewTerm(enrollment);
      const paid = body.amountPaid === undefined || body.amountPaid === null || body.amountPaid === ''
        ? termPrice
        : Math.max(0, Number(body.amountPaid) || 0);
      const method = String(body.paymentMethod || 'CASH').toUpperCase();

      const now = new Date();
      const { carried, finalAmount: total, installments } = renewTerm(enrollment, { amountPaid: paid, paidAt: now });
      const base = enrollment.expiresAt && new Date(enrollment.expiresAt) > now ? new Date(enrollment.expiresAt) : now;
      const newExpiry = new Date(base);
      newExpiry.setMonth(newExpiry.getMonth() + months);

      const saved = await tx.educationEnrollment.update({
        where: { id },
        data: {
          expiresAt: newExpiry,
          remainingHours: Number(enrollment.totalHours) || 0,
          amountPaid: paid,
          finalAmount: total,
          paymentStatus: paid >= total && total > 0 ? 'COMPLETED' : (paid > 0 ? 'PARTIALLY_PAID' : 'PENDING'),
          paymentMethod: method,
          installments,
          installmentCount: Math.max(1, installments.length),
        },
        include: {
          student: { select: { id: true, code: true, firstName: true, lastName: true } },
          package: { include: { subject: { select: { id: true, name: true } } } },
          teacher: { select: { id: true, name: true } },
        },
      });

      let paymentNumber = null;
      if (paid > 0) {
        paymentNumber = await (async () => {
          const prefix = `EDU-PAY-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-`;
          const lastPayment = await tx.educationPayment.findFirst({
            where: { companyId, paymentNumber: { startsWith: prefix } },
            orderBy: { paymentNumber: 'desc' },
            select: { paymentNumber: true },
          });
          let seq = 1;
          if (lastPayment?.paymentNumber) {
            const parsed = parseInt(String(lastPayment.paymentNumber).split('-').pop(), 10);
            if (!Number.isNaN(parsed)) seq = parsed + 1;
          }
          return `${prefix}${String(seq).padStart(4, '0')}`;
        })();

        const studentName = `${saved.student?.firstName || ''} ${saved.student?.lastName || ''}`.trim();
        await tx.educationPayment.create({
          data: {
            companyId,
            paymentNumber,
            receiptNumber: paymentNumber.replace('EDU-PAY-', 'RCP-'),
            studentId: saved.studentId,
            enrollmentId: saved.id,
            branchId: saved.branchId || null,
            packageId: saved.packageId || null,
            studentName: studentName || null,
            amount: paid,
            method,
            status: 'COMPLETED',
            source: 'RENEWAL',
            notes: `تجديد اشتراك ${months} شهور (${saved.package?.name || ''})`,
            paidAt: now,
            cashierId: req.user?.id || null,
            cashierName: req.user?.name || [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ') || null,
          },
        });

        const educationFinancialService = require('../services/educationFinancialIntegrationService');
        await educationFinancialService.recordEducationRevenueInTx(tx, {
          companyId,
          sourceType: 'EDUCATION_RENEWAL',
          sourceId: `${saved.id}_renew_${now.getTime()}`,
          studentName,
          title: `تجديد اشتراك (${saved.package?.name || ''})`,
          amount: paid,
          createdById: req.user?.id,
        });
      }

      // تجديد المجموعة يتبع مدة الليفل — منع تحصيل شهري مكرر داخل نفس الدورة
      await tx.$executeRawUnsafe(`
        UPDATE "education_group_members" m
        SET "nextRenewalDate" = $1,
            "paymentStatus" = CASE WHEN $2::float > 0 THEN 'PAID' ELSE m."paymentStatus" END,
            "amountPaid" = COALESCE(m."amountPaid", 0) + $2::float,
            "updatedAt" = NOW()
        FROM "education_groups" g
        WHERE m."groupId" = g.id
          AND m."companyId" = $3
          AND m."studentId" = $4
          AND m.status = 'ACTIVE'
          AND ($5::text IS NULL OR g."subjectId" = $5)
      `, newExpiry, paid, companyId, saved.studentId, saved.package?.subjectId || null);

      return { saved, paid, carried, months, newExpiry, paymentNumber };
    });

    logEducationEvent({
      companyId,
      action: 'RENEW_ENROLLMENT',
      entityType: 'ENROLLMENT',
      entityId: id,
      entityName: result.saved.package?.name,
      description: `تجديد اشتراك ${result.months} شهور بمبلغ ${result.paid} ج.م حتى ${result.newExpiry.toISOString().slice(0, 10)}${result.carried ? ` مع متأخر ${result.carried} ج.م من الفترة السابقة` : ''}`,
      details: { months: result.months, paid: result.paid, carried: result.carried, paymentNumber: result.paymentNumber },
      req,
    }).catch((e) => console.error('[EnrollmentRenewAudit]', e.message));

    res.json({
      success: true,
      message: `تم تجديد الاشتراك ${result.months} شهور حتى ${result.newExpiry.toISOString().slice(0, 10)}`,
      data: result.saved,
      meta: { months: result.months, paid: result.paid, carried: result.carried, newExpiry: result.newExpiry, paymentNumber: result.paymentNumber },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ success: false, error: error.message });
    }
    console.error('Error renewing enrollment:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ أثناء تجديد الاشتراك' });
  }
};

/**
 * W8: إلغاء اشتراك مع استرداد اختياري
 * POST /api/education/enrollments/:id/cancel
 */
const cancelEnrollment = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const { reason, refundAmount } = req.body || {};
    const prisma = getSharedPrismaClient();

    const enrollment = await prisma.educationEnrollment.findFirst({
      where: { id, companyId },
      include: {
        student: { select: { id: true, firstName: true, lastName: true } },
        package: { select: { id: true, name: true, price: true } },
      },
    });
    if (!enrollment) return res.status(404).json({ success: false, error: 'التسجيل غير موجود' });
    if (!enrollment.isActive) return res.status(409).json({ success: false, error: 'الاشتراك ملغى بالفعل' });

    const refund = Math.max(0, Number(refundAmount) || 0);
    const paid = Number(enrollment.amountPaid) || 0;
    if (refund > paid) {
      return res.status(400).json({ success: false, error: `مبلغ الاسترداد أكبر من المدفوع (${paid})` });
    }

    const now = new Date();

    const cancelledSessions = await prisma.educationSession.updateMany({
      where: { companyId, enrollmentId: id, status: { not: 'CANCELLED' }, scheduledAt: { gte: now } },
      data: { status: 'CANCELLED' },
    });

    const updated = await prisma.educationEnrollment.update({
      where: { id },
      data: {
        isActive: false,
        remainingHours: 0,
        ...(refund > 0 ? { paymentStatus: 'REFUNDED' } : {}),
      },
      include: { student: true, package: true, teacher: true },
    });

    if (refund > 0) {
      try {
        const educationFinancialService = require('../services/educationFinancialIntegrationService');
        const studentName = `${enrollment.student?.firstName || ''} ${enrollment.student?.lastName || ''}`.trim();
        educationFinancialService.recordEducationRefund({
          companyId,
          sourceType: 'EDUCATION_ENROLLMENT_REFUND',
          sourceId: id,
          studentName,
          title: `استرداد اشتراك (${enrollment.package?.name || ''})${reason ? ' — ' + reason : ''}`,
          amount: refund,
          createdById: req.user?.id,
        }).catch(e => console.warn('[EnrollmentRefund] warning:', e.message));
      } catch (fe) {
        console.warn('[EnrollmentRefund] notice:', fe.message);
      }

      // Money that was collected from the parent wallet goes back to that wallet.
      try {
        const walletPayment = await prisma.educationPayment.findFirst({
          where: { companyId, enrollmentId: id, source: 'PARENT_WALLET', status: 'COMPLETED' },
        });
        if (walletPayment) {
          const student = await prisma.educationStudent.findFirst({
            where: { id: enrollment.studentId, companyId },
            select: { customerId: true },
          });
          if (student?.customerId) {
            const wallet = await prisma.customerWallet.findFirst({
              where: { customerId: student.customerId, companyId },
            });
            if (wallet) {
              const updatedWallet = await prisma.customerWallet.update({
                where: { id: wallet.id },
                data: { balance: { increment: refund } },
              });
              await prisma.walletTransaction.create({
                data: {
                  walletId: wallet.id,
                  type: 'CREDIT',
                  amount: refund,
                  balanceBefore: wallet.balance,
                  balanceAfter: updatedWallet.balance,
                  status: 'RELEASED',
                  releasedAt: new Date(),
                  description: `استرداد اشتراك ملغي (${enrollment.package?.name || ''})${reason ? ' — ' + reason : ''}`,
                },
              });
            }
          }
        }
      } catch (walletError) {
        console.warn('[EnrollmentRefundWallet] warning:', walletError.message);
      }
    }

    return res.json({
      success: true,
      message: refund > 0 ? 'تم إلغاء الاشتراك وتسجيل الاسترداد' : 'تم إلغاء الاشتراك',
      data: {
        enrollment: updated,
        refundAmount: refund,
        cancelledSessions: cancelledSessions.count,
      },
    });
  } catch (error) {
    console.error('Error cancelling enrollment:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ أثناء إلغاء الاشتراك' });
  }
};

module.exports = { getAll, getById, create, update, remove, payInstallment, renewEnrollment, renewalsReport, cancelEnrollment, createEducationLedgerEntry };
