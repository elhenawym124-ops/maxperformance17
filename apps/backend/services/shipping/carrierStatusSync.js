/**
 * Unified Carrier Status Sync Funnel
 * مسار واحد لتطبيق حالات شركات الشحن القادمة من الويب هوك أو من السحب الدوري.
 *
 * لماذا: كل شركة كانت بتحدّث الشحنة والطلب بطريقتها (بعضها لا يحدّث الطلب أصلاً،
 * وأغلبها يتخطى orderService فلا يصل إشعار للعميل ولا يُكتب ShipmentEvent).
 * هنا نضمن: حارس نهائي (منع الرجوع) + منع التكرار + سجل الشحنة + مزامنة الطلب
 * عبر orderService.updateOrderStatus (الإشعار + statusHistory + deliveredAt).
 */

const { getSharedPrismaClient, safeQuery } = require('../sharedDatabase');
const { recordShipmentEvent } = require('./shipmentEventService');
const {
  PAYMENT_STATUSES,
  loadCarrierStatusMappingState,
  resolveCustomCarrierRule,
  canApplyMappedPaymentStatus,
} = require('./carrierStatusMappingService');

// ترتيب المراحل — يمنع push متأخر من إرجاع الشحنة لمرحلة أدنى
const STATUS_RANK = {
  PENDING: 0,
  CREATED: 0,
  TURBO_SENT: 0,
  PICKED_UP: 1,
  SHIPPED: 1,
  IN_TRANSIT: 1,
  TURBO_SAVED: 1,
  OUT_FOR_DELIVERY: 2,
  DELIVERED: 3,
};

const TERMINAL_STATUSES = [
  'DELIVERED',
  'RETURNED',
  'RETURNED_AT_COMPANY',
  'RETURNED_RECEIVED',
  'RETURNED_DAMAGED',
  'RETURNED_LOST',
  'RETURNED_TO_COMPANY',
  'RETURNED_TO_CUSTOMER',
  'CANCELLED',
  'LOST',
  'REFUNDED',
];

// حالة الطلب المقابلة (null = لا تغيّر حالة الطلب)
const SHIPMENT_TO_ORDER_STATUS = {
  DELIVERED: 'DELIVERED',
  PARTIALLY_DELIVERED: 'DELIVERED',
  OUT_FOR_DELIVERY: 'SHIPPED',
  SHIPPED: 'SHIPPED',
  IN_TRANSIT: 'SHIPPED',
  PICKED_UP: 'SHIPPED',
  RETURNED: 'RETURNED',
  RETURNED_AT_COMPANY: 'RETURNED',
  RETURNED_RECEIVED: 'RETURNED',
  RETURNED_DAMAGED: 'RETURNED',
  RETURNED_LOST: 'RETURNED',
  RETURNED_TO_COMPANY: 'RETURNED',
  RETURNED_TO_CUSTOMER: 'RETURNED',
  CANCELLED: 'CANCELLED',
};

const rank = (status) => {
  const key = String(status || '').toUpperCase();
  return Object.prototype.hasOwnProperty.call(STATUS_RANK, key) ? STATUS_RANK[key] : -1;
};

const isTerminal = (status) =>
  TERMINAL_STATUSES.includes(String(status || '').toUpperCase());

const safeParse = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value) || {};
  } catch {
    return {};
  }
};

/**
 * هل نطبّق الانتقال؟
 * - مكرر: نفس الحالة → لا شيء
 * - نهائية: DELIVERED/RETURNED/CANCELLED لا ترجع لحالة مفتوحة
 * - رجوع للخلف (OUT_FOR_DELIVERY ← SHIPPED) → مرفوض
 */
function decideTransition(currentStatus, nextStatus) {
  const current = String(currentStatus || '').toUpperCase();
  const next = String(nextStatus || '').toUpperCase();

  if (!next) return { apply: false, reason: 'EMPTY_STATUS' };
  if (current === next) return { apply: false, reason: 'DUPLICATE' };

  if (isTerminal(current) && !isTerminal(next)) {
    return { apply: false, reason: 'TERMINAL_GUARD' };
  }

  const currentRank = rank(current);
  const nextRank = rank(next);
  if (currentRank >= 0 && nextRank >= 0 && nextRank < currentRank) {
    return { apply: false, reason: 'DOWNGRADE_GUARD' };
  }

  return { apply: true };
}

/**
 * تطبيق حالة جديدة على الشحنة + الطلب.
 *
 * @param {Object} params
 * @param {string} params.providerKey  TURBO | BOSTA | LG_EXPRESS | HASHTAG | QP_EXPRESS | MAXP_NETWORK
 * @param {string} [params.shipmentId] معرّف الشحنة (أو مرّر الكائن في shipment)
 * @param {Object} [params.shipment]   كائن الشحنة إن كان محمّلاً بالكامل
 * @param {string} params.status       حالة الشحنة النهائية بعد الـ mapping (MaxP status)
 * @param {string|null} [params.orderStatus] حالة الطلب (افتراضي: تُشتق من status؛ null = لا تغيّر)
 * @param {string} [params.source]     webhook | poll | manual
 * @param {string} [params.notes]      نص يظهر في السجل
 * @param {Object} [params.payload]    الحمولة الخام (تُخزّن في metadata)
 * @param {string} [params.companyId]  للتأمين عندما لا تحمل الشحنة companyId
 * @param {boolean} [params.force]     تجاهل الحارس (إعادة تشغيل يدوية)
 * @param {boolean} [params.skipOrderSync]
 */
async function applyCarrierStatus(params = {}, prismaClient = null) {
  const {
    providerKey,
    shipmentId,
    shipment,
    status,
    orderStatus,
    source = 'webhook',
    notes,
    payload,
    companyId,
    force = false,
    skipOrderSync = false,
  } = params;

  if (!providerKey) throw new Error('applyCarrierStatus: providerKey مطلوب');
  if (!status) throw new Error('applyCarrierStatus: status مطلوب');

  const prisma = prismaClient || getSharedPrismaClient();

  let record = shipment || null;
  if (!record) {
    if (!shipmentId) throw new Error('applyCarrierStatus: shipmentId أو shipment مطلوب');
    record = await safeQuery(
      () => prisma.shipment.findFirst({
        where: { id: String(shipmentId) },
        include: { order: true },
      }),
      2,
    );
  }

  if (!record) return { changed: false, reason: 'SHIPMENT_NOT_FOUND' };

  const effectiveCompanyId = record.companyId || companyId || null;
  const nextStatus = String(status).toUpperCase();
  const currentStatus = String(record.status || '').toUpperCase();
  const mappingState = await loadCarrierStatusMappingState({
    prisma,
    companyId: effectiveCompanyId,
    providerKey,
    shippingCompanyId: record.shippingCompanyId || null,
  }).catch((error) => {
    console.warn('⚠️ [CARRIER-SYNC] Status mapping lookup warning:', error.message);
    return null;
  });
  const customRule = resolveCustomCarrierRule(mappingState, nextStatus);

  const decision = force ? { apply: true } : decideTransition(currentStatus, nextStatus);
  if (!decision.apply) {
    // A repeated carrier event may be the retry after a previous attempt updated
    // the shipment but failed to apply the merchant mapping to the order. Retry
    // the mapping on a duplicate event when this carrier has a custom policy.
    if (!(decision.reason === 'DUPLICATE' && mappingState?.customized)) {
      return { changed: false, reason: decision.reason, shipment: record };
    }
  }
  const isDuplicate = !decision.apply;
  let updatedShipment = record;

  if (!isDuplicate) {
    const metadata = safeParse(record.metadata);
    metadata.providerStatus = nextStatus;
    metadata.carrierStatusSync = {
      providerKey,
      source,
      at: new Date().toISOString(),
    };
    if (payload !== undefined && payload !== null) {
      metadata.providerResponse = payload;
    }

    const shipmentData = {
      status: nextStatus,
      carrierType: providerKey,
      metadata: JSON.stringify(metadata),
    };

    // التحصيل يُسجّل عند التسليم (لو الشحنة COD ولم يُسجّل قبل ذلك)
    if (nextStatus === 'DELIVERED') {
      if (!record.collectedAt) shipmentData.collectedAt = new Date();
      if (record.codAmount !== null && record.codAmount !== undefined && record.collectedAmount === null) {
        shipmentData.collectedAmount = record.codAmount;
      }
    }

    updatedShipment = await prisma.shipment.update({
      where: { id: record.id },
      data: shipmentData,
    });

    if (effectiveCompanyId) {
      await recordShipmentEvent(prisma, {
        companyId: effectiveCompanyId,
        shipmentId: record.id,
        fromStatus: record.status || null,
        toStatus: nextStatus,
        notes: notes || `تحديث الحالة من ${providerKey} (${source})`,
        actorType: 'SYSTEM',
        metadata: { providerKey, source },
      }).catch((eventErr) => {
        console.warn('⚠️ [CARRIER-SYNC] Shipment event warning:', eventErr.message);
      });
    }
  }

  let orderResult = null;
  const targetOrderStatus = customRule
    ? customRule.orderStatus ?? null
    : orderStatus === undefined
      ? (SHIPMENT_TO_ORDER_STATUS[nextStatus] || null)
      : orderStatus;
  const mappedPaymentStatus = String(customRule?.paymentStatus || '').toUpperCase();
  const targetPaymentStatus = PAYMENT_STATUSES.has(mappedPaymentStatus) ? mappedPaymentStatus : null;

  if (!skipOrderSync && record.orderId && (targetOrderStatus || targetPaymentStatus)) {
    let order = null;
    try {
      order = await safeQuery(
        () => prisma.order.findFirst({
          where: { id: record.orderId },
          select: { id: true, orderNumber: true, companyId: true, paymentStatus: true },
        }),
        2,
      );
    } catch (orderErr) {
      console.warn('⚠️ [CARRIER-SYNC] Order sync warning:', orderErr.message);
    }

    if (order && targetOrderStatus && order.orderNumber && order.companyId) {
      try {
        const orderService = require('../orderService');
        orderResult = await orderService.updateOrderStatus(
          order.orderNumber,
          order.companyId,
          targetOrderStatus,
          notes || `تحديث تلقائي من ${providerKey} (${nextStatus})`,
          'SYSTEM',
          `${providerKey} Sync`,
          null,
          true,
          {
            skipCallAttemptGuard: true,
            skipTransitionValidation: true,
            source: `${String(providerKey).toLowerCase()}_${source}`,
          },
        );
      } catch (orderErr) {
        console.warn('⚠️ [CARRIER-SYNC] Order sync warning:', orderErr.message);
      }
    }

    if (order && targetPaymentStatus && canApplyMappedPaymentStatus(order.paymentStatus, targetPaymentStatus)) {
      const previousPaymentStatus = order.paymentStatus || null;
      try {
        await prisma.order.update({
          where: { id: order.id },
          data: { paymentStatus: targetPaymentStatus },
        });
        try {
          const { logOrderEvent, ORDER_EVENT_ACTIONS } = require('../orderEventLogger');
          await logOrderEvent({
            prisma,
            companyId: order.companyId,
            orderId: order.id,
            orderNumber: order.orderNumber,
            action: ORDER_EVENT_ACTIONS.ORDER_UPDATED,
            userName: `${providerKey} Sync`,
            description: `تحديث حالة الدفع تلقائياً من ${providerKey}: ${previousPaymentStatus || 'بدون حالة'} ← ${targetPaymentStatus}`,
            before: { paymentStatus: previousPaymentStatus },
            after: { paymentStatus: targetPaymentStatus },
            metadata: {
              source: 'carrier_status_mapping',
              providerKey,
              carrierStatus: nextStatus,
            },
          });
        } catch (auditError) {
          console.warn('⚠️ [CARRIER-SYNC] Payment audit warning:', auditError.message);
        }
      } catch (paymentErr) {
        console.warn('⚠️ [CARRIER-SYNC] Payment sync warning:', paymentErr.message);
      }
    }
  }

  return {
    changed: !isDuplicate,
    ...(isDuplicate ? { reason: 'DUPLICATE_MAPPING_RECONCILED' } : {}),
    shipment: updatedShipment,
    order: orderResult,
    fromStatus: record.status,
    toStatus: nextStatus,
  };
}

/**
 * مزامنة حالة محمولة (tracking) لشحنة عبر مزوّد يدعم السحب — تُستخدم في الـ cron.
 * ترجع نتيجة applyCarrierStatus أو سبب التخطي.
 */
async function syncShipmentFromCarrier(trackingFn, params = {}, prismaClient = null) {
  const prisma = prismaClient || getSharedPrismaClient();
  try {
    const tracking = await trackingFn();
    if (!tracking) return { changed: false, reason: 'NO_TRACKING_DATA' };
    const mapped = params.mapTracking ? params.mapTracking(tracking) : null;
    if (!mapped?.status) return { changed: false, reason: 'UNMAPPED_STATUS', tracking };
    return await applyCarrierStatus({ ...params, ...mapped, payload: tracking }, prisma);
  } catch (error) {
    return { changed: false, reason: 'ERROR', error: error.message };
  }
}

module.exports = {
  applyCarrierStatus,
  syncShipmentFromCarrier,
  decideTransition,
  isTerminal,
  SHIPMENT_TO_ORDER_STATUS,
  TERMINAL_STATUSES,
};
