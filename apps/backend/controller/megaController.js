const MegaService = require('../services/megaService');
const { getSharedPrismaClient, safeQuery } = require('../services/sharedDatabase');
const { MEGA_STATUS_MAP } = require('../services/mega/megaStatusMap');
const { generateMegaWaybillHTML } = require('./mega/waybillTemplate');
const crypto = require('crypto');
const { parseSettings, encryptCredential, decryptCredential } = require('../services/mega/megaCredentials');

const INVALID_SHIPPING_STATUSES = [
  'DUPLICATE_ORDER',
  'CANCELLED',
  'RETURNED',
  'PARTIALLY_RETURNED',
  'REFUNDED',
  'TRASH',
  'LOST',
  'DELIVERED',
];

const getRequestCompanyId = (req) =>
  req.user?.effectiveCompanyId || req.user?.companyId;

const parseMetadata = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
};

const getMegaCarrier = (prisma, companyId) =>
  safeQuery(() =>
    prisma.shippingCompany.findFirst({
      where: { companyId, providerKey: 'MEGA', isActive: true },
      select: { id: true, name: true, apiKey: true, apiUrl: true, settings: true },
    })
  , 2);

const hasExistingMegaShipment = (order, existingShipment) => {
  if (existingShipment?.trackingNumber || existingShipment?.externalShipmentId) return true;
  return String(order?.providerKey || '').toUpperCase() === 'MEGA' && Boolean(order?.trackingNumber);
};

const INACTIVE_SHIPMENT_STATUSES = new Set(['CANCELLED', 'FAILED', 'RETURNED']);
const isMegaShipment = (shipment) => String(shipment?.carrierType || '').toUpperCase() === 'MEGA';

/** A live booking with another carrier: shipping it to Mega too would double-dispatch the parcel. */
const findOtherCarrierDispatch = (shipments = []) =>
  shipments.find(
    (s) =>
      !isMegaShipment(s) &&
      (s.trackingNumber || s.externalShipmentId) &&
      !INACTIVE_SHIPMENT_STATUSES.has(String(s.status || '').toUpperCase()),
  ) || null;

// Same keys as the auto-create and Turbo dispatch paths so a click, a bulk run and an
// automation can never book the same order twice.
const dispatchLockKeys = (companyId, order) => [
  `provider:${companyId}:${order.id}`,
  `${companyId}:${order.id}`,
  order.orderNumber ? `${companyId}:${order.orderNumber}` : null,
];

const persistMegaShipmentResult = async ({
  prisma,
  companyId,
  userId,
  order,
  carrier,
  result,
  existingShipment = null,
}) => {
  const megaMeta = {
    providerKey: 'MEGA',
    megaTrackingNumber: result.trackingNumber,
    megaExternalShipmentId: result.externalShipmentId,
    megaProviderStatus: result.providerStatus || null,
    megaQrCode: result.data?.qr_code || null,
    megaSectorStoreName: result.data?.sector_store_name || null,
    megaSyncedAt: new Date().toISOString(),
  };

  const shipment = existingShipment
    ? await safeQuery(() =>
        prisma.shipment.update({
          where: { id: existingShipment.id },
          data: {
            shippingCompanyId: carrier.id,
            carrierType: 'MEGA',
            status: 'CREATED',
            trackingNumber: result.trackingNumber,
            externalShipmentId: result.externalShipmentId,
            labelUrl: result.labelUrl || existingShipment.labelUrl,
            cost: result.cost ?? existingShipment.cost,
            metadata: JSON.stringify({ ...parseMetadata(existingShipment.metadata), ...megaMeta, providerResponse: result.data || null }),
          },
        })
      , 2)
    : await safeQuery(() =>
        prisma.shipment.create({
          data: {
            companyId,
            orderId: order.id,
            shippingCompanyId: carrier.id,
            carrierType: 'MEGA',
            status: 'CREATED',
            trackingNumber: result.trackingNumber,
            externalShipmentId: result.externalShipmentId,
            labelUrl: result.labelUrl || null,
            cost: result.cost ?? null,
            destinationGovernorate: order.governorate || null,
            destinationCity: order.city || null,
            destinationAddress: order.customerAddress || order.shippingAddress || null,
            currency: order.currency || 'EGP',
            metadata: JSON.stringify({ ...megaMeta, providerResponse: result.data || null }),
          },
        })
      , 2);

  const orderMetadata = {
    ...parseMetadata(order.metadata),
    trackingNumber: String(result.trackingNumber),
    shippingCarrier: 'MEGA',
    providerKey: 'MEGA',
    megaTrackingNumber: String(result.trackingNumber),
    megaExternalShipmentId: result.externalShipmentId,
  };

  const currentOrderStatus = String(order.status || '').toUpperCase();
  const postShipmentStatuses = new Set([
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
  // Generating a Mega waybill confirms the order; it becomes SHIPPED only
  // when Mega reports an actual pickup/transit status via webhook.
  const nextOrderStatus = postShipmentStatuses.has(currentOrderStatus) ? currentOrderStatus : 'CONFIRMED';
  const shouldRecordStatusChange =
    nextOrderStatus !== currentOrderStatus || Boolean(order.customStatusCode);
  await safeQuery(() =>
    prisma.order.update({
      where: { id: order.id },
      data: {
        status: nextOrderStatus,
        customStatusCode: null,
        shippingCompanyId: carrier.id,
        providerKey: 'MEGA',
        trackingNumber: String(result.trackingNumber),
        metadata: JSON.stringify(orderMetadata),
        ...(shouldRecordStatusChange
          ? {
              statusHistory: {
                create: {
                  status: nextOrderStatus,
                  oldStatus: order.status,
                  providerKey: 'MEGA',
                  reason: `تم إنشاء بوليصة ميجا برقم ${result.trackingNumber}`,
                  changedBy: userId || 'SYSTEM',
                  userName: 'Mega',
                },
              },
            }
          : {}),
      },
    })
  , 2);

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    shipmentId: shipment?.id || null,
    trackingNumber: result.trackingNumber,
    labelUrl: result.labelUrl || null,
    providerKey: 'MEGA',
    shippingCompanyId: carrier.id,
    data: result.data,
  };
};

const shippingError = (message, statusCode, code) =>
  Object.assign(new Error(message), { statusCode, ...(code ? { code } : {}) });

// Every check runs inside the dispatch lock: checking first and locking after let a second
// click pass the check, wait for the first request to release, then book the order again.
const createShipmentForOrder = async ({ prisma, companyId, userId, orderId }) => {
  const ref = await safeQuery(() =>
    prisma.order.findFirst({
      where: { companyId, OR: [{ id: String(orderId) }, { orderNumber: String(orderId) }] },
      select: { id: true, orderNumber: true },
    })
  , 2);
  if (!ref) throw shippingError('الطلب غير موجود', 404);

  const { acquireDispatchLock, releaseDispatchLock } = require('../services/shipping/shipmentDispatchLock');
  const lock = await acquireDispatchLock(dispatchLockKeys(companyId, ref));
  if (!lock.acquired) {
    throw shippingError('جاري إرسال هذا الطلب لشركة الشحن بالفعل. انتظر لحظات ثم حدّث الصفحة.', 409, 'SHIPMENT_IN_FLIGHT');
  }
  try {
    return await createShipmentLocked({ prisma, companyId, userId, orderId: ref.id });
  } finally {
    await releaseDispatchLock(lock);
  }
};

const createShipmentLocked = async ({ prisma, companyId, userId, orderId }) => {
  const order = await safeQuery(() =>
    prisma.order.findFirst({
      where: { companyId, id: String(orderId) },
      include: {
        customer: true,
        orderItems: { include: { product: true } },
        shipments: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    })
  , 2);
  if (!order) throw shippingError('الطلب غير موجود', 404);

  if (INVALID_SHIPPING_STATUSES.includes(String(order.status || '').toUpperCase())) {
    throw shippingError(`لا يمكن شحن هذا الطلب لميجا لأن حالته هي: ${order.status}`, 400, 'INVALID_ORDER_STATUS_FOR_SHIPPING');
  }

  if (parseMetadata(order.metadata).discountApprovalStatus === 'PENDING_APPROVAL') {
    throw shippingError('لا يمكن شحن هذا الطلب لميجا قبل اعتماد الخصم من قِبل الإدارة أو إلغائه', 400, 'DISCOUNT_APPROVAL_PENDING');
  }

  const carrier = await getMegaCarrier(prisma, companyId);
  if (!carrier) {
    throw shippingError('لم يتم تفعيل شركة شحن ميجا لهذا المتجر. فعّلها وأدخل بيانات الاعتماد أولاً.', 400, 'MEGA_NOT_CONFIGURED');
  }

  const shipments = order.shipments || [];
  const existingShipment = shipments.find(isMegaShipment) || null;
  if (hasExistingMegaShipment(order, existingShipment)) {
    const existingTracking = existingShipment?.trackingNumber || order.trackingNumber;
    throw shippingError(
      `يوجد شحنة ميجا مسجلة بالفعل لهذا الطلب${existingTracking ? ` (بوليصة #${existingTracking})` : ''}`,
      400,
      'SHIPMENT_ALREADY_EXISTS',
    );
  }

  const otherDispatch = findOtherCarrierDispatch(shipments);
  if (otherDispatch) {
    throw shippingError(
      `الطلب مشحون بالفعل مع شركة أخرى (${otherDispatch.carrierType || 'غير محدد'} — بوليصة #${otherDispatch.trackingNumber || otherDispatch.externalShipmentId}). ألغِ الشحنة الحالية أولاً.`,
      400,
      'SHIPPED_WITH_OTHER_CARRIER',
    );
  }

  const service = new MegaService(null, companyId);
  const payload = service.formatOrderForMega(order, order.customer || {}, order.orderItems || []);
  const result = await service.createShipment(payload);
  if (!result.success || !result.trackingNumber) {
    throw shippingError('لم يُرجع خادم ميجا رقم بوليصة صالح', 502);
  }

  return persistMegaShipmentResult({
    prisma,
    companyId,
    userId,
    order,
    carrier,
    result,
    existingShipment,
  });
};

exports.createShipment = async (req, res) => {
  try {
    const companyId = getRequestCompanyId(req);
    const prisma = getSharedPrismaClient();
    const data = await createShipmentForOrder({
      prisma,
      companyId,
      userId: req.user?.id,
      orderId: req.params.orderId,
    });
    res.json({
      success: true,
      data,
      message: `تم إنشاء بوليصة ميجا بنجاح برقم ${data.trackingNumber}`,
    });
  } catch (error) {
    console.error('[MEGA] createShipment error:', error);
    res.status(error.statusCode || 500).json({
      success: false,
      code: error.code,
      error: error.message,
    });
  }
};

exports.bulkCreateShipments = async (req, res) => {
  try {
    const companyId = getRequestCompanyId(req);
    const prisma = getSharedPrismaClient();
    const rawOrderIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds : [];
    const orderIds = [...new Set(rawOrderIds.map((id) => String(id)).filter(Boolean))];

    if (orderIds.length === 0) {
      return res.status(400).json({ success: false, error: 'يرجى تحديد الطلبات المراد شحنها' });
    }

    const carrier = await getMegaCarrier(prisma, companyId);
    if (!carrier) {
      return res.status(400).json({
        success: false,
        error: 'لم يتم تفعيل شركة شحن ميجا لهذا المتجر. فعّلها وأدخل بيانات الاعتماد أولاً.',
      });
    }

    const refs = await safeQuery(() =>
      prisma.order.findMany({
        where: {
          companyId,
          OR: [{ id: { in: orderIds } }, { orderNumber: { in: orderIds } }],
        },
        select: { id: true, orderNumber: true },
        take: 1000,
      })
    , 2) || [];

    const refById = new Map();
    for (const ref of refs) {
      refById.set(String(ref.id), ref);
      if (ref.orderNumber) refById.set(String(ref.orderNumber), ref);
    }

    // Lock before reading eligibility so a concurrent click/automation cannot book the same order.
    const { acquireDispatchLock, releaseDispatchLock } = require('../services/shipping/shipmentDispatchLock');
    const locks = [];
    const inFlight = new Set();
    for (const ref of refs) {
      const lock = await acquireDispatchLock(dispatchLockKeys(companyId, ref));
      if (lock.acquired) locks.push(lock);
      else inFlight.add(String(ref.id));
    }

    const buckets = { success: [], failed: [], skipped: [] };
    try {
      const lockedIds = refs.map((ref) => String(ref.id)).filter((id) => !inFlight.has(id));
      const orders = lockedIds.length === 0 ? [] : (await safeQuery(() =>
        prisma.order.findMany({
          where: { companyId, id: { in: lockedIds } },
          include: {
            customer: true,
            orderItems: { include: { product: true, productVariant: true } },
            shipments: { orderBy: { createdAt: 'desc' }, take: 10 },
          },
        })
      , 2)) || [];
      const byId = new Map(orders.map((order) => [String(order.id), order]));

      const service = new MegaService(null, companyId);
      const candidates = [];
      const seen = new Set();

      for (const requestedId of orderIds) {
        const ref = refById.get(requestedId);
        const order = ref ? byId.get(String(ref.id)) : null;
        if (ref && seen.has(String(ref.id))) continue;
        if (ref) seen.add(String(ref.id));

        if (ref && inFlight.has(String(ref.id))) {
          buckets.skipped.push({ orderId: ref.id, orderNumber: ref.orderNumber, reason: 'جاري إرسال هذا الطلب لشركة الشحن بالفعل' });
          continue;
        }
        if (!order) {
          buckets.failed.push({ orderId: requestedId, orderNumber: requestedId, error: 'الطلب غير موجود' });
          continue;
        }

        if (INVALID_SHIPPING_STATUSES.includes(String(order.status || '').toUpperCase())) {
          buckets.skipped.push({
            orderId: order.id,
            orderNumber: order.orderNumber,
            reason: `حالة الطلب غير مؤهلة للشحن (${order.status})`,
          });
          continue;
        }

        if (parseMetadata(order.metadata).discountApprovalStatus === 'PENDING_APPROVAL') {
          buckets.skipped.push({
            orderId: order.id,
            orderNumber: order.orderNumber,
            reason: 'الطلب بانتظار اعتماد الخصم من قِبل الإدارة',
          });
          continue;
        }

        const shipments = order.shipments || [];
        const existingShipment = shipments.find(isMegaShipment) || null;
        if (hasExistingMegaShipment(order, existingShipment)) {
          buckets.skipped.push({
            orderId: order.id,
            orderNumber: order.orderNumber,
            reason: 'يوجد شحنة ميجا مسجلة بالفعل',
            trackingNumber: existingShipment?.trackingNumber || order.trackingNumber || null,
          });
          continue;
        }

        const otherDispatch = findOtherCarrierDispatch(shipments);
        if (otherDispatch) {
          buckets.skipped.push({
            orderId: order.id,
            orderNumber: order.orderNumber,
            reason: `مشحون بالفعل مع ${otherDispatch.carrierType || 'شركة أخرى'}`,
            trackingNumber: otherDispatch.trackingNumber || otherDispatch.externalShipmentId || null,
          });
          continue;
        }

        candidates.push({
          order,
          existingShipment,
          orderData: service.formatOrderForMega(order, order.customer || {}, order.orderItems || []),
        });
      }

      if (candidates.length > 0) {
        let bulkResults = [];
        try {
          bulkResults = await service.createShipmentsBulk(candidates.map((c) => c.orderData));
        } catch (error) {
          console.error('[MEGA] bulkCreateShipments service error:', error);
          bulkResults = candidates.map(() => ({ success: false, error: error.message || 'فشل في إنشاء الشحنة' }));
        }

        for (let i = 0; i < candidates.length; i += 1) {
          const candidate = candidates[i];
          const result = bulkResults[i];
          if (!result || !result.success || !result.trackingNumber) {
            buckets.failed.push({
              orderId: candidate.order.id,
              orderNumber: candidate.order.orderNumber,
              error: result?.error || 'فشل في إنشاء الشحنة',
            });
            continue;
          }
          try {
            const saved = await persistMegaShipmentResult({
              prisma,
              companyId,
              userId: req.user?.id,
              order: candidate.order,
              carrier,
              result,
              existingShipment: candidate.existingShipment,
            });
            buckets.success.push({
              orderId: saved.orderId,
              orderNumber: saved.orderNumber,
              shipmentId: saved.shipmentId,
              trackingNumber: saved.trackingNumber,
            });
          } catch (error) {
            buckets.failed.push({
              orderId: candidate.order.id,
              orderNumber: candidate.order.orderNumber,
              error: `تعذر حفظ الشحنة: ${error.message}`,
            });
          }
        }
      }
    } finally {
      for (const lock of locks) await releaseDispatchLock(lock);
    }

    const total = orderIds.length;
    res.json({
      success: true,
      data: {
        total,
        success: buckets.success.length,
        failed: buckets.failed.length,
        skipped: buckets.skipped.length,
        successfulCount: buckets.success.length,
        failedCount: buckets.failed.length,
        results: buckets,
      },
      message: `تم إنشاء ${buckets.success.length} بوليصة ميجا من أصل ${total}`,
    });
  } catch (error) {
    console.error('[MEGA] bulkCreateShipments error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.getOrderShipment = async (req, res) => {
  try {
    const companyId = getRequestCompanyId(req);
    const prisma = getSharedPrismaClient();
    const orderId = String(req.params.orderId);

    const order = await safeQuery(() =>
      prisma.order.findFirst({
        where: { companyId, OR: [{ id: orderId }, { orderNumber: orderId }] },
        select: { id: true },
      })
    , 2);

    if (!order) return res.status(404).json({ success: false, error: 'الطلب غير موجود' });

    const shipment = await safeQuery(() =>
      prisma.shipment.findFirst({
        where: { orderId: order.id, companyId, carrierType: 'MEGA' },
        orderBy: { createdAt: 'desc' },
      })
    , 2);

    res.json({ success: true, data: shipment });
  } catch (error) {
    console.error('[MEGA] getOrderShipment error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * Mega has no polling/tracking endpoint — status updates arrive by webhook.
 * This endpoint returns the locally stored (webhook-synced) shipment status.
 */
exports.trackShipment = async (req, res) => {
  try {
    const companyId = getRequestCompanyId(req);
    const prisma = getSharedPrismaClient();
    const trackingNumber = String(req.params.trackingNumber || '').trim();

    if (!trackingNumber) {
      return res.status(400).json({ success: false, error: 'رقم التتبع مطلوب' });
    }

    const shipment = await safeQuery(() =>
      prisma.shipment.findFirst({
        where: {
          companyId,
          carrierType: 'MEGA',
          OR: [{ trackingNumber }, { externalShipmentId: trackingNumber }],
        },
        orderBy: { createdAt: 'desc' },
      })
    , 2);

    if (!shipment) {
      return res.status(404).json({ success: false, error: 'لم يتم العثور على شحنة ميجا بهذا الرقم' });
    }

    const meta = parseMetadata(shipment.metadata);
    res.json({
      success: true,
      data: {
        providerKey: 'MEGA',
        trackingNumber,
        providerStatus: meta.megaStatusAr || meta.megaStatusEn || meta.megaStatusId || null,
        statusId: meta.megaStatusId || null,
        mapsToSystem: meta.megaMapsToSystem || shipment.status || null,
        source: 'webhook',
        requestedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('[MEGA] trackShipment error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/** Mega sectors (read-only) pulled with the tenant's saved credentials. */
exports.getSectors = async (req, res) => {
  try {
    const companyId = getRequestCompanyId(req);
    const service = new MegaService(null, companyId);
    const sectors = await service.getAllSectors({ useCache: false });
    const data = sectors.map((sector) => ({
      id: sector.id,
      name: sector.name,
      key_words: sector.key_words,
      gov_id: sector.gov_id,
      gov_name: sector.gov_name,
    }));
    res.json({ success: true, providerKey: 'MEGA', count: data.length, data });
  } catch (error) {
    console.error('[MEGA] getSectors error:', error);
    res.status(400).json({ success: false, error: error.message });
  }
};

/** Printable Mega AWB / waybill (HTML, opens in a new tab or prints directly). */
exports.printWaybill = async (req, res) => {
  try {
    const companyId = getRequestCompanyId(req);
    const prisma = getSharedPrismaClient();
    const orderId = String(req.params.orderId || '').trim();
    if (!orderId) {
      return res.status(400).json({ success: false, error: 'رقم الطلب مطلوب' });
    }

    const order = await safeQuery(() =>
      prisma.order.findFirst({
        where: { companyId, OR: [{ id: orderId }, { orderNumber: orderId }] },
        include: {
          customer: true,
          orderItems: { include: { product: true, productVariant: true } },
          shipments: { orderBy: { createdAt: 'desc' }, take: 5 },
        },
      })
    , 2);

    if (!order) {
      return res.status(404).json({ success: false, error: 'الطلب غير موجود' });
    }

    const shipments = Array.isArray(order.shipments) ? order.shipments : [];
    // Never print another carrier's tracking number on a Mega label.
    const megaShipment = shipments.find(isMegaShipment) || null;
    const trackingNumber =
      megaShipment?.trackingNumber ||
      (String(order.providerKey || '').toUpperCase() === 'MEGA' ? order.trackingNumber : null) ||
      null;

    if (!trackingNumber) {
      return res.status(400).json({ success: false, error: 'لا توجد شحنة ميجا مسجلة لهذا الطلب' });
    }

    const meta = parseMetadata(megaShipment?.metadata);
    const providerResponse = meta.providerResponse && typeof meta.providerResponse === 'object'
      ? meta.providerResponse
      : {};
    const carrier = await safeQuery(() =>
      prisma.shippingCompany.findFirst({
        where: { companyId, providerKey: 'MEGA' },
        select: { name: true },
      })
    , 2);

    const service = new MegaService(null, companyId);
    const formatted = service.formatOrderForMega(order, order.customer || {}, order.orderItems || []);
    const waybillData = {
      orderNumber: order.orderNumber || order.id,
      trackingNumber,
      externalShipmentId: megaShipment?.externalShipmentId || meta.megaExternalShipmentId || providerResponse.id || null,
      orderDate: order.createdAt,
      receiverName: formatted.recipientName,
      receiverPhone: formatted.recipientPhone,
      receiverPhone2: formatted.recipientPhone2,
      receiverAddress: formatted.address,
      receiverCity: formatted.city,
      receiverState: formatted.governorate,
      contents: formatted.contents,
      amountToCollect: formatted.codAmount,
      notes: formatted.notes,
      qrCode: meta.megaQrCode || providerResponse.qr_code || null,
      sectorStoreName: meta.megaSectorStoreName || providerResponse.sector_store_name || null,
      companyName: carrier?.name || 'Mega (ميجا)',
    };

    if (req.query?.format === 'json' || req.headers.accept?.includes('application/json')) {
      return res.json({ success: true, data: waybillData });
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(generateMegaWaybillHTML(waybillData));
  } catch (error) {
    console.error('[MEGA] printWaybill error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * Read-only pre-dispatch preview for the order card: the Mega sector the order will be
 * routed to, Mega's delivery cost for it and the amount the courier will collect.
 */
exports.previewShipment = async (req, res) => {
  try {
    const companyId = getRequestCompanyId(req);
    const prisma = getSharedPrismaClient();
    const orderId = String(req.params.orderId || '').trim();

    const order = await safeQuery(() =>
      prisma.order.findFirst({
        where: { companyId, OR: [{ id: orderId }, { orderNumber: orderId }] },
        include: { customer: true, orderItems: { include: { product: true } } },
      })
    , 2);
    if (!order) return res.status(404).json({ success: false, error: 'الطلب غير موجود' });

    const carrier = await getMegaCarrier(prisma, companyId);
    if (!carrier) {
      return res.status(400).json({ success: false, code: 'MEGA_NOT_CONFIGURED', error: 'شركة ميجا غير مفعلة لهذا المتجر' });
    }

    const service = new MegaService(null, companyId);
    const orderData = service.formatOrderForMega(order, order.customer || {}, order.orderItems || []);
    const preview = await service.previewShipment(orderData);
    res.json({ success: true, data: { ...preview, codAmount: orderData.codAmount, isPrepaid: orderData.isPrepaid } });
  } catch (error) {
    console.error('[MEGA] previewShipment error:', error.message);
    res.status(400).json({ success: false, error: error.message });
  }
};

/**
 * Tenant webhook URL with a secret token. The token is created once and kept; the webhook
 * starts rejecting unauthenticated calls after the first call that carries it.
 */
exports.getWebhookConfig = async (req, res) => {
  try {
    const companyId = getRequestCompanyId(req);
    const prisma = getSharedPrismaClient();
    const carrier = await safeQuery(() =>
      prisma.shippingCompany.findFirst({
        where: { companyId, providerKey: 'MEGA' },
        select: { id: true, settings: true },
      })
    , 2);
    if (!carrier) return res.status(404).json({ success: false, error: 'شركة ميجا غير مضافة لهذا المتجر' });

    const raw = parseSettings(carrier.settings);
    let token = raw.webhookToken ? String(decryptCredential(raw.webhookToken) || '') : '';
    if (!token) {
      token = crypto.randomBytes(24).toString('hex');
      raw.webhookToken = encryptCredential(token);
      await safeQuery(() =>
        prisma.shippingCompany.update({ where: { id: carrier.id }, data: { settings: JSON.stringify(raw) } })
      , 2);
    }

    res.json({
      success: true,
      data: {
        path: `/api/v1/mega-webhook/webhook?companyId=${encodeURIComponent(companyId)}&token=${token}`,
        locked: Boolean(raw.webhookAuthLocked),
        hasHeaderKey: Boolean(raw.webhookApiKeyName && raw.webhookApiKeyValue),
      },
    });
  } catch (error) {
    console.error('[MEGA] getWebhookConfig error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/** Exposes the provider→legal status map for UI/reporting without adding statuses. */
exports.getStatusMap = async (_req, res) => {
  res.json({ success: true, data: MEGA_STATUS_MAP, providerKey: 'MEGA' });
};

exports._internal = {
  createShipmentForOrder,
  persistMegaShipmentResult,
  parseMetadata,
  INVALID_SHIPPING_STATUSES,
};
