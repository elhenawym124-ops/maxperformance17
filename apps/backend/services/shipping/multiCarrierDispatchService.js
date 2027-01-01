/**
 * Unified multi-carrier bulk dispatch.
 *
 * Sends selected orders to a chosen shipping company. If an order already has
 * an active shipment with another carrier, that shipment is cancelled at the
 * carrier first (or refused with a clear reason) and kept in history as a
 * separate CANCELLED row; the new carrier gets its own Shipment row.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('../sharedDatabase');
const shippingProviderService = require('../shippingProviderService');
const { recordShipmentEvent } = require('./shipmentEventService');
const { acquireDispatchLock, releaseDispatchLock } = require('./shipmentDispatchLock');
const { getCarrierLabel } = require('../../utils/carrierLabels');
const { turboServiceForShipped } = require('../turbo/turboAccounts');

const BLOCKED_ORDER_STATUSES = new Set([
  'DUPLICATE_ORDER',
  'CANCELLED',
  'RETURNED',
  'REFUNDED',
  'TRASH',
  'LOST',
  'DELIVERED',
  'PARTIALLY_DELIVERED',
]);

const SWITCHABLE_SHIPMENT_STATUSES = new Set(['PENDING', 'CREATED', 'TURBO_SENT']);

const STATUS_LABELS_AR = {
  PENDING: 'قيد الانتظار',
  CREATED: 'تم إنشاء البوليصة',
  TURBO_SENT: 'مرسلة لشركة تربو',
  ASSIGNED: 'تم الإسناد',
  PICKED_UP: 'تم الاستلام',
  SHIPPED: 'تم الشحن',
  IN_TRANSIT: 'قيد النقل',
  OUT_FOR_DELIVERY: 'مع مندوب التوصيل',
  DELIVERED: 'تم التسليم',
  PARTIALLY_DELIVERED: 'تسليم جزئي',
  RETURNED: 'مرتجعة',
  RETURNED_AT_COMPANY: 'مرتجعة للشركة',
  CANCELLED: 'ملغاة',
  FAILED: 'فشلت',
  LOST: 'مفقودة',
  REFUNDED: 'مستردة',
  EXCHANGED: 'تم الاستبدال',
};

const statusLabelAr = (status) => STATUS_LABELS_AR[String(status || '').toUpperCase()] || status || 'غير معروفة';

const parseSettings = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const parseMetadata = (raw) => parseSettings(raw);

const isActiveShipment = (shipment) => String(shipment?.status || '').toUpperCase() !== 'CANCELLED';
const hasWaybill = (shipment) => Boolean(shipment?.trackingNumber || shipment?.externalShipmentId);

// Failures where the carrier may have accepted the parcel before its answer was lost.
const AMBIGUOUS_FAILURE =
  /TIMEOUT|TIMED OUT|NETWORK|FETCH FAILED|ECONN|ENOTFOUND|EAI_AGAIN|EPIPE|ABORT|SOCKET|(?:HTTP|STATUS CODE) (?:408|5\d\d)|استجابة غير|[{<]/i;

/** True only when the carrier clearly refused the attempt, so re-sending cannot duplicate a waybill. */
const wasClearlyRejected = (shipment) => {
  if (!SWITCHABLE_SHIPMENT_STATUSES.has(String(shipment.status || '').toUpperCase())) return false;
  const meta = parseMetadata(shipment.metadata);
  const failure = String(meta.providerSkipReason || '').trim();
  if (!failure || String(meta.providerStatus || '').toUpperCase() !== 'SKIPPED') return false;
  if (meta.reconcileReason && String(meta.reconcileReason).trim() !== failure) return false;
  return !AMBIGUOUS_FAILURE.test(failure);
};

const buildLocalTracking = () =>
  `TRK-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

const providerFailureToArabic = (reason, carrierName) => {
  const raw = String(reason || '').trim();
  if (!raw) return `تعذر إنشاء الشحنة عند ${carrierName}`;
  if (/MISSING_API_KEY|NOT_CONFIGURED|API_KEY/i.test(raw)) return `بيانات اعتماد ${carrierName} غير مكتملة`;
  if (/VALIDATION_FAILED/i.test(raw)) return `بيانات الطلب ناقصة لدى ${carrierName}: ${raw.replace(/^VALIDATION_FAILED:?\s*/i, '')}`;
  if (raw.startsWith('AREA_UNRESOLVED:')) return raw.replace(/^AREA_UNRESOLVED:\s*/, '');
  if (/SKIPPED|AUTO_CREATE/i.test(raw)) return `إنشاء الشحنات غير متاح لـ ${carrierName} (${raw})`;
  return raw;
};

/**
 * Cancel the existing shipment at its provider (or locally when it never left).
 * @returns {Promise<{ok: boolean, mode?: 'provider'|'local', error?: string, code?: string}>}
 */
async function cancelShipmentForSwitch(prisma, { companyId, shipment, reason }) {
  const status = String(shipment.status || 'PENDING').toUpperCase();
  if (!SWITCHABLE_SHIPMENT_STATUSES.has(status)) {
    return {
      ok: false,
      code: 'SHIPMENT_ALREADY_PICKED_UP',
      error: `الشحنة الحالية في مرحلة «${statusLabelAr(status)}» ولا يمكن تحويلها لشركة أخرى.`,
    };
  }
  return cancelAtProvider(prisma, { companyId, shipment, reason });
}

/** The carrier part alone, for callers with their own idea of which shipments may be cancelled. */
async function cancelAtProvider(prisma, { companyId, shipment, reason }) {
  let carrier = shipment.shippingCompany || null;
  if (!carrier && shipment.shippingCompanyId) {
    carrier = await prisma.shippingCompany.findFirst({ where: { id: shipment.shippingCompanyId, companyId } });
  }
  if (!carrier && shipment.carrierType) {
    carrier = await prisma.shippingCompany.findFirst({
      where: { companyId, providerKey: shipment.carrierType },
      orderBy: { createdAt: 'asc' },
    });
  }

  const rawProviderKey = carrier?.providerKey || shipment.carrierType || 'MANUAL';
  const providerKey = shippingProviderService.normalizeProviderKey(rawProviderKey, carrier || {});
  const integrationMode = shippingProviderService.normalizeIntegrationMode(carrier?.integrationMode, providerKey);
  const settings = shippingProviderService.normalizeSettings(carrier?.settings, providerKey, integrationMode);
  const hasExternalReference = Boolean(shipment.externalShipmentId || shipment.trackingNumber);

  // Manual / demo shipments, and rows that were never dispatched, can be cancelled locally.
  if (!hasExternalReference || integrationMode === 'MANUAL' || integrationMode === 'DEMO') {
    return { ok: true, mode: 'local' };
  }

  const carrierName = carrier?.name || getCarrierLabel(providerKey, rawProviderKey);
  const reference = shipment.externalShipmentId || shipment.trackingNumber;
  const order = shipment.order || null;

  try {
    if (providerKey === 'TURBO') {
      const TurboService = require('../turboService');
      const company = await prisma.company.findUnique({ where: { id: companyId }, select: { turboApiKey: true } });
      const apiKey = settings.apiKey || carrier?.apiKey || company?.turboApiKey;
      if (!apiKey) return { ok: false, code: 'MISSING_CREDENTIALS', error: `مفتاح API الخاص بـ ${carrierName} غير مضبوط، تعذر إلغاء الشحنة الحالية.` };
      const service = await turboServiceForShipped(prisma, { companyId, apiKey, TurboService, shipment, order });
      const result = await service.cancelShipment(shipment.trackingNumber || shipment.externalShipmentId, reason || 'تحويل الطلب لشركة شحن أخرى');
      if (result && result.success === false) {
        if (result.code) return { ok: false, code: result.code, error: result.message };
        return { ok: false, code: 'PROVIDER_CANCEL_FAILED', error: `رفضت ${carrierName} إلغاء الشحنة: ${result.message || result.error || result.error_msg || ''}` };
      }
      return { ok: true, mode: 'provider' };
    }

    if (providerKey === 'BOSTA') {
      const BostaService = require('../bostaService');
      const service = new BostaService(settings.apiKey || carrier?.apiKey || null, companyId);
      let deliveryId = shipment.externalShipmentId || null;
      if (!deliveryId && shipment.trackingNumber) {
        try {
          const tracked = await service.trackDelivery(shipment.trackingNumber);
          deliveryId = tracked?._id || tracked?.data?._id || tracked?.delivery?._id || null;
        } catch (_) {}
      }
      if (!deliveryId) {
        return { ok: false, code: 'PROVIDER_CANCEL_UNSUPPORTED', error: `تعذر تحديد رقم شحنة ${carrierName} لإلغائها. ألغِ الشحنة من لوحة ${carrierName} ثم أعد المحاولة.` };
      }
      const result = await service.terminateDelivery(deliveryId);
      if (result && result.success === false) {
        return { ok: false, code: 'PROVIDER_CANCEL_FAILED', error: `رفضت ${carrierName} إلغاء الشحنة: ${result.message || result.error || ''}` };
      }
      return { ok: true, mode: 'provider' };
    }

    if (providerKey === 'QP_EXPRESS') {
      const QpExpressService = require('../qpExpressService');
      const service = new QpExpressService({
        username: settings.username || carrier?.apiKey,
        password: settings.password,
        customerId: settings.customerId,
      }, companyId);
      const result = await service.cancelShipment(shipment.externalShipmentId || shipment.trackingNumber);
      if (result && result.success === false) {
        return { ok: false, code: 'PROVIDER_CANCEL_FAILED', error: `رفضت ${carrierName} إلغاء الشحنة: ${result.message || result.error || ''}` };
      }
      return { ok: true, mode: 'provider' };
    }

    if (providerKey === 'MAXP_NETWORK') {
      const maxpNetworkAdapter = require('./adapters/maxpNetworkAdapter');
      const result = await maxpNetworkAdapter.cancelShipment({
        shipmentId: shipment.id,
        trackingNumber: shipment.trackingNumber,
        storeCompanyId: companyId,
        reason: reason || 'تحويل الطلب لشركة شحن أخرى',
      });
      if (result && result.success === false) {
        return { ok: false, code: 'PROVIDER_CANCEL_FAILED', error: `رفضت ${carrierName} إلغاء الشحنة: ${result.error || ''}` };
      }
      return { ok: true, mode: 'provider' };
    }

    return {
      ok: false,
      code: 'PROVIDER_CANCEL_UNSUPPORTED',
      error: `شركة ${carrierName} لا تدعم إلغاء الشحنة تلقائيًا من MaxP. ألغِ الشحنة من لوحة ${carrierName}${order?.orderNumber ? ` للطلب #${order.orderNumber}` : ''} ثم أعد المحاولة.`,
    };
  } catch (error) {
    return {
      ok: false,
      code: 'PROVIDER_CANCEL_FAILED',
      error: `تعذر إلغاء الشحنة الحالية عند ${carrierName}: ${error.message}`,
    };
  }
}

async function markShipmentCancelled(prisma, { companyId, shipment, mode, reason, actorId, actorName, nextCarrierName }) {
  const metadata = {
    ...parseMetadata(shipment.metadata),
    cancelledAt: new Date().toISOString(),
    cancelReason: reason || 'تحويل الطلب لشركة شحن أخرى',
    cancelledBy: actorName || 'SYSTEM',
    cancellationMode: mode === 'provider' ? 'PROVIDER_API' : 'LOCAL',
    switchedToCarrier: nextCarrierName || null,
  };
  const updated = await prisma.shipment.update({
    where: { id: shipment.id },
    data: { status: 'CANCELLED', metadata: JSON.stringify(metadata) },
  });
  await recordShipmentEvent(prisma, {
    companyId,
    shipmentId: shipment.id,
    fromStatus: shipment.status || null,
    toStatus: 'CANCELLED',
    reasonCode: 'SWITCHED_CARRIER',
    notes: `${mode === 'provider' ? 'أُلغيت عند الشركة' : 'أُلغيت محليًا'} قبل التحويل إلى ${nextCarrierName || 'شركة أخرى'}${reason ? ` — ${reason}` : ''}`,
    actorType: actorName ? 'ADMIN' : 'SYSTEM',
    actorId: actorId || null,
    actorName: actorName || null,
    metadata: { mode, nextCarrierName: nextCarrierName || null, reason: reason || null },
  });
  return updated;
}

/**
 * @param {Object} params
 * @param {string} params.companyId
 * @param {string[]} params.orderRefs Order IDs or order numbers
 * @param {string} params.shippingCompanyId Target shipping company ID
 * @param {Object} [params.user]
 * @param {string} [params.reason]
 * @param {boolean} [params.allowSwitch] false leaves orders that hold another carrier's waybill untouched
 */
async function bulkDispatchOrders({ companyId, orderRefs = [], shippingCompanyId, user = null, reason = null, allowSwitch = true }) {
  const prisma = getSharedPrismaClient();
  if (!companyId) {
    const error = new Error('معرف الشركة مطلوب');
    error.statusCode = 400;
    throw error;
  }
  const autoMode = String(shippingCompanyId || '').trim().toUpperCase() === 'AUTO';
  let fixedTarget = null;
  if (!autoMode) {
    fixedTarget = await prisma.shippingCompany.findFirst({ where: { id: shippingCompanyId, companyId, isActive: true } });
    if (!fixedTarget) {
      const error = new Error('شركة الشحن المطلوبة غير موجودة أو غير مفعّلة');
      error.statusCode = 400;
      throw error;
    }
  }
  const uniqueRefs = [...new Set((Array.isArray(orderRefs) ? orderRefs : []).map((v) => String(v || '').trim()).filter(Boolean))];
  if (uniqueRefs.length === 0) {
    const error = new Error('يرجى تحديد طلب واحد على الأقل للشحن');
    error.statusCode = 400;
    throw error;
  }
  if (uniqueRefs.length > 100) {
    const error = new Error('الحد الأقصى 100 طلب في العملية الواحدة');
    error.statusCode = 400;
    throw error;
  }

  const orders = await prisma.order.findMany({
    where: { companyId, OR: [{ id: { in: uniqueRefs } }, { orderNumber: { in: uniqueRefs } }] },
    include: {
      customer: true,
      orderItems: { include: { product: true } },
      shipments: { orderBy: { createdAt: 'asc' }, include: { shippingCompany: true } },
    },
    take: 100,
  });
  const orderByRef = new Map();
  for (const order of orders) {
    orderByRef.set(String(order.id), order);
    orderByRef.set(String(order.orderNumber), order);
  }

  let autoTimeZone = 'Africa/Cairo';
  if (autoMode) {
    try {
      const companyRow = await prisma.company.findUnique({
        where: { id: companyId },
        select: { timezone: true },
      });
      autoTimeZone = companyRow?.timezone || 'Africa/Cairo';
    } catch (_) {
      autoTimeZone = 'Africa/Cairo';
    }
  }

  const summary = {
    total: uniqueRefs.length,
    success: 0,
    failed: 0,
    skipped: 0,
    targetCarrier: autoMode
      ? { id: 'AUTO', name: 'توزيع تلقائي حسب القواعد', providerKey: 'AUTO' }
      : { id: fixedTarget.id, name: fixedTarget.name, providerKey: fixedTarget.providerKey },
    results: { success: [], failed: [], skipped: [] },
  };

  for (const ref of uniqueRefs) {
    const order = orderByRef.get(ref);
    if (!order) {
      summary.failed += 1;
      summary.results.failed.push({ orderId: ref, orderNumber: ref, error: 'الطلب غير موجود' });
      continue;
    }

    const orderStatus = String(order.status || '').toUpperCase();
    if (BLOCKED_ORDER_STATUSES.has(orderStatus)) {
      summary.skipped += 1;
      summary.results.skipped.push({
        orderId: order.id,
        orderNumber: order.orderNumber,
        reason: `حالة الطلب «${statusLabelAr(orderStatus)}» غير مؤهلة للشحن`,
      });
      continue;
    }
    if (parseMetadata(order.metadata).discountApprovalStatus === 'PENDING_APPROVAL') {
      summary.skipped += 1;
      summary.results.skipped.push({
        orderId: order.id,
        orderNumber: order.orderNumber,
        reason: 'الطلب بانتظار اعتماد الخصم من الإدارة',
      });
      continue;
    }

    const lock = await acquireDispatchLock([`provider:${companyId}:${order.id}`]);
    if (!lock.acquired) {
      summary.failed += 1;
      summary.results.failed.push({
        orderId: order.id,
        orderNumber: order.orderNumber,
        error: 'عملية شحن أخرى جارية لنفس الطلب، أعد المحاولة بعد قليل',
      });
      continue;
    }

    let autoDecision = null;
    let autoDecisionSettled = false;
    const releaseAutoDecision = async (why) => {
      if (!autoDecision?.decisionId || autoDecisionSettled) return;
      autoDecisionSettled = true;
      const { releaseCarrierDecision } = require('./distributionEngine');
      await releaseCarrierDecision(prisma, autoDecision.decisionId, { reason: why }).catch(() => {});
    };
    const confirmAutoDecision = async (shipmentId) => {
      if (!autoDecision?.decisionId || autoDecisionSettled) return;
      autoDecisionSettled = true;
      const { confirmCarrierDecision } = require('./distributionEngine');
      await confirmCarrierDecision(prisma, autoDecision.decisionId, { shipmentId }).catch(() => {});
    };

    try {
      let target = fixedTarget;
      if (autoMode) {
        const {
          resolveCarrierForOrder,
        } = require('./distributionEngine');
        let decision = null;
        try {
          decision = await resolveCarrierForOrder({
            prisma,
            companyId,
            order,
            stage: null,
            timeZone: autoTimeZone,
          });
        } catch (engineErr) {
          decision = { found: false, reason: 'ENGINE_ERROR', error: engineErr.message };
        }

        if (decision?.found) {
          target = decision.carrier;
          autoDecision = decision;
        } else if (
          ['NO_DISTRIBUTION_GROUP', 'MODEL_UNAVAILABLE', 'ENGINE_UNAVAILABLE'].includes(decision?.reason)
        ) {
          // Legacy routing fallback when no distribution groups are configured.
          const { selectCarrierForOrder, getTodayCarrierCounts } = require('./carrierRoutingService');
          const active = await prisma.shippingCompany.findMany({ where: { companyId, isActive: true } });
          const eligible = (active || []).filter((carrier) => {
            const pKey = shippingProviderService.normalizeProviderKey(carrier.providerKey, carrier);
            const mode = shippingProviderService.normalizeIntegrationMode(carrier.integrationMode, pKey);
            return pKey !== 'MANUAL' && mode !== 'MANUAL';
          });
          if (eligible.length > 0) {
            const counts = await getTodayCarrierCounts(prisma, companyId, eligible);
            const legacy = selectCarrierForOrder({ order, carriers: eligible, todayCounts: counts });
            if (legacy.carrier) target = legacy.carrier;
          }
        }

        if (!target) {
          summary.skipped += 1;
          summary.results.skipped.push({
            orderId: order.id,
            orderNumber: order.orderNumber,
            reason: decision?.reason === 'GROUP_EXHAUSTED_STOP'
              ? 'حصة التوزيع التلقائي انتهت لهذه الفترة'
              : 'لا توجد شركة شحن مؤهلة حسب قواعد التوزيع',
          });
          continue;
        }
      }

      const targetProviderKey = shippingProviderService.normalizeProviderKey(target.providerKey, target);
      const targetMode = shippingProviderService.normalizeIntegrationMode(target.integrationMode, targetProviderKey);
      const isManualTarget = targetMode === 'MANUAL' || targetProviderKey === 'MANUAL';

      if (orderStatus === 'EXCHANGED' && targetProviderKey === 'MEGA') {
        await releaseAutoDecision('ORDER_EXCHANGED');
        summary.skipped += 1;
        summary.results.skipped.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          reason: `حالة الطلب «${statusLabelAr(orderStatus)}» غير مؤهلة للشحن`,
        });
        continue;
      }

      let activeShipments = (order.shipments || []).filter(isActiveShipment);
      let retryingRejected = false;

      // If every active shipment already points to this company, skip (even without shippingCompanyId).
      if (activeShipments.length > 0 && activeShipments.every((s) => s.shippingCompanyId === target.id || (!s.shippingCompanyId && shippingProviderService.normalizeProviderKey(s.carrierType, {}) === targetProviderKey))) {
        let skipReason = `الطلب مسجل بالفعل على ${target.name}`;

        // A row without a waybill is a failed attempt, not a booking. The order was read before
        // the lock, so re-read it: a parallel dispatch may have booked it in the meantime.
        if (!isManualTarget && !activeShipments.some(hasWaybill)) {
          const current = await prisma.order.findFirst({
            where: { id: order.id, companyId },
            select: {
              providerKey: true,
              trackingNumber: true,
              turboTrackingNumber: true,
              turboShipmentId: true,
              shipments: { orderBy: { createdAt: 'asc' }, include: { shippingCompany: true } },
            },
          });
          activeShipments = (current?.shipments || []).filter(isActiveShipment);
          const bookedOnOrder =
            (String(current?.providerKey || '').toUpperCase() === targetProviderKey && current.trackingNumber) ||
            (targetProviderKey === 'TURBO' && (current?.turboTrackingNumber || current?.turboShipmentId));

          if (current && !bookedOnOrder && !activeShipments.some(hasWaybill)) {
            retryingRejected = activeShipments.every(wasClearlyRejected);
            skipReason = `محاولة سابقة على ${target.name} لم يتأكد ردها. راجع لوحة ${target.name} أولًا، ولو الطلب غير موجود أنشئ الشحنة من تفاصيل الطلب`;
          }
        }

        if (!retryingRejected) {
          await releaseAutoDecision('ALREADY_ON_TARGET');
          summary.skipped += 1;
          summary.results.skipped.push({
            orderId: order.id,
            orderNumber: order.orderNumber,
            reason: skipReason,
            trackingNumber: activeShipments[0]?.trackingNumber || null,
          });
          continue;
        }
      }

      // A Turbo waybill kept only on the order has no shipment row to cancel, so it can never be switched here.
      const orderOnlyTurbo = (order.shipments || []).length === 0 && (order.turboTrackingNumber || order.turboShipmentId);
      const bookedElsewhere = allowSwitch ? null : activeShipments.find(hasWaybill);
      if (orderOnlyTurbo || bookedElsewhere) {
        const waybill = orderOnlyTurbo || bookedElsewhere.trackingNumber || bookedElsewhere.externalShipmentId;
        const bookedCarrier = orderOnlyTurbo
          ? getCarrierLabel('TURBO', 'TURBO')
          : bookedElsewhere.shippingCompany?.name || getCarrierLabel(bookedElsewhere.carrierType, bookedElsewhere.carrierType);
        await releaseAutoDecision('ALREADY_BOOKED');
        summary.skipped += 1;
        summary.results.skipped.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          reason: `له بوليصة على ${bookedCarrier} رقم ${waybill}`,
          trackingNumber: waybill,
        });
        continue;
      }

      // 1) Cancel the current carrier shipment(s) before switching.
      let switchBlocked = null;
      const cancelledPrevious = [];
      for (const existing of activeShipments) {
        const existingCarrierName = existing.shippingCompany?.name || getCarrierLabel(existing.carrierType, existing.carrierType);
        // Same provider but a different account (e.g. two Bosta accounts): still a real switch.
        const cancelResult = await cancelShipmentForSwitch(prisma, {
          companyId,
          shipment: { ...existing, order },
          reason,
        });
        if (!cancelResult.ok) {
          switchBlocked = cancelResult.error;
          break;
        }
        await markShipmentCancelled(prisma, {
          companyId,
          shipment: existing,
          mode: cancelResult.mode,
          reason: retryingRejected ? 'إعادة إرسال محاولة سابقة بدون بوليصة' : reason,
          actorId: user?.id || null,
          actorName: user?.name || null,
          nextCarrierName: target.name,
        });
        // A rejected attempt never had a waybill, so don't report it as a cancelled shipment.
        if (retryingRejected) continue;
        cancelledPrevious.push({
          shipmentId: existing.id,
          carrierName: existingCarrierName,
          trackingNumber: existing.trackingNumber || null,
          mode: cancelResult.mode,
        });
      }

      if (switchBlocked) {
        // Roll forward is safe: nothing was cancelled for this order because the loop stops on first failure.
        // (If a previous carrier was cancelled before a later one failed, report that explicitly.)
        const errorMessage = cancelledPrevious.length > 0
          ? `${switchBlocked} (تم إلغاء ${cancelledPrevious.map((c) => c.carrierName).join('، ')} بالفعل)`
          : switchBlocked;
        await releaseAutoDecision('SWITCH_BLOCKED');
        summary.failed += 1;
        summary.results.failed.push({ orderId: order.id, orderNumber: order.orderNumber, error: errorMessage });
        continue;
      }

      // 2) Create a fresh shipment row for the target carrier (previous rows stay as history).
      const newMetadata = {
        source: 'BULK_REDISPATCH',
        requestedBy: user?.id || null,
        requestedAt: new Date().toISOString(),
        previousShipments: cancelledPrevious,
        switchReason: reason || null,
      };
      const created = await prisma.shipment.create({
        data: {
          companyId,
          orderId: order.id,
          shippingCompanyId: target.id,
          carrierType: targetProviderKey,
          status: 'PENDING',
          trackingNumber: isManualTarget ? buildLocalTracking() : null,
          destinationGovernorate: order.governorate || null,
          destinationCity: order.city || null,
          destinationAddress: order.customerAddress || order.shippingAddress || null,
          cost: order.shipping !== null && order.shipping !== undefined ? Number(order.shipping) : null,
          currency: order.currency || 'EGP',
          weight: order.weight !== null && order.weight !== undefined ? order.weight : null,
          codAmount: order.total !== null && order.total !== undefined ? Number(order.total) : null,
          metadata: JSON.stringify(newMetadata),
        },
        include: { shippingCompany: true },
      });
      await recordShipmentEvent(prisma, {
        companyId,
        shipmentId: created.id,
        fromStatus: null,
        toStatus: 'PENDING',
        reasonCode: cancelledPrevious.length > 0 ? 'CREATED_AFTER_CARRIER_SWITCH' : 'CREATED',
        notes: cancelledPrevious.length > 0
          ? `إنشاء شحنة جديدة عبر ${target.name} بعد إلغاء ${cancelledPrevious.map((c) => c.carrierName).join('، ')}`
          : `إنشاء شحنة عبر ${target.name}`,
        actorType: user ? 'ADMIN' : 'SYSTEM',
        actorId: user?.id || null,
        actorName: user?.name || null,
      });

      if (isManualTarget) {
        await prisma.order.update({
          where: { id: order.id },
          data: {
            shippingCompanyId: target.id,
            providerKey: targetProviderKey,
            trackingNumber: created.trackingNumber,
            ...(targetProviderKey === 'MANUAL' ? {} : {}),
          },
        });
        await confirmAutoDecision(created.id);
        summary.success += 1;
        summary.results.success.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          trackingNumber: created.trackingNumber,
          carrierName: target.name,
          cancelledPrevious,
        });
        continue;
      }

      // 3) Dispatch through the unified provider engine.
      let dispatchError = null;
      let updated = created;
      try {
        // Explicit user action: bypass the auto-create schedule setting for this target carrier.
        await shippingProviderService.createProviderShipment(prisma, created.id, {
          force: true,
          allowLiveCreate: true,
        });
        updated = await prisma.shipment.findUnique({ where: { id: created.id } });
      } catch (dispatchErr) {
        dispatchError = dispatchErr.message || 'فشل إنشاء الشحنة عند الشركة';
      }

      const updatedMeta = parseMetadata(updated?.metadata);
      const providerStatus = String(updatedMeta.providerStatus || updated?.status || '').toUpperCase();
      const hasReference = Boolean(updated?.trackingNumber || updated?.externalShipmentId);
      const ok = !dispatchError && hasReference && providerStatus !== 'SKIPPED' && updated?.status !== 'CANCELLED' && updated?.status !== 'FAILED';

      if (!ok) {
        const rawReason = dispatchError || updatedMeta.providerSkipReason || updatedMeta.providerResponse?.message || updatedMeta.providerResponse?.error || '';
        const userMessage = providerFailureToArabic(rawReason, target.name);
        await prisma.shipment.update({
          where: { id: created.id },
          data: {
            status: 'CANCELLED',
            metadata: JSON.stringify({
              ...updatedMeta,
              failedAt: new Date().toISOString(),
              failureReason: rawReason || 'PROVIDER_DISPATCH_FAILED',
            }),
          },
        }).catch(() => {});
        await recordShipmentEvent(prisma, {
          companyId,
          shipmentId: created.id,
          fromStatus: 'PENDING',
          toStatus: 'CANCELLED',
          reasonCode: 'PROVIDER_DISPATCH_FAILED',
          notes: userMessage,
          actorType: 'SYSTEM',
          metadata: { reason: rawReason || null },
        }).catch(() => {});
        await releaseAutoDecision('PROVIDER_FAILED');
        summary.failed += 1;
        summary.results.failed.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          error: cancelledPrevious.length > 0
            ? `${userMessage} (تم إلغاء الشحنة السابقة عند ${cancelledPrevious.map((c) => c.carrierName).join('، ')})`
            : userMessage,
        });
        continue;
      }

      await confirmAutoDecision(created.id);
      summary.success += 1;
      summary.results.success.push({
        orderId: order.id,
        orderNumber: order.orderNumber,
        trackingNumber: updated.trackingNumber || updated.externalShipmentId || null,
        carrierName: target.name,
        cancelledPrevious,
        ...(autoDecision?.group
          ? {
              distribution: {
                groupId: autoDecision.group.id,
                groupName: autoDecision.group.name,
                strategy: autoDecision.strategy,
                periodKey: autoDecision.periodKey,
                sequence: autoDecision.sequence,
              },
            }
          : {}),
      });
    } catch (itemError) {
      console.error('[MULTI-CARRIER-DISPATCH] item error:', itemError);
      await releaseAutoDecision('ITEM_ERROR');
      summary.failed += 1;
      summary.results.failed.push({
        orderId: order.id,
        orderNumber: order.orderNumber,
        error: itemError.message || 'تعذر إرسال الطلب',
      });
    } finally {
      await releaseAutoDecision('UNSETTLED');
      await releaseDispatchLock(lock);
    }
  }

  return summary;
}

module.exports = {
  bulkDispatchOrders,
  cancelAtProvider,
  cancelShipmentForSwitch,
  BLOCKED_ORDER_STATUSES,
  SWITCHABLE_SHIPMENT_STATUSES,
};
