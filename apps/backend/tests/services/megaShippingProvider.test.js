const shippingProviderService = require('../../services/shippingProviderService');

describe('shippingProviderService - MEGA', () => {
  test('normalizes MEGA provider keys and defaults to LIVE mode', () => {
    expect(shippingProviderService.PROVIDER_KEYS.MEGA).toBe('MEGA');
    expect(shippingProviderService.normalizeProviderKey('MEGA')).toBe('MEGA');
    expect(shippingProviderService.normalizeProviderKey('mega')).toBe('MEGA');
    expect(shippingProviderService.normalizeProviderKey('', { name: 'Mega (ميجا)', slug: 'mega' })).toBe('MEGA');
    expect(shippingProviderService.normalizeProviderKey('', { name: 'شركة ميجا للشحن' })).toBe('MEGA');
    expect(shippingProviderService.normalizeIntegrationMode(undefined, 'MEGA')).toBe('LIVE');
  });

  test('requires explicit confirmation before creating a live Mega shipment', async () => {
    const prisma = {
      shipment: {
        update: jest.fn(async ({ data }) => ({ id: 'shipment-mega', ...data })),
      },
    };
    const shipment = {
      id: 'shipment-mega',
      companyId: 'company-1',
      merchantOrderId: 'merchant-order-1',
      trackingNumber: null,
      externalShipmentId: null,
      labelUrl: null,
      serviceLevel: null,
      cost: null,
      metadata: null,
      shippingCompany: {
        id: 'carrier-mega',
        name: 'Mega (ميجا)',
        providerKey: 'MEGA',
        integrationMode: 'LIVE',
        settings: JSON.stringify({ autoCreateShipments: true }),
      },
      order: {
        id: 'order-1',
        orderNumber: 'ORD-1',
        customer: {},
        orderItems: [],
      },
    };

    const updated = await shippingProviderService.createProviderShipment(prisma, shipment);
    const metadata = JSON.parse(updated.metadata);

    expect(updated.trackingNumber).toBeUndefined();
    expect(metadata.providerSkipReason).toBe('LIVE_CREATE_REQUIRES_EXPLICIT_CONFIRMATION');
    expect(updated.carrierType).toBe('MEGA');
  });

  test('creating a demo waybill confirms a pending order instead of marking it shipped', async () => {
    const prisma = {
      shipment: {
        update: jest.fn(async ({ data }) => ({ id: 'shipment-demo', ...data })),
      },
      order: {
        update: jest.fn(async () => ({ id: 'order-1' })),
      },
    };
    const shipment = {
      id: 'shipment-demo',
      companyId: 'company-1',
      orderId: 'order-1',
      trackingNumber: null,
      externalShipmentId: null,
      labelUrl: null,
      serviceLevel: null,
      cost: null,
      metadata: null,
      shippingCompany: {
        id: 'carrier-demo',
        name: 'Demo Carrier',
        providerKey: 'BOSTA_DEMO',
        integrationMode: 'DEMO',
        settings: JSON.stringify({ autoCreateShipments: true }),
      },
      order: {
        id: 'order-1',
        orderNumber: 'ORD-1',
        status: 'PENDING',
        customStatusCode: 'BDONKODTERBO',
        metadata: '{}',
        customer: {},
        orderItems: [],
      },
    };

    const updated = await shippingProviderService.createProviderShipment(prisma, shipment);

    expect(updated.trackingNumber).toBeTruthy();
    expect(prisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'order-1' },
        data: expect.objectContaining({
          status: 'CONFIRMED',
          customStatusCode: null,
          statusHistory: expect.objectContaining({
            create: expect.objectContaining({ status: 'CONFIRMED', oldStatus: 'PENDING' }),
          }),
        }),
      }),
    );
  });

  test('creating a waybill never downgrades an order that is already shipped or delivered', async () => {
    for (const currentStatus of ['SHIPPED', 'DELIVERED']) {
      const prisma = {
        shipment: {
          update: jest.fn(async ({ data }) => ({ id: 'shipment-demo', ...data })),
        },
        order: {
          update: jest.fn(async () => ({ id: 'order-1' })),
        },
      };
      const shipment = {
        id: 'shipment-demo',
        companyId: 'company-1',
        orderId: 'order-1',
        trackingNumber: null,
        externalShipmentId: null,
        labelUrl: null,
        serviceLevel: null,
        cost: null,
        metadata: null,
        shippingCompany: {
          id: 'carrier-demo',
          name: 'Demo Carrier',
          providerKey: 'BOSTA_DEMO',
          integrationMode: 'DEMO',
          settings: JSON.stringify({ autoCreateShipments: true }),
        },
        order: {
          id: 'order-1',
          orderNumber: 'ORD-1',
          status: currentStatus,
          metadata: '{}',
          customer: {},
          orderItems: [],
        },
      };

      await shippingProviderService.createProviderShipment(prisma, shipment);

      expect(prisma.order.update).toHaveBeenCalledTimes(1);
      expect(prisma.order.update.mock.calls[0][0].data.status).toBeUndefined();
      expect(prisma.order.update.mock.calls[0][0].data.statusHistory).toBeUndefined();
    }
  });
});
