/**
 * What the company's agents do on a timetable, and what came out of it.
 * Two schedulers feed it: the company's own jobs (aiCronSchedulerService), and the agents' schedules
 * in ai_agent_schedules, which the ai-service worker runs. Reading either one changes nothing.
 */

const crypto = require('crypto');
const { DateTime } = require('luxon');
const { getSharedPrismaClient } = require('./sharedDatabase');
const aiCronSchedulerService = require('./aiCronSchedulerService');
const agentRealtimeBus = require('./agentRealtimeBus');

// Only events something really sends. Add a type here together with the code that calls dispatchEventTrigger for it.
const EVENT_TRIGGER_TYPES = new Set(['competitor.price_changed']);

let triggersEnsurePromise = null;
async function ensureEventTriggersTable() {
  if (!triggersEnsurePromise) {
    triggersEnsurePromise = (async () => {
      const prisma = getSharedPrismaClient();
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS public.agent_event_triggers (
          id TEXT PRIMARY KEY,
          "companyId" TEXT NOT NULL,
          "agentId" TEXT,
          "eventType" TEXT NOT NULL,
          instruction TEXT NOT NULL,
          threshold DOUBLE PRECISION,
          enabled BOOLEAN NOT NULL DEFAULT TRUE,
          "lastRunAt" TIMESTAMP(3),
          "lastStatus" TEXT,
          "lastResult" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
    })().catch((err) => {
      triggersEnsurePromise = null;
      throw err;
    });
  }
  return triggersEnsurePromise;
}

async function eventTriggers(companyId) {
  await ensureEventTriggersTable();
  const prisma = getSharedPrismaClient();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT * FROM public.agent_event_triggers WHERE "companyId" = $1 ORDER BY "createdAt" DESC LIMIT 50`,
    String(companyId),
  );
  return rows.map((row) => ({
    source: 'event',
    id: row.id,
    agentId: row.agentId || null,
    taskType: row.eventType,
    instruction: row.instruction,
    scheduleType: 'EVENT',
    eventType: row.eventType,
    threshold: row.threshold !== null ? Number(row.threshold) : undefined,
    // Saved for an event nothing sends: it is not working, whatever its switch says.
    enabled: row.enabled !== false && EVENT_TRIGGER_TYPES.has(row.eventType),
    nextRunAt: null,
    lastRunAt: row.lastRunAt,
    lastFailed: /FAIL|ERROR/i.test(row.lastStatus || ''),
    lastResult: row.lastResult || null,
  }));
}

const parse = (value) => {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(value) || {}; } catch (_) { return {}; }
};
const badRequest = (message) => {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
};
const replyOf = (output) => String(parse(output).reply || parse(output).summary || '').trim() || null;
const FAILED = /FAIL|ERROR/i;
const RUN_LIMIT_MS = 15 * 60_000;

/** One source being down must not hide the others; all of them down is an error. */
async function collect(sources) {
  const results = await Promise.allSettled(sources);
  results.forEach((r) => r.status === 'rejected' && console.error('[AgentSchedules] source failed:', r.reason?.message));
  if (results.every((r) => r.status === 'rejected')) throw results[0].reason;
  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
}

async function agentSchedules(companyId) {
  const prisma = getSharedPrismaClient();
  const rows = await prisma.aiAgentSchedule.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' }, take: 100 });
  const taskIds = rows.map((row) => row.lastTaskId).filter(Boolean);
  const runs = taskIds.length
    ? await prisma.aiAgentRun.findMany({ where: { companyId, taskId: { in: taskIds } }, select: { taskId: true, output: true } })
    : [];
  return rows.map((row) => {
    const ctx = parse(row.context);
    const schedType = (row.scheduleType === 'DAILY' || row.scheduleType === 'WEEKLY') && row.targetTime
      ? row.scheduleType
      : 'INTERVAL';
    return {
      source: 'agent',
      id: row.id,
      agentId: row.agentId,
      taskType: row.taskType,
      instruction: String(ctx.instruction || '').trim() || null,
      scheduleType: schedType,
      dayOfWeek: ctx.dayOfWeek || null,
      targetTime: row.targetTime,
      intervalMinutes: row.intervalMinutes,
      enabled: row.enabled,
      nextRunAt: row.enabled ? row.nextRunAt : null,
      lastRunAt: row.lastRunAt,
      lastFailed: FAILED.test(row.lastStatus || ''),
      // Claimed by the worker and not finished; one that never finished is not running forever.
      running: row.lastStatus === 'ENQUEUED' && Date.now() - new Date(row.lastRunAt) < RUN_LIMIT_MS,
      lastResult: replyOf(runs.find((run) => run.taskId === row.lastTaskId)?.output),
    };
  });
}

async function companyJobs(companyId) {
  return (await aiCronSchedulerService.listJobs(companyId)).map((job) => ({
    source: 'job',
    id: job.id,
    agentId: null,
    taskType: job.taskType,
    instruction: job.description,
    scheduleType: 'CRON',
    cronExpression: job.cronExpression,
    enabled: job.enabled,
    nextRunAt: job.enabled ? aiCronSchedulerService.nextRunOf(job.id) : null,
    lastRunAt: job.lastRun,
    lastFailed: FAILED.test(job.lastStatus || ''),
    lastResult: job.lastReply || null,
  }));
}

const listSchedules = (companyId) => collect([agentSchedules(companyId), companyJobs(companyId), eventTriggers(companyId)]);

const LUXON_WEEKDAY = { MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3, THURSDAY: 4, FRIDAY: 5, SATURDAY: 6, SUNDAY: 7 };
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The worker runs whatever is enabled and due, so a schedule paused for days must not come back overdue. */
function nextRunOf({ scheduleType, targetTime, intervalMinutes, timezone, context, dayOfWeek, nextRunAt }) {
  const now = DateTime.now().setZone(timezone || 'Africa/Cairo');
  const [hour, minute] = String(targetTime || '').split(':').map(Number);
  if ((scheduleType !== 'DAILY' && scheduleType !== 'WEEKLY') || !Number.isInteger(hour)) {
    return now.plus({ minutes: Math.max(intervalMinutes || 30, 1) }).toJSDate();
  }
  if (scheduleType === 'WEEKLY') {
    const rawDow = String(dayOfWeek || parse(context).dayOfWeek || '').trim().toUpperCase();
    // Without a named day, the worker keeps the weekday of the run already planned.
    const planned = nextRunAt ? DateTime.fromJSDate(new Date(nextRunAt)).setZone(now.zone) : now;
    const targetDow = LUXON_WEEKDAY[rawDow] || planned.weekday;
    const daysAhead = (targetDow - now.weekday + 7) % 7;
    const candidate = now.plus({ days: daysAhead }).set({ hour, minute: minute || 0, second: 0, millisecond: 0 });
    return (candidate > now ? candidate : candidate.plus({ days: 7 })).toJSDate();
  }
  const today = now.set({ hour, minute: minute || 0, second: 0, millisecond: 0 });
  return (today > now ? today : today.plus({ days: 1 })).toJSDate();
}

/** False when the company has no such schedule. */
async function setEnabled(companyId, source, id, enabled) {
  if (source === 'event') {
    if (enabled) {
      const trigger = (await eventTriggers(companyId)).find((item) => item.id === id);
      if (trigger && !EVENT_TRIGGER_TYPES.has(trigger.eventType)) throw badRequest('هذا الحدث غير متاح حاليًا');
    }
    await ensureEventTriggersTable();
    const count = await getSharedPrismaClient().$executeRawUnsafe(
      `UPDATE public.agent_event_triggers SET enabled = $3 WHERE id = $1 AND "companyId" = $2`,
      String(id),
      String(companyId),
      Boolean(enabled),
    );
    return count > 0;
  }
  if (source === 'job') return aiCronSchedulerService.setJobEnabled(companyId, id, enabled);
  const { aiAgentSchedule } = getSharedPrismaClient();
  const row = await aiAgentSchedule.findFirst({ where: { id, companyId } });
  if (!row) return false;
  if (row.enabled !== enabled) {
    await aiAgentSchedule.update({ where: { id }, data: enabled ? { enabled, nextRunAt: nextRunOf(row) } : { enabled } });
  }
  return true;
}

/** Creates a time-based agent schedule or an event-driven trigger. */
async function createSchedule(companyId, input = {}) {
  const mode = String(input.scheduleType || 'DAILY').toUpperCase();
  const instruction = String(input.instruction || '').trim();
  if (!instruction) throw badRequest('اكتب المطلوب من الوكيل تنفيذه');
  const agentId = input.agentId ? String(input.agentId).trim() : null;

  if (mode === 'EVENT') {
    const eventType = String(input.eventType || '').trim();
    if (!EVENT_TRIGGER_TYPES.has(eventType)) throw badRequest('هذا الحدث غير متاح حاليًا');
    await ensureEventTriggersTable();
    const id = `evt_${crypto.randomBytes(6).toString('hex')}`;
    const threshold = input.threshold !== undefined && input.threshold !== '' ? Number(input.threshold) : null;
    await getSharedPrismaClient().$executeRawUnsafe(
      `INSERT INTO public.agent_event_triggers (id, "companyId", "agentId", "eventType", instruction, threshold, enabled)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
      id,
      String(companyId),
      agentId,
      eventType,
      instruction,
      Number.isFinite(threshold) ? threshold : null,
    );
    return { source: 'event', id, agentId, taskType: eventType, eventType, instruction, scheduleType: 'EVENT', enabled: true, nextRunAt: null, lastRunAt: null };
  }

  const targetTime = mode === 'DAILY' || mode === 'WEEKLY' ? String(input.targetTime || '09:00') : null;
  const dayOfWeek = mode === 'WEEKLY' && input.dayOfWeek ? String(input.dayOfWeek).trim().toUpperCase() : null;
  const intervalMinutes = mode === 'INTERVAL' ? Math.max(15, Number(input.intervalMinutes) || 60) : 1440;
  const effectiveAgentId = agentId || 'growth-director';
  const resolvedScheduleType = mode === 'DAILY' || mode === 'WEEKLY' ? mode : 'INTERVAL';
  const prisma = getSharedPrismaClient();
  const row = await prisma.aiAgentSchedule.create({
    data: {
      companyId: String(companyId),
      agentId: effectiveAgentId,
      taskType: String(input.taskType || `CUSTOM_AGENT_TASK_${crypto.randomBytes(4).toString('hex')}`),
      scheduleType: resolvedScheduleType,
      targetTime,
      intervalMinutes,
      enabled: true,
      nextRunAt: nextRunOf({ scheduleType: resolvedScheduleType, targetTime, intervalMinutes, dayOfWeek }),
      context: dayOfWeek ? { instruction, dayOfWeek } : { instruction },
    },
  });
  return {
    source: 'agent',
    id: row.id,
    agentId: row.agentId,
    taskType: row.taskType,
    instruction,
    scheduleType: resolvedScheduleType,
    dayOfWeek,
    targetTime,
    intervalMinutes,
    enabled: true,
    nextRunAt: row.nextRunAt,
    lastRunAt: null,
  };
}

/** Edits only the given fields; false when the company has no such row. */
async function updateSchedule(companyId, source, id, changes) {
  const body = changes && typeof changes === 'object' ? changes : {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);

  if (source === 'job') throw badRequest('هذه المهمة لا تُعدَّل من هنا');
  if (source !== 'agent' && source !== 'event') throw badRequest('مصدر غير معروف');

  if (source === 'event') {
    if (!has('instruction') && !has('threshold')) throw badRequest('لا يوجد تعديل صالح');
    const sets = [];
    const params = [String(id), String(companyId)];
    if (has('instruction')) {
      const instruction = String(body.instruction ?? '').trim();
      if (!instruction) throw badRequest('اكتب المطلوب من الوكيل تنفيذه');
      sets.push(`instruction = $${params.length + 1}`);
      params.push(instruction);
    }
    if (has('threshold')) {
      const threshold = body.threshold;
      if (threshold !== null && !(typeof threshold === 'number' && Number.isFinite(threshold) && threshold >= 0)) {
        throw badRequest('العتبة غير صالحة');
      }
      sets.push(`threshold = $${params.length + 1}`);
      params.push(threshold);
    }
    await ensureEventTriggersTable();
    const count = await getSharedPrismaClient().$executeRawUnsafe(
      `UPDATE public.agent_event_triggers SET ${sets.join(', ')} WHERE id = $1 AND "companyId" = $2`,
      ...params,
    );
    return count > 0;
  }

  if (!has('instruction') && !has('targetTime') && !has('dayOfWeek') && !has('intervalMinutes')) {
    throw badRequest('لا يوجد تعديل صالح');
  }
  const { aiAgentSchedule } = getSharedPrismaClient();
  const row = await aiAgentSchedule.findFirst({ where: { id, companyId } });
  if (!row) return false;

  // Without a time, a daily or weekly row runs on its interval, and is listed that way.
  const timed = Boolean(row.targetTime) && (row.scheduleType === 'DAILY' || row.scheduleType === 'WEEKLY');
  const weekly = timed && row.scheduleType === 'WEEKLY';
  const data = {};
  let context = null;
  let timingChanged = false;

  if (has('instruction')) {
    const instruction = String(body.instruction ?? '').trim();
    if (!instruction) throw badRequest('اكتب المطلوب من الوكيل تنفيذه');
    context = { ...parse(row.context), instruction };
  }
  if (has('targetTime')) {
    if (!timed) throw badRequest('الوقت لا يناسب هذا النوع');
    if (typeof body.targetTime !== 'string' || !TIME_PATTERN.test(body.targetTime)) throw badRequest('الوقت غير صالح');
    data.targetTime = body.targetTime;
    timingChanged = true;
  }
  if (has('dayOfWeek')) {
    if (!weekly) throw badRequest('يوم الأسبوع لا يناسب هذا النوع');
    const dayOfWeek = String(body.dayOfWeek ?? '').trim().toUpperCase();
    if (!LUXON_WEEKDAY[dayOfWeek]) throw badRequest('يوم الأسبوع غير صالح');
    context = { ...(context || parse(row.context)), dayOfWeek };
    timingChanged = true;
  }
  if (has('intervalMinutes')) {
    if (timed) throw badRequest('الفاصل الزمني لا يناسب هذا النوع');
    if (!Number.isInteger(body.intervalMinutes) || body.intervalMinutes < 15 || body.intervalMinutes > 43200) {
      throw badRequest('الفاصل الزمني غير صالح');
    }
    data.intervalMinutes = body.intervalMinutes;
    timingChanged = true;
  }
  if (context) data.context = context;
  if (timingChanged && row.enabled) data.nextRunAt = nextRunOf({ ...row, ...data });
  await aiAgentSchedule.update({ where: { id }, data });
  return true;
}

/** Removes a schedule; true only when the company had it. */
async function deleteSchedule(companyId, source, id) {
  if (source === 'event') {
    await ensureEventTriggersTable();
    const count = await getSharedPrismaClient().$executeRawUnsafe(
      `DELETE FROM public.agent_event_triggers WHERE id = $1 AND "companyId" = $2`,
      String(id),
      String(companyId),
    );
    return count > 0;
  }
  if (source === 'job') {
    const job = (await aiCronSchedulerService.listJobs(companyId)).find((item) => item.id === id);
    if (!job) return false;
    await aiCronSchedulerService.deleteJob(companyId, id);
    return true;
  }
  const { count } = await getSharedPrismaClient().aiAgentSchedule.deleteMany({ where: { id, companyId } });
  return count > 0;
}

/** Executes a single enabled event trigger against its assigned AI agent. */
async function executeEventTriggerRow(companyId, row, payload = {}) {
  const aiServiceAdminClient = require('./aiServiceAdminClient');
  const targetAgent = row.agentId || 'growth-director';
  const ctxLines = Object.entries(payload || {})
    .slice(0, 8)
    .map(([k, v]) => `- ${k}: ${typeof v === 'object' ? JSON.stringify(v).slice(0, 200) : String(v).slice(0, 200)}`);
  const prompt = [
    `[حدث تلقائي: ${row.eventType}]`,
    row.threshold !== null && row.threshold !== undefined ? `العتبة المحددة: ${row.threshold}` : null,
    ctxLines.length ? `بيانات الحدث:\n${ctxLines.join('\n')}` : null,
    `المطلوب تنفيذه: ${row.instruction}`,
    'قدّم ملخصًا عمليًا مختصرًا، وأي إجراء حساس يجب رفعه كبوابة موافقة.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const outcome = await aiServiceAdminClient.chatWithAgent({
      companyId: String(companyId),
      agentId: String(targetAgent),
      message: prompt,
      threadId: `evt-${row.id}-${Date.now()}`,
    });
    const summary = String(outcome?.reply || outcome?.response || 'تم تنفيذ استجابة الحدث بنجاح').slice(0, 2000);
    await getSharedPrismaClient().$executeRawUnsafe(
      `UPDATE public.agent_event_triggers
       SET "lastRunAt" = CURRENT_TIMESTAMP, "lastStatus" = 'OK', "lastResult" = $3
       WHERE id = $1 AND "companyId" = $2`,
      String(row.id),
      String(companyId),
      summary,
    );
    agentRealtimeBus.emitScheduleRunFinished(companyId, { source: 'event', id: row.id, eventType: row.eventType, failed: false, summary });
    return { ok: true, id: row.id, summary };
  } catch (error) {
    const msg = String(error?.message || 'تعذر تنفيذ استجابة الحدث').slice(0, 500);
    await getSharedPrismaClient().$executeRawUnsafe(
      `UPDATE public.agent_event_triggers
       SET "lastRunAt" = CURRENT_TIMESTAMP, "lastStatus" = 'FAILED', "lastResult" = $3
       WHERE id = $1 AND "companyId" = $2`,
      String(row.id),
      String(companyId),
      msg,
    );
    agentRealtimeBus.emitScheduleRunFinished(companyId, { source: 'event', id: row.id, eventType: row.eventType, failed: true, error: msg });
    return { ok: false, id: row.id, error: msg };
  }
}

/** Dispatches a live domain event (e.g. `competitor.price_changed`) to matching enabled triggers for `companyId`. */
async function dispatchEventTrigger(companyId, eventType, payload = {}) {
  if (!companyId || !EVENT_TRIGGER_TYPES.has(String(eventType || ''))) return { matched: 0, results: [] };
  await ensureEventTriggersTable();
  const rows = await getSharedPrismaClient().$queryRawUnsafe(
    `SELECT id, "agentId", "eventType", instruction, threshold
     FROM public.agent_event_triggers
     WHERE "companyId" = $1 AND "eventType" = $2 AND enabled = TRUE`,
    String(companyId),
    String(eventType),
  );
  if (!rows.length) return { matched: 0, results: [] };
  const metric = Number(payload?.metric ?? payload?.deltaPercent ?? payload?.value);
  const eligible = rows.filter((r) => {
    if (r.threshold === null || r.threshold === undefined || !Number.isFinite(metric)) return true;
    return metric >= Number(r.threshold);
  });
  const results = [];
  for (const row of eligible) {
    results.push(await executeEventTriggerRow(companyId, row, payload));
  }
  return { matched: eligible.length, results };
}

/** Starts it now and answers at once: a run can take minutes. False when it is paused or not the company's. */
async function runNow(companyId, source, id) {
  if (source === 'event') {
    await ensureEventTriggersTable();
    const rows = await getSharedPrismaClient().$queryRawUnsafe(
      `SELECT id, "agentId", "eventType", instruction, threshold
       FROM public.agent_event_triggers
       WHERE id = $1 AND "companyId" = $2 AND enabled = TRUE
       LIMIT 1`,
      String(id),
      String(companyId),
    );
    if (!rows.length) return false;
    void executeEventTriggerRow(companyId, rows[0], { manualRun: true });
    return true;
  }
  if (source === 'job') {
    const job = (await aiCronSchedulerService.listJobs(companyId)).find((item) => item.id === id);
    if (!job?.enabled) return false;
    aiCronSchedulerService
      .executeJob(companyId, id)
      .then(() => agentRealtimeBus.emitScheduleRunFinished(companyId, { source: 'job', id, failed: false }))
      .catch((error) => {
        console.error(`[AgentSchedules] job ${id} failed:`, error.message);
        agentRealtimeBus.emitScheduleRunFinished(companyId, { source: 'job', id, failed: true, error: error.message });
      });
    return true;
  }
  // The worker looks for due schedules every 30 seconds.
  const { count } = await getSharedPrismaClient().aiAgentSchedule.updateMany({
    where: { id, companyId, enabled: true },
    data: { nextRunAt: new Date() },
  });
  return count > 0;
}

/** What scheduled work produced, newest first. */
async function listResults(companyId, limit = 50) {
  const prisma = getSharedPrismaClient();
  const latest = { orderBy: { createdAt: 'desc' }, take: limit };
  const results = await collect([
    prisma.aiAgentRun
      .findMany({
        where: { companyId, providerUsed: 'scheduled_worker' },
        select: { id: true, agentId: true, stepName: true, output: true, createdAt: true },
        ...latest,
      })
      .then((rows) => rows.map((row) => ({ id: row.id, agentId: row.agentId, kind: row.stepName, text: replyOf(row.output), createdAt: row.createdAt }))),
    prisma.aiDeliveryOutbox
      .findMany({ where: { companyId, messageType: 'DAILY_BRIEFING' }, select: { id: true, payload: true, createdAt: true }, ...latest })
      .then((rows) => rows.map((row) => ({ id: row.id, agentId: null, kind: 'DAILY_BRIEFING', text: row.payload, createdAt: row.createdAt }))),
    prisma.activityLog
      .findMany({ where: { companyId, category: 'AOV_REPORT' }, select: { id: true, metadata: true, createdAt: true }, ...latest })
      .then((rows) => rows.map((row) => ({ id: row.id, agentId: null, kind: 'AOV_SPECIALIST', text: parse(row.metadata).reportText, createdAt: row.createdAt }))),
  ]);
  return results
    .filter((item) => item.text)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, limit);
}

module.exports = { listSchedules, createSchedule, updateSchedule, deleteSchedule, setEnabled, runNow, listResults, dispatchEventTrigger };
