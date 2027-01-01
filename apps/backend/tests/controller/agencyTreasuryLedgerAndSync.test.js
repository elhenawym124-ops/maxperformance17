/**
 * Regression tests for esc_0dceb204b36e:
 * - updateClient & updateClientServices trigger client ledger sync (prevents expected vs recorded drift)
 * - getClientAccounts supports startDate/endDate and returns expectedBreakdown + collections
 * - treasuryExpensesController.getLedger supports referenceType/referenceId/search
 * - AccountingService.listEntries supports sourceId and inclusive YYYY-MM-DD endDate
 */

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  treasuryAccount: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
  },
  treasuryTransaction: {
    findMany: jest.fn(),
    count: jest.fn(),
  },
  financialPosting: {
    findMany: jest.fn(),
  },
  journalEntry: {
    findMany: jest.fn(),
    count: jest.fn(),
  },
};

const mockSyncClientAccounts = jest.fn().mockResolvedValue({ WALLET: 0 });
const mockGetClientWallet = jest.fn().mockResolvedValue({ accounts: { WALLET: 5000 }, entries: [] });
const mockReconcile = jest.fn().mockReturnValue({
  expected: { WALLET: 5000 },
  ledger: { WALLET: 5000 },
  drift: { WALLET: 0 },
});
const mockBuildExpectedEntries = jest.fn().mockReturnValue([
  { kind: 'FEE', amount: -20000 },
  { kind: 'FEE_COLLECTION', amount: 25000 },
]);
const mockSummarizeExpectedByKind = jest.fn().mockReturnValue({
  FEE: -20000,
  FEE_COLLECTION: 25000,
  FUNDING: 0,
  SPEND: 0,
  EXPENSE: 0,
  REFUND: 0,
  expectedWallet: 5000,
});
const mockListCollections = jest.fn().mockResolvedValue({
  items: [{ paymentId: 'pay_1', clientId: 'cli_amz', status: 'POSTED', amount: 25000 }],
  summary: { count: 1, collected: 25000, posted: 25000 },
});

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (fn) => fn(),
  safeQuery: (fn) => fn(),
}));

jest.mock('../../services/agencyClientAccountService', () => ({
  syncClientAccounts: (...args) => mockSyncClientAccounts(...args),
  getClientWallet: (...args) => mockGetClientWallet(...args),
  reconcile: (...args) => mockReconcile(...args),
  buildExpectedEntries: (...args) => mockBuildExpectedEntries(...args),
  summarizeExpectedByKind: (...args) => mockSummarizeExpectedByKind(...args),
  getBalancesMap: jest.fn().mockResolvedValue(new Map()),
}));

jest.mock('../../services/agencyFinanceBridgeService', () => ({
  withAgencyLock: async (prisma, _companyId, fn) => fn(prisma),
  summarizeCustody: () => ({ balance: 0, lowBalance: false }),
  getPolicy: () => ({ mode: 'AUTO_CONFIRM', adCustodyAlertThreshold: 0 }),
  listCollections: (...args) => mockListCollections(...args),
}));

const agencyController = require('../../controller/agencyController');
const treasuryController = require('../../controller/treasuryExpensesController');
const AccountingService = require('../../services/accountingService');

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
}

describe('esc_0dceb204b36e: agency ledger sync, treasury ledger & accounting entries filters', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('updateClient syncs client ledger immediately after retainer change', async () => {
    const existingClient = {
      id: 'cli_amz',
      name: 'Amazon Project',
      pricingModel: 'RETAINER',
      baseRetainer: 20000,
      monthlyRetainer: 20000,
    };
    const updatedStored = { ...existingClient, baseRetainer: 0, monthlyRetainer: 0 };

    mockPrisma.company.findUnique
      .mockResolvedValueOnce({
        settings: JSON.stringify({ agencyData: { clients: [existingClient], settings: {} } }),
      })
      .mockResolvedValueOnce({
        settings: JSON.stringify({ agencyData: { clients: [updatedStored], settings: {} } }),
      });
    mockPrisma.company.update.mockResolvedValue({});

    const req = {
      user: { companyId: 'comp_h2m' },
      params: { clientId: 'cli_amz' },
      body: { baseRetainer: 0 },
    };
    const res = mockRes();

    await agencyController.updateClient(req, res);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    expect(mockSyncClientAccounts).toHaveBeenCalledWith(
      mockPrisma,
      'comp_h2m',
      expect.objectContaining({ id: 'cli_amz', baseRetainer: 0 }),
      'ج.م',
    );
  });

  test('getClientAccounts forwards startDate/endDate and returns expectedBreakdown and collections', async () => {
    const client = { id: 'cli_amz', name: 'Amazon Project', payments: [] };
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({ agencyData: { clients: [client], settings: {} } }),
    });

    const req = {
      user: { companyId: 'comp_h2m' },
      params: { clientId: 'cli_amz' },
      query: { startDate: '2026-12-01', endDate: '2026-12-31', limit: '40' },
    };
    const res = mockRes();

    await agencyController.getClientAccounts(req, res);

    expect(mockGetClientWallet).toHaveBeenCalledWith(
      mockPrisma,
      'comp_h2m',
      'cli_amz',
      '40',
      { startDate: '2026-12-01', endDate: '2026-12-31' },
    );
    expect(mockListCollections).toHaveBeenCalledWith(
      mockPrisma,
      expect.objectContaining({
        companyId: 'comp_h2m',
        clientId: 'cli_amz',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      }),
    );
    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.expectedBreakdown).toEqual(expect.objectContaining({ FEE: -20000, expectedWallet: 5000 }));
    expect(payload.data.collections.items).toHaveLength(1);
  });

  test('treasury getLedger filters by referenceType, referenceId, search, and date range', async () => {
    mockPrisma.treasuryAccount.findMany.mockResolvedValue([{ id: 'tr_1', name: 'الخزينة الرئيسية' }]);
    mockPrisma.treasuryTransaction.findMany.mockResolvedValue([]);
    mockPrisma.treasuryTransaction.count.mockResolvedValue(0);

    const req = {
      user: { companyId: 'comp_h2m' },
      query: {
        referenceType: 'AGENCY_CLIENT_PAYMENT',
        referenceId: 'pay_123',
        search: 'Amazon',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      },
    };
    const res = mockRes();

    await treasuryController.getLedger(req, res);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    const findArgs = mockPrisma.treasuryTransaction.findMany.mock.calls[0][0];
    expect(findArgs.where.companyId).toBe('comp_h2m');
    expect(findArgs.where.referenceType).toBe('AGENCY_CLIENT_PAYMENT');
    expect(findArgs.where.referenceId).toBe('pay_123');
    expect(findArgs.where.OR).toEqual([
      { description: { contains: 'Amazon', mode: 'insensitive' } },
      { referenceId: { contains: 'Amazon', mode: 'insensitive' } },
    ]);
    expect(findArgs.where.date.gte).toBeInstanceOf(Date);
    expect(findArgs.where.date.lte).toBeInstanceOf(Date);
    expect(findArgs.where.date.lte.getTime()).toBeGreaterThan(findArgs.where.date.gte.getTime());
  });

  test('AccountingService.listEntries filters by sourceId and full-day YYYY-MM-DD endDate', async () => {
    mockPrisma.journalEntry.findMany.mockResolvedValue([]);
    mockPrisma.journalEntry.count.mockResolvedValue(0);

    await AccountingService.listEntries('comp_h2m', {
      sourceType: 'AGENCY_CLIENT_PAYMENT',
      sourceId: 'pay_123',
      startDate: '2027-01-01',
      endDate: '2027-01-01',
    });

    const findArgs = mockPrisma.journalEntry.findMany.mock.calls[0][0];
    expect(findArgs.where.companyId).toBe('comp_h2m');
    expect(findArgs.where.sourceType).toBe('AGENCY_CLIENT_PAYMENT');
    expect(findArgs.where.sourceId).toBe('pay_123');
    expect(findArgs.where.date.gte).toBeInstanceOf(Date);
    expect(findArgs.where.date.lte).toBeInstanceOf(Date);
    // Same-day YYYY-MM-DD range must cover nearly 24 hours, not 0ms at midnight
    expect(findArgs.where.date.lte.getTime() - findArgs.where.date.gte.getTime()).toBeGreaterThan(23 * 3600 * 1000);
  });
});
