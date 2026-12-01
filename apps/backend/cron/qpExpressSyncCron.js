/**
 * QP Express Automated Background Status Sync Cron
 * مهمة مجدولة في الخلفية لمزامنة وتحديث حالات شحنات كيو بي إكسبريس تلقائياً
 */

const cron = require('node-cron');
const { getSharedPrismaClient, safeQuery } = require('../services/sharedDatabase');
const QpExpressService = require('../services/qpExpressService');
const { applyCarrierStatus } = require('../services/shipping/carrierStatusSync');

let isRunning = false;

async function runQpExpressStatusSync() {
  if (isRunning) {
    console.log('⏳ [QP-EXPRESS-CRON] Previous sync still active, skipping.');
    return;
  }

  isRunning = true;
  try {
    const prisma = getSharedPrismaClient();
    console.log('🔄 [QP-EXPRESS-CRON] Checking active QP Express shipments for automated status sync...');

    // Find all active shipments with carrierType QP_EXPRESS that are not yet in final states
    const activeShipments = await safeQuery(() =>
      prisma.shipment.findMany({
        where: {
          carrierType: 'QP_EXPRESS',
          status: {
            notIn: ['DELIVERED', 'RETURNED', 'CANCELLED', 'FAILED'],
          },
          trackingNumber: {
            not: null,
          },
        },
        include: {
          order: true,
        },
        take: 100,
      })
    , 2);

    if (!activeShipments || activeShipments.length === 0) {
      console.log('✨ [QP-EXPRESS-CRON] No active shipments pending sync.');
      return;
    }

    console.log(`📦 [QP-EXPRESS-CRON] Found ${activeShipments.length} active shipment(s) to sync.`);
    let updatedCount = 0;

    const servicesByCompany = new Map();
    for (const shipment of activeShipments) {
      try {
        if (!servicesByCompany.has(shipment.companyId)) {
          servicesByCompany.set(shipment.companyId, new QpExpressService({}, shipment.companyId));
        }
        const qpService = servicesByCompany.get(shipment.companyId);
        const tracking = await qpService.trackShipment(shipment.trackingNumber);

        if (tracking && tracking.found) {
          const newStatus = tracking.status;

          // الفانل الموحّد: تحديث الشحنة + سجل الشحنة + مزامنة الطلب.
          // (كان بيحدّث حالة الطلب مباشرة بدون deliveredAt ولا statusHistory ولا إشعار،
          // وحتى بدون أقفال ضد الرجوع للخلف.)
          const result = await applyCarrierStatus({
            providerKey: 'QP_EXPRESS',
            shipment,
            status: newStatus,
            source: 'poll',
            notes: `مزامنة دورية من QP Express (${tracking.status})`,
            payload: tracking,
          }, prisma);

          if (result.changed) updatedCount++;
        }
      } catch (itemErr) {
        console.warn(`⚠️ [QP-EXPRESS-CRON] Error syncing shipment ${shipment.trackingNumber}:`, itemErr.message);
      }
    }

    console.log(`✅ [QP-EXPRESS-CRON] Completed. Synced and updated ${updatedCount}/${activeShipments.length} shipments.`);
  } catch (error) {
    console.error('❌ [QP-EXPRESS-CRON] Background sync job failed:', error.message);
  } finally {
    isRunning = false;
  }
}

function startQpExpressSyncCron() {
  console.log('🚀 [QP-EXPRESS-CRON] Starting QP Express automated status sync scheduler...');

  // Run every 30 minutes: '*/30 * * * *'
  cron.schedule('*/30 * * * *', runQpExpressStatusSync);

  // Initial delayed run 2 minutes after startup
  setTimeout(() => {
    runQpExpressStatusSync().catch((error) => {
      console.error('❌ [QP-EXPRESS-CRON] Initial sync run failed:', error.message);
    });
  }, 2 * 60 * 1000);

  console.log('✅ [QP-EXPRESS-CRON] Automated status sync scheduler started (runs every 30 minutes)');
}

module.exports = {
  startQpExpressSyncCron,
  runQpExpressStatusSync,
};
