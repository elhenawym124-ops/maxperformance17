const sharedDatabase = require('../services/sharedDatabase');
const getSharedPrismaClient = () => sharedDatabase.getSharedPrismaClient();
const {
  ensureTablesExist,
  generateAttendeeId,
  generateDemoRequestId,
  resolveClassroomName,
} = require('../services/educationDemoDayService');
const { logEducationEvent } = require('../services/educationAuditService');
const { resolveActor } = require('../services/educationDemoLeads/access');
const demoLeadDistributionService = require('../services/educationDemoLeadDistributionService');
const { hasEducationApp } = require('../middleware/requireEducationAppInstalled');
const {
  normalizeSourceChannel,
  normalizeRegisteredByType,
} = require('../services/educationAttributionHelper');
const {
  cleanDemoPhone,
  isUsableDemoPhone,
  parseDemoAge: parseAgeValue,
  childNameKey: normalizeNameKey,
  isSameChildName,
  isDemoEventClosed,
  findBookingCustomer,
} = require('../services/educationDemoBookingRules');
const { isPendingChild } = require('../services/educationChatLeadService');

const DISALLOWED_ROLES = new Set(['SHIPPING_CLIENT', 'STUDENT', 'CUSTOMER', 'COURIER']);

const FOLLOW_UP_STATUSES = ['NEW', 'PHONE_CONFIRMED', 'ATTENDED', 'NO_SHOW', 'CANCELLED'];

const ATTENDANCE_TO_FOLLOW_UP = Object.freeze({
  REGISTERED: 'NEW',
  CONFIRMED: 'PHONE_CONFIRMED',
  ATTENDED: 'ATTENDED',
  ABSENT: 'NO_SHOW',
  CANCELLED: 'CANCELLED',
});

const FOLLOW_UP_TO_ATTENDANCE = Object.freeze({
  NEW: 'REGISTERED',
  PHONE_CONFIRMED: 'CONFIRMED',
  ATTENDED: 'ATTENDED',
  NO_SHOW: 'ABSENT',
  CANCELLED: 'CANCELLED',
});

const getCompanyId = (req) => {
  const userRole = String(req.user?.role || '').toUpperCase();
  if (DISALLOWED_ROLES.has(userRole)) return null;
  const headerCid = req.headers?.['x-company-id'] || req.headers?.['X-Company-Id'] || req.query?.companyId;
  if (headerCid) {
    if (userRole === 'SUPER_ADMIN' || userRole === 'AI_SERVICE' || req.user?.service === true) {
      return String(headerCid).trim();
    }
    if (req.user?.companyId === headerCid) return String(headerCid).trim();
    const hasCompany = Array.isArray(req.user?.userCompanies)
      && req.user.userCompanies.some((uc) => uc.companyId === headerCid || uc.company?.id === headerCid);
    if (hasCompany) return String(headerCid).trim();
  }
  return req.user?.companyId || req.user?.effectiveCompanyId || req.user?.userCompanies?.[0]?.companyId || null;
};

const normalizeLocationPreference = (value, hasBranch = false) => {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return hasBranch ? 'OFFLINE' : 'ANY';
  if (raw === 'online' || raw.includes('أونلاين') || raw.includes('اونلاين') || raw.includes('zoom')) {
    return 'ONLINE';
  }
  if (raw === 'offline' || raw.includes('حضور') || raw.includes('فرع') || raw.includes('مركز')) {
    return 'OFFLINE';
  }
  if (raw === 'any' || raw.includes('الكل') || raw.includes('اي') || raw.includes('أي')) {
    return 'ANY';
  }
  return hasBranch ? 'OFFLINE' : 'ANY';
};

const normalizeFollowUpStatus = (value) => {
  const upper = String(value || '').trim().toUpperCase();
  if (FOLLOW_UP_STATUSES.includes(upper)) return upper;
  if (ATTENDANCE_TO_FOLLOW_UP[upper]) return ATTENDANCE_TO_FOLLOW_UP[upper];
  return null;
};

const cleanDisplayNotes = (notes) => {
  if (!notes) return '';
  return String(notes).replace(/\[ATTR:\s*{.*?}\]/g, '').trim();
};

/**
 * 1. Create a Demo Day Waitlist Request (when no upcoming Demo Day exists or parent wants next slot)
 * POST /api/v1/education/demo-day/requests
 * POST /api/v1/internal/education/demo-day/request
 */
const createDemoDayRequest = async (req, res) => {
  const companyId = getCompanyId(req);
  if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

  const { status, body } = await saveDemoDayRequest(req, {
    companyId,
    registeredByType: normalizeRegisteredByType(
      req.body?.registeredByType || (req.user?.role === 'AI_SERVICE' || req.user?.id === 'ai-agent' ? 'API' : 'EMPLOYEE'),
      'EMPLOYEE'
    ),
    registeredByName: (
      req.user?.name ||
      [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ') ||
      req.user?.email ||
      'موظف'
    ).trim(),
  });
  return res.status(status).json(body);
};

/**
 * Free assessment asked for on the public store page while no assessment date is open.
 * POST /api/v1/education/demo-day/public/request?companyId=
 * The answer never says what is stored: anybody can type somebody else's phone here.
 */
const createPublicDemoDayRequest = async (req, res) => {
  try {
    const companyId = String(req.query?.companyId || '').trim();
    if (!companyId || !(await hasEducationApp(getSharedPrismaClient(), companyId))) {
      return res.status(404).json({ success: false, error: 'الحجز غير متاح حالياً' });
    }

    const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
    const form = req.body || {};
    const campaign = text(form.utm_campaign, 255);
    const { status, body } = await saveDemoDayRequest(
      {
        headers: req.headers,
        ip: req.ip,
        body: {
          studentName: text(form.studentName, 120),
          guardianName: text(form.guardianName, 120),
          phone: text(form.phone, 30),
          age: form.age,
          locationPreference: text(form.locationPreference, 40),
          preferredBranch: text(form.preferredBranch, 120),
          notes: [text(form.notes, 500), campaign && `الحملة: ${campaign}`].filter(Boolean).join(' | '),
          sourceChannel: text(form.utm_source, 60) || 'WEBSITE',
        },
      },
      { companyId, registeredByType: 'SELF', registeredByName: null }
    );
    if (!body.success) return res.status(status).json({ success: false, error: body.error });
    return res.status(201).json({ success: true });
  } catch (error) {
    console.error('Error in createPublicDemoDayRequest:', error);
    return res.status(500).json({ success: false, error: 'تعذر تسجيل الطلب، حاول مرة أخرى' });
  }
};

const saveDemoDayRequest = async (req, { companyId, registeredByType, registeredByName, fromChat = false, chatCustomerId = null }) => {
  try {
    const {
      studentName,
      guardianName,
      phone,
      age,
      grade,
      locationPreference,
      branchId: inputBranchId,
      preferredBranch,
      notes,
      sourceChannel: inputSourceChannel,
      conversationId: inputConversationId,
    } = req.body || {};

    const cleanStudent = String(studentName || '').trim();
    const cleanPhone = cleanDemoPhone(phone);
    if (!cleanStudent || !cleanPhone) {
      return { status: 400, body: { success: false, error: 'اسم الطفل ورقم ولي الأمر مطلوبان' } };
    }
    if (!isUsableDemoPhone(cleanPhone)) {
      return { status: 400, body: { success: false, error: 'رقم الهاتف غير صحيح' } };
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    // Resolve branch (by ID or by matching branch name)
    let resolvedBranchId = inputBranchId ? String(inputBranchId).trim() : null;
    let resolvedBranchName = preferredBranch ? String(preferredBranch).trim() : null;
    if (resolvedBranchId || resolvedBranchName) {
      try {
        const companyBranches = await prisma.$queryRawUnsafe(
          `SELECT id, name FROM "branches" WHERE "companyId" = $1`,
          companyId
        );
        if (resolvedBranchId) {
          const found = (companyBranches || []).find((b) => String(b.id) === resolvedBranchId);
          if (found) {
            resolvedBranchName = found.name || resolvedBranchName;
          } else {
            resolvedBranchId = null;
          }
        } else if (resolvedBranchName) {
          const needle = normalizeNameKey(resolvedBranchName);
          const found = (companyBranches || []).find(
            (b) => normalizeNameKey(b.name) === needle || normalizeNameKey(b.name).includes(needle)
          );
          if (found) {
            resolvedBranchId = found.id;
            resolvedBranchName = found.name;
          }
        }
      } catch (_) {}
    }

    const normalizedLoc = normalizeLocationPreference(
      locationPreference,
      Boolean(resolvedBranchId || resolvedBranchName)
    );
    const parsedAge = parseAgeValue(age);
    const cleanGuardian = guardianName ? String(guardianName).trim() : null;
    const cleanGrade = grade ? String(grade).trim() : null;
    const cleanNotes = notes ? String(notes).trim() : null;

    // Idempotency guard: prevent duplicate open waitlist requests for the same child & phone
    const { getPhoneVariants } = require('../utils/phoneNormalization');
    const phoneVariants = Array.from(new Set(
      getPhoneVariants(cleanPhone)
        .map((v) => String(v).replace(/\D/g, ''))
        .filter(Boolean)
    ));
    const fallbackDigits = cleanPhone.replace(/\D/g, '');
    if (fallbackDigits && !phoneVariants.includes(fallbackDigits)) {
      phoneVariants.push(fallbackDigits);
    }

    let existingRows = [];
    if (phoneVariants.length) {
      existingRows = await prisma.$queryRawUnsafe(
        `SELECT r.*, b.name AS "branchName"
         FROM "education_demo_requests" r
         LEFT JOIN "branches" b ON b.id = r."branchId" AND b."companyId" = r."companyId"
         WHERE r."companyId" = $1
           AND r."assignedAttendeeId" IS NULL
           AND COALESCE(r."followUpStatus", 'NEW') <> 'CANCELLED'
           AND regexp_replace(COALESCE(r."phone", ''), '\\D', '', 'g') = ANY($2::text[])`,
        companyId,
        phoneVariants
      ).catch(() => []);
    }

    const duplicate = (existingRows || []).find(
      (row) => isSameChildName(row.studentName, cleanStudent)
    );
    if (duplicate) {
      return { status: 200, body: {
        success: true,
        alreadyRequested: true,
        data: {
          id: duplicate.id,
          studentName: duplicate.studentName,
          guardianName: duplicate.guardianName || null,
          phone: duplicate.phone,
          age: duplicate.age ?? null,
          locationPreference: duplicate.locationPreference || 'ANY',
          branchId: duplicate.branchId || null,
          branchName: duplicate.branchName || duplicate.preferredBranch || null,
          followUpStatus: duplicate.followUpStatus || 'NEW',
          createdAt: duplicate.createdAt,
        },
        message: 'طلب الديمو داي لهذا الطفل مسجل بالفعل في قائمة الانتظار وسيتواصل معكم الفريق لتحديد الموعد',
      } };
    }

    // The number reached the list before the child's name: complete that row, do not add a second one.
    const pending = (existingRows || []).find(isPendingChild);
    if (pending) {
      await prisma.$executeRawUnsafe(
        `UPDATE "education_demo_requests"
         SET "studentName" = $1, "guardianName" = COALESCE($2, "guardianName"), "age" = COALESCE($3, "age"),
             "grade" = COALESCE($4, "grade"), "locationPreference" = $5, "branchId" = COALESCE($6, "branchId"),
             "preferredBranch" = COALESCE($7, "preferredBranch"), "notes" = CONCAT_WS(E'\\n', $8::text, "notes"), "updatedAt" = NOW()
         WHERE "id" = $9 AND "companyId" = $10`,
        cleanStudent, cleanGuardian, parsedAge, cleanGrade, normalizedLoc,
        resolvedBranchId, resolvedBranchName, cleanNotes, pending.id, companyId
      );
      return { status: 200, body: {
        success: true,
        alreadyRequested: false,
        data: {
          id: pending.id,
          customerId: pending.customerId || null,
          studentName: cleanStudent,
          guardianName: cleanGuardian || pending.guardianName || null,
          phone: pending.phone,
          age: parsedAge ?? pending.age ?? null,
          locationPreference: normalizedLoc,
          branchId: resolvedBranchId || pending.branchId || null,
          branchName: resolvedBranchName || pending.branchName || null,
          followUpStatus: pending.followUpStatus || 'NEW',
          staffNotified: true,
        },
        message: 'تم تسجيل الطلب وإبلاغ فريق المركز للتواصل',
      } };
    }

    // Resolve conversation (if coming from chat/inbox)
    let resolvedConversation = null;
    if (inputConversationId && prisma.conversation?.findFirst) {
      resolvedConversation = await prisma.conversation.findFirst({
        where: { id: String(inputConversationId).trim(), companyId },
        select: { id: true, customerId: true, channel: true },
      }).catch(() => null);
    }
    const resolvedConversationId = resolvedConversation?.id || (inputConversationId ? String(inputConversationId).trim() : null);

    const rawSource = inputSourceChannel || resolvedConversation?.channel || req.body?.channel || 'OTHER';
    const { channel: sourceChannel } = normalizeSourceChannel(rawSource, 'OTHER');

    // Find or create CRM Customer (Lead) so the parent is immediately visible in CRM
    let customerId = null;
    try {
      const { createCustomerByPhone } = require('../utils/customerIdentity');
      let customer = await findBookingCustomer(prisma, {
        companyId,
        phone: cleanPhone,
        conversationCustomerId: resolvedConversation?.customerId || null,
      });
      // The customer wrote this number in their own chat: a second number is not a second person.
      if (!customer && chatCustomerId) customer = { id: chatCustomerId };
      if (!customer) {
        customer = await createCustomerByPhone(prisma, {
          companyId,
          phone: cleanPhone,
          data: {
            firstName: cleanGuardian || cleanStudent,
            lastName: cleanGuardian ? cleanStudent : '',
            status: 'LEAD',
            leadStage: 'NEW_LEAD',
            leadSource: ['WHATSAPP', 'FACEBOOK', 'INSTAGRAM', 'WEBSITE', 'OTHER'].includes(sourceChannel)
              ? sourceChannel
              : 'OTHER',
            notes: `طلب ديمو داي (قائمة انتظار): ${cleanStudent}${parsedAge ? ` (${parsedAge} سنوات)` : ''}${cleanNotes ? ` — ${cleanNotes}` : ''}`,
          },
        });
      }
      customerId = customer?.id || null;
    } catch (custErr) {
      console.warn('[DemoDayRequest] CRM customer upsert skipped:', custErr.message);
    }

    const id = generateDemoRequestId();
    await prisma.$executeRawUnsafe(
      `INSERT INTO "education_demo_requests" (
        "id", "companyId", "customerId", "studentName", "guardianName", "phone",
        "age", "grade", "locationPreference", "branchId", "preferredBranch",
        "followUpStatus", "notes", "sourceChannel", "registeredByType",
        "registeredByName", "conversationId", "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11,
        'NEW', $12, $13, $14,
        $15, $16, NOW(), NOW()
      )`,
      id,
      companyId,
      customerId,
      cleanStudent,
      cleanGuardian,
      cleanPhone,
      parsedAge,
      cleanGrade,
      normalizedLoc,
      resolvedBranchId,
      resolvedBranchName,
      cleanNotes,
      sourceChannel,
      registeredByType,
      registeredByName,
      resolvedConversationId
    );

    let assignedResult = { assigned: false, assignedToId: null, assignedToName: null };
    try {
      assignedResult = await demoLeadDistributionService.autoAssignDemoLead({
        companyId,
        kind: 'DEMO_REQUEST',
        recordId: id,
        customerId,
        branchId: resolvedBranchId,
        studentName: cleanStudent,
        phone: cleanPhone,
        prismaClient: prisma,
      });
    } catch (distErr) {
      console.warn('[DemoDayRequest] auto-assign warn:', distErr.message);
    }

    const locArabic = normalizedLoc === 'ONLINE'
      ? 'أونلاين'
      : (resolvedBranchName ? `حضوري (${resolvedBranchName})` : (normalizedLoc === 'OFFLINE' ? 'حضوري' : 'حضوري أو أونلاين'));

    // Notify center team automatically in-app so they confirm & schedule a Demo Day
    let staffNotified = false;
    try {
      const notificationService = require('../services/notificationService');
      const notif = await notificationService.createNotification({
        companyId,
        type: 'EDUCATION_DEMO_REQUEST',
        title: fromChat ? `عميل ساب رقمه: ${cleanGuardian || cleanPhone}` : `طلب ديمو داي جديد: ${cleanStudent}`,
        message: fromChat ? `${cleanPhone} — محتاج مكالمة. ${cleanNotes || ''}`.trim() : `طلب حجز ديمو داي من ${cleanGuardian || cleanStudent} (${cleanPhone})${parsedAge ? ` — السن ${parsedAge} سنوات` : ''} — ${locArabic}. يرجى التواصل لتأكيد الموعد.`,
        metadata: {
          requestId: id,
          studentName: cleanStudent,
          guardianName: cleanGuardian,
          phone: cleanPhone,
          age: parsedAge,
          locationPreference: normalizedLoc,
          branchId: resolvedBranchId,
          branchName: resolvedBranchName,
          url: '/admin/education/demo-day?tab=registrations',
        },
        dedupeKey: `edu_demo_req_${id}`,
      });
      staffNotified = Boolean(notif);
    } catch (notifErr) {
      console.warn('[DemoDayRequest] staff notification warn:', notifErr.message);
    }

    logEducationEvent({
      companyId,
      req,
      action: 'CREATE_DEMO_REQUEST',
      entityType: 'DEMO_DAY',
      entityId: id,
      entityName: cleanStudent,
      description: `طلب ديمو داي جديد (قائمة انتظار): ${cleanStudent} (${cleanPhone}) — ${locArabic}`,
      details: {
        studentName: cleanStudent,
        phone: cleanPhone,
        age: parsedAge,
        locationPreference: normalizedLoc,
        branchId: resolvedBranchId,
        preferredBranch: resolvedBranchName,
      },
    }).catch((e) => console.warn('[DemoDayRequestAudit]', e.message));

    return { status: 201, body: {
      success: true,
      alreadyRequested: false,
      data: {
        id,
        customerId,
        studentName: cleanStudent,
        guardianName: cleanGuardian,
        phone: cleanPhone,
        age: parsedAge,
        grade: cleanGrade,
        locationPreference: normalizedLoc,
        branchId: resolvedBranchId,
        branchName: resolvedBranchName,
        followUpStatus: 'NEW',
        assignedToId: assignedResult.assignedToId || null,
        assignedToName: assignedResult.assignedToName || null,
        notes: cleanNotes,
        sourceChannel,
        staffNotified,
      },
      message: 'تم تسجيل طلب الديمو داي وإبلاغ فريق المركز للتواصل وتحديد الموعد',
    } };
  } catch (error) {
    console.error('Error in createDemoDayRequest:', error);
    return { status: 500, body: { success: false, error: 'تعذر تسجيل طلب الديمو داي' } };
  }
};

/**
 * 2. List open Demo Day waitlist requests (for admin & internal AI agent summary)
 * GET /api/v1/education/demo-day/requests
 * GET /api/v1/internal/education/demo-day/requests
 */
const listDemoDayRequests = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const includeAssigned = String(req.query?.includeAssigned || '').toLowerCase() === 'true';
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const rows = await prisma.$queryRawUnsafe(
      `SELECT
        r.*,
        COALESCE(b.name, r."preferredBranch") AS "branchName",
        d.title AS "assignedDemoDayTitle"
       FROM "education_demo_requests" r
       LEFT JOIN "branches" b ON b.id = r."branchId" AND b."companyId" = r."companyId"
       LEFT JOIN "education_demo_days" d ON d.id = r."assignedDemoDayId" AND d."companyId" = r."companyId"
       WHERE r."companyId" = $1
         ${includeAssigned ? '' : 'AND r."assignedAttendeeId" IS NULL AND COALESCE(r."followUpStatus", \'NEW\') <> \'CANCELLED\''}
       ORDER BY r."createdAt" DESC
       LIMIT 200`,
      companyId
    );

    return res.json({ success: true, data: rows || [], total: (rows || []).length });
  } catch (error) {
    console.error('Error in listDemoDayRequests:', error);
    return res.status(500).json({ success: false, error: 'فشل جلب طلبات الديمو داي' });
  }
};

/**
 * 3. Unified Registrations Board (Demo Requests + Demo Day Bookings + Package/Camp Enrollments)
 * GET /api/v1/education/demo-day/registrations
 */
const getUnifiedRegistrations = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const kindFilter = String(req.query?.kind || 'ALL').trim().toUpperCase();
    const statusFilter = String(req.query?.followUpStatus || 'ALL').trim().toUpperCase();
    const programFilter = String(req.query?.program || 'ALL').trim();
    const searchFilter = String(req.query?.search || '').trim().toLowerCase();
    const searchDigits = searchFilter.replace(/\D/g, '');

    const [requestRows, bookingRows, enrollmentRows, metaRows] = await Promise.all([
      prisma.$queryRawUnsafe(
        `SELECT
          r.id,
          r."studentName",
          r."guardianName",
          r.phone,
          r.age,
          r.grade,
          r."locationPreference",
          r."branchId",
          COALESCE(b.name, r."preferredBranch") AS "branchName",
          COALESCE(r."followUpStatus", 'NEW') AS "followUpStatus",
          r.notes,
          r."sourceChannel",
          r."registeredByName",
          r."conversationId",
          r."assignedToId",
          r."assignedToName",
          COALESCE(r."leadAssignedAt", r."assignedAt") AS "assignedAt",
          r."createdAt"
        FROM "education_demo_requests" r
        LEFT JOIN "branches" b ON b.id = r."branchId" AND b."companyId" = r."companyId"
        WHERE r."companyId" = $1
          AND r."assignedAttendeeId" IS NULL
        ORDER BY r."createdAt" DESC
        LIMIT 500`,
        companyId
      ).catch(() => []),

      prisma.$queryRawUnsafe(
        `SELECT
          a.id,
          a."demoDayId",
          a."studentName",
          a."guardianName",
          a.phone,
          a.age,
          a.grade,
          a."attendanceStatus",
          a."conversionStatus",
          a."branchId",
          COALESCE(b.name, db.name) AS "branchName",
          a.notes,
          a."sourceChannel",
          a."registeredByName",
          a."conversationId",
          a."assignedToId",
          a."assignedToName",
          COALESCE(a."leadAssignedAt", a."assignedAt") AS "assignedAt",
          a."createdAt",
          d.title AS "demoDayTitle",
          d."scheduledAt" AS "scheduledAt",
          d."locationType" AS "locationType"
        FROM "education_demo_attendees" a
        JOIN "education_demo_days" d ON d.id = a."demoDayId" AND d."companyId" = a."companyId"
        LEFT JOIN "branches" b ON b.id = a."branchId" AND b."companyId" = a."companyId"
        LEFT JOIN "branches" db ON db.id = d."branchId" AND db."companyId" = d."companyId"
        WHERE a."companyId" = $1
        ORDER BY a."createdAt" DESC
        LIMIT 500`,
        companyId
      ).catch(() => []),

      prisma.$queryRawUnsafe(
        `SELECT
          e.id,
          e."studentId",
          e."packageId",
          e."amountPaid",
          e."finalAmount",
          e."paymentStatus",
          e."branchId",
          e."isActive",
          e.notes,
          COALESCE(e."followUpStatus", 'NEW') AS "followUpStatus",
          COALESCE(e."enrollmentDate", e."createdAt") AS "createdAt",
          TRIM(CONCAT(COALESCE(st."firstName", ''), ' ', COALESCE(st."lastName", ''))) AS "studentName",
          st.age AS "age",
          st.grade AS "grade",
          COALESCE(NULLIF(st.phone, ''), c.phone, '') AS "phone",
          TRIM(CONCAT(COALESCE(c."firstName", ''), ' ', COALESCE(c."lastName", ''))) AS "guardianName",
          p.name AS "packageName",
          p.price AS "packagePrice",
          p."hoursCount" AS "hoursCount",
          s.name AS "subjectName",
          b.name AS "branchName"
        FROM "education_enrollments" e
        JOIN "education_students" st ON st.id = e."studentId"
        JOIN "education_packages" p ON p.id = e."packageId"
        LEFT JOIN "education_subjects" s ON s.id = p."subjectId"
        LEFT JOIN "customers" c ON c.id = st."customerId"
        LEFT JOIN "branches" b ON b.id = COALESCE(e."branchId", st."branchId") AND b."companyId" = e."companyId"
        WHERE e."companyId" = $1
        ORDER BY COALESCE(e."enrollmentDate", e."createdAt") DESC
        LIMIT 500`,
        companyId
      ).catch(() => []),

      prisma.$queryRawUnsafe(
        `SELECT
          (SELECT COUNT(*)::int FROM "education_demo_days"
            WHERE "companyId" = $1
              AND status NOT IN ('CANCELLED', 'COMPLETED')
              AND "scheduledAt" >= NOW()) AS "upcomingDemoDaysCount",
          (SELECT COUNT(*)::int FROM "education_demo_requests"
            WHERE "companyId" = $1
              AND "assignedAttendeeId" IS NOT NULL) AS "assignedRequestsCount"`,
        companyId
      ).catch(() => [{ upcomingDemoDaysCount: 0, assignedRequestsCount: 0 }]),
    ]);

    const items = [];

    for (const r of requestRows || []) {
      const followUpStatus = normalizeFollowUpStatus(r.followUpStatus) || 'NEW';
      items.push({
        id: r.id,
        rowKey: `DEMO_REQUEST:${r.id}`,
        kind: 'DEMO_REQUEST',
        studentName: r.studentName || '',
        guardianName: r.guardianName || '',
        phone: r.phone || '',
        age: r.age ?? null,
        grade: r.grade || '',
        programName: 'طلب ديمو داي (قائمة انتظار)',
        programGroup: 'طلب ديمو داي (قائمة انتظار)',
        subjectName: '',
        packageName: '',
        demoDayId: null,
        demoDayTitle: null,
        scheduledAt: null,
        locationType: r.locationPreference || 'ANY',
        branchId: r.branchId || null,
        branchName: r.branchName || '',
        followUpStatus,
        rawStatus: followUpStatus,
        paymentStatus: null,
        amountPaid: null,
        finalAmount: null,
        notes: cleanDisplayNotes(r.notes),
        sourceChannel: r.sourceChannel || 'OTHER',
        registeredByName: r.registeredByName || '',
        conversationId: r.conversationId || null,
        assignedToId: r.assignedToId || null,
        assignedToName: r.assignedToName || null,
        assignedAt: r.assignedAt || null,
        createdAt: r.createdAt,
      });
    }

    for (const b of bookingRows || []) {
      const rawAtt = String(b.attendanceStatus || 'REGISTERED').toUpperCase();
      const followUpStatus = ATTENDANCE_TO_FOLLOW_UP[rawAtt] || 'NEW';
      items.push({
        id: b.id,
        rowKey: `DEMO_BOOKING:${b.id}`,
        kind: 'DEMO_BOOKING',
        studentName: b.studentName || '',
        guardianName: b.guardianName || '',
        phone: b.phone || '',
        age: b.age ?? null,
        grade: b.grade || '',
        programName: b.demoDayTitle || 'ديمو داي',
        programGroup: b.demoDayTitle || 'ديمو داي',
        subjectName: '',
        packageName: '',
        demoDayId: b.demoDayId,
        demoDayTitle: b.demoDayTitle || '',
        scheduledAt: b.scheduledAt || null,
        locationType: b.locationType || 'ONLINE',
        branchId: b.branchId || null,
        branchName: b.branchName || '',
        followUpStatus,
        rawStatus: rawAtt,
        paymentStatus: null,
        amountPaid: null,
        finalAmount: null,
        notes: cleanDisplayNotes(b.notes),
        sourceChannel: b.sourceChannel || 'OTHER',
        registeredByName: b.registeredByName || '',
        conversationId: b.conversationId || null,
        assignedToId: b.assignedToId || null,
        assignedToName: b.assignedToName || null,
        assignedAt: b.assignedAt || null,
        createdAt: b.createdAt,
      });
    }

    for (const e of enrollmentRows || []) {
      const followUpStatus = e.isActive === false
        ? 'CANCELLED'
        : (normalizeFollowUpStatus(e.followUpStatus) || 'NEW');
      const subjectName = String(e.subjectName || '').trim();
      const packageName = String(e.packageName || '').trim();
      let programName = packageName || subjectName || 'باقة تعليمية';
      if (subjectName && packageName && !packageName.toLowerCase().includes(subjectName.toLowerCase())) {
        programName = `${subjectName} — ${packageName}`;
      }
      const programGroup = subjectName || packageName || 'باقة تعليمية';
      items.push({
        id: e.id,
        rowKey: `ENROLLMENT:${e.id}`,
        kind: 'ENROLLMENT',
        studentName: e.studentName || '',
        guardianName: e.guardianName || '',
        phone: e.phone || '',
        age: e.age ?? null,
        grade: e.grade || '',
        programName,
        programGroup,
        subjectName,
        packageName,
        demoDayId: null,
        demoDayTitle: null,
        scheduledAt: null,
        locationType: e.branchName ? 'OFFLINE' : 'ANY',
        branchId: e.branchId || null,
        branchName: e.branchName || '',
        followUpStatus,
        rawStatus: e.paymentStatus || 'PENDING',
        paymentStatus: e.paymentStatus || 'PENDING',
        amountPaid: Number(e.amountPaid || 0),
        finalAmount: Number(e.finalAmount ?? e.packagePrice ?? 0),
        notes: cleanDisplayNotes(e.notes),
        sourceChannel: 'DASHBOARD',
        registeredByName: '',
        conversationId: null,
        createdAt: e.createdAt,
      });
    }

    items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    // Aggregate counts across all items (before filters)
    const byStatus = { NEW: 0, PHONE_CONFIRMED: 0, ATTENDED: 0, NO_SHOW: 0, CANCELLED: 0 };
    const programMap = new Map();
    let demoRequests = 0;
    let demoBookings = 0;
    let enrollments = 0;

    for (const item of items) {
      byStatus[item.followUpStatus] = (byStatus[item.followUpStatus] || 0) + 1;
      if (item.followUpStatus !== 'CANCELLED') {
        if (item.kind === 'DEMO_REQUEST') demoRequests += 1;
        else if (item.kind === 'DEMO_BOOKING') demoBookings += 1;
        else if (item.kind === 'ENROLLMENT') enrollments += 1;
      }
      const key = item.programGroup || item.programName;
      if (key) {
        const entry = programMap.get(key) || { name: key, kind: item.kind, count: 0 };
        if (item.followUpStatus !== 'CANCELLED') entry.count += 1;
        programMap.set(key, entry);
      }
    }

    const programs = Array.from(programMap.values()).sort((a, b) => b.count - a.count);

    // Apply optional query filters
    const filtered = items.filter((item) => {
      if (kindFilter && kindFilter !== 'ALL' && item.kind !== kindFilter) return false;
      if (statusFilter && statusFilter !== 'ALL' && item.followUpStatus !== statusFilter) return false;
      if (programFilter && programFilter !== 'ALL') {
        const target = programFilter.toLowerCase();
        const matchesProgram =
          String(item.programGroup || '').toLowerCase() === target ||
          String(item.programName || '').toLowerCase().includes(target) ||
          String(item.subjectName || '').toLowerCase().includes(target) ||
          String(item.packageName || '').toLowerCase().includes(target);
        if (!matchesProgram) return false;
      }
      if (searchFilter) {
        const haystack = [
          item.studentName,
          item.guardianName,
          item.phone,
          item.programName,
          item.subjectName,
          item.packageName,
          item.branchName,
          item.notes,
        ].join(' ').toLowerCase();
        const phoneDigits = String(item.phone || '').replace(/\D/g, '');
        const textMatch = haystack.includes(searchFilter);
        const digitMatch = Boolean(searchDigits && phoneDigits.includes(searchDigits));
        if (!textMatch && !digitMatch) return false;
      }
      return true;
    });

    const meta = metaRows?.[0] || {};
    return res.json({
      success: true,
      data: {
        items: filtered,
        totalFiltered: filtered.length,
        counts: {
          total: demoRequests + demoBookings + enrollments,
          allRecords: items.length,
          demoRequests,
          demoBookings,
          enrollments,
          byStatus,
          upcomingDemoDaysCount: Number(meta.upcomingDemoDaysCount || 0),
          assignedRequestsCount: Number(meta.assignedRequestsCount || 0),
        },
        programs,
      },
    });
  } catch (error) {
    console.error('Error in getUnifiedRegistrations:', error);
    return res.status(500).json({ success: false, error: 'فشل جلب لوحة متابعة التسجيلات' });
  }
};

/**
 * 4. Update unified follow-up status across DEMO_REQUEST, DEMO_BOOKING, and ENROLLMENT
 * PUT /api/v1/education/demo-day/registrations/:kind/:id/status
 */
const updateRegistrationFollowUpStatus = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const kind = String(req.params?.kind || '').trim().toUpperCase();
    const id = String(req.params?.id || '').trim();
    const nextStatus = normalizeFollowUpStatus(req.body?.followUpStatus);
    const notesProvided = req.body?.notes !== undefined;
    const cleanNotes = notesProvided ? (String(req.body.notes || '').trim() || null) : undefined;

    if (!['DEMO_REQUEST', 'DEMO_BOOKING', 'ENROLLMENT'].includes(kind)) {
      return res.status(400).json({ success: false, error: 'نوع التسجيل غير صالح' });
    }
    if (!id) return res.status(400).json({ success: false, error: 'معرف التسجيل مطلوب' });
    if (!nextStatus) {
      return res.status(400).json({
        success: false,
        error: `حالة المتابعة غير صالحة. المسموح: ${FOLLOW_UP_STATUSES.join(', ')}`,
      });
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    let updatedCount = 0;
    const confirmedBy = req.user?.id || null;
    if (kind === 'DEMO_REQUEST') {
      updatedCount = await prisma.$executeRawUnsafe(
        `UPDATE "education_demo_requests"
         SET "followUpStatus" = $1,
             "notes" = CASE WHEN $2::boolean THEN $3 ELSE "notes" END,
             "confirmedAt" = CASE WHEN $1 = 'PHONE_CONFIRMED' THEN COALESCE("confirmedAt", NOW()) ELSE "confirmedAt" END,
             "firstContactAt" = CASE WHEN $1 = 'PHONE_CONFIRMED' THEN COALESCE("firstContactAt", NOW()) ELSE "firstContactAt" END,
             "confirmedBy" = CASE WHEN $1 = 'PHONE_CONFIRMED' THEN COALESCE("confirmedBy", $6) ELSE "confirmedBy" END,
             "updatedAt" = NOW()
         WHERE "id" = $4 AND "companyId" = $5`,
        nextStatus,
        notesProvided,
        cleanNotes ?? null,
        id,
        companyId,
        confirmedBy
      );
    } else if (kind === 'DEMO_BOOKING') {
      const attendanceStatus = FOLLOW_UP_TO_ATTENDANCE[nextStatus] || 'REGISTERED';
      updatedCount = await prisma.$executeRawUnsafe(
        `UPDATE "education_demo_attendees"
         SET "attendanceStatus" = $1,
             "notes" = CASE WHEN $2::boolean THEN $3 ELSE "notes" END,
             "confirmedAt" = CASE WHEN $1 = 'CONFIRMED' THEN COALESCE("confirmedAt", NOW()) ELSE "confirmedAt" END,
             "firstContactAt" = CASE WHEN $1 = 'CONFIRMED' THEN COALESCE("firstContactAt", NOW()) ELSE "firstContactAt" END,
             "confirmedBy" = CASE WHEN $1 = 'CONFIRMED' THEN COALESCE("confirmedBy", $6) ELSE "confirmedBy" END,
             "updatedAt" = NOW()
         WHERE "id" = $4 AND "companyId" = $5`,
        attendanceStatus,
        notesProvided,
        cleanNotes ?? null,
        id,
        companyId,
        confirmedBy
      );
    } else if (kind === 'ENROLLMENT') {
      updatedCount = await prisma.$executeRawUnsafe(
        `UPDATE "education_enrollments"
         SET "followUpStatus" = $1,
             "notes" = CASE WHEN $2::boolean THEN $3 ELSE "notes" END,
             "updatedAt" = NOW()
         WHERE "id" = $4 AND "companyId" = $5`,
        nextStatus,
        notesProvided,
        cleanNotes ?? null,
        id,
        companyId
      );
    }

    if (!updatedCount) {
      return res.status(404).json({ success: false, error: 'التسجيل غير موجود' });
    }

    logEducationEvent({
      companyId,
      req,
      action: 'UPDATE_REGISTRATION_FOLLOWUP',
      entityType: kind === 'ENROLLMENT' ? 'ENROLLMENT' : 'DEMO_DAY',
      entityId: id,
      description: `تم تحديث حالة متابعة التسجيل (${kind}) إلى ${nextStatus}`,
      details: { kind, followUpStatus: nextStatus },
    }).catch((e) => console.warn('[RegistrationFollowUpAudit]', e.message));

    return res.json({
      success: true,
      data: { id, kind, followUpStatus: nextStatus },
      message: 'تم تحديث حالة المتابعة بنجاح',
    });
  } catch (error) {
    console.error('Error in updateRegistrationFollowUpStatus:', error);
    return res.status(500).json({ success: false, error: 'فشل تحديث حالة المتابعة' });
  }
};

/**
 * 5. Assign one or multiple waiting Demo Day requests into a scheduled Demo Day event
 * POST /api/v1/education/demo-day/requests/assign
 * POST /api/v1/education/demo-day/requests/:requestId/assign
 */
const assignDemoDayRequests = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const singleId = req.params?.requestId ? String(req.params.requestId).trim() : null;
    const rawIds = singleId
      ? [singleId]
      : (Array.isArray(req.body?.requestIds) ? req.body.requestIds : []);
    const requestIds = Array.from(new Set(rawIds.map((x) => String(x || '').trim()).filter(Boolean)));
    const demoDayId = String(req.body?.demoDayId || '').trim();

    if (!demoDayId) {
      return res.status(400).json({ success: false, error: 'يجب تحديد فعالية الديمو داي المستهدفة' });
    }
    if (!requestIds.length) {
      return res.status(400).json({ success: false, error: 'يجب تحديد طلب واحد على الأقل للتحويل' });
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const demoDays = await prisma.$queryRawUnsafe(
      `SELECT d.*, b.name AS "branchName", b.classrooms AS "branchClassrooms"
       FROM "education_demo_days" d
       LEFT JOIN "branches" b ON b.id = d."branchId" AND b."companyId" = d."companyId"
       WHERE d.id = $1 AND d."companyId" = $2`,
      demoDayId,
      companyId
    );
    const demoDay = demoDays?.[0];
    if (!demoDay) {
      return res.status(404).json({ success: false, error: 'فعالية الديمو داي المستهدفة غير موجودة' });
    }
    if (isDemoEventClosed(demoDay)) {
      return res.status(409).json({ success: false, error: 'الفعالية المستهدفة مغلقة أو منتهية' });
    }
    demoDay.classroomName = resolveClassroomName(demoDay.classroomId, demoDay.branchClassrooms, demoDay.room);

    const [countRow] = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS total FROM "education_demo_attendees"
       WHERE "demoDayId" = $1 AND "companyId" = $2
         AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'`,
      demoDayId,
      companyId
    );
    let currentSeats = Number(countRow?.total || 0);
    const capacity = Number(demoDay.capacity || 0);

    const { isSupervisor } = await resolveActor(req.user, companyId);
    const pendingRequests = await prisma.$queryRawUnsafe(
      `SELECT * FROM "education_demo_requests"
       WHERE "companyId" = $1 AND "id" = ANY($2::text[]) AND "assignedAttendeeId" IS NULL
         AND ($3::boolean OR "assignedToId" = $4)`,
      companyId,
      requestIds,
      isSupervisor,
      req.user?.id || ''
    );
    if (!pendingRequests.length) {
      return res.status(404).json({ success: false, error: 'لا توجد طلبات انتظار صالحة للتحويل' });
    }

    const existingAttendees = await prisma.$queryRawUnsafe(
      `SELECT id, "studentName", phone FROM "education_demo_attendees"
       WHERE "demoDayId" = $1 AND "companyId" = $2
         AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'`,
      demoDayId,
      companyId
    ).catch(() => []);

    const assigned = [];
    const skipped = [];

    for (const item of pendingRequests) {
      // The booking confirmation names the child, so a nameless request cannot be booked.
      if (isPendingChild(item)) {
        skipped.push({ requestId: item.id, studentName: item.studentName, reason: 'اسم الطفل ناقص، سجّله من الفعالية باسمه ونفس الرقم' });
        continue;
      }
      const reqDigits = String(item.phone || '').replace(/\D/g, '').slice(-9);
      const dup = (existingAttendees || []).find(
        (att) => String(att.phone || '').replace(/\D/g, '').slice(-9) === reqDigits
          && isSameChildName(att.studentName, item.studentName)
      );

      if (dup) {
        await prisma.$executeRawUnsafe(
          `UPDATE "education_demo_requests"
           SET "assignedDemoDayId" = $1, "assignedAttendeeId" = $2, "assignedAt" = NOW(), "updatedAt" = NOW()
           WHERE "id" = $3 AND "companyId" = $4`,
          demoDayId,
          dup.id,
          item.id,
          companyId
        );
        assigned.push({ requestId: item.id, attendeeId: dup.id, studentName: item.studentName, linkedExisting: true });
        continue;
      }

      if (capacity > 0 && currentSeats >= capacity) {
        skipped.push({ requestId: item.id, studentName: item.studentName, reason: 'السعة القصوى للفعالية مكتملة' });
        continue;
      }

      const attendeeId = generateAttendeeId();
      const mappedAttendance = FOLLOW_UP_TO_ATTENDANCE[normalizeFollowUpStatus(item.followUpStatus) || 'NEW'] || 'REGISTERED';
      const resolvedBranchId = item.branchId || demoDay.branchId || null;

      await prisma.$executeRawUnsafe(
        `INSERT INTO "education_demo_attendees" (
          "id", "companyId", "demoDayId", "customerId", "studentName", "guardianName",
          "phone", "age", "grade", "attendanceStatus", "conversionStatus",
          "branchId", "notes", "conversationId",
          "registeredByType", "registeredByName", "sourceChannel",
          "assignedToId", "assignedToName", "assignedAt",
          "leadAssignedAt", "assignmentStrategy", "firstContactAt", "lastCallAttemptAt",
          "callAttempts", "lastCallResult", "nextCallbackAt", "slaEscalatedAt",
          "slaReassignedCount", "confirmedAt", "confirmedBy", "callbackRemindedAt",
          "createdAt", "updatedAt"
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, 'PENDING',
          $11, $12, $13,
          $14, $15, $16,
          $17, $18, CASE WHEN $17::text IS NOT NULL THEN COALESCE($19, NOW()) ELSE NULL END,
          $20, $21, $22, $23,
          $24, $25, $26, $27,
          $28, $29, $30, $31,
          NOW(), NOW()
        )`,
        attendeeId,
        companyId,
        demoDayId,
        item.customerId || null,
        item.studentName,
        item.guardianName || null,
        item.phone,
        item.age ?? null,
        item.grade || null,
        mappedAttendance,
        resolvedBranchId,
        item.notes || null,
        item.conversationId || null,
        item.registeredByType || 'EMPLOYEE',
        item.registeredByName || 'قائمة انتظار الديمو داي',
        item.sourceChannel || 'OTHER',
        item.assignedToId || null,
        item.assignedToName || null,
        item.assignedAt || null,
        item.leadAssignedAt || null,
        item.assignmentStrategy || null,
        item.firstContactAt || null,
        item.lastCallAttemptAt || null,
        Number(item.callAttempts || 0),
        item.lastCallResult || null,
        item.nextCallbackAt || null,
        item.slaEscalatedAt || null,
        Number(item.slaReassignedCount || 0),
        item.confirmedAt || null,
        item.confirmedBy || null,
        item.callbackRemindedAt || null
      );

      if (!item.assignedToId) {
        try {
          await demoLeadDistributionService.autoAssignDemoLead({
            companyId,
            kind: 'DEMO_BOOKING',
            recordId: attendeeId,
            customerId: item.customerId || null,
            branchId: resolvedBranchId,
            studentName: item.studentName,
            phone: item.phone,
            prismaClient: prisma,
          });
        } catch (distErr) {
          console.warn('[DemoDayAssignWaitlist] auto-assign warn:', distErr.message);
        }
      }

      await prisma.$executeRawUnsafe(
        `UPDATE "education_demo_requests"
         SET "assignedDemoDayId" = $1, "assignedAttendeeId" = $2, "assignedAt" = NOW(), "updatedAt" = NOW()
         WHERE "id" = $3 AND "companyId" = $4`,
        demoDayId,
        attendeeId,
        item.id,
        companyId
      );

      currentSeats += 1;
      existingAttendees.push({ id: attendeeId, studentName: item.studentName, phone: item.phone });
      assigned.push({ requestId: item.id, attendeeId, studentName: item.studentName, linkedExisting: false });

      // Best-effort WhatsApp confirmation when moved from waitlist to a scheduled session
      try {
        const educationNotificationService = require('../services/educationNotificationService');
        Promise.race([
          educationNotificationService.notifyDemoDayRegistered({
            companyId,
            demoDay,
            attendee: {
              id: attendeeId,
              studentName: item.studentName,
              guardianName: item.guardianName,
              phone: item.phone,
              age: item.age,
            },
            leadSource: item.sourceChannel || 'WHATSAPP',
          }),
          new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
        ]).catch(() => {});
      } catch (_) {}
    }

    logEducationEvent({
      companyId,
      req,
      action: 'ASSIGN_DEMO_REQUEST',
      entityType: 'DEMO_DAY',
      entityId: demoDayId,
      entityName: demoDay.title,
      description: `تم تحويل ${assigned.length} طلب انتظار إلى فعالية الديمو داي: ${demoDay.title}`,
      details: { demoDayId, assignedCount: assigned.length, skippedCount: skipped.length },
    }).catch((e) => console.warn('[AssignDemoRequestAudit]', e.message));

    return res.json({
      success: true,
      data: {
        demoDayId,
        demoDayTitle: demoDay.title,
        assignedCount: assigned.length,
        skippedCount: skipped.length,
        assigned,
        skipped,
      },
      message: assigned.length
        ? `تم تحويل ${assigned.length} طلب إلى فعالية «${demoDay.title}» بنجاح`
        : `لم يتم تحويل أي طلب (${skipped[0]?.reason || 'السعة مكتملة'})`,
    });
  } catch (error) {
    console.error('Error in assignDemoDayRequests:', error);
    return res.status(500).json({ success: false, error: 'فشل تحويل الطلبات إلى فعالية الديمو داي' });
  }
};

/**
 * 6. Delete a Demo Day waitlist request
 * DELETE /api/v1/education/demo-day/requests/:requestId
 */
const deleteDemoDayRequest = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const requestId = String(req.params?.requestId || '').trim();
    if (!requestId) return res.status(400).json({ success: false, error: 'معرف الطلب مطلوب' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const deleted = await prisma.$executeRawUnsafe(
      `DELETE FROM "education_demo_requests" WHERE "id" = $1 AND "companyId" = $2`,
      requestId,
      companyId
    );
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'الطلب غير موجود' });
    }

    logEducationEvent({
      companyId,
      req,
      action: 'DELETE_DEMO_REQUEST',
      entityType: 'DEMO_DAY',
      entityId: requestId,
      description: `تم حذف طلب ديمو داي من قائمة الانتظار (${requestId})`,
    }).catch(() => {});

    return res.json({ success: true, message: 'تم حذف الطلب بنجاح' });
  } catch (error) {
    console.error('Error in deleteDemoDayRequest:', error);
    return res.status(500).json({ success: false, error: 'فشل حذف الطلب' });
  }
};

/**
 * 7. Get Demo Day Lead Distribution Settings & Eligible Staff
 * GET /api/v1/education/demo-day/lead-distribution/settings
 */
const getLeadDistributionSettings = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const [config, staff, unassignedRows] = await Promise.all([
      demoLeadDistributionService.getDistributionConfig(companyId, prisma),
      demoLeadDistributionService.listEligibleStaff(companyId, prisma),
      prisma.$queryRawUnsafe(
        `SELECT
          (SELECT COUNT(*)::int FROM "education_demo_requests"
            WHERE "companyId" = $1 AND "assignedAttendeeId" IS NULL AND "assignedToId" IS NULL
              AND COALESCE("followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED')) AS reqs,
          (SELECT COUNT(*)::int FROM "education_demo_attendees"
            WHERE "companyId" = $1 AND "assignedToId" IS NULL
              AND COALESCE("attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')) AS bookings`,
        companyId
      ).catch(() => [{ reqs: 0, bookings: 0 }]),
    ]);

    const counts = unassignedRows?.[0] || {};
    return res.json({
      success: true,
      data: {
        config,
        staff,
        strategies: demoLeadDistributionService.STRATEGIES,
        unassignedCount: Number(counts.reqs || 0) + Number(counts.bookings || 0),
      },
    });
  } catch (error) {
    console.error('Error in getLeadDistributionSettings:', error);
    return res.status(500).json({ success: false, error: 'فشل جلب إعدادات توزيع الليدز' });
  }
};

/**
 * 8. Update Demo Day Lead Distribution Settings (Owner / Manager approval)
 * PUT /api/v1/education/demo-day/lead-distribution/settings
 */
const updateLeadDistributionSettings = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const actor = {
      id: req.user?.id || null,
      email: req.user?.email || null,
      name: [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ').trim() || req.user?.name || req.user?.email || null,
    };

    const updated = await demoLeadDistributionService.updateDistributionConfig(
      companyId,
      req.body || {},
      actor,
      prisma
    );

    logEducationEvent({
      companyId,
      req,
      action: 'UPDATE_DEMO_LEAD_DISTRIBUTION_SETTINGS',
      entityType: 'DEMO_DAY',
      entityId: companyId,
      description: updated.enabled
        ? `تم تفعيل التوزيع التلقائي لليدز الديمو داي (${updated.strategy})`
        : 'تم إيقاف التوزيع التلقائي لليدز الديمو داي',
      details: {
        enabled: updated.enabled,
        strategy: updated.strategy,
        assigneesCount: updated.assigneeUserIds.length,
      },
    }).catch(() => {});

    return res.json({
      success: true,
      data: updated,
      message: updated.enabled
        ? 'تم حفظ وتفعيل التوزيع التلقائي للـ Leads في الديمو داي'
        : 'تم حفظ إعدادات توزيع الـ Leads',
    });
  } catch (error) {
    console.error('Error in updateLeadDistributionSettings:', error);
    return res.status(500).json({ success: false, error: 'فشل حفظ إعدادات توزيع الليدز' });
  }
};

/**
 * 9. Run auto-distribution immediately on unassigned Demo Day leads
 * POST /api/v1/education/demo-day/lead-distribution/run
 */
const runLeadDistribution = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    const result = await demoLeadDistributionService.distributeUnassignedLeads(companyId, prisma);
    if (result.reason === 'no_candidates') {
      return res.status(400).json({
        success: false,
        error: 'اختر موظفاً واحداً على الأقل في قائمة التوزيع قبل التشغيل',
      });
    }

    logEducationEvent({
      companyId,
      req,
      action: 'RUN_DEMO_LEAD_DISTRIBUTION',
      entityType: 'DEMO_DAY',
      entityId: companyId,
      description: `تم توزيع ${result.distributedCount} ليد ديمو داي تلقائياً على الفريق`,
      details: result,
    }).catch(() => {});

    return res.json({
      success: true,
      data: result,
      message: result.distributedCount > 0
        ? `تم توزيع ${result.distributedCount} ليد على الفريق بنجاح`
        : 'لا توجد ليدز غير معيّنة للتوزيع حالياً',
    });
  } catch (error) {
    console.error('Error in runLeadDistribution:', error);
    return res.status(500).json({ success: false, error: 'فشل تشغيل توزيع الليدز' });
  }
};

/**
 * 10. Manually assign/reassign a Demo Day registration lead
 * PUT /api/v1/education/demo-day/registrations/:kind/:id/assignee
 */
const assignRegistrationAssignee = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const kind = String(req.params?.kind || '').trim().toUpperCase();
    const id = String(req.params?.id || '').trim();
    const rawAssignedToId = req.body?.assignedToId ? String(req.body.assignedToId).trim() : null;

    if (!['DEMO_REQUEST', 'DEMO_BOOKING'].includes(kind)) {
      return res.status(400).json({ success: false, error: 'يمكن تعيين مسؤول المتابعة لطلبات وحجوزات الديمو داي فقط' });
    }
    if (!id) return res.status(400).json({ success: false, error: 'معرف السجل مطلوب' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    let assignee = null;
    if (rawAssignedToId) {
      const staff = await demoLeadDistributionService.listEligibleStaff(companyId, prisma);
      assignee = staff.find((s) => s.id === rawAssignedToId) || null;
      if (!assignee) {
        return res.status(400).json({ success: false, error: 'الموظف غير موجود أو غير نشط في هذه الشركة' });
      }
    }

    const row = kind === 'DEMO_REQUEST'
      ? (await prisma.$queryRawUnsafe(
          `SELECT id, "customerId", "studentName", phone FROM "education_demo_requests" WHERE id = $1 AND "companyId" = $2`,
          id,
          companyId
        ))[0]
      : (await prisma.$queryRawUnsafe(
          `SELECT id, "customerId", "studentName", phone FROM "education_demo_attendees" WHERE id = $1 AND "companyId" = $2`,
          id,
          companyId
        ))[0];

    if (!row) {
      return res.status(404).json({ success: false, error: 'السجل غير موجود' });
    }

    const applied = await demoLeadDistributionService.applyAssignmentToRecord({
      companyId,
      kind,
      recordId: id,
      customerId: row.customerId || null,
      assignee,
      syncCustomerOwner: true,
      notifyAssignee: Boolean(assignee),
      studentName: row.studentName,
      phone: row.phone,
      prismaClient: prisma,
    });

    logEducationEvent({
      companyId,
      req,
      action: 'ASSIGN_DEMO_LEAD',
      entityType: 'DEMO_DAY',
      entityId: id,
      entityName: row.studentName,
      description: assignee
        ? `تم إسناد ليد الديمو داي (${row.studentName}) إلى ${assignee.name}`
        : `تم إلغاء إسناد ليد الديمو داي (${row.studentName})`,
      details: { kind, assignedToId: applied.assignedToId, assignedToName: applied.assignedToName },
    }).catch(() => {});

    return res.json({
      success: true,
      data: { id, kind, ...applied },
      message: assignee ? `تم إسناد الليد إلى ${assignee.name}` : 'تم إلغاء تعيين المسؤول',
    });
  } catch (error) {
    console.error('Error in assignRegistrationAssignee:', error);
    return res.status(500).json({ success: false, error: 'فشل تحديث مسؤول المتابعة' });
  }
};

module.exports = {
  getCompanyId,
  FOLLOW_UP_STATUSES,
  ATTENDANCE_TO_FOLLOW_UP,
  FOLLOW_UP_TO_ATTENDANCE,
  createDemoDayRequest,
  createPublicDemoDayRequest,
  saveDemoDayRequest,
  listDemoDayRequests,
  getUnifiedRegistrations,
  updateRegistrationFollowUpStatus,
  assignDemoDayRequests,
  deleteDemoDayRequest,
  getLeadDistributionSettings,
  updateLeadDistributionSettings,
  runLeadDistribution,
  assignRegistrationAssignee,
};
