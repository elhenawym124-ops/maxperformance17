/**
 * LG Express (A2X) Automated Status Sync Cron
 * سحب دوري لحالات شحنات LG Express النشطة — شبكة أمان لا تعتمد على إعداد الويب هوك عند A2X.
 * كل التحديثات تمر عبر الفانل الموحّد carrierStatusSync (حارس نهائي + سجل شحنة + مزامنة الطلب).
 */

const cron = require('node-cron');
const { getSharedPrismaClient, safeQuery } = require('../services/sharedDatabase');
const LgService = require('../services/lgService');
const { applyCarrierStatus } = require('../services/shipping/carrierStatusSync');
const { mapLgStatus } = require('../services/shipping/lgStatusMapping');

const TERMINAL_STATUSES = ['DELIVERED', 'RETURNED', 'RETURNED_AT_COMPANY', 'CANCELLED', 'FAILED', 'LOST'];

let isRunning = false;

async function runLgExpressStatusSync() {
  if (isRunning) {
    console.log('⏳ [LG-EXPRESS-CRON] Previous sync still active, skipping.');
    return;
  }

  isRunning = true;
  try {
    const prisma = getSharedPrismaClient();
    const activeShipments = await safeQuery(
      () => prisma.shipment.findMany({
        where: {
          carrierType: 'LG_EXPRESS',
          status: { notIn: TERMINAL_STATUSES },
          trackingNumber: { not: null },
        },
        orderBy: { updatedAt: 'asc' },
        take: 100,
      }),
      2,
    );

    if (!activeShipments || activeShipments.length === 0) {
      console.log('✨ [LG-EXPRESS-CRON] No active LG shipments pending sync.');
      return;
    }

    const servicesByCompany = new Map();
    let updatedCount = 0;
    let inaccessibleCount = 0;

    for (const shipment of activeShipments) {
      try {
        if (!servicesByCompany.has(shipment.companyId)) {
          servicesByCompany.set(shipment.companyId, new LgService({}, shipment.companyId));
        }
        const lgService = servicesByCompany.get(shipment.companyId);

        let tracking;
        try {
          tracking = await lgService.trackShipment(shipment.trackingNumber);
        } catch (trackErr) {
          // صفوف قديمة بأكواد لا تخص حساب A2X الحالي (أو حُذفت عنده) ترمي
          // "This action is unauthorized" — نتخطاها بهدوء بدل لوج كل دورة.
          if (/unauthorized|not found/i.test(trackErr.message || '')) {
            inaccessibleCount++;
            continue;
          }
          throw trackErr;
        }

        if (!tracking?.success) continue;

        const mapped = mapLgStatus({ name: tracking.status });
        const result = await applyCarrierStatus({
          providerKey: 'LG_EXPRESS',
          shipment,
          status: mapped.status,
          orderStatus: mapped.orderStatus,
          source: 'poll',
          notes: `مزامنة دورية من LG Express (${tracking.status || mapped.reason})`,
          payload: tracking.raw || null,
        }, prisma);

        if (result.changed) updatedCount++;
      } catch (itemErr) {
        console.warn(`⚠️ [LG-EXPRESS-CRON] Error syncing ${shipment.trackingNumber}:`, itemErr.message);
      }
    }

    if (updatedCount > 0) {
      console.log(`✅ [LG-EXPRESS-CRON] Updated ${updatedCount}/${activeShipments.length} shipment(s).`);
    }
    if (inaccessibleCount > 0) {
      console.log(`⏭️ [LG-EXPRESS-CRON] Skipped ${inaccessibleCount} shipment(s) not accessible on this A2X account.`);
    }
  } catch (error) {
    console.error('❌ [LG-EXPRESS-CRON] Background sync job failed:', error.message);
  } finally {
    isRunning = false;
  }
}

function startLgExpressSyncCron() {
  console.log('🚀 [LG-EXPRESS-CRON] Starting LG Express automated status sync scheduler...');

  // كل 10 دقائق: A2X لا توفّر ويب هوك خارجي للتاجر (تحقّقنا من السكيما والواجهة)،
  // فالسحب هو القناة الفعلية لتحديث الحالات — فخفّضنا الدورة من 30 دقيقة.
  cron.schedule('*/10 * * * *', runLgExpressStatusSync);

  // تشغيل أولي بعد 3 دقائق من إقلاع السيرفر
  setTimeout(() => {
    runLgExpressStatusSync();
  }, 3 * 60 * 1000);
}

module.exports = {
  runLgExpressStatusSync,
  startLgExpressSyncCron,
};
