/**
 * What AI really cost, per company.
 *
 * Every model call an agent makes is a row in ai.ai_usage_events with its tokens, and with the price
 * when the provider reports one. The rest is priced from its tokens. Images are only in
 * public.ai_provider_logs, which is also where every request is counted.
 */
const { getSharedPrismaClient } = require('./sharedDatabase');
const { estimateProviderCost } = require('../config/modelCosts');

const PLATFORM = 'platform';
const DAY_MS = 24 * 60 * 60 * 1000;
const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits;

const emptyCompany = (id, name) => ({
  id, name, totalRequests: 0, successCount: 0, failedCount: 0, totalTokens: 0, totalCost: 0,
  totalLatency: 0, models: {}, providers: {}, lastActivity: null,
});

async function readUsage(prisma, days) {
  return prisma.$queryRaw`
    SELECT company_id AS "companyId", model, cost_usd IS NOT NULL AS "reported",
           -- DeepSeek peak hours: 01-04 and 06-10 UTC, Monday to Friday.
           (extract(isodow FROM created_at AT TIME ZONE 'UTC') < 6
             AND extract(hour FROM created_at AT TIME ZONE 'UTC') IN (1, 2, 3, 6, 7, 8, 9)) AS "peak",
           count(*)::int AS "requests",
           sum(input_tokens)::float8 AS "input", sum(output_tokens)::float8 AS "output",
           sum(coalesce((metadata->>'cached_tokens')::bigint, 0))::float8 AS "cached",
           coalesce(sum(cost_usd), 0)::float8 AS "cost"
    FROM ai.ai_usage_events
    WHERE status = 'success' AND created_at >= now() - make_interval(days => ${days}::int)
    GROUP BY 1, 2, 3, 4
  `;
}

async function readImages(prisma, days) {
  return prisma.$queryRaw`
    SELECT "companyId", model, count(*)::int AS "requests",
           count(*) FILTER (WHERE metadata ~ '"cost":[0-9]')::int AS "priced",
           coalesce(sum(substring(metadata from '"cost":([0-9][0-9.eE-]*)')::float8), 0)::float8 AS "cost"
    FROM public.ai_provider_logs
    WHERE scope = 'image_generation' AND status = 'success'
      AND "createdAt" >= (now() AT TIME ZONE 'UTC') - make_interval(days => ${days}::int)
    GROUP BY 1, 2
  `;
}

async function getCompanyConsumption(days) {
  const prisma = getSharedPrismaClient();
  const since = new Date(Date.now() - days * DAY_MS);
  const [requests, companiesList, usage, images, [{ first } = {}]] = await Promise.all([
    prisma.aiProviderLog.groupBy({
      by: ['companyId', 'provider', 'model', 'status'],
      _count: { id: true },
      _sum: { latencyMs: true },
      _max: { createdAt: true },
      where: { createdAt: { gte: since } },
    }),
    prisma.company.findMany({ select: { id: true, name: true } }),
    readUsage(prisma, days),
    readImages(prisma, days),
    prisma.$queryRaw`SELECT min(created_at) AS "first" FROM ai.ai_usage_events`,
  ]);

  const known = new Map(companiesList.map((c) => [c.id, c.name]));
  const companies = new Map();
  // Work no company asked for still costs money, so it gets a row of its own.
  const companyOf = (id) => {
    const key = known.has(id) ? id : PLATFORM;
    if (!companies.has(key)) companies.set(key, emptyCompany(key, known.get(id) || 'المنصة نفسها'));
    return companies.get(key);
  };

  const modelCounts = {};
  for (const row of requests) {
    const company = companyOf(row.companyId);
    const count = row._count.id;
    company.totalRequests += count;
    if (row.status === 'success' || row.status === 'ok') company.successCount += count;
    else company.failedCount += count;
    company.totalLatency += row._sum.latencyMs || 0;
    if (row.provider) company.providers[row.provider] = (company.providers[row.provider] || 0) + count;
    if (row.model) {
      company.models[row.model] = (company.models[row.model] || 0) + count;
      modelCounts[row.model] = (modelCounts[row.model] || 0) + count;
    }
    if (!company.lastActivity || row._max.createdAt > company.lastActivity) company.lastActivity = row._max.createdAt;
  }

  const unpriced = {};
  const addUnpriced = (model, count) => {
    if (count > 0) unpriced[model || 'unknown'] = (unpriced[model || 'unknown'] || 0) + count;
  };
  for (const row of usage) {
    const company = companyOf(row.companyId);
    company.totalTokens += row.input + row.output;
    const cost = row.reported ? row.cost : estimateProviderCost(row.model, row);
    if (cost === null) addUnpriced(row.model, row.requests);
    else company.totalCost += cost;
  }
  for (const row of images) {
    companyOf(row.companyId).totalCost += row.cost;
    addUnpriced(row.model, row.requests - row.priced);
  }

  const list = [...companies.values()]
    .map((c) => ({ ...c, totalCost: round(c.totalCost, 4) }))
    .sort((a, b) => b.totalCost - a.totalCost);
  const total = (field) => list.reduce((sum, c) => sum + c[field], 0);
  const totalRequests = total('totalRequests');
  const failedCount = total('failedCount');

  return {
    summary: {
      totalCost: round(total('totalCost'), 2),
      totalRequests,
      activeCompanies: list.filter((c) => c.id !== PLATFORM).length,
      failedCount,
      errorRate: totalRequests ? round((failedCount / totalRequests) * 100, 2) : 0,
      periodDays: days,
      // Set when the period starts before costs were recorded.
      costSince: first && first - since > DAY_MS ? first : null,
      unpriced: Object.entries(unpriced).map(([model, count]) => ({ model, count })).sort((a, b) => b.count - a.count),
    },
    modelDistribution: Object.entries(modelCounts)
      .map(([model, count]) => ({ model, count, pct: totalRequests ? round((count / totalRequests) * 100, 2) : 0 }))
      .sort((a, b) => b.count - a.count),
    companies: list,
  };
}

module.exports = { getCompanyConsumption };
