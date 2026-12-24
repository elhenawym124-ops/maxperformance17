/**
 * What the company's agents do on a timetable, and what came out of it.
 * Two schedulers feed it: the company's own jobs (aiCronSchedulerService), and the agents' schedules
 * in ai_agent_schedules, which the ai-service worker runs. Reading either one changes nothing.
 */

const { DateTime } = require('luxon');
const { getSharedPrismaClient } = require('./sharedDatabase');
const aiCronSchedulerService = require('./aiCronSchedulerService');

const parse = (value) => {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(value) || {}; } catch (_) { return {}; }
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
  return rows.map((row) => ({
    source: 'agent',
    id: row.id,
    agentId: row.agentId,
    taskType: row.taskType,
    instruction: String(parse(row.context).instruction || '').trim() || null,
    scheduleType: row.scheduleType === 'DAILY' && row.targetTime ? 'DAILY' : 'INTERVAL',
    targetTime: row.targetTime,
    intervalMinutes: row.intervalMinutes,
    enabled: row.enabled,
    nextRunAt: row.enabled ? row.nextRunAt : null,
    lastRunAt: row.lastRunAt,
    lastFailed: FAILED.test(row.lastStatus || ''),
    // Claimed by the worker and not finished; one that never finished is not running forever.
    running: row.lastStatus === 'ENQUEUED' && Date.now() - new Date(row.lastRunAt) < RUN_LIMIT_MS,
    lastResult: replyOf(runs.find((run) => run.taskId === row.lastTaskId)?.output),
  }));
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

const listSchedules = (companyId) => collect([agentSchedules(companyId), companyJobs(companyId)]);

/** The worker runs whatever is enabled and due, so a schedule paused for days must not come back overdue. */
function nextRunOf({ scheduleType, targetTime, intervalMinutes, timezone }) {
  const now = DateTime.now().setZone(timezone || 'Africa/Cairo');
  const [hour, minute] = String(targetTime || '').split(':').map(Number);
  if (scheduleType !== 'DAILY' || !Number.isInteger(hour)) return now.plus({ minutes: Math.max(intervalMinutes || 30, 1) }).toJSDate();
  const today = now.set({ hour, minute: minute || 0, second: 0, millisecond: 0 });
  return (today > now ? today : today.plus({ days: 1 })).toJSDate();
}

/** False when the company has no such schedule. */
async function setEnabled(companyId, source, id, enabled) {
  if (source === 'job') return aiCronSchedulerService.setJobEnabled(companyId, id, enabled);
  const { aiAgentSchedule } = getSharedPrismaClient();
  const row = await aiAgentSchedule.findFirst({ where: { id, companyId } });
  if (!row) return false;
  if (row.enabled !== enabled) {
    await aiAgentSchedule.update({ where: { id }, data: enabled ? { enabled, nextRunAt: nextRunOf(row) } : { enabled } });
  }
  return true;
}

/** Starts it now and answers at once: a run can take minutes. False when it is paused or not the company's. */
async function runNow(companyId, source, id) {
  if (source === 'job') {
    const job = (await aiCronSchedulerService.listJobs(companyId)).find((item) => item.id === id);
    if (!job?.enabled) return false;
    aiCronSchedulerService.executeJob(companyId, id).catch((error) => console.error(`[AgentSchedules] job ${id} failed:`, error.message));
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

module.exports = { listSchedules, setEnabled, runNow, listResults };
