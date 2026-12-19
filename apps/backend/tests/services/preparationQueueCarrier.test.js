const {
  matchesPreparationFilters,
  resolvePreparationCarrier,
} = require('../../services/preparationQueueService');

describe('preparationQueueService.resolvePreparationCarrier', () => {
  test('picks the latest non-cancelled shipment carrier and tracking number', () => {
    const carrier = resolvePreparationCarrier({
      shipments: [
        {
          status: 'CREATED',
          carrierType: 'QP_EXPRESS',
          shippingCompanyId: 'qp-1',
          trackingNumber: 'QP-7710',
          createdAt: '2026-12-18T10:00:00.000Z',
          updatedAt: '2026-12-18T12:00:00.000Z',
          shippingCompany: { id: 'qp-1', name: 'QP Express', providerKey: 'QP_EXPRESS' },
        },
        {
          status: 'CANCELLED',
          carrierType: 'BOSTA',
          shippingCompanyId: 'bosta-1',
          trackingNumber: 'B-OLD',
          createdAt: '2026-12-17T10:00:00.000Z',
          updatedAt: '2026-12-17T10:00:00.000Z',
          shippingCompany: { id: 'bosta-1', name: 'Bosta', providerKey: 'BOSTA' },
        },
      ],
    });

    expect(carrier).toMatchObject({
      carrierCompanyId: 'qp-1',
      carrierName: 'QP Express',
      carrierProviderKey: 'QP_EXPRESS',
      carrierTrackingNumber: 'QP-7710',
      carrierShipmentStatus: 'CREATED',
    });
  });

  test('falls back to the order-level shipping company when no shipment exists yet', () => {
    const carrier = resolvePreparationCarrier({
      shipments: [],
      order: {
        shippingCompanyId: 'bosta-1',
        shippingCompany: { id: 'bosta-1', name: 'Bosta', providerKey: 'BOSTA' },
        providerKey: 'BOSTA',
        trackingNumber: 'B-9312',
      },
    });

    expect(carrier).toMatchObject({
      carrierCompanyId: 'bosta-1',
      carrierName: 'Bosta',
      carrierProviderKey: 'BOSTA',
      carrierTrackingNumber: 'B-9312',
    });
  });

  test('derives a guest carrier label from metadata provider key', () => {
    const carrier = resolvePreparationCarrier({
      shipments: [],
      order: {},
      metadata: { shippingCarrier: 'MEGA', trackingNumber: 'M-1' },
    });

    expect(carrier).toMatchObject({
      carrierCompanyId: null,
      carrierName: 'Mega',
      carrierProviderKey: 'MEGA',
      carrierTrackingNumber: 'M-1',
    });
  });

  test('returns null when the order has no carrier information at all', () => {
    expect(resolvePreparationCarrier({ shipments: [], order: {}, metadata: {} })).toBeNull();
  });

  test('infers Turbo for legacy orders that only carry a turbo tracking number', () => {
    const carrier = resolvePreparationCarrier({
      shipments: [],
      order: { turboTrackingNumber: '39458856' },
      metadata: {},
    });
    expect(carrier).toMatchObject({
      carrierCompanyId: null,
      carrierName: 'Turbo',
      carrierProviderKey: 'TURBO',
      carrierTrackingNumber: '39458856',
    });
  });
});

describe('preparationQueueService.matchesPreparationFilters carrier filter', () => {
  const baseFilters = {
    stockFilter: 'all',
    shortageReasonFilter: 'all',
    shortageFollowUpFilter: 'all',
    itemCountFilter: 'all',
    workTypeFilter: 'all',
  };
  const baseOrder = {
    warehouseMatch: true,
    itemInsights: [],
    shipments: [],
    metadata: {},
  };
  const providerMap = new Map([
    ['TURBO', new Set(['turbo-old', 'turbo-new'])],
    ['MEGA', new Set(['mega-1'])],
  ]);

  test('matches every carrier row sharing the order provider even when the order has no carrier FK', () => {
    const legacyOrder = { ...baseOrder, carrierProviderKey: 'TURBO' };
    expect(
      matchesPreparationFilters({
        ...baseFilters,
        order: legacyOrder,
        carrierFilter: 'turbo-old',
        carrierProviderMap: providerMap,
      }),
    ).toBe(true);
    expect(
      matchesPreparationFilters({
        ...baseFilters,
        order: legacyOrder,
        carrierFilter: 'turbo-new',
        carrierProviderMap: providerMap,
      }),
    ).toBe(true);
    expect(
      matchesPreparationFilters({
        ...baseFilters,
        order: legacyOrder,
        carrierFilter: 'mega-1',
        carrierProviderMap: providerMap,
      }),
    ).toBe(false);
  });

  test('unassigned filter excludes orders with a carrier identity even if no carrier row exists', () => {
    const legacyOrder = { ...baseOrder, carrierProviderKey: 'TURBO' };
    expect(
      matchesPreparationFilters({
        ...baseFilters,
        order: legacyOrder,
        carrierFilter: '__unassigned__',
        carrierProviderMap: new Map(),
      }),
    ).toBe(false);
    expect(
      matchesPreparationFilters({
        ...baseFilters,
        order: { ...baseOrder, carrierCompanyId: 'deleted-carrier' },
        carrierFilter: '__unassigned__',
        carrierProviderMap: new Map(),
      }),
    ).toBe(false);
    expect(
      matchesPreparationFilters({
        ...baseFilters,
        order: { ...baseOrder, suggestedCarrierId: 'mega-1' },
        carrierFilter: '__unassigned__',
        carrierProviderMap: providerMap,
      }),
    ).toBe(true);
  });

  test('a suggested carrier drives filter matching only for orders with no carrier yet', () => {
    expect(
      matchesPreparationFilters({
        ...baseFilters,
        order: { ...baseOrder, suggestedCarrierId: 'mega-1' },
        carrierFilter: 'mega-1',
        carrierProviderMap: providerMap,
      }),
    ).toBe(true);
    expect(
      matchesPreparationFilters({
        ...baseFilters,
        order: { ...baseOrder, carrierCompanyId: 'turbo-old', suggestedCarrierId: 'mega-1' },
        carrierFilter: 'mega-1',
        carrierProviderMap: providerMap,
      }),
    ).toBe(false);
  });
});
