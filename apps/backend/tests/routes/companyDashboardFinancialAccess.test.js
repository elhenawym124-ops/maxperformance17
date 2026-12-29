const express = require('express');
const request = require('supertest');

const mockPrisma = { userCompany: { findUnique: jest.fn() } };
let mockUser;
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => { req.user = mockUser; next(); },
  requireCompanyAccess: (req, res, next) => next(),
  requireRole: () => (req, res, next) => next(),
}));
jest.mock('../../services/companyDashboardMetrics', () => ({}));
jest.mock('date-fns-tz', () => ({}));
jest.mock('../../controller/companyLinksController', () => new Proxy({}, { get: () => (req, res) => res.end() }));

const permissionService = require('../../services/permissionService');
const { performanceMonitor, globalCache } = require('../../middleware/performanceOptimization');
const controller = require('../../controller/companyDashboardController');

const membership = (key, permissions = [], role = 'AGENT') => ({
  isActive: true,
  role,
  roleId: 'r1',
  roleRef: { key, permissions: permissions.map((p) => ({ permission: { key: p } })) },
});

describe('canViewCompanyFinancials', () => {
  const check = (row, user = { id: 'u1', role: 'AGENT' }) => {
    mockPrisma.userCompany.findUnique.mockResolvedValue(row);
    return permissionService.canViewCompanyFinancials(user, 'c1');
  };

  it.each(['OWNER', 'COMPANY_ADMIN', 'MANAGER'])('%s sees company revenue', async (key) => {
    expect(await check(membership(key))).toBe(true);
  });

  it('hides it from ordinary staff and from inactive members, not from an owner without a membership row', async () => {
    expect(await check(membership('AGENT', ['dashboard.view', 'reports.view']))).toBe(false);
    expect(await check(null)).toBe(false);
    expect(await check(null, { id: 'u1', role: 'OWNER' })).toBe(true);
    expect(await check({ ...membership('OWNER'), isActive: false })).toBe(false);
  });

  it('decides a custom role by its permissions, not by the enum it was changed from', async () => {
    expect(await check(membership('خدمة_عملاء', ['dashboard.view'], 'MANAGER'))).toBe(false);
    expect(await check(membership('محاسب', ['accounting.reports.view']))).toBe(true);
    expect(await check(membership('محلل', ['analytics.financial.view']))).toBe(true);
  });
});

describe('GET /company-dashboard', () => {
  const DATA = {
    counts: { orders: 5 },
    financials: { totalRevenue: 900, grossProfit: 300, aov: 180 },
    previousPeriod: { trackedOrders: 4, revenue: 700, aov: 175 },
    topProducts: [{ name: 'A', quantity: 3, revenue: 500 }],
    timeline: [{ key: '2026-12-01', orders: 5, sales: 900, previousOrders: 4, previousSales: 700 }],
  };
  let app;

  beforeAll(() => {
    app = express();
    app.use(performanceMonitor);
    app.use('/api/v1/company-dashboard', require('../../routes/companyDashboardRoutes'));
  });
  beforeEach(() => globalCache.clear());

  const get = async (key, user = 'u1') => {
    mockUser = { id: user, companyId: 'c1', role: key };
    mockPrisma.userCompany.findUnique.mockResolvedValue(membership(key));
    return request(app).get('/api/v1/company-dashboard');
  };

  it('strips every revenue figure and keeps order counts', () => {
    const result = controller.withoutFinancials(DATA);
    expect(result).toEqual({
      counts: { orders: 5 },
      previousPeriod: { trackedOrders: 4 },
      topProducts: [{ name: 'A', quantity: 3 }],
      timeline: [{ key: '2026-12-01', orders: 5, previousOrders: 4 }],
    });
    expect(JSON.stringify(result)).not.toMatch(/900|700|500|300|18\d|175/);
  });

  it('never serves the owner\'s cached figures to an employee, or the reverse', async () => {
    const key = '/api/v1/company-dashboard_company_c1';
    globalCache.set(key, { success: true, data: { who: 'full' } }, 60000);
    globalCache.set(`${key}_nofinancials`, { success: true, data: { who: 'limited' } }, 60000);
    expect((await get('OWNER')).body.data.who).toBe('full');
    expect((await get('AGENT', 'u2')).body.data.who).toBe('limited');
  });

  it('treats a failed permission check as no access', async () => {
    globalCache.set('/api/v1/company-dashboard_company_c1_nofinancials', { success: true, data: { who: 'limited' } }, 60000);
    mockUser = { id: 'u3', companyId: 'c1', role: 'OWNER' };
    mockPrisma.userCompany.findUnique.mockRejectedValue(new Error('db down'));
    expect((await request(app).get('/api/v1/company-dashboard')).body.data.who).toBe('limited');
  });
});
