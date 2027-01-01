'use strict';

const { getSharedPrismaClient } = require('../sharedDatabase');
const requests = require('./index');
const notify = require('./notify');

const { piecesToReturn } = require('./changes');

const { upper, parseObject, fail } = requests;

const loadRequest = async (prisma, companyId, id) => {
  const request = await prisma.orderPreparationRequest.findFirst({ where: { id, companyId } });
  if (!request) throw fail('الطلب غير موجود', 404);
  const order = await prisma.order.findFirst({ where: { id: request.orderId, companyId } });
  if (!order) throw fail('الأوردر غير موجود', 404);
  return { request, order };
};

/** PENDING to a decision, once, and only for the version the packer was looking at. */
const settle = (prisma, request, version, data) => requests.withOrderLock(prisma, request.orderId, async (tx) => {
  const current = await tx.orderPreparationRequest.findUnique({ where: { id: request.id } });
  if (current?.status !== 'PENDING') throw fail('حد تاني رد على الطلب ده', 409, 'REQUEST_ALREADY_ANSWERED');
  if (version && new Date(version).getTime() !== current.updatedAt.getTime()) {
    throw fail('الطلب اتغير دلوقتي، راجعه تاني قبل ما توافق', 409, 'REQUEST_CHANGED');
  }
  return tx.orderPreparationRequest.update({ where: { id: request.id }, data: { ...data, decidedAt: new Date() } });
});

const reopen = (prisma, id) => prisma.orderPreparationRequest.update({
  where: { id },
  data: { status: 'PENDING', decidedAt: null, decidedBy: null, decidedByName: null },
});

const applyCancel = async ({ prisma, companyId, request, order, actor }) => {
  const orderService = require('../orderService');
  await orderService.updateOrderStatus(
    order.id,
    companyId,
    upper(parseObject(request.payload).target) || 'CANCELLED',
    request.reason || 'تم إلغاء الطلب',
    actor.id,
    actor.name,
    null,
    true,
    { preparationDecision: true, skipTransitionValidation: true, skipCallAttemptGuard: true },
  );
  return cancelWaybill({ prisma, companyId, order, request, actor });
};

/** The order is cancelled whatever the carrier says: the packer is told what is left to do by hand. */
const cancelWaybill = async ({ prisma, companyId, order, request, actor }) => {
  const { cancelOrderWaybill } = require('../shipping/waybillCancel');
  const { state, error } = await cancelOrderWaybill(prisma, {
    companyId, orderId: order.id, reason: request.reason || 'تم إلغاء الطلب', actor,
  }).catch((failure) => ({ state: 'failed', error: failure.message }));
  return { action: 'cancel', state, error };
};

const applyEdit = async ({ prisma, companyId, request, order, actor }) => {
  const payload = parseObject(request.payload);
  if (payload.details) {
    const { diffDetails = [] } = await require('../orderDetailsUpdateService').updateOrderDetails({
      orderIdentifier: order.id, companyId, input: payload.details, actor, fromRequest: true,
    });
    if (diffDetails.length) {
      await requests.logHistory(prisma, order, `تعديل بيانات الطلب:\n• ${diffDetails.join('\n• ')}`, actor);
    }
  }
  const { updateRegularOrderItems, syncWaybill } = require('../orderItemsUpdateService');
  if (payload.items) {
    const fresh = await prisma.order.findUnique({ where: { id: order.id } });
    await updateRegularOrderItems({
      prisma, companyId, order: fresh, input: payload.items, actor, updateWaybill: false,
    });
  }

  const fresh = await prisma.order.findUnique({ where: { id: order.id } });
  const stage = requests.currentStage(fresh);
  if (requests.REPACK_STAGES.has(stage)) {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: 'PROCESSING',
        customStatusCode: null,
        metadata: JSON.stringify({
          ...parseObject(fresh.metadata),
          preparationStatus: 'PREPARING',
          preparationStatusUpdatedAt: new Date().toISOString(),
        }),
        statusHistory: {
          create: {
            status: 'PREPARING',
            oldStatus: stage,
            reason: 'رجع للتجهيز بعد تنفيذ التعديل',
            changedBy: actor.id,
            userName: actor.name,
          },
        },
      },
    });
  }
  // The paper in the warehouse is the old one. Past prints stay in the order log.
  await prisma.orderInvoice.updateMany({ where: { orderId: order.id }, data: { printCount: 0, printedAt: null } });

  const waybill = await syncWaybill(prisma, companyId, order.id);
  if (waybill?.updated) return { action: 'update', state: 'confirmed', error: null };
  if (waybill?.attempted) return { action: 'update', state: 'failed', error: waybill.error };
  const other = await prisma.shipment.findFirst({
    where: {
      orderId: order.id,
      status: { notIn: ['CANCELLED', 'FAILED'] },
      OR: [{ trackingNumber: { not: null } }, { externalShipmentId: { not: null } }],
    },
    select: { id: true },
  });
  return { action: 'update', state: other ? 'by_hand' : 'none', error: null };
};

const approve = async ({ prisma = getSharedPrismaClient(), companyId, id, version, actor }) => {
  const { request, order } = await loadRequest(prisma, companyId, id);
  if (requests.OUT_STATUSES.has(upper(order.status))) {
    await requests.closeShippedMeanwhile({ prisma, order, request, actor });
    throw fail('الطرد خرج مع شركة الشحن قبل الرد', 409, 'ORDER_ALREADY_OUT');
  }
  const settled = await settle(prisma, request, version, {
    status: 'APPROVED', decidedBy: actor.id, decidedByName: actor.name,
  });

  let carrier;
  try {
    const apply = request.type === 'CANCEL' ? applyCancel : applyEdit;
    carrier = await apply({ prisma, companyId, request: settled, order, actor });
  } catch (error) {
    await reopen(prisma, id);
    throw error;
  }

  const done = await prisma.orderPreparationRequest.update({ where: { id }, data: { carrier } });
  await requests.logHistory(
    prisma,
    await prisma.order.findUnique({ where: { id: order.id } }),
    request.type === 'CANCEL' ? 'المخزن وافق على الإلغاء ورجّع القطع' : 'المخزن وافق على التعديل ونفّذه',
    actor,
  );
  notify.decided({ request: done, order });
  return done;
};

/**
 * The warehouse itself cancels: nobody has to approve. It is kept as an answered request, so the log, the
 * month's numbers and what is left to do at the carrier read the same as for any other cancel.
 */
const cancelHere = async ({ prisma = getSharedPrismaClient(), companyId, orderRef, reason, actor }) => {
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!why) throw fail('اكتب سبب الإلغاء', 400);
  const ref = String(orderRef || '').trim();
  const order = ref && await prisma.order.findFirst({ where: { companyId, OR: [{ id: ref }, { orderNumber: ref }] } });
  if (!order) throw fail('الأوردر غير موجود', 404);

  const items = await prisma.orderItem.findMany({ where: { orderId: order.id } });
  const request = await requests.withOrderLock(prisma, order.id, async (tx) => {
    const now = await tx.order.findUnique({ where: { id: order.id }, select: { status: true } });
    if (requests.isDeadOrder(now)) throw fail('الأوردر ملغي بالفعل', 409, 'ORDER_CANCELLED');
    if (requests.OUT_STATUSES.has(upper(now.status))) throw fail('الطرد خرج مع شركة الشحن', 409, 'ORDER_ALREADY_OUT');
    await tx.orderPreparationRequest.updateMany({
      where: { orderId: order.id, status: 'PENDING' }, data: { status: 'REPLACED' },
    });
    return tx.orderPreparationRequest.create({
      data: {
        companyId,
        orderId: order.id,
        type: 'CANCEL',
        status: 'APPROVED',
        source: 'STAFF',
        stage: requests.currentStage(order),
        reason: why,
        changes: piecesToReturn(items),
        payload: { target: 'CANCELLED' },
        requestedBy: actor.id,
        requestedByName: actor.name,
        decidedBy: actor.id,
        decidedByName: actor.name,
        decidedAt: new Date(),
      },
    });
  });

  let carrier;
  try {
    carrier = await applyCancel({ prisma, companyId, request, order, actor });
  } catch (error) {
    await prisma.orderPreparationRequest.update({ where: { id: request.id }, data: { status: 'WITHDRAWN' } });
    throw error;
  }
  const done = await prisma.orderPreparationRequest.update({ where: { id: request.id }, data: { carrier } });
  notify.decided({ request: done, order });
  return { id: done.id, carrier };
};

const reject = async ({ prisma = getSharedPrismaClient(), companyId, id, version, code, note, actor }) => {
  const { request, order } = await loadRequest(prisma, companyId, id);
  const label = requests.REJECT_REASONS[request.type]?.[code];
  if (!label) throw fail('اختر سبب الرفض', 400);
  const done = await settle(prisma, request, version, {
    status: 'REJECTED',
    decidedBy: actor.id,
    decidedByName: actor.name,
    rejectCode: code,
    rejectNote: String(note || '').trim().slice(0, 300) || null,
  });
  await requests.logHistory(
    prisma,
    order,
    `المخزن رفض ${request.type === 'CANCEL' ? 'الإلغاء' : 'التعديل'}: ${label}${done.rejectNote ? ` (${done.rejectNote})` : ''}`,
    actor,
  );
  notify.decided({ request: done, order });
  return done;
};

const withdraw = async ({ prisma = getSharedPrismaClient(), companyId, id, actor }) => {
  const { request, order } = await loadRequest(prisma, companyId, id);
  const done = await settle(prisma, request, null, {
    status: 'WITHDRAWN', decidedBy: actor.id, decidedByName: actor.name,
  });
  await requests.logHistory(prisma, order, `اتسحب طلب ${requests.TYPE_LABEL[request.type]}`, actor);
  notify.decided({ request: done, order });
  return done;
};

/** The packer cancelled or changed the waybill on the carrier's own site. */
const waybillDone = async ({ prisma = getSharedPrismaClient(), companyId, id, actor }) => {
  const { request } = await loadRequest(prisma, companyId, id);
  return prisma.orderPreparationRequest.update({
    where: { id },
    data: { carrier: { ...parseObject(request.carrier), state: 'done_by_hand', by: actor.name, at: new Date().toISOString() } },
  });
};

const OVERDUE_MS = 10 * 60 * 1000;

const remindOverdue = async ({ prisma = getSharedPrismaClient(), now = Date.now() } = {}) => {
  const rows = await prisma.orderPreparationRequest.findMany({
    where: { status: 'PENDING', remindedAt: null, createdAt: { lt: new Date(now - OVERDUE_MS) } },
    orderBy: { createdAt: 'asc' },
    take: 50,
    include: { order: { select: { orderNumber: true } } },
  });
  let reminded = 0;
  for (const row of rows) {
    if (!(await requests.isEnabled(row.companyId, prisma))) continue;
    // Two server processes run this: only the one that writes the mark sends.
    const { count } = await prisma.orderPreparationRequest.updateMany({
      where: { id: row.id, status: 'PENDING', remindedAt: null }, data: { remindedAt: new Date(now), updatedAt: row.updatedAt },
    });
    if (!count) continue;
    await notify.overdue({ request: row, order: row.order });
    reminded += 1;
  }
  return { reminded };
};

const DECIDED_DAYS = 7;

/** Everything waiting, then what was answered in the last week. */
const list = async ({ prisma = getSharedPrismaClient(), companyId, orderRef = null }) => {
  if (!(await requests.isEnabled(companyId, prisma))) return { enabled: false, reasons: {}, requests: [] };
  const order = orderRef ? { order: { OR: [{ id: orderRef }, { orderNumber: orderRef }] } } : {};
  const include = {
    order: {
      select: {
        id: true, orderNumber: true, customerName: true, status: true, metadata: true,
        orderInvoice: { select: { printCount: true } },
      },
    },
  };
  const [pending, answered] = await Promise.all([
    prisma.orderPreparationRequest.findMany({
      where: { companyId, status: 'PENDING', ...order }, include, orderBy: { createdAt: 'asc' }, take: 200,
    }),
    prisma.orderPreparationRequest.findMany({
      where: {
        companyId,
        status: { in: ['APPROVED', 'REJECTED'] },
        decidedAt: { gte: new Date(Date.now() - DECIDED_DAYS * 24 * 60 * 60 * 1000) },
        ...order,
      },
      include,
      orderBy: { decidedAt: 'desc' },
      take: orderRef ? 5 : 200,
    }),
  ]);
  // A parcel that was already scanned at the handover cannot be put back on the shelf.
  const scans = pending.length
    ? await prisma.orderPreparationBatchOrder.findMany({
      where: { companyId, orderId: { in: pending.map((row) => row.orderId) }, handedAt: { not: null } },
      select: { orderId: true, handedAt: true },
      orderBy: { handedAt: 'asc' },
    })
    : [];
  const handedAt = new Map(scans.map((row) => [row.orderId, row.handedAt]));
  return {
    enabled: true,
    reasons: requests.REJECT_REASONS,
    requests: [...pending, ...answered].map(({ payload: _payload, order: row, companyId: _company, ...request }) => ({
      ...request,
      rejectReason: requests.rejectReasonLabel(request.type, request.rejectCode),
      order: {
        id: row.id,
        orderNumber: row.orderNumber,
        customerName: row.customerName,
        stage: requests.currentStage(row),
        printCount: row.orderInvoice?.printCount || 0,
        handedAt: request.status === 'PENDING' ? handedAt.get(row.id) || null : null,
      },
    })),
  };
};

module.exports = { list, approve, cancelHere, reject, withdraw, waybillDone, remindOverdue };
