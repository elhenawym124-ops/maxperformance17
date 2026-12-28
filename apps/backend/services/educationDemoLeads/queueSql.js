// SQL builders for the Demo Day confirmation queue.

const { upcomingEventSql } = require('./openLeads');

const QUEUE_BUCKETS = Object.freeze([
  'ALL',
  'UNASSIGNED',
  'NEW',
  'CALLBACK_DUE',
  'SLA_BREACHED',
  'NO_ANSWER',
  'CONFIRMED',
]);

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

function addParam(params, value) {
  params.push(value);
  return `$${params.length}`;
}

function bucketCondition(bucket, prefix, placeholders) {
  const col = (name) => `${prefix}"${name}"`;
  const notConfirmed = `${prefix}"status" IN ('NEW', 'REGISTERED')`;
  switch (bucket) {
    case 'UNASSIGNED':
      return `${col('assignedToId')} IS NULL`;
    case 'NEW':
      return `${notConfirmed} AND ${col('firstContactAt')} IS NULL`;
    case 'ALL':
      return notConfirmed;
    case 'CALLBACK_DUE':
      return `${col('nextCallbackAt')} IS NOT NULL AND ${col('nextCallbackAt')} <= ${placeholders.now}`;
    case 'SLA_BREACHED':
      if (!placeholders.slaEnabled || !placeholders.enabledAt) return 'FALSE';
      return `(${notConfirmed} AND ${col('assignedToId')} IS NOT NULL AND ${col('firstContactAt')} IS NULL ` +
        `AND ${col('leadAssignedAt')} IS NOT NULL AND ${col('leadAssignedAt')} < ${placeholders.cutoff} ` +
        `AND ${col('leadAssignedAt')} >= ${placeholders.enabledAt})`;
    case 'NO_ANSWER':
      return `${notConfirmed} AND ${col('lastCallResult')} IN ('unreached', 'busy')`;
    case 'CONFIRMED':
      return `${col('status')} IN ('PHONE_CONFIRMED', 'CONFIRMED')`;
    default:
      return 'TRUE';
  }
}

function buildBaseCte({ companyId, assignedTo, branchId, locationType, search, actorId }) {
  const params = [companyId];
  const reqConditions = [
    'r."companyId" = $1',
    'r."assignedAttendeeId" IS NULL',
    "COALESCE(r.\"followUpStatus\", 'NEW') IN ('NEW', 'PHONE_CONFIRMED')",
  ];
  const attConditions = [
    'a."companyId" = $1',
    "COALESCE(a.\"attendanceStatus\", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')",
    upcomingEventSql('a'),
  ];

  if (assignedTo === 'unassigned') {
    reqConditions.push('r."assignedToId" IS NULL');
    attConditions.push('a."assignedToId" IS NULL');
  } else if (assignedTo === 'me') {
    const p = addParam(params, actorId || '');
    reqConditions.push(`r."assignedToId" = ${p}`);
    attConditions.push(`a."assignedToId" = ${p}`);
  } else if (assignedTo && assignedTo !== 'all') {
    const p = addParam(params, assignedTo);
    reqConditions.push(`r."assignedToId" = ${p}`);
    attConditions.push(`a."assignedToId" = ${p}`);
  }

  if (branchId) {
    const p = addParam(params, branchId);
    reqConditions.push(`r."branchId" = ${p}`);
    attConditions.push(`COALESCE(a."branchId", d."branchId") = ${p}`);
  }
  if (locationType) {
    const p = addParam(params, locationType);
    reqConditions.push(`UPPER(COALESCE(r."locationPreference", 'ANY')) = UPPER(${p})`);
    attConditions.push(`UPPER(COALESCE(d."locationType", 'ANY')) = UPPER(${p})`);
  }
  if (search) {
    const p = addParam(params, `%${escapeLike(search)}%`);
    reqConditions.push(`(COALESCE(r."studentName", '') ILIKE ${p} ESCAPE '\\' ` +
      `OR COALESCE(r."guardianName", '') ILIKE ${p} ESCAPE '\\' ` +
      `OR COALESCE(r.phone, '') ILIKE ${p} ESCAPE '\\')`);
    attConditions.push(`(COALESCE(a."studentName", '') ILIKE ${p} ESCAPE '\\' ` +
      `OR COALESCE(a."guardianName", '') ILIKE ${p} ESCAPE '\\' ` +
      `OR COALESCE(a.phone, '') ILIKE ${p} ESCAPE '\\')`);
  }

  const sql = `WITH base AS (
    SELECT
      'DEMO_REQUEST'::text AS kind,
      r.id AS id,
      r."studentName" AS "studentName",
      r."guardianName" AS "guardianName",
      r.phone AS phone,
      r.age AS age,
      r."branchId" AS "branchId",
      COALESCE(r."locationPreference", 'ANY') AS "locationType",
      r."sourceChannel" AS "sourceChannel",
      COALESCE(r."followUpStatus", 'NEW') AS status,
      r."assignedToId" AS "assignedToId",
      r."assignedToName" AS "assignedToName",
      COALESCE(r."leadAssignedAt", r."assignedAt") AS "leadAssignedAt",
      r."firstContactAt" AS "firstContactAt",
      COALESCE(r."callAttempts", 0) AS "callAttempts",
      r."lastCallResult" AS "lastCallResult",
      r."lastCallAttemptAt" AS "lastCallAttemptAt",
      r."nextCallbackAt" AS "nextCallbackAt",
      r."confirmedAt" AS "confirmedAt",
      r."customerId" AS "customerId",
      r."conversationId" AS "conversationId",
      r.notes AS notes,
      NULL::text AS "demoDayId",
      NULL::text AS "demoDayTitle",
      NULL::timestamptz AS "demoDayAt",
      r."createdAt" AS "createdAt"
    FROM "education_demo_requests" r
    WHERE ${reqConditions.join(' AND ')}
    UNION ALL
    SELECT
      'DEMO_BOOKING'::text AS kind,
      a.id AS id,
      a."studentName" AS "studentName",
      a."guardianName" AS "guardianName",
      a.phone AS phone,
      a.age AS age,
      COALESCE(a."branchId", d."branchId") AS "branchId",
      COALESCE(d."locationType", 'ANY') AS "locationType",
      a."sourceChannel" AS "sourceChannel",
      COALESCE(a."attendanceStatus", 'REGISTERED') AS status,
      a."assignedToId" AS "assignedToId",
      a."assignedToName" AS "assignedToName",
      COALESCE(a."leadAssignedAt", a."assignedAt") AS "leadAssignedAt",
      a."firstContactAt" AS "firstContactAt",
      COALESCE(a."callAttempts", 0) AS "callAttempts",
      a."lastCallResult" AS "lastCallResult",
      a."lastCallAttemptAt" AS "lastCallAttemptAt",
      a."nextCallbackAt" AS "nextCallbackAt",
      a."confirmedAt" AS "confirmedAt",
      a."customerId" AS "customerId",
      a."conversationId" AS "conversationId",
      a.notes AS notes,
      a."demoDayId" AS "demoDayId",
      d.title AS "demoDayTitle",
      d."scheduledAt" AT TIME ZONE 'UTC' AS "demoDayAt",
      a."createdAt" AT TIME ZONE 'UTC' AS "createdAt"
    FROM "education_demo_attendees" a
    LEFT JOIN "education_demo_days" d ON d.id = a."demoDayId" AND d."companyId" = a."companyId"
    WHERE ${attConditions.join(' AND ')}
  )`;
  return { sql, params };
}

module.exports = {
  QUEUE_BUCKETS,
  escapeLike,
  addParam,
  bucketCondition,
  buildBaseCte,
};
