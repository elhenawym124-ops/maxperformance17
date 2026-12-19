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
});
