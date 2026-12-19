const {
  getCarrierRoutingPolicy,
  selectCarrierForOrder,
} = require('../../services/shipping/carrierRoutingService');

const makeCarrier = (id, settings, createdAt = '2026-01-01T00:00:00.000Z') => ({
  id,
  name: `Carrier ${id}`,
  providerKey: 'BOSTA',
  createdAt,
  settings: typeof settings === 'string' ? settings : JSON.stringify(settings),
});

describe('carrierRoutingService.getCarrierRoutingPolicy', () => {
  test('uses safe defaults when routing settings are absent', () => {
    const policy = getCarrierRoutingPolicy(makeCarrier('c1', {}));
    expect(policy).toMatchObject({
      priority: 100,
      coverageGovernorates: [],
      maxCodAmount: null,
      dailyLimit: null,
    });
  });

  test('normalizes coverage governorates and numeric limits', () => {
    const policy = getCarrierRoutingPolicy(
      makeCarrier('c1', {
        routingPriority: '2',
        coverageGovernorates: 'القاهرة، الجيزة\nالإسكندرية',
        maxCodAmount: '5000',
        dailyLimit: '25',
      }),
    );
    expect(policy.priority).toBe(2);
    expect(policy.maxCodAmount).toBe(5000);
    expect(policy.dailyLimit).toBe(25);
    expect(policy.coverageGovernorates).toEqual(
      expect.arrayContaining(['القاهرة', 'الجيزة', 'الإسكندرية']),
    );
    expect(policy.coverageGovernorates).toHaveLength(3);
  });
});

describe('carrierRoutingService.selectCarrierForOrder', () => {
  test('picks the highest priority (lowest number) eligible carrier over insertion order', () => {
    const carriers = [
      makeCarrier('low', { routingPriority: 50 }, '2026-01-01T00:00:00.000Z'),
      makeCarrier('high', { routingPriority: 5 }, '2026-02-01T00:00:00.000Z'),
    ];
    const decision = selectCarrierForOrder({
      order: { governorate: 'القاهرة', total: 500, paymentMethod: 'CASH', paymentStatus: 'PENDING' },
      carriers,
    });
    expect(decision.carrier?.id).toBe('high');
    expect(decision.priority).toBe(5);
    expect(decision.eligibleCount).toBe(2);
  });

  test('excludes carriers whose coverage does not include the order governorate', () => {
    const carriers = [
      makeCarrier('alexOnly', { routingPriority: 1, coverageGovernorates: ['الإسكندرية'] }),
      makeCarrier('cairoCover', { routingPriority: 20, coverageGovernorates: ['القاهرة', 'الجيزة'] }),
    ];
    const decision = selectCarrierForOrder({
      order: { governorate: 'القاهرة', city: 'مدينة نصر', total: 300, paymentMethod: 'CASH', paymentStatus: 'PENDING' },
      carriers,
    });
    expect(decision.carrier?.id).toBe('cairoCover');
    expect(decision.excluded).toEqual([
      expect.objectContaining({ carrierId: 'alexOnly', reason: 'OUT_OF_COVERAGE' }),
    ]);
  });

  test('excludes carriers when COD exceeds maxCodAmount', () => {
    const carriers = [
      makeCarrier('maxCod500', { routingPriority: 1, maxCodAmount: 500 }),
      makeCarrier('noLimit', { routingPriority: 10 }),
    ];
    const decision = selectCarrierForOrder({
      order: { governorate: 'القاهرة', total: 900, paymentMethod: 'CASH', paymentStatus: 'PENDING' },
      carriers,
    });
    expect(decision.carrier?.id).toBe('noLimit');
    expect(decision.excluded).toEqual([
      expect.objectContaining({ carrierId: 'maxCod500', reason: 'ABOVE_MAX_COD' }),
    ]);
  });

  test('excludes carriers that reached their dailyLimit today', () => {
    const carriers = [
      makeCarrier('limited', { routingPriority: 1, dailyLimit: 3 }),
      makeCarrier('fallback', { routingPriority: 2 }),
    ];
    const decision = selectCarrierForOrder({
      order: { governorate: 'الجيزة', total: 100, paymentMethod: 'CASH', paymentStatus: 'PENDING' },
      carriers,
      todayCounts: new Map([['limited', 3], ['fallback', 0]]),
    });
    expect(decision.carrier?.id).toBe('fallback');
    expect(decision.excluded).toEqual([
      expect.objectContaining({ carrierId: 'limited', reason: 'DAILY_LIMIT_REACHED' }),
    ]);
  });

  test('breaks priority ties deterministically by carrier creation date then id', () => {
    const carriers = [
      makeCarrier('newer', { routingPriority: 10 }, '2026-03-01T00:00:00.000Z'),
      makeCarrier('older', { routingPriority: 10 }, '2026-01-01T00:00:00.000Z'),
    ];
    const decision = selectCarrierForOrder({
      order: { governorate: 'الإسكندرية', total: 100 },
      carriers,
    });
    expect(decision.carrier?.id).toBe('older');
  });

  test('returns no carrier when every candidate is excluded by rules', () => {
    const carriers = [
      makeCarrier('alexOnly', { coverageGovernorates: ['الإسكندرية'] }),
      makeCarrier('lowCod', { maxCodAmount: 50 }),
    ];
    const decision = selectCarrierForOrder({
      order: { governorate: 'القاهرة', total: 500, paymentMethod: 'CASH', paymentStatus: 'PENDING' },
      carriers,
    });
    expect(decision.carrier).toBeNull();
    expect(decision.eligibleCount).toBe(0);
    expect(decision.excluded).toHaveLength(2);
  });
});
