// The staff order routers hold every customer's name, phone and address, and can change what a courier
// collects. Store customers, couriers, students and other outsiders must not reach any of them.
// Uses the real token, company and permission checks; only the database is mocked.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-staff-order-routes-0123456789';

const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Any table or method the routes touch exists and finds nothing, unless a test says otherwise.
const mockTables = {};
const mockTable = (name) => (mockTables[name] ||= new Proxy({}, {
  get: (methods, method) => (methods[method] ||= jest.fn(async () => (
    method === 'findMany' ? [] : ['count', 'updateMany', 'deleteMany'].includes(method) ? 0 : null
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
jest.mock('../../services/cashbackService', () => ({ applyCashbackForPaidOrder: jest.fn() }));
jest.mock('../../services/academyService', () => ({ processOrderAutoEnrollment: jest.fn(async () => null) }));

const { getJwtSecret } = require('../../utils/jwtSecret');

const ROUTERS = {
  '/api/v1/orders-new': require('../../routes/orders'),
  '/api/v1/orders': require('../../routes/orderRoutes'),
  '/api/v1/orders-enhanced': require('../../routes/enhancedOrders'),
};

// With an x-probe header the last handler only answers 299, so "who gets through to this route" can be
// asked of every route without running it.
const routes = [];
const seen = new Set();
Object.entries(ROUTERS).forEach(([base, router]) => {
  router.stack.filter((layer) => layer.route).forEach(({ route }) => {
    const last = route.stack[route.stack.length - 1];
    const run = last.handle;
    if (!seen.has(route)) {
      seen.add(route);
      // GET /orders/export hands over to the orders router, which has its own checks.
      if (!run.stack) last.handle = (req, res, next) => (req.headers['x-probe'] ? res.status(299).end() : run(req, res, next));
    }
    Object.keys(route.methods).forEach((method) => routes.push([method, `${base}${route.path.replace(/:\w+/g, 'x1')}`]));
  });
});

const app = express();
app.use(express.json());
Object.entries(ROUTERS).forEach(([base, router]) => app.use(base, router));

const token = (claims) => `Bearer ${jwt.sign(claims, getJwtSecret())}`;
const USERS = {
  staff: { role: 'AGENT', companyId: 'c1' },
  otherStaff: { role: 'AGENT', companyId: 'c2' },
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
const call = (method, path, auth, headers = {}) => request(app)[method](path).set('Authorization', auth).set(headers);
const reachedBy = async (auth, headers = {}) => {
  const reached = [];
  for (const [method, path] of routes) {
    const res = await call(method, path, auth, { 'x-probe': '1', ...headers });
    if (res.status === 299) reached.push(`${method.toUpperCase()} ${path}`);
  }
  return reached;
};

const STAFF = ['orders.view', 'orders.status.change'];
const ORDER = { id: 'o1', companyId: 'c1', orderNumber: 'ORD-1', status: 'PENDING', paymentStatus: 'PENDING', total: 770, customerPhone: '01000000001', metadata: '{}' };
let permissions;

beforeAll(() => ['log', 'warn', 'error', 'debug'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {})));
beforeEach(() => {
  Object.keys(mockTables).forEach((name) => delete mockTables[name]);
  permissions = STAFF;
  mockPrisma.customer.findFirst.mockResolvedValue({ id: 'cu1', firstName: 'x', companyId: 'c1' });
  mockPrisma.courier.findFirst.mockResolvedValue({ id: 'k1', name: 'x', companyId: 'c1', isActive: true });
  mockPrisma.user.findUnique.mockImplementation(async ({ where }) => (USERS[where.id] ? { id: where.id, isActive: true, ...USERS[where.id] } : null));
  mockPrisma.userCompany.count.mockImplementation(async ({ where }) => (USERS[where.userId] && where.userId !== 'shipper' ? 1 : 0));
  mockPrisma.userCompany.findUnique.mockImplementation(async ({ where: { userId_companyId: key } }) => {
    const user = USERS[key.userId];
    if (!user || user.companyId !== key.companyId || user.role === 'SHIPPING_CLIENT') return null;
    const granted = user.role === 'AGENT' ? permissions : [];
    return { role: user.role, isActive: true, roleId: 'r1', roleRef: { key: user.role, permissions: granted.map((k) => ({ permission: { key: k } })) } };
  });
  mockPrisma.order.findFirst.mockImplementation(async ({ where }) => {
    const companyId = where.companyId || where.OR?.[0]?.companyId;
    return companyId === 'c1' ? ORDER : null;
  });
  mockPrisma.order.findMany.mockImplementation(async ({ where }) => (where.companyId === 'c1' ? [ORDER] : []));
  mockPrisma.order.update.mockResolvedValue(ORDER);
  mockPrisma.companyApp.findMany.mockResolvedValue([{ status: 'ACTIVE' }]); // manual orders are switched on
});

const PAY = '/api/v1/orders-new/simple/ORD-1/payment-status';
const pay = (auth, path = PAY) => call('post', path, auth).send({ paymentStatus: 'PAID' });
const nothingChanged = () => expect(mockPrisma.order.update).not.toHaveBeenCalled();

describe('people outside the company team', () => {
  test.each(['customer', 'courier', 'student', 'shipper'])('a %s token gets into no staff order route', async (who) => {
    expect(await reachedBy(as[who])).toEqual([]);
  });

  test('a shipping client cannot get in by naming another company', async () => {
    expect(await reachedBy(as.shipper, { 'x-company-id': 'c2' })).toEqual([]);
  });

  test('an affiliate only opens the manual order page and submits it', async () => {
    expect(await reachedBy(as.affiliate)).toEqual([
      'GET /api/v1/orders-new/simple/new-count', // always answers 0 for affiliates
      'GET /api/v1/orders-enhanced/manual-access',
      'POST /api/v1/orders-enhanced/',
    ]);
  });

  test('an affiliate cannot submit an order that is already paid', async () => {
    mockPrisma.affiliate.findFirst.mockResolvedValue({ id: 'a1', companyId: 'c1', status: 'ACTIVE', canCreateOrdersForOthers: true });
    const create = jest.spyOn(require('../../services/enhancedOrderService').prototype, 'createEnhancedOrder').mockResolvedValue({ success: false });
    await call('post', '/api/v1/orders-enhanced', as.affiliate).send({ customerPhone: '01000000002', paymentStatus: 'COMPLETED', products: [{ productName: 'x', price: 1 }] });
    expect(create.mock.calls[0][0]).toMatchObject({ affiliateId: 'a1', paymentStatus: 'PENDING' });
    create.mockRestore();
  });

  test('a merchant only gets the order routes scoped to them', async () => {
    mockPrisma.order.count.mockResolvedValue(7);
    expect((await reachedBy(as.merchant)).sort()).toEqual([
      'GET /api/v1/orders-new/simple',
      'GET /api/v1/orders-new/simple/new-count', // answers 0, checked below
      'GET /api/v1/orders-new/simple/x1',
      'POST /api/v1/orders-new/simple/x1/viewed',
    ]);
    expect((await call('get', '/api/v1/orders-new/simple/new-count', as.merchant)).body.data.count).toBe(0);
  });

  test('an affiliate cannot get in with a scoped API key', async () => {
    mockPrisma.userApiKey.findUnique.mockResolvedValue({ id: 'key2', userId: 'affiliate', companyId: 'c1', isActive: true, permissionMode: 'SCOPED', scopes: [], allowedIps: [] });
    mockPrisma.userApiKey.update.mockResolvedValue({});
    const res = await call('get', '/api/v1/orders-enhanced', `Bearer mxp_usr_${'b'.repeat(48)}`);
    expect(res.status).toBe(403);
  });

  test.each(['customer', 'courier', 'student', 'shipper', 'merchant', 'affiliate'])('a %s token reads no order and changes none', async (who) => {
    for (const path of ['/api/v1/orders-new/simple/new-list', '/api/v1/orders', '/api/v1/orders/ORD-1', '/api/v1/orders-enhanced', '/api/v1/orders-enhanced?export=true']) {
      const res = await call('get', path, as[who]);
      expect([path, res.status]).toEqual([path, 403]);
      expect(res.text).not.toContain(ORDER.customerPhone);
    }
    expect((await call('patch', '/api/v1/orders-enhanced/o1/status', as[who]).send({ status: 'DELIVERED' })).status).toBe(403);
    expect((await pay(as[who])).status).toBe(403);
    nothingChanged();
  });
});

describe('changing what is in an order', () => {
  const EDITS = ['PUT /api/v1/orders-new/simple/x1', 'PUT /api/v1/orders-new/simple/x1/items'];
  const edits = async () => (await reachedBy(as.staff)).filter((route) => EDITS.includes(route)).sort();

  test.each([['orders.edit'], ['orders.status.change'], ['orders.create']])('staff with %s can', async (permission) => {
    permissions = ['orders.view', permission];
    expect(await edits()).toEqual(EDITS);
  });

  test('staff who only look at orders cannot', async () => {
    permissions = ['orders.view'];
    expect(await edits()).toEqual([]);
  });
});

describe('marking an order as paid', () => {
  test.each([['orders.status.change'], ['orders.edit']])('staff with %s can', async (permission) => {
    permissions = ['orders.view', permission];
    expect((await pay(as.staff)).status).toBe(200);
    expect(mockPrisma.order.update.mock.calls[0][0].data.paymentStatus).toBe('COMPLETED');
  });

  test.each([['no permission', []], ['only orders.view', ['orders.view']]])('staff with %s cannot', async (_n, granted) => {
    permissions = granted;
    expect((await pay(as.staff)).status).toBe(403);
    expect((await call('post', '/api/v1/orders-new/simple/ORD-1/wallet-proof/verify', as.staff).send({ action: 'VERIFY' })).status).toBe(403);
    nothingChanged();
  });

  test('staff of another company cannot', async () => {
    expect((await pay(as.otherStaff)).status).toBe(404);
    expect((await call('post', PAY, as.otherStaff, { 'x-company-id': 'c1' }).send({ paymentStatus: 'PAID' })).status).toBe(403);
    expect((await pay(as.otherStaff, `${PAY}?companyId=c1`)).status).toBe(403);
    nothingChanged();
  });

  // The role, the permission and the order all belong to the company in ?companyId, never to a mix of two.
  const memberOfTwo = (roleInC1, roleInC2) => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'dual', isActive: true, role: roleInC1, companyId: 'c1' });
    mockPrisma.userCompany.findUnique.mockImplementation(async ({ where: { userId_companyId: { companyId } } }) => {
      const role = companyId === 'c1' ? roleInC1 : roleInC2;
      return { isActive: true, roleId: 'r1', role, roleRef: { key: role, permissions: companyId === 'c1' ? [] : STAFF.map((key) => ({ permission: { key } })) } };
    });
    return token({ userId: 'dual', companyId: 'c1' });
  };

  test.each([['an affiliate', 'AFFILIATE'], ['staff without permission', 'AGENT']])('%s cannot by naming a company they own', async (_n, roleInC1) => {
    const auth = memberOfTwo(roleInC1, 'OWNER');
    expect((await pay(auth)).status).toBe(403);
    expect((await pay(auth, `${PAY}?companyId=c2`)).status).toBe(404); // looked for in c2, where they may
    nothingChanged();
  });

  test('an affiliate cannot get in from another company where they are staff', async () => {
    const auth = memberOfTwo('AGENT', 'AFFILIATE');
    expect((await call('get', '/api/v1/orders-new/simple/new-list?companyId=c2', auth)).status).toBe(403);
    expect((await pay(auth, `${PAY}?companyId=c2`)).status).toBe(403);
    nothingChanged();
  });

  test('the AI service still can', async () => {
    process.env.AI_SERVICE_TOKEN = 'ai-service-token-for-tests';
    const res = await call('post', PAY, 'Bearer ai-service-token-for-tests').send({ paymentStatus: 'REFUNDED', companyId: 'c1' });
    delete process.env.AI_SERVICE_TOKEN;
    expect(res.status).toBe(200);
  });

  test('an employee API key follows the permissions of its owner', async () => {
    mockPrisma.userApiKey.findUnique.mockResolvedValue({ id: 'key1', userId: 'staff', companyId: 'c1', isActive: true, permissionMode: 'INHERIT_ALL', scopes: [], allowedIps: [] });
    mockPrisma.userApiKey.update.mockResolvedValue({});
    const key = `Bearer mxp_usr_${'a'.repeat(48)}`;
    expect((await pay(key)).status).toBe(200);
    permissions = ['orders.view'];
    expect((await pay(key)).status).toBe(403);
  });
});

test('staff keep the routes the dashboard uses', async () => {
  expect(await reachedBy(as.staff)).toEqual(expect.arrayContaining([
    'GET /api/v1/orders-new/simple', 'GET /api/v1/orders-new/simple/new-count', 'POST /api/v1/orders-new/simple/x1/payment-status',
    'POST /api/v1/orders-new/simple/x1/wallet-proof/verify', 'GET /api/v1/orders/', 'GET /api/v1/orders/x1', 'PATCH /api/v1/orders/x1/status',
    'GET /api/v1/orders-enhanced/', 'POST /api/v1/orders-enhanced/', 'GET /api/v1/orders-enhanced/x1', 'PATCH /api/v1/orders-enhanced/x1/status',
  ]));
});
