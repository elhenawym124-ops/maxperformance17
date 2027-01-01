const mockOrderService = { updateOrderStatus: jest.fn() };
const mockItems = { updateRegularOrderItems: jest.fn(), syncWaybill: jest.fn() };
const mockDetails = { updateOrderDetails: jest.fn() };
const mockNotify = { created: jest.fn(), decided: jest.fn(), overdue: jest.fn() };
const mockWaybill = { cancelOrderWaybill: jest.fn() };
jest.mock('../../../services/orderService', () => mockOrderService);
jest.mock('../../../services/orderItemsUpdateService', () => mockItems);
jest.mock('../../../services/orderDetailsUpdateService', () => mockDetails);
jest.mock('../../../services/preparationRequests/notify', () => mockNotify);
jest.mock('../../../services/shipping/waybillCancel', () => mockWaybill, { virtual: true });
jest.mock('../../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => null }));

const requests = require('../../../services/preparationRequests');
const decide = require('../../../services/preparationRequests/decide');
const { pieceChanges } = require('../../../services/preparationRequests/changes');

const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    if (value.in) return value.in.includes(row[key]);
    if (value.lt) return row[key] < value.lt;
    return true;
  }
  return (row[key] ?? null) === value;
});

const SHIRT_L = { productId: 'p1', productName: 'تيشيرت', productColor: 'أسود', productSize: 'L', quantity: 1, price: 300, total: 300 };
const SHIRT_XL = { ...SHIRT_L, productSize: 'XL' };
const ACTOR = { id: 'u-pack', name: 'عامل التجهيز' };

function world({ enabled = true, order = {}, printCount = 0, items = [SHIRT_L] } = {}) {
  const state = {
    order: {
      id: 'o1', orderNumber: '1001', companyId: 'c1', status: 'PROCESSING', customStatusCode: null,
      metadata: JSON.stringify({ preparationStatus: 'PACKAGED' }), total: 300, customerName: 'منى', notes: null, ...order,
    },
    rows: [],
    history: [],
    invoice: { printCount, printedAt: printCount ? new Date() : null },
  };
  let clock = 1000;
  const prisma = {
    company: { findUnique: async () => ({ settings: JSON.stringify({ orderPreparation: { changeRequests: enabled } }) }) },
    order: {
      findFirst: async () => ({ ...state.order }),
      findUnique: async () => ({ ...state.order }),
      update: async ({ data }) => Object.assign(state.order, { status: data.status, metadata: data.metadata }),
    },
    orderItem: { findMany: async () => items },
    orderInvoice: {
      findFirst: async () => state.invoice,
      updateMany: async ({ data }) => Object.assign(state.invoice, data),
    },
    orderStatusHistory: { create: async ({ data }) => state.history.push(data.reason) },
    shipment: { findFirst: async () => null },
    orderPreparationRequest: {
      findFirst: async ({ where }) => state.rows.filter((row) => matches(row, where)).pop() || null,
      findUnique: async ({ where }) => state.rows.find((row) => row.id === where.id) || null,
      findMany: async ({ where }) => state.rows.filter((row) => matches(row, where)).map((row) => ({ ...row, order: state.order })),
      create: async ({ data }) => {
        const row = { id: `r${state.rows.length + 1}`, status: 'PENDING', createdAt: new Date(clock), updatedAt: new Date(clock += 1000), ...data };
        state.rows.push(row);
        return { ...row };
      },
      update: async ({ where, data }) => {
        const row = state.rows.find((r) => r.id === where.id);
        Object.assign(row, { updatedAt: new Date(clock += 1000) }, data);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        const hit = state.rows.filter((row) => matches(row, where));
        hit.forEach((row) => Object.assign(row, data));
        return { count: hit.length };
      },
    },
    $queryRaw: async () => [],
    $transaction: async (work) => work(prisma),
  };
  return { prisma, state };
}

const cancelBy = (w, userId, extra = {}) => requests.gateStatusChange({
  prisma: w.prisma, companyId: 'c1', order: { ...w.state.order }, status: 'CANCELLED', reason: 'غيّر رأيه', userId, userName: 'سارة', ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  requests._clearCache();
  mockWaybill.cancelOrderWaybill.mockResolvedValue({ ok: true, state: 'confirmed', error: null });
  mockItems.syncWaybill.mockResolvedValue({ attempted: true, updated: true, error: null });
  mockDetails.updateOrderDetails.mockResolvedValue({ diffDetails: [] });
});

describe('has the warehouse started', () => {
  test.each([
    ['packed', { status: 'PROCESSING', metadata: '{"preparationStatus":"PACKAGED"}' }, 0, 'PACKAGED'],
    ['confirmed, not printed', { status: 'CONFIRMED' }, 0, null],
    ['confirmed and printed', { status: 'CONFIRMED' }, 1, 'CONFIRMED'],
    ['pulled back to pending after printing', { status: 'PENDING' }, 2, 'PENDING'],
    ['shipped with an old stage left on it', { status: 'SHIPPED', metadata: '{"preparationStatus":"PACKAGED"}' }, 1, null],
    ['already cancelled', { status: 'CANCELLED' }, 3, null],
  ])('%s', (_name, order, printed, stage) => {
    expect(requests.startedStage(order, printed)).toBe(stage);
  });
});

test('a swap says what comes out and what goes in, and only the difference', () => {
  const lines = pieceChanges([{ ...SHIRT_L, quantity: 3 }], [{ ...SHIRT_L, quantity: 1 }, { ...SHIRT_XL, quantity: 2 }]);
  expect(lines.map((l) => [l.op, l.size, l.quantity])).toEqual([['remove', 'L', 2], ['add', 'XL', 2]]);
});

describe('cancelling', () => {
  test('changes nothing in a company that did not turn it on', async () => {
    const w = world({ enabled: false });
    expect(await cancelBy(w, 'u1')).toBeNull();
    expect(w.state.rows).toHaveLength(0);
  });

  test('goes on at once before the work starts', async () => {
    const w = world({ order: { status: 'CONFIRMED', metadata: null } });
    expect(await cancelBy(w, 'u1')).toBeNull();
  });

  test('becomes one request however often the customer presses', async () => {
    const w = world();
    const first = await cancelBy(w, 'SYSTEM_WHATSAPP');
    await cancelBy(w, 'SYSTEM_WHATSAPP');
    expect(first).toMatchObject({ status: 'PROCESSING', workflowStatus: 'pending', preparationRequest: { type: 'CANCEL' } });
    expect(w.state.rows).toHaveLength(1);
    expect(w.state.rows[0]).toMatchObject({ source: 'CUSTOMER', stage: 'PACKAGED', requestedBy: null });
    expect(w.state.rows[0].changes[0]).toMatchObject({ op: 'return', size: 'L', quantity: 1 });
  });

  test('replaces an edit that waits', async () => {
    const w = world();
    await requests.gateEdit({ prisma: w.prisma, companyId: 'c1', order: w.state.order, part: { items: { items: [SHIRT_XL], total: 300 } }, actor: {} });
    await cancelBy(w, 'u1');
    expect(w.state.rows.map((r) => [r.type, r.status])).toEqual([['EDIT', 'REPLACED'], ['CANCEL', 'PENDING']]);
  });

  test('a carrier that repeats itself after a refusal does not ask again', async () => {
    const w = world();
    await cancelBy(w, 'SYSTEM');
    w.state.rows[0].status = 'REJECTED';
    const again = await cancelBy(w, 'SYSTEM');
    expect(w.state.rows).toHaveLength(1);
    expect(again.workflowStatus).toBeUndefined();
  });
});

describe('a frozen order', () => {
  const freeze = async () => {
    const w = world();
    await cancelBy(w, 'u1');
    return w;
  };
  const move = (w, status, userId) => requests.gateStatusChange({
    prisma: w.prisma, companyId: 'c1', order: { ...w.state.order }, status, userId, userName: 'Turbo Sync',
  });

  test('cannot be moved by staff, in any of the preparation paths', async () => {
    const w = await freeze();
    await expect(move(w, 'READY_TO_SHIP', 'u2')).rejects.toMatchObject({ statusCode: 409 });
    await expect(requests.assertCanMove({ prisma: w.prisma, companyId: 'c1', order: w.state.order })).rejects.toMatchObject({ code: 'PREPARATION_REQUEST_PENDING' });
  });

  test('ignores an automatic step back', async () => {
    const w = await freeze();
    expect((await move(w, 'CONFIRMED', 'SYSTEM')).status).toBe('PROCESSING');
  });

  test('is let go, and the request closed, when the carrier has the parcel', async () => {
    const w = await freeze();
    expect(await move(w, 'SHIPPED', 'SYSTEM')).toBeNull();
    expect(w.state.rows[0]).toMatchObject({ status: 'REJECTED', rejectCode: 'SHIPPED_MEANWHILE' });
  });
});

test('a cancelled order does not go on in any company', async () => {
  const w = world({ enabled: false, order: { status: 'CANCELLED', metadata: null } });
  await expect(requests.assertCanMove({ prisma: w.prisma, companyId: 'c1', order: w.state.order })).rejects.toMatchObject({ code: 'ORDER_CANCELLED' });
});

describe('editing', () => {
  const edit = (w, part) => requests.gateEdit({ prisma: w.prisma, companyId: 'c1', order: { ...w.state.order }, part, actor: { id: 'u1', name: 'سارة' } });

  test('saving without a change asks nobody', async () => {
    const w = world();
    expect(await edit(w, { items: { items: [SHIRT_L], total: 300 } })).toEqual({ direct: true, unchanged: true });
    expect(w.state.rows).toHaveLength(0);
  });

  test('a note alone does not stop the order', async () => {
    const w = world();
    expect((await edit(w, { details: { customerName: 'منى', notes: 'اتصل قبل التسليم' } })).direct).toBe(true);
  });

  test('a confirmed order is edited at once, even where the stage is locked', async () => {
    const w = world({ order: { status: 'CONFIRMED', metadata: null } });
    expect(await edit(w, { items: { items: [SHIRT_XL], total: 300 } })).toEqual({ direct: true });
  });

  test('a delivered order keeps the normal rules', async () => {
    const w = world({ order: { status: 'DELIVERED', metadata: null }, printCount: 1 });
    expect(await edit(w, { items: { items: [SHIRT_XL], total: 300 } })).toEqual({});
  });

  test('address and products saved together are one request', async () => {
    const w = world();
    await edit(w, { details: { customerName: 'منى أحمد' } });
    await edit(w, { items: { items: [SHIRT_XL], total: 350 } });
    expect(w.state.rows).toHaveLength(1);
    expect(w.state.rows[0].payload).toMatchObject({ details: { customerName: 'منى أحمد' }, items: { total: 350 } });
    expect(w.state.rows[0].changes.map((c) => c.op)).toEqual(['remove', 'add', 'paper', 'paper']);
    expect(mockNotify.created).toHaveBeenLastCalledWith(expect.objectContaining({ isNew: false }));
  });

  test('waits behind a cancel', async () => {
    const w = world();
    await cancelBy(w, 'u1');
    await expect(edit(w, { items: { items: [SHIRT_XL], total: 300 } })).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('the warehouse cancels by itself', () => {
  const cancelHere = (w, extra = {}) => decide.cancelHere({
    prisma: w.prisma, companyId: 'c1', orderRef: '1001', reason: 'القطعة مش موجودة', actor: ACTOR, ...extra,
  });

  test.each([[true], [false]])('at once, with its waybill, kept as an answered request (approvals on: %s)', async (enabled) => {
    const w = world({ enabled });
    mockWaybill.cancelOrderWaybill.mockResolvedValue({ ok: false, state: 'by_hand', error: null });
    expect(await cancelHere(w)).toMatchObject({ carrier: { action: 'cancel', state: 'by_hand' } });
    const [id, company, status, reason, user, , , , options] = mockOrderService.updateOrderStatus.mock.calls[0];
    expect([id, company, status, reason, user]).toEqual(['o1', 'c1', 'CANCELLED', 'القطعة مش موجودة', 'u-pack']);
    expect(options.preparationDecision).toBe(true);
    expect(w.state.rows).toMatchObject([{ type: 'CANCEL', status: 'APPROVED', stage: 'PACKAGED', changes: [{ op: 'return', size: 'L', quantity: 1 }] }]);
    expect(mockNotify.created).not.toHaveBeenCalled();
  });

  test('takes the place of an edit that waits', async () => {
    const w = world();
    await requests.gateEdit({ prisma: w.prisma, companyId: 'c1', order: w.state.order, part: { items: { items: [SHIRT_XL], total: 300 } }, actor: ACTOR });
    await cancelHere(w);
    expect(w.state.rows.map((row) => row.status)).toEqual(['REPLACED', 'APPROVED']);
  });

  test.each([
    ['no reason', {}, { reason: '  ' }, 400],
    ['already with the carrier', { status: 'SHIPPED' }, {}, 409],
    ['already cancelled', { status: 'CANCELLED' }, {}, 409],
  ])('is refused: %s', async (_why, order, extra, statusCode) => {
    const w = world({ order });
    await expect(cancelHere(w, extra)).rejects.toMatchObject({ statusCode });
    expect(mockOrderService.updateOrderStatus).not.toHaveBeenCalled();
    expect(w.state.rows).toHaveLength(0);
  });

  test('a cancel that fails leaves no answered request behind', async () => {
    const w = world();
    mockOrderService.updateOrderStatus.mockRejectedValueOnce(new Error('db'));
    await expect(cancelHere(w)).rejects.toThrow('db');
    expect(w.state.rows[0].status).toBe('WITHDRAWN');
  });
});

describe('the answer', () => {
  const withEdit = async () => {
    const w = world({ printCount: 1 });
    await requests.gateEdit({ prisma: w.prisma, companyId: 'c1', order: w.state.order, part: { items: { items: [SHIRT_XL], total: 300 } }, actor: { id: 'u1' } });
    return w;
  };
  const args = (w, more = {}) => ({ prisma: w.prisma, companyId: 'c1', id: 'r1', actor: ACTOR, ...more });

  test('approving a cancel cancels the order and its waybill', async () => {
    const w = world();
    await cancelBy(w, 'u1');
    mockWaybill.cancelOrderWaybill.mockResolvedValue({ ok: false, state: 'by_hand', error: 'Mega' });
    const done = await decide.approve(args(w));
    expect(mockOrderService.updateOrderStatus.mock.calls[0].slice(0, 4)).toEqual(['o1', 'c1', 'CANCELLED', 'غيّر رأيه']);
    expect(mockOrderService.updateOrderStatus.mock.calls[0][8]).toMatchObject({ preparationDecision: true });
    expect(done).toMatchObject({ status: 'APPROVED', carrier: { action: 'cancel', state: 'by_hand' } });
  });

  test('approving an edit writes it, sends a packed order back and asks for a new print', async () => {
    const w = await withEdit();
    const done = await decide.approve(args(w));
    expect(mockItems.updateRegularOrderItems.mock.calls[0][0].input.items[0].productSize).toBe('XL');
    expect(JSON.parse(w.state.order.metadata).preparationStatus).toBe('PREPARING');
    expect(w.state.invoice).toMatchObject({ printCount: 0, printedAt: null });
    expect(done.carrier).toMatchObject({ action: 'update', state: 'confirmed' });
  });

  test('a request that changed on the way is read again first', async () => {
    const w = await withEdit();
    await expect(decide.approve(args(w, { version: new Date(1) }))).rejects.toMatchObject({ code: 'REQUEST_CHANGED' });
    expect(mockItems.updateRegularOrderItems).not.toHaveBeenCalled();
  });

  test('two answers: the second is refused', async () => {
    const w = world();
    await cancelBy(w, 'u1');
    await decide.reject(args(w, { code: 'WITH_CARRIER' }));
    await expect(decide.approve(args(w))).rejects.toMatchObject({ code: 'REQUEST_ALREADY_ANSWERED' });
    expect(mockOrderService.updateOrderStatus).not.toHaveBeenCalled();
  });

  test('stays waiting when the order could not be changed', async () => {
    const w = world();
    await cancelBy(w, 'u1');
    mockOrderService.updateOrderStatus.mockRejectedValueOnce(new Error('db'));
    await expect(decide.approve(args(w))).rejects.toThrow('db');
    expect(w.state.rows[0]).toMatchObject({ status: 'PENDING', decidedBy: null });
  });

  test('a refusal needs a reason from the list of its kind', async () => {
    const w = world();
    await cancelBy(w, 'u1');
    await expect(decide.reject(args(w, { code: 'SIZE_UNAVAILABLE' }))).rejects.toMatchObject({ statusCode: 400 });
    expect(w.state.rows[0].status).toBe('PENDING');
  });

  test('the reminder goes out once and does not make the packer read again', async () => {
    const w = world();
    await cancelBy(w, 'u1');
    const version = w.state.rows[0].updatedAt;
    const late = Date.now();
    expect(await decide.remindOverdue({ prisma: w.prisma, now: late })).toEqual({ reminded: 1 });
    expect(await decide.remindOverdue({ prisma: w.prisma, now: late })).toEqual({ reminded: 0 });
    await expect(decide.approve(args(w, { version }))).resolves.toMatchObject({ status: 'APPROVED' });
  });
});
