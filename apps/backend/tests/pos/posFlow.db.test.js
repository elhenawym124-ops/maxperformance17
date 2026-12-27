/**
 * The cashier against a real Postgres, because locks and unique keys are the point.
 * Skipped unless POS_TEST_DATABASE_URL names an empty local database with the schema:
 *   prisma migrate diff --from-empty --to-schema-datamodel prisma/schema --script | psql ...
 */
const url = process.env.POS_TEST_DATABASE_URL;
if (url && !/@(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error('POS_TEST_DATABASE_URL must be local');
const describeDb = url ? describe : describe.skip;

let mockPrisma;
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (run) => run(),
}));

const { randomUUID } = require('crypto');

describeDb('cashier flow', () => {
  let settings, sales, shifts, returns, catalog;
  let companyId, user, shirt, large, register;
  const cashier = (over = {}) => ({ companyId, user, canManage: false, ...over });
  const sell = (body, over) => sales.createSale({
    ...cashier(over), body: { clientSaleId: randomUUID(), payments: undefined, ...body },
  });
  const stockOf = async (id) => (await mockPrisma.product.findUnique({ where: { id } })).stock;
  const product = (data) => mockPrisma.product.create({ data: { companyId, name: 'صنف', price: 100, stock: 10, ...data } });
  const open = (over = {}) => shifts.openShift({
    ...cashier(), body: { clientShiftId: randomUUID(), registerId: register.id, openingCash: 200, ...over },
  });

  beforeAll(() => {
    const { PrismaClient } = require(process.env.POS_TEST_CLIENT || '../../prisma/generated/postgresql_v2');
    mockPrisma = new PrismaClient({ datasources: { db: { url } } });
    settings = require('../../services/pos/posSettingsService');
    sales = require('../../services/pos/posSaleService');
    shifts = require('../../services/pos/posShiftService');
    returns = require('../../services/pos/posReturnService');
    catalog = require('../../services/pos/posCatalogService');
  });
  afterAll(() => mockPrisma.$disconnect());

  beforeEach(async () => {
    const tag = randomUUID().slice(0, 8);
    const company = await mockPrisma.company.create({ data: { name: 'محل', email: `${tag}@t.test`, slug: tag } });
    companyId = company.id;
    user = { id: `user-${tag}`, name: 'سارة' };
    shirt = await product({ name: 'قميص', price: 100, stock: 5, sku: 'SH' });
    large = await mockPrisma.productVariant.create({
      data: { productId: shirt.id, name: 'L', type: 'size', sku: 'SH-L', barcode: '622001', price: 120, stock: 2 },
    });
    register = await settings.saveRegister(companyId, null, { name: 'كاشير 1', code: 'k1' });
  });

  test('new company sells without tax; one that sold before keeps 14%', async () => {
    expect(Number((await settings.getSettings(companyId)).taxRate)).toBe(0);
    const { sale } = await sell({ cart: [{ productId: shirt.id, qty: 1 }], paymentMethod: 'CASH' });
    expect(Number(sale.total)).toBe(100);

    await mockPrisma.posSettings.delete({ where: { companyId } });
    expect(Number((await settings.getSettings(companyId)).taxRate)).toBe(14);
  });

  test('a page opened before this version still charges the 14% it shows', async () => {
    const { sale } = await sell({ clientSaleId: undefined, cart: [{ id: shirt.id, qty: 1, price: 100 }], paymentMethod: 'CASH' });
    expect(Number(sale.total)).toBe(114);
  });

  test('card and split payments are saved', async () => {
    const card = await sell({ cart: [{ productId: shirt.id, qty: 1 }], paymentMethod: 'CARD' });
    expect(card.sale.order.paymentMethod).toBe('CREDIT_CARD');
    const split = await sell({
      cart: [{ productId: shirt.id, qty: 1 }], paymentMethod: 'SPLIT', splitDetails: { cash: 40, card: 60 },
    });
    expect(split.sale.payments.map((row) => [row.method, Number(row.amount)]).sort()).toEqual([['CARD', 60], ['CASH', 40]]);
    await expect(sell({ cart: [{ productId: shirt.id, qty: 1 }], payments: [{ method: 'CASH', amount: 50 }] }))
      .rejects.toMatchObject({ code: 'PAYMENT_MISMATCH' });
  });

  test('the price comes from the database unless a manager changes it', async () => {
    const cart = [{ productId: shirt.id, qty: 1, price: 1 }];
    await expect(sell({ cart })).rejects.toMatchObject({ code: 'PRICE_CHANGED', details: { price: 100 } });
    const { sale } = await sell({ cart }, { canManage: true });
    expect(Number(sale.total)).toBe(1);
  });

  test.each([0, -3, 1.5, 'x'])('quantity %p is refused', async (qty) => {
    await expect(sell({ cart: [{ productId: shirt.id, qty }] })).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
  });

  test('another company cannot sell this product, use this register or return this sale', async () => {
    const other = await mockPrisma.company.create({ data: { name: 'ب', email: `${randomUUID()}@t.test`, slug: randomUUID() } });
    const { sale } = await sell({ cart: [{ productId: shirt.id, qty: 1 }] });
    await expect(sell({ cart: [{ productId: shirt.id, qty: 1 }] }, { companyId: other.id }))
      .rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' });
    await expect(settings.getRegister(other.id, register.id)).rejects.toMatchObject({ code: 'REGISTER_NOT_FOUND' });
    await expect(returns.createReturn({
      ...cashier({ companyId: other.id, canManage: true }),
      body: { clientReturnId: randomUUID(), saleId: sale.id, items: [{ orderItemId: sale.order.orderItems[0].id, quantity: 1 }] },
    })).rejects.toMatchObject({ code: 'SALE_NOT_FOUND' });
  });

  test('a size sells at its own price and leaves both stocks right', async () => {
    const warehouse = await mockPrisma.warehouse.create({ data: { companyId, name: 'م' } });
    await mockPrisma.inventory.create({ data: { productId: shirt.id, warehouseId: warehouse.id, quantity: 5, available: 5 } });
    const { sale } = await sell({ cart: [{ productId: shirt.id, variantId: large.id, qty: 2 }] });
    expect(Number(sale.total)).toBe(240);
    expect(sale.order.orderItems[0]).toMatchObject({ variantId: large.id, productSize: 'L' });
    expect((await mockPrisma.productVariant.findUnique({ where: { id: large.id } })).stock).toBe(0);
    expect(await stockOf(shirt.id)).toBe(3);
    expect(await mockPrisma.stockMovement.count({ where: { productId: shirt.id, reason: 'SALE' } })).toBe(1);
    await expect(sell({ cart: [{ productId: shirt.id, variantId: large.id, qty: 1 }] }))
      .rejects.toMatchObject({ code: 'OUT_OF_STOCK' });
  });

  test('ten registers selling the last five pieces: five succeed, stock ends at zero', async () => {
    await settings.getSettings(companyId);
    await sell({ cart: [{ productId: (await product({ trackInventory: false })).id, qty: 1 }] }); // makes the walk-in customer
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => sell({ cart: [{ productId: shirt.id, qty: 1 }] })),
    );
    const failures = results.filter((row) => row.status === 'rejected').map((row) => row.reason.code);
    expect(failures).toEqual(Array(5).fill('OUT_OF_STOCK'));
    expect(await stockOf(shirt.id)).toBe(0);
  });

  test('the same sale sent five times at once is recorded once', async () => {
    const clientSaleId = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => sell({ clientSaleId, cart: [{ productId: shirt.id, qty: 1 }] })),
    );
    expect(new Set(results.map((row) => row.sale.id)).size).toBe(1);
    expect(results.filter((row) => !row.duplicate)).toHaveLength(1);
    expect(await stockOf(shirt.id)).toBe(4);
  });

  test('an offline sale is always recorded, and says what a manager should check', async () => {
    const soldAt = new Date(Date.now() - 3600000).toISOString();
    const { sale } = await sell({
      soldOffline: true, soldAt, registerId: register.id, receiptNumber: 'K1-261227-0001', taxRate: 14,
      cart: [{ productId: shirt.id, qty: 7, price: 90 }, { productId: 'deleted-one', name: 'قديم', qty: 1, price: 10 }],
      total: 729.6, payments: [{ method: 'CASH', amount: 729.6 }],
    });
    expect(Number(sale.total)).toBe(729.6);
    expect(sale.receiptNumber).toBe('K1-261227-0001');
    expect(sale.order.createdAt.toISOString()).toBe(soldAt);
    expect([...sale.reviewReasons].sort()).toEqual(['NO_SHIFT', 'OVERSOLD', 'PRICE_DIFFERS', 'PRODUCT_MISSING']);
    expect(await stockOf(shirt.id)).toBe(-2);
    expect(await sales.listSalesToReview(companyId)).toHaveLength(1);
    await sales.markReviewed(companyId, sale.id, user.id);
    expect(await sales.listSalesToReview(companyId)).toHaveLength(0);
  });

  test('two sales with the same printed number are both kept', async () => {
    const body = { soldOffline: true, soldAt: new Date().toISOString(), registerId: register.id, receiptNumber: 'K1-1' };
    const a = await sell({ ...body, cart: [{ productId: shirt.id, qty: 1 }] });
    const b = await sell({ ...body, cart: [{ productId: shirt.id, qty: 1 }] });
    expect(b.sale.id).not.toBe(a.sale.id);
    expect(b.sale.receiptNumber).toBe('K1-1');
    expect(await stockOf(shirt.id)).toBe(3);
  });

  test('discount over the cashier limit needs a manager', async () => {
    await settings.updateSettings(companyId, { maxCashierDiscountPercent: 10 });
    const body = { cart: [{ productId: shirt.id, qty: 1 }], discount: 11 };
    await expect(sell(body)).rejects.toMatchObject({ code: 'DISCOUNT_LIMIT' });
    expect(Number((await sell(body, { canManage: true })).sale.order.discount)).toBe(11);
    expect(Number((await sell({ ...body, discount: 10 })).sale.total)).toBe(90);
  });

  test('one open shift per register, and a register sale needs one', async () => {
    const body = { registerId: register.id, cart: [{ productId: shirt.id, qty: 1 }] };
    await expect(sell(body)).rejects.toMatchObject({ code: 'SHIFT_REQUIRED' });
    const opened = await Promise.allSettled([open(), open(), open()]);
    expect(opened.filter((row) => row.status === 'fulfilled')).toHaveLength(1);
    await expect(open()).rejects.toMatchObject({ code: 'SHIFT_ALREADY_OPEN' });
    expect((await sell(body)).sale.shiftId).toBe(opened.find((row) => row.status === 'fulfilled').value.id);
  });

  test('closing a shift counts the drawer and posts to the treasury once', async () => {
    const treasury = await mockPrisma.treasuryAccount.create({ data: { companyId, name: 'خزنة', balance: 1000 } });
    await settings.updateSettings(companyId, { treasuryAccountId: treasury.id });
    const shift = await open();
    await sell({ registerId: register.id, cart: [{ productId: shirt.id, qty: 2 }], paymentMethod: 'CASH' });
    const card = await sell({ registerId: register.id, cart: [{ productId: shirt.id, qty: 1 }], paymentMethod: 'CARD' });
    const clientMovementId = randomUUID();
    for (let i = 0; i < 2; i += 1) {
      await shifts.addCashMovement({
        ...cashier(), shiftId: shift.id, body: { clientMovementId, type: 'OUT', amount: 30, reason: 'شاي' },
      });
    }
    await returns.createReturn({
      ...cashier({ canManage: true }),
      body: {
        clientReturnId: randomUUID(), saleId: card.sale.id, registerId: register.id, method: 'CASH',
        items: [{ orderItemId: card.sale.order.orderItems[0].id, quantity: 1 }],
      },
    });
    await expect(shifts.closeShift({
      ...cashier({ user: { id: 'someone-else' } }), shiftId: shift.id, body: { countedCash: 1 },
    })).rejects.toMatchObject({ code: 'NOT_YOUR_SHIFT' });

    const close = () => shifts.closeShift({ ...cashier(), shiftId: shift.id, body: { countedCash: 265 } });
    const [closed] = await Promise.all([close(), close()]);
    expect(closed.status).toBe('CLOSED');
    const saved = await shifts.getShift(companyId, shift.id);
    // 200 opening + 200 cash sales - 30 out - 100 refunded
    expect([saved.expectedCash, saved.countedCash, saved.difference].map(Number)).toEqual([270, 265, -5]);
    expect(saved.totals).toMatchObject({ salesCount: 2, payments: { CASH: 200, CARD: 100 }, refunds: { CASH: 100 } });
    expect(Number((await mockPrisma.treasuryAccount.findUnique({ where: { id: treasury.id } })).balance)).toBe(1065);
    expect(await mockPrisma.treasuryTransaction.count({ where: { companyId } })).toBe(1);
    await open();
  });

  test('sales racing with the close are either in its totals or refused', async () => {
    const shift = await open();
    const big = await product({ stock: 100 });
    const jobs = Array.from({ length: 8 }, () => sell({ registerId: register.id, clientShiftId: shift.clientShiftId, cart: [{ productId: big.id, qty: 1 }] }));
    jobs.splice(4, 0, shifts.closeShift({ ...cashier(), shiftId: shift.id, body: { countedCash: 0 } }));
    const results = await Promise.allSettled(jobs);
    const refused = results.filter((row) => row.status === 'rejected');
    refused.forEach((row) => expect(['SHIFT_CLOSED', 'SHIFT_REQUIRED']).toContain(row.reason.code));
    const saved = await shifts.getShift(companyId, shift.id);
    expect(saved.totals.salesCount).toBe(8 - refused.length);
    expect(await mockPrisma.posSale.count({ where: { shiftId: shift.id } })).toBe(saved.totals.salesCount);
  });

  test('returns give back what was paid, never more, and restock', async () => {
    await settings.updateSettings(companyId, { taxRate: 14 });
    const { sale } = await sell({ cart: [{ productId: shirt.id, qty: 3 }], discount: 10 });
    const item = sale.order.orderItems[0];
    const giveBack = (quantity, over = { canManage: true }) => returns.createReturn({
      ...cashier(over), body: { clientReturnId: randomUUID(), saleId: sale.id, items: [{ orderItemId: item.id, quantity }] },
    });
    await expect(giveBack(1, {})).rejects.toMatchObject({ code: 'RETURN_NOT_ALLOWED' });
    const first = await giveBack(1);
    expect((await mockPrisma.order.findUnique({ where: { id: sale.orderId } })).status).toBe('DELIVERED');
    const rest = await Promise.allSettled([giveBack(2), giveBack(2)]);
    const second = rest.filter((row) => row.status === 'fulfilled');
    expect(second).toHaveLength(1);
    expect(rest.find((row) => row.status === 'rejected').reason.code).toBe('ALREADY_RETURNED');
    expect(Number(first.record.amount) + Number(second[0].value.record.amount)).toBeCloseTo(Number(sale.total), 2);
    expect((await mockPrisma.order.findUnique({ where: { id: sale.orderId } })).status).toBe('RETURNED');
    expect(await stockOf(shirt.id)).toBe(5);
  });

  test('a cafe drink uses its ingredients, charges its extras and is not restocked', async () => {
    const milk = await product({ name: 'لبن', stock: 1000 });
    const almond = await product({ name: 'لبن لوز', stock: 500 });
    const latte = await product({ name: 'لاتيه', price: 60, stock: 0, categoryId: null });
    await mockPrisma.recipe.create({
      data: { companyId, productId: latte.id, name: 'لاتيه', ingredients: { create: [{ rawProductId: milk.id, quantity: 200, unit: 'ML' }] } },
    });
    const group = await mockPrisma.productModifierGroup.create({
      data: {
        companyId, name: 'نوع اللبن', productIds: [latte.id],
        options: { create: [{ name: 'لوز', additionalPrice: 15, rawProductId: almond.id, rawQuantity: 50 }] },
      },
      include: { options: true },
    });
    const selectedModifiers = [{ id: group.options[0].id, additionalPrice: 0 }];
    const { sale } = await sell({ serviceType: 'DINE_IN', cart: [{ productId: latte.id, qty: 2, selectedModifiers }] });
    expect(Number(sale.total)).toBe(150);
    expect(await stockOf(milk.id)).toBe(600);
    expect(await stockOf(almond.id)).toBe(400);
    await expect(sell({ cart: [{ productId: shirt.id, qty: 1, selectedModifiers }] }))
      .rejects.toMatchObject({ code: 'MODIFIER_NOT_FOUND' });
    await returns.createReturn({
      ...cashier({ canManage: true }),
      body: { clientReturnId: randomUUID(), saleId: sale.id, items: [{ orderItemId: sale.order.orderItems[0].id, quantity: 2 }] },
    });
    expect(await stockOf(milk.id)).toBe(600);
  });

  test('restaurant mode needs the restaurant app', async () => {
    await expect(settings.saveRegister(companyId, null, { name: 'بار', code: 'B1', mode: 'CAFE' }))
      .rejects.toMatchObject({ code: 'MODE_NOT_AVAILABLE' });
    expect(await catalog.getBootstrap(companyId, register.id)).toMatchObject({ mode: 'RETAIL', modes: ['RETAIL'] });

    const app = await mockPrisma.marketplaceApp.upsert({
      where: { slug: 'cafe-restaurant-pro' }, update: {},
      create: { slug: 'cafe-restaurant-pro', name: 'كافيه', description: '-', category: 'ECOMMERCE', pricingModel: 'FREE', monthlyPrice: 0, yearlyPrice: 0 },
    });
    await mockPrisma.companyApp.create({ data: { companyId, appId: app.id, status: 'ACTIVE' } });
    const bar = await settings.saveRegister(companyId, null, { name: 'بار', code: 'B1' });
    expect(bar.mode).toBe('CAFE');
    expect(await catalog.getBootstrap(companyId, bar.id)).toMatchObject({ mode: 'CAFE', modes: ['CAFE', 'RETAIL'] });
    expect(await catalog.getBootstrap(companyId, register.id)).toMatchObject({ mode: 'RETAIL' });
    await expect(settings.saveRegister(companyId, null, { name: 'x', code: 'B1' })).rejects.toMatchObject({ code: 'CODE_TAKEN' });
  });

  test('the catalogue pages, hides costs and reports what changed or left', async () => {
    await mockPrisma.product.createMany({
      data: Array.from({ length: 520 }, (_, i) => ({ companyId, name: `ص${i}`, price: 5, cost: 3, sku: `S${i}` })),
    });
    const first = await catalog.getCatalog(companyId);
    const second = await catalog.getCatalog(companyId, { cursor: first.nextCursor });
    const all = [...first.products, ...second.products];
    expect(new Set(all.map((row) => row.id)).size).toBe(521);
    expect(second.nextCursor).toBeNull();
    expect(all.some((row) => 'cost' in row)).toBe(false);
    expect(all.find((row) => row.id === shirt.id).variants[0]).toMatchObject({ barcode: '622001', price: 120 });

    await new Promise((resolve) => setTimeout(resolve, 20));
    const since = new Date().toISOString();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await mockPrisma.productVariant.update({ where: { id: large.id }, data: { stock: 9 } });
    await mockPrisma.product.update({ where: { id: all[3].id === shirt.id ? all[4].id : all[3].id }, data: { isActive: false } });
    const changed = await catalog.getCatalog(companyId, { since });
    expect(changed.products.map((row) => row.removed).sort()).toEqual([false, true]);
  });
});
