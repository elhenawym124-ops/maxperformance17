const { getSharedPrismaClient } = require('../sharedDatabase');
const { extractAttributionFromCheckoutData } = require('../../utils/orderAttribution');
const axios = require('axios');

const activeIncompleteCartConversions = new Set();
let isAutoConvertRunning = false;
const AUTO_CONVERT_INACTIVITY_GRACE_MS = 30 * 60 * 1000;

/**
 * التحقق من صحة رقم هاتف العميل ومنع الأرقام الوهمية أو المتسلسلة
 */
function isValidCustomerPhone(phone) {
  if (!phone) return false;
  const digits = String(phone)
    .replace(/[\u0660-\u0669]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/\D/g, '');

  if (digits.length < 10 || digits.length > 15) return false;
  // منع الأرقام المكررة مثل 01000000000 أو 1111111111
  if (/^(\d)\1{7,}$/.test(digits) || /^01\d(\d)\1{7,}$/.test(digits)) return false;
  // منع الأرقام المتسلسلة الوهمية مثل 01234567890 أو 1234567890
  const tail = digits.slice(-10);
  if (tail === '0123456789' || tail === '1234567890' || tail === '9876543210' || tail === '0987654321') {
    return false;
  }
  return true;
}

/**
 * ⚡ تحويل سلة متروكة واحدة إلى طلب رسمي بحالة PENDING داخل جدول الطلبات الرئيسي
 */
async function convertSingleIncompleteCart({
  companyId,
  cartId,
  user = null,
  forceConvert = false,
  cart = null,
  overrideBody = {},
  channel = 'admin-convert'
}) {
  const conversionKey = `${companyId}:${cartId}`;
  if (activeIncompleteCartConversions.has(conversionKey)) {
    return {
      success: false,
      code: 'CONVERSION_IN_PROGRESS',
      message: 'جاري تحويل هذا الطلب بالفعل، يرجى الانتظار...'
    };
  }
  activeIncompleteCartConversions.add(conversionKey);
  const prisma = getSharedPrismaClient();

  try {

    // 🛡️ فحص عدم تكرار التحويل (Idempotency)
    const alreadyConverted = await prisma.cartConversionLog.findFirst({
      where: { companyId, cartId }
    });
    if (alreadyConverted) {
      return {
        success: false,
        code: 'CART_ALREADY_CONVERTED',
        message: 'تم تحويل هذه السلة إلى طلب بالفعل مسبقاً',
        orderNumber: alreadyConverted.orderNumber,
        orderId: alreadyConverted.orderId
      };
    }

    if (!cart) {
      cart = await prisma.guestCart.findFirst({
        where: { companyId, cartId }
      });
    }

    if (!cart) {
      return {
        success: false,
        code: 'CART_NOT_FOUND',
        message: 'السلة غير موجودة'
      };
    }

    let checkoutData = {};
    try {
      checkoutData = cart.checkoutData
        ? (typeof cart.checkoutData === 'string' ? JSON.parse(cart.checkoutData) : cart.checkoutData)
        : {};
    } catch (e) {
      checkoutData = {};
    }

    let items = [];
    try {
      items = cart.items
        ? (typeof cart.items === 'string' ? JSON.parse(cart.items) : cart.items)
        : [];
    } catch (e) {
      items = [];
    }

    // بيانات العميل: تعديلات الموظف (overrideBody) تسبق بيانات الشيك آوت المحفوظة
    // نعتمد وجود المفتاح نفسه (مش truthy فقط) حتى يقدر الموظف يمسح ملاحظة أو يعدلها لقيمة فاضية.
    const pickOverride = (key, fallback) => {
      if (!overrideBody || !Object.prototype.hasOwnProperty.call(overrideBody, key)) return fallback;
      const value = overrideBody[key];
      return value === undefined || value === null ? fallback : value;
    };
    const guestName = pickOverride('customerName', checkoutData.guestName || checkoutData.fullName || checkoutData.customerName || checkoutData.name || 'عميل');
    const guestPhone = pickOverride('customerPhone', checkoutData.guestPhone || checkoutData.customerPhone || checkoutData.phoneNumber || checkoutData.mobileNumber || checkoutData.phone || checkoutData.mobile || '');
    const guestEmail = pickOverride('customerEmail', checkoutData.guestEmail || checkoutData.customerEmail || checkoutData.emailAddress || checkoutData.email || '');
    const governorate = pickOverride('governorate', checkoutData.governorate || checkoutData.city || checkoutData.gov || '');
    const address = pickOverride('address', checkoutData.address || checkoutData.street || checkoutData.addressLine1 || '');
    const notes = pickOverride('notes', checkoutData.notes || '');
    const rawOverrideShippingCost = pickOverride('shippingCost', undefined);
    const shippingCostOverride = rawOverrideShippingCost !== undefined
      && rawOverrideShippingCost !== ''
      && Number.isFinite(Number(rawOverrideShippingCost))
      && Number(rawOverrideShippingCost) >= 0
      ? Number(rawOverrideShippingCost)
      : undefined;

    if (!guestPhone || (!forceConvert && !isValidCustomerPhone(guestPhone))) {
      return {
        success: false,
        code: 'MISSING_PHONE',
        message: 'رقم الهاتف مطلوب أو غير صالح لتحويل الطلب'
      };
    }

    // 🛡️ فحص ما إذا كان العميل لديه طلب مسجل بالفعل خلال آخر 48 ساعة لمنع تكرار الأوردرات والشحنات
    if (!forceConvert && guestPhone) {
      const cleanPhone = String(guestPhone)
        .replace(/[\u0660-\u0669]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
        .replace(/\D/g, '')
        .slice(-10);

      if (cleanPhone && cleanPhone.length >= 8) {
        const since48h = new Date(Date.now() - 48 * 60 * 60 * 1000);
        const existingOrder = await prisma.order.findFirst({
          where: {
            companyId,
            customerPhone: { contains: cleanPhone },
            createdAt: { gte: since48h },
            status: { notIn: ['CANCELLED', 'RETURNED', 'REFUNDED', 'TRASH', 'LOST'] }
          },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            total: true,
            createdAt: true,
            customerName: true
          },
          orderBy: { createdAt: 'desc' }
        });

        if (existingOrder) {
          return {
            success: false,
            code: 'EXISTING_CUSTOMER_ORDER',
            message: `تنبيه: هذا العميل لديه طلب مسجل بالفعل برقم (${existingOrder.orderNumber}) بحالة [${existingOrder.status}] بتاريخ ${new Date(existingOrder.createdAt).toLocaleDateString('ar-EG')}. هل تريد المتابعة وإنشاء طلب مكرر؟`,
            existingOrder: {
              id: existingOrder.id,
              orderNumber: existingOrder.orderNumber,
              status: existingOrder.status,
              total: existingOrder.total,
              createdAt: existingOrder.createdAt
            }
          };
        }
      }
    }

    const total = typeof cart.total === 'string' ? parseFloat(cart.total) || 0 : Number(cart.total || 0);
    const cartAttribution = extractAttributionFromCheckoutData(checkoutData);

    const couponCode = overrideBody?.couponCode || checkoutData.couponCode || checkoutData.coupon?.code || cart.couponCode || undefined;
    const discountAmount = overrideBody?.discountAmount !== undefined
      ? Number(overrideBody.discountAmount)
      : (checkoutData.discountAmount !== undefined
        ? Number(checkoutData.discountAmount)
        : (cart.discountAmount !== undefined ? Number(cart.discountAmount) : undefined));
    const appliedDiscount = overrideBody?.appliedDiscount || checkoutData.appliedDiscount || undefined;
    const bundleItems = overrideBody?.bundleItems || checkoutData.bundleItems || cart.bundleItems || undefined;

    const resolvedItems = (Array.isArray(overrideBody?.items) && overrideBody.items.length > 0)
      ? overrideBody.items
      : items;

    // Abandoned-cart conversion creates an unpaid order without a live Kashier session;
    // never treat it as an online-discounted card order.
    const rawMethod = String(checkoutData.paymentMethod || 'cod').toLowerCase();
    const safeConvertedMethod = (rawMethod === 'card' || rawMethod === 'credit_card' || rawMethod === 'wallet')
      ? 'cod'
      : rawMethod;
    const orderPayload = {
      guestName,
      guestPhone,
      guestEmail,
      paymentMethod: safeConvertedMethod,
      notes,
      shippingAddress: {
        governorate,
        city: pickOverride('city', checkoutData.city || governorate),
        street: address,
        address,
        addressLine1: address,
      },
      ...(resolvedItems && resolvedItems.length > 0 ? { items: resolvedItems } : {}),
      ...(shippingCostOverride !== undefined ? { shippingCost: shippingCostOverride } : {}),
      ...(couponCode ? { couponCode } : {}),
      ...(discountAmount !== undefined && !isNaN(discountAmount) ? { discountAmount } : {}),
      ...(appliedDiscount ? { appliedDiscount } : {}),
      ...(bundleItems ? { bundleItems } : {}),
      ...(cartAttribution ? { attribution: cartAttribution } : {}),
      _skipPixel: true,
    };

    const internalPort = process.env.PORT || 3007;

    // توقيع توكن قصير العمر لطلب التحويل الداخلي حتى يعرف public/orders إنه تحويل موظف
    // (يتيح اعتماد تعديلات الخصم/الشحن بدون اعتماد خصم إضافي وبدون قيود مخزون المتجر).
    let adminConvertAuthorization = null;
    try {
      const jwt = require('jsonwebtoken');
      const { getJwtSecret } = require('../../utils/jwtSecret');
      const actorId = user?.id || user?.userId || 'system-admin-convert';
      const token = jwt.sign(
        {
          userId: actorId,
          id: actorId,
          role: 'ADMIN',
          companyId,
          purpose: 'incomplete-cart-convert',
        },
        process.env.JWT_SECRET || getJwtSecret(),
        { expiresIn: '2m' },
      );
      adminConvertAuthorization = `Bearer ${token}`;
    } catch (_tokenError) {
      adminConvertAuthorization = null;
    }

    const createResponse = await axios.post(`http://127.0.0.1:${internalPort}/api/v1/public/orders?companyId=${encodeURIComponent(companyId)}`, orderPayload, {
      headers: {
        'Content-Type': 'application/json',
        'x-cart-id': cartId,
        'x-admin-convert': 'true',
        ...(adminConvertAuthorization ? { Authorization: adminConvertAuthorization } : {}),
      },
      timeout: 30000,
    });

    const result = createResponse.data;

    if (result?.success && result?.data) {
      let conversionLogError = null;
      try {
        const employee = user || {};
        await prisma.cartConversionLog.create({
          data: {
            cartId,
            orderId: result.data?.id || null,
            orderNumber: result.data?.orderNumber || null,
            employeeId: employee.id || null,
            employeeName: employee.name || employee.username || employee.email || (channel === 'auto-convert' ? 'التحويل التلقائي للنظام' : null),
            companyId,
            cartValue: total,
            governorate: governorate || null,
            channel: channel || 'admin-convert',
          },
        });
      } catch (logError) {
        console.warn('⚠️ [INCOMPLETE-CONVERT] Conversion log failed, retrying once:', logError.message);
        try {
          const employee = user || {};
          await prisma.cartConversionLog.create({
            data: {
              cartId,
              orderId: result.data?.id || null,
              orderNumber: result.data?.orderNumber || null,
              employeeId: employee.id || null,
              employeeName: employee.name || employee.username || employee.email || (channel === 'auto-convert' ? 'التحويل التلقائي للنظام' : null),
              companyId,
              cartValue: total,
              governorate: governorate || null,
              channel: channel || 'admin-convert',
            },
          });
        } catch (logRetryError) {
          console.error('❌ [INCOMPLETE-CONVERT] Conversion log failed completely:', logRetryError.message);
          conversionLogError = logRetryError.message;
        }
      }

      return {
        success: true,
        orderId: result.data?.id,
        orderNumber: result.data?.orderNumber,
        total: result.data?.total ?? total,
        customerName: guestName,
        customerPhone: guestPhone,
        data: result.data,
        conversionLogFailed: Boolean(conversionLogError),
        conversionLogError
      };
    } else {
      return {
        success: false,
        code: 'ORDER_CREATION_FAILED',
        message: result?.message || 'فشل إنشاء الطلب من بيانات السلة'
      };
    }
  } catch (err) {
    const responseData = err.response?.data;
    const httpStatus = err.response?.status;
    const rawErrorText = String(responseData?.error || responseData?.message || err.message || '');
    const isPermanentCatalogError =
      (httpStatus === 400 || httpStatus === 404) &&
      /(الاختيار غير موجود|المنتج غير موجود|VARIANT_NOT_FOUND|PRODUCT_NOT_FOUND|غير متوفر حالياً|نفذت الكمية|يرجى اختيار المقاس أو اللون|يجب اختيار المقاس)/i.test(rawErrorText);

    if (isPermanentCatalogError) {
      console.warn(`⚠️ [INCOMPLETE-CONVERT] Permanent catalog error for cart ${cartId}:`, rawErrorText);
      if (channel === 'auto-convert') {
        try {
          await prisma.cartContactLog.create({
            data: {
              cartId,
              companyId,
              method: 'dismissed',
              result: 'auto_convert_permanent_error',
              note: rawErrorText.slice(0, 250),
            },
          });
        } catch (dismissErr) {
          console.warn(`⚠️ [INCOMPLETE-CONVERT] Failed to mark unrecoverable cart ${cartId} dismissed:`, dismissErr.message);
        }
      }
      return {
        success: false,
        code: 'PERMANENT_CATALOG_ERROR',
        message: rawErrorText || 'المنتج أو الاختيار في السلة غير متاح حالياً'
      };
    }

    console.error(`❌ [INCOMPLETE-CONVERT] Error converting cart ${cartId}:`, responseData || err.message);
    return {
      success: false,
      code: 'INTERNAL_ERROR',
      message: responseData?.message || responseData?.error || err.message || 'حدث خطأ أثناء تحويل الطلب'
    };
  } finally {
    activeIncompleteCartConversions.delete(conversionKey);
  }
}

/**
 * ⚡ تنفيذ التحويل التلقائي لشركة محددة
 */
async function autoConvertCompanyIncompleteCarts(companyId, { limit = 50, user = null, force = false, forceConvert = false } = {}) {
  const prisma = getSharedPrismaClient();

  if (!force) {
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true }
    });
    const companySettings = typeof company?.settings === 'string'
      ? JSON.parse(company.settings || '{}')
      : (company?.settings || {});

    if (!companySettings.autoConvertIncompleteToPending) {
      return {
        enabled: false,
        message: 'Auto-convert is disabled for this company',
        convertedCount: 0
      };
    }
  }

  // جلب السلال المستبعدة (التي تم تجاهلها أو تم تحويلها مسبقاً)
  let excludedCartIds = [];
  try {
    const [dismissLogs, convertedLogs] = await Promise.all([
      prisma.cartContactLog.findMany({
        where: { companyId, method: 'dismissed' },
        select: { cartId: true },
        distinct: ['cartId']
      }),
      prisma.cartConversionLog.findMany({
        where: { companyId },
        select: { cartId: true },
        distinct: ['cartId']
      })
    ]);
    const dismissedIds = dismissLogs.map(l => l.cartId).filter(Boolean);
    const convertedIds = convertedLogs.map(l => l.cartId).filter(Boolean);
    excludedCartIds = [...new Set([...dismissedIds, ...convertedIds])];
  } catch (e) {
    console.warn('⚠️ [INCOMPLETE-AUTO-CONVERT] Error fetching excluded cart logs:', e.message);
  }

  const graceThreshold = new Date(Date.now() - AUTO_CONVERT_INACTIVITY_GRACE_MS);

  const whereConditions = [
    { companyId },
    ...(excludedCartIds.length > 0 ? [{ cartId: { notIn: excludedCartIds } }] : []),
    ...(!forceConvert ? [{
      OR: [
        { checkoutUpdatedAt: { lte: graceThreshold } },
        { AND: [{ checkoutUpdatedAt: null }, { updatedAt: { lte: graceThreshold } }] }
      ]
    }] : []),
    {
      OR: [
        { checkoutData: { contains: '"guestPhone"' } },
        { checkoutData: { contains: '"customerPhone"' } },
        { checkoutData: { contains: '"phoneNumber"' } },
        { checkoutData: { contains: '"mobileNumber"' } },
        { checkoutData: { contains: '"phone"' } },
        { checkoutData: { contains: '"mobile"' } },
      ]
    }
  ];

  const eligibleCarts = await prisma.guestCart.findMany({
    where: { AND: whereConditions },
    orderBy: [{ total: 'desc' }, { checkoutUpdatedAt: 'desc' }, { createdAt: 'desc' }],
    take: limit
  });

  if (eligibleCarts.length === 0) {
    return {
      success: true,
      totalEligible: 0,
      convertedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      convertedOrders: []
    };
  }

  let convertedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const convertedOrders = [];

  for (const cart of eligibleCarts) {
    try {
      const res = await convertSingleIncompleteCart({
        companyId,
        cartId: cart.cartId,
        user,
        forceConvert,
        cart,
        channel: 'auto-convert'
      });

      if (res.success) {
        convertedCount++;
        convertedOrders.push({
          cartId: cart.cartId,
          orderId: res.orderId,
          orderNumber: res.orderNumber,
          customerPhone: res.customerPhone
        });
      } else if (res.code === 'EXISTING_CUSTOMER_ORDER') {
        skippedCount++;
      } else if (res.code !== 'CART_ALREADY_CONVERTED') {
        failedCount++;
      }
    } catch (e) {
      failedCount++;
      console.warn(`[INCOMPLETE-AUTO-CONVERT] Error converting cart ${cart.cartId}:`, e.message);
    }
  }

  console.log(`⚡ [INCOMPLETE-AUTO-CONVERT] Company ${companyId}: ${convertedCount} converted to PENDING, ${skippedCount} skipped duplicates, ${failedCount} errors`);

  return {
    success: true,
    totalEligible: eligibleCarts.length,
    convertedCount,
    skippedCount,
    failedCount,
    convertedOrders
  };
}

/**
 * ⚡ مهمة التحويل التلقائي الدورية لجميع الشركات التي فعلت الميزة
 */
async function runAutoConvertIncompleteCartsJob() {
  if (isAutoConvertRunning) {
    return;
  }
  isAutoConvertRunning = true;

  try {
    const prisma = getSharedPrismaClient();

    const companies = await prisma.company.findMany({
      select: { id: true, name: true, settings: true }
    });

    for (const comp of companies) {
      try {
        const settings = typeof comp.settings === 'string'
          ? JSON.parse(comp.settings || '{}')
          : (comp.settings || {});

        if (settings.autoConvertIncompleteToPending === true) {
          await autoConvertCompanyIncompleteCarts(comp.id, { limit: 50, force: true });
        }
      } catch (compErr) {
        console.warn(`[INCOMPLETE-AUTO-CONVERT] Company ${comp.id} job error:`, compErr.message);
      }
    }
  } catch (error) {
    console.error('❌ [INCOMPLETE-AUTO-CONVERT] Job failed:', error.message);
  } finally {
    isAutoConvertRunning = false;
  }
}

module.exports = {
  isValidCustomerPhone,
  convertSingleIncompleteCart,
  autoConvertCompanyIncompleteCarts,
  runAutoConvertIncompleteCartsJob,
  activeIncompleteCartConversions
};
