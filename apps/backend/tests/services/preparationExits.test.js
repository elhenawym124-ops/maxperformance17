const mockPrisma = {
  company: { findUnique: jest.fn() },
  orderStatusConfig: { findMany: jest.fn() },
  orderStatusHistory: { findMany: jest.fn() },
  $queryRawUnsafe: jest.fn(),
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(() => mockPrisma) }));

const { getPreparationExits, checkReturnToPreparation, describeActor, cleanReason, resolveRange } = require('../../services/preparationExitsService');
const { loadPreparationQueueMembership } = require('../../services/preparationQueueService');

const exit = (id, over = {}) => ({
  id, orderNumber: `ORD-${id}`, status: 'SHIPPED', customStatusCode: null, prepStatus: null, trackingNumber: null,
  nextStatus: null, cameBack: null,
  customerName: 'عميل', customerPhone: null, firstName: null, lastName: null, phone: '0100', fromStage: 'PREPARING',
  toStatus: 'SHIPPED', at: new Date('2026-12-28T16:00:00Z'), userName: 'Turbo Sync', changedBy: 'SYSTEM', providerKey: null,
  reason: 'تحديث تلقائي من تربو (processing)', ...over,
});

const mockRows = (rows, queueRows = [], insideMoves = []) => {
  mockPrisma.$queryRawUnsafe.mockImplementation(async (sql) => {
    if (sql.includes('COUNT(*)')) return queueRows;
    return sql.includes('FROM moves e') ? insideMoves : rows;
  });
};

describe('preparation exits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.findUnique.mockResolvedValue({ timezone: 'Africa/Cairo', settings: null });
    mockPrisma.orderStatusHistory.findMany.mockResolvedValue([]);
    mockPrisma.orderStatusConfig.findMany.mockResolvedValue([
      { code: 'PENDING', name: 'قيد الانتظار', isSystemStatus: true, statusType: 'order', mapsToSystem: null },
      { code: 'PACKAGED', name: 'تم التغليف', isSystemStatus: true, statusType: 'preparation', mapsToSystem: null },
      { code: 'READY_TO_SHIP', name: 'جاهز للشحن', isSystemStatus: true, statusType: 'shipping', mapsToSystem: null },
      { code: 'NO_CODE', name: 'بدون كود', isSystemStatus: false, statusType: 'preparation', mapsToSystem: 'PENDING' },
      { code: 'WITH_CAPTAIN', name: 'مع الكابتن', isSystemStatus: false, statusType: 'shipping', mapsToSystem: 'SHIPPED' },
      { code: 'DELAYED_CAPTAIN', name: 'مؤجل', isSystemStatus: false, statusType: 'shipping', mapsToSystem: 'ON_HOLD' },
    ]);
  });

  it('puts every order in one group and the groups add up to the total', async () => {
    mockRows([
      exit('1'),
      exit('2', { toStatus: 'WITH_CAPTAIN', customStatusCode: 'WITH_CAPTAIN' }),
      exit('3', { status: 'PENDING', toStatus: 'PENDING', userName: 'منى', changedBy: 'u1', reason: 'تغيير الحالة من CONFIRMED إلى PENDING' }),
      exit('4', { status: 'CANCELLED', toStatus: 'CANCELLED', userName: 'WhatsApp Bot', changedBy: 'SYSTEM_WHATSAPP', reason: 'العميل طلب إلغاء الطلب' }),
      exit('5', { status: 'SHORTAGE_FAILED', toStatus: 'SHORTAGE_FAILED', userName: 'System Automation', changedBy: 'SYSTEM_AUTO', reason: 'Auto-changed by rule: after 7 Days' }),
      exit('6', { status: 'PROCESSING', prepStatus: 'PACKAGED' }),
    ]);
    const data = await getPreparationExits({ companyId: 'c1' });
    expect(Object.fromEntries(data.groups.map((g) => [g.key, g.count]))).toEqual({
      to_confirm: 1, cancelled: 1, shortage: 1, returned: 1, shipped: 2,
    });
    expect(data.groups.reduce((sum, g) => sum + g.count, 0)).toBe(data.total);
    expect(data.groups.find((g) => g.key === 'to_confirm').auto).toBe(0);
    expect(data.rows.find((r) => r.id === '6').nowStatus).toBe('PACKAGED');
  });

  it('offers a return only for orders no carrier holds', async () => {
    mockRows([
      exit('1'),
      exit('2', { status: 'CANCELLED', toStatus: 'CANCELLED' }),
      exit('3', { status: 'ON_HOLD', toStatus: 'ON_HOLD' }),
      exit('4', { status: 'ON_HOLD', toStatus: 'DELAYED_CAPTAIN', customStatusCode: 'DELAYED_CAPTAIN' }),
      exit('5', { status: 'CANCELLED', toStatus: 'SHIPPED' }),
    ]);
    const { rows } = await getPreparationExits({ companyId: 'c1', canChangeStatus: true });
    expect(rows.filter((r) => r.canReturn).map((r) => r.id)).toEqual(['2', '3']);
    const readOnly = await getPreparationExits({ companyId: 'c1' });
    expect(readOnly.rows.some((r) => r.canReturn)).toBe(false);
  });

  it('filters by group, stage and actor, and keeps the group counts of the whole period', async () => {
    mockRows([exit('1'), exit('2', { fromStage: 'READY' }), exit('3', { fromStage: 'READY', userName: 'Mega', providerKey: 'MEGA' }),
      exit('4', { status: 'CANCELLED', toStatus: 'CANCELLED' })]);
    const data = await getPreparationExits({ companyId: 'c1', query: { group: 'shipped', stage: 'READY', actor: 'carrier:Mega' } });
    expect(data.rows.map((r) => r.id)).toEqual(['3']);
    expect(data.total).toBe(4);
    expect(data.stages).toEqual([{ code: 'READY', count: 2 }, { code: 'PREPARING', count: 1 }]);
    expect(data.actors.map((a) => [a.key, a.count])).toEqual([['carrier:Turbo', 2], ['carrier:Mega', 1]]);
  });

  const cancelled = (id, over = {}) => exit(id, {
    status: 'CANCELLED', toStatus: 'CANCELLED', userName: 'منى', changedBy: 'u1', reason: 'غالي', ...over,
  });
  const attentionOf = (data) => Object.fromEntries(data.attention.map((item) => [item.key, item.count]));

  it('points out what needs a person: cancelled but shipped, cancelled while prepared, shortage expired', async () => {
    mockRows([
      exit('shipped'),
      cancelled('out', { status: 'RETURNED', nextStatus: 'SHIPPED' }),
      cancelled('out-now', { status: 'ON_HOLD', customStatusCode: 'DELAYED_CAPTAIN', nextStatus: 'PENDING' }),
      cancelled('came-back', { status: 'RETURNED', nextStatus: 'RETURNED' }),
      cancelled('confirmed-again', { status: 'SHIPPED', nextStatus: 'READY_TO_SHIP', cameBack: true }),
      cancelled('work', { fromStage: 'PACKAGED' }),
      cancelled('early', { fromStage: 'CONFIRMED' }),
      exit('short', { status: 'SHORTAGE_FAILED', toStatus: 'SHORTAGE_FAILED', fromStage: 'STOCK_SHORTAGE' }),
    ]);
    const data = await getPreparationExits({ companyId: 'c1' });
    expect(Object.fromEntries(data.rows.map((r) => [r.id, r.flag]))).toEqual({
      shipped: null, out: 'cancelled_shipped', 'out-now': 'cancelled_shipped', 'came-back': null,
      'confirmed-again': null, work: 'cancelled_in_work', early: null, short: 'shortage_expired',
    });
    expect(attentionOf(data)).toEqual({ cancelled_shipped: 2, cancelled_in_work: 1, shortage_expired: 1 });
    const flagged = await getPreparationExits({ companyId: 'c1', query: { flag: 'cancelled_shipped' } });
    expect(flagged.rows.map((r) => r.id)).toEqual(['out', 'out-now']);
  });

  it('keeps the normal shipping apart and counts what left before it was ready', async () => {
    mockRows([exit('1'), exit('2', { fromStage: 'QUALITY_CHECK' }), exit('3', { fromStage: 'READY' }), cancelled('4')]);
    const data = await getPreparationExits({ companyId: 'c1', query: { group: 'not_shipped' } });
    expect([data.notShipped, data.shippedEarly, data.total]).toEqual([1, 2, 4]);
    expect(data.rows.map((r) => r.id)).toEqual(['4']);
    const early = await getPreparationExits({ companyId: 'c1', query: { group: 'shipped', early: '1' } });
    expect(early.rows.map((r) => r.id)).toEqual(['1', '2']);
  });

  it('does not call the customer automatic', async () => {
    mockRows([
      cancelled('1', { userName: 'WhatsApp Bot', changedBy: 'SYSTEM_WHATSAPP' }),
      cancelled('2', { userName: 'System Automation', changedBy: 'SYSTEM_AUTO' }), cancelled('3'),
    ]);
    const data = await getPreparationExits({ companyId: 'c1' });
    expect(data.groups).toEqual([{ key: 'cancelled', count: 3, auto: 1, byCustomer: 1 }]);
  });

  it('lists orders that changed tab inside the queue once, and never one that left', async () => {
    const inside = (id, over) => exit(id, { status: 'PROCESSING', prepStatus: 'PACKAGED', userName: 'علي', changedBy: 'u2', reason: null, ...over });
    mockRows([exit('left')], [], [
      inside('left', { fromStage: 'PREPARING', toStatus: 'PACKAGED' }),
      inside('a', { fromStage: 'PREPARING', toStatus: 'PROCESSING' }),
      inside('a', { fromStage: 'QUALITY_CHECK', toStatus: 'PACKAGED' }),
      inside('a', { fromStage: 'CONFIRMED', toStatus: 'QUALITY_CHECK' }),
      inside('b', { fromStage: 'CONFIRMED', toStatus: 'PENDING_PREPARATION' }),
      inside('c', { fromStage: 'CONFIRMED', toStatus: 'NO_CODE' }),
    ]);
    const data = await getPreparationExits({ companyId: 'c1', query: { group: 'inside' } });
    expect(data.rows.map((r) => [r.id, r.group, r.fromStage, r.toStatus])).toEqual([
      ['a', 'inside', 'QUALITY_CHECK', 'PACKAGED'], ['c', 'inside', 'CONFIRMED', 'NO_CODE'],
    ]);
    expect([data.inside, data.total]).toEqual([2, 1]);
  });

  it("uses the company's own status names and every carrier's waybill", async () => {
    mockRows([exit('1', { trackingNumber: 'HZ1' })]);
    const data = await getPreparationExits({ companyId: 'c1' });
    expect(data.statusNames).toMatchObject({ PACKAGED: 'تم التغليف', WITH_CAPTAIN: 'مع الكابتن' });
    expect(data.rows[0].trackingNumber).toBe('HZ1');
  });

  it('reads the order again before a return and refuses what must not come back', async () => {
    mockRows([
      cancelled('ok'), exit('shipped-since', { status: 'SHIPPED', toStatus: 'CANCELLED' }),
      exit('queue', { status: 'CONFIRMED', toStatus: 'CANCELLED' }), cancelled('asked', { reason: 'العميل طلب الإلغاء' }),
    ]);
    const numbers = ['ORD-ok', 'ORD-shipped-since', 'ORD-queue', 'ORD-asked', 'ORD-other-company'];
    const problems = await checkReturnToPreparation({ companyId: 'c1', orderNumbers: numbers });
    expect(numbers.map((n) => Boolean(problems.get(n)))).toEqual([false, true, true, true, true]);
    const agreed = await checkReturnToPreparation({ companyId: 'c1', orderNumbers: ['ORD-asked'], customerAskedConfirmed: true });
    expect(agreed.get('ORD-asked')).toBeNull();
  });

  it('answers a search with orders still in the queue and orders that never reached it', async () => {
    const none = { fromStage: null, toStatus: null, at: null };
    mockRows([exit('1', { ...none, status: 'PROCESSING', prepStatus: 'QUALITY_CHECK' }), exit('2', { ...none, status: 'PENDING' }), exit('3')]);
    const data = await getPreparationExits({ companyId: 'c1', query: { q: 'ORD-', group: 'cancelled' } });
    expect(data.rows.map((r) => r.group)).toEqual(['in_queue', 'never', 'shipped']);
    expect(data.groups).toEqual([]);
    expect(data.rows[1].by).toBeNull();
  });

  it('sends the company and the search text as parameters, with wildcards escaped', async () => {
    mockRows([]);
    await getPreparationExits({ companyId: 'c1', query: { q: "50%' OR 1=1" } });
    const [sql, companyId, , pattern] = mockPrisma.$queryRawUnsafe.mock.calls.find(([text]) => text.includes('touched'));
    expect(companyId).toBe('c1');
    expect(pattern).toBe("%50\\%' OR 1=1%");
    expect(sql).not.toContain('OR 1=1');
  });

  it('builds the story of an order from the stage it was really in, skipping repeated rows', async () => {
    mockRows([exit('1')]);
    const at = (h) => new Date(`2026-12-28T${h}:00:00Z`);
    mockPrisma.orderStatusHistory.findMany.mockResolvedValue([
      { orderId: '1', status: 'CONFIRMED', oldStatus: 'PENDING', createdAt: at('10'), userName: 'منى', changedBy: 'u1' },
      { orderId: '1', status: 'PREPARING', oldStatus: 'CONFIRMED', createdAt: at('11'), userName: 'علي', changedBy: 'u2' },
      { orderId: '1', status: 'PREPARING', oldStatus: 'PREPARING', createdAt: at('12'), userName: 'علي', changedBy: 'u2' },
      { orderId: '1', status: 'PROCESSING', oldStatus: 'PROCESSING', createdAt: at('13'), userName: 'WhatsApp Bot', changedBy: 'SYSTEM_WHATSAPP' },
      { orderId: '1', status: 'SHIPPED', oldStatus: 'PROCESSING', createdAt: at('16'), userName: 'Turbo Sync', changedBy: 'SYSTEM' },
    ]);
    const { rows } = await getPreparationExits({ companyId: 'c1' });
    expect(rows[0].moves.map((m) => [m.from, m.to, m.by.kind])).toEqual([
      ['PENDING', 'CONFIRMED', 'person'], ['CONFIRMED', 'PREPARING', 'person'], ['PREPARING', 'SHIPPED', 'carrier'],
    ]);
  });

  it('counts the queue with the rule the queue list applies', async () => {
    mockRows([], [
      { status: 'CONFIRMED', customStatusCode: null, prepStatus: null, count: 4 },
      { status: 'PROCESSING', customStatusCode: null, prepStatus: 'PACKAGED', count: 3 },
      { status: 'PENDING', customStatusCode: 'NO_CODE', prepStatus: null, count: 2 },
      { status: 'PENDING', customStatusCode: null, prepStatus: null, count: 50 },
      { status: 'ON_HOLD', customStatusCode: 'DELAYED_CAPTAIN', prepStatus: 'PACKAGED', count: 9 },
      { status: 'PARTIALLY_DELIVERED', customStatusCode: null, prepStatus: 'READY', count: 5 },
    ]);
    const membership = await loadPreparationQueueMembership('c1');
    expect(await membership.countInQueue()).toBe(9);
    expect(membership.queueCodes).toEqual(expect.arrayContaining(['CONFIRMED', 'PACKAGED', 'ON_HOLD_PREP', 'NO_CODE']));
    expect(membership.queueCodes).not.toContain('PENDING');
  });

  it('names who moved the order', () => {
    expect(describeActor({ userName: null, changedBy: 'SYSTEM', reason: 'تم إنشاء الشحنة وتوجيهها لشركة LG_EXPRESS بنجاح' })).toEqual({ kind: 'carrier', name: 'LG Express' });
    expect(describeActor({ userName: 'System', changedBy: null })).toEqual({ kind: 'system', name: '' });
    expect(describeActor({ userName: 'منى', changedBy: 'u1', reason: 'اتشحن مع Turbo' })).toEqual({ kind: 'person', name: 'منى' });
  });

  it('keeps what was said and drops machine sentences', () => {
    expect(cleanReason('تغيير الحالة من CONFIRMED إلى PENDING')).toBeNull();
    expect(cleanReason('تحديث حالة شحنة ميجا إلى SHIPPED (تم استلام البيك أب)')).toBe('تم استلام البيك أب');
    expect(cleanReason('تحديث تلقائي من تربو (processing)')).toBeNull();
    expect(cleanReason('العميل طلب الإلغاء')).toBe('العميل طلب الإلغاء');
  });

  it('reads days in the company time zone and caps the range', () => {
    const { start, end } = resolveRange({ from: '2026-12-28', to: '2026-12-28' }, 'Africa/Cairo');
    expect(start.toISOString()).toBe('2026-12-27T22:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-28T21:59:59.999Z');
    const long = resolveRange({ from: '2020-01-01', to: '2026-12-28' }, 'Africa/Cairo');
    expect((long.end - long.start) / 86400000).toBeLessThanOrEqual(92);
  });
});
