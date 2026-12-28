const KashierService = require('./kashierService');
const { getSharedPrismaClient } = require('./sharedDatabase');

const TERMINAL_UNPAYABLE_STATUSES = new Set(['CANCELLED', 'REFUNDED', 'RETURNED']);
const ALREADY_PAID_STATUSES = new Set(['COMPLETED', 'PAID', 'REFUNDED']);

const FAWRY_UNAVAILABLE_NOTE =
  'بوابة Fawry لإصدار أكواد الدفع الفوري غير مفعّلة حالياً على المنصة (كما لا تتيح Meta API إصدار أكواد فوري لشحن الحساب الإعلاني)؛ يمكنك تحصيل قيمة الطلب عبر رابط الدفع الإلكتروني Kashier (بطاقات/محافظ) أو التحويل على المحفظة/InstaPay.';

const parseJsonObject = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...raw };
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const parseMethods = (raw) => {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
};

const resolveStoreOrigin = (company, baseDomain) => {
  if (company?.customDomain) {
    return `https://${String(company.customDomain).trim()}`;
  }
  if (company?.slug) {
    return `https://${String(company.slug).trim()}.${baseDomain}`;
  }
  return `https://${baseDomain}`;
};

const extractWalletTransferInfo = (storefrontSettings) => {
  const wallet = parseJsonObject(storefrontSettings?.walletPaymentSettings);
  const methods = parseMethods(storefrontSettings?.enabledPaymentMethods);
  const walletNumber = String(wallet.walletNumber || '').trim();
  const isEnabled = wallet.enabled !== false && (wallet.enabled === true || methods.includes('wallet') || Boolean(walletNumber));

  if (!walletNumber || !isEnabled) {
    return { available: false };
  }

  return {
    available: true,
    walletNumber,
    recipientName: String(wallet.recipientName || '').trim() || null,
    instructions: String(wallet.instructions || '').trim() || null,
  };
};

const computePayableAmount = (order, meta, isGuest) => {
  const onlinePayable = Number(meta?.walletDiscount?.payableOnlineAmount);
  if (Number.isFinite(onlinePayable) && onlinePayable > 0) {
    return Math.round(onlinePayable * 100) / 100;
  }

  const baseTotal = isGuest
    ? (Number(order.finalTotal || 0) || (Number(order.total || 0) + Number(order.shippingCost || 0)))
    : Number(order.total || 0);
  const paidDeposit = order.codDepositPaid ? Math.max(0, Number(order.codDepositAmount || 0)) : 0;
  return Math.round(Math.max(0, baseTotal - paidDeposit) * 100) / 100;
};

const hasReusableKashierSession = (order, meta, forceRefresh) => {
  if (forceRefresh || !meta.kashierSessionUrl || !meta.kashierSessionId || meta.kashierSessionExpired) {
    return false;
  }
  const expiresRaw = order.onlineDiscountExpiresAt || meta.kashierLinkExpiresAt || meta.walletDiscount?.expiresAt || null;
  if (!expiresRaw) return true;
  const expiresMs = new Date(expiresRaw).getTime();
  return Number.isNaN(expiresMs) || expiresMs > Date.now();
};

async function generateOrderPaymentLink({
  prisma = getSharedPrismaClient(),
  kashierService = KashierService,
  companyId,
  orderIdentifier,
  forceRefresh = false,
  baseDomain = process.env.MAIN_DOMAIN || 'maxp.online',
}) {
  const cleanCompanyId = String(companyId || '').trim();
  const cleanOrderId = String(orderIdentifier || '').trim();
  if (!cleanCompanyId || !cleanOrderId) {
    return { ok: false, statusCode: 400, code: 'MISSING_PARAMS', error: 'معرف الشركة ورقم الطلب مطلوبان' };
  }

  let isGuest = false;
  let order = await prisma.order.findFirst({
    where: {
      companyId: cleanCompanyId,
      OR: [{ id: cleanOrderId }, { orderNumber: cleanOrderId }],
    },
    include: {
      company: { select: { id: true, slug: true, customDomain: true, name: true } },
    },
  });

  if (!order) {
    order = await prisma.guestOrder.findFirst({
      where: {
        companyId: cleanCompanyId,
        OR: [{ id: cleanOrderId }, { orderNumber: cleanOrderId }],
      },
    });
    if (order) isGuest = true;
  }

  if (!order) {
    return { ok: false, statusCode: 404, code: 'ORDER_NOT_FOUND', error: 'الطلب غير موجود في هذا المتجر' };
  }

  const orderStatus = String(order.status || '').toUpperCase();
  if (TERMINAL_UNPAYABLE_STATUSES.has(orderStatus)) {
    return { ok: false, statusCode: 409, code: 'ORDER_NOT_PAYABLE', error: 'لا يمكن إنشاء رابط دفع لطلب ملغي أو مسترجع' };
  }

  const paymentStatus = String(order.paymentStatus || '').toUpperCase();
  if (ALREADY_PAID_STATUSES.has(paymentStatus)) {
    return { ok: false, statusCode: 409, code: 'ORDER_ALREADY_PAID', error: 'هذا الطلب مدفوع بالفعل' };
  }

  const meta = parseJsonObject(order.metadata);
  const payableAmount = computePayableAmount(order, meta, isGuest);
  if (!(payableAmount > 0)) {
    return { ok: false, statusCode: 409, code: 'ZERO_PAYABLE_AMOUNT', error: 'المبلغ المستحق للتحصيل يساوي صفر' };
  }

  const storefrontSettings = await prisma.storefrontSettings.findUnique({
    where: { companyId: cleanCompanyId },
    select: { enabledPaymentMethods: true, walletPaymentSettings: true },
  });
  const walletTransfer = extractWalletTransferInfo(storefrontSettings);
  const currency = order.currency || 'EGP';

  if (hasReusableKashierSession(order, meta, forceRefresh)) {
    return {
      ok: true,
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        amount: payableAmount,
        currency,
        paymentStatus: order.paymentStatus || 'PENDING',
        paymentUrl: meta.kashierSessionUrl,
        sessionId: meta.kashierSessionId,
        expiresAt: order.onlineDiscountExpiresAt || meta.kashierLinkExpiresAt || null,
        reused: true,
        kashierAvailable: true,
        kashierReason: null,
        walletTransfer,
        fawrySupported: false,
        fawryNote: FAWRY_UNAVAILABLE_NOTE,
      },
    };
  }

  const gateway = await kashierService.resolveCompanyGateway(cleanCompanyId);
  if (!gateway || gateway.mode === 'none') {
    return {
      ok: true,
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        amount: payableAmount,
        currency,
        paymentStatus: order.paymentStatus || 'PENDING',
        paymentUrl: null,
        sessionId: null,
        expiresAt: null,
        reused: false,
        kashierAvailable: false,
        kashierReason: gateway?.reason || 'no_credentials',
        walletTransfer,
        fawrySupported: false,
        fawryNote: FAWRY_UNAVAILABLE_NOTE,
      },
    };
  }

  let company = order.company || null;
  if (!company) {
    company = await prisma.company.findUnique({
      where: { id: cleanCompanyId },
      select: { id: true, slug: true, customDomain: true, name: true },
    });
  }

  const storeOrigin = resolveStoreOrigin(company, baseDomain);
  const redirectUrl = `${storeOrigin}/thank-you?orderId=${encodeURIComponent(order.orderNumber)}&orderNumber=${encodeURIComponent(order.orderNumber)}`;
  const webhookUrl = `https://${baseDomain}/api/v1/payment/kashier/webhook`;
  const customerEmail = isGuest ? (order.guestEmail || '') : (order.customerEmail || '');
  const customerPhone = isGuest ? (order.guestPhone || '') : (order.customerPhone || '');

  const session = await kashierService.createPaymentSession(
    {
      amount: payableAmount,
      currency,
      orderId: order.orderNumber,
      customer: { email: customerEmail, reference: customerPhone || order.id },
      redirectUrl,
      webhookUrl,
      description: `Payment for order ${order.orderNumber}`,
    },
    cleanCompanyId,
    null,
    { strictGateway: true },
  );

  if (!session?.success || !session.sessionUrl) {
    return {
      ok: false,
      statusCode: 502,
      code: 'KASHIER_SESSION_FAILED',
      error: session?.error || 'تعذر إنشاء رابط الدفع عبر Kashier',
    };
  }

  const nextMeta = JSON.stringify({
    ...meta,
    kashierSessionId: session.sessionId,
    kashierSessionUrl: session.sessionUrl,
    kashierMode: session.mode || 'live',
    kashierLinkExpiresAt: session.expiresAt || null,
    kashierSessionExpired: false,
  });

  if (isGuest) {
    await prisma.guestOrder.update({ where: { id: order.id }, data: { metadata: nextMeta } });
  } else {
    await prisma.order.update({ where: { id: order.id }, data: { metadata: nextMeta } });
  }

  return {
    ok: true,
    data: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: payableAmount,
      currency,
      paymentStatus: order.paymentStatus || 'PENDING',
      paymentUrl: session.sessionUrl,
      sessionId: session.sessionId,
      expiresAt: session.expiresAt || null,
      reused: false,
      kashierAvailable: true,
      gatewayMode: gateway.mode,
      kashierReason: null,
      walletTransfer,
      fawrySupported: false,
      fawryNote: FAWRY_UNAVAILABLE_NOTE,
    },
  };
}

module.exports = {
  generateOrderPaymentLink,
  extractWalletTransferInfo,
  computePayableAmount,
  FAWRY_UNAVAILABLE_NOTE,
};
