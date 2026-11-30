/**
 * ARC-1 P4 — metrics backfill for legacy HTML reports.
 *
 * Scope: competitor-daily 2026-11-05 → 2026-11-16, max 10 reports per run,
 * `metrics` only. `html`, `title` and `slug` are never rewritten — a sha256 of
 * the html is taken before and after every update and must match.
 * Idempotent: reports that already have metrics are skipped.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('../sharedDatabase');
const { deriveMetricsFromHtml, validateMetrics } = require('./metricsSchema');

const BACKFILL_DEFAULTS = {
  typeSlug: 'competitor-daily',
  from: '2026-11-05',
  to: '2026-11-16',
  limit: 10,
};
const MAX_PER_RUN = 10;
const SCAN_LIMIT = 500;

function sha256(value) {
  return crypto.createHash('sha256').update(String(value ?? ''), 'utf8').digest('hex');
}

function dayStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error(`invalid date: ${dateStr}`);
  return d;
}

function dayEnd(dateStr) {
  const d = new Date(`${dateStr}T23:59:59.999Z`);
  if (Number.isNaN(d.getTime())) throw new Error(`invalid date: ${dateStr}`);
  return d;
}

/**
 * @returns {Promise<{typeSlug:string,from:string,to:string,scanned:number,
 *   updated:number,skipped:number,remaining:number,hashesOk:boolean,
 *   errors:Array<{id:string,errors:string[]}>,details:Array<object>}>}
 */
async function backfillMetrics({
  companyId,
  typeSlug = BACKFILL_DEFAULTS.typeSlug,
  from = BACKFILL_DEFAULTS.from,
  to = BACKFILL_DEFAULTS.to,
  limit = BACKFILL_DEFAULTS.limit,
} = {}) {
  if (!companyId) throw new Error('companyId is required');

  const prisma = getSharedPrismaClient();
  const cap = Math.min(Math.max(Number(limit) || MAX_PER_RUN, 1), MAX_PER_RUN);

  const rows = await prisma.agentReport.findMany({
    where: {
      companyId,
      type: { slug: typeSlug },
      // The report's day is `periodLabel`; legacy rows without it fall back to createdAt.
      OR: [
        { periodLabel: { gte: from, lte: to } },
        { periodLabel: null, createdAt: { gte: dayStart(from), lte: dayEnd(to) } },
      ],
    },
    select: {
      id: true,
      html: true,
      metrics: true,
      periodLabel: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: SCAN_LIMIT,
  });

  const scanned = (rows || []).length;
  const pending = (rows || []).filter((row) => row.metrics === null || row.metrics === undefined);
  const skipped = scanned - pending.length;
  const batch = pending.slice(0, cap);

  let updated = 0;
  let hashesOk = true;
  const errors = [];
  const details = [];

  for (const row of batch) {
    const hashBefore = sha256(row.html);
    const metrics = deriveMetricsFromHtml(row.html, {
      periodLabel: row.periodLabel,
      createdAt: row.createdAt,
    });

    const check = validateMetrics(metrics);
    if (!check.ok) {
      errors.push({ id: row.id, errors: check.errors });
      continue;
    }

    await prisma.agentReport.update({
      where: { id: row.id },
      data: { metrics },
    });

    const after = await prisma.agentReport.findFirst({
      where: { id: row.id },
      select: { html: true },
    });
    const hashAfter = sha256(after?.html);
    const unchanged = hashAfter === hashBefore;
    if (!unchanged) hashesOk = false;

    updated += 1;
    details.push({
      id: row.id,
      htmlHashBefore: hashBefore,
      htmlHashAfter: hashAfter,
      hashesOk: unchanged,
      itemsNew: metrics.coverage.itemsNew,
      sourcesTotal: metrics.coverage.sourcesTotal,
    });
  }

  return {
    typeSlug,
    from,
    to,
    scanned,
    updated,
    skipped,
    remaining: pending.length - updated,
    hashesOk,
    errors,
    details,
  };
}

module.exports = {
  BACKFILL_DEFAULTS,
  MAX_PER_RUN,
  sha256,
  backfillMetrics,
};
