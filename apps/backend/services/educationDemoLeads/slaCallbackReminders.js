// Callback reminder claims and notifications for every company.
const notificationService = require('../notificationService');
const { getDistributionConfig } = require('./config');
const { upcomingEventSql } = require('./openLeads');

const CALLBACK_PAST_MS = 60 * 60 * 1000;
const CALLBACK_AHEAD_MS = 5 * 60 * 1000;
const MAX_ROWS = 500;

function tableForKind(kind) {
  return kind === 'DEMO_REQUEST' ? 'education_demo_requests' : 'education_demo_attendees';
}

async function claimCallbackReminder(prisma, candidate) {
  const table = tableForKind(candidate.kind);
  const rows = await prisma.$queryRawUnsafe(
    `UPDATE "${table}"
     SET "callbackRemindedAt" = NOW(), "updatedAt" = NOW()
     WHERE "id" = $1 AND "companyId" = $2 AND "callbackRemindedAt" IS NULL
     RETURNING "id", "assignedToId"`,
    candidate.id,
    candidate.companyId
  );
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows[0];
}

async function processCallbackReminders(prisma, now, configCache) {
  const from = new Date(now.getTime() - CALLBACK_PAST_MS);
  const to = new Date(now.getTime() + CALLBACK_AHEAD_MS);
  const rows = await prisma.$queryRawUnsafe(
    `SELECT * FROM (
       SELECT 'DEMO_REQUEST'::text AS kind, r.id AS id, r."companyId" AS "companyId",
              r."assignedToId" AS "assignedToId", r."nextCallbackAt" AS "nextCallbackAt",
              r."studentName" AS "studentName"
       FROM "education_demo_requests" r
       WHERE r."nextCallbackAt" IS NOT NULL
         AND r."callbackRemindedAt" IS NULL
         AND r."nextCallbackAt" BETWEEN $1 AND $2
         AND r."assignedAttendeeId" IS NULL
         AND COALESCE(r."followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED')
       UNION ALL
       SELECT 'DEMO_BOOKING'::text AS kind, a.id AS id, a."companyId" AS "companyId",
              a."assignedToId" AS "assignedToId", a."nextCallbackAt" AS "nextCallbackAt",
              a."studentName" AS "studentName"
       FROM "education_demo_attendees" a
       WHERE a."nextCallbackAt" IS NOT NULL
         AND a."callbackRemindedAt" IS NULL
         AND a."nextCallbackAt" BETWEEN $1 AND $2
         AND COALESCE(a."attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')
         AND ${upcomingEventSql('a')}
     ) sub
     ORDER BY "nextCallbackAt" ASC
     LIMIT ${MAX_ROWS}`,
    from,
    to
  );
  let reminders = 0;
  for (const candidate of Array.isArray(rows) ? rows : []) {
    try {
      const claimed = await claimCallbackReminder(prisma, candidate);
      if (!claimed) continue;
      const ownerId = claimed.assignedToId || candidate.assignedToId || null;
      let recipients = ownerId ? [ownerId] : [];
      if (recipients.length === 0) {
        let config = configCache.get(candidate.companyId);
        if (!config) {
          config = await getDistributionConfig(candidate.companyId, prisma);
          configCache.set(candidate.companyId, config);
        }
        recipients = Array.isArray(config.supervisorUserIds) ? config.supervisorUserIds : [];
      }
      for (const userId of recipients) {
        try {
          await notificationService.createNotification({
            companyId: candidate.companyId,
            userId,
            type: 'EDUCATION_DEMO_LEAD_CALLBACK_DUE',
            title: 'تذكير بموعد معاودة الاتصال لليد ديمو داي',
            message: 'لديك ليد ديمو داي حان موعد معاودة الاتصال به.',
            metadata: {
              kind: 'education_demo_lead_callback_due',
              leadKind: candidate.kind,
              leadId: claimed.id,
              nextCallbackAt: candidate.nextCallbackAt,
              url: '/admin/education/demo-day?tab=confirmation',
            },
          });
          reminders += 1;
        } catch (err) {
          console.warn('[DEMO-LEAD-SLA-CRON] callback reminder notification failed:', err.message);
        }
      }
    } catch (err) {
      console.warn('[DEMO-LEAD-SLA-CRON] callback reminder failed:', err.message);
    }
  }
  return reminders;
}


module.exports = { processCallbackReminders };
