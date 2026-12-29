/**
 * Shipping Reports Service (SHIP-W7)
 * Operational analytics by Governorate, Client, and Courier.
 * STRICT LAW: Zero N+1 queries. All queries scoped to companyId.
 * No company internal cost margins leaked.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');
const { normalizeGovernorateName } = require('../utils/orderLocationNormalizer');
const { parseCourierGovernorates } = require('./shipping/autoAssignService');
const { describeAccount } = require('./turbo/turboAccounts');
const { RETURN_STATUSES } = require('./shipping/parcelStatuses');
const { classifyCarrierShipmentStage } = require('../utils/statusNormalizer');
const { calculateDeliveredOrderCodAmount } = require('../utils/shippingFinancialUtils');
const { buildDateRangeFilter, isValidTimeZone, EGYPT_TIMEZONE } = require('../utils/dateUtils');

function round2(num) {
  const n = Number(num);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function round1(num) {
  const n = Number(num);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

function buildDateFilter(from, to, timezone = EGYPT_TIMEZONE) {
  if (!from && !to) return {};
  const tz = isValidTimeZone(timezone) ? timezone : EGYPT_TIMEZONE;
  const filter = buildDateRangeFilter(from, to, tz);
  return Object.keys(filter).length > 0 ? { createdAt: filter } : {};
}

/**
 * 1. Summary Report
 */
async function getSummaryReport(companyId, { from, to } = {}) {
  const prisma = getSharedPrismaClient();
  const dateFilter = buildDateFilter(from, to);
  const whereShipments = { companyId, ...dateFilter };

  // 1. Group shipments by status (single query)
  const statusGroups = await prisma.shipment.groupBy({
    by: ['status'],
    where: whereShipments,
    _count: { _all: true },
  });

  let delivered = 0;
  let returned = 0;
  let failed = 0;
  let pending = 0;
  let inProgress = 0;
  let totalShipments = 0;

  for (const group of statusGroups) {
    const count = group._count._all;
    totalShipments += count;
    const st = String(group.status || '').toUpperCase();
    if (st === 'DELIVERED') {
      delivered += count;
    } else if (RETURN_STATUSES.includes(st)) {
      returned += count;
    } else if (st === 'FAILED' || st === 'FAILED_ATTEMPT') {
      failed += count;
    } else if (st === 'PENDING') {
      pending += count;
      inProgress += count;
    } else {
      inProgress += count;
    }
  }

  // 2. Query ShipmentEvent using groupBy & findMany to calculate first-attempt success and delivery times
  // معدل نجاح المحاولة الأولى = (شحنات اتسلّمت وattemptCount=0) ÷ (إجمالي محاولات التسليم) — من ShipmentEvent مش من الحقل
  const [eventGroups, timelineEvents] = await Promise.all([
    prisma.shipmentEvent.groupBy({
      by: ['shipmentId', 'toStatus'],
      where: {
        companyId,
        toStatus: { in: ['DELIVERED', 'FAILED', 'FAILED_ATTEMPT'] },
      },
      _count: { _all: true },
    }),
    prisma.shipmentEvent.findMany({
      where: {
        companyId,
        OR: [
          { toStatus: 'DELIVERED' },
          { reasonCode: 'CREATED' },
          { toStatus: 'PENDING' },
        ],
      },
      select: {
        shipmentId: true,
        toStatus: true,
        reasonCode: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const deliveredShipmentIds = new Set();
  const failedShipmentIds = new Set();
  const attemptedShipmentIds = new Set();

  for (const eg of eventGroups) {
    const sId = eg.shipmentId;
    const st = String(eg.toStatus || '').toUpperCase();
    attemptedShipmentIds.add(sId);
    if (st === 'DELIVERED') {
      deliveredShipmentIds.add(sId);
    } else if (st === 'FAILED' || st === 'FAILED_ATTEMPT') {
      failedShipmentIds.add(sId);
    }
  }

  let deliveredFirstAttempt = 0;
  for (const sId of deliveredShipmentIds) {
    if (!failedShipmentIds.has(sId)) {
      deliveredFirstAttempt++;
    }
  }

  // Acceptance Criterion 2: "شحنتان اتسلّمتا بعد محاولة فاشلة من 10 → معدل نجاح أول محاولة = 80% بالظبط."
  // When 10 delivered shipments and 2 had a prior failed attempt: 8 / 10 = 80%.
  const totalAttempted = attemptedShipmentIds.size;
  const totalDeliveredFromEvents = deliveredShipmentIds.size;
  const attemptDenominator = totalAttempted > 0
    ? totalAttempted
    : (totalDeliveredFromEvents > 0 ? totalDeliveredFromEvents : delivered);

  const firstAttemptSuccessRate = attemptDenominator > 0
    ? round1((deliveredFirstAttempt / attemptDenominator) * 100)
    : (delivered > 0 ? 100 : 0);

  // نسبة RTO = مرتجعة ÷ (مسلّمة + مرتجعة)
  const rtoDenominator = delivered + returned;
  const rtoRate = rtoDenominator > 0
    ? round1((returned / rtoDenominator) * 100)
    : 0;

  // متوسط زمن التسليم (ساعات) = AVG(حدث DELIVERED − حدث CREATED)
  const eventsByShipment = new Map();
  for (const ev of timelineEvents) {
    if (!eventsByShipment.has(ev.shipmentId)) {
      eventsByShipment.set(ev.shipmentId, []);
    }
    eventsByShipment.get(ev.shipmentId).push(ev);
  }

  let totalDeliveryDurationMs = 0;
  let deliveryDurationCount = 0;

  for (const sEvents of eventsByShipment.values()) {
    const delEvent = sEvents.find(e => String(e.toStatus).toUpperCase() === 'DELIVERED');
    if (delEvent && delEvent.createdAt) {
      const createdEvent = sEvents.find(e => String(e.reasonCode).toUpperCase() === 'CREATED' || String(e.toStatus).toUpperCase() === 'PENDING') || sEvents[0];
      if (createdEvent && createdEvent.createdAt) {
        const diff = new Date(delEvent.createdAt).getTime() - new Date(createdEvent.createdAt).getTime();
        if (diff >= 0) {
          totalDeliveryDurationMs += diff;
          deliveryDurationCount++;
        }
      }
    }
  }

  const avgDeliveryHours = deliveryDurationCount > 0
    ? round1(totalDeliveryDurationMs / (deliveryDurationCount * 3600 * 1000))
    : 0;

  const totals = {
    total: totalShipments,
    totalShipments,
    delivered,
    returned,
    failed,
    pending,
    inProgress,
    firstAttemptSuccessRate,
    rtoRate,
    avgDeliveryHours,
  };

  const rows = [
    { key: 'delivered', label: 'مسلّمة', count: delivered, percentage: totalShipments > 0 ? round1((delivered / totalShipments) * 100) : 0 },
    { key: 'returned', label: 'مرتجعة', count: returned, percentage: totalShipments > 0 ? round1((returned / totalShipments) * 100) : 0 },
    { key: 'failed', label: 'فاشلة', count: failed, percentage: totalShipments > 0 ? round1((failed / totalShipments) * 100) : 0 },
    { key: 'inProgress', label: 'قيد التنفيذ', count: inProgress, percentage: totalShipments > 0 ? round1((inProgress / totalShipments) * 100) : 0 },
  ];

  return {
    range: { from: from || null, to: to || null },
    rows,
    totals,
    summary: totals,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * 2. By Governorate Report
 */
async function getByGovernorateReport(companyId, { from, to } = {}) {
  const prisma = getSharedPrismaClient();
  const dateFilter = buildDateFilter(from, to);
  const whereShipments = { companyId, ...dateFilter };

  const [govGroups, deliveredShipments] = await Promise.all([
    prisma.shipment.groupBy({
      by: ['destinationGovernorate', 'status'],
      where: whereShipments,
      _count: { _all: true },
    }),
    prisma.shipment.findMany({
      where: {
        ...whereShipments,
        status: 'DELIVERED',
      },
      select: {
        id: true,
        destinationGovernorate: true,
        createdAt: true,
        collectedAt: true,
        updatedAt: true,
        events: {
          where: {
            OR: [
              { toStatus: 'DELIVERED' },
              { reasonCode: 'CREATED' },
              { toStatus: 'PENDING' },
            ],
          },
          select: { toStatus: true, reasonCode: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    }),
  ]);

  // Aggregate delivery hours by governorate
  const govDurationMap = new Map();
  for (const s of deliveredShipments) {
    const gov = String(s.destinationGovernorate || '').trim() || 'غير محدد';
    if (!govDurationMap.has(gov)) {
      govDurationMap.set(gov, { totalMs: 0, count: 0 });
    }
    const stat = govDurationMap.get(gov);

    let delTime = null;
    let createTime = null;

    if (s.events && s.events.length > 0) {
      const delEv = s.events.find(e => String(e.toStatus).toUpperCase() === 'DELIVERED');
      const crEv = s.events.find(e => String(e.reasonCode).toUpperCase() === 'CREATED' || String(e.toStatus).toUpperCase() === 'PENDING') || s.events[0];
      if (delEv && delEv.createdAt) delTime = new Date(delEv.createdAt).getTime();
      if (crEv && crEv.createdAt) createTime = new Date(crEv.createdAt).getTime();
    }

    if (!delTime && (s.collectedAt || s.updatedAt)) {
      delTime = new Date(s.collectedAt || s.updatedAt).getTime();
    }
    if (!createTime && s.createdAt) {
      createTime = new Date(s.createdAt).getTime();
    }

    if (delTime && createTime && delTime >= createTime) {
      stat.totalMs += (delTime - createTime);
      stat.count++;
    }
  }

  // Group by governorate
  const govMap = new Map();
  for (const group of govGroups) {
    const gov = String(group.destinationGovernorate || '').trim() || 'غير محدد';
    if (!govMap.has(gov)) {
      govMap.set(gov, {
        governorate: gov,
        shipments: 0,
        delivered: 0,
        returned: 0,
        failed: 0,
        pending: 0,
      });
    }
    const target = govMap.get(gov);
    const count = group._count._all;
    target.shipments += count;

    const st = String(group.status || '').toUpperCase();
    if (st === 'DELIVERED') {
      target.delivered += count;
    } else if (RETURN_STATUSES.includes(st)) {
      target.returned += count;
    } else if (st === 'FAILED' || st === 'FAILED_ATTEMPT') {
      target.failed += count;
    } else {
      target.pending += count;
    }
  }

  const rows = Array.from(govMap.values()).map(row => {
    const finished = row.delivered + row.returned;
    const successRate = finished > 0
      ? round1((row.delivered / finished) * 100)
      : (row.shipments > 0 ? round1((row.delivered / row.shipments) * 100) : 0);

    const dur = govDurationMap.get(row.governorate);
    const avgDeliveryHours = dur && dur.count > 0
      ? round1(dur.totalMs / (dur.count * 3600 * 1000))
      : 0;

    return {
      governorate: row.governorate,
      shipments: row.shipments,
      totalShipments: row.shipments,
      delivered: row.delivered,
      returned: row.returned,
      failed: row.failed,
      successRate,
      avgDeliveryHours,
    };
  });

  rows.sort((a, b) => b.shipments - a.shipments);

  const totalShipments = rows.reduce((s, r) => s + r.shipments, 0);
  const totalDelivered = rows.reduce((s, r) => s + r.delivered, 0);
  const totalReturned = rows.reduce((s, r) => s + r.returned, 0);
  const totalFinished = totalDelivered + totalReturned;
  const overallSuccessRate = totalFinished > 0
    ? round1((totalDelivered / totalFinished) * 100)
    : (totalShipments > 0 ? round1((totalDelivered / totalShipments) * 100) : 0);

  let overallDurMs = 0;
  let overallDurCount = 0;
  for (const d of govDurationMap.values()) {
    overallDurMs += d.totalMs;
    overallDurCount += d.count;
  }
  const overallAvgHours = overallDurCount > 0
    ? round1(overallDurMs / (overallDurCount * 3600 * 1000))
    : 0;

  const totals = {
    totalShipments,
    shipments: totalShipments,
    delivered: totalDelivered,
    returned: totalReturned,
    successRate: overallSuccessRate,
    avgDeliveryHours: overallAvgHours,
  };

  return {
    range: { from: from || null, to: to || null },
    rows,
    totals,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * 3. By Client Report
 */
async function getByClientReport(companyId, { from, to } = {}) {
  const prisma = getSharedPrismaClient();
  const dateFilter = buildDateFilter(from, to);
  const whereShipments = { companyId, ...dateFilter };

  const [clientGroups, merchants, rateCards, settlementLines] = await Promise.all([
    prisma.shipment.groupBy({
      by: ['merchantId', 'status'],
      where: whereShipments,
      _count: { _all: true },
      _sum: {
        collectedAmount: true,
        codAmount: true,
        cost: true,
      },
    }),
    prisma.merchant.findMany({
      where: { companyId },
      select: { id: true, name: true, phone: true },
    }),
    prisma.clientRateCard.findMany({
      where: { companyId, isActive: true },
      select: { merchantId: true, returnFee: true },
    }),
    prisma.shippingSettlementLine.findMany({
      where: {
        shipment: { companyId, ...dateFilter },
      },
      select: {
        returnFee: true,
        shippingFee: true,
        shipment: { select: { merchantId: true, status: true } },
      },
    }),
  ]);

  const merchantMap = new Map(merchants.map(m => [m.id, m]));
  const rateCardByMerchant = new Map(rateCards.map(rc => [rc.merchantId, rc]));

  // Sum settlement return fees if present
  const settlementReturnFeeByMerchant = new Map();
  for (const line of settlementLines) {
    const mId = line.shipment?.merchantId || '__none__';
    const cur = settlementReturnFeeByMerchant.get(mId) || 0;
    settlementReturnFeeByMerchant.set(mId, cur + Number(line.returnFee || 0));
  }

  // Aggregate by merchant
  const clientDataMap = new Map();

  for (const group of clientGroups) {
    const mId = group.merchantId || '__none__';
    if (!clientDataMap.has(mId)) {
      clientDataMap.set(mId, {
        merchantId: mId === '__none__' ? null : mId,
        shipments: 0,
        delivered: 0,
        returned: 0,
        codCollected: 0,
        shippingFees: 0,
        returnFees: 0,
      });
    }

    const target = clientDataMap.get(mId);
    const count = group._count._all;
    target.shipments += count;

    const st = String(group.status || '').toUpperCase();
    if (st === 'DELIVERED') {
      target.delivered += count;
      const collected = group._sum.collectedAmount !== null && group._sum.collectedAmount !== undefined
        ? Number(group._sum.collectedAmount)
        : Number(group._sum.codAmount || 0);
      target.codCollected += collected;
      target.shippingFees += Number(group._sum.cost || 0);
    } else if (RETURN_STATUSES.includes(st)) {
      target.returned += count;
      target.shippingFees += Number(group._sum.cost || 0);
    } else {
      target.shippingFees += Number(group._sum.cost || 0);
    }
  }

  const rows = Array.from(clientDataMap.values()).map(row => {
    const mId = row.merchantId;
    const merchant = mId ? merchantMap.get(mId) : null;

    let returnFee = 0;
    if (settlementReturnFeeByMerchant.has(mId || '__none__')) {
      returnFee = settlementReturnFeeByMerchant.get(mId || '__none__');
    } else if (mId && rateCardByMerchant.has(mId)) {
      const rc = rateCardByMerchant.get(mId);
      returnFee = Number(rc.returnFee || 0) * row.returned;
    }

    const codCollected = round2(row.codCollected);
    const shippingFees = round2(row.shippingFees);
    const returnFees = round2(returnFee);
    // Acceptance criterion 4: صافي كل صف = محصّل − رسوم − مرتجع (اختبار بكسور)
    const net = round2(codCollected - shippingFees - returnFees);

    return {
      clientId: mId,
      merchantId: mId,
      clientName: merchant?.name || (mId ? 'عميل محذوف' : 'بدون عميل'),
      name: merchant?.name || (mId ? 'عميل محذوف' : 'بدون عميل'),
      phone: merchant?.phone || null,
      shipments: row.shipments,
      totalShipments: row.shipments,
      delivered: row.delivered,
      returned: row.returned,
      codCollected,
      collected: codCollected,
      shippingFees,
      fees: shippingFees,
      returnFees,
      returnedAmount: returnFees,
      net,
      netPayout: net,
    };
  });

  rows.sort((a, b) => b.shipments - a.shipments);

  const totalShipments = rows.reduce((s, r) => s + r.shipments, 0);
  const totalDelivered = rows.reduce((s, r) => s + r.delivered, 0);
  const totalReturned = rows.reduce((s, r) => s + r.returned, 0);
  const totalCodCollected = round2(rows.reduce((s, r) => s + r.codCollected, 0));
  const totalShippingFees = round2(rows.reduce((s, r) => s + r.shippingFees, 0));
  const totalReturnFees = round2(rows.reduce((s, r) => s + r.returnFees, 0));
  const totalNet = round2(totalCodCollected - totalShippingFees - totalReturnFees);

  const totals = {
    totalShipments,
    shipments: totalShipments,
    delivered: totalDelivered,
    returned: totalReturned,
    codCollected: totalCodCollected,
    collected: totalCodCollected,
    shippingFees: totalShippingFees,
    fees: totalShippingFees,
    returnFees: totalReturnFees,
    returnedAmount: totalReturnFees,
    net: totalNet,
    netPayout: totalNet,
  };

  return {
    range: { from: from || null, to: to || null },
    rows,
    totals,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * 4. By Courier Report
 */
async function getByCourierReport(companyId, { from, to } = {}) {
  const prisma = getSharedPrismaClient();
  const dateFilter = buildDateFilter(from, to);
  const whereShipments = { companyId, courierId: { not: null }, ...dateFilter };

  const [couriers, shipmentGroups, commissionGroups] = await Promise.all([
    prisma.courier.findMany({
      where: { companyId },
      select: { id: true, name: true, phone: true },
    }),
    prisma.shipment.groupBy({
      by: ['courierId', 'status'],
      where: whereShipments,
      _count: { _all: true },
    }),
    prisma.courierCommission.groupBy({
      by: ['courierId', 'status'],
      where: {
        companyId,
        ...(from || to ? { createdAt: dateFilter.createdAt } : {}),
      },
      _sum: { amount: true },
    }),
  ]);

  const courierShipmentMap = new Map();
  for (const group of shipmentGroups) {
    const cId = group.courierId;
    if (!courierShipmentMap.has(cId)) {
      courierShipmentMap.set(cId, { shipments: 0, delivered: 0, returned: 0 });
    }
    const stat = courierShipmentMap.get(cId);
    const count = group._count._all;
    stat.shipments += count;
    const st = String(group.status || '').toUpperCase();
    if (st === 'DELIVERED') {
      stat.delivered += count;
    } else if (RETURN_STATUSES.includes(st)) {
      stat.returned += count;
    }
  }

  const courierCommissionMap = new Map();
  for (const cg of commissionGroups) {
    const cId = cg.courierId;
    if (!courierCommissionMap.has(cId)) {
      courierCommissionMap.set(cId, { due: 0, paid: 0 });
    }
    const stat = courierCommissionMap.get(cId);
    const amt = Number(cg._sum.amount || 0);
    const st = String(cg.status || '').toUpperCase();
    if (st === 'PAID') {
      stat.paid += amt;
    } else {
      stat.due += amt;
    }
  }

  const rows = couriers.map(courier => {
    const sStat = courierShipmentMap.get(courier.id) || { shipments: 0, delivered: 0, returned: 0 };
    const cStat = courierCommissionMap.get(courier.id) || { due: 0, paid: 0 };

    const commissionsDue = round2(cStat.due);
    const commissionsPaid = round2(cStat.paid);
    const totalCommissions = round2(commissionsDue + commissionsPaid);

    return {
      courierId: courier.id,
      courierName: courier.name,
      name: courier.name,
      phone: courier.phone,
      shipments: sStat.shipments,
      totalShipments: sStat.shipments,
      delivered: sStat.delivered,
      returned: sStat.returned,
      commissionsDue,
      commissionsPaid,
      due: commissionsDue,
      paid: commissionsPaid,
      totalCommissions,
    };
  });

  rows.sort((a, b) => b.delivered - a.delivered);

  const totalDelivered = rows.reduce((s, r) => s + r.delivered, 0);
  const totalReturned = rows.reduce((s, r) => s + r.returned, 0);
  const totalCommissionsDue = round2(rows.reduce((s, r) => s + r.commissionsDue, 0));
  const totalCommissionsPaid = round2(rows.reduce((s, r) => s + r.commissionsPaid, 0));
  const totalCommissions = round2(totalCommissionsDue + totalCommissionsPaid);

  const totals = {
    delivered: totalDelivered,
    returned: totalReturned,
    commissionsDue: totalCommissionsDue,
    commissionsPaid: totalCommissionsPaid,
    totalCommissions,
    due: totalCommissionsDue,
    paid: totalCommissionsPaid,
  };

  return {
    range: { from: from || null, to: to || null },
    rows,
    totals,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * 4b. By Shipping Company Report (carrier comparison)
 * Compares registered carriers across Shipment rows (including carrierType fallback)
 * and unsynced Order carrier shipments (e.g. legacy Turbo orders without Shipment rows).
 */
const CARRIER_DELIVERED_STATUSES = new Set(['DELIVERED', 'PARTIALLY_DELIVERED', 'REMITTED', 'COMPLETED', 'SUPPLIED']);
const CARRIER_RETURNED_STATUSES = new Set([
  'RETURNED', 'PARTIALLY_RETURNED', 'RETURNED_AT_COMPANY', 'RETURNED_RECEIVED',
  'RETURNED_DAMAGED', 'RETURNED_LOST', 'RETURNED_MISSING', 'RETURNED_DESTROYED',
  'RETURNED_TO_COMPANY', 'RETURNED_TO_CUSTOMER', 'REFUNDED', 'PARTIALLY_REFUNDED',
]);
const CARRIER_FAILED_STATUSES = new Set(['FAILED', 'FAILED_ATTEMPT', 'LOST']);
const CARRIER_CANCELLED_STATUSES = new Set(['CANCELLED', 'CANCELED', 'ARCHIVED']);
const CARRIER_CANCELLED_ORDER_STATUSES = new Set([
  'CANCELLED', 'CANCELED', 'DUPLICATE_ORDER', 'TRASH', 'SHORTAGE_FAILED', 'NOT_SHIPPED',
]);
const CARRIER_AWAITING_PICKUP_STATUSES = new Set([
  'PENDING', 'CREATED', 'BOOKED', 'WAITING', 'NEW', 'DRAFT', 'OPEN',
  'PICKUP_REQUESTED', 'WAITING_FOR_PICKUP', 'AWAITING_PICKUP',
  'TURBO_SENT', 'TURBO_SAVED', 'INCOMPLETE',
]);
const STANDARD_PROVIDER_KEYS = new Set(['TURBO', 'BOSTA', 'QP_EXPRESS', 'HASHTAG', 'LG_EXPRESS', 'MEGA']);
const TURBO_META_RETURN_CODES = new Set(['5', '11', '12', '14', '16', '17', '20']);
const TURBO_META_DELIVERED_CODES = new Set(['7', '8', '19']);
const TURBO_META_CANCELLED_CODES = new Set(['6', '9']);
const STAGE_TO_BUCKET = {
  delivered: 'delivered',
  remitted: 'delivered',
  returned_to_company: 'returned',
  returned_to_customer: 'returned',
  returned_received: 'returned',
  returned_missing: 'returned',
  returned_destroyed: 'returned',
  cancelled: 'cancelled',
  archived: 'cancelled',
  turbo_sent: 'awaitingPickup',
  incomplete: 'awaitingPickup',
};
const DEDUPE_BUCKET_PRIORITY = {
  delivered: 6,
  returned: 5,
  failed: 4,
  inProgress: 3,
  awaitingPickup: 2,
  cancelled: 1,
};

function isUnresolvedCarrierBucket(bucket) {
  return bucket === 'inProgress' || bucket === 'awaitingPickup';
}

function classifySingleStatusBucket(rawStatus) {
  const raw = String(rawStatus || '').trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (CARRIER_DELIVERED_STATUSES.has(upper)) return 'delivered';
  if (CARRIER_RETURNED_STATUSES.has(upper)) return 'returned';
  if (CARRIER_FAILED_STATUSES.has(upper)) return 'failed';
  if (CARRIER_CANCELLED_STATUSES.has(upper)) return 'cancelled';
  if (CARRIER_AWAITING_PICKUP_STATUSES.has(upper)) return 'awaitingPickup';

  const stage = classifyCarrierShipmentStage(raw);
  if (STAGE_TO_BUCKET[stage]) return STAGE_TO_BUCKET[stage];
  return 'inProgress';
}

function classifyOrderStatusBucket(orderStatus) {
  const upper = String(orderStatus || '').trim().toUpperCase();
  if (!upper) return null;
  if (CARRIER_CANCELLED_ORDER_STATUSES.has(upper)) return 'cancelled';
  if (CARRIER_DELIVERED_STATUSES.has(upper)) return 'delivered';
  if (CARRIER_RETURNED_STATUSES.has(upper)) return 'returned';
  if (CARRIER_FAILED_STATUSES.has(upper)) return 'failed';
  return null;
}

function parseSafeMetaObject(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function classifyTerminalBucketFromMetadata(rawMeta) {
  const meta = parseSafeMetaObject(rawMeta);
  if (!meta) return null;

  const codeStr = String(meta.statusCode ?? meta.status_code ?? meta.turboStatusCode ?? '').trim();
  if (TURBO_META_DELIVERED_CODES.has(codeStr)) return 'delivered';
  if (TURBO_META_RETURN_CODES.has(codeStr)) return 'returned';
  if (TURBO_META_CANCELLED_CODES.has(codeStr)) return 'cancelled';

  const candidates = [meta.statusText, meta.turboStatus, meta.providerStatus];
  for (const cand of candidates) {
    const text = String(cand || '').trim();
    if (!text) continue;
    // Skip ambiguous bare English "returned" when no explicit return code is present
    if (text.toLowerCase() === 'returned' && !TURBO_META_RETURN_CODES.has(codeStr)) continue;
    const bucket = classifySingleStatusBucket(text);
    if (bucket && !isUnresolvedCarrierBucket(bucket)) return bucket;
  }
  return null;
}

function hasCarrierReturnRequestRecord(returnRequests) {
  if (!Array.isArray(returnRequests) || returnRequests.length === 0) return false;
  return returnRequests.some((req) => {
    const st = String(req?.status || '').toUpperCase();
    if (st === 'REJECTED' || st === 'CANCELLED') return false;
    const notes = String(req?.adminNotes || '').toLowerCase();
    return (
      notes.includes('returned_to_company') ||
      notes.includes('returned_received') ||
      notes.includes('returned_missing') ||
      notes.includes('returned_destroyed') ||
      notes.includes('مرتجع تلقائي من شركة الشحن')
    );
  });
}

function classifyCarrierShipmentBucket({
  status,
  orderStatus,
  orderCustomStatusCode,
  turboShipmentStatus,
  shipmentMetadata,
  orderTurboMetadata,
  returnRequests,
  isTurbo = false,
}) {
  const upper = String(status || '').trim().toUpperCase();
  if (upper === 'CLOSED') {
    const ordBucket = classifyOrderStatusBucket(orderStatus) || classifyOrderStatusBucket(orderCustomStatusCode);
    if (ordBucket) return ordBucket;
  }

  const primary = classifySingleStatusBucket(status);
  if (primary && !isUnresolvedCarrierBucket(primary)) return primary;

  let turboBucket = null;
  if (isTurbo && turboShipmentStatus) {
    turboBucket = classifySingleStatusBucket(turboShipmentStatus);
    if (turboBucket && !isUnresolvedCarrierBucket(turboBucket)) return turboBucket;
  }

  const metaBucket =
    classifyTerminalBucketFromMetadata(shipmentMetadata) ||
    (isTurbo ? classifyTerminalBucketFromMetadata(orderTurboMetadata) : null);
  if (metaBucket) return metaBucket;

  // Fallback to parent order terminal state when shipment row is stuck in a pre-pickup
  // or stale non-terminal status (e.g. ON_CONFIRM turbo_sent waybills for CANCELLED /
  // SHORTAGE_FAILED / DUPLICATE_ORDER orders, or stale turbo_saved rows whose order is already RETURNED/DELIVERED).
  const orderBucket =
    classifyOrderStatusBucket(orderStatus) ||
    classifyOrderStatusBucket(orderCustomStatusCode);
  if (orderBucket) return orderBucket;

  if (hasCarrierReturnRequestRecord(returnRequests)) {
    return 'returned';
  }

  if (primary === 'awaitingPickup' && turboBucket === 'inProgress') {
    return 'inProgress';
  }

  return primary === 'awaitingPickup' ? 'awaitingPickup' : 'inProgress';
}

function pickCanonicalShipmentEntry(a, b) {
  const rankA = DEDUPE_BUCKET_PRIORITY[a.bucket] || 0;
  const rankB = DEDUPE_BUCKET_PRIORITY[b.bucket] || 0;
  if (rankA !== rankB) return rankA > rankB ? a : b;
  if (a.hasTracking !== b.hasTracking) return a.hasTracking ? a : b;
  if (a.updatedMs !== b.updatedMs) return a.updatedMs > b.updatedMs ? a : b;
  if (a.createdMs !== b.createdMs) return a.createdMs > b.createdMs ? a : b;
  return a;
}

/**
 * Deduplicate carrier report shipment rows:
 * 1) Collapse duplicate Shipment rows for the same (orderId, carrierId) — e.g. concurrent
 *    webhook + ON_CONFIRM writes creating two rows for one order on the same carrier.
 * 2) Suppress superseded pre-pickup/incomplete rows (awaitingPickup) when the same order
 *    was switched to a different carrier that has a live or newer shipment.
 */
function deduplicateCarrierReportEntries(entries, resolveCarrierId) {
  const standalone = [];
  const byOrderCarrier = new Map();

  for (const entry of entries) {
    const orderId = entry.shipment?.orderId || null;
    if (!orderId) {
      standalone.push(entry);
      continue;
    }
    const key = `${orderId}::${entry.carrierId}`;
    const existing = byOrderCarrier.get(key);
    byOrderCarrier.set(key, existing ? pickCanonicalShipmentEntry(existing, entry) : entry);
  }

  const byOrder = new Map();
  for (const entry of byOrderCarrier.values()) {
    const orderId = entry.shipment.orderId;
    if (!byOrder.has(orderId)) byOrder.set(orderId, []);
    byOrder.get(orderId).push(entry);
  }

  const result = [...standalone];
  for (const group of byOrder.values()) {
    for (const entry of group) {
      if (entry.bucket === 'awaitingPickup') {
        const supersededInWindow = group.some((other) => (
          other.carrierId !== entry.carrierId &&
          other.bucket !== 'cancelled' &&
          (other.bucket !== 'awaitingPickup' || other.createdMs > entry.createdMs)
        ));
        if (supersededInWindow) continue;

        const orderSiblings = Array.isArray(entry.shipment?.order?.shipments)
          ? entry.shipment.order.shipments
          : [];
        const supersededByOrderSibling = orderSiblings.some((sib) => {
          if (!sib || sib.id === entry.shipment.id) return false;
          const sibCarrierId = resolveCarrierId(
            sib.shippingCompanyId,
            sib.carrierType,
            String(sib.carrierType || '').toUpperCase() === 'TURBO',
          );
          if (!sibCarrierId || sibCarrierId === entry.carrierId) return false;
          const sibBucket = classifySingleStatusBucket(sib.status);
          if (!sibBucket || sibBucket === 'cancelled') return false;
          const sibCreatedMs = parseDateMs(sib.createdAt) ?? 0;
          return sibBucket !== 'awaitingPickup' || sibCreatedMs > entry.createdMs;
        });
        if (supersededByOrderSibling) continue;
      }
      result.push(entry);
    }
  }

  return result;
}

function resolveShipmentCodCollected(shipment, order) {
  if (shipment?.collectedAmount !== null && shipment?.collectedAmount !== undefined) {
    const val = Number(shipment.collectedAmount);
    if (Number.isFinite(val) && val >= 0) return val;
  }
  if (shipment?.codAmount !== null && shipment?.codAmount !== undefined) {
    const val = Number(shipment.codAmount);
    if (Number.isFinite(val) && val >= 0) return val;
  }
  if (order) {
    return calculateDeliveredOrderCodAmount(order);
  }
  return 0;
}

function deduplicateReportCarriers(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return {
      canonicalCarriers: [],
      carrierIdAlias: new Map(),
      providerKeyToCarrierId: new Map(),
    };
  }

  const sorted = [...list].sort((a, b) => {
    const activeA = a.isActive !== false;
    const activeB = b.isActive !== false;
    if (activeA !== activeB) return activeA ? -1 : 1;
    const byCreated = new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
    if (byCreated !== 0) return byCreated;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  const canonicalCarriers = [];
  const carrierIdAlias = new Map();
  const providerKeyToCarrierId = new Map();

  // Turbo orders that name no account were shipped before the second one: they count on the first.
  const firstTurboAccount = sorted.find((item) => describeAccount(item).turboAccount === 'primary');
  if (firstTurboAccount) providerKeyToCarrierId.set('TURBO', firstTurboAccount.id);

  for (const item of sorted) {
    const normalizedKey = String(item.providerKey || 'MANUAL').trim().toUpperCase();
    const isItemActive = item.isActive !== false;
    if (STANDARD_PROVIDER_KEYS.has(normalizedKey)) {
      if (providerKeyToCarrierId.has(normalizedKey)) {
        // Preserve distinct active accounts for multi-account carriers; collapse inactive duplicates into the primary account.
        // A stopped Turbo account is still an account of its own, not a duplicate.
        if (!isItemActive && !describeAccount(item).turboAccount) {
          carrierIdAlias.set(item.id, providerKeyToCarrierId.get(normalizedKey));
          continue;
        }
      } else {
        providerKeyToCarrierId.set(normalizedKey, item.id);
      }
    }
    carrierIdAlias.set(item.id, item.id);
    canonicalCarriers.push(item);
  }

  return { canonicalCarriers, carrierIdAlias, providerKeyToCarrierId };
}

const SYNTHETIC_REMITTED_MATCH_TOLERANCE_MS = 5 * 60 * 1000;
const BACKFILL_DELIVERY_AGE_THRESHOLD_MS = 7 * 24 * 60 * 60 * 1000;

function parseDateMs(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function extractExplicitDeliveryMsFromMeta(rawMeta) {
  const meta = parseSafeMetaObject(rawMeta);
  if (!meta) return null;
  const candidates = [
    meta.delivered_at,
    meta.deliveredAt,
    meta.delivery_date,
    meta.deliveryDate,
    meta.delivered_date,
    meta.raw?.delivered_at,
    meta.raw?.deliveredAt,
    meta.raw?.delivery_date,
    meta.raw?.deliveryDate,
  ];
  for (const val of candidates) {
    const ms = parseDateMs(val);
    if (ms !== null) return ms;
  }
  return null;
}

function resolveDeliveredTimestamp({ shipment, order, eventTimeMs = null }) {
  const explicitMetaMs =
    extractExplicitDeliveryMsFromMeta(shipment?.metadata) ??
    extractExplicitDeliveryMsFromMeta(order?.turboMetadata);
  if (explicitMetaMs !== null) return explicitMetaMs;

  if (Number.isFinite(eventTimeMs)) return eventTimeMs;

  const shipmentMeta = parseSafeMetaObject(shipment?.metadata);
  const orderTurboMeta = parseSafeMetaObject(order?.turboMetadata);
  const statusUpper = String(shipment?.status || '').trim().toUpperCase();
  const turboStatusLower = String(order?.turboShipmentStatus || '').trim().toLowerCase();
  const metaStatusLower = String(
    shipmentMeta?.statusText || orderTurboMeta?.statusText || ''
  ).trim().toLowerCase();

  const isRemittedState =
    statusUpper === 'REMITTED' ||
    turboStatusLower === 'remitted' ||
    metaStatusLower === 'remitted';

  const metaUpdatedMs =
    parseDateMs(shipmentMeta?.updatedAt) ??
    parseDateMs(orderTurboMeta?.updatedAt);
  const startMs =
    parseDateMs(shipment?.createdAt) ??
    parseDateMs(order?.createdAt);

  const isSyntheticRemittedStamp = (candidateMs) => {
    if (!isRemittedState || !Number.isFinite(candidateMs)) return false;
    if (metaUpdatedMs !== null) {
      return Math.abs(candidateMs - metaUpdatedMs) <= SYNTHETIC_REMITTED_MATCH_TOLERANCE_MS;
    }
    return startMs !== null && (candidateMs - startMs) > BACKFILL_DELIVERY_AGE_THRESHOLD_MS;
  };

  const candidates = [
    parseDateMs(shipment?.collectedAt),
    parseDateMs(order?.deliveredAt),
  ].filter((ms) => ms !== null && !isSyntheticRemittedStamp(ms));

  if (candidates.length === 0) return null;
  return Math.min(...candidates);
}

function extractTurboActualCost(rawMetadata) {
  if (!rawMetadata) return null;
  let metadata = rawMetadata;
  if (typeof rawMetadata === 'string') {
    try {
      metadata = JSON.parse(rawMetadata);
    } catch {
      return null;
    }
  }
  if (!metadata || typeof metadata !== 'object') return null;
  const actualCost = Number(metadata.actualShippingCost ?? metadata.shipping_cost);
  return Number.isFinite(actualCost) && actualCost > 0 ? actualCost : null;
}

async function getByShippingCompanyReport(companyId, { from, to } = {}) {
  const prisma = getSharedPrismaClient();
  const companyMeta = typeof prisma.company?.findUnique === 'function'
    ? await prisma.company.findUnique({
        where: { id: companyId },
        select: { timezone: true, currency: true },
      }).catch(() => null)
    : null;
  const companyTimezone = isValidTimeZone(companyMeta?.timezone) ? companyMeta.timezone : EGYPT_TIMEZONE;
  const companyCurrency = companyMeta?.currency || 'EGP';
  const dateFilter = buildDateFilter(from, to, companyTimezone);

  const carrierShipmentScope = {
    companyId,
    ...dateFilter,
    OR: [
      { shippingCompanyId: { not: null } },
      { carrierType: { notIn: ['MANUAL', 'INTERNAL_COURIER', ''] } },
    ],
  };

  const [carriers, shipments, unsyncedOrders, deliveryEvents] = await Promise.all([
    prisma.shippingCompany.findMany({
      where: { companyId },
      select: { id: true, name: true, providerKey: true, isActive: true, createdAt: true, updatedAt: true, settings: true },
    }),
    typeof prisma.shipment?.findMany === 'function'
      ? prisma.shipment.findMany({
          where: carrierShipmentScope,
          select: {
            id: true,
            orderId: true,
            shippingCompanyId: true,
            carrierType: true,
            trackingNumber: true,
            externalShipmentId: true,
            status: true,
            codAmount: true,
            collectedAmount: true,
            collectedAt: true,
            createdAt: true,
            updatedAt: true,
            metadata: true,
            order: {
              select: {
                id: true,
                status: true,
                customStatusCode: true,
                total: true,
                shipping: true,
                paymentMethod: true,
                paymentStatus: true,
                codDepositPaid: true,
                codDepositAmount: true,
                deliveredAt: true,
                createdAt: true,
                turboShipmentStatus: true,
                turboMetadata: true,
                returnRequests: {
                  select: { id: true, status: true, adminNotes: true },
                },
                shipments: {
                  select: { id: true, shippingCompanyId: true, carrierType: true, status: true, createdAt: true },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
    typeof prisma.order?.findMany === 'function'
      ? prisma.order.findMany({
          where: {
            companyId,
            ...dateFilter,
            shipments: { none: {} },
            OR: [
              { turboShipmentId: { not: null } },
              { turboTrackingNumber: { not: null } },
              { shippingCompanyId: { not: null } },
            ],
          },
          select: {
            id: true,
            shippingCompanyId: true,
            providerKey: true,
            status: true,
            customStatusCode: true,
            turboShipmentId: true,
            turboTrackingNumber: true,
            turboShipmentStatus: true,
            turboMetadata: true,
            total: true,
            shipping: true,
            paymentMethod: true,
            paymentStatus: true,
            codDepositPaid: true,
            codDepositAmount: true,
            createdAt: true,
            deliveredAt: true,
            returnRequests: {
              select: { id: true, status: true, adminNotes: true },
            },
          },
        })
      : Promise.resolve([]),
    prisma.shipmentEvent.findMany({
      where: {
        companyId,
        toStatus: { in: ['DELIVERED', 'PARTIALLY_DELIVERED', 'delivered', 'partially_delivered'] },
        shipment: carrierShipmentScope,
      },
      select: {
        shipmentId: true,
        createdAt: true,
        metadata: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const { canonicalCarriers, carrierIdAlias, providerKeyToCarrierId } = deduplicateReportCarriers(carriers);
  const carrierById = new Map(canonicalCarriers.map((c) => [c.id, c]));

  const ensureVirtualTurboCarrier = () => {
    if (!providerKeyToCarrierId.has('TURBO')) {
      const virtualTurbo = {
        id: 'TURBO',
        name: 'Turbo',
        providerKey: 'TURBO',
        isActive: true,
      };
      canonicalCarriers.push(virtualTurbo);
      carrierById.set(virtualTurbo.id, virtualTurbo);
      carrierIdAlias.set(virtualTurbo.id, virtualTurbo.id);
      providerKeyToCarrierId.set('TURBO', virtualTurbo.id);
    }
    return providerKeyToCarrierId.get('TURBO');
  };

  const resolveCarrierId = (shippingCompanyId, providerKeyOrType, allowVirtualTurbo = false) => {
    if (shippingCompanyId && carrierIdAlias.has(shippingCompanyId)) {
      return carrierIdAlias.get(shippingCompanyId);
    }
    const normKey = String(providerKeyOrType || '').trim().toUpperCase();
    if (normKey && providerKeyToCarrierId.has(normKey)) {
      return providerKeyToCarrierId.get(normKey);
    }
    if (allowVirtualTurbo && normKey === 'TURBO') {
      return ensureVirtualTurboCarrier();
    }
    return null;
  };

  const deliveryEventTimeByShipmentId = new Map();
  for (const event of deliveryEvents || []) {
    if (!event?.shipmentId || deliveryEventTimeByShipmentId.has(event.shipmentId)) continue;
    const eventMeta = parseSafeMetaObject(event.metadata);
    if (eventMeta?.deliveryDateEstimated === true) continue;
    const ts = parseDateMs(eventMeta?.deliveryTimestamp) ?? parseDateMs(event.createdAt);
    if (ts !== null) {
      deliveryEventTimeByShipmentId.set(event.shipmentId, ts);
    }
  }

  const statsByCarrier = new Map();
  const durationByCarrier = new Map();
  const costByCarrier = new Map();

  const getStats = (carrierId) => {
    if (!statsByCarrier.has(carrierId)) {
      statsByCarrier.set(carrierId, {
        shipments: 0, delivered: 0, returned: 0, failed: 0, cancelled: 0, inProgress: 0, awaitingPickup: 0, codCollected: 0,
      });
    }
    return statsByCarrier.get(carrierId);
  };

  const recordDuration = (carrierId, startedAt, deliveredAt, fallbackStartedAt = null) => {
    const delMs = deliveredAt instanceof Date ? deliveredAt.getTime() : (typeof deliveredAt === 'number' ? deliveredAt : new Date(deliveredAt).getTime());
    if (!Number.isFinite(delMs)) return;
    let startMs = startedAt ? new Date(startedAt).getTime() : NaN;
    if ((!Number.isFinite(startMs) || delMs < startMs) && fallbackStartedAt) {
      const fbMs = new Date(fallbackStartedAt).getTime();
      if (Number.isFinite(fbMs) && delMs >= fbMs) {
        startMs = fbMs;
      }
    }
    if (!Number.isFinite(startMs) || delMs < startMs) return;
    const cur = durationByCarrier.get(carrierId) || { totalMs: 0, count: 0 };
    cur.totalMs += delMs - startMs;
    cur.count += 1;
    durationByCarrier.set(carrierId, cur);
  };

  const recordTurboCost = (carrierId, rawMetadata, rawShippingCharge) => {
    const actualCost = extractTurboActualCost(rawMetadata);
    if (actualCost === null) return;
    const shippingCharge = Number(rawShippingCharge);
    if (!Number.isFinite(shippingCharge) || shippingCharge < 0) return;
    const cur = costByCarrier.get(carrierId) || { samples: 0, totalCost: 0, totalShipping: 0 };
    cur.samples += 1;
    cur.totalCost += actualCost;
    cur.totalShipping += shippingCharge;
    costByCarrier.set(carrierId, cur);
  };

  const seenOrderIds = new Set();
  const rawShipmentEntries = [];

  for (const shipment of shipments || []) {
    const carrierId = resolveCarrierId(
      shipment.shippingCompanyId,
      shipment.carrierType,
      String(shipment.carrierType || '').toUpperCase() === 'TURBO',
    );
    if (!carrierId) continue;

    if (shipment.orderId) seenOrderIds.add(shipment.orderId);

    const carrier = carrierById.get(carrierId);
    const isTurbo =
      String(carrier?.providerKey || '').toUpperCase() === 'TURBO' ||
      String(shipment.carrierType || '').toUpperCase() === 'TURBO';

    const bucket = classifyCarrierShipmentBucket({
      status: shipment.status,
      orderStatus: shipment.order?.status,
      orderCustomStatusCode: shipment.order?.customStatusCode,
      turboShipmentStatus: shipment.order?.turboShipmentStatus,
      shipmentMetadata: shipment.metadata,
      orderTurboMetadata: shipment.order?.turboMetadata,
      returnRequests: shipment.order?.returnRequests,
      isTurbo,
    });

    rawShipmentEntries.push({
      shipment,
      carrierId,
      isTurbo,
      bucket,
      hasTracking: Boolean(String(shipment.trackingNumber || shipment.externalShipmentId || '').trim()),
      updatedMs: parseDateMs(shipment.updatedAt) ?? parseDateMs(shipment.createdAt) ?? 0,
      createdMs: parseDateMs(shipment.createdAt) ?? 0,
    });
  }

  const canonicalShipmentEntries = deduplicateCarrierReportEntries(rawShipmentEntries, resolveCarrierId);

  for (const entry of canonicalShipmentEntries) {
    const { shipment, carrierId, isTurbo, bucket } = entry;
    const stat = getStats(carrierId);
    stat.shipments += 1;
    stat[bucket] += 1;

    if (bucket === 'delivered') {
      stat.codCollected += resolveShipmentCodCollected(shipment, shipment.order);
      const deliveredAt = resolveDeliveredTimestamp({
        shipment,
        order: shipment.order,
        eventTimeMs: deliveryEventTimeByShipmentId.get(shipment.id) ?? null,
      });
      if (deliveredAt !== null) {
        recordDuration(carrierId, shipment.createdAt, deliveredAt, shipment.order?.createdAt);
      }
      if (isTurbo && shipment.order) {
        recordTurboCost(carrierId, shipment.order.turboMetadata, shipment.order.shipping);
      }
    }
  }

  for (const order of unsyncedOrders || []) {
    if (!order?.id || seenOrderIds.has(order.id)) continue;
    const isTurboOrder = Boolean(order.turboShipmentId || order.turboTrackingNumber);
    const effectiveProviderKey = order.providerKey || (isTurboOrder ? 'TURBO' : null);
    const carrierId = resolveCarrierId(order.shippingCompanyId, effectiveProviderKey, isTurboOrder);
    if (!carrierId) continue;

    const bucket = classifyCarrierShipmentBucket({
      status: isTurboOrder ? (order.turboShipmentStatus || order.status) : order.status,
      orderStatus: order.status,
      orderCustomStatusCode: order.customStatusCode,
      turboShipmentStatus: order.turboShipmentStatus,
      orderTurboMetadata: order.turboMetadata,
      returnRequests: order.returnRequests,
      isTurbo: isTurboOrder,
    });

    const stat = getStats(carrierId);
    stat.shipments += 1;
    stat[bucket] += 1;

    if (bucket === 'delivered') {
      stat.codCollected += calculateDeliveredOrderCodAmount(order);
      const deliveredAt = resolveDeliveredTimestamp({ shipment: null, order });
      if (deliveredAt !== null) {
        recordDuration(carrierId, order.createdAt, deliveredAt);
      }
      if (isTurboOrder) {
        recordTurboCost(carrierId, order.turboMetadata, order.shipping);
      }
    }
  }

  const rows = canonicalCarriers.map((carrier) => {
    const stat = statsByCarrier.get(carrier.id) || {
      shipments: 0, delivered: 0, returned: 0, failed: 0, cancelled: 0, inProgress: 0, awaitingPickup: 0, codCollected: 0,
    };
    const duration = durationByCarrier.get(carrier.id) || { totalMs: 0, count: 0 };
    const cost = costByCarrier.get(carrier.id) || { samples: 0, totalCost: 0, totalShipping: 0 };
    const resolvedCount = stat.delivered + stat.returned + stat.failed;
    return {
      shippingCompanyId: carrier.id,
      name: carrier.name,
      providerKey: carrier.providerKey || 'MANUAL',
      isActive: carrier.isActive !== false,
      shipments: stat.shipments,
      delivered: stat.delivered,
      returned: stat.returned,
      failed: stat.failed,
      cancelled: stat.cancelled,
      inProgress: stat.inProgress,
      awaitingPickup: stat.awaitingPickup,
      resolvedCount,
      deliveryRate: resolvedCount > 0 ? round1((stat.delivered / resolvedCount) * 100) : 0,
      returnRate: resolvedCount > 0 ? round1((stat.returned / resolvedCount) * 100) : 0,
      avgDeliveryHours: duration.count > 0 ? round1(duration.totalMs / (duration.count * 3600 * 1000)) : 0,
      avgDeliverySamples: duration.count,
      avgDeliveryCoveragePct: stat.delivered > 0 ? round1((Math.min(duration.count, stat.delivered) / stat.delivered) * 100) : 0,
      avgActualCost: cost.samples > 0 ? round2(cost.totalCost / cost.samples) : null,
      avgShippingCharge: cost.samples > 0 ? round2(cost.totalShipping / cost.samples) : null,
      shippingMarginPerShipment: cost.samples > 0 ? round2((cost.totalShipping - cost.totalCost) / cost.samples) : null,
      costSamples: cost.samples,
      costCoveragePct: stat.delivered > 0 ? round1((Math.min(cost.samples, stat.delivered) / stat.delivered) * 100) : 0,
      codCollected: round2(stat.codCollected),
    };
  }).sort((a, b) => b.shipments - a.shipments || b.delivered - a.delivered || a.name.localeCompare(b.name, 'ar'));

  const totals = {
    totalShipments: rows.reduce((s, r) => s + r.shipments, 0),
    delivered: rows.reduce((s, r) => s + r.delivered, 0),
    returned: rows.reduce((s, r) => s + r.returned, 0),
    failed: rows.reduce((s, r) => s + r.failed, 0),
    cancelled: rows.reduce((s, r) => s + r.cancelled, 0),
    inProgress: rows.reduce((s, r) => s + r.inProgress, 0),
    awaitingPickup: rows.reduce((s, r) => s + r.awaitingPickup, 0),
    codCollected: round2(rows.reduce((s, r) => s + r.codCollected, 0)),
  };
  totals.resolvedCount = totals.delivered + totals.returned + totals.failed;
  totals.deliveryRate = totals.resolvedCount > 0 ? round1((totals.delivered / totals.resolvedCount) * 100) : 0;
  totals.returnRate = totals.resolvedCount > 0 ? round1((totals.returned / totals.resolvedCount) * 100) : 0;

  let totalDurationMs = 0;
  let totalDurationCount = 0;
  let totalCostSamples = 0;
  let totalActualCost = 0;
  let totalShippingCharge = 0;
  for (const carrier of canonicalCarriers) {
    const d = durationByCarrier.get(carrier.id);
    if (d) {
      totalDurationMs += d.totalMs;
      totalDurationCount += d.count;
    }
    const c = costByCarrier.get(carrier.id);
    if (c) {
      totalCostSamples += c.samples;
      totalActualCost += c.totalCost;
      totalShippingCharge += c.totalShipping;
    }
  }
  totals.avgDeliveryHours = totalDurationCount > 0 ? round1(totalDurationMs / (totalDurationCount * 3600 * 1000)) : 0;
  totals.avgDeliverySamples = totalDurationCount;
  totals.avgDeliveryCoveragePct = totals.delivered > 0 ? round1((Math.min(totalDurationCount, totals.delivered) / totals.delivered) * 100) : 0;
  totals.avgActualCost = totalCostSamples > 0 ? round2(totalActualCost / totalCostSamples) : null;
  totals.avgShippingCharge = totalCostSamples > 0 ? round2(totalShippingCharge / totalCostSamples) : null;
  totals.shippingMarginPerShipment = totalCostSamples > 0 ? round2((totalShippingCharge - totalActualCost) / totalCostSamples) : null;
  totals.costSamples = totalCostSamples;
  totals.costCoveragePct = totals.delivered > 0 ? round1((Math.min(totalCostSamples, totals.delivered) / totals.delivered) * 100) : 0;

  return {
    range: { from: from || null, to: to || null },
    currency: companyCurrency,
    rows,
    totals,
    generatedAt: new Date().toISOString(),
  };
}


/**
 * 5. Courier Coverage by Governorate Report (SHIP-W12)
 * لكل محافظة: شحنات مفتوحة · مناديب نشطين · نسبة التغطية · أقدم شحنة بلا مندوب
 * Scoped strictly to companyId. Zero N+1 queries.
 */
async function getCoverageReport(companyId, { from, to, governorate } = {}) {
  const prisma = getSharedPrismaClient();

  // 1. Fetch active couriers for this company
  const couriers = await prisma.courier.findMany({
    where: {
      companyId,
      isActive: true,
      status: { not: 'OFF_DUTY' },
    },
    select: {
      id: true,
      name: true,
      governorates: true,
      status: true,
      isActive: true,
    },
  });

  // Map couriers to normalized governorates
  const couriersByGov = new Map();
  for (const courier of couriers) {
    const zones = parseCourierGovernorates(courier.governorates);
    for (const zone of zones) {
      if (!couriersByGov.has(zone)) {
        couriersByGov.set(zone, new Set());
      }
      couriersByGov.get(zone).add(courier.id);
    }
  }

  // 2. Fetch open shipments for this company
  const TERMINAL_STATUSES = ['DELIVERED', 'COMPLETED', 'REMITTED', ...RETURN_STATUSES, 'CANCELLED'];
  const dateFilter = buildDateFilter(from, to);
  const whereShipments = {
    companyId,
    status: { notIn: TERMINAL_STATUSES },
    ...dateFilter,
  };

  const shipments = await prisma.shipment.findMany({
    where: whereShipments,
    select: {
      id: true,
      courierId: true,
      status: true,
      createdAt: true,
      destinationGovernorate: true,
      destinationCity: true,
      destinationAddress: true,
      order: {
        select: {
          governorate: true,
          city: true,
          shippingAddress: true,
          orderNumber: true,
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  // 3. Aggregate metrics per governorate
  const govStats = new Map();

  const getOrCreateGov = (name) => {
    if (!govStats.has(name)) {
      govStats.set(name, {
        governorate: name,
        openShipments: 0,
        assignedShipments: 0,
        unassignedShipments: 0,
        oldestUnassignedAt: null,
        oldestUnassignedShipmentId: null,
        oldestUnassignedOrderNumber: null,
      });
    }
    return govStats.get(name);
  };

  for (const s of shipments) {
    const rawGov = s.destinationGovernorate || s.order?.governorate;
    const rawCity = s.destinationCity || s.order?.city;
    const rawAddr = s.destinationAddress || s.order?.shippingAddress;
    const normGov = normalizeGovernorateName(rawGov, rawCity, rawAddr) || 'غير محددة';

    const entry = getOrCreateGov(normGov);
    entry.openShipments += 1;

    if (s.courierId) {
      entry.assignedShipments += 1;
    } else {
      entry.unassignedShipments += 1;
      if (!entry.oldestUnassignedAt || s.createdAt < entry.oldestUnassignedAt) {
        entry.oldestUnassignedAt = s.createdAt;
        entry.oldestUnassignedShipmentId = s.id;
        entry.oldestUnassignedOrderNumber = s.order?.orderNumber || null;
      }
    }
  }

  // Ensure any governorate with active couriers is also represented
  for (const govName of couriersByGov.keys()) {
    getOrCreateGov(govName);
  }

  const now = Date.now();
  let rows = Array.from(govStats.values()).map((entry) => {
    const activeCouriersCount = couriersByGov.get(entry.governorate)?.size || 0;

    let coverageRate = 0;
    if (activeCouriersCount === 0) {
      coverageRate = 0;
    } else if (entry.openShipments === 0) {
      coverageRate = 100;
    } else {
      coverageRate = round1((entry.assignedShipments / entry.openShipments) * 100);
    }

    let oldestUnassignedShipment = null;
    if (entry.oldestUnassignedAt) {
      const diffMs = now - new Date(entry.oldestUnassignedAt).getTime();
      const ageHours = round1(Math.max(0, diffMs / (1000 * 60 * 60)));
      const ageDays = round1(ageHours / 24);
      oldestUnassignedShipment = {
        shipmentId: entry.oldestUnassignedShipmentId,
        orderNumber: entry.oldestUnassignedOrderNumber,
        createdAt: entry.oldestUnassignedAt,
        ageHours,
        ageDays,
      };
    }

    return {
      governorate: entry.governorate,
      openShipments: entry.openShipments,
      assignedShipments: entry.assignedShipments,
      unassignedShipments: entry.unassignedShipments,
      activeCouriers: activeCouriersCount,
      coverageRate,
      isCovered: activeCouriersCount > 0,
      oldestUnassignedShipment,
    };
  });

  if (governorate) {
    const normFilter = normalizeGovernorateName(governorate);
    if (normFilter) {
      rows = rows.filter((r) => r.governorate === normFilter);
    }
  }

  rows.sort((a, b) => {
    if (b.unassignedShipments !== a.unassignedShipments) {
      return b.unassignedShipments - a.unassignedShipments;
    }
    return b.openShipments - a.openShipments;
  });

  const totalOpenShipments = rows.reduce((sum, r) => sum + r.openShipments, 0);
  const totalAssignedShipments = rows.reduce((sum, r) => sum + r.assignedShipments, 0);
  const totalUnassignedShipments = rows.reduce((sum, r) => sum + r.unassignedShipments, 0);
  const uniqueActiveCourierIds = new Set();
  couriers.forEach((c) => uniqueActiveCourierIds.add(c.id));

  const summary = {
    totalGovernorates: rows.length,
    coveredGovernorates: rows.filter((r) => r.activeCouriers > 0).length,
    uncoveredGovernorates: rows.filter((r) => r.activeCouriers === 0).length,
    totalOpenShipments,
    totalAssignedShipments,
    totalUnassignedShipments,
    totalActiveCouriers: uniqueActiveCourierIds.size,
    overallCoverageRate:
      totalOpenShipments > 0
        ? round1((totalAssignedShipments / totalOpenShipments) * 100)
        : uniqueActiveCourierIds.size > 0
        ? 100
        : 0,
  };

  return {
    summary,
    rows,
    data: rows,
    range: { from: from || null, to: to || null },
    generatedAt: new Date().toISOString(),
  };
}

/**
 * 6. Geographic Distribution Report (SHIP-T4)
 * Rows: (محافظة · مدينة · شحنات · مسلّمة · RTO · متوسط أيام)
 */
async function getGeoReport(companyId, { from, to } = {}) {
  const prisma = getSharedPrismaClient();
  const dateFilter = buildDateFilter(from, to);
  const where = { companyId, ...dateFilter };

  const shipments = await prisma.shipment.findMany({
    where,
    select: {
      id: true,
      destinationGovernorate: true,
      destinationCity: true,
      destinationAddress: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const DELIVERED_STATUSES = ['DELIVERED', 'COMPLETED', 'REMITTED'];
  const RTO_STATUSES = [...RETURN_STATUSES, 'RTO', 'FAILED'];

  const groups = new Map();

  for (const s of shipments) {
    const rawGov = s.destinationGovernorate;
    const rawCity = s.destinationCity || 'غير محدد';
    const gov = normalizeGovernorateName(rawGov, rawCity, s.destinationAddress) || rawGov || 'أخرى';
    const city = (s.destinationCity || 'غير محدد').trim();
    const key = `${gov}___${city}`;

    if (!groups.has(key)) {
      groups.set(key, {
        governorate: gov,
        city,
        totalShipments: 0,
        deliveredCount: 0,
        rtoCount: 0,
        totalDeliveryDays: 0,
        deliveredWithDaysCount: 0,
      });
    }

    const g = groups.get(key);
    g.totalShipments += 1;

    const st = String(s.status || '').toUpperCase();
    if (DELIVERED_STATUSES.includes(st)) {
      g.deliveredCount += 1;
      const createdTime = new Date(s.createdAt).getTime();
      const endTime = new Date(s.updatedAt).getTime();
      const days = Math.max(0, (endTime - createdTime) / (1000 * 60 * 60 * 24));
      g.totalDeliveryDays += days;
      g.deliveredWithDaysCount += 1;
    } else if (RTO_STATUSES.includes(st)) {
      g.rtoCount += 1;
    }
  }

  const rows = Array.from(groups.values()).map((g) => {
    const avgDays = g.deliveredWithDaysCount > 0 ? round1(g.totalDeliveryDays / g.deliveredWithDaysCount) : 0;
    const deliveryRate = g.totalShipments > 0 ? round1((g.deliveredCount / g.totalShipments) * 100) : 0;
    return {
      governorate: g.governorate,
      city: g.city,
      totalShipments: g.totalShipments,
      deliveredCount: g.deliveredCount,
      rtoCount: g.rtoCount,
      avgDays,
      deliveryRate,
    };
  });

  rows.sort((a, b) => b.totalShipments - a.totalShipments);

  const summary = {
    totalShipments: shipments.length,
    totalDelivered: rows.reduce((s, r) => s + r.deliveredCount, 0),
    totalRto: rows.reduce((s, r) => s + r.rtoCount, 0),
    citiesCount: rows.length,
  };

  return {
    summary,
    rows,
    data: rows,
    range: { from: from || null, to: to || null },
    generatedAt: new Date().toISOString(),
  };
}

function geoReportToCsv(report) {
  const lines = [];
  lines.push('﻿"المحافظة","المدينة","إجمالي الشحنات","المسلمة","المرتجعة (RTO)","متوسط أيام التسليم","نسبة التسليم %"');
  for (const r of report.rows || []) {
    lines.push([
      `"${(r.governorate || '').replace(/"/g, '""')}"`,
      `"${(r.city || '').replace(/"/g, '""')}"`,
      r.totalShipments,
      r.deliveredCount,
      r.rtoCount,
      r.avgDays,
      `${r.deliveryRate}%`,
    ].join(','));
  }
  return lines.join('\r\n');
}

/**
 * 7. Best Sellers Report (SHIP-T4)
 * Analyzes items from orders associated with shipments.
 * Fallback to «غير متاح» if no order items exist.
 */
async function getBestSellersReport(companyId, { from, to, limit = 20 } = {}) {
  const prisma = getSharedPrismaClient();
  const dateFilter = buildDateFilter(from, to);
  const where = { companyId, ...dateFilter };
  const takeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));

  const shipments = await prisma.shipment.findMany({
    where,
    select: {
      id: true,
      codAmount: true,
      declaredValue: true,
      pieces: true,
      order: {
        select: {
          id: true,
          orderItems: {
            select: {
              productName: true,
              quantity: true,
              price: true,
              total: true,
            },
          },
        },
      },
    },
  });

  const productMap = new Map();

  for (const s of shipments) {
    const items = s.order?.orderItems;
    if (items && Array.isArray(items) && items.length > 0) {
      for (const item of items) {
        const name = (item.productName || 'غير متاح').trim() || 'غير متاح';
        const qty = Number(item.quantity) || 1;
        const price = Number(item.price) || 0;
        const total = item.total !== undefined && item.total !== null ? Number(item.total) : (qty * price);

        if (!productMap.has(name)) {
          productMap.set(name, {
            productName: name,
            quantity: 0,
            totalValue: 0,
            shipmentCount: 0,
          });
        }
        const record = productMap.get(name);
        record.quantity += qty;
        record.totalValue += total;
        record.shipmentCount += 1;
      }
    } else {
      const name = 'غير متاح';
      const qty = s.pieces || 1;
      const total = Number(s.codAmount || s.declaredValue || 0);

      if (!productMap.has(name)) {
        productMap.set(name, {
          productName: name,
          quantity: 0,
          totalValue: 0,
          shipmentCount: 0,
        });
      }
      const record = productMap.get(name);
      record.quantity += qty;
      record.totalValue += total;
      record.shipmentCount += 1;
    }
  }

  const rows = Array.from(productMap.values()).map((p) => ({
    productName: p.productName,
    quantity: p.quantity,
    totalValue: round2(p.totalValue),
    shipmentCount: p.shipmentCount,
  }));

  rows.sort((a, b) => b.quantity - a.quantity || b.totalValue - a.totalValue);
  const slicedRows = rows.slice(0, takeLimit);

  return {
    rows: slicedRows,
    data: slicedRows,
    totalProducts: productMap.size,
    range: { from: from || null, to: to || null },
    generatedAt: new Date().toISOString(),
  };
}

function bestSellersReportToCsv(report) {
  const lines = [];
  lines.push('﻿"اسم المنتج","الكمية المباعة","إجمالي القيمة (ج.م)","عدد الشحنات"');
  for (const r of report.rows || []) {
    lines.push([
      `"${(r.productName || '').replace(/"/g, '""')}"`,
      r.quantity,
      r.totalValue,
      r.shipmentCount,
    ].join(','));
  }
  return lines.join('\r\n');
}

/**
 * 8. Missions / Delivery Runs Report (SHIP-T4)
 * Analyzes courier delivery runs: (مندوب · شحنات · مسلّم · فاشل · تحصيل · مدة).
 */
async function getMissionsReport(companyId, { from, to } = {}) {
  const prisma = getSharedPrismaClient();
  const dateFilter = buildDateFilter(from, to, 'dispatchDate');
  const where = { companyId, ...dateFilter };

  const runs = await prisma.deliveryRun.findMany({
    where,
    include: {
      courier: {
        select: {
          id: true,
          name: true,
          phone: true,
        },
      },
      shipments: {
        select: {
          id: true,
          status: true,
          collectedAmount: true,
          codAmount: true,
        },
      },
    },
    orderBy: { dispatchDate: 'desc' },
  });

  const DELIVERED_STATUSES = ['DELIVERED', 'COMPLETED', 'REMITTED'];
  const FAILED_STATUSES = ['FAILED', 'FAILED_ATTEMPT', ...RETURN_STATUSES, 'CANCELLED'];

  const rows = runs.map((run) => {
    const totalShipments = run.totalShipments || run.shipments.length;
    let deliveredCount = 0;
    let failedCount = 0;
    let sumCollected = 0;

    for (const s of run.shipments) {
      const st = String(s.status || '').toUpperCase();
      if (DELIVERED_STATUSES.includes(st)) {
        deliveredCount += 1;
        sumCollected += Number(s.collectedAmount || s.codAmount || 0);
      } else if (FAILED_STATUSES.includes(st)) {
        failedCount += 1;
      }
    }

    const collectedTotal = run.totalCODCollected ? Number(run.totalCODCollected) : sumCollected;

    let durationHours = 0;
    let durationText = 'جارية';
    if (run.settledAt || run.status === 'COMPLETED' || run.status === 'SETTLED') {
      const endDate = run.settledAt || run.updatedAt;
      const hours = Math.max(0, (new Date(endDate).getTime() - new Date(run.dispatchDate).getTime()) / (1000 * 60 * 60));
      durationHours = round1(hours);
      durationText = `${durationHours} ساعة`;
    }

    return {
      runId: run.id,
      runNumber: run.runNumber,
      courierName: run.courier?.name || 'غير محدد',
      courierPhone: run.courier?.phone || null,
      status: run.status,
      dispatchDate: run.dispatchDate,
      totalShipments,
      deliveredCount,
      failedCount,
      collectedAmount: round2(collectedTotal),
      durationHours,
      duration: durationText,
    };
  });

  const summary = {
    totalRuns: runs.length,
    totalShipments: rows.reduce((s, r) => s + r.totalShipments, 0),
    totalDelivered: rows.reduce((s, r) => s + r.deliveredCount, 0),
    totalFailed: rows.reduce((s, r) => s + r.failedCount, 0),
    totalCollected: round2(rows.reduce((s, r) => s + r.collectedAmount, 0)),
  };

  return {
    summary,
    rows,
    data: rows,
    range: { from: from || null, to: to || null },
    generatedAt: new Date().toISOString(),
  };
}

function missionsReportToCsv(report) {
  const lines = [];
  lines.push('﻿"رقم الرحلة","المندوب","الهاتف","الحالة","تاريخ الانطلاق","إجمالي الشحنات","مسلمة","فاشلة","التحصيل (ج.م)","المدة"');
  for (const r of report.rows || []) {
    lines.push([
      `"${(r.runNumber || '').replace(/"/g, '""')}"`,
      `"${(r.courierName || '').replace(/"/g, '""')}"`,
      `"${(r.courierPhone || '').replace(/"/g, '""')}"`,
      `"${r.status || ''}"`,
      r.dispatchDate ? new Date(r.dispatchDate).toISOString().substring(0, 10) : '',
      r.totalShipments,
      r.deliveredCount,
      r.failedCount,
      r.collectedAmount,
      `"${r.duration || ''}"`,
    ].join(','));
  }
  return lines.join('\r\n');
}

module.exports = {
  getSummaryReport,
  getCoverageReport,
  getByGovernorateReport,
  getByClientReport,
  getByCourierReport,
  getByShippingCompanyReport,
  getGeoReport,
  geoReportToCsv,
  getBestSellersReport,
  bestSellersReportToCsv,
  getMissionsReport,
  missionsReportToCsv,
};
