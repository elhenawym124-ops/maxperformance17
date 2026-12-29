'use strict';

const PAGE_KINDS = ['product', 'checkout', 'shop', 'home', 'other'];
const METRIC_COLUMNS = new Set(['lcp', 'fvp', 'inp', 'ttfb', 'cls']);
const MIN_VALUE = 0;
const MAX_VALUE = 600000;
const RETENTION_DAYS = 60;

let saveWarned = false;

function resolvePageKind(rawPath) {
  let p = String(rawPath || '/').split('?')[0].split('#')[0].toLowerCase();
  if (!p.startsWith('/')) p = `/${p}`;
  if (p.length > 1) p = p.replace(/\/+$/, '');

  if (p === '/store') p = '/';
  else if (p.startsWith('/store/')) p = p.slice('/store'.length);

  if (p === '/') return 'home';

  if (
    p === '/product' ||
    p.startsWith('/product/') ||
    p === '/products' ||
    p.startsWith('/products/') ||
    p === '/shop/products' ||
    p.startsWith('/shop/products/')
  ) {
    return 'product';
  }

  if (
    p === '/checkout' ||
    p.startsWith('/checkout/') ||
    p === '/cart' ||
    p.startsWith('/cart/') ||
    p === '/order-offer' ||
    p.startsWith('/order-offer/') ||
    p === '/thank-you' ||
    p.startsWith('/thank-you/')
  ) {
    return 'checkout';
  }

  if (
    p === '/shop' ||
    p.startsWith('/shop/') ||
    p === '/sale' ||
    p.startsWith('/sale/') ||
    p.startsWith('/collections')
  ) {
    return 'shop';
  }

  return 'other';
}

async function saveWebVital(prisma, { companyId, path, metrics } = {}) {
  try {
    if (!prisma || !companyId || !Array.isArray(metrics) || metrics.length === 0) {
      return null;
    }

    const data = {};
    for (const metric of metrics) {
      if (!metric || typeof metric.name !== 'string') continue;
      const col = metric.name.trim().toLowerCase();
      if (!METRIC_COLUMNS.has(col)) continue;

      const num = Number(metric.value);
      if (!Number.isFinite(num) || num < MIN_VALUE || num > MAX_VALUE) continue;

      data[col] = Math.round(num);
    }

    if (Object.keys(data).length === 0) {
      return null;
    }

    return await prisma.storefrontWebVital.create({
      data: {
        companyId,
        pageKind: resolvePageKind(path),
        ...data,
      },
    });
  } catch (error) {
    if (!saveWarned) {
      saveWarned = true;
      console.warn(
        '[StorefrontSpeed] failed to persist web vital (logged once per process):',
        error?.message || error,
      );
    }
    return null;
  }
}

function toNumber(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatDay(value) {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value || '').slice(0, 10);
}

async function getDailySpeed(
  prisma,
  { days = 14, pageKind = 'product', minSamples = 30 } = {},
) {
  const safeDays = Math.min(60, Math.max(1, Math.floor(Number(days) || 14)));
  const safePageKind = PAGE_KINDS.includes(pageKind) ? pageKind : 'product';
  const safeMinSamples = Math.max(1, Math.floor(Number(minSamples) || 30));

  const rawRows = await prisma.$queryRaw`
    SELECT
      "companyId",
      TO_CHAR(DATE_TRUNC('day', "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Cairo'), 'YYYY-MM-DD') AS day,
      COUNT(*)::int AS samples,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY fvp) AS "fvpP50",
      percentile_cont(0.75) WITHIN GROUP (ORDER BY fvp) AS "fvpP75",
      percentile_cont(0.5) WITHIN GROUP (ORDER BY lcp) AS "lcpP50",
      percentile_cont(0.75) WITHIN GROUP (ORDER BY lcp) AS "lcpP75",
      percentile_cont(0.75) WITHIN GROUP (ORDER BY inp) AS "inpP75",
      percentile_cont(0.75) WITHIN GROUP (ORDER BY ttfb) AS "ttfbP75"
    FROM storefront_web_vitals
    WHERE "pageKind" = ${safePageKind}
      AND "createdAt" >= (NOW() AT TIME ZONE 'UTC') - (${safeDays}::int * INTERVAL '1 day')
    GROUP BY "companyId", day
    HAVING COUNT(*) >= ${safeMinSamples}
    ORDER BY day DESC, samples DESC
  `;

  return (rawRows || []).map((row) => ({
    companyId: String(row.companyId),
    day: formatDay(row.day),
    samples: toNumber(row.samples) ?? 0,
    fvpP50: toNumber(row.fvpP50),
    fvpP75: toNumber(row.fvpP75),
    lcpP50: toNumber(row.lcpP50),
    lcpP75: toNumber(row.lcpP75),
    inpP75: toNumber(row.inpP75),
    ttfbP75: toNumber(row.ttfbP75),
  }));
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function findRegressions(rows, day) {
  if (!Array.isArray(rows) || !day) return [];

  const byCompany = new Map();
  for (const row of rows) {
    if (!row || !row.companyId || !row.day) continue;
    let list = byCompany.get(row.companyId);
    if (!list) {
      list = [];
      byCompany.set(row.companyId, list);
    }
    list.push(row);
  }

  const regressions = [];

  for (const [companyId, companyRows] of byCompany.entries()) {
    const target = companyRows.find((r) => r.day === day);
    if (!target) continue;

    const useFvp = target.fvpP75 !== null && target.fvpP75 !== undefined;
    const metric = useFvp ? 'fvp' : 'lcp';
    const field = useFvp ? 'fvpP75' : 'lcpP75';
    const value = toNumber(target[field]);
    if (value === null) continue;

    const earlierValues = companyRows
      .filter((r) => r.day < day)
      .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
      .slice(0, 7)
      .map((r) => toNumber(r[field]))
      .filter((v) => v !== null);

    if (earlierValues.length < 3) continue;

    const baseline = median(earlierValues);
    if (value >= baseline * 1.3 && value - baseline >= 400) {
      regressions.push({
        companyId,
        metric,
        value,
        baseline,
        samples: toNumber(target.samples) ?? 0,
      });
    }
  }

  return regressions;
}

function getCairoYesterday(now = new Date()) {
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(yesterday);
}

function formatSeconds(ms) {
  return (ms / 1000).toFixed(1);
}

async function runDailyStoreSpeedReport(prisma, now = new Date()) {
  try {
    const day = getCairoYesterday(now);
    const rows = await getDailySpeed(prisma, {
      days: 14,
      pageKind: 'product',
      minSamples: 30,
    });
    const regressions = findRegressions(rows, day);

    if (regressions.length > 0) {
      const companyIds = regressions.map((r) => r.companyId);
      const companies = await prisma.company.findMany({
        where: { id: { in: companyIds } },
        select: { id: true, name: true },
      });
      const nameById = new Map((companies || []).map((c) => [c.id, c.name]));

      for (const reg of regressions) {
        const storeName = nameById.get(reg.companyId) || reg.companyId;
        const metricLabel = reg.metric === 'fvp' ? 'صورة المنتج' : 'أكبر عنصر';
        const description = `سرعة متجر ${storeName} نزلت امبارح: ${metricLabel} ظهرت لـ75% من الزوار خلال ${formatSeconds(reg.value)} ثانية، والمعتاد ${formatSeconds(reg.baseline)} ثانية (${reg.samples} زيارة).`;

        await prisma.activityLog.create({
          data: {
            companyId: reg.companyId,
            category: 'PERFORMANCE',
            action: 'STOREFRONT_SPEED_REGRESSION',
            description,
            targetType: 'COMPANY',
            targetId: reg.companyId,
            targetName: storeName,
            severity: 'HIGH',
            isSuccess: true,
            metadata: JSON.stringify({
              day,
              metric: reg.metric,
              value: reg.value,
              baseline: reg.baseline,
              samples: reg.samples,
            }),
          },
        });
      }
    }

    const cutoff = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
    await prisma.storefrontWebVital.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });

    const stores = new Set(rows.filter((r) => r.day === day).map((r) => r.companyId)).size;
    return { day, stores, regressions };
  } catch (error) {
    console.error('[StorefrontSpeed] daily report failed:', error);
    return { error: error?.message || String(error) };
  }
}

module.exports = {
  PAGE_KINDS,
  resolvePageKind,
  saveWebVital,
  getDailySpeed,
  findRegressions,
  runDailyStoreSpeedReport,
};
