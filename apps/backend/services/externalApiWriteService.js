'use strict';

/**
 * @module externalApiWriteService
 * @description Authenticated write operations (CRUD) exposed to merchants and
 * apps over `/api/v1/public/ext/*`. Every operation enforces strict
 * `companyId` isolation from `req.merchantCredential` and emits domain webhooks.
 */

const crypto = require('crypto');
const orderWebhookService = require('./orderWebhookService');

const VALID_ORDER_STATUSES = new Set([
  'PENDING', 'CONFIRMED', 'SCHEDULED', 'READY_FOR_PROCESSING', 'PROCESSING',
  'SHIPPED', 'DELIVERED', 'CANCELLED', 'DUPLICATE_ORDER', 'REFUNDED',
  'RETURNED', 'PARTIALLY_RETURNED', 'EXCHANGED', 'PARTIALLY_REFUNDED',
  'READY_TO_SHIP', 'ON_HOLD', 'NOT_SHIPPED', 'OUT_FOR_DELIVERY', 'LOST',
  'PENDING_PREPARATION', 'PREPARING', 'READY',
]);

const VALID_PAYMENT_STATUSES = new Set(['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED']);
const VALID_PAYMENT_METHODS = new Set(['CASH', 'CREDIT_CARD', 'BANK_TRANSFER', 'PAYPAL', 'STRIPE', 'WALLET', 'INSTAPAY', 'VISA', 'MASTERCARD', 'VODAFONE_CASH']);
const VALID_CUSTOMER_STATUSES = new Set(['LEAD', 'ACTIVE', 'INACTIVE', 'VIP', 'BLOCKED']);

const apiError = (statusCode, code, message) =>
  Object.assign(new Error(message), { statusCode, code });

const toNonNegativeNumber = (value, fieldName) => {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw apiError(422, 'VALIDATION_ERROR', `الحقل ${fieldName} يجب أن يكون رقماً غير سالب`);
  }
  return num;
};

// ─── Products CRUD ───────────────────────────────────────────────────────────

async function createProduct(prisma, { companyId, actorKeyId = null, body = {} }) {
  const name = String(body.name || '').trim();
  if (!name) throw apiError(422, 'VALIDATION_ERROR', 'اسم المنتج name مطلوب');
  if (body.price === undefined || body.price === null) {
    throw apiError(422, 'VALIDATION_ERROR', 'سعر المنتج price مطلوب');
  }
  const price = toNonNegativeNumber(body.price, 'price');
  const stock = body.stock !== undefined ? Math.max(0, parseInt(body.stock, 10) || 0) : 0;

  const data = {
    companyId,
    name: name.slice(0, 200),
    nameEn: body.nameEn ? String(body.nameEn).trim().slice(0, 200) : null,
    description: body.description ? String(body.description) : null,
    sku: body.sku ? String(body.sku).trim().slice(0, 120) : null,
    slug: body.slug ? String(body.slug).trim().slice(0, 180) : null,
    price,
    comparePrice: body.comparePrice !== undefined && body.comparePrice !== null ? toNonNegativeNumber(body.comparePrice, 'comparePrice') : null,
    cost: body.cost !== undefined && body.cost !== null ? toNonNegativeNumber(body.cost, 'cost') : null,
    stock,
    trackInventory: body.trackInventory !== undefined ? Boolean(body.trackInventory) : true,
    categoryId: body.categoryId ? String(body.categoryId) : null,
    barcode: body.barcode ? String(body.barcode).trim().slice(0, 120) : null,
    mainImage: body.mainImage ? String(body.mainImage).trim() : null,
    images: Array.isArray(body.images) ? body.images.join(',') : (body.images ? String(body.images) : null),
    isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    source: 'external_api',
    externalId: body.externalId ? String(body.externalId).trim().slice(0, 120) : null,
    createdBy: actorKeyId ? `api:${actorKeyId}` : 'external_api',
  };

  try {
    const product = await prisma.product.create({ data });
    orderWebhookService.triggerDomainWebhook({
      event: 'products/create',
      companyId,
      entityId: product.id,
      entityRef: product.sku || product.id,
      data: product,
    });
    return product;
  } catch (err) {
    if (err?.code === 'P2002') {
      throw apiError(409, 'DUPLICATE_PRODUCT', 'SKU أو slug مستخدم بالفعل لهذا المتجر');
    }
    throw err;
  }
}

async function updateProduct(prisma, { companyId, id, actorKeyId = null, body = {} }) {
  const existing = await prisma.product.findFirst({
    where: { id, companyId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) throw apiError(404, 'NOT_FOUND', 'المنتج غير موجود');

  const data = {};
  if (body.name !== undefined) {
    const clean = String(body.name || '').trim();
    if (!clean) throw apiError(422, 'VALIDATION_ERROR', 'اسم المنتج لا يمكن أن يكون فارغاً');
    data.name = clean.slice(0, 200);
  }
  if (body.nameEn !== undefined) data.nameEn = body.nameEn ? String(body.nameEn).trim().slice(0, 200) : null;
  if (body.description !== undefined) data.description = body.description ? String(body.description) : null;
  if (body.sku !== undefined) data.sku = body.sku ? String(body.sku).trim().slice(0, 120) : null;
  if (body.price !== undefined) data.price = toNonNegativeNumber(body.price, 'price');
  if (body.comparePrice !== undefined) {
    data.comparePrice = body.comparePrice === null ? null : toNonNegativeNumber(body.comparePrice, 'comparePrice');
  }
  if (body.cost !== undefined) data.cost = body.cost === null ? null : toNonNegativeNumber(body.cost, 'cost');
  if (body.stock !== undefined) data.stock = Math.max(0, parseInt(body.stock, 10) || 0);
  if (body.trackInventory !== undefined) data.trackInventory = Boolean(body.trackInventory);
  if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
  if (body.categoryId !== undefined) data.categoryId = body.categoryId ? String(body.categoryId) : null;
  if (body.barcode !== undefined) data.barcode = body.barcode ? String(body.barcode).trim().slice(0, 120) : null;
  if (body.mainImage !== undefined) data.mainImage = body.mainImage ? String(body.mainImage).trim() : null;
  if (body.images !== undefined) {
    data.images = Array.isArray(body.images) ? body.images.join(',') : (body.images ? String(body.images) : null);
  }
  if (actorKeyId) data.updatedBy = `api:${actorKeyId}`;

  try {
    const product = await prisma.product.update({ where: { id }, data });
    orderWebhookService.triggerDomainWebhook({
      event: 'products/update',
      companyId,
      entityId: product.id,
      entityRef: product.sku || product.id,
      data: product,
    });
    return product;
  } catch (err) {
    if (err?.code === 'P2002') {
      throw apiError(409, 'DUPLICATE_PRODUCT', 'SKU أو slug مستخدم بالفعل لهذا المتجر');
    }
    throw err;
  }
}

async function deleteProduct(prisma, { companyId, id }) {
  const existing = await prisma.product.findFirst({
    where: { id, companyId, deletedAt: null },
    select: { id: true, sku: true, name: true },
  });
  if (!existing) throw apiError(404, 'NOT_FOUND', 'المنتج غير موجود');

  const deletedAt = new Date();
  await prisma.product.update({
    where: { id },
    data: { deletedAt, isActive: false },
  });
  orderWebhookService.triggerDomainWebhook({
    event: 'products/delete',
    companyId,
    entityId: existing.id,
    entityRef: existing.sku || existing.id,
    data: { id: existing.id, sku: existing.sku, name: existing.name, deletedAt: deletedAt.toISOString() },
  });
  return { id: existing.id, deleted: true, deletedAt: deletedAt.toISOString() };
}

// ─── Inventory Adjustment ────────────────────────────────────────────────────

async function adjustInventory(prisma, { companyId, body = {} }) {
  const productId = String(body.productId || '').trim();
  if (!productId) throw apiError(422, 'VALIDATION_ERROR', 'معرّف المنتج productId مطلوب');

  const warehouseId = body.warehouseId ? String(body.warehouseId).trim() : null;
  const mode = String(body.mode || (body.delta !== undefined ? 'delta' : 'set')).toLowerCase();
  const rawQty = mode === 'delta' ? (body.delta ?? body.quantity) : (body.stock ?? body.quantity);
  const parsedQty = parseInt(rawQty, 10);
  if (!Number.isFinite(parsedQty)) {
    throw apiError(422, 'VALIDATION_ERROR', 'الكمية quantity أو stock مطلوبة كرقم صحيح');
  }
  if (mode === 'set' && parsedQty < 0) {
    throw apiError(422, 'VALIDATION_ERROR', 'الرصيد لا يمكن أن يكون سالباً');
  }

  const product = await prisma.product.findFirst({
    where: { id: productId, companyId, deletedAt: null },
    select: { id: true, name: true, sku: true, stock: true, trackInventory: true },
  });
  if (!product) throw apiError(404, 'NOT_FOUND', 'المنتج غير موجود');

  let warehouse = null;
  if (warehouseId) {
    warehouse = await prisma.warehouse?.findFirst({
      where: { id: warehouseId, companyId, isActive: true },
      select: { id: true, name: true },
    });
    if (!warehouse) throw apiError(404, 'WAREHOUSE_NOT_FOUND', 'المستودع غير موجود أو غير نشط');
  }

  const productPrevStock = Number(product.stock) || 0;
  let previousStock = productPrevStock;
  let nextStock = mode === 'delta' ? previousStock + parsedQty : parsedQty;
  let existingInv = null;

  if (warehouseId) {
    existingInv = await prisma.inventory.findFirst({
      where: { productId: product.id, warehouseId, batchNumber: null },
      select: { id: true, quantity: true, reserved: true },
    });
    previousStock = Number(existingInv?.quantity) || 0;
    nextStock = mode === 'delta' ? previousStock + parsedQty : parsedQty;
  }

  if (nextStock < 0) {
    throw apiError(422, 'INSUFFICIENT_STOCK', `لا يمكن خصم الكمية: الرصيد الحالي ${previousStock}`);
  }

  const runUpdate = async (tx) => {
    let targetTotalStock = nextStock;
    if (warehouseId) {
      const reservedQty = Number(existingInv?.reserved) || 0;
      const nextAvailable = Math.max(0, nextStock - reservedQty);
      if (existingInv) {
        await tx.inventory.update({
          where: { id: existingInv.id },
          data: { quantity: nextStock, available: nextAvailable },
        });
      } else {
        await tx.inventory.create({
          data: {
            productId: product.id,
            warehouseId,
            quantity: nextStock,
            reserved: 0,
            available: nextAvailable,
          },
        });
      }
      if (typeof tx.inventory?.aggregate === 'function') {
        const agg = await tx.inventory.aggregate({
          where: { productId: product.id },
          _sum: { quantity: true },
        });
        targetTotalStock = Number(agg?._sum?.quantity ?? nextStock);
      } else {
        targetTotalStock = Math.max(0, productPrevStock + (nextStock - previousStock));
      }
    }

    const updatedProduct = await tx.product.update({
      where: { id: product.id },
      data: { stock: targetTotalStock },
      select: { id: true, name: true, sku: true, stock: true, trackInventory: true, isActive: true },
    });
    if (!warehouseId && body.variantId && typeof tx.productVariant?.updateMany === 'function') {
      await tx.productVariant.updateMany({
        where: { id: String(body.variantId), productId: product.id },
        data: { stock: nextStock },
      });
    }
    return updatedProduct;
  };

  const updated = typeof prisma.$transaction === 'function'
    ? await prisma.$transaction(runUpdate)
    : await runUpdate(prisma);

  const payload = {
    productId: updated.id,
    variantId: body.variantId ? String(body.variantId) : null,
    ...(warehouseId ? { warehouseId, warehouseName: warehouse.name, totalProductStock: updated.stock } : {}),
    sku: updated.sku,
    previousStock,
    stock: warehouseId ? nextStock : updated.stock,
    delta: (warehouseId ? nextStock : updated.stock) - previousStock,
    reason: body.reason ? String(body.reason).slice(0, 120) : 'external_api',
  };

  orderWebhookService.triggerDomainWebhook({
    event: 'inventory_levels/update',
    companyId,
    entityId: updated.id,
    entityRef: updated.sku || updated.id,
    data: payload,
  });

  return payload;
}

// ─── Customers CRUD ──────────────────────────────────────────────────────────

async function createCustomer(prisma, { companyId, body = {} }) {
  const firstName = String(body.firstName || body.name || '').trim();
  const phone = body.phone ? String(body.phone).trim() : null;
  const email = body.email ? String(body.email).trim() : null;
  if (!firstName && !phone && !email) {
    throw apiError(422, 'VALIDATION_ERROR', 'الاسم أو رقم الهاتف أو البريد مطلوب');
  }
  const status = body.status && VALID_CUSTOMER_STATUSES.has(String(body.status).toUpperCase())
    ? String(body.status).toUpperCase()
    : 'LEAD';

  const customer = await prisma.customer.create({
    data: {
      companyId,
      firstName: (firstName || 'عميل').slice(0, 100),
      lastName: String(body.lastName || '').trim().slice(0, 100),
      phone,
      email,
      status,
      notes: body.notes ? String(body.notes).slice(0, 1000) : null,
      tags: Array.isArray(body.tags) ? body.tags.join(',') : (body.tags ? String(body.tags) : null),
    },
  });

  orderWebhookService.triggerDomainWebhook({
    event: 'customers/create',
    companyId,
    entityId: customer.id,
    entityRef: customer.phone || customer.email || customer.id,
    data: customer,
  });
  return customer;
}

async function updateCustomer(prisma, { companyId, id, body = {} }) {
  const existing = await prisma.customer.findFirst({
    where: { id, companyId },
    select: { id: true },
  });
  if (!existing) throw apiError(404, 'NOT_FOUND', 'العميل غير موجود');

  const data = {};
  if (body.firstName !== undefined) data.firstName = String(body.firstName || '').trim().slice(0, 100);
  if (body.lastName !== undefined) data.lastName = String(body.lastName || '').trim().slice(0, 100);
  if (body.phone !== undefined) data.phone = body.phone ? String(body.phone).trim() : null;
  if (body.email !== undefined) data.email = body.email ? String(body.email).trim() : null;
  if (body.notes !== undefined) data.notes = body.notes ? String(body.notes).slice(0, 1000) : null;
  if (body.status !== undefined) {
    const next = String(body.status).toUpperCase();
    if (!VALID_CUSTOMER_STATUSES.has(next)) throw apiError(422, 'VALIDATION_ERROR', 'حالة عميل غير صالحة');
    data.status = next;
  }

  const customer = await prisma.customer.update({ where: { id }, data });
  orderWebhookService.triggerDomainWebhook({
    event: 'customers/update',
    companyId,
    entityId: customer.id,
    entityRef: customer.phone || customer.email || customer.id,
    data: customer,
  });
  return customer;
}

// ─── Orders Create & Update ──────────────────────────────────────────────────

async function createOrder(prisma, { companyId, actorKeyId = null, body = {} }) {
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw apiError(422, 'VALIDATION_ERROR', 'يجب أن يحتوي الطلب على عنصر واحد على الأقل في items');
  }
  const customerName = String(body.customerName || body.customer?.name || '').trim();
  const customerPhone = String(body.customerPhone || body.customer?.phone || '').trim();
  if (!customerName || !customerPhone) {
    throw apiError(422, 'VALIDATION_ERROR', 'اسم العميل customerName ورقم الهاتف customerPhone مطلوبان');
  }

  const productIds = [...new Set(rawItems.map((i) => String(i.productId || '')).filter(Boolean))];
  const products = productIds.length > 0
    ? await prisma.product.findMany({
        where: { companyId, deletedAt: null, id: { in: productIds } },
        select: { id: true, name: true, price: true, stock: true, trackInventory: true, sku: true },
      })
    : [];
  const productMap = new Map(products.map((p) => [p.id, p]));

  const normalizedItems = rawItems.map((item) => {
    const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
    const prod = item.productId ? productMap.get(String(item.productId)) : null;
    if (item.productId && !prod) {
      throw apiError(404, 'PRODUCT_NOT_FOUND', `المنتج ${item.productId} غير موجود في هذا المتجر`);
    }
    const unitPrice = item.price !== undefined
      ? toNonNegativeNumber(item.price, 'items[].price')
      : Number(prod?.price ?? 0);
    if (prod?.trackInventory && Number(prod.stock) < qty) {
      throw apiError(422, 'INSUFFICIENT_STOCK', `رصيد المنتج "${prod.name}" غير كافٍ (المتوفر ${prod.stock})`);
    }
    return {
      productId: prod?.id || null,
      productName: String(item.productName || prod?.name || 'منتج'),
      productSku: item.sku || prod?.sku || null,
      quantity: qty,
      price: unitPrice,
      total: Number((unitPrice * qty).toFixed(2)),
    };
  });

  const subtotal = Number(normalizedItems.reduce((sum, i) => sum + i.total, 0).toFixed(2));
  const shipping = body.shipping !== undefined ? toNonNegativeNumber(body.shipping, 'shipping') : 0;
  const discount = body.discount !== undefined ? toNonNegativeNumber(body.discount, 'discount') : 0;
  const tax = body.tax !== undefined ? toNonNegativeNumber(body.tax, 'tax') : 0;
  const total = Number(Math.max(0, subtotal + shipping + tax - discount).toFixed(2));

  const statusUpper = body.status ? String(body.status).toUpperCase() : 'PENDING';
  if (!VALID_ORDER_STATUSES.has(statusUpper)) {
    throw apiError(422, 'VALIDATION_ERROR', `حالة طلب غير صالحة: ${statusUpper}`);
  }
  const paymentStatus = body.paymentStatus ? String(body.paymentStatus).toUpperCase() : 'PENDING';
  if (!VALID_PAYMENT_STATUSES.has(paymentStatus)) {
    throw apiError(422, 'VALIDATION_ERROR', `حالة دفع غير صالحة: ${paymentStatus}`);
  }
  const paymentMethod = body.paymentMethod ? String(body.paymentMethod).toUpperCase() : 'CASH';
  if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
    throw apiError(422, 'VALIDATION_ERROR', `طريقة دفع غير صالحة: ${paymentMethod}`);
  }

  const orderNumber = body.orderNumber
    ? String(body.orderNumber).trim().slice(0, 60)
    : `EXT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const executeCreate = async (tx) => {
    let customerId = body.customerId ? String(body.customerId) : null;
    if (!customerId) {
      const existingCust = await tx.customer.findFirst({
        where: { companyId, phone: customerPhone },
        select: { id: true },
      });
      if (existingCust) {
        customerId = existingCust.id;
      } else {
        const nameParts = customerName.split(/\s+/);
        const createdCust = await tx.customer.create({
          data: {
            companyId,
            firstName: nameParts[0] || customerName,
            lastName: nameParts.slice(1).join(' '),
            phone: customerPhone,
            email: body.customerEmail ? String(body.customerEmail).trim() : null,
            status: 'ACTIVE',
          },
          select: { id: true },
        });
        customerId = createdCust.id;
      }
    }

    for (const item of normalizedItems) {
      if (item.productId) {
        const prod = productMap.get(item.productId);
        if (prod?.trackInventory) {
          await tx.product.update({
            where: { id: prod.id },
            data: { stock: { decrement: item.quantity } },
          });
        }
      }
    }

    return tx.order.create({
      data: {
        companyId,
        customerId,
        orderNumber,
        status: statusUpper,
        customStatusCode: body.customStatusCode ? String(body.customStatusCode) : null,
        paymentStatus,
        paymentMethod,
        subtotal,
        tax,
        shipping,
        discount,
        total,
        currency: body.currency ? String(body.currency).toUpperCase().slice(0, 10) : 'EGP',
        customerName,
        customerPhone,
        customerEmail: body.customerEmail ? String(body.customerEmail).trim() : null,
        city: body.city ? String(body.city).trim() : null,
        governorate: body.governorate ? String(body.governorate).trim() : null,
        shippingAddress: body.shippingAddress
          ? (typeof body.shippingAddress === 'string' ? body.shippingAddress : JSON.stringify(body.shippingAddress))
          : null,
        notes: body.notes ? String(body.notes).slice(0, 1000) : null,
        sourceType: 'external_api',
        externalId: body.externalId ? String(body.externalId).trim().slice(0, 120) : null,
        createdBy: actorKeyId ? `api:${actorKeyId}` : 'external_api',
        orderItems: {
          create: normalizedItems.map((it) => ({
            productId: it.productId,
            productName: it.productName,
            productSku: it.productSku,
            quantity: it.quantity,
            price: it.price,
            total: it.total,
          })),
        },
      },
      include: { orderItems: true },
    });
  };

  const created = typeof prisma.$transaction === 'function'
    ? await prisma.$transaction(executeCreate)
    : await executeCreate(prisma);

  orderWebhookService.triggerOrderCreated(created.id, companyId);
  return created;
}

async function updateOrder(prisma, { companyId, id, body = {} }) {
  const existing = await prisma.order.findFirst({
    where: { companyId, OR: [{ id }, { orderNumber: id }] },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      paymentStatus: true,
      total: true,
      currency: true,
    },
  });
  if (!existing) throw apiError(404, 'NOT_FOUND', 'الطلب غير موجود');

  const data = {};
  let nextStatus = null;
  if (body.status !== undefined) {
    nextStatus = String(body.status).trim().toUpperCase();
    if (!VALID_ORDER_STATUSES.has(nextStatus)) {
      throw apiError(422, 'VALIDATION_ERROR', `حالة طلب غير صالحة: ${nextStatus}`);
    }
    data.status = nextStatus;
    if (nextStatus === 'CONFIRMED') data.confirmedAt = new Date();
  }
  if (body.customStatusCode !== undefined) {
    data.customStatusCode = body.customStatusCode ? String(body.customStatusCode) : null;
  }
  let nextPaymentStatus = null;
  if (body.paymentStatus !== undefined) {
    nextPaymentStatus = String(body.paymentStatus).trim().toUpperCase();
    if (!VALID_PAYMENT_STATUSES.has(nextPaymentStatus)) {
      throw apiError(422, 'VALIDATION_ERROR', `حالة دفع غير صالحة: ${nextPaymentStatus}`);
    }
    data.paymentStatus = nextPaymentStatus;
  }
  if (body.notes !== undefined) data.notes = body.notes ? String(body.notes).slice(0, 1000) : null;
  if (body.trackingNumber !== undefined) data.turboTrackingNumber = body.trackingNumber ? String(body.trackingNumber).trim() : null;
  if (body.shippingAddress !== undefined) {
    data.shippingAddress = typeof body.shippingAddress === 'string' ? body.shippingAddress : JSON.stringify(body.shippingAddress);
  }
  if (Object.keys(data).length === 0) {
    throw apiError(422, 'VALIDATION_ERROR', 'لا توجد حقول صالحة للتحديث');
  }

  const updated = await prisma.order.update({
    where: { id: existing.id },
    data,
    select: {
      id: true,
      orderNumber: true,
      status: true,
      customStatusCode: true,
      paymentStatus: true,
      total: true,
      currency: true,
      turboTrackingNumber: true,
      notes: true,
      updatedAt: true,
    },
  });

  if (nextStatus && nextStatus !== existing.status) {
    orderWebhookService.triggerOrderStatusUpdated(
      updated.id,
      companyId,
      existing.status,
      nextStatus,
      body.notes || null,
    );
    if (nextStatus === 'CANCELLED') {
      orderWebhookService.triggerDomainWebhook({
        event: 'orders/cancelled',
        companyId,
        entityId: updated.id,
        entityRef: updated.orderNumber,
        data: updated,
      });
    } else if (['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(nextStatus)) {
      orderWebhookService.triggerDomainWebhook({
        event: 'fulfillments/create',
        companyId,
        entityId: updated.id,
        entityRef: updated.orderNumber,
        data: { ...updated, trackingNumber: updated.turboTrackingNumber || null },
      });
    } else if (['REFUNDED', 'PARTIALLY_REFUNDED', 'PARTIALLY_RETURNED'].includes(nextStatus)) {
      orderWebhookService.triggerDomainWebhook({
        event: 'refunds/create',
        companyId,
        entityId: updated.id,
        entityRef: updated.orderNumber,
        data: updated,
      });
    }
  }

  if (nextPaymentStatus && nextPaymentStatus !== existing.paymentStatus && nextPaymentStatus === 'COMPLETED') {
    orderWebhookService.triggerDomainWebhook({
      event: 'orders/paid',
      companyId,
      entityId: updated.id,
      entityRef: updated.orderNumber,
      data: updated,
    });
  }

  return updated;
}

module.exports = {
  VALID_ORDER_STATUSES,
  VALID_PAYMENT_STATUSES,
  VALID_CUSTOMER_STATUSES,
  createProduct,
  updateProduct,
  deleteProduct,
  adjustInventory,
  createCustomer,
  updateCustomer,
  createOrder,
  updateOrder,
};
