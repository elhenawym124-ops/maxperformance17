const { getSharedPrismaClient } = require('../sharedDatabase');
const { getSettings, getModes, listRegisters } = require('./posSettingsService');

const PAGE_SIZE = 500;

/** Everything the program needs before the first sale; `mode` decides which screen opens. */
async function getBootstrap(companyId, registerId, canManage = false) {
  const prisma = getSharedPrismaClient();
  const [company, settings, modes, registers] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { id: true, name: true, logo: true, currency: true } }),
    getSettings(companyId),
    getModes(companyId),
    listRegisters(companyId),
  ]);
  const treasuryAccounts = canManage
    ? await prisma.treasuryAccount.findMany({
      where: { companyId, isActive: true }, select: { id: true, name: true }, orderBy: { createdAt: 'asc' },
    })
    : [];
  const active = registers.filter((row) => row.isActive);
  const register = active.find((row) => row.id === registerId) || null;
  if (register) {
    await prisma.posRegister.update({ where: { id: register.id }, data: { lastSeenAt: new Date() } });
  }
  const modifierGroups = modes.includes('CAFE')
    ? await prisma.productModifierGroup.findMany({
      where: { companyId, isActive: true },
      include: { options: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } } },
      orderBy: { sortOrder: 'asc' },
    })
    : [];
  // The restaurant app may have ended after the register was set up.
  const mode = register && modes.includes(register.mode) ? register.mode : modes[0];
  return {
    company, settings, modes, mode, registers: active, register, modifierGroups, canManage, treasuryAccounts, serverTime: new Date(),
  };
}

/**
 * Products in pages of 500 by id. With `since`, only what changed, including products to
 * drop from the device. Costs are never sent to a cashier's machine.
 */
async function getCatalog(companyId, { cursor, since } = {}) {
  const changedAfter = since ? new Date(since) : null;
  const incremental = changedAfter && !Number.isNaN(changedAfter.getTime());
  const serverTime = new Date();
  const products = await getSharedPrismaClient().product.findMany({
    where: {
      companyId,
      ...(cursor ? { id: { gt: String(cursor) } } : {}),
      ...(incremental
        ? { OR: [{ updatedAt: { gt: changedAfter } }, { productVariants: { some: { updatedAt: { gt: changedAfter } } } }] }
        : { deletedAt: null, isActive: true }),
    },
    orderBy: { id: 'asc' },
    take: PAGE_SIZE + 1,
    select: {
      id: true, name: true, sku: true, barcode: true, price: true, stock: true, trackInventory: true,
      mainImage: true, images: true, isActive: true, deletedAt: true,
      category: { select: { id: true, name: true } },
      productVariants: {
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        select: { id: true, name: true, type: true, sku: true, barcode: true, price: true, stock: true, trackInventory: true },
      },
      recipes: { where: { isActive: true }, select: { id: true } },
    },
  });
  const page = products.slice(0, PAGE_SIZE);
  return {
    products: page.map(({ recipes, deletedAt, isActive, productVariants, price, ...product }) => ({
      ...product,
      price: Number(price),
      removed: Boolean(deletedAt) || !isActive,
      // A recipe is made to order: its own stock number means nothing.
      trackInventory: product.trackInventory && !recipes.length,
      variants: productVariants.map((row) => ({ ...row, price: row.price == null ? null : Number(row.price) })),
    })),
    nextCursor: products.length > PAGE_SIZE ? page[page.length - 1].id : null,
    serverTime,
  };
}

module.exports = { getBootstrap, getCatalog };
