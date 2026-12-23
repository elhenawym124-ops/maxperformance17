// Store customers, couriers, students, shipping clients, merchants, affiliates and theme developers sign in with
// tokens the staff API also accepts. They may only reach the routes their own pages use.
// Uses the real token, company and permission checks; only the database is mocked.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-outside-roles-0123456789abcdef';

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
// Every app is installed. The real one also refuses affiliates.
jest.mock('../../middleware/checkAppAccess', () => {
  const checkAppAccess = () => (req, res, next) => (req.user?.role === 'AFFILIATE' ? res.status(403).end() : next());
  return Object.assign(checkAppAccess, { checkAppAccess, filterActiveCompanyAppSlugs: () => [], isCompanyAppInstallationValid: () => true });
});
jest.mock('../../services/socketService', () => ({ getIO: () => null }));
jest.mock('../../services/TelegramBotService', () => ({ bots: new Map(), startBot: jest.fn(), stopBot: jest.fn(), sendReply: jest.fn() }));

const { getJwtSecret } = require('../../utils/jwtSecret');
const { getUserPermissions } = require('../../services/permissionService');

const ROUTERS = {
  // shipping
  '/turbo': 'turboRoutes', '/bosta': 'bostaRoutes', '/hashtag': 'hashtagRoutes', '/mega': 'megaRoutes', '/lg': 'lgRoutes',
  '/qp-express': 'qpExpressRoutes', '/shipments': 'shipmentsRoutes', '/shipping-portal': 'shippingPortalRoutes',
  '/shipping-companies': 'shippingCompaniesRoutes', '/couriers': 'courierRoutes', '/shipping-client': 'shippingClientRoutes',
  // customer data
  '/conversations': 'conversationRoutes', '/analytics': 'analyticsRoutes', '/reports': 'reportsRoutes', '/companies': 'companyRoutes',
  '/customers': 'customerRoutes', '/notifications': 'notifications-simple',
  // changes any order's status; mounted on both paths
  '/order-workflow': 'orderWorkflowRoutes', '/orders-workflow': 'orderWorkflowRoutes',
  // money and stock
  '/wallet': 'walletRoutes', '/wholesale': 'wholesaleRoutes', '/inventory': 'inventoryRoutes', '/products': 'productRoutes',
  // outside portals
  '/merchant-portal': 'merchantPortalRoutes', '/affiliates': 'affiliateRoutes', '/wholesale-portal': 'wholesalePortalRoutes',
  '/courier-portal': 'courierPortalRoutes', '/academy': 'academyRoutes', '/public/customers': 'publicCustomerRoutes',
  '/tasks': 'taskRoutes',
  // had no authenticateToken at all
  '/reviews': 'productReviewRoutes', '/dev-tasks': 'devTaskRoutes', '/tenant-skills': 'tenantSkillsRoutes',
  '/telegram-settings': 'telegramSettingsRoutes',
};

const { globalAuthentication } = require('../../middleware/globalSecurity');

// With an x-probe header the last handler only answers 299, so "who gets through to this route" can be
// asked of every route without running it.
const app = express();
app.use(express.json());
app.use(globalAuthentication); // as in server.js
const routes = [];
const collect = (stack, base) => stack.forEach((layer) => {
  if (!layer.route) {
    // A router inside a router; only ones mounted on a plain path are followed.
    if (layer.handle?.stack && layer.regexp?.fast_slash) collect(layer.handle.stack, base);
    return;
  }
  const { route } = layer;
  [].concat(route.path).filter((path) => typeof path === 'string').forEach((path) => {
    Object.keys(route.methods).forEach((method) => routes.push([method === '_all' ? 'get' : method, `${base}${path.replace(/:company_?id/i, 'c1').replace(/:\w+(\([^)]*\))?\??/g, 'x1')}`.replace(/(.)\/$/, '$1')]));
  });
  const last = route.stack[route.stack.length - 1];
  const run = last.handle;
  last.handle = (req, res, next) => (req.headers['x-probe'] ? res.status(299).end() : run(req, res, next));
});
const mount = (path, router) => {
  collect(router.stack, `/api/v1${path}`);
  app.use(`/api/v1${path}`, router);
};
Object.entries(ROUTERS).forEach(([path, file]) => mount(path, require(`../../routes/${file}`)));
mount('/theme-developer', require('../../routes/themeMarketplaceRoutes').developerRouter);

const token = (claims) => `Bearer ${jwt.sign(claims, getJwtSecret())}`;
const USERS = {
  staff: { role: 'AGENT', companyId: 'c1', membership: 'AGENT' },
  affiliate: { role: 'AFFILIATE', companyId: 'c1', membership: 'AFFILIATE' },
  promoted: { role: 'AFFILIATE', companyId: 'c1', membership: 'AGENT' }, // signed up as an affiliate, hired later
  merchant: { role: 'MERCHANT', companyId: 'c1' }, // merchants are created without a membership
  oldMerchant: { role: 'MERCHANT', companyId: 'c1', membership: 'AGENT' }, // the row the old auto-heal wrote
  hiredMerchant: { role: 'MERCHANT', companyId: 'c1', membership: 'MANAGER' },
  shipper: { role: 'SHIPPING_CLIENT', companyId: 'c1', merchantId: 'm1' },
  themeDeveloper: { role: 'THEME_DEVELOPER', companyId: null }, // public sign-up, belongs to no company
};
const as = {
  customer: token({ role: 'CUSTOMER', userId: 'cu1', customerId: 'cu1', companyId: 'c1' }),
  courier: token({ role: 'COURIER', id: 'k1', userId: 'k1', courierId: 'k1', companyId: 'c1', pinVerified: true }),
  student: token({ role: 'STUDENT', id: 'student_010', userId: 'student_010', studentPhone: '010', companyId: 'c1' }),
  patient: token({ role: 'PATIENT', patientId: 'p1', companyId: 'c1' }),
  // Anyone gets this one from the Google sign-in redirect, without an account.
  googleState: token({ purpose: 'google_signin', next: '/', nonce: 'n' }),
  ...Object.fromEntries(Object.entries(USERS).map(([id, u]) => [id, token({ userId: id, email: `${id}@x.test`, role: u.role, companyId: u.companyId })])),
};
let server; // one listening server: these tests send thousands of requests
const call = (method, path, auth, headers = {}) => request(server)[method](`/api/v1${path}`).set('Authorization', auth).set(headers);
const reachedBy = async (auth, headers = {}) => {
  const reached = [];
  const queue = [...routes];
  await Promise.all(Array.from({ length: 20 }, async () => {
    while (queue.length) {
      const [method, path] = queue.shift();
      const res = await request(server)[method](path).set('Authorization', auth).set({ 'x-probe': '1', ...headers });
      if (res.status === 299) reached.push(`${method.toUpperCase()} ${path.replace('/api/v1', '')}`);
    }
  }));
  return reached;
};
const outside = (reached, ...prefixes) => reached.filter((route) => !prefixes.some((prefix) => route.split(' ')[1].startsWith(prefix))).sort();

const STAFF_PERMISSIONS = ['orders.view', 'customers.view', 'products.view', 'inventory.view'];
let memberships;

beforeAll((done) => {
  ['log', 'warn', 'error', 'debug'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  server = app.listen(0, done);
});
afterAll((done) => { server.close(done); });
beforeEach(() => {
  Object.keys(mockTables).forEach((name) => delete mockTables[name]);
  memberships = Object.fromEntries(Object.entries(USERS).filter(([, u]) => u.membership).map(([id, u]) => [id, u.membership]));
  const row = (id) => memberships[id] && {
    role: memberships[id], isActive: true, roleId: 'r1',
    roleRef: { key: memberships[id], permissions: ['AGENT', 'MANAGER'].includes(memberships[id]) ? STAFF_PERMISSIONS.map((key) => ({ permission: { key } })) : [] },
  };
  mockPrisma.customer.findFirst.mockResolvedValue({ id: 'cu1', firstName: 'x', companyId: 'c1' });
  mockPrisma.courier.findFirst.mockResolvedValue({ id: 'k1', name: 'x', companyId: 'c1', isActive: true });
  mockPrisma.merchant.findFirst.mockImplementation(async ({ where }) => (where.companyId === 'c1' ? { id: 'm1', companyId: 'c1', isActive: true } : null));
  mockPrisma.user.findUnique.mockImplementation(async ({ where }) => (USERS[where.id] ? { id: where.id, email: `${where.id}@x.test`, isActive: true, ...USERS[where.id] } : null));
  mockPrisma.userCompany.count.mockImplementation(async ({ where }) => (memberships[where.userId] ? 1 : 0));
  mockPrisma.userCompany.findUnique.mockImplementation(async ({ where: { userId_companyId: key } }) => (key.companyId === 'c1' && row(key.userId)) || null);
  mockPrisma.userCompany.create.mockImplementation(async ({ data }) => { memberships[data.userId] = data.role; return row(data.userId); });
});

const optionalLogin = ['/academy/catalog', '/academy/my-courses', '/academy/courses/x1/', '/academy/lessons/x1/content', '/academy/lessons/x1/coach-chat',
  '/academy/student/', '/academy/certificates', '/courier-portal', '/public/customers', '/analytics/track', '/analytics/public', '/lg/webhook', '/theme-developer/auth/'];
// Reference data and health checks with no authenticateToken; they read nothing of the company's customers.
const harmless = ['GET /customers/ping', 'GET /companies/1', 'GET /companies/1/usage-mock', 'GET /companies/usage-safe', 'GET /companies/x1/usage',
  'GET /companies/frontend-safe/x1/usage', 'GET /companies/slug/check-availability', 'GET /products/audit/x1', 'GET /products/x1/history/x1'];
const closedTo = async (auth, own, headers) => outside(await reachedBy(auth, headers), ...optionalLogin, ...own).filter((route) => !harmless.includes(route));

describe('what each outside role reaches', () => {
  test('a store customer: their wallet and wholesale portal', async () => {
    expect(await closedTo(as.customer, ['/wholesale-portal'])).toEqual([
      'GET /companies/current', 'GET /wallet/my-transactions', 'GET /wallet/my-wallet',
      'POST /academy/lessons/x1/complete', 'POST /academy/lessons/x1/submit-exercise', 'POST /academy/lessons/x1/submit-quiz',
      'POST /wallet/use-balance',
    ]);
    expect(await reachedBy(as.customer)).toEqual(expect.arrayContaining(['GET /public/customers/me', 'PUT /public/customers/profile', 'GET /wholesale-portal/me']));
  });

  test('a student: their lessons', async () => {
    expect(await closedTo(as.student, [])).toEqual([
      'POST /academy/lessons/x1/complete', 'POST /academy/lessons/x1/submit-exercise', 'POST /academy/lessons/x1/submit-quiz',
    ]);
  });

  test('a courier: their portal and runs', async () => {
    expect(await closedTo(as.courier, [])).toEqual(['GET /couriers/runs', 'GET /couriers/runs/x1', 'PATCH /couriers/runs/x1/shipments/x1']);
    expect(await reachedBy(as.courier)).toEqual(expect.arrayContaining(['GET /courier-portal/me', 'POST /courier-portal/sync']));
  });

  test('a shipping client: their portal', async () => {
    expect(await closedTo(as.shipper, ['/shipping-client'])).toEqual(['GET /companies/current']);
    expect(await reachedBy(as.shipper)).toEqual(expect.arrayContaining(['GET /shipping-client/me', 'GET /shipping-client/shipments']));
  });

  test('a theme developer: their portal and account', async () => {
    expect(await closedTo(as.themeDeveloper, ['/theme-developer'])).toEqual(['GET /companies/current']);
    expect(await reachedBy(as.themeDeveloper)).toEqual(expect.arrayContaining(['GET /theme-developer/profile', 'POST /theme-developer/releases']));
  });

  test('an affiliate: their portal and what the manual order page loads', async () => {
    expect(await closedTo(as.affiliate, ['/affiliates', '/notifications'])).toEqual(['GET /companies/current', 'GET /companies/x1', 'GET /wallet/balance']);
  });

  test.each(['merchant', 'oldMerchant'])('a merchant (%s): their portal, products and stock', async (who) => {
    expect(await closedTo(as[who], ['/merchant-portal', '/products', '/notifications', '/inventory'])).toEqual([
      'GET /analytics/status-summary', 'GET /companies/current', 'GET /companies/x1', 'GET /order-workflow/allowed-transitions', 'GET /turbo/areas/x1', 'GET /turbo/governments', 'GET /wallet/balance',
    ]);
    const reached = await reachedBy(as[who]);
    expect(reached).toEqual(expect.arrayContaining(['GET /merchant-portal/me', 'GET /products', 'GET /products/x1', 'GET /inventory']));
    // Searching by photo only reads. Changing products needs a permission merchants do not have.
    expect(reached.filter((route) => /^(POST|PUT|PATCH|DELETE) \/products/.test(route) || route.includes('/inventory/ai'))).toEqual(['POST /products/visual-search']);
  });

  test.each(['patient', 'googleState'])('a %s token: nothing', async (who) => {
    expect(await closedTo(as[who], [], { 'x-company-id': 'c1' })).toEqual([]);
  });
});

describe('what used to leak', () => {
  const COMPANY = { id: 'c1', name: 'x', turboApiKey: 'TURBO-SECRET', users: [{ email: 'boss@x.test' }] };

  // Merchants and affiliates get its name and currency: companySecretsAccess.test.js.
  test.each(['customer', 'courier', 'student', 'shipper'])('a %s cannot read the company record with its carrier keys', async (who) => {
    mockPrisma.company.findUnique.mockResolvedValue(COMPANY);
    const res = await call('get', '/companies/c1', as[who]);
    expect([res.status, res.body.code]).toEqual([403, 'STAFF_ONLY']);
    expect(res.text).not.toContain('SECRET');
  });

  test('a customer cannot add money to the company wallet, cancel a shipment or list shipments', async () => {
    mockPrisma.shipment.findFirst.mockResolvedValue({ id: 's1', companyId: 'c1', status: 'PENDING' });
    expect((await call('post', '/wallet/adjust', as.customer).send({ amount: 500 })).status).toBe(403);
    expect((await call('post', '/shipments/s1/cancel', as.customer)).status).toBe(403);
    expect((await call('get', '/shipments', as.customer)).status).toBe(403);
    expect(mockPrisma.shipment.update).not.toHaveBeenCalled();
    expect(mockPrisma.shipment.findMany).not.toHaveBeenCalled();
  });

  test.each(['/order-workflow', '/orders-workflow'])('a customer cannot change an order or the order workflow through %s', async (path) => {
    const updateOrderStatus = jest.spyOn(require('../../services/orderService'), 'updateOrderStatus').mockResolvedValue({});
    mockPrisma.order.findUnique.mockResolvedValue({ id: 'o1', companyId: 'c1', status: 'PENDING' });
    const change = (auth) => call('post', `${path}/change-status`, auth).send({ orderId: 'o1', statusId: 'DELIVERED', isOverride: true });
    expect((await change(as.customer)).body.code).toBe('STAFF_ONLY');
    expect((await call('put', `${path}/config`, as.customer).send({ enabled: false })).body.code).toBe('STAFF_ONLY');
    expect((await call('post', `${path}/approvals/r1/review`, as.customer).send({ action: 'approve' })).body.code).toBe('STAFF_ONLY');
    expect(updateOrderStatus).not.toHaveBeenCalled();
    expect((await change(as.staff)).status).toBe(200);
    expect(updateOrderStatus).toHaveBeenCalledTimes(1);
    updateOrderStatus.mockRestore();
  });

  test('a shipping client stays in their company whatever x-company-id says', async () => {
    const res = await call('get', '/shipping-client/me', as.shipper, { 'x-company-id': 'c2' });
    expect(mockPrisma.merchant.findFirst.mock.calls[0][0].where.companyId).toBe('c1');
    expect(res.status).not.toBe(403);
  });

  test('naming another company does not turn an affiliate into its staff', async () => {
    // Signed in to a company they own, then ?companyId points to the one where they are only an affiliate.
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'dual', isActive: true, role: 'OWNER', companyId: 'c2' });
    mockPrisma.userCompany.findUnique.mockImplementation(async ({ where: { userId_companyId: { companyId } } }) => {
      const role = companyId === 'c2' ? 'OWNER' : 'AFFILIATE';
      return { role, isActive: true, roleId: 'r', roleRef: { key: role, permissions: [] } };
    });
    const dual = token({ userId: 'dual', role: 'OWNER', companyId: 'c2' });
    expect((await call('get', '/inventory?companyId=c1', dual)).body.code).toBe('STAFF_ONLY');
    expect((await call('get', '/shipments', dual, { 'x-company-id': 'c1' })).body.code).toBe('STAFF_ONLY');
  });

  test('merchants and affiliates see only notifications sent to them', async () => {
    await call('get', '/notifications/recent', as.affiliate);
    await call('post', '/notifications/mark-all-read', as.affiliate);
    expect(mockPrisma.notification.findMany.mock.calls[0][0].where.OR).toEqual([{ userId: 'affiliate' }]);
    expect(mockPrisma.notification.updateMany.mock.calls[0][0].where.OR).toEqual([{ userId: 'affiliate' }]);
    await call('get', '/notifications/recent', as.staff);
    expect(mockPrisma.notification.findMany.mock.calls[1][0].where.OR).toEqual(expect.arrayContaining([{ userId: 'staff' }, { userId: null }]));
  });
});

describe('a merchant is not staff', () => {
  test('their first request gives them no staff membership', async () => {
    for (let i = 0; i < 3; i += 1) await call('get', '/products', as.merchant);
    expect(mockPrisma.userCompany.create).not.toHaveBeenCalled();
    expect((await call('get', '/shipments', as.merchant)).status).toBe(403);
  });

  test.each(['merchant', 'oldMerchant'])('%s only holds products.view', async (who) => {
    expect(await getUserPermissions(who, 'c1')).toEqual(['products.view']);
  });

  test('someone given another role in the company keeps it', async () => {
    expect(await getUserPermissions('hiredMerchant', 'c1')).toEqual(STAFF_PERMISSIONS);
    expect(await reachedBy(as.hiredMerchant)).toEqual(expect.arrayContaining(['GET /shipments', 'POST /wallet/adjust']));
  });
});

test.each(['staff', 'promoted'])('%s keeps the staff routes', async (who) => {
  expect(await reachedBy(as[who])).toEqual(expect.arrayContaining([
    'POST /turbo/orders/x1/shipment', 'POST /bosta/bulk/create-shipments', 'POST /mega/orders/x1/shipment', 'POST /lg/orders/x1/shipment',
    'POST /hashtag/orders/x1/shipment', 'POST /qp-express/cancel', 'GET /shipments', 'POST /shipments/create', 'GET /shipping-portal/shipments',
    'GET /conversations', 'GET /analytics/status-summary', 'GET /wallet/balance', 'GET /wholesale/customers', 'GET /inventory', 'GET /products',
    'POST /order-workflow/change-status', 'GET /reviews', 'PUT /reviews/x1/approve', 'GET /dev-tasks/projects', 'GET /tenant-skills/learned', 'POST /telegram-settings/connect',
  ]));
});

test('the AI service keeps the staff routes', async () => {
  process.env.AI_SERVICE_TOKEN = 'ai-service-token-for-tests';
  const reached = await reachedBy('Bearer ai-service-token-for-tests', { 'x-company-id': 'c1' });
  delete process.env.AI_SERVICE_TOKEN;
  expect(reached).toEqual(expect.arrayContaining([
    'GET /shipments', 'POST /turbo/orders/x1/shipment', 'GET /conversations', 'GET /products', 'GET /tenant-skills/learned', 'GET /analytics/status-summary',
  ]));
});
