/** The manager's report against a real Postgres. Same switches as posFlow.db.test.js. */
const url = process.env.POS_TEST_DATABASE_URL;
if (url && !/@(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error('POS_TEST_DATABASE_URL must be local');
const describeDb = url ? describe : describe.skip;

let mockPrisma;
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (run) => run(),
}));

const { randomUUID: id } = require('crypto');

describeDb('manager report', () => {
  let sales, returns, shifts, settings, reports;
  let companyId, sara, omar, one, two, shirt, belt;
  const day = (iso) => ({ from: `${iso}T00:00:00+02:00`, to: new Date(new Date(`${iso}T00:00:00+02:00`).getTime() + 86400000).toISOString() });
  const sell = (user, register, soldAt, body) => sales.createSale({
    companyId, user, canManage: true, body: { clientSaleId: id(), registerId: register.id, soldOffline: true, soldAt, ...body },
  });
  const report = (query) => reports.getReport(companyId, query);

  beforeAll(() => {
    const { PrismaClient } = require(process.env.POS_TEST_CLIENT || '../../prisma/generated/postgresql_v2');
    mockPrisma = new PrismaClient({ datasources: { db: { url } } });
    sales = require('../../services/pos/posSaleService');
    returns = require('../../services/pos/posReturnService');
    shifts = require('../../services/pos/posShiftService');
    settings = require('../../services/pos/posSettingsService');
    reports = require('../../services/pos/posReportService');
  });
  afterAll(() => mockPrisma.$disconnect());

  // Yesterday and the day before in Cairo, so that "today" is only what the test itself does.
  const back = (days) => new Date(Date.now() - days * 86400000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const yesterday = back(1);
  const before = back(2);

  beforeEach(async () => {
    const tag = id().slice(0, 8);
    companyId = (await mockPrisma.company.create({ data: { name: 'محل', email: `${tag}@t.test`, slug: tag } })).id;
    const user = (firstName) => mockPrisma.user.create({ data: { email: `${id()}@t.test`, password: 'x', firstName, lastName: 'ع', companyId } });
    [sara, omar] = [await user('سارة'), await user('عمر')];
    const register = (code) => mockPrisma.posRegister.create({ data: { companyId, name: code, code } });
    [one, two] = [await register('K1'), await register('K2')];
    const product = (data) => mockPrisma.product.create({ data: { companyId, stock: 100, ...data } });
    shirt = await product({ name: 'قميص', price: 100 });
    belt = await product({ name: 'حزام', price: 50 });
    await settings.updateSettings(companyId, { taxRate: 14 });
  });

  test('totals, payment methods, cashiers, products and hours add up', async () => {
    await sell(sara, one, `${yesterday}T10:15:00+02:00`, { cart: [{ productId: shirt.id, qty: 2 }], discount: 20, paymentMethod: 'CASH' });
    await sell(sara, one, `${yesterday}T10:45:00+02:00`, { cart: [{ productId: belt.id, qty: 1 }], payments: [{ method: 'CARD', amount: 57 }] });
    await sell(omar, two, `${yesterday}T23:59:00+02:00`, { cart: [{ productId: belt.id, qty: 2 }], paymentMethod: 'CASH' });
    await sell(omar, two, `${before}T23:59:59+02:00`, { cart: [{ productId: belt.id, qty: 5 }], paymentMethod: 'CASH' });

    const all = await report(day(yesterday));
    // 180 + 25.20, 57, 114
    expect(all.totals).toMatchObject({ salesCount: 3, subtotal: 350, discount: 20, tax: 46.2, total: 376.2, returned: 0, net: 376.2 });
    expect(all.methods).toEqual([{ method: 'CASH', sold: 319.2, returned: 0 }, { method: 'CARD', sold: 57, returned: 0 }]);
    expect(all.cashiers.map((row) => [row.name, row.count, row.total, row.discount])).toEqual([['سارة ع', 2, 262.2, 20], ['عمر ع', 1, 114, 0]]);
    expect(all.products.map((row) => [row.name, row.quantity, row.total])).toEqual([['قميص', 2, 200], ['حزام', 3, 150]]);
    expect(all.times).toEqual([{ label: '10:00', count: 2, total: 262.2 }, { label: '23:00', count: 1, total: 114 }]);

    expect((await report({ ...day(yesterday), registerId: two.id })).totals).toMatchObject({ salesCount: 1, total: 114 });
    const both = await report({ from: day(before).from, to: day(yesterday).to });
    expect(both.times.map((row) => [row.label, row.count])).toEqual([[before, 1], [yesterday, 3]]);
  });

  test('a return counts on the day the money went back, from the register that paid it', async () => {
    const { sale } = await sell(sara, one, `${yesterday}T12:00:00+02:00`, { cart: [{ productId: shirt.id, qty: 2 }], paymentMethod: 'CASH' });
    await shifts.openShift({ companyId, user: omar, body: { clientShiftId: id(), registerId: two.id, openingCash: 500 } });
    await returns.createReturn({
      companyId, user: omar, canManage: true,
      body: { clientReturnId: id(), saleId: sale.id, registerId: two.id, method: 'CASH', items: [{ orderItemId: sale.order.orderItems[0].id, quantity: 1 }] },
    });
    const then = await report(day(yesterday));
    expect(then.totals).toMatchObject({ total: 228, returned: 0, net: 228 });
    expect(then.products[0]).toMatchObject({ quantity: 2, returned: 1 });
    const now = { from: new Date(Date.now() - 3600000).toISOString(), to: new Date(Date.now() + 60000).toISOString() };
    const today = await report(now);
    expect(today.totals).toMatchObject({ salesCount: 0, total: 0, returnsCount: 1, returned: 114, net: -114 });
    expect(today.cashiers).toMatchObject([{ name: 'عمر ع', count: 0, returned: 114 }]);
    expect(today.shifts).toMatchObject([{ status: 'OPEN', register: { code: 'K2' } }]);
    expect((await report({ ...now, registerId: one.id })).totals.returned).toBe(0);
    expect((await report({ ...now, registerId: two.id })).totals.returned).toBe(114);
  });

  test('nothing leaks between companies, and a bad period is refused', async () => {
    await sell(sara, one, `${yesterday}T12:00:00+02:00`, { cart: [{ productId: shirt.id, qty: 1 }], paymentMethod: 'CASH' });
    const other = (await mockPrisma.company.create({ data: { name: 'ب', email: `${id()}@t.test`, slug: id() } })).id;
    const theirs = await reports.getReport(other, { ...day(yesterday), registerId: one.id });
    expect(theirs).toMatchObject({ totals: { salesCount: 0, net: 0 }, products: [], times: [], shifts: [], cashiers: [] });
    expect(await reports.recentSales(other, one.id)).toEqual([]);
    expect(await reports.recentSales(companyId, one.id)).toMatchObject([{ total: 114, items: '1 × قميص' }]);
    expect(await reports.recentSales(companyId, two.id)).toEqual([]);
    await expect(report({ from: 'x', to: 'y' })).rejects.toMatchObject({ code: 'INVALID_RANGE' });
    await expect(report({ from: '2026-01-01', to: '2026-12-01' })).rejects.toMatchObject({ code: 'RANGE_TOO_LONG' });
    await expect(report({ ...day(yesterday), registerId: "x' OR 1=1 --" })).resolves.toMatchObject({ totals: { salesCount: 0 }, products: [] });
  });
});
