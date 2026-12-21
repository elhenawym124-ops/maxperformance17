const mockPrisma = {
  order: { findMany: jest.fn() },
  returnSettings: { findUnique: jest.fn() },
  returnRequest: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    count: jest.fn(),
  },
  whatsAppNotificationLog: {
    findMany: jest.fn(),
  },
};

jest.mock('../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock('../services/customerRatingService', () => ({
  calculateCustomerScore: jest.fn(),
  validateRatingSettings: jest.fn(),
  batchRecalculateCompanyCustomers: jest.fn(),
  getCustomerRatingHealth: jest.fn(),
}));

jest.mock('../services/cashbackService', () => ({}));
jest.mock('../services/hr/customerLoyaltyService', () => ({}));

const returnController = require('../controller/returnController');

describe('returnController WhatsApp notification logs integration', () => {
  const makeRes = () => {
    const res = {
      statusCode: 200,
      body: null,
      status: jest.fn(function (code) {
        this.statusCode = code;
        return this;
      }),
      json: jest.fn(function (payload) {
        this.body = payload;
        return this;
      }),
    };
    return res;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.order.findMany.mockResolvedValue([]);
    mockPrisma.returnSettings.findUnique.mockResolvedValue(null);
  });

  test('getReturnRequests attaches whatsappLogs and whatsappSummary per return request', async () => {
    mockPrisma.returnRequest.findMany.mockResolvedValue([
      {
        id: 'ret-1',
        orderId: 'ord-1',
        customerId: 'cust-1',
        order: { orderNumber: 'ORD-1', shipping: 50 },
        customer: { firstName: 'أحمد', lastName: 'علي', phone: '01012345678' },
        returnReason: null,
      },
      {
        id: 'ret-2',
        orderId: 'ord-2',
        customerId: 'cust-2',
        order: { orderNumber: 'ORD-2', shipping: 60 },
        customer: { firstName: 'سارة', lastName: 'محمد', phone: '01198765432' },
        returnReason: null,
      },
    ]);
    mockPrisma.returnRequest.count.mockResolvedValue(2);
    mockPrisma.whatsAppNotificationLog.findMany.mockResolvedValue([
      {
        id: 'log-1',
        orderId: 'ord-1',
        eventType: 'ORDER_RETURNED',
        rawEventType: 'RETURNED',
        status: 'DELIVERED',
        recipientPhone: '201012345678',
        content: 'تم إرجاع طلبك',
        sentAt: new Date('2026-12-01T10:00:00Z'),
        deliveredAt: new Date('2026-12-01T10:01:00Z'),
        createdAt: new Date('2026-12-01T10:00:00Z'),
      },
      {
        id: 'log-2',
        orderId: 'ord-1',
        eventType: 'ORDER_CONFIRMED',
        rawEventType: null,
        status: 'READ',
        recipientPhone: '201012345678',
        content: 'تم تأكيد طلبك',
        createdAt: new Date('2026-11-28T09:00:00Z'),
      },
    ]);

    const req = {
      query: {},
      user: { companyId: 'comp-1', effectiveCompanyId: 'comp-1' },
    };
    const res = makeRes();

    await returnController.getReturnRequests(req, res);

    expect(res.statusCode).toBe(200);
    expect(mockPrisma.whatsAppNotificationLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: 'comp-1', orderId: { in: ['ord-1', 'ord-2'] } },
      })
    );

    const [first, second] = res.body.data;
    expect(first.whatsappLogs).toHaveLength(2);
    expect(first.whatsappSummary).toEqual(
      expect.objectContaining({
        status: 'DELIVERED',
        totalCount: 2,
        sentCount: 2,
        failedCount: 0,
        hasReturnNotification: true,
      })
    );
    expect(first.whatsappSummary.latestReturnLog.id).toBe('log-1');

    expect(second.whatsappLogs).toEqual([]);
    expect(second.whatsappSummary).toEqual(
      expect.objectContaining({
        status: 'NOT_SENT',
        totalCount: 0,
        sentCount: 0,
        hasReturnNotification: false,
      })
    );
  });

  test('getReturnRequests applies whatsappStatus=SENT and NOT_SENT filters', async () => {
    mockPrisma.returnRequest.findMany.mockResolvedValue([]);
    mockPrisma.returnRequest.count.mockResolvedValue(0);

    const reqSent = {
      query: { whatsappStatus: 'SENT' },
      user: { companyId: 'comp-1' },
    };
    await returnController.getReturnRequests(reqSent, makeRes());

    expect(mockPrisma.returnRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            {
              order: {
                notificationLogs: {
                  some: {
                    companyId: 'comp-1',
                    status: { in: ['SENT', 'DELIVERED', 'READ'] },
                  },
                },
              },
            },
          ]),
        }),
      })
    );

    const reqNotSent = {
      query: { whatsappStatus: 'NOT_SENT' },
      user: { companyId: 'comp-1' },
    };
    await returnController.getReturnRequests(reqNotSent, makeRes());

    expect(mockPrisma.returnRequest.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            {
              order: {
                notificationLogs: {
                  none: {
                    companyId: 'comp-1',
                  },
                },
              },
            },
          ]),
        }),
      })
    );
  });

  test('getReturnRequest attaches whatsappLogs and whatsappSummary', async () => {
    mockPrisma.returnRequest.findFirst.mockResolvedValue({
      id: 'ret-1',
      orderId: 'ord-1',
      companyId: 'comp-1',
    });
    mockPrisma.whatsAppNotificationLog.findMany.mockResolvedValue([
      {
        id: 'log-fail',
        orderId: 'ord-1',
        eventType: 'ORDER_RETURNED',
        status: 'FAILED',
        failureReason: 'Template missing',
        createdAt: new Date('2026-12-01T10:00:00Z'),
      },
    ]);

    const req = {
      params: { id: 'ret-1' },
      user: { companyId: 'comp-1' },
    };
    const res = makeRes();

    await returnController.getReturnRequest(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.whatsappLogs).toHaveLength(1);
    expect(res.body.whatsappSummary.status).toBe('FAILED');
    expect(res.body.whatsappSummary.failedCount).toBe(1);
  });
});

describe('returnController.getReturnRequests list filters and sorting', () => {
  const makeRes = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn() });
  const listCall = () => mockPrisma.returnRequest.findMany.mock.calls.at(-1)[0];

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.order.findMany.mockResolvedValue([]);
    mockPrisma.returnSettings.findUnique.mockResolvedValue(null);
    mockPrisma.returnRequest.findMany.mockResolvedValue([]);
    mockPrisma.returnRequest.count.mockResolvedValue(0);
  });

  test('applies responsibleParty and reasonId to both the list and the count', async () => {
    await returnController.getReturnRequests(
      { query: { responsibleParty: 'SHIPPING', reasonId: 'reason-1' }, user: { companyId: 'comp-filters' } },
      makeRes()
    );

    expect(listCall().where).toEqual(
      expect.objectContaining({ companyId: 'comp-filters', responsibleParty: 'SHIPPING', reasonId: 'reason-1' })
    );
    expect(mockPrisma.returnRequest.count.mock.calls.at(-1)[0].where).toEqual(
      expect.objectContaining({ responsibleParty: 'SHIPPING', reasonId: 'reason-1' })
    );
  });

  test('ignores unknown responsibleParty values and empty reasonId', async () => {
    await returnController.getReturnRequests(
      { query: { responsibleParty: 'ALL', reasonId: '  ' }, user: { companyId: 'comp-filters' } },
      makeRes()
    );

    expect(listCall().where).not.toHaveProperty('responsibleParty');
    expect(listCall().where).not.toHaveProperty('reasonId');
  });

  test('defaults to createdAt desc and honors createdAt asc', async () => {
    await returnController.getReturnRequests({ query: {}, user: { companyId: 'comp-sort' } }, makeRes());
    expect(listCall().orderBy).toEqual([{ createdAt: 'desc' }]);

    await returnController.getReturnRequests(
      { query: { sortBy: 'createdAt', sortOrder: 'asc' }, user: { companyId: 'comp-sort' } },
      makeRes()
    );
    expect(listCall().orderBy).toEqual([{ createdAt: 'asc' }]);
  });

  test('sorts nullable money columns with nulls last and a createdAt tie-breaker', async () => {
    await returnController.getReturnRequests(
      { query: { sortBy: 'refundAmount', sortOrder: 'asc' }, user: { companyId: 'comp-sort' } },
      makeRes()
    );
    expect(listCall().orderBy).toEqual([
      { refundAmount: { sort: 'asc', nulls: 'last' } },
      { createdAt: 'desc' },
    ]);

    await returnController.getReturnRequests(
      { query: { sortBy: 'settlementAmount' }, user: { companyId: 'comp-sort' } },
      makeRes()
    );
    expect(listCall().orderBy).toEqual([
      { settlementAmount: { sort: 'desc', nulls: 'last' } },
      { createdAt: 'desc' },
    ]);
  });

  test('falls back to createdAt desc for non-whitelisted sort params', async () => {
    await returnController.getReturnRequests(
      { query: { sortBy: 'customer.phone', sortOrder: 'sideways' }, user: { companyId: 'comp-sort' } },
      makeRes()
    );
    expect(listCall().orderBy).toEqual([{ createdAt: 'desc' }]);
  });
});
