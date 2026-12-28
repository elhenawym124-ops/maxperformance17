// Auto-assignment of a single incoming Demo Day lead.
const sharedDatabase = require('../sharedDatabase');
const { ensureTablesExist } = require('../educationDemoDayService');
const { getDistributionConfig, saveDistributionConfig } = require('./config');
const { listEligibleStaff, enrichStaffAvailability } = require('./staff');
const { resolveCandidateForLead } = require('./picking');
const { applyAssignmentToRecord } = require('./assignments');
const { normalizeKind, loadLeadRecord, buildLeadFromRow, applyPointerUpdate } = require('./leads');
const { runWithCompanyLock } = require('./transaction');
const { queueAudit, queueSupervisorUnassignedAlert, runEffects } = require('./sideEffects');

async function autoAssignDemoLead({
  companyId,
  kind,
  recordId,
  customerId = null,
  branchId = null,
  studentName = '',
  phone = '',
  force = false,
  excludeUserIds = [],
  actor = null,
  prismaClient = null,
}) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const initialConfig = await getDistributionConfig(companyId, prisma);
  if (!force && !initialConfig.enabled) {
    return { assigned: false, reason: 'disabled' };
  }
  await ensureTablesExist(prisma);

  const outcome = await runWithCompanyLock(prisma, companyId, async (tx) => {
    const effects = [];
    const config = await getDistributionConfig(companyId, tx);
    if (!force && !config.enabled) {
      return { result: { assigned: false, reason: 'disabled' }, effects };
    }

    const normalizedKind = normalizeKind(kind);
    const row = await loadLeadRecord(tx, companyId, normalizedKind, recordId);
    const lead = buildLeadFromRow(normalizedKind, recordId, row, {
      customerId,
      branchId,
      studentName,
      phone,
    });
    if (!row) {
      // Keep the legacy update behavior scoped by companyId; unknown/foreign records are not assigned.
      return { result: { assigned: false, reason: 'not_found' }, effects };
    }

    const now = new Date();
    const staffList = await listEligibleStaff(companyId, tx, { ensureTables: false, now });
    await enrichStaffAvailability({ prisma: tx, companyId, staffList, config, now, lead });

    const result = await resolveCandidateForLead({
      prisma: tx,
      companyId,
      config,
      staffList,
      lead,
      branchId: lead.branchId,
      now,
      excludeUserIds: Array.isArray(excludeUserIds) ? excludeUserIds : [],
    });

    if (!result.candidate) {
      queueSupervisorUnassignedAlert(effects, {
        companyId,
        config,
        lead,
        reason: result.reason || 'no_candidates',
      });
      return {
        result: {
          assigned: false,
          reason: result.reason || 'no_candidates',
          fallbackMode: config.fallbackMode,
          fallback: result.fallback || null,
          strategy: result.strategy || config.strategy,
        },
        effects,
      };
    }

    const candidate = result.candidate;
    const applied = await applyAssignmentToRecord({
      companyId,
      kind: normalizedKind,
      recordId,
      customerId: lead.customerId,
      assignee: candidate,
      syncCustomerOwner: config.syncCustomerOwner,
      notifyAssignee: config.notifyAssignee,
      studentName: lead.studentName,
      phone: lead.phone,
      prismaClient: tx,
      actor: actor || { name: 'AUTO_DISTRIBUTION' },
      strategy: result.strategy,
      ruleName: result.ruleName,
      reason: result.reason || 'auto_distribution',
      fromUserId: lead.assignedToId || null,
      sideEffects: effects,
    });

    const nextConfig = applyPointerUpdate(config, result);
    await saveDistributionConfig(companyId, nextConfig, tx);

    queueAudit(effects, {
      companyId,
      action: 'ASSIGN_DEMO_LEAD',
      actor: actor || { name: 'AUTO_DISTRIBUTION' },
      entityId: recordId,
      entityName: lead.studentName || null,
      description: `إسناد ليد ديمو داي إلى ${candidate.name}`,
      details: {
        kind: normalizedKind,
        recordId,
        assignedToId: candidate.id,
        assignedToName: candidate.name,
        strategy: result.strategy,
        ruleName: result.ruleName || null,
        fallback: result.fallback || null,
        source: force ? 'auto_force' : 'auto',
      },
    });

    return {
      result: {
        assigned: true,
        assignedToId: candidate.id,
        assignedToName: candidate.name,
        assignmentId: applied.assignmentId,
        strategy: result.strategy,
        ruleName: result.ruleName || null,
        fallback: result.fallback || null,
        kind: normalizedKind,
        recordId,
      },
      effects,
    };
  });

  await runEffects(outcome.effects);
  return outcome.result;
}


module.exports = { autoAssignDemoLead };
