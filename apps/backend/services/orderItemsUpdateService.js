'use strict';

const { getSharedPrismaClient } = require('./sharedDatabase');
const { computeOrderItemsDiff } = require('../utils/orderDiffHelper');

const parseMetadata = (value) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) return { ...value };
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

/** The product and variant ids of a line, kept only when they exist in this company. */
const resolveProduct = async (tx, companyId, item) => {
  let productId = null;
  let variantId = null;

  if (item.productId) {
    const product = await tx.product.findUnique({
      where: { id: item.productId },
      select: { id: true, companyId: true },
    });
    if (product?.companyId === companyId) {
      productId = item.productId;
    } else {
      const variantAsProduct = await tx.productVariant.findUnique({
        where: { id: item.productId },
        include: { product: true },
      });
      if (variantAsProduct?.product?.companyId === companyId) {
        productId = variantAsProduct.productId;
        variantId = variantAsProduct.id;
      }
    }
  }

  const candidate = item.variantId || item.metadata?.variantId;
  if (candidate && !variantId) {
    const variant = await tx.productVariant.findUnique({ where: { id: candidate } });
    if (variant) {
      variantId = variant.id;
      if (!productId && variant.productId) productId = variant.productId;
    }
  }
  return { productId, variantId };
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

  await prisma.$transaction(async (tx) => {
    await tx.orderItem.deleteMany({ where: { orderId: order.id } });

    for (const item of items) {
      const { productId, variantId } = await resolveProduct(tx, companyId, item);
      const size = item.productSize ?? item.size;
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          productId,
          variantId,
          quantity: item.quantity,
          price: item.price,
          total: item.total,
          productName: item.productName || item.name || null,
          productColor: item.productColor || item.color || null,
          productSize: size != null ? String(size) : null,
          productImage: item.productImage || item.image || item.metadata?.image || null,
          productDetails: item.productDetails || item.details || null,
          productSku: item.productSku || item.sku || null,
          metadata: JSON.stringify(item.metadata || {}),
        },
      });
    }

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
  return { diffs, waybill };
};

module.exports = { updateRegularOrderItems, syncWaybill };
