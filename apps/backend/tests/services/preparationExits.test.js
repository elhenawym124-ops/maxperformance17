const mockPrisma = {
  company: { findUnique: jest.fn() },
  orderStatusConfig: { findMany: jest.fn() },
  orderStatusHistory: { findMany: jest.fn() },
  $queryRawUnsafe: jest.fn(),
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(() => mockPrisma) }));

const { getPreparationExits, describeActor, cleanReason, resolveRange } = require('../../services/preparationExitsService');
const { loadPreparationQueueMembership } = require('../../services/preparationQueueService');

const exit = (id, over = {}) => ({
  id, orderNumber: `ORD-${id}`, status: 'SHIPPED', customStatusCode: null, prepStatus: null, turboTrackingNumber: null,
  customerName: 'عميل', customerPhone: null, firstName: null, lastName: null, phone: '0100', fromStage: 'PREPARING',
  toStatus: 'SHIPPED', at: new Date('2026-12-28T16:00:00Z'), userName: 'Turbo Sync', changedBy: 'SYSTEM', providerKey: null,
  reason: 'تحديث تلقائي من تربو (processing)', ...over,
});

const mockRows = (rows, queueRows = []) => {
  mockPrisma.$queryRawUnsafe.mockImplementation(async (sql) => (sql.includes('COUNT(*)') ? queueRows : rows));
};

describe('preparation exits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.findUnique.mockResolvedValue({ timezone: 'Africa/Cairo', settings: null });
    mockPrisma.orderStatusHistory.findMany.mockResolvedValue([]);
    mockPrisma.orderStatusConfig.findMany.mockResolvedValue([
      { code: 'PENDING', statusType: 'order', mapsToSystem: null },
      { code: 'NO_CODE', statusType: 'preparation', mapsToSystem: 'PENDING' },
      { code: 'WITH_CAPTAIN', statusType: 'shipping', mapsToSystem: 'SHIPPED' },
      { code: 'DELAYED_CAPTAIN', statusType: 'shipping', mapsToSystem: 'ON_HOLD' },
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
