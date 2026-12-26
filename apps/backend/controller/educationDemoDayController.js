const sharedDatabase = require('../services/sharedDatabase');
const getSharedPrismaClient = () => sharedDatabase.getSharedPrismaClient();
const {
  ensureTablesExist,
  generateDemoDayId,
  generateAttendeeId,
  resolveClassroomName
} = require('../services/educationDemoDayService');
const { logEducationEvent } = require('../services/educationAuditService');
const demoLeadDistributionService = require('../services/educationDemoLeadDistributionService');
const { generateUniqueStudentCode } = require('./educationStudentsController');
const {
  normalizeSourceChannel,
  normalizeRegisteredByType,
  extractAttributionFromNotes,
  buildAttributionTag,
  getChannelArabicLabel,
  getRegisteredByTypeArabicLabel,
} = require('../services/educationAttributionHelper');

const DISALLOWED_ROLES = new Set(['SHIPPING_CLIENT', 'STUDENT', 'CUSTOMER', 'COURIER']);

const getCompanyId = (req) => {
  const userRole = String(req.user?.role || '').toUpperCase();
  if (DISALLOWED_ROLES.has(userRole)) return null;
  const headerCid = req.headers?.['x-company-id'] || req.headers?.['X-Company-Id'] || req.query?.companyId;
  if (headerCid) {
    if (userRole === 'SUPER_ADMIN') return String(headerCid).trim();
    if (req.user?.companyId === headerCid) return String(headerCid).trim();
    const hasCompany = Array.isArray(req.user?.userCompanies) && req.user.userCompanies.some(uc => uc.companyId === headerCid || uc.company?.id === headerCid);
    if (hasCompany) return String(headerCid).trim();
  }
  return req.user?.companyId || req.user?.effectiveCompanyId || req.user?.userCompanies?.[0]?.companyId || null;
};

// Public (unauthenticated) helpers -------------------------------------------------
const resolvePublicCompanyId = (req) =>
  String(req.query?.companyId || req.headers?.['x-company-id'] || req.headers?.['X-Company-Id'] || '').trim() || null;

// «10-13» / 12 / «12 سنة» → 12 ؛ «other» → null (مش بندس رقم غلط)
const parseAgeValue = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 && value < 120 ? Math.trunc(value) : null;
  const match = String(value).match(/\d+/);
  if (!match) return null;
  const num = parseInt(match[0], 10);
  return Number.isFinite(num) && num > 0 && num < 120 ? num : null;
};

// الفعالية مقفولة؟ (ملغية/خلصت/الوقت عدّى) → مفيش تسجيل جديد
const isDemoEventClosed = (event) => {
  const status = String(event?.status || '').toUpperCase();
  if (status === 'CANCELLED' || status === 'COMPLETED') return true;
  const start = new Date(event?.scheduledAt).getTime();
  if (!Number.isFinite(start)) return false;
  const duration = (parseInt(event?.durationMinutes, 10) || 60) * 60000;
  return start + duration < Date.now();
};

const sendDemoNotificationSafely = async (payload, timeoutMs = 2500) => {
  try {
    const educationNotificationService = require('../services/educationNotificationService');
    const result = await Promise.race([
      educationNotificationService.notifyDemoDayRegistered(payload),
      new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    if (!result || typeof result !== 'object') return false;
    return result.success !== false;
  } catch (err) {
    console.warn('[DemoDayWhatsApp] notify warn:', err.message);
    return false;
  }
};

// Service identities have no users row: forwarding their id to activity_logs
// violates the userId FK and the audit row is dropped silently — the merchant
// then sees a demo day that changed with no one to blame. Both the raw service
// token (role AI_SERVICE) and the synthetic attendees identity ('ai-agent')
// are recorded as an AI_AGENT actor instead (no userId, FK-safe).
const SERVICE_ACTOR_IDS = new Set(['ai-agent', 'ai-service', 'manager-service']);
const isServiceActor = (req) =>
  String(req?.user?.role || '').toUpperCase() === 'AI_SERVICE' ||
  req?.user?.service === true ||
  SERVICE_ACTOR_IDS.has(String(req?.user?.id || '').toLowerCase());
const auditActor = (req) =>
  isServiceActor(req)
    ? {
        userName:
          req.user?.name ||
          [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ') ||
          'وكيل آلي',
        userRole: 'AI_AGENT',
        actorType: 'AI_AGENT',
      }
    : { req };

// 0. Public list of upcoming bookable demo days (used by storefront booking form)
const getPublicUpcomingDemoDays = async (req, res) => {
  try {
    const companyId = resolvePublicCompanyId(req);
    if (!companyId) {
      return res.status(400).json({ success: false, error: 'companyId مطلوب' });
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const rows = await prisma.$queryRawUnsafe(`
      SELECT
        d.id,
        d.title,
        d.description,
        d."scheduledAt",
        d."durationMinutes",
        d."locationType",
        d.room,
        d.capacity,
        d.status,
        b.name AS "branchName",
        b.city AS "branchCity",
        s.name AS "subjectName",
        COALESCE(x.total, 0)::integer AS "registeredCount"
      FROM "education_demo_days" d
      LEFT JOIN "branches" b ON b.id = d."branchId" AND b."companyId" = d."companyId"
      LEFT JOIN "education_subjects" s ON s.id = d."subjectId" AND s."companyId" = d."companyId"
      LEFT JOIN (
        SELECT "demoDayId", COUNT(*)::integer AS total
        FROM "education_demo_attendees"
        WHERE COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'
        GROUP BY "demoDayId"
      ) x ON x."demoDayId" = d.id
      WHERE d."companyId" = $1
        AND d.status NOT IN ('CANCELLED', 'COMPLETED')
        AND d."scheduledAt" >= NOW()
      ORDER BY d."scheduledAt" ASC
      LIMIT 20
    `, companyId);

    const data = (rows || [])
      .map((row) => {
        const registeredCount = Number(row.registeredCount || 0);
        const capacity = Number(row.capacity || 0);
        return {
          ...row,
          registeredCount,
          capacity,
          spotsLeft: Math.max(0, capacity - registeredCount),
        };
      })
      .filter((row) => row.spotsLeft > 0);

    res.json({ success: true, data });
  } catch (error) {
    console.error('Error in getPublicUpcomingDemoDays:', error);
    res.status(500).json({ success: false, error: 'فشل جلب مواعيد الديمو داي' });
  }
};

// 1. Get all demo days with counts
const getAllDemoDays = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const { status, search } = req.query;

    let query = `
      SELECT 
        d.*,
        s.name AS "subjectName",
        t.name AS "teacherName",
        b.name AS "branchName",
        b.address AS "branchAddress",
        b.city AS "branchCity",
        b.phone AS "branchPhone",
        b.classrooms AS "branchClassrooms",
        COALESCE(d."googleMapsUrl", b."googleMapsUrl") AS "branchGoogleMapsUrl",
        COALESCE(a.total_attendees, 0)::integer AS "totalAttendees",
        COALESCE(a.attended_count, 0)::integer AS "attendedCount",
        COALESCE(a.converted_count, 0)::integer AS "convertedCount"
      FROM "education_demo_days" d
      LEFT JOIN "education_subjects" s ON s.id = d."subjectId" AND s."companyId" = d."companyId"
      LEFT JOIN "education_teachers" t ON t.id = d."teacherId" AND t."companyId" = d."companyId"
      LEFT JOIN "branches" b ON b.id = d."branchId" AND b."companyId" = d."companyId"
      LEFT JOIN (
        SELECT 
          "demoDayId",
          COUNT(*)::integer AS total_attendees,
          COUNT(*) FILTER (WHERE "attendanceStatus" = 'ATTENDED')::integer AS attended_count,
          COUNT(*) FILTER (WHERE "conversionStatus" = 'CONVERTED')::integer AS converted_count
        FROM "education_demo_attendees"
        WHERE "companyId" = $1
          AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'
        GROUP BY "demoDayId"
      ) a ON a."demoDayId" = d.id
      WHERE d."companyId" = $1
    `;

    const params = [companyId];

    if (status && status !== 'ALL') {
      params.push(status);
      query += ` AND d.status = $${params.length}`;
    }

    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      query += ` AND (d.title ILIKE $${params.length} OR d.description ILIKE $${params.length})`;
    }

    query += ` ORDER BY d."scheduledAt" DESC`;

    const demoDays = await prisma.$queryRawUnsafe(query, ...params);
    const sanitized = (demoDays || []).map(d => ({
      ...d,
      classroomName: resolveClassroomName(d.classroomId, d.branchClassrooms, d.room),
      totalAttendees: Number(d.totalAttendees || 0),
      attendedCount: Number(d.attendedCount || 0),
      convertedCount: Number(d.convertedCount || 0)
    }));

    res.json({ success: true, data: sanitized });
  } catch (error) {
    console.error('Error in getAllDemoDays:', error);
    res.status(500).json({ success: false, error: 'فشل جلب فعاليات الديمو داي' });
  }
};

// 2. Get single demo day with its attendees
const getDemoDayById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const demoDays = await prisma.$queryRawUnsafe(`
      SELECT 
        d.*,
        s.name AS "subjectName",
        t.name AS "teacherName",
        b.name AS "branchName",
        b.address AS "branchAddress",
        b.city AS "branchCity",
        b.phone AS "branchPhone",
        b.classrooms AS "branchClassrooms",
        COALESCE(d."googleMapsUrl", b."googleMapsUrl") AS "branchGoogleMapsUrl"
      FROM "education_demo_days" d
      LEFT JOIN "education_subjects" s ON s.id = d."subjectId" AND s."companyId" = d."companyId"
      LEFT JOIN "education_teachers" t ON t.id = d."teacherId" AND t."companyId" = d."companyId"
      LEFT JOIN "branches" b ON b.id = d."branchId" AND b."companyId" = d."companyId"
      WHERE d.id = $1 AND d."companyId" = $2
    `, id, companyId);

    if (!demoDays.length) {
      return res.status(404).json({ success: false, error: 'الفعالية غير موجودة' });
    }

    const event = demoDays[0];
    const classroomName = resolveClassroomName(event.classroomId, event.branchClassrooms, event.room);

    const attendees = await prisma.$queryRawUnsafe(`
      SELECT 
        a.*,
        c."leadStage",
        c."leadPriority",
        COALESCE(b.name, d_b.name) AS "branchName",
        COALESCE(b.city, d_b.city) AS "branchCity",
        COALESCE(b.address, d_b.address) AS "branchAddress",
        stu.code AS "studentCode"
      FROM "education_demo_attendees" a
      LEFT JOIN "customers" c ON c.id = a."customerId"
      LEFT JOIN "education_demo_days" d ON d.id = a."demoDayId"
      LEFT JOIN "branches" b ON b.id = a."branchId"
      LEFT JOIN "branches" d_b ON d_b.id = d."branchId"
      LEFT JOIN "education_students" stu ON stu.id = a."convertedStudentId"
      WHERE a."demoDayId" = $1 AND a."companyId" = $2
      ORDER BY a."createdAt" DESC
    `, id, companyId);

    // اربط كل حاضر بمحادثته: (٠) المحادثة المخزنة وقت التسجيل، (١) بنفس customerId، (٢) بآخر ٩ أرقام من الهاتف
    try {
      const last9 = (value) => String(value || '').replace(/\D/g, '').slice(-9);

      const storedIds = [...new Set(attendees.map((row) => row.conversationId).filter(Boolean))];
      const storedById = new Map();
      if (storedIds.length > 0) {
        const rows = await prisma.$queryRawUnsafe(`
          SELECT id, channel FROM "conversations"
          WHERE "companyId" = $1 AND id = ANY($2::text[])
        `, companyId, storedIds);
        rows.forEach((row) => storedById.set(row.id, row));
      }

      const customerIds = [...new Set(attendees.map((row) => row.customerId).filter(Boolean))];

      const conversationByCustomer = new Map();
      if (customerIds.length > 0) {
        const rows = await prisma.$queryRawUnsafe(`
          SELECT DISTINCT ON ("customerId") "customerId", id, channel
          FROM "conversations"
          WHERE "companyId" = $1 AND "customerId" = ANY($2::text[])
          ORDER BY "customerId", "updatedAt" DESC
        `, companyId, customerIds);
        rows.forEach((row) => conversationByCustomer.set(row.customerId, row));
      }

      const missing = attendees.filter(
        (row) => !storedById.has(row.conversationId) && !conversationByCustomer.has(row.customerId),
      );
      const phoneKeys = [...new Set(missing.map((row) => last9(row.phone)).filter((key) => key.length >= 8))];

      const conversationByPhone = new Map();
      if (phoneKeys.length > 0) {
        const rows = await prisma.$queryRawUnsafe(`
          SELECT DISTINCT ON (phone_key) phone_key, id, channel
          FROM (
            SELECT
              RIGHT(regexp_replace(COALESCE(c."phone", c."phoneNormalized", ''), '\\D', '', 'g'), 9) AS phone_key,
              cv.id,
              cv.channel,
              cv."updatedAt"
            FROM "conversations" cv
            JOIN "customers" c ON c.id = cv."customerId" AND c."companyId" = cv."companyId"
            WHERE cv."companyId" = $1
              AND RIGHT(regexp_replace(COALESCE(c."phone", c."phoneNormalized", ''), '\\D', '', 'g'), 9) = ANY($2::text[])
          ) matched
          ORDER BY phone_key, "updatedAt" DESC
        `, companyId, phoneKeys);
        rows.forEach((row) => conversationByPhone.set(row.phone_key, row));
      }

      // آخر محاولة للصفوف القديمة اللي اتعمل لها عميل مكرر (عميل الشات بدون رقم):
      // مطابقة الاسم بالكامل — بنقبلها بس لو الاسم فريد (عميل واحد بس بنفس الاسم)
      const stillMissing = missing.filter((row) => !conversationByPhone.get(last9(row.phone)));
      const conversationByName = new Map();
      if (stillMissing.length > 0) {
        const normalizeName = (value) => String(value || '')
          .replace(/[\u0640\u064B-\u0652]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();
        const nameKeys = [...new Set(
          stillMissing.flatMap((row) => [normalizeName(row.studentName), normalizeName(row.guardianName)]),
        )].filter((key) => key.split(' ').filter(Boolean).length >= 2);

        if (nameKeys.length > 0) {
          const rows = await prisma.$queryRawUnsafe(`
            SELECT
              lower(regexp_replace(trim(COALESCE(c."firstName", '') || ' ' || COALESCE(c."lastName", '')), '\\s+', ' ', 'g')) AS name_key,
              c.id AS customer_id,
              cv.id,
              cv.channel,
              cv."updatedAt"
            FROM "conversations" cv
            JOIN "customers" c ON c.id = cv."customerId" AND c."companyId" = cv."companyId"
            WHERE cv."companyId" = $1
              AND lower(regexp_replace(trim(COALESCE(c."firstName", '') || ' ' || COALESCE(c."lastName", '')), '\\s+', ' ', 'g')) = ANY($2::text[])
            ORDER BY cv."updatedAt" DESC
          `, companyId, nameKeys);

          const grouped = new Map();
          rows.forEach((row) => {
            if (!grouped.has(row.name_key)) grouped.set(row.name_key, []);
            grouped.get(row.name_key).push(row);
          });
          grouped.forEach((list, key) => {
            const uniqueCustomers = new Set(list.map((row) => row.customer_id));
            if (uniqueCustomers.size === 1) conversationByName.set(key, list[0]);
          });
        }
      }

      attendees.forEach((row) => {
        const normalizedName = (value) => String(value || '')
          .replace(/[\u0640\u064B-\u0652]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();
        const resolved = storedById.get(row.conversationId)
          || conversationByCustomer.get(row.customerId)
          || conversationByPhone.get(last9(row.phone))
          || conversationByName.get(normalizedName(row.studentName))
          || conversationByName.get(normalizedName(row.guardianName));
        row.conversationId = resolved?.id || null;
        row.conversationChannel = resolved?.channel || null;
      });
    } catch (convError) {
      console.warn('[DemoDay] conversation link lookup warn:', convError.message);
      attendees.forEach((row) => {
        if (row.conversationId === undefined) row.conversationId = null;
        if (row.conversationChannel === undefined) row.conversationChannel = null;
      });
    }

    res.json({
      success: true,
      data: {
        ...event,
        classroomName,
        attendees
      }
    });
  } catch (error) {
    console.error('Error in getDemoDayById:', error);
    res.status(500).json({ success: false, error: 'فشل جلب تفاصيل الديمو داي' });
  }
};

// 3. Create Demo Day
const createDemoDay = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const {
      title,
      description,
      subjectId,
      teacherId,
      scheduledAt,
      durationMinutes,
      locationType,
      meetingLink,
      room,
      capacity,
      notes,
      branchId,
      classroomId,
      googleMapsUrl
    } = req.body;

    if (!title || !scheduledAt) {
      return res.status(400).json({ success: false, error: 'عنوان الفعالية وتاريخ الانعقاد مطلوبان' });
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const id = generateDemoDayId();
    const duration = parseInt(durationMinutes, 10) || 60;
    const cap = parseInt(capacity, 10) || 20;
    const loc = locationType === 'OFFLINE' ? 'OFFLINE' : 'ONLINE';
    const parsedDate = new Date(scheduledAt);

    let finalBranchId = branchId ? String(branchId).trim() : null;
    let finalClassroomId = classroomId ? String(classroomId).trim() : null;
    let finalGoogleMapsUrl = googleMapsUrl ? String(googleMapsUrl).trim() : null;

    // If branchId is provided and googleMapsUrl is empty, auto-lookup branch's googleMapsUrl
    if (finalBranchId && !finalGoogleMapsUrl) {
      try {
        const branchRows = await prisma.$queryRawUnsafe(`
          SELECT "googleMapsUrl" FROM "branches" WHERE id = $1 AND "companyId" = $2
        `, finalBranchId, companyId);
        if (branchRows.length > 0 && branchRows[0].googleMapsUrl) {
          finalGoogleMapsUrl = branchRows[0].googleMapsUrl;
        }
      } catch (err) {
        console.warn('Failed to lookup branch googleMapsUrl on create:', err.message);
      }
    }

    await prisma.$executeRawUnsafe(`
      INSERT INTO "education_demo_days" (
        "id", "companyId", "title", "description", "subjectId", "teacherId",
        "scheduledAt", "durationMinutes", "locationType", "meetingLink", "room",
        "capacity", "status", "notes", "branchId", "classroomId", "googleMapsUrl",
        "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'SCHEDULED', $13,
        $14, $15, $16, NOW(), NOW()
      )
    `, id, companyId, title.trim(), description || null, subjectId || null, teacherId || null,
       parsedDate, duration, loc, meetingLink || null, room || null, cap, notes || null,
       finalBranchId, finalClassroomId, finalGoogleMapsUrl);

    await logEducationEvent({
      companyId,
      ...auditActor(req),
      action: 'CREATE_DEMO_DAY',
      entityType: 'DEMO_DAY',
      entityId: id,
      targetName: title
    });

    res.status(201).json({
      success: true,
      data: {
        id,
        title,
        scheduledAt: parsedDate,
        branchId: finalBranchId,
        classroomId: finalClassroomId,
        googleMapsUrl: finalGoogleMapsUrl
      }
    });
  } catch (error) {
    console.error('Error in createDemoDay:', error);
    res.status(500).json({ success: false, error: 'فشل إنشاء فعالية الديمو داي' });
  }
};

// إشعار مسجلي الديمو داي بتغيير الموعد/المكان/الرابط أو إلغاء الفعالية
const DEMO_CHANGE_NOTIFY_TIMEOUT_MS = 4000;

const notifyDemoDayChangesToAttendees = async ({ prisma, companyId, demoDayId, previous, next }) => {
  const empty = { changed: false, cancelled: false, timeChanged: false, locationChanged: false, total: 0, sent: 0 };
  try {
    const { describeDemoDayChanges, notifyDemoDayUpdated } = require('../services/educationNotificationService');

    const branchIds = [...new Set([previous?.branchId, next?.branchId].filter(Boolean).map(String))];
    const branchRows = branchIds.length
      ? await prisma.$queryRawUnsafe(
        `SELECT id, name, classrooms FROM "branches" WHERE "companyId" = $1 AND id = ANY($2::text[])`,
        companyId,
        branchIds
      )
      : [];
    const branchById = new Map((branchRows || []).map((branch) => [String(branch.id), branch]));

    const enrich = (event) => {
      const branch = event?.branchId ? branchById.get(String(event.branchId)) : null;
      return {
        ...event,
        branchName: branch?.name || null,
        classroomName: resolveClassroomName(event?.classroomId, branch?.classrooms, event?.room),
      };
    };

    const demoDay = enrich(next);
    const changes = describeDemoDayChanges(enrich(previous), demoDay);
    if (!changes.changed) return empty;

    // فعالية انتهت خلاص → مفيش فايدة من رسالة تغيير
    const endMs = new Date(demoDay?.scheduledAt).getTime()
      + (parseInt(demoDay?.durationMinutes, 10) || 60) * 60000;
    if (!Number.isFinite(endMs) || endMs <= Date.now()) {
      return { ...empty, changed: true, cancelled: changes.cancelled, timeChanged: changes.timeChanged, locationChanged: changes.locationChanged };
    }

    const attendees = await prisma.$queryRawUnsafe(
      `SELECT id, phone, "guardianName", "studentName", age
       FROM "education_demo_attendees"
       WHERE "demoDayId" = $1 AND "companyId" = $2 AND "attendanceStatus" IN ('REGISTERED', 'CONFIRMED')`,
      demoDayId,
      companyId
    );

    // رسالة تغيير واحدة لكل ولي أمر (أسماء الأشقاء مدموجة) — مش رسالة لكل طفل
    const guardianKeyOf = (value) => String(value || '').replace(/\D/g, '').slice(-10);
    const guardianGroups = new Map();
    for (const attendee of attendees || []) {
      const key = guardianKeyOf(attendee.phone) || attendee.id;
      if (!guardianGroups.has(key)) guardianGroups.set(key, []);
      guardianGroups.get(key).push(attendee);
    }
    const guardianGroupsList = [...guardianGroups.values()].map((group) => {
      const names = [...new Set(group.map((row) => String(row.studentName || '').trim()).filter(Boolean))];
      const mergedName = names.length > 1
        ? (names.length > 4 ? `${names.slice(0, 4).join(' و ')} (+${names.length - 4})` : names.join(' و '))
        : (names[0] || group[0].studentName);
      return { ...group[0], studentName: mergedName };
    });

    const notifyOne = async (attendee) => {
      try {
        const result = await notifyDemoDayUpdated({ companyId, demoDay, attendee, changes });
        return result && result.success !== false ? 1 : 0;
      } catch (error) {
        console.warn('[DemoDayChange] notify failed:', error.message);
        return 0;
      }
    };

    const results = await Promise.race([
      Promise.all(guardianGroupsList.map(notifyOne)),
      new Promise((resolve) => setTimeout(() => resolve([]), DEMO_CHANGE_NOTIFY_TIMEOUT_MS)),
    ]);

    return {
      changed: true,
      cancelled: changes.cancelled,
      timeChanged: changes.timeChanged,
      locationChanged: changes.locationChanged,
      total: (attendees || []).length,
      sent: (results || []).reduce((sum, count) => sum + count, 0),
    };
  } catch (error) {
    console.warn('[DemoDayChange] failed:', error.message);
    return empty;
  }
};

// 4. Update Demo Day
const updateDemoDay = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const {
      title,
      description,
      subjectId,
      teacherId,
      scheduledAt,
      durationMinutes,
      locationType,
      meetingLink,
      room,
      capacity,
      status,
      notes,
      branchId,
      classroomId,
      googleMapsUrl
    } = req.body;

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const existingRows = await prisma.$queryRawUnsafe(`
      SELECT * FROM "education_demo_days" WHERE id = $1 AND "companyId" = $2
    `, id, companyId);

    if (!existingRows.length) {
      return res.status(404).json({ success: false, error: 'الفعالية غير موجودة' });
    }

    const current = existingRows[0];
    const duration = durationMinutes !== undefined ? parseInt(durationMinutes, 10) : current.durationMinutes;
    const cap = capacity !== undefined ? parseInt(capacity, 10) : current.capacity;
    const loc = locationType !== undefined ? (locationType === 'OFFLINE' ? 'OFFLINE' : 'ONLINE') : current.locationType;

    let finalBranchId = branchId !== undefined ? (branchId ? String(branchId).trim() : null) : current.branchId;
    let finalClassroomId = classroomId !== undefined ? (classroomId ? String(classroomId).trim() : null) : current.classroomId;
    let finalGoogleMapsUrl = googleMapsUrl !== undefined ? (googleMapsUrl ? String(googleMapsUrl).trim() : null) : current.googleMapsUrl;

    // If branchId is provided/updated and googleMapsUrl is empty, auto-lookup branch's googleMapsUrl
    if (finalBranchId && !finalGoogleMapsUrl) {
      try {
        const branchRows = await prisma.$queryRawUnsafe(`
          SELECT "googleMapsUrl" FROM "branches" WHERE id = $1 AND "companyId" = $2
        `, finalBranchId, companyId);
        if (branchRows.length > 0 && branchRows[0].googleMapsUrl) {
          finalGoogleMapsUrl = branchRows[0].googleMapsUrl;
        }
      } catch (err) {
        console.warn('Failed to lookup branch googleMapsUrl on update:', err.message);
      }
    }

    await prisma.$executeRawUnsafe(`
      UPDATE "education_demo_days"
      SET 
        "title" = COALESCE($1, "title"),
        "description" = $2,
        "subjectId" = $3,
        "teacherId" = $4,
        "scheduledAt" = COALESCE($5, "scheduledAt"),
        "durationMinutes" = $6,
        "locationType" = $7,
        "meetingLink" = $8,
        "room" = $9,
        "capacity" = $10,
        "status" = COALESCE($11, "status"),
        "notes" = $12,
        "branchId" = $13,
        "classroomId" = $14,
        "googleMapsUrl" = $15,
        "updatedAt" = NOW()
      WHERE "id" = $16 AND "companyId" = $17
    `, title || null, description !== undefined ? description : current.description,
       subjectId !== undefined ? subjectId : current.subjectId,
       teacherId !== undefined ? teacherId : current.teacherId,
       scheduledAt ? new Date(scheduledAt) : null, duration, loc,
       meetingLink !== undefined ? meetingLink : current.meetingLink,
       room !== undefined ? room : current.room, cap, status || null,
       notes !== undefined ? notes : current.notes,
       finalBranchId, finalClassroomId, finalGoogleMapsUrl, id, companyId);

    await logEducationEvent({
      companyId,
      ...auditActor(req),
      action: 'UPDATE_DEMO_DAY',
      entityType: 'DEMO_DAY',
      entityId: id,
      targetName: title
    });

    const changeNotification = await notifyDemoDayChangesToAttendees({
      prisma,
      companyId,
      demoDayId: id,
      previous: current,
      next: {
        ...current,
        title: title || current.title,
        scheduledAt: scheduledAt ? new Date(scheduledAt) : current.scheduledAt,
        durationMinutes: duration,
        locationType: loc,
        meetingLink: meetingLink !== undefined ? meetingLink : current.meetingLink,
        room: room !== undefined ? room : current.room,
        branchId: finalBranchId,
        classroomId: finalClassroomId,
        status: status || current.status,
      },
    });

    res.json({
      success: true,
      message: 'تم تحديث الفعالية بنجاح',
      data: { changeNotification }
    });
  } catch (error) {
    console.error('Error in updateDemoDay:', error);
    res.status(500).json({ success: false, error: 'فشل تحديث الفعالية' });
  }
};

// 5. Delete Demo Day
const deleteDemoDay = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    // Ownership + existence are checked before anything is deleted: the old
    // path answered "تم الحذف" and wrote a DELETE_DEMO_DAY audit row even when
    // the id belonged to nothing (observed in production, entityId garbage).
    const existingRows = await prisma.$queryRawUnsafe(
      `SELECT "id", "title" FROM "education_demo_days" WHERE "id" = $1 AND "companyId" = $2`,
      id,
      companyId
    );
    if (!existingRows.length) {
      return res.status(404).json({ success: false, error: 'الفعالية غير موجودة' });
    }

    await prisma.$executeRawUnsafe(`DELETE FROM "education_demo_attendees" WHERE "demoDayId" = $1 AND "companyId" = $2`, id, companyId);
    await prisma.$executeRawUnsafe(`DELETE FROM "education_demo_days" WHERE "id" = $1 AND "companyId" = $2`, id, companyId);

    await logEducationEvent({
      companyId,
      ...auditActor(req),
      action: 'DELETE_DEMO_DAY',
      entityType: 'DEMO_DAY',
      entityId: id,
      entityName: existingRows[0]?.title || null
    });

    res.json({ success: true, message: 'تم حذف الفعالية بنجاح' });
  } catch (error) {
    console.error('Error in deleteDemoDay:', error);
    res.status(500).json({ success: false, error: 'فشل حذف الفعالية' });
  }
};

// 6. Register Attendee (creates or links Customer as CRM Lead + Auto registers Student in Students List)
const registerAttendee = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: demoDayId } = req.params;
    const { studentName, guardianName, phone, phone2, email, age, grade, notes, branchId: inputBranchId, leadSource, campaignName, adId: inputAdId, postId: inputPostId, conversationId: inputConversationId } = req.body;

    if (!studentName || !phone) {
      return res.status(400).json({ success: false, error: 'اسم الطالب ورقم الهاتف مطلوبان' });
    }

    const cleanPhone = String(phone).replace(/[^\d+]/g, '').trim();
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    // Resolve branch (input or demo day's branch)
    let resolvedBranchId = inputBranchId ? String(inputBranchId).trim() : null;
    let demoDay = null;
    try {
      const demoDays = await prisma.$queryRawUnsafe(`
        SELECT * FROM "education_demo_days" WHERE id = $1 AND "companyId" = $2
      `, demoDayId, companyId);
      if (demoDays.length > 0) {
        demoDay = demoDays[0];
        if (!resolvedBranchId && demoDay.branchId) {
          resolvedBranchId = demoDay.branchId;
        }
      }
    } catch (_) {}

    if (!demoDay) {
      return res.status(404).json({ success: false, error: 'فعالية الديمو داي غير موجودة لهذه الشركة' });
    }

    // اسم الفرع/القاعة جزء من نص رسالة التأكيد (المكان) — نكمّله من جدول الفروع
    if (demoDay.branchId) {
      try {
        const branchRows = await prisma.$queryRawUnsafe(
          `SELECT name, classrooms FROM "branches" WHERE id = $1 LIMIT 1`,
          String(demoDay.branchId)
        );
        if (branchRows?.[0]) {
          demoDay.branchName = branchRows[0].name || null;
          const classroomName = resolveClassroomName(demoDay.classroomId, branchRows[0].classrooms, demoDay.room);
          if (classroomName) demoDay.classroomName = classroomName;
        }
      } catch (_) {}
    }

    // منع التكرار الحقيقي: (الفعالية + رقم ولي الأمر + اسم الطفل).
    // الرقم لوحده كان بيمنع تسجيل الأشقاء، وغياب الشرط تمامًا كان بيسجّل نفس
    // الطفل مرتين ويبعت رسالة تأكيد مكررة لكل تسجيل.
    const { getPhoneVariants } = require('../utils/phoneNormalization');
    const phoneVariants = Array.from(new Set(
      getPhoneVariants(cleanPhone)
        .map((variant) => String(variant).replace(/\D/g, ''))
        .filter(Boolean)
    ));
    const normalizeStudentNameKey = (value) => String(value || '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

    let guardianExistingRows = [];
    if (phoneVariants.length) {
      guardianExistingRows = await prisma.$queryRawUnsafe(`
        SELECT "id", "studentName", "createdAt" FROM "education_demo_attendees"
        WHERE "demoDayId" = $1 AND "companyId" = $2
          AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'
          AND (
            regexp_replace(COALESCE("phone", ''), '\\D', '', 'g') = ANY($3::text[])
            OR regexp_replace(COALESCE("phone2", ''), '\\D', '', 'g') = ANY($3::text[])
          )
      `, demoDayId, companyId, phoneVariants).catch(() => []);
    }
    const duplicateAttendee = (guardianExistingRows || []).find(
      (row) => normalizeStudentNameKey(row.studentName) === normalizeStudentNameKey(studentName)
    );
    if (duplicateAttendee) {
      return res.json({
        success: true,
        alreadyRegistered: true,
        data: { id: duplicateAttendee.id, studentName: duplicateAttendee.studentName },
        message: 'الطالب مسجل بالفعل في هذه الفعالية',
      });
    }
    // فيه تسجيل سابق لنفس ولي الأمر في نفس الفعالية؟ (أشقاء)
    const guardianHasExistingRegistrations = (guardianExistingRows || []).length > 0;
    // مرت أكتر من ١٠ دقايق على أول تسجيل؟ → نبعت تأكيد محدّث بأسماء كل الأطفال،
    // وإلا (تسجيل أشقاء ورا بعض) نكتفي برسالة واحدة عشان مايبقاش تكرار.
    const GUARDIAN_CONFIRM_UPDATE_MS = 10 * 60 * 1000;
    const oldestRegistrationMs = (guardianExistingRows || [])
      .map((row) => new Date(row.createdAt).getTime())
      .filter((ms) => Number.isFinite(ms))
      .sort((a, b) => a - b)[0];
    const shouldSendConfirmation = !guardianHasExistingRegistrations
      || (Number.isFinite(oldestRegistrationMs) && Date.now() - oldestRegistrationMs > GUARDIAN_CONFIRM_UPDATE_MS);

    // المحادثة اللي اتسجل منها الليد (لو جاي من الإنبوكس) — بنتحقق إنها لنفس الشركة
    let resolvedConversation = null;
    if (inputConversationId) {
      resolvedConversation = await prisma.conversation
        .findFirst({
          where: { id: String(inputConversationId).trim(), companyId },
          select: { id: true, customerId: true, channel: true },
        })
        .catch(() => null);
    }
    const resolvedConversationId = resolvedConversation?.id || null;

    // Find or create Customer (CRM Lead) — هوية موحّدة مع باقي الفلو لمنع التكرار
    const { findCustomerByPhone, createCustomerByPhone } = require('../utils/customerIdentity');
    const parsedAge = parseAgeValue(age);

    let customer = await findCustomerByPhone(prisma, cleanPhone, companyId);

    // لو التسجيل جاي من محادثة: نفضّل عميل المحادثة (بدل ما نعمل عميل مكرر برقم جديد)
    if (resolvedConversation?.customerId) {
      const conversationCustomer = await prisma.customer
        .findFirst({ where: { id: resolvedConversation.customerId, companyId } })
        .catch(() => null);
      if (conversationCustomer && (!customer || customer.id === conversationCustomer.id)) {
        customer = conversationCustomer;
        const backfill = {};
        if (!customer.phone) backfill.phone = cleanPhone;
        if (!customer.phoneNormalized) {
          backfill.phoneNormalized = require('../utils/phoneNormalization').toCanonicalE164(cleanPhone) || null;
        }
        if (Object.keys(backfill).length > 0) {
          customer = await prisma.customer
            .update({ where: { id: customer.id }, data: backfill })
            .catch(() => customer);
        }
      }
    }

    // Registered By details (from token / authenticated user, not body)
    const registeredByUserId = req.user?.id ? String(req.user.id) : (req.user?.userId ? String(req.user.userId) : null);
    const registeredByName = (
      req.user?.name ||
      [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ') ||
      req.user?.email ||
      'موظف'
    ).trim();
    // Path 4: Import / API integrations tag as IMPORT/API, otherwise default to EMPLOYEE
    const registeredByType = normalizeRegisteredByType(
      req.body.registeredByType || (req.apiKey ? 'API' : 'EMPLOYEE'),
      'EMPLOYEE'
    );

    // Try resolving attribution data (Ad ID, Post ID, Campaign)
    let adId = inputAdId || req.body.adRef || req.body.adId || null;
    let postId = inputPostId || req.body.postRef || req.body.postId || null;
    let campaign = campaignName || req.body.campaign || req.body.utmCampaign || req.body.utm_campaign || null;
    let rawSource = req.body.sourceChannel || req.body.channel || leadSource || req.body.source || req.body.utmSource || req.body.utm_source || null;

    if (!adId && !postId && customer?.id) {
      try {
        const conv = await prisma.conversation.findFirst({
          where: { customerId: customer.id, companyId },
          orderBy: { updatedAt: 'desc' },
          select: { metadata: true, channel: true },
        });
        if (conv?.metadata) {
          const parsed = typeof conv.metadata === 'string' ? JSON.parse(conv.metadata) : conv.metadata;
          if (parsed.adId) adId = parsed.adId;
          if (parsed.postId) postId = parsed.postId;
          if (parsed.adRef) campaign = parsed.adRef;
          if (parsed.adsContextData?.ad_title && !campaign) campaign = parsed.adsContextData.ad_title;
          if (!rawSource && conv.channel) rawSource = conv.channel;
        }
      } catch (_) {}
    }

    if (!rawSource) rawSource = customer?.leadSource || 'OTHER';

    const { channel: sourceChannel, raw: sourceRaw } = normalizeSourceChannel(rawSource, 'OTHER');
    const resolvedCampaignName = campaign ? String(campaign).trim().slice(0, 255) : 'حملة عامة';
    const adRef = adId ? String(adId).trim().slice(0, 255) : null;
    const postRef = postId ? String(postId).trim().slice(0, 255) : null;
    const landingUrl = req.body.landingUrl ? String(req.body.landingUrl).trim().slice(0, 1000) : null;

    // Auto-generate credentials for student/parent
    const { generateUserCredentials } = require('../services/educationAgeLevelService');
    const creds = generateUserCredentials(studentName, cleanPhone);

    const hashPassword = async (pwd) => {
      try {
        const bcrypt = require('bcryptjs');
        return await bcrypt.hash(pwd, 10);
      } catch {
        const crypto = require('crypto');
        return crypto.createHash('sha256').update(pwd).digest('hex');
      }
    };
    const hashedPassword = creds.password ? await hashPassword(creds.password) : null;

    if (!customer) {
      customer = await createCustomerByPhone(prisma, {
        companyId,
        phone: cleanPhone,
        data: {
          firstName: guardianName ? guardianName.trim() : studentName.trim(),
          lastName: guardianName ? studentName.trim() : '',
          phone2: phone2 ? String(phone2).replace(/[^\d+]/g, '').trim() : null,
          email: email ? String(email).trim() : null,
          password: hashedPassword,
          status: 'LEAD',
          leadStage: 'NEW_LEAD',
          leadSource: ['WHATSAPP', 'FACEBOOK', 'INSTAGRAM', 'WEBSITE', 'OTHER'].includes(sourceChannel) ? sourceChannel : 'OTHER',
          notes: `سجل لحضور الديمو داي: ${notes || ''}`
        }
      });
    } else {
      const custUpdate = {};
      if (hashedPassword && !customer.password) custUpdate.password = hashedPassword;
      if (!customer.phoneNormalized) custUpdate.phoneNormalized = require('../utils/phoneNormalization').toCanonicalE164(cleanPhone) || null;
      // Guard: Only update leadSource if empty or OTHER
      if ((!customer.leadSource || customer.leadSource === 'OTHER') && ['WHATSAPP', 'FACEBOOK', 'INSTAGRAM', 'WEBSITE', 'PHONE', 'WALK_IN', 'REFERRAL'].includes(sourceChannel)) {
        custUpdate.leadSource = ['WHATSAPP', 'FACEBOOK', 'INSTAGRAM', 'WEBSITE'].includes(sourceChannel) ? sourceChannel : 'OTHER';
      }
      if (Object.keys(custUpdate).length > 0) {
        customer = await prisma.customer.update({
          where: { id: customer.id },
          data: custUpdate
        }).catch(() => customer);
      }
    }

    // Attach structured attribution tag to notes (preserve backward compatibility)
    const attrTag = buildAttributionTag({ source: sourceChannel, campaign: resolvedCampaignName, adId: adRef, postId: postRef });
    const finalNotes = notes ? `${notes} ${attrTag}` : attrTag;

    // Requirement 1: Auto-register student in EducationStudent list
    let student = await prisma.educationStudent.findFirst({
      where: {
        companyId,
        OR: [
          { phone: cleanPhone },
          { customerId: customer.id, firstName: studentName.trim() }
        ]
      }
    });

    if (!student) {
      const count = await prisma.educationStudent.count({ where: { companyId } });
      const safeCode = await generateUniqueStudentCode(companyId, prisma);
      student = await prisma.educationStudent.create({
        data: {
          companyId,
          customerId: customer.id,
          code: safeCode,
          firstName: studentName.trim(),
          lastName: guardianName ? guardianName.trim() : '',
          phone: cleanPhone,
          phone2: phone2 ? String(phone2).replace(/[^\d+]/g, '').trim() : null,
          grade: grade || null,
          age: parsedAge,
          branchId: resolvedBranchId,
          username: creds.username,
          plainPassword: creds.password,
          notes: `مسجل تلقائياً عبر الديمو داي: ${notes || ''}`
        }
      });
    }

    // المحادثة اللي اتسجل منها الليد (محلولة فوق قبل تسجيل العميل) — بنستخدمها في صف الحاضر
    const attendeeId = generateAttendeeId();
    await prisma.$executeRawUnsafe(`
      INSERT INTO "education_demo_attendees" (
        "id", "companyId", "demoDayId", "customerId", "studentName", "guardianName",
        "phone", "phone2", "email", "age", "grade", "attendanceStatus",
        "conversionStatus", "convertedStudentId", "branchId", "notes", "conversationId",
        "registeredByType", "registeredByUserId", "registeredByName",
        "sourceChannel", "sourceRaw", "campaignName", "adRef", "postRef", "landingUrl",
        "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'REGISTERED', 'PENDING', $12, $13, $14, $15,
        $16, $17, $18, $19, $20, $21, $22, $23, $24, NOW(), NOW()
      )
    `, attendeeId, companyId, demoDayId, customer.id, studentName.trim(), guardianName ? guardianName.trim() : null,
       cleanPhone, phone2 ? String(phone2).replace(/[^\d+]/g, '').trim() : null,
       email ? String(email).trim() : null, parsedAge, grade || null,
       student.id, resolvedBranchId, finalNotes, resolvedConversationId,
       registeredByType, registeredByUserId, registeredByName,
       sourceChannel, sourceRaw, resolvedCampaignName, adRef, postRef, landingUrl);

    let assignedResult = { assigned: false, assignedToId: null, assignedToName: null };
    try {
      assignedResult = await demoLeadDistributionService.autoAssignDemoLead({
        companyId,
        kind: 'DEMO_BOOKING',
        recordId: attendeeId,
        customerId: customer.id,
        branchId: resolvedBranchId,
        studentName: studentName.trim(),
        phone: cleanPhone,
        prismaClient: prisma,
      });
    } catch (distErr) {
      console.warn('[DemoDayRegister] auto-assign warn:', distErr.message);
    }

    // Auto-send WhatsApp Confirmation Notification
    // رسالة تأكيد واحدة لكل ولي أمر لكل فعالية: الأشقاء بيتجمعوا في نفس الرسالة،
    // والتسجيل التاني لنفس الرقم مش بيبعت تأكيد مكرر (billable + spam risk).
    let confirmationStudentName = studentName.trim();
    if (guardianHasExistingRegistrations) {
      try {
        const familyRows = await prisma.$queryRawUnsafe(`
          SELECT "studentName" FROM "education_demo_attendees"
          WHERE "demoDayId" = $1 AND "companyId" = $2
            AND "attendanceStatus" IN ('REGISTERED', 'CONFIRMED')
            AND (
              regexp_replace(COALESCE("phone", ''), '\\D', '', 'g') = ANY($3::text[])
              OR regexp_replace(COALESCE("phone2", ''), '\\D', '', 'g') = ANY($3::text[])
            )
          ORDER BY "createdAt" ASC
        `, demoDayId, companyId, phoneVariants).catch(() => []);
        const names = [...new Set((familyRows || []).map((row) => String(row.studentName || '').trim()).filter(Boolean))];
        if (names.length > 1) {
          const head = names.slice(0, 4).join(' و ');
          confirmationStudentName = names.length > 4 ? `${head} (+${names.length - 4})` : head;
        }
      } catch (_) {}
    }

    const whatsappSent = !shouldSendConfirmation
      ? false
      : await sendDemoNotificationSafely({
          companyId,
          demoDay,
          attendee: {
            id: attendeeId,
            studentName: confirmationStudentName,
            guardianName: guardianName ? guardianName.trim() : null,
            phone: cleanPhone,
            age: parsedAge,
          },
          leadSource: sourceChannel,
        });

    await logEducationEvent({
      companyId,
      ...auditActor(req),
      action: 'REGISTER_DEMO_ATTENDEE',
      entityType: 'DEMO_DAY',
      entityId: attendeeId,
      entityName: studentName
    });

    res.status(201).json({
      success: true,
      data: {
        id: attendeeId,
        studentName,
        studentId: student.id,
        studentCode: student.code,
        customerId: customer.id,
        branchId: resolvedBranchId,
        assignedToId: assignedResult.assignedToId || null,
        assignedToName: assignedResult.assignedToName || null,
        credentials: creds,
        whatsappSent
      }
    });
  } catch (error) {
    console.error('Error in registerAttendee:', error);
    res.status(500).json({ success: false, error: 'فشل تسجيل الحاضر' });
  }
};

// 7. Update Attendee Status (Attendance, Conversion, Branch, Notes)
const updateAttendeeStatus = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { attendeeId } = req.params;
    const { attendanceStatus, conversionStatus, notes, branchId } = req.body;

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    await prisma.$executeRawUnsafe(`
      UPDATE "education_demo_attendees"
      SET 
        "attendanceStatus" = COALESCE($1, "attendanceStatus"),
        "conversionStatus" = COALESCE($2, "conversionStatus"),
        "notes" = COALESCE($3, "notes"),
        "branchId" = COALESCE($4, "branchId"),
        "updatedAt" = NOW()
      WHERE "id" = $5 AND "companyId" = $6
    `, attendanceStatus || null, conversionStatus || null, notes || null, branchId || null, attendeeId, companyId);

    await logEducationEvent({
      companyId,
      req,
      action: 'UPDATE_DEMO_ATTENDEE',
      entityType: 'DEMO_DAY',
      entityId: attendeeId,
      details: { attendanceStatus, conversionStatus, branchId }
    });

    res.json({ success: true, message: 'تم تحديث حالة الحاضر بنجاح' });
  } catch (error) {
    console.error('Error in updateAttendeeStatus:', error);
    res.status(500).json({ success: false, error: 'فشل تحديث حالة الحاضر' });
  }
};

// 7b. Update Attendee Details (name, phones, email, age, grade, branch, notes)
const updateAttendee = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { attendeeId } = req.params;
    const b = req.body || {};
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "education_demo_attendees" WHERE "id" = $1 AND "companyId" = $2`,
      attendeeId, companyId
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'الحاضر غير موجود' });

    const sets = [];
    const fields = [];
    const params = [];
    const add = (column, value) => {
      params.push(value);
      sets.push(`"${column}" = $${params.length}`);
      fields.push(column);
    };

    if (b.studentName !== undefined) {
      const value = String(b.studentName || '').trim();
      if (!value) return res.status(400).json({ success: false, error: 'اسم الطالب مطلوب' });
      add('studentName', value);
    }
    if (b.phone !== undefined) {
      const value = String(b.phone || '').replace(/[^\d+]/g, '').trim();
      if (!value) return res.status(400).json({ success: false, error: 'رقم الهاتف مطلوب' });
      add('phone', value);
    }
    if (b.phone2 !== undefined) add('phone2', String(b.phone2 || '').replace(/[^\d+]/g, '').trim() || null);
    if (b.guardianName !== undefined) add('guardianName', String(b.guardianName || '').trim() || null);
    if (b.email !== undefined) add('email', String(b.email || '').trim() || null);
    if (b.grade !== undefined) add('grade', String(b.grade || '').trim() || null);
    if (b.branchId !== undefined) add('branchId', String(b.branchId || '').trim() || null);
    if (b.age !== undefined) add('age', parseAgeValue(b.age));
    if (b.notes !== undefined) {
      // Preserve the structured [ATTR: ...] attribution tag stored in notes.
      const attrTags = (String(rows[0].notes || '').match(/\[ATTR:\s*{.*?}\]/g) || []);
      add('notes', [String(b.notes || '').trim(), ...attrTags].filter(Boolean).join(' ') || null);
    }

    if (!sets.length) return res.status(400).json({ success: false, error: 'لا توجد بيانات للتحديث' });

    sets.push('"updatedAt" = NOW()');
    params.push(attendeeId, companyId);
    await prisma.$executeRawUnsafe(
      `UPDATE "education_demo_attendees" SET ${sets.join(', ')} WHERE "id" = $${params.length - 1} AND "companyId" = $${params.length}`,
      ...params
    );

    await logEducationEvent({
      companyId,
      req,
      action: 'UPDATE_DEMO_ATTENDEE_DETAILS',
      entityType: 'DEMO_DAY',
      entityId: attendeeId,
      details: { fields }
    });

    res.json({ success: true, message: 'تم تحديث بيانات الحاضر بنجاح' });
  } catch (error) {
    console.error('Error in updateAttendee:', error);
    res.status(500).json({ success: false, error: 'فشل تحديث بيانات الحاضر' });
  }
};

// 8. Convert Lead to Enrolled Student (With Group, Level, Branch, Payment Plan, Discounts, and Credentials)
const convertAttendeeToStudent = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { attendeeId } = req.params;
    const {
      packageId,
      teacherId,
      amountPaid,
      groupId,
      level,
      branchId,
      paymentMethod,
      installmentCount,
      installments,
      discountType,
      discountAmount,
      finalAmount,
      autoGenerateCredentials
    } = req.body;

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const rows = await prisma.$queryRawUnsafe(`
      SELECT * FROM "education_demo_attendees" WHERE "id" = $1 AND "companyId" = $2
    `, attendeeId, companyId);

    if (!rows.length) {
      return res.status(404).json({ success: false, error: 'الحاضر غير موجود' });
    }

    const attendee = rows[0];

    // Ensure customer exists
    let customerId = attendee.customerId;
    if (!customerId) {
      const cust = await prisma.customer.create({
        data: {
          companyId,
          firstName: attendee.guardianName || attendee.studentName,
          lastName: attendee.guardianName ? attendee.studentName : '',
          phone: attendee.phone,
          status: 'ACTIVE',
          leadStage: 'WON',
          notes: 'تم التحويل من ديمو داي'
        }
      });
      customerId = cust.id;
    } else {
      await prisma.customer.update({
        where: { id: customerId },
        data: { status: 'ACTIVE', leadStage: 'CONVERTED' }
      }).catch(() => {});
    }

    // Find or create EducationStudent
    let student = null;
    if (attendee.convertedStudentId) {
      student = await prisma.educationStudent.findFirst({
        where: { id: attendee.convertedStudentId, companyId }
      });
    }

    if (!student) {
      const count = await prisma.educationStudent.count({ where: { companyId } });
      const safeCode = await generateUniqueStudentCode(companyId, prisma);
      student = await prisma.educationStudent.create({
        data: {
          companyId,
          customerId,
          code: safeCode,
          firstName: attendee.studentName,
          lastName: attendee.guardianName || '',
          phone: attendee.phone,
          phone2: attendee.phone2,
          grade: level || attendee.grade || null,
          age: attendee.age || null,
          branchId: branchId || attendee.branchId || null,
          notes: `طالب محول من ديمو داي`
        }
      });
    } else {
      // Update student grade/level and branch
      const updateData = {};
      if (level) updateData.grade = level;
      if (branchId) updateData.branchId = branchId;
      if (Object.keys(updateData).length > 0) {
        student = await prisma.educationStudent.update({
          where: { id: student.id },
          data: updateData
        }).catch(() => student);
      }
    }

    // Enroll into Group if groupId is provided
    let groupMember = null;
    if (groupId) {
      const existingMember = await prisma.$queryRawUnsafe(`
        SELECT * FROM "education_group_members" WHERE "groupId" = $1 AND "studentId" = $2 AND "companyId" = $3
      `, groupId, student.id, companyId);

      if (!existingMember.length) {
        const crypto = require('crypto');
        const memberId = `egm_${crypto.randomBytes(8).toString('hex')}`;
        await prisma.$executeRawUnsafe(`
          INSERT INTO "education_group_members" (
            "id", "companyId", "groupId", "studentId", "status", "joinedAt",
            "paymentStatus", "amountPaid", "notes", "createdAt", "updatedAt"
          ) VALUES (
            $1, $2, $3, $4, 'ACTIVE', NOW(), $5, $6, $7, NOW(), NOW()
          )
        `, memberId, companyId, groupId, student.id,
           (parseFloat(amountPaid) || 0) > 0 ? 'PAID' : 'PENDING',
           parseFloat(amountPaid) || 0,
           'محول من الديمو داي'
        );
        groupMember = { id: memberId, groupId, studentId: student.id };
      }
    }

    // Optional package enrollment with Installments & Discounts
    let enrollment = null;
    if (packageId) {
      const pkg = await prisma.educationPackage.findFirst({
        where: { id: packageId, companyId }
      });
      if (pkg) {
        const safeInstallments = installments
          ? (typeof installments === 'string' ? installments : JSON.stringify(installments))
          : '[]';

        const safeFinalAmount = finalAmount !== undefined
          ? parseFloat(finalAmount)
          : (parseFloat(amountPaid) || pkg.price);

        enrollment = await prisma.educationEnrollment.create({
          data: {
            companyId,
            studentId: student.id,
            packageId: pkg.id,
            teacherId: teacherId || null,
            totalHours: pkg.hoursCount,
            remainingHours: pkg.hoursCount,
            amountPaid: parseFloat(amountPaid) || 0,
            paymentStatus: (parseFloat(amountPaid) || 0) >= safeFinalAmount ? 'COMPLETED' : ((parseFloat(amountPaid) || 0) > 0 ? 'PARTIALLY_PAID' : 'PENDING'),
            paymentMethod: paymentMethod || 'CASH',
            installmentCount: installmentCount ? parseInt(installmentCount, 10) : 1,
            installments: typeof safeInstallments === 'string' ? JSON.parse(safeInstallments) : safeInstallments,
            discountType: discountType || 'NONE',
            discountAmount: discountAmount ? parseFloat(discountAmount) : 0,
            finalAmount: safeFinalAmount,
            branchId: branchId || null
          }
        });
      }
    }

    // Credentials generation
    let credentials = null;
    if (autoGenerateCredentials !== false) {
      const { generateUserCredentials } = require('../services/educationAgeLevelService');
      credentials = generateUserCredentials(attendee.studentName, attendee.phone, student.code);
      try {
        const hashPassword = async (pwd) => {
          try {
            const bcrypt = require('bcryptjs');
            return await bcrypt.hash(pwd, 10);
          } catch {
            const crypto = require('crypto');
            return crypto.createHash('sha256').update(pwd).digest('hex');
          }
        };
        const hashed = await hashPassword(credentials.password);
        await prisma.customer.update({
          where: { id: customerId },
          data: { password: hashed }
        }).catch(() => {});
        await prisma.$executeRawUnsafe(`
          UPDATE "education_students" SET "username" = $1, "plainPassword" = $2 WHERE "id" = $3
        `, credentials.username, credentials.password, student.id).catch(() => {});
      } catch (_) {}
    }

    // Update attendee record
    await prisma.$executeRawUnsafe(`
      UPDATE "education_demo_attendees"
      SET 
        "attendanceStatus" = 'ATTENDED',
        "conversionStatus" = 'CONVERTED',
        "convertedStudentId" = $1,
        "customerId" = $2,
        "branchId" = COALESCE($3, "branchId"),
        "updatedAt" = NOW()
      WHERE "id" = $4
    `, student.id, customerId, branchId || null, attendeeId);

    await logEducationEvent({
      companyId,
      req,
      action: 'CONVERT_DEMO_LEAD',
      entityType: 'DEMO_DAY',
      entityId: attendeeId,
      targetName: attendee.studentName,
      details: { studentId: student.id, enrollmentId: enrollment?.id, groupId, branchId, level }
    });

    res.json({
      success: true,
      message: 'تم تحويل العميل المحتمل إلى طالب بنجاح',
      data: {
        student,
        groupMember,
        enrollment,
        credentials
      }
    });
  } catch (error) {
    console.error('Error in convertAttendeeToStudent:', error);
    res.status(500).json({ success: false, error: 'فشل تحويل الحاضر إلى طالب' });
  }
};

// 9. Delete Attendee
const deleteAttendee = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { attendeeId } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    await prisma.$executeRawUnsafe(`
      DELETE FROM "education_demo_attendees" WHERE "id" = $1 AND "companyId" = $2
    `, attendeeId, companyId);

    res.json({ success: true, message: 'تم حذف الحاضر بنجاح' });
  } catch (error) {
    console.error('Error in deleteAttendee:', error);
    res.status(500).json({ success: false, error: 'فشل حذف الحاضر' });
  }
};

// 10. Public view of a Demo Day
const getPublicDemoDay = async (req, res) => {
  try {
    const { id } = req.params;
    const requestedCompanyId = resolvePublicCompanyId(req);
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const demoDays = await prisma.$queryRawUnsafe(`
      SELECT 
        d.id,
        d."companyId",
        d.title,
        d.description,
        d."scheduledAt",
        d."durationMinutes",
        d."locationType",
        d.room,
        d."branchId",
        d."classroomId",
        d.capacity,
        d.status,
        c.name AS "companyName",
        s.name AS "subjectName",
        b.name AS "branchName",
        b.address AS "branchAddress",
        b.city AS "branchCity",
        b.phone AS "branchPhone",
        b.classrooms AS "branchClassrooms",
        COALESCE(d."googleMapsUrl", b."googleMapsUrl") AS "branchGoogleMapsUrl"
      FROM "education_demo_days" d
      LEFT JOIN "companies" c ON c.id = d."companyId"
      LEFT JOIN "education_subjects" s ON s.id = d."subjectId" AND s."companyId" = d."companyId"
      LEFT JOIN "branches" b ON b.id = d."branchId"
      WHERE d.id = $1 AND d.status != 'CANCELLED'
    `, id);

    if (!demoDays.length) {
      return res.status(404).json({ success: false, error: 'الفعالية غير متاحة' });
    }

    const event = demoDays[0];
    if (requestedCompanyId && event.companyId !== requestedCompanyId) {
      return res.status(404).json({ success: false, error: 'الفعالية غير متاحة' });
    }
    const classroomName = resolveClassroomName(event.classroomId, event.branchClassrooms, event.room);

    const counts = await prisma.$queryRawUnsafe(`
      SELECT COUNT(*) AS total FROM "education_demo_attendees"
      WHERE "demoDayId" = $1 AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'
    `, id);

    const registered = parseInt(counts[0]?.total || 0, 10);
    const spotsLeft = Math.max(0, event.capacity - registered);

    res.json({
      success: true,
      data: {
        ...event,
        classroomName,
        registeredCount: registered,
        spotsLeft,
        isFull: spotsLeft <= 0,
        isClosed: isDemoEventClosed(event),
      }
    });
  } catch (error) {
    console.error('Error in getPublicDemoDay:', error);
    res.status(500).json({ success: false, error: 'فشل جلب تفاصيل الفعالية' });
  }
};

// 10b. Public "Join / Directions" redirect — وجهة زر القالب في واتساب.
// أونلاين → رابط الاجتماع، أوفلاين → خرائط جوجل للفرع (أو رابط الخرائط المحفوظ).
const redirectDemoDayJoin = async (req, res) => {
  try {
    const { id } = req.params;
    const requestedCompanyId = resolvePublicCompanyId(req);
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const rows = await prisma.$queryRawUnsafe(`
      SELECT d.id, d."companyId", d."locationType", d."meetingLink",
             COALESCE(d."googleMapsUrl", b."googleMapsUrl") AS "googleMapsUrl",
             d.room, b.name AS "branchName", b.address AS "branchAddress", b.city AS "branchCity"
      FROM "education_demo_days" d
      LEFT JOIN "branches" b ON b.id = d."branchId"
      WHERE d.id = $1
      LIMIT 1
    `, id);

    if (!rows.length) return res.status(404).send('الفعالية غير متاحة');
    const event = rows[0];
    if (requestedCompanyId && event.companyId !== requestedCompanyId) {
      return res.status(404).send('الفعالية غير متاحة');
    }

    res.set('Cache-Control', 'no-store, max-age=0');
    const isOnline = String(event.locationType || '').toUpperCase() === 'ONLINE';
    const meetingLink = String(event.meetingLink || '').trim();

    if (isOnline && /^https?:\/\//i.test(meetingLink)) return res.redirect(302, meetingLink);

    const savedMaps = String(event.googleMapsUrl || '').trim();
    if (/^https?:\/\//i.test(savedMaps)) return res.redirect(302, savedMaps);

    // 🔎 بحث خرائط جوجل لازم يشيل المدينة: الاستعلام aliased كـ branchCity،
    // ولو سقطت المدينة ممكن يفتح مكان تاني بنفس اسم الشارع.
    const place = [event.branchName, event.branchAddress, event.branchCity || event.city, event.room]
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(' ');
    if (place) {
      return res.redirect(302, `https://maps.google.com/?q=${encodeURIComponent(place)}`);
    }

    // مفيش أي رابط/مكان → نرجّع للصفحة العامة للفعالية بدل صفحة خطأ
    return res.redirect(302, `/demo-day/${encodeURIComponent(event.id)}`);
  } catch (error) {
    console.error('Error in redirectDemoDayJoin:', error);
    return res.status(500).send('تعذر فتح رابط الفعالية');
  }
};

// 11. Public registration from external form
const registerPublicAttendee = async (req, res) => {
  try {
    const { id: demoDayId } = req.params;
    const { studentName, guardianName, phone, phone2, email, age, grade, notes } = req.body;

    if (!studentName || !phone) {
      return res.status(400).json({ success: false, error: 'اسم الطالب ورقم الهاتف مطلوبان' });
    }

    const cleanPhone = String(phone).replace(/[^\d+]/g, '').trim();
    if (!cleanPhone || cleanPhone.length < 8) {
      return res.status(400).json({ success: false, error: 'رقم الهاتف غير صالح' });
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const events = await prisma.$queryRawUnsafe(`
      SELECT * FROM "education_demo_days" WHERE "id" = $1 AND "status" != 'CANCELLED'
    `, demoDayId);

    if (!events.length) {
      return res.status(404).json({ success: false, error: 'الفعالية غير متاحة' });
    }

    const event = events[0];
    const companyId = event.companyId;

    // اسم الفرع/القاعة لرسالة التأكيد (نفس منطق التسجيل الإداري)
    if (event.branchId) {
      try {
        const branchRows = await prisma.$queryRawUnsafe(
          `SELECT name, classrooms FROM "branches" WHERE id = $1 LIMIT 1`,
          String(event.branchId)
        );
        if (branchRows?.[0]) {
          event.branchName = branchRows[0].name || null;
          const classroomName = resolveClassroomName(event.classroomId, branchRows[0].classrooms, event.room);
          if (classroomName) event.classroomName = classroomName;
        }
      } catch (_) {}
    }

    const requestedCompanyId = resolvePublicCompanyId(req);
    if (requestedCompanyId && requestedCompanyId !== companyId) {
      return res.status(404).json({ success: false, error: 'الفعالية غير متاحة' });
    }
    if (isDemoEventClosed(event)) {
      return res.status(400).json({ success: false, error: 'انتهت هذه الفعالية، برجاء اختيار موعد ديمو داي قادم' });
    }

    // Check capacity
    const counts = await prisma.$queryRawUnsafe(`
      SELECT COUNT(*) AS total FROM "education_demo_attendees"
      WHERE "demoDayId" = $1 AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'
    `, demoDayId);
    const registeredCount = parseInt(counts[0]?.total || 0, 10);
    if (registeredCount >= event.capacity) {
      return res.status(400).json({ success: false, error: 'عذراً، اكتملت السعة القصوى لهذه الجلسة' });
    }

    // Guard against duplicate registration — نفس الطفل فقط (رقم + اسم)، لأن
    // منع التكرار بالرقم لوحده كان بيمنع تسجيل الأشقاء في نفس الفعالية.
    const { getPhoneVariants } = require('../utils/phoneNormalization');
    const phoneVariants = Array.from(new Set(
      getPhoneVariants(cleanPhone)
        .map((variant) => String(variant).replace(/\D/g, ''))
        .filter(Boolean)
    ));
    const existingAttendees = phoneVariants.length > 0
      ? await prisma.$queryRawUnsafe(`
          SELECT "id", "studentName", "createdAt" FROM "education_demo_attendees"
          WHERE "demoDayId" = $1 AND "companyId" = $2
            AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'
            AND (
              regexp_replace(COALESCE("phone", ''), '\\D', '', 'g') = ANY($3::text[])
              OR regexp_replace(COALESCE("phone2", ''), '\\D', '', 'g') = ANY($3::text[])
            )
        `, demoDayId, companyId, phoneVariants)
      : [];
    const normalizePublicNameKey = (value) => String(value || '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const duplicatePublicAttendee = (existingAttendees || []).find(
      (row) => normalizePublicNameKey(row.studentName) === normalizePublicNameKey(studentName)
    );

    if (duplicatePublicAttendee) {
      return res.status(409).json({
        success: false,
        alreadyRegistered: true,
        error: 'الطالب مسجل بالفعل في هذه الجلسة التجريبية',
        data: { existingAttendeeId: duplicatePublicAttendee.id }
      });
    }

    // نفس قاعدة المسار الإداري: رسالة تأكيد واحدة لكل ولي أمر لكل فعالية،
    // وبعد ١٠ دقايق من أول تسجيل نبعت تحديث بأسماء كل الأطفال.
    const publicGuardianHasExisting = (existingAttendees || []).length > 0;
    const publicOldestMs = (existingAttendees || [])
      .map((row) => new Date(row.createdAt).getTime())
      .filter((ms) => Number.isFinite(ms))
      .sort((a, b) => a - b)[0];
    const publicShouldSendConfirmation = !publicGuardianHasExisting
      || (Number.isFinite(publicOldestMs) && Date.now() - publicOldestMs > 10 * 60 * 1000);

    // Attribution for public attendee (query + body + Referer)
    const query = req.query || {};
    const body = req.body || {};
    const referer = typeof req.get === 'function' ? (req.get('Referer') || req.get('referrer') || '') : '';

    const rawSource =
      body.utm_source ||
      query.utm_source ||
      body.leadSource ||
      query.leadSource ||
      body.source ||
      query.source ||
      body.utmSource ||
      query.utmSource ||
      'WEBSITE';

    const rawCampaign =
      body.utm_campaign ||
      query.utm_campaign ||
      body.campaignName ||
      query.campaignName ||
      body.campaign ||
      query.campaign ||
      body.utmCampaign ||
      query.utmCampaign ||
      'الموقع العام';

    const rawAdId =
      body.adId ||
      query.adId ||
      body.ad_id ||
      query.ad_id ||
      body.adRef ||
      query.adRef ||
      null;

    const rawPostId =
      body.postId ||
      query.postId ||
      body.post_id ||
      query.post_id ||
      body.postRef ||
      query.postRef ||
      null;

    const landingUrl =
      (body.landingUrl || query.landingUrl || referer || '')
        .toString()
        .trim()
        .slice(0, 1000) || null;

    const { channel: sourceChannel, raw: sourceRaw } = normalizeSourceChannel(rawSource, 'WEBSITE');
    const resolvedCampaignName = String(rawCampaign || 'الموقع العام').trim().slice(0, 255);
    const adRef = rawAdId ? String(rawAdId).trim().slice(0, 255) : null;
    const postRef = rawPostId ? String(rawPostId).trim().slice(0, 255) : null;

    const registeredByType = 'SELF';
    const registeredByUserId = null;
    const registeredByName = null;

    const attrTag = buildAttributionTag({ source: sourceChannel, campaign: resolvedCampaignName, adId: adRef, postId: postRef });
    const finalNotes = notes ? `${notes} ${attrTag}` : attrTag;

    // Auto-generate credentials for student/parent
    const { generateUserCredentials } = require('../services/educationAgeLevelService');
    const creds = generateUserCredentials(studentName.trim(), cleanPhone);

    const hashPassword = async (pwd) => {
      try {
        const bcrypt = require('bcryptjs');
        return await bcrypt.hash(pwd, 10);
      } catch {
        const crypto = require('crypto');
        return crypto.createHash('sha256').update(pwd).digest('hex');
      }
    };
    const hashedPassword = creds.password ? await hashPassword(creds.password) : null;

    // CRM Lead — نفس هوية العميل المستخدمة في باقي الفلو (phoneNormalized + variants) لمنع التكرار
    const { findCustomerByPhone, createCustomerByPhone } = require('../utils/customerIdentity');
    const parsedAge = parseAgeValue(age);

    let customer = await findCustomerByPhone(prisma, cleanPhone, companyId);

    if (!customer) {
      customer = await createCustomerByPhone(prisma, {
        companyId,
        phone: cleanPhone,
        data: {
          firstName: guardianName ? guardianName.trim() : studentName.trim(),
          lastName: guardianName ? studentName.trim() : '',
          phone2: phone2 ? String(phone2).replace(/[^\d+]/g, '').trim() : null,
          email: email ? String(email).trim() : null,
          password: hashedPassword,
          status: 'LEAD',
          leadStage: 'NEW_LEAD',
          leadSource: ['WHATSAPP', 'FACEBOOK', 'INSTAGRAM', 'WEBSITE', 'OTHER'].includes(sourceChannel) ? sourceChannel : 'WEBSITE',
          notes: `تسجيل ذاتي عبر رابط الديمو داي: ${event.title}`
        }
      });
    } else {
      const custUpdate = {};
      if (hashedPassword && !customer.password) custUpdate.password = hashedPassword;
      if (email && !customer.email) custUpdate.email = String(email).trim();
      if (phone2 && !customer.phone2) custUpdate.phone2 = String(phone2).replace(/[^\d+]/g, '').trim();
      if (!customer.phoneNormalized) custUpdate.phoneNormalized = require('../utils/phoneNormalization').toCanonicalE164(cleanPhone) || null;
      // Guard: Only update leadSource if empty or OTHER
      if ((!customer.leadSource || customer.leadSource === 'OTHER') && ['WHATSAPP', 'FACEBOOK', 'INSTAGRAM', 'WEBSITE'].includes(sourceChannel)) {
        custUpdate.leadSource = sourceChannel;
      }
      if (Object.keys(custUpdate).length > 0) {
        customer = await prisma.customer.update({
          where: { id: customer.id },
          data: custUpdate
        }).catch(() => customer);
      }
    }

    // Student Profile (education_students)
    let student = await prisma.educationStudent.findFirst({
      where: {
        companyId,
        OR: [
          { phone: cleanPhone },
          { customerId: customer.id, firstName: studentName.trim() }
        ]
      }
    });

    const resolvedBranchId = event.branchId || null;

    if (!student) {
      const count = await prisma.educationStudent.count({ where: { companyId } }).catch(() => 0);
      const safeCode = await generateUniqueStudentCode(companyId, prisma);
      student = await prisma.educationStudent.create({
        data: {
          companyId,
          customerId: customer.id,
          code: safeCode,
          firstName: studentName.trim(),
          lastName: guardianName ? guardianName.trim() : '',
          phone: cleanPhone,
          phone2: phone2 ? String(phone2).replace(/[^\d+]/g, '').trim() : null,
          grade: grade ? String(grade).trim() : null,
          age: parsedAge,
          branchId: resolvedBranchId,
          username: creds.username,
          plainPassword: creds.password,
          notes: `مسجل ذاتياً عبر الديمو داي: ${event.title}`
        }
      });
    } else {
      const studentUpdate = {};
      if (parsedAge && !student.age) studentUpdate.age = parsedAge;
      if (grade && !student.grade) studentUpdate.grade = String(grade).trim();
      if (resolvedBranchId && !student.branchId) studentUpdate.branchId = resolvedBranchId;
      if (creds.username && !student.username) studentUpdate.username = creds.username;
      if (creds.password && !student.plainPassword) studentUpdate.plainPassword = creds.password;
      if (phone2 && !student.phone2) studentUpdate.phone2 = String(phone2).replace(/[^\d+]/g, '').trim();

      if (Object.keys(studentUpdate).length > 0) {
        student = await prisma.educationStudent.update({
          where: { id: student.id },
          data: studentUpdate
        }).catch(() => student);
      }
    }

    const attendeeId = generateAttendeeId();
    await prisma.$executeRawUnsafe(`
      INSERT INTO "education_demo_attendees" (
        "id", "companyId", "demoDayId", "customerId", "studentName", "guardianName",
        "phone", "phone2", "email", "age", "grade", "attendanceStatus",
        "conversionStatus", "convertedStudentId", "branchId", "notes",
        "registeredByType", "registeredByUserId", "registeredByName",
        "sourceChannel", "sourceRaw", "campaignName", "adRef", "postRef", "landingUrl",
        "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'REGISTERED', 'PENDING', $12, $13, $14,
        $15, $16, $17, $18, $19, $20, $21, $22, $23, NOW(), NOW()
      )
    `, attendeeId, companyId, demoDayId, customer.id, studentName.trim(), guardianName ? guardianName.trim() : null,
       cleanPhone, phone2 ? String(phone2).replace(/[^\d+]/g, '').trim() : null,
       email ? String(email).trim() : null, parsedAge, grade ? String(grade).trim() : null,
       student.id, resolvedBranchId, finalNotes,
       registeredByType, registeredByUserId, registeredByName,
       sourceChannel, sourceRaw, resolvedCampaignName, adRef, postRef, landingUrl);

    try {
      await demoLeadDistributionService.autoAssignDemoLead({
        companyId,
        kind: 'DEMO_BOOKING',
        recordId: attendeeId,
        customerId: customer.id,
        branchId: resolvedBranchId,
        studentName: studentName.trim(),
        phone: cleanPhone,
        prismaClient: prisma,
      });
    } catch (distErr) {
      console.warn('[DemoDayPublicRegister] auto-assign warn:', distErr.message);
    }

    // Auto WhatsApp confirmation for public registrant (نرجّع النتيجة للواجهة بدل ما نفشل بصمت)
    let publicConfirmationName = studentName.trim();
    if (publicGuardianHasExisting) {
      const familyNames = [...new Set(
        (existingAttendees || []).map((row) => String(row.studentName || '').trim()).filter(Boolean)
      )];
      if (familyNames.length) {
        const merged = [...familyNames, publicConfirmationName].slice(0, 4);
        publicConfirmationName = merged.join(' و ');
      }
    }
    const whatsappSent = !publicShouldSendConfirmation
      ? false
      : await sendDemoNotificationSafely({
          companyId,
          demoDay: event,
          attendee: {
            id: attendeeId,
            studentName: publicConfirmationName,
            guardianName: guardianName ? guardianName.trim() : null,
            phone: cleanPhone,
            age: parsedAge,
          },
          leadSource: sourceChannel,
        });

    await logEducationEvent({
      companyId,
      req,
      action: 'REGISTER_DEMO_ATTENDEE',
      entityType: 'DEMO_DAY',
      entityId: attendeeId,
      targetName: studentName.trim(),
      details: {
        source: 'PUBLIC_FORM',
        studentId: student.id,
        studentCode: student.code,
        phone: cleanPhone
      }
    }).catch(() => {});

    // Recalculate spots left
    const countsAfter = await prisma.$queryRawUnsafe(`
      SELECT COUNT(*) AS total FROM "education_demo_attendees"
      WHERE "demoDayId" = $1 AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'
    `, demoDayId);
    const newTotal = parseInt(countsAfter[0]?.total || 0, 10);
    const spotsLeft = Math.max(0, event.capacity - newTotal);

    res.status(201).json({
      success: true,
      message: 'تم تأكيد تسجيلك في اليوم التجريبي بنجاح',
      data: {
        id: attendeeId,
        title: event.title,
        scheduledAt: event.scheduledAt,
        studentId: student.id,
        studentCode: student.code,
        customerId: customer.id,
        registeredCount: newTotal,
        spotsLeft,
        capacity: event.capacity,
        whatsappSent,
        guardianName: guardianName ? guardianName.trim() : null
      }
    });
  } catch (error) {
    console.error('Error in registerPublicAttendee:', error);
    res.status(500).json({ success: false, error: 'فشل إتمام التسجيل' });
  }
};

// 12. Campaign & Ad Attribution Analytics
const getAttributionAnalytics = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const { period = 'all' } = req.query;
    let dateFilter = '';
    if (period === 'today') {
      dateFilter = `AND a."createdAt" >= CURRENT_DATE`;
    } else if (period === '7d') {
      dateFilter = `AND a."createdAt" >= NOW() - INTERVAL '7 days'`;
    } else if (period === '30d') {
      dateFilter = `AND a."createdAt" >= NOW() - INTERVAL '30 days'`;
    }

    const rawRows = await prisma.$queryRawUnsafe(`
      SELECT 
        a.id,
        a."studentName",
        a."attendanceStatus",
        a."conversionStatus",
        a."convertedStudentId",
        a."notes",
        a."createdAt",
        a."registeredByType",
        a."registeredByName",
        a."sourceChannel",
        a."sourceRaw",
        a."campaignName",
        a."adRef",
        a."postRef",
        a."landingUrl",
        c.id AS "customerId",
        c."leadSource",
        COALESCE(
          (SELECT SUM("amountPaid") FROM "education_enrollments" WHERE "studentId" = a."convertedStudentId" AND "companyId" = $1),
          0
        )::numeric AS "revenueGenerated"
      FROM "education_demo_attendees" a
      LEFT JOIN "customers" c ON c.id = a."customerId"
      WHERE a."companyId" = $1 ${dateFilter}
      ORDER BY a."createdAt" DESC
    `, companyId);

    const channelMap = new Map();
    let totalLeads = 0;
    let totalAttended = 0;
    let totalConverted = 0;
    let totalRevenue = 0;

    for (const row of rawRows) {
      totalLeads++;
      if (row.attendanceStatus === 'ATTENDED') totalAttended++;
      if (row.conversionStatus === 'CONVERTED') totalConverted++;
      const rev = Number(row.revenueGenerated || 0);
      totalRevenue += rev;

      // Requirement 7: Read new columns primarily, fallback to [ATTR: ...] in notes for legacy rows
      let campaignName = row.campaignName || null;
      let channel = row.sourceChannel || null;
      let adId = row.adRef || null;
      let postId = row.postRef || null;

      if ((!channel || !campaignName) && row.notes && row.notes.includes('[ATTR:')) {
        const parsed = extractAttributionFromNotes(row.notes);
        if (parsed) {
          if (!campaignName && parsed.campaign) campaignName = parsed.campaign;
          if (!channel && parsed.source) channel = parsed.source;
          if (!adId && parsed.adId) adId = parsed.adId;
          if (!postId && parsed.postId) postId = parsed.postId;
        }
      }

      if (!channel) channel = row.leadSource || 'OTHER';
      if (!campaignName) campaignName = 'حملة عامة / غير محددة';

      const channelLabel = getChannelArabicLabel(channel);

      const key = `${channel}:::${campaignName}`;
      if (!channelMap.has(key)) {
        channelMap.set(key, {
          channel,
          channelLabel,
          campaignName,
          adId,
          postId,
          leadsCount: 0,
          attendedCount: 0,
          convertedCount: 0,
          revenueGenerated: 0,
        });
      }

      const item = channelMap.get(key);
      item.leadsCount++;
      if (row.attendanceStatus === 'ATTENDED') item.attendedCount++;
      if (row.conversionStatus === 'CONVERTED') item.convertedCount++;
      item.revenueGenerated += rev;
    }

    const campaigns = Array.from(channelMap.values()).map((c) => ({
      ...c,
      attendanceRate: c.leadsCount > 0 ? ((c.attendedCount / c.leadsCount) * 100).toFixed(1) : '0.0',
      conversionRate: c.attendedCount > 0 ? ((c.convertedCount / c.attendedCount) * 100).toFixed(1) : (c.leadsCount > 0 ? ((c.convertedCount / c.leadsCount) * 100).toFixed(1) : '0.0'),
    }));

    res.json({
      success: true,
      data: {
        summary: {
          totalLeads,
          totalAttended,
          totalConverted,
          totalRevenue,
          overallAttendanceRate: totalLeads > 0 ? ((totalAttended / totalLeads) * 100).toFixed(1) : '0.0',
          overallConversionRate: totalAttended > 0 ? ((totalConverted / totalAttended) * 100).toFixed(1) : '0.0',
        },
        campaigns
      }
    });
  } catch (error) {
    console.error('Error in getAttributionAnalytics:', error);
    res.status(500).json({ success: false, error: 'فشل جلب تحليلات مصادر الحملات' });
  }
};

// يضيف اسم الفرع/القاعة على الفعالية عشان نص الرسائل يطلع صح
const enrichDemoDayWithBranchLocation = async (prisma, demoDay) => {
  if (!demoDay?.branchId) return demoDay;
  try {
    const branchRows = await prisma.$queryRawUnsafe(
      `SELECT name, classrooms, "googleMapsUrl" FROM "branches" WHERE id = $1 LIMIT 1`,
      String(demoDay.branchId)
    );
    if (branchRows?.[0]) {
      demoDay.branchName = branchRows[0].name || null;
      demoDay.branchGoogleMapsUrl = branchRows[0].googleMapsUrl || null;
      const classroomName = resolveClassroomName(demoDay.classroomId, branchRows[0].classrooms, demoDay.room);
      if (classroomName) demoDay.classroomName = classroomName;
    }
  } catch (_) {}
  return demoDay;
};

// 13. Broadcast Reminder to all registered attendees of a Demo Day
const broadcastReminder = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: demoDayId } = req.params;
    const type = String(req.body?.type || '24h').toLowerCase() === '2h' ? '2h' : '24h';
    const eventType = type === '2h'
      ? 'education_demo_day_reminder_2h'
      : 'education_demo_day_reminder_24h';
    const prisma = getSharedPrismaClient();

    const events = await prisma.$queryRawUnsafe(`
      SELECT * FROM "education_demo_days" WHERE "id" = $1 AND "companyId" = $2
    `, demoDayId, companyId);
    if (!events.length) {
      return res.status(404).json({ success: false, error: 'الفعالية غير موجودة' });
    }
    const demoDay = await enrichDemoDayWithBranchLocation(prisma, events[0]);

    const endMs = new Date(demoDay.scheduledAt).getTime()
      + (parseInt(demoDay.durationMinutes, 10) || 60) * 60000;
    if (Number.isFinite(endMs) && endMs <= Date.now()) {
      return res.status(400).json({ success: false, error: 'الفعالية انتهت — مفيش تذكيرات جديدة' });
    }

    const attendees = await prisma.$queryRawUnsafe(`
      SELECT * FROM "education_demo_attendees"
      WHERE "demoDayId" = $1 AND "companyId" = $2 AND "attendanceStatus" IN ('REGISTERED', 'CONFIRMED')
    `, demoDayId, companyId);

    // رقم ولي الأمر بأشكاله المختلفة — السجل بيخزّن 2012... والحاضر بيخزّن 012...
    const { getPhoneVariants } = require('../utils/phoneNormalization');
    const { formatPhoneNumber } = require('../utils/phoneFormat');
    const phoneVariantsOf = (phone) => {
      const set = new Set();
      for (const variant of [...getPhoneVariants(phone), phone]) {
        const digits = String(variant || '').replace(/\D/g, '');
        if (digits) set.add(digits);
        const formatted = formatPhoneNumber(variant);
        if (formatted) set.add(String(formatted).replace(/\D/g, ''));
      }
      return [...set].filter(Boolean);
    };

    // رسالة واحدة لكل ولي أمر (أسماء الأشقاء مدموجة) + منع تكرار الإرسال
    // خلال 20 ساعة — زر الإرسال اليدوي كان بيسمح بضغطات متكررة تكرر الرسائل.
    const guardianGroups = new Map();
    for (const attendee of attendees) {
      const key = String(attendee.phone || '').replace(/\D/g, '').slice(-10) || attendee.id;
      if (!guardianGroups.has(key)) guardianGroups.set(key, []);
      guardianGroups.get(key).push(attendee);
    }

    const educationNotificationService = require('../services/educationNotificationService');
    const since = new Date(Date.now() - 20 * 60 * 60 * 1000);
    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const group of guardianGroups.values()) {
      const primary = group[0];
      const names = [...new Set(group.map((row) => String(row.studentName || '').trim()).filter(Boolean))];
      const attendeePayload = {
        ...primary,
        studentName: names.length > 1
          ? (names.length > 4 ? `${names.slice(0, 4).join(' و ')} (+${names.length - 4})` : names.join(' و '))
          : (names[0] || primary.studentName),
      };
      try {
        const alreadySent = await prisma.whatsAppNotificationLog.findFirst({
          where: {
            companyId,
            rawEventType: eventType,
            recipientPhone: { in: phoneVariantsOf(primary.phone) },
            createdAt: { gte: since },
            status: { in: ['SENT', 'DELIVERED', 'READ'] },
          },
          select: { id: true },
        });
        if (alreadySent) { skipped++; continue; }

        const result = await educationNotificationService.notifyDemoDayReminder({
          companyId,
          demoDay,
          attendee: attendeePayload,
          type,
        });
        if (result && result.success === false) failed++; else sent++;
      } catch (err) {
        failed++;
        console.warn(`[Broadcast] Failed for guardian ${primary.id}:`, err.message);
      }
    }

    const parts = [`تم إرسال تذكير الديمو داي إلى ${sent} من أولياء الأمور`];
    if (skipped) parts.push(`وتم تخطي ${skipped} (اتبعثلهم تذكير خلال 20 ساعة)`);
    if (failed) parts.push(`وفشل ${failed}`);
    res.json({
      success: true,
      message: parts.join(' — '),
      type,
      total: attendees.length,
      totalGuardians: guardianGroups.size,
      sent,
      skipped,
      failed,
    });
  } catch (error) {
    console.error('Error in broadcastReminder:', error);
    res.status(500).json({ success: false, error: 'فشل إرسال التذكيرات' });
  }
};

// 11b. حالة رسائل الواتساب للفعالية — صفحة الديمو داي بقت تعرض الإرسال
// (القوالب المرتبطة + جدول التشغيل + ملخص المرسل/المقروء/الفاشل + آخر الرسائل).
const DEMO_DAY_WHATSAPP_EVENTS = [
  'education_demo_day_registered',
  'education_demo_day_reminder_24h',
  'education_demo_day_reminder_2h',
  'education_demo_day_attended_feedback',
  'education_demo_day_no_show',
  'education_demo_day_updated',
  'education_demo_day_location',
];

const getDemoDayWhatsappStatus = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: demoDayId } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const events = await prisma.$queryRawUnsafe(
      `SELECT id, title, "scheduledAt", "durationMinutes", "companyId" FROM "education_demo_days" WHERE id = $1 AND "companyId" = $2`,
      demoDayId,
      companyId
    );
    if (!events.length) {
      return res.status(404).json({ success: false, error: 'الفعالية غير موجودة' });
    }
    const demoDay = events[0];

    const attendees = await prisma.$queryRawUnsafe(
      `SELECT id, phone, "studentName", "attendanceStatus" FROM "education_demo_attendees"
       WHERE "demoDayId" = $1 AND "companyId" = $2`,
      demoDayId,
      companyId
    );

    const { getPhoneVariants } = require('../utils/phoneNormalization');
    const { formatPhoneNumber } = require('../utils/phoneFormat');
    const variantList = new Set();
    const nameByPhone = new Map();
    for (const attendee of attendees) {
      const key = String(attendee.phone || '').replace(/\D/g, '').slice(-10);
      if (key && attendee.studentName) {
        const existing = nameByPhone.get(key);
        nameByPhone.set(key, existing ? `${existing}، ${attendee.studentName}` : String(attendee.studentName));
      }
      for (const variant of [...getPhoneVariants(attendee.phone), attendee.phone]) {
        const digits = String(variant || '').replace(/\D/g, '');
        if (digits) variantList.add(digits);
        const formatted = formatPhoneNumber(variant);
        if (formatted) variantList.add(String(formatted).replace(/\D/g, ''));
      }
    }

    const startMs = new Date(demoDay.scheduledAt).getTime() - 10 * 24 * 60 * 60 * 1000;
    const endMs = new Date(demoDay.scheduledAt).getTime()
      + ((parseInt(demoDay.durationMinutes, 10) || 60) + 5 * 24 * 60) * 60000;

    let logs = [];
    if (variantList.size) {
      logs = await prisma.whatsAppNotificationLog.findMany({
        where: {
          companyId,
          recipientPhone: { in: [...variantList] },
          rawEventType: { in: DEMO_DAY_WHATSAPP_EVENTS },
          createdAt: { gte: new Date(startMs), lte: new Date(endMs) },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
        select: {
          id: true,
          recipientPhone: true,
          rawEventType: true,
          status: true,
          createdAt: true,
          sentAt: true,
          deliveredAt: true,
          readAt: true,
          failureReason: true,
        },
      }).catch(() => []);
    }

    const SUCCESS_STATES = new Set(['SENT', 'DELIVERED', 'READ']);
    const summary = Object.fromEntries(DEMO_DAY_WHATSAPP_EVENTS.map((eventType) => [
      eventType,
      { total: 0, sent: 0, read: 0, failed: 0, lastAt: null },
    ]));
    for (const log of logs) {
      const bucket = summary[log.rawEventType];
      if (!bucket) continue;
      bucket.total++;
      if (SUCCESS_STATES.has(String(log.status || '').toUpperCase())) bucket.sent++;
      if (String(log.status || '').toUpperCase() === 'READ') bucket.read++;
      if (String(log.status || '').toUpperCase() === 'FAILED') bucket.failed++;
      const at = log.sentAt || log.createdAt;
      if (at && (!bucket.lastAt || new Date(at) > new Date(bucket.lastAt))) bucket.lastAt = at;
    }

    let templates = [];
    let schedule = [];
    try {
      templates = await prisma.whatsAppNotificationTemplate.findMany({
        where: { companyId, eventType: { in: DEMO_DAY_WHATSAPP_EVENTS }, isActive: true },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true, eventType: true, channel: true, name: true,
          metaTemplateName: true, metaTemplateStatus: true, hasButtons: true,
        },
      });
    } catch (_) {}
    try {
      const scheduleRows = await prisma.customerNotificationSchedule.findMany({
        where: { companyId, eventType: { in: DEMO_DAY_WHATSAPP_EVENTS } },
        select: { eventType: true, enabled: true, delayValue: true, delayUnit: true, activeChannel: true },
      });
      schedule = scheduleRows || [];
    } catch (_) {}

    const recent = (logs || []).slice(0, 20).map((log) => {
      const phoneKey = String(log.recipientPhone || '').replace(/\D/g, '').slice(-10);
      return {
        id: log.id,
        studentName: nameByPhone.get(phoneKey) || null,
        eventType: log.rawEventType,
        status: log.status,
        at: log.sentAt || log.createdAt,
        failureReason: log.failureReason || null,
      };
    });

    res.json({
      success: true,
      data: {
        demoDayId: demoDay.id,
        attendeesCount: attendees.length,
        guardiansCount: new Set(attendees.map((a) => String(a.phone || '').replace(/\D/g, '').slice(-10)).filter(Boolean)).size,
        summary,
        recent,
        templates,
        schedule,
      },
    });
  } catch (error) {
    console.error('Error in getDemoDayWhatsappStatus:', error);
    res.status(500).json({ success: false, error: 'فشل جلب حالة رسائل الواتساب' });
  }
};

// 11c. إرسال رسالة تجريبية حقيقية لرقم محدد (اختبار الإرسال من صفحة الديمو داي)
// لا يكتب أي بيانات عملاء — بيستخدم بيانات الفعالية الحقيقية ويبعت قالب واحد.
const DEMO_TEST_RATE = new Map();
const DEMO_TEST_RATE_WINDOW_MS = 60 * 1000;
const DEMO_TEST_RATE_LIMIT = 5;

const sendDemoDayTestMessage = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const demoDayId = String(req.params?.id || '').trim();
    const rawPhone = String(req.body?.phone || '').replace(/[^\d+]/g, '').trim();
    const digits = rawPhone.replace(/\D/g, '');
    if (!digits || digits.length < 8) {
      return res.status(400).json({ success: false, error: 'رقم الهاتف غير صالح' });
    }

    // حد أقصى 5 رسائل اختبار/دقيقة لكل شركة
    const rateKey = `${companyId}:${demoDayId}`;
    const nowMs = Date.now();
    const hits = (DEMO_TEST_RATE.get(rateKey) || []).filter((ts) => nowMs - ts < DEMO_TEST_RATE_WINDOW_MS);
    if (hits.length >= DEMO_TEST_RATE_LIMIT) {
      return res.status(429).json({ success: false, error: 'تم تجاوز الحد المسموح للرسائل التجريبية (5 في الدقيقة)' });
    }
    hits.push(nowMs);
    DEMO_TEST_RATE.set(rateKey, hits);

    const allowedTypes = new Set(['registered', '24h', '2h', 'feedback', 'no_show', 'updated', 'location']);
    const requestedType = String(req.body?.type || 'registered');
    const type = allowedTypes.has(requestedType) ? requestedType : 'registered';

    const prisma = getSharedPrismaClient();
    const events = await prisma.$queryRawUnsafe(
      `SELECT * FROM "education_demo_days" WHERE "id" = $1 AND "companyId" = $2`,
      demoDayId,
      companyId
    );
    if (!events.length) {
      return res.status(404).json({ success: false, error: 'الفعالية غير موجودة' });
    }
    const demoDay = await enrichDemoDayWithBranchLocation(prisma, events[0]);

    const attendee = {
      id: 'test',
      studentName: String(req.body?.studentName || 'طالب تجريبي').trim().slice(0, 60),
      guardianName: String(req.body?.guardianName || 'ولي أمر تجريبي').trim().slice(0, 60),
      phone: rawPhone,
      age: 8,
    };

    const service = require('../services/educationNotificationService');
    let eventType = 'education_demo_day_registered';
    let result = null;
    // رسالة اختبار = تتبعت فورًا حتى لو الشركة مفعّلة ساعات هدوء
    const bypassQuietHours = true;

    if (type === '24h' || type === '2h') {
      eventType = type === '2h' ? 'education_demo_day_reminder_2h' : 'education_demo_day_reminder_24h';
      result = await service.notifyDemoDayReminder({ companyId, demoDay, attendee, type, bypassQuietHours });
    } else if (type === 'feedback') {
      eventType = 'education_demo_day_attended_feedback';
      result = await service.notifyDemoDayFeedback({ companyId, demoDay, attendee, bypassQuietHours });
    } else if (type === 'no_show') {
      eventType = 'education_demo_day_no_show';
      result = await service.notifyDemoDayNoShow({ companyId, demoDay, attendee, bypassQuietHours });
    } else if (type === 'updated') {
      eventType = 'education_demo_day_updated';
      const newDate = new Date(demoDay.scheduledAt).toLocaleString('ar-EG', {
        timeZone: 'Africa/Cairo',
        dateStyle: 'full',
        timeStyle: 'short',
      });
      result = await service.notifyDemoDayUpdated({
        companyId,
        demoDay,
        attendee,
        bypassQuietHours,
        changes: {
          changed: true,
          cancelled: false,
          timeChanged: true,
          locationChanged: false,
          lines: [`📅 الموعد الجديد: ${newDate}`],
        },
      });
    } else if (type === 'location') {
      eventType = 'education_demo_day_location';
      result = await service.notifyDemoDayLocation({ companyId, demoDay, attendee, bypassQuietHours });
    } else {
      result = await service.notifyDemoDayRegistered({ companyId, demoDay, attendee, leadSource: 'TEST', bypassQuietHours });
    }

    if (!result || result.success === false) {
      return res.status(400).json({
        success: false,
        error: result?.message || result?.reason || 'فشل إرسال الرسالة التجريبية — راجع سجل الإرسال',
        details: result || null,
      });
    }

    res.json({
      success: true,
      data: {
        sent: true,
        eventType,
        type,
        phone: rawPhone,
        templateName: result?.metaTemplateName || result?.templateName || null,
        status: result?.status || null,
        message: 'تم إرسال الرسالة التجريبية على واتساب',
      },
    });
  } catch (error) {
    console.error('Error in sendDemoDayTestMessage:', error);
    res.status(500).json({ success: false, error: 'فشل إرسال الرسالة التجريبية' });
  }
};

// 12. Get age-to-levels configuration
const getAgeLevels = async (req, res) => {
  try {
    const { age } = req.query;
    const { getLevelsForAge } = require('../services/educationAgeLevelService');
    const result = getLevelsForAge(age);
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('Error in getAgeLevels:', err);
    res.status(500).json({ success: false, error: 'فشل جلب قائمة المستويات' });
  }
};

// 13. Generate auto credentials
const generateCredentialsEndpoint = async (req, res) => {
  try {
    const { studentName, phone, code } = req.body || {};
    const { generateUserCredentials } = require('../services/educationAgeLevelService');
    const creds = generateUserCredentials(studentName, phone, code);
    res.json({ success: true, data: creds });
  } catch (err) {
    console.error('Error in generateCredentialsEndpoint:', err);
    res.status(500).json({ success: false, error: 'فشل توليد بيانات الدخول' });
  }
};

// 14. Export Demo Day attendees (CSV default, or styled RTL Excel .xlsx when ?format=xlsx|excel)
const exportDemoDayAttendees = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    // Registration days are reported in the business timezone, not the server's.
    const BUSINESS_TZ = 'Africa/Cairo';

    const { id: demoDayId } = req.params || {};
    const format = String(req.query?.format || 'csv').toLowerCase();
    const isExcel = format === 'xlsx' || format === 'excel';
    const statusFilter = req.query?.status && req.query.status !== 'ALL' ? String(req.query.status).trim() : null;
    const searchFilter = req.query?.search && String(req.query.search).trim() ? String(req.query.search).trim() : null;
    const isAllEvents = !demoDayId || demoDayId === 'all';
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    let whereClause = `WHERE a."companyId" = $1`;
    const params = [companyId];

    if (!isAllEvents) {
      params.push(demoDayId);
      whereClause += ` AND a."demoDayId" = $${params.length}`;
    } else {
      if (statusFilter) {
        params.push(statusFilter);
        whereClause += ` AND d.status = $${params.length}`;
      }
      if (searchFilter) {
        params.push(`%${searchFilter}%`);
        whereClause += ` AND (d.title ILIKE $${params.length} OR d.description ILIKE $${params.length})`;
      }
    }

    const rows = await prisma.$queryRawUnsafe(`
      SELECT 
        a.*,
        d.title AS "demoDayTitle",
        d."scheduledAt" AS "demoDayScheduledAt",
        COALESCE(b.name, d_b.name) AS "branchName",
        stu.code AS "studentCode"
      FROM "education_demo_attendees" a
      LEFT JOIN "education_demo_days" d ON d.id = a."demoDayId"
      LEFT JOIN "branches" b ON b.id = a."branchId"
      LEFT JOIN "branches" d_b ON d_b.id = d."branchId"
      LEFT JOIN "education_students" stu ON stu.id = a."convertedStudentId"
      ${whereClause}
      ORDER BY a."createdAt" DESC
    `, ...params);

    const normalizeAttendeeRow = (r) => {
      let channel = r.sourceChannel || null;
      let campaign = r.campaignName || null;
      let adId = r.adRef || null;
      let postId = r.postRef || null;
      let regType = r.registeredByType || null;
      const regName = r.registeredByName || null;

      if ((!channel || !campaign) && r.notes && r.notes.includes('[ATTR:')) {
        const parsed = extractAttributionFromNotes(r.notes);
        if (parsed) {
          if (!channel) channel = parsed.source;
          if (!campaign) campaign = parsed.campaign;
          if (!adId) adId = parsed.adId;
          if (!postId) postId = parsed.postId;
        }
      }
      if (!channel) channel = 'OTHER';
      if (!campaign) campaign = 'حملة عامة';
      if (!regType) regType = 'SELF';

      const regTypeLabel = getRegisteredByTypeArabicLabel(regType, regName);
      const channelLabel = getChannelArabicLabel(channel);

      const attendanceLabel =
        r.attendanceStatus === 'ATTENDED' ? 'حضر الديمو' :
        r.attendanceStatus === 'ABSENT' ? 'غائب' :
        r.attendanceStatus === 'CANCELLED' ? 'ملغي' : 'مسجل';

      const leadLabel =
        r.conversionStatus === 'CONVERTED' ? 'مشترك (طالب رسمي)' :
        r.conversionStatus === 'FOLLOW_UP' ? 'مهتم - إعادة تواصل' :
        r.conversionStatus === 'NOT_INTERESTED' ? 'غير مهتم' : 'عميل محتمل (متابعة)';

      const scheduledStr = r.demoDayScheduledAt ? new Date(r.demoDayScheduledAt).toLocaleString('ar-EG-u-nu-latn', { timeZone: BUSINESS_TZ }) : '';
      const createdStr = r.createdAt ? new Date(r.createdAt).toLocaleString('ar-EG-u-nu-latn', { timeZone: BUSINESS_TZ }) : '';
      const createdDay = r.createdAt ? new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TZ }).format(new Date(r.createdAt)) : '';
      const cleanedNotes = r.notes ? String(r.notes).replace(/\[ATTR:\s*{.*?}\]/g, '').trim() : '';

      return {
        id: r.id || '',
        studentCode: r.studentCode || '',
        studentName: r.studentName || '',
        guardianName: r.guardianName || '',
        phone: r.phone ? String(r.phone) : '',
        phone2: r.phone2 ? String(r.phone2) : '',
        email: r.email || '',
        age: r.age ?? '',
        grade: r.grade || '',
        demoDayTitle: r.demoDayTitle || '',
        scheduledStr,
        branchName: r.branchName || '',
        attendanceLabel,
        leadLabel,
        regTypeLabel,
        regName: regName || '',
        registeredByUserId: r.registeredByUserId || '',
        channelLabel,
        campaign,
        adId: adId || '',
        postId: postId || '',
        landingUrl: r.landingUrl || '',
        sourceRaw: r.sourceRaw || '',
        createdStr,
        createdDay,
        notes: r.notes || '',
        cleanedNotes,
      };
    };

    const normalizedRows = (rows || []).map(normalizeAttendeeRow);

    if (isExcel) {
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'MaxP';
      workbook.created = new Date();

      const styleHeaderRow = (sheet) => {
        const headerRow = sheet.getRow(1);
        headerRow.height = 26;
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
        headerRow.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        headerRow.eachCell((cell) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF013735' } };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
            bottom: { style: 'thin', color: { argb: 'FF013735' } },
            left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
            right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
          };
        });
        if (sheet.columnCount > 0) {
          sheet.autoFilter = {
            from: { row: 1, column: 1 },
            to: { row: 1, column: sheet.columnCount },
          };
        }
      };

      const styleDataRow = (row, index) => {
        row.alignment = { vertical: 'middle', horizontal: 'right' };
        row.eachCell((cell) => {
          if (index % 2 === 1) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7FAFA' } };
          }
          cell.border = {
            top: { style: 'hair', color: { argb: 'FFE5E7EB' } },
            bottom: { style: 'hair', color: { argb: 'FFE5E7EB' } },
            left: { style: 'hair', color: { argb: 'FFE5E7EB' } },
            right: { style: 'hair', color: { argb: 'FFE5E7EB' } },
          };
        });
      };

      const attendeesSheet = workbook.addWorksheet('المسجلين والحضور', {
        views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
      });

      attendeesSheet.columns = [
        { header: 'كود الحجز', key: 'id', width: 18 },
        { header: 'كود الطالب', key: 'studentCode', width: 14 },
        { header: 'اسم الطالب', key: 'studentName', width: 22 },
        { header: 'ولي الأمر', key: 'guardianName', width: 20 },
        { header: 'الهاتف', key: 'phone', width: 16 },
        { header: 'هاتف بديل', key: 'phone2', width: 16 },
        { header: 'البريد الإلكتروني', key: 'email', width: 24 },
        { header: 'السن', key: 'age', width: 8 },
        { header: 'المرحلة الدراسية', key: 'grade', width: 18 },
        { header: 'الفعالية', key: 'demoDayTitle', width: 28 },
        { header: 'موعد الفعالية', key: 'scheduledStr', width: 22 },
        { header: 'الفرع', key: 'branchName', width: 18 },
        { header: 'حالة الحضور', key: 'attendanceLabel', width: 14 },
        { header: 'حالة العميل المحتمل', key: 'leadLabel', width: 20 },
        { header: 'سجّله', key: 'regTypeLabel', width: 18 },
        { header: 'اسم الموظف المسجل', key: 'regName', width: 20 },
        { header: 'معرف الموظف', key: 'registeredByUserId', width: 16 },
        { header: 'قناة الحجز', key: 'channelLabel', width: 14 },
        { header: 'اسم الحملة', key: 'campaign', width: 24 },
        { header: 'معرف الإعلان', key: 'adId', width: 18 },
        { header: 'معرف المنشور', key: 'postId', width: 18 },
        { header: 'رابط الوصول', key: 'landingUrl', width: 30 },
        { header: 'المصدر الخام', key: 'sourceRaw', width: 16 },
        { header: 'تاريخ التسجيل', key: 'createdStr', width: 22 },
        { header: 'يوم التسجيل', key: 'createdDay', width: 14 },
        { header: 'الملاحظات', key: 'cleanedNotes', width: 32 },
      ];

      // Preserve leading zeros on phone numbers and IDs
      attendeesSheet.getColumn('phone').numFmt = '@';
      attendeesSheet.getColumn('phone2').numFmt = '@';
      attendeesSheet.getColumn('studentCode').numFmt = '@';

      styleHeaderRow(attendeesSheet);
      normalizedRows.forEach((item, idx) => {
        const added = attendeesSheet.addRow(item);
        styleDataRow(added, idx);
      });

      // When exporting all events, add a second summary sheet for the Demo Day events
      if (isAllEvents) {
        let eventsQuery = `
          SELECT
            d.*,
            s.name AS "subjectName",
            t.name AS "teacherName",
            b.name AS "branchName",
            COALESCE(a.total_attendees, 0)::integer AS "totalAttendees",
            COALESCE(a.attended_count, 0)::integer AS "attendedCount",
            COALESCE(a.converted_count, 0)::integer AS "convertedCount"
          FROM "education_demo_days" d
          LEFT JOIN "education_subjects" s ON s.id = d."subjectId" AND s."companyId" = d."companyId"
          LEFT JOIN "education_teachers" t ON t.id = d."teacherId" AND t."companyId" = d."companyId"
          LEFT JOIN "branches" b ON b.id = d."branchId" AND b."companyId" = d."companyId"
          LEFT JOIN (
            SELECT
              "demoDayId",
              COUNT(*)::integer AS total_attendees,
              COUNT(*) FILTER (WHERE "attendanceStatus" = 'ATTENDED')::integer AS attended_count,
              COUNT(*) FILTER (WHERE "conversionStatus" = 'CONVERTED')::integer AS converted_count
            FROM "education_demo_attendees"
            WHERE "companyId" = $1
            GROUP BY "demoDayId"
          ) a ON a."demoDayId" = d.id
          WHERE d."companyId" = $1
        `;
        const eventParams = [companyId];
        if (statusFilter) {
          eventParams.push(statusFilter);
          eventsQuery += ` AND d.status = $${eventParams.length}`;
        }
        if (searchFilter) {
          eventParams.push(`%${searchFilter}%`);
          eventsQuery += ` AND (d.title ILIKE $${eventParams.length} OR d.description ILIKE $${eventParams.length})`;
        }
        eventsQuery += ` ORDER BY d."scheduledAt" DESC`;

        const eventRows = await prisma.$queryRawUnsafe(eventsQuery, ...eventParams);

        const eventsSheet = workbook.addWorksheet('فعاليات الديمو داي', {
          views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
        });

        eventsSheet.columns = [
          { header: 'عنوان الفعالية', key: 'title', width: 30 },
          { header: 'الحالة', key: 'statusLabel', width: 14 },
          { header: 'موعد الفعالية', key: 'scheduledStr', width: 22 },
          { header: 'المدة (دقيقة)', key: 'durationMinutes', width: 14 },
          { header: 'نوع المكان', key: 'locationLabel', width: 14 },
          { header: 'الفرع / القاعة', key: 'locationDetail', width: 24 },
          { header: 'المحاضر', key: 'teacherName', width: 18 },
          { header: 'المادة', key: 'subjectName', width: 18 },
          { header: 'السعة', key: 'capacity', width: 10 },
          { header: 'إجمالي المسجلين', key: 'totalAttendees', width: 16 },
          { header: 'حضروا الجلسة', key: 'attendedCount', width: 14 },
          { header: 'المشتركون (محولين)', key: 'convertedCount', width: 18 },
          { header: 'نسبة التحويل', key: 'conversionRate', width: 14 },
        ];

        styleHeaderRow(eventsSheet);
        (eventRows || []).forEach((evt, idx) => {
          const total = Number(evt.totalAttendees || 0);
          const attended = Number(evt.attendedCount || 0);
          const converted = Number(evt.convertedCount || 0);
          const rate = total > 0 ? `${Math.round((converted / total) * 100)}%` : '0%';
          const statusLabel =
            evt.status === 'IN_PROGRESS' ? 'جاري الآن' :
            evt.status === 'COMPLETED' ? 'مكتمل' :
            evt.status === 'CANCELLED' ? 'ملغي' : 'مجدول';
          const locationLabel = evt.locationType === 'OFFLINE' ? 'حضوري' : 'أونلاين';
          const locationDetail = evt.locationType === 'OFFLINE'
            ? [evt.branchName, evt.room].filter(Boolean).join(' - ') || 'حضوري بالمقر'
            : (evt.meetingLink || 'أونلاين');

          const added = eventsSheet.addRow({
            title: evt.title || '',
            statusLabel,
            scheduledStr: evt.scheduledAt ? new Date(evt.scheduledAt).toLocaleString('ar-EG-u-nu-latn', { timeZone: BUSINESS_TZ }) : '',
            durationMinutes: Number(evt.durationMinutes || 60),
            locationLabel,
            locationDetail,
            teacherName: evt.teacherName || '',
            subjectName: evt.subjectName || '',
            capacity: Number(evt.capacity || 0),
            totalAttendees: total,
            attendedCount: attended,
            convertedCount: converted,
            conversionRate: rate,
          });
          styleDataRow(added, idx);
        });
      }

      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
      const filename = `demo_day_attendees_${new Date().toISOString().slice(0, 10)}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      return res.send(buffer);
    }

    const escapeCsv = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const headers = [
      'كود الحجز',
      'كود الطالب',
      'اسم الطالب',
      'ولي الأمر',
      'الهاتف',
      'هاتف بديل',
      'البريد الإلكتروني',
      'السن',
      'المرحلة الدراسية',
      'الفعالية',
      'موعد الفعالية',
      'الفرع',
      'حالة الحضور',
      'حالة العميل المحتمل',
      'سجّله',
      'اسم الموظف المسجل',
      'معرف الموظف',
      'قناة الحجز',
      'اسم الحملة',
      'معرف الإعلان',
      'معرف المنشور',
      'رابط الوصول',
      'المصدر الخام',
      'تاريخ التسجيل',
      'يوم التسجيل',
      'الملاحظات'
    ];

    const csvLines = [headers.join(',')];

    for (const r of normalizedRows) {
      const line = [
        escapeCsv(r.id),
        escapeCsv(r.studentCode),
        escapeCsv(r.studentName),
        escapeCsv(r.guardianName),
        escapeCsv(r.phone),
        escapeCsv(r.phone2),
        escapeCsv(r.email),
        escapeCsv(r.age),
        escapeCsv(r.grade),
        escapeCsv(r.demoDayTitle),
        escapeCsv(r.scheduledStr),
        escapeCsv(r.branchName),
        escapeCsv(r.attendanceLabel),
        escapeCsv(r.leadLabel),
        escapeCsv(r.regTypeLabel),
        escapeCsv(r.regName),
        escapeCsv(r.registeredByUserId),
        escapeCsv(r.channelLabel),
        escapeCsv(r.campaign),
        escapeCsv(r.adId),
        escapeCsv(r.postId),
        escapeCsv(r.landingUrl),
        escapeCsv(r.sourceRaw),
        escapeCsv(r.createdStr),
        escapeCsv(r.createdDay),
        escapeCsv(r.notes)
      ].join(',');

      csvLines.push(line);
    }

    const csvContent = '\uFEFF' + csvLines.join('\r\n');
    const filename = `demo_day_attendees_${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
    res.send(csvContent);
  } catch (error) {
    console.error('Error in exportDemoDayAttendees:', error);
    res.status(500).json({ success: false, error: 'فشل تصدير بيانات الحضور' });
  }
};

module.exports = {
  getAllDemoDays,
  getDemoDayById,
  createDemoDay,
  updateDemoDay,
  deleteDemoDay,
  registerAttendee,
  updateAttendeeStatus,
  updateAttendee,
  convertAttendeeToStudent,
  deleteAttendee,
  getPublicDemoDay,
  redirectDemoDayJoin,
  getPublicUpcomingDemoDays,
  registerPublicAttendee,
  getAttributionAnalytics,
  broadcastReminder,
  sendDemoDayTestMessage,
  getDemoDayWhatsappStatus,
  getAgeLevels,
  generateCredentialsEndpoint,
  exportDemoDayAttendees
};
