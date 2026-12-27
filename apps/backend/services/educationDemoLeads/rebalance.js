// Rebalance open leads from an unavailable employee across active targets.
const sharedDatabase = require('../sharedDatabase');
const { upcomingEventSql } = require('./openLeads');
const { ensureTablesExist } = require('../educationDemoDayService');
const { getDistributionConfig, normalizeIdList } = require('./config');
const { listEligibleStaff, enrichStaffAvailability } = require('./staff');
const { applyAssignmentToRecord } = require('./assignments');
const { evaluateStaffEligibility } = require('./eligibility');
const { runWithCompanyLock } = require('./transaction');
const { queueAudit, runEffects } = require('./sideEffects');

async function rebalanceAgentLeads(companyId, fromUserId, options = {}, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const fromId = String(fromUserId || '').trim();
  if (!fromId) {
    return { reassignedCount: 0, skippedCount: 0, reason: 'invalid_from_user', fromUserId: null };
  }
  const actor = options?.actor || null;

  await ensureTablesExist(prisma);

  const outcome = await runWithCompanyLock(prisma, companyId, async (tx) => {
    const effects = [];
    const config = await getDistributionConfig(companyId, tx);
    const staffList = await listEligibleStaff(companyId, tx, { ensureTables: false });
    const staffMap = new Map(staffList.map((s) => [s.id, s]));
    const now = new Date();
    await enrichStaffAvailability({ prisma: tx, companyId, staffList, config, now, lead: null });

    let requestedTargetIds = null;
    if (Array.isArray(options?.targetUserIds)) {
      requestedTargetIds = normalizeIdList(options.targetUserIds);
    } else if (typeof options?.targetUserIds === 'string') {
      requestedTargetIds = normalizeIdList([options.targetUserIds]);
    }

    let candidateIds = null;
    if (requestedTargetIds) {
      candidateIds = requestedTargetIds;
    } else {
      const pool = new Set();
      for (const id of config.assigneeUserIds || []) pool.add(id);
      for (const list of Object.values(config.branchAssignees || {})) {
        if (Array.isArray(list)) list.forEach((id) => pool.add(id));
      }
      for (const rule of config.rules || []) {
        (rule.assigneeUserIds || []).forEach((id) => pool.add(id));
      }
      if (pool.size > 0) candidateIds = Array.from(pool);
      else candidateIds = staffList.map((s) => s.id);
    }

    const targets = normalizeIdList(candidateIds)
      .filter((id) => id !== fromId)
      .map((id) => staffMap.get(id))
      .filter(Boolean);

    const [fromRequests, fromBookings] = await Promise.all([
      tx.$queryRawUnsafe(
        `SELECT "id", "customerId", "studentName", "phone", "branchId", "locationPreference",
                "sourceChannel", "age", "assignedToId"
         FROM "education_demo_requests"
         WHERE "companyId" = $1 AND "assignedToId" = $2
           AND "assignedAttendeeId" IS NULL
           AND COALESCE("followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED')
         ORDER BY "createdAt" ASC`,
        companyId,
        fromId
      ),
      tx.$queryRawUnsafe(
        `SELECT a."id", a."customerId", a."studentName", a."phone",
                COALESCE(a."branchId", d."branchId") AS "branchId",
                a."age", a."sourceChannel", a."assignedToId",
                COALESCE(d."locationType", 'ANY') AS "locationPreference"
         FROM "education_demo_attendees" a
         LEFT JOIN "education_demo_days" d ON d.id = a."demoDayId" AND d."companyId" = a."companyId"
         WHERE a."companyId" = $1 AND a."assignedToId" = $2
           AND COALESCE(a."attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')
           AND ${upcomingEventSql('a')}
         ORDER BY a."createdAt" ASC`,
        companyId,
        fromId
      ),
    ]);

    const leads = [
      ...(fromRequests || []).map((r) => ({ ...r, kind: 'DEMO_REQUEST' })),
      ...(fromBookings || []).map((b) => ({ ...b, kind: 'DEMO_BOOKING' })),
    ];

    if (targets.length === 0) {
      return {
        result: {
          reassignedCount: 0,
          skippedCount: leads.length,
          reason: 'no_targets',
          fromUserId: fromId,
          targetUserIds: [],
        },
        effects,
      };
    }

    const assignments = [];
    let skippedCount = 0;

    for (const item of leads) {
      const eligibleTargets = targets.filter((staff) => evaluateStaffEligibility(staff, {
        config,
        rule: null,
        now,
        dailyCounts: null,
        excludeUserIds: new Set([fromId]),
        poolIds: null,
      }).eligible);

      if (eligibleTargets.length === 0) {
        skippedCount += 1;
        continue;
      }

      let chosen = eligibleTargets[0];
      for (const target of eligibleTargets.slice(1)) {
        if (Number(target.activeLoad || 0) < Number(chosen.activeLoad || 0)) chosen = target;
      }
      const applied = await applyAssignmentToRecord({
        companyId,
        kind: item.kind,
        recordId: item.id,
        customerId: item.customerId || null,
        assignee: chosen,
        syncCustomerOwner: config.syncCustomerOwner,
        notifyAssignee: config.notifyAssignee,
        studentName: item.studentName,
        phone: item.phone,
        prismaClient: tx,
        actor: actor || { name: 'REBALANCE' },
        strategy: 'REBALANCE',
        ruleName: null,
        reason: `REBALANCE_FROM_${fromId}`,
        fromUserId: fromId,
        sideEffects: effects,
      });
      chosen.activeLoad = Number(chosen.activeLoad || 0) + 1;
      chosen.dailyAssignedCount = Number(chosen.dailyAssignedCount || 0) + 1;
      assignments.push({
        kind: item.kind,
        recordId: item.id,
        assignedToId: chosen.id,
        assignedToName: chosen.name,
        assignmentId: applied.assignmentId,
        fromUserId: fromId,
      });
    }

    queueAudit(effects, {
      companyId,
      action: 'REBALANCE_DEMO_LEADS',
      actor,
      entityId: fromId,
      description: `إعادة موازنة ${assignments.length} ليد من ${fromId} على ${targets.length} مندوب`,
      details: {
        fromUserId: fromId,
        targetUserIds: targets.map((t) => t.id),
        reassignedCount: assignments.length,
        skippedCount,
      },
    });

    return {
      result: {
        reassignedCount: assignments.length,
        skippedCount,
        fromUserId: fromId,
        targetUserIds: targets.map((t) => t.id),
        assignments,
      },
      effects,
    };
  });

  await runEffects(outcome.effects);
  return outcome.result;
}


module.exports = { rebalanceAgentLeads };
