jest.mock('../../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => null }));
jest.mock('../../../services/orderEventLogger', () => ({
  logOrderEvent: jest.fn(), ORDER_EVENT_ACTIONS: { HANDED_OVER: 'order.handover.scanned' },
}));
jest.mock('../../../services/preparationRequests/notify', () => ({}));

const requests = require('../../../services/preparationRequests');
const batches = require('../../../services/preparationRequests/batches');
const { scan, cleanCode } = require('../../../services/preparationRequests/handover');
const { logOrderEvent } = require('../../../services/orderEventLogger');

const MINUTE = 60 * 1000;
const ACTOR = { id: 'u1', name: 'نورا' };

const fits = (row, where = {}) => Object.entries(where).every(([key, want]) => {
  if (key === 'OR') return want.some((part) => fits(row, part));
  const have = row[key] ?? null;
  if (want && typeof want === 'object' && !(want instanceof Date)) {
    if (want.in) return want.in.includes(have);
    if ('not' in want) return have !== want.not;
    if (want.gte) return have !== null && have >= want.gte;
    if (want.contains) return String(have || '').includes(want.contains);
    return false;
  }
  return have === want;
});

function world(orders, { enabled = true, shipments = [], requestRows = [], history = [] } = {}) {
  const db = {
    orders: orders.map((order, i) => ({
      id: `o${i + 1}`, companyId: 'c1', orderNumber: `ORD-${i + 1}`, customerName: 'منى', status: 'PROCESSING',
      metadata: '{"preparationStatus":"PREPARING"}', orderInvoice: { printCount: 1 }, ...order,
    })),
    batches: [], rows: [], shipments, requestRows, history,
  };
  const withOrder = (row) => ({
    ...row,
    order: db.orders.find((order) => order.id === row.orderId),
    batch: db.batches.find((batch) => batch.id === row.batchId) || null,
  });
  const newest = (list) => [...list].sort((a, b) => b.createdAt - a.createdAt);
  let n = 0;
  const prisma = {
    company: { findUnique: async () => ({ timezone: 'Africa/Cairo', settings: JSON.stringify({ orderPreparation: { changeRequests: enabled } }) }) },
    order: {
      findMany: async ({ where }) => db.orders.filter((order) => fits(order, where)),
      findFirst: async ({ where }) => db.orders.find((order) => fits(order, where)) || null,
    },
    orderItem: { findMany: async ({ where }) => where.orderId.in.map((orderId) => ({ orderId, productId: 'p', productName: 'تيشيرت', quantity: 2 })) },
    orderStatusHistory: { findMany: async ({ where }) => db.history.filter((row) => fits(row, where)) },
    shipment: {
      findFirst: async ({ where }) => {
        const hit = db.shipments.find((row) => fits(row, where));
        return hit ? withOrder(hit) : null;
      },
    },
    orderPreparationRequest: {
      findMany: async ({ where }) => db.requestRows.filter((row) => fits(row, where)),
      findFirst: async ({ where }) => db.requestRows.find((row) => fits(row, where)) || null,
    },
    orderPreparationBatch: {
      findFirst: async () => [...db.batches].sort((a, b) => b.number - a.number)[0] || null,
      create: async ({ data }) => {
        const batch = { id: `b${db.batches.length + 1}`, createdAt: new Date(), ...data };
        db.batches.push(batch);
        return batch;
      },
      findMany: async () => [...db.batches].reverse().map((batch) => ({
        ...batch, orders: db.rows.filter((row) => row.batchId === batch.id).map(withOrder),
      })),
    },
    orderPreparationBatchOrder: {
      findMany: async ({ where }) => db.rows.filter((row) => fits(row, where)).map(withOrder),
      findFirst: async ({ where }) => newest(db.rows.filter((row) => fits(row, where))).map(withOrder)[0] || null,
      count: async ({ where }) => db.rows.filter((row) => fits(row, where)).length,
      createMany: async ({ data }) => data.forEach((row) => db.rows.push({ id: `r${n += 1}`, createdAt: new Date(), handedAt: null, ...row })),
      create: async ({ data }) => db.rows.push({ id: `r${n += 1}`, createdAt: new Date(), ...data }),
      updateMany: async ({ where, data }) => {
        const hit = db.rows.filter((row) => fits(row, where));
        hit.forEach((row) => Object.assign(row, data));
        return { count: hit.length };
      },
    },
    $queryRaw: async () => [],
    $transaction: async (work) => work(prisma),
  };
  const print = (...ids) => batches.recordPrint({ prisma, companyId: 'c1', orderIds: ids, actor: ACTOR });
  const pass = (code) => scan({ prisma, companyId: 'c1', code, actor: ACTOR });
  return { db, prisma, print, pass };
}

beforeEach(() => {
  jest.clearAllMocks();
  requests._clearCache();
});

describe('a pile always adds up', () => {
  test('every order has one place, whatever happened to it', async () => {
    const w = world([
      {}, { status: 'CANCELLED' }, {}, { status: 'SHIPPED' }, { status: 'PENDING', metadata: null },
      { status: 'STOCK_SHORTAGE', metadata: '{"preparationStatus":"STOCK_SHORTAGE"}' }, { orderInvoice: { printCount: 0 } },
      { orderInvoice: { printCount: 0 } },
    ], { requestRows: [
      { orderId: 'o3', companyId: 'c1', type: 'CANCEL', status: 'PENDING' },
      { orderId: 'o7', companyId: 'c1', type: 'EDIT', status: 'APPROVED' },
    ] });
    await w.print('o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 'o8');
    const { batches: [batch] } = await batches.list({ prisma: w.prisma, companyId: 'c1' });
    expect(batch).toMatchObject({ number: 1, total: 8, today: true, createdByName: 'نورا' });
    expect(batch.counts).toEqual({ READY: 2, REPRINT: 1, WAITING: 1, HELD: 1, CANCELLED: 1, PULLED: 1, MOVED: 0, OUT: 1 });
    expect(Object.values(batch.counts).reduce((a, b) => a + b)).toBe(batch.total);
  });

  test('a cancelled order lists the pieces to put back', async () => {
    const w = world([{}, { status: 'CANCELLED' }]);
    await w.print('o1', 'o2');
    const { orders } = await batches.detail({ prisma: w.prisma, companyId: 'c1', id: 'b1' });
    expect(orders.map((order) => [order.orderNumber, order.state, order.pieces.length])).toEqual([['ORD-1', 'READY', 0], ['ORD-2', 'CANCELLED', 1]]);
    expect(orders[1].pieces[0]).toMatchObject({ op: 'return', quantity: 2 });
  });
});

describe('what makes a new batch', () => {
  test('a second copy stays in its pile, only new orders make the next one', async () => {
    const w = world([{}, {}, {}]);
    await w.print('o1', 'o2');
    expect(await w.print('o1', 'o2')).toBeNull();
    expect(await w.print('o2', 'o3')).toMatchObject({ number: 2, total: 1 });
    expect(w.db.rows.map((row) => [row.batchId, row.orderId])).toEqual([['b1', 'o1'], ['b1', 'o2'], ['b2', 'o3']]);
  });

  test('a copy of a parcel that was already handed over does not open a new batch', async () => {
    const w = world([{}]);
    await w.print('o1');
    await w.pass('ORD-1');
    expect(await w.print('o1')).toBeNull();
    const { batches: [batch] } = await batches.list({ prisma: w.prisma, companyId: 'c1' });
    expect(batch.counts).toMatchObject({ OUT: 1, MOVED: 0 });
  });

  test('an order that left its pile and came back is counted in the new one only', async () => {
    const w = world([{}, {}]);
    await w.print('o1', 'o2');
    w.db.rows.forEach((row) => { row.createdAt = new Date(Date.now() - 30 * MINUTE); });
    w.db.history.push({ orderId: 'o1', oldStatus: 'PREPARING', status: 'CANCELLED', createdAt: new Date(Date.now() - 20 * MINUTE) });
    w.db.history.push({ orderId: 'o2', oldStatus: 'PENDING', status: 'PENDING', createdAt: new Date(Date.now() - 20 * MINUTE) });
    expect(await w.print('o1', 'o2')).toMatchObject({ number: 2, total: 1 });
    const { batches: list } = await batches.list({ prisma: w.prisma, companyId: 'c1' });
    expect(list.map((batch) => [batch.number, batch.counts.READY, batch.counts.MOVED])).toEqual([[2, 1, 0], [1, 1, 1]]);
  });

  test('not in a company that did not turn it on, and not with another company\'s orders', async () => {
    expect(await world([{}], { enabled: false }).print('o1')).toBeNull();
    requests._clearCache();
    expect(await world([{ companyId: 'c2' }]).print('o1')).toBeNull();
  });
});

describe('the scan at the handover', () => {
  test('green once, then "already", and it counts today', async () => {
    const w = world([{}]);
    await w.print('o1');
    expect(await w.pass('ORD-1')).toMatchObject({ verdict: 'OK', batchNumber: 1, handedToday: 1, order: { orderNumber: 'ORD-1' } });
    expect(await w.pass('ORD-1')).toMatchObject({ verdict: 'ALREADY', reason: 'HANDED', handedToday: 1 });
    expect(logOrderEvent).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['cancelled', { status: 'CANCELLED' }, [], 'CANCELLED'],
    ['waiting for an answer', {}, [{ orderId: 'o1', companyId: 'c1', type: 'EDIT', status: 'PENDING' }], 'WAITING'],
    ['edited and not printed again', { orderInvoice: { printCount: 0 } }, [{ orderId: 'o1', companyId: 'c1', type: 'EDIT', status: 'APPROVED' }], 'REPRINT'],
    ['on hold', { metadata: '{"preparationStatus":"ON_HOLD_PREP"}' }, [], 'HELD'],
    ['back with the confirmation team', { status: 'PENDING', metadata: null }, [], 'NOT_CONFIRMED'],
  ])('red when %s, and nothing is written', async (_name, order, requestRows, reason) => {
    const w = world([order], { requestRows });
    expect(await w.pass('ORD-1')).toMatchObject({ verdict: 'STOP', reason, handedToday: 0 });
    expect(w.db.rows).toHaveLength(0);
  });

  test('red again when it was cancelled after a green scan', async () => {
    const w = world([{}]);
    await w.pass('ORD-1');
    w.db.orders[0].status = 'CANCELLED';
    expect(await w.pass('ORD-1')).toMatchObject({ verdict: 'STOP', reason: 'CANCELLED' });
  });

  test('a carrier label without a counted print is not stopped', async () => {
    const w = world([{ orderInvoice: null, trackingNumber: '55512345' }]);
    expect(await w.pass('55512345')).toMatchObject({ verdict: 'OK', batchNumber: null });
  });

  test('a waybill that was cancelled at the carrier is stopped even when the order is fine', async () => {
    const w = world([{}], { shipments: [{ companyId: 'c1', orderId: 'o1', status: 'CANCELLED', metadata: '{"deletedCodes":["98765432"]}', createdAt: new Date() }] });
    expect(await w.pass('98765432')).toMatchObject({ verdict: 'STOP', reason: 'OLD_WAYBILL' });
    expect(await w.pass('11112222')).toMatchObject({ verdict: 'STOP', reason: 'NOT_FOUND', order: null });
  });

  test('a scanner on an Arabic keyboard is understood', async () => {
    expect(cleanCode('خقي-١٣١٣٩٣-٠٦٨')).toBe('ORD-131393-068');
    expect(cleanCode(' #ord-7\u200f ')).toBe('ORD-7');
    expect(await world([{}]).pass('خقي-١')).toMatchObject({ verdict: 'OK' });
  });
});
