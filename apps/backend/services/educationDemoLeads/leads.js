// Lead row queries and small lead helpers.

function normalizeKind(value) {
  const upper = String(value || '').trim().toUpperCase();
  if (upper === 'DEMO_BOOKING' || upper === 'DEMO_ATTENDEE' || upper === 'ATTENDEE' || upper === 'BOOKING') {
    return 'DEMO_BOOKING';
  }
  return 'DEMO_REQUEST';
}


async function findStickyOwner(prisma, companyId, { phone, recordId = null, now = new Date(), days = 60 }) {
  const key = String(phone || '').replace(/\D/g, '').slice(-9);
  if (key.length < 5) return null;
  const since = new Date(now.getTime() - Math.max(1, Number(days) || 60) * 24 * 60 * 60 * 1000);
  const rows = await prisma.$queryRawUnsafe(
    `/* sticky_owner_lookup */
     SELECT "assignedToId" AS "userId", "assignedAtTs"
     FROM (
       SELECT "assignedToId", COALESCE("leadAssignedAt", "assignedAt", "createdAt") AS "assignedAtTs"
       FROM "education_demo_requests"
       WHERE "companyId" = $1
         AND "assignedToId" IS NOT NULL
         AND ($2::text IS NULL OR "id" <> $2)
         AND RIGHT(regexp_replace(COALESCE("phone", ''), '\\D', '', 'g'), 9) = $3
       UNION ALL
       SELECT "assignedToId", COALESCE("leadAssignedAt", "assignedAt", "createdAt") AS "assignedAtTs"
       FROM "education_demo_attendees"
       WHERE "companyId" = $1
         AND "assignedToId" IS NOT NULL
         AND ($2::text IS NULL OR "id" <> $2)
         AND RIGHT(regexp_replace(COALESCE("phone", ''), '\\D', '', 'g'), 9) = $3
     ) sub
     WHERE "assignedAtTs" >= $4
     ORDER BY "assignedAtTs" DESC
     LIMIT 1`,
    companyId,
    recordId || null,
    key,
    since
  );
  const row = Array.isArray(rows) ? rows[0] : rows;
  return row?.userId ? String(row.userId) : null;
}


async function loadLeadRecord(prisma, companyId, kind, recordId) {
  if (!recordId) return null;
  const normalizedKind = normalizeKind(kind);
  if (normalizedKind === 'DEMO_REQUEST') {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "id", "customerId", "studentName", "phone", "branchId", "locationPreference",
              "sourceChannel", "age", "followUpStatus", "assignedToId", "assignedToName",
              "assignedAttendeeId", "createdAt"
       FROM "education_demo_requests"
       WHERE "companyId" = $1 AND "id" = $2
       LIMIT 1`,
      companyId,
      recordId
    );
    if (!Array.isArray(rows)) return null;
    return rows.find((r) => String(r?.id) === String(recordId)) || null;
  }
  const rows = await prisma.$queryRawUnsafe(
    `SELECT a."id", a."customerId", a."studentName", a."phone",
            COALESCE(a."branchId", d."branchId") AS "branchId",
            a."age", a."sourceChannel", a."assignedToId", a."assignedToName",
            a."attendanceStatus", a."demoDayId", d."locationType" AS "locationType", a."createdAt"
     FROM "education_demo_attendees" a
     LEFT JOIN "education_demo_days" d ON d.id = a."demoDayId" AND d."companyId" = a."companyId"
     WHERE a."companyId" = $1 AND a."id" = $2
     LIMIT 1`,
    companyId,
    recordId
  );
  if (!Array.isArray(rows)) return null;
  return rows.find((r) => String(r?.id) === String(recordId)) || null;
}


function buildLeadFromRow(kind, recordId, row, overrides = {}) {
  const r = row || {};
  return {
    kind: normalizeKind(kind),
    recordId: recordId || r.id || null,
    id: recordId || r.id || null,
    customerId: overrides.customerId || r.customerId || null,
    branchId: overrides.branchId || r.branchId || null,
    studentName: overrides.studentName || r.studentName || '',
    phone: overrides.phone || r.phone || '',
    locationPreference: r.locationPreference || r.locationType || null,
    locationType: r.locationType || r.locationPreference || null,
    sourceChannel: r.sourceChannel || null,
    age: r.age ?? null,
    assignedToId: r.assignedToId || null,
  };
}

function applyPointerUpdate(config, result) {
  if (!result || !result.candidate) return { ...config };
  const next = {
    ...config,
    lastAssignedByBranch: { ...(config.lastAssignedByBranch || {}) },
    lastAssignedByRule: { ...(config.lastAssignedByRule || {}) },
  };
  if (result.updatePointer !== false) {
    next.lastAssignedUserId = result.candidate.id;
  }
  if (result.pointerBranchId) {
    next.lastAssignedByBranch[result.pointerBranchId] = result.candidate.id;
  }
  if (result.pointerRuleId) {
    next.lastAssignedByRule[result.pointerRuleId] = result.candidate.id;
  }
  return next;
}


module.exports = {
  normalizeKind,
  findStickyOwner,
  loadLeadRecord,
  buildLeadFromRow,
  applyPointerUpdate,
};
