'use strict';

/**
 * What an order keeps out of stock. The order that takes stock writes down what it took; from then on one
 * function makes the stock follow the order: nothing for a dead order, its present lines for any other.
 * An order without lines never took stock (inbox and manual orders) and is left alone.
 */
const { getSharedPrismaClient } = require('./sharedDatabase');
const { logOrderEvent, ORDER_EVENT_ACTIONS } = require('./orderEventLogger');
const { DEAD_STATUSES, OUT_STATUSES, upper } = require('./preparationRequests/policy');

const PRODUCT = 'PRODUCT';
const VARIANT = 'VARIANT';
// The parcel is on its way back: the pieces are counted in by whoever opens it, not by the status.
const COMING_BACK = new Set(['RETURNED', 'PARTIALLY_RETURNED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'EXCHANGED', 'LOST']);

const keyOf = (kind, targetId) => `${kind}:${targetId}`;

/** Pieces per product and per variant, only where stock is tracked. */
const countPieces = async (tx, items) => {
  const wanted = new Map();
  const add = (kind, targetId, quantity) => {
    const key = keyOf(kind, targetId);
    wanted.set(key, { kind, targetId, quantity: (wanted.get(key)?.quantity || 0) + quantity });
  };
  const idsOf = (field) => [...new Set(items.map((item) => item[field]).filter(Boolean))];
  const [products, variants] = await Promise.all([
    tx.product.findMany({ where: { id: { in: idsOf('productId') } }, select: { id: true, trackInventory: true } }),
    tx.productVariant.findMany({ where: { id: { in: idsOf('variantId') } }, select: { id: true, trackInventory: true } }),
  ]);
  const tracked = new Set([...products, ...variants].filter((row) => row.trackInventory !== false).map((row) => row.id));
  for (const item of items) {
    const quantity = Math.max(1, parseInt(item.quantity, 10) || 1);
    if (tracked.has(item.productId)) add(PRODUCT, item.productId, quantity);
    if (tracked.has(item.variantId)) add(VARIANT, item.variantId, quantity);
  }
  // One order of rows for everybody: two orders with the same products must not wait for each other.
  return new Map([...wanted].sort(([a], [b]) => (a < b ? -1 : 1)));
};

const moveStock = (tx, { kind, targetId }, take) => {
  const change = { where: { id: targetId }, data: { stock: take > 0 ? { decrement: take } : { increment: -take } } };
  return kind === PRODUCT ? tx.product.updateMany(change) : tx.productVariant.updateMany(change);
};

/** For a new order, inside the transaction that creates it. A duplicate takes nothing but is followed from here on. */
const holdForNewOrder = async (tx, { companyId, orderId, items, dead = false }) => {
  const wanted = [...(await countPieces(tx, items)).values()];
  if (!wanted.length) return;
  if (!dead) for (const line of wanted) await moveStock(tx, line, line.quantity);
  await tx.orderStockLine.createMany({
    data: wanted.map(({ kind, targetId, quantity }) => ({ companyId, orderId, kind, targetId, quantity: dead ? 0 : quantity })),
  });
};

/**
 * Makes the stock follow the order as it is now. `from` is the status it had before a status change.
 * Returns the moves ({ kind, targetId, back }), or null for an order whose stock is not followed.
 */
const followOrder = async (tx, { orderId, from = null }) => {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR NO KEY UPDATE`;
  const lines = await tx.orderStockLine.findMany({ where: { orderId } });
  if (!lines.length) return null;
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { companyId: true, status: true } });
  const status = upper(order?.status);
  if (!order || COMING_BACK.has(status)) return [];
  const dead = DEAD_STATUSES.has(status);
  // Cancelled while the parcel is outside: the pieces are not on the shelf.
  if (dead && OUT_STATUSES.has(upper(from))) return [];

  const wanted = dead
    ? new Map()
    : await countPieces(tx, await tx.orderItem.findMany({
      where: { orderId }, select: { productId: true, variantId: true, quantity: true },
    }));
  const held = new Map(lines.map((line) => [keyOf(line.kind, line.targetId), line]));
  const moves = [];
  for (const key of [...new Set([...held.keys(), ...wanted.keys()])].sort()) {
    const line = held.get(key) || wanted.get(key);
    const { kind, targetId } = line;
    const quantity = wanted.get(key)?.quantity || 0;
    const take = quantity - (held.get(key)?.quantity || 0);
    if (!take) continue;
    await moveStock(tx, line, take);
    await tx.orderStockLine.upsert({
      where: { orderId_kind_targetId: { orderId, kind, targetId } },
      create: { companyId: order.companyId, orderId, kind, targetId, quantity },
      update: { quantity },
    });
    moves.push({ kind, targetId, back: -take });
  }
  return moves;
};

const isDead = (status) => DEAD_STATUSES.has(upper(status));

/** After a status change. Only a step into or out of a dead status moves stock. Never throws. */
const followStatus = async ({ prisma = getSharedPrismaClient(), companyId, orderId, from, to, userId = null, userName = null }) => {
  if (isDead(from) === isDead(to) || typeof prisma?.orderStockLine?.findMany !== 'function') return null;
  try {
    const moves = await prisma.$transaction(
      (tx) => followOrder(tx, { orderId, from }), { maxWait: 10000, timeout: 20000 },
    );
    const pieces = (moves || []).filter((move) => move.kind === PRODUCT).reduce((sum, move) => sum + move.back, 0);
    if (pieces) {
      await logOrderEvent({
        prisma,
        companyId,
        orderId,
        action: ORDER_EVENT_ACTIONS.STOCK_CHANGED,
        userId,
        userName,
        description: pieces > 0 ? `رجع للمخزون: ${pieces} قطعة` : `اتخصم من المخزون: ${-pieces} قطعة`,
      });
    }
    return moves;
  } catch (error) {
    console.error(`❌ [ORDER-STOCK] order ${orderId} (${from} -> ${to}):`, error.message);
    return null;
  }
};

/** Before an order is deleted for good: a living order that never left gives its pieces back. */
const releaseBeforeDelete = async (tx, { orderId }) => {
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
  const status = upper(order?.status);
  if (!order || isDead(status) || OUT_STATUSES.has(status)) return;
  for (const line of await tx.orderStockLine.findMany({ where: { orderId, quantity: { gt: 0 } } })) {
    await moveStock(tx, line, -line.quantity);
  }
};

module.exports = { holdForNewOrder, followOrder, followStatus, releaseBeforeDelete };
