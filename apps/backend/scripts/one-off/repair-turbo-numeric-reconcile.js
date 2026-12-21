/**
 * Repairs shipments stuck in needsReconcile because Turbo returned numeric
 * tracking/shipment IDs that failed Prisma String validation after the provider
 * had already created the waybill. Links the existing provider reference to the
 * local shipment + order without calling any carrier API.
 *
 * Env: DRY_RUN=true|false (default true), ORDER_NUMBER=<number>|ALL (default ALL)
 */
const path = require('path');
try {
  require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
} catch (_) {}

const { PrismaClient } = require('@prisma/client');

const DRY_RUN = String(process.env.DRY_RUN ?? 'true').toLowerCase() !== 'false';
const ORDER_NUMBER = String(process.env.ORDER_NUMBER || 'ALL').trim();
const PROTECTED_ORDER_STATUSES = new Set([
  'CANCELLED', 'DUPLICATE_ORDER', 'REFUNDED', 'RETURNED', 'PARTIALLY_RETURNED',
  'EXCHANGED', 'PARTIALLY_REFUNDED', 'TRASH', 'LOST',
]);

function parseJson(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function toNullableString(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text || null;
}

function parseFailedUpdateMetadata(reconcileReason) {
  if (!reconcileReason) return null;
  const match = String(reconcileReason).match(/\n\s*metadata:\s*"((?:\\.|[^"\\])*)"\s*(?:\n|$)/);
  if (!match) return null;
  try {
    const inspectedMetadata = JSON.parse(`"${match[1]}"`);
    const parsed = JSON.parse(inspectedMetadata);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

function buildRepairPlan(shipment, order) {
  const skip = (reason) => ({ ok: false, reason });

  if (!shipment) return skip('SHIPMENT_NOT_FOUND');
  if (['CANCELLED', 'FAILED'].includes(String(shipment.status || '').toUpperCase())) {
    return skip('SHIPMENT_CANCELLED_OR_FAILED');
  }
  if (shipment.trackingNumber || shipment.externalShipmentId) {
    return skip('ALREADY_HAS_PROVIDER_REFERENCE');
  }

  const meta = parseJson(shipment.metadata);
  if (meta.needsReconcile !== true) return skip('NOT_NEEDS_RECONCILE');

  // The failed update payload lives inside Prisma's reconcileReason when the
  // provider result never reached the shipment row.
  const recovered = meta.providerResponse ? null : parseFailedUpdateMetadata(meta.reconcileReason);
  const providerStatusRaw = meta.providerStatus || (recovered && recovered.providerStatus) || null;
  const providerKey = String(meta.providerKey || (recovered && recovered.providerKey) || shipment.carrierType || '').toUpperCase();
  if (providerKey !== 'TURBO') return skip('NOT_TURBO');

  const providerStatus = String(providerStatusRaw || '').toUpperCase();
  if (!providerStatus) return skip('NO_PROVIDER_STATUS');
  if (providerStatus === 'SKIPPED') return skip('PROVIDER_SKIPPED');

  const response = meta.providerResponse || (recovered && recovered.providerResponse);
  if (!response || typeof response !== 'object') return skip('NO_PROVIDER_RESPONSE');

  const tracking = toNullableString(response.bar_code) || toNullableString(response.code);
  const externalId = toNullableString(response.code) || toNullableString(response.bar_code);
  if (!tracking || !externalId) return skip('NO_PROVIDER_REFERENCE');

  if (!order) return skip('ORDER_NOT_FOUND');
  if (response.invoice_number && String(response.invoice_number).trim() !== String(order.orderNumber).trim()) {
    return skip('INVOICE_MISMATCH');
  }
  if (PROTECTED_ORDER_STATUSES.has(String(order.status || '').toUpperCase())) {
    return skip('ORDER_STATUS_PROTECTED');
  }

  const conflictingShipment = (order.shipments || []).find(
    (s) => s.id !== shipment.id &&
      !['CANCELLED', 'FAILED'].includes(String(s.status || '').toUpperCase()) &&
      (s.trackingNumber || s.externalShipmentId),
  );
  if (conflictingShipment) return skip('CONFLICTING_PROVIDER_REFERENCE');

  const cleanMeta = { ...meta };
  delete cleanMeta.needsReconcile;
  delete cleanMeta.needsReconcileAt;
  delete cleanMeta.reconcileReason;

  const nextMeta = {
    ...cleanMeta,
    providerKey: 'TURBO',
    integrationMode: cleanMeta.integrationMode || (recovered && recovered.integrationMode) || 'LIVE',
    providerStatus: providerStatusRaw,
    providerServiceLevel: cleanMeta.providerServiceLevel || (recovered && recovered.providerServiceLevel) || null,
    providerDemo: Boolean(cleanMeta.providerDemo ?? (recovered && recovered.providerDemo)),
    providerUpdatedAt: cleanMeta.providerUpdatedAt || (recovered && recovered.providerUpdatedAt) || new Date().toISOString(),
    providerResponse: response,
    providerSkipReason: null,
  };
  const nextOrderMeta = {
    ...parseJson(order.metadata),
    trackingNumber: tracking,
    shippingCarrier: 'TURBO',
  };

  return {
    ok: true,
    tracking,
    externalId,
    status: providerStatusRaw,
    decisionId: meta.routing && meta.routing.decisionId ? meta.routing.decisionId : null,
    shipmentData: {
      carrierType: 'TURBO',
      status: providerStatusRaw,
      trackingNumber: tracking,
      externalShipmentId: externalId,
      metadata: JSON.stringify(nextMeta),
    },
    orderData: {
      ...(shipment.shippingCompanyId ? { shippingCompanyId: shipment.shippingCompanyId } : {}),
      providerKey: 'TURBO',
      trackingNumber: tracking,
      turboTrackingNumber: tracking,
      turboShipmentId: externalId,
      turboShipmentStatus: providerStatusRaw,
      metadata: JSON.stringify(nextOrderMeta),
    },
  };
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const orderWhere = ORDER_NUMBER === 'ALL' ? {} : { orderNumber: ORDER_NUMBER };
    const orders = ORDER_NUMBER === 'ALL'
      ? []
      : await prisma.order.findMany({ where: orderWhere, select: { id: true } });
    const orderIds = orders.map((o) => o.id);
    if (ORDER_NUMBER !== 'ALL' && orderIds.length === 0) {
      console.log(JSON.stringify({ mode: DRY_RUN ? 'DRY_RUN' : 'APPLY', orderNumber: ORDER_NUMBER, error: 'ORDER_NOT_FOUND' }, null, 2));
      process.exitCode = 1;
      return;
    }

    const shipments = await prisma.shipment.findMany({
      where: {
        metadata: { contains: 'needsReconcile' },
        ...(ORDER_NUMBER === 'ALL' ? {} : { orderId: { in: orderIds } }),
      },
      include: {
        order: {
          include: {
            shipments: {
              select: { id: true, status: true, trackingNumber: true, externalShipmentId: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const results = [];
    for (const shipment of shipments) {
      const order = shipment.order;
      const plan = buildRepairPlan(shipment, order);
      const base = {
        shipmentId: shipment.id,
        orderNumber: order ? order.orderNumber : null,
        orderId: order ? order.id : null,
        carrierType: shipment.carrierType,
      };

      if (!plan.ok) {
        results.push({ ...base, action: 'SKIPPED', reason: plan.reason });
        continue;
      }

      if (DRY_RUN) {
        results.push({
          ...base,
          action: 'WOULD_REPAIR',
          trackingNumber: plan.tracking,
          externalShipmentId: plan.externalId,
          status: plan.status,
          decisionId: plan.decisionId,
        });
        continue;
      }

      await prisma.$transaction(async (tx) => {
        await tx.shipment.update({ where: { id: shipment.id }, data: plan.shipmentData });
        await tx.order.update({ where: { id: order.id }, data: plan.orderData });
      });

      let decisionStatus = 'NOT_APPLICABLE';
      if (plan.decisionId) {
        try {
          const { confirmCarrierDecision } = require('../../services/shipping/distributionEngine');
          const confirmed = await confirmCarrierDecision(prisma, plan.decisionId, { shipmentId: shipment.id });
          decisionStatus = confirmed ? confirmed.status : 'CONFIRM_FAILED';
        } catch (error) {
          decisionStatus = `CONFIRM_ERROR: ${error.message}`;
        }
      }

      results.push({
        ...base,
        action: 'REPAIRED',
        trackingNumber: plan.tracking,
        externalShipmentId: plan.externalId,
        status: plan.status,
        decisionId: plan.decisionId,
        decisionStatus,
      });
    }

    const repaired = results.filter((r) => r.action === 'REPAIRED' || r.action === 'WOULD_REPAIR').length;
    console.log(JSON.stringify({
      mode: DRY_RUN ? 'DRY_RUN' : 'APPLY',
      orderNumber: ORDER_NUMBER,
      candidates: shipments.length,
      repairable: repaired,
      skipped: results.length - repaired,
      results,
    }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('REPAIR_FAILED', error);
    process.exitCode = 1;
  });
}

module.exports = { buildRepairPlan, main };
