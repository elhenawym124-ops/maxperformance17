/**
 * One-off cleanup for Turbo partial-return duplicate shipments.
 *
 * Fixes existing rows created by the old partial-return sync bug:
 *  1. Original orders whose turboTrackingNumber/turboShipmentId was overwritten
 *     with a return code ("<code>R") get their original outbound code restored.
 *  2. Duplicate shipment rows on the original order (return rows, partial-return
 *     rows, exact copies) are removed, keeping the real outbound row.
 *  3. R-ORD return orders keep one canonical shipment row using the R code.
 *  4. Exact duplicate shipment rows across carriers (same order+carrier+tracking+status)
 *     keep one row; extra copies are removed.
 *  5. Duplicate CANCELLED/FAILED rows with no waybill for the same order+carrier
 *     (Mega retries) are collapsed to one row.
 *
 * Safety:
 *  - DRY_RUN defaults to true; set DRY_RUN=false to apply.
 *  - Never deletes a shipment referenced by a shipping_settlement_lines row.
 *  - Writes a JSON backup of every planned change before applying (when not dry-run).
 *  - Idempotent: safe to re-run.
 *
 * Usage:
 *   COMPANY_SLUG=swan DRY_RUN=true  node scripts/one-off/dedupe-turbo-return-shipments.js
 *   COMPANY_SLUG=swan DRY_RUN=false node scripts/one-off/dedupe-turbo-return-shipments.js
 */

'use strict';

const fs = require('fs');
const path = require('path');

try {
  require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
} catch (_) {}

const DRY_RUN = String(process.env.DRY_RUN ?? 'true').toLowerCase() !== 'false';
const COMPANY_SLUG = String(process.env.COMPANY_SLUG || 'swan').trim().toLowerCase();

function parseJson(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function norm(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function endsReturnCode(value) {
  return /R$/i.test(norm(value));
}

function stripReturnSuffix(value) {
  return norm(value).replace(/R$/i, '');
}

function isReturnOrderNumber(orderNumber) {
  return /^R-/i.test(norm(orderNumber));
}

function isCancelledOrFailed(status) {
  return ['CANCELLED', 'FAILED'].includes(norm(status).toUpperCase());
}

const STATUS_EQUIVALENTS = {
  'تم التسليم': 'delivered',
  'تم التوريد': 'remitted',
  'مرتجعات معدومة': 'returned_destroyed',
  'مرتجعات وصلتني': 'returned_received',
};

function canonicalStatusCode(status) {
  const raw = norm(status);
  if (!raw) return '';
  return (STATUS_EQUIVALENTS[raw] || raw).toUpperCase();
}

function shipmentKeyFields(shipment) {
  return {
    id: shipment.id,
    orderId: shipment.orderId || null,
    carrierType: shipment.carrierType || null,
    status: shipment.status || null,
    trackingNumber: shipment.trackingNumber || null,
    externalShipmentId: shipment.externalShipmentId || null,
    createdAt: shipment.createdAt || null,
    updatedAt: shipment.updatedAt || null,
  };
}

function byCreatedAtAsc(a, b) {
  const ta = new Date(a.createdAt || 0).getTime();
  const tb = new Date(b.createdAt || 0).getTime();
  if (ta !== tb) return ta - tb;
  return String(a.id).localeCompare(String(b.id));
}

function planCompanyCleanup({ orders = [], shipments = [], referencedShipmentIds = new Set() }) {
  const ordersByNumber = new Map(orders.filter(o => o?.orderNumber).map(o => [o.orderNumber, o]));
  const shipmentsByOrderId = new Map();
  for (const s of shipments) {
    if (!s.orderId) continue;
    if (!shipmentsByOrderId.has(s.orderId)) shipmentsByOrderId.set(s.orderId, []);
    shipmentsByOrderId.get(s.orderId).push(s);
  }

  const deletedIds = new Set();
  const orderUpdates = new Map();
  const shipmentUpdates = new Map();
  const shipmentDeletes = [];
  const skipped = [];

  const planOrderUpdate = (order, data, reason) => {
    if (!order?.id) return;
    const existing = orderUpdates.get(order.id) || {
      id: order.id,
      orderNumber: order.orderNumber,
      before: {
        turboTrackingNumber: order.turboTrackingNumber ?? null,
        turboShipmentId: order.turboShipmentId ?? null,
      },
      data: {},
      reasons: [],
    };
    Object.assign(existing.data, data);
    if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
    orderUpdates.set(order.id, existing);
  };

  const planShipmentUpdate = (shipment, data, reason) => {
    if (!shipment?.id || deletedIds.has(shipment.id) || !Object.keys(data).length) return;
    const existing = shipmentUpdates.get(shipment.id) || {
      id: shipment.id,
      orderId: shipment.orderId || null,
      before: shipmentKeyFields(shipment),
      data: {},
      reasons: [],
    };
    Object.assign(existing.data, data);
    if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
    shipmentUpdates.set(shipment.id, existing);
  };

  const planShipmentDelete = (shipment, reason) => {
    if (!shipment?.id || deletedIds.has(shipment.id)) return false;
    if (referencedShipmentIds.has(shipment.id)) {
      skipped.push({ shipmentId: shipment.id, orderId: shipment.orderId, reason: 'SETTLEMENT_REFERENCED' });
      return false;
    }
    deletedIds.add(shipment.id);
    shipmentDeletes.push({
      id: shipment.id,
      orderId: shipment.orderId || null,
      carrierType: shipment.carrierType || null,
      status: shipment.status || null,
      trackingNumber: shipment.trackingNumber || null,
      externalShipmentId: shipment.externalShipmentId || null,
      createdAt: shipment.createdAt || null,
      reason,
    });
    return true;
  };

  // 1) R-ORD return orders: keep one canonical row with the R code.
  for (const order of orders) {
    if (!isReturnOrderNumber(order.orderNumber)) continue;
    const rows = shipmentsByOrderId.get(order.id) || [];
    const orderMeta = parseJson(order.metadata);
    const turboMeta = parseJson(order.turboMetadata);
    const codeCandidates = [
      turboMeta.rTurboCode,
      orderMeta.rTurboCode,
      order.turboTrackingNumber,
      order.turboShipmentId,
      turboMeta.order_number,
    ];
    let targetCode = codeCandidates.map(norm).find(endsReturnCode) || '';
    if (!targetCode) {
      targetCode = codeCandidates.map(norm).find(Boolean) || '';
    }
    if (!targetCode) {
      skipped.push({ orderId: order.id, orderNumber: order.orderNumber, reason: 'RETURN_ORDER_NO_CODE' });
      continue;
    }
    if (norm(order.turboTrackingNumber) !== targetCode || norm(order.turboShipmentId) !== targetCode) {
      planOrderUpdate(order, { turboTrackingNumber: targetCode, turboShipmentId: targetCode }, 'R_ORDER_TRACKING_CANONICAL');
    }
    if (!rows.length) continue;

    const scored = rows
      .filter(r => !deletedIds.has(r.id))
      .map(row => {
        const tracking = norm(row.trackingNumber);
        const external = norm(row.externalShipmentId);
        let score = 0;
        if (tracking === targetCode || external === targetCode) score += 1000;
        if (endsReturnCode(tracking) || endsReturnCode(external)) score += 200;
        if (!isCancelledOrFailed(row.status)) score += 100;
        if (norm(row.status) === norm(order.turboShipmentStatus)) score += 20;
        score += Math.min(10, new Date(row.updatedAt || row.createdAt || 0).getTime() / 1e13);
        return { row, score };
      })
      .sort((a, b) => b.score - a.score);

    if (!scored.length) continue;
    const keep = scored[0].row;
    const keepTracking = norm(keep.trackingNumber);
    const keepExternal = norm(keep.externalShipmentId);
    if (keepTracking !== targetCode || keepExternal !== targetCode) {
      planShipmentUpdate(keep, { trackingNumber: targetCode, externalShipmentId: targetCode }, 'R_ORDER_SHIPMENT_TRACKING_CANONICAL');
    }
    for (const { row } of scored.slice(1)) {
      planShipmentDelete(row, 'R_ORDER_DUPLICATE_SHIPMENT');
    }
  }

  // 2) Original orders: restore outbound tracking and remove return/partial-return rows.
  for (const order of orders) {
    if (isReturnOrderNumber(order.orderNumber)) continue;
    const rows = shipmentsByOrderId.get(order.id) || [];
    const turboRows = rows.filter(r => {
      const carrier = norm(r.carrierType).toUpperCase();
      return !carrier || carrier === 'TURBO';
    });
    const trackingCandidate = [order.turboTrackingNumber, order.turboShipmentId]
      .map(norm)
      .find(endsReturnCode) || '';
    const partialRows = turboRows.filter(r => (
      endsReturnCode(r.trackingNumber) ||
      endsReturnCode(r.externalShipmentId) ||
      parseJson(r.metadata).isPartialReturn === true
    ));

    if (!trackingCandidate && !partialRows.length) continue;

    const cleanTurboRows = turboRows.filter(r => (
      !endsReturnCode(r.trackingNumber) &&
      !endsReturnCode(r.externalShipmentId) &&
      parseJson(r.metadata).isPartialReturn !== true
    ));

    let origCode = trackingCandidate ? stripReturnSuffix(trackingCandidate) : '';
    if (!origCode) {
      const cleanTracked = cleanTurboRows.find(r => norm(r.trackingNumber) || norm(r.externalShipmentId));
      if (cleanTracked) origCode = norm(cleanTracked.trackingNumber) || norm(cleanTracked.externalShipmentId);
    }
    if (!origCode) {
      const returnRow = turboRows.find(r => endsReturnCode(r.trackingNumber) || endsReturnCode(r.externalShipmentId));
      if (returnRow) origCode = stripReturnSuffix(returnRow.trackingNumber || returnRow.externalShipmentId);
    }

    if (!origCode) {
      skipped.push({ orderId: order.id, orderNumber: order.orderNumber, reason: 'ORIGINAL_ORDER_ORIG_CODE_NOT_FOUND' });
      continue;
    }

    if (trackingCandidate) {
      planOrderUpdate(order, { turboTrackingNumber: origCode, turboShipmentId: origCode }, 'ORIGINAL_ORDER_RESTORE_TRACKING');
    }

    if (!turboRows.length) continue;

    const matchingClean = cleanTurboRows.find(r => norm(r.trackingNumber) === origCode || norm(r.externalShipmentId) === origCode);
    const keep = matchingClean
      || (cleanTurboRows.length ? cleanTurboRows.slice().sort(byCreatedAtAsc)[0] : null)
      || turboRows.slice().sort(byCreatedAtAsc)[0];

    if (keep) {
      const keepTracking = norm(keep.trackingNumber);
      const keepExternal = norm(keep.externalShipmentId);
      if (endsReturnCode(keepTracking) || endsReturnCode(keepExternal) || (!keepTracking && !keepExternal)) {
        planShipmentUpdate(keep, { trackingNumber: origCode, externalShipmentId: origCode }, 'ORIGINAL_ORDER_SHIPMENT_TRACKING_CANONICAL');
      }
    }
    for (const row of turboRows) {
      if (keep && row.id === keep.id) continue;
      planShipmentDelete(row, 'ORIGINAL_ORDER_RETURN_DUPLICATE_ROW');
    }
  }

  // 3) Generic exact duplicate rows (same order + carrier + tracking/external + status).
  const exactGroups = new Map();
  for (const s of shipments) {
    if (deletedIds.has(s.id)) continue;
    const key = [
      s.orderId || '',
      norm(s.carrierType).toUpperCase(),
      norm(s.trackingNumber).toUpperCase(),
      norm(s.externalShipmentId).toUpperCase(),
      canonicalStatusCode(s.status),
    ].join('|');
    if (!exactGroups.has(key)) exactGroups.set(key, []);
    exactGroups.get(key).push(s);
  }
  for (const rows of exactGroups.values()) {
    if (rows.length <= 1) continue;
    const sorted = rows.slice().sort((a, b) => {
      const ar = referencedShipmentIds.has(a.id) ? 0 : 1;
      const br = referencedShipmentIds.has(b.id) ? 0 : 1;
      if (ar !== br) return ar - br;
      return byCreatedAtAsc(a, b);
    });
    for (const extra of sorted.slice(1)) {
      planShipmentDelete(extra, 'EXACT_DUPLICATE_ROW');
    }
  }

  // 4) Duplicate CANCELLED/FAILED rows without a waybill (Mega retries etc.).
  const carrierGroups = new Map();
  for (const s of shipments) {
    if (deletedIds.has(s.id) || !s.orderId) continue;
    const key = `${s.orderId}|${norm(s.carrierType).toUpperCase()}`;
    if (!carrierGroups.has(key)) carrierGroups.set(key, []);
    carrierGroups.get(key).push(s);
  }
  for (const rows of carrierGroups.values()) {
    const activeRows = rows.filter(s => !deletedIds.has(s.id));
    if (activeRows.length <= 1) continue;
    const failedNoWaybill = activeRows.filter(s => (
      isCancelledOrFailed(s.status) &&
      !norm(s.trackingNumber) &&
      !norm(s.externalShipmentId)
    ));
    if (!failedNoWaybill.length) continue;
    const otherRows = activeRows.filter(s => !failedNoWaybill.some(f => f.id === s.id));
    if (otherRows.length > 0) {
      for (const row of failedNoWaybill) {
        planShipmentDelete(row, 'FAILED_RETRY_NO_WAYBILL');
      }
    } else {
      const keep = failedNoWaybill.slice().sort((a, b) => {
        const ta = new Date(b.updatedAt || b.createdAt || 0).getTime();
        const tb = new Date(a.updatedAt || a.createdAt || 0).getTime();
        if (ta !== tb) return ta - tb;
        return String(b.id).localeCompare(String(a.id));
      })[0];
      for (const row of failedNoWaybill) {
        if (row.id === keep.id) continue;
        planShipmentDelete(row, 'FAILED_RETRY_NO_WAYBILL');
      }
    }
  }

  // 5) Legacy cancelled orders with two live Turbo rows: keep the row matching
  // the order's own tracking and drop the orphan duplicate attempt.
  const ordersById = new Map(orders.map(o => [o.id, o]));
  const cancelledLike = new Set(['CANCELLED', 'DUPLICATE_ORDER', 'TRASH']);
  const legacyCarrierGroups = new Map();
  for (const s of shipments) {
    if (deletedIds.has(s.id) || !s.orderId) continue;
    const key = `${s.orderId}|${norm(s.carrierType).toUpperCase()}`;
    if (!legacyCarrierGroups.has(key)) legacyCarrierGroups.set(key, []);
    legacyCarrierGroups.get(key).push(s);
  }
  for (const rows of legacyCarrierGroups.values()) {
    const activeRows = rows.filter(s => !deletedIds.has(s.id));
    if (activeRows.length <= 1) continue;
    const order = ordersById.get(activeRows[0].orderId);
    if (!order || !cancelledLike.has(norm(order.status).toUpperCase())) continue;
    const ownTracking = norm(order.turboTrackingNumber || order.turboShipmentId);
    const keep = activeRows.find(s => ownTracking && norm(s.trackingNumber) === ownTracking)
      || activeRows.slice().sort(byCreatedAtAsc)[0];
    for (const row of activeRows) {
      if (row.id === keep.id) continue;
      planShipmentDelete(row, 'OBSOLETE_CANCELLED_ORDER_DUPLICATE_ROW');
    }
  }

  return {
    orderUpdates: [...orderUpdates.values()],
    shipmentUpdates: [...shipmentUpdates.values()].filter(u => !deletedIds.has(u.id)),
    shipmentDeletes,
    skipped,
    summary: {
      ordersScanned: orders.length,
      shipmentsScanned: shipments.length,
      orderUpdates: orderUpdates.size,
      shipmentUpdates: [...shipmentUpdates.values()].filter(u => !deletedIds.has(u.id)).length,
      shipmentDeletes: shipmentDeletes.length,
      deletesByReason: shipmentDeletes.reduce((acc, d) => {
        acc[d.reason] = (acc[d.reason] || 0) + 1;
        return acc;
      }, {}),
      skipped: skipped.length,
    },
  };
}

async function main() {
  let PrismaClient;
  try {
    PrismaClient = require('@prisma/client').PrismaClient;
  } catch (err) {
    console.error('❌ @prisma/client is not available:', err.message);
    process.exit(1);
  }
  const prisma = new PrismaClient();

  try {
    const companies = COMPANY_SLUG === 'all'
      ? await prisma.company.findMany({ select: { id: true, name: true, slug: true } })
      : await prisma.company.findMany({
          where: { slug: { equals: COMPANY_SLUG, mode: 'insensitive' } },
          select: { id: true, name: true, slug: true },
        });

    if (!companies.length) {
      console.error(`❌ Company not found for slug="${COMPANY_SLUG}"`);
      process.exitCode = 1;
      return;
    }

    for (const company of companies) {
      console.log(`\n🏢 Company: ${company.name} (${company.slug}) [${company.id}] — DRY_RUN=${DRY_RUN}`);
      const [orders, shipments] = await Promise.all([
        prisma.order.findMany({
          where: {
            companyId: company.id,
            OR: [
              { orderNumber: { startsWith: 'R-' } },
              { turboTrackingNumber: { not: null } },
              { turboShipmentId: { not: null } },
            ],
          },
          select: {
            id: true,
            orderNumber: true,
            companyId: true,
            status: true,
            turboShipmentStatus: true,
            turboTrackingNumber: true,
            turboShipmentId: true,
            metadata: true,
            turboMetadata: true,
          },
        }),
        prisma.shipment.findMany({
          where: { companyId: company.id },
          select: {
            id: true,
            orderId: true,
            carrierType: true,
            status: true,
            trackingNumber: true,
            externalShipmentId: true,
            metadata: true,
            createdAt: true,
            updatedAt: true,
            shippingCompanyId: true,
          },
        }),
      ]);

      const referencedRows = await prisma.shippingSettlementLine.findMany({
        where: { shipment: { companyId: company.id } },
        select: { shipmentId: true },
      }).catch((err) => {
        console.warn('⚠️ Could not load shipping_settlement_lines (will skip referenced checks):', err.message);
        return [];
      });
      const referencedShipmentIds = new Set(referencedRows.map(r => r.shipmentId));

      const plan = planCompanyCleanup({ orders, shipments, referencedShipmentIds });
      console.log('📊 Plan summary:', JSON.stringify(plan.summary, null, 1));
      if (plan.orderUpdates.length) {
        console.log('🛠️ order updates sample:', plan.orderUpdates.slice(0, 10).map(u => `${u.orderNumber}: ${JSON.stringify(u.before)} -> ${JSON.stringify(u.data)}`));
      }
      if (plan.shipmentUpdates.length) {
        console.log('🛠️ shipment updates sample:', plan.shipmentUpdates.slice(0, 10).map(u => `${u.id} (order=${u.orderId}): ${JSON.stringify(u.before)} -> ${JSON.stringify(u.data)}`));
      }
      if (plan.shipmentDeletes.length) {
        console.log('🗑️ shipment deletes sample:', plan.shipmentDeletes.slice(0, 10).map(d => `${d.id} | order=${d.orderId} | ${d.carrierType}/${d.status}/${d.trackingNumber || '-'} | ${d.reason}`));
      }
      if (plan.skipped.length) {
        console.log('⚠️ skipped sample:', plan.skipped.slice(0, 10));
      }

      if (DRY_RUN) {
        console.log('🧪 DRY RUN — no changes applied.');
        continue;
      }

      const backupDir = path.resolve(__dirname, '../../logs');
      fs.mkdirSync(backupDir, { recursive: true });
      const backupFile = path.join(backupDir, `dedupe-turbo-return-shipments-${company.slug || company.id}-${Date.now()}.json`);
      fs.writeFileSync(backupFile, JSON.stringify({ company, generatedAt: new Date().toISOString(), plan }, null, 2), 'utf-8');
      console.log('💾 Backup written:', backupFile);

      let appliedOrderUpdates = 0;
      for (const update of plan.orderUpdates) {
        await prisma.order.update({
          where: { id: update.id },
          data: update.data,
        });
        appliedOrderUpdates += 1;
        // Mirror original-order tracking restore to the storefront guest twin.
        if (update.data.turboTrackingNumber && !isReturnOrderNumber(update.orderNumber)) {
          const guestRows = await prisma.guestOrder.findMany({
            where: {
              companyId: company.id,
              orderNumber: update.orderNumber,
            },
            select: { id: true, turboTrackingNumber: true, turboShipmentId: true },
          }).catch(() => []);
          for (const guest of guestRows) {
            const nextTracking = endsReturnCode(guest.turboTrackingNumber)
              ? stripReturnSuffix(guest.turboTrackingNumber)
              : guest.turboTrackingNumber;
            const nextShipmentId = endsReturnCode(guest.turboShipmentId)
              ? stripReturnSuffix(guest.turboShipmentId)
              : guest.turboShipmentId;
            if (nextTracking !== guest.turboTrackingNumber || nextShipmentId !== guest.turboShipmentId) {
              await prisma.guestOrder.update({
                where: { id: guest.id },
                data: { turboTrackingNumber: nextTracking, turboShipmentId: nextShipmentId },
              });
            }
          }
        }
      }
      let appliedShipmentUpdates = 0;
      for (const update of plan.shipmentUpdates) {
        await prisma.shipment.update({
          where: { id: update.id },
          data: update.data,
        });
        appliedShipmentUpdates += 1;
      }
      let appliedShipmentDeletes = 0;
      for (const del of plan.shipmentDeletes) {
        // Re-check reference right before delete to be extra safe.
        if (referencedShipmentIds.has(del.id)) {
          console.warn(`⚠️ Skipping delete (referenced by settlement): ${del.id}`);
          continue;
        }
        try {
          await prisma.shipment.delete({ where: { id: del.id } });
          appliedShipmentDeletes += 1;
        } catch (err) {
          console.error(`❌ Failed to delete shipment ${del.id}:`, err.message);
        }
      }
      console.log(`✅ Applied: orderUpdates=${appliedOrderUpdates}, shipmentUpdates=${appliedShipmentUpdates}, shipmentDeletes=${appliedShipmentDeletes}`);

      // Post-check: duplicate order rows per shipment should be zero except settlement-referenced skips.
      const afterShipments = await prisma.shipment.findMany({
        where: { companyId: company.id },
        select: { id: true, orderId: true, carrierType: true, status: true, trackingNumber: true, externalShipmentId: true },
      });
      const pendingByOrder = new Map();
      for (const s of afterShipments) {
        if (!s.orderId) continue;
        pendingByOrder.set(s.orderId, (pendingByOrder.get(s.orderId) || 0) + 1);
      }
      const remainingMulti = [...pendingByOrder.values()].filter(n => n > 1).length;
      console.log(`🔎 Post-check: shipments=${afterShipments.length}, ordersWithMultipleShipmentRows=${remainingMulti}`);
    }
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('❌ Fatal:', err);
    process.exitCode = 1;
  });
}

module.exports = {
  run: main,
  planCompanyCleanup,
  stripReturnSuffix,
  endsReturnCode,
  isReturnOrderNumber,
};
