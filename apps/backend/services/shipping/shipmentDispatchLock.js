const crypto = require('crypto');
const redisCacheService = require('../redisCacheService');

const _localInFlightLocks = new Map();

/**
 * Canonical lock keys shared by EVERY path that can create a carrier waybill for an
 * order (Turbo auto-create, non-Turbo auto-create, manual Turbo and manual Mega).
 * Keeping these in one place is what stops two carriers from booking the same
 * order while the distribution group is off or between confirmation retries.
 */
function buildOrderDispatchLockKeys(companyId, orderOrId) {
  if (!companyId) return [];
  const isObject = orderOrId && typeof orderOrId === 'object';
  const orderId = isObject ? orderOrId.id : orderOrId;
  const orderNumber = isObject ? orderOrId.orderNumber : null;
  return Array.from(
    new Set(
      [
        orderId ? `provider:${companyId}:${orderId}` : null,
        orderId ? `${companyId}:${orderId}` : null,
        orderNumber ? `${companyId}:${orderNumber}` : null,
      ].filter(Boolean),
    ),
  );
}

/**
 * Acquire distributed (Redis) or local in-memory locks for a set of canonical order keys.
 * Ensures duplicate concurrent dispatches across PM2 workers or order/guestOrder twins are blocked.
 */
async function acquireDispatchLock(rawKeys = [], ttlMs = 60000) {
  const keys = Array.from(new Set((rawKeys || []).filter(Boolean).map((k) => `ship_dispatch_lock:${k}`)));
  if (keys.length === 0) {
    return { acquired: true, token: null, keys: [] };
  }

  const token = `${process.pid}:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`;
  const useRedis =
    process.env.NODE_ENV !== 'test' &&
    Boolean(redisCacheService?.isConnected && redisCacheService?.client);

  const acquiredKeys = [];

  try {
    if (useRedis) {
      for (const key of keys) {
        const res = await redisCacheService.client.set(key, token, 'PX', ttlMs, 'NX');
        if (res !== 'OK') {
          await releaseDispatchLock({ token, keys: acquiredKeys, useRedis: true });
          return { acquired: false, blockedKey: key };
        }
        acquiredKeys.push(key);
      }
      return { acquired: true, token, keys: acquiredKeys, useRedis: true };
    }

    const now = Date.now();
    for (const key of keys) {
      const existing = _localInFlightLocks.get(key);
      if (existing && existing.expiresAt > now) {
        await releaseDispatchLock({ token, keys: acquiredKeys, useRedis: false });
        return { acquired: false, blockedKey: key };
      }
    }

    for (const key of keys) {
      _localInFlightLocks.set(key, { token, expiresAt: now + ttlMs });
      acquiredKeys.push(key);
    }
    return { acquired: true, token, keys: acquiredKeys, useRedis: false };
  } catch (err) {
    await releaseDispatchLock({ token, keys: acquiredKeys, useRedis });
    // Fail-open to local map if Redis throws transiently
    const now = Date.now();
    for (const key of keys) {
      const existing = _localInFlightLocks.get(key);
      if (existing && existing.expiresAt > now) {
        return { acquired: false, blockedKey: key };
      }
    }
    for (const key of keys) {
      _localInFlightLocks.set(key, { token, expiresAt: now + ttlMs });
      acquiredKeys.push(key);
    }
    return { acquired: true, token, keys: acquiredKeys, useRedis: false };
  }
}

async function releaseDispatchLock(lockHandle) {
  if (!lockHandle || !Array.isArray(lockHandle.keys) || lockHandle.keys.length === 0) return;
  const { token, keys, useRedis } = lockHandle;

  for (const key of keys) {
    const local = _localInFlightLocks.get(key);
    if (local && (!token || local.token === token)) {
      _localInFlightLocks.delete(key);
    }
  }

  if (useRedis && redisCacheService?.isConnected && redisCacheService?.client) {
    const luaRelease =
      'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';
    for (const key of keys) {
      await redisCacheService.client.eval(luaRelease, 1, key, token).catch(() => {});
    }
  }
}

const { RETURN_STATUSES } = require('./parcelStatuses');
const { calculateCollectableCodAmount } = require('../../utils/shippingFinancialUtils');
const INACTIVE_SHIPMENT_STATUSES = new Set(['CANCELLED', 'FAILED', ...RETURN_STATUSES]);

const POST_SHIPMENT_ORDER_STATUSES = new Set([
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'PARTIALLY_DELIVERED',
  'RETURNED',
  'PARTIALLY_RETURNED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
  'CANCELLED',
  'LOST',
  'EXCHANGED',
  'TRASH',
  'DUPLICATE_ORDER',
]);

/**
 * Generating a waybill confirms the order; SHIPPED is reserved for an actual
 * carrier pickup/transit event. Preserves orders already past booking.
 */
function resolvePostBookingOrderStatus(currentOrderStatus) {
  const upper = String(currentOrderStatus || '').toUpperCase();
  return POST_SHIPMENT_ORDER_STATUSES.has(upper) ? upper : 'CONFIRMED';
}

/**
 * Inspect an order and its shipments to detect an existing active booking on
 * the same carrier or another carrier before calling an external carrier API.
 */
function findActiveShipmentConflict(shipments = [], order = {}, targetProviderKey = '') {
  const target = String(targetProviderKey || '').trim().toUpperCase();
  const list = Array.isArray(shipments) ? shipments : [];

  for (const s of list) {
    const tracking = s?.trackingNumber || s?.externalShipmentId || null;
    if (!tracking) continue;
    const status = String(s?.status || '').toUpperCase();
    if (INACTIVE_SHIPMENT_STATUSES.has(status)) continue;
    const carrier = String(s?.carrierType || '').trim().toUpperCase();
    if (target && carrier === target) {
      return {
        type: 'SAME_CARRIER',
        code: 'SHIPMENT_ALREADY_EXISTS',
        carrierType: carrier,
        trackingNumber: String(tracking),
      };
    }
    return {
      type: 'OTHER_CARRIER',
      code: 'SHIPPED_WITH_OTHER_CARRIER',
      carrierType: carrier || 'OTHER',
      trackingNumber: String(tracking),
    };
  }

  if (target !== 'TURBO' && (order?.turboTrackingNumber || order?.turboShipmentId)) {
    return {
      type: 'OTHER_CARRIER',
      code: 'SHIPPED_WITH_OTHER_CARRIER',
      carrierType: 'TURBO',
      trackingNumber: String(order.turboTrackingNumber || order.turboShipmentId),
    };
  }

  const orderProvider = String(order?.providerKey || '').trim().toUpperCase();
  if (order?.trackingNumber && orderProvider && list.length === 0) {
    if (target && orderProvider === target) {
      return {
        type: 'SAME_CARRIER',
        code: 'SHIPMENT_ALREADY_EXISTS',
        carrierType: orderProvider,
        trackingNumber: String(order.trackingNumber),
      };
    }
    return {
      type: 'OTHER_CARRIER',
      code: 'SHIPPED_WITH_OTHER_CARRIER',
      carrierType: orderProvider,
      trackingNumber: String(order.trackingNumber),
    };
  }

  return null;
}

/**
 * Synchronize a Turbo shipment onto prisma.shipment so unified shipping logs,
 * courier settlement reports, and carrier dashboards stay consistent across manual & auto-create.
 */
async function syncTurboShipmentRecord(prisma, {
  companyId,
  order,
  shipmentId,
  trackingNumber,
  status,
  labelUrl,
  metadata,
} = {}) {
  try {
    if (!prisma?.shipment || !companyId || !order?.id) return null;
    const turboCarrier = prisma.shippingCompany?.findFirst
      ? await prisma.shippingCompany.findFirst({
          where: { companyId, providerKey: 'TURBO' },
          select: { id: true },
        }).catch(() => null)
      : null;

    // Ignore historical CANCELLED/FAILED rows so Turbo never mutates an old failed/cancelled
    // shipment from another carrier in place.
    const existingShipment = await prisma.shipment.findFirst({
      where: {
        orderId: order.id,
        companyId,
        status: { notIn: ['CANCELLED', 'cancelled', 'FAILED', 'failed'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    const resolvedTracking = String(trackingNumber || shipmentId || '');
    const resolvedExternalId = String(shipmentId || trackingNumber || '');
    const resolvedStatus = status || 'turbo_sent';
    const computedCodAmount = calculateCollectableCodAmount(order);

    if (existingShipment) {
      const existingCarrier = String(existingShipment.carrierType || '').toUpperCase();
      const existingStatus = String(existingShipment.status || '').toUpperCase();
      const existingHasLiveTracking = Boolean(
        existingShipment.trackingNumber || existingShipment.externalShipmentId,
      );
      // Never mutate (and effectively erase) another carrier's live waybill when
      // persisting a Turbo booking. Dual bookings must be resolved explicitly.
      if (
        existingCarrier &&
        existingCarrier !== 'TURBO' &&
        existingHasLiveTracking &&
        !['CANCELLED', 'FAILED'].includes(existingStatus)
      ) {
        console.warn(
          `⚠️ [SHIPMENT-SYNC] Refusing to overwrite active ${existingCarrier} shipment ${existingShipment.id} with TURBO ${resolvedTracking} for order ${order.id}`,
        );
        return existingShipment;
      }

      // Only update in-place when the matched row is an active TURBO (or unassigned) shipment.
      if (
        (!existingCarrier || existingCarrier === 'TURBO') &&
        !['CANCELLED', 'FAILED'].includes(existingStatus)
      ) {
        return await prisma.shipment.update({
          where: { id: existingShipment.id },
          data: {
            shippingCompanyId: turboCarrier?.id || existingShipment.shippingCompanyId,
            carrierType: 'TURBO',
            trackingNumber: resolvedTracking || existingShipment.trackingNumber,
            externalShipmentId: resolvedExternalId || existingShipment.externalShipmentId,
            status: resolvedStatus,
            labelUrl: labelUrl || existingShipment.labelUrl || null,
            ...(existingShipment.codAmount === null ? { codAmount: computedCodAmount } : {}),
          },
        });
      }
    }

    const serializedMeta =
      typeof metadata === 'string' ? metadata : JSON.stringify(metadata || {});

    return await prisma.shipment.create({
      data: {
        companyId,
        orderId: order.id,
        shippingCompanyId: turboCarrier?.id || null,
        carrierType: 'TURBO',
        trackingNumber: resolvedTracking,
        externalShipmentId: resolvedExternalId,
        status: resolvedStatus,
        labelUrl: labelUrl || null,
        codAmount: computedCodAmount,
        destinationGovernorate: order.governorate || null,
        destinationCity: order.city || null,
        destinationAddress: order.customerAddress || order.shippingAddress || null,
        cost: order.shipping !== null && order.shipping !== undefined ? Number(order.shipping) : null,
        currency: order.currency || 'EGP',
        metadata: serializedMeta,
      },
    });
  } catch (err) {
    console.warn('⚠️ [SHIPMENT-SYNC] Error syncing Turbo shipment to prisma.shipment:', err?.message);
    return null;
  }
}

module.exports = {
  buildOrderDispatchLockKeys,
  acquireDispatchLock,
  releaseDispatchLock,
  syncTurboShipmentRecord,
  findActiveShipmentConflict,
  resolvePostBookingOrderStatus,
};
