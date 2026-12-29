const express = require('express');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const orderService = require('../services/orderService');
const { logOrderEvent, ORDER_EVENT_ACTIONS } = require('../services/orderEventLogger');
const KashierService = require('../services/kashierService');
const { extractSubdomainMiddleware, requireCompany } = require('../middleware/subdomainMiddleware');
const { resolvePublicShippingQuote } = require('../controller/shippingZoneController');
const { toCanonicalE164 } = require('../utils/phoneNormalization');
const { findCustomerByPhone, safeCreateCustomer, buildPhoneWhere } = require('../utils/customerIdentity');
const { verifyWebhookSecret, warnIfUnconfiguredInProduction } = require('../utils/webhookGuard');
const {
  resolveCheckoutPricing,
  safeParseJson,
  resolveDiscountApproval,
  DISCOUNT_SOURCE,
} = require('../utils/orderDiscountUtils');
const {
  confirmOnlineOrderPayment,
  revokePendingOnlineDiscount,
  onlineAmountDue,
} = require('../services/onlineDiscountLifecycleService');
const { parseProductMetadata } = require('../utils/productMetadataUtils');
const {
  normalizeVariantAttributes,
  resolveVariantAttributes,
} = require('../utils/productNormalizationUtils');
const {
  applyVolumeDiscount,
  getVolumeDiscountsFromMetadata,
} = require('../utils/volumeDiscountUtils');

const router = express.Router();
const getPrisma = () => getSharedPrismaClient();

router.post('/kashier/checkout', extractSubdomainMiddleware, requireCompany, async (req, res) => {
  try {
    const { company } = req;
    const {
      guestName, guestEmail, guestPhone,
      shippingAddress, items, notes,
      couponCode, cartId, pixelEventId, attribution,
      // NOTE: client-sent subtotal/shippingCost/total are intentionally NOT read —
      // every monetary value is computed server-side from the database.
    } = req.body;

    const resolvedGuestName = String(guestName || req.body.customerName || req.body.name || '').trim();
    const resolvedGuestPhone = String(guestPhone || req.body.phone || req.body.phone1 || req.body.mobileNumber || '').trim();
    const resolvedGuestEmail = String(guestEmail || req.body.email || '').trim();
    const resolvedShippingAddress = shippingAddress || (req.body.address ? {
      address: req.body.address,
      street: req.body.address,
      city: req.body.city || req.body.governorate || '',
      governorate: req.body.governorate || req.body.city || '',
    } : null);

    if (!resolvedGuestPhone || !resolvedGuestName || !resolvedShippingAddress) {
      return res.status(400).json({
        success: false, error: 'جميع الحقول المطلوبة يجب ملؤها (الاسم، الهاتف، العنوان)',
      });
    }

    const prisma = getPrisma();
    const companyId = company.id;

    // Find or create customer
    let customer = await findCustomerByPhone(prisma, resolvedGuestPhone, companyId);

    if (!customer) {
      const nameParts = (resolvedGuestName || 'Customer').split(/\s+/).filter(Boolean);
      customer = await safeCreateCustomer(
        prisma,
        {
          data: {
            firstName: nameParts[0] || 'Customer',
            lastName: nameParts.slice(1).join(' ') || '',
            email: resolvedGuestEmail || '',
            phone: resolvedGuestPhone,
            phoneNormalized: toCanonicalE164(resolvedGuestPhone),
            companyId,
            status: 'ACTIVE',
          },
        },
        buildPhoneWhere(resolvedGuestPhone, companyId)
      );
    }

    // ─── Idempotency Check on Retry (pixelEventId / cartId) ─────────────────
    // Prevents duplicate orders, double-discount, double-stock decrement, and repeated coupon usage
    if (pixelEventId || cartId) {
      const existingOrder = await prisma.order.findFirst({
        where: {
          companyId,
          status: 'PENDING',
          paymentStatus: 'PENDING',
          OR: [
            ...(pixelEventId ? [{ metadata: { contains: `"pixelEventId":"${pixelEventId}"` } }] : []),
            ...(cartId ? [{ metadata: { contains: `"cartId":"${cartId}"` } }] : []),
          ],
        },
        orderBy: { createdAt: 'desc' },
      });

      if (existingOrder) {
        const meta = safeParseJson(existingOrder.metadata, {});
        const expiresAtMs = existingOrder.onlineDiscountExpiresAt
          ? new Date(existingOrder.onlineDiscountExpiresAt).getTime()
          : (meta.walletDiscount?.expiresAt ? new Date(meta.walletDiscount.expiresAt).getTime() : null);
        const isExpired = Boolean(meta.kashierSessionExpired) || (expiresAtMs !== null && expiresAtMs <= Date.now());
        if (meta.kashierSessionUrl && meta.kashierSessionId && !isExpired) {
          console.log(`[KASHIER-CHECKOUT] Idempotent retry detected for pixelEventId=${pixelEventId || cartId}, returning existing session ${existingOrder.orderNumber}`);
          return res.json({
            success: true,
            data: {
              orderId: existingOrder.id,
              orderNumber: existingOrder.orderNumber,
              sessionUrl: meta.kashierSessionUrl,
              sessionId: meta.kashierSessionId,
              subtotal: existingOrder.subtotal,
              discount: existingOrder.discount,
              shipping: existingOrder.shipping,
              total: existingOrder.total,
              payableOnlineAmount: meta.walletDiscount?.payableOnlineAmount ?? existingOrder.total,
              pendingOnlineDiscount: existingOrder.onlineDiscountAmount ?? meta.walletDiscount?.discountAmount ?? 0,
            },
          });
        }
      }
    }

    // Generate order number
    const orderNumber = await orderService.generateOrderNumber(companyId);

    // ─── Server-side pricing: the database is the single source of truth ────
    // Items with unknown/inactive product ids are dropped — client-provided
    // prices are never trusted.
    const groupTotalUnitsMap = new Map();
    const productTotalUnitsMap = new Map();
    for (const rawItem of items || []) {
      if (!rawItem || !rawItem.productId) continue;
      const q = Math.min(Math.max(1, Math.floor(Number(rawItem.quantity) || 1)), 999);
      const pid = String(rawItem.productId);
      const qo =
        rawItem.quantityOffer && typeof rawItem.quantityOffer === 'object'
          ? rawItem.quantityOffer
          : rawItem.metadata?.quantityOffer && typeof rawItem.metadata.quantityOffer === 'object'
            ? rawItem.metadata.quantityOffer
            : null;
      // Offer pieces are priced by their own offer, so they never lower a plain piece's price.
      if (qo?.groupId) {
        groupTotalUnitsMap.set(qo.groupId, (groupTotalUnitsMap.get(qo.groupId) || 0) + q);
      } else {
        productTotalUnitsMap.set(pid, (productTotalUnitsMap.get(pid) || 0) + q);
      }
    }

    const orderItemsData = [];
    for (const item of items || []) {
      if (!item || !item.productId) continue;

      const product = await prisma.product.findFirst({
        where: { id: item.productId, companyId, isActive: true },
        select: { id: true, name: true, price: true, metadata: true },
      }).catch(() => null);
      if (!product) continue;

      let validVariantId = null;
      let variant = null;
      if (item.variantId) {
        variant = await prisma.productVariant.findFirst({
          where: { id: item.variantId, productId: product.id },
          select: { id: true, name: true, type: true, price: true, metadata: true },
        }).catch(() => null);
        if (variant) {
          validVariantId = variant.id;
        }
      }

      const baseUnitPrice =
        variant &&
        variant.price !== null &&
        variant.price !== undefined &&
        String(variant.price).trim() !== '' &&
        Number(variant.price) > 0
          ? Number(variant.price)
          : (Number(product.price) || 0);
      const quantity = Math.min(Math.max(1, Math.floor(Number(item.quantity) || 1)), 999);
      const itemQuantityOffer =
        item.quantityOffer && typeof item.quantityOffer === 'object'
          ? item.quantityOffer
          : item.metadata?.quantityOffer && typeof item.metadata.quantityOffer === 'object'
            ? item.metadata.quantityOffer
            : null;
      let applicableQuantity = quantity;
      if (itemQuantityOffer?.groupId && groupTotalUnitsMap.has(itemQuantityOffer.groupId)) {
        applicableQuantity = Math.max(applicableQuantity, groupTotalUnitsMap.get(itemQuantityOffer.groupId));
      } else if (productTotalUnitsMap.has(String(product.id))) {
        applicableQuantity = Math.max(applicableQuantity, productTotalUnitsMap.get(String(product.id)));
      }

      const discountOptions = {
        activeOnly: true,
        basePrice: baseUnitPrice,
        singlePieceOffer: Number(itemQuantityOffer?.offerQuantity) === 1,
      };
      const variantDiscounts = getVolumeDiscountsFromMetadata(variant?.metadata, discountOptions);
      const productDiscounts = getVolumeDiscountsFromMetadata(product?.metadata, discountOptions);
      const discounts = variantDiscounts.length > 0 ? variantDiscounts : productDiscounts;
      const volumePricing = applyVolumeDiscount({
        unitPrice: baseUnitPrice,
        quantity,
        applicableQuantity,
        discounts,
      });

      const unitPrice = volumePricing.effectiveUnitPrice;
      const image = item.image || item.productImage || null;
      const itemMeta = {
        attributes: item.attributes || {},
        image,
      };
      if (itemQuantityOffer) {
        // 🔒 Trust freeShipping only from stored DB offer definitions, never client payload.
        const variantMeta = parseProductMetadata(variant?.metadata);
        const productMeta = parseProductMetadata(product?.metadata);
        const dbOffers = [
          ...(Array.isArray(variantMeta?.quantityOffers) ? variantMeta.quantityOffers : []),
          ...(Array.isArray(productMeta?.quantityOffers) ? productMeta.quantityOffers : []),
        ];
        const matchedDbOffer = dbOffers.find(
          (offer) =>
            offer &&
            typeof offer === 'object' &&
            ((itemQuantityOffer.offerId &&
              String(offer.id) === String(itemQuantityOffer.offerId)) ||
              Number(offer.quantity ?? offer.minQuantity) ===
                Number(itemQuantityOffer.offerQuantity ?? quantity)),
        );
        itemMeta.quantityOffer = {
          ...itemQuantityOffer,
          freeShipping: Boolean(matchedDbOffer?.enableFreeShipping),
        };
      }
      if (volumePricing.appliedDiscount && volumePricing.totalDiscount > 0) {
        itemMeta.basePrice = baseUnitPrice;
        itemMeta.volumeDiscount = {
          ...volumePricing.appliedDiscount,
          totalDiscount: volumePricing.totalDiscount,
          effectiveUnitPrice: volumePricing.effectiveUnitPrice,
          baseUnitPrice: volumePricing.baseUnitPrice,
        };
      }

      // The storefront sends attribute names as the product defines them (Color, اللون, مقاس…).
      const chosen = {
        ...(variant ? resolveVariantAttributes(variant) : {}),
        ...normalizeVariantAttributes(item.attributes),
      };
      const color = item.color || chosen.Color || null;
      const size = item.size || chosen.Size || chosen['مقاس'] || null;

      orderItemsData.push({
        productId: product.id,
        variantId: validVariantId,
        productName: item.name || product.name || 'Product',
        productImage: image,
        price: unitPrice,
        quantity,
        total: volumePricing.lineSubtotal,
        productSku: item.sku || null,
        productColor: color ? String(color) : null,
        productSize: size ? String(size) : null,
        metadata: JSON.stringify(itemMeta),
      });
    }

    if (orderItemsData.length === 0) {
      return res.status(400).json({
        success: false, error: 'لا توجد منتجات صالحة في الطلب',
      });
    }

    const round2 = (n) => Math.round(n * 100) / 100;
    const orderSubtotal = round2(orderItemsData.reduce((sum, i) => sum + i.total, 0));

    // Shipping from the company's own zones — same governorate matching logic
    // as the reference storefront order flow, never the client's number.
    let orderShipping = 0;
    try {
      const shippingQuote = await resolvePublicShippingQuote({
        companyId,
        governorate: resolvedShippingAddress?.governorate || resolvedShippingAddress?.city || '',
      });
      orderShipping = Number(shippingQuote?.price) || 0;
    } catch (shippingErr) {
      console.warn('[KASHIER-CHECKOUT] Shipping quote failed, defaulting to 0:', shippingErr.message);
      orderShipping = 0;
    }

    // ─── Unified Server-Side Checkout Pricing ───────────────────────────────
    // Single source of truth (orderDiscountUtils.resolveCheckoutPricing):
    // Computes subtotal, coupon, store promotion, loyalty rewards, and electronic
    // payment discount (e.g. 10% for card) identically to /public/orders.
    const sessionTtlMinutes = Math.max(1, Number(process.env.KASHIER_SESSION_EXPIRY_MINUTES || 60));
    const pricing = await resolveCheckoutPricing({
      prisma,
      companyId,
      items: orderItemsData,
      subtotal: orderSubtotal,
      couponCode,
      paymentMethod: 'card',
      customerId: customer.id,
      customerPhone: resolvedGuestPhone,
      shippingCost: orderShipping,
      shippingAddress: resolvedShippingAddress,
      company,
      markVoucherUsed: true,
      deferOnlineDiscount: true,
      onlineDiscountTtlMinutes: sessionTtlMinutes,
    });

    const orderSubtotalFinal = pricing.subtotal;
    const orderShippingFinal = pricing.shipping;
    const orderDiscount = pricing.totalDiscount;
    const orderTotal = pricing.total;
    const payableOnlineAmount = pricing.payableOnlineAmount ?? orderTotal;
    const appliedCoupon = pricing.appliedCoupon;
    const couponDiscountAmount = pricing.couponDiscount;

    // Create Kashier session with store origin redirect
    const baseDomain = process.env.MAIN_DOMAIN || 'maxp.online';
    let storeOrigin = req.get('origin') || (req.get('referer') ? (() => { try { return new URL(req.get('referer')).origin; } catch { return null; } })() : null);
    if (!storeOrigin || (storeOrigin.includes('localhost') && process.env.NODE_ENV === 'production')) {
      storeOrigin = company.customDomain
        ? `https://${company.customDomain}`
        : (company.slug ? `https://${company.slug}.${baseDomain}` : `https://${baseDomain}`);
    }
    const redirectUrl = `${storeOrigin}/thank-you?orderId=${encodeURIComponent(orderNumber)}&orderNumber=${encodeURIComponent(orderNumber)}`;
    const webhookUrl = `https://${baseDomain}/api/v1/payment/kashier/webhook`;
    const sessionExpireAt = pricing.onlineDiscountExpiresAt || new Date(Date.now() + sessionTtlMinutes * 60 * 1000).toISOString();

    // ─── Gateway policy (no silent central gateway) ─────────────────────────
    // A store may collect cards only with its own Kashier credentials, or with
    // an explicitly approved + commission-priced platform gateway.
    const gatewayPolicy = await KashierService.resolveCompanyGateway(companyId);
    if (gatewayPolicy.mode === 'none') {
      return res.status(409).json({
        success: false,
        code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
        reason: gatewayPolicy.reason || 'no_credentials',
        error: gatewayPolicy.reason === 'approval_pending'
          ? 'طلب تفعيل بوابة الدفع ما زال قيد المراجعة'
          : 'الدفع بالبطاقة غير مفعّل لهذا المتجر',
      });
    }

    const gatewayFeePercent = gatewayPolicy.mode === 'platform'
      ? Math.max(0, Number(gatewayPolicy.feePercent) || 0)
      : 0;
    const gatewayFeeAmount = gatewayFeePercent > 0
      ? Math.round(Number(payableOnlineAmount) * gatewayFeePercent) / 100
      : 0;

    const session = await KashierService.createPaymentSession(
      {
        amount: payableOnlineAmount,
        currency: 'EGP',
        orderId: orderNumber,
        customer: { email: resolvedGuestEmail, reference: resolvedGuestPhone },
        redirectUrl,
        webhookUrl,
        description: `Payment for order ${orderNumber}`,
        expireAt: sessionExpireAt,
      },
      companyId,
      null,
      { strictGateway: true },
    );

    if (!session.success) {
      return res.status(502).json({
        success: false, error: 'فشل إنشاء جلسة الدفع. حاول مرة أخرى.',
      });
    }

    // Create order with valid schema values
    const order = await prisma.order.create({
      data: {
        orderNumber,
        customerId: customer.id,
        companyId,
        customerName: resolvedGuestName,
        customerPhone: resolvedGuestPhone,
        customerEmail: resolvedGuestEmail || '',
        shippingAddress: JSON.stringify(resolvedShippingAddress),
        customerAddress: JSON.stringify(resolvedShippingAddress),
        city: resolvedShippingAddress?.city || '',
        governorate: resolvedShippingAddress?.governorate || '',
        subtotal: orderSubtotalFinal,
        shipping: orderShippingFinal,
        discount: orderDiscount,
        discountReason: pricing.dbDiscountFields?.discountReason || null,
        discountStatus: pricing.dbDiscountFields?.discountStatus || null,
        discountSource: pricing.dbDiscountFields?.discountSource || null,
        discountApprovalStatus: pricing.dbDiscountFields?.discountApprovalStatus || null,
        needsDiscountApproval: Boolean(pricing.dbDiscountFields?.needsDiscountApproval),
        onlineDiscountAmount: pricing.dbDiscountFields?.onlineDiscountAmount ?? null,
        onlineDiscountExpiresAt: pricing.dbDiscountFields?.onlineDiscountExpiresAt ?? null,
        total: orderTotal,
        currency: 'EGP',
        status: 'PENDING',
        paymentStatus: 'PENDING',
        paymentMethod: 'CREDIT_CARD',
        notes: notes || '',
        sourceType: 'storefront',
        extractionMethod: 'storefront',
        orderSource: 'REGULAR',
        isViewed: false,
        metadata: JSON.stringify({
          kashierSessionId: session.sessionId,
          kashierSessionUrl: session.sessionUrl,
          kashierMode: session.mode || process.env.KASHIER_MODE || 'live',
          paymentGateway: {
            mode: gatewayPolicy.mode,
            feePercent: gatewayFeePercent,
            feeAmount: gatewayFeeAmount,
            ...(gatewayPolicy.mode === 'platform' ? { scope: 'platform_merchant' } : {}),
          },
          cartId: cartId || null,
          pixelEventId: pixelEventId || null,
          attribution: attribution || null,
          ...(couponCode ? { couponCode } : {}),
          ...(pricing.orderMetadata || {}),
        }),
        orderItems: {
          create: orderItemsData,
        },
      },
    });

    // Record coupon usage (same as the reference storefront flow) — only after
    // the order exists, so a failed payment session never consumes a use.
    if (appliedCoupon && couponDiscountAmount > 0) {
      try {
        await prisma.$transaction(async (tx) => {
          await tx.couponUsage.create({
            data: {
              couponId: appliedCoupon.id,
              companyId,
              customerId: customer.id,
              orderId: order.id,
              discountAmount: Number(couponDiscountAmount || 0),
              orderAmount: Number(orderTotal),
            },
          });
          await tx.coupon.update({
            where: { id: appliedCoupon.id },
            data: { usageCount: { increment: 1 } },
          });
        });
      } catch (couponUsageErr) {
        console.error('⚠️ [KASHIER-CHECKOUT] Failed to record coupon usage:', couponUsageErr);
      }
    }

    // Clean up guestCart if provided
    if (cartId) {
      await prisma.guestCart.delete({ where: { cartId } }).catch(() => {});
    }

    // Decrement stock for valid products
    for (const item of orderItemsData) {
      if (item.productId) {
        await prisma.product.update({
          where: { id: item.productId },
          data: { stock: { decrement: Number(item.quantity) || 1 } },
        }).catch(() => {});
      }
      if (item.variantId) {
        await prisma.productVariant.update({
          where: { id: item.variantId },
          data: { stock: { decrement: Number(item.quantity) || 1 } },
        }).catch(() => {});
      }
    }

    res.json({
      success: true,
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        sessionUrl: session.sessionUrl,
        sessionId: session.sessionId,
        subtotal: order.subtotal,
        discount: order.discount,
        shipping: order.shipping,
        total: order.total,
        payableOnlineAmount,
        pendingOnlineDiscount: pricing.walletDiscount || 0,
      },
    });
  } catch (error) {
    console.error('[KASHIER-CHECKOUT] Error:', error);
    res.status(500).json({
      success: false, error: 'حدث خطأ أثناء إنشاء الطلب. حاول مرة أخرى.',
    });
  }
});

router.post('/kashier/webhook', async (req, res) => {
  try {
    // 🔐 Webhook مصادقة (CWE-306/345): سر مشترك KASHIER_WEBHOOK_TOKEN عبر هيدر أو ?token.
    // بدون ضبطه في الإنتاج بنسجّل CRITICAL ونكمل (حتى لا نوقف مدفوعات قائمة)؛ بمجرد ضبطه الرفض إجباري.
    const webhookGuard = verifyWebhookSecret(req, 'KASHIER_WEBHOOK_TOKEN', {
      headerNames: ['x-kashier-webhook-token', 'x-webhook-token'],
      queryNames: ['token', 'webhook_token'],
    });
    if (webhookGuard.configured && !webhookGuard.ok) {
      console.warn('[KASHIER-WEBHOOK] Rejected: invalid or missing shared secret.');
      return res.status(401).json({ success: false, error: 'Invalid webhook secret' });
    }
    warnIfUnconfiguredInProduction('KASHIER_WEBHOOK_TOKEN', 'Kashier payment webhook');

    const rawBody = req.body || {};
    console.log('[KASHIER-WEBHOOK] Received:', JSON.stringify(rawBody));

    // Support all possible Kashier payload wrappers:
    // 1) Kashier delivery log: { payload: { data: { ... } } }
    // 2) Direct payload: { platform: "kashier", event: "pay", data: { ... } }
    // 3) Direct data: { data: { ... } }
    // 4) Flat: { ... }
    const eventData = rawBody.payload?.data || rawBody.data || rawBody.payload || rawBody;
    const metaData = eventData.metaData || rawBody.metaData || rawBody.payload?.metaData || {};

    const rawStatus = (
      eventData.status ||
      eventData.paymentStatus ||
      rawBody.status ||
      rawBody.paymentStatus ||
      (rawBody.eventType === 'pay' && eventData.transactionResponseCode === '00' ? 'SUCCESS' : '') ||
      ''
    ).toString().toUpperCase();

    const orderNumber = (
      eventData.merchantOrderId ||
      metaData.orderId ||
      rawBody.merchantOrderId ||
      eventData.orderId ||
      eventData.order ||
      null
    );

    const sessionId = (
      eventData.sessionId ||
      eventData._id ||
      eventData.kashierOrderId ||
      rawBody.sessionId ||
      rawBody._id ||
      null
    );

    const transactionId = (
      eventData.transactionId ||
      rawBody.resourceId ||
      (rawBody.notificationKey ? rawBody.notificationKey.split('::')[0] : null) ||
      null
    );

    const orderReference = (
      eventData.orderReference ||
      eventData.merchantReference ||
      null
    );

    // Education installment payments are verified server-side, never trusted from this payload.
    const isEducationInstallment = metaData?.type === 'EDUCATION_INSTALLMENT'
      || (typeof orderNumber === 'string' && orderNumber.startsWith('EDUINST-'));
    if (isEducationInstallment) {
      try {
        const educationInstallments = require('../services/educationInstallmentOnlineService');
        const result = await educationInstallments.handleWebhook({ orderNumber, sessionId, metaData });
        console.log('[KASHIER-WEBHOOK] Education installment:', JSON.stringify(result));
        return res.json({ success: true, education: result });
      } catch (installmentError) {
        console.error('[KASHIER-WEBHOOK] Education installment failed:', installmentError.message);
        return res.status(500).json({ success: false, error: 'Education installment processing failed' });
      }
    }

    // Education parent-wallet top-ups are verified server-side, never trusted from this payload.
    const isEducationTopup = metaData?.type === 'EDUCATION_TOPUP'
      || (typeof orderNumber === 'string' && orderNumber.startsWith('EDUTOP-'));
    if (isEducationTopup) {
      try {
        const educationKashier = require('../services/educationKashierService');
        const result = await educationKashier.handleEducationTopupWebhook({ orderNumber, sessionId, metaData });
        console.log('[KASHIER-WEBHOOK] Education top-up:', JSON.stringify(result));
        return res.json({ success: true, education: result });
      } catch (educationError) {
        console.error('[KASHIER-WEBHOOK] Education top-up failed:', educationError.message);
        return res.status(500).json({ success: false, error: 'Education top-up processing failed' });
      }
    }

    if (!rawStatus && !transactionId && !orderNumber && !sessionId) {
      console.warn('[KASHIER-WEBHOOK] Empty or unrecognizable payload:', JSON.stringify(rawBody));
      return res.status(400).json({ success: false, error: 'Invalid webhook payload' });
    }

    const isRefunded =
      rawStatus === 'REFUNDED' ||
      rawStatus === 'REFUND' ||
      String(eventData.event || rawBody.event || '').toUpperCase().includes('REFUND');
    const isSuccess =
      !isRefunded &&
      (rawStatus === 'SUCCESS' || rawStatus === 'CAPTURED' || rawStatus === 'PAID' || eventData.transactionResponseCode === '00');
    const EXPLICIT_FAILURE_STATUSES = ['FAILED', 'FAILURE', 'DECLINED', 'REJECTED', 'CANCELLED', 'CANCELED', 'EXPIRED'];
    const isExplicitFailure =
      !isRefunded &&
      !isSuccess &&
      EXPLICIT_FAILURE_STATUSES.includes(rawStatus);
    const isPendingIntermediate = !isRefunded && !isSuccess && !isExplicitFailure;
    const paymentStatus = isRefunded ? 'REFUNDED' : (isSuccess ? 'COMPLETED' : 'FAILED');

    const prisma = getPrisma();

    // 1. Check if this is a wallet recharge via customer reference, orderNumber, or metaData
    const customerRef = (
      eventData.customer?.reference ||
      rawBody.customer?.reference ||
      eventData.customerReference ||
      metaData.customerReference ||
      ''
    );

    const isWalletRecharge = (
      customerRef.startsWith('wallet:') ||
      (orderNumber && orderNumber.startsWith('WLT-')) ||
      metaData.type === 'WALLET_RECHARGE'
    );

    if (isWalletRecharge) {
      let walletCompanyId = null;
      let rechargeAmount = parseFloat(eventData.amount || rawBody.amount || metaData.rechargeAmount || 0);

      // Strategy A: From customer.reference "wallet:<companyId>:<amount>"
      if (customerRef.startsWith('wallet:')) {
        const parts = customerRef.split(':');
        walletCompanyId = parts[1];
        if (!rechargeAmount && parts[2]) rechargeAmount = parseFloat(parts[2]);
      }

      // Strategy B: From metaData.companyId
      if (!walletCompanyId && metaData.companyId) {
        walletCompanyId = metaData.companyId;
      }

      // Strategy C: From orderNumber format "WLT-<companyId>-<timestamp>"
      if (!walletCompanyId && orderNumber && orderNumber.startsWith('WLT-')) {
        const orderParts = orderNumber.split('-');
        if (orderParts.length >= 3 && orderParts[1].length >= 10) {
          walletCompanyId = orderParts[1];
        }
      }

      // Strategy D: Lookup pre-recorded transaction in DB by referenceId = orderNumber
      if (!walletCompanyId && orderNumber) {        const pendingTx = await prisma.transaction.findFirst({
          where: { referenceId: orderNumber, type: 'DEPOSIT' },
          include: { wallet: true },
        }).catch(() => null);

        if (pendingTx && pendingTx.wallet?.companyId) {
          walletCompanyId = pendingTx.wallet.companyId;
          if (!rechargeAmount) rechargeAmount = Number(pendingTx.amount);
        }
      }

      if (!walletCompanyId) {
        console.error(`[KASHIER-WEBHOOK] CRITICAL: Wallet recharge received for order ${orderNumber} but companyId could not be identified. Raw payload:`, JSON.stringify(rawBody));
        return res.status(400).json({ success: false, error: 'Cannot identify company for wallet recharge' });
      }

      if (paymentStatus === 'COMPLETED' && rechargeAmount > 0) {
        // Idempotency check: prevent duplicate credits
        const existingCompleted = await prisma.transaction.findFirst({
          where: {
            wallet: { companyId: walletCompanyId },
            type: 'DEPOSIT',
            status: 'COMPLETED',
            OR: [
              ...(transactionId ? [{ referenceId: transactionId }] : []),
              ...(orderNumber ? [{ referenceId: orderNumber }] : []),
            ],
          },
        }).catch(() => null);

        if (existingCompleted) {
          console.log(`[KASHIER-WEBHOOK] Deposit already credited for reference ${transactionId || orderNumber}, skipping duplicate.`);
          return res.json({ success: true, message: 'Deposit already processed' });
        }

        const companyWallet = await prisma.companyWallet.upsert({
          where: { companyId: walletCompanyId },
          update: {
            balance: { increment: rechargeAmount },
            totalDeposited: { increment: rechargeAmount },
          },
          create: {
            companyId: walletCompanyId,
            balance: rechargeAmount,
            currency: 'EGP',
            totalDeposited: rechargeAmount,
          },
        });

        // Update pre-existing pending transaction if one exists, otherwise create new
        const pendingTx = orderNumber ? await prisma.transaction.findFirst({
          where: { walletId: companyWallet.id, referenceId: orderNumber, status: 'PENDING' },
        }).catch(() => null) : null;

        if (pendingTx) {
          await prisma.transaction.update({
            where: { id: pendingTx.id },
            data: {
              status: 'COMPLETED',
              amount: rechargeAmount,
              description: `شحن المحفظة عبر كاشير: ${rechargeAmount} جنيه`,
              referenceId: transactionId || orderNumber,
            },
          });
        } else {
          await prisma.transaction.create({
            data: {
              walletId: companyWallet.id,
              type: 'DEPOSIT',
              amount: rechargeAmount,
              status: 'COMPLETED',
              description: `شحن المحفظة عبر كاشير: ${rechargeAmount} جنيه`,
              referenceId: transactionId || sessionId || orderNumber,
            },
          });
        }

        // 🚀 تحصيل رسوم الاستخدام المؤجلة تلقائياً بعد شحن الرصيد
        try {
          const pendingBillingService = require('../services/pendingBillingService');
          const pendingResult = await pendingBillingService.processPendingUsageCharges(walletCompanyId);
          if (pendingResult?.processed > 0) {
            console.log(`✅ [KASHIER-WEBHOOK] Auto-collected ${pendingResult.processed} pending charge(s), released ${pendingResult.released?.length || 0} order(s) for company ${walletCompanyId}`);
          }
        } catch (pendingError) {
          console.error('⚠️ [KASHIER-WEBHOOK] Error processing pending charges:', pendingError.message);
        }

        console.log(`[KASHIER-WEBHOOK] Wallet recharge completed for company ${walletCompanyId}: ${rechargeAmount} EGP (Ref: ${transactionId || orderNumber})`);
      } else if (paymentStatus === 'FAILED' && orderNumber) {
        await prisma.transaction.updateMany({
          where: { referenceId: orderNumber, status: 'PENDING' },
          data: { status: 'FAILED' },
        }).catch(() => {});
      }

      return res.json({ success: true, message: 'Wallet recharge processed' });
    }
    // 1.5 Bundle subscription payments (integrated landing): metaData.type = BUNDLE_SUBSCRIPTION
    //     or orderNumber prefix BND-<companyIdTail>-<slug>-<ts>. Activation requires the
    //     pending BUNDLE_CHECKOUT_CREATED intent recorded at checkout time (blocks
    //     fabricated webhooks) and is idempotent.
    const isBundleSubscription =
      metaData.type === 'BUNDLE_SUBSCRIPTION' ||
      (orderNumber && orderNumber.startsWith('BND-'));

    if (isBundleSubscription) {
      const marketplaceController = require('../controller/marketplaceController');
      if (!isSuccess) {
        console.warn('[KASHIER-WEBHOOK] Bundle payment not successful for order:', orderNumber);
        return res.json({ success: true, message: 'Bundle payment failure acknowledged' });
      }
      const activation = await marketplaceController.activateBundleFromWebhook({
        orderNumber,
        companyIdHint: metaData.companyId || null
      });
      console.log('[KASHIER-WEBHOOK] Bundle activation result:', JSON.stringify(activation));
      return res.json({ success: true, ...activation });
    }

    // 1.6 AI Credits Top-Up (AIC-<companyTail>-<ts> or metaData.type = AI_CREDITS_TOPUP)
    const isAiCreditsTopup =
      metaData.type === 'AI_CREDITS_TOPUP' ||
      (orderNumber && orderNumber.startsWith('AIC-'));

    if (isAiCreditsTopup) {
      const aiCreditPricingService = require('../services/aiCreditPricingService');
      if (!isSuccess) {
        await prisma.aiCreditTransaction?.updateMany?.({
          where: { referenceId: orderNumber, status: 'PENDING', type: 'PENDING_TOPUP' },
          data: { status: 'FAILED' },
        }).catch(() => {});
        return res.json({ success: true, message: 'AI credits payment failure acknowledged' });
      }
      const result = await aiCreditPricingService.fulfillExternalTopup({
        companyId: metaData.companyId || null,
        referenceId: orderNumber,
        method: 'KASHIER',
        packageId: metaData.packageId || null,
        amountEgp: Number(eventData.amount || rawBody.amount || metaData.amountEgp || 0) || null,
        approvedBy: 'kashier_webhook',
      });
      return res.json({ success: true, aiCredits: { fulfilled: !result.alreadyFulfilled } });
    }

    // 2. Order flow: Find order by orderNumber (+ companyId when available), or sessionId in metadata
    let order = null;
    let isGuest = false;
    const webhookCompanyId = metaData?.companyId || null;

    if (orderNumber) {
      order = await prisma.order.findFirst({
        where: {
          orderNumber,
          ...(webhookCompanyId ? { companyId: webhookCompanyId } : {}),
        },
      });
      if (!order) {
        order = await prisma.guestOrder.findFirst({
          where: {
            orderNumber,
            ...(webhookCompanyId ? { companyId: webhookCompanyId } : {}),
          },
        });
        if (order) isGuest = true;
      }
    }

    if (!order && sessionId) {
      order = await prisma.order.findFirst({
        where: { metadata: { contains: sessionId } },
      });
      if (!order) {
        order = await prisma.guestOrder.findFirst({
          where: { metadata: { contains: sessionId } },
        });
        if (order) isGuest = true;
      }
    }

    if (!order) {
      console.warn('[KASHIER-WEBHOOK] No order found for orderNumber:', orderNumber, 'or sessionId:', sessionId);
      return res.status(200).json({ success: true, message: 'Order not found, acknowledged' });
    }

    // Intermediate gateway status (e.g. PENDING / OPENED / INITIATED) — do not mark FAILED or strip discount prematurely
    if (isPendingIntermediate) {
      console.log(`[KASHIER-WEBHOOK] Intermediate status "${rawStatus}" ignored for order ${order.orderNumber}`);
      return res.json({
        success: true,
        message: 'Intermediate webhook status acknowledged',
        data: { orderNumber: order.orderNumber, rawStatus },
      });
    }

    // Resolve payment method (WALLET, CREDIT_CARD)
    const rawMethod = String(eventData.method || eventData.sourceOfFunds?.type || '').toLowerCase();
    let resolvedPaymentMethod = 'CREDIT_CARD';
    if (rawMethod.includes('wallet')) {
      resolvedPaymentMethod = 'WALLET';
    } else if (rawMethod.includes('card') || rawMethod.includes('visa') || rawMethod.includes('mastercard')) {
      resolvedPaymentMethod = 'CREDIT_CARD';
    }

    const existingMeta = safeParseJson(order.metadata, {});
    const canonicalSessionId = existingMeta.kashierSessionId || sessionId || null;

    // Server-side verification against Kashier API when a sessionId is present
    let verifiedKashierPayload = null;
    if (isSuccess && canonicalSessionId && typeof KashierService.getSessionStatus === 'function') {
      const liveCheck = await KashierService.getSessionStatus(
        canonicalSessionId,
        order.companyId,
        existingMeta.kashierMode || null,
      ).catch(() => null);

      if (liveCheck && liveCheck.success) {
        verifiedKashierPayload = liveCheck;
        const liveStatusUpper = String(liveCheck.status || '').toUpperCase();
        if (liveStatusUpper && !['SUCCESS', 'CAPTURED', 'PAID', 'APPROVED'].includes(liveStatusUpper)) {
          console.warn(`[KASHIER-WEBHOOK] Gateway mismatch for ${order.orderNumber}: webhook=${rawStatus}, api=${liveStatusUpper}`);
          return res.status(409).json({
            success: false,
            error: `Payment status mismatch with gateway (${liveStatusUpper})`,
          });
        }
        const expectedOnlinePayable = onlineAmountDue(order, existingMeta, { keepCancelledDiscount: true });
        const capturedAmt = Number(liveCheck.capturedAmount || 0);
        if (capturedAmt > 0 && expectedOnlinePayable > 0 && capturedAmt + 0.01 < expectedOnlinePayable) {
          console.warn(`[KASHIER-WEBHOOK] Captured amount mismatch for ${order.orderNumber}: captured=${capturedAmt}, expected=${expectedOnlinePayable}`);
          return res.status(409).json({
            success: false,
            error: 'Captured amount is less than expected order payable amount',
          });
        }
      }
    }

    // Build rich structured kashierPayment metadata
    const defaultRespMsg = isSuccess ? 'Approved' : (isRefunded ? 'Refunded' : 'Payment Failed');
    const kashierPayment = {
      transactionId: transactionId || eventData.transactionId || verifiedKashierPayload?.transactionId || null,
      orderReference: orderReference || eventData.orderReference || verifiedKashierPayload?.orderReference || null,
      kashierOrderId: eventData.kashierOrderId || sessionId || null,
      status: rawStatus || (isSuccess ? 'SUCCESS' : (isRefunded ? 'REFUNDED' : 'FAILED')),
      method: rawMethod || (resolvedPaymentMethod === 'WALLET' ? 'wallet' : 'card'),
      amount: Number(verifiedKashierPayload?.capturedAmount || eventData.amount || existingMeta?.walletDiscount?.payableOnlineAmount || order.total || 0),
      currency: eventData.currency || verifiedKashierPayload?.currency || order.currency || 'EGP',
      payerAccount: eventData.sourceOfFunds?.walletInfo?.payerAccount || eventData.card?.maskedCardNumber || null,
      payerType: eventData.sourceOfFunds?.type || (resolvedPaymentMethod === 'WALLET' ? 'Wallet' : 'Card'),
      vat: eventData.settlementInfo?.vat || null,
      sellingRate: eventData.settlementInfo?.sellingRate || null,
      totalSellingFees: eventData.settlementInfo?.totalSellingFees || null,
      settledAmount: eventData.settlementInfo?.settledAmount || null,
      transactionResponseCode: eventData.transactionResponseCode || verifiedKashierPayload?.transactionResponseCode || null,
      transactionResponseMessage:
        eventData.transactionResponseMessage?.ar ||
        eventData.transactionResponseMessage?.en ||
        defaultRespMsg,
      confirmedAt: isSuccess ? (eventData.creationDate || new Date().toISOString()) : null,
    };

    if (isGuest) {
      // GuestOrder fallback when no primary Order exists
      const discountSource = existingMeta?.discountSource || DISCOUNT_SOURCE.MANUAL;
      existingMeta.discountSource = discountSource;
      const released = resolveDiscountApproval({
        discountAmount: Number(order.discountAmount || order.discount || 0),
        requireDiscountApproval: existingMeta?.needsDiscountApproval === true,
        discountSource,
        paymentStatus: isSuccess ? 'COMPLETED' : 'PENDING',
      });
      const isDiscountAutoApproved = Boolean(isSuccess && released.discountApprovalStatus === 'AUTO_APPROVED_PAID');
      if (isDiscountAutoApproved) {
        existingMeta.needsDiscountApproval = false;
        existingMeta.discountApprovalStatus = 'AUTO_APPROVED_PAID';
        existingMeta.discountAutoApprovedAt = new Date().toISOString();
        existingMeta.discountAutoApprovedReason = 'دفع إلكتروني مكتمل — خصم نظام لا يطلب اعتماد';
      }
      const isTerminalStatus = TERMINAL_ORDER_STATUSES.includes(order.status);
      const isUpgradeable = ALLOWED_CONFIRMATION_STATUSES.includes(order.status);
      const guestUpdateData = {
        paymentMethod: resolvedPaymentMethod,
        metadata: JSON.stringify({
          ...existingMeta,
          kashierSessionId: canonicalSessionId,
          kashierTransactionId: transactionId,
          kashierWebhookStatus: rawStatus || (isSuccess ? 'SUCCESS' : 'FAILED'),
          ...(isSuccess ? { kashierConfirmedAt: new Date().toISOString() } : {}),
          kashierPayment,
        }),
      };
      if (!isTerminalStatus && isUpgradeable && isDiscountAutoApproved) {
        guestUpdateData.status = 'CONFIRMED';
      }
      await prisma.guestOrder.update({ where: { id: order.id }, data: guestUpdateData });

      if (isSuccess && guestUpdateData.status === 'CONFIRMED' && order?.id && order?.companyId) {
        setImmediate(async () => {
          await orderService.autoCreateTurboShipmentForGuestOrder(order.id, order.companyId, { stage: 'ON_CONFIRM' }).catch(() => {});
        });
      }
      return res.json({
        success: true,
        message: 'Webhook processed',
        data: { orderNumber: order.orderNumber, paymentStatus, paymentMethod: resolvedPaymentMethod, transactionId },
      });
    }

    let lifecycleResult = null;
    let failureSkipReason = null;
    if (isSuccess) {
      lifecycleResult = await confirmOnlineOrderPayment({
        prisma,
        orderId: order.id,
        companyId: order.companyId,
        sessionId: canonicalSessionId,
        kashierPayment,
        resolvedPaymentMethod,
        source: 'KASHIER_WEBHOOK',
      });

      if (lifecycleResult?.promotedToConfirmed && !lifecycleResult?.alreadyCompleted && order?.id && order?.companyId) {
        setImmediate(async () => {
          try {
            await orderService.autoCreateTurboShipmentForOrder(order.id, order.companyId, { stage: 'ON_CONFIRM' });
            const { autoCreateNonTurboShipmentsForOrder } = require('../services/shippingProviderService');
            await autoCreateNonTurboShipmentsForOrder(prisma, order.id, order.companyId, { stage: 'ON_CONFIRM' }).catch(() => {});
          } catch (shipErr) {
            console.warn('[KASHIER-WEBHOOK] Auto-shipment on payment confirmation failed:', shipErr.message);
          }
        });
      }

      if (!lifecycleResult?.alreadyCompleted) {
        try {
          const academyService = require('../services/academyService');
          await academyService.processOrderAutoEnrollment({
            orderId: order.id,
            orderNumber: order.orderNumber,
            companyId: order.companyId,
            changedBy: 'KASHIER_WEBHOOK',
          }).catch((e) => console.warn('[KASHIER-WEBHOOK] academy auto-enroll failed:', e.message));
        } catch (academyErr) {
          console.warn('[KASHIER-WEBHOOK] academy error:', academyErr.message);
        }
      }
    } else if (isRefunded) {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: 'REFUNDED',
          metadata: JSON.stringify({
            ...existingMeta,
            kashierSessionId: canonicalSessionId,
            kashierTransactionId: transactionId,
            kashierWebhookStatus: rawStatus || 'REFUNDED',
            kashierPayment,
          }),
        },
      });
      await logOrderEvent({
        prisma,
        companyId: order.companyId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        action: ORDER_EVENT_ACTIONS.PAYMENT_REFUNDED,
        userName: 'Kashier Gateway',
        description: `${ORDER_EVENT_ACTIONS.PAYMENT_REFUNDED}${transactionId ? ` (${transactionId})` : ''}`,
        before: { paymentStatus: order.paymentStatus },
        after: { paymentStatus: 'REFUNDED', transactionId },
        metadata: { transactionId, sessionId: canonicalSessionId, orderReference, rawStatus, kashierPayment },
        isSuccess: true,
      });
    } else {
      // RISK-1: Verify failure status server-side against Kashier before revoking discount or marking FAILED.
      if (!canonicalSessionId) {
        failureSkipReason = 'missing_session_id';
      } else if (sessionId && existingMeta.kashierSessionId && String(sessionId) !== String(existingMeta.kashierSessionId)) {
        failureSkipReason = 'session_id_mismatch';
      } else if (typeof KashierService.getSessionStatus !== 'function') {
        failureSkipReason = 'session_verification_unavailable';
      } else {
        const liveFailureCheck = await KashierService.getSessionStatus(
          canonicalSessionId,
          order.companyId,
          existingMeta.kashierMode || null,
        ).catch(() => null);

        if (!liveFailureCheck || !liveFailureCheck.success) {
          failureSkipReason = `gateway_verification_failed:${liveFailureCheck?.error || 'unavailable'}`;
        } else {
          const liveFailureStatus = String(liveFailureCheck.status || '').toUpperCase();
          if (
            liveFailureCheck.merchantOrderId &&
            order.orderNumber &&
            String(liveFailureCheck.merchantOrderId) !== String(order.orderNumber)
          ) {
            failureSkipReason = `gateway_order_mismatch:${liveFailureCheck.merchantOrderId}`;
          } else if (
            !existingMeta.kashierSessionId &&
            (!liveFailureCheck.merchantOrderId || String(liveFailureCheck.merchantOrderId) !== String(order.orderNumber))
          ) {
            failureSkipReason = 'unlinked_session_order_unverified';
          } else if (!EXPLICIT_FAILURE_STATUSES.includes(liveFailureStatus)) {
            failureSkipReason = `gateway_status_not_failed:${liveFailureStatus || 'EMPTY'}`;
          }
        }
      }

      if (failureSkipReason) {
        console.warn(
          `[KASHIER-WEBHOOK] Skipping revokePendingOnlineDiscount for ${order.orderNumber}: reason=${failureSkipReason} (webhook=${rawStatus || 'FAILED'}, sessionId=${canonicalSessionId || 'none'})`,
        );
      } else {
        await revokePendingOnlineDiscount({
          prisma,
          orderId: order.id,
          companyId: order.companyId,
          reason: `فشل الدفع عبر كاشير (${rawStatus || 'FAILED'})`,
          triggeredBy: 'KASHIER_WEBHOOK',
          markPaymentFailed: true,
          kashierPayment,
        });
      }
    }

    const effectiveResponsePaymentStatus = failureSkipReason ? order.paymentStatus : paymentStatus;
    console.log(`✅ [KASHIER-WEBHOOK] Order ${order.orderNumber} processed (${effectiveResponsePaymentStatus}${failureSkipReason ? `, skipped=${failureSkipReason}` : ''}) via ${resolvedPaymentMethod} (Tx: ${transactionId})`);
    return res.json({
      success: true,
      message: 'Webhook processed',
      data: {
        orderNumber: order.orderNumber,
        paymentStatus: effectiveResponsePaymentStatus,
        paymentMethod: resolvedPaymentMethod,
        transactionId,
        alreadyCompleted: Boolean(lifecycleResult?.alreadyCompleted),
        ...(failureSkipReason ? { skipped: true, skipReason: failureSkipReason } : {}),
      },
    });
  } catch (error) {
    console.error('[KASHIER-WEBHOOK] Error:', error);
    res.status(500).json({ success: false, error: 'Webhook processing failed' });
  }
});

/**
 * Storefront payment verification endpoint called from /thank-you after Kashier redirect.
 * Never trusts URL query params — queries Kashier API directly via getSessionStatus.
 */
router.post('/kashier/verify-session', extractSubdomainMiddleware, requireCompany, async (req, res) => {
  try {
    const prisma = getPrisma();
    const { company } = req;
    const { orderNumber, sessionId } = req.body || {};

    if (!orderNumber && !sessionId) {
      return res.status(400).json({ success: false, error: 'orderNumber or sessionId is required' });
    }

    const order = await prisma.order.findFirst({
      where: {
        companyId: company.id,
        ...(orderNumber ? { orderNumber } : {}),
        ...(!orderNumber && sessionId ? { metadata: { contains: sessionId } } : {}),
      },
    });

    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    const meta = safeParseJson(order.metadata, {});
    const targetSessionId = sessionId || meta.kashierSessionId;
    if (!targetSessionId) {
      return res.json({
        success: true,
        data: {
          orderNumber: order.orderNumber,
          paymentStatus: order.paymentStatus,
          discountStatus: order.discountStatus || meta.discountStatus || null,
          discount: Number(order.discount || 0),
          total: Number(order.total || 0),
          discountReason: order.discountReason || meta.discountReason || null,
        },
      });
    }

    const liveStatus = await KashierService.getSessionStatus(
      targetSessionId,
      company.id,
      meta.kashierMode || null,
    );

    if (!liveStatus.success) {
      return res.json({
        success: true,
        data: {
          orderNumber: order.orderNumber,
          paymentStatus: order.paymentStatus,
          discountStatus: order.discountStatus || meta.discountStatus || null,
          discount: Number(order.discount || 0),
          total: Number(order.total || 0),
          discountReason: order.discountReason || meta.discountReason || null,
          gatewayPendingOrError: true,
        },
      });
    }

    const rawStatus = String(liveStatus.status || '').toUpperCase();
    const isPaid = ['SUCCESS', 'CAPTURED', 'PAID', 'APPROVED'].includes(rawStatus);
    const isFailed = ['FAILED', 'FAILURE', 'DECLINED', 'REJECTED', 'CANCELLED', 'CANCELED', 'EXPIRED'].includes(rawStatus);

    if (isPaid) {
      const expectedPayable = onlineAmountDue(order, meta, { keepCancelledDiscount: true });
      const capturedAmt = Number(liveStatus.capturedAmount || 0);
      if (capturedAmt > 0 && expectedPayable > 0 && capturedAmt + 0.01 < expectedPayable) {
        return res.status(409).json({
          success: false,
          error: 'Captured amount is less than expected payable amount',
        });
      }

      const rawMethod = String(liveStatus.method || '').toLowerCase();
      const resolvedPaymentMethod = rawMethod.includes('wallet') ? 'WALLET' : 'CREDIT_CARD';
      const kashierPayment = {
        transactionId: liveStatus.transactionId || null,
        orderReference: liveStatus.orderReference || null,
        kashierOrderId: targetSessionId,
        status: rawStatus,
        method: rawMethod || (resolvedPaymentMethod === 'WALLET' ? 'wallet' : 'card'),
        amount: capturedAmt || expectedPayable,
        currency: liveStatus.currency || order.currency || 'EGP',
        transactionResponseCode: liveStatus.transactionResponseCode || null,
        transactionResponseMessage: 'Approved',
        confirmedAt: new Date().toISOString(),
      };

      const confirmRes = await confirmOnlineOrderPayment({
        prisma,
        orderId: order.id,
        companyId: company.id,
        sessionId: targetSessionId,
        kashierPayment,
        resolvedPaymentMethod,
        source: 'KASHIER_VERIFY',
      });

      if (confirmRes.promotedToConfirmed && !confirmRes.alreadyCompleted) {
        setImmediate(async () => {
          await orderService.autoCreateTurboShipmentForOrder(order.id, company.id, { stage: 'ON_CONFIRM' }).catch(() => {});
          const { autoCreateNonTurboShipmentsForOrder } = require('../services/shippingProviderService');
          await autoCreateNonTurboShipmentsForOrder(prisma, order.id, company.id, { stage: 'ON_CONFIRM' }).catch(() => {});
        });
      }

      const updated = confirmRes.order || order;
      return res.json({
        success: true,
        data: {
          orderNumber: updated.orderNumber,
          paymentStatus: updated.paymentStatus,
          status: updated.status,
          discount: Number(updated.discount || 0),
          total: Number(updated.total || 0),
          discountStatus: updated.discountStatus,
          discountReason: updated.discountReason,
        },
      });
    }

    if (isFailed) {
      const revokeRes = await revokePendingOnlineDiscount({
        prisma,
        orderId: order.id,
        companyId: company.id,
        reason: `فشل أو إلغاء الدفع عبر كاشير (${rawStatus})`,
        triggeredBy: 'KASHIER_VERIFY',
        markPaymentFailed: true,
      });
      const updated = revokeRes.order || order;
      return res.json({
        success: true,
        data: {
          orderNumber: updated.orderNumber,
          paymentStatus: updated.paymentStatus,
          status: updated.status,
          discount: Number(updated.discount || 0),
          total: Number(updated.total || 0),
          discountStatus: updated.discountStatus,
          discountReason: updated.discountReason,
        },
      });
    }

    return res.json({
      success: true,
      data: {
        orderNumber: order.orderNumber,
        paymentStatus: order.paymentStatus,
        status: order.status,
        discount: Number(order.discount || 0),
        total: Number(order.total || 0),
        discountStatus: order.discountStatus || meta.discountStatus || null,
        discountReason: order.discountReason || meta.discountReason || null,
        kashierStatus: rawStatus,
      },
    });
  } catch (error) {
    console.error('[KASHIER-VERIFY] Error:', error);
    return res.status(500).json({ success: false, error: 'Failed to verify Kashier session' });
  }
});

router.post('/kashier/test-connection', async (req, res) => {
  try {
    const { merchantId, apiKey, secretKey, mode } = req.body;

    if (!merchantId || !apiKey || !secretKey) {
      return res.status(400).json({ success: false, error: 'Missing required configuration' });
    }

    const session = await KashierService.createPaymentSession({
      amount: 1,
      currency: 'EGP',
      orderId: `test-${Date.now()}`,
      customer: { email: 'test@test.com', reference: 'test' },
      redirectUrl: 'https://example.com/test',
      webhookUrl: 'https://example.com/test',
      description: 'Connection test',
    }, null, { merchantId, apiKey, secretKey, mode: mode || 'test' });

    if (session.success) {
      res.json({ success: true, message: 'Connection successful' });
    } else {
      res.status(400).json({ success: false, error: session.error });
    }
  } catch (error) {
    console.error('[KASHIER-TEST] Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

const TERMINAL_ORDER_STATUSES = Object.freeze([
  'CANCELLED',
  'REFUNDED',
  'DELIVERED',
  'EXCHANGED',
  'RETURNED',
  'COMPLETED',
  'FAILED',
]);

const ALLOWED_CONFIRMATION_STATUSES = Object.freeze([
  'PENDING',
  'PENDING_APPROVAL',
  'CONFIRMED',
  'PROCESSING',
]);

router.TERMINAL_ORDER_STATUSES = TERMINAL_ORDER_STATUSES;
router.ALLOWED_CONFIRMATION_STATUSES = ALLOWED_CONFIRMATION_STATUSES;

module.exports = router;
