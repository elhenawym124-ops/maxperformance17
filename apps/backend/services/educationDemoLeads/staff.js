// Eligible staff listing and availability enrichment.
const sharedDatabase = require('../sharedDatabase');
const { upcomingEventSql } = require('./openLeads');
const { ensureTablesExist } = require('../educationDemoDayService');
const { DEFAULT_TIMEZONE, EXCLUDED_STAFF_ROLES } = require('./constants');
const { getDayStartInTimeZone, isTimeWithinWindow, isWithinWorkingHours } = require('./time');

function formatUserDisplayName(user) {
  if (!user) return '';
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || user.email || 'موظف';
}

function safeIsUserOnline(userId) {
  try {
    const socketService = require('../socketService');
    if (socketService && typeof socketService.isUserOnline === 'function') {
      return Boolean(socketService.isUserOnline(userId));
    }
  } catch (_) {}
  return false;
}


async function listEligibleStaff(companyId, prismaClient = null, options = {}) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const byId = new Map();

  if (prisma.userCompany?.findMany) {
    const memberships = await prisma.userCompany.findMany({
      where: { companyId, isActive: true },
      select: {
        role: true,
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            role: true,
            isActive: true,
            availability: true,
            timezone: true,
          },
        },
      },
    });

    for (const m of memberships || []) {
      const u = m?.user;
      if (!u || u.isActive === false) continue;
      const effectiveRole = String(m.role || u.role || 'AGENT').toUpperCase();
      if (EXCLUDED_STAFF_ROLES.has(effectiveRole)) continue;
      byId.set(u.id, {
        id: u.id,
        name: formatUserDisplayName(u),
        email: u.email || null,
        role: effectiveRole,
        activeLoad: 0,
        dailyAssignedCount: 0,
        availability: u.availability || 'available',
        timezone: u.timezone || DEFAULT_TIMEZONE,
        online: safeIsUserOnline(u.id),
      });
    }
  }

  if (prisma.user?.findMany) {
    const directUsers = await prisma.user.findMany({
      where: { companyId, isActive: true },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        role: true,
        availability: true,
        timezone: true,
      },
    });

    for (const u of directUsers || []) {
      const role = String(u.role || 'AGENT').toUpperCase();
      if (EXCLUDED_STAFF_ROLES.has(role) || byId.has(u.id)) continue;
      byId.set(u.id, {
        id: u.id,
        name: formatUserDisplayName(u),
        email: u.email || null,
        role,
        activeLoad: 0,
        dailyAssignedCount: 0,
        availability: u.availability || 'available',
        timezone: u.timezone || DEFAULT_TIMEZONE,
        online: safeIsUserOnline(u.id),
      });
    }
  }

  if (byId.size > 0 && prisma.$queryRawUnsafe) {
    if (options.ensureTables !== false) await ensureTablesExist(prisma);
    const loadRows = await prisma.$queryRawUnsafe(
      `SELECT "assignedToId" AS "userId", COUNT(*)::int AS cnt
       FROM (
         SELECT "assignedToId" FROM "education_demo_requests"
         WHERE "companyId" = $1
           AND "assignedToId" IS NOT NULL
           AND "assignedAttendeeId" IS NULL
           AND COALESCE("followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED')
         UNION ALL
         SELECT "assignedToId" FROM "education_demo_attendees"
         WHERE "companyId" = $1
           AND "assignedToId" IS NOT NULL
           AND COALESCE("attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')
           AND ${upcomingEventSql('"education_demo_attendees"')}
       ) sub
       GROUP BY "assignedToId"`,
      companyId
    );

    for (const row of loadRows || []) {
      const entry = byId.get(row.userId);
      if (entry) entry.activeLoad = Number(row.cnt || 0);
    }

    const now = options.now || new Date();
    const dayStart = getDayStartInTimeZone(now, options.timezone || DEFAULT_TIMEZONE);
    const dailyRows = await prisma.$queryRawUnsafe(
      `SELECT "assignedToId" AS "userId", COUNT(*)::int AS cnt
       FROM (
         SELECT "assignedToId", COALESCE("leadAssignedAt", "assignedAt", "createdAt") AS "assignedTs"
         FROM "education_demo_requests"
         WHERE "companyId" = $1 AND "assignedToId" IS NOT NULL AND "assignedAttendeeId" IS NULL
         UNION ALL
         SELECT "assignedToId", COALESCE("leadAssignedAt", "assignedAt", "createdAt") AS "assignedTs"
         FROM "education_demo_attendees"
         WHERE "companyId" = $1 AND "assignedToId" IS NOT NULL
       ) sub
       WHERE "assignedTs" >= $2
       GROUP BY "assignedToId"`,
      companyId,
      dayStart
    );

    for (const row of dailyRows || []) {
      const entry = byId.get(row.userId);
      if (entry) entry.dailyAssignedCount = Number(row.cnt || 0);
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}


async function enrichStaffAvailability({ prisma, companyId, staffList, config, now = new Date(), lead = null }) {
  const wh = config.workingHours || { enabled: false };
  let shiftResolver = null;
  if (config.respectHrShifts) {
    try {
      shiftResolver = require('../hr/shiftAssignmentResolver');
    } catch (_) {
      shiftResolver = null;
    }
  }
  for (const staff of staffList || []) {
    const tz = staff.timezone || wh.timezone || DEFAULT_TIMEZONE;
    if (wh.enabled) staff.withinWorkingHours = isWithinWorkingHours(wh, now, tz);
    else staff.withinWorkingHours = true;

    if (config.respectHrShifts) {
      if (!shiftResolver || typeof shiftResolver.getEffectiveShiftForDate !== 'function') {
        staff.onShift = false;
        continue;
      }
      const shift = await shiftResolver.getEffectiveShiftForDate(prisma, companyId, staff.id, now, tz);
      staff.onShift = Boolean(shift) && isTimeWithinWindow(now, tz, shift.startTime, shift.endTime);
    } else if (staff.onShift === undefined) {
      staff.onShift = true;
    }
  }
  return staffList;
}


module.exports = {
  formatUserDisplayName,
  safeIsUserOnline,
  listEligibleStaff,
  enrichStaffAvailability,
};
