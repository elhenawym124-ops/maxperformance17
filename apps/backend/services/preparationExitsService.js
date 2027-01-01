/**
 * «الطلبات راحت فين» — every order that left the preparation queue in a period: where it went,
 * from which stage, and who (or what) moved it. Read-only.
 *
 * One row per order: its last exit in the period. An order that is back in the queue now is
 * reported as `returned`, so the groups never overlap and always add up to the total.
 * Orders that only changed stage inside the queue are a list of their own (`inside`).
 */
const { getSharedPrismaClient } = require('./sharedDatabase');
const { loadPreparationQueueMembership } = require('./preparationQueueService');
const { getDateStringInTimezone, getStartOfDayInTimezone, getEndOfDayInTimezone } = require('../utils/dateUtils');

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 92;
const MAX_ROWS = 20000;
const MAX_EXPORT_ROWS = 5000;
const MAX_SEARCH_ROWS = 50;
const MAX_MOVES = 30;

const GROUP_ORDER = ['to_confirm', 'cancelled', 'shortage', 'on_hold', 'removed', 'other', 'returned', 'shipped'];
const GROUP_BY_STATUS = {
  PENDING: 'to_confirm',
  DRAFT: 'to_confirm',
  CANCELLED: 'cancelled',
  SHORTAGE_FAILED: 'shortage',
  ON_HOLD: 'on_hold',
  SCHEDULED: 'on_hold',
  DUPLICATE_ORDER: 'removed',
  TRASH: 'removed',
  TRASH_ORDER: 'removed',
  SHIPPED: 'shipped',
  OUT_FOR_DELIVERY: 'shipped',
  DELIVERED: 'shipped',
  PARTIALLY_DELIVERED: 'shipped',
  RETURNED: 'shipped',
  PARTIALLY_RETURNED: 'shipped',
  LOST: 'shipped'
};
// Statuses staff can take back into the queue; anything a carrier holds is not one of them.
const RETURNABLE_STATUSES = new Set(['PENDING', 'CANCELLED', 'SHORTAGE_FAILED', 'ON_HOLD', 'SCHEDULED', 'DUPLICATE_ORDER', 'TRASH']);

// Someone had started working on the order.
const WORK_STAGES = new Set(['PROCESSING', 'PREPARING', 'QUALITY_CHECK', 'PACKAGED', 'PACKED', 'READY', 'READY_TO_SHIP']);
const PACKED_STAGES = new Set(['PACKAGED', 'PACKED', 'READY', 'READY_TO_SHIP']);
const RETURNED_STATUSES = new Set(['RETURNED', 'PARTIALLY_RETURNED']);
const FLAGS = ['cancelled_shipped', 'cancelled_in_work', 'shortage_expired'];
const CUSTOMER_ASKED = /العميل\s+(هو\s+)?(اللي\s+)?(طلب|عايز|عاوز|لغى|لغي|الغى|ألغى|رفض)/;

const CARRIER_NAMES = [
  [/turbo/i, 'Turbo'],
  [/mega/i, 'Mega'],
  [/lg[_ ]?express/i, 'LG Express'],
  [/bosta/i, 'Bosta'],
  [/hashtag/i, 'Hashtag']
];
const carrierNameOf = (value) => CARRIER_NAMES.find(([pattern]) => pattern.test(value || ''))?.[1] || null;

const toUpper = (value) => String(value || '').trim().toUpperCase();

const describeActor = ({ userName, changedBy, providerKey, reason }) => {
  const by = toUpper(changedBy);
  if (by.startsWith('SYSTEM_WHATS')) return { kind: 'customer', name: '' };
  if (by.startsWith('SYSTEM_AUTO')) return { kind: 'rule', name: '' };
  const carrier = carrierNameOf(providerKey) || carrierNameOf(userName) || (by === 'SYSTEM' ? carrierNameOf(reason) : null);
  if (carrier) return { kind: 'carrier', name: carrier };
  if (!by || by.startsWith('SYSTEM') || by === 'AUTO' || by === 'CRON') return { kind: 'system', name: '' };
  return { kind: 'person', name: String(userName || '').trim() };
};

// Keeps what a person wrote or what the carrier said, and drops the machine sentences around it.
const cleanReason = (reason) => {
  const text = String(reason || '').trim();
  if (!text || /^(Bulk|Preparation queue update|تغيير الحالة (من|إلى))/i.test(text)) return null;
  const days = text.match(/^Auto-changed by rule: after (\d+)/i);
  if (days) return `عدّى ${days[1]} يوم`;
  if (/^(تحديث حالة شحنة|تحديث تلقائي من|مزامنة دورية من)/.test(text)) {
    const said = text.match(/\((.+)\)\s*$/)?.[1]?.trim();
    return said && /[\u0600-\u06FF]/.test(said) ? said : null;
  }
  return text;
};

const getCompany = async (prisma, companyId) =>
  prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });

const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(value));

const resolveRange = ({ from, to }, timezone) => {
  const today = getDateStringInTimezone(new Date(), timezone);
  const toDay = isDay(to) ? to : today;
  const end = getEndOfDayInTimezone(toDay, timezone);
  const defaultFrom = new Date(Date.parse(toDay) - 6 * DAY_MS).toISOString().slice(0, 10);
  let start = getStartOfDayInTimezone(isDay(from) && from <= toDay ? from : defaultFrom, timezone);
  const earliest = new Date(end.getTime() - MAX_RANGE_DAYS * DAY_MS);
  if (start < earliest) start = earliest;
  return { start, end };
};

const ORDER_COLUMNS = `
  o."id", o."orderNumber", o."status"::text AS "status", o."customStatusCode",
  substring(o."metadata" from '"preparationStatus"\\s*:\\s*"([^"]+)"') AS "prepStatus",
  COALESCE((
    SELECT s."trackingNumber" FROM "shipments" s
    WHERE s."orderId" = o."id" AND s."trackingNumber" IS NOT NULL ORDER BY s."createdAt" DESC LIMIT 1
  ), o."turboTrackingNumber") AS "trackingNumber",
  o."customerName", o."customerPhone",
  c."firstName", c."lastName", c."phone"`;
const MOVE_COLUMNS = `
  e."fromStage", e."toStatus", e."nextStatus", e."cameBack", e."createdAt" AS "at", e."userName", e."changedBy",
  e."providerKey", e."reason"`;

// A row that repeats the stored status inside the queue (a refused button, a note) is not a move:
// it says PROCESSING while the order sits in PACKAGED.
// Latest exit of each order. `prev` is the last logged status, not `oldStatus`: carriers write
// the plain order status there and lose the preparation stage the order was really in.
const movesSql = (touchedSql) => `
  WITH touched AS (${touchedSql}),
  logged AS (
    SELECT h.*, LAG(UPPER(h."status")) OVER (PARTITION BY h."orderId" ORDER BY h."createdAt", h."id") AS "before"
    FROM "OrderStatusHistory" h JOIN touched t ON t."id" = h."orderId"
  ),
  moves AS (
    SELECT h."id", h."orderId", UPPER(h."status") AS "toStatus", h."createdAt", h."userName", h."changedBy",
           h."providerKey", h."reason",
           COALESCE(LAG(UPPER(h."status")) OVER w, UPPER(h."oldStatus")) AS "fromStage",
           LEAD(UPPER(h."status")) OVER w AS "nextStatus",
           BOOL_OR(UPPER(h."status") = ANY($2::text[])) OVER (w ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING) AS "cameBack"
    FROM logged h
    WHERE NOT (UPPER(h."status") = UPPER(COALESCE(h."oldStatus", '')) AND UPPER(h."status") = ANY($2::text[])
      AND COALESCE(h."before" = ANY($2::text[]), FALSE))
    WINDOW w AS (PARTITION BY h."orderId" ORDER BY h."createdAt", h."id")
  )`;
const lastExitSql = (touchedSql, periodSql = '') => `${movesSql(touchedSql)},
  exits AS (
    SELECT DISTINCT ON ("orderId") * FROM moves
    WHERE "fromStage" = ANY($2::text[]) AND NOT ("toStatus" = ANY($2::text[])) ${periodSql}
    ORDER BY "orderId", "createdAt" DESC, "id" DESC
  )`;

const fetchPeriodExits = (prisma, companyId, queueCodes, { start, end }) =>
  prisma.$queryRawUnsafe(
    `${lastExitSql(
      `SELECT DISTINCT h."orderId" AS "id" FROM "OrderStatusHistory" h
       JOIN "orders" o ON o."id" = h."orderId"
       WHERE o."companyId" = $1 AND h."createdAt" >= $3 AND h."createdAt" <= $4`,
      'AND "createdAt" >= $3 AND "createdAt" <= $4'
    )}
    SELECT ${ORDER_COLUMNS}, ${MOVE_COLUMNS}
    FROM exits e JOIN "orders" o ON o."id" = e."orderId" LEFT JOIN "customers" c ON c."id" = o."customerId"
    ORDER BY e."createdAt" DESC, o."id" LIMIT ${MAX_ROWS}`,
    companyId, queueCodes, start, end
  );

const fetchInsideMoves = (prisma, companyId, queueCodes, { start, end }) =>
  prisma.$queryRawUnsafe(
    `${movesSql(
      `SELECT DISTINCT h."orderId" AS "id" FROM "OrderStatusHistory" h
       JOIN "orders" o ON o."id" = h."orderId"
       WHERE o."companyId" = $1 AND h."createdAt" >= $3 AND h."createdAt" <= $4
         AND (o."status"::text = ANY($2::text[]) OR UPPER(o."customStatusCode") = ANY($2::text[]))`
    )}
    SELECT ${ORDER_COLUMNS}, ${MOVE_COLUMNS}
    FROM moves e JOIN "orders" o ON o."id" = e."orderId" LEFT JOIN "customers" c ON c."id" = o."customerId"
    WHERE e."createdAt" >= $3 AND e."createdAt" <= $4 AND e."fromStage" <> e."toStatus"
      AND e."fromStage" = ANY($2::text[]) AND e."toStatus" = ANY($2::text[])
    ORDER BY e."createdAt" DESC, e."id" DESC LIMIT ${MAX_ROWS}`,
    companyId, queueCodes, start, end
  );

const fetchByOrderNumber = (prisma, companyId, queueCodes, orderNumbers) =>
  prisma.$queryRawUnsafe(
    `${lastExitSql('SELECT o."id" FROM "orders" o WHERE o."companyId" = $1 AND o."orderNumber" = ANY($3::text[])')}
    SELECT ${ORDER_COLUMNS}, ${MOVE_COLUMNS}
    FROM touched t JOIN "orders" o ON o."id" = t."id" LEFT JOIN "customers" c ON c."id" = o."customerId"
    LEFT JOIN exits e ON e."orderId" = o."id"`,
    companyId, queueCodes, orderNumbers
  );

// Each side is searched alone: one OR across orders, customers and shipments cannot use their indexes.
const fetchSearchRows = (prisma, companyId, queueCodes, q) => {
  const escape = (text) => text.replace(/[\\%_]/g, '\\$&');
  const digits = q.replace(/\D/g, '').replace(/^(00)?20(?=1)|^0(?=1)/, '');
  const isPhone = /^[\d\s+()-]+$/.test(q) && digits.length >= 6;
  const [firstWord, ...otherWords] = q.split(/\s+/);
  return prisma.$queryRawUnsafe(
    `${lastExitSql(
      `SELECT f."id" FROM (
         SELECT o."id", o."createdAt" FROM "orders" o
         WHERE o."companyId" = $1 AND (o."orderNumber" ILIKE $3 OR o."turboTrackingNumber" ILIKE $3
           OR o."customerName" ILIKE $3 OR o."customerPhone" ILIKE $4)
         UNION
         SELECT o."id", o."createdAt" FROM "customers" c JOIN "orders" o ON o."customerId" = c."id"
         WHERE c."companyId" = $1 AND o."companyId" = $1 AND (c."phone" ILIKE $4 OR c."firstName" ILIKE $3
           OR c."lastName" ILIKE $3 OR (c."firstName" ILIKE $5 AND c."lastName" ILIKE $6))
         UNION
         SELECT o."id", o."createdAt" FROM "shipments" s JOIN "orders" o ON o."id" = s."orderId"
         WHERE s."companyId" = $1 AND o."companyId" = $1 AND (s."trackingNumber" ILIKE $3
           OR substring(s."metadata" from '"deletedCodes":\\[([^]]*)\\]') ILIKE $3)
       ) f ORDER BY f."createdAt" DESC LIMIT ${MAX_SEARCH_ROWS}`
    )}
    SELECT ${ORDER_COLUMNS}, ${MOVE_COLUMNS}
    FROM touched t JOIN "orders" o ON o."id" = t."id" LEFT JOIN "customers" c ON c."id" = o."customerId"
    LEFT JOIN exits e ON e."orderId" = o."id"
    ORDER BY o."createdAt" DESC`,
    companyId,
    queueCodes,
    `%${escape(q)}%`,
    `%${escape(isPhone ? digits : q)}%`,
    `%${escape(firstWord)}%`,
    `%${escape(otherWords.join(' ') || q)}%`
  );
};

const groupOfStatus = (status, membership) => {
  const code = toUpper(status);
  return GROUP_BY_STATUS[code] || GROUP_BY_STATUS[membership.systemStatusOf(code)] || 'other';
};

// The parcel is, or was, out with the carrier. A return alone does not prove it ever left.
const wentOut = (status, membership) => {
  const code = toUpper(status);
  if (!code || RETURNED_STATUSES.has(code)) return false;
  return groupOfStatus(code, membership) === 'shipped' || membership.isCustomShippingStatus(code);
};

const flagOf = (raw, group, membership) => {
  if (group === 'cancelled') {
    // An order confirmed again after this period and then shipped is not a mistake.
    const outNow = !raw.cameBack && wentOut(raw.customStatusCode || raw.status, membership);
    if (outNow || wentOut(raw.nextStatus, membership)) return 'cancelled_shipped';
    if (toUpper(raw.status) === 'CANCELLED' && WORK_STAGES.has(raw.fromStage)) return 'cancelled_in_work';
  }
  if (group === 'shortage' && toUpper(raw.status) === 'SHORTAGE_FAILED') return 'shortage_expired';
  return null;
};

const toRow = (raw, membership, { searching, canChangeStatus }) => {
  const nowStatus = toUpper(raw.customStatusCode) || toUpper(raw.status);
  const inQueue = membership.isInQueue(raw);
  let group;
  if (inQueue) group = searching ? 'in_queue' : 'returned';
  else if (raw.toStatus) group = groupOfStatus(raw.toStatus, membership);
  else group = ['PENDING', 'DRAFT'].includes(toUpper(raw.status)) ? 'never' : groupOfStatus(nowStatus, membership);

  const withCarrier = groupOfStatus(nowStatus, membership) === 'shipped' || group === 'shipped' ||
    (Boolean(raw.customStatusCode) && membership.isCustomShippingStatus(raw.customStatusCode));
  const by = raw.toStatus ? describeActor(raw) : null;
  return {
    id: raw.id,
    orderNumber: raw.orderNumber,
    customerName: (raw.customerName || `${raw.firstName || ''} ${raw.lastName || ''}`).trim(),
    customerPhone: raw.phone || raw.customerPhone || '',
    group,
    fromStage: raw.fromStage || null,
    toStatus: raw.toStatus || null,
    at: raw.at ? new Date(raw.at).toISOString() : null,
    by,
    reason: raw.toStatus ? cleanReason(raw.reason) : null,
    flag: raw.toStatus ? flagOf(raw, group, membership) : null,
    early: group === 'shipped' && Boolean(raw.fromStage) && !PACKED_STAGES.has(raw.fromStage),
    customerAsked: group === 'cancelled' && (by?.kind === 'customer' || CUSTOMER_ASKED.test(raw.reason || '')),
    wasPacked: PACKED_STAGES.has(raw.fromStage),
    nowStatus: inQueue ? membership.effectiveStatusOf(raw) : nowStatus,
    trackingNumber: raw.trackingNumber || null,
    canReturn: canChangeStatus && Boolean(raw.toStatus) && !inQueue && !withCarrier && RETURNABLE_STATUSES.has(toUpper(raw.status))
  };
};

// The latest change of tab for each order that is still in the queue and did not leave in the period.
const insideRows = (rawMoves, exitedIds, membership) => {
  const seen = new Set(exitedIds);
  return rawMoves.reduce((rows, raw) => {
    if (seen.has(raw.id) || membership.tabOf(raw.fromStage) === membership.tabOf(raw.toStatus) || !membership.isInQueue(raw)) return rows;
    seen.add(raw.id);
    rows.push({ ...toRow(raw, membership, { searching: false, canChangeStatus: false }), group: 'inside' });
    return rows;
  }, []);
};

const countBy = (rows, keyOf) => {
  const counts = new Map();
  rows.forEach((row) => counts.set(keyOf(row), (counts.get(keyOf(row)) || 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
};

const actorKey = (by) => (by ? `${by.kind}:${by.name}` : '');

const attachMoves = async (prisma, rows, queueCodes) => {
  if (!rows.length) return rows;
  const history = await prisma.orderStatusHistory.findMany({
    where: { orderId: { in: rows.map((row) => row.id) } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      orderId: true, status: true, oldStatus: true, createdAt: true,
      userName: true, changedBy: true, providerKey: true, reason: true
    }
  });
  const byOrder = new Map();
  history.forEach((entry) => {
    const moves = byOrder.get(entry.orderId) || [];
    const from = moves.length ? moves[moves.length - 1].to : toUpper(entry.oldStatus) || null;
    const to = toUpper(entry.status);
    byOrder.set(entry.orderId, moves);
    const repeated = to === toUpper(entry.oldStatus) && queueCodes.includes(to) && queueCodes.includes(from);
    if (from === to || repeated) return;
    moves.push({ from, to, at: entry.createdAt.toISOString(), by: describeActor(entry), reason: cleanReason(entry.reason) });
  });
  return rows.map((row) => ({ ...row, moves: (byOrder.get(row.id) || []).slice(-MAX_MOVES) }));
};

const pickRows = (all, inside, { group, flag, early }) => {
  if (flag) return all.filter((row) => row.flag === flag);
  if (group === 'inside') return inside;
  if (group === 'not_shipped') return all.filter((row) => row.group !== 'shipped');
  const rows = group ? all.filter((row) => row.group === group) : all;
  return early === '1' ? rows.filter((row) => row.early) : rows;
};

/**
 * Reads the orders again at the moment of the click: the list on screen may be old, and an order
 * that was shipped since must not be pulled back. Answers with an error text, or null to go on.
 */
const checkReturnToPreparation = async ({ companyId, orderNumbers, customerAskedConfirmed = false }) => {
  const prisma = getSharedPrismaClient();
  const membership = await loadPreparationQueueMembership(companyId);
  const raw = await fetchByOrderNumber(prisma, companyId, membership.queueCodes, orderNumbers);
  const rows = new Map(raw.map((row) => [row.orderNumber, toRow(row, membership, { searching: true, canChangeStatus: true })]));
  return new Map(orderNumbers.map((orderNumber) => {
    const row = rows.get(orderNumber);
    if (!row) return [orderNumber, 'الطلب غير موجود'];
    if (row.group === 'in_queue') return [orderNumber, 'الطلب موجود في التجهيز بالفعل'];
    if (!row.canReturn) return [orderNumber, 'حالة الطلب اتغيرت ومينفعش يرجع للتجهيز'];
    if (row.customerAsked && !customerAskedConfirmed) return [orderNumber, 'العميل هو اللي طلب الإلغاء'];
    return [orderNumber, null];
  }));
};

const getPreparationExits = async ({ companyId, query = {}, canChangeStatus = false }) => {
  const prisma = getSharedPrismaClient();
  const q = String(query.q || '').trim().slice(0, 80);
  const searching = q.length >= 3;
  const exportAll = query.all === '1';
  const limit = exportAll ? MAX_EXPORT_ROWS : Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));

  const [membership, company] = await Promise.all([
    loadPreparationQueueMembership(companyId),
    getCompany(prisma, companyId)
  ]);
  const range = resolveRange(query, company?.timezone || undefined);
  const [raw, inQueue, rawInside] = await Promise.all([
    searching
      ? fetchSearchRows(prisma, companyId, membership.queueCodes, q)
      : fetchPeriodExits(prisma, companyId, membership.queueCodes, range),
    membership.countInQueue(),
    searching ? [] : fetchInsideMoves(prisma, companyId, membership.queueCodes, range)
  ]);

  const all = raw.map((row) => toRow(row, membership, { searching, canChangeStatus }));
  const inside = insideRows(rawInside, raw.map((row) => row.id), membership);
  const inGroup = searching ? all : pickRows(all, inside, query);
  const filtered = searching
    ? all
    : inGroup.filter((row) =>
        (!query.stage || row.fromStage === query.stage) && (!query.actor || actorKey(row.by) === query.actor));

  const pages = Math.max(1, Math.ceil(filtered.length / limit));
  const page = Math.min(pages, Math.max(1, parseInt(query.page, 10) || 1));
  const pageRows = filtered.slice((page - 1) * limit, page * limit);

  return {
    inQueue,
    total: all.length,
    truncated: raw.length === MAX_ROWS || (exportAll && filtered.length > MAX_EXPORT_ROWS),
    statusNames: membership.statusNames,
    notShipped: all.filter((row) => row.group !== 'shipped').length,
    shippedEarly: all.filter((row) => row.early).length,
    inside: inside.length,
    attention: FLAGS.map((key) => ({ key, count: searching ? 0 : all.filter((row) => row.flag === key).length })),
    groups: searching ? [] : GROUP_ORDER
      .map((key) => {
        const rows = all.filter((row) => row.group === key);
        const byKind = (...kinds) => rows.filter((row) => kinds.includes(row.by.kind)).length;
        return { key, count: rows.length, auto: byKind('carrier', 'rule', 'system'), byCustomer: byKind('customer') };
      })
      .filter((group) => group.count > 0),
    stages: searching ? [] : countBy(inGroup, (row) => row.fromStage).map(([code, count]) => ({ code, count })),
    actors: searching ? [] : countBy(inGroup, (row) => actorKey(row.by)).map(([key, count]) => {
      const [kind, ...name] = key.split(':');
      return { key, kind, name: name.join(':'), count };
    }),
    rows: exportAll ? pageRows.map((row) => ({ ...row, moves: [] })) : await attachMoves(prisma, pageRows, membership.queueCodes),
    pagination: { total: filtered.length, page, limit, pages }
  };
};

module.exports = { getPreparationExits, checkReturnToPreparation, describeActor, cleanReason, resolveRange };
