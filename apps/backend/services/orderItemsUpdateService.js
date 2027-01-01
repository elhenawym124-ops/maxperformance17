'use strict';

const { getSharedPrismaClient } = require('./sharedDatabase');
const { computeOrderItemsDiff } = require('../utils/orderDiffHelper');
const { plain, pickVariant, realWords } = require('../utils/orderVariantText');
const orderStockService = require('./orderStockService');

const parseMetadata = (value) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) return { ...value };
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const colorOf = (item) => item.productColor || item.color || null;
const sizeOf = (item) => {
  const size = item.productSize ?? item.size;
  return size != null && String(size).trim() ? String(size).trim() : null;
};
const lineKey = (productId, variantId, color, size) => [productId || '', variantId || '', plain(color), plain(size)].join('|');

/** The metadata keeps its own copies of the color and size, and some screens read them when the line has none. */
const withWords = (metadata, { color, size }) => {
  const next = { ...metadata };
  for (const key of ['color', 'Color', 'productColor']) if (key in next) next[key] = color;
  for (const key of ['size', 'Size', 'productSize']) if (key in next) next[key] = size;
  if (next.originalData && typeof next.originalData === 'object') next.originalData = withWords(next.originalData, { color, size });
  return next;
};

/**
 * The product and variant of every line, kept only when they belong to this company. On a line that was
 * changed, the color and size written on it decide which variant it is; a line nobody touched stays as it is.
 */
const resolveLines = async (prisma, companyId, oldItems, items) => {
  const asked = (item) => item.variantId || item.metadata?.variantId || null;
  const ids = [...new Set(items.flatMap((item) => [item.productId, asked(item)]).filter(Boolean).map(String))];
  const named = ids.length
    ? await prisma.productVariant.findMany({ where: { id: { in: ids }, product: { companyId } } })
    : [];
  const namedById = new Map(named.map((variant) => [variant.id, variant]));
  const products = await prisma.product.findMany({
    where: { companyId, id: { in: [...new Set([...ids, ...named.map((variant) => variant.productId)])] } },
    select: { id: true, productVariants: true },
  });
  const byId = new Map(products.map((product) => [product.id, product]));
  const untouched = new Set(oldItems.map((item) => lineKey(item.productId, item.variantId, item.productColor, item.productSize)));

  return items.map((item) => {
    // Some screens send a variant id as the product id.
    const asProduct = namedById.get(item.productId);
    const variant = asProduct || namedById.get(asked(item)) || null;
    const product = byId.get(item.productId) || byId.get(variant?.productId) || null;
    const written = { color: colorOf(item), size: sizeOf(item) };
    const line = { ...written, productId: product?.id || null, variantId: variant?.id || null, sku: item.productSku || item.sku || null, metadata: parseMetadata(item.metadata) };
    if (!product || untouched.has(lineKey(line.productId, line.variantId, written.color, written.size))) return line;
    const { color, size } = realWords(product.productVariants, written);
    Object.assign(line, { color, size });

    const picked = pickVariant(product.productVariants, { variantId: line.variantId, color, size });
    if (picked?.id !== line.variantId) line.sku = picked?.sku || (picked ? line.sku : null);
    line.variantId = picked?.id || null;
    // Other screens read the color and size from here as well.
    line.metadata = {
      ...withWords(line.metadata, { color, size }),
      variantId: line.variantId,
      attributeValues: { ...(color ? { اللون: color } : {}), ...(size ? { المقاس: size } : {}) },
    };
    return line;
  });
};

/** Sends the new contents and amount to a waybill that already exists. Never throws. */
const syncWaybill = async (prisma, companyId, orderId) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      customer: true,
      orderItems: { include: { product: true } },
      company: { select: { id: true, turboApiKey: true, turboEnabled: true } },
    },
  });
  return require('./orderDetailsUpdateService').syncTurboForRegularOrder(order, companyId, order?.orderNumber);
};

/**
 * Replaces the products and totals of an order, with its invoice and guest twin, writes the history row
 * and updates the waybill. Every screen that edits products ends here.
 */
const updateRegularOrderItems = async ({
  prisma = getSharedPrismaClient(),
  companyId,
  order,
  input,
  actor = {},
  updateWaybill = true,
}) => {
  const { items, total, subtotal, tax, shipping, discount, discountReason } = input;
  const oldDiscount = Number(order.discount) || 0;
  const nextDiscount = discount !== undefined ? Math.max(0, parseFloat(discount) || 0) : oldDiscount;
  const metadata = parseMetadata(order.metadata);
  if (discountReason !== undefined) {
    metadata.discountReason = discountReason ? String(discountReason).trim() : null;
  } else if (nextDiscount > 0 && !metadata.discountReason) {
    metadata.discountReason = 'خصم يدوي';
  }

  const calculatedTotal = Number.isFinite(Number(total))
    ? Number(total)
    : Math.max(0, (Number(subtotal) || 0) + (Number(shipping) || 0) + (Number(tax) || 0) - nextDiscount);

  const oldItems = await prisma.orderItem.findMany({ where: { orderId: order.id } });
  const diffs = computeOrderItemsDiff(
    oldItems,
    items,
    { total: Number(order.total) || 0, subtotal: Number(order.subtotal) || 0, shipping: Number(order.shipping) || 0 },
    { total: calculatedTotal, subtotal: Number(subtotal) || 0, shipping: Number(shipping) || 0 },
  );
  if (nextDiscount !== oldDiscount) {
    diffs.push(`الخصم: ${oldDiscount} ← ${nextDiscount}${metadata.discountReason ? ` (${metadata.discountReason})` : ''}`);
  }

  const lines = await resolveLines(prisma, companyId, oldItems, items);
  const saved = [];

  await prisma.$transaction(async (tx) => {
    await tx.orderItem.deleteMany({ where: { orderId: order.id } });

    for (const [index, item] of items.entries()) {
      const { productId, variantId, color, size, sku, metadata: itemMetadata } = lines[index];
      saved.push(await tx.orderItem.create({
        data: {
          orderId: order.id,
          productId,
          variantId,
          quantity: item.quantity,
          price: item.price,
          total: item.total,
          productName: item.productName || item.name || null,
          productColor: color,
          productSize: size,
          productImage: item.productImage || item.image || item.metadata?.image || null,
          productDetails: item.productDetails || item.details || null,
          productSku: sku,
          metadata: JSON.stringify(itemMetadata),
        },
      }));
    }
    await orderStockService.followOrder(tx, { orderId: order.id });

    await tx.order.update({
      where: { id: order.id },
      data: {
        total: calculatedTotal,
        subtotal,
        tax,
        shipping,
        discount: nextDiscount,
        metadata: JSON.stringify(metadata),
        updatedAt: new Date(),
      },
    });

    await tx.orderInvoice.updateMany({
      where: { orderId: order.id },
      data: { subtotal, tax, shipping, discount: nextDiscount, totalAmount: calculatedTotal, updatedAt: new Date() },
    });

    const twin = await tx.guestOrder.findFirst({ where: { orderNumber: order.orderNumber, companyId } });
    if (twin) {
      const twinMetadata = parseMetadata(twin.metadata);
      if (discountReason !== undefined) {
        twinMetadata.discountReason = discountReason ? String(discountReason).trim() : null;
      } else if (nextDiscount > 0 && !twinMetadata.discountReason) {
        twinMetadata.discountReason = metadata.discountReason || 'خصم يدوي';
      }
      await tx.guestOrder.update({
        where: { id: twin.id },
        data: {
          items: JSON.stringify(items),
          total: subtotal,
          shippingCost: shipping,
          discountAmount: nextDiscount,
          finalTotal: calculatedTotal,
          metadata: JSON.stringify(twinMetadata),
          updatedAt: new Date(),
        },
      });
    }
  }, { maxWait: 30000, timeout: 30000 });

  await prisma.orderStatusHistory.create({
    data: {
      orderId: order.id,
      status: order.status,
      oldStatus: order.status,
      reason: diffs.length > 0 ? `تعديل منتجات الطلب:\n• ${diffs.join('\n• ')}` : 'تعديل منتجات الطلب',
      changedBy: actor.id || 'SYSTEM',
      userName: actor.name || 'النظام',
    },
  }).catch((error) => {
    console.error('❌ [ORDER-ITEMS] history row failed:', error.message);
  });

  const waybill = updateWaybill && diffs.length > 0 && order.turboShipmentId
    ? await syncWaybill(prisma, companyId, order.id)
    : null;
  return { diffs, waybill, items: saved };
};

module.exports = { updateRegularOrderItems, syncWaybill };
