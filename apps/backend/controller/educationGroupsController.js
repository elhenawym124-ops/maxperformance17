const sharedDatabase = require('../services/sharedDatabase');
const getSharedPrismaClient = () => sharedDatabase.getSharedPrismaClient();
const {
  ensureTablesExist,
  generateGroupId,
  generateMemberId,
  generateSessionId,
  generateAttId
} = require('../services/educationGroupsService');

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

// ── Schedule conflict guards (teacher double-booking / room double-booking) ──
const minutesOfDay = (value) => {
  const [h, m] = String(value || '').split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
};

const dayIndexOf = (value) => {
  const raw = String(value || '').trim().toUpperCase();
  if (!raw) return null;
  if (DAY_NAME_TO_INDEX[raw] !== undefined) return DAY_NAME_TO_INDEX[raw];
  const asNum = parseInt(raw, 10);
  return Number.isNaN(asNum) ? null : asNum;
};

const parseJsonArray = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }
  return [];
};

const normalizeGroupSlots = (row) => {
  const slots = parseJsonArray(row.scheduleSlots);
  const fallbackStart = row.startTime || '17:00';
  const fallbackEnd = row.endTime || '18:30';
  if (slots.length) {
    return slots
      .map((slot) => ({
        dayIdx: dayIndexOf(slot.dayOfWeek ?? slot.day),
        start: minutesOfDay(slot.startTime || fallbackStart),
        end: minutesOfDay(slot.endTime || fallbackEnd),
        room: String(slot.room || row.room || '').trim()
      }))
      .filter((slot) => slot.dayIdx !== null);
  }
  const days = parseJsonArray(row.scheduleDays);
  return days
    .map((day) => ({
      dayIdx: dayIndexOf(day),
      start: minutesOfDay(fallbackStart),
      end: minutesOfDay(fallbackEnd),
      room: String(row.room || '').trim()
    }))
    .filter((slot) => slot.dayIdx !== null);
};

/**
 * يرجع تعارضات المدرس/القاعة بين مجموعة معينة وباقي مجموعات الشركة.
 * كان الإنشاء والتعديل يسمحان بمجموعتين لنفس المدرس أو نفس القاعة في نفس الموعد.
 */
const findGroupScheduleConflicts = async (prisma, companyId, excludeGroupId, candidate) => {
  const hasSchedule = candidate.slots.length > 0;
  const hasTeacher = Boolean(candidate.teacherId);
  const hasRoom = Boolean(candidate.room) || Boolean(candidate.classroomId);
  if (!hasSchedule || (!hasTeacher && !hasRoom)) return [];

  const rows = await prisma.$queryRawUnsafe(`
    SELECT id, name, "teacherId", room, "classroomId", "branchId",
           "scheduleDays"::text AS "scheduleDays", "scheduleSlots"::text AS "scheduleSlots",
           "startTime", "endTime"
    FROM "education_groups"
    WHERE "companyId" = $1 AND id <> $2 AND COALESCE(status, 'OPEN') <> 'CANCELLED'
  `, companyId, excludeGroupId || '');

  const conflicts = [];
  for (const row of rows || []) {
    const otherSlots = normalizeGroupSlots(row);
    for (const mine of candidate.slots) {
      for (const theirs of otherSlots) {
        if (mine.dayIdx !== theirs.dayIdx) continue;
        if (!(mine.start < theirs.end && theirs.start < mine.end)) continue;

        const teacherClash =
          hasTeacher && row.teacherId && String(row.teacherId) === String(candidate.teacherId);
        // اسم القاعة يُقارن داخل نفس الفرع فقط (نفس الاسم ممكن يتكرر في فرعين)
        const sameBranch =
          !candidate.branchId || !row.branchId || String(candidate.branchId) === String(row.branchId);
        const sameRoom =
          (candidate.classroomId && row.classroomId && String(candidate.classroomId) === String(row.classroomId)) ||
          (sameBranch && candidate.room && theirs.room && theirs.room.toLowerCase() === candidate.room.toLowerCase()) ||
          (sameBranch && candidate.room && row.room && String(row.room).trim().toLowerCase() === candidate.room.toLowerCase());

        if (teacherClash) {
          conflicts.push({
            type: 'TEACHER',
            groupId: row.id,
            groupName: row.name,
            dayIdx: mine.dayIdx,
            startTime: `${String(Math.floor(theirs.start / 60)).padStart(2, '0')}:${String(theirs.start % 60).padStart(2, '0')}`,
            endTime: `${String(Math.floor(theirs.end / 60)).padStart(2, '0')}:${String(theirs.end % 60).padStart(2, '0')}`
          });
        }
        if (sameRoom) {
          conflicts.push({
            type: 'ROOM',
            groupId: row.id,
            groupName: row.name,
            room: candidate.room || row.room || null,
            dayIdx: mine.dayIdx,
            startTime: `${String(Math.floor(theirs.start / 60)).padStart(2, '0')}:${String(theirs.start % 60).padStart(2, '0')}`,
            endTime: `${String(Math.floor(theirs.end / 60)).padStart(2, '0')}:${String(theirs.end % 60).padStart(2, '0')}`
          });
        }
      }
    }
  }
  return conflicts.slice(0, 10);
};

const DAY_LABELS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAY_KEYS_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

const describeConflicts = (conflicts) =>
  conflicts
    .map((c) => {
      const day = DAY_LABELS_AR[c.dayIdx] || `يوم ${c.dayIdx}`;
      const slot = `${c.startTime} - ${c.endTime}`;
      return c.type === 'TEACHER'
        ? `المدرس محجوز في «${c.groupName}» ${day} ${slot}`
        : `القاعة «${c.room || '—'}» مشغولة في «${c.groupName}» ${day} ${slot}`;
    })
    .join(' • ');

/** سعة القاعة من بيانات الفرع (classrooms JSON) */
const getClassroomCapacity = async (prisma, companyId, branchId, classroomId) => {
  if (!classroomId) return null;
  const rows = await prisma.$queryRawUnsafe(
    `SELECT classrooms::text AS classrooms FROM branches WHERE "companyId" = $1 AND ($2::text IS NULL OR id = $2) LIMIT 5`,
    companyId,
    branchId || null
  ).catch(() => []);
  for (const row of rows || []) {
    const found = parseJsonArray(row.classrooms).find((room) => String(room.id) === String(classroomId));
    if (found) {
      const cap = parseInt(found.capacity, 10);
      return Number.isNaN(cap) ? null : { name: found.name, capacity: cap };
    }
  }
  return null;
};

const getAll = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const { subjectId, teacherId, status, search } = req.query;

    let query = `
      SELECT 
        g.*,
        s.name AS "subjectName",
        t.name AS "teacherName",
        t.phone AS "teacherPhone",
        COALESCE(m.total_members, 0) AS "totalMembers",
        COALESCE(m.active_members, 0) AS "activeMembers",
        COALESCE(m.waiting_members, 0) AS "waitingMembers"
      FROM "education_groups" g
      LEFT JOIN "education_subjects" s ON s.id = g."subjectId" AND s."companyId" = g."companyId"
      LEFT JOIN "education_teachers" t ON t.id = g."teacherId" AND t."companyId" = g."companyId"
      LEFT JOIN (
        SELECT 
          "groupId",
          COUNT(*) AS total_members,
          COUNT(*) FILTER (WHERE status = 'ACTIVE') AS active_members,
          COUNT(*) FILTER (WHERE status = 'WAITING_LIST') AS waiting_members
        FROM "education_group_members"
        WHERE "companyId" = $1
        GROUP BY "groupId"
      ) m ON m."groupId" = g.id
      WHERE g."companyId" = $1
    `;

    const params = [companyId];
    let paramIndex = 2;

    if (subjectId) {
      query += ` AND g."subjectId" = $${paramIndex++}`;
      params.push(subjectId);
    }
    if (teacherId) {
      query += ` AND g."teacherId" = $${paramIndex++}`;
      params.push(teacherId);
    }
    if (status) {
      query += ` AND g."status" = $${paramIndex++}`;
      params.push(status);
    }
    if (search && typeof search === 'string' && search.trim()) {
      query += ` AND (g."name" ILIKE $${paramIndex} OR g."code" ILIKE $${paramIndex})`;
      params.push(`%${search.trim()}%`);
      paramIndex++;
    }

    query += ` ORDER BY g."createdAt" DESC`;

    const rawGroups = await prisma.$queryRawUnsafe(query, ...params);

    const groups = rawGroups.map(g => {
      let parsedDays = typeof g.scheduleDays === 'string' ? JSON.parse(g.scheduleDays) : (g.scheduleDays || []);
      let parsedSlots = [];
      try {
        parsedSlots = typeof g.scheduleSlots === 'string' ? JSON.parse(g.scheduleSlots) : (g.scheduleSlots || []);
      } catch (_) { parsedSlots = []; }
      if (!parsedSlots.length && Array.isArray(parsedDays) && parsedDays.length) {
        parsedSlots = parsedDays.map(d => ({ day: d, startTime: g.startTime || '17:00', endTime: g.endTime || '18:30' }));
      }
      return {
        ...g,
        totalMembers: Number(g.totalMembers || 0),
        activeMembers: Number(g.activeMembers || 0),
        waitingMembers: Number(g.waitingMembers || 0),
        scheduleDays: parsedDays,
        scheduleSlots: parsedSlots,
        isFull: Number(g.activeMembers || 0) >= (g.capacity || 15)
      };
    });

    return res.json({ success: true, data: groups });
  } catch (err) {
    console.error('[EducationGroups] getAll error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

const getById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const rawGroup = await prisma.$queryRawUnsafe(`
      SELECT 
        g.*,
        s.name AS "subjectName",
        t.name AS "teacherName",
        t.phone AS "teacherPhone"
      FROM "education_groups" g
      LEFT JOIN "education_subjects" s ON s.id = g."subjectId" AND s."companyId" = g."companyId"
      LEFT JOIN "education_teachers" t ON t.id = g."teacherId" AND t."companyId" = g."companyId"
      WHERE g.id = $1 AND g."companyId" = $2
    `, id, companyId);

    if (!rawGroup || rawGroup.length === 0) {
      return res.status(404).json({ success: false, error: 'المجموعة غير موجودة' });
    }

    const group = {
      ...rawGroup[0],
      scheduleDays: typeof rawGroup[0].scheduleDays === 'string' ? JSON.parse(rawGroup[0].scheduleDays) : (rawGroup[0].scheduleDays || [])
    };

    // Fetch members with student details
    const members = await prisma.$queryRawUnsafe(`
      SELECT 
        m.*,
        st."firstName" AS "studentFirstName",
        st."lastName" AS "studentLastName",
        st.code AS "studentCode",
        st.phone AS "studentPhone",
        c."firstName" AS "guardianFirstName",
        c."lastName" AS "guardianLastName",
        c.phone AS "guardianPhone"
      FROM "education_group_members" m
      INNER JOIN "education_students" st ON st.id = m."studentId" AND st."companyId" = m."companyId"
      LEFT JOIN "customers" c ON c.id = st."customerId" AND c."companyId" = m."companyId"
      WHERE m."groupId" = $1 AND m."companyId" = $2
      ORDER BY m."status" ASC, m."joinedAt" ASC
    `, id, companyId);

    // Fetch sessions (both scheduled and completed, ordered chronologically)
    const sessions = await prisma.$queryRawUnsafe(`
      SELECT 
        s.*,
        COUNT(a.id) FILTER (WHERE a.status = 'PRESENT') AS "presentCount",
        COUNT(a.id) FILTER (WHERE a.status = 'ABSENT') AS "absentCount",
        COUNT(a.id) AS "totalCount"
      FROM "education_group_sessions" s
      LEFT JOIN "education_group_attendance" a ON a."sessionId" = s.id AND a."companyId" = s."companyId"
      WHERE s."groupId" = $1 AND s."companyId" = $2
      GROUP BY s.id
      ORDER BY s."sessionDate" ASC
      LIMIT 200
    `, id, companyId);

    return res.json({
      success: true,
      data: {
        ...group,
        members: members.map(m => ({
          ...m,
          studentName: `${m.studentFirstName || ''} ${m.studentLastName || ''}`.trim(),
          guardianName: `${m.guardianFirstName || ''} ${m.guardianLastName || ''}`.trim()
        })),
        sessions: sessions.map(s => ({
          ...s,
          presentCount: Number(s.presentCount || 0),
          absentCount: Number(s.absentCount || 0),
          totalCount: Number(s.totalCount || 0)
        }))
      }
    });
  } catch (err) {
    console.error('[EducationGroups] getById error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

const create = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const {
      name,
      code,
      subjectId,
      teacherId,
      level,
      capacity,
      feeType,
      feeAmount,
      teacherRateType,
      teacherRateValue,
      scheduleDays,
      scheduleSlots,
      startTime,
      endTime,
      room,
      status,
      startDate,
      endDate,
      notes,
      branchId,
      classroomId,
      ageFrom,
      ageTo
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: 'اسم المجموعة مطلوب' });
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    // In Courses/Packages mode, subjectId might be omitted. Auto-resolve to default company subject.
    let resolvedSubjectId = subjectId;
    if (!resolvedSubjectId) {
      let defaultSubject = await prisma.educationSubject.findFirst({
        where: { companyId, name: 'عام' }
      });
      if (!defaultSubject) {
        // ملاحظة: EducationSubject لا يحتوي عمود color — تمريره كان يجعل Prisma يرمي
        // خطأ 500 فيفشل إنشاء أي مجموعة لأي أكاديمية ليس لديها مادة «عام» بعد.
        try {
          defaultSubject = await prisma.educationSubject.create({
            data: {
              companyId,
              name: 'عام',
              description: 'تصنيف عام للكورسات والمجموعات',
              isActive: true
            }
          });
        } catch (subjectError) {
          console.warn('[EducationGroups] default subject create failed, reusing existing:', subjectError.message?.slice(0, 120));
          defaultSubject = await prisma.educationSubject.findFirst({ where: { companyId } });
          if (!defaultSubject) throw subjectError;
        }
      }
      resolvedSubjectId = defaultSubject.id;
    } else {
      const validSubject = await prisma.educationSubject.findFirst({
        where: { id: subjectId, companyId }
      });
      if (!validSubject) {
        return res.status(400).json({ success: false, error: 'المادة المحددة غير صالحة أو غير تابعة لهذه الشركة' });
      }
    }

    if (teacherId) {
      const validTeacher = await prisma.educationTeacher.findFirst({
        where: { id: teacherId, companyId },
        select: { id: true }
      });
      if (!validTeacher) {
        return res.status(400).json({ success: false, error: 'المدرب المحدد غير صالح أو غير تابع لهذه الشركة' });
      }
    }

    const id = generateGroupId();
    let safeSlots = [];
    if (Array.isArray(scheduleSlots)) {
      safeSlots = scheduleSlots;
    } else if (typeof scheduleSlots === 'string' && scheduleSlots.trim()) {
      try { safeSlots = JSON.parse(scheduleSlots); } catch (_) { safeSlots = []; }
    }
    if (!safeSlots.length && Array.isArray(scheduleDays) && scheduleDays.length) {
      safeSlots = scheduleDays.map(day => ({
        day,
        startTime: startTime || '17:00',
        endTime: endTime || '18:30'
      }));
    }
    const derivedDays = safeSlots.length ? [...new Set(safeSlots.map(s => s.dayOfWeek || s.day).filter(Boolean))] : (Array.isArray(scheduleDays) ? scheduleDays : []);
    const daysJson = JSON.stringify(derivedDays);
    const slotsJson = JSON.stringify(safeSlots);
    const primaryStartTime = safeSlots[0]?.startTime || startTime || '17:00';
    const primaryEndTime = safeSlots[0]?.endTime || endTime || '18:30';

    // ── Capacity + schedule conflict guards ──
    const allowConflicts = req.body.allowConflicts === true;
    const requestedSlots = normalizeGroupSlots({
      scheduleSlots: safeSlots,
      startTime: primaryStartTime,
      endTime: primaryEndTime,
      room: room || ''
    });

    let resolvedCapacity = capacity ? parseInt(capacity, 10) : 15;
    const classroom = await getClassroomCapacity(prisma, companyId, branchId, classroomId);
    if (classroom) {
      const requested = capacity ? parseInt(capacity, 10) : 0;
      if (requested && requested > classroom.capacity) {
        return res.status(400).json({
          success: false,
          code: 'CLASSROOM_CAPACITY_EXCEEDED',
          error: `سعة القاعة «${classroom.name}» هي ${classroom.capacity} طالب فقط — لا يمكن ضبط سعة أكبر`
        });
      }
      if (!requested) resolvedCapacity = classroom.capacity;
    }

    const conflicts = await findGroupScheduleConflicts(prisma, companyId, null, {
      teacherId: teacherId || null,
      room: room ? String(room).trim() : '',
      classroomId: classroomId || null,
      branchId: branchId || null,
      slots: requestedSlots
    });
    if (conflicts.length && !allowConflicts) {
      return res.status(409).json({
        success: false,
        code: 'GROUP_SCHEDULE_CONFLICT',
        error: `تعارض في المواعيد: ${describeConflicts(conflicts)}`,
        conflicts
      });
    }

    await prisma.$executeRawUnsafe(`
      INSERT INTO "education_groups" (
        "id", "companyId", "name", "code", "subjectId", "teacherId", "level",
        "capacity", "feeType", "feeAmount", "teacherRateType", "teacherRateValue",
        "scheduleDays", "scheduleSlots", "startTime", "endTime", "room", "status",
        "startDate", "endDate", "notes", "branchId", "classroomId", "ageFrom", "ageTo", "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13::jsonb, $14::jsonb, $15, $16, $17, $18,
        $19, $20, $21, $22, $23, $24, $25, NOW(), NOW()
      )
    `,
      id,
      companyId,
      name.trim(),
      code ? code.trim() : null,
      resolvedSubjectId,
      teacherId || null,
      level || null,
      resolvedCapacity,
      feeType || 'MONTHLY',
      feeAmount ? parseFloat(feeAmount) : 0,
      teacherRateType || 'PERCENTAGE',
      teacherRateValue ? parseFloat(teacherRateValue) : 50,
      daysJson,
      slotsJson,
      primaryStartTime,
      primaryEndTime,
      room || null,
      status || 'OPEN',
      startDate ? new Date(startDate) : null,
      endDate ? new Date(endDate) : null,
      notes || null,
      branchId ? String(branchId).trim() : null,
      classroomId ? String(classroomId).trim() : null,
      ageFrom ? parseInt(ageFrom, 10) : null,
      ageTo ? parseInt(ageTo, 10) : null
    );

    let generationResult = null;
    if (req.body.autoGenerateSessions && startDate && endDate) {
      try {
        generationResult = await generateGroupSessionsInternal({
          prisma,
          companyId,
          groupId: id,
          startDate,
          endDate,
          teacherId,
          scheduleSlots: safeSlots,
          scheduleDays: derivedDays,
          startTime: primaryStartTime,
          endTime: primaryEndTime,
          clearFutureScheduled: true
        });
      } catch (genErr) {
        console.warn('[EducationGroups] Auto session generation warning on create:', genErr.message);
      }
    }

    return res.json({
      success: true,
      data: {
        id,
        branchId: branchId || null,
        classroomId: classroomId || null,
        generatedSessionsCount: generationResult?.count || 0,
        message: 'تم إنشاء المجموعة بنجاح'
      }
    });
  } catch (err) {
    console.error('[EducationGroups] create error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

const update = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const {
      name,
      code,
      subjectId,
      teacherId,
      level,
      capacity,
      feeType,
      feeAmount,
      teacherRateType,
      teacherRateValue,
      scheduleDays,
      scheduleSlots,
      startTime,
      endTime,
      room,
      status,
      startDate,
      endDate,
      notes,
      branchId,
      classroomId,
      ageFrom,
      ageTo
    } = req.body;

    let safeSlots = [];
    if (Array.isArray(scheduleSlots)) {
      safeSlots = scheduleSlots;
    } else if (typeof scheduleSlots === 'string' && scheduleSlots.trim()) {
      try { safeSlots = JSON.parse(scheduleSlots); } catch (_) { safeSlots = []; }
    }
    if (!safeSlots.length && Array.isArray(scheduleDays) && scheduleDays.length) {
      safeSlots = scheduleDays.map(day => ({
        day,
        startTime: startTime || '17:00',
        endTime: endTime || '18:30'
      }));
    }
    const derivedDays = safeSlots.length ? [...new Set(safeSlots.map(s => s.dayOfWeek || s.day).filter(Boolean))] : (Array.isArray(scheduleDays) ? scheduleDays : []);
    const daysJson = JSON.stringify(derivedDays);
    const slotsJson = JSON.stringify(safeSlots);
    const primaryStartTime = safeSlots[0]?.startTime || startTime || null;
    const primaryEndTime = safeSlots[0]?.endTime || endTime || null;

    if (subjectId) {
      const validSubject = await prisma.educationSubject.findFirst({
        where: { id: subjectId, companyId }
      });
      if (!validSubject) {
        return res.status(400).json({ success: false, error: 'المادة المحددة غير صالحة أو غير تابعة لهذه الشركة' });
      }
    }

    if (teacherId) {
      const validTeacher = await prisma.educationTeacher.findFirst({
        where: { id: teacherId, companyId },
        select: { id: true }
      });
      if (!validTeacher) {
        return res.status(400).json({ success: false, error: 'المدرب المحدد غير صالح أو غير تابع لهذه الشركة' });
      }
    }

    // ── Capacity + schedule conflict guards (excluding this group) ──
    const existingRows = await prisma.$queryRawUnsafe(`
      SELECT id, "teacherId", room, "classroomId", capacity, "branchId",
             "scheduleDays"::text AS "scheduleDays", "scheduleSlots"::text AS "scheduleSlots",
             "startTime", "endTime"
      FROM "education_groups" WHERE id = $1 AND "companyId" = $2 LIMIT 1
    `, id, companyId);
    if (!existingRows || existingRows.length === 0) {
      return res.status(404).json({ success: false, error: 'المجموعة غير موجودة' });
    }
    const existingGroup = existingRows[0];
    const effectiveTeacherId = teacherId !== undefined ? teacherId : existingGroup.teacherId;
    const effectiveRoom = room !== undefined ? String(room || '').trim() : String(existingGroup.room || '').trim();
    // Sent empty means cleared; not sent means unchanged.
    const effectiveClassroomId = classroomId !== undefined ? (String(classroomId || '').trim() || null) : existingGroup.classroomId;
    const effectiveBranchId = branchId !== undefined ? (String(branchId || '').trim() || null) : existingGroup.branchId;
    const effectiveSlots = safeSlots.length
      ? normalizeGroupSlots({
        scheduleSlots: safeSlots,
        startTime: primaryStartTime || existingGroup.startTime,
        endTime: primaryEndTime || existingGroup.endTime,
        room: effectiveRoom
      })
      : normalizeGroupSlots(existingGroup);

    const allowConflicts = req.body.allowConflicts === true;
    const classroom = await getClassroomCapacity(
      prisma,
      companyId,
      effectiveBranchId,
      effectiveClassroomId
    );
    const requestedCapacity = capacity !== undefined ? parseInt(capacity, 10) : parseInt(existingGroup.capacity, 10);
    if (classroom && requestedCapacity && requestedCapacity > classroom.capacity) {
      return res.status(400).json({
        success: false,
        code: 'CLASSROOM_CAPACITY_EXCEEDED',
        error: `سعة القاعة «${classroom.name}» هي ${classroom.capacity} طالب فقط — لا يمكن ضبط سعة أكبر`
      });
    }

    const conflicts = await findGroupScheduleConflicts(prisma, companyId, id, {
      teacherId: effectiveTeacherId || null,
      room: effectiveRoom,
      classroomId: effectiveClassroomId || null,
      branchId: effectiveBranchId || null,
      slots: effectiveSlots
    });
    if (conflicts.length && !allowConflicts) {
      return res.status(409).json({
        success: false,
        code: 'GROUP_SCHEDULE_CONFLICT',
        error: `تعارض في المواعيد: ${describeConflicts(conflicts)}`,
        conflicts
      });
    }

    if (!allowConflicts && effectiveSlots.length) {
      const scheduleConflicts = require('../services/educationScheduleConflictService');
      const memberConflicts = await scheduleConflicts.findGroupMembersOverlapConflicts(prisma, {
        companyId,
        groupId: id,
        targetSlots: effectiveSlots,
      });
      if (memberConflicts.length > 0) {
        return res.status(409).json({
          success: false,
          code: 'STUDENT_SCHEDULE_CONFLICT',
          error: `تغيير المواعيد يتعارض مع مواعيد ${memberConflicts.length} طالب في مجموعات أخرى`,
          conflicts: memberConflicts,
        });
      }
    }

    await prisma.$executeRawUnsafe(`
      UPDATE "education_groups" SET
        "name" = COALESCE($1, "name"),
        "code" = $2,
        "subjectId" = COALESCE($3, "subjectId"),
        "teacherId" = $4,
        "level" = $5,
        "capacity" = COALESCE($6, "capacity"),
        "feeType" = COALESCE($7, "feeType"),
        "feeAmount" = COALESCE($8, "feeAmount"),
        "teacherRateType" = COALESCE($9, "teacherRateType"),
        "teacherRateValue" = COALESCE($10, "teacherRateValue"),
        "scheduleDays" = $11::jsonb,
        "scheduleSlots" = $12::jsonb,
        "startTime" = COALESCE($13, "startTime"),
        "endTime" = COALESCE($14, "endTime"),
        "room" = $15,
        "status" = COALESCE($16, "status"),
        "startDate" = $17,
        "endDate" = $18,
        "notes" = $19,
        "branchId" = $20,
        "classroomId" = $21,
        "ageFrom" = COALESCE($22, "ageFrom"),
        "ageTo" = COALESCE($23, "ageTo"),
        "updatedAt" = NOW()
      WHERE "id" = $24 AND "companyId" = $25
    `,
      name ? name.trim() : null,
      code ? code.trim() : null,
      subjectId || null,
      teacherId || null,
      level || null,
      capacity !== undefined ? parseInt(capacity, 10) : null,
      feeType || null,
      feeAmount !== undefined ? parseFloat(feeAmount) : null,
      teacherRateType || null,
      teacherRateValue !== undefined ? parseFloat(teacherRateValue) : null,
      daysJson,
      slotsJson,
      primaryStartTime,
      primaryEndTime,
      room || null,
      status || null,
      startDate ? new Date(startDate) : null,
      endDate ? new Date(endDate) : null,
      notes || null,
      effectiveBranchId || null,
      effectiveClassroomId || null,
      ageFrom ? parseInt(ageFrom, 10) : null,
      ageTo ? parseInt(ageTo, 10) : null,
      id,
      companyId
    );

    let generationResult = null;
    if (req.body.autoGenerateSessions && (startDate || endDate)) {
      try {
        generationResult = await generateGroupSessionsInternal({
          prisma,
          companyId,
          groupId: id,
          startDate,
          endDate,
          teacherId,
          scheduleSlots: safeSlots,
          scheduleDays: derivedDays,
          startTime: primaryStartTime,
          endTime: primaryEndTime,
          clearFutureScheduled: true
        });
      } catch (genErr) {
        console.warn('[EducationGroups] Auto session generation warning on update:', genErr.message);
      }
    }

    return res.json({
      success: true,
      generatedSessionsCount: generationResult?.count,
      message: 'تم تحديث المجموعة بنجاح'
    });
  } catch (err) {
    console.error('[EducationGroups] update error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

const remove = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    await prisma.$executeRawUnsafe(`
      DELETE FROM "education_group_attendance" WHERE "groupId" = $1 AND "companyId" = $2
    `, id, companyId);

    await prisma.$executeRawUnsafe(`
      DELETE FROM "education_group_sessions" WHERE "groupId" = $1 AND "companyId" = $2
    `, id, companyId);

    await prisma.$executeRawUnsafe(`
      DELETE FROM "education_group_members" WHERE "groupId" = $1 AND "companyId" = $2
    `, id, companyId);

    await prisma.$executeRawUnsafe(`
      DELETE FROM "education_groups" WHERE "id" = $1 AND "companyId" = $2
    `, id, companyId);

    return res.json({ success: true, message: 'تم حذف المجموعة بنجاح' });
  } catch (err) {
    console.error('[EducationGroups] remove error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// Member management
const notifyPromotedStudent = async (prisma, { companyId, memberId }) => {
  try {
    const rows = await prisma.$queryRawUnsafe(`
      SELECT m."studentId", s."firstName", s."lastName", c."phone", c."id" AS "customerId",
             g."name" AS "groupName"
      FROM "education_group_members" m
      JOIN "education_students" s ON s.id = m."studentId" AND s."companyId" = m."companyId"
      LEFT JOIN "customers" c ON c.id = s."customerId"
      LEFT JOIN "education_groups" g ON g.id = m."groupId" AND g."companyId" = m."companyId"
      WHERE m."id" = $1 AND m."companyId" = $2
      LIMIT 1
    `, memberId, companyId);
    const row = rows?.[0];
    if (!row?.phone) return;
    const notificationService = require('../services/educationNotificationService');
    await notificationService.notifyWaitingListPromoted({
      companyId,
      customerId: row.customerId || null,
      parentName: 'وليّ الأمر',
      parentPhone: row.phone,
      studentName: `${row.firstName || ''} ${row.lastName || ''}`.trim(),
      groupName: row.groupName || '',
    });
  } catch (error) {
    console.warn('[WaitingListNotify] warning:', error.message);
  }
};

const addMember = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: groupId } = req.params;
    const { studentId, paymentStatus, amountPaid, notes, forceActive } = req.body;

    if (!studentId) {
      return res.status(400).json({ success: false, error: 'معرف الطالب مطلوب' });
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    // Verify student belongs to this tenant
    const validStudent = await prisma.educationStudent.findFirst({
      where: { id: studentId, companyId },
      select: { id: true }
    });
    if (!validStudent) {
      return res.status(404).json({ success: false, error: 'الطالب غير موجود أو غير تابع لهذه الشركة' });
    }

    // Check if group exists and check capacity
    const groupRows = await prisma.$queryRawUnsafe(`
      SELECT g.id, g."name", g."feeType", g."feeAmount", g."branchId", g.capacity,
             g."scheduleDays"::text AS "scheduleDays", g."scheduleSlots"::text AS "scheduleSlots",
             g."startTime", g."endTime",
             COALESCE(COUNT(m.id) FILTER (WHERE m.status = 'ACTIVE'), 0) AS active_count
      FROM "education_groups" g
      LEFT JOIN "education_group_members" m ON m."groupId" = g.id AND m."companyId" = g."companyId"
      WHERE g.id = $1 AND g."companyId" = $2
      GROUP BY g.id, g."name", g."feeType", g."feeAmount", g."branchId", g.capacity,
               g."scheduleDays", g."scheduleSlots", g."startTime", g."endTime"
    `, groupId, companyId);

    if (!groupRows || groupRows.length === 0) {
      return res.status(404).json({ success: false, error: 'المجموعة غير موجودة' });
    }

    const group = groupRows[0];
    const isFull = Number(group.active_count) >= Number(group.capacity);
    const memberStatus = (isFull && !forceActive) ? 'WAITING_LIST' : 'ACTIVE';

    // Check duplicate enrollment (only if currently active or waiting)
    const existing = await prisma.$queryRawUnsafe(`
      SELECT id, status FROM "education_group_members"
      WHERE "groupId" = $1 AND "studentId" = $2 AND "companyId" = $3 AND "status" IN ('ACTIVE', 'WAITING_LIST')
    `, groupId, studentId, companyId);

    if (existing && existing.length > 0) {
      return res.status(400).json({ success: false, error: 'الطالب مسجل بالفعل في هذه المجموعة' });
    }

    // Student-level schedule guard: no two overlapping groups / private sessions.
    const allowConflicts = req.body?.allowConflicts === true;
    if (!allowConflicts) {
      const scheduleConflicts = require('../services/educationScheduleConflictService');
      const targetSlots = scheduleConflicts.normalizeGroupSlots(group);
      if (targetSlots.length > 0) {
        const [groupConflicts, privateConflicts] = await Promise.all([
          scheduleConflicts.findStudentGroupConflicts(prisma, {
            companyId, studentId, targetSlots, excludeGroupId: groupId,
          }),
          scheduleConflicts.findStudentPrivateSlotConflicts(prisma, {
            companyId, studentId, targetSlots,
          }),
        ]);
        const conflicts = [...groupConflicts, ...privateConflicts];
        if (conflicts.length > 0) {
          return res.status(409).json({
            success: false,
            error: 'الطالب لديه موعد آخر متعارض مع مواعيد هذه المجموعة',
            code: 'STUDENT_SCHEDULE_CONFLICT',
            conflicts,
          });
        }
      }
    }

    const memberId = generateMemberId();
    const initialPaid = amountPaid ? parseFloat(amountPaid) : 0;
    const initialPaymentStatus = paymentStatus || 'PAID';
    const isMonthlyGroup = String(group.feeType || '').toUpperCase() === 'MONTHLY';
    const initialRenewalDate = isMonthlyGroup && initialPaymentStatus === 'PAID'
      ? (() => { const d = new Date(); d.setMonth(d.getMonth() + 1); return d; })()
      : null;

    if (initialPaid > 0) {
      const { assertDayOpen } = require('../services/educationDailyClosingService');
      await assertDayOpen(prisma, companyId, new Date());
    }

    const runInTx = typeof prisma.$transaction === 'function'
      ? (fn) => prisma.$transaction(fn)
      : (fn) => fn(prisma);

    // Member row, capacity flag, ledger entry and treasury deposit commit together.
    await runInTx(async (tx) => {
      await tx.$executeRawUnsafe(`
        INSERT INTO "education_group_members" (
          "id", "companyId", "groupId", "studentId", "status", "paymentStatus", "amountPaid", "nextRenewalDate", "notes", "joinedAt", "updatedAt"
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW()
        )
      `,
        memberId,
        companyId,
        groupId,
        studentId,
        memberStatus,
        initialPaymentStatus,
        initialPaid,
        initialRenewalDate,
        notes || null
      );

      if (isFull) {
        await tx.$executeRawUnsafe(`
          UPDATE "education_groups" SET "status" = 'FULL' WHERE "id" = $1 AND "companyId" = $2 AND "status" = 'OPEN'
        `, groupId, companyId);
      }

      const paidNum = initialPaid;
      if (paidNum > 0 && (initialPaymentStatus === 'PAID' || initialPaymentStatus === 'PARTIAL')) {
        const studentInfo = await tx.educationStudent.findUnique({
          where: { id: studentId },
          select: { firstName: true, lastName: true }
        });
        const groupInfo = group.name || 'مجموعة دراسية';
        const studentName = studentInfo ? `${studentInfo.firstName} ${studentInfo.lastName}`.trim() : 'طالب';

        const educationFinancialService = require('../services/educationFinancialIntegrationService');
        await educationFinancialService.recordEducationRevenueInTx(tx, {
          companyId,
          sourceType: 'EDUCATION_GROUP_FEE',
          sourceId: memberId,
          studentName,
          title: `تحصيل رسوم مجموعة (${groupInfo})`,
          amount: paidNum,
          createdById: req.user?.id
        });

        // 🧾 Unified payment ledger entry
        const now = new Date();
        const prefix = `EDU-PAY-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-`;
        const lastPayment = await tx.educationPayment.findFirst({
          where: { companyId, paymentNumber: { startsWith: prefix } },
          orderBy: { paymentNumber: 'desc' },
          select: { paymentNumber: true }
        });
        let seq = 1;
        if (lastPayment?.paymentNumber) {
          const parsed = parseInt(String(lastPayment.paymentNumber).split('-').pop(), 10);
          if (!Number.isNaN(parsed)) seq = parsed + 1;
        }
        const paymentNumber = `${prefix}${String(seq).padStart(4, '0')}`;
        await tx.educationPayment.create({
          data: {
            companyId,
            paymentNumber,
            receiptNumber: paymentNumber.replace('EDU-PAY-', 'RCP-'),
            studentId,
            groupId,
            groupMemberId: memberId,
            branchId: group.branchId || null,
            studentName: studentInfo ? `${studentInfo.firstName} ${studentInfo.lastName}`.trim() : null,
            amount: paidNum,
            method: 'CASH',
            status: 'COMPLETED',
            source: 'GROUP',
            notes: `تسجيل عضو جديد في مجموعة ${groupInfo}`,
            paidAt: now,
            cashierId: req.user?.id || null,
            cashierName: req.user?.name || [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ') || null
          }
        });
      }
    });

    return res.json({
      success: true,
      data: {
        memberId,
        status: memberStatus,
        message: memberStatus === 'WAITING_LIST'
          ? 'تم إضافة الطالب في قائمة الانتظار لاكتمال العدد'
          : 'تم تسجيل الطالب في المجموعة بنجاح'
      }
    });
  } catch (err) {
    console.error('[EducationGroups] addMember error:', err);
    if (err.statusCode) return res.status(err.statusCode).json({ success: false, error: err.message });
    return res.status(500).json({ success: false, error: err.message });
  }
};

const removeMember = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: groupId, studentId } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    await prisma.$executeRawUnsafe(`
      DELETE FROM "education_group_members"
      WHERE "groupId" = $1 AND "studentId" = $2 AND "companyId" = $3
    `, groupId, studentId, companyId);

    // Auto-promote oldest waiting student if available
    const waitingStudent = await prisma.$queryRawUnsafe(`
      SELECT id FROM "education_group_members"
      WHERE "groupId" = $1 AND "companyId" = $2 AND "status" = 'WAITING_LIST'
      ORDER BY "joinedAt" ASC
      LIMIT 1
    `, groupId, companyId);

    if (waitingStudent && waitingStudent.length > 0) {
      await prisma.$executeRawUnsafe(`
        UPDATE "education_group_members" SET
          "status" = 'ACTIVE',
          "updatedAt" = NOW()
        WHERE "id" = $1 AND "companyId" = $2
      `, waitingStudent[0].id, companyId);
      await notifyPromotedStudent(prisma, { companyId, memberId: waitingStudent[0].id });
    } else {
      await prisma.$executeRawUnsafe(`
        UPDATE "education_groups" SET "status" = 'OPEN' WHERE "id" = $1 AND "companyId" = $2 AND "status" = 'FULL'
      `, groupId, companyId);
    }

    return res.json({ success: true, message: 'تم إزالة الطالب من المجموعة' });
  } catch (err) {
    console.error('[EducationGroups] removeMember error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

const transferMember = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: fromGroupId } = req.params;
    const { studentId, targetGroupId } = req.body;

    if (!studentId || !targetGroupId) {
      return res.status(400).json({ success: false, error: 'معرف الطالب والمجموعة المستهدفة مطلوبان' });
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    // Fetch previous payment details (and verify membership in source group for this tenant)
    const oldMember = await prisma.$queryRawUnsafe(`
      SELECT "paymentStatus", "amountPaid" FROM "education_group_members"
      WHERE "groupId" = $1 AND "studentId" = $2 AND "companyId" = $3 AND "status" IN ('ACTIVE', 'WAITING_LIST')
      ORDER BY "joinedAt" DESC LIMIT 1
    `, fromGroupId, studentId, companyId);
    if (!oldMember || oldMember.length === 0) {
      return res.status(404).json({ success: false, error: 'الطالب غير مسجل في المجموعة الأصلية' });
    }
    const prevPaymentStatus = oldMember[0].paymentStatus || 'PAID';
    const prevAmountPaid = oldMember[0].amountPaid || 0;

    // Update old membership to TRANSFERRED
    await prisma.$executeRawUnsafe(`
      UPDATE "education_group_members" SET
        "status" = 'TRANSFERRED',
        "updatedAt" = NOW()
      WHERE "groupId" = $1 AND "studentId" = $2 AND "companyId" = $3
    `, fromGroupId, studentId, companyId);

    // Auto-promote oldest waiting student from original group if available
    const waitingStudent = await prisma.$queryRawUnsafe(`
      SELECT id FROM "education_group_members"
      WHERE "groupId" = $1 AND "companyId" = $2 AND "status" = 'WAITING_LIST'
      ORDER BY "joinedAt" ASC
      LIMIT 1
    `, fromGroupId, companyId);

    if (waitingStudent && waitingStudent.length > 0) {
      await prisma.$executeRawUnsafe(`
        UPDATE "education_group_members" SET
          "status" = 'ACTIVE',
          "updatedAt" = NOW()
        WHERE "id" = $1 AND "companyId" = $2
      `, waitingStudent[0].id, companyId);
      await notifyPromotedStudent(prisma, { companyId, memberId: waitingStudent[0].id });
    }

    // Check target group exists in same tenant and check capacity
    const targetGroupRows = await prisma.$queryRawUnsafe(`
      SELECT g.id, g."name", g.capacity, g."scheduleDays"::text AS "scheduleDays",
             g."scheduleSlots"::text AS "scheduleSlots", g."startTime", g."endTime",
             COALESCE(COUNT(m.id) FILTER (WHERE m.status = 'ACTIVE'), 0) AS active_count
      FROM "education_groups" g
      LEFT JOIN "education_group_members" m ON m."groupId" = g.id AND m."companyId" = g."companyId"
      WHERE g.id = $1 AND g."companyId" = $2
      GROUP BY g.id, g."name", g.capacity, g."scheduleDays", g."scheduleSlots", g."startTime", g."endTime"
    `, targetGroupId, companyId);

    if (!targetGroupRows || targetGroupRows.length === 0) {
      return res.status(404).json({ success: false, error: 'المجموعة المستهدفة غير موجودة' });
    }

    const isTargetFull = Number(targetGroupRows[0].active_count) >= Number(targetGroupRows[0].capacity);
    const targetStatus = isTargetFull ? 'WAITING_LIST' : 'ACTIVE';

    // Student-level schedule guard for the target group (source group is excluded).
    const allowConflicts = req.body?.allowConflicts === true;
    if (!allowConflicts) {
      const scheduleConflicts = require('../services/educationScheduleConflictService');
      const targetSlots = scheduleConflicts.normalizeGroupSlots(targetGroupRows[0]);
      if (targetSlots.length > 0) {
        const [groupConflicts, privateConflicts] = await Promise.all([
          scheduleConflicts.findStudentGroupConflicts(prisma, {
            companyId, studentId, targetSlots, excludeGroupId: fromGroupId,
          }),
          scheduleConflicts.findStudentPrivateSlotConflicts(prisma, {
            companyId, studentId, targetSlots,
          }),
        ]);
        const conflicts = [...groupConflicts, ...privateConflicts];
        if (conflicts.length > 0) {
          return res.status(409).json({
            success: false,
            error: 'الطالب لديه موعد آخر متعارض مع مواعيد المجموعة المستهدفة',
            code: 'STUDENT_SCHEDULE_CONFLICT',
            conflicts,
          });
        }
      }
    }

    // Add into target group with carried over payment
    const newMemberId = generateMemberId();
    await prisma.$executeRawUnsafe(`
      INSERT INTO "education_group_members" (
        "id", "companyId", "groupId", "studentId", "status", "paymentStatus", "amountPaid", "notes", "joinedAt", "updatedAt"
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW()
      )
    `,
      newMemberId,
      companyId,
      targetGroupId,
      studentId,
      targetStatus,
      prevPaymentStatus,
      prevAmountPaid,
      `تم النقل من المجموعة: ${fromGroupId}`
    );

    return res.json({
      success: true,
      message: targetStatus === 'WAITING_LIST'
        ? 'تم نقل الطالب إلى قائمة الانتظار بالمجموعة الجديدة لاكتمال عددها'
        : 'تم نقل الطالب إلى المجموعة الجديدة بنجاح'
    });
  } catch (err) {
    console.error('[EducationGroups] transferMember error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// Sessions & Attendance
const recordSession = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: groupId } = req.params;
    const {
      sessionDate,
      teacherId,
      topic,
      homework,
      notes,
      attendanceList, // [{ studentId, status: 'PRESENT' | 'ABSENT' | 'EXCUSED', notes }]
      notifyAbsentWhatsApp
    } = req.body;

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    // Verify group belongs to this tenant before recording session
    const groupCheck = await prisma.$queryRawUnsafe(`
      SELECT id FROM "education_groups" WHERE id = $1 AND "companyId" = $2 LIMIT 1
    `, groupId, companyId);
    if (!groupCheck || groupCheck.length === 0) {
      return res.status(404).json({ success: false, error: 'المجموعة غير موجودة' });
    }

    let sessionId = req.body.sessionId;
    const date = sessionDate ? new Date(sessionDate) : new Date();
    let preservedAttendance = new Map();

    if (sessionId) {
      const existingSession = await prisma.$queryRawUnsafe(`
        SELECT id FROM "education_group_sessions" WHERE id = $1 AND "groupId" = $2 AND "companyId" = $3
      `, sessionId, groupId, companyId);
      if (existingSession && existingSession.length > 0) {
        await prisma.$executeRawUnsafe(`
          UPDATE "education_group_sessions"
          SET "status" = 'COMPLETED',
              "teacherId" = COALESCE($1, "teacherId"),
              "topic" = COALESCE($2, "topic"),
              "homework" = COALESCE($3, "homework"),
              "notes" = COALESCE($4, "notes"),
              "sessionDate" = $5
          WHERE id = $6 AND "companyId" = $7
        `, teacherId || null, topic || null, homework || null, notes || null, date, sessionId, companyId);
      } else {
        sessionId = null;
      }
    }

    if (!sessionId) {
      sessionId = generateSessionId();
      await prisma.$executeRawUnsafe(`
        INSERT INTO "education_group_sessions" (
          "id", "companyId", "groupId", "teacherId", "sessionDate", "topic", "homework", "status", "notes", "createdAt"
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, 'COMPLETED', $8, NOW()
        )
      `,
        sessionId,
        companyId,
        groupId,
        teacherId || null,
        date,
        topic || null,
        homework || null,
        notes || null
      );
    } else {
      // Keep check-in/out data captured during the day when attendance is re-recorded.
      const previousAttendance = await prisma.educationGroupAttendance.findMany({
        where: { sessionId, companyId },
        select: { studentId: true, checkInAt: true, checkOutAt: true, pickedUpBy: true },
      });
      preservedAttendance = new Map((previousAttendance || []).map((row) => [String(row.studentId), row]));
      // Clear previous attendance for this session if re-recording/updating
      await prisma.$executeRawUnsafe(`
        DELETE FROM "education_group_attendance" WHERE "sessionId" = $1 AND "companyId" = $2
      `, sessionId, companyId);
    }

    // Insert attendance records (tenant-verified students only)
    if (Array.isArray(attendanceList) && attendanceList.length > 0) {
      // منع تكرار نفس الطالب في نفس المحاضرة (سجلين بحالتين مختلفتين)
      const dedupedAttendance = new Map();
      for (const item of attendanceList) {
        if (item && item.studentId) dedupedAttendance.set(String(item.studentId), item);
      }
      const requestedStudentIds = Array.from(
        new Set(attendanceList.map(it => it && it.studentId).filter(Boolean))
      );
      const tenantStudents = requestedStudentIds.length > 0
        ? await prisma.educationStudent.findMany({
            where: { id: { in: requestedStudentIds }, companyId },
            include: { customer: true }
          })
        : [];
      const studentMap = new Map(tenantStudents.map(st => [st.id, st]));

      for (const item of dedupedAttendance.values()) {
        if (!item || !item.studentId || !studentMap.has(item.studentId)) {
          continue;
        }
        const attId = generateAttId();
        let notifiedAt = null;

        // Notify absent parent if requested
        if (notifyAbsentWhatsApp && item.status === 'ABSENT') {
          try {
            const st = studentMap.get(item.studentId);
            const phone = st?.customer?.phone || st?.phone;
            if (phone) {
              const studentName = `${st.firstName || ''} ${st.lastName || ''}`.trim();
              const parentName = st.customer?.firstName || 'ولي الأمر';
              const educationNotificationService = require('../services/educationNotificationService');
              const notifResult = await educationNotificationService.notifyAbsenceAlert({
                companyId,
                studentName,
                parentName,
                phone,
              }).catch(waErr => {
                console.error('[EducationGroups] Send absence alert error:', waErr.message);
                return null;
              });
              if (notifResult && notifResult.success !== false) notifiedAt = new Date();
            }
          } catch (notifErr) {
            console.error('[EducationGroups] Absence notification failed:', notifErr.message);
          }
        }

        const preserved = preservedAttendance.get(String(item.studentId));
        await prisma.$executeRawUnsafe(`
          INSERT INTO "education_group_attendance" (
            "id", "companyId", "sessionId", "groupId", "studentId", "status", "notes", "notifiedParentAt",
            "checkInAt", "checkOutAt", "pickedUpBy", "createdAt"
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW()
          )
        `,
          attId,
          companyId,
          sessionId,
          groupId,
          item.studentId,
          item.status || 'PRESENT',
          item.notes || null,
          notifiedAt,
          preserved?.checkInAt || null,
          preserved?.checkOutAt || null,
          preserved?.pickedUpBy || null
        );
      }
    }

    return res.json({
      success: true,
      data: {
        sessionId,
        message: 'تم تسجيل المحاضرة وتوثيق الحضور والغياب بنجاح'
      }
    });
  } catch (err) {
    console.error('[EducationGroups] recordSession error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

/**
 * Stored attendance rows for one group session (includes check-in/out + pickup person).
 * GET /education/groups/sessions/:sessionId/attendance
 */
const getSessionAttendance = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { sessionId } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const session = await prisma.educationGroupSession.findFirst({
      where: { id: sessionId, companyId },
      select: { id: true },
    });
    if (!session) return res.status(404).json({ success: false, error: 'الحصة غير موجودة' });

    const rows = await prisma.educationGroupAttendance.findMany({
      where: { companyId, sessionId },
      orderBy: { createdAt: 'asc' },
    });
    return res.json({
      success: true,
      data: (rows || []).map((row) => ({
        studentId: row.studentId,
        status: row.status,
        checkInAt: row.checkInAt,
        checkOutAt: row.checkOutAt,
        pickedUpBy: row.pickedUpBy,
      })),
    });
  } catch (err) {
    console.error('[EducationGroups] getSessionAttendance error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

/**
 * Child arrival at the center. Creates/updates today's attendance row in place.
 * POST /education/groups/sessions/:sessionId/attendance/check-in  { studentId }
 */
const checkInGroupAttendance = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { sessionId } = req.params;
    const studentId = String(req.body?.studentId || '').trim();
    if (!studentId) return res.status(400).json({ success: false, error: 'الطالب مطلوب' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const session = await prisma.educationGroupSession.findFirst({
      where: { id: sessionId, companyId },
      select: { id: true, groupId: true },
    });
    if (!session) return res.status(404).json({ success: false, error: 'الحصة غير موجودة' });

    const member = await prisma.educationGroupMember.findFirst({
      where: { companyId, groupId: session.groupId, studentId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!member) return res.status(400).json({ success: false, error: 'الطالب غير مسجل في هذه المجموعة' });

    const existing = await prisma.educationGroupAttendance.findFirst({
      where: { companyId, sessionId, studentId },
      orderBy: { createdAt: 'desc' },
    });
    if (existing?.checkInAt) {
      return res.json({ success: true, data: existing, message: 'الطالب مسجل الدخول بالفعل' });
    }

    const now = new Date();
    const row = existing
      ? await prisma.educationGroupAttendance.update({
          where: { id: existing.id },
          data: { checkInAt: now },
        })
      : await prisma.educationGroupAttendance.create({
          data: {
            id: generateAttId(),
            companyId,
            sessionId,
            groupId: session.groupId,
            studentId,
            status: 'PRESENT',
            checkInAt: now,
          },
        });
    return res.json({ success: true, data: row, message: 'تم تسجيل دخول الطالب' });
  } catch (err) {
    console.error('[EducationGroups] checkInGroupAttendance error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

/**
 * Child pickup. Requires a prior check-in and the name of the person picking up.
 * POST /education/groups/sessions/:sessionId/attendance/check-out  { studentId, pickedUpBy }
 */
const checkOutGroupAttendance = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { sessionId } = req.params;
    const studentId = String(req.body?.studentId || '').trim();
    const pickedUpBy = String(req.body?.pickedUpBy || '').trim();
    if (!studentId) return res.status(400).json({ success: false, error: 'الطالب مطلوب' });
    if (pickedUpBy.length < 2) return res.status(400).json({ success: false, error: 'اسم مستلم الطفل مطلوب' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const session = await prisma.educationGroupSession.findFirst({
      where: { id: sessionId, companyId },
      select: { id: true },
    });
    if (!session) return res.status(404).json({ success: false, error: 'الحصة غير موجودة' });

    const existing = await prisma.educationGroupAttendance.findFirst({
      where: { companyId, sessionId, studentId },
      orderBy: { createdAt: 'desc' },
    });
    if (!existing || !existing.checkInAt) {
      return res.status(400).json({ success: false, error: 'لم يتم تسجيل دخول الطالب بعد' });
    }
    if (existing.checkOutAt) {
      return res.json({ success: true, data: existing, message: 'تم تسجيل خروج الطالب بالفعل' });
    }

    const row = await prisma.educationGroupAttendance.update({
      where: { id: existing.id },
      data: { checkOutAt: new Date(), pickedUpBy },
    });
    return res.json({ success: true, data: row, message: 'تم تسجيل خروج الطالب' });
  } catch (err) {
    console.error('[EducationGroups] checkOutGroupAttendance error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

const AVAILABILITY_START_MIN = 8 * 60;
const AVAILABILITY_END_MIN = 23 * 60;

const minutesToHHMM = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * المواعيد المتاحة/المشغولة لمدرس أو قاعة على مدى أيام قادمة.
 * بيرجّع الفترات المشغولة (ومين شاغلها) والفترات المتاحة القابلة لحجز مجموعة جديدة.
 */
const getAvailability = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const teacherId = req.query.teacherId ? String(req.query.teacherId).trim() : null;
    const classroomId = req.query.classroomId ? String(req.query.classroomId).trim() : null;
    const roomQuery = req.query.room ? String(req.query.room).trim() : '';
    const branchId = req.query.branchId ? String(req.query.branchId).trim() : null;
    const excludeGroupId = req.query.groupId ? String(req.query.groupId).trim() : '';
    const daysCount = Math.min(14, Math.max(1, parseInt(req.query.days, 10) || 7));

    if (!teacherId && !classroomId && !roomQuery) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_FILTER',
        error: 'اختر المدرس أو القاعة أولاً لعرض المواعيد المتاحة'
      });
    }

    let targetRoom = roomQuery;
    if (!targetRoom && classroomId) {
      const branchRows = await prisma.$queryRawUnsafe(
        `SELECT classrooms::text AS classrooms FROM branches WHERE "companyId" = $1 ${branchId ? 'AND id = $2' : ''} LIMIT 5`,
        ...(branchId ? [companyId, branchId] : [companyId])
      ).catch(() => []);
      for (const branch of branchRows || []) {
        const found = parseJsonArray(branch.classrooms).find((c) => String(c.id) === classroomId);
        if (found) {
          targetRoom = String(found.name || '').trim();
          break;
        }
      }
    }

    const fromParam = req.query.from ? new Date(req.query.from) : new Date();
    const from = Number.isNaN(fromParam.getTime()) ? new Date() : fromParam;
    from.setHours(0, 0, 0, 0);

    const groupRows = await prisma.$queryRawUnsafe(`
      SELECT g.id, g.name, g."teacherId", g.room, g."classroomId", g."branchId",
             g."scheduleDays"::text AS "scheduleDays", g."scheduleSlots"::text AS "scheduleSlots",
             g."startTime", g."endTime", t.name AS "teacherName"
      FROM "education_groups" g
      LEFT JOIN "education_teachers" t ON t.id = g."teacherId" AND t."companyId" = g."companyId"
      WHERE g."companyId" = $1 AND COALESCE(g.status, 'OPEN') <> 'CANCELLED'
        ${excludeGroupId ? 'AND g.id <> $2' : ''}
    `, ...(excludeGroupId ? [companyId, excludeGroupId] : [companyId]));

    const recurringByDay = new Map();
    for (const row of groupRows || []) {
      const teacherClash = Boolean(teacherId) && row.teacherId && String(row.teacherId) === teacherId;
      const sameBranch = !branchId || !row.branchId || String(row.branchId) === branchId;
      const roomClash = Boolean(targetRoom) && sameBranch && (
        (classroomId && row.classroomId && String(row.classroomId) === classroomId) ||
        (row.room && String(row.room).trim().toLowerCase() === targetRoom.toLowerCase())
      );
      if (!teacherClash && !roomClash) continue;
      for (const slot of normalizeGroupSlots(row)) {
        if (!recurringByDay.has(slot.dayIdx)) recurringByDay.set(slot.dayIdx, []);
        recurringByDay.get(slot.dayIdx).push({
          startMin: slot.start,
          endMin: slot.end,
          type: teacherClash ? 'TEACHER' : 'ROOM',
          groupId: row.id,
          groupName: row.name,
          teacherName: row.teacherName || null,
          room: row.room || null
        });
      }
    }

    const privateByDate = new Map();
    if (teacherId) {
      const to = new Date(from);
      to.setDate(to.getDate() + daysCount);
      const privateRows = await prisma.$queryRawUnsafe(`
        SELECT s.id, s."scheduledAt", s."plannedDuration",
               st."firstName" AS "studentFirstName", st."lastName" AS "studentLastName"
        FROM "education_sessions" s
        LEFT JOIN "education_students" st ON st.id = s."studentId"
        WHERE s."companyId" = $1 AND s."teacherId" = $2
          AND s.status <> 'CANCELLED'
          AND s."scheduledAt" >= $3 AND s."scheduledAt" < $4
      `, companyId, teacherId, from, to).catch(() => []);
      for (const row of privateRows || []) {
        const when = new Date(row.scheduledAt);
        const key = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
        const startMin = when.getHours() * 60 + when.getMinutes();
        if (!privateByDate.has(key)) privateByDate.set(key, []);
        privateByDate.get(key).push({
          startMin,
          endMin: startMin + (Number(row.plannedDuration) || 60),
          type: 'PRIVATE',
          groupId: null,
          groupName: null,
          studentName: `${row.studentFirstName || ''} ${row.studentLastName || ''}`.trim() || null,
          teacherName: null,
          room: null
        });
      }
    }

    const days = [];
    for (let i = 0; i < daysCount; i += 1) {
      const date = new Date(from);
      date.setDate(date.getDate() + i);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const dayIdx = date.getDay();

      const busy = [
        ...(recurringByDay.get(dayIdx) || []),
        ...(privateByDate.get(key) || [])
      ]
        .map((item) => ({
          ...item,
          startMin: Math.max(AVAILABILITY_START_MIN, Number(item.startMin)),
          endMin: Math.min(AVAILABILITY_END_MIN, Number(item.endMin))
        }))
        .filter((item) => item.endMin > item.startMin)
        .sort((a, b) => a.startMin - b.startMin);

      const free = [];
      let cursor = AVAILABILITY_START_MIN;
      for (const item of busy) {
        if (item.startMin > cursor) free.push({ startMin: cursor, endMin: item.startMin });
        cursor = Math.max(cursor, item.endMin);
      }
      if (cursor < AVAILABILITY_END_MIN) free.push({ startMin: cursor, endMin: AVAILABILITY_END_MIN });

      const describe = (item) => ({
        ...item,
        start: minutesToHHMM(item.startMin),
        end: minutesToHHMM(item.endMin),
        label: item.type === 'PRIVATE'
          ? `حصة خاصة${item.studentName ? ` — ${item.studentName}` : ''}`
          : `${item.groupName || 'مجموعة'}${item.teacherName ? ` — ${item.teacherName}` : ''}`
      });

      days.push({
        dateISO: key,
        dayIdx,
        dayLabel: DAY_LABELS_AR[dayIdx] || '',
        dayKey: DAY_KEYS_EN[dayIdx] || '',
        busy: busy.map(describe),
        free: free.filter((slot) => slot.endMin - slot.startMin >= 30).map(describe)
      });
    }

    return res.json({
      success: true,
      data: {
        window: { start: minutesToHHMM(AVAILABILITY_START_MIN), end: minutesToHHMM(AVAILABILITY_END_MIN) },
        teacherId,
        classroomId: classroomId || null,
        room: targetRoom || null,
        days
      }
    });
  } catch (err) {
    console.error('[EducationGroups] getAvailability error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

/**
 * Room availability for one day: busy blocks from the weekly schedule + that
 * day's actual sessions, and the free gaps inside the working window.
 */
const getRoomsAvailability = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const day = req.query.date ? new Date(`${req.query.date}T00:00:00`) : new Date();
    const targetDay = Number.isNaN(day.getTime()) ? new Date() : day;
    targetDay.setHours(0, 0, 0, 0);
    const dayIdx = targetDay.getDay();

    const windowFrom = minutesOfDay(req.query.from || '08:00');
    const windowTo = Math.max(windowFrom + 60, minutesOfDay(req.query.to || '22:00'));
    const branchFilter = req.query.branchId ? String(req.query.branchId) : null;

    const branchRows = await prisma.$queryRawUnsafe(`
      SELECT id, name, city, address, classrooms::text AS classrooms
      FROM branches
      WHERE "companyId" = $1 ${branchFilter ? 'AND id = $2' : ''}
      ORDER BY name
    `, ...(branchFilter ? [companyId, branchFilter] : [companyId]));

    const groupRows = await prisma.$queryRawUnsafe(`
      SELECT g.id, g.name, g.room, g."classroomId", g.capacity, g."branchId",
             g."scheduleDays"::text AS "scheduleDays", g."scheduleSlots"::text AS "scheduleSlots",
             g."startTime", g."endTime", g.status,
             t.name AS "teacherName"
      FROM "education_groups" g
      LEFT JOIN "education_teachers" t ON t.id = g."teacherId" AND t."companyId" = g."companyId"
      WHERE g."companyId" = $1 AND COALESCE(g.status, 'OPEN') <> 'CANCELLED'
    `, companyId);

    const dayEnd = new Date(targetDay);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const sessionRows = await prisma.$queryRawUnsafe(`
      SELECT id, "groupId", "sessionDate", status
      FROM "education_group_sessions"
      WHERE "companyId" = $1 AND "sessionDate" >= $2 AND "sessionDate" < $3
    `, companyId, targetDay, dayEnd).catch(() => []);

    const sessionsByGroup = new Map();
    for (const row of sessionRows || []) {
      const key = String(row.groupId);
      if (!sessionsByGroup.has(key)) sessionsByGroup.set(key, []);
      sessionsByGroup.get(key).push(row);
    }

    const hhmm = (minutes) =>
      `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

    const groupIntervals = (group) => {
      const slots = normalizeGroupSlots(group).filter((slot) => slot.dayIdx === dayIdx);
      const intervals = slots.map((slot) => ({
        start: slot.start,
        end: Math.max(slot.end, slot.start + 15),
        groupId: group.id,
        groupName: group.name,
        teacherName: group.teacherName || null,
        source: 'SCHEDULE',
      }));

      for (const session of sessionsByGroup.get(String(group.id)) || []) {
        if (String(session.status || '').toUpperCase() === 'CANCELLED') continue;
        const startAt = new Date(session.sessionDate);
        const start = startAt.getHours() * 60 + startAt.getMinutes();
        const alreadyCovered = intervals.some((slot) => Math.abs(slot.start - start) <= 15);
        if (alreadyCovered) continue;
        const nearest = slots.find((slot) => slot.start >= start) || slots[0];
        const duration = nearest ? Math.max(nearest.end - nearest.start, 30) : 90;
        intervals.push({
          start,
          end: start + duration,
          groupId: group.id,
          groupName: group.name,
          teacherName: group.teacherName || null,
          source: 'SESSION',
        });
      }
      return intervals;
    };

    const mergeIntervals = (intervals) => {
      const sorted = [...intervals].sort((a, b) => a.start - b.start);
      const merged = [];
      for (const item of sorted) {
        const last = merged[merged.length - 1];
        if (last && item.start <= last.end) {
          last.end = Math.max(last.end, item.end);
          last.groups.push(item.groupName);
          last.items.push(item);
        } else {
          merged.push({ ...item, end: item.end, groups: [item.groupName], items: [item] });
        }
      }
      return merged;
    };

    const branches = (branchRows || []).map((branch) => {
      const classrooms = parseJsonArray(branch.classrooms);
      const rooms = classrooms.map((room) => {
        const roomName = String(room.name || '').trim();
        const roomKey = String(room.id || roomName);
        const assigned = (groupRows || []).filter((group) => {
          if (group.branchId && String(group.branchId) !== String(branch.id)) return false;
          if (group.classroomId && String(group.classroomId) === roomKey) return true;
          return !group.classroomId && group.room
            && String(group.room).trim().toLowerCase() === roomName.toLowerCase();
        });

        const intervals = assigned.flatMap(groupIntervals);
        const busy = mergeIntervals(intervals)
          .map((block) => ({
            startTime: hhmm(block.start),
            endTime: hhmm(block.end),
            start: block.start,
            end: block.end,
            groups: [...new Set(block.groups.filter(Boolean))],
            teacherName: block.teacherName,
          }))
          .filter((block) => block.end > windowFrom && block.start < windowTo);

        const free = [];
        let cursor = windowFrom;
        for (const block of busy.sort((a, b) => a.start - b.start)) {
          const from = Math.max(block.start, windowFrom);
          if (from > cursor) {
            free.push({ startTime: hhmm(cursor), endTime: hhmm(Math.min(from, windowTo)), start: cursor, end: Math.min(from, windowTo) });
          }
          cursor = Math.max(cursor, Math.min(block.end, windowTo));
        }
        if (cursor < windowTo) {
          free.push({ startTime: hhmm(cursor), endTime: hhmm(windowTo), start: cursor, end: windowTo });
        }

        const busyMinutes = busy.reduce(
          (sum, block) => sum + Math.max(0, Math.min(block.end, windowTo) - Math.max(block.start, windowFrom)),
          0
        );
        const totalMinutes = windowTo - windowFrom;

        return {
          id: roomKey,
          name: roomName,
          type: room.type || null,
          capacity: Number(room.capacity) || 0,
          isActive: room.isActive !== false,
          groupsCount: assigned.length,
          busy,
          free: free.map((slot) => ({ ...slot, minutes: slot.end - slot.start })).filter((slot) => slot.minutes >= 15),
          busyMinutes,
          freeMinutes: Math.max(0, totalMinutes - busyMinutes),
          utilization: totalMinutes > 0 ? Math.round((busyMinutes / totalMinutes) * 1000) / 10 : null,
          firstFree: free.length ? hhmm(free[0].start) : null,
        };
      });

      return {
        id: branch.id,
        name: branch.name,
        city: branch.city || null,
        address: branch.address || null,
        rooms,
      };
    });

    const allRooms = branches.flatMap((branch) => branch.rooms);
    res.json({
      success: true,
      data: {
        date: targetDay.toISOString().slice(0, 10),
        dayLabel: DAY_LABELS_AR[dayIdx] || '',
        window: { from: hhmm(windowFrom), to: hhmm(windowTo) },
        summary: {
          rooms: allRooms.length,
          fullyFree: allRooms.filter((room) => room.busyMinutes === 0).length,
          fullyBooked: allRooms.filter((room) => room.free.length === 0).length,
          freeMinutesTotal: allRooms.reduce((sum, room) => sum + room.freeMinutes, 0),
        },
        branches,
      },
    });
  } catch (error) {
    console.error('Error loading rooms availability:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحميل مواعيد القاعات' });
  }
};

const getLiveRooms = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const requestedAt = req.query.at ? new Date(req.query.at) : new Date();
    const at = Number.isNaN(requestedAt.getTime()) ? new Date() : requestedAt;
    const branchFilter = req.query.branchId ? String(req.query.branchId) : null;

    const branchRows = await prisma.$queryRawUnsafe(`
      SELECT id, name, city, address, classrooms::text AS classrooms
      FROM branches
      WHERE "companyId" = $1 ${branchFilter ? 'AND id = $2' : ''}
      ORDER BY name
    `, ...(branchFilter ? [companyId, branchFilter] : [companyId]));

    const groupRows = await prisma.$queryRawUnsafe(`
      SELECT g.id, g.name, g."teacherId", g.room, g."classroomId", g.capacity, g."branchId",
             g."scheduleDays"::text AS "scheduleDays", g."scheduleSlots"::text AS "scheduleSlots",
             g."startTime", g."endTime", g.status,
             t.name AS "teacherName", s.name AS "subjectName",
             (SELECT COUNT(*) FROM "education_group_members" m
               WHERE m."groupId" = g.id AND m."companyId" = g."companyId" AND m.status = 'ACTIVE') AS members
      FROM "education_groups" g
      LEFT JOIN "education_teachers" t ON t.id = g."teacherId" AND t."companyId" = g."companyId"
      LEFT JOIN "education_subjects" s ON s.id = g."subjectId" AND s."companyId" = g."companyId"
      WHERE g."companyId" = $1 AND COALESCE(g.status, 'OPEN') <> 'CANCELLED'
    `, companyId);

    const dayStart = new Date(at);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);

    const sessionRows = await prisma.$queryRawUnsafe(`
      SELECT id, "groupId", "sessionDate", status, topic, notes
      FROM "education_group_sessions"
      WHERE "companyId" = $1 AND "sessionDate" >= $2 AND "sessionDate" < $3
    `, companyId, dayStart, dayEnd).catch(() => []);

    const sessionsByGroup = new Map();
    for (const row of sessionRows || []) {
      const key = String(row.groupId);
      if (!sessionsByGroup.has(key)) sessionsByGroup.set(key, []);
      sessionsByGroup.get(key).push(row);
    }

    const hhmm = (minutes) =>
      `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

    const dateAtMinutes = (baseDate, minutes) => {
      const d = new Date(baseDate);
      d.setHours(0, 0, 0, 0);
      d.setMinutes(minutes);
      return d;
    };

    // الحصة الحالية والقادمة لمجموعة معينة (اعتماداً على جدولها الأسبوعي)
    const resolveGroupTimeline = (group) => {
      const slots = normalizeGroupSlots(group);
      if (!slots.length) return { current: null, next: null };

      let current = null;
      let next = null;
      for (let offset = 0; offset <= 14; offset += 1) {
        if (current && next) break;
        const day = new Date(at);
        day.setDate(day.getDate() + offset);
        const dayIdx = day.getDay();
        for (const slot of slots.filter((s) => s.dayIdx === dayIdx)) {
          const startAt = dateAtMinutes(day, slot.start);
          const endAt = dateAtMinutes(day, Math.max(slot.end, slot.start + 1));
          const todaysSessions = sessionsByGroup.get(String(group.id)) || [];
          const matched = todaysSessions.find((s) => {
            const sStart = new Date(s.sessionDate);
            return Math.abs(sStart.getTime() - startAt.getTime()) <= 15 * 60000;
          });
          const cancelled = matched && String(matched.status).toUpperCase() === 'CANCELLED';
          if (cancelled) continue;

          const payload = {
            groupId: group.id,
            groupName: group.name,
            teacherId: group.teacherId || null,
            teacherName: group.teacherName || null,
            subjectName: group.subjectName || null,
            room: slot.room || group.room || null,
            members: Number(group.members || 0),
            capacity: Number(group.capacity || 0),
            startAt,
            endAt,
            startTime: hhmm(slot.start),
            endTime: hhmm(slot.end),
            dayLabel: DAY_LABELS_AR[dayIdx] || '',
            sessionId: matched?.id || null,
            topic: matched?.topic || null,
            status: matched?.status || 'SCHEDULED'
          };

          if (at >= startAt && at < endAt && !current) {
            current = payload;
          } else if (startAt > at && !next) {
            next = payload;
          }
        }
      }
      return { current, next };
    };

    const timelines = new Map();
    for (const group of groupRows || []) {
      timelines.set(String(group.id), resolveGroupTimeline(group));
    }

    const branches = (branchRows || []).map((branch) => {
      const classrooms = parseJsonArray(branch.classrooms);
      const rooms = classrooms.map((room) => {
        const roomName = String(room.name || '').trim();
        const roomKey = String(room.id || roomName);
        const assigned = (groupRows || []).filter((g) => {
          if (g.branchId && String(g.branchId) !== String(branch.id)) return false;
          if (g.classroomId && String(g.classroomId) === roomKey) return true;
          return !g.classroomId && g.room && String(g.room).trim().toLowerCase() === roomName.toLowerCase();
        });
        const roomTimelines = assigned.map((g) => timelines.get(String(g.id))).filter(Boolean);
        const current = roomTimelines.map((t) => t.current).find(Boolean) || null;
        const next = roomTimelines
          .map((t) => t.next)
          .filter(Boolean)
          .sort((a, b) => new Date(a.startAt) - new Date(b.startAt))[0] || null;
        const capacity = parseInt(room.capacity, 10) || 0;
        return {
          id: roomKey,
          name: roomName || 'قاعة',
          type: room.type || 'THEORY',
          capacity,
          isActive: room.isActive !== false,
          groupsCount: assigned.length,
          isOccupied: Boolean(current),
          current,
          next,
          fillPercent: capacity && current ? Math.min(100, Math.round((current.members / capacity) * 100)) : 0
        };
      });

      return {
        id: branch.id,
        name: branch.name,
        city: branch.city || null,
        address: branch.address || null,
        rooms,
        occupiedCount: rooms.filter((r) => r.isOccupied).length,
        totalRooms: rooms.length
      };
    });

    // مجموعات بدون قاعة محددة (تظهر كصفوف غير موزعة)
    const assignedGroupIds = new Set();
    for (const branch of branchRows || []) {
      for (const room of parseJsonArray(branch.classrooms)) {
        const roomName = String(room.name || '').trim().toLowerCase();
        for (const g of groupRows || []) {
          if (g.branchId && String(g.branchId) !== String(branch.id)) continue;
          if (g.classroomId && String(g.classroomId) === String(room.id)) assignedGroupIds.add(String(g.id));
          else if (!g.classroomId && g.room && String(g.room).trim().toLowerCase() === roomName) assignedGroupIds.add(String(g.id));
        }
      }
    }
    const unassigned = (groupRows || [])
      .filter((g) => !assignedGroupIds.has(String(g.id)))
      .map((g) => {
        const t = timelines.get(String(g.id)) || {};
        return {
          groupId: g.id,
          groupName: g.name,
          teacherName: g.teacherName || null,
          subjectName: g.subjectName || null,
          room: g.room || null,
          branchId: g.branchId || null,
          members: Number(g.members || 0),
          capacity: Number(g.capacity || 0),
          current: t.current || null,
          next: t.next || null
        };
      });

    const allRooms = branches.flatMap((b) => b.rooms);
    res.json({
      success: true,
      data: {
        generatedAt: new Date().toISOString(),
        at: at.toISOString(),
        serverNow: new Date().toISOString(),
        summary: {
          totalRooms: allRooms.length,
          occupiedRooms: allRooms.filter((r) => r.isOccupied).length,
          freeRooms: allRooms.filter((r) => !r.isOccupied && r.isActive).length,
          unassignedGroups: unassigned.length
        },
        branches,
        unassigned
      }
    });
  } catch (err) {
    console.error('[EducationGroups] getLiveRooms error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

/**
 * تحصيل رسوم الشهر لكل الأعضاء المستحقين في المجموعة بضغطة واحدة.
 * بيعيد استخدام نفس منطق الدفع الفردي (دفتر + خزينة + تجديد) بدون أي تكرار محاسبي.
 * POST /education/groups/:id/collect-due
 */
const collectDueFees = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: groupId } = req.params;
    const prisma = getSharedPrismaClient();

    const groupRows = await prisma.$queryRawUnsafe(
      `SELECT "id", "name", "feeAmount", "feeType" FROM "education_groups" WHERE "id" = $1 AND "companyId" = $2`,
      groupId, companyId
    );
    const group = groupRows && groupRows[0];
    if (!group) return res.status(404).json({ success: false, error: 'المجموعة غير موجودة' });
    if (String(group.feeType || '').toUpperCase() !== 'MONTHLY') {
      return res.status(400).json({ success: false, error: 'التحصيل الشهري متاح للمجموعات الشهرية فقط' });
    }
    if (!(Number(group.feeAmount) > 0)) {
      return res.status(400).json({ success: false, error: 'حدّد قيمة الاشتراك الشهري للمجموعة أولاً' });
    }

    const dueMembers = await prisma.$queryRawUnsafe(`
      SELECT m."id", m."studentId", m."amountPaid", m."paymentStatus", m."nextRenewalDate",
             COALESCE(m."discountAmount", 0) AS "discountAmount",
             s."firstName", s."lastName"
      FROM "education_group_members" m
      JOIN "education_students" s ON s."id" = m."studentId" AND s."companyId" = m."companyId"
      WHERE m."groupId" = $1 AND m."companyId" = $2 AND m."status" = 'ACTIVE'
        AND (
          m."nextRenewalDate" <= NOW()
          OR (m."nextRenewalDate" IS NULL AND COALESCE(m."paymentStatus", 'PENDING') <> 'PAID')
        )
      ORDER BY s."firstName" ASC
    `, groupId, companyId);

    if (!dueMembers.length) {
      return res.json({
        success: true,
        message: 'لا يوجد أعضاء مستحقون للتحصيل في هذه المجموعة',
        data: { collected: 0, amount: 0, skipped: [], failed: [] },
      });
    }

    const paymentsController = require('./educationPaymentsController');
    const collected = [];
    const failed = [];

    for (const member of dueMembers) {
      const effectiveFee = Math.max(0, Number(group.feeAmount) - (Number(member.discountAmount) || 0));
      if (!(effectiveFee > 0)) {
        failed.push({ memberId: member.id, studentId: member.studentId, error: 'قيمة الاشتراك الشهري صفر' });
        continue;
      }
      const captured = [];
      const fakeRes = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(payload) { captured.push(payload); return this; },
      };
      const fakeReq = Object.create(req);
      fakeReq.params = { ...(req.params || {}) };
      fakeReq.body = { groupMemberId: member.id, amount: effectiveFee, method: 'CASH' };
      try {
        await paymentsController.recordPayment(fakeReq, fakeRes);
        const payload = captured[0] || {};
        if (payload.success) {
          collected.push({
            memberId: member.id,
            studentId: member.studentId,
            student: `${member.firstName || ''} ${member.lastName || ''}`.trim(),
            amount: payload.data?.amount ?? (Number(group.feeAmount) || 0),
            paymentNumber: payload.data?.paymentNumber || null,
          });
        } else {
          failed.push({ memberId: member.id, studentId: member.studentId, error: payload.error || 'فشل التحصيل' });
        }
      } catch (error) {
        failed.push({ memberId: member.id, studentId: member.studentId, error: error.message });
      }
    }

    const totalAmount = collected.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
    return res.json({
      success: true,
      message: `تم تحصيل ${collected.length} عضو بإجمالي ${totalAmount} ج.م`,
      data: { collected: collected.length, amount: totalAmount, items: collected, failed, skipped: [] },
    });
  } catch (err) {
    console.error('[EducationGroups] collectDueFees error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

/**
 * لوحة التحصيل الشهري لكل المجموعات: مين مغطى/مستحق/متأخر وإجمالي المحصّل هذا الشهر.
 * GET /education/groups/collection-board
 */
const getCollectionBoard = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = getSharedPrismaClient();

    const rows = await prisma.$queryRawUnsafe(`
      SELECT g."id", g."name", g."feeType",
             COALESCE(g."feeAmount", 0)::float AS "feeAmount",
             COUNT(m."id") FILTER (WHERE m."status" = 'ACTIVE')::int AS "activeMembers",
             COUNT(m."id") FILTER (
               WHERE m."status" = 'ACTIVE' AND m."nextRenewalDate" IS NOT NULL AND m."nextRenewalDate" > NOW()
             )::int AS "coveredMembers",
             COUNT(m."id") FILTER (
               WHERE m."status" = 'ACTIVE'
                 AND (m."nextRenewalDate" IS NULL OR m."nextRenewalDate" <= NOW())
                 AND COALESCE(m."paymentStatus", 'PENDING') <> 'PAID'
             )::int AS "dueMembers",
             COALESCE(SUM(m."amountPaid") FILTER (WHERE m."status" = 'ACTIVE'), 0)::float AS "memberCollected"
      FROM "education_groups" g
      LEFT JOIN "education_group_members" m ON m."groupId" = g."id" AND m."companyId" = g."companyId"
      WHERE g."companyId" = $1 AND COALESCE(g."status", 'OPEN') <> 'CANCELLED'
      GROUP BY g."id", g."name", g."feeType", g."feeAmount"
      ORDER BY g."name" ASC
    `, companyId);

    const monthCollected = await prisma.$queryRawUnsafe(`
      SELECT COALESCE("groupId", '') AS "groupId", COALESCE(SUM(amount), 0)::float AS amount, COUNT(*)::int AS payments
      FROM "education_payments"
      WHERE "companyId" = $1 AND status = 'COMPLETED'
        AND "paidAt" >= date_trunc('month', NOW())
      GROUP BY "groupId"
    `, companyId);
    const monthMap = new Map(monthCollected.map((r) => [r.groupId || '', r]));

    const board = rows.map((r) => {
      const fee = Number(r.feeAmount) || 0;
      const active = Number(r.activeMembers) || 0;
      const due = Number(r.dueMembers) || 0;
      const month = monthMap.get(r.id);
      return {
        groupId: r.id,
        name: r.name,
        feeType: r.feeType,
        feeAmount: fee,
        activeMembers: active,
        coveredMembers: Number(r.coveredMembers) || 0,
        dueMembers: due,
        expectedMonthly: fee * active,
        collectedFromMembers: Number(r.memberCollected) || 0,
        collectedThisMonth: Number(month?.amount || 0),
        paymentsThisMonth: Number(month?.payments || 0),
      };
    });

    res.json({
      success: true,
      data: {
        monthStart: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),
        totals: {
          expectedMonthly: board.reduce((s, r) => s + r.expectedMonthly, 0),
          collectedThisMonth: board.reduce((s, r) => s + r.collectedThisMonth, 0),
          dueMembers: board.reduce((s, r) => s + r.dueMembers, 0),
          groupsNeedingFollowUp: board.filter((r) => r.dueMembers > 0).length,
        },
        groups: board,
      },
    });
  } catch (err) {
    console.error('[EducationGroups] getCollectionBoard error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

/**
 * إيصال PDF مجمّع لكل دفعات المجموعة في فترة (افتراضيًا الشهر الحالي).
 * GET /education/groups/:id/receipt-batch?from=YYYY-MM-DD&to=YYYY-MM-DD
 */
const downloadGroupReceipt = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: groupId } = req.params;
    const prisma = getSharedPrismaClient();

    const groupRows = await prisma.$queryRawUnsafe(`
      SELECT g."id", g."name", g."feeAmount", COALESCE(t."name", '') AS "teacherName"
      FROM "education_groups" g
      LEFT JOIN "education_teachers" t ON t."id" = g."teacherId" AND t."companyId" = g."companyId"
      WHERE g."id" = $1 AND g."companyId" = $2`, groupId, companyId);
    const group = groupRows && groupRows[0];
    if (!group) return res.status(404).json({ success: false, error: 'المجموعة غير موجودة' });

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const from = req.query.from ? new Date(req.query.from) : monthStart;
    const to = req.query.to ? new Date(req.query.to) : now;
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return res.status(400).json({ success: false, error: 'فترة غير صحيحة' });
    }
    const toEnd = new Date(to.getTime() + 24 * 3600 * 1000);

    const payments = await prisma.$queryRawUnsafe(`
      SELECT p."paymentNumber", p."receiptNumber", COALESCE(p."studentName", '') AS "studentName",
             p."method", p.amount::float AS amount, p."paidAt", p.status::text AS status
      FROM "education_payments" p
      WHERE p."companyId" = $1 AND p."groupId" = $2
        AND p."paidAt" >= $3 AND p."paidAt" < $4
        AND p.status IN ('COMPLETED', 'PARTIALLY_REVERSED', 'REVERSED')
      ORDER BY p."paidAt" ASC`, companyId, groupId, from, toEnd);

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { name: true, phone: true, address: true },
    }).catch(() => null);

    const { buildGroupReceiptPdf } = require('../services/educationGroupReceiptPdfService');
    const buffer = await buildGroupReceiptPdf({
      company: company || {},
      group,
      payments,
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 10),
    });

    const fileName = `group-receipt-${String(group.name || groupId).replace(/[^A-Za-z0-9._-]/g, '_')}-${from.toISOString().slice(0, 10)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    return res.send(buffer);
  } catch (err) {
    console.error('[EducationGroups] downloadGroupReceipt error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

/**
 * تذكير أولياء أمور الأعضاء المستحقين برسوم الشهر (واتساب، مع منع التكرار 3 أيام).
 * POST /education/groups/:id/remind-due
 */
const remindDueMembers = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: groupId } = req.params;
    const prisma = getSharedPrismaClient();

    const groupRows = await prisma.$queryRawUnsafe(
      `SELECT "id", "name", COALESCE("feeAmount", 0)::float AS "feeAmount" FROM "education_groups" WHERE "id" = $1 AND "companyId" = $2`,
      groupId, companyId
    );
    const group = groupRows && groupRows[0];
    if (!group) return res.status(404).json({ success: false, error: 'المجموعة غير موجودة' });
    if (!(Number(group.feeAmount) > 0)) {
      return res.status(400).json({ success: false, error: 'حدّد قيمة الاشتراك الشهري للمجموعة أولاً' });
    }

    const due = await prisma.$queryRawUnsafe(`
      SELECT m."id", m."studentId", m."amountPaid", COALESCE(m."discountAmount", 0) AS "discountAmount",
             m."nextRenewalDate",
             s."firstName", s."lastName",
             c."phone" AS "guardianPhone", c."firstName" AS "guardianFirstName", c."lastName" AS "guardianLastName"
      FROM "education_group_members" m
      JOIN "education_students" s ON s."id" = m."studentId" AND s."companyId" = m."companyId"
      LEFT JOIN "customers" c ON c."id" = s."customerId" AND c."companyId" = m."companyId"
      WHERE m."groupId" = $1 AND m."companyId" = $2 AND m."status" = 'ACTIVE'
        AND (
          m."nextRenewalDate" <= NOW()
          OR (m."nextRenewalDate" IS NULL AND COALESCE(m."paymentStatus", 'PENDING') <> 'PAID')
        )
    `, groupId, companyId);

    if (!due.length) {
      return res.json({
        success: true,
        message: 'لا يوجد أعضاء مستحقون للتذكير',
        data: { requested: 0, sent: 0, skippedNoPhone: 0, skippedRecent: 0, failures: [] },
      });
    }

    const service = require('../services/educationNotificationService');
    const now = Date.now();
    const sent = [];
    const failures = [];
    let skippedNoPhone = 0;
    let skippedRecent = 0;

    for (const member of due) {
      const phone = member.guardianPhone || null;
      if (!phone) { skippedNoPhone += 1; continue; }

      const recent = await prisma.whatsAppNotificationLog.findFirst({
        where: {
          companyId,
          rawEventType: 'education_group_renewal_due',
          recipientPhone: phone,
          createdAt: { gte: new Date(now - 3 * 24 * 3600 * 1000) },
          status: { in: ['SENT', 'DELIVERED', 'READ'] },
        },
        select: { id: true },
      }).catch(() => null);
      if (recent) { skippedRecent += 1; continue; }

      const fee = Number(group.feeAmount) || 0;
      const paid = Number(member.amountPaid) || 0;
      const discount = Number(member.discountAmount) || 0;
      const amount = Math.max(0, fee - discount - paid);
      const daysLate = member.nextRenewalDate
        ? Math.max(0, Math.floor((now - new Date(member.nextRenewalDate).getTime()) / (24 * 3600 * 1000)))
        : 0;

      try {
        const result = await service.notifyGroupRenewalDue({
          companyId,
          parentName: `${member.guardianFirstName || ''} ${member.guardianLastName || ''}`.trim() || 'وليّ الأمر',
          parentPhone: phone,
          studentName: `${member.firstName || ''} ${member.lastName || ''}`.trim(),
          groupName: group.name || '',
          amount,
          daysLate,
        });
        if (result && result.success === false) {
          const wa = result.whatsappResult || {};
          const code = wa.errorCode || wa.reason || '';
          let reason = wa.message || result.reason || result.error || 'تعذّر الإرسال';
          if (code === 'NO_TEMPLATE_CONFIGURED') {
            reason = 'مفيش قالب واتساب معتمد لتنبيه التجديد — اربطه من صفحة القوالب';
          } else if (code === 'quiet_hours' || wa.reason === 'quiet_hours') {
            reason = 'خارج ساعات الإرسال المسموحة — هيتأجل';
          }
          failures.push({
            student: `${member.firstName || ''} ${member.lastName || ''}`.trim(),
            reason,
          });
        } else {
          sent.push({ student: `${member.firstName || ''} ${member.lastName || ''}`.trim(), phone });
        }
      } catch (error) {
        failures.push({
          student: `${member.firstName || ''} ${member.lastName || ''}`.trim(),
          reason: error.message,
        });
      }
    }

    res.json({
      success: true,
      message: `تم إرسال ${sent.length} تذكير${failures.length ? ` — ${failures.length} فشل` : ''}`,
      data: { requested: due.length, sent: sent.length, skippedNoPhone, skippedRecent, failures },
    });
  } catch (err) {
    console.error('[EducationGroups] remindDueMembers error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

const getFinancials = async (req, res) => {  try {    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: groupId } = req.params;
    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const groupRows = await prisma.$queryRawUnsafe(`
      SELECT * FROM "education_groups" WHERE "id" = $1 AND "companyId" = $2
    `, groupId, companyId);

    if (!groupRows || groupRows.length === 0) {
      return res.status(404).json({ success: false, error: 'المجموعة غير موجودة' });
    }
    const group = groupRows[0];

    // Total collections
    const revenueRows = await prisma.$queryRawUnsafe(`
      SELECT 
        COUNT(id) AS total_students,
        COUNT(id) FILTER (WHERE "paymentStatus" = 'PAID') AS paid_count,
        COALESCE(SUM("amountPaid"), 0) AS total_collected
      FROM "education_group_members"
      WHERE "groupId" = $1 AND "companyId" = $2 AND "status" = 'ACTIVE'
    `, groupId, companyId);

    const totalStudents = Number(revenueRows[0]?.total_students || 0);
    const paidCount = Number(revenueRows[0]?.paid_count || 0);
    const totalCollected = parseFloat(revenueRows[0]?.total_collected || 0);

    // Total completed sessions
    const sessionRows = await prisma.$queryRawUnsafe(`
      SELECT COUNT(id) AS session_count
      FROM "education_group_sessions"
      WHERE "groupId" = $1 AND "companyId" = $2 AND "status" = 'COMPLETED'
    `, groupId, companyId);
    const sessionCount = Number(sessionRows[0]?.session_count || 0);

    // Calculate teacher share
    let teacherShare = 0;
    if (group.teacherRateType === 'PERCENTAGE') {
      teacherShare = (totalCollected * (group.teacherRateValue || 50)) / 100;
    } else if (group.teacherRateType === 'FIXED_PER_SESSION') {
      teacherShare = (group.teacherRateValue || 0) * sessionCount;
    } else if (group.teacherRateType === 'PER_STUDENT') {
      teacherShare = (group.teacherRateValue || 0) * totalStudents;
    }

    teacherShare = Math.round(teacherShare * 100) / 100;
    const centerProfit = Math.round((totalCollected - teacherShare) * 100) / 100;

    return res.json({
      success: true,
      data: {
        groupId,
        groupName: group.name,
        feeType: group.feeType,
        feeAmount: group.feeAmount,
        totalStudents,
        paidCount,
        totalCollected,
        sessionCount,
        teacherRateType: group.teacherRateType,
        teacherRateValue: group.teacherRateValue,
        teacherShare,
        centerProfit
      }
    });
  } catch (err) {
    console.error('[EducationGroups] getFinancials error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

const DAY_NAME_TO_INDEX = {
  'SUNDAY': 0, 'SUN': 0, '0': 0, 'الأحد': 0, 'الاحد': 0,
  'MONDAY': 1, 'MON': 1, '1': 1, 'الاثنين': 1, 'الإثنين': 1,
  'TUESDAY': 2, 'TUE': 2, '2': 2, 'الثلاثاء': 2,
  'WEDNESDAY': 3, 'WED': 3, '3': 3, 'الأربعاء': 3, 'الاربعاء': 3,
  'THURSDAY': 4, 'THU': 4, '4': 4, 'الخميس': 4,
  'FRIDAY': 5, 'FRI': 5, '5': 5, 'الجمعة': 5,
  'SATURDAY': 6, 'SAT': 6, '6': 6, 'السبت': 6
};

const generateGroupSessionsInternal = async ({
  prisma,
  companyId,
  groupId,
  startDate,
  endDate,
  teacherId,
  scheduleSlots,
  scheduleDays,
  startTime,
  endTime,
  clearFutureScheduled = true,
  preserveGroupStart = false
}) => {
  const groupRows = await prisma.$queryRawUnsafe(`
    SELECT * FROM "education_groups" WHERE id = $1 AND "companyId" = $2
  `, groupId, companyId);
  if (!groupRows || groupRows.length === 0) {
    throw new Error('المجموعة غير موجودة');
  }
  const group = groupRows[0];

  const effectiveTeacherId = teacherId || group.teacherId;
  const effectiveStart = startDate ? new Date(startDate) : (group.startDate ? new Date(group.startDate) : new Date());
  const effectiveEnd = endDate ? new Date(endDate) : (group.endDate ? new Date(group.endDate) : new Date(Date.now() + 30 * 864e5));

  if (!effectiveStart || isNaN(effectiveStart.getTime())) {
    throw new Error('تاريخ بداية المجموعة مطلوب لتوليد الحصص');
  }
  if (!effectiveEnd || isNaN(effectiveEnd.getTime())) {
    throw new Error('تاريخ نهاية المجموعة مطلوب لتوليد الحصص');
  }
  if (effectiveEnd < effectiveStart) {
    throw new Error('تاريخ النهاية يجب أن يكون بعد تاريخ البداية');
  }

  const diffDays = Math.ceil((effectiveEnd.getTime() - effectiveStart.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays > 366) {
    throw new Error('الفترة الزمنية القصوى لتوليد الحصص هي سنة واحدة');
  }

  // Update group record with startDate and endDate
  // preserveGroupStart: used by the rollover job so extending the horizon never
  // rewrites the original group start date.
  if (preserveGroupStart) {
    await prisma.$executeRawUnsafe(`
      UPDATE "education_groups"
      SET "endDate" = $1, "updatedAt" = NOW()
      WHERE id = $2 AND "companyId" = $3
    `, effectiveEnd, groupId, companyId);
  } else {
    await prisma.$executeRawUnsafe(`
      UPDATE "education_groups"
      SET "startDate" = $1, "endDate" = $2, "updatedAt" = NOW()
      WHERE id = $3 AND "companyId" = $4
    `, effectiveStart, effectiveEnd, groupId, companyId);
  }

  // Parse slots
  let slots = [];
  if (Array.isArray(scheduleSlots) && scheduleSlots.length > 0) {
    slots = scheduleSlots;
  } else if (typeof scheduleSlots === 'string' && scheduleSlots.trim()) {
    try { slots = JSON.parse(scheduleSlots); } catch (_) {}
  }
  if (slots.length === 0 && group.scheduleSlots) {
    try {
      slots = typeof group.scheduleSlots === 'string' ? JSON.parse(group.scheduleSlots) : group.scheduleSlots;
    } catch (_) {}
  }
  if (!Array.isArray(slots) || slots.length === 0) {
    let days = scheduleDays || group.scheduleDays;
    if (typeof days === 'string') {
      try { days = JSON.parse(days); } catch (_) { days = []; }
    }
    if (Array.isArray(days) && days.length > 0) {
      const defaultStart = startTime || group.startTime || '17:00';
      const defaultEnd = endTime || group.endTime || '18:30';
      slots = days.map(d => ({
        dayOfWeek: d,
        startTime: defaultStart,
        endTime: defaultEnd,
        room: group.room || ''
      }));
    }
  }

  if (!slots || slots.length === 0) {
    throw new Error('يجب تحديد جدول مواعيد وأيام للمجموعة لتوليد الحصص');
  }

  const normalizedSlots = [];
  for (const slot of slots) {
    const rawDay = String(slot.dayOfWeek || slot.day || '').trim().toUpperCase();
    const dayIdx = DAY_NAME_TO_INDEX[rawDay];
    if (dayIdx !== undefined) {
      normalizedSlots.push({
        dayIdx,
        startTime: slot.startTime || group.startTime || '17:00',
        endTime: slot.endTime || group.endTime || '18:30',
        room: slot.room || group.room || ''
      });
    }
  }

  if (normalizedSlots.length === 0) {
    throw new Error('أيام الجدول المحددة غير صالحة');
  }

  const now = new Date();
  if (clearFutureScheduled) {
    await prisma.$executeRawUnsafe(`
      DELETE FROM "education_group_sessions"
      WHERE "groupId" = $1 AND "companyId" = $2 AND "status" = 'SCHEDULED' AND "sessionDate" >= $3
    `, groupId, companyId, now);
  }

  const existingRows = await prisma.$queryRawUnsafe(`
    SELECT "sessionDate" FROM "education_group_sessions"
    WHERE "groupId" = $1 AND "companyId" = $2
  `, groupId, companyId);
  const existingDatesSet = new Set(
    existingRows.map(r => new Date(r.sessionDate).toISOString().slice(0, 10))
  );

  const countCompletedRows = await prisma.$queryRawUnsafe(`
    SELECT COUNT(id) AS cnt FROM "education_group_sessions"
    WHERE "groupId" = $1 AND "companyId" = $2 AND "status" = 'COMPLETED'
  `, groupId, companyId);
  let lectureNumber = 1 + Number(countCompletedRows[0]?.cnt || 0);

  const sessionsToCreate = [];
  const conflicts = [];
  const current = new Date(effectiveStart);
  current.setHours(0, 0, 0, 0);
  const endLimit = new Date(effectiveEnd);
  endLimit.setHours(23, 59, 59, 999);

  let loopSafety = 0;
  while (current <= endLimit && loopSafety < 366) {
    loopSafety++;
    const currentDayIdx = current.getDay();
    const matchingSlots = normalizedSlots.filter(s => s.dayIdx === currentDayIdx);

    for (const slot of matchingSlots) {
      const dateStr = current.toISOString().slice(0, 10);
      if (existingDatesSet.has(dateStr) && !clearFutureScheduled) {
        continue;
      }

      const [startHour, startMin] = (slot.startTime || '17:00').split(':').map(n => parseInt(n, 10) || 0);
      const [endHour, endMin] = (slot.endTime || '18:30').split(':').map(n => parseInt(n, 10) || 0);

      const sessionDateTime = new Date(current);
      sessionDateTime.setHours(startHour, startMin, 0, 0);

      const sessionEndDateTime = new Date(current);
      sessionEndDateTime.setHours(endHour, endMin, 0, 0);

      if (effectiveTeacherId) {
        try {
          const conflictPrivate = await prisma.educationSession.findFirst({
            where: {
              companyId,
              teacherId: effectiveTeacherId,
              status: { not: 'CANCELLED' },
              scheduledAt: {
                gte: new Date(sessionDateTime.getTime() - 30 * 60000),
                lte: new Date(sessionEndDateTime.getTime() + 30 * 60000)
              }
            },
            include: { student: { select: { firstName: true, lastName: true } } }
          });

          if (conflictPrivate) {
            const pStart = new Date(conflictPrivate.scheduledAt);
            const pEnd = new Date(pStart.getTime() + (conflictPrivate.plannedDuration || 60) * 60000);
            if (sessionDateTime < pEnd && sessionEndDateTime > pStart) {
              conflicts.push({
                date: sessionDateTime,
                conflictWith: `حصة خاصة مع الطالب ${conflictPrivate.student?.firstName || ''} ${conflictPrivate.student?.lastName || ''}`.trim()
              });
            }
          }
        } catch (_) {}
      }

      // Check room conflict across other groups
      const targetRoom = (slot.room || group.room || '').trim();
      if (targetRoom) {
        try {
          const roomConflict = await prisma.$queryRawUnsafe(`
            SELECT gs.id, gs."sessionDate", g.name AS "groupName"
            FROM "education_group_sessions" gs
            JOIN "education_groups" g ON g.id = gs."groupId" AND g."companyId" = gs."companyId"
            WHERE gs."companyId" = $1
              AND gs."groupId" != $2
              AND gs."sessionDate" = $3
              AND gs."status" != 'CANCELLED'
              AND (
                LOWER(TRIM(COALESCE(g.room, ''))) = LOWER(TRIM($4))
                OR LOWER(TRIM(COALESCE(gs.notes, ''))) LIKE LOWER(CONCAT('%', $4, '%'))
              )
            LIMIT 1
          `, companyId, groupId, sessionDateTime, targetRoom);

          if (roomConflict && roomConflict.length > 0) {
            conflicts.push({
              date: sessionDateTime,
              conflictWith: `تعارض القاعة «${targetRoom}» مع المحاضرة المجدولة لمجموعة «${roomConflict[0].groupName}»`
            });
          }
        } catch (_) {}
      }

      const sessionId = generateSessionId();
      sessionsToCreate.push({
        id: sessionId,
        companyId,
        groupId,
        teacherId: effectiveTeacherId || null,
        sessionDate: sessionDateTime,
        topic: `المحاضرة ${lectureNumber}`,
        homework: null,
        status: sessionDateTime < now ? 'COMPLETED' : 'SCHEDULED',
        notes: slot.room ? `القاعة: ${slot.room}` : null
      });

      lectureNumber++;
    }

    current.setDate(current.getDate() + 1);
  }

  for (const s of sessionsToCreate) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO "education_group_sessions" (
        "id", "companyId", "groupId", "teacherId", "sessionDate", "topic", "homework", "status", "notes", "createdAt"
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, NOW()
      )
    `,
      s.id,
      s.companyId,
      s.groupId,
      s.teacherId,
      s.sessionDate,
      s.topic,
      s.homework,
      s.status,
      s.notes
    );
  }

  return {
    success: true,
    count: sessionsToCreate.length,
    conflicts,
    message: `تم توليد ${sessionsToCreate.length} حصة بنجاح للمجموعة`
  };
};

const generateSessions = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: groupId } = req.params;
    const {
      startDate,
      endDate,
      teacherId,
      scheduleSlots,
      scheduleDays,
      startTime,
      endTime,
      clearFutureScheduled
    } = req.body;

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const result = await generateGroupSessionsInternal({
      prisma,
      companyId,
      groupId,
      startDate,
      endDate,
      teacherId,
      scheduleSlots,
      scheduleDays,
      startTime,
      endTime,
      clearFutureScheduled: clearFutureScheduled !== false
    });

    return res.json({ success: true, ...result });
  } catch (err) {
    console.error('[EducationGroups] generateSessions error:', err);
    return res.status(400).json({ success: false, error: err.message });
  }
};

/**
 * PUT /education/groups/:id/sessions/:sessionId/cancel
 * Cancels a single generated group session (holiday / teacher absence) without
 * touching the rest of the group schedule or any student attendance record.
 */
const cancelGroupSession = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: groupId, sessionId } = req.params;
    if (!sessionId) {
      return res.status(400).json({ success: false, error: 'معرّف الحصة مطلوب' });
    }

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const rows = await prisma.$queryRawUnsafe(`
      SELECT id, status FROM "education_group_sessions"
      WHERE id = $1 AND "groupId" = $2 AND "companyId" = $3
      LIMIT 1
    `, sessionId, groupId, companyId);

    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, error: 'الحصة غير موجودة' });
    }
    if (rows[0].status === 'COMPLETED') {
      return res.status(400).json({
        success: false,
        error: 'لا يمكن إلغاء حصة تم تسجيل حضورها. عدّل سجل الحضور بدلًا من ذلك.',
      });
    }

    await prisma.$executeRawUnsafe(`
      UPDATE "education_group_sessions"
      SET "status" = 'CANCELLED'
      WHERE id = $1 AND "groupId" = $2 AND "companyId" = $3
    `, sessionId, groupId, companyId);

    return res.json({ success: true, message: 'تم إلغاء الحصة' });
  } catch (err) {
    console.error('[EducationGroups] cancelGroupSession error:', err.message);
    return res.status(500).json({ success: false, error: 'تعذر إلغاء الحصة' });
  }
};

module.exports = {
  getAll,
  getById,
  create,
  update,
  remove,
  addMember,
  removeMember,
  transferMember,
  recordSession,
  getAvailability,
  getRoomsAvailability,
  getLiveRooms,
  getFinancials,
  collectDueFees,
  getCollectionBoard,
  downloadGroupReceipt,
  remindDueMembers,
  generateSessions,
  cancelGroupSession,
  generateGroupSessionsInternal,
  getSessionAttendance,
  checkInGroupAttendance,
  checkOutGroupAttendance
};
