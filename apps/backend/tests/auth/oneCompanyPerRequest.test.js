// verifyToken decides which company a request works in and with which rights. The company that was checked
// must be the company the handler works in, and nobody may end up with more than their token or key gives.
// Real tokens, real middleware and the real orders router; only the database is mocked.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-one-company-per-request-0123456789';

const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Any table or method the routes touch exists and finds nothing, unless a test says otherwise.
const mockTables = {};
const mockTable = (name) => (mockTables[name] ||= new Proxy({}, {
  get: (methods, method) => (methods[method] ||= jest.fn(async () => (
    method === 'findMany' ? [] : method === 'count' ? 0 : ['updateMany', 'deleteMany'].includes(method) ? { count: 0 } : null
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

const { authenticateToken, requireCompanyAccess } = require('../../utils/verifyToken');
const { getJwtSecret } = require('../../utils/jwtSecret');
const tenantContext = require('../../services/tenantContext');

const whoAmI = (req, res) => res.json({
  companyId: req.user.companyId, role: req.user.role, permissions: req.user.userPermissions, tenant: tenantContext.getCompanyId(),
});
const app = express();
app.use(express.json());
app.all('/auth', authenticateToken, whoAmI);
app.all('/access', authenticateToken, requireCompanyAccess, whoAmI);
app.all('/access-then-auth', authenticateToken, requireCompanyAccess, authenticateToken, whoAmI);
// Outside roles only reach their own prefix.
app.all('/shipping-client/auth', authenticateToken, whoAmI);
app.all('/shipping-client/access', authenticateToken, requireCompanyAccess, whoAmI);
app.all('/shipping-client/access-then-auth', authenticateToken, requireCompanyAccess, authenticateToken, whoAmI);
app.use('/orders', require('../../routes/orders'));
// Mounted behind the global guard, as in server.js.
const { globalAuthentication, globalCompanyIsolation } = require('../../middleware/globalSecurity');
app.use(globalAuthentication, globalCompanyIsolation);
app.use('/api/v1/settings', require('../../routes/settingsRoutes'));

// c1 is the company in every token, c2 is another company.
const USERS = {
  shipper: { role: 'SHIPPING_CLIENT', companyId: 'c1' },
  owner: { role: 'OWNER', companyId: 'c1' },
  staff: { role: 'AGENT', companyId: 'c1' },
  legacy: { role: 'OWNER', companyId: 'c1' }, // no membership row
  admin: { role: 'SUPER_ADMIN', companyId: 'c1' },
  loner: { role: 'COMPANY_ADMIN', companyId: null }, // belongs to no company
};
let memberships; // `${user}:${company}` -> { role, permissions }
const token = (userId, claims = {}) => `Bearer ${jwt.sign({ userId, role: USERS[userId].role, companyId: 'c1', ...claims }, getJwtSecret())}`;
const call = (method, path, auth, headers = {}) => request(app)[method](path).set('Authorization', auth).set(headers);
const useKey = (key) => {
  mockPrisma.userApiKey.findUnique.mockResolvedValue({ id: `key-${key.userId}`, companyId: 'c1', isActive: true, allowedIps: [], scopes: [], ...key });
  mockPrisma.userApiKey.update.mockResolvedValue({});
  return `Bearer mxp_usr_${'a'.repeat(48)}`;
};
const companiesAsked = (method) => [...new Set(method.mock.calls.map(([args]) => args.where.companyId))];

beforeAll(() => ['log', 'warn', 'error', 'debug'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {})));
beforeEach(() => {
  Object.keys(mockTables).forEach((name) => delete mockTables[name]);
  memberships = {
    'owner:c1': { role: 'OWNER', permissions: ['orders.view', 'orders.status.change', 'products.view'] },
    'staff:c1': { role: 'AGENT', permissions: ['orders.view', 'products.view'] },
  };
  const row = (key, companyId) => memberships[key] && {
    companyId, isActive: true, roleId: 'r1', role: memberships[key].role,
    roleRef: { key: memberships[key].role, permissions: memberships[key].permissions.map((k) => ({ permission: { key: k } })) },
  };
  mockPrisma.user.findUnique.mockImplementation(async ({ where: { id } }) => (USERS[id] ? { id, isActive: true, ...USERS[id] } : null));
  mockPrisma.userCompany.findUnique.mockImplementation(async ({ where: { userId_companyId: k } }) => row(`${k.userId}:${k.companyId}`, k.companyId) || null);
  mockPrisma.userCompany.count.mockImplementation(async ({ where }) => Object.keys(memberships).filter((k) => k.startsWith(`${where.userId}:`)).length);
  mockPrisma.userCompany.findMany.mockImplementation(async ({ where }) => ['c1', 'c2']
    .filter((c) => !where.companyId || where.companyId.in.includes(c)).map((c) => row(`${where.userId}:${c}`, c)).filter(Boolean));
});

describe('a shipping client works in the company of their account only', () => {
  test.each(['/shipping-client/auth', '/shipping-client/access', '/shipping-client/access-then-auth'])('naming another company in the header changes nothing on %s', async (path) => {
    const res = await call('get', path, token('shipper'), { 'x-company-id': 'c2' });
    expect(res.body).toMatchObject({ companyId: 'c1', tenant: 'c1', role: 'SHIPPING_CLIENT' });
  });

  test('nor does a company in the token, the query or the body', async () => {
    expect((await call('get', '/shipping-client/auth', token('shipper', { companyId: 'c2' }))).body.companyId).toBe('c1');
    expect((await call('get', '/shipping-client/auth?companyId=c2', token('shipper', { companyId: undefined }))).body.companyId).toBe('c1');
    expect((await call('post', '/shipping-client/auth', token('shipper', { companyId: undefined })).send({ companyId: 'c2' })).body.companyId).toBe('c1');
  });

  test('an old staff membership row does not turn them into staff', async () => {
    memberships['shipper:c1'] = { role: 'AGENT', permissions: [] };
    memberships['shipper:c2'] = { role: 'AGENT', permissions: [] };
    expect((await call('get', '/shipping-client/access', token('shipper'))).body.role).toBe('SHIPPING_CLIENT');
    expect((await call('get', '/shipping-client/access?companyId=c2', token('shipper'))).status).toBe(403);
  });
});

describe('a scoped API key keeps only its chosen permissions', () => {
  test.each(['owner', 'staff'])('when it belongs to %s', async (userId) => {
    const key = useKey({ userId, permissionMode: 'SCOPED', scopes: ['products.view'] });
    for (const path of ['/auth', '/access', '/access-then-auth']) {
      expect((await call('get', path, key)).body).toMatchObject({ companyId: 'c1', role: 'SCOPED_API_KEY', permissions: ['products.view'] });
    }
  });

  test('so products.view cannot list orders or mark one as paid', async () => {
    const key = useKey({ userId: 'owner', permissionMode: 'SCOPED', scopes: ['products.view'] });
    mockPrisma.order.findFirst.mockResolvedValue({ id: 'o1', companyId: 'c1', orderNumber: 'ORD-1', paymentStatus: 'PENDING', total: 770, metadata: '{}' });
    expect((await call('get', '/orders/simple/new-list', key)).status).toBe(403);
    expect((await call('post', '/orders/simple/ORD-1/payment-status', key).send({ paymentStatus: 'PAID' })).status).toBe(403);
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
  });

  test('and orders.view can still list them', async () => {
    const key = useKey({ userId: 'owner', permissionMode: 'SCOPED', scopes: ['orders.view'] });
    expect((await call('get', '/orders/simple/new-list', key)).status).toBe(200);
    expect(companiesAsked(mockPrisma.order.findMany)).toEqual(['c1']);
  });

  test('a key that inherits everything still follows its owner', async () => {
    expect((await call('get', '/access', useKey({ userId: 'owner', permissionMode: 'INHERIT_ALL' }))).body.role).toBe('OWNER');
    const key = useKey({ userId: 'staff', permissionMode: 'INHERIT_ALL' });
    expect((await call('get', '/access', key)).body).toMatchObject({ role: 'AGENT', permissions: ['orders.view', 'products.view'] });
    memberships['staff:c1'].permissions = ['products.view'];
    expect((await call('get', '/orders/simple/new-list', key)).status).toBe(403);
  });

  test('no key works in another company of its owner', async () => {
    memberships['owner:c2'] = memberships['owner:c1'];
    for (const permissionMode of ['SCOPED', 'INHERIT_ALL']) {
      expect((await call('get', '/access?companyId=c2', useKey({ userId: 'owner', permissionMode, scopes: ['orders.view'] }))).status).toBe(403);
    }
  });
});

describe('the company that was checked is the company the handler works in', () => {
  // No order permission in c1, the company of the token, and owner of c2.
  beforeEach(() => {
    memberships['staff:c1'].permissions = [];
    memberships['staff:c2'] = { role: 'OWNER', permissions: ['orders.view'] };
  });

  test('reading', async () => {
    const res = await call('get', '/orders/simple/new-list?companyId=c2', token('staff'));
    expect(res.status).toBe(200);
    expect(companiesAsked(mockPrisma.order.findMany)).toEqual(['c2']);
    expect(companiesAsked(mockPrisma.guestOrder.findMany)).toEqual(['c2']);
  });

  test.each([['query', '?companyId=c2', {}], ['body', '', { companyId: 'c2' }]])('writing, with the company in the %s', async (_n, query, body) => {
    const res = await call('post', `/orders/simple/mark-all-viewed${query}`, token('staff')).send(body);
    expect(res.status).toBe(200);
    expect(companiesAsked(mockPrisma.order.updateMany)).toEqual(['c2']);
  });

  test('the role and permissions are those of the same company', async () => {
    expect((await call('get', '/access-then-auth?companyId=c2', token('staff'))).body).toEqual({ companyId: 'c2', tenant: 'c2', role: 'OWNER', permissions: ['orders.view'] });
    expect((await call('get', '/access-then-auth', token('staff'))).body).toEqual({ companyId: 'c1', tenant: 'c1', role: 'AGENT', permissions: [] });
  });

  test('without permission in either company there is nothing to read', async () => {
    memberships['staff:c2'] = { role: 'AGENT', permissions: [] };
    for (const query of ['', '?companyId=c1', '?companyId=c2', '?companyIds=c1,c2', '?companyId=c3']) {
      expect([query, (await call('get', `/orders/simple/new-list${query}`, token('staff'))).status]).toEqual([query, 403]);
    }
    expect(mockPrisma.order.findMany).not.toHaveBeenCalled();
  });
});

describe('callers that must keep working', () => {
  const listed = () => JSON.stringify(mockPrisma.order.findMany.mock.calls.map(([args]) => args.where));

  test('the store filter of the orders page: one store, or several', async () => {
    memberships['staff:c2'] = { role: 'AGENT', permissions: ['orders.view'] };
    expect((await call('get', '/orders/simple?companyId=c2', token('staff'))).status).toBe(200);
    expect(listed()).toContain('"c2"');
    expect(listed()).not.toContain('"c1"');
    mockPrisma.order.findMany.mockClear();
    expect((await call('get', '/orders/simple?companyId=c1,c2', token('staff'))).status).toBe(200);
    expect(listed()).toContain('"c1"');
    expect(listed()).toContain('"c2"');
  });

  test('staff who switched to another company they belong to', async () => {
    memberships['staff:c2'] = { role: 'MANAGER', permissions: ['orders.view'] };
    expect((await call('get', '/access-then-auth', token('staff'), { 'x-company-id': 'c2' })).body).toMatchObject({ companyId: 'c2', tenant: 'c2', role: 'MANAGER' });
    expect((await call('get', '/access-then-auth', token('staff'), { 'x-company-id': 'c3' })).status).toBe(403);
  });

  test('a user without a membership row, in their own company only', async () => {
    expect((await call('get', '/access-then-auth', token('legacy'))).body).toMatchObject({ companyId: 'c1', tenant: 'c1', role: 'OWNER' });
    expect((await call('get', '/access-then-auth?companyId=c2', token('legacy'))).status).toBe(403);
  });

  test('the AI service, in the company it names', async () => {
    process.env.AI_SERVICE_TOKEN = 'ai-service-token-for-tests';
    const res = await call('get', '/access-then-auth', 'Bearer ai-service-token-for-tests', { 'x-company-id': 'c2' });
    const orders = await call('get', '/orders/simple/new-list?companyId=c2', 'Bearer ai-service-token-for-tests');
    delete process.env.AI_SERVICE_TOKEN;
    expect(res.body).toMatchObject({ companyId: 'c2', tenant: 'c2', role: 'AI_SERVICE' });
    expect(orders.status).toBe(200);
    expect(companiesAsked(mockPrisma.order.findMany)).toEqual(['c2']);
  });

  test('a super admin, in the company of the header', async () => {
    expect((await call('get', '/access-then-auth', token('admin'), { 'x-company-id': 'c2' })).body).toMatchObject({ companyId: 'c2', role: 'SUPER_ADMIN' });
  });

  test('a personal device still loses the high risk permissions on a second check', async () => {
    memberships['staff:c1'].permissions = ['orders.view', 'users.manage'];
    expect((await call('get', '/access-then-auth', token('staff'))).body.permissions).toEqual(['orders.view']);
  });
});

describe('an account without a company', () => {
  const auth = () => token('loner', { companyId: undefined });
  const SETTINGS = '/api/v1/settings/company';
  const ways = [
    ['header', '', { 'x-company-id': 'c2' }, undefined],
    ['query', '?companyId=c2', {}, undefined],
    ['body', '', {}, { companyId: 'c2' }],
    ['list in the query', '?companyId[]=c2', {}, undefined],
    ['filter in the query', '?companyId[not]=x', {}, undefined],
    ['filter in the body', '', {}, { companyId: { not: 'x' } }],
  ];

  test.each(ways)('cannot enter one by naming it: %s', async (_n, query, headers, body) => {
    for (const path of ['/auth', '/access']) {
      const res = await call('post', path + query, auth(), headers).send(body);
      expect([null, undefined]).toContain(res.body.companyId);
      expect([null, undefined]).toContain(res.body.tenant);
    }
  });

  test.each(ways)('nor read or change its settings: %s', async (_n, query, headers, body) => {
    mockPrisma.company.findUnique.mockResolvedValue({ id: 'c2', name: 'Other', settings: '{}' });
    expect((await call('get', SETTINGS + query, auth(), headers).send(body)).status).toBe(403);
    expect((await call('put', SETTINGS + query, auth(), headers).send({ ...body, settings: { a: 1 } })).status).toBe(403);
    expect(mockPrisma.company.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });

  test('still works in a company they are a member of', async () => {
    memberships['loner:c2'] = { role: 'MANAGER', permissions: ['orders.view'] };
    mockPrisma.company.findUnique.mockResolvedValue({ id: 'c2', name: 'Theirs', settings: '{}' });
    expect((await call('get', '/access?companyId=c2', auth())).body).toMatchObject({ companyId: 'c2', tenant: 'c2', role: 'MANAGER' });
    expect((await call('get', SETTINGS, auth(), { 'x-company-id': 'c2' })).status).toBe(200);
  });

  test('still reads what needs no company', async () => {
    expect((await call('get', '/auth', auth())).status).toBe(200);
  });
});

describe('a company id is text', () => {
  const NOT_TEXT = [['a list', '?companyId[]=c2', { companyId: ['c2'] }], ['an object', '?companyId[id]=c2', { companyId: { id: 'c2' } }]];

  test.each(NOT_TEXT)('%s is answered 400 by the company check, and ignored by a token that has a company', async (_n, query, body) => {
    expect((await call('get', `/access${query}`, token('staff'))).status).toBe(400);
    expect((await call('post', '/access', token('staff')).send(body)).status).toBe(400);
    expect((await call('get', `/auth${query}`, token('staff'))).body).toMatchObject({ companyId: 'c1', tenant: 'c1' });
  });

  test.each(NOT_TEXT)('%s is not a company for a super admin or the service tokens', async (_n, query) => {
    process.env.AI_SERVICE_TOKEN = 'ai-service-token-for-tests';
    process.env.MANAGER_API_TOKEN = 'manager-token-for-tests';
    const ai = await call('get', `/auth${query}`, 'Bearer ai-service-token-for-tests');
    const manager = await call('get', `/auth${query}`, 'Bearer manager-token-for-tests');
    delete process.env.AI_SERVICE_TOKEN;
    delete process.env.MANAGER_API_TOKEN;
    expect(ai.status).toBe(400);
    expect(manager.body).toMatchObject({ role: 'SUPER_ADMIN', companyId: 'cmopgxu3a07i4jujj6f1oh32h', tenant: 'cmopgxu3a07i4jujj6f1oh32h' });
    expect((await call('get', `/auth${query}`, token('admin', { companyId: undefined }))).status).toBe(403);
  });

  test.each(NOT_TEXT)('%s is not a company for the global guard', async (_n, _query, body) => {
    const req = { path: '/api/v1/products/1', method: 'POST', headers: {}, connection: {}, params: {}, query: {}, body, user: { id: 'loner', role: 'COMPANY_ADMIN', companyId: null }, get: () => '' };
    const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
    const next = jest.fn();
    await globalCompanyIsolation(req, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
    expect(req.user.companyId).toBeNull();
  });

  test('a comma-separated list stays in the own company', async () => {
    for (const query of ['?companyId=c1,c2', '?companyIds=c1,c2']) {
      expect((await call('get', `/access${query}`, token('staff'))).body).toMatchObject({ companyId: 'c1', tenant: 'c1' });
    }
  });
});
