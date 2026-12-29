const crypto = require('crypto');
const redisCacheService = require('../redisCacheService');
const { findDefaultTurboCarrier } = require('../turbo/turboAccounts');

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

const PRE_PICKUP_TURBO_STATUSES = new Set([
  'turbo_sent', 'turbo_saved', 'incomplete', 'pending', 'created', 'booked', 'waiting', 'new', 'draft',
]);
const PROGRESSED_TURBO_STATUSES = new Set([
  'processing', 'out_for_delivery', 'in_transit', 'shipped', 'delayed',
  'delivered', 'partially_delivered', 'remitted',
  'returned', 'returned_to_company', 'returned_received', 'returned_missing',
  'returned_destroyed', 'returned_resent', 'returned_to_customer',
]);

function normalizePhoneTail10(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

function isPhoneLikeTrackingValue(candidate, order = {}) {
  const raw = String(candidate || '').trim();
  if (!raw) return false;
  const digits = raw.replace(/\D/g, '');
  if (!digits || digits !== raw) return false;
  const phoneTails = [
    order?.customerPhone,
    order?.guestPhone,
    order?.phone,
    order?.customer?.phone,
  ]
    .map(normalizePhoneTail10)
    .filter(Boolean);
  if (phoneTails.length > 0 && phoneTails.includes(digits.slice(-10))) {
    return true;
  }
  // Egyptian mobile without leading 0 (10 digits starting with 10/11/12/15) or with 0 (11 digits)
  return /^0?1[0125]\d{8}$/.test(digits);
}

/**
 * Guard against storing a customer's phone number as a Turbo AWB when a clean
 * carrier shipment code exists (e.g. Turbo occasionally echoes a custom/phone
 * barcode in `bar_code` while `code` holds the real 8-digit AWB).
 */
function sanitizeTurboTrackingNumber(primary, fallback, order = {}) {
  const p = String(primary || '').trim();
  const f = String(fallback || '').trim();
  if (p && !isPhoneLikeTrackingValue(p, order)) return p;
  if (f && !isPhoneLikeTrackingValue(f, order)) return f;
  return p || f || '';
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
  shippingCompanyId = null,
} = {}) {
  try {
    if (!prisma?.shipment || !companyId || !order?.id) return null;

    const runSync = async (tx) => {
      // Serialize concurrent shipment writes for the same order using the same lock key
      // as turboStatusSyncService so parallel webhook + auto-create can never insert duplicates.
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${String(order.id)}))`.catch(() => {});
      }

      const legacyQuery = { where: { companyId, providerKey: 'TURBO' }, select: { id: true } };
      const turboCarrier = shippingCompanyId
        ? { id: shippingCompanyId }
        : tx.shippingCompany?.findFirst
          ? await findDefaultTurboCarrier(tx, companyId, legacyQuery).catch(() => null)
          : null;

      // Ignore historical CANCELLED/FAILED rows so Turbo never mutates an old failed/cancelled
      // shipment from another carrier in place.
      const existingShipment = await tx.shipment.findFirst({
        where: {
          orderId: order.id,
          companyId,
          status: { notIn: ['CANCELLED', 'cancelled', 'FAILED', 'failed'] },
        },
        orderBy: { createdAt: 'desc' },
      });

      const resolvedTracking = sanitizeTurboTrackingNumber(trackingNumber, shipmentId, order);
      const resolvedExternalId = sanitizeTurboTrackingNumber(shipmentId, trackingNumber, order);
      const resolvedStatus = status || 'turbo_sent';
      const computedCodAmount = calculateCollectableCodAmount(order);

      if (existingShipment) {
        const existingCarrier = String(existingShipment.carrierType || '').toUpperCase();
        const existingStatus = String(existingShipment.status || '').toUpperCase();
        const existingStatusLower = existingStatus.toLowerCase();
        const resolvedStatusLower = String(resolvedStatus || '').toLowerCase();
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
          // Never downgrade an already-progressed Turbo shipment back to a pre-pickup status.
          const finalStatus =
            PROGRESSED_TURBO_STATUSES.has(existingStatusLower) &&
            PRE_PICKUP_TURBO_STATUSES.has(resolvedStatusLower)
              ? existingShipment.status
              : resolvedStatus;

          const nextTracking =
            resolvedTracking ||
            (!isPhoneLikeTrackingValue(existingShipment.trackingNumber, order)
              ? existingShipment.trackingNumber
              : resolvedExternalId || existingShipment.trackingNumber);

          return await tx.shipment.update({
            where: { id: existingShipment.id },
            data: {
              shippingCompanyId: turboCarrier?.id || existingShipment.shippingCompanyId,
              carrierType: 'TURBO',
              trackingNumber: nextTracking,
              externalShipmentId: resolvedExternalId || existingShipment.externalShipmentId,
              status: finalStatus,
              labelUrl: labelUrl || existingShipment.labelUrl || null,
              ...(existingShipment.codAmount === null ? { codAmount: computedCodAmount } : {}),
            },
          });
        }
      }

      const serializedMeta =
        typeof metadata === 'string' ? metadata : JSON.stringify(metadata || {});

      return await tx.shipment.create({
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
    };

    if (typeof prisma.$transaction === 'function') {
      return await prisma.$transaction(runSync);
    }
    return await runSync(prisma);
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
  sanitizeTurboTrackingNumber,
  isPhoneLikeTrackingValue,
  findActiveShipmentConflict,
  resolvePostBookingOrderStatus,
};
