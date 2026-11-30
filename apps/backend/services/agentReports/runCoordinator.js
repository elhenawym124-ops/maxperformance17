/**
 * ARC-1 P3 — coordinator for the agent reports daily cycle.
 *
 * One generator failing never blocks the rest: every execution is recorded in
 * agent_report_runs, a single-source failure surfaces as PARTIAL (coverage shows
 * the gap), and a hard failure is recorded FAILED with an internal alert.
 */

const { formatInTimeZone } = require('date-fns-tz');
const { getSharedPrismaClient } = require('../sharedDatabase');
const { listGenerators, getGenerator } = require('./generators');
const {
  RUN_STATUS,
  withRetry,
  startRun,
  finishRun,
  coverageRatio,
  isCoverageOk,
  notifyRunIssue,
  COVERAGE_THRESHOLD,
} = require('./reportRuns');

const DEFAULT_TZ = 'Africa/Cairo';

function isoDay(date = new Date(), timeZone = DEFAULT_TZ) {
  return formatInTimeZone(date, timeZone, 'yyyy-MM-dd');
}

/**
 * Companies that actually use agent reports (they have at least one active type).
 */
async function resolveTargetCompanies(prisma = getSharedPrismaClient()) {
  const types = await prisma.agentReportType.findMany({
    where: { isActive: true },
    select: { companyId: true },
  });
  const ids = new Set();
  for (const row of types || []) {
    if (row?.companyId) ids.add(row.companyId);
  }
  return Array.from(ids);
}

/**
 * Runs one generator for one company and persists the run row.
 * `generator` can be injected (tests / future external generators).
 */
async function runType({
  companyId,
  typeSlug,
  from = null,
  to = null,
  trigger = 'cron',
  generator = null,
  retryOptions = null,
}) {
  const entry = generator || getGenerator(typeSlug);
  if (!entry) {
    return { typeSlug, status: RUN_STATUS.SKIPPED, reason: 'unknown-generator' };
  }

  const run = await startRun({
    companyId,
    typeId: entry.typeId || null,
    typeSlug: entry.slug,
    trigger,
  });

  // Gate rule: a generator missing from the repo is recorded SKIPPED, never faked.
  if (entry.enabled !== true) {
    const reason = entry.reason || 'generator disabled';
    const finished = await finishRun(run.id, {
      status: RUN_STATUS.SKIPPED,
      attempt: 1,
      error: `SKIPPED: ${reason}`,
    });
    console.log(`[agent-reports] SKIPPED ${entry.slug} (company=${companyId}) — ${reason}`);
    return { runId: run.id, typeSlug: entry.slug, status: RUN_STATUS.SKIPPED, reason, run: finished };
  }

  try {
    const { value, attempts } = await withRetry(
      () => entry.run({ companyId, from, to }),
      retryOptions || {},
    );

    const itemsNew = Number.isFinite(Number(value?.itemsNew)) ? Number(value.itemsNew) : 0;
    const ratio = coverageRatio(value?.coverage);
    const coverageOk = isCoverageOk(ratio);
    const status = coverageOk ? RUN_STATUS.SUCCESS : RUN_STATUS.PARTIAL;

    const finished = await finishRun(run.id, {
      status,
      itemsNew,
      coverageOk,
      error: coverageOk
        ? null
        : `coverage ${Math.round(ratio * 100)}% < ${Math.round(COVERAGE_THRESHOLD * 100)}%`,
      attempt: attempts,
    });

    if (!coverageOk) {
      await notifyRunIssue({ companyId, typeSlug: entry.slug, status, ratio });
    }

    return {
      runId: run.id,
      typeSlug: entry.slug,
      status,
      itemsNew,
      coverageOk,
      coverageRatio: ratio,
      attempts,
      reportId: value?.reportId || null,
      run: finished,
    };
  } catch (error) {
    const attempts = Number(error?.attempts) || 1;
    const message = String(error?.message || error).slice(0, 1000);
    const finished = await finishRun(run.id, {
      status: RUN_STATUS.FAILED,
      coverageOk: false,
      error: message,
      attempt: attempts,
    });
    await notifyRunIssue({
      companyId,
      typeSlug: entry.slug,
      status: RUN_STATUS.FAILED,
      ratio: null,
      error: message,
    });
    return {
      runId: run.id,
      typeSlug: entry.slug,
      status: RUN_STATUS.FAILED,
      error: message,
      attempts,
      run: finished,
    };
  }
}

/**
 * Runs the whole registry for every company that uses agent reports.
 * Weekly generators (competitor-analysis) only fire on their day (Sunday).
 */
async function runAll({
  trigger = 'cron',
  now = new Date(),
  from = null,
  to = null,
  generators = null,
  retryOptions = null,
  timeZone = DEFAULT_TZ,
} = {}) {
  const companyIds = await resolveTargetCompanies();
  const entries = generators || listGenerators();
  const weekday = formatInTimeZone(now, timeZone, 'i'); // 1..7, 7 = Sunday
  const results = [];

  for (const companyId of companyIds) {
    for (const entry of entries) {
      if (entry.weekly && String(weekday) !== String(entry.weeklyDay ?? 7)) {
        results.push({
          companyId,
          typeSlug: entry.slug,
          status: RUN_STATUS.SKIPPED,
          reason: 'not-scheduled-today',
        });
        continue;
      }

      const result = await runType({
        companyId,
        typeSlug: entry.slug,
        from,
        to,
        trigger,
        generator: entry,
        retryOptions,
      });
      results.push({ companyId, ...result });
    }
  }

  return { companies: companyIds.length, results };
}

module.exports = {
  DEFAULT_TZ,
  isoDay,
  resolveTargetCompanies,
  runType,
  runAll,
};
