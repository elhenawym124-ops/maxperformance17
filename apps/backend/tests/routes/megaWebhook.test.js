jest.mock('../../services/orderService', () => ({
  updateOrderStatus: jest.fn(),
}));

let mockSharedPrisma = null;
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockSharedPrisma,
  safeQuery: (op) => op(),
}));

const express = require('express');
const request = require('supertest');
const orderService = require('../../services/orderService');
const megaWebhookModule = require('../../routes/megaWebhook');
const { processMegaWebhook, parseWebhookPayload } = megaWebhookModule;

const makeOrder = (overrides = {}) => ({
  id: 'order-1',
  orderNumber: 'ORD-1',
  companyId: 'comp-1',
  status: 'SHIPPED',
  providerKey: 'MEGA',
  trackingNumber: 'WY1',
  deliveredAt: null,
  courierId: null,
  metadata: '{}',
  governorate: 'القاهرة',
  city: 'القاهرة',
  customerAddress: 'مدينة نصر',
  shippingAddress: 'مدينة نصر',
  currency: 'EGP',
  shipments: [{ id: 'shipment-1', metadata: '{}', trackingNumber: 'WY1', courierId: null }],
  ...overrides,
});

const makePrisma = ({ carrier, order, companySettings = {} } = {}) => ({
  company: {
    findUnique: jest.fn().mockResolvedValue({ settings: JSON.stringify(companySettings) }),
  },
  shippingCompany: {
    findFirst: jest.fn().mockResolvedValue(
      carrier === undefined
        ? { id: 'carrier-mega', name: 'Mega (ميجا)', settings: '{}', isActive: true }
        : carrier,
    ),
  },
  order: {
    findFirst: jest.fn().mockResolvedValue(order === undefined ? makeOrder() : order),
    update: jest.fn(async ({ data }) => ({ id: 'order-1', ...data })),
  },
  shipment: {
    update: jest.fn(async ({ data }) => ({ id: 'shipment-1', ...data })),
    create: jest.fn(async ({ data }) => ({ id: 'shipment-new', ...data })),
  },
  orderStatusHistory: {
    findFirst: jest.fn().mockResolvedValue(null),
    update: jest.fn(async () => ({})),
    create: jest.fn(async () => ({})),
  },
  shipmentEvent: {
    create: jest.fn(async ({ data }) => ({ id: 'event-1', ...data })),
  },
});

describe('megaWebhook', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    orderService.updateOrderStatus.mockResolvedValue({});
  });

  test('parseWebhookPayload extracts Mega fields', () => {
    const parsed = parseWebhookPayload({
      waybill: 'TS879292',
      order_id: 'ORD-1',
      client_id: '121845',
      status_id: '13',
      status_ar: 'فشل التسليم',
      status_en: 'Delivery Failed',
      reason_id: '40',
      reason: 'العميل لا يرد',
      scheduled: '2024-07-10 05:20 AM',
      notes: 'Status Note',
      actual_cod: '150.00',
      images: ['base64a', 'base64b'],
    });
    expect(parsed).toMatchObject({
      trackingNumber: 'TS879292',
      orderId: 'ORD-1',
      statusId: '13',
      statusAr: 'فشل التسليم',
      statusEn: 'Delivery Failed',
      imagesCount: 2,
      actualCod: '150.00',
    });
    expect(parsed.orderCandidates).toEqual(['ORD-1', 'TS879292']);
  });

  test('requires tenant companyId', async () => {
    const prisma = makePrisma();
    const result = await processMegaWebhook({ waybill: 'WY1', status_id: '5' }, { prisma });
    expect(result).toMatchObject({ success: false, skipped: 'MISSING_COMPANY_ID' });
    expect(prisma.shippingCompany.findFirst).not.toHaveBeenCalled();
  });

  test('scopes order lookup to companyId', async () => {
    const prisma = makePrisma();
    await processMegaWebhook(
      { waybill: 'WY1', status_id: '5' },
      { prisma, companyId: 'comp-1' },
    );
    expect(prisma.shippingCompany.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 'comp-1', providerKey: 'MEGA' } }),
    );
    expect(prisma.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ companyId: 'comp-1' }),
      }),
    );
  });

  test('validates configured webhook API key header', async () => {
    const prisma = makePrisma({
      carrier: {
        id: 'carrier-mega',
        name: 'Mega (ميجا)',
        settings: JSON.stringify({ webhookApiKeyName: 'X-Mega-Key', webhookApiKeyValue: 'secret-123' }),
        isActive: true,
      },
    });
    const payload = { waybill: 'WY1', status_id: '5' };

    const missing = await processMegaWebhook(payload, { prisma, companyId: 'comp-1', headers: {} });
    expect(missing).toMatchObject({ success: false, skipped: 'INVALID_WEBHOOK_KEY' });
    expect(prisma.order.findFirst).not.toHaveBeenCalled();

    const wrong = await processMegaWebhook(payload, {
      prisma,
      companyId: 'comp-1',
      headers: { 'x-mega-key': 'nope' },
    });
    expect(wrong).toMatchObject({ success: false, skipped: 'INVALID_WEBHOOK_KEY' });

    const ok = await processMegaWebhook(payload, {
      prisma,
      companyId: 'comp-1',
      headers: { 'x-mega-key': 'secret-123' },
    });
    expect(ok.success).toBe(true);
    expect(ok.mapsToSystem).toBe('DELIVERED');
  });

  test('allows webhook without configured key (Hashtag/LG behavior)', async () => {
    const prisma = makePrisma();
    const result = await processMegaWebhook(
      { waybill: 'WY1', status_id: '5' },
      { prisma, companyId: 'comp-1', headers: {} },
    );
    expect(result.success).toBe(true);
  });

  test('unknown status ID is a no-op (no shipment/order writes)', async () => {
    const prisma = makePrisma();
    const result = await processMegaWebhook(
      { waybill: 'WY1', status_id: '99999', status_ar: 'تسليم ناجح', status_en: 'Delivered' },
      { prisma, companyId: 'comp-1' },
    );
    expect(result).toMatchObject({ success: false, skipped: 'UNKNOWN_PROVIDER_STATUS' });
    expect(prisma.shipment.update).not.toHaveBeenCalled();
    expect(prisma.shipment.create).not.toHaveBeenCalled();
    expect(prisma.order.update).not.toHaveBeenCalled();
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
  });

  test('delivered status writes proof columns, shipment mirror and MEGA history', async () => {
    const prisma = makePrisma({
      order: makeOrder({
        trackingNumber: 'WY154830',
        shipments: [{ id: 'shipment-1', carrierType: 'MEGA', metadata: '{}', trackingNumber: 'WY154830', courierId: null }],
      }),
    });
    const result = await processMegaWebhook(
      {
        waybill: 'WY154830',
        order_id: 'ORD-1',
        status_id: '5',
        status_ar: 'تسليم ناجح',
        status_en: 'Delivered',
        actual_cod: '250.00',
        updated_cod: '250.00',
        reason_id: '0',
        reason: '',
        images: ['img1'],
      },
      { prisma, companyId: 'comp-1' },
    );

    expect(result).toMatchObject({
      success: true,
      orderNumber: 'ORD-1',
      mapsToSystem: 'DELIVERED',
      trackingNumber: 'WY154830',
    });
    expect(result.deliveredAt).toBeTruthy();

    expect(prisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'shipment-1' },
        data: expect.objectContaining({
          shippingCompanyId: 'carrier-mega',
          carrierType: 'MEGA',
          status: 'DELIVERED',
          trackingNumber: 'WY154830',
          collectedAt: expect.any(Date),
          collectedAmount: 250,
        }),
      }),
    );

    expect(orderService.updateOrderStatus).toHaveBeenCalledWith(
      'ORD-1',
      'comp-1',
      'DELIVERED',
      expect.stringContaining('ميجا'),
      'SYSTEM',
      'Mega',
      null,
      true,
      expect.objectContaining({
        providerKey: 'MEGA',
        deliveryProof: expect.objectContaining({
          shippingCompanyId: 'carrier-mega',
          trackingNumber: 'WY154830',
          deliveredAt: expect.any(Date),
        }),
      }),
    );

    const orderUpdateCall = prisma.order.update.mock.calls[prisma.order.update.mock.calls.length - 1][0];
    expect(orderUpdateCall.data).toMatchObject({
      shippingCompanyId: 'carrier-mega',
      providerKey: 'MEGA',
      trackingNumber: 'WY154830',
      deliveredAt: expect.any(Date),
      paymentStatus: 'COMPLETED',
    });
    const metadata = JSON.parse(orderUpdateCall.data.metadata);
    expect(metadata).toMatchObject({
      shippingCarrier: 'MEGA',
      providerKey: 'MEGA',
      megaStatusId: '5',
      megaMapsToSystem: 'DELIVERED',
      megaActualCod: '250.00',
      megaUpdatedCod: '250.00',
      megaImagesCount: 1,
    });
  });

  test('applies merchant order/payment mapping while keeping the carrier shipment stage', async () => {
    const prisma = makePrisma({
      companySettings: {
        carrierStatusMappings: {
          MEGA: {
            mapping: {
              OUT_FOR_DELIVERY: { orderStatus: 'DELIVERED', paymentStatus: 'REFUNDED' },
            },
          },
        },
      },
    });

    const result = await processMegaWebhook(
      { waybill: 'WY1', status_id: '4' },
      { prisma, companyId: 'comp-1' },
    );

    expect(result.mapsToSystem).toBe('DELIVERED');
    expect(prisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'OUT_FOR_DELIVERY' }),
      }),
    );
    expect(orderService.updateOrderStatus).toHaveBeenCalled();
    expect(orderService.updateOrderStatus.mock.calls.at(-1)[2]).toBe('DELIVERED');
    expect(prisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentStatus: 'REFUNDED' }),
      }),
    );
    const mappedShipmentData = prisma.shipment.update.mock.calls.at(-1)[0].data;
    expect(mappedShipmentData.collectedAt).toBeUndefined();
    expect(prisma.order.update.mock.calls.at(-1)[0].data.deliveredAt).toBeUndefined();
  });

  test('uses the shipment account override and keeps that account on shipment and order writes', async () => {
    const prisma = makePrisma({
      carrier: {
        id: 'carrier-mega-1',
        name: 'Mega (ميجا)',
        settings: '{}',
        isActive: false,
      },
      companySettings: {
        carrierStatusAccountMappings: {
          'carrier-mega-2': {
            providerKey: 'MEGA',
            mapping: {
              DELIVERED: { orderStatus: 'PROCESSING', paymentStatus: 'REFUNDED' },
            },
          },
        },
      },
      order: makeOrder({
        status: 'CONFIRMED',
        shipments: [
          {
            id: 'shipment-2',
            carrierType: 'MEGA',
            shippingCompanyId: 'carrier-mega-2',
            metadata: '{}',
            trackingNumber: 'WY1',
            courierId: null,
          },
        ],
      }),
    });

    const result = await processMegaWebhook(
      { waybill: 'WY1', status_id: '5' },
      { prisma, companyId: 'comp-1' },
    );

    expect(result.mapsToSystem).toBe('PROCESSING');
    expect(prisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ shippingCompanyId: 'carrier-mega-2' }),
      }),
    );
    expect(orderService.updateOrderStatus).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      'PROCESSING',
      expect.any(String),
      'SYSTEM',
      'Mega',
      null,
      true,
      expect.objectContaining({
        deliveryProof: expect.objectContaining({ shippingCompanyId: 'carrier-mega-2' }),
      }),
    );
    expect(prisma.order.update.mock.calls.at(-1)[0].data).toMatchObject({
      shippingCompanyId: 'carrier-mega-2',
      paymentStatus: 'REFUNDED',
    });
  });

  test('payment-only mapping keeps carrier delivery/COD facts from the carrier event', async () => {
    const prisma = makePrisma({
      companySettings: {
        carrierStatusMappings: {
          MEGA: {
            mapping: {
              DELIVERED: { orderStatus: null, paymentStatus: 'COMPLETED' },
            },
          },
        },
      },
    });

    const result = await processMegaWebhook(
      { waybill: 'WY1', status_id: '5' },
      { prisma, companyId: 'comp-1' },
    );

    expect(result.success).toBe(true);
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    const shipmentData = prisma.shipment.update.mock.calls.at(-1)[0].data;
    expect(shipmentData.status).toBe('DELIVERED');
    expect(shipmentData.collectedAt).toBeInstanceOf(Date);
    const orderData = prisma.order.update.mock.calls.at(-1)[0].data;
    expect(orderData.paymentStatus).toBe('COMPLETED');
    expect(orderData.deliveredAt).toBeInstanceOf(Date);
  });

  test('a raw Mega status override wins over its coarse bucket mapping', async () => {
    const prisma = makePrisma({
      companySettings: {
        carrierStatusMappings: {
          MEGA: {
            mapping: {
              OUT_FOR_DELIVERY: { orderStatus: 'PROCESSING', paymentStatus: null },
            },
            rawMapping: {
              150: { orderStatus: 'DELIVERED', paymentStatus: null },
            },
          },
        },
      },
    });

    const result = await processMegaWebhook(
      { waybill: 'WY1', status_id: '150' },
      { prisma, companyId: 'comp-1' },
    );

    expect(result.success).toBe(true);
    expect(orderService.updateOrderStatus).toHaveBeenCalled();
    expect(orderService.updateOrderStatus.mock.calls.at(-1)[2]).toBe('DELIVERED');
    expect(prisma.order.update.mock.calls.at(-1)[0].data.deliveredAt).toBeUndefined();
  });

  test('does not regress a completed payment when a late partial-delivery event arrives', async () => {
    const prisma = makePrisma({
      companySettings: {
        carrierStatusMappings: {
          MEGA: {
            mapping: {
              PARTIALLY_DELIVERED: {
                orderStatus: 'PARTIALLY_DELIVERED',
                paymentStatus: 'PARTIALLY_PAID',
              },
            },
          },
        },
      },
      order: makeOrder({
        status: 'DELIVERED',
        paymentStatus: 'COMPLETED',
        deliveredAt: new Date('2026-12-24T08:00:00.000Z'),
      }),
    });

    await processMegaWebhook(
      { waybill: 'WY1', status_id: '18' },
      { prisma, companyId: 'comp-1' },
    );

    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    const orderData = prisma.order.update.mock.calls.at(-1)[0].data;
    expect(orderData.paymentStatus).toBeUndefined();
  });

  test('falls back to direct order update when orderService fails', async () => {
    orderService.updateOrderStatus.mockRejectedValue(new Error('workflow blocked'));
    const prisma = makePrisma();
    const result = await processMegaWebhook(
      { waybill: 'WY1', status_id: '13', status_ar: 'فشل التسليم', status_en: 'Delivery Failed' },
      { prisma, companyId: 'comp-1' },
    );

    expect(result).toMatchObject({ success: true, mapsToSystem: 'OUT_FOR_DELIVERY' });
    const directCall = prisma.order.update.mock.calls.find(
      (call) => call[0]?.data?.statusHistory?.create,
    );
    expect(directCall).toBeTruthy();
    expect(directCall[0].data.statusHistory.create.providerKey).toBe('MEGA');
    expect(directCall[0].data.providerKey).toBe('MEGA');
  });

  test('code 7 resolves from label: return vs exchange/fetch', async () => {
    const prismaReturn = makePrisma();
    const returned = await processMegaWebhook(
      { waybill: 'WY1', status_id: '7', status_ar: 'تم الارتجاع' },
      { prisma: prismaReturn, companyId: 'comp-1' },
    );
    expect(returned.mapsToSystem).toBe('RETURNED');

    const prismaExchange = makePrisma({ order: makeOrder({ status: 'PROCESSING' }) });
    const processing = await processMegaWebhook(
      { waybill: 'WY1', status_id: '7', status_ar: 'استبدال او جلب طرد' },
      { prisma: prismaExchange, companyId: 'comp-1' },
    );
    expect(processing.mapsToSystem).toBe('PROCESSING');
  });

  test('updates the shipment matching the waybill, not the latest shipment of another carrier', async () => {
    const prisma = makePrisma({
      order: makeOrder({
        shipments: [
          { id: 'turbo-latest', carrierType: 'TURBO', trackingNumber: 'TB-9', metadata: '{}' },
          { id: 'mega-old', carrierType: 'MEGA', trackingNumber: 'WY1', metadata: '{}' },
        ],
      }),
    });
    await processMegaWebhook({ waybill: 'WY1', status_id: '4' }, { prisma, companyId: 'comp-1' });
    expect(prisma.shipment.update).toHaveBeenCalledTimes(1);
    expect(prisma.shipment.update.mock.calls[0][0].where.id).toBe('mega-old');
  });

  test('ignores a stale waybill after the order was re-shipped elsewhere', async () => {
    const prisma = makePrisma({
      order: makeOrder({
        providerKey: 'TURBO',
        trackingNumber: 'TB-9',
        shipments: [{ id: 'turbo-1', carrierType: 'TURBO', trackingNumber: 'TB-9', metadata: '{}' }],
      }),
    });
    const result = await processMegaWebhook({ waybill: 'WY-OLD', order_id: 'ORD-1', status_id: '5' }, { prisma, companyId: 'comp-1' });
    expect(result).toMatchObject({ success: false, skipped: 'STALE_WAYBILL' });
    expect(prisma.shipment.update).not.toHaveBeenCalled();
    expect(prisma.shipment.create).not.toHaveBeenCalled();
    expect(prisma.order.update).not.toHaveBeenCalled();
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
  });

  test('an old Mega booking updates its own shipment but not an order re-shipped elsewhere', async () => {
    const prisma = makePrisma({
      order: makeOrder({
        providerKey: 'TURBO',
        trackingNumber: 'TB-9',
        shipments: [
          { id: 'turbo-1', carrierType: 'TURBO', trackingNumber: 'TB-9', metadata: '{}' },
          { id: 'mega-old', carrierType: 'MEGA', trackingNumber: 'WY1', metadata: '{}' },
        ],
      }),
    });
    const result = await processMegaWebhook({ waybill: 'WY1', status_id: '24' }, { prisma, companyId: 'comp-1' });
    expect(result.skipped).toBe('ORDER_ON_NEWER_WAYBILL');
    expect(prisma.shipment.update.mock.calls[0][0].where.id).toBe('mega-old');
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    expect(prisma.order.update).not.toHaveBeenCalled();
  });

  test('a late in-transit event never moves a delivered/cancelled order backwards', async () => {
    for (const status of ['DELIVERED', 'CANCELLED']) {
      jest.clearAllMocks();
      const prisma = makePrisma({ order: makeOrder({ status }) });
      await processMegaWebhook({ waybill: 'WY1', status_id: '16' }, { prisma, companyId: 'comp-1' });
      expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    }
  });

  test('"waiting for the call" never puts a booked order back to PENDING and does not downgrade SHIPPED', async () => {
    const prisma = makePrisma({
      order: makeOrder({
        status: 'SHIPPED',
        shipments: [{ id: 'shipment-1', carrierType: 'MEGA', status: 'SHIPPED', metadata: '{}', trackingNumber: 'WY1', courierId: null }],
      }),
    });
    const result = await processMegaWebhook({ waybill: 'WY1', status_id: '100' }, { prisma, companyId: 'comp-1' });
    expect(result.mapsToSystem).toBe('PROCESSING');
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    expect(prisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'SHIPPED' }),
      }),
    );
  });

  test('PARTIALLY_DELIVERED without actual_cod does not record full order.total as collectedAmount', async () => {
    const prisma = makePrisma({
      order: makeOrder({
        total: 720,
        status: 'OUT_FOR_DELIVERY',
        shipments: [{ id: 'shipment-1', carrierType: 'MEGA', status: 'OUT_FOR_DELIVERY', metadata: '{}', trackingNumber: 'WY1', courierId: null }],
      }),
    });
    const result = await processMegaWebhook(
      { waybill: 'WY1', status_id: '18', status_ar: 'تسليم جزئي' },
      { prisma, companyId: 'comp-1' },
    );
    expect(result.mapsToSystem).toBe('PARTIALLY_DELIVERED');
    const shipmentUpdate = prisma.shipment.update.mock.calls[0][0].data;
    expect(shipmentUpdate.collectedAmount).toBeUndefined();
  });

  const carrierWith = (settings) => ({
    id: 'carrier-mega',
    name: 'Mega (ميجا)',
    settings: JSON.stringify(settings),
    isActive: true,
  });

  test('a valid token URL authenticates and locks the tenant to authenticated-only', async () => {
    const prisma = makePrisma({ carrier: carrierWith({ webhookToken: 'tok-123' }) });
    prisma.shippingCompany.update = jest.fn(async () => ({}));

    const result = await processMegaWebhook(
      { waybill: 'WY1', status_id: '4' },
      { prisma, companyId: 'comp-1', webhookToken: 'tok-123' },
    );

    expect(result.success).toBe(true);
    expect(prisma.shippingCompany.update).toHaveBeenCalledTimes(1);
    expect(JSON.parse(prisma.shippingCompany.update.mock.calls[0][0].data.settings)).toMatchObject({
      webhookToken: 'tok-123',
      webhookAuthLocked: true,
    });
  });

  test('once locked, calls without the token are rejected; before the lock the old URL keeps working', async () => {
    const locked = makePrisma({ carrier: carrierWith({ webhookToken: 'tok-123', webhookAuthLocked: true }) });
    const rejected = await processMegaWebhook({ waybill: 'WY1', status_id: '5' }, { prisma: locked, companyId: 'comp-1' });
    expect(rejected).toMatchObject({ success: false, skipped: 'INVALID_WEBHOOK_KEY' });
    const wrong = await processMegaWebhook(
      { waybill: 'WY1', status_id: '5' },
      { prisma: locked, companyId: 'comp-1', webhookToken: 'guess' },
    );
    expect(wrong.skipped).toBe('INVALID_WEBHOOK_KEY');
    expect(locked.order.update).not.toHaveBeenCalled();

    const open = makePrisma({ carrier: carrierWith({ webhookToken: 'tok-123' }) });
    const accepted = await processMegaWebhook({ waybill: 'WY1', status_id: '4' }, { prisma: open, companyId: 'comp-1' });
    expect(accepted.success).toBe(true);
  });

  test('stores status images on the shipment and the order metadata', async () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const proofDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mega-wh-'));
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    try {
      const prisma = makePrisma();
      await processMegaWebhook(
        { waybill: 'WY1', status_id: '25', images: [png, 'garbage'] },
        { prisma, companyId: 'comp-1', proofDir },
      );
      const shipmentMeta = JSON.parse(prisma.shipment.update.mock.calls[0][0].data.metadata);
      expect(shipmentMeta.megaImages).toHaveLength(1);
      expect(shipmentMeta.megaImages[0]).toMatchObject({ statusId: '25' });
      const orderMeta = JSON.parse(prisma.order.update.mock.calls.at(-1)[0].data.metadata);
      expect(orderMeta.megaImages[0].url).toBe(shipmentMeta.megaImages[0].url);
    } finally {
      fs.rmSync(proofDir, { recursive: true, force: true });
    }
  });

  test('returns ORDER_NOT_FOUND when order is outside tenant', async () => {
    const prisma = makePrisma({ order: null });
    const result = await processMegaWebhook(
      { waybill: 'OTHER', status_id: '5' },
      { prisma, companyId: 'comp-2' },
    );
    expect(result).toMatchObject({ success: false, skipped: 'ORDER_NOT_FOUND' });
    expect(prisma.order.update).not.toHaveBeenCalled();
  });

  test('route responds 400 without companyId and 401 on invalid key', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/mega-webhook', megaWebhookModule);

    mockSharedPrisma = makePrisma();
    const missing = await request(app)
      .post('/api/v1/mega-webhook/webhook')
      .send({ waybill: 'WY1', status_id: '5' });
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe('MISSING_COMPANY_ID');

    mockSharedPrisma = makePrisma({
      carrier: {
        id: 'carrier-mega',
        name: 'Mega (ميجا)',
        settings: JSON.stringify({ webhookApiKeyName: 'X-Mega-Key', webhookApiKeyValue: 'secret-123' }),
        isActive: true,
      },
    });
    const invalid = await request(app)
      .post('/api/v1/mega-webhook/webhook?companyId=comp-1')
      .set('X-Mega-Key', 'wrong')
      .send({ waybill: 'WY1', status_id: '5' });
    expect(invalid.status).toBe(401);
    expect(invalid.body.code).toBe('INVALID_WEBHOOK_KEY');

    const valid = await request(app)
      .post('/api/v1/mega-webhook/webhook?companyId=comp-1')
      .set('X-Mega-Key', 'secret-123')
      .send({ waybill: 'WY1', status_id: '5' });
    expect(valid.status).toBe(200);
    expect(valid.body.success).toBe(true);
    expect(valid.body.result.mapsToSystem).toBe('DELIVERED');
  });

  describe('exchange orders (old piece return)', () => {
    const exchangeOrder = (overrides = {}) =>
      makeOrder({
        requestType: 'exchange',
        metadata: JSON.stringify({ originalOrderId: 'orig-1', originalOrderNumber: 'ORD-ORIG' }),
        ...overrides,
      });

    test('status 22 on an exchange order keeps order/payment statuses and the shipment status', async () => {
      const fs = require('fs');
      const os = require('os');
      const path = require('path');
      const proofDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mega-wh-ex-'));
      const png =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
      try {
        const prisma = makePrisma({
          order: exchangeOrder({
            status: 'SHIPPED',
            paymentStatus: 'PENDING',
            shipments: [
              {
                id: 'shipment-ex',
                carrierType: 'MEGA',
                status: 'OUT_FOR_DELIVERY',
                metadata: '{}',
                trackingNumber: 'WY1',
                courierId: null,
              },
            ],
          }),
        });

        const result = await processMegaWebhook(
          { waybill: 'WY1', status_id: '22', status_ar: 'مرتجع استبدال', images: [png] },
          { prisma, companyId: 'comp-1', proofDir },
        );

        expect(result.success).toBe(true);
        expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
        expect(prisma.orderStatusHistory.create).not.toHaveBeenCalled();

        const shipmentUpdate = prisma.shipment.update.mock.calls[0][0].data;
        expect(shipmentUpdate.status).toBe('OUT_FOR_DELIVERY');
        expect(shipmentUpdate.collectedAt).toBeUndefined();
        const shipmentMeta = JSON.parse(shipmentUpdate.metadata);
        expect(shipmentMeta).toMatchObject({ megaStatusId: '22', megaMapsToSystem: null, megaImagesCount: 1 });
        expect(shipmentMeta.megaImages).toHaveLength(1);

        const eventData = prisma.shipmentEvent.create.mock.calls[0][0].data;
        expect(eventData).toMatchObject({
          shipmentId: 'shipment-ex',
          toStatus: 'OUT_FOR_DELIVERY',
          notes: 'استلام القطعة القديمة (استبدال)',
        });

        const orderUpdate = prisma.order.update.mock.calls.at(-1)[0].data;
        expect(orderUpdate.status).toBeUndefined();
        expect(orderUpdate.paymentStatus).toBeUndefined();
        expect(orderUpdate.deliveredAt).toBeUndefined();
        const orderMeta = JSON.parse(orderUpdate.metadata);
        expect(orderMeta).toMatchObject({ megaStatusId: '22', megaImagesCount: 1 });
        expect(orderMeta.megaImages).toHaveLength(1);
      } finally {
        fs.rmSync(proofDir, { recursive: true, force: true });
      }
    });

    test('status 22 is also recognized by its Arabic/English text when no status id is sent', async () => {
      const prisma = makePrisma({
        order: exchangeOrder({
          status: 'SHIPPED',
          shipments: [
            { id: 'shipment-ex', carrierType: 'MEGA', status: 'SHIPPED', metadata: '{}', trackingNumber: 'WY1', courierId: null },
          ],
        }),
      });

      const result = await processMegaWebhook(
        { waybill: 'WY1', status_ar: 'مرتجع استبدال' },
        { prisma, companyId: 'comp-1' },
      );

      expect(result.success).toBe(true);
      expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
      expect(prisma.shipment.update.mock.calls[0][0].data.status).toBe('SHIPPED');
      expect(prisma.shipmentEvent.create.mock.calls[0][0].data).toMatchObject({
        toStatus: 'SHIPPED',
        notes: 'استلام القطعة القديمة (استبدال)',
      });
    });

    test.each(['24', '14', '8', '25'])('return/refusal status %s before delivery still becomes RETURNED on an exchange', async (statusId) => {
      const prisma = makePrisma({
        order: exchangeOrder({
          status: 'OUT_FOR_DELIVERY',
          paymentStatus: 'PENDING',
          shipments: [
            { id: 'shipment-ex', carrierType: 'MEGA', status: 'OUT_FOR_DELIVERY', metadata: '{}', trackingNumber: 'WY1', courierId: null },
          ],
        }),
      });

      await processMegaWebhook(
        { waybill: 'WY1', status_id: statusId },
        { prisma, companyId: 'comp-1' },
      );

      expect(orderService.updateOrderStatus).toHaveBeenCalledWith(
        'ORD-1',
        'comp-1',
        'RETURNED',
        expect.any(String),
        'SYSTEM',
        'Mega',
        null,
        true,
        expect.any(Object),
      );
      expect(prisma.shipment.update.mock.calls[0][0].data.status).toBe('RETURNED');
      const eventData = prisma.shipmentEvent.create.mock.calls[0][0].data;
      expect(eventData.toStatus).toBe('RETURNED');
      expect(eventData.notes).not.toBe('استلام القطعة القديمة (استبدال)');
    });

    test('RETURNED after the order was DELIVERED keeps the delivered status and ignores payment changes', async () => {
      const prisma = makePrisma({
        companySettings: {
          carrierStatusMappings: {
            MEGA: {
              mapping: { RETURNED: { orderStatus: 'RETURNED', paymentStatus: 'REFUNDED' } },
            },
          },
        },
        order: exchangeOrder({
          status: 'DELIVERED',
          paymentStatus: 'COMPLETED',
          deliveredAt: new Date('2026-12-24T08:00:00.000Z'),
          shipments: [
            { id: 'shipment-ex', carrierType: 'MEGA', status: 'DELIVERED', metadata: '{}', trackingNumber: 'WY1', courierId: null },
          ],
        }),
      });

      await processMegaWebhook({ waybill: 'WY1', status_id: '24' }, { prisma, companyId: 'comp-1' });

      expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
      const shipmentUpdate = prisma.shipment.update.mock.calls[0][0].data;
      expect(shipmentUpdate.status).toBe('DELIVERED');
      expect(prisma.shipmentEvent.create.mock.calls[0][0].data).toMatchObject({
        toStatus: 'DELIVERED',
        notes: 'استلام القطعة القديمة (استبدال)',
      });
      const orderUpdate = prisma.order.update.mock.calls.at(-1)[0].data;
      expect(orderUpdate.paymentStatus).toBeUndefined();
      expect(orderUpdate.status).toBeUndefined();
    });

    test('PARTIALLY_RETURNED when the shipment is already DELIVERED is treated as old piece pickup', async () => {
      const prisma = makePrisma({
        order: exchangeOrder({
          status: 'SHIPPED',
          paymentStatus: 'PENDING',
          shipments: [
            { id: 'shipment-ex', carrierType: 'MEGA', status: 'DELIVERED', metadata: '{}', trackingNumber: 'WY1', courierId: null },
          ],
        }),
      });

      await processMegaWebhook(
        { waybill: 'WY1', status_id: '21', status_ar: 'مرتجع جزئي' },
        { prisma, companyId: 'comp-1' },
      );

      expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
      expect(prisma.shipment.update.mock.calls[0][0].data.status).toBe('DELIVERED');
      expect(prisma.shipmentEvent.create.mock.calls[0][0].data).toMatchObject({
        toStatus: 'DELIVERED',
        notes: 'استلام القطعة القديمة (استبدال)',
      });
      expect(prisma.order.update.mock.calls.at(-1)[0].data.paymentStatus).toBeUndefined();
    });

    test('creates a new shipment row with CREATED and still records the old-piece event', async () => {
      const prisma = makePrisma({
        order: exchangeOrder({
          status: 'SHIPPED',
          trackingNumber: 'WY-NEW',
          shipments: [],
        }),
      });

      await processMegaWebhook(
        { waybill: 'WY-NEW', status_id: '22' },
        { prisma, companyId: 'comp-1' },
      );

      expect(prisma.shipment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'CREATED', trackingNumber: 'WY-NEW' }),
        }),
      );
      const eventData = prisma.shipmentEvent.create.mock.calls[0][0].data;
      expect(eventData).toMatchObject({
        shipmentId: 'shipment-new',
        toStatus: 'CREATED',
        notes: 'استلام القطعة القديمة (استبدال)',
      });
      expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
    });

    test('an explicit raw override for that status key still applies through the existing path', async () => {
      const prisma = makePrisma({
        companySettings: {
          carrierStatusMappings: {
            MEGA: {
              mapping: { RETURNED: { orderStatus: null, paymentStatus: null } },
              rawMapping: {
                22: { orderStatus: 'CANCELLED', paymentStatus: 'REFUNDED' },
              },
            },
          },
        },
        order: exchangeOrder({
          status: 'SHIPPED',
          paymentStatus: 'PENDING',
          shipments: [
            { id: 'shipment-ex', carrierType: 'MEGA', status: 'OUT_FOR_DELIVERY', metadata: '{}', trackingNumber: 'WY1', courierId: null },
          ],
        }),
      });

      await processMegaWebhook(
        { waybill: 'WY1', status_id: '22', status_ar: 'مرتجع استبدال' },
        { prisma, companyId: 'comp-1' },
      );

      expect(orderService.updateOrderStatus).toHaveBeenCalledWith(
        'ORD-1',
        'comp-1',
        'CANCELLED',
        expect.any(String),
        'SYSTEM',
        'Mega',
        null,
        true,
        expect.any(Object),
      );
      expect(prisma.order.update.mock.calls.at(-1)[0].data.paymentStatus).toBe('REFUNDED');
      expect(prisma.shipment.update.mock.calls[0][0].data.status).toBe('OUT_FOR_DELIVERY');
      expect(prisma.shipmentEvent.create.mock.calls[0][0].data).toMatchObject({
        toStatus: 'OUT_FOR_DELIVERY',
        notes: 'استلام القطعة القديمة (استبدال)',
      });
    });

    test('non-exchange orders keep their existing behavior for status 22 and delivered returns', async () => {
      const plain22 = makePrisma({
        order: makeOrder({
          status: 'SHIPPED',
          shipments: [
            { id: 'shipment-1', carrierType: 'MEGA', status: 'SHIPPED', metadata: '{}', trackingNumber: 'WY1', courierId: null },
          ],
        }),
      });

      await processMegaWebhook(
        { waybill: 'WY1', status_id: '22', status_ar: 'مرتجع استبدال' },
        { prisma: plain22, companyId: 'comp-1' },
      );

      expect(orderService.updateOrderStatus).toHaveBeenCalledWith(
        'ORD-1', 'comp-1', 'RETURNED', expect.any(String), 'SYSTEM', 'Mega', null, true, expect.any(Object),
      );
      expect(plain22.shipment.update.mock.calls[0][0].data.status).toBe('RETURNED');
      expect(plain22.shipmentEvent.create.mock.calls[0][0].data.toStatus).toBe('RETURNED');
      expect(plain22.shipmentEvent.create.mock.calls[0][0].data.notes).not.toBe('استلام القطعة القديمة (استبدال)');

      jest.clearAllMocks();
      orderService.updateOrderStatus.mockResolvedValue({});
      const deliveredReturn = makePrisma({
        order: makeOrder({
          status: 'DELIVERED',
          shipments: [
            { id: 'shipment-1', carrierType: 'MEGA', status: 'DELIVERED', metadata: '{}', trackingNumber: 'WY1', courierId: null },
          ],
        }),
      });

      await processMegaWebhook({ waybill: 'WY1', status_id: '24' }, { prisma: deliveredReturn, companyId: 'comp-1' });

      expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
      expect(deliveredReturn.shipment.update.mock.calls[0][0].data.status).toBe('RETURNED');
      expect(deliveredReturn.shipmentEvent.create.mock.calls[0][0].data.toStatus).toBe('RETURNED');
      expect(deliveredReturn.shipmentEvent.create.mock.calls[0][0].data.notes).not.toBe('استلام القطعة القديمة (استبدال)');
    });
  });
});
