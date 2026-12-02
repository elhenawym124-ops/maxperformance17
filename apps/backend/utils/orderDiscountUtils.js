/**
 * Order Discount Utility
 * Helper functions to resolve, compose, and format discount reasons for orders.
 */

function safeParseJson(value, fallback = {}) {
  if (!value) return fallback;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value !== 'string') return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
  } catch (_) {
    return fallback;
  }
}

/**
 * Resolves a human-readable discount reason from order data and metadata.
 * Prioritizes explicit discountReason, then identifies automatic sources (coupons, promotions, loyalty, wallet).
 *
 * @param {Object} order - Order or GuestOrder object
 * @param {Object|string} [orderMetadata] - Parsed metadata or raw JSON string
 * @returns {string|null} - Discount reason or null if no discount
 */
function resolveDiscountReason(order, orderMetadata) {
  if (!order) return null;
  const discountVal = Number(order.discount ?? order.discountAmount ?? 0);
  if (!discountVal || discountVal <= 0) return null;

  const meta = safeParseJson(orderMetadata ?? order.metadata, {});

  // 1. Explicit discount reason saved in metadata
  if (meta.discountReason && typeof meta.discountReason === 'string' && meta.discountReason.trim()) {
    return meta.discountReason.trim();
  }

  // 2. Coupon code
  const reasons = [];
  const couponCode = meta.coupon?.code || meta.couponCode || order.couponCode;
  if (couponCode) {
    const couponName = meta.coupon?.name ? ` (${meta.coupon.name})` : '';
    reasons.push(`كوبون: ${couponCode}${couponName}`);
  }

  // 3. Store Promotion
  if (meta.storePromotion && (meta.storePromotion.label || meta.storePromotion.discount > 0)) {
    reasons.push(meta.storePromotion.label || 'عرض المتجر');
  }

  // 4. Quantity offers
  if (Array.isArray(meta.quantityOffers) && meta.quantityOffers.length > 0) {
    const offerLabels = meta.quantityOffers
      .map(o => o.offerLabel || o.title)
      .filter(Boolean);
    if (offerLabels.length > 0) {
      reasons.push(`عرض كمية: ${offerLabels.join('، ')}`);
    } else {
      reasons.push('عرض كمية');
    }
  }

  // 5. Loyalty Tier
  if (meta.loyalty && (meta.loyalty.tierNameAr || meta.loyalty.tierName || meta.loyalty.discountPercent > 0)) {
    const tier = meta.loyalty.tierNameAr || meta.loyalty.tierName;
    const pct = meta.loyalty.discountPercent ? ` (${meta.loyalty.discountPercent}%)` : '';
    reasons.push(tier ? `مستوى الولاء: ${tier}${pct}` : `مكافأة الولاء${pct}`);
  }

  // 6. Auto-Discount Voucher
  if (meta.autoDiscount || meta.autoDiscountVoucherId) {
    reasons.push('كوبون خصم تلقائي');
  }

  // 7. Wallet / Electronic Payment Discount
  if (meta.walletDiscount && (meta.walletDiscount.discountAmount > 0 || meta.walletDiscount.percent > 0)) {
    const pct = meta.walletDiscount.percent ? ` (${meta.walletDiscount.percent}%)` : '';
    reasons.push(`خصم الدفع الإلكتروني${pct}`);
  }

  // 8. Points Redemption
  if (meta.pointsRedemption && (meta.pointsRedemption.value > 0 || meta.pointsRedemption.pointsUsed > 0)) {
    const pts = meta.pointsRedemption.pointsUsed ? ` (${meta.pointsRedemption.pointsUsed} نقطة)` : '';
    reasons.push(`استبدال نقاط الولاء${pts}`);
  }

  if (reasons.length > 0) {
    return reasons.join(' + ');
  }

  // Fallback: If discount > 0 without identified reason
  return 'خصم خاص';
}

/**
 * Builds a composite discount reason string from checkout components.
 *
 * @param {Object} params
 * @param {Object} [params.coupon]
 * @param {string} [params.promoLabel]
 * @param {number} [params.promoDiscount]
 * @param {string} [params.loyaltyTierTitle]
 * @param {number} [params.loyaltyDiscount]
 * @param {boolean} [params.hasAutoDiscount]
 * @param {number} [params.walletDiscountPercent]
 * @param {number} [params.walletDiscount]
 * @param {number} [params.pointsUsed]
 * @param {number} [params.pointsApplied]
 * @param {number} [params.totalDiscount]
 * @returns {string|null}
 */
function buildCompositeDiscountReason({
  coupon,
  promoLabel,
  promoDiscount,
  loyaltyTierTitle,
  loyaltyDiscount,
  hasAutoDiscount,
  walletDiscountPercent,
  walletDiscount,
  pointsUsed,
  pointsApplied,
  totalDiscount = 0
} = {}) {
  const reasons = [];

  if (coupon && coupon.code) {
    const namePart = coupon.name ? ` (${coupon.name})` : '';
    reasons.push(`كوبون: ${coupon.code}${namePart}`);
  }

  if (Number(promoDiscount) > 0 && promoLabel) {
    reasons.push(`عرض: ${promoLabel}`);
  }

  if (Number(loyaltyDiscount) > 0) {
    reasons.push(loyaltyTierTitle || 'مستوى الولاء');
  }

  if (hasAutoDiscount) {
    reasons.push('كوبون خصم تلقائي');
  }

  if (Number(walletDiscount) > 0) {
    const pctStr = walletDiscountPercent ? ` (${walletDiscountPercent}%)` : '';
    reasons.push(`خصم الدفع الإلكتروني${pctStr}`);
  }

  if (Number(pointsApplied) > 0) {
    const ptsStr = pointsUsed ? ` (${pointsUsed} نقطة)` : '';
    reasons.push(`استبدال نقاط${ptsStr}`);
  }

  if (reasons.length > 0) {
    return reasons.join(' + ');
  }

  return Number(totalDiscount) > 0 ? 'خصم خاص' : null;
}

const DISCOUNT_SOURCE = Object.freeze({
  SYSTEM: 'SYSTEM',
  MANUAL: 'MANUAL',
});

const DISCOUNT_APPROVAL_STATUS = Object.freeze({
  PENDING: 'PENDING_APPROVAL',
  AUTO_PAID: 'AUTO_APPROVED_PAID',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
});

const PAID_PAYMENT_STATUSES = new Set(['COMPLETED', 'PAID', 'CAPTURED', 'SETTLED']);

function resolveDiscountSource({ appliedAdminDiscount } = {}) {
  return appliedAdminDiscount !== undefined && Number(appliedAdminDiscount) > 0
    ? DISCOUNT_SOURCE.MANUAL
    : DISCOUNT_SOURCE.SYSTEM;
}

function resolveDiscountApproval({
  discountAmount = 0,
  requireDiscountApproval = true,
  discountSource,
  paymentStatus,
} = {}) {
  const amount = Number(discountAmount || 0);
  const source = discountSource || DISCOUNT_SOURCE.SYSTEM;
  const isPaid = paymentStatus ? PAID_PAYMENT_STATUSES.has(String(paymentStatus).toUpperCase()) : false;

  // (أ) مفيش خصم → كل حاجة false/null
  if (amount <= 0) {
    return {
      needsDiscountApproval: false,
      discountApprovalStatus: null,
      discountApprovalReason: null,
      discountSource: null,
    };
  }

  // (ب) MANUAL + requireDiscountApproval → PENDING_APPROVAL
  if (source === DISCOUNT_SOURCE.MANUAL) {
    if (requireDiscountApproval) {
      return {
        needsDiscountApproval: true,
        discountApprovalStatus: DISCOUNT_APPROVAL_STATUS.PENDING,
        discountApprovalReason: 'خصم يدوي يتطلب اعتماد',
        discountSource: source,
      };
    }
    return {
      needsDiscountApproval: false,
      discountApprovalStatus: null,
      discountApprovalReason: null,
      discountSource: source,
    };
  }

  // (ج) SYSTEM + دفع مكتمل → AUTO_APPROVED_PAID وneedsDiscountApproval = false
  if (isPaid) {
    return {
      needsDiscountApproval: false,
      discountApprovalStatus: DISCOUNT_APPROVAL_STATUS.AUTO_PAID,
      discountApprovalReason: 'دفع إلكتروني مكتمل — خصم نظام لا يطلب اعتماد',
      discountSource: source,
    };
  }

  // (د) SYSTEM غير مدفوع → false + null (لا اعتماد)
  return {
    needsDiscountApproval: false,
    discountApprovalStatus: null,
    discountApprovalReason: null,
    discountSource: source,
  };
}

/**
 * Unified checkout pricing resolver.
 * Single source of truth for computing subtotal, all discounts (coupon, store promotion, loyalty, electronic payment),
 * shipping adjustments (free shipping from coupons/offers/loyalty), and final order totals.
 * Used by both /public/orders and /kashier/checkout.
 *
 * @param {Object} params
 * @param {Object} [params.prisma] - Prisma client instance
 * @param {string} params.companyId - Company ID
 * @param {Array} [params.items] - Cart items or order items
 * @param {number} [params.subtotal] - Precomputed subtotal (optional)
 * @param {string} [params.couponCode] - Coupon code applied by customer
 * @param {string} [params.paymentMethod] - Payment method ('card', 'CREDIT_CARD', 'wallet', 'cod')
 * @param {string} [params.customerId] - Customer ID (optional)
 * @param {string} [params.customerPhone] - Customer phone (optional, used for loyalty lookup)
 * @param {number} [params.shippingCost] - Initial shipping cost
 * @param {Object} [params.shippingAddress] - Shipping address object
 * @param {Object} [params.company] - Pre-fetched Company object (optional)
 * @param {number} [params.appliedAdminDiscount] - Manual discount override (admin convert)
 * @param {boolean} [params.markVoucherUsed] - Whether to mark auto-discount voucher as used in DB (default false)
 * @returns {Promise<Object>} Pricing calculation result
 */
async function resolveCheckoutPricing({
  prisma: customPrisma,
  companyId,
  items = [],
  subtotal: inputSubtotal,
  couponCode,
  paymentMethod = 'cod',
  customerId,
  customerPhone,
  shippingCost: inputShippingCost = 0,
  shippingAddress = null,
  company: inputCompany = null,
  appliedAdminDiscount,
  markVoucherUsed = false,
  clientExplicitShipping = false,
  paymentStatus,
  deferOnlineDiscount = false,
  onlineDiscountTtlMinutes = 60,
} = {}) {
  let prisma = customPrisma;
  if (!prisma) {
    try {
      const { getSharedPrismaClient } = require('../services/sharedDatabase');
      prisma = getSharedPrismaClient();
    } catch (_) {}
  }

  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

  // 1. Subtotal calculation
  let subtotal = 0;
  if (inputSubtotal !== undefined && inputSubtotal !== null && Number.isFinite(Number(inputSubtotal))) {
    subtotal = round2(Number(inputSubtotal));
  } else if (Array.isArray(items) && items.length > 0) {
    subtotal = round2(
      items.reduce((sum, item) => {
        const qty = Number(item.quantity) || 1;
        const price =
          item.total !== undefined
            ? Number(item.total)
            : Number(item.price || item.basePrice || 0) * qty;
        return sum + price;
      }, 0)
    );
  }

  // 2. Shipping & free shipping adjustments
  let shippingCost = round2(Number(inputShippingCost) || 0);
  const originalShippingCost = shippingCost;
  let freeShippingAdjustment = null;

  const hasQuantityOfferFreeShipping =
    Array.isArray(items) &&
    items.some((item) => {
      const meta = safeParseJson(item.metadata, {});
      return Boolean(
        item.quantityOffer?.freeShipping ||
          meta.quantityOffer?.freeShipping ||
          meta.freeShipping
      );
    });

  if (hasQuantityOfferFreeShipping && shippingCost > 0) {
    freeShippingAdjustment = {
      source: 'quantity-offer',
      originalShippingCost,
      discountAmount: originalShippingCost,
      appliedShippingCost: 0,
    };
    shippingCost = 0;
  } else if (prisma && companyId && shippingCost > 0 && !clientExplicitShipping) {
    try {
      const { getConversionSuiteFreeShippingPromotion } = require('./storefrontFreeShipping');
      const conv = await getConversionSuiteFreeShippingPromotion(prisma, companyId, subtotal);
      if (conv?.eligible) {
        freeShippingAdjustment = {
          source: conv.source,
          threshold: conv.threshold,
          originalShippingCost,
          discountAmount: originalShippingCost,
          appliedShippingCost: 0,
        };
        shippingCost = 0;
      }
    } catch (_) {}
  }

  // 3. Coupon evaluation
  let discountAmount = 0;
  let couponDiscount = 0;
  let appliedCoupon = null;
  let couponFreeShipping = false;

  if (appliedAdminDiscount !== undefined && Number(appliedAdminDiscount) > 0) {
    discountAmount = round2(Number(appliedAdminDiscount));
  }

  const normalizedCouponCode = couponCode ? String(couponCode).trim().toUpperCase() : null;
  if (normalizedCouponCode && prisma && companyId) {
    try {
      const now = new Date();
      const coupon = await prisma.coupon.findFirst({
        where: {
          code: normalizedCouponCode,
          companyId,
          isActive: true,
          validFrom: { lte: now },
          validTo: { gte: now },
        },
      });

      if (coupon) {
        const usageLimitReached = Boolean(coupon.usageLimit && coupon.usageCount >= coupon.usageLimit);
        const minOrderMet = !coupon.minOrderAmount || subtotal >= Number(coupon.minOrderAmount);

        if (!usageLimitReached && minOrderMet) {
          if (coupon.type === 'PERCENTAGE') {
            couponDiscount = (subtotal * Number(coupon.value)) / 100;
            if (coupon.maxDiscountAmount && couponDiscount > Number(coupon.maxDiscountAmount)) {
              couponDiscount = Number(coupon.maxDiscountAmount);
            }
          } else if (coupon.type === 'FREE_SHIPPING') {
            couponFreeShipping = true;
            couponDiscount = 0;
            if (shippingCost > 0) {
              freeShippingAdjustment = {
                source: 'coupon-free-shipping',
                threshold: 0,
                originalShippingCost,
                discountAmount: originalShippingCost,
                appliedShippingCost: 0,
              };
              shippingCost = 0;
            }
          } else {
            couponDiscount = Number(coupon.value);
          }
          couponDiscount = round2(Math.max(0, Math.min(subtotal, Number(couponDiscount))));
          appliedCoupon = coupon;
          discountAmount += couponDiscount;
        }
      }
    } catch (couponErr) {
      console.warn('⚠️ [CHECKOUT-PRICING] Coupon evaluation error:', couponErr?.message);
    }
  }

  // 4. Company Settings & Store Promotions
  let promoDiscount = 0;
  let promoLabel = '';
  let disableAutoDiscountsWithoutApproval = true;
  let requireDiscountApproval = true;

  try {
    let companySettingsRaw = inputCompany?.settings;
    if (!companySettingsRaw && prisma && companyId) {
      const compRow = await prisma.company.findUnique({
        where: { id: companyId },
        select: { settings: true },
      });
      companySettingsRaw = compRow?.settings;
    }
    const parsedSettings = safeParseJson(companySettingsRaw, {});
    if (parsedSettings.disableAutoDiscountsWithoutApproval !== undefined) {
      disableAutoDiscountsWithoutApproval = Boolean(parsedSettings.disableAutoDiscountsWithoutApproval);
    }
    if (parsedSettings.requireDiscountApproval !== undefined) {
      requireDiscountApproval = Boolean(parsedSettings.requireDiscountApproval);
    }
  } catch (_) {}

  if (!disableAutoDiscountsWithoutApproval && prisma && companyId) {
    try {
      const now = new Date();
      const storePromotion = await prisma.storePromotion.findFirst({
        where: {
          companyId,
          isActive: true,
          AND: [
            { OR: [{ startDate: null }, { startDate: { lte: now } }] },
            { OR: [{ endDate: null }, { endDate: { gte: now } }] },
          ],
        },
      });

      if (storePromotion) {
        if (storePromotion.disableOtherDiscounts) {
          discountAmount = 0;
          couponDiscount = 0;
        }
        const { calculateDiscount: calcStorePromotionDiscount } = require('./storePromotionUtils');
        const promoCartItems = (items || []).map((i) => ({
          productId: i.productId || i.id,
          price: i.basePrice || i.price,
          comparePrice: i.comparePrice || 0,
          quantity: Number(i.quantity) || 1,
        }));
        const promoResult = calcStorePromotionDiscount({
          cartItems: promoCartItems,
          tiers: storePromotion.tiers,
          disableOtherDiscounts: storePromotion.disableOtherDiscounts,
        });
        promoDiscount = round2(Number(promoResult?.discount || 0));
        promoLabel = promoResult?.tier?.label || storePromotion.title || 'عرض الكمية';
        discountAmount += promoDiscount;
      }
    } catch (promoErr) {
      console.warn('⚠️ [CHECKOUT-PRICING] Store promotion evaluation error:', promoErr?.message);
    }
  }

  // 5. Loyalty Tier & Auto-Discount Vouchers
  let loyaltyDiscount = 0;
  let loyaltyRewards = null;
  let loyaltyTierInfo = null;
  let autoDiscountVoucherId = null;
  let resolvedCustomer = null;

  if (prisma && companyId && (customerId || customerPhone)) {
    try {
      if (customerId) {
        resolvedCustomer = await prisma.customer.findUnique({ where: { id: customerId } }).catch(() => null);
      }
      if (!resolvedCustomer && customerPhone) {
        const { findCustomerByPhone } = require('./customerIdentity');
        resolvedCustomer = await findCustomerByPhone(prisma, customerPhone, companyId).catch(() => null);
      }

      if (resolvedCustomer) {
        const autoDiscountService = require('../services/autoDiscountService');
        const customerLoyaltyService = require('../services/hr/customerLoyaltyService');
        const loyaltySettings = await autoDiscountService.getSettings(companyId).catch(() => ({}));
        const autoActive =
          !disableAutoDiscountsWithoutApproval &&
          loyaltySettings.autoDiscountEnabled === true &&
          loyaltySettings.enabled !== false;
        const hasTiers = await prisma.customerLoyaltyTier.count({ where: { companyId } }).catch(() => 0);
        const tiersActive = loyaltySettings.tiersEnabled === true || hasTiers > 0;
        const discountCombination = loyaltySettings.discountCombination || 'ADDITIVE';
        const maxTotalDiscountPercent = Number(loyaltySettings.maxTotalDiscountPercent || 0);

        let tierDiscount = 0;
        let voucherDiscount = 0;

        if (tiersActive) {
          loyaltyRewards = await customerLoyaltyService.getCustomerActiveRewards(companyId, resolvedCustomer.id).catch(() => null);
          const progress = await customerLoyaltyService.getCustomerTierProgress(companyId, resolvedCustomer.id).catch(() => null);
          loyaltyTierInfo = progress?.tier || null;

          if (loyaltyRewards?.freeShipping && shippingCost > 0) {
            freeShippingAdjustment = {
              source: 'loyalty_tier',
              originalShippingCost,
              discountAmount: originalShippingCost,
              appliedShippingCost: 0,
            };
            shippingCost = 0;
          }

          const lp = Number(loyaltyRewards?.discountPercent || 0);
          if (lp > 0) {
            tierDiscount = (subtotal * lp) / 100;
          }
        }

        if (autoActive) {
          const voucherRes = await autoDiscountService.applyVoucherDiscount({
            companyId,
            customerId: resolvedCustomer.id,
            cartTotal: subtotal,
          }).catch(() => ({ discount: 0 }));
          if (voucherRes && voucherRes.discount > 0 && voucherRes.voucher) {
            voucherDiscount = Number(voucherRes.discount);
            autoDiscountVoucherId = voucherRes.voucher.id;
            if (markVoucherUsed) {
              await autoDiscountService.markVoucherUsed(voucherRes.voucher.id).catch(() => {});
            }
          }
        }

        const base = subtotal;
        let combined = 0;
        if (discountCombination === 'BEST') {
          combined = Math.max(tierDiscount, voucherDiscount);
        } else if (discountCombination === 'COMPOUND') {
          const tierPct = base > 0 ? (tierDiscount / base) * 100 : 0;
          const voucherPct = base > 0 ? (voucherDiscount / base) * 100 : 0;
          combined = base * (1 - (1 - tierPct / 100) * (1 - voucherPct / 100));
        } else {
          combined = tierDiscount + voucherDiscount;
        }

        if (maxTotalDiscountPercent > 0) {
          const capAmount = base * (maxTotalDiscountPercent / 100);
          if (combined > capAmount) combined = capAmount;
        }

        try {
          let couponAllowWithLoyalty = true;
          if (normalizedCouponCode && prisma.coupon) {
            const cp = await prisma.coupon.findFirst({
              where: { companyId, code: normalizedCouponCode },
            }).catch(() => null);
            if (cp) couponAllowWithLoyalty = cp.allowWithLoyalty !== false;
          }
          const capResult = await customerLoyaltyService.enforceDiscountCap({
            companyId,
            orderTotal: subtotal,
            couponDiscount: combined,
            walletAmount: 0,
            pointsAmount: 0,
            couponAllowWithLoyalty,
          });
          if (!capResult.loyaltyAllowed) {
            combined = capResult.couponDiscount;
          } else if (capResult.capped) {
            combined = capResult.cappedTotal;
          }
        } catch (capErr) {
          console.warn('⚠️ [CHECKOUT-PRICING] Loyalty discount cap check failed:', capErr?.message);
        }

        loyaltyDiscount = round2(combined);
        if (loyaltyDiscount > 0) {
          discountAmount += loyaltyDiscount;
        }
      }
    } catch (loyaltyErr) {
      console.warn('⚠️ [CHECKOUT-PRICING] Failed to calculate loyalty rewards:', loyaltyErr?.message);
    }
  }

  // 6. Electronic Payment Discount (Card / Wallet)
  // Stacking rule: calculated on net subtotal AFTER base discounts (coupon, promo, loyalty, admin)
  const baseDiscountAmount = round2(Math.min(subtotal, Math.max(0, discountAmount)));
  const netAfterBaseDiscounts = round2(Math.max(0, subtotal - baseDiscountAmount));
  let walletDiscount = 0;
  let walletDiscountPercent = 0;
  const normalizedPaymentMethod = String(paymentMethod || '').toLowerCase();
  const isCard = normalizedPaymentMethod === 'card' || normalizedPaymentMethod === 'credit_card';
  const isWallet = normalizedPaymentMethod === 'wallet';

  if ((isCard || isWallet) && prisma && companyId) {
    try {
      const sfSettingsRow = await prisma.storefrontSettings.findUnique({
        where: { companyId },
        select: { walletPaymentSettings: true, enabledPaymentMethods: true },
      });
      const walletSettings = safeParseJson(sfSettingsRow?.walletPaymentSettings, {});
      const rawMethods = sfSettingsRow?.enabledPaymentMethods;
      const enabledMethods =
        typeof rawMethods === 'string'
          ? safeParseJson(rawMethods, ['cod'])
          : Array.isArray(rawMethods)
          ? rawMethods
          : ['cod'];

      const isWalletActive =
        walletSettings?.enabled !== false &&
        (Array.isArray(enabledMethods) ? enabledMethods.includes('wallet') : true) &&
        Boolean(walletSettings?.walletNumber?.trim());

      const discountEnabled =
        walletSettings?.discountEnabled === true ||
        walletSettings?.discountEnabled === 'true';
      const percent = Math.max(0, Number(walletSettings?.discountPercent || 0));

      if (discountEnabled && percent > 0 && (isCard || isWalletActive) && netAfterBaseDiscounts > 0) {
        walletDiscountPercent = percent;
        walletDiscount = round2(Math.min(netAfterBaseDiscounts, (netAfterBaseDiscounts * percent) / 100));
        console.log(
          `🎁 [CHECKOUT-PRICING] Electronic discount calculated: ${walletDiscount} EGP (${percent}% of net ${netAfterBaseDiscounts}, defer=${Boolean(deferOnlineDiscount)}) for paymentMethod=${paymentMethod}`
        );
      }
    } catch (walletDiscountErr) {
      console.warn('⚠️ [CHECKOUT-PRICING] Failed to apply wallet/electronic discount:', walletDiscountErr?.message);
    }
  }

  // 7. Totals, Deferral & Capping
  const isAlreadyPaid = PAID_PAYMENT_STATUSES.has(String(paymentStatus || '').trim().toUpperCase());
  const isOnlineDiscountDeferred = Boolean(deferOnlineDiscount && walletDiscount > 0 && !isAlreadyPaid);

  discountAmount = isOnlineDiscountDeferred
    ? baseDiscountAmount
    : round2(Math.min(subtotal, Math.max(0, baseDiscountAmount + walletDiscount)));
  const finalTotal = round2(Math.max(0, subtotal + shippingCost - discountAmount));
  const payableOnlineAmount = isOnlineDiscountDeferred
    ? round2(Math.max(0, finalTotal - walletDiscount))
    : finalTotal;
  const ttlMinutes = Math.max(1, Number(onlineDiscountTtlMinutes) || 60);
  const onlineDiscountExpiresAtDate = isOnlineDiscountDeferred
    ? new Date(Date.now() + ttlMinutes * 60 * 1000)
    : null;

  const compositeReason = buildCompositeDiscountReason({
    coupon: appliedCoupon,
    promoLabel,
    promoDiscount,
    loyaltyTierTitle: loyaltyTierInfo?.nameAr || loyaltyTierInfo?.name,
    loyaltyDiscount,
    hasAutoDiscount: Boolean(autoDiscountVoucherId),
    walletDiscountPercent,
    walletDiscount,
    pointsUsed: 0,
    pointsApplied: 0,
    totalDiscount: round2(baseDiscountAmount + walletDiscount),
  });

  const orderMetadata = {
    originalSubtotal: subtotal,
    originalTotal: round2(Math.max(0, subtotal + shippingCost - baseDiscountAmount)),
  };
  if (freeShippingAdjustment) {
    orderMetadata.freeShipping = freeShippingAdjustment;
  }
  if (loyaltyDiscount > 0 || loyaltyTierInfo) {
    orderMetadata.loyalty = {
      tierName: loyaltyTierInfo?.name || loyaltyTierInfo?.nameAr || null,
      tierNameAr: loyaltyTierInfo?.nameAr || null,
      discountPercent: Number(loyaltyRewards?.discountPercent || 0),
      discountAmount: loyaltyDiscount,
      freeShipping: Boolean(loyaltyRewards?.freeShipping),
    };
  }
  if (walletDiscount > 0) {
    const walletReason = `خصم الدفع الإلكتروني${walletDiscountPercent ? ` (${walletDiscountPercent}%)` : ''}`;
    orderMetadata.walletDiscount = {
      percent: walletDiscountPercent,
      discountAmount: walletDiscount,
      status: isOnlineDiscountDeferred ? 'PENDING' : 'CONFIRMED',
      appliedToTotal: !isOnlineDiscountDeferred,
      payableOnlineAmount,
      reason: walletReason,
      expiresAt: onlineDiscountExpiresAtDate ? onlineDiscountExpiresAtDate.toISOString() : null,
      confirmedAt: isOnlineDiscountDeferred ? null : new Date().toISOString(),
      cancelledAt: null,
      cancelReason: null,
    };
  }
  if (autoDiscountVoucherId) {
    orderMetadata.autoDiscount = {
      usedVoucherId: autoDiscountVoucherId,
      discountAmount: loyaltyDiscount,
      appliedAt: new Date().toISOString(),
    };
  }
  if (appliedCoupon) {
    orderMetadata.coupon = {
      code: appliedCoupon.code,
      name: appliedCoupon.name || null,
      type: appliedCoupon.type,
      value: appliedCoupon.value,
      discountAmount: couponDiscount,
    };
    orderMetadata.couponCode = appliedCoupon.code;
  }
  if (promoDiscount > 0) {
    orderMetadata.storePromotion = {
      discount: promoDiscount,
      label: promoLabel,
    };
  }

  let resolvedDiscountStatus = null;
  let resolvedDiscountSource = null;
  let resolvedApproval = {
    needsDiscountApproval: false,
    discountApprovalStatus: null,
    discountApprovalReason: null,
  };

  if (discountAmount > 0 || isOnlineDiscountDeferred) {
    orderMetadata.discountReason = compositeReason;
    resolvedDiscountSource = discountAmount > 0 ? resolveDiscountSource({ appliedAdminDiscount }) : DISCOUNT_SOURCE.SYSTEM;
    orderMetadata.discountSource = resolvedDiscountSource;
    resolvedDiscountStatus = isOnlineDiscountDeferred ? 'PENDING' : 'CONFIRMED';
    orderMetadata.discountStatus = resolvedDiscountStatus;

    if (discountAmount > 0) {
      resolvedApproval = resolveDiscountApproval({
        discountAmount,
        requireDiscountApproval,
        discountSource: resolvedDiscountSource,
        paymentStatus,
      });
      if (resolvedApproval.needsDiscountApproval) {
        orderMetadata.needsDiscountApproval = true;
        orderMetadata.discountApprovalStatus = resolvedApproval.discountApprovalStatus;
        orderMetadata.discountApprovalRequestedAt = new Date().toISOString();
        if (resolvedApproval.discountApprovalReason) {
          orderMetadata.discountApprovalReason = resolvedApproval.discountApprovalReason;
        }
      } else if (resolvedApproval.discountApprovalStatus) {
        orderMetadata.needsDiscountApproval = false;
        orderMetadata.discountApprovalStatus = resolvedApproval.discountApprovalStatus;
        if (resolvedApproval.discountApprovalReason) {
          orderMetadata.discountApprovalReason = resolvedApproval.discountApprovalReason;
        }
      }
    }
  }

  const dbDiscountFields = {
    discountReason: orderMetadata.discountReason || null,
    discountStatus: resolvedDiscountStatus,
    discountSource: resolvedDiscountSource,
    discountApprovalStatus: resolvedApproval.discountApprovalStatus || null,
    needsDiscountApproval: Boolean(resolvedApproval.needsDiscountApproval),
    onlineDiscountAmount: walletDiscount > 0 ? walletDiscount : null,
    onlineDiscountExpiresAt: onlineDiscountExpiresAtDate,
  };

  return {
    subtotal,
    shipping: shippingCost,
    shippingCost,
    originalShippingCost,
    freeShippingAdjustment,

    couponDiscount,
    appliedCoupon,
    couponFreeShipping,

    storePromotionDiscount: promoDiscount,
    offersDiscount: promoDiscount,
    promoDiscount,
    promoLabel,
    offersLabel: promoLabel,

    loyaltyDiscount,
    loyaltyTierInfo,
    loyaltyRewards,
    autoDiscountVoucherId,

    electronicDiscount: walletDiscount,
    electronicDiscountPercent: walletDiscountPercent,
    walletDiscount,
    walletDiscountPercent,
    isOnlineDiscountDeferred,
    payableOnlineAmount,
    onlineDiscountExpiresAt: onlineDiscountExpiresAtDate ? onlineDiscountExpiresAtDate.toISOString() : null,
    baseDiscountAmount,

    discountAmount,
    totalDiscount: discountAmount,
    finalTotal,
    total: finalTotal,

    reasons: compositeReason,
    discountReason: compositeReason,
    discountStatus: resolvedDiscountStatus,
    discountSource: resolvedDiscountSource,
    dbDiscountFields,
    breakdown: {
      coupon: couponDiscount,
      storePromotion: promoDiscount,
      loyalty: loyaltyDiscount,
      electronic: walletDiscount,
    },
    orderMetadata,
  };
}

/**
 * Normalizes discount summary for order serialization (API/UI) so a discount
 * is never shown without a clear source and lifecycle status.
 */
function resolveDiscountDisplaySummary(order, rawMetadata) {
  const meta = safeParseJson(rawMetadata ?? order?.metadata, {});
  const appliedDiscount = Number(order?.discount ?? order?.discountAmount ?? 0);
  const walletMeta = meta?.walletDiscount && typeof meta.walletDiscount === 'object' ? meta.walletDiscount : null;
  const pendingAmount = Number(order?.onlineDiscountAmount ?? walletMeta?.discountAmount ?? 0);
  const status =
    order?.discountStatus ||
    meta?.discountStatus ||
    walletMeta?.status ||
    (order?.discountApprovalStatus === 'REJECTED' || meta?.discountApprovalStatus === 'REJECTED'
      ? 'CANCELLED'
      : appliedDiscount > 0
      ? 'CONFIRMED'
      : null);

  const reason =
    order?.discountReason ||
    resolveDiscountReason(order, meta) ||
    (pendingAmount > 0 ? walletMeta?.reason || 'خصم الدفع الإلكتروني' : null) ||
    (status === 'CANCELLED' ? 'بدون خصم' : null);

  return {
    appliedDiscount,
    pendingOnlineDiscount: status === 'PENDING' ? pendingAmount : 0,
    onlineDiscountAmount: pendingAmount,
    onlineDiscountPercent: Number(walletMeta?.percent || 0),
    payableOnlineAmount: walletMeta?.payableOnlineAmount != null ? Number(walletMeta.payableOnlineAmount) : null,
    onlineDiscountExpiresAt: order?.onlineDiscountExpiresAt || walletMeta?.expiresAt || null,
    discountStatus: status,
    discountReason: reason,
    discountSource: order?.discountSource || meta?.discountSource || null,
    discountApprovalStatus: order?.discountApprovalStatus || meta?.discountApprovalStatus || null,
    needsDiscountApproval: Boolean(order?.needsDiscountApproval ?? meta?.needsDiscountApproval),
  };
}

module.exports = {
  resolveDiscountReason,
  buildCompositeDiscountReason,
  safeParseJson,
  resolveCheckoutPricing,
  resolveDiscountDisplaySummary,
  DISCOUNT_SOURCE,
  DISCOUNT_APPROVAL_STATUS,
  PAID_PAYMENT_STATUSES,
  resolveDiscountSource,
  resolveDiscountApproval,
};
