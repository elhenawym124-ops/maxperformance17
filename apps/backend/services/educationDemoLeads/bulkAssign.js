// Bulk assignment of up to 100 Demo Day leads (manual target or automatic).
const sharedDatabase = require('../sharedDatabase');
const { ensureTablesExist } = require('../educationDemoDayService');
const { MAX_BULK_ASSIGN } = require('./constants');
const { getDistributionConfig, saveDistributionConfig, normalizeIdList } = require('./config');
const { listEligibleStaff, enrichStaffAvailability } = require('./staff');
const { resolveCandidateForLead } = require('./picking');
const { applyAssignmentToRecord } = require('./assignments');
const { normalizeKind, loadLeadRecord, buildLeadFromRow, applyPointerUpdate } = require('./leads');
const { runWithCompanyLock } = require('./transaction');
const { queueBulkAssignedEffects, queueAudit, runEffects } = require('./sideEffects');

async function bulkAssignLeads(companyId, items = [], targetUserId = null, actor = null, prismaClient = null, options = {}) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  if (!Array.isArray(items)) {
    const err = new Error('items must be an array');
    err.code = 'INVALID_ITEMS';
    throw err;
  }
  if (items.length > MAX_BULK_ASSIGN) {
    const err = new Error(`Cannot assign more than ${MAX_BULK_ASSIGN} leads in one request`);
    err.code = 'BULK_ASSIGN_LIMIT';
    throw err;
  }

  const normalizedItems = [];
  const seen = new Set();
  const skipped = [];
  for (const raw of items) {
    const item = typeof raw === 'string' ? { id: raw } : (raw && typeof raw === 'object' ? raw : {});
    const kind = normalizeKind(item.kind || item.type);
    const recordId = String(item.recordId || item.id || '').trim();
    if (!recordId) {
      skipped.push({ kind, recordId: null, reason: 'invalid_item' });
      continue;
    }
    const key = `${kind}:${recordId}`;
    if (seen.has(key)) {
      skipped.push({ kind, recordId, reason: 'duplicate' });
      continue;
    }
    seen.add(key);
    normalizedItems.push({ kind, recordId });
  }

  await ensureTablesExist(prisma);

  const outcome = await runWithCompanyLock(prisma, companyId, async (tx) => {
    const effects = [];
    const config = await getDistributionConfig(companyId, tx);
    const staffList = await listEligibleStaff(companyId, tx, { ensureTables: false });
    let targetUser = null;
    if (targetUserId) {
      targetUser = staffList.find((s) => s.id === String(targetUserId)) || null;
      if (!targetUser) {
        return {
          result: {
            assignedCount: 0,
            skippedCount: skipped.length + normalizedItems.length,
            skipped: [
              ...skipped,
              ...normalizedItems.map((it) => ({ ...it, reason: 'invalid_assignee' })),
            ],
            assignments: [],
            targetUserId: String(targetUserId),
            reason: 'invalid_assignee',
          },
          effects,
        };
      }
    }

    const now = new Date();
    await enrichStaffAvailability({ prisma: tx, companyId, staffList, config, now, lead: null });

    let workingConfig = {
      ...config,
      lastAssignedByBranch: { ...(config.lastAssignedByBranch || {}) },
      lastAssignedByRule: { ...(config.lastAssignedByRule || {}) },
    };
    const assignments = [];
    const notifyGroups = new Map();

    for (const item of normalizedItems) {
      const row = await loadLeadRecord(tx, companyId, item.kind, item.recordId);
      if (!row) {
        skipped.push({ ...item, reason: 'not_found' });
        continue;
      }
      const lead = buildLeadFromRow(item.kind, item.recordId, row);
      if (options?.onlyUnassigned && lead.assignedToId) {
        skipped.push({ ...item, reason: 'already_assigned' });
        continue;
      }
      let assignee = targetUser;
      let result = null;
      if (!assignee) {
        result = await resolveCandidateForLead({
          prisma: tx,
          companyId,
          config: workingConfig,
          staffList,
          lead,
          branchId: lead.branchId,
          now: new Date(now),
          excludeUserIds: [],
        });
        if (!result.candidate) {
          skipped.push({ ...item, reason: result.reason || 'no_candidates' });
          continue;
        }
        assignee = result.candidate;
      }

      const strategy = targetUser ? 'BULK_ASSIGN' : (result?.strategy || config.strategy);
      const applied = await applyAssignmentToRecord({
        companyId,
        kind: item.kind,
        recordId: item.recordId,
        customerId: lead.customerId,
        assignee,
        syncCustomerOwner: config.syncCustomerOwner,
        notifyAssignee: false,
        studentName: lead.studentName,
        phone: lead.phone,
        prismaClient: tx,
        actor: actor || { name: 'BULK_ASSIGN' },
        strategy,
        ruleName: targetUser ? null : (result?.ruleName || null),
        reason: targetUser ? 'bulk_assign' : (result?.fallback ? 'bulk_assign_fallback' : 'bulk_assign_auto'),
        fromUserId: lead.assignedToId || null,
        sideEffects: effects,
      });

      if (!targetUser) {
        assignee.activeLoad = Number(assignee.activeLoad || 0) + 1;
        assignee.dailyAssignedCount = Number(assignee.dailyAssignedCount || 0) + 1;
        workingConfig = applyPointerUpdate(workingConfig, result);
      }

      const assignment = {
        kind: item.kind,
        recordId: item.recordId,
        assignedToId: assignee.id,
        assignedToName: assignee.name,
        assignmentId: applied.assignmentId,
        strategy,
        ruleName: targetUser ? null : (result?.ruleName || null),
      };
      assignments.push(assignment);

      const group = notifyGroups.get(assignee.id) || {
        user: assignee,
        items: [],
      };
      group.items.push(assignment);
      notifyGroups.set(assignee.id, group);
    }

    if (!targetUser && assignments.length > 0) {
      await saveDistributionConfig(companyId, workingConfig, tx);
    }

    if (config.notifyAssignee && notifyGroups.size > 0) {
      queueBulkAssignedEffects(effects, {
        companyId,
        groups: Array.from(notifyGroups.entries()).map(([userId, group]) => ({
          userId,
          items: group.items,
        })),
      });
    }

    queueAudit(effects, {
      companyId,
      action: 'BULK_ASSIGN_DEMO_LEADS',
      actor,
      entityId: targetUser?.id || companyId,
      entityName: targetUser?.name || null,
      description: `تعيين جماعي لـ ${assignments.length} ليد ديمو داي${targetUser ? ` إلى ${targetUser.name}` : ''}`,
      details: {
        assignedCount: assignments.length,
        skippedCount: skipped.length,
        targetUserId: targetUser?.id || null,
        recordIds: assignments.map((a) => a.recordId),
      },
    });

    return {
      result: {
        assignedCount: assignments.length,
        skippedCount: skipped.length,
        skipped,
        assignments,
        targetUserId: targetUser?.id || null,
      },
      effects,
    };
  });

  await runEffects(outcome.effects);
  return outcome.result;
}


module.exports = { bulkAssignLeads };
