const {
  CUSTOMER_WHATSAPP,
  EMPLOYEE,
  UNCONFIRMED,
  ONLINE_PAYMENT,
  AI_AGENT,
  EMPLOYEE_LEGACY,
  nextConfirmationSource,
  classifyConfirmation,
  buildConfirmationSourceWhere,
  recordLateCustomerConfirmation,
  createConfirmationBreakdown,
} = require('../../services/orderConfirmationSource');

const STAFF = 'cmstaff000000000000000001';
const BRIDGE = 'cmbridge00000000000000001';
const NEW = '2027-02-01T10:00:00Z';
const OLD = '2026-12-01T10:00:00Z';

describe('what is stored when an order is confirmed', () => {
  const pending = { status: 'PENDING', createdAt: NEW };

  test.each([
    ['the customer presses the WhatsApp button', { actor: 'SYSTEM_WHATSAPP' }, CUSTOMER_WHATSAPP],
    ['staff confirm it', { actor: STAFF, requested: EMPLOYEE }, EMPLOYEE],
    ['staff pass it on', { actor: STAFF, requested: UNCONFIRMED }, UNCONFIRMED],
    ['staff choose the status without being asked', { actor: STAFF }, EMPLOYEE],
    ['the AI service confirms it', { actor: 'ai-service' }, AI_AGENT],
    ['the AI user of the company confirms it', { actor: BRIDGE, aiActorId: BRIDGE }, AI_AGENT],
    ['a deposit is paid', { actor: 'SYSTEM_COD_DEPOSIT' }, ONLINE_PAYMENT],
    ['an automatic rule moves it', { actor: 'SYSTEM_AUTO' }, UNCONFIRMED],
    ['nobody is named', { actor: null }, UNCONFIRMED],
  ])('%s', (_name, input, expected) => {
    expect(nextConfirmationSource({ order: pending, ...input })).toBe(expected);
  });

  test('a choice only counts for staff, never for an automatic actor', () => {
    expect(nextConfirmationSource({ order: pending, actor: 'SYSTEM_AUTO', requested: EMPLOYEE })).toBe(UNCONFIRMED);
  });

  test.each([CUSTOMER_WHATSAPP, EMPLOYEE, ONLINE_PAYMENT])('a real confirmation is never replaced (%s)', (stored) => {
    const order = { status: 'PROCESSING', confirmationSource: stored, createdAt: NEW };
    expect(nextConfirmationSource({ order, actor: STAFF, requested: UNCONFIRMED })).toBe(stored);
    expect(nextConfirmationSource({ order, actor: STAFF })).toBe(stored);
  });

  test('passed on, then really confirmed', () => {
    const order = { status: 'CONFIRMED', confirmationSource: UNCONFIRMED, createdAt: NEW };
    expect(nextConfirmationSource({ order, actor: 'SYSTEM_WHATSAPP' })).toBe(CUSTOMER_WHATSAPP);
    expect(nextConfirmationSource({ order, actor: STAFF, requested: EMPLOYEE })).toBe(EMPLOYEE);
  });

  test('putting an order back to CONFIRMED from the warehouse is not a confirmation', () => {
    expect(nextConfirmationSource({ order: { status: 'PROCESSING', confirmationSource: UNCONFIRMED, createdAt: NEW }, actor: STAFF })).toBe(UNCONFIRMED);
    expect(nextConfirmationSource({ order: { status: 'PROCESSING', createdAt: NEW }, actor: STAFF })).toBe(UNCONFIRMED);
    expect(nextConfirmationSource({ order: { status: 'PROCESSING', createdAt: OLD, confirmedBy: STAFF }, actor: STAFF })).toBeNull();
  });

  test('an older WhatsApp confirmation survives a later change by staff', () => {
    const order = { status: 'PROCESSING', createdAt: OLD, confirmedBy: 'SYSTEM_WHATSAPP' };
    expect(nextConfirmationSource({ order, actor: STAFF })).toBe(CUSTOMER_WHATSAPP);
  });
});

describe('reading the source of an order', () => {
  test.each([
    ['stored', { status: 'SHIPPED', confirmationSource: EMPLOYEE, createdAt: NEW }, {}, EMPLOYEE],
    ['old, by WhatsApp', { status: 'DELIVERED', confirmedBy: 'SYSTEM_WHATSAPP', createdAt: OLD }, {}, CUSTOMER_WHATSAPP],
    ['old, WhatsApp first and staff after', { status: 'DELIVERED', confirmedBy: STAFF, createdAt: OLD }, { earlierActors: ['SYSTEM_WHATSAPP', STAFF] }, CUSTOMER_WHATSAPP],
    ['old, by staff', { status: 'DELIVERED', confirmedBy: STAFF, createdAt: OLD }, {}, EMPLOYEE_LEGACY],
    ['old, entered by staff already confirmed', { status: 'DELIVERED', createdBy: STAFF, createdAt: OLD }, {}, EMPLOYEE_LEGACY],
    ['old, by the AI user', { status: 'DELIVERED', confirmedBy: BRIDGE, createdAt: OLD }, { aiActorId: BRIDGE }, AI_AGENT],
    ['old, shipped with nobody confirming', { status: 'DELIVERED', createdAt: OLD }, {}, UNCONFIRMED],
    ['new, moved on with no confirmation', { status: 'PROCESSING', createdBy: STAFF, createdAt: NEW }, {}, UNCONFIRMED],
    ['still waiting', { status: 'PENDING', createdAt: NEW }, {}, null],
    ['put back to waiting after staff confirmed it', { status: 'PENDING', createdAt: NEW }, { earlierActors: [STAFF] }, null],
    ['old, moved by an automatic rule', { status: 'DELIVERED', confirmedBy: 'SYSTEM_AUTO', confirmedAt: OLD, createdAt: OLD }, {}, UNCONFIRMED],
    ['waiting under a custom status', { status: 'PENDING', customStatusCode: 'NO_ANSWER', createdAt: NEW }, {}, null],
    ['pending but already in preparation', { status: 'PENDING', metadata: '{"preparationStatus":"PREPARING"}', createdAt: NEW }, {}, UNCONFIRMED],
    ['cancelled before anyone confirmed it', { status: 'CANCELLED', createdAt: NEW }, {}, null],
    ['a cashier sale', { status: 'DELIVERED', sourceType: 'pos', createdAt: NEW }, {}, null],
    ['duplicate', { status: 'DUPLICATE_ORDER', createdAt: NEW }, {}, null],
  ])('%s', (_name, order, context, expected) => {
    expect(classifyConfirmation(order, context)).toBe(expected);
  });
});

describe('orders list filter', () => {
  test('ignores empty and unknown values', () => {
    expect(buildConfirmationSourceWhere(undefined)).toBeNull();
    expect(buildConfirmationSourceWhere('nope, ')).toBeNull();
  });

  test('covers older orders and joins several choices', () => {
    const where = buildConfirmationSourceWhere('customer_whatsapp');
    expect(where.OR[0]).toEqual({ confirmationSource: CUSTOMER_WHATSAPP });
    expect(where.OR[1].confirmationSource).toBeNull();
    expect(JSON.stringify(where.OR[1])).toContain('SYSTEM_WHATSAPP');
    // Never stored, so only worked out
    expect(buildConfirmationSourceWhere('EMPLOYEE_LEGACY').OR).toHaveLength(1);
    expect(buildConfirmationSourceWhere('AI_AGENT,UNCONFIRMED').OR).toHaveLength(2);
  });
});

describe('the customer presses confirm after staff passed the order on', () => {
  const makePrisma = (count = 1) => ({
    order: { updateMany: jest.fn().mockResolvedValue({ count }) },
    orderStatusHistory: { create: jest.fn().mockResolvedValue({}) },
  });
  const passed = { id: 'o1', companyId: 'c1', status: 'CONFIRMED', confirmationSource: UNCONFIRMED, confirmedAt: NEW, createdAt: NEW };

  test('it becomes confirmed by the customer and is written in the log', async () => {
    const prisma = makePrisma();
    await expect(recordLateCustomerConfirmation(prisma, passed)).resolves.toBe(true);
    expect(prisma.order.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'o1', companyId: 'c1' },
      data: { confirmationSource: CUSTOMER_WHATSAPP },
    });
    expect(prisma.order.updateMany.mock.calls[0][0].data.confirmedBy).toBeUndefined();
    expect(prisma.orderStatusHistory.create).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['staff had confirmed it', { ...passed, confirmationSource: EMPLOYEE }],
    ['it has left already', { ...passed, status: 'SHIPPED' }],
    ['it is cancelled', { ...passed, status: 'CANCELLED' }],
  ])('nothing changes when %s', async (_name, order) => {
    const prisma = makePrisma();
    await expect(recordLateCustomerConfirmation(prisma, order)).resolves.toBe(false);
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
  });

  test('a parallel change wins', async () => {
    const prisma = makePrisma(0);
    await expect(recordLateCustomerConfirmation(prisma, passed)).resolves.toBe(false);
    expect(prisma.orderStatusHistory.create).not.toHaveBeenCalled();
  });
});

describe('delivery and returns per source', () => {
  test('rates come from finished parcels only', () => {
    const breakdown = createConfirmationBreakdown();
    const whatsapp = { confirmationSource: CUSTOMER_WHATSAPP, status: 'DELIVERED', createdAt: NEW };
    const passed = { confirmationSource: UNCONFIRMED, status: 'SHIPPED', createdAt: NEW };
    breakdown.add(whatsapp, { outcome: 'delivered', total: 100.5 });
    breakdown.add(whatsapp, { outcome: 'delivered', total: 200 });
    breakdown.add(whatsapp, { outcome: 'delivered', total: 50 });
    breakdown.add(whatsapp, { outcome: 'returned', total: 90, shippingCost: 45 });
    breakdown.add(whatsapp, { outcome: 'inTransit', total: 70 });
    breakdown.add({ ...whatsapp, status: 'CANCELLED' }, { outcome: 'notShipped' });
    breakdown.add({ ...whatsapp, status: 'CONFIRMED' }, { outcome: 'notShipped' });
    breakdown.add(passed, { outcome: 'inTransit' });
    breakdown.add({ status: 'PENDING', createdAt: NEW }, { outcome: 'notShipped' });
    breakdown.add({ status: 'CANCELLED', createdAt: NEW }, { outcome: 'notShipped' });
    breakdown.add({ status: 'TRASH', createdAt: NEW }, { outcome: 'notShipped' });
    breakdown.add({ status: 'DELIVERED', sourceType: 'pos', createdAt: NEW }, { outcome: 'delivered', total: 999 });

    const { confirmationSources, confirmationSummary } = breakdown.result();
    expect(confirmationSources).toEqual([
      {
        key: CUSTOMER_WHATSAPP, totalOrders: 7, cancelledBeforeShipping: 1, awaitingShipping: 1, totalShipped: 5,
        delivered: 3, returned: 1, inTransit: 1, deliveryRate: 75, returnRate: 25, codCollected: 350.5, lostShipping: 45,
      },
      {
        key: UNCONFIRMED, totalOrders: 1, cancelledBeforeShipping: 0, awaitingShipping: 0, totalShipped: 1,
        delivered: 0, returned: 0, inTransit: 1, deliveryRate: 0, returnRate: 0, codCollected: 0, lostShipping: 0,
      },
    ]);
    expect(confirmationSummary).toEqual({ awaitingConfirmation: 1, cancelledBeforeConfirmation: 1 });
  });

  test('a prepaid parcel is compared on its own', () => {
    const breakdown = createConfirmationBreakdown();
    const order = { confirmationSource: UNCONFIRMED, status: 'DELIVERED', createdAt: NEW };
    breakdown.add({ ...order, metadata: '{"kashierConfirmedAt":"2027-02-01"}' }, { outcome: 'delivered' });
    breakdown.add({ ...order, metadata: '{"walletPaymentProof":{"status":"REJECTED"}}' }, { outcome: 'delivered' });
    expect(breakdown.result().confirmationSources.map((row) => [row.key, row.delivered])).toEqual([
      [UNCONFIRMED, 1],
      [ONLINE_PAYMENT, 1],
    ]);
  });
});
