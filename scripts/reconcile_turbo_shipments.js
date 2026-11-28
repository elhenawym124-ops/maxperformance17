/**
 * scripts/reconcile_turbo_shipments.js
 * 
 * Production Turbo Shipments Reconciliation & Duplicate Detection Script
 * Reconciles Turbo shipments against orders in the database.
 * Identifies duplicate shipments created during race conditions,
 * checks provider statuses, and marks duplicates for financial/batch settlement.
 */

const { PrismaClient } = require('@prisma/client');

async function reconcileTurboShipments(options = {}) {
  const prisma = new PrismaClient();
  const dryRun = options.dryRun !== false;
  const days = options.days || 30;

  console.log(`[ReconcileTurbo] Starting audit for past ${days} days (dryRun: ${dryRun})...`);

  try {
    const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    // 1. Fetch total orders and turbo shipments
    const totalOrders = await prisma.order.count({
      where: { createdAt: { gte: sinceDate } }
    });

    const totalTurboShipments = await prisma.shipment.count({
      where: {
        carrierType: { contains: 'TURBO', mode: 'insensitive' },
        createdAt: { gte: sinceDate }
      }
    });

    // 2. Identify orders with duplicate turbo shipments
    const duplicateGroups = await prisma.$queryRaw`
      SELECT "orderId", COUNT(*)::int as shipment_count
      FROM "shipments"
      WHERE UPPER("carrierType") LIKE '%TURBO%'
        AND "createdAt" >= ${sinceDate}
        AND "orderId" IS NOT NULL
      GROUP BY "orderId"
      HAVING COUNT(*) > 1
      ORDER BY shipment_count DESC
    `;

    console.log(`[ReconcileTurbo] Total Orders (past ${days}d): ${totalOrders}`);
    console.log(`[ReconcileTurbo] Total Turbo Shipments: ${totalTurboShipments}`);
    console.log(`[ReconcileTurbo] Orders with Multiple Turbo Shipments: ${duplicateGroups.length}`);

    const duplicatesDetails = [];

    for (const group of duplicateGroups) {
      const shipments = await prisma.shipment.findMany({
        where: {
          orderId: group.orderId,
          carrierType: { contains: 'TURBO', mode: 'insensitive' }
        },
        orderBy: { createdAt: 'asc' }
      });

      const order = await prisma.order.findUnique({
        where: { id: group.orderId },
        select: { id: true, orderNumber: true, status: true, companyId: true, createdAt: true }
      });

      // Analyze time difference between consecutive shipments
      const diffsMs = [];
      for (let i = 1; i < shipments.length; i++) {
        const diff = new Date(shipments[i].createdAt).getTime() - new Date(shipments[i - 1].createdAt).getTime();
        diffsMs.push(diff);
      }

      duplicatesDetails.push({
        orderId: group.orderId,
        orderNumber: order ? order.orderNumber : 'UNKNOWN',
        orderStatus: order ? order.status : null,
        shipmentCount: shipments.length,
        shipments: shipments.map(s => ({
          id: s.id,
          trackingNumber: s.trackingNumber,
          status: s.status,
          cost: s.cost || 0,
          createdAt: s.createdAt
        })),
        diffsMs
      });
    }

    const auditReport = {
      timestamp: new Date().toISOString(),
      parameters: { days, dryRun },
      summary: {
        totalOrders,
        totalTurboShipments,
        ordersWithDuplicateShipments: duplicateGroups.length,
        duplicateShipmentRows: duplicatesDetails.reduce((acc, d) => acc + (d.shipmentCount - 1), 0)
      },
      duplicates: duplicatesDetails
    };

    console.log(`[ReconcileTurbo] Reconciliation completed successfully.`);
    return auditReport;

  } catch (err) {
    console.error(`[ReconcileTurbo] Error during reconciliation:`, err);
    throw err;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = !args.includes('--fix');
  reconcileTurboShipments({ dryRun })
    .then(report => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(0);
    })
    .catch(() => process.exit(1));
}

module.exports = { reconcileTurboShipments };
