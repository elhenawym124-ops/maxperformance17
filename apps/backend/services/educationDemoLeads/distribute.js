// On-demand distribution of all unassigned Demo Day leads.
const sharedDatabase = require('../sharedDatabase');
const { upcomingEventSql } = require('./openLeads');
const { ensureTablesExist } = require('../educationDemoDayService');
const { getDistributionConfig, saveDistributionConfig } = require('./config');
const { listEligibleStaff, enrichStaffAvailability } = require('./staff');
const { resolveCandidateForLead } = require('./picking');
const { applyAssignmentToRecord } = require('./assignments');
const { applyPointerUpdate } = require('./leads');
const { runWithCompanyLock } = require('./transaction');
const { queueSupervisorUnassignedAlert, runEffects } = require('./sideEffects');

function hasDistributionPool(config) {
  return (
    (config.assigneeUserIds || []).length > 0 ||
    Object.values(config.branchAssignees || {}).some((list) => Array.isArray(list) && list.length > 0) ||
    (config.rules || []).some((rule) => Array.isArray(rule.assigneeUserIds) && rule.assigneeUserIds.length > 0) ||
    (config.eligibleRoles || []).length > 0 ||
    (config.fallbackMode === 'SUPERVISOR' && (config.supervisorUserIds || []).length > 0)
  );
}

async function distributeUnassignedLeads(companyId, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);

  const outcome = await runWithCompanyLock(prisma, companyId, async (tx) => {
    const effects = [];
    const config = await getDistributionConfig(companyId, tx);
    const staffList = await listEligibleStaff(companyId, tx, { ensureTables: false });

    if (!hasDistributionPool(config)) {
      return { result: { distributedCount: 0, skippedCount: 0, reason: 'no_candidates' }, effects };
    }

    const [openRequests, openBookings] = await Promise.all([
      tx.$queryRawUnsafe(
        `SELECT id, "customerId", "branchId", "studentName", phone, "locationPreference", "sourceChannel", age
         FROM "education_demo_requests"
         WHERE "companyId" = $1
           AND "assignedAttendeeId" IS NULL
           AND "assignedToId" IS NULL
           AND COALESCE("followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED')
         ORDER BY "createdAt" ASC
         LIMIT 200`,
        companyId
      ),
      tx.$queryRawUnsafe(
        `SELECT a.id, a."customerId", COALESCE(a."branchId", d."branchId") AS "branchId",
                a."studentName", a.phone, a.age, a."sourceChannel",
                COALESCE(d."locationType", 'ANY') AS "locationPreference"
         FROM "education_demo_attendees" a
         LEFT JOIN "education_demo_days" d ON d.id = a."demoDayId" AND d."companyId" = a."companyId"
         WHERE a."companyId" = $1
           AND a."assignedToId" IS NULL
           AND COALESCE(a."attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')
           AND ${upcomingEventSql('a')}
         ORDER BY a."createdAt" ASC
         LIMIT 200`,
        companyId
      ),
    ]);

    const queue = [
      ...(openRequests || []).map((r) => ({ ...r, kind: 'DEMO_REQUEST' })),
      ...(openBookings || []).map((b) => ({ ...b, kind: 'DEMO_BOOKING' })),
    ];
    if (queue.length === 0) {
      return { result: { distributedCount: 0, skippedCount: 0 }, effects };
    }

    const now = new Date();
    await enrichStaffAvailability({ prisma: tx, companyId, staffList, config, now, lead: null });

    let workingConfig = {
      ...config,
      lastAssignedByBranch: { ...(config.lastAssignedByBranch || {}) },
      lastAssignedByRule: { ...(config.lastAssignedByRule || {}) },
    };
    let distributedCount = 0;
    let skippedCount = 0;

    for (const item of queue) {
      const lead = {
        ...item,
        recordId: item.id,
        locationPreference: item.locationPreference || null,
        locationType: item.locationPreference || null,
        sourceChannel: item.sourceChannel || null,
        age: item.age ?? null,
        assignedToId: null,
      };
      const result = await resolveCandidateForLead({
        prisma: tx,
        companyId,
        config: workingConfig,
        staffList,
        lead,
        branchId: item.branchId || null,
        now: new Date(),
        excludeUserIds: [],
      });
      if (!result.candidate) {
        skippedCount += 1;
        queueSupervisorUnassignedAlert(effects, {
          companyId,
          config: workingConfig,
          lead,
          reason: result.reason || 'no_candidates',
        });
        continue;
      }

      const candidate = result.candidate;
      await applyAssignmentToRecord({
        companyId,
        kind: item.kind,
        recordId: item.id,
        customerId: item.customerId || null,
        assignee: candidate,
        syncCustomerOwner: workingConfig.syncCustomerOwner,
        notifyAssignee: workingConfig.notifyAssignee,
        studentName: item.studentName,
        phone: item.phone,
        prismaClient: tx,
        actor: { name: 'AUTO_DISTRIBUTION' },
        strategy: result.strategy,
        ruleName: result.ruleName,
        reason: result.reason || 'auto_distribution',
        fromUserId: null,
        sideEffects: effects,
      });

      candidate.activeLoad = Number(candidate.activeLoad || 0) + 1;
      candidate.dailyAssignedCount = Number(candidate.dailyAssignedCount || 0) + 1;
      workingConfig = applyPointerUpdate(workingConfig, result);
      distributedCount += 1;
    }

    if (distributedCount > 0) {
      await saveDistributionConfig(companyId, workingConfig, tx);
    }

    return { result: { distributedCount, skippedCount }, effects };
  });

  await runEffects(outcome.effects);
  return outcome.result;
}


module.exports = { distributeUnassignedLeads, hasDistributionPool };
