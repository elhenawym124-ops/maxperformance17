/**
 * Hashtag Express Webhook
 *
 * Every delivery event must carry the carrier that delivered. On a delivered
 * status this handler writes, on the order itself:
 *   shippingCompanyId / courierId / providerKey / trackingNumber / deliveredAt
 * plus an OrderStatusHistory row tagged with providerKey = HASHTAG.
 */

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { getSharedPrismaClient, safeQuery } = require('../services/sharedDatabase');
const { mapHashtagStatus, FINAL_SYSTEM_STATUSES } = require('../services/hashtag/hashtagStatusMap');
const { parseSettings } = require('../services/hashtag/hashtagCredentials');
const { calculateCollectableCodAmount, calculateDeliveredOrderCodAmount } = require('../utils/shippingFinancialUtils');
const {
  PAYMENT_STATUSES,
  loadCarrierStatusMappingState,
  resolveCustomCarrierRule,
  canApplyMappedPaymentStatus,
} = require('../services/shipping/carrierStatusMappingService');
const { resolveOrderStatusForStorage } = require('../utils/orderStatusEnum');

const DELIVERED_STATUSES = new Set(['DELIVERED', 'PARTIALLY_DELIVERED']);
const LOCKED_ORDER_STATUSES = new Set([...FINAL_SYSTEM_STATUSES, 'TRASH', 'DUPLICATE_ORDER']);
const STAGE_PROGRESS_RANK = {
  PENDING: 0,
  CREATED: 0,
  CONFIRMED: 0,
  PROCESSING: 0,
  SHIPPED: 1,
  OUT_FOR_DELIVERY: 2,
  DELIVERED: 3,
};
const isStageDowngrade = (currentStatus, nextStatus) => {
  const cur = String(currentStatus || '').toUpperCase();
  const next = String(nextStatus || '').toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(STAGE_PROGRESS_RANK, cur)) return false;
  if (!Object.prototype.hasOwnProperty.call(STAGE_PROGRESS_RANK, next)) return false;
  return STAGE_PROGRESS_RANK[next] < STAGE_PROGRESS_RANK[cur];
};

const firstValue = (payload, keys) => {
  for (const key of keys) {
    const value = payload?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return null;
};

const parseMetadata = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
};

const parseWebhookPayload = (payload = {}) => {
  const trackingNumber = firstValue(payload, [
    'tracking_number', 'trackingNumber', 'awb', 'barcode', 'waybill', 'serial',
  ]);
  const orderCandidates = [
    firstValue(payload, ['order_id', 'orderId', 'order_number', 'orderNumber', 'customer_serial', 'reference']),
    trackingNumber,
  ].filter((value) => value !== null && value !== undefined && String(value).trim() !== '');

  const rawStatus = firstValue(payload, [
    'status', 'shipment_status', 'shipmentStatus', 'order_status', 'orderStatus', 'state', 'status_name', 'status_text',
  ]);

  const courierName = firstValue(payload, [
    'courier_name', 'courierName', 'delegate_name', 'delegateName', 'driver_name', 'driverName', 'captain_name', 'captainName',
  ]);
  const courierPhone = firstValue(payload, [
    'courier_phone', 'courierPhone', 'delegate_phone', 'delegatePhone', 'driver_phone', 'driverPhone', 'captain_phone', 'captainPhone',
  ]);
  const rawDeliveredAt = firstValue(payload, [
    'delivered_at', 'deliveredAt', 'delivery_date', 'deliveryDate', 'delivered_time', 'timestamp', 'updated_at',
  ]);

  return {
    trackingNumber: trackingNumber ? String(trackingNumber) : null,
    orderCandidates: [...new Set(orderCandidates.map((value) => String(value)))],
    rawStatus,
    courierName: courierName ? String(courierName).trim() : null,
    courierPhone: courierPhone ? String(courierPhone).trim() : null,
    rawDeliveredAt,
  };
};

const getWebhookToken = (req) => {
  const header = req.headers['x-webhook-token'] || req.headers.authorization || req.headers.Authorization;
  if (header) return String(header).replace(/^Bearer\s+/i, '').trim();
  return req.query?.token || req.query?.secret || null;
};

const findHashtagCarrier = async (prisma, companyId) =>
  safeQuery(() =>
    prisma.shippingCompany.findFirst({
      where: { companyId, providerKey: 'HASHTAG' },
      select: { id: true, name: true, settings: true, isActive: true },
    })
  , 2);

const findOrder = async (prisma, parsed) => {
  const or = [];
  for (const candidate of parsed.orderCandidates) {
    or.push({ id: candidate }, { orderNumber: candidate }, { trackingNumber: candidate });
  }
  if (parsed.trackingNumber) {
    or.push({ shipments: { some: { trackingNumber: parsed.trackingNumber } } });
    or.push({ shipments: { some: { externalShipmentId: parsed.trackingNumber } } });
  }
  if (or.length === 0) return null;

  return safeQuery(() =>
    prisma.order.findFirst({
      where: { OR: or },
      include: {
        shipments: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    })
  , 3);
};

const resolveCourier = async (prisma, companyId, parsed) => {
  if (!parsed.courierName && !parsed.courierPhone) return null;
  const or = [];
  if (parsed.courierPhone) or.push({ phone: parsed.courierPhone });
  if (parsed.courierName) or.push({ name: parsed.courierName });
  if (or.length === 0) return null;

  const existing = await safeQuery(() =>
    prisma.courier.findFirst({ where: { companyId, OR: or } })
  , 2);
  if (existing) return existing;

  return safeQuery(() =>
    prisma.courier.create({
      data: {
        companyId,
        name: parsed.courierName || 'مندوب هاشتاج إكسبريس',
        phone: parsed.courierPhone || '',
        status: 'ON_DUTY',
        notes: 'أُنشئ تلقائياً من webhook هاشتاج إكسبريس',
      },
    })
  , 2);
};

const hasHashtagDeliveryHistory = async (prisma, orderId) =>
  Boolean(
    await safeQuery(() =>
      prisma.orderStatusHistory.findFirst({
        where: { orderId, status: 'DELIVERED', providerKey: 'HASHTAG' },
        select: { id: true },
      })
    , 2),
  );

const processHashtagWebhook = async (payload = {}, options = {}) => {
  const parsed = parseWebhookPayload(payload);
  const mapping = mapHashtagStatus(parsed.rawStatus);
  const prisma = options.prisma || getSharedPrismaClient();

  const order = await findOrder(prisma, parsed);
  if (!order) {
    console.warn(`[HASHTAG-WEBHOOK] No order matched for ${JSON.stringify(parsed.orderCandidates)}`);
    return { success: false, skipped: 'ORDER_NOT_FOUND' };
  }

  const carrier = await findHashtagCarrier(prisma, order.companyId);
  if (!carrier) {
    console.warn(`[HASHTAG-WEBHOOK] HASHTAG carrier is not configured for company ${order.companyId}`);
    return { success: false, skipped: 'CARRIER_NOT_CONFIGURED' };
  }

  const expected = String(parseSettings(carrier.settings).webhookToken || '').trim();
  const provided = options.webhookToken ? String(options.webhookToken).trim() : '';
  if (expected) {
    const left = Buffer.from(provided);
    const right = Buffer.from(expected);
    const matched = left.length === right.length && crypto.timingSafeEqual(left, right);
    if (!matched) {
      console.warn(`[HASHTAG-WEBHOOK] Invalid or missing webhook token for company ${order.companyId}`);
      return { success: false, skipped: 'INVALID_TOKEN' };
    }
  } else if (
    process.env.NODE_ENV === 'production' &&
    String(process.env.HASHTAG_WEBHOOK_ALLOW_UNTOKENED || '').toLowerCase() !== 'true'
  ) {
    console.warn(`[HASHTAG-WEBHOOK] Rejected unsigned webhook in production for company ${order.companyId}`);
    return { success: false, skipped: 'INVALID_TOKEN' };
  }

  if (!mapping.isKnown) {
    console.warn(`[HASHTAG-WEBHOOK] Unknown provider status "${parsed.rawStatus}" for order ${order.orderNumber} — ignored (no status added).`);
    return {
      success: false,
      skipped: 'UNKNOWN_PROVIDER_STATUS',
      orderId: order.id,
      providerStatus: parsed.rawStatus,
    };
  }

  // Match the HASHTAG shipment only; never write HASHTAG status over another carrier's row.
  // A re-shipped order has several: the event's waybill decides, else the latest.
  const hashtagShipments = (order.shipments || []).filter(
    (s) =>
      String(s.carrierType || '').toUpperCase() === 'HASHTAG' ||
      (carrier.id && s.shippingCompanyId === carrier.id),
  );
  const hasWaybill = (s, waybill) =>
    Boolean(waybill) && (s.trackingNumber === waybill || s.externalShipmentId === waybill);
  const exactShipment = hashtagShipments.find((s) => hasWaybill(s, parsed.trackingNumber));
  const orderMovedOn =
    Boolean(exactShipment) &&
    !hasWaybill(exactShipment, order.trackingNumber) &&
    order.shipments.some((s) => s !== exactShipment && hasWaybill(s, order.trackingNumber));
  const shipment =
    exactShipment ||
    hashtagShipments[0] ||
    // Legacy rows created before carrierType/shippingCompanyId were populated.
    (order.shipments || []).find((s) => !s.carrierType && !s.shippingCompanyId) ||
    null;
  // The account that shipped it; `carrier` is only the company's first Hashtag account.
  const isHashtagShipment = String(shipment?.carrierType || '').toUpperCase() === 'HASHTAG';
  const accountId = (isHashtagShipment && shipment.shippingCompanyId) || carrier.id;

  const carrierStatus = mapping.mapsToSystem;
  const mappingState = await loadCarrierStatusMappingState({
    prisma,
    companyId: order.companyId,
    providerKey: 'HASHTAG',
    shippingCompanyId: accountId || null,
  }).catch(() => null);
  const customRule = resolveCustomCarrierRule(mappingState, carrierStatus);
  const targetStatus = customRule ? customRule.orderStatus ?? null : carrierStatus;
  const hasTargetStatus = Boolean(targetStatus);
  const mappedPaymentStatus = String(customRule?.paymentStatus || '').toUpperCase();
  const targetPaymentStatus = PAYMENT_STATUSES.has(mappedPaymentStatus) ? mappedPaymentStatus : null;
  let systemTargetStatus = targetStatus;
  if (targetStatus) {
    const resolvedTarget = await resolveOrderStatusForStorage(prisma, order.companyId, targetStatus);
    systemTargetStatus = resolvedTarget?.stored || targetStatus;
  }
  const isOrderTargetDelivery = Boolean(systemTargetStatus) && DELIVERED_STATUSES.has(systemTargetStatus);
  const isCarrierDelivery = DELIVERED_STATUSES.has(carrierStatus);
  const targetCustomCode =
    targetStatus && targetStatus !== systemTargetStatus ? String(targetStatus).toUpperCase() : null;
  const courier = await resolveCourier(prisma, order.companyId, parsed);
  const deliveredAt = isCarrierDelivery
    ? (parsed.rawDeliveredAt ? new Date(parsed.rawDeliveredAt) : new Date())
    : null;
  const trackingNumber = parsed.trackingNumber || order.trackingNumber || null;

  const deliveryProof = {
    shippingCompanyId: accountId,
    courierId: courier?.id || order.courierId || null,
    trackingNumber,
    deliveredAt,
  };

  // 1) Shipment mirror (the provider-facing record).
  const shipmentMeta = {
    ...parseMetadata(shipment?.metadata),
    hashtagProviderStatus: parsed.rawStatus ? String(parsed.rawStatus) : null,
    hashtagMapsToSystem: targetStatus,
    hashtagCarrierStatus: carrierStatus,
    hashtagSyncedAt: new Date().toISOString(),
    hashtagCourierName: parsed.courierName || null,
    hashtagCourierPhone: parsed.courierPhone || null,
  };
  const deliveredCodAmount = isCarrierDelivery ? calculateDeliveredOrderCodAmount(order) : null;
  const expectedCodAmount = isCarrierDelivery ? deliveredCodAmount : calculateCollectableCodAmount(order);

  if (shipment) {
    await safeQuery(() =>
      prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          shippingCompanyId: accountId,
          courierId: courier?.id || shipment.courierId || null,
          carrierType: 'HASHTAG',
          status: carrierStatus,
          trackingNumber: trackingNumber || shipment.trackingNumber,
          externalShipmentId: parsed.trackingNumber || shipment.externalShipmentId,
          ...(shipment.codAmount === null ? { codAmount: expectedCodAmount } : {}),
          metadata: JSON.stringify(shipmentMeta),
          ...(isCarrierDelivery
            ? {
                collectedAt: deliveredAt,
                ...(shipment.collectedAmount === null
                  ? { collectedAmount: shipment.codAmount ?? deliveredCodAmount }
                  : {}),
              }
            : {}),
        },
      })
    , 2);
  } else {
    await safeQuery(() =>
      prisma.shipment.create({
        data: {
          companyId: order.companyId,
          orderId: order.id,
          shippingCompanyId: accountId,
          courierId: courier?.id || null,
          carrierType: 'HASHTAG',
          status: carrierStatus,
          trackingNumber: trackingNumber || null,
          externalShipmentId: parsed.trackingNumber || null,
          codAmount: expectedCodAmount,
          destinationGovernorate: order.governorate || null,
          destinationCity: order.city || null,
          destinationAddress: order.customerAddress || order.shippingAddress || null,
          currency: order.currency || 'EGP',
          metadata: JSON.stringify(shipmentMeta),
          ...(isCarrierDelivery ? { collectedAt: deliveredAt, collectedAmount: deliveredCodAmount } : {}),
        },
      })
    , 2);
  }

  // The order now points at another waybill: keep the old shipment's history, leave the order alone.
  if (orderMovedOn) {
    console.warn(`[HASHTAG-WEBHOOK] order=${order.orderNumber} now on ${order.trackingNumber}; ${parsed.trackingNumber} updated on its shipment only.`);
    return { success: true, orderId: order.id, skipped: 'ORDER_ON_NEWER_WAYBILL', mapsToSystem: systemTargetStatus };
  }

  // 2) Order status via the canonical path (history + notifications + side effects).
  const currentStatus = String(order.status || '').toUpperCase();
  const currentCustomCode = order.customStatusCode ? String(order.customStatusCode).toUpperCase() : null;
  const alreadyDeliveredByHashtag =
    isOrderTargetDelivery && currentStatus === 'DELIVERED' && order.providerKey === 'HASHTAG' && order.deliveredAt;
  const blockedTerminalRegression = hasTargetStatus && LOCKED_ORDER_STATUSES.has(currentStatus) && !FINAL_SYSTEM_STATUSES.has(systemTargetStatus);
  const blockedStageDowngrade = hasTargetStatus && isStageDowngrade(currentStatus, systemTargetStatus);
  const blockedDeliveredRegression =
    hasTargetStatus && currentStatus === 'DELIVERED' && !['DELIVERED', 'PARTIALLY_DELIVERED'].includes(systemTargetStatus);
  const blockedRegression = blockedTerminalRegression || blockedStageDowngrade || blockedDeliveredRegression;
  const hasCustomChange = Boolean(targetCustomCode) && currentCustomCode !== targetCustomCode;
  const statusChanged =
    hasTargetStatus &&
    (currentStatus !== systemTargetStatus || hasCustomChange) &&
    !alreadyDeliveredByHashtag &&
    !blockedRegression;

  if (statusChanged) {
    const orderService = require('../services/orderService');
    const providerLabel = carrier.name || 'هاشتاج إكسبريس';
    const reason = isOrderTargetDelivery
      ? `تم التسليم بواسطة: ${providerLabel} — بوليصة ${trackingNumber || 'غير متوفرة'}`
      : `تحديث حالة شحنة هاشتاج إكسبريس إلى ${targetStatus} (${parsed.rawStatus})`;

    try {
      await orderService.updateOrderStatus(
        order.orderNumber,
        order.companyId,
        targetStatus,
        reason,
        'SYSTEM',
        'Hashtag Express',
        null,
        true,
        {
          skipCallAttemptGuard: true,
          skipTransitionValidation: true,
          providerKey: 'HASHTAG',
          deliveryProof,
        },
      );
    } catch (error) {
      console.warn(`[HASHTAG-WEBHOOK] orderService status update failed, applying direct update: ${error.message}`);
      await safeQuery(() =>
        prisma.order.update({
          where: { id: order.id },
          data: {
            status: systemTargetStatus,
            customStatusCode: targetCustomCode,
            ...deliveryProof,
            statusHistory: {
              create: {
                status: systemTargetStatus,
                oldStatus: order.status,
                providerKey: 'HASHTAG',
                reason,
                changedBy: 'SYSTEM',
                userName: 'Hashtag Express',
              },
            },
          },
        })
      , 2);
    }
  } else if (isOrderTargetDelivery && !(await hasHashtagDeliveryHistory(prisma, order.id))) {
    // Order was already DELIVERED for another reason: never add a second delivery
    // status row, but the provider proof must still be traceable.
    await safeQuery(() =>
      prisma.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: systemTargetStatus,
          oldStatus: order.status,
          providerKey: 'HASHTAG',
          reason: `تم التسليم بواسطة: ${carrier.name || 'هاشتاج إكسبريس'} — بوليصة ${trackingNumber || 'غير متوفرة'}`,
          changedBy: 'SYSTEM',
          userName: 'Hashtag Express',
        },
      })
    , 2);
  }

  // 3) Guarantee the proof columns are filled even when the status was a no-op.
  const orderMetadata = {
    ...parseMetadata(order.metadata),
    shippingCarrier: 'HASHTAG',
    providerKey: 'HASHTAG',
    ...(trackingNumber ? { trackingNumber: String(trackingNumber) } : {}),
    hashtagProviderStatus: parsed.rawStatus ? String(parsed.rawStatus) : null,
    hashtagMapsToSystem: targetStatus,
    ...(parsed.courierName ? { hashtagCourierName: parsed.courierName } : {}),
    ...(parsed.courierPhone ? { hashtagCourierPhone: parsed.courierPhone } : {}),
    hashtagSyncedAt: new Date().toISOString(),
  };

  const shouldWritePaymentStatus =
    Boolean(targetPaymentStatus) &&
    !blockedRegression &&
    canApplyMappedPaymentStatus(order.paymentStatus, targetPaymentStatus);

  await safeQuery(() =>
    prisma.order.update({
      where: { id: order.id },
      data: {
        shippingCompanyId: accountId,
        providerKey: 'HASHTAG',
        ...(courier?.id ? { courierId: courier.id } : {}),
        ...(trackingNumber ? { trackingNumber: String(trackingNumber) } : {}),
        ...(deliveredAt ? { deliveredAt } : {}),
        ...(shouldWritePaymentStatus ? { paymentStatus: targetPaymentStatus } : {}),
        metadata: JSON.stringify(orderMetadata),
      },
    })
  , 2);

  if (shouldWritePaymentStatus) {
    try {
      const { logOrderEvent, ORDER_EVENT_ACTIONS } = require('../services/orderEventLogger');
      await logOrderEvent({
        prisma,
        companyId: order.companyId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        action: ORDER_EVENT_ACTIONS.ORDER_UPDATED,
        userName: 'Hashtag Express',
        description: `تحديث حالة الدفع تلقائياً من هاشتاج إكسبريس: ${order.paymentStatus || 'بدون حالة'} ← ${targetPaymentStatus}`,
        before: { paymentStatus: order.paymentStatus || null },
        after: { paymentStatus: targetPaymentStatus },
        metadata: {
          source: 'carrier_status_mapping',
          providerKey: 'HASHTAG',
          carrierStatus,
          orderStatus: systemTargetStatus,
        },
      });
    } catch (auditError) {
      console.warn(`[HASHTAG-WEBHOOK] payment audit warning: ${auditError.message}`);
    }
  }

  console.log(
    `[HASHTAG-WEBHOOK] order=${order.orderNumber} providerStatus=${parsed.rawStatus} -> ${targetStatus} tracking=${trackingNumber || '-'} courier=${courier?.id || '-'} deliveredAt=${deliveredAt ? deliveredAt.toISOString() : '-'}`,
  );

  return {
    success: true,
    orderId: order.id,
    orderNumber: order.orderNumber,
    providerStatus: parsed.rawStatus,
    mapsToSystem: systemTargetStatus,
    trackingNumber,
    courierId: courier?.id || null,
    deliveredAt: deliveredAt ? deliveredAt.toISOString() : null,
  };
};

router.post(['/webhook', '/'], async (req, res) => {
  const token = getWebhookToken(req);
  try {
    const result = await processHashtagWebhook(req.body || {}, { webhookToken: token });
    if (result.skipped === 'INVALID_TOKEN') {
      return res.status(401).json({ success: false, error: 'Invalid token', code: 'INVALID_TOKEN' });
    }
    return res.status(200).json({ success: true, received: true, result });
  } catch (error) {
    console.error('[HASHTAG-WEBHOOK] Error:', error);
    // Acknowledge to avoid provider retry storms; details stay in the log.
    return res.status(200).json({ success: true, received: true, processed: false });
  }
});

module.exports = router;
module.exports.processHashtagWebhook = processHashtagWebhook;
module.exports.parseWebhookPayload = parseWebhookPayload;
