const express = require('express');
const request = require('supertest');

let customerAccessed = false;
const rawSqlQueries = [];

const mockHealthCheck = jest.fn();

const mockPrisma = {
  get customer() {
    customerAccessed = true;
    throw new Error('Forbidden: prisma.customer must not be queried on admin dashboard');
  },
  company: {
    count: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
  },
  user: {
    count: jest.fn(),
  },
  conversation: {
    count: jest.fn(),
  },
  systemSettings: {
    findMany: jest.fn(),
  },
  activityLog: {
    findMany: jest.fn(),
  },
  order: {
    aggregate: jest.fn(),
    groupBy: jest.fn(),
  },
  whatsAppSession: {
    count: jest.fn(),
    findMany: jest.fn(),
  },
  guestCart: {
    aggregate: jest.fn(),
  },
  cartConversionLog: {
    count: jest.fn(),
  },
  aiProviderLog: {
    aggregate: jest.fn(),
  },
  $queryRaw: jest.fn((strings) => {
    const sql = Array.isArray(strings) ? strings.join('?') : String(strings);
    rawSqlQueries.push(sql);
    if (/customers/i.test(sql)) {
      return Promise.reject(new Error('Forbidden: raw query against customers table'));
    }
    const today = new Date().toISOString().split('T')[0];
    if (/"companies"/i.test(sql)) {
      return Promise.resolve([{ date: today, count: 3 }]);
    }
    if (/"users"/i.test(sql)) {
      return Promise.resolve([{ date: today, count: 12 }]);
    }
    return Promise.resolve([]);
  }),
};

jest.mock('../../services/systemManager', () => ({
  getAllSystems: jest.fn().mockResolvedValue([]),
  getSystemStats: jest.fn().mockResolvedValue({}),
}));

jest.mock('../../controller/superAdminController', () => ({
  getSignupFunnelReport: jest.fn((req, res) => res.json({ success: true })),
}));

jest.mock('../../middleware/superAdminMiddleware', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { id: 'admin_1', role: 'SUPER_ADMIN' };
    next();
  },
  requireSuperAdmin: (_req, _res, next) => next(),
}));

jest.mock('../../middleware/performanceOptimization', () => ({
  cacheMiddleware: () => (_req, _res, next) => next(),
}));

jest.mock('../../services/i18n', () => ({
  t: (key) => key,
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  healthCheck: (...args) => mockHealthCheck(...args),
}));

const systemManagementRoutes = require('../../routes/systemManagementRoutes');
const { getOperationsPulse } = require('../../controller/superAdminCompanyOrdersController');

const createAdminApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/admin', systemManagementRoutes);
  return app;
};

const createMockRes = () => {
  const res = {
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
  return res;
};

describe('ADMIN-DASHBOARD-FAKE-KPIS-1 — Super Admin Dashboard KPI Integrity', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    customerAccessed = false;
    rawSqlQueries.length = 0;
    app = createAdminApp();
  });

  test('GET /api/v1/admin/dashboard/aggregated never queries customers and returns null customer KPIs without customers in trends', async () => {
    mockPrisma.company.count
      .mockResolvedValueOnce(120) // totalCompanies
      .mockResolvedValueOnce(95)  // activeCompanies
      .mockResolvedValueOnce(15)  // recentCompanies
      .mockResolvedValueOnce(10); // prevCompanies
    mockPrisma.user.count
      .mockResolvedValueOnce(420) // totalUsers
      .mockResolvedValueOnce(40)  // recentUsers
      .mockResolvedValueOnce(20); // prevUsers
    mockPrisma.conversation.count.mockResolvedValueOnce(3400);
    mockPrisma.systemSettings.findMany.mockResolvedValueOnce([]);
    mockPrisma.activityLog.findMany.mockResolvedValueOnce([]);
    mockHealthCheck.mockResolvedValueOnce({ status: 'ok', queries: 10, latency: 4, queue: 0, active: 1 });

    const res = await request(app).get('/api/v1/admin/dashboard/aggregated');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(customerAccessed).toBe(false);
    expect(rawSqlQueries.some((q) => /customers/i.test(q))).toBe(false);

    const { overview, comparison, recentActivity, trends } = res.body.data;

    expect(overview.totalCustomers).toBeNull();
    expect(comparison.customersGrowth).toBeNull();
    expect(recentActivity.newCustomersLast30Days).toBeNull();

    // Non-customer metrics remain intact
    expect(overview.totalCompanies).toBe(120);
    expect(overview.activeCompanies).toBe(95);
    expect(overview.totalUsers).toBe(420);
    expect(overview.totalConversations).toBe(3400);
    expect(comparison.companiesGrowth).toBe(50);
    expect(comparison.usersGrowth).toBe(100);
    expect(recentActivity.newCompaniesLast30Days).toBe(15);
    expect(recentActivity.newUsersLast30Days).toBe(40);

    expect(Array.isArray(trends)).toBe(true);
    expect(trends.length).toBeGreaterThan(0);
    for (const row of trends) {
      expect(Object.keys(row).sort()).toEqual(['companies', 'date', 'users']);
      expect('customers' in row).toBe(false);
    }
  });

  test('GET /api/v1/admin/statistics never queries customers and returns null customer counts', async () => {
    mockPrisma.company.count
      .mockResolvedValueOnce(120) // totalCompanies
      .mockResolvedValueOnce(95)  // activeCompanies
      .mockResolvedValueOnce(15); // recentCompanies
    mockPrisma.user.count
      .mockResolvedValueOnce(420) // totalUsers
      .mockResolvedValueOnce(40); // recentUsers
    mockPrisma.conversation.count.mockResolvedValueOnce(3400);

    const res = await request(app).get('/api/v1/admin/statistics');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(customerAccessed).toBe(false);

    expect(res.body.data.overview).toEqual({
      totalCompanies: 120,
      activeCompanies: 95,
      totalUsers: 420,
      totalCustomers: null,
      totalConversations: 3400,
    });
    expect(res.body.data.recentActivity).toEqual({
      newCompaniesLast30Days: 15,
      newUsersLast30Days: 40,
      newCustomersLast30Days: null,
    });
  });

  test('getOperationsPulse returns todayConversions without todayRecovered or recoveryRatePercent', async () => {
    mockPrisma.order.aggregate.mockResolvedValueOnce({ _count: { id: 10 }, _sum: { total: 5000 } });
    mockPrisma.order.groupBy.mockResolvedValueOnce([]);
    mockPrisma.whatsAppSession.count.mockResolvedValueOnce(4);
    mockPrisma.whatsAppSession.findMany.mockResolvedValueOnce([]);
    mockPrisma.guestCart.aggregate.mockResolvedValueOnce({ _count: { id: 46 }, _sum: { total: 24413 } });
    mockPrisma.cartConversionLog.count.mockResolvedValueOnce(133);
    mockPrisma.aiProviderLog.aggregate.mockResolvedValueOnce({ _count: { id: 25 }, _avg: { latencyMs: 320 } });
    mockPrisma.company.findMany.mockResolvedValueOnce([]);

    const req = { query: { tz: 'Africa/Cairo' } };
    const res = createMockRes();

    await getOperationsPulse(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.pulse.abandonedCarts).toEqual({
      todayCount: 46,
      todayValue: 24413,
      todayConversions: 133,
    });
    expect('todayRecovered' in res.body.pulse.abandonedCarts).toBe(false);
    expect('recoveryRatePercent' in res.body.pulse.abandonedCarts).toBe(false);
    expect(getOperationsPulse.toString()).not.toContain('Math.min(100');
  });

  test('getOperationsPulse handles zero abandoned carts with nonzero conversions cleanly without recovery rate clamping', async () => {
    mockPrisma.order.aggregate.mockResolvedValueOnce({ _count: { id: 0 }, _sum: { total: 0 } });
    mockPrisma.order.groupBy.mockResolvedValueOnce([]);
    mockPrisma.whatsAppSession.count.mockResolvedValueOnce(0);
    mockPrisma.whatsAppSession.findMany.mockResolvedValueOnce([]);
    mockPrisma.guestCart.aggregate.mockResolvedValueOnce({ _count: { id: 0 }, _sum: { total: 0 } });
    mockPrisma.cartConversionLog.count.mockResolvedValueOnce(17);
    mockPrisma.aiProviderLog.aggregate.mockResolvedValueOnce({ _count: { id: 0 }, _avg: { latencyMs: 0 } });
    mockPrisma.company.findMany.mockResolvedValueOnce([]);

    const req = { query: { tz: 'Africa/Cairo' } };
    const res = createMockRes();

    await getOperationsPulse(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.pulse.abandonedCarts).toEqual({
      todayCount: 0,
      todayValue: 0,
      todayConversions: 17,
    });
    expect('todayRecovered' in res.body.pulse.abandonedCarts).toBe(false);
    expect('recoveryRatePercent' in res.body.pulse.abandonedCarts).toBe(false);
  });
});
