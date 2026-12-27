// Confirm and cancel operations for Demo Day leads.
const sharedDatabase = require('../sharedDatabase');
const { upcomingEventSql } = require('./openLeads');
const { ensureTablesExist } = require('../educationDemoDayService');
const { getDistributionConfig } = require('./config');
const { queueAudit, queueSocketEvent, runEffects } = require('./sideEffects');
const {
  createHttpError,
  assertLeadAccess,
  normalizeLeadKind,
  assertLeadId,
  isOpenLead,
  isConfirmedLead,
  isCancelledLead,
} = require('./access');
const {
  kindTable,
  runInTransaction,
  lockLeadRow,
  cleanText,
  touchCustomerFirstContact,
  leadStatusOf,
} = require('./callCycleStore');

async function confirmLead({ companyId, kind, id, notes = null, actor = null, prismaClient = null }) {
  if (!companyId) throw createHttpError(400, 'معرف الشركة مطلوب', 'COMPANY_REQUIRED');
  const normalizedKind = normalizeLeadKind(kind);
  const recordId = assertLeadId(id);
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);

  const outcome = await runInTransaction(prisma, async (tx) => {
    const effects = [];
    const lead = await lockLeadRow(tx, companyId, normalizedKind, recordId);
    if (!lead) throw createHttpError(404, 'الليد غير موجود', 'NOT_FOUND');
    assertLeadAccess(lead, actor);
    if (!isOpenLead(normalizedKind, lead)) {
      throw createHttpError(409, 'الليد غير مفتوح للتأكيد', 'LEAD_NOT_OPEN');
    }

    if (isConfirmedLead(normalizedKind, lead)) {
      return {
        result: {
          success: true,
          kind: normalizedKind,
          id: recordId,
          status: leadStatusOf(normalizedKind, lead),
          confirmedAt: lead.confirmedAt || null,
          confirmedBy: lead.confirmedBy || null,
          firstContactAt: lead.firstContactAt || null,
          nextCallbackAt: lead.nextCallbackAt || null,
          alreadyConfirmed: true,
        },
        effects,
      };
    }

    const now = new Date();
    const confirmedBy = lead.confirmedBy || actor?.id || null;
    const confirmedAt = lead.confirmedAt || now;
    const firstContactAt = lead.firstContactAt || now;
    const table = kindTable(normalizedKind);
    const statusColumn = normalizedKind === 'DEMO_REQUEST' ? 'followUpStatus' : 'attendanceStatus';
    const confirmedStatus = normalizedKind === 'DEMO_REQUEST' ? 'PHONE_CONFIRMED' : 'CONFIRMED';
    await tx.$executeRawUnsafe(
      `UPDATE "${table}"
       SET "${statusColumn}" = $3,
           "confirmedAt" = COALESCE("confirmedAt", NOW()),
           "confirmedBy" = COALESCE("confirmedBy", $4),
           "firstContactAt" = COALESCE("firstContactAt", NOW()),
           "nextCallbackAt" = NULL,
           "callbackRemindedAt" = NULL,
           "updatedAt" = NOW()
       WHERE "id" = $1 AND "companyId" = $2`,
      recordId,
      companyId,
      confirmedStatus,
      actor?.id || null
    );
    await touchCustomerFirstContact(tx, companyId, lead.customerId, now);

    queueAudit(effects, {
      companyId,
      action: 'CONFIRM_DEMO_LEAD',
      actor,
      entityId: recordId,
      entityName: lead.studentName || null,
      description: 'تأكيد هاتفي لليد ديمو داي',
      details: {
        kind: normalizedKind,
        status: confirmedStatus,
        notes: cleanText(notes),
      },
    });
    queueSocketEvent(effects, {
      companyId,
      event: 'education:demo-lead-confirmed',
      data: {
        kind: normalizedKind,
        id: recordId,
        status: confirmedStatus,
        assignedToId: lead.assignedToId || null,
        confirmedBy,
        confirmedAt,
      },
    });
    // Phone confirmation only updates the lead; placing it in a Demo Day event is
    // still done by the existing request assignment endpoint (/requests/:id/assign).
    return {
      result: {
        success: true,
        kind: normalizedKind,
        id: recordId,
        status: confirmedStatus,
        confirmedAt,
        confirmedBy,
        firstContactAt,
        nextCallbackAt: null,
        alreadyConfirmed: false,
      },
      effects,
    };
  });

  await runEffects(outcome.effects);
  return outcome.result;
}

async function cancelLead({ companyId, kind, id, reason = null, actor = null, prismaClient = null }) {
  if (!companyId) throw createHttpError(400, 'معرف الشركة مطلوب', 'COMPANY_REQUIRED');
  const normalizedKind = normalizeLeadKind(kind);
  const recordId = assertLeadId(id);
  const cleanReason = cleanText(reason);
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);

  const outcome = await runInTransaction(prisma, async (tx) => {
    const effects = [];
    const lead = await lockLeadRow(tx, companyId, normalizedKind, recordId);
    if (!lead) throw createHttpError(404, 'الليد غير موجود', 'NOT_FOUND');
    assertLeadAccess(lead, actor);

    if (isCancelledLead(normalizedKind, lead)) {
      return {
        result: {
          success: true,
          kind: normalizedKind,
          id: recordId,
          status: 'CANCELLED',
          cancelReason: lead.cancelReason || null,
          nextCallbackAt: lead.nextCallbackAt || null,
          alreadyCancelled: true,
          customerMarkedLost: false,
        },
        effects,
      };
    }

    const status = leadStatusOf(normalizedKind, lead);
    if (normalizedKind === 'DEMO_REQUEST') {
      if (lead.assignedAttendeeId) {
        throw createHttpError(409, 'الطلب تم تسكينه في فعالية بالفعل', 'ALREADY_PLACED');
      }
      if (status === 'ATTENDED') {
        throw createHttpError(409, 'لا يمكن إلغاء ليد بحالة ATTENDED', 'LEAD_ATTENDED');
      }
      if (status !== 'NEW' && status !== 'PHONE_CONFIRMED') {
        throw createHttpError(409, 'الليد ليس مفتوحاً للإلغاء', 'LEAD_NOT_OPEN');
      }
    } else {
      if (status === 'ATTENDED') {
        throw createHttpError(409, 'لا يمكن إلغاء ليد بحالة ATTENDED', 'LEAD_ATTENDED');
      }
      if (status !== 'REGISTERED' && status !== 'CONFIRMED') {
        throw createHttpError(409, 'الليد ليس مفتوحاً للإلغاء', 'LEAD_NOT_OPEN');
      }
    }

    const config = await getDistributionConfig(companyId, tx);
    if (config.callCycle?.requireCancelReason && !cleanReason) {
      throw createHttpError(400, 'سبب الإلغاء مطلوب', 'CANCEL_REASON_REQUIRED');
    }

    const table = kindTable(normalizedKind);
    const statusColumn = normalizedKind === 'DEMO_REQUEST' ? 'followUpStatus' : 'attendanceStatus';
    await tx.$executeRawUnsafe(
      `UPDATE "${table}"
       SET "${statusColumn}" = 'CANCELLED',
           "cancelReason" = $3,
           "nextCallbackAt" = NULL,
           "callbackRemindedAt" = NULL,
           "updatedAt" = NOW()
       WHERE "id" = $1 AND "companyId" = $2`,
      recordId,
      companyId,
      cleanReason
    );

    let customerMarkedLost = false;
    if (lead.customerId) {
      const openRows = await tx.$queryRawUnsafe(
        `SELECT (
           (SELECT COUNT(*)::int FROM "education_demo_requests"
            WHERE "companyId" = $1 AND "customerId" = $2
              AND "assignedAttendeeId" IS NULL
              AND COALESCE("followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED'))
           +
           (SELECT COUNT(*)::int FROM "education_demo_attendees"
            WHERE "companyId" = $1 AND "customerId" = $2
              AND COALESCE("attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')
              AND ${upcomingEventSql('"education_demo_attendees"')})
         ) AS cnt`,
        companyId,
        lead.customerId
      );
      const remainingOpen = Number((Array.isArray(openRows) ? openRows[0]?.cnt : 0) || 0);
      if (remainingOpen === 0 && tx.customer?.updateMany) {
        const result = await tx.customer.updateMany({
          where: {
            id: lead.customerId,
            companyId,
            status: 'LEAD',
            leadStage: { not: 'CONVERTED' },
          },
          data: { leadStage: 'LOST' },
        });
        customerMarkedLost = Number(result?.count || 0) > 0;
      }
    }

    queueAudit(effects, {
      companyId,
      action: 'CANCEL_DEMO_LEAD',
      actor,
      entityId: recordId,
      entityName: lead.studentName || null,
      description: 'إلغاء ليد ديمو داي',
      details: {
        kind: normalizedKind,
        reason: cleanReason,
        customerMarkedLost,
      },
    });
    queueSocketEvent(effects, {
      companyId,
      event: 'education:demo-lead-cancelled',
      data: {
        kind: normalizedKind,
        id: recordId,
        status: 'CANCELLED',
        assignedToId: lead.assignedToId || null,
      },
    });
    return {
      result: {
        success: true,
        kind: normalizedKind,
        id: recordId,
        status: 'CANCELLED',
        cancelReason: cleanReason,
        nextCallbackAt: null,
        alreadyCancelled: false,
        customerMarkedLost,
      },
      effects,
    };
  });

  await runEffects(outcome.effects);
  return outcome.result;
}

module.exports = {
  confirmLead,
  cancelLead,
};
