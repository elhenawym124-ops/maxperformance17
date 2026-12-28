const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { ensureTablesExist } = require('../services/educationDemoDayService');
const { logEducationEvent } = require('../services/educationAuditService');
const { getCompanyId } = require('./educationDemoDayController');

const MARKS = new Set(['ATTENDED', 'ABSENT']);

/**
 * POST /api/v1/education/demo-day/:id/attendance  { marks: [{ attendeeId, status }] }
 *
 * Records who came. The event closes only once nobody is left unmarked: the
 * scheduler turns the unmarked people of a closed event into no-shows and
 * messages them, so a half-filled list must stay open.
 */
const markAttendance = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const marks = Array.isArray(req.body?.marks) ? req.body.marks : [];
    const idsByStatus = { ATTENDED: [], ABSENT: [] };
    for (const mark of marks) {
      const status = String(mark?.status || '').toUpperCase();
      const attendeeId = String(mark?.attendeeId || '').trim();
      if (!attendeeId || !MARKS.has(status)) {
        return res.status(400).json({ success: false, error: 'بيانات الحضور غير صحيحة' });
      }
      idsByStatus[status].push(attendeeId);
    }
    if (!marks.length) return res.status(400).json({ success: false, error: 'حدد حضور طفل واحد على الأقل' });

    const prisma = getSharedPrismaClient();
    await ensureTablesExist(prisma);

    const demoDayId = String(req.params.id || '').trim();
    const [event] = await prisma.$queryRawUnsafe(
      `SELECT "id", "title", "status", "scheduledAt" FROM "education_demo_days" WHERE "id" = $1 AND "companyId" = $2`,
      demoDayId, companyId
    );
    if (!event) return res.status(404).json({ success: false, error: 'الفعالية غير موجودة' });
    if (String(event.status).toUpperCase() === 'CANCELLED') {
      return res.status(409).json({ success: false, error: 'الفعالية ملغية' });
    }
    if (new Date(event.scheduledAt).getTime() > Date.now()) {
      return res.status(409).json({ success: false, error: 'الفعالية لسه ما بدأتش' });
    }

    let updated = 0;
    for (const [status, ids] of Object.entries(idsByStatus)) {
      if (!ids.length) continue;
      updated += Number(await prisma.$executeRawUnsafe(
        `UPDATE "education_demo_attendees"
         SET "attendanceStatus" = $1, "updatedAt" = NOW()
         WHERE "demoDayId" = $2 AND "companyId" = $3 AND "id" = ANY($4::text[])
           AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'`,
        status, demoDayId, companyId, ids
      ) || 0);
    }

    const [left] = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS remaining FROM "education_demo_attendees"
       WHERE "demoDayId" = $1 AND "companyId" = $2
         AND COALESCE("attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')`,
      demoDayId, companyId
    );
    const remaining = Number(left?.remaining || 0);
    const completed = remaining === 0;
    if (completed) {
      await prisma.$executeRawUnsafe(
        `UPDATE "education_demo_days" SET "status" = 'COMPLETED', "updatedAt" = NOW()
         WHERE "id" = $1 AND "companyId" = $2 AND "status" <> 'COMPLETED'`,
        demoDayId, companyId
      );
    }

    await logEducationEvent({
      companyId,
      req,
      action: 'UPDATE_DEMO_ATTENDEE',
      entityType: 'DEMO_DAY',
      entityId: demoDayId,
      entityName: event.title,
      description: `تسجيل حضور ${updated} طفل في ${event.title}`,
      details: { attended: idsByStatus.ATTENDED.length, absent: idsByStatus.ABSENT.length, remaining, completed },
    });

    return res.json({ success: true, data: { updated, remaining, completed } });
  } catch (error) {
    console.error('Error in markAttendance:', error);
    return res.status(500).json({ success: false, error: 'فشل تسجيل الحضور' });
  }
};

module.exports = { markAttendance };
