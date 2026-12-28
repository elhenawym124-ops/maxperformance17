const crypto = require('crypto');
const { getSharedPrismaClient } = require('../sharedDatabase');
const { toCents, fromCents, PosError, computeTotals } = require('./posMoney');
const { resolveLines, toOrderItem, resolvePayments, orderPaymentMethod } = require('./posCart');
const { takeStock } = require('./posStockService');
const { getSettings, getRegister, LEGACY_TAX_RATE } = require('./posSettingsService');
const { offlineActor } = require('./posAccess');
const { linesToPay, settleTab, nextOrderNo, buildTicket, ticketLine, SERVICE_TYPES } = require('./posTabService');
const { settleOffline } = require('./posTabSync');

const CLIENT_ID = /^[\w-]{8,64}$/;
const RECEIPT = /^[A-Z0-9-]{3,40}$/;
const OFFLINE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;
const TX = { maxWait: 10000, timeout: 20000 };

const SALE_INCLUDE = { order: { include: { orderItems: true } }, payments: true };

const clientId = (value, name) => {
  const id = String(value || '');
  if (!CLIENT_ID.test(id)) throw new PosError(400, 'INVALID_ID', `${name} غير صحيح`);
  return id;
};

const findSale = (companyId, clientSaleId) =>
  getSharedPrismaClient().posSale.findUnique({
    where: { companyId_clientSaleId: { companyId, clientSaleId } }, include: SALE_INCLUDE,
  });

async function resolveCustomerId(prisma, companyId, customer) {
  const { findCustomerByPhone } = require('../../utils/customerIdentity');
  const { toCanonicalE164 } = require('../../utils/phoneNormalization');

  if (customer?.id && !['new', 'guest'].includes(customer.id)) {
    const known = await prisma.customer.findFirst({ where: { id: String(customer.id), companyId }, select: { id: true } });
    if (known) return known.id;
  }
  if (customer?.name && customer?.phone) {
    const existing = await findCustomerByPhone(prisma, customer.phone, companyId);
    if (existing) return existing.id;
    const [firstName, ...rest] = String(customer.name).trim().split(/\s+/);
    const created = await prisma.customer.create({
      data: {
        firstName: firstName || 'عميل',
        lastName: rest.join(' ') || 'كاشير',
        phone: customer.phone,
        phoneNormalized: toCanonicalE164(customer.phone),
        companyId,
        status: 'ACTIVE',
        metadata: JSON.stringify({ source: 'pos' }),
      },
    });
    return created.id;
  }
  const walkIn = await prisma.customer.findFirst({
    where: { companyId, metadata: { contains: 'isWalkIn', mode: 'insensitive' } }, select: { id: true },
  });
  if (walkIn) return walkIn.id;
  const created = await prisma.customer.create({
    data: {
      firstName: 'عميل', lastName: 'كاشير', companyId, status: 'ACTIVE',
      metadata: JSON.stringify({ isWalkIn: true, source: 'pos' }),
    },
  });
  return created.id;
}

/** The device's clock is trusted only for a sale made offline, and only within reason. */
function resolveSoldAt(value, offline, review) {
  const now = new Date();
  if (!offline) return now;
  const soldAt = new Date(value);
  const age = now - soldAt;
  if (Number.isNaN(age) || age > OFFLINE_MAX_AGE_MS || age < -CLOCK_TOLERANCE_MS) {
    review.add('CLOCK');
    return now;
  }
  return soldAt;
}

async function resolveShift(prisma, { companyId, register, clientShiftId, offline, review }) {
  if (!register) return null;
  const shift = await prisma.posShift.findFirst({
    where: clientShiftId
      ? { companyId, registerId: register.id, clientShiftId: String(clientShiftId) }
      : { companyId, registerId: register.id, status: 'OPEN' },
  });
  if (!shift && !offline) throw new PosError(409, 'SHIFT_REQUIRED', 'افتح الوردية الأول');
  if (!shift) review.add('NO_SHIFT');
  return shift;
}

/** The rates the receipt was printed with, when the sale happened offline. */
function resolveRates(body, settings, { legacy, offline, dineIn }) {
  const current = {
    taxRate: legacy ? LEGACY_TAX_RATE : Number(settings.taxRate),
    pricesIncludeTax: legacy ? false : settings.pricesIncludeTax,
    serviceChargeRate: dineIn ? Number(settings.serviceChargeRate) : 0,
  };
  if (!offline) return current;
  const rate = (value, fallback) =>
    (value != null && Number(value) >= 0 && Number(value) <= 100 ? Number(value) : fallback);
  return {
    taxRate: rate(body.taxRate, current.taxRate),
    pricesIncludeTax: typeof body.pricesIncludeTax === 'boolean' ? body.pricesIncludeTax : current.pricesIncludeTax,
    serviceChargeRate: dineIn ? rate(body.serviceChargeRate, current.serviceChargeRate) : 0,
  };
}

/**
 * Records one sale. A sale made offline already happened: the customer has the goods and
 * the receipt. It is always recorded, and anything odd about it goes into reviewReasons.
 */
async function createSale({ companyId, user: sender, canManage, body = {} }) {
  const prisma = getSharedPrismaClient();
  // Cashier pages opened before this version send no id, and show 14% on screen.
  const legacy = !body.clientSaleId;
  const clientSaleId = legacy ? crypto.randomUUID() : clientId(body.clientSaleId, 'رقم البيعة');
  if (!legacy) {
    const existing = await findSale(companyId, clientSaleId);
    if (existing) return { sale: existing, duplicate: true };
  }

  const offline = body.soldOffline === true;
  const user = await offlineActor(companyId, sender, body);
  const review = new Set();
  const settings = await getSettings(companyId);
  if (offline && !settings.allowOfflineSales) review.add('OFFLINE_NOT_ALLOWED');
  const register = body.registerId ? await getRegister(companyId, body.registerId, { any: offline }) : null;
  const shift = await resolveShift(prisma, {
    companyId, register, clientShiftId: body.clientShiftId, offline, review,
  });
  const mode = register?.mode || (body.serviceType || body.tableTabId ? 'CAFE' : 'RETAIL');
  const openOrder = body.tab && !offline ? await linesToPay(prisma, { companyId, request: body.tab }) : null;
  const asked = openOrder?.tab.serviceType || body.serviceType;
  const serviceType = mode === 'CAFE' && SERVICE_TYPES.includes(asked) ? asked : null;

  const lines = openOrder?.lines
    || await resolveLines(prisma, { companyId, cart: body.cart, offline, canManage, review });
  const rates = resolveRates(body, settings, { legacy, offline, dineIn: serviceType === 'DINE_IN' });
  const discountCents = toCents(body.discount);
  if (!Number.isFinite(discountCents) || discountCents < 0) throw new PosError(400, 'INVALID_DISCOUNT', 'الخصم غير صحيح');
  const totals = computeTotals({ lines, discountCents, ...rates });

  if (!canManage && totals.discount * 100 > totals.subtotal * Number(settings.maxCashierDiscountPercent)) {
    if (!offline) throw new PosError(403, 'DISCOUNT_LIMIT', 'الخصم أكبر من المسموح لك');
    review.add('DISCOUNT_LIMIT');
  }
  if (!legacy && body.total != null && toCents(body.total) !== totals.total) {
    if (!offline) {
      throw new PosError(409, 'TOTAL_CHANGED', 'إجمالي الفاتورة اتغير، راجعها قبل الدفع', { total: fromCents(totals.total) });
    }
    review.add('TOTAL_DIFFERS');
  }
  const payments = resolvePayments(body, totals.total, { offline, review });
  const soldAt = resolveSoldAt(body.soldAt, offline, review);
  const customerId = await resolveCustomerId(prisma, companyId, body.customer);

  const printed = String(body.receiptNumber || '').toUpperCase();
  const receiptNumber = register && RECEIPT.test(printed) && printed.startsWith(`${register.code}-`)
    ? printed
    : `POS-${soldAt.toISOString().slice(0, 10).replace(/-/g, '')}-${Date.now().toString().slice(-6)}${crypto.randomInt(100, 1000)}`;

  const save = (orderNumber) => prisma.$transaction(async (tx) => {
    if (shift) {
      // Takes the shift row, so a shift being closed either counts this sale or refuses it.
      const { count } = await tx.posShift.updateMany({
        where: { id: shift.id, status: 'OPEN' }, data: { updatedAt: new Date() },
      });
      if (!count) {
        if (!offline) throw new PosError(409, 'SHIFT_CLOSED', 'الوردية اتقفلت');
        review.add('SHIFT_CLOSED');
      }
    }
    let kitchenLines = lines.map((line) => ticketLine({ ...line, name: line.baseName, categoryId: line.product?.categoryId || null }, line.quantity));
    if (openOrder) kitchenLines = await settleTab(tx, { ...openOrder, settings });
    if (offline && body.tab && !await settleOffline(tx, { companyId, request: body.tab, settings })) review.add('ORDER_DIFFERS');
    const oversold = await takeStock(tx, {
      companyId,
      lines,
      warehouseId: register?.warehouseId,
      reference: orderNumber,
      userId: user.id,
      // An order being paid was already eaten: it is recorded, and a shortage goes to the manager.
      enforce: !offline && !openOrder && !settings.allowNegativeStock,
    });
    if (oversold && (offline || openOrder)) review.add('OVERSOLD');

    const kitchen = mode === 'CAFE' && register;
    const given = String(body.orderNo || '');
    const offlineNo = offline && register && RECEIPT.test(given) && given.startsWith(`${register.code}-`) ? given : null;
    const orderNo = openOrder?.tab.orderNo || offlineNo || (kitchen ? await nextOrderNo(tx, register.id) : null);
    const tableName = openOrder?.tab.tableName || (offline && String(body.tableName || '').slice(0, 60)) || null;
    // Offline, the device printed the kitchen's ticket itself.
    const kitchenTicket = kitchen && !offline && kitchenLines.length
      ? buildTicket('NEW', clientSaleId, {
        orderNo, tableName, serviceType, customerName: openOrder?.tab.customerName || body.customer?.name,
      }, user, kitchenLines)
      : null;

    const order = await tx.order.create({
      data: {
        orderNumber,
        customerId,
        companyId,
        status: 'DELIVERED',
        paymentStatus: 'COMPLETED',
        paymentMethod: orderPaymentMethod(payments),
        subtotal: fromCents(totals.subtotal),
        discount: fromCents(totals.discount),
        tax: fromCents(totals.tax),
        shipping: 0,
        total: fromCents(totals.total),
        currency: 'EGP',
        sourceType: 'pos',
        isViewed: false,
        ...(offline ? { createdAt: soldAt } : {}),
        orderItems: { create: lines.map(toOrderItem) },
        metadata: JSON.stringify({
          cashierId: user.id,
          ...(user.id !== sender.id ? { syncedBy: sender.id } : {}),
          source: 'pos_terminal',
          discountAmount: fromCents(totals.discount),
          discountType: String(body.discountType || 'NONE').slice(0, 30),
          serviceCharge: fromCents(totals.serviceCharge),
          tableTabId: body.tableTabId || body.tab?.id || null,
        }),
      },
    });
    const sale = await tx.posSale.create({
      data: {
        companyId,
        clientSaleId,
        orderId: order.id,
        registerId: register?.id || null,
        shiftId: shift?.id || null,
        cashierId: user.id || null,
        mode,
        serviceType,
        receiptNumber,
        orderNo,
        tableName,
        ...(kitchenTicket ? { kitchenTicket } : {}),
        subtotal: fromCents(totals.subtotal),
        discount: fromCents(totals.discount),
        serviceCharge: fromCents(totals.serviceCharge),
        taxRate: rates.taxRate,
        pricesIncludeTax: rates.pricesIncludeTax,
        tax: fromCents(totals.tax),
        total: fromCents(totals.total),
        cashReceived: Number(body.cashReceived) > 0 ? fromCents(toCents(body.cashReceived)) : null,
        soldOffline: offline,
        soldAt,
        reviewReasons: [...review],
        payments: {
          create: payments.map((row) => ({
            companyId, method: row.method, amount: fromCents(row.cents), reference: row.reference,
          })),
        },
      },
      include: SALE_INCLUDE,
    });
    if (body.tableTabId) {
      await tx.cafeTableTab.updateMany({
        where: { id: String(body.tableTabId), companyId }, data: { status: 'CLOSED', updatedAt: new Date() },
      });
    }
    return sale;
  }, TX);

  try {
    return { sale: await save(receiptNumber), duplicate: false };
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    // The same sale arrived twice at once, or another order already has this number.
    const existing = await findSale(companyId, clientSaleId);
    if (existing) return { sale: existing, duplicate: true };
    return { sale: await save(`${receiptNumber}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`), duplicate: false };
  }
}

async function findSaleByReceipt(companyId, receiptNumber) {
  const sale = await getSharedPrismaClient().posSale.findFirst({
    where: { companyId, receiptNumber: String(receiptNumber || '').trim().toUpperCase() },
    orderBy: { soldAt: 'desc' },
    include: { ...SALE_INCLUDE, returns: { include: { items: true } } },
  });
  if (!sale) throw new PosError(404, 'SALE_NOT_FOUND', 'الفاتورة غير موجودة');
  return sale;
}

const listSalesToReview = (companyId) =>
  getSharedPrismaClient().posSale.findMany({
    where: { companyId, reviewedAt: null, reviewReasons: { isEmpty: false } },
    orderBy: { soldAt: 'desc' },
    take: 100,
    include: { register: { select: { name: true, code: true } } },
  });

async function markReviewed(companyId, id, userId) {
  const { count } = await getSharedPrismaClient().posSale.updateMany({
    where: { id, companyId, reviewedAt: null }, data: { reviewedAt: new Date(), reviewedById: userId || null },
  });
  return count > 0;
}

module.exports = { TX, clientId, createSale, findSaleByReceipt, listSalesToReview, markReviewed };
