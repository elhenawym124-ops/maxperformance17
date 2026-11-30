/**
 * ARC-1 P3 — run bookkeeping for the agent reports cycle.
 *
 * - startRun / finishRun: one row per generator execution (agent_report_runs)
 * - withRetry: 3 attempts by default with increasing backoff (30s · 120s,
 *   overridable via AGENT_REPORTS_RETRY_ATTEMPTS / AGENT_REPORTS_RETRY_BACKOFF_MS)
 * - coverageRatio: sourcesOk / sourcesTotal, < 0.8 => PARTIAL + internal alert
 * - notifyRunIssue: internal notification service only. No external channel is
 *   configured for these alerts, so every alert logs `whatsapp: not-configured`.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');

const getPrisma = () => getSharedPrismaClient();

const COVERAGE_THRESHOLD = 0.8;
const DEFAULT_ATTEMPTS = 3;
const DEFAULT_BACKOFF_MS = [30000, 120000];
const RUN_STATUS = {
  RUNNING: 'RUNNING',
  SUCCESS: 'SUCCESS',
  PARTIAL: 'PARTIAL',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
};

function resolveRetryOptions(overrides = {}) {
  const envAttempts = Number(process.env.AGENT_REPORTS_RETRY_ATTEMPTS);
  const attempts =
    overrides.attempts !== undefined
      ? Math.max(Number(overrides.attempts) || 1, 1)
      : Number.isFinite(envAttempts) && envAttempts > 0
        ? Math.floor(envAttempts)
        : DEFAULT_ATTEMPTS;

  let backoffMs = overrides.backoffMs;
  if (backoffMs === undefined) {
    const envRaw = process.env.AGENT_REPORTS_RETRY_BACKOFF_MS;
    if (envRaw && String(envRaw).trim()) {
      backoffMs = String(envRaw)
        .split(',')
        .map((part) => Math.max(Number(part.trim()) || 0, 0));
    } else {
      backoffMs = DEFAULT_BACKOFF_MS;
    }
  }

  return { attempts, backoffMs };
}

/**
 * Backoff for the failed attempt at `attemptIndex` (0-based).
 * Array => per-attempt values (last one repeats); number => base * 2^n.
 */
function backoffFor(backoffMs, attemptIndex) {
  if (Array.isArray(backoffMs)) {
    if (backoffMs.length === 0) return 0;
    const value = backoffMs[Math.min(attemptIndex, backoffMs.length - 1)];
    return Math.max(Number(value) || 0, 0);
  }
  const base = Math.max(Number(backoffMs) || 0, 0);
  return base * Math.pow(2, attemptIndex);
}

const defaultSleep = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

/**
 * Runs fn up to `attempts` times, waiting `backoffMs` between failures.
 * @returns {Promise<{ value: any, attempts: number }>}
 */
async function withRetry(fn, options = {}) {
  const { attempts, backoffMs } = resolveRetryOptions(options);
  const wait = typeof options.sleep === 'function' ? options.sleep : defaultSleep;
  const errors = [];

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const value = await fn(attempt);
      return { value, attempts: attempt };
    } catch (error) {
      errors.push(error);
      if (typeof options.onAttemptError === 'function') {
        try {
          options.onAttemptError(error, attempt);
        } catch (_) {
          /* observer must never break the retry loop */
        }
      }
      if (attempt < attempts) {
        await wait(backoffFor(backoffMs, attempt - 1));
      }
    }
  }

  const finalError = errors[errors.length - 1] || new Error('withRetry exhausted without an error');
  finalError.attempts = errors.length;
  finalError.errors = errors;
  throw finalError;
}

async function startRun({ companyId, typeId = null, typeSlug, trigger = 'cron' }) {
  return getPrisma().agentReportRun.create({
    data: {
      companyId,
      typeId: typeId || null,
      typeSlug,
      status: RUN_STATUS.RUNNING,
      trigger: trigger || 'cron',
    },
  });
}

async function finishRun(id, { status, itemsNew = 0, coverageOk = false, error = null, attempt = 1 } = {}) {
  return getPrisma().agentReportRun.update({
    where: { id },
    data: {
      status,
      itemsNew: Number.isFinite(Number(itemsNew)) ? Number(itemsNew) : 0,
      coverageOk: Boolean(coverageOk),
      error: error ? String(error).slice(0, 1000) : null,
      attempt: Math.max(Number(attempt) || 1, 1),
      endedAt: new Date(),
    },
  });
}

function coverageRatio(coverage) {
  const total = Number(coverage?.sourcesTotal);
  const ok = Number(coverage?.sourcesOk);
  if (!Number.isFinite(total) || total <= 0) return 0;
  const ratio = (Number.isFinite(ok) ? ok : 0) / total;
  return Math.max(0, Math.min(1, ratio));
}

function isCoverageOk(ratio) {
  return Number(ratio) >= COVERAGE_THRESHOLD;
}

/**
 * Internal alert only. Never sends anything to customers/leads and never opens
 * an external channel: the run is annotated with `whatsapp: not-configured`.
 */
async function notifyRunIssue({ companyId, typeSlug, status, ratio = null, error = null }) {
  const failed = status === RUN_STATUS.FAILED;
  const percent = ratio === null || ratio === undefined ? null : Math.round(Number(ratio) * 100);
  const title = failed
    ? `فشل تشغيل تقرير الوكيل (${typeSlug})`
    : `تغطية منخفضة لتقرير الوكيل (${typeSlug})`;
  const message = failed
    ? `تشغيل تقرير «${typeSlug}» فشل بعد كل المحاولات. السبب: ${String(error || 'غير معروف').slice(0, 300)}`
    : `تشغيل تقرير «${typeSlug}» اكتمل بتغطية ${percent}% وهي أقل من حد ${Math.round(
        COVERAGE_THRESHOLD * 100,
      )}%. التقرير مسجّل PARTIAL والمصادر الناقصة ظاهرة في coverage.`;

  let notification = null;
  try {
    const { createNotification } = require('../notificationService');
    notification = await createNotification({
      companyId,
      title,
      message,
      type: 'SYSTEM',
      metadata: {
        source: 'agent-reports',
        typeSlug,
        status,
        coverageRatio: ratio,
        whatsapp: 'not-configured',
      },
      dedupeKey: `agent-reports:${companyId}:${typeSlug}:${status}`,
      windowMinutes: 30,
    });
  } catch (notifyError) {
    console.warn('[agent-reports] internal notification failed:', notifyError.message);
  }

  console.log(
    `[agent-reports] alert status=${status} type=${typeSlug} company=${companyId} coverage=${
      percent === null ? 'n/a' : `${percent}%`
    } whatsapp=not-configured`,
  );

  return notification;
}

module.exports = {
  COVERAGE_THRESHOLD,
  DEFAULT_ATTEMPTS,
  DEFAULT_BACKOFF_MS,
  RUN_STATUS,
  resolveRetryOptions,
  backoffFor,
  withRetry,
  startRun,
  finishRun,
  coverageRatio,
  isCoverageOk,
  notifyRunIssue,
};
