/**
 * LG Express Controller
 * معالجة طلبات الربط مع شركة LG Express (Accurate Logistics)
 */

const crypto = require('crypto');
const LgService = require('../services/lgService');
const { getSharedPrismaClient, safeQuery } = require('../services/sharedDatabase');
const { calculateCollectableCodAmount } = require('../utils/shippingFinancialUtils');
const { applyCarrierStatus } = require('../services/shipping/carrierStatusSync');
const { mapLgStatus } = require('../services/shipping/lgStatusMapping');
const {
  buildOrderDispatchLockKeys,
  acquireDispatchLock,
  releaseDispatchLock,
  findActiveShipmentConflict,
  resolvePostBookingOrderStatus,
} = require('../services/shipping/shipmentDispatchLock');

const getService = (req) => {
  const companyId = req.user?.companyId || null;
  return new LgService({}, companyId);
};

const findOrder = async (prisma, orderId, companyId) => {
  const where = {
    OR: [{ id: orderId }, { orderNumber: orderId }],
    ...(companyId ? { companyId } : {}),
  };
  let order = await safeQuery(() =>
    prisma.order.findFirst({
      where,
      include: {
        customer: true,
        orderItems: { include: { product: true } },
        shipments: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    }), 2);

  let isGuest = false;
  if (!order) {
    order = await safeQuery(() =>
      prisma.guestOrder.findFirst({ where: { OR: [{ id: orderId }, { orderNumber: orderId }], ...(companyId ? { companyId } : {}) } }), 2);
    isGuest = true;
  }
  return { order, isGuest };
};

const INVALID_STATUSES = ['DUPLICATE_ORDER', 'CANCELLED', 'RETURNED', 'REFUNDED', 'TRASH', 'LOST'];

// ---------------------------------------------------------------------------
// Persist a created LG Express shipment (idempotent per order).
// NOTE: prisma.shipment has NO (orderId, shippingCompanyId) compound unique,
// so an upsert on that key always threw and was silently swallowed — the LG
// policy number was never stored. Look up then update/create instead.
// ---------------------------------------------------------------------------
const persistLgShipment = async ({ prisma, companyId, order, orderData, result }) => {
  const lgCompany = await safeQuery(
    () =>
      prisma.shippingCompany.findFirst({
        where: { companyId, OR: [{ providerKey: 'LG_EXPRESS' }, { slug: 'lg-express' }] },
        select: { id: true },
      }),
    1,
  ).catch(() => null);

  const existing = await safeQuery(
    () =>
      prisma.shipment.findFirst({
        where: {
          orderId: order.id,
          companyId,
          carrierType: 'LG_EXPRESS',
          status: { notIn: ['CANCELLED', 'cancelled', 'FAILED', 'failed'] },
          trackingNumber: null,
          externalShipmentId: null,
        },
        select: { id: true },
      }),
    1,
  ).catch(() => null);

  const carrierData = {
    shippingCompanyId: lgCompany?.id || null,
    carrierType: 'LG_EXPRESS',
    status: 'CREATED',
    trackingNumber: result.trackingNumber,
    externalShipmentId: result.externalShipmentId,
    labelUrl: result.labelUrl,
  };

  const shipmentRecord = existing
    ? await prisma.shipment.update({ where: { id: existing.id }, data: carrierData })
    : await prisma.shipment.create({
        data: {
          ...carrierData,
          orderId: order.id,
          companyId,
          codAmount: orderData?.codAmount ?? null,
          destinationGovernorate: orderData?.governorate || null,
          destinationCity: orderData?.city || orderData?.governorate || null,
        },
      });

  const nextOrderStatus = resolvePostBookingOrderStatus(order.status);
  await prisma.order
    .update({
      where: { id: order.id },
      data: {
        status: nextOrderStatus,
        trackingNumber: result.trackingNumber,
        providerKey: 'LG_EXPRESS',
        shippingCompanyId: lgCompany?.id || undefined,
        statusHistory: {
          create: {
            status: nextOrderStatus,
            oldStatus: order.status || 'PENDING',
            providerKey: 'LG_EXPRESS',
            reason: `تم إنشاء البوليصة لدى LG Express (رقم التتبع: ${result.trackingNumber})`,
            changedBy: 'SYSTEM',
          },
        },
      },
    })
    .catch((e) => console.warn('⚠️ [LG_EXPRESS] Order status update warning:', e.message));

  return shipmentRecord;
};

// ---------------------------------------------------------------------------
// POST /lg/orders/:orderId/shipment
// ---------------------------------------------------------------------------
exports.createShipment = async (req, res) => {
  let lock = null;
  try {
    const service = getService(req);
    const prisma = getSharedPrismaClient();
    const { orderId } = req.params;
    const companyId = req.user?.companyId || null;

    const initial = await findOrder(prisma, orderId, companyId);
    if (!initial.order) return res.status(404).json({ success: false, error: 'Order not found' });

    if (companyId) {
      lock = await acquireDispatchLock(buildOrderDispatchLockKeys(companyId, initial.order));
      if (!lock.acquired) {
        return res.status(409).json({
          success: false,
          code: 'SHIPMENT_IN_FLIGHT',
          error: 'جاري إرسال هذا الطلب لشركة الشحن بالفعل. انتظر لحظات ثم حدّث الصفحة.',
        });
      }
    }

    const { order, isGuest } = await findOrder(prisma, orderId, companyId);
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    if (INVALID_STATUSES.includes(String(order.status || '').toUpperCase())) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_ORDER_STATUS_FOR_SHIPPING',
        error: `لا يمكن شحن هذا الطلب — الحالة: ${order.status}`,
      });
    }

    if (!isGuest) {
      const conflict = findActiveShipmentConflict(order.shipments, order, 'LG_EXPRESS');
      if (conflict) {
        const msg = conflict.type === 'SAME_CARRIER'
          ? `يوجد شحنة LG Express مسجلة بالفعل لهذا الطلب (بوليصة #${conflict.trackingNumber})`
          : `الطلب مشحون بالفعل مع شركة أخرى (${conflict.carrierType} — بوليصة #${conflict.trackingNumber}). ألغِ الشحنة الحالية أولاً.`;
        return res.status(400).json({ success: false, code: conflict.code, error: msg });
      }
    }

    const orderData = service.formatOrderForLG(
      order,
      order.customer || {},
      order.orderItems || [],
    );

    const result = await service.createShipment(orderData);

    // Persist to DB
    if (!isGuest && result.success && result.trackingNumber) {
      try {
        await persistLgShipment({ prisma, companyId, order, orderData, result });
      } catch (dbErr) {
        console.error('❌ [LG_EXPRESS] DB persist error:', dbErr.message);
      }
    }

    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [LG_EXPRESS] createShipment error:', error.message);
    return res.status(500).json({ success: false, error: error.message });
  } finally {
    await releaseDispatchLock(lock);
  }
};

// ---------------------------------------------------------------------------
// POST /lg/bulk/create-shipments
// ---------------------------------------------------------------------------
exports.bulkCreateShipments = async (req, res) => {
  try {
    const { orderIds = [] } = req.body;
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ success: false, error: 'orderIds مطلوب' });
    }

    const service = getService(req);
    const prisma = getSharedPrismaClient();
    const companyId = req.user?.companyId || null;

    let successCount = 0;
    const failed = [];
    const skipped = [];

    for (const orderId of orderIds) {
      try {
        const { order } = await findOrder(prisma, orderId, companyId);
        if (!order) {
          failed.push({ orderNumber: orderId, error: 'Order not found' });
          continue;
        }
        if (INVALID_STATUSES.includes(String(order.status || '').toUpperCase())) {
          skipped.push({ orderNumber: order.orderNumber || orderId, reason: `حالة غير صالحة: ${order.status}` });
          continue;
        }

        const orderData = service.formatOrderForLG(order, order.customer || {}, order.orderItems || []);
        const result = await service.createShipment(orderData);

        if (result.success) {
          // DB persist (await so failures are reported instead of silently lost)
          if (order.id) {
            try {
              await persistLgShipment({ prisma, companyId, order, orderData, result });
              successCount++;
            } catch (persistErr) {
              console.error('❌ [LG_EXPRESS] bulk persist error:', persistErr.message);
              failed.push({ orderNumber: order.orderNumber || orderId, error: persistErr.message });
            }
          } else {
            successCount++;
          }
        } else {
          failed.push({ orderNumber: order.orderNumber || orderId, error: result.reason || 'فشل الإنشاء' });
        }
      } catch (err) {
        failed.push({ orderNumber: orderId, error: err.message });
      }
    }

    return res.json({
      success: true,
      data: {
        success: successCount,
        failed: failed.length,
        results: { failed, skipped },
      },
    });
  } catch (error) {
    console.error('❌ [LG_EXPRESS] bulkCreateShipments error:', error.message);
    return res.status(500).json({ success: false, error: error.message });
  }
};

// ---------------------------------------------------------------------------
// GET /lg/track/:trackingNumber
// ---------------------------------------------------------------------------
exports.trackShipment = async (req, res) => {
  try {
    const service = getService(req);
    const { trackingNumber } = req.params;
    const result = await service.trackShipment(trackingNumber);
    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

// ---------------------------------------------------------------------------
// POST /lg/test-connection
// ---------------------------------------------------------------------------
exports.testConnection = async (req, res) => {
  try {
    const service = getService(req);
    const result = await service.testConnection(req.body || {});
    return res.json(result);
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

const safeTokenEqual = (a, b) => {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

// ---------------------------------------------------------------------------
// POST /lg/webhook
// استقبال إشعارات تحديث الحالة اللحظية من Accurate Logistics / LG Express
// ---------------------------------------------------------------------------
exports.handleWebhook = async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const isProduction = process.env.NODE_ENV === 'production';
    const allowUntokened = String(process.env.LG_WEBHOOK_ALLOW_UNTOKENED || '').toLowerCase() === 'true';

    const providedToken = String(
      req.headers['x-webhook-token'] ||
      req.headers['x-integration-token'] ||
      req.query?.token ||
      req.body?.token ||
      ''
    ).trim();

    // Global gate: only enforced when LG_WEBHOOK_TOKEN is configured.
    const expectedToken = String(process.env.LG_WEBHOOK_TOKEN || '').trim();
    const globalAuthenticated = Boolean(expectedToken && providedToken && safeTokenEqual(providedToken, expectedToken));
    if (expectedToken && !globalAuthenticated) {
      console.warn('⚠️ [LG_EXPRESS] Webhook rejected: invalid token');
      return res.status(401).json({ success: false, error: 'Invalid webhook token' });
    }

    // A2X may wrap the callback body under `data` / `shipment`
    const payload = req.body?.data || req.body?.shipment || req.body || {};
    const code = payload.shipmentCode || payload.code || payload.trackingNumber;
    const externalId = payload.shipmentId ? String(payload.shipmentId) : null;
    const statusCode = payload.shipmentStatusCode || payload.statusCode || '';
    const statusName = payload.statusName || payload.status?.name || statusCode;

    if (!code && !externalId) {
      return res.status(400).json({ success: false, error: 'shipmentCode or shipmentId required' });
    }

    const shipment = await safeQuery(() =>
      prisma.shipment.findFirst({
        where: {
          OR: [
            ...(code ? [{ trackingNumber: String(code) }] : []),
            ...(externalId ? [{ externalShipmentId: externalId }] : []),
          ],
        },
        include: { order: true },
      }),
      2
    );

    if (!shipment) {
      return res.status(200).json({ success: true, message: 'Shipment not found locally, ignored' });
    }

    // Per-tenant token: يُخزَّن token التكامل الخاص بتاجر معيّن في settings الحاملة
    // (بدون migration). يُفعَّل دائماً إذا وُجد، ويُرفض الطلب غير الموثّق في الإنتاج.
    let tenantToken = '';
    if (shipment.shippingCompanyId) {
      try {
        const carrier = await safeQuery(
          () => prisma.shippingCompany.findFirst({
            where: { id: shipment.shippingCompanyId },
            select: { settings: true },
          }),
          1,
        );
        let carrierSettings = carrier?.settings || {};
        if (typeof carrierSettings === 'string') {
          try { carrierSettings = JSON.parse(carrierSettings) || {}; } catch { carrierSettings = {}; }
        }
        tenantToken = String(carrierSettings?.webhookToken || '').trim();
      } catch (tokenErr) {
        console.warn('⚠️ [LG_EXPRESS] Tenant token check warning:', tokenErr.message);
        if (isProduction && !globalAuthenticated && !allowUntokened) {
          return res.status(401).json({ success: false, error: 'Webhook authentication unavailable' });
        }
      }
    }

    if (tenantToken && (!providedToken || !safeTokenEqual(providedToken, tenantToken))) {
      console.warn('⚠️ [LG_EXPRESS] Webhook rejected: tenant token mismatch');
      return res.status(401).json({ success: false, error: 'Invalid webhook token' });
    }

    if (!expectedToken && !tenantToken && isProduction && !allowUntokened) {
      console.warn('⚠️ [LG_EXPRESS] Rejected unsigned webhook in production (no global or tenant token configured)');
      return res.status(401).json({ success: false, error: 'Webhook token required' });
    }

    // Map A2X status -> MaxP statuses through the shared mapping (single source
    // of truth with the polling cron in cron/lgExpressSyncCron.js).
    const mapped = mapLgStatus({ code: statusCode, name: statusName });

    const syncResult = await applyCarrierStatus({
      providerKey: 'LG_EXPRESS',
      shipment,
      status: mapped.status,
      orderStatus: mapped.orderStatus,
      source: 'webhook',
      notes: `تحديث آلي من LG Express عبر Webhook (${statusName || statusCode || mapped.reason})`,
      payload,
      companyId: shipment.companyId,
    });

    return res.status(200).json({
      success: true,
      message: syncResult.changed ? 'Webhook processed successfully' : `Webhook ignored (${syncResult.reason})`,
      status: mapped.status,
    });
  } catch (error) {
    console.error('⚠️ [LG_EXPRESS] Webhook processing error:', error.message);
    return res.status(200).json({ success: false, error: error.message });
  }
};
