/**
 * «الطلبات راحت فين» — every order that left the preparation queue in a period: where it went,
 * from which stage, and who (or what) moved it. Read-only.
 *
 * One row per order: its last exit in the period. An order that is back in the queue now is
 * reported as `returned`, so the groups never overlap and always add up to the total.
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
  o."turboTrackingNumber", o."customerName", o."customerPhone",
  c."firstName", c."lastName", c."phone"`;

// Latest exit of each order. `prev` is the last logged status, not `oldStatus`: carriers write
// the plain order status there and lose the preparation stage the order was really in.
const lastExitSql = (touchedSql, periodSql = '') => `
  WITH touched AS (${touchedSql}),
  moves AS (
    SELECT h."id", h."orderId", UPPER(h."status") AS "toStatus", h."createdAt", h."userName", h."changedBy",
           h."providerKey", h."reason",
           COALESCE(LAG(UPPER(h."status")) OVER w, UPPER(h."oldStatus")) AS "fromStage"
    FROM "OrderStatusHistory" h JOIN touched t ON t."id" = h."orderId"
    WINDOW w AS (PARTITION BY h."orderId" ORDER BY h."createdAt", h."id")
  ),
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
    SELECT ${ORDER_COLUMNS}, e."fromStage", e."toStatus", e."createdAt" AS "at", e."userName", e."changedBy",
           e."providerKey", e."reason"
    FROM exits e JOIN "orders" o ON o."id" = e."orderId" LEFT JOIN "customers" c ON c."id" = o."customerId"
    ORDER BY e."createdAt" DESC, o."id" LIMIT ${MAX_ROWS}`,
    companyId, queueCodes, start, end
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
         WHERE o."companyId" = $1 AND s."trackingNumber" = $7
       ) f ORDER BY f."createdAt" DESC LIMIT ${MAX_SEARCH_ROWS}`
    )}
    SELECT ${ORDER_COLUMNS}, e."fromStage", e."toStatus", e."createdAt" AS "at", e."userName", e."changedBy",
           e."providerKey", e."reason"
    FROM touched t JOIN "orders" o ON o."id" = t."id" LEFT JOIN "customers" c ON c."id" = o."customerId"
    LEFT JOIN exits e ON e."orderId" = o."id"
    ORDER BY o."createdAt" DESC`,
    companyId,
    queueCodes,
    `%${escape(q)}%`,
    `%${escape(isPhone ? digits : q)}%`,
    `%${escape(firstWord)}%`,
    `%${escape(otherWords.join(' ') || q)}%`,
    q.toUpperCase()
  );
};

const groupOfStatus = (status, membership) => {
  const code = toUpper(status);
  return GROUP_BY_STATUS[code] || GROUP_BY_STATUS[membership.systemStatusOf(code)] || 'other';
};

const toRow = (raw, membership, { searching, canChangeStatus }) => {
  const nowStatus = toUpper(raw.customStatusCode) || toUpper(raw.status);
  const inQueue = membership.isInQueue(raw);
  let group;
  if (inQueue) group = searching ? 'in_queue' : 'returned';
  else if (raw.toStatus) group = groupOfStatus(raw.toStatus, membership);
  else group = ['PENDING', 'DRAFT'].includes(toUpper(raw.status)) ? 'never' : groupOfStatus(nowStatus, membership);

  const withCarrier = groupOfStatus(nowStatus, membership) === 'shipped' || group === 'shipped' ||
    (Boolean(raw.customStatusCode) && membership.isShippingStatus(raw.customStatusCode));
  return {
    id: raw.id,
    orderNumber: raw.orderNumber,
    customerName: (raw.customerName || `${raw.firstName || ''} ${raw.lastName || ''}`).trim(),
    customerPhone: raw.phone || raw.customerPhone || '',
    group,
    fromStage: raw.fromStage || null,
    toStatus: raw.toStatus || null,
    at: raw.at ? new Date(raw.at).toISOString() : null,
    by: raw.toStatus ? describeActor(raw) : null,
    reason: raw.toStatus ? cleanReason(raw.reason) : null,
    nowStatus: inQueue ? membership.effectiveStatusOf(raw) : nowStatus,
    trackingNumber: raw.turboTrackingNumber || null,
    canReturn: canChangeStatus && Boolean(raw.toStatus) && !inQueue && !withCarrier && RETURNABLE_STATUSES.has(toUpper(raw.status))
  };
};

const countBy = (rows, keyOf) => {
  const counts = new Map();
  rows.forEach((row) => counts.set(keyOf(row), (counts.get(keyOf(row)) || 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
};

const actorKey = (by) => (by ? `${by.kind}:${by.name}` : '');

const attachMoves = async (prisma, rows) => {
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
    if (from === to) return;
    moves.push({ from, to, at: entry.createdAt.toISOString(), by: describeActor(entry), reason: cleanReason(entry.reason) });
  });
  return rows.map((row) => ({ ...row, moves: (byOrder.get(row.id) || []).slice(-MAX_MOVES) }));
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
  const [raw, inQueue] = await Promise.all([
    searching
      ? fetchSearchRows(prisma, companyId, membership.queueCodes, q)
      : fetchPeriodExits(prisma, companyId, membership.queueCodes, range),
    membership.countInQueue()
  ]);

  const all = raw.map((row) => toRow(row, membership, { searching, canChangeStatus }));
  const inGroup = !searching && query.group ? all.filter((row) => row.group === query.group) : all;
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
    customStatuses: membership.customStatuses,
    groups: searching ? [] : GROUP_ORDER
      .map((key) => {
        const rows = all.filter((row) => row.group === key);
        return { key, count: rows.length, auto: rows.filter((row) => row.by.kind !== 'person').length };
      })
      .filter((group) => group.count > 0),
    stages: searching ? [] : countBy(inGroup, (row) => row.fromStage).map(([code, count]) => ({ code, count })),
    actors: searching ? [] : countBy(inGroup, (row) => actorKey(row.by)).map(([key, count]) => {
      const [kind, ...name] = key.split(':');
      return { key, kind, name: name.join(':'), count };
    }),
    rows: exportAll ? pageRows.map((row) => ({ ...row, moves: [] })) : await attachMoves(prisma, pageRows),
    pagination: { total: filtered.length, page, limit, pages }
  };
};

module.exports = { getPreparationExits, describeActor, cleanReason, resolveRange };
