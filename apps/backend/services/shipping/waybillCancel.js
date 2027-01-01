/**
 * Cancelling a waybill at the carrier, and remembering that the carrier confirmed it.
 *
 * Turbo deletes a waybill but keeps answering searches for it as "waiting", so nothing that is asked
 * later can tell a deleted waybill from an open one. The confirmation is therefore kept on the
 * shipment (`metadata.providerCancelledAt`), and the code leaves the order and the shipment row for
 * `metadata.deletedCodes`: whatever books a waybill looks for an existing code first, and an order
 * that is confirmed again must get a new waybill, never the deleted one.
 */
const { recordShipmentEvent } = require('./shipmentEventService');

const CONFIRMED_KEY = 'providerCancelledAt';
// The carrier has the waybill but not the parcel. CANCELLED is ours: an order cancel writes it locally.
const NOT_PICKED_UP = new Set(['PENDING', 'CREATED', 'INCOMPLETE', 'FAILED', 'TURBO_SAVED', 'TURBO_SENT', 'CANCELLED']);
const WAITING_AT_CARRIER = new Set(['turbo_saved', 'turbo_sent', 'created', 'incomplete']);
const FINISHED = /RETURN|DELIVERED|REMITTED|ARCHIVED|LOST/;
const STATE_BY_CODE = { PROVIDER_CANCEL_UNSUPPORTED: 'by_hand', WAYBILL_MOVED: 'too_late' };
// The state a person has to act on first wins when an order has more than one waybill.
const STATE_RANK = ['none', 'confirmed', 'by_hand', 'failed', 'too_late'];

const toUpper = (value) => String(value || '').trim().toUpperCase();
const parseMetadata = (value) => {
  if (value && typeof value === 'object') return value;
  try {
    return JSON.parse(value || '{}') || {};
  } catch {
    return {};
  }
};
const codesOf = (shipment) => [shipment?.trackingNumber, shipment?.externalShipmentId]
  .map((code) => String(code || '').trim())
  .filter(Boolean);

const isWaybillDeleted = (shipment) => Boolean(parseMetadata(shipment?.metadata)[CONFIRMED_KEY]);
const deletedCodesOf = (shipment) => (isWaybillDeleted(shipment) ? parseMetadata(shipment.metadata).deletedCodes || [] : []);

/** Writes down a cancel the carrier confirmed and takes the dead code off the order. */
async function recordWaybillDeleted(prisma, { companyId, shipment, reason = null, actor = null }) {
  const now = new Date().toISOString();
  const codes = codesOf(shipment);
  if (shipment.id) {
    await prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        status: 'CANCELLED',
        trackingNumber: null,
        externalShipmentId: null,
        metadata: JSON.stringify({
          ...parseMetadata(shipment.metadata),
          cancelledAt: now,
          cancelReason: reason,
          cancelledBy: actor?.name || 'SYSTEM',
          cancellationMode: 'PROVIDER_API',
          [CONFIRMED_KEY]: now,
          deletedCodes: [...new Set(codes)],
        }),
      },
    });
    await recordShipmentEvent(prisma, {
      companyId,
      shipmentId: shipment.id,
      fromStatus: shipment.status || null,
      toStatus: 'CANCELLED',
      reasonCode: 'CANCELLED_AT_CARRIER',
      notes: reason || 'اتلغت عند شركة الشحن',
      actorType: actor?.id ? 'ADMIN' : 'SYSTEM',
      actorId: actor?.id || null,
      actorName: actor?.name || null,
    });
  }

  if (!shipment.orderId || codes.length === 0) return;
  const turboLink = {
    turboShipmentId: null,
    turboTrackingNumber: null,
    turboShipmentStatus: null,
    turboLabelUrl: null,
    turboMetadata: null,
  };
  const holdsCode = { OR: [{ turboTrackingNumber: { in: codes } }, { turboShipmentId: { in: codes } }] };
  await prisma.order.updateMany({
    where: { id: shipment.orderId, companyId, ...holdsCode },
    data: { ...turboLink, turboBranchId: null },
  });
  await prisma.order.updateMany({
    where: { id: shipment.orderId, companyId, trackingNumber: { in: codes } },
    data: { trackingNumber: null },
  });
  await prisma.guestOrder.updateMany({ where: { companyId, ...holdsCode }, data: turboLink });
}

const ORDER_SELECT = {
  id: true,
  orderNumber: true,
  turboShipmentId: true,
  turboTrackingNumber: true,
  turboShipmentStatus: true,
  turboMetadata: true,
  shipments: { orderBy: { createdAt: 'desc' }, include: { shippingCompany: true } },
};

const openWaybills = (order) => {
  const withCode = order.shipments.filter((shipment) => codesOf(shipment).length > 0);
  const open = withCode.filter((shipment, index) => (
    !FINISHED.test(toUpper(shipment.status)) &&
    // An older cancelled row belongs to a carrier the order already left.
    (index === 0 || toUpper(shipment.status) !== 'CANCELLED')
  ));
  const known = new Set(withCode.flatMap(codesOf));
  const orderCodes = [order.turboTrackingNumber, order.turboShipmentId].filter(Boolean).map(String);
  if (orderCodes.length > 0 && !orderCodes.some((code) => known.has(code)) && !FINISHED.test(toUpper(order.turboShipmentStatus))) {
    open.push({
      id: null,
      carrierType: 'TURBO',
      trackingNumber: order.turboTrackingNumber,
      externalShipmentId: order.turboShipmentId,
      status: order.turboShipmentStatus,
      metadata: null,
    });
  }
  return open;
};

/**
 * Cancels what the order still has open at a carrier. Safe to call twice.
 * `ok` only when the carrier confirmed or there was nothing to cancel.
 * @returns {Promise<{ok: boolean, state: 'none'|'confirmed'|'by_hand'|'too_late'|'failed', error: string|null}>}
 */
async function cancelOrderWaybill(prisma, { companyId, orderId, reason = null, actor = null }) {
  // Required here: the dispatch service uses this file too.
  const { cancelAtProvider } = require('./multiCarrierDispatchService');
  const order = await prisma.order.findFirst({ where: { id: orderId, companyId }, select: ORDER_SELECT });
  if (!order) return { ok: false, state: 'failed', error: 'الطلب غير موجود' };

  let result = { state: 'none', error: null };
  for (const shipment of openWaybills(order)) {
    let outcome;
    if (!NOT_PICKED_UP.has(toUpper(shipment.status || 'TURBO_SENT'))) {
      outcome = { state: 'too_late', error: 'الشحنة خرجت مع شركة الشحن' };
    } else {
      const answer = await cancelAtProvider(prisma, { companyId, shipment: { ...shipment, order }, reason });
      if (answer.ok) {
        await recordWaybillDeleted(prisma, { companyId, shipment: { ...shipment, orderId: order.id }, reason, actor });
        outcome = { state: 'confirmed', error: null };
      } else {
        outcome = { state: STATE_BY_CODE[answer.code] || 'failed', error: answer.error };
      }
    }
    if (STATE_RANK.indexOf(outcome.state) > STATE_RANK.indexOf(result.state)) result = outcome;
  }
  return { ok: ['none', 'confirmed'].includes(result.state), ...result };
}

/**
 * True for a carrier status that must not touch the order: a deleted waybill still reported as
 * waiting, or anything about it once the order has another one. A deleted waybill that moved while
 * the order has no other is real news: the parcel went out anyway.
 */
async function isDeletedWaybillEvent(prisma, order, codes, status) {
  if (!order?.id || codes.length === 0 || typeof prisma.shipment?.findMany !== 'function') return false;
  const rows = await prisma.shipment.findMany({
    where: { orderId: order.id, status: 'CANCELLED' },
    select: { metadata: true },
  });
  const deleted = new Set((Array.isArray(rows) ? rows : []).flatMap(deletedCodesOf));
  if (!codes.some((code) => deleted.has(code))) return false;
  const current = [order.turboTrackingNumber, order.turboShipmentId].filter(Boolean).map(String);
  return WAITING_AT_CARRIER.has(String(status || '').toLowerCase()) || current.some((code) => !codes.includes(code));
}

module.exports = { cancelOrderWaybill, isDeletedWaybillEvent, isWaybillDeleted, recordWaybillDeleted };
