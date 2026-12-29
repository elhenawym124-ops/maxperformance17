const BostaService = require('../services/bostaService');
const { getSharedPrismaClient, safeQuery } = require('../services/sharedDatabase');
const { calculateCollectableCodAmount } = require('../utils/shippingFinancialUtils');
const { findDefaultCarrier, resolveNewShipmentAccount } = require('../services/shipping/carrierAccounts');
const { bostaServiceForShipped } = require('../services/shipping/bostaAccounts');
const {
  buildOrderDispatchLockKeys,
  acquireDispatchLock,
  releaseDispatchLock,
  findActiveShipmentConflict,
  resolvePostBookingOrderStatus,
} = require('../services/shipping/shipmentDispatchLock');

/** Client of the account that holds this parcel. */
const getShippedService = (req, code) =>
  bostaServiceForShipped(getSharedPrismaClient(), { companyId: req.user.companyId, code });

const getService = async (req) => {
  const { companyId } = req.user;
  const prisma = getSharedPrismaClient();
  return { service: new BostaService(null, companyId), prisma };
};

exports.createShipment = async (req, res) => {
  let lock = null;
  try {
    const prisma = getSharedPrismaClient();
    const { orderId } = req.params;
    const companyId = req.user.companyId;
    const account = await resolveNewShipmentAccount(prisma, companyId, 'BOSTA', req.body?.shippingCompanyId);
    const service = new BostaService(account?.apiKey || null, companyId);

    const orderRef = await safeQuery(() =>
      prisma.order.findFirst({
        where: { OR: [{ id: orderId }, { orderNumber: orderId }], companyId },
        select: { id: true, orderNumber: true },
      })
    , 2);
    if (!orderRef) return res.status(404).json({ success: false, error: 'الطلب غير موجود' });

    lock = await acquireDispatchLock(buildOrderDispatchLockKeys(companyId, orderRef));
    if (!lock.acquired) {
      return res.status(409).json({
        success: false,
        code: 'SHIPMENT_IN_FLIGHT',
        error: 'جاري إرسال هذا الطلب لشركة الشحن بالفعل. انتظر لحظات ثم حدّث الصفحة.',
      });
    }

    const order = await safeQuery(() =>
      prisma.order.findFirst({
        where: { id: orderRef.id, companyId },
        include: {
          customer: true,
          orderItems: { include: { product: true } },
          shipments: {
            orderBy: { createdAt: 'desc' },
            take: 10,
          },
        },
      })
    , 2);

    if (!order) return res.status(404).json({ success: false, error: 'الطلب غير موجود' });

    // 🛡️ منع شحن الطلبات المكررة، الملغاة، أو المرتجعة
    const invalidShippingStatuses = ['DUPLICATE_ORDER', 'CANCELLED', 'RETURNED', 'REFUNDED', 'TRASH', 'LOST'];
    if (invalidShippingStatuses.includes(String(order.status || '').toUpperCase())) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_ORDER_STATUS_FOR_SHIPPING',
        error: `لا يمكن شحن هذا الطلب لبوسطة لأن حالته هي: ${order.status}`,
        orderStatus: order.status
      });
    }

    // 🛡️ منع شحن الطلب إذا كان بانتظار اعتماد الخصم
    const orderMetadata = typeof order.metadata === 'string' ? JSON.parse(order.metadata || '{}') : (order.metadata || {});
    if (orderMetadata.discountApprovalStatus === 'PENDING_APPROVAL') {
      return res.status(400).json({
        success: false,
        code: 'DISCOUNT_APPROVAL_PENDING',
        error: 'لا يمكن شحن هذا الطلب لبوسطة قبل اعتماد الخصم من قِبل الإدارة أو إلغائه'
      });
    }

    const conflict = findActiveShipmentConflict(order.shipments, order, 'BOSTA');
    if (conflict) {
      const msg = conflict.type === 'SAME_CARRIER'
        ? `يوجد شحنة بوستا مسجلة بالفعل لهذا الطلب (بوليصة #${conflict.trackingNumber})`
        : `الطلب مشحون بالفعل مع شركة أخرى (${conflict.carrierType} — بوليصة #${conflict.trackingNumber}). ألغِ الشحنة الحالية أولاً.`;
      return res.status(400).json({ success: false, code: conflict.code, error: msg });
    }

    const payload = service.formatOrderForBosta(order, order.customer);
    const result = await service.createDelivery(payload);

    // Update only a pending/untracked Bosta row; keep historical cancelled rows untouched.
    const existingShipment = (order.shipments || []).find(
      (s) =>
        String(s.carrierType || '').toUpperCase() === 'BOSTA' &&
        !['CANCELLED', 'FAILED'].includes(String(s.status || '').toUpperCase()) &&
        !s.trackingNumber &&
        !s.externalShipmentId,
    ) || null;

    const bostaCompany = account || await safeQuery(() =>
      prisma.shippingCompany.findFirst({
        where: { companyId, providerKey: 'BOSTA' },
        select: { id: true },
      })
    , 2);

    const computedCodAmount = calculateCollectableCodAmount(order);

    if (existingShipment) {
      await safeQuery(() =>
        prisma.shipment.update({
          where: { id: existingShipment.id },
          data: {
            externalShipmentId: result._id,
            trackingNumber: result.trackingNumber,
            shippingCompanyId: bostaCompany?.id || existingShipment.shippingCompanyId,
            status: 'CREATED',
            carrierType: 'BOSTA',
            ...(existingShipment.codAmount === null ? { codAmount: computedCodAmount } : {}),
            metadata: JSON.stringify({
              bostaDeliveryId: result._id,
              bostaTrackingNumber: result.trackingNumber,
            }),
          },
        })
      , 2);
    } else {
      await safeQuery(() =>
        prisma.shipment.create({
          data: {
            companyId,
            orderId: order.id,
            shippingCompanyId: bostaCompany?.id || null,
            externalShipmentId: result._id,
            trackingNumber: result.trackingNumber,
            status: 'CREATED',
            carrierType: 'BOSTA',
            codAmount: computedCodAmount,
            destinationGovernorate: order.governorate || null,
            destinationCity: order.city || null,
            destinationAddress: order.customerAddress || order.shippingAddress || null,
            cost: order.shipping !== null && order.shipping !== undefined ? Number(order.shipping) : null,
            metadata: JSON.stringify({
              bostaDeliveryId: result._id,
              bostaTrackingNumber: result.trackingNumber,
            }),
          },
        })
      , 2);
    }
    let orderMeta = {};
    try {
      orderMeta = typeof order.metadata === 'string' ? JSON.parse(order.metadata) : (order.metadata || {});
    } catch (e) {}
    orderMeta.trackingNumber = String(result.trackingNumber);
    orderMeta.shippingCarrier = 'BOSTA';
    orderMeta.bostaDeliveryId = result._id;

    const nextOrderStatus = resolvePostBookingOrderStatus(order.status);
    await safeQuery(() =>
      prisma.order.update({
        where: { id: order.id },
        data: {
          status: nextOrderStatus,
          customStatusCode: null,
          shippingCompanyId: bostaCompany?.id || undefined,
          providerKey: 'BOSTA',
          trackingNumber: String(result.trackingNumber),
          metadata: JSON.stringify(orderMeta),
          statusHistory: {
            create: {
              status: nextOrderStatus,
              oldStatus: order.status,
              providerKey: 'BOSTA',
              reason: `تم إنشاء بوليصة بوستا برقم ${result.trackingNumber}`,
              changedBy: req.user?.id || 'SYSTEM',
            },
          },
        },
      })
    , 2);

    res.json({ success: true, data: result, message: `تم إنشاء الشحنة بنجاح برقم تتبع ${result.trackingNumber}` });
  } catch (error) {
    console.error('[BOSTA] createShipment error:', error);
    res.status(error.statusCode || 500).json({ success: false, error: error.message });
  } finally {
    await releaseDispatchLock(lock);
  }
};

exports.bulkCreateShipments = async (req, res) => {
  try {
    const { service, prisma } = await getService(req);
    const { orderIds } = req.body || {};

    if (!orderIds || !Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ success: false, error: 'يرجى تحديد الطلبات المراد شحنها' });
    }

    const invalidShippingStatuses = ['DUPLICATE_ORDER', 'CANCELLED', 'RETURNED', 'REFUNDED', 'TRASH', 'LOST'];

    const orders = await safeQuery(() =>
      prisma.order.findMany({
        where: {
          OR: [
            { id: { in: orderIds } },
            { orderNumber: { in: orderIds } },
          ],
          status: { notIn: invalidShippingStatuses },
          companyId: req.user.companyId,
        },
        include: {
          customer: true,
          orderItems: { include: { product: true } },
          shipments: {
            where: { carrierType: 'BOSTA' },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      })
    , 2);

    let successCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    const results = [];
    const processedPhonesInBatch = new Set();

    const bostaCompany = await safeQuery(() =>
      findDefaultCarrier(prisma, req.user.companyId, 'BOSTA', {
        where: { companyId: req.user.companyId, providerKey: 'BOSTA' },
        select: { id: true },
      })
    , 2);

    for (const order of orders) {
      if (invalidShippingStatuses.includes(String(order.status || '').toUpperCase())) {
        skippedCount++;
        results.push({ orderId: order.id, orderNumber: order.orderNumber, success: false, skipped: true, reason: `حالة الطلب غير مؤهلة للشحن (${order.status})` });
        continue;
      }

      const existingBostaShipment = order.shipments?.[0];
      if (existingBostaShipment?.trackingNumber && existingBostaShipment.carrierType === 'BOSTA') {
        skippedCount++;
        results.push({ orderId: order.id, orderNumber: order.orderNumber, success: true, skipped: true, trackingNumber: existingBostaShipment.trackingNumber });
        continue;
      }

      const customerPhone = order.customerPhone || order.customer?.phone || order.phone || '';
      const cleanPhone = String(customerPhone)
        .replace(/[\u0660-\u0669]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
        .replace(/\D/g, '')
        .slice(-10);

      if (cleanPhone && cleanPhone.length >= 8) {
        if (processedPhonesInBatch.has(cleanPhone)) {
          skippedCount++;
          results.push({ orderId: order.id, orderNumber: order.orderNumber, success: false, skipped: true, reason: 'طلب مكرر لنفس العميل داخل نفس دفعة الشحن' });
          continue;
        }
        processedPhonesInBatch.add(cleanPhone);
      }

      try {
        const payload = service.formatOrderForBosta(order, order.customer);
        const result = await service.createDelivery(payload);

        const computedCodAmount = calculateCollectableCodAmount(order);

        if (existingBostaShipment) {
          await safeQuery(() =>
            prisma.shipment.update({
              where: { id: existingBostaShipment.id },
              data: {
                shippingCompanyId: bostaCompany?.id || existingBostaShipment.shippingCompanyId || null,
                externalShipmentId: result._id,
                trackingNumber: result.trackingNumber,
                status: 'CREATED',
                carrierType: 'BOSTA',
                ...(existingBostaShipment.codAmount === null ? { codAmount: computedCodAmount } : {}),
                metadata: JSON.stringify({
                  bostaDeliveryId: result._id,
                  bostaTrackingNumber: result.trackingNumber,
                }),
              },
            })
          , 2);
        } else {
          await safeQuery(() =>
            prisma.shipment.create({
              data: {
                companyId: req.user.companyId,
                orderId: order.id,
                shippingCompanyId: bostaCompany?.id || null,
                externalShipmentId: result._id,
                trackingNumber: result.trackingNumber,
                status: 'CREATED',
                carrierType: 'BOSTA',
                codAmount: computedCodAmount,
                destinationGovernorate: order.governorate || null,
                destinationCity: order.city || null,
                destinationAddress: order.customerAddress || order.shippingAddress || null,
                cost: order.shipping !== null && order.shipping !== undefined ? Number(order.shipping) : null,
                metadata: JSON.stringify({
                  bostaDeliveryId: result._id,
                  bostaTrackingNumber: result.trackingNumber,
                }),
              },
            })
          , 2);
        }

        successCount++;
        results.push({ orderId: order.id, orderNumber: order.orderNumber, success: true, trackingNumber: result.trackingNumber });
      } catch (err) {
        failedCount++;
        results.push({ orderId: order.id, orderNumber: order.orderNumber, success: false, error: err.message });
      }
    }

    res.json({
      success: true,
      data: {
        total: orderIds.length,
        success: successCount,
        failed: failedCount,
        skipped: skippedCount,
        results,
      },
    });
  } catch (error) {
    console.error('[BOSTA] bulkCreateShipments error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.trackShipment = async (req, res) => {
  try {
    const { trackingNumber } = req.params;
    const service = await getShippedService(req, trackingNumber);
    const result = await service.trackDelivery(trackingNumber);
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.cancelShipment = async (req, res) => {
  try {
    const { deliveryId } = req.params;
    const service = await getShippedService(req, deliveryId);
    const result = await service.terminateDelivery(deliveryId);
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.printAWB = async (req, res) => {
  try {
    const { deliveryId } = req.params;
    const service = await getShippedService(req, deliveryId);
    const result = await service.printAWB(deliveryId);
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.getOrderShipment = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { orderId } = req.params;
    const prisma = getSharedPrismaClient();

    let targetOrderId = orderId;
    const order = await safeQuery(() =>
      prisma.order.findFirst({
        where: {
          OR: [{ id: orderId }, { orderNumber: orderId }],
          companyId,
        },
        select: { id: true },
      })
    , 2);

    if (order) targetOrderId = order.id;

    const shipment = await safeQuery(() =>
      prisma.shipment.findFirst({
        where: { orderId: targetOrderId, companyId, carrierType: 'BOSTA' },
        orderBy: { createdAt: 'desc' },
      })
    , 2);
    res.json({ success: true, data: shipment });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.getCities = async (req, res) => {
  try {
    const { service } = await getService(req);
    const result = await service.getAllCities();
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.getCityZones = async (req, res) => {
  try {
    const { service } = await getService(req);
    const { cityId } = req.params;
    const result = await service.getCityZones(cityId);
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};
