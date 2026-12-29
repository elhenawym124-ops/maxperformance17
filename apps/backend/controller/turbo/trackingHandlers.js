const { turboServiceForShipped } = require('../../services/turbo/turboAccounts');
const { getSharedPrismaClient, safeQuery } = require('../../services/sharedDatabase');
const { findOrderByNumber } = require('./helpers');
const { serializeTurboMetadata } = require('../../utils/turbo/turboMetadata');

const trackShipment = async (req, res) => {
  try {
    const { orderId } = req.params;
    const companyId = req.user?.companyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'Company ID is required' });
    const prisma = getSharedPrismaClient();
    let order = await findOrderByNumber(orderId, companyId);
    if (!order) {
      // shipping_customer_answer / shipment_track pass the AWB here, not the order number.
      order = await safeQuery(() => prisma.order.findFirst({
        where: {
          companyId,
          OR: [{ id: orderId }, { turboTrackingNumber: orderId }, { turboShipmentId: orderId }],
        },
        include: { company: { select: { id: true, turboApiKey: true, turboEnabled: true } } },
      }), 3);
    }
    if (!order && prisma.guestOrder?.findFirst) {
      const guest = await safeQuery(() => prisma.guestOrder.findFirst({
        where: {
          companyId,
          OR: [{ id: orderId }, { orderNumber: orderId }, { turboTrackingNumber: orderId }, { turboShipmentId: orderId }],
        },
        include: { company: { select: { id: true, turboApiKey: true, turboEnabled: true } } },
      }), 3);
      if (guest) order = { ...guest, tableType: 'GuestOrder' };
    }

    let companyApiKey = order?.company?.turboApiKey || null;
    if (!companyApiKey) {
      const comp = await safeQuery(() => prisma.company.findUnique({ where: { id: companyId }, select: { turboApiKey: true } }), 2);
      companyApiKey = comp?.turboApiKey || null;
    }

    const key = order?.turboShipmentId || order?.turboTrackingNumber || (/^\d+$/.test(String(orderId || '').trim()) ? String(orderId).trim() : null);
    if (!order && !key) return res.status(404).json({ success: false, error: 'Order not found', searchedValue: orderId });
    if (order && order.companyId !== companyId) return res.status(403).json({ success: false, error: 'Unauthorized access to this order' });
    if (!key) return res.status(400).json({ success: false, error: 'No tracking number found for this order' });

    const turboService = await turboServiceForShipped(prisma, { companyId, apiKey: companyApiKey, order, codes: [key] });
    let matched = null;
    const directRes = await turboService.trackShipment(key).catch(() => null);
    if (directRes?.success && directRes.data) {
      matched = directRes.data;
    }
    if (!matched) {
      const statusResult = await turboService.fetchAllStatuses();
      if (statusResult?.success && statusResult.shipments?.length) {
        matched = statusResult.shipments.find(s => String(s.code) === String(key) || String(s.barCode) === String(key)) || null;
      }
    }
    if (!matched) return res.status(404).json({ success: false, error: 'Shipment not found in Turbo', message: 'لم يتم العثور على الشحنة في نظام Turbo' });

    if (order && matched.internalStatus && matched.internalStatus !== order.turboShipmentStatus) {
      const upd = { turboShipmentStatus: matched.internalStatus, turboMetadata: serializeTurboMetadata(order.turboMetadata, matched.raw || matched), updatedAt: new Date() };
      let trackedStatus = null;
      if (matched.internalStatus === 'delivered') { upd.status = 'DELIVERED'; upd.paymentStatus = 'COMPLETED'; trackedStatus = 'DELIVERED'; }
      else if (matched.internalStatus === 'cancelled') { upd.status = 'CANCELLED'; trackedStatus = 'CANCELLED'; }
      else if (matched.internalStatus === 'returned') { upd.status = 'RETURNED'; trackedStatus = 'RETURNED'; }

      // 🚨 PRODUCTION-FIX (turbo-notification-gap): نفس مشكلة turboStatusSyncService —
      // trackShipment كان بيعدّل status مباشرة من غير إشعار. مرّر التغيير عبر
      // orderService.updateOrderStatus (history + إشعار + side-effects) قبل التحديث المباشر.
      if (trackedStatus && trackedStatus !== order.status && !order.tableType) {
        try {
          const orderService = require('../../services/orderService');
          await orderService.updateOrderStatus(
            order.orderNumber,
            companyId,
            trackedStatus,
            `تحديث تلقائي من تتبع تربو (${matched.internalStatus})`,
            'SYSTEM',
            'Turbo Tracking',
            null,
            true,
            { skipCallAttemptGuard: true, skipTransitionValidation: true }
          );
          console.log(`✅ [TURBO-TRACK] Order ${order.orderNumber} status -> ${trackedStatus} via orderService (notification + history).`);
        } catch (trackErr) {
          console.warn(`⚠️ [TURBO-TRACK] Status update via orderService failed for ${order.orderNumber}:`, trackErr.message);
        }
      }

      if (!order.tableType && order.orderNumber) await prisma.order.updateMany({ where: { orderNumber: order.orderNumber, companyId }, data: upd });
      else if (!order.tableType && order.id) await prisma.order.update({ where: { id: order.id }, data: upd });
    }

    let orderStatusHistory = [];
    if (order && !order.tableType && order.id && prisma.orderStatusHistory?.findMany) {
      orderStatusHistory = await prisma.orderStatusHistory.findMany({
        where: { orderId: order.id },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: { oldStatus: true, status: true, reason: true, changedByName: true, createdAt: true },
      }).catch(() => []);
    }

    const raw = matched.raw || {};
    const receivedAmount =
      matched.receivedAmount ??
      (raw.received_amount !== undefined && raw.received_amount !== null && raw.received_amount !== '' ? Number(raw.received_amount) : null);

    res.json({
      success: true,
      data: {
        ...matched,
        captainName: matched.captainName || matched.captain || raw.captain || order?.turboCaptainName || null,
        captainPhone: matched.captainPhone || matched.captainNumber1 || raw.captain_number1 || order?.turboCaptainPhone || null,
        branchName: matched.branchName || matched.branch || raw.branch || raw.expected_branch || order?.turboBranchName || null,
        delayReason: matched.delayReason || raw.delay_reason || order?.turboDelayReason || null,
        returnReason: matched.returnReason || raw.return_reason || order?.turboReturnReason || null,
        receivedAmount,
        deliveryAttempts: Array.isArray(matched.deliveryAttempts) ? matched.deliveryAttempts : [],
        orderStatusHistory,
        isScheduled: Boolean(order?.isScheduled),
        scheduledDeliveryDate: order?.scheduledDeliveryDate || null,
        scheduledNotes: order?.scheduledNotes || null,
      },
    });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error tracking shipment:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to track shipment' });
  }
};

const syncShipmentStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const companyId = req.user?.companyId;
    if (!companyId) return res.status(403).json({ success: false, error: 'Company ID is required' });
    const prisma = getSharedPrismaClient();
    let order = await findOrderByNumber(orderId, companyId);
    if (!order) order = await safeQuery(() => prisma.order.findUnique({ where: { id: orderId }, include: { company: { select: { id: true, turboApiKey: true, turboEnabled: true } } } }), 3);
    if (!order) return res.status(404).json({ success: false, error: 'Order not found', searchedValue: orderId });
    const shipmentCode = order.turboShipmentId || order.turboTrackingNumber;
    if (!shipmentCode) return res.status(400).json({ success: false, error: 'لم يتم إيجاد كود شحنة تربو لهذا الطلب' });
    if (!order.company?.turboApiKey) return res.status(400).json({ success: false, error: 'مفتاح API الخاص بشركة تربو غير مضبوط للشركة' });
    const turboService = await turboServiceForShipped(prisma, { companyId, apiKey: order.company.turboApiKey, order });
    let matched = null;
    try {
      const searchResult = await turboService.trackShipment(shipmentCode);
      if (searchResult?.success && searchResult.data) {
        matched = { code: shipmentCode, status: searchResult.data.status || searchResult.data.status_text || 'created', statusCode: searchResult.data.status_code || null, internalStatus: searchResult.data.status || searchResult.data.status_text || 'created', raw: searchResult.data };
      }
    } catch (searchErr) { console.warn(`⚠️ [TURBO-SYNC] search-order failed for ${shipmentCode}:`, searchErr.message); }
    if (!matched) {
      const statusResult = await turboService.fetchAllStatuses();
      if (!statusResult?.success || !statusResult.shipments?.length) return res.status(400).json({ success: false, error: 'لم يتم العثور على بيانات تتبع من تربو في آخر 90 يوماً' });
      const targetKeys = new Set([shipmentCode, order.turboShipmentId, order.turboTrackingNumber, order.orderNumber, order.id].filter(Boolean).map(k => String(k).trim().toLowerCase()));
      matched = statusResult.shipments.find(s => { const sC = String(s.code || '').trim().toLowerCase(); const sB = String(s.barCode || s.bar_code || '').trim().toLowerCase(); const sI = String(s.invoice_number || s.invoiceNumber || '').trim().toLowerCase(); const sR = String(s.remote_order_id || s.remoteOrderId || '').trim().toLowerCase(); return targetKeys.has(sC) || targetKeys.has(sB) || targetKeys.has(sI) || targetKeys.has(sR); }) || null;
    }
    const finalStatus = matched ? (matched.internalStatus || matched.status) : (order.turboShipmentStatus || 'created');
    const finalRaw = matched ? (matched.raw || matched) : { code: shipmentCode, status: finalStatus };
    const turboStatusSyncService = require('../../services/turboStatusSyncService');
    const syncResult = await turboStatusSyncService.syncTurboStatusToOrder({ orderId: order.id, orderNumber: order.orderNumber, companyId, rawStatus: finalStatus, payload: finalRaw, isGuestOrder: order.tableType === 'GuestOrder' });
    res.json({ success: true, message: matched ? (matched.status || matched.internalStatus) : (order.turboShipmentStatus || 'غير مكتملة'), data: { status: finalStatus, turboShipmentStatus: finalStatus, orderStatus: syncResult?.order?.status || order.status, systemStatus: syncResult?.order?.status || order.status, currentLocation: matched ? (matched.currentLocation || matched.raw?.location) : 'في انتظاري التسليم لتربو', branch: matched ? (matched.raw?.expected_branch || matched.branch) : null, raw: finalRaw } });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error syncing shipment status:', error);
    res.status(500).json({ success: false, error: error.message || 'فشل سحب ومزامنة حالة الشحنة من تربو' });
  }
};

module.exports = { trackShipment, syncShipmentStatus };
