/**
 * Numbers behind the company dashboard.
 *
 * Every period figure comes from one grouped query, so the headline, the chart and
 * the order stages can never disagree. Sales leave out orders that were cancelled,
 * returned, refunded or lost.
 */
const { fromZonedTime, formatInTimeZone } = require('date-fns-tz');
const { effectiveOrderStatusSql } = require('../utils/orderEffectiveStatus');

const DAY_MS = 24 * 60 * 60 * 1000;
const EXCLUDED_ORDER_STATUSES = ['DRAFT', 'TRASH', 'DUPLICATE_ORDER'];
const CLOSED_CONVERSATION_STATUSES = ['CLOSED', 'RESOLVED', 'ARCHIVED'];

const ORDER_STAGES = {
  waiting: ['NEW', 'PENDING', 'SCHEDULED', 'ON_HOLD', 'INCOMPLETE', 'WOO_TAGHEZ'],
  preparing: [
    'CONFIRMED', 'READY_FOR_PROCESSING', 'PROCESSING', 'PENDING_PREPARATION', 'PREPARING', 'QUALITY_CHECK',
    'PACKAGED', 'READY', 'READY_TO_SHIP', 'NOT_SHIPPED', 'ON_HOLD_PREP', 'STOCK_SHORTAGE', 'SHORTAGE_FAILED',
  ],
  shipping: ['SHIPPED', 'OUT_FOR_DELIVERY'],
  delivered: ['DELIVERED', 'PARTIALLY_DELIVERED', 'EXCHANGED', 'PARTIALLY_RETURNED', 'PARTIALLY_REFUNDED'],
  lost: ['CANCELLED', 'PENDING_CANCELLATION', 'RETURNED', 'REFUNDED', 'LOST'],
};
const STAGE_BY_STATUS = Object.fromEntries(
  Object.entries(ORDER_STAGES).flatMap(([stage, statuses]) => statuses.map((status) => [status, stage]))
);
/** A company's custom status says nothing about its stage, so the system status behind it decides. */
const stageOf = (status, systemStatus) =>
  STAGE_BY_STATUS[status] || STAGE_BY_STATUS[systemStatus] || 'waiting';

const KEY_FORMAT = { hour: 'HH', day: 'yyyy-MM-dd', month: 'yyyy-MM' };

const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
const addDays = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (from, to) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/**
 * The chosen days in the company's own time zone and the same number of days right
 * before them. While the period is still running, the earlier one stops at the same
 * point, so half a day is not compared with a full one.
 */
const resolvePeriod = ({ startDate, endDate, timeZone, now = new Date() }) => {
  const today = formatInTimeZone(now, timeZone, 'yyyy-MM-dd');
  let to = isDate(endDate) ? endDate : today;
  let from = isDate(startDate) ? startDate : addDays(to, -6);
  if (from > to) [from, to] = [to, from];

  const days = daysBetween(from, to) + 1;
  const midnight = (date) => fromZonedTime(`${date}T00:00:00`, timeZone);
  const start = midnight(from);
  const end = midnight(addDays(to, 1));
  const previousFrom = addDays(from, -days);
  const previousStart = midnight(previousFrom);
  const previousEnd = now < end && now > start
    ? new Date(Math.min(previousStart.getTime() + (now.getTime() - start.getTime()), start.getTime()))
    : start;

  const unit = days === 1 ? 'hour' : days > 92 ? 'month' : 'day';

  return {
    from, to, days, start, end,
    previousFrom, previousStart, previousEnd,
    unit,
    // The last point that has started, when the period is still running.
    currentKey: now < end && now >= start ? formatInTimeZone(now, timeZone, KEY_FORMAT[unit]) : null,
  };
};

const BUCKET_FORMAT = { hour: 'HH24', day: 'YYYY-MM-DD', month: 'YYYY-MM' };

const ordersCte = (statusSql) => `
  o AS (
    SELECT o.id, o."createdAt", o."confirmedAt", o.status::text AS system_status,
           ${statusSql} AS status
    FROM orders o
    WHERE o."companyId" = $1
      AND o."createdAt" >= ($2::timestamptz AT TIME ZONE 'UTC')
      AND o."createdAt" < ($3::timestamptz AT TIME ZONE 'UTC')
      AND o.status::text NOT IN (${EXCLUDED_ORDER_STATUSES.map((s) => `'${s}'`).join(', ')})
  )`;

/** The status without the preparation step, which is kept as JSON text on the order. */
const PLAIN_STATUS_SQL = `UPPER(COALESCE(NULLIF(o."customStatusCode", ''), o.status::text))`;

/** One order with broken JSON must not take the whole dashboard down. */
const queryOrders = async (prisma, buildSql, ...params) => {
  try {
    return await prisma.$queryRawUnsafe(buildSql(ordersCte(effectiveOrderStatusSql('o'))), ...params);
  } catch (error) {
    if (!/json/i.test(String(error?.message))) throw error;
    console.warn('[DASHBOARD] Order metadata is not valid JSON, using the plain status');
    return prisma.$queryRawUnsafe(buildSql(ordersCte(PLAIN_STATUS_SQL)), ...params);
  }
};

const loadOrderRows = (prisma, { companyId, start, end, unit, timeZone }) =>
  queryOrders(
    prisma,
    (orders) => `WITH ${orders},
     lines AS (
       SELECT i."orderId" AS id,
              SUM(i.total) AS sales,
              SUM(i.quantity) AS items,
              SUM(i.total) FILTER (WHERE p.cost > 0) AS costed_sales,
              SUM(i.quantity * p.cost) FILTER (WHERE p.cost > 0) AS cost
       FROM order_items i
       JOIN o ON o.id = i."orderId"
       LEFT JOIN products p ON p.id = i."productId"
       GROUP BY i."orderId"
     )
     SELECT to_char((o."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE $4, '${BUCKET_FORMAT[unit]}') AS bucket,
            o.status, o.system_status AS "systemStatus",
            COUNT(*)::int AS orders,
            (COUNT(o."confirmedAt"))::int AS confirmed,
            COALESCE(SUM(l.sales), 0)::float8 AS sales,
            COALESCE(SUM(l.items), 0)::int AS items,
            COALESCE(SUM(l.costed_sales), 0)::float8 AS "costedSales",
            COALESCE(SUM(l.cost), 0)::float8 AS cost
     FROM o LEFT JOIN lines l ON l.id = o.id
     GROUP BY 1, 2, 3`,
    companyId, start.toISOString(), end.toISOString(), timeZone
  );

const summarizeOrders = (rows) => {
  const totals = {
    orders: 0, confirmed: 0, items: 0, sales: 0, soldOrders: 0, soldItems: 0, costedSales: 0, cost: 0,
    cancelled: 0, returned: 0,
  };
  const stages = Object.fromEntries(
    Object.keys(ORDER_STAGES).map((stage) => [stage, { stage, orders: 0, statuses: [] }])
  );
  const buckets = {};

  for (const row of rows) {
    const stage = stageOf(row.status, row.systemStatus);
    const bucket = (buckets[row.bucket] ||= { orders: 0, sales: 0 });
    totals.orders += row.orders;
    totals.confirmed += row.confirmed;
    totals.items += row.items;
    bucket.orders += row.orders;
    stages[stage].orders += row.orders;
    if (!stages[stage].statuses.includes(row.status)) stages[stage].statuses.push(row.status);
    if (row.status === 'CANCELLED') totals.cancelled += row.orders;
    if (row.status === 'RETURNED') totals.returned += row.orders;
    if (stage === 'lost') continue;
    totals.sales += row.sales;
    totals.soldOrders += row.orders;
    totals.soldItems += row.items;
    totals.costedSales += row.costedSales;
    totals.cost += row.cost;
    bucket.sales += row.sales;
  }
  return { totals, stages: Object.values(stages), buckets };
};

const bucketKeys = ({ from, to, days, unit }) => {
  if (unit === 'hour') return Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'));
  if (unit === 'day') return Array.from({ length: days }, (_, index) => addDays(from, index));
  const keys = [];
  for (let [year, month] = from.split('-').map(Number); ; month === 12 ? (year += 1, month = 1) : (month += 1)) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    keys.push(key);
    if (key >= to.slice(0, 7)) return keys;
  }
};

/** The earlier period is laid over the current one position by position. */
const buildTimeline = (period, current, previous) => {
  const keys = bucketKeys(period);
  const previousKeys = period.unit === 'month'
    ? null
    : bucketKeys({ ...period, from: period.previousFrom });
  return keys.map((key, index) => {
    if (period.currentKey && key > period.currentKey) {
      return { key, orders: null, sales: null, previousOrders: null, previousSales: null };
    }
    const now = current.buckets[key] || { orders: 0, sales: 0 };
    const before = previousKeys && (previous.buckets[previousKeys[index]] || { orders: 0, sales: 0 });
    return {
      key,
      orders: now.orders,
      sales: now.sales,
      previousOrders: before ? before.orders : null,
      previousSales: before ? before.sales : null,
    };
  });
};

const loadTopProducts = (prisma, { companyId, start, end }) =>
  queryOrders(
    prisma,
    (orders) => `WITH ${orders}
     SELECT i."productId" AS id, COALESCE(MAX(p.name), MAX(i."productName")) AS name,
            SUM(i.quantity)::int AS quantity, SUM(i.total)::float8 AS revenue
     FROM order_items i
     JOIN o ON o.id = i."orderId"
     LEFT JOIN products p ON p.id = i."productId"
     WHERE NOT (o.status = ANY($4::text[]) OR o.system_status = ANY($4::text[]))
     GROUP BY i."productId", CASE WHEN i."productId" IS NULL THEN i."productName" END
     ORDER BY quantity DESC, revenue DESC
     LIMIT 5`,
    companyId, start.toISOString(), end.toISOString(), ORDER_STAGES.lost
  );

/** What needs someone today, whatever period is on screen. */
const loadAttention = async (prisma, { companyId, now = new Date() }) => {
  const twoDaysAgo = new Date(now.getTime() - 2 * DAY_MS);
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const waitingForReply = {
    companyId,
    lastMessageIsFromCustomer: true,
    lastMessageAt: { gte: weekAgo },
    status: { notIn: CLOSED_CONVERSATION_STATUSES },
  };
  const [pendingOrders, lateToShip, conversations, oldest, outOfStock, lowStock] = await Promise.all([
    prisma.order.count({ where: { companyId, status: 'PENDING' } }),
    prisma.order.count({
      where: { companyId, status: { in: ORDER_STAGES.preparing.filter((s) => s !== 'SHORTAGE_FAILED') }, confirmedAt: { lt: twoDaysAgo } },
    }),
    prisma.conversation.count({ where: waitingForReply }),
    prisma.conversation.findFirst({
      where: waitingForReply, orderBy: { lastMessageAt: 'asc' }, select: { lastMessageAt: true },
    }),
    prisma.product.count({ where: { companyId, isActive: true, trackInventory: true, stock: { lte: 0 } } }),
    prisma.product.count({ where: { companyId, isActive: true, trackInventory: true, stock: { gt: 0, lte: 5 } } }),
  ]);
  return {
    pendingOrders, lateToShip, outOfStock, lowStock,
    conversations: { count: conversations, oldestAt: oldest?.lastMessageAt || null },
  };
};

module.exports = {
  ORDER_STAGES,
  resolvePeriod,
  loadOrderRows,
  summarizeOrders,
  buildTimeline,
  loadTopProducts,
  loadAttention,
};
