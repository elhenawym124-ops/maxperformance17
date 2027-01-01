'use strict';

const { getSharedPrismaClient } = require('../sharedDatabase');
const { getStartOfDayInTimezone } = require('../../utils/dateUtils');
const requests = require('./index');
const { piecesToReturn } = require('./changes');

const { upper } = requests;

const LIST_DAYS = 3;
const MAX_BATCHES = 60;
const HELD_STAGES = new Set(['ON_HOLD_PREP', 'STOCK_SHORTAGE', 'PENDING_STOCK', 'ON_HOLD_STOCK']);
// Back with the confirmation team: the order is not in the warehouse's list any more.
const PULLED_STAGES = new Set(['PENDING', 'DRAFT', 'ON_HOLD', 'SCHEDULED', 'NOT_SHIPPED', 'SHORTAGE_FAILED', 'DELIVERY_FAILED']);
// RETURNED: a parcel that went out, came back and is sent again belongs to the new pile.
const LEFT_THE_PILE = ['CANCELLED', 'DUPLICATE_ORDER', 'TRASH', 'PENDING', 'ON_HOLD', 'RETURNED', 'PARTIALLY_RETURNED'];

const STATES = ['READY', 'REPRINT', 'WAITING', 'HELD', 'CANCELLED', 'PULLED', 'MOVED', 'OUT'];

const ORDER_SELECT = {
  id: true,
  orderNumber: true,
  customerName: true,
  status: true,
  metadata: true,
  orderInvoice: { select: { printCount: true } },
};

/** Where one order of a pile is now. Every order has exactly one state, so a pile always adds up. */
const stateOf = ({ order, handedAt = null, waiting = false, moved = false, oldPaper = false }) => {
  const status = upper(order.status);
  if (moved) return 'MOVED';
  if (handedAt || requests.OUT_STATUSES.has(status)) return 'OUT';
  if (requests.isDeadOrder(order)) return 'CANCELLED';
  if (waiting) return 'WAITING';
  const stage = requests.currentStage(order);
  if (PULLED_STAGES.has(stage)) return 'PULLED';
  if (HELD_STAGES.has(stage)) return 'HELD';
  return oldPaper ? 'REPRINT' : 'READY';
};

/**
 * Orders whose paper shows the contents from before an approved edit: the edit set the print count back to 0
 * and nobody printed since. A count of 0 alone says nothing, a carrier's own label is never counted.
 */
const findOldPapers = async (prisma, orders) => {
  const unprinted = orders.filter((order) => !(order.orderInvoice?.printCount > 0)).map((order) => order.id);
  if (!unprinted.length) return new Set();
  const edits = await prisma.orderPreparationRequest.findMany({
    where: { orderId: { in: unprinted }, type: 'EDIT', status: 'APPROVED' }, select: { orderId: true },
  });
  return new Set(edits.map((row) => row.orderId));
};

const companyDayStart = async (prisma, companyId, daysBack = 0) => {
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
  const at = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000);
  return getStartOfDayInTimezone(at, company?.timezone || 'Africa/Cairo');
};

/**
 * One bulk print is one pile. Orders that are still in an earlier pile (a second copy, or the new paper after
 * an edit) stay there; only new ones, and those that had left their pile, make a new batch.
 */
const recordPrint = async ({ prisma = getSharedPrismaClient(), companyId, orderIds, actor }) => {
  if (!orderIds.length || !(await requests.isEnabled(companyId, prisma))) return null;
  const since = new Date(Date.now() - LIST_DAYS * 24 * 60 * 60 * 1000);

  return prisma.$transaction(async (tx) => {
    // Two people printing at once must not take the same number or the same order.
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${companyId} FOR NO KEY UPDATE`;
    const [owned, rows, left] = await Promise.all([
      tx.order.findMany({ where: { companyId, id: { in: orderIds } }, select: { id: true } }),
      tx.orderPreparationBatchOrder.findMany({
        where: { companyId, orderId: { in: orderIds }, batchId: { not: null }, createdAt: { gte: since } },
        select: { orderId: true, createdAt: true },
      }),
      tx.orderStatusHistory.findMany({
        where: { orderId: { in: orderIds }, status: { in: LEFT_THE_PILE }, createdAt: { gte: since } },
        select: { orderId: true, oldStatus: true, status: true, createdAt: true },
      }),
    ]);

    const inPile = new Map();
    for (const row of rows) {
      if (!inPile.has(row.orderId) || inPile.get(row.orderId) < row.createdAt) inPile.set(row.orderId, row.createdAt);
    }
    for (const move of left) {
      // A row that repeats the status is a note, not a move.
      if (upper(move.oldStatus) !== upper(move.status) && inPile.get(move.orderId) < move.createdAt) {
        inPile.delete(move.orderId);
      }
    }
    const fresh = owned.map((order) => order.id).filter((id) => !inPile.has(id));
    if (!fresh.length) return null;

    const last = await tx.orderPreparationBatch.findFirst({
      where: { companyId }, orderBy: { number: 'desc' }, select: { number: true },
    });
    const batch = await tx.orderPreparationBatch.create({
      data: { companyId, number: (last?.number || 0) + 1, createdBy: actor.id, createdByName: actor.name },
    });
    await tx.orderPreparationBatchOrder.createMany({
      data: fresh.map((orderId) => ({ companyId, batchId: batch.id, orderId })),
    });
    return { id: batch.id, number: batch.number, total: fresh.length };
  }, { maxWait: 10000, timeout: 20000 });
};

const withStates = async (prisma, companyId, rows) => {
  const orderIds = [...new Set(rows.map((row) => row.orderId))];
  if (!orderIds.length) return [];
  const [oldPapers, waiting, memberships] = await Promise.all([
    findOldPapers(prisma, rows.map((row) => row.order)),
    prisma.orderPreparationRequest.findMany({
      where: { companyId, status: 'PENDING', orderId: { in: orderIds } }, select: { orderId: true },
    }),
    prisma.orderPreparationBatchOrder.findMany({
      where: { companyId, orderId: { in: orderIds }, batchId: { not: null } },
      select: { orderId: true, createdAt: true },
    }),
  ]);
  const waits = new Set(waiting.map((row) => row.orderId));
  const newest = new Map();
  for (const row of memberships) {
    if (!newest.has(row.orderId) || newest.get(row.orderId) < row.createdAt) newest.set(row.orderId, row.createdAt);
  }
  return rows.map((row) => ({
    ...row,
    state: stateOf({
      order: row.order,
      handedAt: row.handedAt,
      waiting: waits.has(row.orderId),
      moved: newest.get(row.orderId) > row.createdAt,
      oldPaper: oldPapers.has(row.orderId),
    }),
  }));
};

const list = async ({ prisma = getSharedPrismaClient(), companyId }) => {
  if (!(await requests.isEnabled(companyId, prisma))) return { enabled: false, batches: [] };
  const [from, today] = await Promise.all([
    companyDayStart(prisma, companyId, LIST_DAYS - 1),
    companyDayStart(prisma, companyId),
  ]);
  const batches = await prisma.orderPreparationBatch.findMany({
    where: { companyId, createdAt: { gte: from } },
    orderBy: { number: 'desc' },
    take: MAX_BATCHES,
    include: { orders: { select: { batchId: true, orderId: true, createdAt: true, handedAt: true, order: { select: ORDER_SELECT } } } },
  });
  const rows = await withStates(prisma, companyId, batches.flatMap((batch) => batch.orders));
  const counts = new Map(batches.map((batch) => [batch.id, Object.fromEntries(STATES.map((state) => [state, 0]))]));
  for (const row of rows) counts.get(row.batchId)[row.state] += 1;

  return {
    enabled: true,
    batches: batches.map((batch) => ({
      id: batch.id,
      number: batch.number,
      createdAt: batch.createdAt,
      createdByName: batch.createdByName,
      today: batch.createdAt >= today,
      total: batch.orders.length,
      counts: counts.get(batch.id),
    })),
  };
};

const detail = async ({ prisma = getSharedPrismaClient(), companyId, id }) => {
  const rows = await withStates(prisma, companyId, await prisma.orderPreparationBatchOrder.findMany({
    where: { companyId, batchId: id },
    orderBy: { createdAt: 'asc' },
    include: { order: { select: ORDER_SELECT } },
  }));
  const cancelled = rows.filter((row) => row.state === 'CANCELLED').map((row) => row.orderId);
  const items = cancelled.length
    ? await prisma.orderItem.findMany({ where: { orderId: { in: cancelled } } })
    : [];
  return {
    orders: rows.map((row) => ({
      orderId: row.orderId,
      orderNumber: row.order.orderNumber,
      customerName: row.order.customerName,
      state: row.state,
      handedAt: row.handedAt,
      pieces: row.state === 'CANCELLED' ? piecesToReturn(items.filter((item) => item.orderId === row.orderId)) : [],
    })),
  };
};

module.exports = { STATES, ORDER_SELECT, stateOf, findOldPapers, recordPrint, list, detail, companyDayStart };
