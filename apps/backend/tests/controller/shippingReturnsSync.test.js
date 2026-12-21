const mockPrisma = {
  company: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
  },
  order: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
  },
  guestOrder: {
    findFirst: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  },
  shipment: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  shippingCompany: {
    findFirst: jest.fn(),
  },
  merchant: {
    findUnique: jest.fn(),
  },
  orderStatusHistory: {
    create: jest.fn(),
    findFirst: jest.fn().mockResolvedValue(null),
  },
  customer: {
    findFirst: jest.fn(),
  },
  returnSettings: {
    findUnique: jest.fn(),
  },
  returnRequest: {
    findMany: jest.fn(),
    count: jest.fn(),
    createMany: jest.fn(),
    findFirst: jest.fn(),
  },
  $transaction: jest.fn(async (cb) => cb(mockPrisma)),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  safeQuery: async (fn) => fn(),
}));

const mockAddTurboWebhook = jest.fn();
jest.mock('../../services/turboWebhookQueue', () => ({
  addTurboWebhook: (...args) => mockAddTurboWebhook(...args),
}));

const mockAutoCreateReturnRequest = jest.fn().mockResolvedValue(undefined);
jest.mock('../../services/orderService', () => ({
  autoCreateReturnRequest: (...args) => mockAutoCreateReturnRequest(...args),
  updateOrderStatus: jest.fn(),
  updateGuestOrderStatus: jest.fn(),
}));

jest.mock('../../services/customerRatingService', () => ({
  calculateCustomerScore: jest.fn(),
}));
jest.mock('../../services/cashbackService', () => ({
  reverseCashbackForReturn: jest.fn(),
}));
jest.mock('../../services/hr/customerLoyaltyService', () => ({
  reverseLoyaltyPointsForReturn: jest.fn(),
}));
jest.mock('../../services/shipping/shipmentEventService', () => ({
  recordShipmentEvent: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../services/socketService', () => ({
  getIO: () => null,
}));
jest.mock('../../services/partialReturnService', () => ({
  ensureReturnOrder: jest.fn(),
}));

const express = require('express');
const request = require('supertest');
const turboWebhookRouter = require('../../routes/turboWebhook');
const returnController = require('../../controller/returnController');
const { SHIPMENT_TO_ORDER_STATUS, TERMINAL_STATUSES } = require('../../services/shipping/carrierStatusSync');
const { mapCarrierStatusToStoreStatus, syncNetworkShipmentToStore } = require('../../services/shipping/networkShipmentSyncService');
const { syncTurboStatusToOrder } = require('../../services/turboStatusSyncService');
const { ensureReturnOrder } = require('../../services/partialReturnService');

describe('turboWebhook shared-token multi-tenant routing', () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/turbo-webhook', turboWebhookRouter);

  beforeEach(() => {
    jest.clearAllMocks();
    mockAddTurboWebhook.mockResolvedValue({ id: 'job-1' });
  });

  test('routes webhook to Swan when Flora and Swan share the same token', async () => {
    mockPrisma.company.findMany.mockResolvedValue([
      { id: 'flora-id', name: 'Flora' },
      { id: 'swan-id', name: 'Swan' },
    ]);
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'ord-swan-1',
      orderNumber: 'ORD-866880-888',
      companyId: 'swan-id',
    });

    await request(app)
      .post('/api/v1/turbo-webhook/webhook?token=shared-token')
      .send({ order_number: '39429443', status: '5' })
      .expect(200);

    // Wait for async post-response handler
    await new Promise((r) => setTimeout(r, 20));

    expect(mockPrisma.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: { in: ['flora-id', 'swan-id'] },
        }),
      })
    );
    expect(mockAddTurboWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'swan-id',
        turboShipmentId: '39429443',
        rawStatus: '5',
      })
    );
  });

  test('drops webhook when token does not match any company', async () => {
    mockPrisma.company.findMany.mockResolvedValue([]);

    await request(app)
      .post('/api/v1/turbo-webhook/webhook?token=bad-token')
      .send({ order_number: '39429443', status: '5' })
      .expect(200);

    await new Promise((r) => setTimeout(r, 20));

    expect(mockPrisma.order.findFirst).not.toHaveBeenCalled();
    expect(mockAddTurboWebhook).not.toHaveBeenCalled();
  });

  test('drops webhook when order does not belong to any company authorized by the token', async () => {
    mockPrisma.company.findMany.mockResolvedValue([{ id: 'flora-id', name: 'Flora' }]);
    mockPrisma.order.findFirst.mockResolvedValue(null);
    mockPrisma.guestOrder.findFirst.mockResolvedValue(null);

    await request(app)
      .post('/api/v1/turbo-webhook/webhook?token=flora-only-token')
      .send({ order_number: '99999999', status: '5' })
      .expect(200);

    await new Promise((r) => setTimeout(r, 20));

    expect(mockAddTurboWebhook).not.toHaveBeenCalled();
  });
});

describe('returnController.getReturnRequests shipping auto-sync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.returnSettings.findUnique.mockResolvedValue({
      reviewDisplayConfig: { ordersStartDate: '2026-10-01' },
    });
    mockPrisma.returnRequest.count.mockResolvedValue(0);
    mockPrisma.returnRequest.createMany.mockResolvedValue({ count: 2 });
  });

  test('syncs R- partial return without original RR, skips R- with original RR, and captures non-Turbo shipment returns', async () => {
    mockPrisma.order.findMany.mockResolvedValue([
      {
        id: 'r-ord-1',
        orderNumber: 'R-ORD-100',
        customerId: 'cust-1',
        createdAt: new Date(),
        turboTrackingNumber: '39302808R',
        turboShipmentStatus: 'returned_to_company',
      },
      {
        id: 'r-ord-2',
        orderNumber: 'R-ORD-200',
        customerId: 'cust-2',
        createdAt: new Date(),
        turboTrackingNumber: '39302809R',
        turboShipmentStatus: 'returned_to_company',
      },
      {
        id: 'bosta-ord-1',
        orderNumber: 'ORD-300',
        customerId: 'cust-3',
        createdAt: new Date('2026-09-01'),
        turboTrackingNumber: null,
        turboShipmentStatus: null,
      },
    ]);

    // 1st returnRequest.findMany: check original orders for R- prefixes
    // 2nd returnRequest.findMany: check existing returnRequests for eligible orders
    // 3rd returnRequest.findMany: main paginated list query
    mockPrisma.returnRequest.findMany
      .mockResolvedValueOnce([{ order: { orderNumber: 'ORD-200' } }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    mockPrisma.shipment.findMany.mockResolvedValue([
      {
        orderId: 'bosta-ord-1',
        shippingCompanyId: 'bosta-carrier-id',
        trackingNumber: 'BOSTA-777',
        status: 'RETURNED_RECEIVED',
      },
    ]);
    mockPrisma.shippingCompany.findFirst.mockResolvedValue({ id: 'turbo-carrier-id' });

    const req = {
      user: { effectiveCompanyId: 'swan-id', companyId: 'swan-id' },
      query: { page: '1', limit: '20', isReviewed: 'false' },
    };
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };

    await returnController.getReturnRequests(req, res);

    // Ensure query checks status, turboShipmentStatus, shipments.some, and updatedAt
    const whereArg = mockPrisma.order.findMany.mock.calls[0][0].where;
    const statusOr = whereArg.AND[0].OR;
    const dateOr = whereArg.AND[1].OR;
    expect(statusOr).toEqual(
      expect.arrayContaining([
        { status: 'RETURNED' },
        expect.objectContaining({
          turboShipmentStatus: { in: expect.arrayContaining(['returned_received', 'returned_destroyed', 'status_20']) },
        }),
        expect.objectContaining({
          shipments: { some: { status: { in: expect.arrayContaining(['RETURNED_AT_COMPANY', 'RETURNED_RECEIVED']) } } },
        }),
      ])
    );
    expect(dateOr).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ createdAt: expect.any(Object) }),
        expect.objectContaining({ updatedAt: expect.any(Object) }),
      ])
    );

    expect(mockPrisma.returnRequest.createMany).toHaveBeenCalledTimes(1);
    const createdRows = mockPrisma.returnRequest.createMany.mock.calls[0][0].data;
    expect(createdRows).toHaveLength(2);
    expect(createdRows.find((r) => r.orderId === 'r-ord-1')).toEqual(
      expect.objectContaining({
        adminNotes: 'مرتجع جزئي تلقائي من شركة الشحن',
        trackingNumber: '39302808R',
        shippingCompanyId: 'turbo-carrier-id',
        receivedStatus: 'IN_TRANSIT',
      })
    );
    expect(createdRows.find((r) => r.orderId === 'bosta-ord-1')).toEqual(
      expect.objectContaining({
        trackingNumber: 'BOSTA-777',
        shippingCompanyId: 'bosta-carrier-id',
        receivedStatus: 'RECEIVED',
      })
    );
    expect(createdRows.find((r) => r.orderId === 'r-ord-2')).toBeUndefined();
    expect(res.json).toHaveBeenCalled();
  });
});

describe('returnController.getReturnRequests shipping auto-sync throttle', () => {
  const makeReq = (companyId) => ({ user: { effectiveCompanyId: companyId, companyId }, query: {} });
  const makeRes = () => ({ json: jest.fn(), status: jest.fn().mockReturnThis() });
  // order.findMany is only called by the auto-sync inside getReturnRequests.
  const syncRuns = () => mockPrisma.order.findMany.mock.calls.length;
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const spies = [];

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.returnSettings.findUnique.mockResolvedValue(null);
    mockPrisma.order.findMany.mockResolvedValue([]);
    mockPrisma.returnRequest.findMany.mockResolvedValue([]);
    mockPrisma.returnRequest.count.mockResolvedValue(0);
  });

  afterEach(() => {
    // Restore only our spies: restoreAllMocks could also wipe the shared mockPrisma defaults.
    spies.splice(0).forEach((spy) => spy.mockRestore());
  });

  test('concurrent list calls for one company share a single in-flight sync', async () => {
    let releaseSync;
    mockPrisma.order.findMany.mockImplementationOnce(
      () => new Promise((resolve) => { releaseSync = () => resolve([]); })
    );

    const resA = makeRes();
    const resB = makeRes();
    const first = returnController.getReturnRequests(makeReq('dedupe-co'), resA);
    const second = returnController.getReturnRequests(makeReq('dedupe-co'), resB);
    await flush();

    expect(syncRuns()).toBe(1);
    // Second caller waits for the shared sync instead of listing early.
    expect(mockPrisma.returnRequest.findMany).not.toHaveBeenCalled();

    releaseSync();
    await Promise.all([first, second]);

    expect(syncRuns()).toBe(1);
    expect(mockPrisma.returnRequest.findMany).toHaveBeenCalledTimes(2);
    expect(resA.json).toHaveBeenCalled();
    expect(resB.json).toHaveBeenCalled();
  });

  test('skips the sync during the 60s cooldown after a success, then runs again', async () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    spies.push(nowSpy);

    await returnController.getReturnRequests(makeReq('cooldown-co'), makeRes());
    expect(syncRuns()).toBe(1);

    nowSpy.mockReturnValue(1_000_000 + 59_000);
    await returnController.getReturnRequests(makeReq('cooldown-co'), makeRes());
    expect(syncRuns()).toBe(1);

    // Cooldown is per company.
    await returnController.getReturnRequests(makeReq('other-co'), makeRes());
    expect(syncRuns()).toBe(2);

    nowSpy.mockReturnValue(1_000_000 + 61_000);
    await returnController.getReturnRequests(makeReq('cooldown-co'), makeRes());
    expect(syncRuns()).toBe(3);
  });

  test('a failed sync sets no cooldown and does not block the list', async () => {
    spies.push(jest.spyOn(console, 'error').mockImplementation(() => {}));
    mockPrisma.order.findMany.mockRejectedValueOnce(new Error('db timeout'));

    const res = makeRes();
    await returnController.getReturnRequests(makeReq('failing-co'), res);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: [], total: 0 }));

    await returnController.getReturnRequests(makeReq('failing-co'), makeRes());
    expect(syncRuns()).toBe(2);
  });
});

describe('multi-carrier return status mappings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('carrierStatusSync maps all extended return statuses to RETURNED and marks them terminal', () => {
    for (const st of ['RETURNED', 'RETURNED_AT_COMPANY', 'RETURNED_RECEIVED', 'RETURNED_DAMAGED', 'RETURNED_LOST', 'RETURNED_TO_COMPANY', 'RETURNED_TO_CUSTOMER']) {
      expect(SHIPMENT_TO_ORDER_STATUS[st]).toBe('RETURNED');
      expect(TERMINAL_STATUSES).toContain(st);
      expect(mapCarrierStatusToStoreStatus(st).orderStatus).toBe('RETURNED');
    }
  });

  test('networkShipmentSyncService calls autoCreateReturnRequest on RETURNED_AT_COMPANY transition', async () => {
    mockPrisma.merchant.findUnique.mockResolvedValue({ linkedCompanyId: 'store-1' });
    mockPrisma.order.findFirst.mockResolvedValue({
      id: 'ord-1',
      orderNumber: 'ORD-500',
      companyId: 'store-1',
      customerId: 'cust-1',
      status: 'SHIPPED',
      paymentStatus: 'PENDING',
    });
    mockPrisma.shipment.findFirst.mockResolvedValue(null);

    await syncNetworkShipmentToStore(
      mockPrisma,
      { id: 'shp-1', companyId: 'carrier-1', orderId: 'ord-1', merchantId: 'm-1', status: 'RETURNED_AT_COMPANY' },
      'RETURNED_AT_COMPANY'
    );

    expect(mockPrisma.order.update).toHaveBeenCalledWith({
      where: { id: 'ord-1' },
      data: { status: 'RETURNED' },
    });
    expect(mockAutoCreateReturnRequest).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ord-1' }),
      'SYSTEM',
      'RETURNED',
      expect.stringContaining('RETURNED_AT_COMPANY')
    );
  });
});

describe('turboStatusSyncService partial return early exit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.findUnique.mockResolvedValue({ settings: '{}' });
  });

  test('does not overwrite original DELIVERED order when syncing an R-suffix partial return', async () => {
    const deliveredOrder = {
      id: 'orig-1',
      orderNumber: 'ORD-918789-265',
      companyId: 'swan-id',
      status: 'DELIVERED',
      paymentStatus: 'COMPLETED',
      turboShipmentStatus: 'delivered',
      turboMetadata: null,
    };
    const returnOrder = {
      id: 'r-1',
      orderNumber: 'R-ORD-918789-265',
      companyId: 'swan-id',
      status: 'RETURNED',
      paymentStatus: 'PENDING',
      turboShipmentStatus: 'returned_destroyed',
      turboMetadata: null,
    };

    mockPrisma.order.findFirst
      .mockResolvedValueOnce(deliveredOrder)
      .mockResolvedValueOnce(returnOrder);
    mockPrisma.order.update.mockResolvedValue(returnOrder);
    ensureReturnOrder.mockResolvedValue(returnOrder);

    const res = await syncTurboStatusToOrder({
      orderId: 'orig-1',
      orderNumber: 'ORD-918789-265',
      companyId: 'swan-id',
      rawStatus: 'returned_destroyed',
      payload: { code: '38533195R', isWebhook: true, source: 'webhook' },
    });

    expect(res.isPartialReturn).toBe(true);
    expect(res.orderStatus).toBe('DELIVERED');
    expect(mockPrisma.order.update).toHaveBeenCalledTimes(1);
    expect(mockPrisma.order.update.mock.calls[0][0].where).toEqual({ id: 'r-1' });
  });
});
