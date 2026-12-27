/** Work done while a device was offline, arriving later. Same switches as posFlow.db.test.js. */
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

describeDb('work done offline', () => {
  let tabs, sync, sales, shifts, settings;
  let companyId, sender, sara, register, latte, water;
  const who = () => ({ companyId, user: sender, canManage: false });
  const line = (product, over = {}) => ({
    lineId: id(), productId: product.id, variantId: null, name: product.name, price: Number(product.price), modifiers: [], notes: '', categoryId: null, ...over,
  });
  const details = { tableName: 'طاولة 1', serviceType: 'DINE_IN' };
  const send = (tabId, body) => sync.syncTab({ ...who(), id: tabId, body: { opId: id(), baseVersion: 0, details, orderNo: 'B1-X1', ...body } });
  const open = async () => (await tabs.listTabs(companyId)).map((tab) => [tab.tableName, tab.lines.map((row) => [row.name, row.qty, row.sentQty])]);
  const sell = (body) => sales.createSale({
    ...who(), body: { clientSaleId: id(), registerId: register.id, soldOffline: true, soldAt: new Date(Date.now() - 60000).toISOString(), ...body },
  });

  beforeAll(() => {
    const { PrismaClient } = require(process.env.POS_TEST_CLIENT || '../../prisma/generated/postgresql_v2');
    mockPrisma = new PrismaClient({ datasources: { db: { url } } });
    tabs = require('../../services/pos/posTabService');
    sync = require('../../services/pos/posTabSync');
    sales = require('../../services/pos/posSaleService');
    shifts = require('../../services/pos/posShiftService');
    settings = require('../../services/pos/posSettingsService');
  });
  afterAll(() => mockPrisma.$disconnect());

  beforeEach(async () => {
    const tag = id().slice(0, 8);
    companyId = (await mockPrisma.company.create({ data: { name: 'كافيه', email: `${tag}@t.test`, slug: tag } })).id;
    sender = { id: `other-${tag}`, name: 'منى' };
    sara = await mockPrisma.user.create({ data: { email: `sara-${tag}@t.test`, password: 'x', firstName: 'سارة', lastName: 'علي', companyId } });
    register = await mockPrisma.posRegister.create({ data: { companyId, name: 'بار', code: 'B1', mode: 'CAFE' } });
    const product = (data) => mockPrisma.product.create({ data: { companyId, stock: 10, ...data } });
    latte = await product({ name: 'لاتيه', price: 60 });
    water = await product({ name: 'مياه', price: 10 });
  });

  test('a whole shift made offline arrives in order, under the name of who worked it', async () => {
    const clientShiftId = id();
    const openedAt = new Date(Date.now() - 3600000).toISOString();
    const body = { clientShiftId, registerId: register.id, openingCash: 100, openedOffline: true, openedAt, cashierId: sara.id };
    await shifts.openShift({ ...who(), body });
    await shifts.openShift({ ...who(), body });
    const { sale } = await sell({ clientShiftId, cashierId: sara.id, cart: [{ productId: water.id, qty: 2, price: 10 }], paymentMethod: 'CASH', orderNo: 'B1-X7' });
    expect(sale).toMatchObject({ cashierId: sara.id, orderNo: 'B1-X7', kitchenTicket: null, soldOffline: true, reviewReasons: [] });
    expect(JSON.parse(sale.order.metadata)).toMatchObject({ cashierId: sara.id, syncedBy: sender.id });
    const move = { clientMovementId: id(), type: 'OUT', amount: 5, reason: 'x', offline: true, happenedAt: openedAt, cashierId: sara.id };
    await shifts.addCashMovement({ ...who(), shiftId: clientShiftId, body: move });
    await shifts.addCashMovement({ ...who(), shiftId: clientShiftId, body: move });
    const closedAt = new Date(Date.now() - 1000).toISOString();
    const closed = await shifts.closeShift({ ...who(), shiftId: clientShiftId, body: { countedCash: 115, closedOffline: true, closedAt, cashierId: sara.id } });
    expect(closed).toMatchObject({ status: 'CLOSED', cashierName: 'سارة علي', cashierId: sara.id });
    expect([closed.openedAt, closed.closedAt].map((date) => date.toISOString())).toEqual([openedAt, closedAt]);
    expect([closed.expectedCash, closed.difference].map(Number)).toEqual([115, 0]);
  });

  test('naming a manager from another session gives nobody a manager\'s rights', async () => {
    await settings.updateSettings(companyId, { maxCashierDiscountPercent: 5 });
    const { sale } = await sell({ cashierId: sara.id, cart: [{ productId: water.id, qty: 1, price: 1 }], discount: 1 });
    expect([...sale.reviewReasons].sort()).toEqual(['DISCOUNT_LIMIT', 'NO_SHIFT', 'PRICE_DIFFERS']);
    const stranger = await mockPrisma.user.create({ data: { email: `${id()}@t.test`, password: 'x', firstName: 'غ', lastName: 'غ' } });
    expect((await sell({ cashierId: stranger.id, cart: [{ productId: water.id, qty: 1 }] })).sale.cashierId).toBe(sender.id);
  });

  test('a sale from a register switched off meanwhile is still recorded', async () => {
    await mockPrisma.posRegister.update({ where: { id: register.id }, data: { isActive: false } });
    expect((await sell({ cart: [{ productId: water.id, qty: 1 }] })).sale.registerId).toBe(register.id);
  });

  test('an order made offline appears once, however often it is sent', async () => {
    const tabId = id();
    const body = { opId: id(), changes: [{ line: line(latte), qty: 2, sent: 2 }, { line: line(water), qty: 1, sent: 0 }] };
    const results = await Promise.all([1, 2, 3, 4].map(() => send(tabId, body)));
    expect(new Set(results.map((row) => row.tab.version)).size).toBe(1);
    expect(await open()).toEqual([['طاولة 1', [['لاتيه', 2, 2], ['مياه', 1, 0]]]]);
    expect(results[0].tab).toMatchObject({ orderNo: 'B1-X1', lines: [{ priced: true }, { priced: true }] });
  });

  test('two devices, one offline: their changes add up', async () => {
    const tabId = id();
    const latteLine = line(latte);
    const first = await send(tabId, { changes: [{ line: latteLine, qty: 2, sent: 2 }] });
    // Online meanwhile: one more latte, and moved to another table.
    await tabs.saveTab({ ...who(), id: tabId, body: { registerId: register.id, version: first.tab.version, serviceType: 'DINE_IN', tableName: 'تراس', lines: [{ ...first.tab.lines[0], qty: 3 }] } });
    const late = await send(tabId, { baseVersion: first.tab.version, changes: [{ line: latteLine, qty: 1, sent: 1 }, { line: line(water), qty: 1, sent: 1 }] });
    expect(late.merged).toBe(true);
    expect(await open()).toEqual([['تراس', [['لاتيه', 4, 3], ['مياه', 1, 1]]]]);
    expect((await send(tabId, { baseVersion: late.tab.version, changes: [{ line: latteLine, qty: 1, sent: 0 }] })).merged).toBe(false);
  });

  test('the same table opened on both sides keeps both orders', async () => {
    await send(id(), { changes: [{ line: line(latte), qty: 1, sent: 1 }] });
    await send(id(), { changes: [{ line: line(water), qty: 1, sent: 1 }] });
    expect(await open()).toHaveLength(2);
  });

  test('taking back something sent always leaves a record', async () => {
    const tabId = id();
    const [a, b] = [line(latte), line(water)];
    await send(tabId, { changes: [{ line: a, qty: 2, sent: 2 }, { line: b, qty: 1, sent: 1 }] });
    await send(tabId, { changes: [{ line: a, qty: -1, sent: -1 }, { line: b, qty: -1, sent: -1 }], voids: [{ lineId: a.lineId, reason: 'بارد' }], cashierId: sara.id });
    const voids = await mockPrisma.posVoid.findMany({ where: { companyId }, orderBy: { amount: 'desc' } });
    expect(voids.map((row) => [row.name, row.quantity, Number(row.amount), row.reason, row.userId])).toEqual([
      ['لاتيه', 1, 60, 'بارد', sara.id], ['مياه', 1, 10, 'من غير سبب (من غير نت)', sara.id],
    ]);
    await send(tabId, { changes: [{ line: a, qty: -1, sent: -1 }] });
    expect(await open()).toEqual([]);
  });

  test('a price that is not ours is not trusted when the order is paid', async () => {
    const tabId = id();
    const { tab } = await send(tabId, { changes: [{ line: line(latte, { price: 1 }), qty: 1, sent: 1 }] });
    expect(tab.lines[0]).toMatchObject({ price: 1, priced: false });
    await expect(sales.createSale({ ...who(), body: { clientSaleId: id(), tab: { id: tabId, version: tab.version, lines: [{ lineId: tab.lines[0].lineId, qty: 1 }] } } }))
      .rejects.toMatchObject({ code: 'TAB_CHANGED' });
  });

  test('paid offline: the order shrinks once, then closes; what is missing is flagged', async () => {
    const tabId = id();
    const latteLine = line(latte);
    await send(tabId, { changes: [{ line: latteLine, qty: 3, sent: 3 }] });
    const pay = (clientSaleId, qty) => sell({
      clientSaleId, serviceType: 'DINE_IN', tableName: 'طاولة 1', orderNo: 'B1-X1', cart: [{ productId: latte.id, qty, price: 60 }], tab: { id: tabId, version: 1, lines: [{ lineId: latteLine.lineId, qty }] },
    });
    const first = id();
    const { sale } = await pay(first, 1);
    expect(sale).toMatchObject({ tableName: 'طاولة 1', orderNo: 'B1-X1', serviceType: 'DINE_IN' });
    expect((await pay(first, 1)).duplicate).toBe(true);
    expect(await open()).toEqual([['طاولة 1', [['لاتيه', 2, 2]]]]);
    expect((await pay(id(), 2)).sale.reviewReasons).toEqual(['NO_SHIFT']);
    expect(await open()).toEqual([]);
    expect([...(await pay(id(), 1)).sale.reviewReasons].sort()).toEqual(['NO_SHIFT', 'ORDER_DIFFERS']);
    // Added on another device after it was paid here: owed again.
    await send(tabId, { baseVersion: 99, changes: [{ line: line(water), qty: 1, sent: 1 }] });
    expect(await open()).toEqual([['طاولة 1', [['مياه', 1, 1]]]]);
  });

  test('an online save whose answer was lost is not added a second time', async () => {
    const tabId = id();
    const opId = id();
    const row = line(latte);
    await tabs.saveTab({ ...who(), id: tabId, body: { opId, registerId: register.id, version: 0, ...details, lines: [{ ...row, qty: 2, modifierIds: [] }] } });
    const again = await send(tabId, { opId, changes: [{ line: row, qty: 2, sent: 0 }] });
    expect(again.tab.lines[0].qty).toBe(2);
  });

  test('another company cannot reach this order', async () => {
    const tabId = id();
    await send(tabId, { changes: [{ line: line(latte), qty: 1, sent: 1 }] });
    const other = (await mockPrisma.company.create({ data: { name: 'ب', email: `${id()}@t.test`, slug: id() } })).id;
    await expect(sync.syncTab({ companyId: other, user: sender, id: tabId, body: { opId: id(), details, changes: [{ line: line(water), qty: 1, sent: 1 }] } })).rejects.toBeTruthy();
    expect(await open()).toEqual([['طاولة 1', [['لاتيه', 1, 1]]]]);
  });
});
