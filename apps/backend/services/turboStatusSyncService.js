/**
 * 🚀 Unified Turbo Status Sync Service
 * Single Source of Truth for updating Order and GuestOrder statuses from Turbo Express
 */

const { getSharedPrismaClient, safeQuery } = require('./sharedDatabase');
const { getSystemStatusFromTurbo, getSystemStatusFromTurboWithCustomMapping, TURBO_STATUS_DEFINITIONS } = require('../utils/statusNormalizer');
const { GUEST_ORDER_STATUS_MAP } = require('../utils/turbo/constants');
const { ensureReturnOrder } = require('./partialReturnService');
const { isValidOrderStatusEnum, resolveOrderStatusForStorage } = require('../utils/orderStatusEnum');
const {
  getCarrierStatusMappingState,
  canApplyMappedPaymentStatus,
} = require('./shipping/carrierStatusMappingService');
const orderService = require('./orderService');
const { calculateCollectableCodAmount, calculateDeliveredOrderCodAmount } = require('../utils/shippingFinancialUtils');
const { recordShipmentEvent } = require('./shipping/shipmentEventService');
const { sanitizeTurboTrackingNumber, isPhoneLikeTrackingValue } = require('./shipping/shipmentDispatchLock');
const { isSupersededAccountEvent, unmarkedOrderCarrierIds } = require('./turbo/turboAccounts');
const { parseTurboMetadata } = require('../utils/turbo/turboMetadata');
const { isDeletedWaybillEvent } = require('./shipping/waybillCancel');

function getTurboCodes(payload = {}) {
  return [
    payload?.order_number,
    payload?.code,
    payload?.bar_code,
    payload?.barCode,
    payload?.trackingNumber,
    payload?.tracking_number,
    payload?.raw?.order_number,
    payload?.raw?.code,
    payload?.raw?.bar_code,
    payload?.raw?.barCode,
  ]
    .filter((code) => code !== null && code !== undefined)
    .map((code) => String(code).trim())
    .filter(Boolean);
}

function getPartialReturnCode(payload = {}) {
  return getTurboCodes(payload).find((code) => /R$/i.test(code) && /\d/.test(code)) || null;
}

function isReturnOrderNumber(orderNumber) {
  return /^R-/i.test(String(orderNumber || '').trim());
}

function stripReturnSuffix(code) {
  return String(code || '').trim().replace(/R$/i, '');
}

function extractCarrierDeliveryDate(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const candidates = [
    payload.delivered_at,
    payload.deliveredAt,
    payload.delivery_date,
    payload.deliveryDate,
    payload.delivered_date,
    payload.raw?.delivered_at,
    payload.raw?.deliveredAt,
    payload.raw?.delivery_date,
    payload.raw?.deliveryDate,
  ];
  for (const val of candidates) {
    if (!val) continue;
    const d = val instanceof Date ? val : new Date(val);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

// Merchant-facing notes show the Arabic label, never the raw canonical code; unknown codes are omitted.
function getTurboStatusLabelAr(canonicalTurboStatus) {
  return Object.prototype.hasOwnProperty.call(TURBO_STATUS_DEFINITIONS, canonicalTurboStatus)
    ? TURBO_STATUS_DEFINITIONS[canonicalTurboStatus].labelAr
    : null;
}

/**
 * The account that shipped the order. `orderRef` is an order id from the pollers, but the
 * webhook passes the order number, or Turbo's own code when it has no order number.
 * A re-shipped order has several shipments: use the one the event's codes name, else the latest.
 */
async function resolveTurboOrderAccountId(prisma, companyId, orderRef, turboCodes) {
  const select = {
    shippingCompanyId: true,
    shipments: {
      where: { carrierType: 'TURBO' },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { shippingCompanyId: true, trackingNumber: true, externalShipmentId: true },
    },
  };
  let order = await prisma.order.findFirst({
    where: { companyId, OR: [{ id: orderRef }, { orderNumber: orderRef }] },
    select,
  });
  if (!order) {
    order = await prisma.order.findFirst({
      where: {
        companyId,
        OR: [
          { turboTrackingNumber: orderRef },
          { turboShipmentId: orderRef },
          {
            shipments: {
              some: {
                carrierType: 'TURBO',
                OR: [{ trackingNumber: orderRef }, { externalShipmentId: orderRef }],
              },
            },
          },
        ],
      },
      select,
    });
  }
  const codes = new Set([orderRef, ...turboCodes, ...turboCodes.map(stripReturnSuffix)]);
  const shipments = order?.shipments || [];
  const shipment =
    shipments.find((s) => codes.has(s.trackingNumber) || codes.has(s.externalShipmentId)) || shipments[0];
  return shipment?.shippingCompanyId || order?.shippingCompanyId || null;
}

/**
 * Fetch the effective Turbo mapping (generic provider mapping first, legacy
 * company turboStatusMapping as fallback). Returns null when no custom mapping
 * is configured so the built-in defaults keep working.
 */
async function getCompanyTurboMapping(companyId, orderId = null, payload = {}) {
  if (!companyId) return null;
  try {
    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true }
    });
    if (!company?.settings) return null;

    let parsedSettings = company.settings;
    if (typeof parsedSettings === 'string') {
      try {
        parsedSettings = JSON.parse(parsedSettings);
      } catch (_) {
        parsedSettings = null;
      }
    }
    const hasAccountMappings =
      Object.keys(parsedSettings?.carrierStatusAccountMappings || {}).length > 0;
    const orderRef = String(orderId || '').trim();

    let shippingCompanyId = null;
    if (hasAccountMappings && orderRef) {
      try {
        shippingCompanyId = await resolveTurboOrderAccountId(prisma, companyId, orderRef, getTurboCodes(payload));
      } catch (lookupError) {
        console.warn(
          `⚠️ [TURBO-SYNC] Failed to resolve Turbo account for ${companyId}/${orderRef}:`,
          lookupError.message,
        );
      }
    }
    const state = getCarrierStatusMappingState('TURBO', company.settings, shippingCompanyId);
    if (!state?.customized) return null;
    return Object.fromEntries(
      Object.entries(state.mapping).map(([key, value]) => [
        key.toLowerCase(),
        { orderStatus: value.orderStatus ?? null, paymentStatus: value.paymentStatus ?? null },
      ]),
    );
  } catch (e) {
    console.warn(`⚠️ [TURBO-SYNC] Failed to fetch company turbo mapping for ${companyId}:`, e.message);
    return null;
  }
}

/**
 * Synchronize Turbo shipment status update across Order / GuestOrder tables
 * 
 * @param {Object} params
 * @param {string} params.orderId - Database ID or orderNumber
 * @param {string} params.orderNumber - Order Number
 * @param {string} [params.companyId] - Company ID (optional for global webhook lookup)
 * @param {string|number} params.rawStatus - Raw status code/string from Turbo API/Webhook
 * @param {Object} [params.payload] - Additional payload/metadata from Webhook or API
 * @param {boolean} [params.isGuestOrder] - Whether the target is a GuestOrder
 * @returns {Promise<Object>} Updated status result
 */
async function syncTurboStatusToOrder({
  orderId,
  orderNumber,
  companyId = null,
  rawStatus,
  payload = {},
  isGuestOrder = false,
  isReturnOrderSync = false
}) {
  const prisma = getSharedPrismaClient();

  const partialReturnCode = getPartialReturnCode(payload);
  const turboCode = partialReturnCode || payload?.order_number || payload?.code || '';
  const isPartialReturn = Boolean(partialReturnCode) && !isReturnOrderSync;

  const locationText = payload?.currentLocation || payload?.statusText || payload?.status_name || payload?.statusName || '';
  const rawStatusInput = (locationText && (locationText.includes('انتظار') || locationText.includes('بانتظار') || locationText.includes('التسليم لتربو') || locationText.includes('تأجيل') || locationText.includes('مؤجل') || locationText.includes('مرتجع')))
    ? locationText
    : rawStatus;

  // Fetch per-company custom mapping if companyId is available
  const customMapping = companyId ? await getCompanyTurboMapping(companyId, orderId, payload) : null;

  let { canonicalTurboStatus, orderStatus, paymentStatus } = customMapping
    ? getSystemStatusFromTurboWithCustomMapping(rawStatusInput, customMapping)
    : getSystemStatusFromTurbo(rawStatusInput);

  // 🚨 CRITICAL GUARD: "returned" text alone (without status_code 5/14/20) is AMBIGUOUS in Turbo API.
  // Turbo returns "returned" text for is_order=1 shipments even when they are actually DELIVERED.
  // Only trust "returned_to_company" when:
  //   - status_code is explicitly 5, 14, or 20 (official Turbo return codes), OR
  //   - Arabic return phrase is confirmed in locationText/statusText
  // Without this, delivered orders with is_order=1 get wrongly marked as RETURNED.
  const statusCode = payload?.status_code || payload?.statusCode || payload?.internal_status;
  const rawStatusStr = String(rawStatus || '').toLowerCase().trim();
  const TURBO_RETURN_CODES = new Set(['5', '14', '20', 5, 14, 20]);
  const hasReturnCode = statusCode && TURBO_RETURN_CODES.has(String(statusCode));
  const hasArabicReturnPhrase = locationText && (locationText.includes('مرتجع') || locationText.includes('مرتجعات') || locationText.includes('مسترجع'));

  if (
    canonicalTurboStatus === 'returned_to_company' &&
    rawStatusStr === 'returned' &&        // ambiguous English text (not Arabic 'مرتجع')
    !hasReturnCode &&                      // no explicit return status_code
    !hasArabicReturnPhrase                 // no Arabic confirmation
  ) {
    // Cannot confirm this is a genuine return — skip mutating DB completely so we NEVER
    // downgrade an already returned_to_company / out_for_delivery / delivered shipment back to 'processing'.
    console.warn(`⚠️ [TURBO-SYNC] Ambiguous "returned" status for order ${orderNumber || orderId} (no status_code 5/14/20 and no Arabic phrase). Skipping sync without overwriting existing status.`);
    return {
      success: true,
      skipped: true,
      reason: 'AMBIGUOUS_RETURNED_STATUS',
      turboStatus: null,
      orderStatus: null,
    };
  }

  // 🎯 التمييز الجوهري بين (قيد الانتظار) و (قيد التنفيذ بالفرع):
  // ⚠️ ONLY downgrade processing→turbo_sent when we have CONFIRMED branch info from Webhook.
  // During API sync (fetchAllStatuses), branch=null does NOT mean "not in branch" —
  // Turbo's get-status API often omits branch even for status_code=3 orders.
  // Guard: only fire if payload has explicit 'isWebhook' marker OR branch has a non-null VALUE.
  const hasBranchFieldInPayload = payload && ('branch' in payload || 'expected_branch' in payload);
  const isWebhookPayload = payload?.isWebhook === true || payload?.source === 'webhook';
  const branchValue = payload?.branch || payload?.expected_branch;
  const hasExplicitBranch = branchValue && String(branchValue).trim().length > 0;
  if (
    canonicalTurboStatus === 'processing' &&
    hasBranchFieldInPayload &&
    !hasExplicitBranch &&      // branch is null/empty
    !isWebhookPayload          // AND not from a trusted Webhook source
  ) {
    // API sync with null branch — do NOT downgrade processing to turbo_sent.
    // The absence of branch in get-status API doesn't mean the order left the branch.
    console.warn(`⚠️ [TURBO-SYNC] Skipping processing→turbo_sent downgrade (null branch from API sync, not webhook).`);
    // Keep canonicalTurboStatus as 'processing'
  }

  console.log(`📦 [TURBO-SYNC] Syncing order ${orderNumber || orderId}: rawStatus="${rawStatus}" -> canonical="${canonicalTurboStatus}", systemOrderStatus="${orderStatus}", systemPaymentStatus="${paymentStatus}", companyId=${companyId || 'global'}`);

  // Helper to build lookup filters. R-stripped/R-added variants are ONLY used
  // as a fallback for partial returns, never for normal syncs (they used to
  // make a return shipment code match the original order's tracking row).
  const buildLookupWhere = (includeReturnVariants = false) => {
    const rawValues = [
      orderId,
      orderNumber,
      payload.remote_order_id,
      payload.order_number,
      payload.invoice_number,
      payload.code,
      payload.bar_code,
      payload.barCode
    ];

    const searchValues = Array.from(new Set(
      rawValues
        .filter(v => v !== null && v !== undefined && v !== '' && v !== '0' && v !== 0 && v !== 'undefined' && v !== 'null')
        .map(v => String(v).trim())
    ));

    const allValues = includeReturnVariants
      ? Array.from(new Set(searchValues.flatMap(val => [
          val,
          val.replace(/R$/i, ''),
          val + 'R'
        ])))
      : searchValues;

    const orConditions = allValues.flatMap(val => [
      { id: val },
      { orderNumber: val },
      { turboTrackingNumber: val },
      { turboShipmentId: val }
    ]);

    const where = { OR: orConditions };
    if (companyId) {
      where.companyId = companyId;
    }
    return where;
  };

  // Target 1: GuestOrder Table
  if (isGuestOrder) {
    let existingGuestOrder = await safeQuery(() => prisma.guestOrder.findFirst({
      where: buildLookupWhere()
    }), 3);

    // 🚨 Fallback: If not found under the provided companyId, search globally
    if (!existingGuestOrder && companyId) {
      const globalWhere = { OR: buildLookupWhere().OR };
      const globalGuest = await safeQuery(() => prisma.guestOrder.findFirst({
        where: globalWhere
      }), 3);
      if (globalGuest) {
        console.log(`🔄 [TURBO-SYNC] GuestOrder found in company ${globalGuest.companyId} (falling back from ${companyId})`);
        existingGuestOrder = globalGuest;
        companyId = globalGuest.companyId;
      }
    }

    if (!existingGuestOrder) {
      console.warn(`⚠️ [TURBO-SYNC] GuestOrder not found for orderNumber/ID: ${orderNumber || orderId}`);
      return { success: false, reason: 'GuestOrder not found' };
    }

    let existingMeta = {};
    try {
      if (existingGuestOrder.metadata) {
        existingMeta = typeof existingGuestOrder.metadata === 'object'
          ? existingGuestOrder.metadata
          : JSON.parse(existingGuestOrder.metadata);
      }
    } catch (e) {
      existingMeta = {};
    }

    const extractedGuestCost = payload.actual_shipping_cost ?? payload.shipping_cost ?? payload.delivery_cost ?? payload.shipping_fee ?? payload.total_shipping_cost ?? payload.delivery_fee ?? payload.cost;

    const isTurboIncompleteSync =
      rawStatusStr.includes('incomplet') ||
      locationText.includes('غير مكتمل');

    const turboAccountId = parseTurboMetadata(existingGuestOrder.turboMetadata).turboAccountId;
    const updatedMetadata = {
      ...existingMeta,
      ...(turboAccountId ? { turboAccountId } : {}),
      turboWebhook: payload,
      turboStatus: canonicalTurboStatus,
      turboStatusCode: rawStatus,
      ...(isTurboIncompleteSync
        ? {
            turboAreaResolution: {
              ...(existingMeta.turboAreaResolution || {}),
              status: 'needs_details',
              reason: 'TURBO_INCOMPLETED_SYNC',
              message: 'الشحنة بحالة غير مكتملة في تربو — يرجى مراجعة المنطقة',
              checkedAt: new Date().toISOString(),
            },
          }
        : {}),
      updatedAt: new Date().toISOString()
    };

    if (extractedGuestCost !== undefined && extractedGuestCost !== null && !isNaN(parseFloat(extractedGuestCost))) {
      const realCost = parseFloat(extractedGuestCost);
      if (realCost > 0) {
        updatedMetadata.actualShippingCost = realCost;
        updatedMetadata.actualShippingCostSource = 'turbo-live-api';
      }
    }

  const updateData = {
      turboShipmentStatus: canonicalTurboStatus,
      turboMetadata: JSON.stringify(updatedMetadata),
      metadata: JSON.stringify(updatedMetadata),
      turboCaptainName: payload.captain_name || payload.captain || null,
      turboCaptainPhone: payload.captain_number1 || null,
      turboBranchName: payload.branch_name || payload.branch || null,
      turboBranchPhone: payload.branch_number1 || null,
      turboDelayReason: payload.delay_reason || null,
      turboReturnReason: payload.return_reason || payload.return_status_text || null,
      turboExpectedBranch: payload.expected_branch || null,
      updatedAt: new Date()
    };

    if (orderStatus && GUEST_ORDER_STATUS_MAP[orderStatus]) {
      updateData.status = GUEST_ORDER_STATUS_MAP[orderStatus];
    }

    const guestIncomingTracking = payload.order_number ? String(payload.order_number).trim() : '';
    if (
      guestIncomingTracking &&
      !/R$/i.test(guestIncomingTracking) &&
      !isReturnOrderNumber(existingGuestOrder.orderNumber) &&
      guestIncomingTracking !== String(existingGuestOrder.turboTrackingNumber || '')
    ) {
      updateData.turboTrackingNumber = guestIncomingTracking;
      updateData.turboShipmentId = guestIncomingTracking;
    }

    // 🚨 PRODUCTION-FIX (turbo-notification-gap): قبل التحديث المباشر لحقول تربو،
    // مرّر تغيير حالة الطلب عبر orderService.updateGuestOrderStatus — لأنه المسار الوحيد
    // اللي بيكتب statusHistory وبيبعث إشعار WhatsApp (sendOrderStatusNotification) وبيشغّل
    // side-effects (كاش باك/ولاء عند DELIVERED). كان السينك القديم بيعدّل guestOrder.status
    // مباشرة في الـ DB من غير أي إشعار — فالأوردرات اللي بتتحرك تلقائياً من تربو
    // (webhook / sync-status / refresh) كانت بتفضل من غير رسالة للعميل.
    const guestTargetStatus = orderStatus && GUEST_ORDER_STATUS_MAP[orderStatus] ? GUEST_ORDER_STATUS_MAP[orderStatus] : null;
    const guestStatusChanged = Boolean(guestTargetStatus) && guestTargetStatus !== existingGuestOrder.status;
    if (guestStatusChanged) {
      try {
        const turboReason = payload.return_reason || payload.return_status_text || payload.delay_reason;
        const statusLabel = getTurboStatusLabelAr(canonicalTurboStatus);
        const noteText = turboReason
          ? `${turboReason} (تحديث تلقائي من تربو${statusLabel ? ` - ${statusLabel}` : ''})`
          : (statusLabel ? `تحديث تلقائي من تربو (${statusLabel})` : 'تحديث تلقائي من تربو');
        await orderService.updateGuestOrderStatus(
          existingGuestOrder.orderNumber,
          companyId,
          guestTargetStatus,
          noteText,
          'SYSTEM',
          'Turbo Sync',
          null,
          { skipCallAttemptGuard: true, skipTransitionValidation: true }
        );
        console.log(`✅ [TURBO-SYNC] GuestOrder ${existingGuestOrder.orderNumber} status -> ${guestTargetStatus} via orderService (notification + history).`);
      } catch (guestStatusErr) {
        console.warn(`⚠️ [TURBO-SYNC] GuestOrder status update via orderService failed for ${existingGuestOrder.orderNumber}:`, guestStatusErr.message);
      }
    }

    await safeQuery(async () => {
      return prisma.$transaction(async (tx) => {
        const updatedGuest = await tx.guestOrder.update({
          where: { id: existingGuestOrder.id },
          data: updateData
        });

        let linkedOrderId = null;
        if (existingGuestOrder.orderNumber) {
          const twin = await tx.order.findFirst({
            where: { orderNumber: existingGuestOrder.orderNumber, companyId: existingGuestOrder.companyId },
            select: { id: true }
          });
          if (twin) {
            linkedOrderId = twin.id;
            await tx.order.update({
              where: { id: twin.id },
              data: {
                turboShipmentStatus: canonicalTurboStatus,
                turboMetadata: JSON.stringify(updatedMetadata),
                turboCaptainName: updateData.turboCaptainName,
                turboCaptainPhone: updateData.turboCaptainPhone,
                turboBranchName: updateData.turboBranchName,
                turboBranchPhone: updateData.turboBranchPhone,
                turboDelayReason: updateData.turboDelayReason,
                turboReturnReason: updateData.turboReturnReason,
                turboExpectedBranch: updateData.turboExpectedBranch,
                ...(updateData.turboTrackingNumber ? { turboTrackingNumber: updateData.turboTrackingNumber, turboShipmentId: updateData.turboShipmentId } : {}),
                ...(updateData.status ? { status: updateData.status } : {})
              }
            });
          }
        }

        const trackingToSet = updateData.turboTrackingNumber || existingGuestOrder.turboTrackingNumber || null;
        const shipmentIdToSet = updateData.turboShipmentId || existingGuestOrder.turboShipmentId || null;

        if (linkedOrderId || trackingToSet || shipmentIdToSet) {
          const existingShipment = await tx.shipment.findFirst({
            where: {
              companyId: existingGuestOrder.companyId,
              OR: [
                ...(linkedOrderId ? [{ orderId: linkedOrderId }] : []),
                ...(trackingToSet ? [{ trackingNumber: String(trackingToSet) }] : []),
                ...(shipmentIdToSet ? [{ externalShipmentId: String(shipmentIdToSet) }] : []),
              ],
            },
            select: { id: true, metadata: true }
          });

          if (existingShipment) {
            let mergedShipmentMeta = {};
            try {
              if (existingShipment.metadata) {
                mergedShipmentMeta = typeof existingShipment.metadata === 'object'
                  ? existingShipment.metadata
                  : JSON.parse(existingShipment.metadata);
              }
            } catch (_) {}
            mergedShipmentMeta = { ...mergedShipmentMeta, ...updatedMetadata };

            await tx.shipment.update({
              where: { id: existingShipment.id },
              data: {
                ...(linkedOrderId ? { orderId: linkedOrderId } : {}),
                status: canonicalTurboStatus,
                ...(trackingToSet ? { trackingNumber: String(trackingToSet) } : {}),
                ...(shipmentIdToSet ? { externalShipmentId: String(shipmentIdToSet) } : {}),
                metadata: JSON.stringify(mergedShipmentMeta),
                updatedAt: new Date()
              }
            });
          }
        }

        return updatedGuest;
      });
    }, 3);

    // Emit Socket.IO
    emitSocketEvent(existingGuestOrder.companyId, {
      orderNumber: existingGuestOrder.orderNumber,
      orderId: existingGuestOrder.id,
      status: canonicalTurboStatus,
      rawStatus,
      systemOrderStatus: updateData.status || existingGuestOrder.status,
      isGuestOrder: true,
      timestamp: new Date().toISOString(),
      data: payload
    });

    return {
      success: true,
      isGuestOrder: true,
      turboStatus: canonicalTurboStatus,
      orderStatus: updateData.status || existingGuestOrder.status
    };
  }

  // Target 2: Standard Order Table
  let existingOrder = await safeQuery(() => prisma.order.findFirst({
    where: buildLookupWhere(false)
  }), 3);

  // For partial returns, only then allow R/no-R variants to locate the original order.
  if (!existingOrder && isPartialReturn) {
    existingOrder = await safeQuery(() => prisma.order.findFirst({
      where: buildLookupWhere(true)
    }), 3);
  }

  // 🚨 Fallback: If not found under the provided companyId, search globally
  if (!existingOrder && companyId) {
    let globalOrder = await safeQuery(() => prisma.order.findFirst({
      where: { OR: buildLookupWhere(false).OR }
    }), 3);
    if (!globalOrder && isPartialReturn) {
      globalOrder = await safeQuery(() => prisma.order.findFirst({
        where: { OR: buildLookupWhere(true).OR }
      }), 3);
    }
    if (globalOrder) {
      console.log(`🔄 [TURBO-SYNC] Order ${orderNumber || orderId} found in company ${globalOrder.companyId} (falling back from ${companyId})`);
      existingOrder = globalOrder;
      companyId = globalOrder.companyId;
    }
  }

  if (!existingOrder) {
    // If not found in Order, check GuestOrder as fallback
    const guestFallback = await syncTurboStatusToOrder({
      orderId,
      orderNumber,
      companyId,
      rawStatus,
      payload,
      isGuestOrder: true
    });
    return guestFallback;
  }

  if (await isSupersededAccountEvent(prisma, existingOrder, getTurboCodes(payload))) {
    console.log(`ℹ️ [TURBO-SYNC] ${existingOrder.orderNumber}: ignoring a status of its cancelled parcel on another Turbo account`);
    return { success: true, skipped: true, reason: 'SUPERSEDED_ACCOUNT_SHIPMENT', turboStatus: null, orderStatus: null };
  }

  if (await isDeletedWaybillEvent(prisma, existingOrder, getTurboCodes(payload), canonicalTurboStatus)) {
    console.log(`ℹ️ [TURBO-SYNC] ${existingOrder.orderNumber}: ignoring "${canonicalTurboStatus}" for a waybill Turbo already deleted`);
    return { success: true, skipped: true, reason: 'DELETED_WAYBILL', turboStatus: null, orderStatus: null };
  }

  let turboMetaObj = {};
  try {
    if (existingOrder.turboMetadata) {
      turboMetaObj = typeof existingOrder.turboMetadata === 'object'
        ? existingOrder.turboMetadata
        : JSON.parse(existingOrder.turboMetadata);
    }
  } catch (e) {
    turboMetaObj = {};
  }

  const extractedCost = payload.actual_shipping_cost ?? payload.shipping_cost ?? payload.delivery_cost ?? payload.shipping_fee ?? payload.total_shipping_cost ?? payload.delivery_fee ?? payload.cost;

  turboMetaObj = {
    ...turboMetaObj,
    ...payload,
    statusCode: rawStatus,
    statusText: canonicalTurboStatus,
    updatedAt: new Date().toISOString()
  };

  if (extractedCost !== undefined && extractedCost !== null && !isNaN(parseFloat(extractedCost))) {
    const realCost = parseFloat(extractedCost);
    if (realCost > 0) {
      turboMetaObj.actualShippingCost = realCost;
      turboMetaObj.actualShippingCostSource = 'turbo-live-api';
    }
  }

  // 🔁 Check if this is a partial return (R suffix shipment) — always sync the
  // dedicated R-ORD return order and NEVER overwrite the original order's tracking/status.
  if (isPartialReturn && !isReturnOrderNumber(existingOrder.orderNumber)) {
    console.log(`🔁 [TURBO-SYNC] Partial return detected for ${existingOrder.orderNumber} via ${partialReturnCode} — syncing return order`);
    try {
      const returnOrder = await ensureReturnOrder(existingOrder, partialReturnCode, canonicalTurboStatus);
      if (returnOrder && returnOrder.orderNumber !== existingOrder.orderNumber) {
        // IMPORTANT: sync the return order with a CLEAN payload so the recursive
        // lookup can't re-match the original order via remote_order_id / order_number.
        const { remote_order_id, order_number, ...cleanPayload } = payload;
        const returnSyncResult = await syncTurboStatusToOrder({
          orderId: returnOrder.id,
          orderNumber: returnOrder.orderNumber,
          companyId,
          rawStatus,
          payload: cleanPayload,
          isGuestOrder: false,
          isReturnOrderSync: true
        });
        console.log(`✅ [TURBO-SYNC] Return order ${returnOrder.orderNumber} synced: ${returnSyncResult.turboStatus}`);
        return {
          success: true,
          isGuestOrder: false,
          isPartialReturn: true,
          returnOrderNumber: returnOrder.orderNumber,
          turboStatus: returnSyncResult.turboStatus,
          orderStatus: existingOrder.status,
          paymentStatus: existingOrder.paymentStatus
        };
      }
    } catch (e) {
      console.error(`❌ [TURBO-SYNC] Failed to create return order for ${partialReturnCode}:`, e.message);
    }
    // Even if creating/syncing the return order failed, never write return data onto the original order.
    return {
      success: false,
      isGuestOrder: false,
      isPartialReturn: true,
      reason: 'PARTIAL_RETURN_SYNC_FAILED',
      turboStatus: canonicalTurboStatus,
      orderStatus: existingOrder.status,
      paymentStatus: existingOrder.paymentStatus
    };
  }

  // 🔒 FINAL STATUS PROTECTION: Never downgrade an already-DELIVERED or already-RETURNED order
  const DOWNGRADE_STATUSES = new Set(['returned', 'returned_to_company', 'turbo_sent', 'turbo_saved', 'created', 'delayed']);
  if (existingOrder.status === 'DELIVERED' && DOWNGRADE_STATUSES.has(canonicalTurboStatus)) {
    console.warn(`🔒 [TURBO-SYNC] PROTECTED: Order ${existingOrder.orderNumber} is DELIVERED — refusing to set turboShipmentStatus to "${canonicalTurboStatus}". Keeping as "delivered".`);
    canonicalTurboStatus = 'delivered';
    orderStatus = 'DELIVERED';
    paymentStatus = 'COMPLETED';
  }

  const EXISTING_RETURN_TURBO_STATUSES = new Set([
    'returned_to_company', 'returned_received', 'returned_missing', 'returned_destroyed', 'returned_to_customer',
  ]);
  const RETURN_DOWNGRADE_STATUSES = new Set(['processing', 'turbo_sent', 'turbo_saved', 'created', 'incomplete']);
  const existingTurboLower = String(existingOrder.turboShipmentStatus || '').toLowerCase();
  if (
    (existingOrder.status === 'RETURNED' || EXISTING_RETURN_TURBO_STATUSES.has(existingTurboLower)) &&
    RETURN_DOWNGRADE_STATUSES.has(canonicalTurboStatus)
  ) {
    console.warn(`🔒 [TURBO-SYNC] PROTECTED: Order ${existingOrder.orderNumber} is already returned ("${existingTurboLower || existingOrder.status}") — refusing downgrade to "${canonicalTurboStatus}".`);
    return {
      success: true,
      skipped: true,
      reason: 'RETURN_DOWNGRADE_PROTECTED',
      turboStatus: existingOrder.turboShipmentStatus,
      orderStatus: existingOrder.status,
      paymentStatus: existingOrder.paymentStatus,
    };
  }

  // 🚚 DELIVERED WEBHOOK RESOLUTION: إذا وصلت حالة تسليم مؤكدة من شركة الشحن
  // ⚠️ حالة REMITTED هي تاريخ التسوية المالية وليس تاريخ التسليم للعميل؛ وكذلك أي backfill
  // عبر الـ polling لطلب قديم (> 7 أيام) بدون delivered_at صريح من تيربو لا نصنع له new Date()
  // حتى لا يتضخم متوسط زمن التسليم في التقرير.
  const isDeliveredFromTurbo = canonicalTurboStatus === 'delivered' || canonicalTurboStatus === 'remitted' || orderStatus === 'DELIVERED';
  const explicitCarrierDeliveryDate = extractCarrierDeliveryDate(payload);
  const isRemittedSync = canonicalTurboStatus === 'remitted';
  const orderAgeMs = existingOrder.createdAt
    ? (Date.now() - new Date(existingOrder.createdAt).getTime())
    : 0;
  const isLikelyBackfillDelivery = isRemittedSync || (!isWebhookPayload && orderAgeMs > 7 * 24 * 60 * 60 * 1000);
  const resolvedDeliveryDate = isDeliveredFromTurbo
    ? (explicitCarrierDeliveryDate || existingOrder.deliveredAt || (isLikelyBackfillDelivery ? null : new Date()))
    : null;

  // إذا كان الأوردر مسجلاً كـ EXCHANGED وتم تسليمه فعلياً، نعيد حالته لـ DELIVERED مع توثيق التسليم
  const isExchangedDeliveredRecovery = existingOrder.status === 'EXCHANGED' && isDeliveredFromTurbo;
  if (isExchangedDeliveredRecovery) {
    console.log(`🔄 [TURBO-SYNC] Exchanged order ${existingOrder.orderNumber} confirmed DELIVERED by carrier — restoring DELIVERED status and timeline.`);
    orderStatus = 'DELIVERED';
    paymentStatus = 'COMPLETED';
  }

  const isTurboIncompleteSync =
    rawStatusStr.includes('incomplet') ||
    locationText.includes('غير مكتمل');

  let mergedOrderMetaJson;
  if (isTurboIncompleteSync) {
    let existingOrderMeta = {};
    try {
      existingOrderMeta = existingOrder.metadata
        ? (typeof existingOrder.metadata === 'object' ? existingOrder.metadata : JSON.parse(existingOrder.metadata))
        : {};
    } catch (_) {}
    mergedOrderMetaJson = JSON.stringify({
      ...existingOrderMeta,
      turboAreaResolution: {
        ...(existingOrderMeta.turboAreaResolution || {}),
        status: 'needs_details',
        reason: 'TURBO_INCOMPLETED_SYNC',
        message: 'الشحنة بحالة غير مكتملة في تربو — يرجى مراجعة المنطقة',
        checkedAt: new Date().toISOString(),
      },
    });
  }

  const updateData = {
    turboShipmentStatus: canonicalTurboStatus,
    turboMetadata: JSON.stringify(turboMetaObj),
    ...(mergedOrderMetaJson ? { metadata: mergedOrderMetaJson } : {}),
    ...(resolvedDeliveryDate && !existingOrder.deliveredAt ? { deliveredAt: resolvedDeliveryDate } : {}),
    turboCaptainName: payload.captain_name || payload.captain || null,
    turboCaptainPhone: payload.captain_number1 || null,
    turboBranchName: payload.branch_name || payload.branch || null,
    turboBranchPhone: payload.branch_number1 || null,
    turboDelayReason: payload.delay_reason || null,
    turboReturnReason: payload.return_reason || payload.return_status_text || null,
    turboExpectedBranch: payload.expected_branch || null,
    updatedAt: new Date()
  };

  const rawIncomingOrderTracking = payload.order_number ? String(payload.order_number).trim() : '';
  const incomingOrderTracking = rawIncomingOrderTracking && !isPhoneLikeTrackingValue(rawIncomingOrderTracking, existingOrder)
    ? rawIncomingOrderTracking
    : '';
  const existingOrderIsReturn = isReturnOrderNumber(existingOrder.orderNumber);
  if (
    incomingOrderTracking &&
    !/R$/i.test(incomingOrderTracking) &&
    !existingOrderIsReturn &&
    incomingOrderTracking !== String(existingOrder.turboTrackingNumber || '')
  ) {
    updateData.turboTrackingNumber = incomingOrderTracking;
    updateData.turboShipmentId = incomingOrderTracking;
  }

  // 🛡️ PRODUCTION-FIX (custom-status-enum): حالة التعيين ممكن تكون حالة مخصصة مش في الـ enum
  // (مثال حقيقي: تعيين swan `delayed → DELAYED-WITH-CAPTAIN`). بنحلّها عبر mapsToSystem:
  // نخزّن القيمة الصالحة في order.status، ونحتفظ بالكود المخصص (orderStatus) للإشعار.
  // 🛡️ PRODUCTION-FIX (turbo-custom-gate): بوابة statusChanged كانت بتقارن الـ enum بس —
  // لو الطلب واقف بالفعل في قيمة الـ mapping (SHIPPED) والمابينج لحالة مخصصة
  // (WITH_THE_CAPTAIN)، كانت البوابة false والمسار كله بيتخطى: الحالة المخصصة
  // عمرها ما تتطبق من التربو. القياس بقى على "الحالة الفعلية" (الكود المخصص).
  let storedOrderStatus = null;
  let statusChanged = false;
  let turboRequestedCustom = null;
  if (orderStatus) {
    const resolved = await resolveOrderStatusForStorage(prisma, companyId, orderStatus);
    storedOrderStatus = resolved.stored;
    if (storedOrderStatus) {
      updateData.status = storedOrderStatus;
      turboRequestedCustom = resolved.notify !== storedOrderStatus ? resolved.notify : null;
    } else {
      console.warn(`⚠️ [TURBO-SYNC] Skipping un-storable OrderStatus "${orderStatus}" for ${existingOrder.orderNumber} (not in enum and no valid mapsToSystem) — turbo fields updated, order status unchanged.`);
    }
    const currentCustomCode = existingOrder.customStatusCode
      ? String(existingOrder.customStatusCode).toUpperCase()
      : null;
    statusChanged = Boolean(storedOrderStatus) && (
      storedOrderStatus !== existingOrder.status ||
      (turboRequestedCustom && currentCustomCode !== turboRequestedCustom)
    );
  }

  if (paymentStatus && canApplyMappedPaymentStatus(existingOrder.paymentStatus, paymentStatus)) {
    updateData.paymentStatus = paymentStatus;
  }

  // 🚨 PRODUCTION-FIX (turbo-notification-gap): قبل التحديث المباشر لحقول تربو،
  // مرّر تغيير حالة الطلب عبر orderService.updateOrderStatus — لأنه المسار الوحيد
  // اللي بيكتب statusHistory وبيبعث إشعار WhatsApp (sendOrderStatusNotification) وبيشغّل
  // side-effects (كاش باك/ولاء عند DELIVERED، إرجاع عند RETURNED...). كان السينك القديم
  // بيعدّل order.status مباشرة في الـ DB من غير أي إشعار — فالأوردرات اللي بتتحرك تلقائياً
  // من تربو (webhook / sync-status / refresh) كانت بتفضل من غير رسالة للعميل.
  // ملاحظة: updateOrderStatus بيجيب الطلب تاني بكل العلاقات (customer/orderItems) وبيشغّل
  // الإشعار في الخلفية (fire-and-forget) + بيخصم الـ dedup — فيتماشى مع مسار الزرار اليدوي.
  // نمرّر له الكود الأصلي (orderStatus) — وهو هيحلّ mapsToSystem ويتأكد إن storage صالح.
  const effectiveCompanyId = companyId || existingOrder.companyId;
  const turboReason = payload.return_reason || payload.return_status_text || payload.delay_reason;
  const statusLabel = getTurboStatusLabelAr(canonicalTurboStatus);
  const noteText = turboReason
    ? `${turboReason} (تحديث تلقائي من تربو${statusLabel ? ` - ${statusLabel}` : ''})`
    : (isExchangedDeliveredRecovery
      ? `تم التسليم للكابتن ${payload.captain_name || payload.captain || updateData.turboCaptainName || ''} (تحديث تلقائي من تربو بعد الاستبدال)`
      : (statusLabel ? `تحديث تلقائي من تربو (${statusLabel})` : 'تحديث تلقائي من تربو'));

  if (statusChanged) {
    try {
      await orderService.updateOrderStatus(
        existingOrder.orderNumber,
        effectiveCompanyId,
        orderStatus,
        noteText,
        'SYSTEM',
        'Turbo Sync',
        null,
        true,
        {
          skipCallAttemptGuard: true,
          skipTransitionValidation: true,
          source: isWebhookPayload ? 'turbo_webhook' : 'turbo_poll',
          skipAutoDeliveredAt: Boolean(isDeliveredFromTurbo && !explicitCarrierDeliveryDate && isLikelyBackfillDelivery),
          ...(explicitCarrierDeliveryDate ? { deliveredAt: explicitCarrierDeliveryDate } : {}),
        }
      );
      // 🛡️ PRODUCTION-FIX (turbo-custom-wipe): المسار الموحد كتب status +
      // customStatusCode بالفعل — لو سيبنا updateData.status هنا، التحديث المباشر
      // الجاي كان بيمسح الكود المخصص اللي لسه اتكتب. نشيل status من ال payload.
      delete updateData.status;
      console.log(`✅ [TURBO-SYNC] Order ${existingOrder.orderNumber} status -> ${storedOrderStatus} (custom "${turboRequestedCustom || orderStatus}") via orderService (notification + history).`);
    } catch (statusErr) {
      console.warn(`⚠️ [TURBO-SYNC] Status update via orderService failed for ${existingOrder.orderNumber}:`, statusErr.message);
      // fallback: التحديث المباشر هياخد updateData.status + يمسح الكود المخصص القديم
    }
  }

  await safeQuery(async () => {
    return prisma.$transaction(async (tx) => {
      // 1. Update Order
      const finalStatusToSet = isExchangedDeliveredRecovery
        ? 'DELIVERED'
        : (updateData.status || undefined);

      const updatedOrder = await tx.order.update({
        where: { id: existingOrder.id },
        data: {
          ...updateData,
          ...(finalStatusToSet ? { status: finalStatusToSet } : {}),
          ...(isDeliveredFromTurbo && !existingOrder.deliveredAt && resolvedDeliveryDate ? { deliveredAt: resolvedDeliveryDate } : {}),
          // 🛡️ PRODUCTION-FIX (custom-status-persist): المسار الاحتياطي المباشر لما
          // يغيّر status (بعد فشل مسار orderService) لازم يمسح أي كود مخصص قديم —
          // وإلا الطلب هيفضل يعرض الحالة المخصصة الميتة بعد ما الحالة الفعلية اتغيرت.
          ...((finalStatusToSet && finalStatusToSet !== existingOrder.status)
            ? { customStatusCode: null }
            : {}),
        }
      });

      // 🛡️ إذا تم استرداد أوردر استبدال أو تعذر تسجيل التاريخ من orderService، نسجّل الحدث في التايم لاين
      if (isExchangedDeliveredRecovery || (statusChanged && updateData.status)) {
        try {
          const recentHistory = await tx.orderStatusHistory.findFirst({
            where: {
              orderId: existingOrder.id,
              status: storedOrderStatus || 'DELIVERED',
              createdAt: { gte: new Date(Date.now() - 60000) }
            }
          });
          if (!recentHistory) {
            await tx.orderStatusHistory.create({
              data: {
                orderId: existingOrder.id,
                status: storedOrderStatus || 'DELIVERED',
                oldStatus: existingOrder.status,
                changedBy: 'SYSTEM',
                userName: 'Turbo Sync',
                reason: noteText,
                providerKey: 'TURBO'
              }
            });
          }
        } catch (histErr) {
          console.warn('⚠️ [TURBO-SYNC] Failed to write fallback statusHistory:', histErr.message);
        }

        try {
          const { logOrderEvent, ORDER_EVENT_ACTIONS } = require('./orderEventLogger');
          await logOrderEvent({
            prisma: tx,
            companyId: existingOrder.companyId,
            orderId: existingOrder.id,
            orderNumber: existingOrder.orderNumber,
            action: ORDER_EVENT_ACTIONS.ORDER_UPDATED,
            userId: null,
            actorId: 'SYSTEM',
            userName: 'Turbo Webhook',
            description: `تحديث حالة الشحن إلى تم التسليم للكابتن ${payload.captain_name || payload.captain || updateData.turboCaptainName || ''}`,
            metadata: {
              source: 'turbo_webhook',
              canonicalTurboStatus,
              captainName: payload.captain_name || payload.captain || updateData.turboCaptainName,
              before: { status: existingOrder.status, turboShipmentStatus: existingOrder.turboShipmentStatus },
              after: { status: storedOrderStatus || 'DELIVERED', turboShipmentStatus: canonicalTurboStatus, deliveredAt: updateData.deliveredAt || resolvedDeliveryDate }
            }
          });
        } catch (evErr) {
          console.warn('⚠️ [TURBO-SYNC] Failed to log order event:', evErr.message);
        }
      }

      // 2. Dual-Table Sync: Update or Create Shipment in same transaction
      const rawTrackingCandidate = updateData.turboTrackingNumber || existingOrder.turboTrackingNumber || null;
      const rawShipmentIdCandidate = updateData.turboShipmentId || existingOrder.turboShipmentId || payload.code || null;
      const trackingToSet = sanitizeTurboTrackingNumber(rawTrackingCandidate, rawShipmentIdCandidate, existingOrder) || null;
      const shipmentIdToSet = sanitizeTurboTrackingNumber(rawShipmentIdCandidate, rawTrackingCandidate, existingOrder) || null;

      // Serialize concurrent syncs (webhook + scheduler) for the same order so
      // findFirst→create can never produce two identical shipment rows.
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${String(existingOrder.id)}))`.catch(() => {});
      }

      // Match ONLY this order's shipment row (never steal another order's row by tracking number).
      const existingShipment = await tx.shipment.findFirst({
        where: {
          companyId: existingOrder.companyId,
          orderId: existingOrder.id,
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          status: true,
          shippingCompanyId: true,
          codAmount: true,
          collectedAmount: true,
          collectedAt: true,
          metadata: true,
          carrierType: true,
        }
      });

      const existingShipmentCarrier = String(existingShipment?.carrierType || '').toUpperCase();
      const canUpdateExistingShipment = !existingShipmentCarrier || existingShipmentCarrier === 'TURBO';

      const needsTurboCarrier =
        (!existingShipment && Boolean(trackingToSet || shipmentIdToSet)) ||
        (Boolean(existingShipment) && canUpdateExistingShipment && !existingShipment.shippingCompanyId);
      const turboCarrier = (needsTurboCarrier && typeof tx.shippingCompany?.findFirst === 'function')
        ? {
            id: (await unmarkedOrderCarrierIds(tx, existingOrder.companyId, {
              where: { companyId: existingOrder.companyId, providerKey: 'TURBO' },
              select: { id: true }
            }))(existingOrder)
          }
        : null;

      const deliveredCodAmount = isDeliveredFromTurbo
        ? calculateDeliveredOrderCodAmount(existingOrder)
        : null;
      const expectedCodAmount = isDeliveredFromTurbo
        ? deliveredCodAmount
        : calculateCollectableCodAmount(existingOrder);

      let syncedShipmentId = existingShipment?.id || null;
      const previousShipmentStatus = existingShipment?.status || null;

      if (existingShipment && canUpdateExistingShipment) {
        let mergedShipmentMeta = {};
        try {
          if (existingShipment.metadata) {
            mergedShipmentMeta = typeof existingShipment.metadata === 'object'
              ? existingShipment.metadata
              : JSON.parse(existingShipment.metadata);
          }
        } catch (_) {}
        mergedShipmentMeta = { ...mergedShipmentMeta, ...turboMetaObj };

        const deliveryFill = isDeliveredFromTurbo
          ? {
              ...(!existingShipment.collectedAt && resolvedDeliveryDate ? { collectedAt: resolvedDeliveryDate } : {}),
              ...(existingShipment.collectedAmount === null
                ? {
                    collectedAmount: existingShipment.codAmount !== null && existingShipment.codAmount !== undefined
                      ? existingShipment.codAmount
                      : deliveredCodAmount,
                  }
                : {}),
            }
          : {};

        await tx.shipment.update({
          where: { id: existingShipment.id },
          data: {
            ...(!existingShipment.shippingCompanyId && turboCarrier?.id ? { shippingCompanyId: turboCarrier.id } : {}),
            ...(existingShipment.codAmount === null ? { codAmount: expectedCodAmount } : {}),
            ...deliveryFill,
            status: canonicalTurboStatus,
            ...(trackingToSet ? { trackingNumber: String(trackingToSet) } : {}),
            ...(shipmentIdToSet ? { externalShipmentId: String(shipmentIdToSet) } : {}),
            metadata: JSON.stringify(mergedShipmentMeta),
            updatedAt: new Date()
          }
        });
      } else if (!existingShipment && (trackingToSet || shipmentIdToSet)) {
        const createdShipment = await tx.shipment.create({
          data: {
            companyId: existingOrder.companyId,
            orderId: existingOrder.id,
            shippingCompanyId: turboCarrier?.id || null,
            carrierType: 'TURBO',
            status: canonicalTurboStatus,
            trackingNumber: trackingToSet ? String(trackingToSet) : null,
            externalShipmentId: shipmentIdToSet ? String(shipmentIdToSet) : null,
            codAmount: expectedCodAmount,
            ...(isDeliveredFromTurbo
              ? {
                  collectedAmount: deliveredCodAmount,
                  ...(resolvedDeliveryDate ? { collectedAt: resolvedDeliveryDate } : {}),
                }
              : {}),
            destinationGovernorate: existingOrder.governorate || null,
            destinationCity: existingOrder.city || null,
            destinationAddress: existingOrder.customerAddress || existingOrder.shippingAddress || null,
            cost: existingOrder.shipping !== null && existingOrder.shipping !== undefined ? Number(existingOrder.shipping) : null,
            currency: existingOrder.currency || 'EGP',
            metadata: JSON.stringify(turboMetaObj)
          }
        });
        syncedShipmentId = createdShipment?.id || null;
      }

      if (
        syncedShipmentId &&
        (!existingShipment || canUpdateExistingShipment) &&
        typeof tx.shipmentEvent?.create === 'function' &&
        String(previousShipmentStatus || '').toUpperCase() !== String(canonicalTurboStatus || '').toUpperCase()
      ) {
        await recordShipmentEvent(tx, {
          companyId: existingOrder.companyId,
          shipmentId: syncedShipmentId,
          fromStatus: previousShipmentStatus,
          toStatus: String(canonicalTurboStatus || '').toUpperCase(),
          notes: noteText,
          actorType: 'SYSTEM',
          actorName: 'Turbo Sync',
          metadata: {
            providerKey: 'TURBO',
            rawStatus,
            source: isWebhookPayload ? 'webhook' : 'poll',
            hasCarrierDeliveryDate: Boolean(explicitCarrierDeliveryDate),
            deliveryDateEstimated: Boolean(isDeliveredFromTurbo && !explicitCarrierDeliveryDate && isLikelyBackfillDelivery),
            ...(explicitCarrierDeliveryDate ? { deliveryTimestamp: explicitCarrierDeliveryDate.toISOString() } : {}),
          },
        }).catch((evErr) => {
          console.warn('⚠️ [TURBO-SYNC] ShipmentEvent write warning:', evErr.message);
        });
      }

      // 3. Sync to twin guest order if exists
      if (existingOrder.orderNumber) {
        await tx.guestOrder.updateMany({
          where: { orderNumber: existingOrder.orderNumber, companyId: existingOrder.companyId },
          data: {
            turboShipmentStatus: canonicalTurboStatus,
            turboMetadata: JSON.stringify(turboMetaObj),
            turboCaptainName: updateData.turboCaptainName,
            turboCaptainPhone: updateData.turboCaptainPhone,
            turboBranchName: updateData.turboBranchName,
            turboBranchPhone: updateData.turboBranchPhone,
            turboDelayReason: updateData.turboDelayReason,
            turboReturnReason: updateData.turboReturnReason,
            turboExpectedBranch: updateData.turboExpectedBranch,
            ...(updateData.turboTrackingNumber ? { turboTrackingNumber: updateData.turboTrackingNumber, turboShipmentId: updateData.turboShipmentId } : {}),
            ...(updateData.status ? { status: updateData.status } : {})
          }
        }).catch(e => console.warn('⚠️ [TURBO-SYNC] Guest twin sync warning:', e.message));
      }

      return updatedOrder;
    });
  }, 3);

  console.log(`✅ [TURBO-SYNC] Updated Order ${existingOrder.orderNumber}: turboStatus="${canonicalTurboStatus}", status="${updateData.status || existingOrder.status}", paymentStatus="${updateData.paymentStatus || existingOrder.paymentStatus}"`);

  // Emit Socket.IO
  emitSocketEvent(existingOrder.companyId, {
    orderNumber: existingOrder.orderNumber,
    orderId: existingOrder.id,
    status: canonicalTurboStatus,
    rawStatus,
    systemOrderStatus: updateData.status || existingOrder.status,
    systemPaymentStatus: updateData.paymentStatus || existingOrder.paymentStatus,
    isGuestOrder: false,
    timestamp: new Date().toISOString(),
    data: payload
  });

  return {
    success: true,
    isGuestOrder: false,
    turboStatus: canonicalTurboStatus,
    orderStatus: updateData.status || existingOrder.status,
    paymentStatus: updateData.paymentStatus || existingOrder.paymentStatus
  };
}

function emitSocketEvent(companyId, eventData) {
  try {
    const socketService = require('./socketService');
    const io = socketService.getIO();
    if (io && companyId) {
      const roomName = `company_${companyId}`;
      io.to(roomName).emit('turbo_shipment_update', eventData);
      console.log(`📡 [TURBO-SYNC] Socket event emitted to room ${roomName}`);
    }
  } catch (err) {
    console.warn('⚠️ [TURBO-SYNC] Failed emitting socket event:', err.message);
  }
}

module.exports = {
  syncTurboStatusToOrder,
  getCompanyTurboMapping,
  getPartialReturnCode,
  isReturnOrderNumber,
  stripReturnSuffix
};
