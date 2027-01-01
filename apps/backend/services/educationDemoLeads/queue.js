// Confirmation queue and lead history queries for Demo Day leads.
const sharedDatabase = require('../sharedDatabase');
const { ensureTablesExist } = require('../educationDemoDayService');
const { getDistributionConfig } = require('./config');
const { getSlaCutoff } = require('./time');
const {
  actorIsSupervisor,
  assertLeadAccess,
  normalizeLeadKind,
  assertLeadId,
  createHttpError,
} = require('./access');
const {
  QUEUE_BUCKETS,
  addParam,
  bucketCondition,
  buildBaseCte,
} = require('./queueSql');

// Staff read the note as written; the attribution tag is for reports only.
function leadNote(notes) {
  return String(notes || '').replace(/\[ATTR:\s*{.*?}\]/g, '').trim() || null;
}

async function getConfirmationQueue({
  companyId,
  assignedTo = 'all',
  bucket = 'ALL',
  branchId = null,
  locationType = null,
  search = '',
  page = 1,
  limit = 25,
  actor = null,
  isSupervisor,
  prismaClient = null,
}) {
  if (!companyId) throw createHttpError(400, 'معرف الشركة مطلوب', 'COMPANY_REQUIRED');
  const bucketKey = String(bucket || 'ALL').trim().toUpperCase();
  if (!QUEUE_BUCKETS.includes(bucketKey)) {
    throw createHttpError(400, 'فلتر الطابور غير صالح', 'INVALID_BUCKET');
  }
  const supervisor = isSupervisor !== undefined ? Boolean(isSupervisor) : actorIsSupervisor(actor);
  const rawAssignedTo = String(assignedTo || 'all').trim();
  const effectiveAssignedTo = supervisor ? (rawAssignedTo || 'all') : 'me';

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  let limitNum = parseInt(limit, 10);
  if (!Number.isFinite(limitNum) || limitNum <= 0) limitNum = 25;
  limitNum = Math.min(100, limitNum);
  const offset = (pageNum - 1) * limitNum;

  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);
  const config = await getDistributionConfig(companyId, prisma);
  const firstContactMinutes = Number(config.sla?.firstContactMinutes || 0);
  const intervalMinutes = Number(config.callCycle?.intervalMinutes || 0);
  const maxCallsNoAnswer = Number(config.callCycle?.maxCallsNoAnswer || 0);
  const now = new Date();
  const cutoff = getSlaCutoff(config, firstContactMinutes, now);
  const enabledAtDate = config.sla?.enabledAt ? new Date(config.sla.enabledAt) : null;
  const slaEnabled = Boolean(config.sla?.enabled) && Boolean(cutoff) && Boolean(enabledAtDate) && !Number.isNaN(enabledAtDate.getTime());

  const base = buildBaseCte({
    companyId,
    assignedTo: effectiveAssignedTo,
    branchId: branchId ? String(branchId).trim() : null,
    locationType: locationType ? String(locationType).trim() : null,
    search: search ? String(search).trim() : '',
    actorId: actor?.id || null,
  });

  // Counts for every bucket with the same non-bucket filters (SQL aggregation).
  const countParams = [...base.params];
  const cNow = addParam(countParams, now);
  const cCutoff = slaEnabled ? addParam(countParams, cutoff) : null;
  const cEnabledAt = slaEnabled ? addParam(countParams, enabledAtDate) : null;
  const countPh = { now: cNow, cutoff: cCutoff, enabledAt: cEnabledAt, slaEnabled };
  const countsSql = `${base.sql}
    SELECT
      COUNT(*) FILTER (WHERE ${bucketCondition('ALL', '', countPh)})::int AS "ALL",
      COUNT(*) FILTER (WHERE ${bucketCondition('UNASSIGNED', '', countPh)})::int AS "UNASSIGNED",
      COUNT(*) FILTER (WHERE ${bucketCondition('NEW', '', countPh)})::int AS "NEW",
      COUNT(*) FILTER (WHERE ${bucketCondition('CALLBACK_DUE', '', countPh)})::int AS "CALLBACK_DUE",
      COUNT(*) FILTER (WHERE ${bucketCondition('SLA_BREACHED', '', countPh)})::int AS "SLA_BREACHED",
      COUNT(*) FILTER (WHERE ${bucketCondition('NO_ANSWER', '', countPh)})::int AS "NO_ANSWER",
      COUNT(*) FILTER (WHERE ${bucketCondition('CONFIRMED', '', countPh)})::int AS "CONFIRMED"
    FROM base`;
  const countRows = await prisma.$queryRawUnsafe(countsSql, ...countParams);
  const countRow = Array.isArray(countRows) ? (countRows[0] || {}) : (countRows || {});
  const counts = {};
  for (const key of QUEUE_BUCKETS) counts[key] = Number(countRow[key] || 0);

  // Items query: same base, selected bucket, ordering and SQL pagination.
  const itemParams = [...base.params];
  const iNow = addParam(itemParams, now);
  const iCutoff = slaEnabled ? addParam(itemParams, cutoff) : null;
  const iEnabledAt = slaEnabled ? addParam(itemParams, enabledAtDate) : null;
  const iInterval = addParam(itemParams, intervalMinutes);
  const iMax = addParam(itemParams, maxCallsNoAnswer);
  const iLimit = addParam(itemParams, limitNum);
  const iOffset = addParam(itemParams, offset);
  const itemPh = { now: iNow, cutoff: iCutoff, enabledAt: iEnabledAt, slaEnabled };
  const whereBucket = bucketCondition(bucketKey, 'b.', itemPh);
  const slaExpr = bucketCondition('SLA_BREACHED', 'b.', itemPh);
  const itemsSql = `${base.sql}
    SELECT
      b.*,
      br.name AS "branchName",
      ans."no_answer_count" AS "noAnswerCount",
      CASE WHEN lna."last_no_answer_at" IS NOT NULL AND ${iInterval} > 0
        THEN lna."last_no_answer_at" + (${iInterval} * INTERVAL '1 minute')
        ELSE NULL END AS "nextAllowedNoAnswerAt",
      CASE WHEN ${iMax} > 0 AND ans."no_answer_count" >= ${iMax} THEN TRUE ELSE FALSE END AS "maxNoAnswerReached",
      ${slaExpr} AS "slaBreached"
    FROM (
      SELECT
        b0.*,
        CASE
          WHEN length(RIGHT(regexp_replace(COALESCE(b0.phone, ''), '[^0-9]', '', 'g'), 10)) >= 10 THEN
            COUNT(*) OVER (PARTITION BY RIGHT(regexp_replace(COALESCE(b0.phone, ''), '[^0-9]', '', 'g'), 10))
          ELSE 1
        END::int AS "samePhoneCount"
      FROM base b0
    ) b
    LEFT JOIN "branches" br ON br.id = b."branchId" AND br."companyId" = $1
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS "no_answer_count"
      FROM "education_demo_call_logs" cl
      WHERE cl."companyId" = $1 AND cl.kind = b.kind AND cl."recordId" = b.id
        AND cl.result IN ('unreached', 'busy')
        AND cl."createdAt" > COALESCE((
          SELECT MAX(r."createdAt") FROM "education_demo_call_logs" r
          WHERE r."companyId" = $1 AND r.kind = b.kind AND r."recordId" = b.id
            AND r.result IN ('reached', 'callback')
        ), TIMESTAMP 'epoch')
    ) ans ON TRUE
    LEFT JOIN LATERAL (
      SELECT MAX(cl."createdAt") AS "last_no_answer_at"
      FROM "education_demo_call_logs" cl
      WHERE cl."companyId" = $1 AND cl.kind = b.kind AND cl."recordId" = b.id
        AND cl.result IN ('unreached', 'busy')
    ) lna ON TRUE
    WHERE ${whereBucket}
    ORDER BY
      CASE
        WHEN b."nextCallbackAt" IS NOT NULL AND b."nextCallbackAt" <= ${iNow} THEN 0
        WHEN b."firstContactAt" IS NULL THEN 1
        ELSE 2
      END ASC,
      CASE WHEN b."nextCallbackAt" IS NOT NULL AND b."nextCallbackAt" <= ${iNow}
        THEN b."nextCallbackAt" END ASC NULLS LAST,
      -- A family that has just left its number is still interested: call it before the backlog.
      CASE WHEN b."firstContactAt" IS NULL THEN b."createdAt" END DESC NULLS LAST,
      b."createdAt" ASC,
      b.id ASC
    LIMIT ${iLimit} OFFSET ${iOffset}`;
  const rawItems = await prisma.$queryRawUnsafe(itemsSql, ...itemParams);
  const items = (Array.isArray(rawItems) ? rawItems : []).map((row) => ({
    kind: row.kind,
    id: row.id,
    studentName: row.studentName || '',
    guardianName: row.guardianName || null,
    phone: row.phone || '',
    samePhoneCount: Number(row.samePhoneCount || 1),
    age: row.age ?? null,
    branchId: row.branchId || null,
    branchName: row.branchName || null,
    locationType: row.locationType || null,
    sourceChannel: row.sourceChannel || null,
    status: row.status || null,
    assignedToId: row.assignedToId || null,
    assignedToName: row.assignedToName || null,
    leadAssignedAt: row.leadAssignedAt || null,
    firstContactAt: row.firstContactAt || null,
    callAttempts: Number(row.callAttempts || 0),
    noAnswerCount: Number(row.noAnswerCount || 0),
    lastCallResult: row.lastCallResult || null,
    lastCallAttemptAt: row.lastCallAttemptAt || null,
    nextCallbackAt: row.nextCallbackAt || null,
    nextAllowedNoAnswerAt: row.nextAllowedNoAnswerAt || null,
    maxNoAnswerReached: Boolean(row.maxNoAnswerReached),
    slaBreached: Boolean(row.slaBreached),
    confirmedAt: row.confirmedAt || null,
    demoDayId: row.demoDayId || null,
    demoDayTitle: row.demoDayTitle || null,
    demoDayAt: row.demoDayAt || null,
    conversationId: row.conversationId || null,
    customerId: row.customerId || null,
    notes: leadNote(row.notes),
    createdAt: row.createdAt || null,
  }));

  return {
    items,
    total: counts[bucketKey] || 0,
    page: pageNum,
    limit: limitNum,
    counts,
    callCycle: config.callCycle,
    isSupervisor: supervisor,
  };
}

async function getLeadHistory({ companyId, kind, id, actor = null, isSupervisor, prismaClient = null }) {
  if (!companyId) throw createHttpError(400, 'معرف الشركة مطلوب', 'COMPANY_REQUIRED');
  const normalizedKind = normalizeLeadKind(kind);
  const recordId = assertLeadId(id);
  const supervisor = isSupervisor !== undefined ? Boolean(isSupervisor) : actorIsSupervisor(actor);
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);

  let lead = null;
  let sourceRequest = null;
  if (normalizedKind === 'DEMO_REQUEST') {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "id", "studentName", "guardianName", "phone", "assignedToId", "assignedToName",
              "followUpStatus" AS status, "customerId", "conversationId", "assignedDemoDayId" AS "demoDayId",
              "leadAssignedAt", "firstContactAt", "confirmedAt", "confirmedBy", "createdAt"
       FROM "education_demo_requests"
       WHERE "id" = $1 AND "companyId" = $2
       LIMIT 1`,
      recordId,
      companyId
    );
    lead = Array.isArray(rows) ? (rows[0] || null) : (rows || null);
    if (!lead) throw createHttpError(404, 'الليد غير موجود', 'NOT_FOUND');
  } else {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT a."id", a."studentName", a."guardianName", a."phone", a."assignedToId", a."assignedToName",
              a."attendanceStatus" AS status, a."customerId", a."conversationId", a."demoDayId",
              d.title AS "demoDayTitle", d."scheduledAt" AS "demoDayAt",
              a."leadAssignedAt", a."firstContactAt", a."confirmedAt", a."confirmedBy", a."createdAt"
       FROM "education_demo_attendees" a
       LEFT JOIN "education_demo_days" d ON d.id = a."demoDayId" AND d."companyId" = a."companyId"
       WHERE a."id" = $1 AND a."companyId" = $2
       LIMIT 1`,
      recordId,
      companyId
    );
    lead = Array.isArray(rows) ? (rows[0] || null) : (rows || null);
    if (!lead) throw createHttpError(404, 'الليد غير موجود', 'NOT_FOUND');
    const reqRows = await prisma.$queryRawUnsafe(
      `SELECT "id", "assignedToId", "studentName"
       FROM "education_demo_requests"
       WHERE "companyId" = $1 AND "assignedAttendeeId" = $2
       ORDER BY "createdAt" ASC
       LIMIT 1`,
      companyId,
      recordId
    );
    sourceRequest = Array.isArray(reqRows) ? (reqRows[0] || null) : (reqRows || null);
  }

  const effectiveOwner = lead.assignedToId || sourceRequest?.assignedToId || null;
  if (!supervisor) {
    assertLeadAccess({ ...lead, assignedToId: effectiveOwner }, actor);
  }

  const sourceRequestId = sourceRequest?.id || null;
  const logParams = [companyId, recordId];
  let logTarget = `"kind" = '${normalizedKind}' AND "recordId" = $2`;
  if (normalizedKind === 'DEMO_BOOKING' && sourceRequestId) {
    logParams.push(sourceRequestId);
    logTarget = `(("kind" = 'DEMO_BOOKING' AND "recordId" = $2) OR ("kind" = 'DEMO_REQUEST' AND "recordId" = $3))`;
  }
  const callLogs = await prisma.$queryRawUnsafe(
    `SELECT "id", "kind", "recordId", "userId", "userName", "channel", "result",
            "durationSeconds", "notes", "nextCallbackAt", "telephonySessionId", "createdAt"
     FROM "education_demo_call_logs"
     WHERE "companyId" = $1 AND ${logTarget}
     ORDER BY "createdAt" DESC, "id" DESC`,
    ...logParams
  );
  const assignments = await prisma.$queryRawUnsafe(
    `SELECT "id", "kind", "recordId", "fromUserId", "toUserId", "toUserName", "assignedBy",
            "strategy", "ruleName", "reason", "isActive", "assignedAt"
     FROM "education_demo_lead_assignments"
     WHERE "companyId" = $1 AND ${logTarget}
     ORDER BY "assignedAt" DESC, "id" DESC`,
    ...logParams
  );

  return {
    kind: normalizedKind,
    id: recordId,
    requestId: sourceRequestId,
    lead,
    callLogs: Array.isArray(callLogs) ? callLogs : [],
    assignments: Array.isArray(assignments) ? assignments : [],
  };
}

module.exports = {
  QUEUE_BUCKETS,
  getConfirmationQueue,
  getLeadHistory,
  escapeLike: require('./queueSql').escapeLike,
};
