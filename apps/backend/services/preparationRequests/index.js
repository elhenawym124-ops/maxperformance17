'use strict';

const { getSharedPrismaClient } = require('../sharedDatabase');
const { computeCustomerDetailsDiff } = require('../../utils/orderDiffHelper');
const policy = require('./policy');
const { piecesToReturn, pieceChanges, totalChanges } = require('./changes');
const notify = require('./notify');

const { upper, parseObject } = policy;
const TYPE_LABEL = { CANCEL: 'إلغاء', EDIT: 'تعديل' };

const fail = (message, statusCode = 409, code = null) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (code) error.code = code;
  return error;
};

const waitingError = (request) =>
  fail(`الأوردر واقف: عليه طلب ${TYPE_LABEL[request.type]} مستني رد التجهيز`, 409, 'PREPARATION_REQUEST_PENDING');

const findPending = (prisma, orderId) =>
  prisma.orderPreparationRequest.findFirst({
    where: { orderId, status: 'PENDING' },
    orderBy: { createdAt: 'desc' },
  });

const printCountOf = async (prisma, orderId) =>
  (await prisma.orderInvoice.findFirst({ where: { orderId }, select: { printCount: true } }))?.printCount || 0;

/** One writer per order at a time: two people asking, or an answer while the request changes. */
const withOrderLock = (prisma, orderId, work) =>
  prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR NO KEY UPDATE`;
    return work(tx);
  }, { maxWait: 10000, timeout: 20000 });

const logHistory = (prisma, order, reason, actor = {}) =>
  prisma.orderStatusHistory.create({
    data: {
      orderId: order.id,
      status: order.status,
      oldStatus: order.status,
      reason,
      changedBy: actor.id || 'SYSTEM',
      userName: actor.name || 'النظام',
    },
  }).catch((error) => console.error('❌ [PREP-REQUEST] history row failed:', error.message));

/** Throws when an order must not change stage, be printed or be shipped. */
const assertCanMove = async ({ prisma = getSharedPrismaClient(), companyId, order }) => {
  if (policy.isDeadOrder(order)) {
    throw fail('الأوردر ملغي أو مكرر. رجّعه "مؤكد" الأول لو هيتجهز', 409, 'ORDER_CANCELLED');
  }
  if (!(await policy.isEnabled(companyId, prisma))) return;
  const pending = await findPending(prisma, order.id);
  if (pending) throw waitingError(pending);
};

const isWaiting = async ({ prisma = getSharedPrismaClient(), companyId, orderId }) =>
  Boolean((await policy.isEnabled(companyId, prisma)) && (await findPending(prisma, orderId)));

/** The ids among these that wait for an answer, for bulk printing. */
const waitingOrderIds = async ({ prisma = getSharedPrismaClient(), companyId, orderRefs }) => {
  if (!(await policy.isEnabled(companyId, prisma))) return new Map();
  const rows = await prisma.orderPreparationRequest.findMany({
    where: {
      companyId,
      status: 'PENDING',
      order: { OR: [{ id: { in: orderRefs } }, { orderNumber: { in: orderRefs } }] },
    },
    select: { type: true, order: { select: { id: true, orderNumber: true } } },
  });
  return new Map(rows.flatMap((row) => [[row.order.id, row], [row.order.orderNumber, row]]));
};

const sourceOf = (userId) => {
  const id = String(userId || '');
  if (id === 'SYSTEM_WHATSAPP' || id === 'SYSTEM_VOICE_CALL') return 'CUSTOMER';
  return !id || id.startsWith('SYSTEM') ? 'SYSTEM' : 'STAFF';
};

const createCancel = async ({ prisma, companyId, order, stage, target, reason, source, actor }) => {
  const items = await prisma.orderItem.findMany({ where: { orderId: order.id } });
  const request = await withOrderLock(prisma, order.id, async (tx) => {
    const pending = await findPending(tx, order.id);
    if (pending?.type === 'CANCEL') return pending;
    if (pending) {
      await tx.orderPreparationRequest.update({ where: { id: pending.id }, data: { status: 'REPLACED' } });
    }
    return tx.orderPreparationRequest.create({
      data: {
        companyId,
        orderId: order.id,
        type: 'CANCEL',
        source,
        stage,
        reason: reason || null,
        changes: piecesToReturn(items),
        payload: { target },
        requestedBy: source === 'STAFF' ? actor.id : null,
        requestedByName: source === 'CUSTOMER' ? 'العميل' : actor.name || 'النظام',
      },
    });
  });
  await logHistory(prisma, order, `طلب إلغاء وقت التجهيز، مستني رد المخزن${reason ? `: ${reason}` : ''}`, actor);
  notify.created({ request, order });
  return request;
};

const pendingResult = (order, request) => ({
  ...order,
  workflowStatus: 'pending',
  workflowRequestId: request.id,
  preparationRequest: { id: request.id, type: request.type, status: request.status },
});

/**
 * Called by every status change before anything is written. Returns what the caller must return instead of
 * changing the status, or null to go on.
 */
const gateStatusChange = async ({
  prisma = getSharedPrismaClient(), companyId, order, status, reason, userId, userName,
}) => {
  if (!(await policy.isEnabled(companyId, prisma))) return null;
  const target = upper(status);
  const source = sourceOf(userId);
  const actor = { id: userId || null, name: userName || null };
  const pending = await findPending(prisma, order.id);

  // The carrier has the parcel. Hiding that would not bring it back.
  if (source === 'SYSTEM' && policy.OUT_STATUSES.has(target)) {
    if (pending) await closeShippedMeanwhile({ prisma, order, request: pending, actor });
    return null;
  }

  const leaves = policy.DEAD_STATUSES.has(target);
  if (pending) {
    if (leaves && pending.type === 'CANCEL') return pendingResult(order, pending);
    if (leaves) {
      return pendingResult(order, await createCancel({
        prisma, companyId, order, stage: pending.stage, target, reason, source, actor,
      }));
    }
    if (source === 'SYSTEM') return order;
    throw waitingError(pending);
  }
  if (!leaves) return null;

  const stage = policy.startedStage(order, await printCountOf(prisma, order.id));
  if (!stage) return null;
  if (source === 'SYSTEM') {
    // A carrier repeats itself every few minutes: one question per order is enough.
    const asked = await prisma.orderPreparationRequest.findFirst({
      where: { orderId: order.id, type: 'CANCEL' }, select: { id: true },
    });
    if (asked) return order;
  }
  return pendingResult(order, await createCancel({
    prisma, companyId, order, stage, target, reason, source, actor,
  }));
};

const closeShippedMeanwhile = async ({ prisma, order, request, actor }) => {
  const { count } = await prisma.orderPreparationRequest.updateMany({
    where: { id: request.id, status: 'PENDING' },
    data: {
      status: 'REJECTED',
      rejectCode: policy.SHIPPED_MEANWHILE,
      decidedAt: new Date(),
      decidedByName: actor.name || 'شركة الشحن',
    },
  });
  if (count) notify.decided({ request: { ...request, status: 'REJECTED', rejectCode: policy.SHIPPED_MEANWHILE }, order });
};

/** A cancel outside the warehouse. What the carrier did not confirm is written in the order log. Never throws. */
const cancelWaybillOf = async ({ prisma, order, reason, actor }) => {
  try {
    const { cancelOrderWaybill } = require('../shipping/waybillCancel');
    const { ok, error } = await cancelOrderWaybill(prisma, {
      companyId: order.companyId, orderId: order.id, reason: reason || 'تم إلغاء الطلب', actor,
    });
    if (!ok) {
      await logHistory(prisma, { ...order, status: 'CANCELLED' }, `البوليصة لسه مفتوحة عند شركة الشحن: ${error || 'ما اتأكدش الإلغاء'}`);
    }
  } catch (error) {
    console.error(`❌ [WAYBILL-CANCEL] order ${order.orderNumber}:`, error.message);
  }
};

const detailLines = (order, details) => {
  if (!details) return [];
  // A note is not on the parcel: it never stops the warehouse.
  const onPaper = { ...details };
  delete onPaper.notes;
  return computeCustomerDetailsDiff(order, onPaper).map((text) => ({ op: 'paper', text }));
};

const describeEdit = async (prisma, order, payload) => [
  ...(payload.items
    ? pieceChanges(await prisma.orderItem.findMany({ where: { orderId: order.id } }), payload.items.items)
    : []),
  ...totalChanges(order, payload.items),
  ...detailLines(order, payload.details),
];

/**
 * Called before an edit is written. `part` is { items } or { details }.
 * Returns { request } when it now waits for the warehouse, { direct: true } when it may be written at once
 * whatever the stage lock says, or {} when the normal rules apply.
 */
const gateEdit = async ({ prisma = getSharedPrismaClient(), companyId, order, part, actor }) => {
  if (!(await policy.isEnabled(companyId, prisma))) return {};
  const pending = await findPending(prisma, order.id);
  if (pending?.type === 'CANCEL') throw waitingError(pending);

  const stage = policy.startedStage(order, await printCountOf(prisma, order.id));
  if (!pending && !stage) {
    const waitingStages = ['CONFIRMED', 'PENDING_PREPARATION', 'STOCK_SHORTAGE', 'PENDING_STOCK', 'ON_HOLD_STOCK', 'ON_HOLD_PREP'];
    return waitingStages.includes(policy.currentStage(order)) ? { direct: true } : {};
  }

  // Saving the order screen sends everything, changed or not.
  if (!pending && (await describeEdit(prisma, order, part)).length === 0) return { direct: true, unchanged: true };

  let isNew = false;
  const request = await withOrderLock(prisma, order.id, async (tx) => {
    const current = await findPending(tx, order.id);
    if (current?.type === 'CANCEL') throw waitingError(current);
    isNew = !current;
    const payload = { ...parseObject(current?.payload), ...part };
    const changes = await describeEdit(tx, order, payload);
    const data = {
      changes,
      payload,
      requestedBy: actor.id || null,
      requestedByName: actor.name || null,
      remindedAt: null,
    };
    if (!current) {
      return tx.orderPreparationRequest.create({
        data: { companyId, orderId: order.id, type: 'EDIT', stage, ...data },
      });
    }
    return tx.orderPreparationRequest.update({
      where: { id: current.id },
      data: changes.length ? data : { ...data, status: 'WITHDRAWN', decidedAt: new Date() },
    });
  });
  if (request.status === 'PENDING') notify.created({ request, order, isNew });
  else notify.decided({ request, order });
  return { request };
};

module.exports = {
  ...policy,
  TYPE_LABEL,
  fail,
  findPending,
  withOrderLock,
  logHistory,
  assertCanMove,
  isWaiting,
  waitingOrderIds,
  gateStatusChange,
  gateEdit,
  closeShippedMeanwhile,
  cancelWaybillOf,
};
