jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));

jest.mock('../../services/turboService', () =>
  jest.fn().mockImplementation(() => ({
    cancelShipment: jest.fn().mockResolvedValue({ success: true }),
  })),
);

jest.mock('../../services/qpExpressService', () =>
  jest.fn().mockImplementation(() => ({
    cancelShipment: jest.fn().mockResolvedValue({ success: true }),
  })),
);

const shippingProviderService = require('../../services/shippingProviderService');
const shipmentEventService = require('../../services/shipping/shipmentEventService');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const multiCarrierDispatchService = require('../../services/shipping/multiCarrierDispatchService');

const TARGET_QP = {
  id: 'target-qp',
  name: 'QP Express',
  providerKey: 'QP_EXPRESS',
  integrationMode: 'LIVE',
  isActive: true,
  settings: '{}',
};

const TARGET_MEGA = {
  id: 'target-mega',
  name: 'Mega (ميجا)',
  providerKey: 'MEGA',
  integrationMode: 'LIVE',
  isActive: true,
  settings: '{}',
};

const TARGET_MANUAL = {
  id: 'target-manual',
  name: 'شحن يدوي',
  providerKey: 'MANUAL',
  integrationMode: 'MANUAL',
  isActive: true,
  settings: '{}',
};

function buildOrder(overrides = {}) {
  return {
    id: 'order-1',
    orderNumber: '1001',
    companyId: 'company-1',
    status: 'READY_TO_SHIP',
    metadata: '{}',
    shipping: 50,
    total: 300,
    governorate: 'القاهرة',
    city: 'مدينة نصر',
    customerAddress: 'شارع الاختبار',
    shippingAddress: 'شارع الاختبار',
    customer: {},
    orderItems: [],
    shipments: [],
    ...overrides,
  };
}

function buildPrisma({ orders = [], target = TARGET_QP } = {}) {
  const prisma = {
    shippingCompany: {
      findFirst: jest.fn(async ({ where }) => {
        if (where.id === target.id) return target;
        if (where.providerKey === 'BOSTA') {
          return { id: 'old-bosta', name: 'Bosta', providerKey: 'BOSTA', integrationMode: 'LIVE', settings: '{}' };
        }
        return null;
      }),
    },
    order: {
      findMany: jest.fn(async () => orders),
      update: jest.fn(async ({ data }) => ({ id: orders[0]?.id || 'order-1', ...data })),
    },
    shipment: {
      create: jest.fn(async ({ data }) => ({ id: 'new-shipment', ...data })),
      update: jest.fn(async ({ where, data }) => ({ id: where.id, ...data })),
      findUnique: jest.fn(async () => ({
        id: 'new-shipment',
        trackingNumber: 'QP-12345',
        externalShipmentId: '999',
        status: 'CREATED',
        metadata: JSON.stringify({ providerStatus: 'CREATED' }),
      })),
    },
    company: {
      findUnique: jest.fn(async () => ({ turboApiKey: 'test-key' })),
    },
    shipmentEvent: {
      create: jest.fn(async ({ data }) => ({ id: 'event-1', ...data })),
    },
  };
  return prisma;
}

describe('multiCarrierDispatchService.bulkDispatchOrders', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(shipmentEventService, 'recordShipmentEvent').mockResolvedValue(null);
  });

  test('switches carrier by cancelling the old shipment at its provider and creating a new row', async () => {
    const oldTurboShipment = {
      id: 'old-turbo-shipment',
      companyId: 'company-1',
      status: 'CREATED',
      carrierType: 'TURBO',
      trackingNumber: 'TURBO-1',
      externalShipmentId: 'turbo-ext-1',
      shippingCompanyId: 'old-turbo',
      metadata: '{}',
      shippingCompany: {
        id: 'old-turbo',
        name: 'Turbo',
        providerKey: 'TURBO',
        integrationMode: 'LIVE',
        settings: '{}',
      },
    };
    const order = buildOrder({ shipments: [oldTurboShipment] });
    const prisma = buildPrisma({ orders: [order] });
    getSharedPrismaClient.mockReturnValue(prisma);
    const createProviderSpy = jest
      .spyOn(shippingProviderService, 'createProviderShipment')
      .mockResolvedValue({ success: true });

    const result = await multiCarrierDispatchService.bulkDispatchOrders({
      companyId: 'company-1',
      orderRefs: ['1001'],
      shippingCompanyId: TARGET_QP.id,
      user: { id: 'user-1', name: 'Admin' },
    });

    expect(result.success).toBe(1);
    expect(result.failed).toBe(0);
    expect(result.results.success[0]).toMatchObject({
      orderNumber: '1001',
      trackingNumber: 'QP-12345',
      carrierName: 'QP Express',
    });
    expect(result.results.success[0].cancelledPrevious).toEqual([
      expect.objectContaining({ shipmentId: 'old-turbo-shipment', carrierName: 'Turbo', mode: 'provider' }),
    ]);

    // Old row is cancelled in history — never overwritten with the new carrier.
    const oldUpdate = prisma.shipment.update.mock.calls.find(
      ([args]) => args.where.id === 'old-turbo-shipment',
    )?.[0];
    expect(oldUpdate).toBeTruthy();
    expect(oldUpdate.data.status).toBe('CANCELLED');
    expect(oldUpdate.data.shippingCompanyId).toBeUndefined();
    expect(oldUpdate.data.carrierType).toBeUndefined();

    // New carrier gets its own row.
    expect(prisma.shipment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          orderId: 'order-1',
          shippingCompanyId: 'target-qp',
          carrierType: 'QP_EXPRESS',
        }),
      }),
    );
    expect(createProviderSpy).toHaveBeenCalledWith(prisma, 'new-shipment', {
      force: true,
      allowLiveCreate: true,
    });
  });

  describe('orders that already hold a waybill', () => {
    const booked = {
      id: 'old-turbo-shipment',
      companyId: 'company-1',
      status: 'CREATED',
      carrierType: 'TURBO',
      trackingNumber: 'TURBO-1',
      externalShipmentId: 'TURBO-1',
      shippingCompanyId: 'old-turbo',
      metadata: '{}',
      shippingCompany: { id: 'old-turbo', name: 'Turbo', providerKey: 'TURBO', integrationMode: 'LIVE', settings: '{}' },
    };
    const run = async (order, options) => {
      const prisma = buildPrisma({ orders: [buildOrder(order)] });
      getSharedPrismaClient.mockReturnValue(prisma);
      jest.spyOn(shippingProviderService, 'createProviderShipment').mockResolvedValue({ success: true });
      const result = await multiCarrierDispatchService.bulkDispatchOrders({
        companyId: 'company-1',
        orderRefs: ['1001'],
        shippingCompanyId: TARGET_QP.id,
        ...options,
      });
      return { prisma, result };
    };

    test('stay on their carrier, untouched, unless switching is allowed', async () => {
      const { prisma, result } = await run({ shipments: [booked] }, { allowSwitch: false });

      expect(result).toMatchObject({ success: 0, failed: 0, skipped: 1 });
      expect(result.results.skipped[0].reason).toBe('له بوليصة على Turbo رقم TURBO-1');
      expect(prisma.shipment.update).not.toHaveBeenCalled();
      expect(prisma.shipment.create).not.toHaveBeenCalled();
    });

    test('are still sent when the only earlier attempt has no waybill or was cancelled', async () => {
      const noWaybill = { ...booked, status: 'PENDING', trackingNumber: null, externalShipmentId: null };
      for (const shipment of [noWaybill, { ...booked, status: 'CANCELLED' }]) {
        const { result } = await run({ shipments: [shipment] }, { allowSwitch: false });
        expect(result.success).toBe(1);
      }
    });

    test('never get a second waybill when Turbo is recorded on the order only', async () => {
      for (const allowSwitch of [true, false]) {
        const { prisma, result } = await run({ turboTrackingNumber: 'T-9' }, { allowSwitch });
        expect(result.skipped).toBe(1);
        expect(result.results.skipped[0].trackingNumber).toBe('T-9');
        expect(prisma.shipment.create).not.toHaveBeenCalled();
      }
    });
  });

  test('refuses to switch when the current shipment is already picked up / in transit', async () => {
    const inTransit = {
      id: 'old-bosta-shipment',
      companyId: 'company-1',
      status: 'IN_TRANSIT',
      carrierType: 'BOSTA',
      trackingNumber: 'B-1',
      externalShipmentId: 'b-ext-1',
      shippingCompanyId: 'old-bosta',
      metadata: '{}',
    };
    const order = buildOrder({ shipments: [inTransit] });
    const prisma = buildPrisma({ orders: [order] });
    getSharedPrismaClient.mockReturnValue(prisma);
    const createProviderSpy = jest.spyOn(shippingProviderService, 'createProviderShipment');

    const result = await multiCarrierDispatchService.bulkDispatchOrders({
      companyId: 'company-1',
      orderRefs: ['order-1'],
      shippingCompanyId: TARGET_QP.id,
    });

    expect(result.success).toBe(0);
    expect(result.failed).toBe(1);
    expect(result.results.failed[0].error).toContain('قيد النقل');
    expect(prisma.shipment.update).not.toHaveBeenCalled();
    expect(prisma.shipment.create).not.toHaveBeenCalled();
    expect(createProviderSpy).not.toHaveBeenCalled();
  });

  test('refuses to switch away from Mega (no cancel API) with a clear reason', async () => {
    const megaShipment = {
      id: 'old-mega-shipment',
      companyId: 'company-1',
      status: 'CREATED',
      carrierType: 'MEGA',
      trackingNumber: 'M-1',
      externalShipmentId: 'm-ext-1',
      shippingCompanyId: 'old-mega',
      metadata: '{}',
      shippingCompany: {
        id: 'old-mega',
        name: 'Mega',
        providerKey: 'MEGA',
        integrationMode: 'LIVE',
        settings: '{}',
      },
    };
    const order = buildOrder({ shipments: [megaShipment] });
    const prisma = buildPrisma({ orders: [order] });
    getSharedPrismaClient.mockReturnValue(prisma);

    const result = await multiCarrierDispatchService.bulkDispatchOrders({
      companyId: 'company-1',
      orderRefs: ['1001'],
      shippingCompanyId: TARGET_QP.id,
    });

    expect(result.success).toBe(0);
    expect(result.failed).toBe(1);
    expect(result.results.failed[0].error).toContain('لا تدعم إلغاء الشحنة');
    expect(prisma.shipment.create).not.toHaveBeenCalled();
  });

  test('skips orders already registered on the target carrier', async () => {
    const sameCarrierShipment = {
      id: 'same-shipment',
      companyId: 'company-1',
      status: 'CREATED',
      carrierType: 'QP_EXPRESS',
      trackingNumber: 'QP-OLD',
      externalShipmentId: 'old-serial',
      shippingCompanyId: 'target-qp',
      metadata: '{}',
    };
    const order = buildOrder({ shipments: [sameCarrierShipment] });
    const prisma = buildPrisma({ orders: [order] });
    getSharedPrismaClient.mockReturnValue(prisma);

    const result = await multiCarrierDispatchService.bulkDispatchOrders({
      companyId: 'company-1',
      orderRefs: ['1001'],
      shippingCompanyId: TARGET_QP.id,
    });

    expect(result.skipped).toBe(1);
    expect(result.success).toBe(0);
    expect(result.failed).toBe(0);
    expect(result.results.skipped[0].reason).toContain('مسجل بالفعل');
    expect(prisma.shipment.update).not.toHaveBeenCalled();
    expect(prisma.shipment.create).not.toHaveBeenCalled();
  });

  describe('stuck rows without a waybill on the target carrier', () => {
    const REJECTED = 'MEGA_API_ERROR: خطأ في ربط ميجا: عنوان الطلب لا يحدد المنطقة';

    // Same metadata autoCreateShipmentsViaDistribution leaves behind after a failed attempt.
    const rejectedMeta = (reason = REJECTED, overrides = {}) => JSON.stringify({
      source: 'AUTO_CREATE_DISTRIBUTION',
      providerStatus: 'SKIPPED',
      providerSkipReason: reason,
      needsReconcile: true,
      reconcileReason: reason,
      ...overrides,
    });

    const stuckRow = (metadata) => ({
      id: 'stuck-row',
      companyId: 'company-1',
      status: 'PENDING',
      carrierType: 'MEGA',
      trackingNumber: null,
      externalShipmentId: null,
      shippingCompanyId: TARGET_MEGA.id,
      metadata,
    });

    async function dispatch({ metadata, current = {}, target = TARGET_MEGA }) {
      const row = { ...stuckRow(metadata), shippingCompanyId: target.id, carrierType: target.providerKey };
      const prisma = buildPrisma({ orders: [buildOrder({ shipments: [row] })], target });
      prisma.order.findFirst = jest.fn(async () => ({ shipments: [row], ...current }));
      getSharedPrismaClient.mockReturnValue(prisma);
      const createProviderSpy = jest
        .spyOn(shippingProviderService, 'createProviderShipment')
        .mockResolvedValue({ success: true });
      const run = () => multiCarrierDispatchService.bulkDispatchOrders({
        companyId: 'company-1',
        orderRefs: ['1001'],
        shippingCompanyId: target.id,
      });
      return { prisma, createProviderSpy, run };
    }

    const expectNothingSent = ({ prisma, createProviderSpy }) => {
      expect(prisma.shipment.update).not.toHaveBeenCalled();
      expect(prisma.shipment.create).not.toHaveBeenCalled();
      expect(createProviderSpy).not.toHaveBeenCalled();
    };

    test('re-sends when the carrier clearly rejected the earlier attempt', async () => {
      const ctx = await dispatch({ metadata: rejectedMeta() });
      const result = await ctx.run();

      expect(result).toMatchObject({ success: 1, failed: 0, skipped: 0 });
      expect(result.results.success[0].cancelledPrevious).toEqual([]);
      expect(ctx.prisma.shipment.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'stuck-row' },
        data: expect.objectContaining({ status: 'CANCELLED' }),
      }));
      expect(ctx.prisma.shipment.create).toHaveBeenCalledTimes(1);
      expect(ctx.createProviderSpy).toHaveBeenCalledTimes(1);
    });

    test('shows the carrier reason when the re-send is rejected again', async () => {
      const ctx = await dispatch({ metadata: rejectedMeta() });
      ctx.prisma.shipment.findUnique.mockResolvedValue({
        id: 'new-shipment', status: 'PENDING', trackingNumber: null, externalShipmentId: null, metadata: rejectedMeta(),
      });
      const result = await ctx.run();

      expect(result).toMatchObject({ success: 0, failed: 1, skipped: 0 });
      expect(result.results.failed[0].error).toContain('عنوان الطلب لا يحدد المنطقة');
      expect(result.results.failed[0].error).not.toContain('تم إلغاء');
    });

    test.each([
      ['timeout', rejectedMeta('MEGA_API_ERROR: خطأ في ربط ميجا: timeout of 25000ms exceeded')],
      ['connection reset', rejectedMeta('MEGA_API_ERROR: خطأ في ربط ميجا: read ECONNRESET')],
      ['carrier 5xx', rejectedMeta('MEGA_API_ERROR: خطأ في ربط ميجا: Request failed with status code 502')],
      ['unreadable answer', rejectedMeta('MEGA_API_ERROR: خطأ في ربط ميجا: استجابة غير متوقعة من خادم ميجا')],
      ['waybill created but not saved', JSON.stringify({ needsReconcile: true, reconcileReason: 'Invalid `prisma.shipment.update()` invocation' })],
      ['later failure hides an older rejection', rejectedMeta(REJECTED, { reconcileReason: 'Invalid `prisma.shipment.update()` invocation' })],
      ['no recorded outcome', '{}'],
    ])('warns instead of re-sending when the outcome is unknown: %s', async (_name, metadata) => {
      const ctx = await dispatch({ metadata });
      const result = await ctx.run();

      expect(result).toMatchObject({ success: 0, failed: 0, skipped: 1 });
      expect(result.results.skipped[0].reason).toContain('لم يتأكد ردها');
      expect(result.results.skipped[0].reason).not.toContain('مسجل بالفعل');
      expectNothingSent(ctx);
    });

    test.each([
      ['on the shipment row', TARGET_MEGA, { shipments: [{ id: 'stuck-row', status: 'CREATED', trackingNumber: 'HZ1' }] }],
      ['on the order (Mega)', TARGET_MEGA, { providerKey: 'MEGA', trackingNumber: 'HZ1' }],
      ['on the order (Turbo)', { ...TARGET_MEGA, id: 'target-turbo', name: 'Turbo', providerKey: 'TURBO' }, { turboTrackingNumber: '39500535' }],
    ])('never re-sends when a waybill turned up after the first read: %s', async (_name, target, current) => {
      const ctx = await dispatch({ metadata: rejectedMeta(), target, current });
      const result = await ctx.run();

      expect(result).toMatchObject({ success: 0, failed: 0, skipped: 1 });
      expect(result.results.skipped[0].reason).toContain('مسجل بالفعل');
      expectNothingSent(ctx);
    });
  });

  test('manual target creates a local shipment row and links it to the order', async () => {
    const order = buildOrder();
    const prisma = buildPrisma({ orders: [order], target: TARGET_MANUAL });
    getSharedPrismaClient.mockReturnValue(prisma);
    const createProviderSpy = jest.spyOn(shippingProviderService, 'createProviderShipment');

    const result = await multiCarrierDispatchService.bulkDispatchOrders({
      companyId: 'company-1',
      orderRefs: ['1001'],
      shippingCompanyId: TARGET_MANUAL.id,
    });

    expect(result.success).toBe(1);
    expect(prisma.shipment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          shippingCompanyId: 'target-manual',
          carrierType: 'MANUAL',
          status: 'PENDING',
        }),
      }),
    );
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: expect.objectContaining({
        shippingCompanyId: 'target-manual',
        providerKey: 'MANUAL',
        trackingNumber: expect.stringMatching(/^TRK-/),
      }),
    });
    expect(createProviderSpy).not.toHaveBeenCalled();
  });

  describe('EXCHANGED orders', () => {
    test('are skipped when the fixed target is Mega with the shared skipped shape', async () => {
      const order = buildOrder({ status: 'EXCHANGED' });
      const prisma = buildPrisma({ orders: [order], target: TARGET_MEGA });
      getSharedPrismaClient.mockReturnValue(prisma);
      const createProviderSpy = jest.spyOn(shippingProviderService, 'createProviderShipment');

      const result = await multiCarrierDispatchService.bulkDispatchOrders({
        companyId: 'company-1',
        orderRefs: ['1001'],
        shippingCompanyId: TARGET_MEGA.id,
      });

      expect(result).toMatchObject({ success: 0, failed: 0, skipped: 1 });
      expect(result.results.skipped).toEqual([
        {
          orderId: 'order-1',
          orderNumber: '1001',
          reason: 'حالة الطلب «تم الاستبدال» غير مؤهلة للشحن',
        },
      ]);
      expect(prisma.shipment.create).not.toHaveBeenCalled();
      expect(prisma.shipment.update).not.toHaveBeenCalled();
      expect(createProviderSpy).not.toHaveBeenCalled();
    });

    test('still ship with another fixed carrier', async () => {
      const order = buildOrder({ status: 'EXCHANGED' });
      const prisma = buildPrisma({ orders: [order], target: TARGET_QP });
      getSharedPrismaClient.mockReturnValue(prisma);
      jest.spyOn(shippingProviderService, 'createProviderShipment').mockResolvedValue({ success: true });

      const result = await multiCarrierDispatchService.bulkDispatchOrders({
        companyId: 'company-1',
        orderRefs: ['1001'],
        shippingCompanyId: TARGET_QP.id,
      });

      expect(result).toMatchObject({ success: 1, failed: 0, skipped: 0 });
      expect(prisma.shipment.create).toHaveBeenCalledTimes(1);
    });

    test('auto mode skips only when routing resolves to Mega', async () => {
      const distributionEngine = require('../../services/shipping/distributionEngine');
      jest.spyOn(distributionEngine, 'resolveCarrierForOrder').mockResolvedValue({
        found: true,
        carrier: TARGET_MEGA,
        decisionId: null,
      });
      jest.spyOn(distributionEngine, 'releaseCarrierDecision').mockResolvedValue(null);
      const order = buildOrder({ status: 'EXCHANGED' });
      const prisma = buildPrisma({ orders: [order], target: TARGET_MEGA });
      getSharedPrismaClient.mockReturnValue(prisma);
      const createProviderSpy = jest.spyOn(shippingProviderService, 'createProviderShipment');

      const megaResult = await multiCarrierDispatchService.bulkDispatchOrders({
        companyId: 'company-1',
        orderRefs: ['1001'],
        shippingCompanyId: 'AUTO',
      });

      expect(megaResult).toMatchObject({ success: 0, failed: 0, skipped: 1 });
      expect(megaResult.results.skipped[0].reason).toContain('تم الاستبدال');
      expect(prisma.shipment.create).not.toHaveBeenCalled();
      expect(createProviderSpy).not.toHaveBeenCalled();

      distributionEngine.resolveCarrierForOrder.mockResolvedValue({
        found: true,
        carrier: TARGET_QP,
        decisionId: null,
      });
      jest.spyOn(shippingProviderService, 'createProviderShipment').mockResolvedValue({ success: true });
      const qpPrisma = buildPrisma({ orders: [order], target: TARGET_QP });
      getSharedPrismaClient.mockReturnValue(qpPrisma);

      const qpResult = await multiCarrierDispatchService.bulkDispatchOrders({
        companyId: 'company-1',
        orderRefs: ['1001'],
        shippingCompanyId: 'AUTO',
      });

      expect(qpResult).toMatchObject({ success: 1, failed: 0, skipped: 0 });
      expect(qpPrisma.shipment.create).toHaveBeenCalledTimes(1);
    });
  });
});
