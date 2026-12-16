const mockPrisma = {
  companyApp: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  company: {
    findUnique: jest.fn(),
  },
  appUsageLog: {
    groupBy: jest.fn(),
    findMany: jest.fn(),
  },
  $queryRawUnsafe: jest.fn(),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  executeWithRetry: jest.fn((fn) => fn()),
}));

jest.mock('../../services/redisCacheService', () => ({}));

jest.mock('../../middleware/checkAppAccess', () => ({
  isCompanyAppInstallationValid: jest.fn(() => true),
}));

const companyAppsController = require('../../controller/companyAppsController');

function createRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('companyAppsController bounded usageLogs queries', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.findUnique.mockResolvedValue({
      id: 'comp-1',
      trialModeEnabled: false,
      trialEndsAt: null,
      platformSubscription: { status: 'ACTIVE', nextBillingDate: null },
    });
  });

  test('getMyApps avoids nested include.usageLogs and uses bounded LATERAL LIMIT 10 query', async () => {
    mockPrisma.companyApp.findMany.mockResolvedValue([
      { id: 'ca-1', companyId: 'comp-1', status: 'ACTIVE', app: { id: 'app-1', slug: 'a' } },
      { id: 'ca-2', companyId: 'comp-1', status: 'ACTIVE', app: { id: 'app-2', slug: 'b' } },
    ]);
    mockPrisma.appUsageLog.groupBy.mockResolvedValue([
      { companyAppId: 'ca-1', _sum: { totalCost: 42.5, quantity: 10 } },
    ]);
    mockPrisma.$queryRawUnsafe.mockResolvedValue([
      { id: 'log-1', companyAppId: 'ca-1', feature: 'order', quantity: 1, totalCost: '5.00', createdAt: new Date('2026-12-16T08:00:00Z') },
    ]);

    const res = createRes();
    await companyAppsController.getMyApps({ user: { companyId: 'comp-1' }, query: {} }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);

    // Must NOT include usageLogs inside companyApp.findMany (causes unbounded SQL without LIMIT in Prisma)
    const findManyArg = mockPrisma.companyApp.findMany.mock.calls[0][0];
    expect(findManyArg.include).toEqual({ app: true });

    // Must fetch top-10 per app via CROSS JOIN LATERAL ... LIMIT 10
    expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(1);
    const [sql, idsParam] = mockPrisma.$queryRawUnsafe.mock.calls[0];
    expect(sql).toMatch(/CROSS JOIN LATERAL/i);
    expect(sql).toMatch(/LIMIT 10/i);
    expect(idsParam).toEqual(['ca-1', 'ca-2']);

    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].usageLogs).toHaveLength(1);
    expect(res.body.data[0].monthlyUsage).toEqual({ totalCost: 42.5, totalQuantity: 10 });
    expect(res.body.data[1].usageLogs).toEqual([]);
    expect(res.body.data[1].monthlyUsage).toEqual({ totalCost: 0, totalQuantity: 0 });
  });

  test('getMyApps with slim=1 skips both groupBy and LATERAL usageLogs query', async () => {
    mockPrisma.companyApp.findMany.mockResolvedValue([
      { id: 'ca-1', companyId: 'comp-1', status: 'ACTIVE', app: { id: 'app-1', slug: 'a' } },
    ]);

    const res = createRes();
    await companyAppsController.getMyApps({ user: { companyId: 'comp-1' }, query: { slim: '1' } }, res);

    expect(res.statusCode).toBe(200);
    expect(mockPrisma.appUsageLog.groupBy).not.toHaveBeenCalled();
    expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled();
    expect(res.body.data[0].usageLogs).toBeUndefined();
  });

  test('getAppDetails fetches usageLogs via bounded appUsageLog.findMany(take: 50) instead of nested include', async () => {
    mockPrisma.companyApp.findFirst.mockResolvedValue({
      id: 'ca-1',
      companyId: 'comp-1',
      app: { id: 'app-1', pricingRules: [] },
    });
    mockPrisma.appUsageLog.findMany.mockResolvedValue([
      { id: 'log-1', companyAppId: 'ca-1', feature: 'sync', quantity: 1, totalCost: '0' },
    ]);

    const res = createRes();
    await companyAppsController.getAppDetails({ params: { id: 'ca-1' }, user: { companyId: 'comp-1' } }, res);

    expect(res.statusCode).toBe(200);
    const findFirstArg = mockPrisma.companyApp.findFirst.mock.calls[0][0];
    expect(findFirstArg.include.usageLogs).toBeUndefined();
    expect(mockPrisma.appUsageLog.findMany).toHaveBeenCalledWith({
      where: { companyAppId: 'ca-1' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    expect(res.body.data.usageLogs).toHaveLength(1);
  });
});
