// The Company row holds the Turbo, Bosta and Facebook keys. No response may carry them, and people outside
// the company team must not read the company at all.
// Uses the real token and permission checks; only the database is mocked.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-company-secrets-0123456789';

const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const SECRETS = {
  facebookUserAccessToken: 'fake-1',
  facebookPixelAccessToken: 'fake-2',
  facebookAdsAccessToken: 'fake-3',
  facebookAppKey: 'fake-4',
  fbAppKey: 'fake-5',
  turboApiKey: 'fake-6',
  turboWebhookToken: 'fake-7',
  bostaApiKey: 'fake-8',
  bostaWebhookToken: 'fake-9',
};
const COMPANY = {
  id: 'c1',
  name: 'Store',
  slug: 'store',
  email: 'store@example.test',
  currency: 'SAR',
  customDomain: 'store.example.test',
  sidebarLayout: 'classic',
  settings: '{"dateFormat":"DD/MM/YYYY"}',
  turboEnabled: true,
  createdAt: new Date(),
  ...SECRETS,
};
const ORDER = { id: 'o1', orderNumber: 'ORD-1', companyId: 'c1', status: 'CONFIRMED', company: { id: 'c1', turboEnabled: true, turboApiKey: SECRETS.turboApiKey } };

// Answers a query the way Prisma does: the whole row, or only the selected columns.
const mockCompanyRow = async ({ select } = {}) =>
  select
    ? Object.fromEntries(Object.keys(select).map((key) => [key, COMPANY[key] ?? null]))
    : { ...COMPANY, users: [{ id: 'staff', email: 'staff@example.test' }], _count: {} };

// Any table or method the routes touch exists and finds nothing, unless a test says otherwise.
const mockTables = {};
const mockTable = (name) => (mockTables[name] ||= new Proxy({}, {
  get: (methods, method) => (methods[method] ||= jest.fn(async () => (
    ['findMany', 'groupBy'].includes(method) ? [] : ['count', 'updateMany', 'deleteMany'].includes(method) ? 0
      : method === 'aggregate' ? { _sum: {}, _count: {} } : null
  ))),
}));
const mockPrisma = new Proxy({}, {
  get: (_t, name) => {
    if (typeof name !== 'string' || name === 'then') return undefined;
    if (name === '$transaction') return async (arg) => (typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg));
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
const orderService = require('../../services/orderService');

const app = express();
app.use(express.json());
app.use('/companies', require('../../routes/companyRoutes'));
app.use('/admin/companies', require('../../routes/adminCompanyRoutes'));
app.use('/orders-new', require('../../routes/orders'));
app.use('/order-workflow', require('../../routes/orderWorkflowRoutes'));

const token = (claims) => `Bearer ${jwt.sign(claims, getJwtSecret())}`;
const USERS = {
  staff: { role: 'AGENT', companyId: 'c1' },
  otherStaff: { role: 'AGENT', companyId: 'c2' },
  owner: { role: 'OWNER', companyId: 'c1' },
  admin: { role: 'SUPER_ADMIN', companyId: 'c1' },
  merchant: { role: 'MERCHANT', companyId: 'c1' },
  affiliate: { role: 'AFFILIATE', companyId: 'c1' },
  shipper: { role: 'SHIPPING_CLIENT', companyId: 'c1' },
};
const as = {
  customer: token({ role: 'CUSTOMER', userId: 'cu1', customerId: 'cu1', companyId: 'c1' }),
  courier: token({ role: 'COURIER', id: 'k1', userId: 'k1', courierId: 'k1', companyId: 'c1', pinVerified: true }),
  student: token({ role: 'STUDENT', id: 'student_010', userId: 'student_010', studentPhone: '010', companyId: 'c1' }),
  ...Object.fromEntries(Object.entries(USERS).map(([id, u]) => [id, token({ userId: id, role: u.role, companyId: u.companyId })])),
};
const call = (method, path, who, body) => request(app)[method](path).set('Authorization', as[who]).send(body);
const expectNoSecrets = (res) => {
  const text = JSON.stringify(res.body);
  for (const value of Object.values(SECRETS)) expect(text).not.toContain(value);
};

beforeAll(() => ['log', 'warn', 'error', 'debug'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {})));
beforeEach(() => {
  Object.keys(mockTables).forEach((name) => delete mockTables[name]);
  mockPrisma.customer.findFirst.mockResolvedValue({ id: 'cu1', firstName: 'x', companyId: 'c1' });
  mockPrisma.courier.findFirst.mockResolvedValue({ id: 'k1', name: 'x', companyId: 'c1', isActive: true });
  mockPrisma.user.findUnique.mockImplementation(async ({ where }) => (USERS[where.id] ? { id: where.id, isActive: true, ...USERS[where.id] } : null));
  mockPrisma.userCompany.count.mockImplementation(async ({ where }) => (USERS[where.userId] ? 1 : 0));
  mockPrisma.userCompany.findUnique.mockImplementation(async ({ where: { userId_companyId: key } }) => {
    const user = USERS[key.userId];
    if (!user || user.companyId !== key.companyId) return null;
    const granted = user.role === 'AGENT' ? ['orders.view', 'orders.status.change'] : [];
    return { role: user.role, isActive: true, roleId: 'r1', roleRef: { key: user.role, permissions: granted.map((k) => ({ permission: { key: k } })) } };
  });
  mockPrisma.company.findUnique.mockImplementation(mockCompanyRow);
  mockPrisma.company.update.mockImplementation(mockCompanyRow);
  mockPrisma.company.findMany.mockImplementation(async (args) => [await mockCompanyRow(args)]);
});

describe('GET /companies/:id', () => {
  test.each(['customer', 'courier', 'student', 'shipper'])('refuses a %s token', async (who) => {
    const res = await call('get', '/companies/c1', who);
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('example.test');
    expectNoSecrets(res);
  });

  test.each(['merchant', 'affiliate'])('gives a %s only the currency their prices are in', async (who) => {
    const res = await call('get', '/companies/c1', who);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: 'c1', name: 'Store', currency: 'SAR' });
  });

  test.each(['staff', 'owner', 'admin'])('gives %s what the settings screens read, without the keys', async (who) => {
    const res = await call('get', '/companies/c1', who);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      name: 'Store', slug: 'store', currency: 'SAR', customDomain: 'store.example.test',
      sidebarLayout: 'classic', settings: COMPANY.settings, turboEnabled: true, users: [{ id: 'staff' }],
    });
    expectNoSecrets(res);
  });

  test('refuses staff of another company', async () => {
    expect((await call('get', '/companies/c1', 'otherStaff')).status).toBe(403);
  });
});

describe('other responses that carry the company', () => {
  test.each([
    ['get', '/companies/current', 'staff'],
    ['get', '/companies/c1/info', 'staff'],
    ['put', '/companies/c1', 'owner'],
    ['get', '/companies', 'admin'],
    ['get', '/admin/companies', 'admin'],
    ['get', '/admin/companies/c1', 'admin'],
    ['put', '/admin/companies/c1', 'admin'],
  ])('%s %s has no keys for %s', async (method, path, who) => {
    const res = await call(method, path, who, method === 'put' ? { phone: '0100' } : undefined);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).toContain('Store');
    expectNoSecrets(res);
  });
});

describe('order status changes', () => {
  beforeEach(() => {
    jest.spyOn(orderService, 'updateOrderStatus').mockResolvedValue(ORDER);
    jest.spyOn(orderService, 'confirmOrder').mockResolvedValue(ORDER);
    mockPrisma.order.findFirst.mockResolvedValue(ORDER);
    mockPrisma.order.findUnique.mockResolvedValue(ORDER);
    mockPrisma.orderStatusDefinition.findUnique.mockResolvedValue({ code: 'CONFIRMED', companyId: 'c1' });
  });
  afterEach(() => jest.restoreAllMocks());

  test.each([
    ['patch', '/orders-new/ORD-1/status', { status: 'CONFIRMED' }],
    ['post', '/orders-new/ORD-1/confirm', {}],
    ['post', '/orders-new/ORD-1/cancel', { reason: 'x' }],
    ['post', '/order-workflow/change-status', { orderId: 'o1', statusId: 'CONFIRMED' }],
  ])('%s %s returns the order without the Turbo key', async (method, path, body) => {
    const res = await call(method, path, 'staff', body);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ orderNumber: 'ORD-1', company: { id: 'c1', turboEnabled: true } });
    expectNoSecrets(res);
  });
});
