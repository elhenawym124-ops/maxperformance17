const recipeService = require('../recipeService');
const { PosError } = require('./posMoney');

const shortage = (name) => new PosError(409, 'OUT_OF_STOCK', `الكمية المطلوبة غير متوفرة: ${name}`);

/** Moves the warehouse row when the product has one, and writes the stock movement. */
async function moveWarehouse(tx, { companyId, warehouseId, productId, quantity, direction, reference, userId }) {
  const find = (where) => tx.inventory.findFirst({ where: { productId, ...where }, orderBy: { createdAt: 'asc' } });
  const row = (warehouseId && await find({ warehouseId })) || await find({ warehouse: { companyId } });
  if (!row) return;
  const change = direction === 'OUT' ? { decrement: quantity } : { increment: quantity };
  await tx.inventory.update({ where: { id: row.id }, data: { quantity: change, available: change } });
  await tx.stockMovement.create({
    data: {
      productId,
      warehouseId: row.warehouseId,
      type: direction === 'OUT' ? 'OUT' : 'RETURN',
      reason: direction === 'OUT' ? 'SALE' : 'RETURN',
      quantity,
      reference,
      userId: userId || null,
      isApproved: true,
    },
  });
}

/** Same product twice in a cart is one deduction; sorted so two registers never deadlock. */
function groupTracked(lines) {
  const groups = new Map();
  for (const line of lines) {
    if (!line.product || line.product.trackInventory === false || line.product.recipes?.length) continue;
    const key = `${line.product.id}:${line.variant?.id || ''}`;
    const group = groups.get(key) || { ...line, quantity: 0 };
    group.quantity += line.quantity;
    groups.set(key, group);
  }
  return [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, group]) => group);
}

/** Returns true when something went below zero. With `enforce` it throws instead. */
async function takeStock(tx, { companyId, lines, warehouseId, reference, userId, enforce }) {
  let oversold = false;
  const take = async (model, id, quantity, check, name) => {
    if (check && enforce) {
      // Checked and taken in one statement: two registers cannot both sell the last piece.
      const { count } = await model.updateMany({
        where: { id, stock: { gte: quantity } }, data: { stock: { decrement: quantity } },
      });
      if (!count) throw shortage(name);
      return;
    }
    const row = await model.update({
      where: { id }, data: { stock: { decrement: quantity } }, select: { stock: true },
    });
    if (check && row.stock < 0) oversold = true;
  };

  for (const { product, variant, quantity, name } of groupTracked(lines)) {
    const byVariant = Boolean(variant && variant.trackInventory !== false);
    if (byVariant) await take(tx.productVariant, variant.id, quantity, true, name);
    await take(tx.product, product.id, quantity, !byVariant, name);
    await moveWarehouse(tx, {
      companyId, warehouseId, productId: product.id, quantity, direction: 'OUT', reference, userId,
    });
  }

  for (const line of lines) {
    if (!line.product?.recipes?.length) continue;
    await recipeService.deductRecipeIngredients({
      companyId,
      warehouseId: warehouseId || null,
      orderNumber: reference,
      userId,
      tx,
      orderItems: [{
        productId: line.product.id,
        productName: line.name,
        quantity: line.quantity,
        selectedModifiers: line.modifiers,
      }],
    });
  }
  return oversold;
}

/** Returned goods go back on the shelf. Recipe items do not: the ingredients are gone. */
async function giveBackStock(tx, { companyId, orderItem, quantity, warehouseId, reference, userId }) {
  if (!orderItem.productId) return false;
  const product = await tx.product.findFirst({
    where: { id: orderItem.productId, companyId },
    include: { recipes: { where: { isActive: true }, select: { id: true } } },
  });
  if (!product || product.trackInventory === false || product.recipes.length) return false;
  if (orderItem.variantId) {
    await tx.productVariant.updateMany({
      where: { id: orderItem.variantId, trackInventory: true }, data: { stock: { increment: quantity } },
    });
  }
  await tx.product.update({ where: { id: product.id }, data: { stock: { increment: quantity } } });
  await moveWarehouse(tx, {
    companyId, warehouseId, productId: product.id, quantity, direction: 'IN', reference, userId,
  });
  return true;
}

module.exports = { takeStock, giveBackStock };
