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
});
