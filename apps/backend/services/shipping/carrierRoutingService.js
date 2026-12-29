/**
 * Deterministic carrier routing for automatic order dispatch.
 *
 * Per-carrier rules live in ShippingCompany.settings (no schema migration):
 *   routingPriority: number (lower wins, default 100)
 *   coverageGovernorates: string[] | comma-separated string (empty = all Egypt)
 *   maxCodAmount: number (0/empty = no limit)
 *   dailyLimit: integer (0/empty = no limit) — counted from today's non-cancelled shipments
 */

const { normalizeGovernorateName } = require('../../utils/orderLocationNormalizer');
const { calculateCollectableCodAmount } = require('../../utils/shippingFinancialUtils');
const { describeAccount } = require('./carrierAccounts');

const DEFAULT_PRIORITY = 100;

function parseSettings(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function parseList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v || '').trim()).filter(Boolean);
  if (typeof value !== 'string') return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v || '').trim()).filter(Boolean);
    } catch (_) {}
  }
  return trimmed.split(/[,،\n]+/).map((v) => v.trim()).filter(Boolean);
}

// Rules repeat the same governorate names for every order, and normalizing one
// is costly string matching (~0.1ms, thousands of calls per orders page). The
// result depends only on the name, so compute it once.
const ruleGovernorates = new Map();
function normalizeRuleGovernorate(name) {
  let normalized = ruleGovernorates.get(name);
  if (normalized === undefined) {
    normalized = normalizeGovernorateName(name) || name;
    if (ruleGovernorates.size >= 2000) ruleGovernorates.clear();
    ruleGovernorates.set(name, normalized);
  }
  return normalized;
}

function getCarrierRoutingPolicy(carrier = {}) {
  const settings = parseSettings(carrier.settings);
  const rawPriority = Number(settings.routingPriority);
  const rawMaxCod = Number(settings.maxCodAmount);
  const rawDailyLimit = Number(settings.dailyLimit);
  const coverageGovernorates = [
    ...new Set(
      parseList(settings.coverageGovernorates)
        .map(normalizeRuleGovernorate)
        .filter(Boolean),
    ),
  ];

  return {
    priority: Number.isFinite(rawPriority) && rawPriority >= 0 ? rawPriority : DEFAULT_PRIORITY,
    coverageGovernorates,
    maxCodAmount: Number.isFinite(rawMaxCod) && rawMaxCod > 0 ? rawMaxCod : null,
    dailyLimit: Number.isFinite(rawDailyLimit) && rawDailyLimit > 0 ? Math.floor(rawDailyLimit) : null,
    autoCreateShipments: settings.autoCreateShipments === true,
    shipmentCreateTrigger: settings.shipmentCreateTrigger || null,
  };
}

/**
 * Evaluate carriers against an order and pick the highest-priority eligible one.
 * Ties are broken deterministically by creation date (oldest account first), then id.
 *
 * @param {Object} params
 * @param {Object} params.order
 * @param {Array} params.carriers
 * @param {Map<string, number>|Object<string, number>} [params.todayCounts]
 * @returns {{carrier: Object|null, eligibleCount: number, evaluated: Array, excluded: Array, codAmount: number, normalizedGovernorate: string|null}}
 */
function selectCarrierForOrder({ order = {}, carriers = [], todayCounts = null } = {}) {
  const normalizedGovernorate = normalizeGovernorateName(
    order.governorate,
    order.city,
    order.customerAddress || order.shippingAddress || order.address,
  ) || null;
  let codAmount = 0;
  try {
    codAmount = Math.max(0, Number(calculateCollectableCodAmount(order) || 0));
  } catch (_) {
    codAmount = Math.max(0, Number(order.total || 0));
  }

  const readUsedCount = (carrierId) => {
    if (!todayCounts) return 0;
    if (typeof todayCounts.get === 'function') return Number(todayCounts.get(carrierId) || 0);
    return Number(todayCounts[carrierId] || 0);
  };

  const evaluated = [];
  for (const carrier of Array.isArray(carriers) ? carriers : []) {
    if (!carrier || !carrier.id) continue;
    const policy = getCarrierRoutingPolicy(carrier);
    let reason = null;

    if (policy.coverageGovernorates.length > 0) {
      if (!normalizedGovernorate || !policy.coverageGovernorates.includes(normalizedGovernorate)) {
        reason = 'OUT_OF_COVERAGE';
      }
    }
    if (!reason && policy.maxCodAmount !== null && codAmount > policy.maxCodAmount) {
      reason = 'ABOVE_MAX_COD';
    }
    if (!reason && policy.dailyLimit !== null && readUsedCount(carrier.id) >= policy.dailyLimit) {
      reason = 'DAILY_LIMIT_REACHED';
    }

    evaluated.push({
      carrierId: carrier.id,
      name: carrier.name || null,
      providerKey: carrier.providerKey || null,
      priority: policy.priority,
      eligible: !reason,
      reason,
    });
  }

  const eligible = (Array.isArray(carriers) ? carriers : [])
    .filter((carrier) => carrier && carrier.id)
    .map((carrier) => ({
      carrier,
      priority: getCarrierRoutingPolicy(carrier).priority,
      createdAtMs: new Date(carrier.createdAt || 0).getTime() || 0,
    }))
    .filter((entry) => {
      const result = evaluated.find((item) => item.carrierId === entry.carrier.id);
      return Boolean(result?.eligible);
    })
    .sort((a, b) =>
      a.priority - b.priority ||
      a.createdAtMs - b.createdAtMs ||
      String(a.carrier.id).localeCompare(String(b.carrier.id)),
    );

  // Between accounts of one carrier with equal priority the default one ships, not the oldest.
  let chosen = eligible[0] || null;
  if (chosen && describeAccount(chosen.carrier).accountRole) {
    const { priority, carrier } = chosen;
    chosen =
      eligible.find(
        (entry) =>
          entry.priority === priority &&
          entry.carrier.providerKey === carrier.providerKey &&
          describeAccount(entry.carrier).isDefaultAccount,
      ) || chosen;
  }

  return {
    carrier: chosen?.carrier || null,
    priority: chosen?.priority ?? null,
    eligibleCount: eligible.length,
    evaluated,
    excluded: evaluated.filter((item) => !item.eligible),
    codAmount,
    normalizedGovernorate,
  };
}

/**
 * Count today's non-cancelled shipments per target carrier (for dailyLimit rules).
 * @returns {Promise<Map<string, number>>}
 */
async function getTodayCarrierCounts(prisma, companyId, carriers = []) {
  const counts = new Map();
  const carrierIds = (Array.isArray(carriers) ? carriers : [])
    .map((carrier) => carrier?.id)
    .filter(Boolean);
  if (!prisma?.shipment?.groupBy || carrierIds.length === 0) return counts;

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  try {
    const rows = await prisma.shipment.groupBy({
      by: ['shippingCompanyId'],
      where: {
        companyId,
        shippingCompanyId: { in: carrierIds },
        status: { not: 'CANCELLED' },
        createdAt: { gte: startOfDay },
      },
      _count: { _all: true },
    });
    for (const row of rows || []) {
      if (row.shippingCompanyId) counts.set(row.shippingCompanyId, Number(row._count?._all || row._count?.id || 0));
    }
  } catch (_) {}
  return counts;
}

module.exports = {
  DEFAULT_PRIORITY,
  parseSettings,
  parseList,
  normalizeRuleGovernorate,
  getCarrierRoutingPolicy,
  selectCarrierForOrder,
  getTodayCarrierCounts,
};
