// A deposit marked as paid lowers what the courier collects, so nobody may forge one.
// Uses the real token and permission checks; only the database, Kashier and order status are mocked.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-cod-deposit-forgery-0123456789';

const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const mockPrisma = {
  order: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
  orderDepositProof: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
  storefrontSettings: { update: jest.fn() },
  customer: { findFirst: jest.fn() },
  courier: { findFirst: jest.fn() },
  user: { findUnique: jest.fn() },
  userCompany: { findUnique: jest.fn(), findFirst: jest.fn() },
  company: { findUnique: jest.fn(), findFirst: jest.fn() },
  $transaction: jest.fn((fn) => fn(mockPrisma)),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (fn) => fn(),
  safeQuery: (fn) => fn(),
}));
jest.mock('../../services/kashierService', () => ({ createPaymentSession: jest.fn(), getSessionStatus: jest.fn() }));
jest.mock('../../services/orderService', () => ({ updateOrderStatus: jest.fn() }));

const { getJwtSecret } = require('../../utils/jwtSecret');
const KashierService = require('../../services/kashierService');
const orderService = require('../../services/orderService');

const app = express();
app.use(express.json());
app.use('/api/v1/payment', require('../../routes/codDepositRoutes'));

const BASE = '/api/v1/payment/cod-deposit';
const ORDER = { id: 'o1', companyId: 'c1', orderNumber: 'ORD-1', total: 770, codDepositAmount: 200, codDepositPaid: false, codDepositSessionId: 'sess1', metadata: '{}' };
const token = (claims) => `Bearer ${jwt.sign(claims, getJwtSecret())}`;
const staff = (companyId = 'c1') => token({ userId: 'u1', companyId });
let permissions;

const markedPaid = () => mockPrisma.order.update.mock.calls.some(([a]) => a.data.codDepositPaid === true);
const nothingChanged = () => {
  expect(mockPrisma.order.update).not.toHaveBeenCalled();
  expect(mockPrisma.orderDepositProof.update).not.toHaveBeenCalled();
  expect(mockPrisma.storefrontSettings.update).not.toHaveBeenCalled();
  expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
};

beforeEach(() => {
  jest.clearAllMocks();
  permissions = ['orders.view', 'orders.status.change', 'orders.settings.manage'];
  mockPrisma.order.findUnique.mockResolvedValue(ORDER);
  mockPrisma.order.findFirst.mockImplementation(async ({ where }) => (where.codDepositSessionId === ORDER.codDepositSessionId ? ORDER : null));
  mockPrisma.orderDepositProof.findUnique.mockResolvedValue({ id: 'p1', orderId: 'o1', amount: 200, status: 'PENDING', order: ORDER });
  mockPrisma.orderDepositProof.findMany.mockResolvedValue([]);
  mockPrisma.customer.findFirst.mockResolvedValue({ id: 'cu1', firstName: 'x', companyId: 'c1' });
  mockPrisma.courier.findFirst.mockResolvedValue({ id: 'k1', name: 'x', companyId: 'c1', isActive: true });
  mockPrisma.user.findUnique.mockImplementation(async ({ where }) => (where.id === 'u1' ? { id: 'u1', role: 'AGENT', companyId: 'c1', isActive: true } : null));
  mockPrisma.userCompany.findUnique.mockImplementation(async () => ({
    role: 'AGENT', isActive: true, roleId: 'r1',
    roleRef: { key: 'AGENT', permissions: permissions.map((key) => ({ permission: { key } })) },
  }));
  mockPrisma.company.findUnique.mockResolvedValue({ id: 'c1', isActive: true });
  mockPrisma.company.findFirst.mockResolvedValue({ id: 'c1', isActive: true });
});

const PROTECTED = [
  ['approve a proof', 'put', '/proof/p1/verify'],
  ['reject a proof', 'put', '/proof/p1/reject'],
  ['change deposit settings', 'put', '/settings'],
  ['list proofs', 'get', '/proof/o1'],
];

describe.each(PROTECTED)('%s', (_name, method, path) => {
  const call = (auth) => {
    const req = request(app)[method](`${BASE}${path}?companyId=c1`).set('x-company-id', 'c1');
    if (auth) req.set('Authorization', auth);
    return method === 'put' ? req.send({ enabled: true, type: 'FIXED', value: 770 }) : req;
  };

  test('refuses a request with no login', async () => {
    expect((await call()).status).toBe(401);
    nothingChanged();
  });
  test('refuses a customer token', async () => {
    expect((await call(token({ role: 'CUSTOMER', userId: 'cu1', customerId: 'cu1', companyId: 'c1' }))).status).toBe(403);
    nothingChanged();
  });
  test('refuses a courier token', async () => {
    expect((await call(token({ role: 'COURIER', userId: 'k1', courierId: 'k1', companyId: 'c1' }))).status).toBe(403);
    nothingChanged();
  });
  test('refuses staff without the permission', async () => {
    permissions = ['dashboard.view'];
    expect((await call(staff())).status).toBe(403);
    nothingChanged();
  });
  test('allows staff with the permission', async () => {
    expect((await call(staff())).status).toBe(200);
  });
});

test.each(['verify', 'reject'])('staff of another company cannot %s this order proof', async (action) => {
  mockPrisma.orderDepositProof.findUnique.mockResolvedValue({ id: 'p1', orderId: 'o1', amount: 200, status: 'PENDING', order: { ...ORDER, companyId: 'c2' } });
  const res = await request(app).put(`${BASE}/proof/p1/${action}`).set('Authorization', staff()).send({});
  expect(res.status).toBe(403);
  nothingChanged();
});

test('approving a proof records the deposit and who approved it', async () => {
  await request(app).put(`${BASE}/proof/p1/verify`).set('Authorization', staff()).send({}).expect(200);
  expect(mockPrisma.orderDepositProof.update.mock.calls[0][0].data).toMatchObject({ status: 'VERIFIED', verifiedBy: 'u1' });
  expect(markedPaid()).toBe(true);
});

test('settings are saved for the staff company only', async () => {
  await request(app).put(`${BASE}/settings`).set('Authorization', staff()).send({ enabled: true }).expect(200);
  expect(mockPrisma.storefrontSettings.update).toHaveBeenCalledWith({ where: { companyId: 'c1' }, data: { codDepositEnabled: true } });
});

describe('payment webhook', () => {
  const post = (body) => request(app).post(`${BASE}/webhook`).send(body);
  const paid = { success: true, status: 'SUCCESS', capturedAmount: 200, amount: 200 };

  test('confirms a deposit Kashier says was paid, asking about the stored session', async () => {
    KashierService.getSessionStatus.mockResolvedValue(paid);
    await post({ sessionId: 'sess1', status: 'SUCCESS' }).expect(200);
    expect(KashierService.getSessionStatus).toHaveBeenCalledWith('sess1', 'c1');
    expect(markedPaid()).toBe(true);
  });
  test('reads the session amount when no captured amount is returned', async () => {
    KashierService.getSessionStatus.mockResolvedValue({ success: true, status: 'CAPTURED', amount: '200.00' });
    await post({ sessionId: 'sess1', status: 'SUCCESS' }).expect(200);
    expect(markedPaid()).toBe(true);
  });
  test.each([
    ['still pending', { success: true, status: 'PENDING', capturedAmount: 0 }, 400],
    ['failed', { success: true, status: 'FAILED', amount: 200 }, 400],
    ['paid less than the deposit', { success: true, status: 'SUCCESS', capturedAmount: 1, amount: 200 }, 400],
    ['no amount at all', { success: true, status: 'SUCCESS' }, 400],
    ['Kashier unreachable, so it can be retried', { success: false, error: 'timeout' }, 503],
  ])('does not trust a "SUCCESS" message when the payment is %s', async (_n, live, status) => {
    KashierService.getSessionStatus.mockResolvedValue(live);
    expect((await post({ sessionId: 'sess1', status: 'SUCCESS' })).status).toBe(status);
    nothingChanged();
  });
  test.each([['a filter object', { not: null }], ['a list', ['sess1']]])('rejects %s as the session id', async (_n, sessionId) => {
    KashierService.getSessionStatus.mockResolvedValue(paid);
    await post({ sessionId, status: 'SUCCESS' }).expect(400);
    expect(mockPrisma.order.findFirst).not.toHaveBeenCalled();
    nothingChanged();
  });
  test('a partial session id matches no order', async () => {
    KashierService.getSessionStatus.mockResolvedValue(paid);
    mockPrisma.order.findFirst.mockImplementation(async ({ where }) => (where.metadata || where.codDepositSessionId === 'sess1' ? ORDER : null));
    await post({ sessionId: 's', status: 'SUCCESS' }).expect(200);
    nothingChanged();
  });
  test('a repeated message does not confirm twice', async () => {
    mockPrisma.order.findFirst.mockResolvedValue({ ...ORDER, codDepositPaid: true });
    await post({ sessionId: 'sess1', status: 'SUCCESS' }).expect(200);
    nothingChanged();
  });
});
