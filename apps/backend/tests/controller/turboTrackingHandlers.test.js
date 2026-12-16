const mockPrisma = {
  order: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    updateMany: jest.fn(),
    update: jest.fn(),
  },
  guestOrder: {
    findFirst: jest.fn(),
  },
  company: {
    findUnique: jest.fn(),
  },
};

const mockFetchAllStatuses = jest.fn();
const mockTurboServiceCalls = [];

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn(async (operation) => operation()),
}));

jest.mock('../../services/turboService', () =>
  jest.fn().mockImplementation((apiKey, companyId) => {
    mockTurboServiceCalls.push({ apiKey, companyId });
    return { fetchAllStatuses: (...args) => mockFetchAllStatuses(...args) };
  })
);

const { trackShipment } = require('../../controller/turbo/trackingHandlers');

function createMockResponse() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
}

describe('turbo trackingHandlers.trackShipment — tracking code lookup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTurboServiceCalls.length = 0;
    mockPrisma.guestOrder.findFirst.mockResolvedValue(null);
  });

  test('resolves an AWB/tracking number to the tenant order and tracks it', async () => {
    const order = {
      id: 'order-1',
      orderNumber: 'ORD-TEST-001',
      companyId: 'company-1',
      status: 'SHIPPED',
      turboTrackingNumber: '39351598',
      turboShipmentId: '39351598',
      turboShipmentStatus: 'processing',
      turboMetadata: null,
      company: { id: 'company-1', turboApiKey: 'turbo-key', turboEnabled: true },
    };
    const matched = {
      code: '39351598',
      barCode: null,
      status: 'قيد التنفيذ',
      statusCode: 3,
      internalStatus: 'processing',
      branch: 'فرع تجريبي',
      captain: null,
      raw: { code: '39351598' },
    };

    mockPrisma.order.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(order);
    mockFetchAllStatuses.mockResolvedValue({ success: true, shipments: [matched] });

    const req = { params: { orderId: '39351598' }, user: { companyId: 'company-1' } };
    const res = createMockResponse();

    await trackShipment(req, res);

    expect(mockPrisma.order.findFirst).toHaveBeenCalledTimes(2);
    const codeLookup = mockPrisma.order.findFirst.mock.calls[1][0];
    expect(codeLookup.where).toEqual({
      companyId: 'company-1',
      OR: [{ turboTrackingNumber: '39351598' }, { turboShipmentId: '39351598' }],
    });
    expect(codeLookup.include.company.select).toEqual({ id: true, turboApiKey: true, turboEnabled: true });
    expect(mockPrisma.order.findUnique).not.toHaveBeenCalled();
    expect(mockTurboServiceCalls).toEqual([{ apiKey: 'turbo-key', companyId: 'company-1' }]);
    expect(mockFetchAllStatuses).toHaveBeenCalledTimes(1);
    // Stored status already matches Turbo -> no order mutation.
    expect(mockPrisma.order.updateMany).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ success: true, data: matched });
  });

  test('never resolves another tenant order by tracking code', async () => {
    mockPrisma.order.findFirst.mockResolvedValue(null);
    mockPrisma.order.findUnique.mockResolvedValue(null);

    const req = { params: { orderId: 'OTHER-AWB' }, user: { companyId: 'company-1' } };
    const res = createMockResponse();

    await trackShipment(req, res);

    const codeLookup = mockPrisma.order.findFirst.mock.calls[1][0];
    expect(codeLookup.where.companyId).toBe('company-1');
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: 'Order not found',
      searchedValue: 'OTHER-AWB',
    });
    expect(mockFetchAllStatuses).not.toHaveBeenCalled();
    expect(mockPrisma.order.updateMany).not.toHaveBeenCalled();
  });
});
