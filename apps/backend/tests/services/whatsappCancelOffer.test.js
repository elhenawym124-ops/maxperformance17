const mockSetStatus = jest.fn();
const mockSend = { sendButtons: jest.fn(), sendList: jest.fn(), sendText: jest.fn() };
const mockTellStaff = jest.fn();
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => null }));
jest.mock('../../services/orderService', () => ({ updateOrderStatus: mockSetStatus }));
jest.mock('../../services/whatsapp/WhatsAppMessageHandler', () => mockSend);
jest.mock('../../services/preparationRequests/notify', () => ({ tellOrderStaff: mockTellStaff }));

const policy = require('../../services/preparationRequests/policy');
const cancelOffer = require('../../services/whatsapp/cancelOffer');
const scheduled = require('../../services/scheduledOrderService');

const MINUTE = 60 * 1000;

function world({ status = 'PENDING', on = true, provider = 'META_CLOUD', printCount = 0, wrote = [], history = [] } = {}) {
  let clock = 0;
  let queue = Promise.resolve();
  const db = {
    order: { id: 'o1', companyId: 'c1', orderNumber: '100', customerName: 'سارة علي', status, metadata: null },
    events: [], history, wrote, printCount,
  };
  const matches = (event, where) => where.action.in.includes(event.action) && event.createdAt >= where.createdAt.gte;
  const prisma = {
    // One at a time, as the row lock on the order makes it.
    $transaction: (work) => { queue = queue.then(() => work(prisma), () => work(prisma)); return queue; },
    $queryRaw: async () => [],
    company: { findUnique: async () => ({ settings: JSON.stringify({ orderPreparation: { cancelOffer: on } }) }) },
    whatsAppSession: { findUnique: async () => ({ provider }) },
    orderInvoice: { findFirst: async () => ({ printCount: db.printCount }) },
    order: {
      findFirst: async ({ where }) => (where.id === 'o1' && where.companyId === 'c1' ? { ...db.order } : null),
      findUnique: async () => ({ ...db.order }),
      update: async ({ data }) => { const { statusHistory, ...rest } = data; Object.assign(db.order, rest); },
    },
    orderStatusHistory: { findFirst: async () => db.history[0] || null },
    whatsAppMessage: { findMany: async () => db.wrote.map((content) => ({ content })) },
    activityLog: {
      create: async ({ data }) => { const row = { ...data, id: `e${clock}`, createdAt: new Date(Date.now() + (clock += 1)) }; db.events.push(row); return row; },
      findFirst: async ({ where }) => [...db.events].reverse().find((event) => matches(event, where)) || null,
      findMany: async ({ where }) => db.events.filter((e) => e.action === where.action && e.createdAt <= where.createdAt.lte && e.createdAt >= where.createdAt.gte),
    },
  };
  mockSetStatus.mockImplementation(async (_id, _company, next) => { db.order.status = next; return { ...db.order }; });
  const at = { prisma, companyId: 'c1', sessionId: 's1', remoteJid: '20100@s.whatsapp.net' };
  return {
    db,
    prisma,
    press: () => cancelOffer.offer({ ...at, order: { ...db.order } }),
    answer: (id) => cancelOffer.handleAnswer({ ...at, id }),
    keep: () => cancelOffer.keep({ prisma, order: { ...db.order } }),
    wait: (minutes) => { db.events.forEach((event) => { event.createdAt = new Date(event.createdAt - minutes * MINUTE); }); return cancelOffer.closeUnanswered({ prisma }); },
    outcomes: () => db.events.map((event) => JSON.parse(event.metadata).outcome || JSON.parse(event.metadata).reason || 'asked'),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  policy._clearCache();
  Object.values(mockSend).forEach((send) => send.mockResolvedValue({}));
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('the customer presses cancel', () => {
  test('is asked once, and nothing is cancelled yet', async () => {
    const w = world();
    expect(await w.press()).toMatchObject({ asked: true });
    const [, , text, buttons] = mockSend.sendButtons.mock.calls[0];
    expect(text).toContain('يا سارة');
    expect(text).toContain('100');
    expect(buttons.map((b) => b.text)).toEqual(['تغيير مقاس أو لون', 'تأجيل الأوردر', 'إلغاء الأوردر']);
    expect(mockSetStatus).not.toHaveBeenCalled();
    // A second press is an answer: the caller cancels.
    expect(await w.press()).toBeNull();
    expect(mockSend.sendButtons).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['the company did not turn it on', { on: false }],
    ['the warehouse started', { status: 'PROCESSING' }],
    ['the invoice is printed', { status: 'CONFIRMED', printCount: 1 }],
    ['the connection has no buttons', { provider: 'BAILEYS' }],
  ])('is not asked when %s', async (_why, options) => {
    const w = world(options);
    expect(await w.press()).toBeNull();
    expect(mockSend.sendButtons).not.toHaveBeenCalled();
    expect(w.db.events).toHaveLength(0);
  });

  test('a question that could not be sent does not hold the cancel', async () => {
    const w = world();
    mockSend.sendButtons.mockRejectedValue(new Error('131042'));
    expect(await w.press()).toBeNull();
    expect(w.outcomes()).toEqual(['asked', 'NOT_SENT']);
  });
});

describe('the answer', () => {
  test('cancel: cancelled at once, then the reason', async () => {
    const w = world();
    await w.press();
    await w.answer('cxl_cancel_o1');
    expect(w.db.order.status).toBe('CANCELLED');
    const rows = mockSend.sendList.mock.calls[0][4][0].rows;
    await w.answer(rows[0].id);
    await w.answer(rows[1].id);
    expect(w.outcomes()).toEqual(['asked', 'CANCELLED', 'SIZE']);
  });

  test('a cancel that fails is tried again by itself', async () => {
    const w = world();
    await w.press();
    mockSetStatus.mockRejectedValueOnce(new Error('db'));
    await expect(w.answer('cxl_cancel_o1')).rejects.toThrow('db');
    await w.wait(31);
    expect(w.db.order.status).toBe('CANCELLED');
  });

  test('change: a confirmed order waits for staff, who are told', async () => {
    const w = world({ status: 'CONFIRMED' });
    await w.press();
    await w.answer('cxl_change_o1');
    expect(w.db.order.status).toBe('PENDING');
    expect(mockSend.sendText.mock.calls[0][2]).toContain('المقاس أو اللون');
    expect(mockTellStaff).toHaveBeenCalledTimes(1);
    await w.wait(31);
    expect(w.db.order.status).toBe('PENDING');
  });

  test('later: three days, and another date with one press', async () => {
    const w = world();
    await w.press();
    await w.answer('cxl_later3_o1');
    const days = () => Math.round((w.db.order.scheduledDeliveryDate - Date.now()) / (24 * 60 * MINUTE));
    expect([w.db.order.status, days()]).toEqual(['SCHEDULED', 3]);
    await w.answer('cxl_later14_o1');
    expect(days()).toBe(14);
    // Nobody confirmed it, so on its day it waits for a confirmation.
    expect(JSON.parse(w.db.order.metadata).scheduledReturnStatus).toBe('PENDING');
  });

  test('the warehouse started meanwhile: nothing moves by itself', async () => {
    const w = world({ status: 'CONFIRMED' });
    await w.press();
    w.db.order.status = 'PROCESSING';
    await w.answer('cxl_later3_o1');
    expect(w.db.order.status).toBe('PROCESSING');
    expect(mockTellStaff).toHaveBeenCalledTimes(1);
  });

  test('another company cannot be reached with the id of an order', async () => {
    const w = world();
    expect(await cancelOffer.handleAnswer({ prisma: w.prisma, companyId: 'c2', sessionId: 's', remoteJid: 'j', id: 'cxl_cancel_o1' }))
      .toMatchObject({ success: false });
    expect(mockSetStatus).not.toHaveBeenCalled();
  });

  test('a button of ours only', async () => {
    expect(await world().answer('cancel_order_o1')).toBeNull();
  });
});

describe('no answer', () => {
  test('waits half an hour, then cancels once', async () => {
    const w = world();
    await w.press();
    await w.wait(20);
    expect(w.db.order.status).toBe('PENDING');
    await Promise.all([w.wait(11), cancelOffer.closeUnanswered({ prisma: w.prisma })]);
    expect(w.db.order.status).toBe('CANCELLED');
    expect(mockSetStatus).toHaveBeenCalledTimes(1);
  });

  test('a late "change" brings the order back', async () => {
    const w = world();
    await w.press();
    await w.wait(31);
    await w.answer('cxl_change_o1');
    expect(w.db.order.status).toBe('PENDING');
  });

  test('a customer who writes is not cancelled, unless the words say cancel', async () => {
    const w = world({ status: 'CONFIRMED', wrote: ['عايز 41 بدل 40'] });
    await w.press();
    await w.wait(31);
    expect(w.db.order.status).toBe('PENDING');
    expect(mockTellStaff).toHaveBeenCalledTimes(1);

    const v = world({ wrote: ['الغي الاوردر'] });
    await v.press();
    await v.wait(31);
    expect(v.db.order.status).toBe('CANCELLED');
  });

  test('confirmed again by the customer, or taken in hand by staff: kept', async () => {
    const w = world({ status: 'CONFIRMED' });
    await w.press();
    await w.keep();
    await w.wait(31);
    const v = world({ history: [{ id: 'h' }] });
    await v.press();
    await v.wait(31);
    expect([w.db.order.status, v.db.order.status]).toEqual(['CONFIRMED', 'PENDING']);
    expect(v.outcomes()).toEqual(['asked', 'KEPT']);
  });
});

describe('the order moved while the customer was thinking', () => {
  test.each([
    ['the warehouse took it', { status: 'CONFIRMED' }, (w) => { w.db.order.status = 'PROCESSING'; w.db.history.push({ id: 'packer' }); }],
    ['its invoice was printed', { status: 'CONFIRMED' }, (w) => { w.db.printCount = 1; }],
    ['and the customer wrote something', { status: 'CONFIRMED', wrote: ['عايز 41'] }, (w) => { w.db.order.status = 'PROCESSING'; }],
  ])('%s: the cancel still goes to the order', async (_what, options, move) => {
    const w = world(options);
    await w.press();
    move(w);
    await w.wait(31);
    expect(mockSetStatus.mock.calls.at(-1)[2]).toBe('CANCELLED');
    expect(w.outcomes().at(-1)).toBe('NO_ANSWER');
  });

  test('the parcel left: nothing is changed, and staff are told', async () => {
    const w = world({ status: 'CONFIRMED' });
    await w.press();
    w.db.order.status = 'SHIPPED';
    await w.wait(31);
    expect(mockSetStatus).not.toHaveBeenCalled();
    expect(mockTellStaff).toHaveBeenCalledTimes(1);
  });

  test('cancel pressed after choosing a change is a cancel, in the numbers too', async () => {
    const w = world();
    await w.press();
    await w.answer('cxl_change_o1');
    await w.answer('cxl_cancel_o1');
    expect(w.db.order.status).toBe('CANCELLED');
    expect(w.outcomes()).toEqual(['asked', 'CHANGE', 'CANCELLED']);
  });

  test.each([['بلاش الغاء', 'PENDING'], ['مش عايز ألغي، عايز لون تاني', 'PENDING'], ['الغيه لو سمحت', 'CANCELLED'], ['كنسل', 'CANCELLED']])(
    '"%s" leaves it %s', async (text, status) => {
      const w = world({ wrote: [text] });
      await w.press();
      await w.wait(31);
      expect(w.db.order.status).toBe(status);
    },
  );
});

test('WhatsApp limits: 20 characters on a button, 24 in a list', () => {
  const { TEXTS, REASONS } = cancelOffer;
  [TEXTS.change, TEXTS.later, TEXTS.cancel, TEXTS.week, TEXTS.twoWeeks, TEXTS.whyButton].forEach((text) => expect(text.length).toBeLessThanOrEqual(20));
  Object.values(REASONS).forEach((text) => expect(text.length).toBeLessThanOrEqual(24));
  expect(scheduled).toBeDefined();
});
