'use strict';

const { getSharedPrismaClient } = require('../sharedDatabase');
const { logOrderEvent, ORDER_EVENT_ACTIONS } = require('../orderEventLogger');
const requests = require('./index');
const { ORDER_SELECT, stateOf, findOldPapers, companyDayStart } = require('./batches');

// A scanner types keys, so with an Arabic keyboard "ORD-1" arrives as "خقي-١".
const ARABIC_KEYS = {
  ض: 'q', ص: 'w', ث: 'e', ق: 'r', ف: 't', غ: 'y', ع: 'u', ه: 'i', خ: 'o', ح: 'p',
  ش: 'a', س: 's', ي: 'd', ب: 'f', ل: 'g', ا: 'h', ت: 'j', ن: 'k', م: 'l',
  ئ: 'z', ء: 'x', ؤ: 'c', ر: 'v', ى: 'n', ة: 'm',
};

const cleanCode = (value) => String(value || '')
  .replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '')
  .trim()
  .replace(/^#+/, '')
  .replace(/لا/g, 'b')
  .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
  .replace(/[\u0621-\u064a]/g, (letter) => ARABIC_KEYS[letter] || letter)
  .toUpperCase()
  .slice(0, 80);

const DELETED_CODE_DAYS = 60;
const SAME_PARCEL_MS = 3 * 24 * 60 * 60 * 1000;

const findByCode = async (prisma, companyId, code, typed) => {
  const byNumber = await prisma.order.findFirst({
    where: { companyId, orderNumber: { in: [...new Set([code, typed])] } }, select: ORDER_SELECT,
  });
  if (byNumber) return { order: byNumber };
  const byWaybill = await prisma.order.findFirst({
    where: { companyId, OR: [{ turboTrackingNumber: code }, { turboShipmentId: code }, { trackingNumber: code }] },
    orderBy: { createdAt: 'desc' },
    select: ORDER_SELECT,
  });
  if (byWaybill) return { order: byWaybill };
  const shipment = await prisma.shipment.findFirst({
    where: { companyId, orderId: { not: null }, OR: [{ trackingNumber: code }, { externalShipmentId: code }] },
    orderBy: { createdAt: 'desc' },
    select: { order: { select: ORDER_SELECT } },
  });
  if (shipment?.order) return { order: shipment.order };
  // The paper still carries a waybill that was cancelled at the carrier.
  const deleted = code.length >= 5 && await prisma.shipment.findFirst({
    where: {
      companyId,
      orderId: { not: null },
      status: 'CANCELLED',
      metadata: { contains: `"${code}"` },
      createdAt: { gte: new Date(Date.now() - DELETED_CODE_DAYS * 24 * 60 * 60 * 1000) },
    },
    orderBy: { createdAt: 'desc' },
    select: { order: { select: ORDER_SELECT } },
  });
  return deleted?.order ? { order: deleted.order, oldWaybill: true } : { order: null };
};

const STOP_REASON = {
  CANCELLED: 'CANCELLED', WAITING: 'WAITING', REPRINT: 'REPRINT', HELD: 'HELD', PULLED: 'NOT_CONFIRMED',
};

/** The last look at a parcel before the carrier takes it. Only a green answer is written down. */
const scan = async ({ prisma = getSharedPrismaClient(), companyId, code: raw, actor }) => {
  if (!(await requests.isEnabled(companyId, prisma))) throw requests.fail('مسح التسليم مش متفعّل', 403);
  const code = cleanCode(raw);
  if (!code) throw requests.fail('امسح الكود الأول', 400);

  const today = await companyDayStart(prisma, companyId);
  const answer = async (verdict, reason, { order = null, row = null } = {}) => ({
    verdict,
    reason,
    order: order && { orderNumber: order.orderNumber, customerName: order.customerName },
    batchNumber: row?.batch?.number ?? null,
    handedAt: row?.handedAt ?? null,
    handedToday: await prisma.orderPreparationBatchOrder.count({ where: { companyId, handedAt: { gte: today } } }),
  });

  const { order, oldWaybill } = await findByCode(prisma, companyId, code, String(raw).trim().replace(/^#+/, ''));
  if (!order) return answer('STOP', 'NOT_FOUND');

  const [oldPapers, row, pending] = await Promise.all([
    findOldPapers(prisma, [order]),
    prisma.orderPreparationBatchOrder.findFirst({
      where: { companyId, orderId: order.id },
      orderBy: { createdAt: 'desc' },
      include: { batch: { select: { number: true } } },
    }),
    requests.findPending(prisma, order.id),
  ]);

  const handed = row?.handedAt && Date.now() - row.handedAt.getTime() < SAME_PARCEL_MS;
  const state = stateOf({ order, waiting: Boolean(pending), oldPaper: oldPapers.has(order.id) });
  // A cancel after the scan still has to stop a parcel that is scanned again.
  if (STOP_REASON[state]) return answer('STOP', STOP_REASON[state], { order, row });
  if (oldWaybill) return answer('STOP', 'OLD_WAYBILL', { order, row });
  if (handed) return answer('ALREADY', 'HANDED', { order, row });
  if (state === 'OUT') return answer('ALREADY', 'OUT', { order, row });

  const now = new Date();
  const mark = { handedAt: now, handedBy: actor.id, handedByName: actor.name };
  if (row && !row.handedAt) {
    const { count } = await prisma.orderPreparationBatchOrder.updateMany({ where: { id: row.id, handedAt: null }, data: mark });
    if (!count) return answer('ALREADY', 'HANDED', { order, row });
  } else {
    await prisma.orderPreparationBatchOrder.create({ data: { companyId, orderId: order.id, ...mark } });
  }
  await logOrderEvent({
    prisma,
    companyId,
    orderId: order.id,
    orderNumber: order.orderNumber,
    action: ORDER_EVENT_ACTIONS.HANDED_OVER,
    userId: actor.id,
    userName: actor.name,
  });
  return answer('OK', null, { order, row: { ...row, handedAt: now } });
};

module.exports = { scan, cleanCode };
