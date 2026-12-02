jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({})),
}));

const { mapRegularOrderToSimple } = require('../../services/preparationQueueService');

const buildOrder = (overrides = {}) => ({
  id: 'ord_1',
  orderNumber: '1001',
  status: 'PROCESSING',
  metadata: JSON.stringify({ preparationStatus: 'PREPARING' }),
  createdAt: new Date('2026-12-01T09:00:00.000Z'),
  updatedAt: new Date('2026-12-01T10:00:00.000Z'),
  orderItems: [],
  shipments: [],
  statusHistory: [],
  ...overrides,
});

describe('preparationQueueService → previous stage + stage anomaly', () => {
  test('flags an order that was shipped and is back in the preparation queue', () => {
    const order = buildOrder({
      statusHistory: [
        {
          status: 'PREPARING',
          oldStatus: 'SHIPPED',
          userName: 'أحمد',
          createdAt: new Date('2026-12-01T11:00:00.000Z'),
        },
      ],
    });

    const mapped = mapRegularOrderToSimple(order);

    expect(mapped.previousStage).toBe('SHIPPED');
    expect(mapped.previousStageBy).toBe('أحمد');
    expect(mapped.stageAnomaly).toBe('SHIPPED_BACK_TO_PREP');
  });

  test('flags an order whose shipment already moved even without shipped history', () => {
    const order = buildOrder({
      shipments: [{ trackingNumber: 'TR-9', status: 'DELIVERED', carrierType: 'TURBO' }],
    });

    const mapped = mapRegularOrderToSimple(order);

    expect(mapped.previousStage).toBeNull();
    expect(mapped.stageAnomaly).toBe('SHIPPED_BACK_TO_PREP');
  });

  test('flags a backward move from an advanced stage as MOVED_BACK', () => {
    const order = buildOrder({
      metadata: JSON.stringify({ preparationStatus: 'PREPARING' }),
      statusHistory: [
        {
          status: 'PREPARING',
          oldStatus: 'PACKAGED',
          userName: 'منى',
          createdAt: new Date('2026-12-01T12:00:00.000Z'),
        },
      ],
    });

    const mapped = mapRegularOrderToSimple(order);

    expect(mapped.previousStage).toBe('PACKAGED');
    expect(mapped.stageAnomaly).toBe('MOVED_BACK');
  });

  test('keeps a normal forward move clean (no warning)', () => {
    const order = buildOrder({
      metadata: JSON.stringify({ preparationStatus: 'PACKAGED' }),
      statusHistory: [
        {
          status: 'PACKAGED',
          oldStatus: 'PREPARING',
          userName: 'منى',
          createdAt: new Date('2026-12-01T12:00:00.000Z'),
        },
      ],
    });

    const mapped = mapRegularOrderToSimple(order);

    expect(mapped.previousStage).toBe('PREPARING');
    expect(mapped.previousStageAt).toBe('2026-12-01T12:00:00.000Z');
    expect(mapped.stageAnomaly).toBeNull();
  });

  test('does not flag an order that never moved (no history)', () => {
    const mapped = mapRegularOrderToSimple(buildOrder());

    expect(mapped.previousStage).toBeNull();
    expect(mapped.previousStageAt).toBeNull();
    expect(mapped.stageAnomaly).toBeNull();
  });
});
