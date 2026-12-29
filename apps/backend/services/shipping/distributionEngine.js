/**
 * Multi-carrier distribution engine (P1)
 *
 * Adds rule groups on top of carrier routing rules:
 *   PRIORITY | ROUND_ROBIN | WEIGHTED | QUOTA_BATCH | LEAST_USED
 *
 * Counters/cursors live in PostgreSQL state tables and every reservation runs
 * inside a serializable transaction (with retry) so concurrent orders cannot
 * oversell a quota or skip a turn.
 */

const {
  getCarrierRoutingPolicy,
  getTodayCarrierCounts,
  normalizeRuleGovernorate,
  selectCarrierForOrder,
} = require('./carrierRoutingService');
const { normalizeGovernorateName } = require('../../utils/orderLocationNormalizer');
const { calculateCollectableCodAmount } = require('../../utils/shippingFinancialUtils');
const { loadCarrierAccounts } = require('./carrierAccounts');

const STRATEGIES = Object.freeze([
  'PRIORITY',
  'ROUND_ROBIN',
  'WEIGHTED',
  'QUOTA_BATCH',
  'LEAST_USED',
  'CHEAPEST',
  'FASTEST',
]);
const RESET_PERIODS = Object.freeze(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY']);
const ON_EXHAUSTED = Object.freeze(['NEXT_MEMBER', 'FALLBACK_CARRIER', 'STOP_AND_ALERT']);
const SERIALIZABLE_RETRIES = 8;
const STALE_RESERVATION_MS = 30 * 60 * 1000;
const SERIALIZABLE_RETRY_CODES = new Set(['P2034', 'P2028']);

function parseJsonObject(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function parseJsonArray(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function normalizeList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v || '').trim()).filter(Boolean);
  if (typeof value !== 'string') return [];
  return value.split(/[,،\n]+/).map((v) => v.trim()).filter(Boolean);
}

function normalizeText(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeStrategy(value) {
  const key = String(value || '').trim().toUpperCase();
  return STRATEGIES.includes(key) ? key : 'PRIORITY';
}

function normalizeResetPeriod(value) {
  const key = String(value || '').trim().toUpperCase();
  return RESET_PERIODS.includes(key) ? key : 'NONE';
}

function normalizeOnExhausted(value) {
  const key = String(value || '').trim().toUpperCase();
  return ON_EXHAUSTED.includes(key) ? key : 'NEXT_MEMBER';
}

function formatDateInTimeZone(date, timeZone) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(date));
  } catch (_) {
    return new Date(date).toISOString().slice(0, 10);
  }
}

/** Period key used for quota/counter resets: ALL | YYYY-MM-DD | W:YYYY-MM-DD | YYYY-MM */
function getPeriodKey(resetPeriod, timeZone = 'Africa/Cairo', now = new Date()) {
  const period = normalizeResetPeriod(resetPeriod);
  if (period === 'NONE') return 'ALL';
  const dateStr = formatDateInTimeZone(now, timeZone);
  if (period === 'DAILY') return dateStr;
  if (period === 'MONTHLY') return dateStr.slice(0, 7);
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, (month || 1) - 1, day || 1));
  const offset = (date.getUTCDay() + 6) % 7; // Monday = 0
  date.setUTCDate(date.getUTCDate() - offset);
  return `W:${date.toISOString().slice(0, 10)}`;
}

function parseTimeParts(now = new Date(), timeZone = 'Africa/Cairo') {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || 'Africa/Cairo',
      hour: '2-digit',
      hourCycle: 'h23',
      weekday: 'short',
    });
    const parts = formatter.formatToParts(new Date(now));
    const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0);
    const weekday = weekdayMap[parts.find((part) => part.type === 'weekday')?.value] ?? 0;
    return { hour: Number.isFinite(hour) ? hour : 0, weekday };
  } catch (_) {
    const date = new Date(now);
    return { hour: date.getUTCHours(), weekday: date.getUTCDay() };
  }
}

function buildOrderContext(order = {}) {
  const normalizedGovernorate =
    normalizeGovernorateName(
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
  const itemRows = Array.isArray(order.items)
    ? order.items
    : Array.isArray(order.orderItems)
      ? order.orderItems
      : [];
  let calculatedWeightKg = 0;
  const productIds = new Set();
  for (const item of itemRows) {
    const productId = item?.productId || item?.product?.id || item?.variant?.productId;
    if (productId) productIds.add(String(productId));
    const variantId = item?.variantId || item?.productVariantId;
    if (variantId) productIds.add(String(variantId));
    const quantity = Math.max(0, Number(item?.quantity ?? 1) || 0);
    const rawWeight =
      item?.weight ??
      item?.weightKg ??
      item?.productVariant?.weight ??
      item?.variant?.weight ??
      item?.product?.weight ??
      0;
    const weight = Number(rawWeight);
    if (Number.isFinite(weight) && weight > 0) calculatedWeightKg += weight * quantity;
  }
  const metadata = parseJsonObject(order.metadata);
  const explicitWeight = Number(
    order.totalWeightKg ?? order.weightKg ?? metadata.totalWeightKg ?? metadata.weightKg ?? 0,
  );
  const weightKg =
    Number.isFinite(explicitWeight) && explicitWeight > 0 ? explicitWeight : calculatedWeightKg;
  return {
    normalizedGovernorate,
    city: normalizeText(order.city),
    codAmount,
    orderTotal: Math.max(0, Number(order.total || 0)),
    storeId: order.storeId ? String(order.storeId) : null,
    weightKg: Number.isFinite(weightKg) ? weightKg : 0,
    productIds: [...productIds],
  };
}

function groupMatchesScope(scopeRaw, order, ctx, { now = new Date(), timeZone = 'Africa/Cairo' } = {}) {
  const scope = parseJsonObject(scopeRaw);
  if (Object.keys(scope).length === 0) return true;

  const includedGovs = normalizeList(scope.governorates ?? scope.includedGovernorates).map(normalizeRuleGovernorate);
  if (includedGovs.length > 0) {
    if (!ctx.normalizedGovernorate || !includedGovs.includes(ctx.normalizedGovernorate)) return false;
  }
  const excludedGovs = normalizeList(scope.excludedGovernorates).map(normalizeRuleGovernorate);
  if (excludedGovs.length > 0 && ctx.normalizedGovernorate && excludedGovs.includes(ctx.normalizedGovernorate)) {
    return false;
  }
  const cities = normalizeList(scope.cities).map(normalizeText);
  if (cities.length > 0 && !cities.includes(ctx.city)) return false;

  const storeIds = normalizeList(scope.storeIds);
  if (storeIds.length > 0 && (!ctx.storeId || !storeIds.includes(ctx.storeId))) return false;

  const minCod = Number(scope.minCod);
  if (Number.isFinite(minCod) && minCod > 0 && ctx.codAmount < minCod) return false;
  const maxCod = Number(scope.maxCod);
  if (Number.isFinite(maxCod) && maxCod > 0 && ctx.codAmount > maxCod) return false;
  const minTotal = Number(scope.minOrderTotal);
  if (Number.isFinite(minTotal) && minTotal > 0 && ctx.orderTotal < minTotal) return false;
  const maxTotal = Number(scope.maxOrderTotal);
  if (Number.isFinite(maxTotal) && maxTotal > 0 && ctx.orderTotal > maxTotal) return false;

  const minWeight = Number(scope.minWeightKg);
  if (Number.isFinite(minWeight) && minWeight > 0 && Number(ctx.weightKg || 0) < minWeight) return false;
  const maxWeight = Number(scope.maxWeightKg);
  if (Number.isFinite(maxWeight) && maxWeight > 0 && Number(ctx.weightKg || 0) > maxWeight) return false;

  const weekdaysRaw = Array.isArray(scope.weekdays)
    ? scope.weekdays
    : Array.isArray(scope.workingDays)
      ? scope.workingDays
      : [];
  const weekdays = weekdaysRaw.map((day) => Number(day)).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  const hasHourWindow =
    scope.hourStart !== undefined && scope.hourStart !== null && String(scope.hourStart).trim() !== '' &&
    scope.hourEnd !== undefined && scope.hourEnd !== null && String(scope.hourEnd).trim() !== '';
  if (weekdays.length > 0 || hasHourWindow) {
    const { hour, weekday } = parseTimeParts(now, timeZone);
    if (weekdays.length > 0 && !weekdays.includes(weekday)) return false;
    if (hasHourWindow) {
      const start = Math.max(0, Math.min(23, Math.floor(Number(scope.hourStart))));
      const end = Math.max(0, Math.min(23, Math.floor(Number(scope.hourEnd))));
      const inWindow = start <= end ? hour >= start && hour <= end : hour >= start || hour <= end;
      if (!inWindow) return false;
    }
  }

  const orderProductIds = new Set((ctx.productIds || []).map(String));
  const includeProducts = normalizeList(scope.productIds ?? scope.includeProductIds).map(String);
  if (includeProducts.length > 0 && !includeProducts.some((id) => orderProductIds.has(id))) return false;
  const excludeProducts = normalizeList(scope.excludeProductIds).map(String);
  if (excludeProducts.length > 0 && excludeProducts.some((id) => orderProductIds.has(id))) return false;

  return true;
}

function triggerMatchesStage(carrier, stage) {
  if (!stage) return true;
  let shouldCreateShipmentNow;
  try {
    ({ shouldCreateShipmentNow } = require('../shippingProviderService'));
  } catch (_) {
    return true;
  }
  const providerKey = String(carrier.providerKey || 'MANUAL').toUpperCase();
  return shouldCreateShipmentNow(
    {
      settings: carrier.settings,
      providerKey,
      integrationMode: carrier.integrationMode,
    },
    stage,
  );
}

function checkCarrierEligibility({ carrier, order, ctx, stage, todayCounts, excludeSet, allowManual }) {
  if (!carrier || !carrier.id) return { eligible: false, reason: 'CARRIER_NOT_FOUND' };
  if (carrier.isActive === false) return { eligible: false, reason: 'CARRIER_INACTIVE' };
  if (excludeSet && excludeSet.has(carrier.id)) return { eligible: false, reason: 'EXCLUDED' };

  const providerKey = String(carrier.providerKey || 'MANUAL').toUpperCase();
  const integrationMode = String(carrier.integrationMode || '').toUpperCase();
  if ((providerKey === 'MANUAL' || integrationMode === 'MANUAL') && !allowManual) {
    return { eligible: false, reason: 'MANUAL_NOT_ROUTED' };
  }

  const policy = getCarrierRoutingPolicy(carrier);
  if (stage) {
    if (!triggerMatchesStage(carrier, stage)) return { eligible: false, reason: 'AUTO_CREATE_TRIGGER_MISMATCH' };
  }
  if (policy.coverageGovernorates.length > 0) {
    if (!ctx.normalizedGovernorate || !policy.coverageGovernorates.includes(ctx.normalizedGovernorate)) {
      return { eligible: false, reason: 'OUT_OF_COVERAGE' };
    }
  }
  if (policy.maxCodAmount !== null && ctx.codAmount > policy.maxCodAmount) {
    return { eligible: false, reason: 'ABOVE_MAX_COD' };
  }
  if (policy.dailyLimit !== null) {
    const used = todayCounts && typeof todayCounts.get === 'function'
      ? Number(todayCounts.get(carrier.id) || 0)
      : 0;
    if (used >= policy.dailyLimit) return { eligible: false, reason: 'DAILY_LIMIT_REACHED' };
  }
  return { eligible: true, reason: null, policy };
}

function indexedMember(member, carrier, policy, index) {
  return {
    member,
    carrier,
    policy,
    index,
    orderIndex: Number(member.batchOrder ?? 0) || 0,
    priority: Number.isFinite(Number(member.priority)) ? Number(member.priority) : (policy.priority ?? 100),
    weight: Math.max(1, Math.floor(Number(member.weight) || 1)),
    quota:
      member.quota === null || member.quota === undefined || member.quota === ''
        ? null
        : Math.max(0, Math.floor(Number(member.quota))),
    cost:
      member.cost === null || member.cost === undefined || member.cost === '' || !Number.isFinite(Number(member.cost))
        ? null
        : Math.max(0, Number(member.cost)),
    etaDays:
      member.etaDays === null || member.etaDays === undefined || member.etaDays === '' || !Number.isFinite(Number(member.etaDays))
        ? null
        : Math.max(0, Math.floor(Number(member.etaDays))),
  };
}

function sortMembers(candidates, mode = 'order') {
  const sorted = [...candidates];
  sorted.sort((a, b) => {
    if (mode === 'priority') {
      return (
        a.priority - b.priority ||
        a.orderIndex - b.orderIndex ||
        String(a.member.id).localeCompare(String(b.member.id))
      );
    }
    return (
      a.orderIndex - b.orderIndex ||
      a.priority - b.priority ||
      String(a.member.id).localeCompare(String(b.member.id))
    );
  });
  return sorted;
}

/**
 * Pure strategy calculation from current counters (no DB writes).
 * @returns {{selected: Object|null, nextCursor: number, stateUpdates: Array<{memberId:string, usedCount:number, currentWeight:number}>, reason: string|null}}
 */
function computeStrategySelection({
  strategy,
  candidates,
  groupState = { cursor: 0, decisionSeq: 0 },
  memberStates = new Map(),
  onExhausted = 'NEXT_MEMBER',
}) {
  const normalized = normalizeStrategy(strategy);
  const readState = (memberId) =>
    memberStates instanceof Map
      ? memberStates.get(memberId) || { usedCount: 0, currentWeight: 0 }
      : memberStates?.[memberId] || { usedCount: 0, currentWeight: 0 };

  if (!candidates || candidates.length === 0) {
    return { selected: null, nextCursor: Number(groupState.cursor || 0), stateUpdates: [], reason: 'NO_ELIGIBLE_MEMBER' };
  }

  if (normalized === 'ROUND_ROBIN') {
    const sorted = sortMembers(candidates, 'order');
    const currentCursor = Math.max(0, Number(groupState.cursor || 0));
    const selectedIndex = currentCursor % sorted.length;
    const selected = sorted[selectedIndex];
    const before = readState(selected.member.id);
    return {
      selected,
      nextCursor: (selectedIndex + 1) % sorted.length,
      stateUpdates: [
        {
          memberId: selected.member.id,
          usedCount: Number(before.usedCount || 0) + 1,
          currentWeight: Number(before.currentWeight || 0),
        },
      ],
      reason: 'ROUND_ROBIN_TURN',
    };
  }

  if (normalized === 'WEIGHTED') {
    const sorted = sortMembers(candidates, 'order');
    const totalWeight = sorted.reduce((sum, item) => sum + item.weight, 0);
    const states = sorted.map((item) => {
      const before = readState(item.member.id);
      return {
        item,
        usedCount: Number(before.usedCount || 0),
        currentWeight: Number(before.currentWeight || 0) + item.weight,
      };
    });
    let winner = states[0];
    for (const state of states) {
      if (state.currentWeight > winner.currentWeight) winner = state;
    }
    winner.currentWeight -= totalWeight;
    return {
      selected: winner.item,
      nextCursor: Number(groupState.cursor || 0),
      stateUpdates: states.map((state) => ({
        memberId: state.item.member.id,
        usedCount: state.item.member.id === winner.item.member.id ? state.usedCount + 1 : state.usedCount,
        currentWeight: state.currentWeight,
      })),
      reason: 'WEIGHTED_SHARE',
    };
  }

  if (normalized === 'QUOTA_BATCH') {
    const sorted = sortMembers(candidates, 'order');
    for (const item of sorted) {
      const before = readState(item.member.id);
      const used = Number(before.usedCount || 0);
      if (item.quota === null || used < item.quota) {
        return {
          selected: item,
          nextCursor: Number(groupState.cursor || 0),
          stateUpdates: [
            {
              memberId: item.member.id,
              usedCount: used + 1,
              currentWeight: Number(before.currentWeight || 0),
            },
          ],
          reason: 'QUOTA_BATCH_TURN',
        };
      }
    }
    return {
      selected: null,
      nextCursor: Number(groupState.cursor || 0),
      stateUpdates: [],
      reason: 'GROUP_QUOTA_EXHAUSTED',
    };
  }

  if (normalized === 'LEAST_USED') {
    const sorted = sortMembers(candidates, 'priority');
    let best = null;
    for (const item of sorted) {
      const used = Number(readState(item.member.id).usedCount || 0);
      if (!best || used < best.used || (used === best.used && sorted.indexOf(item) < sorted.indexOf(best.item))) {
        best = { item, used };
      }
    }
    const before = readState(best.item.member.id);
    return {
      selected: best.item,
      nextCursor: Number(groupState.cursor || 0),
      stateUpdates: [
        {
          memberId: best.item.member.id,
          usedCount: best.used + 1,
          currentWeight: Number(before.currentWeight || 0),
        },
      ],
      reason: 'LEAST_USED',
    };
  }

  if (normalized === 'CHEAPEST' || normalized === 'FASTEST') {
    const sorted = sortMembers(candidates, 'order');
    const metricKey = normalized === 'CHEAPEST' ? 'cost' : 'etaDays';
    let chosen = sorted[0];
    let chosenMetric = Number(chosen[metricKey]);
    if (chosen[metricKey] === null || chosen[metricKey] === undefined || !Number.isFinite(chosenMetric)) {
      chosenMetric = Number.POSITIVE_INFINITY;
    }
    for (const item of sorted.slice(1)) {
      const rawMetric = item[metricKey];
      const metric = rawMetric === null || rawMetric === undefined || !Number.isFinite(Number(rawMetric))
        ? Number.POSITIVE_INFINITY
        : Number(rawMetric);
      if (metric < chosenMetric) {
        chosen = item;
        chosenMetric = metric;
      }
    }
    const before = readState(chosen.member.id);
    return {
      selected: chosen,
      nextCursor: Number(groupState.cursor || 0),
      stateUpdates: [
        {
          memberId: chosen.member.id,
          usedCount: Number(before.usedCount || 0) + 1,
          currentWeight: Number(before.currentWeight || 0),
        },
      ],
      reason: normalized === 'CHEAPEST' ? 'LOWEST_COST' : 'FASTEST_ETA',
    };
  }

  // PRIORITY (default)
  const sorted = sortMembers(candidates, 'priority');
  const selected = sorted[0];
  const before = readState(selected.member.id);
  return {
    selected,
    nextCursor: Number(groupState.cursor || 0),
    stateUpdates: [
      {
        memberId: selected.member.id,
        usedCount: Number(before.usedCount || 0) + 1,
        currentWeight: Number(before.currentWeight || 0),
      },
    ],
    reason: 'PRIORITY_ORDER',
  };
}

async function withSerializableTransaction(prisma, fn) {
  if (!prisma || typeof prisma.$transaction !== 'function') {
    return fn(prisma);
  }
  let lastError = null;
  for (let attempt = 0; attempt < SERIALIZABLE_RETRIES; attempt += 1) {
    try {
      // READ COMMITTED is enough because resolveInGroup takes a PostgreSQL
      // transaction-scoped advisory lock before touching counters.
      return await prisma.$transaction((tx) => fn(tx), {
        maxWait: 10000,
        timeout: 20000,
      });
    } catch (error) {
      lastError = error;
      if (!SERIALIZABLE_RETRY_CODES.has(String(error?.code || '')) && !['40P01', 'P2034'].includes(String(error?.code || ''))) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 15 + attempt * 25 + Math.floor(Math.random() * 20)));
    }
  }
  throw lastError;
}

async function readGroupState(tx, groupId, periodKey) {
  try {
    const row = await tx.shippingDistributionGroupState.findUnique({
      where: { groupId_periodKey: { groupId, periodKey } },
    });
    return row || { cursor: 0, decisionSeq: 0 };
  } catch (_) {
    return { cursor: 0, decisionSeq: 0 };
  }
}

async function readMemberStates(tx, memberIds, periodKey) {
  const map = new Map();
  if (!memberIds.length) return map;
  try {
    const rows = await tx.shippingDistributionMemberState.findMany({
      where: { memberId: { in: memberIds }, periodKey },
    });
    for (const row of rows || []) map.set(row.memberId, row);
  } catch (_) {}
  return map;
}

/**
 * Release reservations left RESERVED by a crashed worker. Must be called inside
 * the group/period advisory-locked transaction so it cannot race an active confirm.
 */
async function expireStaleReservations(tx, groupId, periodKey, cutoff) {
  if (
    typeof tx.shippingDistributionDecision?.findMany !== 'function' ||
    typeof tx.shippingDistributionDecision?.updateMany !== 'function'
  ) {
    return 0;
  }
  const stale = await tx.shippingDistributionDecision.findMany({
    where: {
      groupId,
      periodKey,
      status: 'RESERVED',
      createdAt: { lt: cutoff },
    },
    take: 200,
  });
  let expired = 0;
  for (const decision of stale || []) {
    if (decision.memberId) {
      const state = await tx.shippingDistributionMemberState.findUnique({
        where: {
          memberId_periodKey: { memberId: decision.memberId, periodKey },
        },
      });
      if (state && Number(state.usedCount || 0) > 0) {
        await tx.shippingDistributionMemberState.update({
          where: { id: state.id },
          data: { usedCount: { decrement: 1 } },
        });
      }
    }
    const updated = await tx.shippingDistributionDecision.updateMany({
      where: { id: decision.id, status: 'RESERVED' },
      data: {
        status: 'EXPIRED',
        releasedAt: new Date(),
        reason: 'RESERVATION_TIMEOUT',
      },
    });
    expired += Number(updated?.count || 0);
  }
  return expired;
}

function decisionDetails({ group, carrier, member, selection, periodKey, quotaBefore, fallback }) {
  return JSON.stringify({
    groupName: group.name,
    strategy: normalizeStrategy(group.strategy),
    resetPeriod: normalizeResetPeriod(group.resetPeriod),
    periodKey,
    carrierName: carrier?.name || null,
    memberId: member?.id || null,
    quota: member?.quota ?? null,
    usedBefore: quotaBefore?.usedCount ?? null,
    cursorAfter: selection?.nextCursor ?? null,
    fallback: Boolean(fallback),
  });
}

/** The default Turbo account of a company that has several, else null. Read once per batch. */
async function findDefaultTurboAccount(prisma, companyId, preloaded) {
  const cache = preloaded || {};
  cache.turboAccounts ??= loadCarrierAccounts(prisma, companyId, 'TURBO');
  const { multi, defaultAccount } = await cache.turboAccounts;
  return multi ? defaultAccount : null;
}

/**
 * Resolve the carrier for an order across active distribution groups.
 *
 * @param {Object} params
 * @param {Object} params.prisma
 * @param {string} params.companyId
 * @param {Object} params.order
 * @param {string|null} [params.stage] auto-create stage; filters members by their Auto Create trigger
 * @param {boolean} [params.dryRun=false] preview only, never mutates counters or writes decisions
 * @param {string[]} [params.excludeCarrierIds] carriers to skip (used for failover)
 * @param {Date} [params.now]
 * @param {string} [params.timeZone]
 * @param {boolean} [params.allowManual=false]
 */
async function resolveCarrierForOrder({
  prisma,
  companyId,
  order,
  stage = null,
  dryRun = false,
  excludeCarrierIds = [],
  now = new Date(),
  timeZone = 'Africa/Cairo',
  allowManual = false,
  preloaded = null,
  simulateStateAdvance = false,
}) {
  if (!prisma || !companyId || !order) {
    return { found: false, carrier: null, reason: 'MISSING_ARGS' };
  }
  if (!prisma.shippingDistributionGroup?.findMany && !preloaded) {
    return { found: false, carrier: null, reason: 'MODEL_UNAVAILABLE' };
  }

  let groups = [];
  let carrierById;
  let todayCounts;
  if (preloaded) {
    groups = preloaded.groups || [];
    if (!groups.length) {
      return { found: false, carrier: null, reason: 'NO_DISTRIBUTION_GROUP' };
    }
    carrierById = preloaded.carrierById || new Map((preloaded.activeCarriers || []).map((c) => [c.id, c]));
    todayCounts = preloaded.todayCounts || new Map();
  } else {
    try {
      groups = await prisma.shippingDistributionGroup.findMany({
        where: { companyId, isActive: true },
        include: { members: { where: { isActive: true } } },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
    } catch (error) {
      console.warn('[DISTRIBUTION] could not load groups:', error.message);
      return { found: false, carrier: null, reason: 'ENGINE_UNAVAILABLE', error: error.message };
    }
    if (!groups || groups.length === 0) {
      return { found: false, carrier: null, reason: 'NO_DISTRIBUTION_GROUP' };
    }

    let activeCarriers = [];
    try {
      activeCarriers = await prisma.shippingCompany.findMany({ where: { companyId, isActive: true } });
    } catch (error) {
      console.warn('[DISTRIBUTION] could not load carriers:', error.message);
      return { found: false, carrier: null, reason: 'CARRIERS_UNAVAILABLE', error: error.message };
    }
    carrierById = new Map((activeCarriers || []).map((carrier) => [carrier.id, carrier]));
    todayCounts = await getTodayCarrierCounts(prisma, companyId, activeCarriers || []);
  }
  const ctx = buildOrderContext(order);
  const excludeSet = new Set((excludeCarrierIds || []).filter(Boolean));
  let insideSomeGroup = false;

  for (const group of groups) {
    if (String(group.isActive) !== 'true' && group.isActive !== true) continue;
    if (!groupMatchesScope(group.scope, order, ctx, { now, timeZone })) continue;
    insideSomeGroup = true;

    const periodKey = getPeriodKey(group.resetPeriod, timeZone, now);
    const strategy = normalizeStrategy(group.strategy);
    const onExhausted = normalizeOnExhausted(group.onExhausted);
    const allowCarrierFallback = group.allowCarrierFallback === true;
    const candidates = [];
    const evaluation = [];

    for (const member of group.members || []) {
      const carrier = carrierById.get(member.shippingCompanyId) || null;
      const eligibility = checkCarrierEligibility({
        carrier,
        order,
        ctx,
        stage,
        todayCounts,
        excludeSet,
        allowManual,
      });
      evaluation.push({
        memberId: member.id,
        carrierId: member.shippingCompanyId,
        carrierName: carrier?.name || null,
        eligible: eligibility.eligible,
        reason: eligibility.reason,
      });
      if (!eligibility.eligible) continue;
      candidates.push(indexedMember(member, carrier, eligibility.policy, candidates.length));
    }

    const fallbackIds = allowCarrierFallback
      ? parseJsonArray(group.fallbackCarrierIds)
        .map((id) => String(id))
        .filter((id) => id && !excludeSet.has(id))
      : [];
    const fallbackCandidates = [];
    for (const fallbackId of fallbackIds) {
      const carrier = carrierById.get(fallbackId) || null;
      const eligibility = checkCarrierEligibility({
        carrier,
        order,
        ctx,
        stage,
        todayCounts,
        excludeSet,
        allowManual,
      });
      if (eligibility.eligible) fallbackCandidates.push({ carrier, eligibility, index: fallbackCandidates.length });
    }

    const resolveInGroup = async (tx) => {
      // Serialize allocations for this group/period inside PostgreSQL so concurrent
      // workers cannot oversell a quota or lose a round-robin turn.
      if (!dryRun && typeof tx.$queryRaw === 'function') {
        try {
          const lockKey = `dist:${group.id}:${periodKey}`;
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))::text AS lock_result`;
        } catch (_) {}
      }
      if (!dryRun) {
        try {
          await expireStaleReservations(
            tx,
            group.id,
            periodKey,
            new Date(now.getTime() - STALE_RESERVATION_MS),
          );
        } catch (_) {}
      }
      let groupState;
      let memberStates;
      if (dryRun && preloaded?.stateCache instanceof Map) {
        const cacheKey = `${group.id}:${periodKey}`;
        let cached = preloaded.stateCache.get(cacheKey);
        if (!cached) {
          const cachedGroupState = await readGroupState(tx, group.id, periodKey);
          const cachedMemberStates = await readMemberStates(
            tx,
            (group.members || []).map((member) => member.id),
            periodKey,
          );
          cached = { groupState: cachedGroupState, memberStates: cachedMemberStates };
          preloaded.stateCache.set(cacheKey, cached);
        }
        groupState = cached.groupState;
        memberStates = cached.memberStates;
      } else {
        groupState = await readGroupState(tx, group.id, periodKey);
        memberStates = await readMemberStates(tx, candidates.map((c) => c.member.id), periodKey);
      }

      if (!dryRun) {
        if (!groupState?.id) {
          groupState = await tx.shippingDistributionGroupState.upsert({
            where: { groupId_periodKey: { groupId: group.id, periodKey } },
            update: {},
            create: { groupId: group.id, periodKey },
          });
        }
      }

      const selection = computeStrategySelection({
        strategy,
        candidates,
        groupState,
        memberStates,
        onExhausted,
      });

      const sequence = Number(groupState?.decisionSeq || 0) + 1;

      if (selection.selected) {
        const selected = selection.selected;
        const periodBefore = memberStates.get(selected.member.id) || { usedCount: 0, currentWeight: 0 };

        if (dryRun && simulateStateAdvance && preloaded?.stateCache instanceof Map) {
          const cached = preloaded.stateCache.get(`${group.id}:${periodKey}`);
          if (cached) {
            cached.groupState = {
              ...groupState,
              cursor: selection.nextCursor,
              decisionSeq: sequence,
            };
            const nextMemberStates = new Map(cached.memberStates || []);
            for (const update of selection.stateUpdates || []) {
              const previous = nextMemberStates.get(update.memberId) || {};
              nextMemberStates.set(update.memberId, {
                ...previous,
                memberId: update.memberId,
                periodKey,
                usedCount: update.usedCount,
                currentWeight: update.currentWeight,
              });
            }
            cached.memberStates = nextMemberStates;
          }
        }

        if (!dryRun) {
          await tx.shippingDistributionGroupState.update({
            where: { id: groupState.id },
            data: {
              cursor: selection.nextCursor,
              decisionSeq: sequence,
            },
          });
          for (const update of selection.stateUpdates) {
            await tx.shippingDistributionMemberState.upsert({
              where: { memberId_periodKey: { memberId: update.memberId, periodKey } },
              update: { usedCount: update.usedCount, currentWeight: update.currentWeight },
              create: {
                memberId: update.memberId,
                periodKey,
                usedCount: update.usedCount,
                currentWeight: update.currentWeight,
              },
            });
          }
        }

        let decisionId = null;
        if (!dryRun) {
          try {
            const decision = await tx.shippingDistributionDecision.create({
              data: {
                companyId,
                groupId: group.id,
                memberId: selected.member.id,
                carrierId: selected.carrier.id,
                orderId: order.id ? String(order.id) : null,
                orderNumber: order.orderNumber ? String(order.orderNumber) : null,
                strategy,
                periodKey,
                sequence,
                status: 'RESERVED',
                reason: selection.reason,
                fallback: false,
                details: decisionDetails({
                  group,
                  carrier: selected.carrier,
                  member: selected.member,
                  selection,
                  periodKey,
                  quotaBefore: periodBefore,
                  fallback: false,
                }),
              },
            });
            decisionId = decision?.id || null;
          } catch (decisionError) {
            console.warn('[DISTRIBUTION] decision log failed:', decisionError.message);
          }
        }

        return {
          found: true,
          carrier: selected.carrier,
          member: selected.member,
          group,
          strategy,
          periodKey,
          sequence,
          decisionId,
          dryRun,
          fallback: false,
          allowCarrierFallback,
          reason: selection.reason,
          counters: {
            usedBefore: Number(periodBefore.usedCount || 0),
            usedAfter: Number(periodBefore.usedCount || 0) + 1,
            quota: selected.member.quota ?? null,
            cursorAfter: selection.nextCursor,
          },
          evaluation,
        };
      }

      // No eligible member with available quota.
      if (onExhausted === 'STOP_AND_ALERT' && candidates.length > 0) {
        return {
          found: false,
          carrier: null,
          group,
          strategy,
          periodKey,
          reason: 'GROUP_EXHAUSTED_STOP',
          final: true,
          allowCarrierFallback,
          evaluation,
        };
      }

      if (fallbackCandidates.length > 0) {
        const fallback = fallbackCandidates[0];
        let decisionId = null;
        if (!dryRun) {
          await tx.shippingDistributionGroupState.update({
            where: { id: groupState.id },
            data: { decisionSeq: sequence },
          });
          try {
            const decision = await tx.shippingDistributionDecision.create({
              data: {
                companyId,
                groupId: group.id,
                memberId: null,
                carrierId: fallback.carrier.id,
                orderId: order.id ? String(order.id) : null,
                orderNumber: order.orderNumber ? String(order.orderNumber) : null,
                strategy,
                periodKey,
                sequence,
                status: 'RESERVED',
                reason: selection.reason || 'FALLBACK_CARRIER',
                fallback: true,
                details: decisionDetails({
                  group,
                  carrier: fallback.carrier,
                  member: null,
                  selection: null,
                  periodKey,
                  quotaBefore: null,
                  fallback: true,
                }),
              },
            });
            decisionId = decision?.id || null;
          } catch (decisionError) {
            console.warn('[DISTRIBUTION] fallback decision log failed:', decisionError.message);
          }
        }
        return {
          found: true,
          carrier: fallback.carrier,
          member: null,
          group,
          strategy,
          periodKey,
          sequence,
          decisionId,
          dryRun,
          fallback: true,
          allowCarrierFallback: true,
          reason: selection.reason || 'FALLBACK_CARRIER',
          counters: { usedBefore: null, usedAfter: null, quota: null, cursorAfter: Number(groupState.cursor || 0) },
          evaluation,
        };
      }

      return {
        found: false,
        carrier: null,
        group,
        strategy,
        periodKey,
        reason: selection.reason || 'NO_ELIGIBLE_MEMBER',
        final: !allowCarrierFallback,
        allowCarrierFallback,
        evaluation,
      };
    };

    const result = dryRun
      ? await resolveInGroup(prisma)
      : await withSerializableTransaction(prisma, resolveInGroup);

    if (result.found) {
      return { ...result, dryRun };
    }
    if (result.reason === 'GROUP_EXHAUSTED_STOP' || result.final) {
      return { ...result, dryRun };
    }
    // Only groups that explicitly allow carrier fallback continue to lower groups.
  }

  // An order outside every group goes to the default Turbo account, when there are several. A
  // group that covers the order but is exhausted or stopped keeps its own decision.
  if (!insideSomeGroup) {
    const carrier = await findDefaultTurboAccount(prisma, companyId, preloaded);
    const active = carrier && carrierById.get(carrier.id);
    if (active && checkCarrierEligibility({ carrier: active, order, ctx, stage, todayCounts, excludeSet, allowManual }).eligible) {
      return { found: true, carrier: active, group: null, strategy: 'DEFAULT_ACCOUNT', reason: 'DEFAULT_ACCOUNT', dryRun, fallback: false };
    }
  }

  return {
    found: false,
    carrier: null,
    reason: 'NO_ELIGIBLE_CARRIER_IN_GROUPS',
    context: ctx,
  };
}

async function lockDistributionScope(tx, groupId, periodKey) {
  if (!groupId || !periodKey || typeof tx.$queryRaw !== 'function') return;
  try {
    const lockKey = `dist:${groupId}:${periodKey}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))::text AS lock_result`;
  } catch (_) {}
}

/** Mark a reserved distribution slot as confirmed after the shipment was created successfully. */
async function confirmCarrierDecision(prisma, decisionId, { shipmentId = null } = {}) {
  if (!decisionId || !prisma?.shippingDistributionDecision?.findUnique) return null;
  try {
    return await withSerializableTransaction(prisma, async (tx) => {
      const initial = await tx.shippingDistributionDecision.findUnique({ where: { id: decisionId } });
      if (!initial) return null;
      if (initial.status !== 'RESERVED') return initial;
      await lockDistributionScope(tx, initial.groupId, initial.periodKey);
      const existing = await tx.shippingDistributionDecision.findUnique({ where: { id: decisionId } });
      if (!existing) return null;
      if (existing.status !== 'RESERVED') return existing;
      let details = existing.details;
      try {
        details = JSON.stringify({ ...parseJsonObject(existing.details), shipmentId });
      } catch (_) {}
      await tx.shippingDistributionDecision.updateMany({
        where: { id: decisionId, status: 'RESERVED' },
        data: { status: 'CONFIRMED', confirmedAt: new Date(), details },
      });
      return await tx.shippingDistributionDecision.findUnique({ where: { id: decisionId } });
    });
  } catch (error) {
    console.warn('[DISTRIBUTION] confirm failed:', error.message);
    return null;
  }
}

/** Release a reserved slot after a failed dispatch; quota/used counters are returned. */
async function releaseCarrierDecision(prisma, decisionId, { reason = 'PROVIDER_FAILED' } = {}) {
  if (!decisionId || !prisma?.shippingDistributionDecision?.findUnique) return null;
  try {
    return await withSerializableTransaction(prisma, async (tx) => {
      const initial = await tx.shippingDistributionDecision.findUnique({ where: { id: decisionId } });
      if (!initial) return null;
      if (initial.status !== 'RESERVED') return initial;
      await lockDistributionScope(tx, initial.groupId, initial.periodKey);
      const decision = await tx.shippingDistributionDecision.findUnique({ where: { id: decisionId } });
      if (!decision || decision.status !== 'RESERVED') return decision || null;
      if (decision.memberId && decision.groupId && decision.periodKey) {
        const state = await tx.shippingDistributionMemberState.findUnique({
          where: { memberId_periodKey: { memberId: decision.memberId, periodKey: decision.periodKey } },
        });
        if (state && Number(state.usedCount || 0) > 0) {
          await tx.shippingDistributionMemberState.update({
            where: { id: state.id },
            data: { usedCount: { decrement: 1 } },
          });
        }
      }
      let details = decision.details;
      try {
        details = JSON.stringify({ ...parseJsonObject(decision.details), releaseReason: reason });
      } catch (_) {}
      await tx.shippingDistributionDecision.updateMany({
        where: { id: decisionId, status: 'RESERVED' },
        data: { status: 'RELEASED', releasedAt: new Date(), reason, details },
      });
      return await tx.shippingDistributionDecision.findUnique({ where: { id: decisionId } });
    });
  } catch (error) {
    console.warn('[DISTRIBUTION] release failed:', error.message);
    return null;
  }
}

/** Load groups/carriers/today counts once for batch suggestions (no writes). */
async function preloadCarrierResolution(prisma, companyId) {
  let groups = [];
  let activeCarriers = [];
  try {
    if (prisma?.shippingDistributionGroup?.findMany) {
      groups = await prisma.shippingDistributionGroup.findMany({
        where: { companyId, isActive: true },
        include: { members: { where: { isActive: true } } },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
    }
  } catch (_) {
    groups = [];
  }
  try {
    activeCarriers = await prisma.shippingCompany.findMany({ where: { companyId, isActive: true } });
  } catch (_) {
    activeCarriers = [];
  }
  let todayCounts = new Map();
  try {
    todayCounts = await getTodayCarrierCounts(prisma, companyId, activeCarriers || []);
  } catch (_) {
    todayCounts = new Map();
  }
  return {
    groups: groups || [],
    activeCarriers: activeCarriers || [],
    carrierById: new Map((activeCarriers || []).map((carrier) => [carrier.id, carrier])),
    todayCounts,
    stateCache: new Map(),
  };
}

function orderHasAssignedCarrier(order) {
  if (!order) return false;
  if (
    order.carrierCompanyId ||
    order.carrierProviderKey ||
    order.carrierTrackingNumber ||
    order.shippingCompanyId ||
    order.shippingCompany?.id ||
    order.providerKey ||
    order.trackingNumber ||
    order.turboTrackingNumber
  ) {
    return true;
  }
  if (Array.isArray(order.shipments)) {
    return order.shipments.some((shipment) => {
      const status = String(shipment?.status || '').toUpperCase();
      if (status === 'CANCELLED' || status === 'FAILED') return false;
      return Boolean(
        shipment?.shippingCompanyId ||
        shipment?.shippingCompany?.id ||
        shipment?.carrierType ||
        shipment?.trackingNumber ||
        shipment?.externalShipmentId,
      );
    });
  }
  return false;
}

/**
 * Attach read-only suggested carrier fields to orders without touching counters.
 * Uses active distribution groups; falls back to the legacy per-carrier rules.
 */
async function attachCarrierSuggestions(prisma, companyId, orders, options = {}) {
  if (!prisma || !companyId || !Array.isArray(orders) || orders.length === 0) return orders;
  const timeZone = options.timeZone || 'Africa/Cairo';
  const now = options.now || new Date();
  let preloaded = options.preloaded || null;
  if (!preloaded) {
    try {
      preloaded = await preloadCarrierResolution(prisma, companyId);
    } catch (_) {
      return orders;
    }
  }
  const activeCarriers = preloaded.activeCarriers || [...preloaded.carrierById.values()];
  const legacyCarriers = activeCarriers.filter((carrier) => {
    const providerKey = String(carrier.providerKey || 'MANUAL').toUpperCase();
    const mode = String(carrier.integrationMode || '').toUpperCase();
    return providerKey !== 'MANUAL' && mode !== 'MANUAL';
  });

  for (const order of orders) {
    if (!order || orderHasAssignedCarrier(order)) continue;
    let resolution = null;
    try {
      resolution = await resolveCarrierForOrder({
        prisma,
        companyId,
        order,
        dryRun: true,
        timeZone,
        now,
        preloaded,
        simulateStateAdvance: true,
      });
    } catch (_) {
      resolution = null;
    }
    if (resolution?.found && resolution.carrier) {
      order.suggestedCarrierId = resolution.carrier.id;
      order.suggestedCarrierName = resolution.carrier.name || null;
      order.suggestedCarrierProviderKey = resolution.carrier.providerKey || null;
      order.suggestedCarrierStrategy = resolution.strategy || null;
      order.suggestedCarrierGroupName = resolution.group?.name || null;
      order.suggestedCarrierReason = resolution.reason || null;
      continue;
    }
    if (
      !resolution ||
      ['NO_DISTRIBUTION_GROUP', 'MODEL_UNAVAILABLE', 'ENGINE_UNAVAILABLE'].includes(resolution.reason)
    ) {
      try {
        if (legacyCarriers.length > 0) {
          const legacy = selectCarrierForOrder({
            order,
            carriers: legacyCarriers,
            todayCounts: preloaded.todayCounts || new Map(),
          });
          if (legacy?.carrier) {
            order.suggestedCarrierId = legacy.carrier.id;
            order.suggestedCarrierName = legacy.carrier.name || null;
            order.suggestedCarrierProviderKey = legacy.carrier.providerKey || null;
            order.suggestedCarrierStrategy = 'LEGACY_PRIORITY';
            order.suggestedCarrierGroupName = null;
            order.suggestedCarrierReason = 'LEGACY_RULES';
          }
        }
      } catch (_) {}
    }
  }
  return orders;
}

module.exports = {
  STRATEGIES,
  RESET_PERIODS,
  ON_EXHAUSTED,
  parseJsonObject,
  parseJsonArray,
  parseTimeParts,
  getPeriodKey,
  buildOrderContext,
  groupMatchesScope,
  checkCarrierEligibility,
  computeStrategySelection,
  resolveCarrierForOrder,
  confirmCarrierDecision,
  releaseCarrierDecision,
  preloadCarrierResolution,
  orderHasAssignedCarrier,
  attachCarrierSuggestions,
};
