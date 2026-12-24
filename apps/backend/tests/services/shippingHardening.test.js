jest.mock('../../services/orderService', () => ({
  updateOrderStatus: jest.fn().mockResolvedValue({}),
}));

let mockSharedPrisma = null;
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockSharedPrisma,
  safeQuery: (op) => op(),
}));

const {
  findActiveShipmentConflict,
  resolvePostBookingOrderStatus,
  syncTurboShipmentRecord,
} = require('../../services/shipping/shipmentDispatchLock');
const { SWITCHABLE_SHIPMENT_STATUSES } = require('../../services/shipping/multiCarrierDispatchService');
const { processHashtagWebhook } = require('../../routes/hashtagWebhook');
const lgController = require('../../controller/lgController');

describe('shipping hardening regressions', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalLgToken = process.env.LG_WEBHOOK_TOKEN;
  const originalLgAllow = process.env.LG_WEBHOOK_ALLOW_UNTOKENED;
  const originalHashtagAllow = process.env.HASHTAG_WEBHOOK_ALLOW_UNTOKENED;

  afterEach(() => {
    jest.clearAllMocks();
    process.env.NODE_ENV = originalNodeEnv;
    if (originalLgToken === undefined) delete process.env.LG_WEBHOOK_TOKEN;
    else process.env.LG_WEBHOOK_TOKEN = originalLgToken;
    if (originalLgAllow === undefined) delete process.env.LG_WEBHOOK_ALLOW_UNTOKENED;
    else process.env.LG_WEBHOOK_ALLOW_UNTOKENED = originalLgAllow;
    if (originalHashtagAllow === undefined) delete process.env.HASHTAG_WEBHOOK_ALLOW_UNTOKENED;
    else process.env.HASHTAG_WEBHOOK_ALLOW_UNTOKENED = originalHashtagAllow;
  });

  test('findActiveShipmentConflict ignores CANCELLED/FAILED and catches active conflicts', () => {
    expect(
      findActiveShipmentConflict(
        [{ carrierType: 'TURBO', trackingNumber: '39456650', status: 'CANCELLED' }],
        {},
        'MEGA',
      ),
    ).toBeNull();

    expect(
      findActiveShipmentConflict(
        [{ carrierType: 'MEGA', trackingNumber: 'HZ6003203', status: 'PROCESSING' }],
        {},
        'BOSTA',
      ),
    ).toMatchObject({
      type: 'OTHER_CARRIER',
      code: 'SHIPPED_WITH_OTHER_CARRIER',
      carrierType: 'MEGA',
      trackingNumber: 'HZ6003203',
    });

    expect(
      findActiveShipmentConflict(
        [{ carrierType: 'BOSTA', trackingNumber: 'BST-1', status: 'CREATED' }],
        {},
        'BOSTA',
      ),
    ).toMatchObject({
      type: 'SAME_CARRIER',
      code: 'SHIPMENT_ALREADY_EXISTS',
    });

    expect(
      findActiveShipmentConflict([], { turboTrackingNumber: '39500587' }, 'LG_EXPRESS'),
    ).toMatchObject({
      type: 'OTHER_CARRIER',
      carrierType: 'TURBO',
      trackingNumber: '39500587',
    });
  });

  test('resolvePostBookingOrderStatus sets CONFIRMED on booking and preserves shipped/final states', () => {
    expect(resolvePostBookingOrderStatus('PENDING')).toBe('CONFIRMED');
    expect(resolvePostBookingOrderStatus('PROCESSING')).toBe('CONFIRMED');
    expect(resolvePostBookingOrderStatus('SHIPPED')).toBe('SHIPPED');
    expect(resolvePostBookingOrderStatus('OUT_FOR_DELIVERY')).toBe('OUT_FOR_DELIVERY');
    expect(resolvePostBookingOrderStatus('DELIVERED')).toBe('DELIVERED');
  });

  test('syncTurboShipmentRecord creates a fresh TURBO row instead of mutating a CANCELLED MEGA row', async () => {
    const prisma = {
      shippingCompany: { findFirst: jest.fn().mockResolvedValue({ id: 'carrier-turbo' }) },
      shipment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'sh-mega-cancelled',
          carrierType: 'MEGA',
          status: 'CANCELLED',
          trackingNumber: null,
        }),
        update: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'sh-turbo-new', carrierType: 'TURBO' }),
      },
    };

    const res = await syncTurboShipmentRecord(prisma, {
      companyId: 'comp-1',
      order: { id: 'ord-1', governorate: 'القاهرة', city: 'القاهرة' },
      shipmentId: '39500587',
      trackingNumber: '39500587',
      status: 'turbo_sent',
    });

    expect(prisma.shipment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          orderId: 'ord-1',
          companyId: 'comp-1',
          status: { notIn: ['CANCELLED', 'cancelled', 'FAILED', 'failed'] },
        }),
      }),
    );
    expect(prisma.shipment.update).not.toHaveBeenCalled();
    expect(prisma.shipment.create).toHaveBeenCalledTimes(1);
    expect(res.id).toBe('sh-turbo-new');
  });

  test('SWITCHABLE_SHIPMENT_STATUSES includes TURBO_SENT so newly sent Turbo orders can switch', () => {
    expect(SWITCHABLE_SHIPMENT_STATUSES.has('TURBO_SENT')).toBe(true);
  });

  test('hashtagWebhook rejects requests missing token when webhookToken is configured', async () => {
    const prisma = {
      order: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ord-1',
          orderNumber: 'ORD-1',
          companyId: 'comp-1',
          status: 'CONFIRMED',
          shipments: [],
        }),
      },
      shippingCompany: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'carrier-ht',
          name: 'Hashtag',
          settings: JSON.stringify({ webhookToken: 'top-secret-token' }),
          isActive: true,
        }),
      },
    };

    const missing = await processHashtagWebhook(
      { tracking_number: 'HT-1', status: 'delivered' },
      { prisma, webhookToken: null },
    );
    expect(missing).toMatchObject({ success: false, skipped: 'INVALID_TOKEN' });

    const wrong = await processHashtagWebhook(
      { tracking_number: 'HT-1', status: 'delivered' },
      { prisma, webhookToken: 'wrong-token' },
    );
    expect(wrong).toMatchObject({ success: false, skipped: 'INVALID_TOKEN' });
  });

  test('hashtagWebhook applies merchant order/payment mapping while keeping the carrier stage', async () => {
    const prisma = {
      company: {
        findUnique: jest.fn().mockResolvedValue({
          settings: JSON.stringify({
            carrierStatusMappings: {
              HASHTAG: {
                mapping: {
                  OUT_FOR_DELIVERY: { orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' },
                },
              },
            },
          }),
        }),
      },
      order: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ord-ht-1',
          orderNumber: 'ORD-HT-1',
          companyId: 'comp-1',
          status: 'SHIPPED',
          providerKey: 'HASHTAG',
          trackingNumber: 'HT-1',
          deliveredAt: null,
          metadata: '{}',
          governorate: 'القاهرة',
          city: 'القاهرة',
          customerAddress: 'مدينة نصر',
          shippingAddress: 'مدينة نصر',
          currency: 'EGP',
          shipments: [],
        }),
        update: jest.fn(async ({ data }) => ({ id: 'ord-ht-1', ...data })),
      },
      shippingCompany: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'carrier-ht',
          name: 'Hashtag',
          settings: '{}',
          isActive: true,
        }),
      },
      shipment: {
        update: jest.fn(),
        create: jest.fn(async ({ data }) => ({ id: 'shipment-new', ...data })),
      },
      orderStatusHistory: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
    };

    const result = await processHashtagWebhook(
      { tracking_number: 'HT-1', status: 'out_for_delivery' },
      { prisma },
    );

    expect(result.mapsToSystem).toBe('DELIVERED');
    expect(prisma.shipment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'OUT_FOR_DELIVERY' }),
      }),
    );
    const orderService = require('../../services/orderService');
    expect(orderService.updateOrderStatus).toHaveBeenCalled();
    expect(orderService.updateOrderStatus.mock.calls.at(-1)[2]).toBe('DELIVERED');
    expect(prisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentStatus: 'COMPLETED' }),
      }),
    );
  });

  test('hashtagWebhook uses the shipment account override and keeps that account on shipment and order writes', async () => {
    const prisma = {
      company: {
        findUnique: jest.fn().mockResolvedValue({
          settings: JSON.stringify({
            carrierStatusAccountMappings: {
              'carrier-ht-2': {
                providerKey: 'HASHTAG',
                mapping: {
                  OUT_FOR_DELIVERY: { orderStatus: 'DELIVERED', paymentStatus: 'REFUNDED' },
                },
              },
            },
          }),
        }),
      },
      order: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ord-ht-2',
          orderNumber: 'ORD-HT-2',
          companyId: 'comp-1',
          status: 'SHIPPED',
          providerKey: 'HASHTAG',
          trackingNumber: 'HT-2',
          deliveredAt: null,
          metadata: '{}',
          governorate: 'القاهرة',
          city: 'القاهرة',
          customerAddress: 'مدينة نصر',
          shippingAddress: 'مدينة نصر',
          currency: 'EGP',
          shipments: [
            {
              id: 'shipment-2',
              carrierType: 'HASHTAG',
              shippingCompanyId: 'carrier-ht-2',
              trackingNumber: 'HT-2',
              metadata: '{}',
              courierId: null,
            },
          ],
        }),
        update: jest.fn(async ({ data }) => ({ id: 'ord-ht-2', ...data })),
      },
      shippingCompany: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'carrier-ht-1',
          name: 'Hashtag',
          settings: '{}',
          isActive: false,
        }),
      },
      shipment: {
        update: jest.fn(async ({ data }) => ({ id: 'shipment-2', ...data })),
        create: jest.fn(async ({ data }) => ({ id: 'shipment-new', ...data })),
      },
      orderStatusHistory: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
    };

    const result = await processHashtagWebhook(
      { tracking_number: 'HT-2', status: 'out_for_delivery' },
      { prisma },
    );

    expect(result.mapsToSystem).toBe('DELIVERED');
    expect(prisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ shippingCompanyId: 'carrier-ht-2' }),
      }),
    );
    const orderService = require('../../services/orderService');
    expect(orderService.updateOrderStatus).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      'DELIVERED',
      expect.any(String),
      'SYSTEM',
      'Hashtag Express',
      null,
      true,
      expect.objectContaining({
        deliveryProof: expect.objectContaining({ shippingCompanyId: 'carrier-ht-2' }),
      }),
    );
    expect(prisma.order.update.mock.calls.at(-1)[0].data).toMatchObject({
      shippingCompanyId: 'carrier-ht-2',
      paymentStatus: 'REFUNDED',
    });
  });

  test('hashtagWebhook updates only the old shipment when the order was re-shipped', async () => {
    const shipmentRow = (id, waybill, account) => ({
      id, carrierType: 'HASHTAG', shippingCompanyId: account, trackingNumber: waybill, metadata: '{}', courierId: null,
    });
    const makePrisma = () => ({
      company: { findUnique: jest.fn().mockResolvedValue({ settings: '{}' }) },
      order: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ord-ht-3', orderNumber: 'ORD-HT-3', companyId: 'comp-1', status: 'SHIPPED', providerKey: 'HASHTAG',
          trackingNumber: 'HT-NEW', deliveredAt: null, metadata: '{}', currency: 'EGP',
          shipments: [shipmentRow('ship-new', 'HT-NEW', 'carrier-ht-2'), shipmentRow('ship-old', 'HT-OLD', 'carrier-ht-1')],
        }),
        update: jest.fn(async ({ data }) => data),
      },
      shippingCompany: {
        findFirst: jest.fn().mockResolvedValue({ id: 'carrier-ht-1', name: 'Hashtag', settings: '{}', isActive: true }),
      },
      shipment: { update: jest.fn(async ({ data }) => data), create: jest.fn() },
      orderStatusHistory: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({}) },
    });
    const orderService = require('../../services/orderService');
    orderService.updateOrderStatus.mockClear();

    const oldEvent = makePrisma();
    const result = await processHashtagWebhook({ tracking_number: 'HT-OLD', order_number: 'ORD-HT-3', status: 'returned' }, { prisma: oldEvent });

    expect(result.skipped).toBe('ORDER_ON_NEWER_WAYBILL');
    expect(oldEvent.shipment.update).toHaveBeenCalledTimes(1);
    expect(oldEvent.shipment.update.mock.calls[0][0]).toMatchObject({
      where: { id: 'ship-old' },
      data: { trackingNumber: 'HT-OLD', shippingCompanyId: 'carrier-ht-1' },
    });
    expect(oldEvent.order.update).not.toHaveBeenCalled();
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();

    const currentEvent = makePrisma();
    await processHashtagWebhook({ tracking_number: 'HT-NEW', order_number: 'ORD-HT-3', status: 'out_for_delivery' }, { prisma: currentEvent });

    expect(currentEvent.shipment.update.mock.calls[0][0].where).toEqual({ id: 'ship-new' });
    expect(currentEvent.order.update.mock.calls.at(-1)[0].data).toMatchObject({
      trackingNumber: 'HT-NEW', shippingCompanyId: 'carrier-ht-2',
    });
  });

  test('hashtagWebhook does not let a late shipped event downgrade a delivered order', async () => {
    const prisma = {
      company: {
        findUnique: jest.fn().mockResolvedValue({ settings: '{}' }),
      },
      order: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ord-ht-2',
          orderNumber: 'ORD-HT-2',
          companyId: 'comp-1',
          status: 'DELIVERED',
          providerKey: 'HASHTAG',
          trackingNumber: 'HT-2',
          deliveredAt: new Date('2026-12-24T08:00:00.000Z'),
          paymentStatus: 'COMPLETED',
          metadata: '{}',
          shipments: [],
        }),
        update: jest.fn(async ({ data }) => ({ id: 'ord-ht-2', ...data })),
      },
      shippingCompany: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'carrier-ht',
          name: 'Hashtag',
          settings: '{}',
          isActive: true,
        }),
      },
      shipment: {
        update: jest.fn(),
        create: jest.fn(async ({ data }) => ({ id: 'shipment-new', ...data })),
      },
      orderStatusHistory: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
    };

    await processHashtagWebhook(
      { tracking_number: 'HT-2', status: 'shipped' },
      { prisma },
    );

    const orderService = require('../../services/orderService');
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    expect(prisma.order.update.mock.calls.at(-1)[0].data.status).toBeUndefined();
  });

  test('lgController.handleWebhook rejects unsigned webhook in production when no token is configured', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.LG_WEBHOOK_TOKEN;
    delete process.env.LG_WEBHOOK_ALLOW_UNTOKENED;

    mockSharedPrisma = {
      shipment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'sh-lg-1',
          companyId: 'comp-1',
          shippingCompanyId: 'carrier-lg',
          trackingNumber: 'LG-100',
          status: 'CREATED',
          order: { id: 'ord-1', orderNumber: 'ORD-1' },
        }),
      },
      shippingCompany: {
        findFirst: jest.fn().mockResolvedValue({ settings: '{}' }),
      },
    };

    const res = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.body = payload; return this; },
    };

    await lgController.handleWebhook(
      { headers: {}, query: {}, body: { shipmentCode: 'LG-100', statusCode: 'DELIVERED' } },
      res,
    );

    expect(res.statusCode).toBe(401);
    expect(res.body).toMatchObject({ success: false });
  });
});
