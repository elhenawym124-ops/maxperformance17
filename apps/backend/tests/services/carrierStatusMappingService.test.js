const {
  PAYMENT_STATUSES,
  PROVIDER_PROFILES,
  getCarrierStatusMappingState,
  getDefaultCarrierMapping,
  resolveCustomCarrierRule,
  canApplyMappedPaymentStatus,
  saveCarrierStatusMapping,
  resetCarrierStatusAccountOverride,
} = require('../../services/shipping/carrierStatusMappingService');

describe('carrierStatusMappingService', () => {
  test('all supported providers expose unique status keys with valid defaults', () => {
    for (const [providerKey, profile] of Object.entries(PROVIDER_PROFILES)) {
      const keys = profile.statuses.map((status) => status.key);
      expect(keys.length).toBe(new Set(keys).size);
      expect(keys.every((key) => key === String(key).toUpperCase())).toBe(true);
      const defaults = getDefaultCarrierMapping(providerKey);
      expect(Object.keys(defaults).sort()).toEqual([...keys].sort());
      for (const value of Object.values(defaults)) {
        expect(value.paymentStatus === null || PAYMENT_STATUSES.has(value.paymentStatus)).toBe(true);
      }
    }
    expect(getDefaultCarrierMapping('UNKNOWN_PROVIDER')).toBeNull();
  });

  test('Mega keeps its existing default order statuses and payment behaviour', () => {
    const defaults = getDefaultCarrierMapping('MEGA');
    expect(defaults.DELIVERED).toEqual({ orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' });
    expect(defaults.PARTIALLY_DELIVERED).toEqual({
      orderStatus: 'PARTIALLY_DELIVERED',
      paymentStatus: null,
    });
    expect(defaults.PROCESSING.orderStatus).toBe('PROCESSING');
    expect(defaults.RETURNED.orderStatus).toBe('RETURNED');
  });

  test('a customized provider mapping overlays defaults and marks itself customized', () => {
    const state = getCarrierStatusMappingState('MEGA', {
      carrierStatusMappings: {
        MEGA: {
          mapping: {
            DELIVERED: { orderStatus: 'PROCESSING', paymentStatus: 'REFUNDED' },
          },
          updatedByName: 'Admin',
        },
      },
    });

    expect(state.customized).toBe(true);
    expect(state.mapping.DELIVERED).toEqual({ orderStatus: 'PROCESSING', paymentStatus: 'REFUNDED' });
    expect(state.mapping.PROCESSING).toEqual({ orderStatus: 'PROCESSING', paymentStatus: null });
    expect(state.updatedByName).toBe('Admin');
    expect(resolveCustomCarrierRule(state, 'delivered')).toEqual({
      orderStatus: 'PROCESSING',
      paymentStatus: 'REFUNDED',
    });
  });

  test('legacy Turbo mapping is a fallback, converted to the independent payment shape', () => {
    const state = getCarrierStatusMappingState('TURBO', {
      turboStatusMapping: {
        delivered: { orderStatus: null },
        cancelled: { orderStatus: 'PROCESSING' },
      },
    });

    expect(state.customized).toBe(true);
    expect(state.mapping.DELIVERED).toEqual({ orderStatus: null, paymentStatus: null });
    expect(state.mapping.CANCELLED).toEqual({ orderStatus: 'PROCESSING', paymentStatus: null });
    expect(state.mapping.PROCESSING).toEqual({ orderStatus: 'PROCESSING', paymentStatus: null });
  });

  test('generic mapping wins over legacy Turbo mapping', () => {
    const state = getCarrierStatusMappingState('TURBO', {
      turboStatusMapping: { delivered: { orderStatus: null } },
      carrierStatusMappings: {
        TURBO: {
          mapping: { DELIVERED: { orderStatus: 'PROCESSING', paymentStatus: 'PENDING' } },
        },
      },
    });

    expect(state.mapping.DELIVERED).toEqual({ orderStatus: 'PROCESSING', paymentStatus: 'PENDING' });
  });

  test('unconfigured mappings do not return a custom rule', () => {
    const state = getCarrierStatusMappingState('MEGA', {});
    expect(state.customized).toBe(false);
    expect(resolveCustomCarrierRule(state, 'DELIVERED')).toBeNull();
    expect(resolveCustomCarrierRule(null, 'DELIVERED')).toBeNull();
  });

  test('a carrier account override takes precedence over the provider mapping', () => {
    const rawSettings = {
      carrierStatusMappings: {
        MEGA: { mapping: { DELIVERED: { orderStatus: 'PROCESSING', paymentStatus: null } } },
      },
      carrierStatusAccountMappings: {
        'acc-1': {
          providerKey: 'MEGA',
          mapping: { DELIVERED: { orderStatus: 'RETURNED', paymentStatus: 'REFUNDED' } },
          updatedByName: 'Account Admin',
        },
      },
    };
    const override = getCarrierStatusMappingState('MEGA', rawSettings, 'acc-1');
    const other = getCarrierStatusMappingState('MEGA', rawSettings, 'acc-2');
    const provider = getCarrierStatusMappingState('MEGA', rawSettings);

    expect(override.mapping.DELIVERED).toEqual({ orderStatus: 'RETURNED', paymentStatus: 'REFUNDED' });
    expect(override.updatedByName).toBe('Account Admin');
    expect(other.mapping.DELIVERED).toEqual({ orderStatus: 'PROCESSING', paymentStatus: null });
    expect(provider.mapping.DELIVERED).toEqual({ orderStatus: 'PROCESSING', paymentStatus: null });
  });

  test('payment mapping never regresses a paid or refunded order', () => {
    expect(canApplyMappedPaymentStatus('PENDING', 'COMPLETED')).toBe(true);
    expect(canApplyMappedPaymentStatus('PARTIALLY_PAID', 'COMPLETED')).toBe(true);
    expect(canApplyMappedPaymentStatus('COMPLETED', 'REFUNDED')).toBe(true);
    expect(canApplyMappedPaymentStatus('COMPLETED', 'PARTIALLY_PAID')).toBe(false);
    expect(canApplyMappedPaymentStatus('COMPLETED', 'PENDING')).toBe(false);
    expect(canApplyMappedPaymentStatus('REFUNDED', 'COMPLETED')).toBe(false);
    expect(canApplyMappedPaymentStatus('COMPLETED', 'COMPLETED')).toBe(false);
    expect(canApplyMappedPaymentStatus('PENDING', 'NOT_A_STATUS')).toBe(false);
  });

  test('saving a mapping merges defaults, records history, and mirrors legacy Turbo order statuses', async () => {
    let settings = {};
    const prisma = {
      company: {
        findUnique: jest.fn(async () => ({ settings: JSON.stringify(settings) })),
        update: jest.fn(async ({ data }) => {
          settings = JSON.parse(data.settings);
          return { settings: data.settings };
        }),
      },
    };
    const actor = { id: 'user-1', firstName: 'Mona', lastName: 'Ali' };

    const first = await saveCarrierStatusMapping({
      prisma,
      companyId: 'company-1',
      providerKey: 'MEGA',
      mapping: { DELIVERED: { orderStatus: 'PROCESSING', paymentStatus: 'REFUNDED' } },
      actor,
    });

    expect(first.changed).toBe(true);
    expect(first.changes).toEqual([
      {
        key: 'DELIVERED',
        from: { orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' },
        to: { orderStatus: 'PROCESSING', paymentStatus: 'REFUNDED' },
      },
    ]);
    expect(first.state.mapping.PROCESSING.orderStatus).toBe('PROCESSING');
    expect(first.state.updatedByName).toBe('Mona Ali');
    expect(first.state.history).toHaveLength(1);
    expect(first.state.history[0].changes).toHaveLength(1);

    const second = await saveCarrierStatusMapping({
      prisma,
      companyId: 'company-1',
      providerKey: 'MEGA',
      mapping: { DELIVERED: { orderStatus: 'PROCESSING', paymentStatus: 'REFUNDED' } },
      actor,
    });
    expect(second.changed).toBe(false);
    expect(second.state.history).toHaveLength(1);
    expect(prisma.company.update).toHaveBeenCalledTimes(1);

    await saveCarrierStatusMapping({
      prisma,
      companyId: 'company-1',
      providerKey: 'TURBO',
      mapping: { DELIVERED: { orderStatus: 'DELIVERED', paymentStatus: null } },
      actor,
    });
    expect(settings.turboStatusMapping.delivered).toEqual({ orderStatus: 'DELIVERED' });
    expect(settings.carrierStatusMappings.TURBO.mapping.DELIVERED.paymentStatus).toBeNull();
  });

  test('saves and resets a per-account override without touching the provider mapping', async () => {
    let settings = {};
    const prisma = {
      company: {
        findUnique: jest.fn(async () => ({ settings: JSON.stringify(settings) })),
        update: jest.fn(async ({ data }) => {
          settings = JSON.parse(data.settings);
          return { settings: data.settings };
        }),
      },
    };
    const actor = { id: 'user-1', firstName: 'Mona', lastName: 'Ali' };

    await saveCarrierStatusMapping({
      prisma,
      companyId: 'company-1',
      providerKey: 'MEGA',
      shippingCompanyId: 'acc-1',
      mapping: { DELIVERED: { orderStatus: 'DELIVERED', paymentStatus: 'PARTIALLY_PAID' } },
      actor,
    });

    expect(settings.carrierStatusMappings?.MEGA).toBeUndefined();
    expect(settings.carrierStatusAccountMappings['acc-1']).toMatchObject({
      providerKey: 'MEGA',
      updatedByName: 'Mona Ali',
      mapping: expect.objectContaining({
        DELIVERED: { orderStatus: 'DELIVERED', paymentStatus: 'PARTIALLY_PAID' },
      }),
    });
    expect(settings.carrierStatusAccountMappings['acc-1'].history).toHaveLength(1);

    const result = await resetCarrierStatusAccountOverride({
      prisma,
      companyId: 'company-1',
      shippingCompanyId: 'acc-1',
    });
    expect(result.changed).toBe(true);
    expect(settings.carrierStatusAccountMappings['acc-1']).toBeUndefined();
  });

  test('saves raw Mega overrides and resolves them before the coarse bucket rule', async () => {
    let settings = {};
    const prisma = {
      company: {
        findUnique: jest.fn(async () => ({ settings: JSON.stringify(settings) })),
        update: jest.fn(async ({ data }) => {
          settings = JSON.parse(data.settings);
          return { settings: data.settings };
        }),
      },
    };
    const actor = { id: 'user-1', firstName: 'Mona', lastName: 'Ali' };

    const saved = await saveCarrierStatusMapping({
      prisma,
      companyId: 'company-1',
      providerKey: 'MEGA',
      mapping: { OUT_FOR_DELIVERY: { orderStatus: 'DELIVERED', paymentStatus: null } },
      rawMapping: { 150: { orderStatus: 'PROCESSING', paymentStatus: null } },
      actor,
    });

    expect(saved.state.rawMapping['150']).toEqual({ orderStatus: 'PROCESSING', paymentStatus: null });
    expect(resolveCustomCarrierRule(saved.state, 'OUT_FOR_DELIVERY', '150')).toEqual({
      orderStatus: 'PROCESSING',
      paymentStatus: null,
    });
    expect(resolveCustomCarrierRule(saved.state, 'OUT_FOR_DELIVERY', '4')).toEqual({
      orderStatus: 'DELIVERED',
      paymentStatus: null,
    });

    const cleared = await saveCarrierStatusMapping({
      prisma,
      companyId: 'company-1',
      providerKey: 'MEGA',
      mapping: { OUT_FOR_DELIVERY: { orderStatus: 'DELIVERED', paymentStatus: null } },
      rawMapping: {},
      actor,
    });
    expect(cleared.changed).toBe(true);
    expect(cleared.state.rawMapping).toEqual({});
  });
});
