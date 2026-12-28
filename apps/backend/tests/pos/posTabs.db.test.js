/** Restaurant orders against a real Postgres. Same switches as posFlow.db.test.js. */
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

describeDb('restaurant orders', () => {
  let tabs, sales, settings, shifts, web;
  let companyId, user, register, latte, water, milk, oat, category;
  const line = (product, qty = 1, over = {}) => ({ lineId: randomUUID(), productId: product.id, qty, ...over });
  const save = (id, body, over = {}) => tabs.saveTab({
    companyId, user, canManage: false, id, body: { registerId: register.id, tableName: 'طاولة 1', serviceType: 'DINE_IN', ...body }, ...over,
  });
  const newId = () => randomUUID();
  const pay = (tab, over = {}) => sales.createSale({
    companyId, user, canManage: false,
    body: {
      clientSaleId: randomUUID(), registerId: register.id,
      tab: { id: tab.id, version: tab.version, lines: tab.lines.map(({ lineId, qty }) => ({ lineId, qty })) }, ...over,
    },
  });
  const stockOf = async (product) => (await mockPrisma.product.findUnique({ where: { id: product.id } })).stock;
  const product = (data) => mockPrisma.product.create({ data: { companyId, price: 50, stock: 100, ...data } });

  beforeAll(() => {
    const { PrismaClient } = require(process.env.POS_TEST_CLIENT || '../../prisma/generated/postgresql_v2');
    mockPrisma = new PrismaClient({ datasources: { db: { url } } });
    tabs = require('../../services/pos/posTabService');
    sales = require('../../services/pos/posSaleService');
    settings = require('../../services/pos/posSettingsService');
    shifts = require('../../services/pos/posShiftService');
    web = require('../../services/cafeTableService');
  });
  afterAll(() => mockPrisma.$disconnect());

  beforeEach(async () => {
    const tag = randomUUID().slice(0, 8);
    companyId = (await mockPrisma.company.create({ data: { name: 'كافيه', email: `${tag}@t.test`, slug: tag } })).id;
    user = { id: `u-${tag}`, name: 'كريم' };
    register = await mockPrisma.posRegister.create({ data: { companyId, name: 'بار', code: 'B1', mode: 'CAFE' } });
    await shifts.openShift({ companyId, user, body: { clientShiftId: randomUUID(), registerId: register.id, openingCash: 0 } });
    category = await mockPrisma.category.create({ data: { companyId, name: 'مشروبات' } });
    milk = await product({ name: 'لبن', stock: 1000 });
    latte = await product({ name: 'لاتيه', price: 60, stock: 0, categoryId: category.id });
    water = await product({ name: 'مياه', price: 10, stock: 5 });
    await mockPrisma.recipe.create({
      data: { companyId, productId: latte.id, name: 'لاتيه', ingredients: { create: [{ rawProductId: milk.id, quantity: 200, unit: 'ML' }] } },
    });
    const group = await mockPrisma.productModifierGroup.create({
      data: { companyId, name: 'اللبن', categoryIds: [category.id], options: { create: [{ name: 'شوفان', additionalPrice: 15 }] } },
      include: { options: true },
    });
    [oat] = group.options;
  });

  test('the kitchen gets only what is new, and the same send twice gets the same ticket', async () => {
    const id = newId();
    const first = line(latte, 2, { modifierIds: [oat.id], notes: 'سخن' });
    const ticketId = newId();
    const a = await save(id, { version: 0, lines: [first], ticketId });
    expect(a.ticket).toMatchObject({ orderNo: 'B1-1', tableName: 'طاولة 1', lines: [{ name: 'لاتيه', qty: 2, modifiers: ['شوفان'], notes: 'سخن', categoryId: category.id }] });
    expect(a.tab.lines[0]).toMatchObject({ price: 75, sentQty: 2 });
    expect((await save(id, { version: 0, lines: [first], ticketId })).ticket).toEqual(a.ticket);

    const b = await save(id, { version: a.tab.version, lines: [{ ...first, qty: 3 }, line(water)], ticketId: newId() });
    expect(b.ticket.lines.map((row) => [row.name, row.qty])).toEqual([['لاتيه', 1], ['مياه', 1]]);
    const c = await save(id, { version: b.tab.version, lines: b.tab.lines, ticketId: newId() });
    expect(c.ticket).toBeNull();
    expect(c.tab.orderNo).toBe('B1-1');
  });

  test('two devices on one table: the second is told, and nothing is overwritten', async () => {
    const id = newId();
    const a = await save(id, { version: 0, lines: [line(water)] });
    const results = await Promise.allSettled([1, 2, 3].map((qty) => save(id, { version: a.tab.version, lines: [...a.tab.lines, line(latte, qty)] })));
    expect(results.filter((row) => row.status === 'fulfilled')).toHaveLength(1);
    const refused = results.find((row) => row.status === 'rejected').reason;
    expect(refused).toMatchObject({ code: 'TAB_CHANGED', details: { tab: { version: a.tab.version + 1 } } });
    expect((await tabs.listTabs(companyId))[0].lines).toHaveLength(2);
  });

  test('two devices opening the same table: one order', async () => {
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => save(newId(), { version: 0, lines: [line(water)] })));
    expect(results.filter((row) => row.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((row) => row.status === 'rejected').map((row) => row.reason.code)).toEqual(Array(3).fill('TABLE_BUSY'));
    await save(newId(), { version: 0, tableName: 'طاولة 2', lines: [line(water)] });
    await save(newId(), { version: 0, serviceType: 'TAKEAWAY', lines: [line(water)] });
    await save(newId(), { version: 0, serviceType: 'TAKEAWAY', lines: [line(water)] });
    const open = await tabs.listTabs(companyId);
    expect(open).toHaveLength(4);
    expect(new Set(open.map((tab) => tab.orderNo)).size).toBe(4);
  });

  test('moving to a free table works, to a busy one does not', async () => {
    const a = await save(newId(), { version: 0, lines: [line(water)] });
    const b = await save(newId(), { version: 0, tableName: 'طاولة 2', lines: [line(water)] });
    const move = (tableName, version) => save(a.tab.id, { version, tableName, lines: a.tab.lines });
    await expect(move('طاولة 2', a.tab.version)).rejects.toMatchObject({ code: 'TABLE_BUSY', details: { tab: { id: b.tab.id } } });
    expect((await move('طاولة 3', a.tab.version)).tab.tableName).toBe('طاولة 3');
  });

  test('what the kitchen has can only be voided, by a manager, with a reason', async () => {
    const latteLine = line(latte, 2);
    const a = await save(newId(), { version: 0, lines: [latteLine, line(water)], ticketId: newId() });
    await expect(save(a.tab.id, { version: a.tab.version, lines: [{ ...latteLine, qty: 1 }, a.tab.lines[1]] })).rejects.toMatchObject({ code: 'ITEM_SENT' });
    await expect(save(a.tab.id, { version: a.tab.version, lines: [a.tab.lines[1]] })).rejects.toMatchObject({ code: 'ITEM_SENT' });
    const body = { version: a.tab.version, lineId: latteLine.lineId, quantity: 1, reason: 'غير رأيه', ticketId: newId() };
    const cancel = (over) => tabs.voidLine({ companyId, user, canManage: true, id: a.tab.id, body: { ...body, ...over?.body }, ...over?.who });
    await expect(cancel({ who: { canManage: false } })).rejects.toMatchObject({ code: 'VOID_NOT_ALLOWED' });
    await expect(cancel({ body: { reason: ' ' } })).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    await expect(cancel({ body: { quantity: 3 } })).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
    const done = await cancel();
    expect(done.ticket).toMatchObject({ kind: 'VOID', lines: [{ name: 'لاتيه', qty: 1, notes: 'غير رأيه' }] });
    expect(done.tab.lines[0]).toMatchObject({ qty: 1, sentQty: 1 });
    expect(await cancel()).toEqual(done);
    expect(await mockPrisma.posVoid.findMany({ where: { companyId } })).toMatchObject([{ quantity: 1, reason: 'غير رأيه', userName: 'كريم' }]);
  });

  test('paying charges the order: extras, 12% service, 14% tax, ingredients, and closes the table', async () => {
    await settings.updateSettings(companyId, { taxRate: 14, serviceChargeRate: 12 });
    const { tab } = await save(newId(), { version: 0, lines: [line(latte, 2, { modifierIds: [oat.id] })], ticketId: newId() });
    const { sale } = await pay(tab);
    // 150 + 18 service = 168, + 23.52 tax
    expect([sale.subtotal, sale.serviceCharge, sale.tax, sale.total].map(Number)).toEqual([150, 18, 23.52, 191.52]);
    expect(sale).toMatchObject({ mode: 'CAFE', serviceType: 'DINE_IN', tableName: 'طاولة 1', orderNo: 'B1-1', kitchenTicket: null });
    expect(sale.order.orderItems[0].productName).toBe('لاتيه (شوفان)');
    expect(await stockOf(milk)).toBe(600);
    expect(await tabs.listTabs(companyId)).toHaveLength(0);
    await expect(pay(tab)).rejects.toMatchObject({ code: 'TAB_CLOSED' });
  });

  test('an order keeps the price and extras it was made with', async () => {
    const { tab } = await save(newId(), { version: 0, lines: [line(latte, 1, { modifierIds: [oat.id] })] });
    await mockPrisma.product.update({ where: { id: latte.id }, data: { price: 90 } });
    await mockPrisma.productModifierGroup.deleteMany({ where: { companyId } });
    const again = await save(tab.id, { version: tab.version, lines: [...tab.lines, line(latte)] });
    expect(again.tab.lines.map((row) => row.price)).toEqual([75, 90]);
    expect(Number((await pay(again.tab)).sale.total)).toBe(165);
  });

  test('splitting: each part is paid once and the last one closes the order', async () => {
    const { tab } = await save(newId(), { version: 0, lines: [line(latte, 3), line(water, 2)], ticketId: newId() });
    const part = (from, picks) => pay(from, { tab: { id: from.id, version: from.version, lines: picks.map(([index, qty]) => ({ lineId: tab.lines[index].lineId, qty })) } });
    const both = await Promise.allSettled([part(tab, [[0, 2]]), part(tab, [[0, 2]])]);
    expect(both.filter((row) => row.status === 'fulfilled')).toHaveLength(1);
    expect(both.find((row) => row.status === 'rejected').reason.code).toBe('TAB_CHANGED');
    let [left] = await tabs.listTabs(companyId);
    expect(left.lines.map((row) => [row.name, row.qty, row.sentQty])).toEqual([['لاتيه', 1, 1], ['مياه', 2, 2]]);
    await expect(part(left, [[0, 2]])).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
    const last = await part(left, [[0, 1], [1, 2]]);
    expect(Number(last.sale.total)).toBe(80);
    [left] = await tabs.listTabs(companyId);
    expect(left).toBeUndefined();
    expect(await stockOf(water)).toBe(3);
  });

  test('paying before sending: the sale itself carries the kitchen ticket, the same one when asked twice', async () => {
    const { tab } = await save(newId(), { version: 0, lines: [line(latte, 2), line(water)], ticketId: newId() });
    const more = await save(tab.id, { version: tab.version, lines: [...tab.lines, line(latte, 1)] });
    const clientSaleId = randomUUID();
    const first = await pay(more.tab, { clientSaleId });
    expect(first.sale.kitchenTicket.lines).toMatchObject([{ name: 'لاتيه', qty: 1 }]);
    const again = await pay(more.tab, { clientSaleId });
    expect(again.duplicate).toBe(true);
    expect(again.sale.kitchenTicket).toEqual(first.sale.kitchenTicket);

    const direct = await sales.createSale({
      companyId, user, canManage: false,
      body: { clientSaleId: randomUUID(), registerId: register.id, serviceType: 'TAKEAWAY', cart: [{ productId: latte.id, qty: 1, selectedModifiers: [{ id: oat.id }] }] },
    });
    expect(direct.sale).toMatchObject({ orderNo: 'B1-2', serviceType: 'TAKEAWAY', kitchenTicket: { lines: [{ name: 'لاتيه', modifiers: ['شوفان'] }] } });
    expect(Number(direct.sale.serviceCharge)).toBe(0);
  });

  test('the web page says what it printed before the table was opened, never less than the kitchen has', async () => {
    const line = { id: `${latte.id}_x2`, name: 'لاتيه', price: 60, qty: 2 };
    const saved = await web.saveOrUpdateTab({ companyId, tableName: 'ويب 2', items: [{ ...line, sentQty: 9 }] });
    const sent = async () => (await tabs.listTabs(companyId)).find((tab) => tab.id === saved.id).lines.map((row) => [row.qty, row.sentQty]);
    expect(await sent()).toEqual([[2, 2]]);
    await web.saveOrUpdateTab({ companyId, tabId: saved.id, items: [{ ...line, qty: 3, sentQty: 0 }] });
    expect(await sent()).toEqual([[3, 2]]);
    await web.deleteTab(companyId, saved.id);
  });

  test('an order touched by the web page cannot bring its own prices or kitchen count', async () => {
    const saved = await web.saveOrUpdateTab({
      companyId, tableName: 'ويب', items: [{ id: `${latte.id}_x1`, name: 'لاتيه', price: 1, qty: 2, priced: true }],
    });
    const [tab] = await tabs.listTabs(companyId);
    expect(tab.lines[0]).toMatchObject({ productId: latte.id, sentQty: 0, priced: false });
    await expect(pay(tab)).rejects.toMatchObject({ code: 'TAB_CHANGED' });
    const checked = await save(saved.id, { version: tab.version, tableName: 'ويب', lines: tab.lines.map((row) => ({ ...row, lineId: row.lineId })) });
    expect(checked.tab.lines[0].price).toBe(60);
    await web.markKotFired(companyId, saved.id);
    expect((await tabs.listTabs(companyId))[0].lines[0].sentQty).toBe(2);
    await expect(save(saved.id, { version: checked.tab.version, tableName: 'ويب', lines: checked.tab.lines })).rejects.toMatchObject({ code: 'TAB_CHANGED' });
  });

  test('another company sees and touches none of it', async () => {
    const { tab } = await save(newId(), { version: 0, lines: [line(water)], ticketId: newId() });
    const other = (await mockPrisma.company.create({ data: { name: 'ب', email: `${randomUUID()}@t.test`, slug: randomUUID() } })).id;
    expect(await tabs.listTabs(other)).toEqual([]);
    await expect(tabs.voidLine({ companyId: other, user, canManage: true, id: tab.id, body: { ticketId: newId(), reason: 'x', version: 1, lineId: tab.lines[0].lineId, quantity: 1 } }))
      .rejects.toMatchObject({ code: 'TAB_NOT_FOUND' });
    await expect(save(tab.id, { version: 0, lines: [line(water)] }, { companyId: other })).rejects.toMatchObject({ code: 'REGISTER_NOT_FOUND' });
  });
});
