const sharedDatabase = require('../services/sharedDatabase');
const getSharedPrismaClient = () => sharedDatabase.getSharedPrismaClient();
const { ensureTablesExist, resolveClassroomName } = require('../services/educationDemoDayService');
const { logEducationEvent } = require('../services/educationAuditService');
const { isDemoEventClosed } = require('../services/educationDemoBookingRules');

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

const digits = (value) => String(value || '').replace(/\D/g, '');

// Move an attendee from one Demo Day to another (same tenant only).
const moveAttendee = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { attendeeId } = req.params;
    const { demoDayId } = req.body;
    if (!demoDayId) return res.status(400).json({ success: false, error: 'يجب تحديد الفعالية المستهدفة' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const attendeeRows = await prisma.$queryRawUnsafe(
      `SELECT id, phone, phone2, "demoDayId", "guardianName", "studentName", age FROM "education_demo_attendees" WHERE id = $1 AND "companyId" = $2`,
      attendeeId,
      companyId
    );
    if (!attendeeRows.length) {
      return res.status(404).json({ success: false, error: 'الحاضر غير موجود' });
    }
    const attendee = attendeeRows[0];
    if (attendee.demoDayId === demoDayId) {
      return res.json({ success: true, message: 'الحاضر على نفس الفعالية بالفعل' });
    }

    const targetEvents = await prisma.$queryRawUnsafe(
      `SELECT id, title, capacity, status, "scheduledAt", "durationMinutes" FROM "education_demo_days" WHERE id = $1 AND "companyId" = $2`,
      demoDayId,
      companyId
    );
    if (!targetEvents.length) {
      return res.status(404).json({ success: false, error: 'الفعالية المستهدفة غير موجودة' });
    }
    const targetEvent = targetEvents[0];
    if (isDemoEventClosed(targetEvent)) {
      return res.status(409).json({ success: false, error: 'الفعالية المستهدفة خلصت أو ملغية' });
    }

    const targetCount = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS total FROM "education_demo_attendees"
       WHERE "demoDayId" = $1 AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'`,
      demoDayId
    );
    if (Number(targetCount[0]?.total || 0) >= Number(targetEvent.capacity || 0)) {
      return res.status(400).json({ success: false, error: 'السعة القصوى للفعالية المستهدفة مكتملة' });
    }

    const phones = Array.from(new Set([digits(attendee.phone), digits(attendee.phone2)].filter(Boolean)));
    if (phones.length) {
      const duplicates = await prisma.$queryRawUnsafe(
        `SELECT id FROM "education_demo_attendees"
         WHERE "demoDayId" = $1 AND id <> $2
           AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'
           AND (
             regexp_replace(COALESCE("phone", ''), '\\D', '', 'g') = ANY($3::text[])
             OR regexp_replace(COALESCE("phone2", ''), '\\D', '', 'g') = ANY($3::text[])
           )
         LIMIT 1`,
        demoDayId,
        attendeeId,
        phones
      );
      if (duplicates.length) {
        return res.status(409).json({ success: false, error: 'هذا العميل مسجل بالفعل في الفعالية المستهدفة' });
      }
    }

    await prisma.$executeRawUnsafe(
      `UPDATE "education_demo_attendees" SET "demoDayId" = $1, "updatedAt" = NOW() WHERE "id" = $2 AND "companyId" = $3`,
      demoDayId,
      attendeeId,
      companyId
    );

    await logEducationEvent({
      companyId,
      req,
      action: 'MOVE_DEMO_ATTENDEE',
      entityType: 'DEMO_DAY',
      entityId: attendeeId,
      details: { fromDemoDayId: attendee.demoDayId, toDemoDayId: demoDayId, targetTitle: targetEvent.title },
    });

    // إبلاغ ولي الأمر إن حجزه اتنقل لفعالية بموعد/مكان جديد
    let notified = false;
    try {
      const { describeDemoDayChanges, notifyDemoDayUpdated } = require('../services/educationNotificationService');
      const eventRows = await prisma.$queryRawUnsafe(
        `SELECT d.*, b.name AS "branchName", b.classrooms AS "branchClassrooms"
           FROM "education_demo_days" d
           LEFT JOIN "branches" b ON b.id = d."branchId" AND b."companyId" = d."companyId"
          WHERE d."companyId" = $1 AND d.id = ANY($2::text[])`,
        companyId,
        [attendee.demoDayId, demoDayId]
      );
      const enrich = (row) => (row ? {
        ...row,
        classroomName: resolveClassroomName(row.classroomId, row.branchClassrooms, row.room),
      } : null);
      const previousEvent = enrich((eventRows || []).find((row) => row.id === attendee.demoDayId));
      const nextEvent = enrich((eventRows || []).find((row) => row.id === demoDayId));
      const changes = describeDemoDayChanges(previousEvent, nextEvent);
      const endMs = new Date(nextEvent?.scheduledAt).getTime()
        + (parseInt(nextEvent?.durationMinutes, 10) || 60) * 60000;

      if (changes.changed && Number.isFinite(endMs) && endMs > Date.now()) {
        const result = await notifyDemoDayUpdated({
          companyId,
          demoDay: nextEvent,
          attendee,
          changes,
        });
        notified = Boolean(result && result.success !== false);
      }
    } catch (error) {
      console.warn('[DemoDayMove] notify failed:', error.message);
    }

    res.json({ success: true, message: 'تم نقل العميل إلى الفعالية الجديدة', data: { notified } });
  } catch (error) {
    console.error('Error in moveAttendee:', error);
    res.status(500).json({ success: false, error: 'فشل نقل العميل بين الفعاليات' });
  }
};

module.exports = { moveAttendee };
