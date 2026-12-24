jest.mock('../../services/orderService', () => ({
  updateOrderStatus: jest.fn(async () => ({ success: true })),
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  safeQuery: (operation) => operation(),
}));

const orderService = require('../../services/orderService');
const { applyCarrierStatus } = require('../../services/shipping/carrierStatusSync');

const makePrisma = (settings, orderOverrides = {}) => ({
  company: {
    findUnique: jest.fn(async () => ({ settings: JSON.stringify(settings) })),
  },
  shipment: {
    update: jest.fn(async ({ data }) => ({ id: 'shipment-1', ...data })),
  },
  shipmentEvent: {
    create: jest.fn(async () => ({ id: 'event-1' })),
  },
  order: {
    findFirst: jest.fn(async () => ({
      id: 'order-1',
      orderNumber: 'ORD-1',
      companyId: 'company-1',
      paymentStatus: 'PENDING',
      ...orderOverrides,
    })),
    update: jest.fn(async ({ data }) => ({ id: 'order-1', ...data })),
  },
});

const makeShipment = (status = 'OUT_FOR_DELIVERY') => ({
  id: 'shipment-1',
  companyId: 'company-1',
  orderId: 'order-1',
  status,
  metadata: '{}',
  codAmount: null,
  collectedAt: null,
  collectedAmount: null,
});

describe('applyCarrierStatus — generic merchant mapping', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('overrides order status and payment status independently without changing shipment status', async () => {
    const prisma = makePrisma({
      carrierStatusMappings: {
        MEGA: {
          mapping: {
            DELIVERED: { orderStatus: 'PROCESSING', paymentStatus: 'PARTIALLY_PAID' },
          },
        },
      },
    });

    const result = await applyCarrierStatus(
      { providerKey: 'MEGA', shipment: makeShipment(), status: 'DELIVERED' },
      prisma,
    );

    expect(result.changed).toBe(true);
    expect(prisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'DELIVERED' }) }),
    );
    expect(orderService.updateOrderStatus).toHaveBeenCalled();
    expect(orderService.updateOrderStatus.mock.calls[0][2]).toBe('PROCESSING');
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { paymentStatus: 'PARTIALLY_PAID' },
    });
  });

  test('supports payment-only mapping when order status is explicitly left unchanged', async () => {
    const prisma = makePrisma({
      carrierStatusMappings: {
        MEGA: {
          mapping: {
            DELIVERED: { orderStatus: null, paymentStatus: 'COMPLETED' },
          },
        },
      },
    });

    await applyCarrierStatus(
      { providerKey: 'MEGA', shipment: makeShipment(), status: 'DELIVERED' },
      prisma,
    );

    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { paymentStatus: 'COMPLETED' },
    });
  });

  test('keeps the old built-in behavior when the merchant has no mapping', async () => {
    const prisma = makePrisma({});

    await applyCarrierStatus(
      { providerKey: 'MEGA', shipment: makeShipment(), status: 'DELIVERED' },
      prisma,
    );

    expect(orderService.updateOrderStatus).toHaveBeenCalled();
    expect(orderService.updateOrderStatus.mock.calls[0][2]).toBe('DELIVERED');
    expect(prisma.order.update).not.toHaveBeenCalled();
  });

  test('uses the carrier account override before the provider mapping', async () => {
    const prisma = makePrisma({
      carrierStatusMappings: {
        MEGA: { mapping: { DELIVERED: { orderStatus: 'PROCESSING', paymentStatus: null } } },
      },
      carrierStatusAccountMappings: {
        'acc-1': {
          providerKey: 'MEGA',
          mapping: { DELIVERED: { orderStatus: 'RETURNED', paymentStatus: 'REFUNDED' } },
        },
      },
    });

    await applyCarrierStatus(
      {
        providerKey: 'MEGA',
        shipment: { ...makeShipment(), shippingCompanyId: 'acc-1' },
        status: 'DELIVERED',
      },
      prisma,
    );

    expect(orderService.updateOrderStatus.mock.calls[0][2]).toBe('RETURNED');
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { paymentStatus: 'REFUNDED' },
    });
  });

  test('does not downgrade an already completed payment from a duplicate delivery', async () => {
    const prisma = makePrisma(
      {
        carrierStatusMappings: {
          MEGA: {
            mapping: {
              DELIVERED: { orderStatus: 'DELIVERED', paymentStatus: 'PARTIALLY_PAID' },
            },
          },
        },
      },
      { paymentStatus: 'COMPLETED' },
    );

    await applyCarrierStatus(
      { providerKey: 'MEGA', shipment: makeShipment('OUT_FOR_DELIVERY'), status: 'DELIVERED' },
      prisma,
    );

    expect(prisma.order.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ paymentStatus: 'PARTIALLY_PAID' }) }),
    );
  });

  test('retries the merchant mapping on a duplicate status after a partial failure', async () => {
    const prisma = makePrisma({
      carrierStatusMappings: {
        MEGA: {
          mapping: {
            DELIVERED: { orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' },
          },
        },
      },
    });

    const result = await applyCarrierStatus(
      { providerKey: 'MEGA', shipment: makeShipment('DELIVERED'), status: 'DELIVERED' },
      prisma,
    );

    expect(result).toMatchObject({ changed: false, reason: 'DUPLICATE_MAPPING_RECONCILED' });
    expect(prisma.shipment.update).not.toHaveBeenCalled();
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: { paymentStatus: 'COMPLETED' },
    });
  });
});
