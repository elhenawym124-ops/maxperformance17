const express = require('express');
const request = require('supertest');

const mockPrisma = {
  message: { findMany: jest.fn() },
  conversation: { findMany: jest.fn() },
  user: { findMany: jest.fn() },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (op) => op(),
}));

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = req.testUser || {
      id: 'ai-bridge-user',
      role: 'AGENT',
      companyId: 'comp-1',
      effectiveCompanyId: 'comp-1',
      userPermissions: ['inbox.view'],
    };
    next();
  },
}));

jest.mock('../../middleware/checkAppAccess', () => ({
  checkAppAccess: () => (_req, _res, next) => next(),
}));

jest.mock('../../middleware/numberAccessGuard', () => ({
  numberAccessGuard: () => (_req, _res, next) => next(),
  conversationAccessGuard: (_req, _res, next) => next(),
}));

const whatsappInboxController = require('../../controller/whatsappInboxController');
const whatsappInboxRoutes = require('../../routes/whatsappInboxRoutes');
const { BRIDGE_PERMISSION_KEYS } = require('../../services/aiBridgeIdentity');

function makeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status: jest.fn((code) => {
      res.statusCode = code;
      return res;
    }),
    json: jest.fn((payload) => {
      res.body = payload;
      return res;
    }),
  };
  return res;
}

describe('whatsappInboxController.getEmployeeAnalytics & route RBAC', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.message.findMany.mockResolvedValue([]);
    mockPrisma.conversation.findMany.mockResolvedValue([]);
    mockPrisma.user.findMany.mockResolvedValue([]);
  });

  test('supports dateFrom/dateTo query params from capability bridge schema', async () => {
    const req = {
      user: { companyId: 'comp-1', effectiveCompanyId: 'comp-1' },
      query: { dateFrom: '2026-12-30', dateTo: '2026-12-30' },
    };
    const res = makeRes();

    await whatsappInboxController.getEmployeeAnalytics(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    const range = mockPrisma.message.findMany.mock.calls[0][0].where.createdAt;
    expect(range.gte.getFullYear()).toBe(2026);
    expect(range.gte.getMonth()).toBe(11);
    expect(range.gte.getDate()).toBe(30);
    expect(range.lte.getFullYear()).toBe(2026);
    expect(range.lte.getMonth()).toBe(11);
    expect(range.lte.getDate()).toBe(30);
    expect(range.lte.getTime()).toBeGreaterThan(range.gte.getTime());
  });

  test('supports single dateFrom without dateTo and filters employees by search', async () => {
    const d = new Date(2026, 11, 30, 14, 0, 0);
    mockPrisma.message.findMany
      .mockResolvedValueOnce([{ id: 'm1', conversationId: 'c1', createdAt: d }])
      .mockResolvedValueOnce([
        { id: 'm2', conversationId: 'c1', senderId: 'u-heba', createdAt: new Date(d.getTime() + 60000) },
        { id: 'm3', conversationId: 'c2', senderId: 'u-malak', createdAt: new Date(d.getTime() + 90000) },
      ]);
    mockPrisma.conversation.findMany.mockResolvedValue([{ id: 'c1', assignedUserId: 'u-heba' }]);
    mockPrisma.user.findMany.mockResolvedValue([
      { id: 'u-heba', firstName: 'هبة', lastName: 'أحمد', email: 'heba@h2m.com', avatar: null },
      { id: 'u-malak', firstName: 'ملك', lastName: 'محمد', email: 'malak@h2m.com', avatar: null },
    ]);

    const req = {
      user: { companyId: 'comp-1' },
      query: { dateFrom: '2026-12-30', search: 'هبة' },
    };
    const res = makeRes();

    await whatsappInboxController.getEmployeeAnalytics(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.employees).toHaveLength(1);
    expect(res.body.employees[0].userName).toContain('هبة');
  });

  test('returns 400 for invalid date range', async () => {
    const req = {
      user: { companyId: 'comp-1' },
      query: { dateFrom: '2026-12-31', dateTo: '2026-12-30' },
    };
    const res = makeRes();

    await whatsappInboxController.getEmployeeAnalytics(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('GET /employee-analytics allows AI_BRIDGE permissions and rejects missing inbox.view', async () => {
    const app = express();
    let testUser;
    app.use((req, _res, next) => {
      req.testUser = testUser;
      next();
    });
    app.use('/api/v1/whatsapp-inbox', whatsappInboxRoutes);

    testUser = {
      id: 'bridge-1',
      role: 'AGENT',
      companyId: 'comp-1',
      effectiveCompanyId: 'comp-1',
      userPermissions: [...BRIDGE_PERMISSION_KEYS],
    };
    const okRes = await request(app).get('/api/v1/whatsapp-inbox/employee-analytics?dateFrom=2026-12-30&dateTo=2026-12-30');
    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);

    testUser = {
      id: 'bridge-1',
      role: 'AGENT',
      companyId: 'comp-1',
      effectiveCompanyId: 'comp-1',
      userPermissions: ['orders.view'],
    };
    const deniedRes = await request(app).get('/api/v1/whatsapp-inbox/employee-analytics');
    expect(deniedRes.status).toBe(403);
    expect(deniedRes.body.error).toBe('Insufficient permissions');
  });
});
