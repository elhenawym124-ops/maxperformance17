const express = require('express');
const request = require('supertest');

const mockDeviceService = {
  registerDevice: jest.fn(),
  getDevice: jest.fn(),
  listDevices: jest.fn(),
  updateDevice: jest.fn(),
  deleteDevice: jest.fn(),
  getDeviceActivityReport: jest.fn(),
};

jest.mock('../../services/deviceService', () => mockDeviceService);

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = req.testUser || {
      id: 'usr-1',
      role: 'AGENT',
      companyId: 'comp-1',
      effectiveCompanyId: 'comp-1',
      userPermissions: [],
    };
    next();
  },
}));

const deviceRoutes = require('../../routes/deviceRoutes');

function buildApp(testUser) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.testUser = testUser;
    next();
  });
  app.use('/api/v1/devices', deviceRoutes);
  return app;
}

describe('deviceRoutes RBAC & activity endpoint', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeviceService.listDevices.mockResolvedValue({
      devices: [{ id: 'd1', deviceName: 'Office PC', deviceType: 'OFFICE' }],
      total: 1,
      page: 1,
      limit: 50,
      totalPages: 1,
    });
    mockDeviceService.getDeviceActivityReport.mockResolvedValue({
      summary: { totalAttempts: 3, failedAttempts: 2 },
      devices: [],
      attempts: [],
      pagination: { page: 1, limit: 50, total: 3, pages: 1 },
    });
    mockDeviceService.updateDevice.mockResolvedValue({ id: 'd1', deviceType: 'OFFICE' });
  });

  test('allows AI_BRIDGE with settings.manage or settings.read on GET /', async () => {
    const app = buildApp({
      id: 'ai-bridge',
      role: 'AI_BRIDGE',
      companyId: 'comp-1',
      userPermissions: ['settings.manage', 'settings.read'],
    });
    const res = await request(app).get('/api/v1/devices');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  test('allows HR_MANAGER role and multi-role HR_ADMIN on GET / and GET /activity', async () => {
    const hrApp = buildApp({
      id: 'hr-1',
      role: 'HR_MANAGER',
      companyId: 'comp-1',
      userPermissions: [],
    });
    expect((await request(hrApp).get('/api/v1/devices')).status).toBe(200);
    expect((await request(hrApp).get('/api/v1/devices/activity')).status).toBe(200);

    const multiRoleApp = buildApp({
      id: 'hr-2',
      role: 'AGENT',
      roles: ['AGENT', 'HR_ADMIN'],
      companyId: 'comp-1',
      userPermissions: [],
    });
    expect((await request(multiRoleApp).get('/api/v1/devices')).status).toBe(200);
  });

  test('allows hr.attendance permission and rejects plain AGENT without permissions', async () => {
    const permApp = buildApp({
      id: 'hr-3',
      role: 'AGENT',
      companyId: 'comp-1',
      userPermissions: ['hr.attendance'],
    });
    expect((await request(permApp).get('/api/v1/devices')).status).toBe(200);

    const agentApp = buildApp({
      id: 'emp-1',
      role: 'AGENT',
      companyId: 'comp-1',
      userPermissions: ['orders.view'],
    });
    const denied = await request(agentApp).get('/api/v1/devices');
    expect(denied.status).toBe(403);
    expect(denied.body.message).toContain('غير مصرح');
  });

  test('restricts write PATCH /:id/type from settings.read-only while allowing hr.attendance', async () => {
    const readOnlyApp = buildApp({
      id: 'reader-1',
      role: 'AGENT',
      companyId: 'comp-1',
      userPermissions: ['settings.read'],
    });
    expect((await request(readOnlyApp).patch('/api/v1/devices/d1/type').send({ deviceType: 'OFFICE' })).status).toBe(403);

    const hrApp = buildApp({
      id: 'hr-4',
      role: 'AGENT',
      companyId: 'comp-1',
      userPermissions: ['hr.attendance'],
    });
    expect((await request(hrApp).patch('/api/v1/devices/d1/type').send({ deviceType: 'OFFICE' })).status).toBe(200);
  });
});
