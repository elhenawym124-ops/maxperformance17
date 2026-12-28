jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  safeQuery: (op) => op(),
}));

const mockPrisma = {
  order: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(async ({ data }) => ({ id: 'order-1', ...data })),
  },
  shipment: {
    findFirst: jest.fn(),
    update: jest.fn(async ({ data }) => ({ id: 'sh-1', ...data })),
    create: jest.fn(async ({ data }) => ({ id: 'sh-new', ...data })),
  },
  shippingCompany: {
    findFirst: jest.fn(),
    update: jest.fn(async ({ data }) => ({ id: 'carrier-mega', ...data })),
  },
};

jest.mock('../../services/megaService', () => {
  const createShipment = jest.fn();
  const createShipmentsBulk = jest.fn();
  const getAllSectors = jest.fn();
  const previewShipment = jest.fn();
  const MegaService = jest.fn().mockImplementation(() => ({
    formatOrderForMega: jest.fn((order = {}) => ({
      orderId: order.id,
      orderNumber: order.orderNumber,
      recipientName: 'عميل تجريبي',
      recipientPhone: '01012345678',
      recipientPhone2: '',
      address: 'شارع عباس العقاد - مدينة نصر',
      governorate: 'القاهرة',
      city: 'القاهرة',
      contents: 'قميص × 1',
      codAmount: 150,
      notes: 'ملاحظة اختبار',
      isExchange: Boolean(order.isExchange),
    })),
    createShipment,
    createShipmentsBulk,
    getAllSectors,
    previewShipment,
  }));
  MegaService.__mocks = { createShipment, createShipmentsBulk, getAllSectors, previewShipment };
  return MegaService;
});

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { id: 'user-1', companyId: 'comp-1', name: 'tester' };
    next();
  },
  requireRole: () => (_req, _res, next) => next(),
}));

const express = require('express');
const request = require('supertest');
const MegaService = require('../../services/megaService');
const megaRoutes = require('../../routes/megaRoutes');

const { createShipment, createShipmentsBulk, getAllSectors, previewShipment } = MegaService.__mocks;

const app = express();
app.use(express.json());
app.use('/api/v1/mega', megaRoutes);

describe('megaRoutes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.shippingCompany.findFirst.mockResolvedValue({
      id: 'carrier-mega',
      name: 'Mega (ميجا)',
      isActive: true,
    });
  });

  test('GET /orders/:orderId/waybill returns printable Mega AWB HTML', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'ORD-100',
      companyId: 'comp-1',
      trackingNumber: 'WY154830',
      total: 150,
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      customer: {},
      orderItems: [],
      shipments: [
        {
          id: 'sh-1',
          carrierType: 'MEGA',
          trackingNumber: 'WY154830',
          externalShipmentId: '52',
          metadata: JSON.stringify({
            megaSectorStoreName: 'مدينة نصر',
            providerResponse: { qr_code: null, sector_store_name: 'مدينة نصر' },
          }),
        },
      ],
    });

    const res = await request(app).get('/api/v1/mega/orders/ORD-100/waybill');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('WY154830');
    expect(res.text).toContain('ORD-100');
    expect(res.text).toContain('ميجا');
    expect(res.text).toContain('عميل تجريبي');
    expect(res.text).toContain('150.00');
    expect(res.text).toContain('طباعة البوليصة');
  });

  test('GET /orders/:orderId/waybill returns JSON when requested', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'ORD-101',
      companyId: 'comp-1',
      trackingNumber: 'WY200',
      total: 150,
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      customer: {},
      orderItems: [],
      shipments: [
        {
          id: 'sh-1',
          carrierType: 'MEGA',
          trackingNumber: 'WY200',
          externalShipmentId: '60',
          metadata: JSON.stringify({ megaQrCode: null }),
        },
      ],
    });

    const res = await request(app).get('/api/v1/mega/orders/ORD-101/waybill?format=json');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      data: expect.objectContaining({
        orderNumber: 'ORD-101',
        trackingNumber: 'WY200',
        externalShipmentId: '60',
        amountToCollect: 150,
      }),
    });
  });

  test('GET /orders/:orderId/waybill returns 400 when no shipment exists', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-2',
      orderNumber: 'ORD-200',
      companyId: 'comp-1',
      trackingNumber: null,
      customer: {},
      orderItems: [],
      shipments: [],
    });
    const res = await request(app).get('/api/v1/mega/orders/ORD-200/waybill');
    expect(res.status).toBe(400);
  });

  test('GET /sectors returns Mega sectors', async () => {
    getAllSectors.mockResolvedValue([
      { id: 11, name: 'مدينة نصر', key_words: 'عباس العقاد', gov_id: 1, gov_name: 'القاهرة' },
    ]);
    const res = await request(app).get('/api/v1/mega/sectors');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      providerKey: 'MEGA',
      count: 1,
      data: [expect.objectContaining({ id: 11, name: 'مدينة نصر' })],
    });
    expect(getAllSectors).toHaveBeenLastCalledWith({ useCache: false });

    await request(app).get('/api/v1/mega/sectors?cached=1');
    expect(getAllSectors).toHaveBeenLastCalledWith({ useCache: true });
  });

  test('POST /orders/:orderId/shipment rejects an order that already has a Mega shipment', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'ORD-1',
      status: 'CONFIRMED',
      metadata: '{}',
      customer: {},
      orderItems: [],
      shipments: [{ id: 'sh-1', carrierType: 'MEGA', trackingNumber: 'WY-OLD', externalShipmentId: '50' }],
    });

    const res = await request(app).post('/api/v1/mega/orders/ORD-1/shipment');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('SHIPMENT_ALREADY_EXISTS');
    expect(createShipment).not.toHaveBeenCalled();
  });

  test('POST /orders/:orderId/shipment refuses an order already booked with another carrier', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'ORD-1',
      status: 'SHIPPED',
      metadata: '{}',
      customer: {},
      orderItems: [],
      shipments: [{ id: 'sh-t', carrierType: 'TURBO', trackingNumber: 'TB-1', status: 'turbo_sent' }],
    });

    const res = await request(app).post('/api/v1/mega/orders/ORD-1/shipment');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('SHIPPED_WITH_OTHER_CARRIER');
    expect(createShipment).not.toHaveBeenCalled();
  });

  test('POST /orders/:orderId/shipment allows re-shipping after the other carrier shipment was cancelled', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'ORD-1',
      status: 'CONFIRMED',
      metadata: '{}',
      customer: {},
      orderItems: [],
      shipments: [{ id: 'sh-t', carrierType: 'TURBO', trackingNumber: 'TB-1', status: 'CANCELLED' }],
    });
    createShipment.mockResolvedValue({ success: true, trackingNumber: 'WY301', externalShipmentId: '71', data: {} });

    const res = await request(app).post('/api/v1/mega/orders/ORD-1/shipment');
    expect(res.status).toBe(200);
    expect(createShipment).toHaveBeenCalledTimes(1);
  });

  test('POST /orders/:orderId/shipment books once when two requests race', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-race',
      orderNumber: 'ORD-RACE',
      status: 'CONFIRMED',
      metadata: '{}',
      customer: {},
      orderItems: [],
      shipments: [],
    });
    let release;
    createShipment.mockImplementation(
      () => new Promise((resolve) => {
        release = () => resolve({ success: true, trackingNumber: 'WY-R', externalShipmentId: '9', data: {} });
      }),
    );

    const first = request(app).post('/api/v1/mega/orders/ORD-RACE/shipment').then((r) => r);
    await new Promise((r) => setTimeout(r, 50));
    const second = await request(app).post('/api/v1/mega/orders/ORD-RACE/shipment');
    release();
    const firstRes = await first;

    expect(firstRes.status).toBe(200);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('SHIPMENT_IN_FLIGHT');
    expect(createShipment).toHaveBeenCalledTimes(1);
  });

  test('POST /orders/:orderId/shipment creates and persists a Mega shipment', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'ORD-1',
      status: 'CONFIRMED',
      metadata: '{}',
      governorate: 'القاهرة',
      city: 'القاهرة',
      customer: {},
      orderItems: [],
      shipments: [],
    });
    createShipment.mockResolvedValue({
      success: true,
      trackingNumber: 'WY300',
      externalShipmentId: '70',
      labelUrl: null,
      cost: null,
      providerStatus: null,
      data: { waybill: 'WY300', id: '70', qr_code: 'abc', sector_store_name: 'مدينة نصر' },
    });

    const res = await request(app).post('/api/v1/mega/orders/ORD-1/shipment');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      data: expect.objectContaining({ trackingNumber: 'WY300', providerKey: 'MEGA' }),
    });
    expect(mockPrisma.shipment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ carrierType: 'MEGA', trackingNumber: 'WY300', externalShipmentId: '70' }),
      }),
    );
    expect(mockPrisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ providerKey: 'MEGA', trackingNumber: 'WY300', status: 'CONFIRMED' }),
      }),
    );
  });

  test('POST /bulk/create-shipments batches candidates, skips ineligible orders and returns Turbo-like counts', async () => {
    const baseOrder = {
      id: 'order-1',
      orderNumber: 'ORD-1',
      status: 'CONFIRMED',
      metadata: '{}',
      customer: {},
      orderItems: [],
      shipments: [],
      governorate: 'القاهرة',
    };
    mockPrisma.order.findMany.mockResolvedValue([
      baseOrder,
      { ...baseOrder, id: 'order-2', orderNumber: 'ORD-2' },
      { ...baseOrder, id: 'order-3', orderNumber: 'ORD-3', status: 'DELIVERED' },
      {
        ...baseOrder,
        id: 'order-4',
        orderNumber: 'ORD-4',
        shipments: [{ id: 'sh-4', carrierType: 'MEGA', trackingNumber: 'WY400' }],
      },
    ]);
    createShipmentsBulk.mockResolvedValue([
      { success: true, trackingNumber: 'WY500', externalShipmentId: '80', data: { waybill: 'WY500', id: '80' } },
      { success: false, error: 'تعذر تحديد القطاع' },
    ]);

    const res = await request(app)
      .post('/api/v1/mega/bulk/create-shipments')
      .send({ orderIds: ['ORD-1', 'ORD-2', 'ORD-3', 'ORD-4', 'ORD-404'] });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({ total: 5, success: 1, failed: 2, skipped: 2 });
    expect(res.body.data.results.success).toHaveLength(1);
    expect(res.body.data.results.success[0]).toMatchObject({ orderNumber: 'ORD-1', trackingNumber: 'WY500' });
    expect(res.body.data.results.failed).toEqual([
      expect.objectContaining({ orderNumber: 'ORD-404' }),
      expect.objectContaining({ orderNumber: 'ORD-2', error: 'تعذر تحديد القطاع' }),
    ]);
    expect(res.body.data.results.skipped.map((s) => s.orderNumber).sort()).toEqual(['ORD-3', 'ORD-4']);

    expect(createShipmentsBulk).toHaveBeenCalledTimes(1);
    expect(createShipmentsBulk.mock.calls[0][0]).toHaveLength(2);
    expect(mockPrisma.order.update).toHaveBeenCalledTimes(1);
  });

  test('GET /orders/:orderId/preview returns sector, delivery cost and the collectable amount', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({ id: 'order-1', orderNumber: 'ORD-1', customer: {}, orderItems: [] });
    previewShipment.mockResolvedValue({
      sectorId: 22, sectorName: 'الهرم', governorate: 'الجيزة', keyword: null, source: 'address',
      deliveryCost: { delivery: 65, replace: 30 }, error: null,
    });

    const res = await request(app).get('/api/v1/mega/orders/ORD-1/preview');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ sectorName: 'الهرم', deliveryCost: { delivery: 65 }, codAmount: 150 });
  });

  test('GET /webhook-config creates the token once and reports the lock state', async () => {
    mockPrisma.shippingCompany.findFirst.mockResolvedValueOnce({ id: 'carrier-mega', settings: '{}' });
    const first = await request(app).get('/api/v1/mega/webhook-config');
    expect(first.status).toBe(200);
    expect(first.body.data.path).toMatch(/^\/api\/v1\/mega-webhook\/webhook\?companyId=comp-1&token=[a-f0-9]{48}$/);
    expect(first.body.data.locked).toBe(false);
    const stored = JSON.parse(mockPrisma.shippingCompany.update.mock.calls[0][0].data.settings);
    expect(stored.webhookToken).toBeTruthy();

    mockPrisma.shippingCompany.update.mockClear();
    mockPrisma.shippingCompany.findFirst.mockResolvedValueOnce({
      id: 'carrier-mega',
      settings: JSON.stringify({ webhookToken: 'kept-token', webhookAuthLocked: true }),
    });
    const second = await request(app).get('/api/v1/mega/webhook-config');
    expect(second.body.data).toMatchObject({ locked: true });
    expect(second.body.data.path).toContain('token=kept-token');
    expect(mockPrisma.shippingCompany.update).not.toHaveBeenCalled();
  });

  test('POST /orders/:orderId/shipment refuses EXCHANGED orders', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-modified',
      orderNumber: 'ORD-EX',
      status: 'EXCHANGED',
      metadata: '{}',
      customer: {},
      orderItems: [],
      shipments: [],
    });

    const res = await request(app).post('/api/v1/mega/orders/ORD-EX/shipment');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_ORDER_STATUS_FOR_SHIPPING');
    expect(createShipment).not.toHaveBeenCalled();
  });

  test('POST /bulk/create-shipments skips EXCHANGED orders', async () => {
    const baseOrder = {
      id: 'order-1',
      orderNumber: 'ORD-1',
      status: 'CONFIRMED',
      metadata: '{}',
      customer: {},
      orderItems: [],
      shipments: [],
      governorate: 'القاهرة',
    };
    mockPrisma.order.findMany.mockResolvedValue([
      baseOrder,
      { ...baseOrder, id: 'order-ex', orderNumber: 'ORD-EX', status: 'EXCHANGED' },
    ]);

    const res = await request(app)
      .post('/api/v1/mega/bulk/create-shipments')
      .send({ orderIds: ['ORD-1', 'ORD-EX'] });
    expect(res.status).toBe(200);
    expect(res.body.data.results.skipped).toEqual([
      expect.objectContaining({ orderNumber: 'ORD-EX' }),
    ]);
    expect(createShipmentsBulk.mock.calls[0][0]).toHaveLength(1);
  });

  test('GET /orders/:orderId/preview exposes isExchange for exchange and normal orders', async () => {
    previewShipment.mockResolvedValue({
      sectorId: 22, sectorName: 'الهرم', governorate: 'الجيزة', keyword: null, source: 'address',
      deliveryCost: { delivery: 65, replace: 30 }, error: null,
    });
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-ex', orderNumber: 'ORD-EX', isExchange: true, customer: {}, orderItems: [],
    });

    const exchangeRes = await request(app).get('/api/v1/mega/orders/ORD-EX/preview');
    expect(exchangeRes.status).toBe(200);
    expect(exchangeRes.body.data.isExchange).toBe(true);

    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'order-1', orderNumber: 'ORD-1', customer: {}, orderItems: [],
    });
    const plainRes = await request(app).get('/api/v1/mega/orders/ORD-1/preview');
    expect(plainRes.status).toBe(200);
    expect(plainRes.body.data.isExchange).toBe(false);
  });

  test('GET /orders/:orderId/waybill marks exchange waybills in JSON and printable HTML', async () => {
    const exchangeOrder = {
      id: 'order-ex',
      orderNumber: 'ORD-EX',
      companyId: 'comp-1',
      isExchange: true,
      trackingNumber: 'WY-EX',
      total: 150,
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      customer: {},
      orderItems: [],
      shipments: [
        {
          id: 'sh-ex',
          carrierType: 'MEGA',
          trackingNumber: 'WY-EX',
          externalShipmentId: '90',
          metadata: '{}',
        },
      ],
    };
    mockPrisma.order.findFirst.mockResolvedValue(exchangeOrder);

    const jsonRes = await request(app).get('/api/v1/mega/orders/ORD-EX/waybill?format=json');
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.body.data.isExchange).toBe(true);

    const htmlRes = await request(app).get('/api/v1/mega/orders/ORD-EX/waybill');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.text).toContain('استبدال');
    expect(htmlRes.text).toContain('WY-EX');

    mockPrisma.order.findFirst.mockResolvedValue({
      ...exchangeOrder,
      isExchange: false,
      shipments: [{ ...exchangeOrder.shipments[0], id: 'sh-1' }],
    });
    const plainRes = await request(app).get('/api/v1/mega/orders/ORD-EX/waybill');
    expect(plainRes.status).toBe(200);
    expect(plainRes.text).not.toContain('class="exchange-tag"');
  });
});
