/** Runs the real access checks: one catalog serves every company, so only the platform team reviews it. */
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

let mockUserRole;
let mockCompanyRole;
const mockPrisma = {
  user: { findUnique: jest.fn(async () => ({ id: 'u1', role: mockUserRole, companyId: 'swan', isActive: true })) },
  userCompany: {
    findUnique: jest.fn(async () => ({ role: mockCompanyRole, isActive: true })),
    count: jest.fn(async () => 1),
  },
  $queryRaw: jest.fn(async () => []),
  $executeRaw: jest.fn(async () => 1),
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (operation) => operation(),
}));
jest.mock('../../services/permissionService', () => ({ getUserPermissions: async () => [] }));
jest.mock('../../services/devSettingsService', () => ({ getSettings: async () => ({}) }));

describe('reviewing the agent tool catalog', () => {
  let app;
  const send = (method, path) => request(app)[method](`/api/v1/capability-catalog${path}`)
    .set('Authorization', `Bearer ${jwt.sign({ userId: 'u1', companyId: 'swan', role: mockUserRole }, 'test-jwt-secret')}`);

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    app = express();
    app.use(express.json());
    app.use('/api/v1/capability-catalog', require('../../routes/capabilityCatalogRoutes'));
  });
  beforeEach(() => jest.clearAllMocks());

  describe.each(['activate', 'hide'])('%s', (action) => {
    test.each(['OWNER', 'COMPANY_ADMIN', 'AGENT'])('is refused for %s', async (role) => {
      mockUserRole = mockCompanyRole = role;
      await send('post', `/bridge_get_orders/${action}`).expect(403);
      expect(mockPrisma.$executeRaw).not.toHaveBeenCalled();
    });

    test('works for the platform team', async () => {
      mockUserRole = 'SUPER_ADMIN';
      mockCompanyRole = 'OWNER';
      await send('post', `/bridge_get_orders/${action}`).expect(200);
      expect(mockPrisma.$executeRaw).toHaveBeenCalledTimes(1);
    });
  });

  test('only the platform team counts what waits for review', async () => {
    mockUserRole = mockCompanyRole = 'OWNER';
    await send('get', '/pending-count').expect(403);
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();

    mockUserRole = 'SUPER_ADMIN';
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ pending: 374 }]);
    const { body } = await send('get', '/pending-count').expect(200);
    expect(body).toEqual({ success: true, pending: 374 });
  });

  test('a company can still read it', async () => {
    mockUserRole = mockCompanyRole = 'OWNER';
    await send('get', '').expect(200);
  });
});
