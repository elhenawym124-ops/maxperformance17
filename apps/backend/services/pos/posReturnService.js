const { getSharedPrismaClient } = require('../sharedDatabase');
const { toCents, fromCents, PosError, refundCents } = require('./posMoney');
const { PAYMENT_METHODS } = require('./posCart');
const { giveBackStock } = require('./posStockService');
const { getSettings, getRegister } = require('./posSettingsService');
const { TX, clientId } = require('./posSaleService');

const INCLUDE = { items: true };

/** Takes goods back against their receipt, for exactly what the customer paid for them. */
async function createReturn({ companyId, user, canManage, body = {} }) {
  const prisma = getSharedPrismaClient();
  const clientReturnId = clientId(body.clientReturnId, 'رقم المرتجع');
  const where = { companyId_clientReturnId: { companyId, clientReturnId } };
  const existing = await prisma.posReturn.findUnique({ where, include: INCLUDE });
  if (existing) return { record: existing, duplicate: true };

  const settings = await getSettings(companyId);
  if (!canManage && !settings.cashierCanReturn) {
    throw new PosError(403, 'RETURN_NOT_ALLOWED', 'المرتجع محتاج صلاحية مدير');
  }
  const method = String(body.method || 'CASH').toUpperCase();
  if (!PAYMENT_METHODS.includes(method)) throw new PosError(400, 'INVALID_PAYMENT', 'طريقة رد المبلغ غير معروفة');

  const wanted = new Map();
  for (const item of Array.isArray(body.items) ? body.items : []) {
    const quantity = Number(item?.quantity);
    const id = String(item?.orderItemId || '');
    if (!id || !Number.isInteger(quantity) || quantity < 1 || wanted.has(id)) {
      throw new PosError(400, 'INVALID_QUANTITY', 'كمية المرتجع غير صحيحة');
    }
    wanted.set(id, { quantity, restock: item.restock !== false });
  }
  if (!wanted.size) throw new PosError(400, 'EMPTY_RETURN', 'اختار الأصناف المرتجعة');

  const register = body.registerId ? await getRegister(companyId, body.registerId) : null;

  const save = () => prisma.$transaction(async (tx) => {
    // Takes the sale row: two returns of the same receipt go one after the other.
    const { count } = await tx.posSale.updateMany({
      where: { id: String(body.saleId || ''), companyId }, data: { updatedAt: new Date() },
    });
    if (!count) throw new PosError(404, 'SALE_NOT_FOUND', 'الفاتورة غير موجودة');
    const sale = await tx.posSale.findFirst({
      where: { id: String(body.saleId), companyId },
      include: { order: { include: { orderItems: true } }, returns: { include: INCLUDE } },
    });

    let shiftId = null;
    if (register) {
      const shift = await tx.posShift.findFirst({ where: { companyId, registerId: register.id, status: 'OPEN' } });
      const locked = shift && await tx.posShift.updateMany({
        where: { id: shift.id, status: 'OPEN' }, data: { updatedAt: new Date() },
      });
      if (!locked?.count) throw new PosError(409, 'SHIFT_REQUIRED', 'افتح الوردية الأول');
      shiftId = shift.id;
    }

    const returned = new Map();
    for (const item of sale.returns.flatMap((row) => row.items)) {
      returned.set(item.orderItemId, (returned.get(item.orderItemId) || 0) + item.quantity);
    }
    const items = sale.order.orderItems;
    if ([...wanted.keys()].some((id) => !items.some((item) => item.id === id))) {
      throw new PosError(400, 'ITEM_NOT_FOUND', 'صنف مش من الفاتورة دي');
    }
    let before = 0;
    let after = 0;
    let allBack = true;
    for (const item of items) {
      const already = returned.get(item.id) || 0;
      const now = wanted.get(item.id)?.quantity || 0;
      if (already + now > item.quantity) {
        throw new PosError(409, 'ALREADY_RETURNED', `المتبقي من ${item.productName}: ${item.quantity - already}`);
      }
      before += toCents(item.price) * already;
      after += toCents(item.price) * (already + now);
      if (already + now < item.quantity) allBack = false;
    }

    const itemRows = [];
    for (const item of items) {
      const line = wanted.get(item.id);
      if (!line) continue;
      const restocked = line.restock && await giveBackStock(tx, {
        companyId, orderItem: item, quantity: line.quantity, warehouseId: register?.warehouseId,
        reference: sale.receiptNumber, userId: user.id,
      });
      itemRows.push({ orderItemId: item.id, quantity: line.quantity, restocked });
    }
    const amount = refundCents({
      total: toCents(sale.total), subtotal: toCents(sale.subtotal), before, after,
    });
    const record = await tx.posReturn.create({
      data: {
        companyId, clientReturnId, saleId: sale.id, shiftId, method,
        cashierId: user.id || null,
        amount: fromCents(amount),
        reason: body.reason ? String(body.reason).slice(0, 300) : null,
        items: { create: itemRows },
      },
      include: INCLUDE,
    });
    // A partial return stays DELIVERED: reports count only that status as sold.
    if (allBack) {
      await tx.order.update({ where: { id: sale.orderId }, data: { status: 'RETURNED', paymentStatus: 'REFUNDED' } });
    }
    return record;
  }, TX);

  try {
    return { record: await save(), duplicate: false };
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    return { record: await prisma.posReturn.findUnique({ where, include: INCLUDE }), duplicate: true };
  }
}

module.exports = { createReturn };
