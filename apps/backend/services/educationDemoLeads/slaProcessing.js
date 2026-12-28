// SLA alerts and per-company SLA pass.
const notificationService = require('../notificationService');
const socketService = require('../socketService');
const { parseCompanySettings, normalizeConfig } = require('./config');
const { upcomingEventSql } = require('./openLeads');
const { getSlaCutoff } = require('./time');
const { reassignCandidate } = require('./slaReassign');

const FRESHNESS_MS = 48 * 60 * 60 * 1000;
const MAX_REASSIGNS_PER_COMPANY = 100;
const MAX_ROWS = 500;

function tableForKind(kind) {
  return kind === 'DEMO_REQUEST' ? 'education_demo_requests' : 'education_demo_attendees';
}

function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function loadSlaCompanies(prisma) {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT "id", "settings" FROM "companies"
     WHERE "settings"::text LIKE '%demoDayLeadDistribution%' AND "settings"::text LIKE '%enabledAt%'`
  );
  const companies = [];
  for (const row of rows || []) {
    const settings = parseCompanySettings(row.settings);
    const config = normalizeConfig(settings.demoDayLeadDistribution || {});
    if (config.sla?.enabled) {
      companies.push({ companyId: row.id, config });
    }
  }
  return companies;
}

async function loadSlaCandidates(prisma, companyId, config, now) {
  const enabledAt = toDate(config.sla?.enabledAt);
  if (!enabledAt) return [];
  const freshness = new Date(now.getTime() - FRESHNESS_MS);
  const rows = await prisma.$queryRawUnsafe(
    `SELECT * FROM (
       SELECT 'DEMO_REQUEST'::text AS kind, r.id AS id, r."assignedToId" AS "assignedToId",
              r."assignedToName" AS "assignedToName", r."studentName" AS "studentName",
              r.phone AS phone, r."branchId" AS "branchId",
              COALESCE(r."locationPreference", 'ANY') AS "locationPreference",
              r."sourceChannel" AS "sourceChannel", r.age AS age, r."customerId" AS "customerId",
              COALESCE(r."leadAssignedAt", r."assignedAt") AS "leadAssignedAt",
              r."firstContactAt" AS "firstContactAt", r."slaEscalatedAt" AS "slaEscalatedAt",
              COALESCE(r."slaReassignedCount", 0) AS "slaReassignedCount",
              r."createdAt" AS "createdAt"
       FROM "education_demo_requests" r
       WHERE r."companyId" = $1
         AND r."assignedAttendeeId" IS NULL
         AND COALESCE(r."followUpStatus", 'NEW') = 'NEW'
         AND r."assignedToId" IS NOT NULL
         AND r."firstContactAt" IS NULL
         AND r."createdAt" >= $2
         AND COALESCE(r."leadAssignedAt", r."assignedAt") IS NOT NULL
         AND COALESCE(r."leadAssignedAt", r."assignedAt") >= $3
       UNION ALL
       SELECT 'DEMO_BOOKING'::text AS kind, a.id AS id, a."assignedToId" AS "assignedToId",
              a."assignedToName" AS "assignedToName", a."studentName" AS "studentName",
              a.phone AS phone, COALESCE(a."branchId", d."branchId") AS "branchId",
              COALESCE(d."locationType", 'ANY') AS "locationPreference",
              a."sourceChannel" AS "sourceChannel", a.age AS age, a."customerId" AS "customerId",
              COALESCE(a."leadAssignedAt", a."assignedAt") AS "leadAssignedAt",
              a."firstContactAt" AS "firstContactAt", a."slaEscalatedAt" AS "slaEscalatedAt",
              COALESCE(a."slaReassignedCount", 0) AS "slaReassignedCount",
              a."createdAt" AS "createdAt"
       FROM "education_demo_attendees" a
       LEFT JOIN "education_demo_days" d ON d.id = a."demoDayId" AND d."companyId" = a."companyId"
       WHERE a."companyId" = $1
         AND a."assignedToId" IS NOT NULL
         AND COALESCE(a."attendanceStatus", 'REGISTERED') = 'REGISTERED'
         AND ${upcomingEventSql('a')}
         AND a."firstContactAt" IS NULL
         AND a."createdAt" >= $2
         AND COALESCE(a."leadAssignedAt", a."assignedAt") IS NOT NULL
         AND COALESCE(a."leadAssignedAt", a."assignedAt") >= $3
     ) sub
     ORDER BY "leadAssignedAt" ASC
     LIMIT ${MAX_ROWS}`,
    companyId,
    freshness,
    enabledAt
  );
  return Array.isArray(rows) ? rows : [];
}

async function claimAlert(prisma, companyId, candidate) {
  const table = tableForKind(candidate.kind);
  const rows = await prisma.$queryRawUnsafe(
    `UPDATE "${table}"
     SET "slaEscalatedAt" = NOW(), "updatedAt" = NOW()
     WHERE "id" = $1 AND "companyId" = $2 AND "slaEscalatedAt" IS NULL AND "firstContactAt" IS NULL
     RETURNING "id", "assignedToId"`,
    candidate.id,
    companyId
  );
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows[0];
}

async function notifyPerson(companyId, userId, leadIds, title, message, supervisor = false) {
  try {
    await notificationService.createNotification({
      companyId,
      userId,
      type: 'EDUCATION_DEMO_LEAD_SLA_BREACH',
      title,
      message,
      metadata: {
        kind: 'education_demo_lead_sla_breach',
        count: leadIds.length,
        leadIds,
        ...(supervisor ? { supervisor: true } : {}),
        url: '/admin/education/demo-day?tab=confirmation',
      },
    });
  } catch (err) {
    console.warn('[DEMO-LEAD-SLA-CRON] notification failed:', err.message);
  }
}

function groupByOwner(leads) {
  const groups = new Map();
  for (const lead of leads) {
    if (!lead.assignedToId) continue;
    if (!groups.has(lead.assignedToId)) groups.set(lead.assignedToId, []);
    groups.get(lead.assignedToId).push(lead.id);
  }
  return groups;
}

// One message per person per pass, never one per lead.
async function notifyPass(companyId, config, late, moved) {
  for (const [userId, ids] of groupByOwner(late)) {
    await notifyPerson(companyId, userId, ids, `${ids.length} ليد ديمو داي بانتظار أول تواصل`,
      `عدّت ${config.sla.firstContactMinutes} دقيقة على ${ids.length} ليد من غير أول تواصل.`);
  }
  for (const [userId, ids] of groupByOwner(moved)) {
    await notifyPerson(companyId, userId, ids, `تم نقل ${ids.length} ليد ديمو داي إلى زميل`,
      'عدّت مهلة أول تواصل من غير تسجيل أي مكالمة.');
  }
  if (!config.sla.notifySupervisorOnBreach || late.length + moved.length === 0) return;
  const ids = [...late, ...moved].map((lead) => lead.id);
  const parts = [late.length && `${late.length} بانتظار أول تواصل`, moved.length && `${moved.length} اتنقلوا لموظف تاني`];
  for (const userId of config.supervisorUserIds || []) {
    await notifyPerson(companyId, userId, ids, 'ليدز ديمو داي متأخرة', `${parts.filter(Boolean).join('، ')}.`, true);
  }
}

async function processCompanySla(prisma, { companyId, config }, now) {
  const lateCutoff = getSlaCutoff(config, config.sla.firstContactMinutes, now);
  const maxReassigns = Number(config.sla.maxAutoReassigns || 0);
  const moveCutoff = Number(config.sla.autoReassignMinutes || 0) > 0 && maxReassigns > 0
    ? getSlaCutoff(config, config.sla.autoReassignMinutes, now)
    : null;
  if (!lateCutoff && !moveCutoff) return { alerts: 0, reassigned: 0 };

  const candidates = await loadSlaCandidates(prisma, companyId, config, now);
  const assignedBefore = (lead, cutoff) => Boolean(cutoff) && toDate(lead.leadAssignedAt) < cutoff;

  // Moves come first: a lead that leaves its owner now does not also warn them as late.
  const moved = [];
  const toMove = candidates
    .filter((lead) => assignedBefore(lead, moveCutoff) && Number(lead.slaReassignedCount || 0) < maxReassigns)
    .slice(0, MAX_REASSIGNS_PER_COMPANY);
  for (const lead of toMove) {
    try {
      const result = await reassignCandidate(prisma, companyId, config, lead, now);
      if (result.reassigned) moved.push(lead);
    } catch (err) {
      console.warn('[DEMO-LEAD-SLA-CRON] reassign failed:', err.message);
    }
  }

  const movedIds = new Set(moved.map((lead) => lead.id));
  const late = [];
  for (const lead of candidates) {
    if (movedIds.has(lead.id) || lead.slaEscalatedAt || !assignedBefore(lead, lateCutoff)) continue;
    try {
      const claimed = await claimAlert(prisma, companyId, lead);
      if (claimed) late.push({ id: claimed.id, assignedToId: claimed.assignedToId || lead.assignedToId });
    } catch (err) {
      console.warn('[DEMO-LEAD-SLA-CRON] alert claim failed:', err.message);
    }
  }

  await notifyPass(companyId, config, late, moved);
  if (late.length + moved.length > 0) {
    socketService.emitToCompany(companyId, 'education:demo-lead-sla-breach', {
      ids: [...late, ...moved].map((lead) => lead.id),
      count: late.length + moved.length,
      counts: { alerts: late.length, reassignments: moved.length },
    });
  }
  return { alerts: late.length, reassigned: moved.length };
}

module.exports = {
  loadSlaCompanies,
  processCompanySla,
};
