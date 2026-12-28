// SLA auto-reassignment inside the company transaction lock.
const { listEligibleStaff, enrichStaffAvailability } = require('./staff');
const { resolveCandidateForLead } = require('./picking');
const { applyAssignmentToRecord } = require('./assignments');
const { buildLeadFromRow } = require('./leads');
const { runWithCompanyLock } = require('./transaction');
const { queueAudit, runEffects } = require('./sideEffects');
const { upcomingEventSql } = require('./openLeads');

function tableForKind(kind) {
  return kind === 'DEMO_REQUEST' ? 'education_demo_requests' : 'education_demo_attendees';
}

async function lockUncontactedLead(tx, companyId, candidate) {
  if (candidate.kind === 'DEMO_REQUEST') {
    const rows = await tx.$queryRawUnsafe(
      `SELECT * FROM "education_demo_requests"
       WHERE "id" = $1 AND "companyId" = $2
         AND "assignedToId" IS NOT NULL
         AND "assignedAttendeeId" IS NULL
         AND COALESCE("followUpStatus", 'NEW') = 'NEW'
         AND "firstContactAt" IS NULL
       FOR UPDATE`,
      candidate.id,
      companyId
    );
    return Array.isArray(rows) ? (rows[0] || null) : null;
  }
  const rows = await tx.$queryRawUnsafe(
    `SELECT a.* FROM "education_demo_attendees" a
     WHERE a."id" = $1 AND a."companyId" = $2
       AND a."assignedToId" IS NOT NULL
       AND COALESCE(a."attendanceStatus", 'REGISTERED') = 'REGISTERED'
       AND a."firstContactAt" IS NULL
       AND ${upcomingEventSql('a')}
     FOR UPDATE`,
    candidate.id,
    companyId
  );
  return Array.isArray(rows) ? (rows[0] || null) : null;
}

async function reassignCandidate(prisma, companyId, config, candidate, now) {
  const maxReassigns = Number(config.sla?.maxAutoReassigns || 0);
  if (maxReassigns <= 0) return { reassigned: false, effects: [] };
  const outcome = await runWithCompanyLock(prisma, companyId, async (tx) => {
    const effects = [];
    const locked = await lockUncontactedLead(tx, companyId, candidate);
    if (!locked) return { result: { reassigned: false, effects }, effects };
    if (String(locked.assignedToId || '') !== String(candidate.assignedToId || '')) {
      return { result: { reassigned: false, effects }, effects };
    }
    if (Number(locked.slaReassignedCount || 0) >= maxReassigns) {
      return { result: { reassigned: false, effects }, effects };
    }
    const staffList = await listEligibleStaff(companyId, tx, { ensureTables: false, now });
    const baseLead = buildLeadFromRow(candidate.kind, candidate.id, locked);
    const lead = {
      ...baseLead,
      branchId: baseLead.branchId || candidate.branchId || null,
      locationPreference: baseLead.locationPreference || candidate.locationPreference || null,
      locationType: baseLead.locationType || candidate.locationPreference || null,
      sourceChannel: baseLead.sourceChannel || candidate.sourceChannel || null,
      age: baseLead.age ?? candidate.age ?? null,
    };
    await enrichStaffAvailability({ prisma: tx, companyId, staffList, config, now, lead });
    const pick = await resolveCandidateForLead({
      prisma: tx,
      companyId,
      config,
      staffList,
      lead,
      branchId: lead.branchId,
      now,
      excludeUserIds: [locked.assignedToId],
    });
    if (!pick?.candidate) return { result: { reassigned: false, effects }, effects };

    await applyAssignmentToRecord({
      companyId,
      kind: candidate.kind,
      recordId: candidate.id,
      customerId: locked.customerId || candidate.customerId || null,
      assignee: pick.candidate,
      syncCustomerOwner: config.syncCustomerOwner,
      notifyAssignee: config.notifyAssignee,
      studentName: locked.studentName || candidate.studentName || '',
      phone: locked.phone || candidate.phone || '',
      prismaClient: tx,
      actor: { name: 'SLA_AUTO_REASSIGN' },
      strategy: 'SLA_AUTO_REASSIGN',
      ruleName: pick.ruleName || null,
      reason: 'SLA_AUTO_REASSIGN',
      fromUserId: locked.assignedToId,
      sideEffects: effects,
    });
    const table = tableForKind(candidate.kind);
    const nextCount = Number(locked.slaReassignedCount || 0) + 1;
    await tx.$executeRawUnsafe(
      `UPDATE "${table}"
       SET "slaReassignedCount" = COALESCE("slaReassignedCount", 0) + 1,
           "slaEscalatedAt" = NULL,
           "updatedAt" = NOW()
       WHERE "id" = $1 AND "companyId" = $2`,
      candidate.id,
      companyId
    );
    queueAudit(effects, {
      companyId,
      action: 'SLA_REASSIGN_DEMO_LEAD',
      actor: { name: 'SLA_AUTO_REASSIGN' },
      entityId: candidate.id,
      entityName: locked.studentName || null,
      description: 'إعادة توزيع تلقائي لليد ديمو داي متجاوز SLA',
      details: {
        kind: candidate.kind,
        fromUserId: locked.assignedToId,
        toUserId: pick.candidate.id,
        slaReassignedCount: nextCount,
      },
    });
    return {
      result: {
        reassigned: true,
        toUserId: pick.candidate.id,
        effects,
      },
      effects,
    };
  });
  await runEffects(outcome.effects);
  return outcome.result;
}


module.exports = { reassignCandidate };
