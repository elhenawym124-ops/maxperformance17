// Demo Day confirmation call cycle: log call, confirm lead, cancel lead.
const sharedDatabase = require('../sharedDatabase');
const { ensureTablesExist } = require('../educationDemoDayService');
const { getDistributionConfig } = require('./config');
const { queueAudit, queueSocketEvent, runEffects } = require('./sideEffects');
const {
  createHttpError,
  assertLeadAccess,
  normalizeLeadKind,
  assertLeadId,
  isOpenLead,
} = require('./access');
const {
  CALL_RESULTS,
  CALL_CHANNELS,
  NO_ANSWER_RESULTS,
  kindTable,
  runInTransaction,
  lockLeadRow,
  cleanText,
  parseCallbackAt,
  parseDurationSeconds,
  touchCustomerFirstContact,
  getLastNoAnswerAt,
  getLastResetAt,
  countNoAnswerSince,
  insertCallLog,
  leadStatusOf,
} = require('./callCycleStore');
const { confirmLead, cancelLead } = require('./leadConfirmCancel');

// Unknown outcome, or nobody answered before the agreed time: the appointment still stands.
function nextCallbackAfter(result, callbackDate, lead, now) {
  if (result === 'callback') return callbackDate;
  const planned = lead.nextCallbackAt ? new Date(lead.nextCallbackAt) : null;
  if (!planned) return null;
  return !result || (NO_ANSWER_RESULTS.has(result) && planned > now) ? planned : null;
}

async function logLeadCall({
  companyId,
  kind,
  id,
  result = null,
  channel = 'PHONE',
  notes = null,
  nextCallbackAt = null,
  durationSeconds = null,
  telephonySessionId = null,
  actor = null,
  prismaClient = null,
  bypassGuards = false,
}) {
  if (!companyId) throw createHttpError(400, 'معرف الشركة مطلوب', 'COMPANY_REQUIRED');
  const normalizedKind = normalizeLeadKind(kind);
  const recordId = assertLeadId(id);
  const cleanChannel = String(channel || 'PHONE').trim().toUpperCase() || 'PHONE';
  if (!CALL_CHANNELS.has(cleanChannel)) {
    throw createHttpError(400, 'قناة الاتصال غير صالحة', 'INVALID_CHANNEL');
  }
  const cleanResult = result === null || result === undefined || result === ''
    ? null
    : String(result).trim().toLowerCase();
  if (cleanResult && !CALL_RESULTS.has(cleanResult)) {
    throw createHttpError(400, 'نتيجة الاتصال غير صالحة', 'INVALID_RESULT');
  }
  if (!cleanResult && cleanChannel !== 'WHATSAPP' && !(bypassGuards && cleanChannel === 'TELEPHONY')) {
    throw createHttpError(400, 'نتيجة الاتصال مطلوبة', 'RESULT_REQUIRED');
  }

  const now = new Date();
  const callbackMissing = nextCallbackAt === undefined || nextCallbackAt === null || nextCallbackAt === '';
  const callbackDate = cleanResult === 'callback'
    ? ((bypassGuards && callbackMissing) ? null : parseCallbackAt(nextCallbackAt, now))
    : null;
  const cleanNotes = cleanText(notes);
  const duration = parseDurationSeconds(durationSeconds);
  const sessionId = telephonySessionId ? String(telephonySessionId).trim() : null;
  const notesProvided = notes !== undefined;

  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);

  const outcome = await runInTransaction(prisma, async (tx) => {
    const effects = [];
    const lead = await lockLeadRow(tx, companyId, normalizedKind, recordId);
    if (!lead) throw createHttpError(404, 'الليد غير موجود', 'NOT_FOUND');
    if (!bypassGuards) {
      assertLeadAccess(lead, actor);
      if (!isOpenLead(normalizedKind, lead)) {
        throw createHttpError(409, 'الليد ليس مفتوحاً', 'LEAD_NOT_OPEN');
      }
    }

    // Telephony session already logged (Part B creates the row when a call ends):
    // update that row and the lead's result/callback only, without a new attempt,
    // interval check or max-no-answer check.
    if (sessionId) {
      const existingRows = await tx.$queryRawUnsafe(
        `SELECT "id", "result", "notes", "nextCallbackAt"
         FROM "education_demo_call_logs"
         WHERE "companyId" = $1 AND "kind" = $2 AND "recordId" = $3 AND "telephonySessionId" = $4
         ORDER BY "createdAt" ASC
         LIMIT 1
         FOR UPDATE`,
        companyId,
        normalizedKind,
        recordId,
        sessionId
      );
      const existing = Array.isArray(existingRows) ? existingRows[0] : null;
      if (existing && bypassGuards) {
        // The phone reported the same call again: keep the outcome the employee may have chosen.
        return { result: { success: true, kind: normalizedKind, id: recordId, callLogId: existing.id, sessionUpdated: false }, effects };
      }
      if (existing) {
        const resultToSave = cleanResult || existing.result || null;
        const nextCb = nextCallbackAfter(cleanResult, callbackDate, lead, now);
        const notesToSave = notesProvided ? cleanNotes : (existing.notes ?? null);
        await tx.$executeRawUnsafe(
          `UPDATE "education_demo_call_logs"
           SET "result" = $1, "notes" = $2, "nextCallbackAt" = $3
           WHERE "id" = $4 AND "companyId" = $5`,
          resultToSave,
          notesToSave,
          nextCb,
          existing.id,
          companyId
        );
        const table = kindTable(normalizedKind);
        await tx.$executeRawUnsafe(
          `UPDATE "${table}"
           SET "lastCallResult" = $3,
               "nextCallbackAt" = $4,
               "callbackRemindedAt" = CASE
                 WHEN "nextCallbackAt" IS DISTINCT FROM $4 THEN NULL
                 ELSE "callbackRemindedAt"
               END,
               "updatedAt" = NOW()
           WHERE "id" = $1 AND "companyId" = $2`,
          recordId,
          companyId,
          resultToSave,
          nextCb
        );
        queueAudit(effects, {
          companyId,
          action: 'LOG_DEMO_LEAD_CALL',
          actor,
          entityId: recordId,
          entityName: lead.studentName || null,
          description: 'تحديث نتيجة مكالمة هاتفية مرتبطة بجلسة اتصال',
          details: {
            kind: normalizedKind,
            result: resultToSave,
            channel: cleanChannel,
            sessionUpdated: true,
            telephonySessionId: sessionId,
            nextCallbackAt: nextCb,
          },
        });
        queueSocketEvent(effects, {
          companyId,
          event: 'education:demo-lead-call-logged',
          data: {
            kind: normalizedKind,
            id: recordId,
            result: resultToSave,
            channel: cleanChannel,
            sessionUpdated: true,
            assignedToId: lead.assignedToId || null,
            callAttempts: Number(lead.callAttempts || 0),
            nextCallbackAt: nextCb,
          },
        });
        return {
          result: {
            success: true,
            kind: normalizedKind,
            id: recordId,
            callLogId: existing.id,
            sessionUpdated: true,
            result: resultToSave,
            channel: cleanChannel,
            callAttempts: Number(lead.callAttempts || 0),
            lastCallResult: resultToSave,
            lastCallAttemptAt: lead.lastCallAttemptAt || null,
            firstContactAt: lead.firstContactAt || null,
            nextCallbackAt: nextCb,
            status: leadStatusOf(normalizedKind, lead),
            confirmedAt: lead.confirmedAt || null,
          },
          effects,
        };
      }
    }

    const config = await getDistributionConfig(companyId, tx);
    const callCycle = config.callCycle || {};
    const intervalMinutes = Number(callCycle.intervalMinutes || 0);
    const maxCallsNoAnswer = Number(callCycle.maxCallsNoAnswer || 0);

    if (!bypassGuards && cleanResult && NO_ANSWER_RESULTS.has(cleanResult)) {
      if (intervalMinutes > 0) {
        const lastNoAnswerAt = await getLastNoAnswerAt(tx, companyId, normalizedKind, recordId);
        if (lastNoAnswerAt) {
          const nextAllowedAt = new Date(lastNoAnswerAt.getTime() + intervalMinutes * 60 * 1000);
          if (now.getTime() < nextAllowedAt.getTime()) {
            throw createHttpError(
              429,
              'لا يمكن تسجيل محاولة أخرى قبل انتهاء الفاصل الزمني',
              'CALL_INTERVAL',
              { nextAllowedAt }
            );
          }
        }
      }
      if (maxCallsNoAnswer > 0) {
        const lastResetAt = await getLastResetAt(tx, companyId, normalizedKind, recordId);
        const noAnswerCount = await countNoAnswerSince(tx, companyId, normalizedKind, recordId, lastResetAt);
        if (noAnswerCount >= maxCallsNoAnswer) {
          throw createHttpError(409, 'تم الوصول للحد الأقصى لمحاولات عدم الرد', 'MAX_NO_ANSWER');
        }
      }
    }

    const table = kindTable(normalizedKind);
    const userId = actor?.id || null;
    const userName = actor?.name || actor?.email || null;

    if (cleanChannel === 'WHATSAPP' && !cleanResult) {
      // WhatsApp without a result is a contact without a call: firstContactAt only.
      const firstContactAt = lead.firstContactAt || now;
      await tx.$executeRawUnsafe(
        `UPDATE "${table}"
         SET "firstContactAt" = COALESCE("firstContactAt", NOW()), "updatedAt" = NOW()
         WHERE "id" = $1 AND "companyId" = $2`,
        recordId,
        companyId
      );
      const logId = await insertCallLog(tx, {
        companyId,
        kind: normalizedKind,
        id: recordId,
        userId,
        userName,
        channel: cleanChannel,
        result: null,
        durationSeconds: duration,
        notes: cleanNotes,
        nextCallbackAt: null,
        telephonySessionId: sessionId,
      });
      await touchCustomerFirstContact(tx, companyId, lead.customerId, now);
      queueAudit(effects, {
        companyId,
        action: 'LOG_DEMO_LEAD_CALL',
        actor,
        entityId: recordId,
        entityName: lead.studentName || null,
        description: 'تسجيل تواصل واتساب مع ليد ديمو داي',
        details: {
          kind: normalizedKind,
          channel: cleanChannel,
          result: null,
          notes: cleanNotes,
          telephonySessionId: sessionId,
        },
      });
      queueSocketEvent(effects, {
        companyId,
        event: 'education:demo-lead-call-logged',
        data: {
          kind: normalizedKind,
          id: recordId,
          result: null,
          channel: cleanChannel,
          assignedToId: lead.assignedToId || null,
          callAttempts: Number(lead.callAttempts || 0),
          nextCallbackAt: lead.nextCallbackAt || null,
        },
      });
      return {
        result: {
          success: true,
          kind: normalizedKind,
          id: recordId,
          callLogId: logId,
          sessionUpdated: false,
          result: null,
          channel: cleanChannel,
          callAttempts: Number(lead.callAttempts || 0),
          lastCallResult: lead.lastCallResult || null,
          lastCallAttemptAt: lead.lastCallAttemptAt || null,
          firstContactAt,
          nextCallbackAt: lead.nextCallbackAt || null,
          status: leadStatusOf(normalizedKind, lead),
          confirmedAt: lead.confirmedAt || null,
        },
        effects,
      };
    }

    const nextCallbackToSave = nextCallbackAfter(cleanResult, callbackDate, lead, now);
    const callAttempts = Number(lead.callAttempts || 0) + 1;
    const firstContactAt = lead.firstContactAt || now;
    await tx.$executeRawUnsafe(
      `UPDATE "${table}"
       SET "callAttempts" = COALESCE("callAttempts", 0) + 1,
           "lastCallAttemptAt" = NOW(),
           "lastCallResult" = COALESCE($3, "lastCallResult"),
           "firstContactAt" = COALESCE("firstContactAt", NOW()),
           "nextCallbackAt" = $4,
           "callbackRemindedAt" = CASE
             WHEN "nextCallbackAt" IS DISTINCT FROM $4 THEN NULL
             ELSE "callbackRemindedAt"
           END,
           "updatedAt" = NOW()
       WHERE "id" = $1 AND "companyId" = $2`,
      recordId,
      companyId,
      cleanResult,
      nextCallbackToSave
    );
    const logId = await insertCallLog(tx, {
      companyId,
      kind: normalizedKind,
      id: recordId,
      userId,
      userName,
      channel: cleanChannel,
      result: cleanResult,
      durationSeconds: duration,
      notes: cleanNotes,
      nextCallbackAt: nextCallbackToSave,
      telephonySessionId: sessionId,
    });
    await touchCustomerFirstContact(tx, companyId, lead.customerId, now);

    queueAudit(effects, {
      companyId,
      action: 'LOG_DEMO_LEAD_CALL',
      actor,
      entityId: recordId,
      entityName: lead.studentName || null,
      description: 'تسجيل محاولة اتصال لليد ديمو داي',
      details: {
        kind: normalizedKind,
        result: cleanResult,
        channel: cleanChannel,
        notes: cleanNotes,
        nextCallbackAt: nextCallbackToSave,
        durationSeconds: duration,
        telephonySessionId: sessionId,
      },
    });
    queueSocketEvent(effects, {
      companyId,
      event: 'education:demo-lead-call-logged',
      data: {
        kind: normalizedKind,
        id: recordId,
        result: cleanResult,
        channel: cleanChannel,
        assignedToId: lead.assignedToId || null,
        callAttempts,
        nextCallbackAt: nextCallbackToSave,
      },
    });
    return {
      result: {
        success: true,
        kind: normalizedKind,
        id: recordId,
        callLogId: logId,
        sessionUpdated: false,
        result: cleanResult,
        channel: cleanChannel,
        callAttempts,
        lastCallResult: cleanResult || lead.lastCallResult || null,
        lastCallAttemptAt: now,
        firstContactAt,
        nextCallbackAt: nextCallbackToSave,
        status: leadStatusOf(normalizedKind, lead),
        confirmedAt: lead.confirmedAt || null,
      },
      effects,
    };
  });

  await runEffects(outcome.effects);
  return outcome.result;
}

module.exports = {
  logLeadCall,
  confirmLead,
  cancelLead,
};
