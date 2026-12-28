/**
 * Mega (ميجا) Webhook
 *
 * Tenant-scoped: the webhook URL carries ?companyId=<id> (or /webhook/:companyId)
 * so order lookup never crosses tenants. Mega sends the configured Webhook API
 * Key Name/Value headers; when both are configured in carrier settings the
 * header must match or the request is rejected (401). If not configured, the
 * webhook behaves like Hashtag/LG and accepts the event.
 *
 * On a delivered status this handler writes, on the order itself:
 *   shippingCompanyId / providerKey / trackingNumber / deliveredAt
 * plus an OrderStatusHistory row tagged with providerKey = MEGA.
 * Unknown status IDs are a no-op.
 */

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { getSharedPrismaClient, safeQuery } = require('../services/sharedDatabase');
const { mapMegaStatus, FINAL_SYSTEM_STATUSES, normalizeMegaStatusText } = require('../services/mega/megaStatusMap');
const { decryptMegaSettings, parseSettings } = require('../services/mega/megaCredentials');
const { saveMegaProofImages, mergeProofImages } = require('../services/mega/megaProofImages');
const {
  PAYMENT_STATUSES,
  loadCarrierStatusMappingState,
  resolveCustomCarrierRule,
  canApplyMappedPaymentStatus,
} = require('../services/shipping/carrierStatusMappingService');
const { resolveOrderStatusForStorage } = require('../utils/orderStatusEnum');
const { isExchangeOrder } = require('../utils/exchangeOrder');

const PROVIDER_KEY = 'MEGA';
const DELIVERED_STATUSES = new Set(['DELIVERED', 'PARTIALLY_DELIVERED']);
const EXCHANGE_RETURN_STATUS_ID = '22';
const EXCHANGE_RETURN_LABELS = new Set([
  normalizeMegaStatusText('مرتجع استبدال'),
  normalizeMegaStatusText('Exchange return'),
]);
const isExchangeReturnStatus = (parsed) => {
  if (parsed.statusId) return String(parsed.statusId).trim() === EXCHANGE_RETURN_STATUS_ID;
  return [parsed.statusAr, parsed.statusEn].some((label) =>
    EXCHANGE_RETURN_LABELS.has(normalizeMegaStatusText(label)),
  );
};
// Order states a late/out-of-order carrier event must not revive.
const LOCKED_ORDER_STATUSES = new Set([...FINAL_SYSTEM_STATUSES, 'TRASH', 'DUPLICATE_ORDER']);
// Monotonic shipping stages: prevent late warehouse/call scans (PROCESSING) from
// downgrading a parcel that is already SHIPPED or OUT_FOR_DELIVERY.
const STAGE_PROGRESS_RANK = {
  PENDING: 0,
  CREATED: 0,
  CONFIRMED: 0,
  PROCESSING: 0,
  READY: 0,
  READY_TO_SHIP: 0,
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

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

/**
 * The Mega shipment this event belongs to: match the waybill first, then the latest
 * Mega shipment. Never the latest shipment of another carrier.
 */
const pickMegaShipment = (shipments, waybill) => {
  const list = Array.isArray(shipments) ? shipments : [];
  if (waybill) {
    const exact = list.find((s) => s.trackingNumber === waybill || s.externalShipmentId === waybill);
    if (exact) return exact;
  }
  return list.find((s) => String(s.carrierType || '').toUpperCase() === PROVIDER_KEY) || null;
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
  const waybill = firstValue(payload, ['waybill', 'tracking_number', 'trackingNumber', 'awb']);
  const orderId = firstValue(payload, ['order_id', 'orderId', 'order_number', 'orderNumber']);
  const statusId = firstValue(payload, ['status_id', 'statusId']);
  const statusAr = firstValue(payload, ['status_ar', 'statusAr']);
  const statusEn = firstValue(payload, ['status_en', 'statusEn']);
  const images = Array.isArray(payload.images) ? payload.images : [];

  const orderCandidates = [orderId, waybill]
    .filter((value) => value !== null && value !== undefined && String(value).trim() !== '')
    .map((value) => String(value).trim());

  return {
    trackingNumber: waybill ? String(waybill).trim() : null,
    orderId: orderId ? String(orderId).trim() : null,
    orderCandidates: [...new Set(orderCandidates)],
    statusId: statusId !== null ? String(statusId).trim() : null,
    statusAr: statusAr ? String(statusAr).trim() : null,
    statusEn: statusEn ? String(statusEn).trim() : null,
    rawStatus:
      (statusAr ? String(statusAr).trim() : null) ||
      (statusEn ? String(statusEn).trim() : null) ||
      (statusId !== null ? String(statusId).trim() : null),
    clientId: firstValue(payload, ['client_id', 'clientId']),
    store: firstValue(payload, ['store']),
    reasonId: firstValue(payload, ['reason_id', 'reasonId']),
    reason: firstValue(payload, ['reason']),
    scheduled: firstValue(payload, ['scheduled']),
    notes: firstValue(payload, ['notes']),
    actualCod: firstValue(payload, ['actual_cod', 'actualCod']),
    updatedCod: firstValue(payload, ['updated_cod', 'updatedCod']),
    rawDeliveredAt: firstValue(payload, [
      'delivered_at', 'deliveredAt', 'delivery_date', 'deliveryDate', 'delivered_time',
    ]),
    imagesCount: images.length,
    images,
  };
};

/** First call that proves it holds the secret switches the tenant to authenticated-only. */
const lockWebhookAuth = async (prisma, carrier) => {
  try {
    const raw = parseSettings(carrier.settings);
    raw.webhookAuthLocked = true;
    await safeQuery(() =>
      prisma.shippingCompany.update({ where: { id: carrier.id }, data: { settings: JSON.stringify(raw) } })
    , 2);
  } catch (error) {
    console.warn(`[MEGA-WEBHOOK] could not lock webhook auth: ${error.message}`);
  }
};

const getHeaderValue = (headers, name) => {
  if (!headers || !name) return null;
  const target = String(name).trim().toLowerCase();
  if (!target) return null;
  for (const [key, value] of Object.entries(headers)) {
    if (String(key).toLowerCase() !== target) continue;
    if (Array.isArray(value)) return value[0] !== undefined ? String(value[0]) : null;
    return value !== undefined && value !== null ? String(value) : null;
  }
  return null;
};

const findMegaCarrier = async (prisma, companyId) =>
  safeQuery(() =>
    prisma.shippingCompany.findFirst({
      where: { companyId, providerKey: PROVIDER_KEY },
      select: { id: true, name: true, settings: true, isActive: true },
    })
  , 2);

const findOrder = async (prisma, parsed, companyId) => {
  const or = [];
  if (parsed.orderId) {
    or.push({ orderNumber: parsed.orderId }, { id: parsed.orderId });
  }
  for (const candidate of parsed.orderCandidates) {
    or.push({ orderNumber: candidate }, { trackingNumber: candidate });
  }
  if (parsed.trackingNumber) {
    or.push({ shipments: { some: { trackingNumber: parsed.trackingNumber } } });
    or.push({ shipments: { some: { externalShipmentId: parsed.trackingNumber } } });
  }
  if (or.length === 0) return null;

  return safeQuery(() =>
    prisma.order.findFirst({
      where: { ...(companyId ? { companyId } : {}), OR: or },
      include: {
        shipments: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    })
  , 3);
};

const hasMegaDeliveryHistory = async (prisma, orderId) =>
  Boolean(
    await safeQuery(() =>
      prisma.orderStatusHistory.findFirst({
        where: {
          orderId,
          status: { in: ['DELIVERED', 'PARTIALLY_DELIVERED'] },
          providerKey: PROVIDER_KEY,
        },
        select: { id: true },
      })
    , 2),
  );

const buildMegaMeta = (parsed, targetStatus) => ({
  megaStatusId: parsed.statusId,
  megaStatusAr: parsed.statusAr,
  megaStatusEn: parsed.statusEn,
  megaProviderStatus: parsed.rawStatus,
  megaMapsToSystem: targetStatus,
  megaReasonId: parsed.reasonId !== null ? String(parsed.reasonId) : null,
  megaReason: parsed.reason ? String(parsed.reason) : null,
  megaScheduled: parsed.scheduled ? String(parsed.scheduled) : null,
  megaNotes: parsed.notes ? String(parsed.notes) : null,
  megaStore: parsed.store ? String(parsed.store) : null,
  megaActualCod: parsed.actualCod !== null ? String(parsed.actualCod) : null,
  megaUpdatedCod: parsed.updatedCod !== null ? String(parsed.updatedCod) : null,
  megaImagesCount: parsed.imagesCount,
  megaSyncedAt: new Date().toISOString(),
});

const tagLatestHistoryProvider = async (prisma, orderId, status) => {
  try {
    const latest = await safeQuery(() =>
      prisma.orderStatusHistory.findFirst({
        where: { orderId, status },
        orderBy: { createdAt: 'desc' },
        select: { id: true, providerKey: true },
      })
    , 2);
    if (latest && !latest.providerKey) {
      await safeQuery(() =>
        prisma.orderStatusHistory.update({
          where: { id: latest.id },
          data: { providerKey: PROVIDER_KEY },
        })
      , 2);
    }
  } catch (error) {
    console.warn(`[MEGA-WEBHOOK] could not tag history providerKey: ${error.message}`);
  }
};

const processMegaWebhook = async (payload = {}, options = {}) => {
  const prisma = options.prisma || getSharedPrismaClient();
  const companyId = options.companyId ? String(options.companyId).trim() : '';

  if (!companyId) {
    console.warn('[MEGA-WEBHOOK] Missing companyId — tenant-scoped webhook URL is required');
    return { success: false, skipped: 'MISSING_COMPANY_ID' };
  }

  const carrier = await findMegaCarrier(prisma, companyId);
  if (!carrier) {
    console.warn(`[MEGA-WEBHOOK] MEGA carrier is not configured for company ${companyId}`);
    return { success: false, skipped: 'CARRIER_NOT_CONFIGURED' };
  }

  const settings = decryptMegaSettings(carrier.settings);
  const keyName = String(settings.webhookApiKeyName || '').trim();
  const keyValue = String(settings.webhookApiKeyValue || '').trim();
  const token = String(settings.webhookToken || '').trim();
  const providedKey = keyName ? getHeaderValue(options.headers, keyName) ?? options.webhookKey : null;
  const headerOk = Boolean(keyName && keyValue && providedKey && safeEqual(String(providedKey).trim(), keyValue));
  const tokenOk = Boolean(token && options.webhookToken && safeEqual(String(options.webhookToken).trim(), token));
  const authenticated = headerOk || tokenOk;
  // A configured header key, or a tenant whose Mega panel already sent the token once:
  // an unauthenticated call is then forged. Tenants still on the old URL keep working.
  if (!authenticated && ((keyName && keyValue) || settings.webhookAuthLocked)) {
    console.warn(`[MEGA-WEBHOOK] Invalid webhook key for company ${companyId}`);
    return { success: false, skipped: 'INVALID_WEBHOOK_KEY' };
  }
  if (authenticated && !settings.webhookAuthLocked) {
    await lockWebhookAuth(prisma, carrier);
  } else if (!authenticated) {
    console.warn(`[MEGA-WEBHOOK] Unauthenticated call accepted for company ${companyId}: put the token URL in the Mega panel.`);
  }

  const parsed = parseWebhookPayload(payload);
  const mapping = mapMegaStatus({
    statusId: parsed.statusId,
    statusAr: parsed.statusAr,
    statusEn: parsed.statusEn,
  });

  const order = await findOrder(prisma, parsed, companyId);
  if (!order) {
    console.warn(`[MEGA-WEBHOOK] No order matched for ${JSON.stringify(parsed.orderCandidates)} in company ${companyId}`);
    return { success: false, skipped: 'ORDER_NOT_FOUND' };
  }

  if (!mapping.isKnown) {
    console.warn(`[MEGA-WEBHOOK] Unknown provider status "${parsed.rawStatus}" (id=${parsed.statusId}) for order ${order.orderNumber} — ignored (no status added).`);
    return {
      success: false,
      skipped: 'UNKNOWN_PROVIDER_STATUS',
      orderId: order.id,
      providerStatus: parsed.rawStatus,
      statusId: parsed.statusId,
    };
  }

  const shipment = pickMegaShipment(order.shipments, parsed.trackingNumber);
  // The order was re-shipped with another waybill/carrier: this event is about an old
  // Mega booking and must not take over the order.
  const dispatchedElsewhere =
    (order.trackingNumber && order.trackingNumber !== parsed.trackingNumber) ||
    (order.shipments || []).some((s) => s.trackingNumber || s.externalShipmentId);
  if (!shipment && parsed.trackingNumber && dispatchedElsewhere) {
    console.warn(`[MEGA-WEBHOOK] Stale waybill ${parsed.trackingNumber} for order ${order.orderNumber} (current ${order.trackingNumber}) — ignored.`);
    return { success: false, skipped: 'STALE_WAYBILL', orderId: order.id, trackingNumber: parsed.trackingNumber };
  }

  // The account that shipped it; `carrier` is only the company's first Mega account.
  const isMegaShipment = String(shipment?.carrierType || '').toUpperCase() === PROVIDER_KEY;
  const accountId = (isMegaShipment && shipment.shippingCompanyId) || carrier.id;

  const carrierStatus = mapping.mapsToSystem;
  const mappingState = await loadCarrierStatusMappingState({
    prisma,
    companyId: order.companyId,
    providerKey: PROVIDER_KEY,
    shippingCompanyId: accountId || null,
  }).catch(() => null);
  // On an exchange, status 22 or any return after the delivery is the OLD piece going back, not
  // a refusal: the order keeps its status unless the merchant mapped that exact status.
  const isOldPieceReturn =
    isExchangeOrder(order) &&
    (isExchangeReturnStatus(parsed) ||
      (['RETURNED', 'PARTIALLY_RETURNED'].includes(carrierStatus) &&
        [order.status, shipment?.status].some((status) => String(status || '').toUpperCase() === 'DELIVERED')));
  const hasRawOverride =
    Boolean(mappingState?.customized) &&
    Object.prototype.hasOwnProperty.call(mappingState.rawMapping || {}, mapping.rawKey);
  const customRule =
    isOldPieceReturn && !hasRawOverride
      ? { orderStatus: null, paymentStatus: null }
      : resolveCustomCarrierRule(mappingState, carrierStatus, mapping.rawKey);
  const targetStatus = customRule ? customRule.orderStatus ?? null : carrierStatus;
  const hasTargetStatus = Boolean(targetStatus);
  const mappedPaymentStatus = customRule
    ? String(customRule.paymentStatus || '').toUpperCase()
    : (carrierStatus === 'DELIVERED' ? 'COMPLETED' : '');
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
  const parsedDeliveredDate = parsed.rawDeliveredAt ? new Date(parsed.rawDeliveredAt) : null;
  const deliveredAt = isCarrierDelivery
    ? (parsedDeliveredDate && !Number.isNaN(parsedDeliveredDate.getTime()) ? parsedDeliveredDate : new Date())
    : null;
  const trackingNumber = parsed.trackingNumber || order.trackingNumber || null;
  const megaMeta = { ...buildMegaMeta(parsed, targetStatus), megaCarrierStatus: carrierStatus };

  // Status photos are the merchant's evidence in delivery/refusal disputes: keep them.
  let proofImages = [];
  try {
    proofImages = await saveMegaProofImages({
      companyId: order.companyId,
      trackingNumber,
      statusId: parsed.statusId,
      images: parsed.images,
      baseDir: options.proofDir,
    });
  } catch (error) {
    console.warn(`[MEGA-WEBHOOK] could not save status images for ${order.orderNumber}: ${error.message}`);
  }
  const withImages = (existingMeta) =>
    proofImages.length > 0 ? { megaImages: mergeProofImages(existingMeta?.megaImages, proofImages) } : {};

  const deliveryProof = {
    shippingCompanyId: accountId,
    courierId: order.courierId || null,
    trackingNumber,
    deliveredAt,
  };
  const hasExplicitActualCod =
    parsed.actualCod !== null &&
    parsed.actualCod !== undefined &&
    !Number.isNaN(Number(parsed.actualCod));
  const collectedAmount = isCarrierDelivery
    ? (hasExplicitActualCod
        ? Number(parsed.actualCod)
        : (carrierStatus === 'DELIVERED' ? (Number(order.total) || 0) : null))
    : null;

  // 1) Shipment mirror (the provider-facing record).
  // Upstream `pickMegaShipment(...)` already scopes this webhook to the MEGA shipment
  // (or a legacy row with no carrier) and rejects stale waybills from other carriers.
  const existingShipmentMeta = parseMetadata(shipment?.metadata);
  const shipmentMeta = {
    ...existingShipmentMeta,
    ...megaMeta,
    ...withImages(existingShipmentMeta),
  };
  const currentShipmentStatus = String(shipment?.status || '').toUpperCase();
  const shipmentDowngrade = Boolean(shipment) && (
    (FINAL_SYSTEM_STATUSES.has(currentShipmentStatus) && !FINAL_SYSTEM_STATUSES.has(carrierStatus)) ||
    isStageDowngrade(currentShipmentStatus, carrierStatus)
  );
  const shipmentStage = isOldPieceReturn ? shipment?.status || 'CREATED' : carrierStatus;
  const effectiveShipmentStatus = shipmentDowngrade ? shipment.status : shipmentStage;
  let shipmentId = shipment?.id || null;
  if (shipment) {
    await safeQuery(() =>
      prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          shippingCompanyId: accountId,
          carrierType: PROVIDER_KEY,
          status: effectiveShipmentStatus,
          trackingNumber: trackingNumber || shipment.trackingNumber,
          externalShipmentId: parsed.trackingNumber || shipment.externalShipmentId,
          metadata: JSON.stringify(shipmentMeta),
          ...(isCarrierDelivery
            ? { collectedAt: deliveredAt, ...(collectedAmount !== null && collectedAmount > 0 ? { collectedAmount } : {}) }
            : {}),
        },
      })
    , 2);
  } else {
    const createdShipment = await safeQuery(() =>
      prisma.shipment.create({
        data: {
          companyId: order.companyId,
          orderId: order.id,
          shippingCompanyId: accountId,
          courierId: order.courierId || null,
          carrierType: PROVIDER_KEY,
          status: shipmentStage,
          trackingNumber: trackingNumber || null,
          externalShipmentId: parsed.trackingNumber || null,
          destinationGovernorate: order.governorate || null,
          destinationCity: order.city || null,
          destinationAddress: order.customerAddress || order.shippingAddress || null,
          currency: order.currency || 'EGP',
          metadata: JSON.stringify(shipmentMeta),
          ...(isCarrierDelivery
            ? { collectedAt: deliveredAt, ...(collectedAmount !== null && collectedAmount > 0 ? { collectedAmount } : {}) }
            : {}),
        },
      })
    , 2);
    shipmentId = createdShipment?.id || null;
  }

  try {
    const { recordShipmentEvent } = require('../services/shipping/shipmentEventService');
    if (shipmentId) {
      await recordShipmentEvent(prisma, {
        companyId: order.companyId,
        shipmentId,
        fromStatus: shipment?.status || null,
        toStatus: shipmentStage,
        notes: isOldPieceReturn
          ? 'استلام القطعة القديمة (استبدال)'
          : `تحديث حالة ميجا (${parsed.rawStatus || parsed.statusId || targetStatus})`,
        actorType: 'SYSTEM',
        metadata: { providerKey: PROVIDER_KEY, source: 'webhook', statusId: parsed.statusId || null },
      });
    }
  } catch (eventError) {
    console.warn(`[MEGA-WEBHOOK] recordShipmentEvent warning: ${eventError.message}`);
  }

  // The order now points at a newer waybill (Mega has no cancel API, so re-shipping leaves the
  // old booking alive): keep that shipment's history, leave the order alone.
  if (parsed.trackingNumber && order.trackingNumber && order.trackingNumber !== parsed.trackingNumber) {
    console.warn(`[MEGA-WEBHOOK] order=${order.orderNumber} now on ${order.trackingNumber}; ${parsed.trackingNumber} updated on its shipment only.`);
    return { success: true, orderId: order.id, shipmentId, skipped: 'ORDER_ON_NEWER_WAYBILL', mapsToSystem: systemTargetStatus };
  }

  // 2) Order status via the canonical path (history + notifications + side effects).
  const currentStatus = String(order.status || '').toUpperCase();
  const currentCustomCode = order.customStatusCode ? String(order.customStatusCode).toUpperCase() : null;
  const alreadyDeliveredByMega =
    isOrderTargetDelivery && currentStatus === 'DELIVERED' && order.providerKey === PROVIDER_KEY && order.deliveredAt;
  // Webhooks arrive out of order: an "in transit" event after delivery/return/cancel,
  // or a warehouse/call scan (PROCESSING) after SHIPPED/OUT_FOR_DELIVERY, is history —
  // never downgrade the order status.
  const blockedTerminalRegression = hasTargetStatus && LOCKED_ORDER_STATUSES.has(currentStatus) && !FINAL_SYSTEM_STATUSES.has(systemTargetStatus);
  const blockedStageDowngrade = hasTargetStatus && isStageDowngrade(currentStatus, systemTargetStatus);
  const blockedDeliveredRegression =
    hasTargetStatus && currentStatus === 'DELIVERED' && !['DELIVERED', 'PARTIALLY_DELIVERED'].includes(systemTargetStatus);
  const blockedRegression = blockedTerminalRegression || blockedStageDowngrade || blockedDeliveredRegression;
  if (blockedRegression) {
    console.warn(`[MEGA-WEBHOOK] order=${order.orderNumber} is ${currentStatus}; ignoring regressive ${targetStatus} for the order status.`);
  }
  const hasCustomChange = Boolean(targetCustomCode) && currentCustomCode !== targetCustomCode;
  const statusChanged =
    hasTargetStatus &&
    (currentStatus !== systemTargetStatus || hasCustomChange) &&
    !alreadyDeliveredByMega &&
    !blockedRegression;

  if (statusChanged) {
    const orderService = require('../services/orderService');
    const providerLabel = carrier.name || 'ميجا (Mega)';
    const reason = isOrderTargetDelivery
      ? `تم التسليم بواسطة: ${providerLabel} — بوليصة ${trackingNumber || 'غير متوفرة'}`
      : `تحديث حالة شحنة ميجا إلى ${targetStatus} (${parsed.rawStatus || parsed.statusId})`;

    try {
      await orderService.updateOrderStatus(
        order.orderNumber,
        order.companyId,
        targetStatus,
        reason,
        'SYSTEM',
        'Mega',
        null,
        true,
        {
          skipCallAttemptGuard: true,
          skipTransitionValidation: true,
          providerKey: PROVIDER_KEY,
          deliveryProof,
          source: 'mega_webhook',
        },
      );
      await tagLatestHistoryProvider(prisma, order.id, systemTargetStatus);
    } catch (error) {
      console.warn(`[MEGA-WEBHOOK] orderService status update failed, applying direct update: ${error.message}`);
      await safeQuery(() =>
        prisma.order.update({
          where: { id: order.id },
          data: {
            status: systemTargetStatus,
            customStatusCode: targetCustomCode,
            ...deliveryProof,
            providerKey: PROVIDER_KEY,
            statusHistory: {
              create: {
                status: systemTargetStatus,
                oldStatus: order.status,
                providerKey: PROVIDER_KEY,
                reason,
                changedBy: 'SYSTEM',
                userName: 'Mega',
              },
            },
          },
        })
      , 2);
    }
  } else if (isOrderTargetDelivery && !(await hasMegaDeliveryHistory(prisma, order.id))) {
    // Order was already DELIVERED for another reason: never add a second delivery
    // status row, but the provider proof must still be traceable.
    await safeQuery(() =>
      prisma.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: systemTargetStatus,
          oldStatus: order.status,
          providerKey: PROVIDER_KEY,
          reason: `تم التسليم بواسطة: ${carrier.name || 'ميجا (Mega)'} — بوليصة ${trackingNumber || 'غير متوفرة'}`,
          changedBy: 'SYSTEM',
          userName: 'Mega',
        },
      })
    , 2);
  }

  // 3) Guarantee the proof columns are filled even when the status was a no-op.
  const existingOrderMeta = parseMetadata(order.metadata);
  const orderMetadata = {
    ...existingOrderMeta,
    shippingCarrier: PROVIDER_KEY,
    providerKey: PROVIDER_KEY,
    ...(trackingNumber ? { trackingNumber: String(trackingNumber) } : {}),
    ...megaMeta,
    ...withImages(existingOrderMeta),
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
        providerKey: PROVIDER_KEY,
        ...(order.courierId ? { courierId: order.courierId } : {}),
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
        userName: 'Mega',
        description: `تحديث حالة الدفع تلقائياً من ميجا: ${order.paymentStatus || 'بدون حالة'} ← ${targetPaymentStatus}`,
        before: { paymentStatus: order.paymentStatus || null },
        after: { paymentStatus: targetPaymentStatus },
        metadata: {
          source: 'carrier_status_mapping',
          providerKey: PROVIDER_KEY,
          carrierStatus,
          orderStatus: systemTargetStatus,
        },
      });
    } catch (auditError) {
      console.warn(`[MEGA-WEBHOOK] payment audit warning: ${auditError.message}`);
    }
  }

  console.log(
    `[MEGA-WEBHOOK] company=${companyId} order=${order.orderNumber} statusId=${parsed.statusId || '-'} providerStatus="${parsed.rawStatus || '-'}" -> ${targetStatus} tracking=${trackingNumber || '-'} deliveredAt=${deliveredAt ? deliveredAt.toISOString() : '-'}`,
  );

  return {
    success: true,
    orderId: order.id,
    orderNumber: order.orderNumber,
    providerStatus: parsed.rawStatus,
    statusId: parsed.statusId,
    mapsToSystem: systemTargetStatus,
    trackingNumber,
    deliveredAt: deliveredAt ? deliveredAt.toISOString() : null,
  };
};

router.post(['/webhook', '/webhook/:companyId', '/', '/:companyId'], async (req, res) => {
  const companyId = req.query?.companyId || req.params?.companyId || null;
  try {
    const result = await processMegaWebhook(req.body || {}, {
      companyId,
      headers: req.headers,
      webhookToken: req.query?.token || null,
    });
    if (result.skipped === 'INVALID_WEBHOOK_KEY') {
      return res.status(401).json({ success: false, error: 'Invalid webhook key', code: 'INVALID_WEBHOOK_KEY' });
    }
    if (result.skipped === 'MISSING_COMPANY_ID') {
      return res.status(400).json({ success: false, error: 'companyId is required', code: 'MISSING_COMPANY_ID' });
    }
    return res.status(200).json({ success: true, received: true, result });
  } catch (error) {
    console.error('[MEGA-WEBHOOK] Error:', error);
    // Acknowledge to avoid provider retry storms; details stay in the log.
    return res.status(200).json({ success: true, received: true, processed: false });
  }
});

module.exports = router;
module.exports.processMegaWebhook = processMegaWebhook;
module.exports.parseWebhookPayload = parseWebhookPayload;
