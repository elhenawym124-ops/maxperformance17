jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => null }));
jest.mock('../../services/orderEventLogger', () => ({
  logOrderEvent: jest.fn(), ORDER_EVENT_ACTIONS: { STOCK_CHANGED: 'order.stock.changed' },
}));
const mockWaybill = jest.fn();
jest.mock('../../services/orderDetailsUpdateService', () => ({ syncTurboForRegularOrder: mockWaybill }));

const stock = require('../../services/orderStockService');
const { updateRegularOrderItems } = require('../../services/orderItemsUpdateService');
const { pickVariant } = require('../../utils/orderVariantText');
const { logOrderEvent } = require('../../services/orderEventLogger');

const size = (id, text, extra = {}) => ({ id, productId: 'p1', name: `أسود - ${text}`, type: 'combination', metadata: null, stock: 10, sku: `S${text}`, isActive: true, ...extra });

function shop({ status = 'PENDING', items = [], variants = [size('v40', '40'), size('v41', '41')], product = {} } = {}) {
  const db = {
    order: { id: 'o1', companyId: 'c1', orderNumber: '1', status, total: 300, subtotal: 300, shipping: 0, discount: 0, metadata: null },
    products: [{ id: 'p1', companyId: 'c1', stock: 50, trackInventory: true, ...product }],
    variants: variants.map((v) => ({ trackInventory: true, ...v })),
    items: items.map((item, i) => ({ id: `i${i}`, orderId: 'o1', ...item })),
    lines: [],
    history: [],
  };
  const change = (rows) => async ({ where, data }) => {
    const row = rows().find((r) => r.id === where.id);
    if (!row) return { count: 0 };
    row.stock += (data.stock.increment || 0) - (data.stock.decrement || 0);
    return { count: 1 };
  };
  const prisma = {
    $queryRaw: async () => [],
    $transaction: async (work) => work(prisma),
    order: {
      findUnique: async () => db.order,
      update: async ({ data }) => Object.assign(db.order, data),
    },
    orderItem: {
      findMany: async () => db.items,
      deleteMany: async () => { db.items = []; },
      create: async ({ data }) => { db.items.push(data); return data; },
    },
    orderInvoice: { updateMany: async () => ({}) },
    guestOrder: { findFirst: async () => null },
    orderStatusHistory: { create: async ({ data }) => db.history.push(data.reason) },
    product: {
      findMany: async ({ where, select }) => db.products
        .filter((p) => where.id.in.includes(p.id) && (!where.companyId || p.companyId === where.companyId))
        .map((p) => (select?.productVariants ? { id: p.id, productVariants: db.variants.filter((v) => v.productId === p.id) } : p)),
      updateMany: change(() => db.products),
    },
    productVariant: {
      findMany: async ({ where }) => db.variants.filter((v) => where.id.in.includes(v.id)),
      updateMany: change(() => db.variants),
    },
    orderStockLine: {
      findMany: async ({ where }) => db.lines.filter((l) => l.orderId === where.orderId && (!where.quantity || l.quantity > 0)),
      createMany: async ({ data }) => db.lines.push(...data.map((l) => ({ ...l }))),
      upsert: async ({ where, create, update }) => {
        const key = where.orderId_kind_targetId;
        const line = db.lines.find((l) => l.kind === key.kind && l.targetId === key.targetId);
        if (line) Object.assign(line, update); else db.lines.push({ ...create });
      },
    },
  };
  const left = () => ({ product: db.products[0].stock, ...Object.fromEntries(db.variants.map((v) => [v.id, v.stock])) });
  const move = (from, to) => { db.order.status = to; return stock.followStatus({ prisma, companyId: 'c1', orderId: 'o1', from, to }); };
  return { db, prisma, left, move };
}

const TWO_40 = { productId: 'p1', variantId: 'v40', productName: 'حذاء', productColor: 'أسود', productSize: '40', quantity: 2, price: 150, total: 300 };
const taken = async (options = {}) => {
  const s = shop({ items: [TWO_40], ...options });
  await stock.holdForNewOrder(s.prisma, { companyId: 'c1', orderId: 'o1', items: [TWO_40], dead: options.status === 'DUPLICATE_ORDER' });
  return s;
};

beforeEach(() => jest.clearAllMocks());

describe('stock follows the order', () => {
  test('a cancel puts the pieces back once, and confirming again takes them again', async () => {
    const s = await taken();
    expect(s.left()).toEqual({ product: 48, v40: 8, v41: 10 });
    await s.move('PROCESSING', 'CANCELLED');
    await s.move('PROCESSING', 'CANCELLED');
    expect(s.left()).toEqual({ product: 50, v40: 10, v41: 10 });
    expect(logOrderEvent).toHaveBeenCalledTimes(1);
    expect(logOrderEvent.mock.calls[0][0].description).toBe('رجع للمخزون: 2 قطعة');
    await s.move('CANCELLED', 'CONFIRMED');
    expect(s.left()).toEqual({ product: 48, v40: 8, v41: 10 });
  });

  test('a duplicate takes nothing until somebody says it is a real order', async () => {
    const s = await taken({ status: 'DUPLICATE_ORDER' });
    expect(s.left()).toEqual({ product: 50, v40: 10, v41: 10 });
    await s.move('DUPLICATE_ORDER', 'PENDING');
    expect(s.left()).toEqual({ product: 48, v40: 8, v41: 10 });
  });

  test('cancelled while the parcel is outside: nothing goes back on the shelf', async () => {
    const s = await taken();
    await s.move('OUT_FOR_DELIVERY', 'CANCELLED');
    expect(s.left().v40).toBe(8);
  });

  test('a cancelled order that the carrier took anyway is out of stock again', async () => {
    const s = await taken();
    await s.move('PREPARING', 'CANCELLED');
    await s.move('CANCELLED', 'SHIPPED');
    expect(s.left().v40).toBe(8);
  });

  test('an order that never took stock gives nothing back', async () => {
    const s = shop({ items: [TWO_40] });
    expect(await s.move('PENDING', 'CANCELLED')).toBeNull();
    expect(s.left()).toEqual({ product: 50, v40: 10, v41: 10 });
  });

  test('a product that is not tracked is left alone', async () => {
    const s = await taken({ product: { trackInventory: false } });
    expect(s.left()).toEqual({ product: 50, v40: 8, v41: 10 });
  });

  test('deleting a living order gives back, deleting a cancelled one does not do it twice', async () => {
    const s = await taken();
    await stock.releaseBeforeDelete(s.prisma, { orderId: 'o1' });
    expect(s.left().v40).toBe(10);
    const t = await taken();
    await t.move('PENDING', 'TRASH');
    await stock.releaseBeforeDelete(t.prisma, { orderId: 'o1' });
    expect(t.left().v40).toBe(10);
  });
});

describe('editing the products', () => {
  const edit = (s, items) => updateRegularOrderItems({
    prisma: s.prisma, companyId: 'c1', order: { ...s.db.order }, input: { items, subtotal: 300, shipping: 0, total: 300 }, actor: { id: 'u', name: 'سارة' },
  });

  test('a new size typed on the line moves the variant and the stock with it', async () => {
    const s = await taken();
    await edit(s, [{ ...TWO_40, productSize: '41' }]);
    expect(s.db.items[0]).toMatchObject({ variantId: 'v41', productSize: '41', productSku: 'S41' });
    expect(JSON.parse(s.db.items[0].metadata).attributeValues).toEqual({ اللون: 'أسود', المقاس: '41' });
    expect(s.left()).toEqual({ product: 50 - 2, v40: 10, v41: 8 });
  });

  test('a product with sizes only: the size the store wrote as a color goes away with the edit', async () => {
    const sizes = [size('v40', '40', { name: '40' }), size('v41', '41', { name: '41' })];
    const s = await taken({ variants: sizes });
    await edit(s, [{ ...TWO_40, productColor: '40', productSize: '41', metadata: { image: 'x', color: '40', size: '40' } }]);
    expect(s.db.items[0]).toMatchObject({ variantId: 'v41', productColor: null, productSize: '41' });
    expect(JSON.parse(s.db.items[0].metadata)).toMatchObject({ image: 'x', color: null, size: '41' });

    // The order page sends such a line with the size as its color alone.
    const t = await taken({ variants: sizes });
    await edit(t, [{ ...TWO_40, productColor: '40', productSize: '', quantity: 1, total: 150 }]);
    expect(t.db.items[0]).toMatchObject({ variantId: 'v40', productColor: null, productSize: '40' });
  });

  test('one piece less, one piece back', async () => {
    const s = await taken();
    await edit(s, [{ ...TWO_40, quantity: 1, total: 150 }]);
    expect(s.left()).toEqual({ product: 49, v40: 9, v41: 10 });
  });

  test('a size the product does not have keeps its words and no variant', async () => {
    const s = await taken();
    await edit(s, [{ ...TWO_40, productSize: '55' }]);
    expect(s.db.items[0]).toMatchObject({ productId: 'p1', variantId: null, productSize: '55' });
    expect(s.left()).toEqual({ product: 48, v40: 10, v41: 10 });
  });

  test('a line nobody touched keeps its variant, whatever its words are', async () => {
    const odd = { ...TWO_40, productColor: 'ستائر تفصيل' };
    const s = shop({ items: [odd] });
    await edit(s, [odd]);
    expect(s.db.items[0].variantId).toBe('v40');
  });
});

describe('which variant a line means', () => {
  const variants = [size('a', '40'), size('b', '41'), { ...size('c', '40'), name: 'أبيض ناصع - 40' }, { ...size('d', '42'), isActive: false }];
  test.each([
    ['the stored one agrees', { variantId: 'a', color: 'أسود', size: '40' }, 'a'],
    ['another spelling and digits', { variantId: null, color: 'اسود', size: '٤١' }, 'b'],
    ['a color of two words', { variantId: 'a', color: 'أبيض ناصع', size: '40' }, 'c'],
    ['only a color, many sizes', { variantId: null, color: 'أسود', size: null }, null],
    ['a size that is switched off', { variantId: null, color: 'أسود', size: '42' }, null],
    ['no words at all', { variantId: 'b', color: null, size: null }, 'b'],
  ])('%s', (_name, line, id) => expect(pickVariant(variants, line)?.id ?? null).toBe(id));
});
