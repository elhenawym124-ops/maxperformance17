/** Coupons and affiliate payouts need a manager role or the matching permission. */
const express = require('express');
const request = require('supertest');

const mockOk = (_req, res) => res.json({ success: true });
const mockController = () => new Proxy({}, { get: () => mockOk });
jest.mock('../../controller/couponsController', () => mockController());
jest.mock('../../controller/companyConnectionController', () => mockController());
jest.mock('../../middleware/checkAppAccess', () => ({ checkAppAccess: () => (_req, _res, next) => next() }));
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => ({}), safeQuery: (fn) => fn() }));
jest.mock('../../utils/verifyToken', () => {
  const actual = jest.requireActual('../../utils/verifyToken');
  const authenticateToken = (req, _res, next) => {
    req.user = {
      id: 'u1', companyId: 'c1', role: req.headers['x-role'],
      userPermissions: (req.headers['x-perms'] || '').split(',').filter(Boolean),
    };
    next();
  };
  return Object.assign(authenticateToken, actual, { authenticateToken, requireCompanyAccess: (_req, _res, next) => next() });
});

const app = express();
app.use(express.json());
app.use('/coupons', require('../../routes/couponsRoutes'));
app.use('/connections', require('../../routes/companyConnectionRoutes'));
const send = (method, url, role, perms = '') => request(app)[method](url).set('x-role', role).set('x-perms', perms).send({});

const couponWrites = [['post', '/coupons'], ['post', '/coupons/bulk/generate'], ['put', '/coupons/1'], ['delete', '/coupons/1']];
const payoutWrites = [['post', '/connections/1/provider/payouts/2/record'], ['post', '/connections/1/provider/payouts/2/cancel']];

test.each([...couponWrites, ...payoutWrites])('an ordinary employee cannot %s %s, a manager can', async (method, url) => {
  expect((await send(method, url, 'AGENT')).status).toBe(403);
  expect((await send(method, url, 'OWNER')).status).toBe(200);
  expect((await send(method, url, 'MANAGER')).status).toBe(200);
});

test('a marketer with the coupons permission can manage coupons but not payouts', async () => {
  expect((await send('post', '/coupons', 'AGENT', 'marketing.coupons')).status).toBe(200);
  expect((await send('post', payoutWrites[0][1], 'AGENT', 'marketing.coupons')).status).toBe(403);
});

test('both identities of the AI service can still create coupons', async () => {
  const { BRIDGE_PERMISSION_KEYS } = require('../../services/aiBridgeIdentity');

  expect((await send('post', '/coupons', 'AI_SERVICE')).status).toBe(200);
  expect((await send('post', '/coupons', 'AGENT', BRIDGE_PERMISSION_KEYS.join())).status).toBe(200);
});

test('checking and applying a coupon at checkout stays open to employees', async () => {
  expect((await send('post', '/coupons/validate', 'AGENT')).status).toBe(200);
  expect((await send('post', '/coupons/apply', 'AGENT')).status).toBe(200);
  expect((await send('get', '/coupons', 'AGENT')).status).toBe(200);
});
