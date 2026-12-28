// Assignment persistence (record update, history, customer owner sync).
const crypto = require('crypto');
const sharedDatabase = require('../sharedDatabase');
const { ensureTablesExist } = require('../educationDemoDayService');
const { normalizeKind, loadLeadRecord } = require('./leads');
const { queueAssignedNotification, runEffects } = require('./sideEffects');

function generateAssignmentId() {
  return `demo_la_${crypto.randomBytes(8).toString('hex')}`;
}


async function applyAssignmentToRecord({
  companyId,
  kind,
  recordId,
  customerId = null,
  assignee,
  syncCustomerOwner = true,
  notifyAssignee = true,
  studentName = '',
  phone = '',
  prismaClient = null,
  actor = null,
  strategy = 'MANUAL',
  ruleName = null,
  reason = null,
  fromUserId,
  sideEffects = null,
}) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);

  const normalizedKind = normalizeKind(kind);
  const assignedToId = assignee ? assignee.id : null;
  const assignedToName = assignee ? assignee.name : null;
  const strategyToSave = assignedToId ? (strategy || 'MANUAL') : null;

  let previousOwnerId = fromUserId;
  let recordFound = true;
  if (previousOwnerId === undefined) {
    const row = await loadLeadRecord(prisma, companyId, normalizedKind, recordId);
    if (row) previousOwnerId = row.assignedToId || null;
    else recordFound = false;
  }
  previousOwnerId = previousOwnerId || null;

  let updatedCount = 0;
  const assignmentUpdateSet = `
       SET "assignedToId" = $1,
           "assignedToName" = $2,
           "leadAssignedAt" = CASE
             WHEN $1::text IS NULL THEN NULL
             WHEN "assignedToId" IS NOT DISTINCT FROM $1::text THEN COALESCE("leadAssignedAt", NOW())
             ELSE NOW()
           END,
           "slaEscalatedAt" = CASE
             WHEN "assignedToId" IS DISTINCT FROM $1::text THEN NULL
             ELSE "slaEscalatedAt"
           END,
           "assignmentStrategy" = $5,
           "updatedAt" = NOW()`;
  if (normalizedKind === 'DEMO_REQUEST') {
    updatedCount = await prisma.$executeRawUnsafe(
      `UPDATE "education_demo_requests"
       ${assignmentUpdateSet}
       WHERE "id" = $3 AND "companyId" = $4`,
      assignedToId,
      assignedToName,
      recordId,
      companyId,
      strategyToSave
    );
  } else {
    updatedCount = await prisma.$executeRawUnsafe(
      `UPDATE "education_demo_attendees"
       ${assignmentUpdateSet}
       WHERE "id" = $3 AND "companyId" = $4`,
      assignedToId,
      assignedToName,
      recordId,
      companyId,
      strategyToSave
    );
  }

  let assignmentId = null;
  if (recordFound || (updatedCount && Number(updatedCount) > 0) || fromUserId !== undefined) {
    await prisma.$executeRawUnsafe(
      `UPDATE "education_demo_lead_assignments"
       SET "isActive" = FALSE
       WHERE "companyId" = $1 AND "kind" = $2 AND "recordId" = $3 AND "isActive" = TRUE`,
      companyId,
      normalizedKind,
      recordId
    );

    assignmentId = generateAssignmentId();
    const assignedBy = actor?.name || actor?.email || actor?.id || strategy || null;
    await prisma.$executeRawUnsafe(
      `INSERT INTO "education_demo_lead_assignments" (
        "id", "companyId", "kind", "recordId", "fromUserId", "toUserId", "toUserName",
        "assignedBy", "strategy", "ruleName", "reason", "isActive", "assignedAt"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())`,
      assignmentId,
      companyId,
      normalizedKind,
      recordId,
      previousOwnerId,
      assignedToId,
      assignedToName,
      assignedBy,
      strategyToSave,
      ruleName || null,
      reason || null,
      Boolean(assignedToId)
    );
  }

  if (assignedToId && syncCustomerOwner && customerId && prisma.customer?.updateMany) {
    await prisma.customer.updateMany({
      where: { id: customerId, companyId },
      data: { assignedToId },
    });
  }

  const effects = Array.isArray(sideEffects) ? sideEffects : [];
  if (assignedToId && notifyAssignee) {
    queueAssignedNotification(effects, {
      companyId,
      userId: assignedToId,
      studentName: studentName || 'طالب',
      phone,
      kind: normalizedKind,
      recordId,
      reason,
    });
  }
  if (!Array.isArray(sideEffects)) {
    await runEffects(effects);
  }

  return {
    assignedToId,
    assignedToName,
    assignmentId,
    strategy: strategyToSave,
    ruleName: ruleName || null,
    fromUserId: previousOwnerId,
  };
}


module.exports = {
  generateAssignmentId,
  applyAssignmentToRecord,
};
