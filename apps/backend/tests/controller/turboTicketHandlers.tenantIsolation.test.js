const mockPrisma = {
  company: { findMany: jest.fn() },
  order: { findMany: jest.fn(async () => []) },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn(async (operation) => operation()),
}));

jest.mock('../../services/redisCacheService', () => ({
  get: jest.fn(async () => null),
  set: jest.fn(async () => null),
  del: jest.fn(async () => null),
}));

const mockTurboServiceCalls = [];
const mockGetTickets = jest.fn();

jest.mock('../../services/turboService', () => {
  return jest.fn().mockImplementation((_apiKey, companyId) => {
    mockTurboServiceCalls.push(companyId);
    return { getTickets: (...args) => mockGetTickets(...args) };
  });
});

const { getTickets } = require('../../controller/turbo/ticketHandlers');

function createMockResponse() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
}

const SWAN = { id: 'comp-swan', name: 'Swan', turboApiKey: 'swan-key', turboMainClientCode: 34425 };
const TALA = { id: 'comp-tala', name: 'Tala Store', turboApiKey: 'tala-key', turboMainClientCode: 40633 };

describe('turbo ticketHandlers — tenant isolation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTurboServiceCalls.length = 0;
  });

  test('lists tickets from the active company only, never from other user companies', async () => {
    mockPrisma.company.findMany.mockResolvedValue([SWAN]);
    mockGetTickets.mockResolvedValue({
      success: true,
      tickets: [{ id: 3176363 }],
      pagination: { total: 1, lastPage: 1 },
    });

    const req = { user: { id: 'user-1', companyId: SWAN.id }, query: {}, headers: {} };
    const res = createMockResponse();

    await getTickets(req, res);

    const where = mockPrisma.company.findMany.mock.calls[0][0].where;
    expect(where.id).toBe(SWAN.id);
    expect(where.id.in).toBeUndefined();
    expect(mockTurboServiceCalls).toEqual([SWAN.id]);

    const payload = res.json.mock.calls[0][0];
    expect(payload.data.tickets).toHaveLength(1);
    expect(payload.data.tickets[0].storeName).toBe('Swan');
  });

  test('account query param cannot widen scope to another company', async () => {
    mockPrisma.company.findMany.mockResolvedValue([SWAN]);
    mockGetTickets.mockResolvedValue({ success: true, tickets: [], pagination: { total: 0, lastPage: 1 } });

    const req = {
      user: { id: 'user-1', companyId: SWAN.id },
      query: { account: TALA.id },
      headers: {},
    };
    const res = createMockResponse();

    await getTickets(req, res);

    expect(mockPrisma.company.findMany.mock.calls[0][0].where.id).toBe(SWAN.id);
    expect(mockTurboServiceCalls).toEqual([SWAN.id]);
    expect(mockTurboServiceCalls).not.toContain(TALA.id);
  });

  test('returns an empty list when no active company is resolved', async () => {
    const req = { user: {}, query: {}, headers: {} };
    const res = createMockResponse();

    await getTickets(req, res);

    expect(mockPrisma.company.findMany).not.toHaveBeenCalled();
    expect(mockTurboServiceCalls).toEqual([]);
    expect(res.json.mock.calls[0][0].data.tickets).toEqual([]);
  });
});
