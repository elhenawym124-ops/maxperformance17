// Returning orders to preparation: who may, which orders, and through which status.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-preparation-return-0123456789';

const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const mockTables = {};
const mockTable = (name) => (mockTables[name] ||= new Proxy({}, {
  get: (methods, method) => (methods[method] ||= jest.fn(async () => (
    method === 'findMany' ? [] : ['count', 'updateMany', 'deleteMany'].includes(method) ? 0 : null
  ))),
}));
const mockPrisma = new Proxy({}, {
  get: (_t, name) => {
    if (typeof name !== 'string' || name === 'then') return undefined;
    if (name.startsWith('$')) return async () => [];
    return mockTable(name);
  },
});

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  initializeSharedDatabase: async () => mockPrisma,
  executeWithRetry: (fn) => fn(),
  safeQuery: (fn) => fn(),
}));
jest.mock('../../middleware/checkAppAccess', () => ({ checkAppAccess: () => (_req, _res, next) => next() }));
jest.mock('../../services/socketService', () => ({ getIO: () => null }));

const { getJwtSecret } = require('../../utils/jwtSecret');
const mockCheck = jest.fn();
jest.mock('../../services/preparationExitsService', () => ({ checkReturnToPreparation: (...args) => mockCheck(...args) }));
const orderService = require('../../services/orderService');

const app = express();
app.use(express.json());
app.use('/api/v1/orders-new', require('../../routes/orders'));
const auth = `Bearer ${jwt.sign({ userId: 'staff', role: 'AGENT', companyId: 'c1' }, getJwtSecret())}`;
const allow = (...keys) => mockPrisma.userCompany.findUnique.mockResolvedValue({
  role: 'AGENT', isActive: true, roleId: 'r1',
  roleRef: { key: 'AGENT', permissions: keys.map((key) => ({ permission: { key } })) },
});
const send = (body) => request(app).post('/api/v1/orders-new/preparation/exits/return').set('Authorization', auth).send(body);

describe('return to preparation', () => {
  let update;
  beforeAll(() => {
    ['log', 'warn', 'error', 'debug'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'staff', role: 'AGENT', companyId: 'c1', isActive: true });
    mockPrisma.userCompany.count.mockResolvedValue(1);
    update = jest.spyOn(orderService, 'updateOrderStatus');
  });
  beforeEach(() => {
    require('../../services/permissionService').clearCache?.();
    mockCheck.mockReset().mockImplementation(async ({ orderNumbers }) => new Map(orderNumbers.map((n) => [n, null])));
    update.mockReset().mockImplementation(async (orderNumber) => ({ orderNumber, status: 'CONFIRMED' }));
  });

  it('refuses someone who may see orders but not change their status', async () => {
    allow('orders.view');
    expect((await send({ orderNumbers: ['A'] })).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it('confirms the good ones, reports the refused ones and touches nothing else', async () => {
    allow('orders.view', 'orders.status.change');
    mockCheck.mockResolvedValue(new Map([['A', null], ['B', 'حالة الطلب اتغيرت']]));
    const res = await send({ orderNumbers: ['A', 'B', 'A'], reason: ' رجع في كلامه ' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ totalRequested: 2, successCount: 1 });
    expect(res.body.data.results[1]).toEqual({ id: 'B', success: false, error: 'حالة الطلب اتغيرت' });
    expect(update.mock.calls.map((call) => call.slice(0, 4))).toEqual([['A', 'c1', 'CONFIRMED', 'رجع في كلامه']]);
  });

  it('accepts "the customer agreed" for one order only', async () => {
    allow('orders.view', 'orders.status.change');
    await send({ orderNumbers: ['A'], customerAskedConfirmed: true });
    await send({ orderNumbers: ['A', 'B'], customerAskedConfirmed: true });
    expect(mockCheck.mock.calls.map(([args]) => args.customerAskedConfirmed)).toEqual([true, false]);
    expect(mockCheck.mock.calls[0][0].companyId).toBe('c1');
  });

  it('asks for between 1 and 100 orders', async () => {
    allow('orders.view', 'orders.status.change');
    expect((await send({ orderNumbers: [] })).status).toBe(400);
    expect((await send({ orderNumbers: Array.from({ length: 101 }, (_, i) => `N${i}`) })).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});
