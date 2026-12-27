const { toCents, fromCents, PosError } = require('./posMoney');

const MAX_LINES = 500;
const PAYMENT_METHODS = ['CASH', 'CARD', 'WALLET', 'INSTAPAY', 'BANK_TRANSFER'];
/** Order.paymentMethod is an older, shorter list; pos_payments keeps the exact one. */
const ORDER_PAYMENT_METHOD = {
  CASH: 'CASH', CARD: 'CREDIT_CARD', WALLET: 'VODAFONE_CASH', INSTAPAY: 'INSTAPAY', BANK_TRANSFER: 'BANK_TRANSFER',
};

const groupApplies = (group, product) =>
  (!group.productIds?.length && !group.categoryIds?.length) ||
  group.productIds.includes(product.id) ||
  group.categoryIds.includes(product.categoryId);

/**
 * Turns what the device sent into priced lines. Prices come from the database; a different
 * price is accepted only from a manager, or from a sale that already happened offline.
 */
async function resolveLines(prisma, { companyId, cart, offline, canManage, review }) {
  if (!Array.isArray(cart) || !cart.length) throw new PosError(400, 'EMPTY_CART', 'السلة فارغة');
  if (cart.length > MAX_LINES) throw new PosError(400, 'CART_TOO_LARGE', 'عدد الأصناف كبير جدًا');

  const items = cart.map((item) => ({
    lineId: item?.lineId || null,
    productId: String(item?.productId || item?.id || ''),
    variantId: item?.variantId ? String(item.variantId) : null,
    quantity: Number(item?.qty ?? item?.quantity),
    price: item?.price,
    name: String(item?.name || '').slice(0, 200),
    notes: String(item?.itemNotes || '').slice(0, 500),
    modifierIds: (Array.isArray(item?.selectedModifiers) ? item.selectedModifiers : [])
      .map((modifier) => String(modifier?.id || modifier || '')).filter(Boolean),
  }));
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100000) {
      throw new PosError(400, 'INVALID_QUANTITY', `الكمية غير صحيحة: ${item.name}`);
    }
    if (item.price != null && !(Number(item.price) >= 0 && Number.isFinite(Number(item.price)))) {
      throw new PosError(400, 'INVALID_PRICE', `السعر غير صحيح: ${item.name}`);
    }
  }

  const unique = (values) => [...new Set(values.filter(Boolean))];
  const modifierIds = unique(items.flatMap((item) => item.modifierIds));
  const [products, options] = await Promise.all([
    prisma.product.findMany({
      where: { companyId, id: { in: unique(items.map((item) => item.productId)) } },
      include: { productVariants: true, recipes: { where: { isActive: true }, select: { id: true } } },
    }),
    modifierIds.length
      ? prisma.productModifierOption.findMany({
        where: { id: { in: modifierIds }, group: { companyId } },
        include: { group: true },
      })
      : [],
  ]);
  const productById = new Map(products.map((product) => [product.id, product]));
  const optionById = new Map(options.map((option) => [option.id, option]));

  return items.map((item) => {
    const product = productById.get(item.productId);
    const variant = item.variantId ? product?.productVariants.find((row) => row.id === item.variantId) : null;
    const gone = !product || product.deletedAt || (item.variantId && !variant);
    if (gone) {
      if (!offline) throw new PosError(400, 'PRODUCT_NOT_FOUND', `المنتج ${item.name} غير موجود أو تم حذفه`);
      review.add('PRODUCT_MISSING');
    }
    const modifiers = item.modifierIds.map((id) => {
      const option = optionById.get(id);
      if (option && product && groupApplies(option.group, product)) return option;
      if (!offline) throw new PosError(400, 'MODIFIER_NOT_FOUND', `إضافة غير متاحة للمنتج ${item.name}`);
      review.add('PRODUCT_MISSING');
      return null;
    }).filter(Boolean);

    const listCents = product
      ? toCents(variant?.price ?? product.price) + modifiers.reduce((sum, row) => sum + toCents(row.additionalPrice), 0)
      : null;
    let unitCents = item.price == null ? listCents : toCents(item.price);
    if (unitCents == null) throw new PosError(400, 'INVALID_PRICE', `السعر غير معروف: ${item.name}`);
    if (listCents !== null && unitCents !== listCents) {
      if (offline) review.add('PRICE_DIFFERS');
      else if (!canManage) {
        throw new PosError(409, 'PRICE_CHANGED', `سعر ${product.name} اتغير، حدّث السلة`, {
          productId: product.id, variantId: item.variantId, price: fromCents(listCents),
        });
      }
    }

    const extras = modifiers.map((row) => row.name).join(', ');
    const baseName = [product?.name || item.name || 'صنف', variant?.name].filter(Boolean).join(' - ');
    return {
      lineId: item.lineId,
      baseName,
      product: product || null,
      variant: variant || null,
      modifiers,
      quantity: item.quantity,
      unitCents,
      name: baseName + (extras ? ` (${extras})` : ''),
      notes: item.notes,
    };
  });
}

const toOrderItem = (line) => {
  const metadata = {};
  if (line.modifiers.length) {
    metadata.selectedModifiers = line.modifiers.map((row) => ({
      id: row.id, name: row.name, additionalPrice: Number(row.additionalPrice),
    }));
  }
  if (line.notes) metadata.itemNotes = line.notes;
  return {
    productId: line.product?.id || null,
    variantId: line.variant?.id || null,
    productName: line.name,
    productColor: line.variant?.type === 'color' ? line.variant.name : null,
    productSize: line.variant?.type === 'size' ? line.variant.name : null,
    productSku: line.variant?.sku || line.product?.sku || null,
    quantity: line.quantity,
    price: fromCents(line.unitCents),
    total: fromCents(line.unitCents * line.quantity),
    extractionSource: 'pos',
    metadata: Object.keys(metadata).length ? JSON.stringify(metadata) : null,
  };
};

/** Accepts `payments: [{method, amount}]`, or the older CASH / CARD / SPLIT form. */
function resolvePayments(body, totalCents, { offline, review }) {
  let payments;
  if (Array.isArray(body.payments)) {
    payments = body.payments.map((row) => ({
      method: String(row?.method || '').toUpperCase(),
      cents: toCents(row?.amount),
      reference: row?.reference ? String(row.reference).slice(0, 100) : null,
    }));
  } else if (body.paymentMethod === 'SPLIT') {
    const card = Math.min(Math.max(toCents(body.splitDetails?.card), 0), totalCents);
    payments = [{ method: 'CASH', cents: totalCents - card }, { method: 'CARD', cents: card }];
  } else {
    payments = [{ method: String(body.paymentMethod || 'CASH').toUpperCase(), cents: totalCents }];
  }
  for (const row of payments) {
    if (!PAYMENT_METHODS.includes(row.method)) throw new PosError(400, 'INVALID_PAYMENT', 'طريقة دفع غير معروفة');
    if (!Number.isFinite(row.cents) || row.cents < 0) throw new PosError(400, 'INVALID_PAYMENT', 'مبلغ الدفع غير صحيح');
  }
  payments = payments.filter((row) => row.cents > 0);
  if (payments.reduce((sum, row) => sum + row.cents, 0) !== totalCents) {
    if (!offline) throw new PosError(400, 'PAYMENT_MISMATCH', 'المدفوع لا يساوي إجمالي الفاتورة');
    review.add('PAYMENT_MISMATCH');
  }
  return payments;
}

const orderPaymentMethod = (payments) => {
  const largest = payments.reduce((best, row) => (!best || row.cents > best.cents ? row : best), null);
  return ORDER_PAYMENT_METHOD[largest?.method || 'CASH'];
};

module.exports = { PAYMENT_METHODS, resolveLines, toOrderItem, resolvePayments, orderPaymentMethod, groupApplies };
