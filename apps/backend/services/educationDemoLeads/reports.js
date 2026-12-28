// Workload and performance reports for the Demo Day confirmation team.
const sharedDatabase = require('../sharedDatabase');
const { upcomingEventSql } = require('./openLeads');
const { ensureTablesExist } = require('../educationDemoDayService');
const { getDistributionConfig } = require('./config');
const { listEligibleStaff } = require('./staff');
const { chosenTeamIds } = require('./eligibility');
const { getZonedParts, getDayStartInTimeZone, getSlaCutoff } = require('./time');
const { createHttpError } = require('./access');

const CAIRO_TZ = 'Africa/Cairo';

function toCairoDateString(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const p = getZonedParts(value, CAIRO_TZ);
    return `${p.year}-${p.month}-${p.day}`;
  }
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(check.getTime()) || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function dateStringDayNumber(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / (24 * 60 * 60 * 1000));
}

function addDaysToDateString(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function cairoDayStart(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return getDayStartInTimeZone(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)), CAIRO_TZ);
}

function todayCairoDateString(now = new Date()) {
  const p = getZonedParts(now, CAIRO_TZ);
  return `${p.year}-${p.month}-${p.day}`;
}

function resolveDateRange(startDate, endDate, now = new Date()) {
  const endStr = endDate ? toCairoDateString(endDate) : todayCairoDateString(now);
  if (!endStr) throw createHttpError(400, 'تاريخ النهاية غير صالح', 'INVALID_END_DATE');
  const startStr = startDate ? toCairoDateString(startDate) : addDaysToDateString(endStr, -29);
  if (!startStr) throw createHttpError(400, 'تاريخ البداية غير صالح', 'INVALID_START_DATE');
  const startDay = dateStringDayNumber(startStr);
  const endDay = dateStringDayNumber(endStr);
  if (startDay > endDay) {
    throw createHttpError(400, 'تاريخ البداية يجب أن يكون قبل تاريخ النهاية', 'INVALID_DATE_RANGE');
  }
  if (endDay - startDay + 1 > 366) {
    throw createHttpError(400, 'الحد الأقصى للفترة 366 يوماً', 'DATE_RANGE_TOO_LARGE');
  }
  return {
    startDateString: startStr,
    endDateString: endStr,
    startAt: cairoDayStart(startStr),
    endExclusive: cairoDayStart(addDaysToDateString(endStr, 1)),
  };
}

function conversionRate(converted, assigned) {
  if (!assigned) return 0;
  return Number(((converted / assigned) * 100).toFixed(1));
}

function averageSpeed(value) {
  // null, not 0: "no contact measured" is not "answered at once".
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

async function getWorkload(companyId, prismaClient = null, options = {}) {
  if (!companyId) throw createHttpError(400, 'معرف الشركة مطلوب', 'COMPANY_REQUIRED');
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);
  const now = options?.now instanceof Date ? options.now : new Date();
  const config = await getDistributionConfig(companyId, prisma);
  const staffList = await listEligibleStaff(companyId, prisma, { ensureTables: false, now });
  const dayStart = getDayStartInTimeZone(now, CAIRO_TZ);
  const enabledAtDate = config.sla?.enabledAt ? new Date(config.sla.enabledAt) : null;
  const slaCutoff = getSlaCutoff(config, config.sla?.firstContactMinutes, now);
  const slaEnabled = Boolean(config.sla?.enabled) && Boolean(slaCutoff) && Boolean(enabledAtDate) && !Number.isNaN(enabledAtDate.getTime());

  const [unassignedRows, confirmedRows, slaRows] = await Promise.all([
    prisma.$queryRawUnsafe(
      `SELECT (
         (SELECT COUNT(*)::int FROM "education_demo_requests" r
          WHERE r."companyId" = $1 AND r."assignedToId" IS NULL
            AND r."assignedAttendeeId" IS NULL
            AND COALESCE(r."followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED'))
         +
         (SELECT COUNT(*)::int FROM "education_demo_attendees" a
          WHERE a."companyId" = $1 AND a."assignedToId" IS NULL
            AND COALESCE(a."attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')
            AND ${upcomingEventSql('a')})
       ) AS cnt`,
      companyId
    ),
    prisma.$queryRawUnsafe(
      `SELECT "userId", COUNT(*)::int AS cnt
       FROM (
         SELECT COALESCE("confirmedBy", "assignedToId") AS "userId"
         FROM "education_demo_requests"
         WHERE "companyId" = $1 AND "assignedAttendeeId" IS NULL
           AND "confirmedAt" >= $2
           AND ("confirmedBy" IS NOT NULL OR "assignedToId" IS NOT NULL)
         UNION ALL
         SELECT COALESCE("confirmedBy", "assignedToId") AS "userId"
         FROM "education_demo_attendees"
         WHERE "companyId" = $1 AND "confirmedAt" >= $2
           AND ("confirmedBy" IS NOT NULL OR "assignedToId" IS NOT NULL)
       ) sub
       GROUP BY "userId"`,
      companyId,
      dayStart
    ),
    slaEnabled
      ? prisma.$queryRawUnsafe(
        `SELECT "assignedToId" AS "userId", COUNT(*)::int AS cnt
         FROM (
           SELECT "assignedToId" FROM "education_demo_requests"
           WHERE "companyId" = $1 AND "assignedAttendeeId" IS NULL
             AND "assignedToId" IS NOT NULL
             AND COALESCE("followUpStatus", 'NEW') = 'NEW'
             AND "firstContactAt" IS NULL
             AND COALESCE("leadAssignedAt", "assignedAt") IS NOT NULL
             AND COALESCE("leadAssignedAt", "assignedAt") < $2
             AND COALESCE("leadAssignedAt", "assignedAt") >= $3
           UNION ALL
           SELECT "assignedToId" FROM "education_demo_attendees"
           WHERE "companyId" = $1 AND "assignedToId" IS NOT NULL
             AND COALESCE("attendanceStatus", 'REGISTERED') = 'REGISTERED'
             AND ${upcomingEventSql('"education_demo_attendees"')}
             AND "firstContactAt" IS NULL
             AND COALESCE("leadAssignedAt", "assignedAt") IS NOT NULL
             AND COALESCE("leadAssignedAt", "assignedAt") < $2
             AND COALESCE("leadAssignedAt", "assignedAt") >= $3
         ) sub
         GROUP BY "assignedToId"`,
        companyId,
        slaCutoff,
        enabledAtDate
      )
      : Promise.resolve([]),
  ]);

  const unassignedCount = Number((Array.isArray(unassignedRows) ? unassignedRows[0]?.cnt : 0) || 0);
  const confirmedMap = new Map((confirmedRows || []).map((r) => [r.userId, Number(r.cnt || 0)]));
  const slaMap = new Map((slaRows || []).map((r) => [r.userId, Number(r.cnt || 0)]));
  // The team only: a company's accountants and couriers do not belong on this strip.
  const chosen = chosenTeamIds(config);
  const roles = config.eligibleRoles || [];
  const team = chosen.size === 0 && roles.length === 0
    ? staffList
    : staffList.filter((staff) => chosen.has(staff.id)
      || (chosen.size === 0 && roles.includes(String(staff.role || '').toUpperCase()))
      || Number(staff.activeLoad || 0) > 0);
  const employees = team.map((staff) => {
    const quota = Number(config.memberDailyQuotas?.[staff.id] || 0);
    return {
      id: staff.id,
      name: staff.name,
      online: Boolean(staff.online),
      availability: staff.availability || 'available',
      openCount: Number(staff.activeLoad || 0),
      todayConfirmedCount: confirmedMap.get(staff.id) || 0,
      slaBreachedCount: slaEnabled ? (slaMap.get(staff.id) || 0) : 0,
      dailyAssignedCount: Number(staff.dailyAssignedCount || 0),
      dailyCap: quota > 0 ? quota : Number(config.dailyCap || 0),
      maxOpenLeads: Number(config.maxOpenLeads || 0),
    };
  });

  return { unassignedCount, employees };
}

async function getConfirmationStats({
  companyId,
  startDate = null,
  endDate = null,
  strategy = null,
  prismaClient = null,
  now = new Date(),
}) {
  if (!companyId) throw createHttpError(400, 'معرف الشركة مطلوب', 'COMPANY_REQUIRED');
  const range = resolveDateRange(startDate, endDate, now);
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);

  const params = [companyId, range.startAt, range.endExclusive];
  let strategySql = '';
  const cleanStrategy = strategy ? String(strategy).trim() : '';
  if (cleanStrategy && cleanStrategy.toUpperCase() !== 'ALL') {
    params.push(cleanStrategy);
    strategySql = ` AND UPPER(COALESCE(r."assignmentStrategy", '')) = UPPER($${params.length})`;
  }
  let strategySqlA = '';
  if (cleanStrategy && cleanStrategy.toUpperCase() !== 'ALL') {
    strategySqlA = ` AND UPPER(COALESCE(a."assignmentStrategy", '')) = UPPER($${params.length})`;
  }

  const cte = `WITH leads AS (
    SELECT
      'DEMO_REQUEST'::text AS kind,
      r."assignedToId" AS "userId",
      r."assignedToName" AS "assignedToName",
      COALESCE(r."leadAssignedAt", r."assignedAt") AS "leadAssignedAt",
      r."firstContactAt" AS "firstContactAt",
      (r."confirmedAt" IS NOT NULL OR COALESCE(r."followUpStatus", 'NEW') = 'PHONE_CONFIRMED') AS "isConfirmed",
      FALSE AS "isConverted"
    FROM "education_demo_requests" r
    WHERE r."companyId" = $1
      AND r."assignedAttendeeId" IS NULL
      AND r."assignedToId" IS NOT NULL
      AND COALESCE(r."leadAssignedAt", r."assignedAt") >= $2
      AND COALESCE(r."leadAssignedAt", r."assignedAt") < $3${strategySql}
    UNION ALL
    SELECT
      'DEMO_BOOKING'::text AS kind,
      a."assignedToId" AS "userId",
      a."assignedToName" AS "assignedToName",
      COALESCE(a."leadAssignedAt", a."assignedAt") AS "leadAssignedAt",
      a."firstContactAt" AS "firstContactAt",
      (a."confirmedAt" IS NOT NULL OR COALESCE(a."attendanceStatus", 'REGISTERED') = 'CONFIRMED') AS "isConfirmed",
      (COALESCE(a."conversionStatus", 'PENDING') = 'CONVERTED') AS "isConverted"
    FROM "education_demo_attendees" a
    WHERE a."companyId" = $1
      AND a."assignedToId" IS NOT NULL
      AND COALESCE(a."leadAssignedAt", a."assignedAt") >= $2
      AND COALESCE(a."leadAssignedAt", a."assignedAt") < $3${strategySqlA}
  )`;

  const aggregateSelect = `
    COUNT(*)::int AS assigned,
    COUNT(*) FILTER (WHERE "firstContactAt" IS NOT NULL)::int AS contacted,
    COUNT(*) FILTER (WHERE "isConfirmed")::int AS confirmed,
    COUNT(*) FILTER (WHERE "isConverted")::int AS converted,
    AVG(EXTRACT(EPOCH FROM ("firstContactAt" - "leadAssignedAt")) / 60.0)
      FILTER (WHERE "firstContactAt" IS NOT NULL AND "leadAssignedAt" IS NOT NULL AND "firstContactAt" >= "leadAssignedAt")
      AS "avgSpeedToLeadMinutes"`;

  const totalsSql = `${cte}
    SELECT ${aggregateSelect}
    FROM leads`;
  const employeesSql = `${cte}
    SELECT
      "userId",
      MAX("assignedToName") AS "assignedToName",
      ${aggregateSelect}
    FROM leads
    GROUP BY "userId"
    ORDER BY assigned DESC, "userId" ASC`;

  const [totalRows, employeeRows] = await Promise.all([
    prisma.$queryRawUnsafe(totalsSql, ...params),
    prisma.$queryRawUnsafe(employeesSql, ...params),
  ]);
  const totalRow = Array.isArray(totalRows) ? (totalRows[0] || {}) : (totalRows || {});
  const totals = {
    assigned: Number(totalRow.assigned || 0),
    contacted: Number(totalRow.contacted || 0),
    confirmed: Number(totalRow.confirmed || 0),
    converted: Number(totalRow.converted || 0),
    conversionRate: 0,
    avgSpeedToLeadMinutes: averageSpeed(totalRow.avgSpeedToLeadMinutes),
  };
  totals.conversionRate = conversionRate(totals.converted, totals.assigned);

  const rawEmployees = Array.isArray(employeeRows) ? employeeRows : [];
  const userIds = rawEmployees.map((row) => row.userId).filter(Boolean);
  const userNames = new Map();
  if (userIds.length > 0 && prisma.user?.findMany) {
    const users = await Promise.resolve(prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, firstName: true, lastName: true, email: true },
    })).catch(() => []);
    for (const user of users || []) {
      const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
      userNames.set(user.id, full || user.email || null);
    }
  }
  const employees = rawEmployees.map((row) => {
    const assigned = Number(row.assigned || 0);
    const contacted = Number(row.contacted || 0);
    const confirmed = Number(row.confirmed || 0);
    const converted = Number(row.converted || 0);
    return {
      userId: row.userId,
      name: userNames.get(row.userId) || row.assignedToName || row.userId,
      assigned,
      contacted,
      confirmed,
      converted,
      conversionRate: conversionRate(converted, assigned),
      avgSpeedToLeadMinutes: averageSpeed(row.avgSpeedToLeadMinutes),
    };
  });

  return {
    range: {
      startDate: range.startDateString,
      endDate: range.endDateString,
      startAt: range.startAt,
      endExclusive: range.endExclusive,
    },
    strategy: cleanStrategy && cleanStrategy.toUpperCase() !== 'ALL' ? cleanStrategy : null,
    totals,
    employees,
  };
}

module.exports = {
  getWorkload,
  getConfirmationStats,
  resolveDateRange,
};
