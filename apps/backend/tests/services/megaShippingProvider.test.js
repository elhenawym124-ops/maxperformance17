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

  test('classifies Mega pre-dispatch validation errors without MEGA_API_ERROR so distribution does not mark NEEDS_RECONCILE', async () => {
    const MegaService = require('../../services/megaService');
    const createShipmentSpy = jest.spyOn(MegaService.prototype, 'createShipment');

    try {
      const prisma = {
        shipment: {
          update: jest.fn(async ({ data }) => ({ id: 'shipment-mega', ...data })),
        },
      };
      const baseShipment = {
        id: 'shipment-mega',
        companyId: 'company-1',
        trackingNumber: null,
        externalShipmentId: null,
        metadata: null,
        shippingCompany: {
          id: 'carrier-mega',
          name: 'Mega (ميجا)',
          providerKey: 'MEGA',
          integrationMode: 'LIVE',
          settings: JSON.stringify({ autoCreateShipments: true, apiName: 'u', apiPassword: 'p' }),
        },
        order: {
          id: 'order-1',
          orderNumber: 'ORD-1',
          customerName: 'عميل',
          customerPhone: '01000000000',
          governorate: 'الجيزة',
          city: 'الجيزة',
          customer: {},
          orderItems: [],
        },
      };

      const areaError = new Error('خطأ في ربط ميجا: عنوان الطلب لا يحدد المنطقة');
      areaError.code = 'MEGA_AREA_UNRESOLVED';
      areaError.preDispatch = true;
      createShipmentSpy.mockRejectedValueOnce(areaError);

      const areaUpdated = await shippingProviderService.createProviderShipment(prisma, baseShipment, { allowLiveCreate: true });
      const areaMeta = JSON.parse(areaUpdated.metadata);
      expect(areaMeta.providerStatus).toBe('SKIPPED');
      expect(areaMeta.providerSkipReason).toBe('MEGA_AREA_UNRESOLVED: خطأ في ربط ميجا: عنوان الطلب لا يحدد المنطقة');
      expect(areaMeta.providerSkipReason).not.toMatch(/API_ERROR/i);

      const phoneError = new Error('خطأ في ربط ميجا: رقم هاتف العميل مطلوب لإنشاء شحنة ميجا');
      phoneError.code = 'MEGA_VALIDATION_ERROR';
      phoneError.preDispatch = true;
      createShipmentSpy.mockRejectedValueOnce(phoneError);

      const phoneUpdated = await shippingProviderService.createProviderShipment(prisma, baseShipment, { allowLiveCreate: true });
      const phoneMeta = JSON.parse(phoneUpdated.metadata);
      expect(phoneMeta.providerSkipReason).toBe('MEGA_VALIDATION_ERROR: خطأ في ربط ميجا: رقم هاتف العميل مطلوب لإنشاء شحنة ميجا');

      createShipmentSpy.mockRejectedValueOnce(new Error('خطأ في ربط ميجا: timeout of 25000ms exceeded'));
      const apiUpdated = await shippingProviderService.createProviderShipment(prisma, baseShipment, { allowLiveCreate: true });
      const apiMeta = JSON.parse(apiUpdated.metadata);
      expect(apiMeta.providerSkipReason).toBe('MEGA_API_ERROR: خطأ في ربط ميجا: timeout of 25000ms exceeded');
    } finally {
      createShipmentSpy.mockRestore();
    }
  });

  test('MegaService.createShipment marks errors before addBulkShipments as preDispatch and preserves MEGA_AREA_UNRESOLVED', async () => {
    const MegaService = require('../../services/megaService');
    const svc = new MegaService({ apiName: 'u', apiPassword: 'p', settings: {} }, 'company-1');
    const areaErr = new Error('عنوان الطلب لا يحدد المنطقة');
    areaErr.code = 'MEGA_AREA_UNRESOLVED';
    jest.spyOn(svc, 'resolveSector').mockRejectedValueOnce(areaErr);
    const postSpy = jest.spyOn(svc, 'postAction');

    await expect(svc.createShipment({ recipientPhone: '01000000000' })).rejects.toMatchObject({
      code: 'MEGA_AREA_UNRESOLVED',
      preDispatch: true,
      message: expect.stringContaining('عنوان الطلب لا يحدد المنطقة'),
    });
    expect(postSpy).not.toHaveBeenCalled();

    jest.spyOn(svc, 'resolveSector').mockResolvedValueOnce({ sector_id: 1 });
    postSpy.mockRejectedValueOnce(new Error('ECONNRESET'));
    let postError = null;
    try {
      await svc.createShipment({ recipientPhone: '01000000000' });
    } catch (err) {
      postError = err;
    }
    expect(postError).toBeTruthy();
    expect(postError.preDispatch).toBeUndefined();
    expect(postError.message).toContain('ECONNRESET');
  });
});
