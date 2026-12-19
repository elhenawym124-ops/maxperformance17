/**
 * Guards legacy provider-specific bulk endpoints against creating a second active
 * shipment on an order that is already registered with another carrier.
 * Use the unified /api/v1/shipments/bulk-dispatch route to switch carriers safely.
 */
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { getCarrierLabel } = require('../utils/carrierLabels');

const providerFamily = (value) =>
  String(value || '').trim().toUpperCase().replace(/_DEMO$/, '');

function rejectCrossCarrierBulk(providerKey) {
  const expectedFamily = providerFamily(providerKey);
  return async function rejectCrossCarrierBulkMiddleware(req, res, next) {
    try {
      const rawIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds : [];
      const orderRefs = [...new Set(rawIds.map((v) => String(v || '').trim()).filter(Boolean))];
      const companyId = req.user?.companyId;
      if (orderRefs.length === 0 || !companyId) return next();

      const prisma = getSharedPrismaClient();
      const orders = await prisma.order.findMany({
        where: {
          companyId,
          OR: [{ id: { in: orderRefs } }, { orderNumber: { in: orderRefs } }],
        },
        select: {
          id: true,
          orderNumber: true,
          shipments: {
            where: { status: { not: 'CANCELLED' } },
            select: { carrierType: true, status: true, trackingNumber: true },
          },
        },
      });

      const blocked = [];
      for (const order of orders || []) {
        const activeShipments = (order.shipments || []).filter(
          (shipment) => String(shipment.status || '').toUpperCase() !== 'CANCELLED',
        );
        const other = activeShipments.find((shipment) => {
          const family = providerFamily(shipment.carrierType);
          return family && family !== expectedFamily;
        });
        if (other) {
          blocked.push({
            orderNumber: order.orderNumber,
            carrier: getCarrierLabel(other.carrierType, other.carrierType),
            status: other.status,
            trackingNumber: other.trackingNumber || null,
          });
        }
      }

      if (blocked.length > 0) {
        const names = [...new Set(blocked.map((item) => item.carrier))].join('، ');
        return res.status(409).json({
          success: false,
          code: 'ACTIVE_OTHER_CARRIER_SHIPMENT',
          error: `بعض الطلبات مسجلة بالفعل على شركة شحن أخرى (${names}). استخدم «شحن الطلبات» الموحّد لتحويلها بأمان بعد إلغاء الشحنة القديمة.`,
          orders: blocked,
        });
      }

      return next();
    } catch (error) {
      console.warn('[REJECT-CROSS-CARRIER-BULK] guard skipped:', error.message);
      return next();
    }
  };
}

module.exports = { rejectCrossCarrierBulk };
