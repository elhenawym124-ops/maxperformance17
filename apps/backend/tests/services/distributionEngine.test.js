const {
  getPeriodKey,
  groupMatchesScope,
  computeStrategySelection,
  buildOrderContext,
  resolveCarrierForOrder,
} = require('../../services/shipping/distributionEngine');

const member = (id, extra = {}) => ({
  id,
  shippingCompanyId: `carrier-${id}`,
  batchOrder: 0,
  priority: 100,
  weight: 1,
  quota: null,
  ...extra,
});

const candidate = (id, extraMember = {}) => {
  const m = member(id, extraMember);
  return {
    member: m,
    carrier: { id: m.shippingCompanyId, name: `Carrier ${id}` },
    policy: { priority: m.priority, weight: m.weight, quota: m.quota },
    index: 0,
    orderIndex: Number(m.batchOrder) || 0,
    priority: Number(m.priority) || 100,
    weight: Math.max(1, Number(m.weight) || 1),
    quota: m.quota === null || m.quota === undefined ? null : Number(m.quota),
  };
};

describe('distributionEngine.getPeriodKey', () => {
  const now = new Date('2026-12-19T10:00:00.000Z');
  test('NONE is a single permanent period', () => {
    expect(getPeriodKey('NONE', 'Africa/Cairo', now)).toBe('ALL');
  });
  test('DAILY and MONTHLY use the company timezone', () => {
    expect(getPeriodKey('DAILY', 'Africa/Cairo', now)).toBe('2026-12-19');
    expect(getPeriodKey('MONTHLY', 'Africa/Cairo', now)).toBe('2026-12');
  });
  test('WEEKLY starts on Monday', () => {
    expect(getPeriodKey('WEEKLY', 'Africa/Cairo', now)).toMatch(/^W:2026-12-14$/);
  });
});

describe('distributionEngine.groupMatchesScope', () => {
  const ctx = buildOrderContext({
    governorate: 'القاهرة',
    city: 'مدينة نصر',
    total: 1500,
    paymentMethod: 'CASH',
    paymentStatus: 'PENDING',
    storeId: 'store-1',
  });

  test('empty scope matches everything', () => {
    expect(groupMatchesScope(null, {}, ctx)).toBe(true);
    expect(groupMatchesScope('{}', {}, ctx)).toBe(true);
  });

  test('governorate whitelist and blacklist are normalized', () => {
    expect(groupMatchesScope(JSON.stringify({ governorates: ['القاهرة', 'الجيزة'] }), {}, ctx)).toBe(true);
    expect(groupMatchesScope(JSON.stringify({ governorates: ['الإسكندرية'] }), {}, ctx)).toBe(false);
    expect(groupMatchesScope(JSON.stringify({ excludedGovernorates: ['القاهرة'] }), {}, ctx)).toBe(false);
  });

  test('city, store and COD range filters', () => {
    expect(groupMatchesScope(JSON.stringify({ cities: ['مدينة نصر'] }), {}, ctx)).toBe(true);
    expect(groupMatchesScope(JSON.stringify({ cities: ['المعادي'] }), {}, ctx)).toBe(false);
    expect(groupMatchesScope(JSON.stringify({ storeIds: ['store-1'] }), {}, ctx)).toBe(true);
    expect(groupMatchesScope(JSON.stringify({ storeIds: ['store-2'] }), {}, ctx)).toBe(false);
    expect(groupMatchesScope(JSON.stringify({ maxCod: 1000 }), {}, ctx)).toBe(false);
    expect(groupMatchesScope(JSON.stringify({ minCod: 1000, maxCod: 2000 }), {}, ctx)).toBe(true);
  });

  test('weight, products, working days and hours filters apply from order context', () => {
    const weightedCtx = buildOrderContext({
      governorate: 'القاهرة',
      total: 1000,
      metadata: { totalWeightKg: 4.5 },
      items: [{ productId: 'prod-1', quantity: 1 }, { productId: 'prod-2', quantity: 2 }],
    });
    expect(groupMatchesScope(JSON.stringify({ maxWeightKg: 5 }), {}, weightedCtx)).toBe(true);
    expect(groupMatchesScope(JSON.stringify({ maxWeightKg: 3 }), {}, weightedCtx)).toBe(false);
    expect(groupMatchesScope(JSON.stringify({ minWeightKg: 4 }), {}, weightedCtx)).toBe(true);
    expect(groupMatchesScope(JSON.stringify({ productIds: ['prod-2'] }), {}, weightedCtx)).toBe(true);
    expect(groupMatchesScope(JSON.stringify({ productIds: ['prod-9'] }), {}, weightedCtx)).toBe(false);
    expect(groupMatchesScope(JSON.stringify({ excludeProductIds: ['prod-1'] }), {}, weightedCtx)).toBe(false);

    // 2026-12-19 10:00 UTC = Saturday 12:00 in Africa/Cairo
    const now = new Date('2026-12-19T10:00:00.000Z');
    expect(groupMatchesScope(JSON.stringify({ weekdays: [6] }), {}, weightedCtx, { now })).toBe(true);
    expect(groupMatchesScope(JSON.stringify({ weekdays: [0] }), {}, weightedCtx, { now })).toBe(false);
    expect(groupMatchesScope(JSON.stringify({ hourStart: 10, hourEnd: 14 }), {}, weightedCtx, { now })).toBe(true);
    expect(groupMatchesScope(JSON.stringify({ hourStart: 14, hourEnd: 18 }), {}, weightedCtx, { now })).toBe(false);
    expect(groupMatchesScope(JSON.stringify({ hourStart: 22, hourEnd: 13 }), {}, weightedCtx, { now })).toBe(true);
  });
});

describe('distributionEngine.computeStrategySelection', () => {
  test('ROUND_ROBIN gives one order per carrier and cycles', () => {
    const candidates = [candidate('a'), candidate('b'), candidate('c')];
    let state = { cursor: 0, decisionSeq: 0 };
    let memberStates = new Map();
    const sequence = [];
    for (let i = 0; i < 7; i += 1) {
      const result = computeStrategySelection({
        strategy: 'ROUND_ROBIN',
        candidates,
        groupState: state,
        memberStates,
      });
      sequence.push(result.selected.member.id);
      state = { cursor: result.nextCursor, decisionSeq: i + 1 };
      memberStates = new Map(memberStates);
      for (const update of result.stateUpdates) memberStates.set(update.memberId, update);
    }
    expect(sequence).toEqual(['a', 'b', 'c', 'a', 'b', 'c', 'a']);
  });

  test('WEIGHTED distributes 60/30/10 over ten orders without long bursts', () => {
    const candidates = [
      candidate('a', { weight: 60 }),
      candidate('b', { weight: 30 }),
      candidate('c', { weight: 10 }),
    ];
    let state = { cursor: 0, decisionSeq: 0 };
    let memberStates = new Map();
    const counts = { a: 0, b: 0, c: 0 };
    const sequence = [];
    for (let i = 0; i < 10; i += 1) {
      const result = computeStrategySelection({
        strategy: 'WEIGHTED',
        candidates,
        groupState: state,
        memberStates,
      });
      const id = result.selected.member.id;
      sequence.push(id);
      counts[id] += 1;
      memberStates = new Map(memberStates);
      for (const update of result.stateUpdates) memberStates.set(update.memberId, update);
    }
    expect(counts).toEqual({ a: 6, b: 3, c: 1 });
    // Smooth: first three picks are distributed rather than AAA.
    expect(sequence.slice(0, 3)).not.toEqual(['a', 'a', 'a']);
  });

  test('QUOTA_BATCH fills each carrier quota in batchOrder then moves to the next', () => {
    const candidates = [
      candidate('a', { batchOrder: 0, quota: 3 }),
      candidate('b', { batchOrder: 1, quota: 2 }),
      candidate('c', { batchOrder: 2, quota: 1 }),
    ];
    let memberStates = new Map();
    const sequence = [];
    for (let i = 0; i < 6; i += 1) {
      const result = computeStrategySelection({
        strategy: 'QUOTA_BATCH',
        candidates,
        groupState: { cursor: 0, decisionSeq: i + 1 },
        memberStates,
      });
      expect(result.selected).toBeTruthy();
      sequence.push(result.selected.member.id);
      memberStates = new Map(memberStates);
      for (const update of result.stateUpdates) memberStates.set(update.memberId, update);
    }
    expect(sequence).toEqual(['a', 'a', 'a', 'b', 'b', 'c']);

    const exhausted = computeStrategySelection({
      strategy: 'QUOTA_BATCH',
      candidates,
      groupState: { cursor: 0, decisionSeq: 7 },
      memberStates,
    });
    expect(exhausted.selected).toBeNull();
    expect(exhausted.reason).toBe('GROUP_QUOTA_EXHAUSTED');
  });

  test('QUOTA_BATCH with null quota means unlimited carry', () => {
    const candidates = [
      candidate('a', { batchOrder: 0, quota: 1 }),
      candidate('b', { batchOrder: 1, quota: null }),
    ];
    const first = computeStrategySelection({
      strategy: 'QUOTA_BATCH',
      candidates,
      memberStates: new Map(),
    });
    expect(first.selected.member.id).toBe('a');
    const second = computeStrategySelection({
      strategy: 'QUOTA_BATCH',
      candidates,
      memberStates: new Map([['a', { usedCount: 1, currentWeight: 0 }], ['b', { usedCount: 99, currentWeight: 0 }]]),
    });
    expect(second.selected.member.id).toBe('b');
  });

  test('PRIORITY picks the lower priority number', () => {
    const candidates = [candidate('slow', { priority: 50 }), candidate('fast', { priority: 5 })];
    const result = computeStrategySelection({ strategy: 'PRIORITY', candidates });
    expect(result.selected.member.id).toBe('fast');
  });

  test('LEAST_USED picks the carrier with the lowest used count then priority', () => {
    const candidates = [candidate('a', { priority: 1 }), candidate('b', { priority: 2 })];
    const result = computeStrategySelection({
      strategy: 'LEAST_USED',
      candidates,
      memberStates: new Map([['a', { usedCount: 5, currentWeight: 0 }], ['b', { usedCount: 2, currentWeight: 0 }]]),
    });
    expect(result.selected.member.id).toBe('b');
  });

  test('CHEAPEST picks the lowest configured cost and FASTEST picks the shortest ETA', () => {
    const candidates = [
      { ...candidate('a', { batchOrder: 0 }), cost: 45, etaDays: 4 },
      { ...candidate('b', { batchOrder: 1 }), cost: 30, etaDays: 6 },
      { ...candidate('c', { batchOrder: 2 }), cost: 38, etaDays: 2 },
    ];
    const cheapest = computeStrategySelection({ strategy: 'CHEAPEST', candidates });
    expect(cheapest.selected.member.id).toBe('b');
    const fastest = computeStrategySelection({ strategy: 'FASTEST', candidates });
    expect(fastest.selected.member.id).toBe('c');
  });

  test('returns NO_ELIGIBLE_MEMBER for empty candidate list', () => {
    const result = computeStrategySelection({ strategy: 'ROUND_ROBIN', candidates: [] });
    expect(result.selected).toBeNull();
    expect(result.reason).toBe('NO_ELIGIBLE_MEMBER');
  });
});

describe('distributionEngine.resolveCarrierForOrder carrier fallback policy', () => {
  const quoteCarrier = (id, name) => ({
    id,
    name,
    providerKey: 'QP_EXPRESS',
    integrationMode: 'LIVE',
    isActive: true,
    settings: '{}',
  });

  const buildPrisma = (allowCarrierFallback) => {
    const carriers = [quoteCarrier('c1', 'Carrier One'), quoteCarrier('fb', 'Fallback Co')];
    const group = {
      id: 'g-fallback',
      name: 'Fallback test',
      isActive: true,
      priority: 1,
      strategy: 'QUOTA_BATCH',
      resetPeriod: 'NONE',
      onExhausted: 'NEXT_MEMBER',
      allowCarrierFallback,
      scope: '{}',
      fallbackCarrierIds: JSON.stringify(['fb']),
      // Exhausted quota forces selection to decide whether fallback is allowed.
      members: [{
        id: 'm1',
        shippingCompanyId: 'c1',
        isActive: true,
        priority: 100,
        weight: 1,
        quota: 0,
        cost: null,
        etaDays: null,
        batchOrder: 0,
      }],
    };
    return {
      shippingDistributionGroup: { findMany: jest.fn().mockResolvedValue([group]) },
      shippingCompany: { findMany: jest.fn().mockResolvedValue(carriers) },
      shippingDistributionGroupState: { findUnique: jest.fn().mockResolvedValue(null) },
      shippingDistributionMemberState: { findMany: jest.fn().mockResolvedValue([]) },
      shipment: { groupBy: jest.fn().mockResolvedValue([]) },
    };
  };

  const order = { id: 'o1', governorate: 'القاهرة', city: 'مدينة نصر', total: 300 };

  test('does NOT switch to fallbackCarrierIds or next group when disabled (default)', async () => {
    const prisma = buildPrisma(false);
    const result = await resolveCarrierForOrder({
      prisma,
      companyId: 'company-1',
      order,
      dryRun: true,
    });
    expect(result.found).toBe(false);
    expect(result.carrier).toBeNull();
    expect(result.reason).toBe('GROUP_QUOTA_EXHAUSTED');
    expect(result.final).toBe(true);
  });

  test('uses fallbackCarrierIds only when the group explicitly allows carrier fallback', async () => {
    const prisma = buildPrisma(true);
    const result = await resolveCarrierForOrder({
      prisma,
      companyId: 'company-1',
      order,
      dryRun: true,
    });
    expect(result.found).toBe(true);
    expect(result.carrier.id).toBe('fb');
    expect(result.fallback).toBe(true);
    expect(result.allowCarrierFallback).toBe(true);
  });
});

describe('distributionEngine.resolveCarrierForOrder outside every group', () => {
  const turbo = (id, settings, extra = {}) => ({
    id, name: id, providerKey: 'TURBO', integrationMode: 'LIVE', isActive: true, settings: JSON.stringify(settings), ...extra,
  });
  const accounts = [
    turbo('first', { accountRole: 'primary', isDefaultAccount: false }),
    turbo('second', { accountRole: 'extra', isDefaultAccount: true }),
  ];
  const cairoOnly = (members) => ({
    id: 'g', name: 'Cairo', isActive: true, priority: 1, strategy: 'PRIORITY', scope: JSON.stringify({ governorates: ['القاهرة'] }),
    members: members.map((id) => ({ id: `m-${id}`, shippingCompanyId: id, isActive: true, priority: 100, weight: 1, batchOrder: 0 })),
  });
  const resolve = (carriers, governorate, extra = {}) => {
    const active = carriers.filter((carrier) => carrier.isActive);
    return resolveCarrierForOrder({
      companyId: 'c1',
      order: { id: 'o', governorate, total: 300 },
      dryRun: true,
      prisma: {
        shippingDistributionGroup: { findMany: async () => [cairoOnly(['first'])] },
        shippingCompany: { findMany: async ({ where }) => (where.isActive ? active : carriers.filter((c) => c.providerKey === where.providerKey)) },
        shippingDistributionGroupState: { findUnique: async () => null },
        shippingDistributionMemberState: { findMany: async () => [] },
        shipment: { groupBy: async () => [] },
      },
      ...extra,
    });
  };

  test('goes to the default Turbo account, inside a group the group decides', async () => {
    expect(await resolve(accounts, 'أسيوط')).toMatchObject({ found: true, carrier: { id: 'second' }, reason: 'DEFAULT_ACCOUNT' });
    expect(await resolve(accounts, 'القاهرة')).toMatchObject({ found: true, carrier: { id: 'first' } });
  });

  test('a company with one account is not affected', async () => {
    expect(await resolve([turbo('only', {})], 'أسيوط')).toMatchObject({ found: false, reason: 'NO_ELIGIBLE_CARRIER_IN_GROUPS' });
  });

  test('a group that covers the order but cannot ship it is not overruled', async () => {
    const stopped = [{ ...accounts[0], isActive: false }, accounts[1]];
    expect(await resolve(stopped, 'القاهرة')).toMatchObject({ found: false });
  });

  test('respects the limits of the account and the automatic shipping switch', async () => {
    const limited = [accounts[0], turbo('second', { accountRole: 'extra', isDefaultAccount: true, coverageGovernorates: ['القاهرة'] })];
    expect((await resolve(limited, 'أسيوط')).found).toBe(false);
    expect((await resolve(accounts, 'أسيوط', { stage: 'ON_CONFIRM' })).found).toBe(false);
  });
});
