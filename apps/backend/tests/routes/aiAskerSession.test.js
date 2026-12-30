/**
 * The agent reads expenses as the person asking. This runs the real session check and the real
 * permission rule on that session: it must give each person what the page gives them, no more.
 */
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const mockUsers = { owner: 'OWNER', cashier: 'AGENT', accountant: 'AGENT' };
const mockMembers = {
  'owner:c1': { role: 'OWNER', isActive: true },
  'cashier:c1': { role: 'AGENT', isActive: true },
  'accountant:c1': { role: 'AGENT', isActive: true },
  'left:c1': { role: 'OWNER', isActive: false },
};
const mockPrisma = {
  user: {
    findUnique: jest.fn(async ({ where }) => ({ id: where.id, role: mockUsers[where.id] || 'OWNER', companyId: 'home', isActive: true })),
  },
  userCompany: {
    findUnique: jest.fn(async ({ where: { userId_companyId: key } }) => mockMembers[`${key.userId}:${key.companyId}`] || null),
    count: jest.fn(async () => 2),
  },
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (operation) => operation(),
}));
jest.mock('../../services/permissionService', () => ({
  getUserPermissions: async (userId) => (userId === 'accountant' ? ['treasury.view'] : ['orders.view']),
  hasPermission: (list, key) => list.includes(key),
}));

describe('a session as the person asking the agent', () => {
  let app;
  const session = async (body) => {
    const { POSTServiceSession } = require('../../services/aiBridgeIdentity');
    let sent;
    await POSTServiceSession({ headers: {}, query: {}, body }, { json: (value) => { sent = value; }, status: () => ({ json: (value) => { sent = value; } }) });
    return sent.token;
  };
  const read = (token) => request(app).get('/expenses').set('Authorization', `Bearer ${token}`);

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    const { authenticateToken } = require('../../utils/verifyToken');
    const { requirePermission } = require('../../middleware/rbacMiddleware');
    app = express();
    app.get('/expenses', authenticateToken, requirePermission('treasury.view'), (req, res) => res.json({ by: req.user.id, companyId: req.user.companyId }));
  });

  test('carries who and where, and claims no role', async () => {
    const payload = jwt.verify(await session({ companyId: 'c1', userId: 'cashier' }), 'test-jwt-secret');
    expect(payload).toMatchObject({ userId: 'cashier', companyId: 'c1', scope: 'ai-asker' });
    expect(payload.role).toBeUndefined();
    expect(payload.exp - payload.iat).toBe(15 * 60);
  });

  test.each([['owner', 200], ['accountant', 200], ['cashier', 403], ['left', 403], ['stranger', 403]])('%s gets %i', async (userId, status) => {
    const response = await read(await session({ companyId: 'c1', userId }));
    expect(response.status).toBe(status);
    if (status === 200) expect(response.body).toEqual({ by: userId, companyId: 'c1' });
  });
});
