// An employee may only move the company's money, manage its MaxP plan or change the order workflow when their role
// says so. Uses the real token, role and permission checks and the real built-in roles; only the database is mocked.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-staff-permissions-0123456789abcd';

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
jest.mock('../../prisma/generated/postgresql_v2', () => ({ PrismaClient: class {} }), { virtual: true });
jest.mock('../../middleware/checkAppAccess', () => {
  const checkAppAccess = () => (_req, _res, next) => next();
  return Object.assign(checkAppAccess, { checkAppAccess });
});
jest.mock('../../services/socketService', () => ({ getIO: () => null }));
jest.mock('../../controller/platformSubscriptionController', () => new Proxy({}, {
  get: (handlers, name) => (handlers[name] ||= jest.fn((_req, res) => res.json({ success: true }))),
}));

const { getJwtSecret } = require('../../utils/jwtSecret');
const { BUILT_IN_ROLES } = require('../../prisma/seeds/seedPermissions');
const orderService = require('../../services/orderService');
const orderWorkflowService = require('../../services/orderWorkflowService');
const subscriptions = require('../../controller/platformSubscriptionController');

const app = express();
app.use(express.json());
app.use('/wallet', require('../../routes/walletRoutes'));
app.use('/shipping-portal', require('../../routes/shippingPortalRoutes'));
app.use('/platform-subscription', require('../../routes/platformSubscriptionRoutes'));
app.use('/order-workflow', require('../../routes/orderWorkflowRoutes'));

const ROLES = { owner: 'OWNER', admin: 'COMPANY_ADMIN', manager: 'MANAGER', agent: 'AGENT', superAdmin: 'SUPER_ADMIN', custom: 'AGENT' };
let custom; // the custom role the "custom" employee holds, and the built-in role their membership row still names
const membership = (id) => {
  if (id === 'custom') return { role: custom.wasRole || 'AGENT', key: 'custom_role', granted: custom.permissions };
  return { role: ROLES[id], key: ROLES[id], granted: BUILT_IN_ROLES[ROLES[id]]?.permissions || [] };
};
const call = (method, path, who, body = {}) => request(app)[method](path)
  .set('Authorization', `Bearer ${jwt.sign({ userId: who, role: ROLES[who], companyId: 'c1' }, getJwtSecret())}`)
  .send(body);

const ORDER = { id: 'o1', companyId: 'c1', orderNumber: 'ORD-1', status: 'PENDING', company: { id: 'c1' } };

beforeAll(() => ['log', 'warn', 'error', 'debug'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {})));
beforeEach(() => {
  Object.keys(mockTables).forEach((name) => delete mockTables[name]);
  jest.clearAllMocks();
  custom = { permissions: ['orders.view'] };
  mockPrisma.user.findUnique.mockImplementation(async ({ where }) => (ROLES[where.id] ? { id: where.id, isActive: true, role: ROLES[where.id], companyId: 'c1' } : null));
  mockPrisma.userCompany.count.mockResolvedValue(1);
  mockPrisma.userCompany.findUnique.mockImplementation(async ({ where: { userId_companyId: { userId, companyId } } }) => {
    if (!ROLES[userId] || companyId !== 'c1') return null;
    const { role, key, granted } = membership(userId);
    return { role, isActive: true, roleId: 'r1', roleRef: { key, permissions: granted.map((k) => ({ permission: { key: k } })) } };
  });
  mockPrisma.companyWallet.findUnique.mockResolvedValue({ id: 'w1', companyId: 'c1', balance: 100, availableForRemittance: 100 });
  mockPrisma.companyWallet.update.mockResolvedValue({ id: 'w1' });
  jest.spyOn(orderService, 'updateOrderStatus').mockResolvedValue(ORDER);
  mockPrisma.order.findUnique.mockResolvedValue(ORDER);
});

describe('company wallet', () => {
  test.each(['agent', 'manager', 'admin', 'owner', 'superAdmin'])('%s cannot add balance without paying', async (who) => {
    const res = await call('post', '/wallet/recharge', who, { amount: 5000 });
    expect(res.status).toBe(404);
    expect(mockPrisma.companyWallet.update).not.toHaveBeenCalled();
  });

  describe.each(['/wallet/adjust', '/shipping-portal/wallet/adjust'])('POST %s', (path) => {
    const adjust = (who) => call('post', path, who, { amount: 500, type: 'DEPOSIT', notes: 'x' });

    test.each(['agent', 'manager', 'custom'])('%s is refused', async (who) => {
      custom.permissions = ['orders.view', 'orders.shipping.view', 'shipping.ops.view'];
      expect((await adjust(who)).status).toBe(403);
      expect(mockPrisma.companyWallet.update).not.toHaveBeenCalled();
    });

    test.each(['admin', 'owner', 'superAdmin', 'custom'])('%s with the shipping management permission can', async (who) => {
      custom.permissions = ['shipping.ops.manage'];
      expect((await adjust(who)).status).toBe(200);
      expect(mockPrisma.companyWalletTransaction.create).toHaveBeenCalledTimes(1);
    });
  });

  test('an agent still sees the balance and can start a card payment', async () => {
    expect((await call('get', '/wallet/balance', 'agent')).status).toBe(200);
    expect((await call('post', '/wallet/kashier/create-session', 'agent', { amount: 0 })).status).toBe(400);
  });
});

describe('MaxP plan', () => {
  const PAYS = [
    ['messaging-checkout', 'messagingCheckout'], ['messaging-upgrade', 'messagingUpgrade'],
    ['lp-checkout', 'lpCheckout'], ['lp-activate', 'lpActivate'],
  ];

  test.each([...PAYS, ['cancel', 'cancelSubscription']])('agents and managers cannot POST %s', async (path, handler) => {
    for (const who of ['agent', 'manager', 'custom']) {
      expect([who, (await call('post', `/platform-subscription/${path}`, who)).status]).toEqual([who, 403]);
    }
    expect(subscriptions[handler]).not.toHaveBeenCalled();
  });

  test.each(PAYS)('the owner, the company admin and a billing role can POST %s', async (path, handler) => {
    custom.permissions = ['settings.billing'];
    for (const who of ['owner', 'admin', 'custom']) await call('post', `/platform-subscription/${path}`, who).expect(200);
    expect(subscriptions[handler]).toHaveBeenCalledTimes(3);
  });

  test('only the owner or a billing role cancels', async () => {
    custom.permissions = ['settings.billing'];
    const status = async (who) => (await call('post', '/platform-subscription/cancel', who)).status;
    expect([await status('owner'), await status('custom'), await status('admin')]).toEqual([200, 200, 403]);
  });
});

describe('order workflow settings', () => {
  const WRITES = [
    ['put', '/order-workflow/config', 'orderWorkflowConfig'],
    ['post', '/order-workflow/statuses', 'orderStatusDefinition'],
    ['post', '/order-workflow/statuses/seed-defaults', 'orderStatusDefinition'],
    ['delete', '/order-workflow/statuses/x1', 'orderStatusDefinition'],
    ['post', '/order-workflow/transitions', 'orderWorkflowTransition'],
    ['delete', '/order-workflow/transitions/x1', 'orderWorkflowTransition'],
  ];
  const written = (table) => ['create', 'update', 'upsert', 'delete', 'createMany'].some((method) => mockPrisma[table][method].mock.calls.length);

  test.each(WRITES)('%s %s needs the workflow management permission', async (method, path, table) => {
    for (const who of ['agent', 'manager', 'custom']) {
      expect([who, (await call(method, path, who, { enabled: false })).status]).toEqual([who, 403]);
    }
    expect(written(table)).toBe(false);

    custom.permissions = ['orders.workflow.manage'];
    for (const who of ['custom', 'admin', 'owner']) expect([who, (await call(method, path, who, { enabled: false })).status]).toEqual([who, 200]);
    expect(written(table)).toBe(true);
  });

  test('an agent still reads what the order pages load', async () => {
    for (const path of ['config', 'statuses', 'transitions', 'allowed-transitions?currentStatusCode=PENDING', 'approvals/pending', 'audit-logs/ORD-1']) {
      expect([path, (await call('get', `/order-workflow/${path}`, 'agent')).status]).toEqual([path, 200]);
    }
  });
});

describe('POST /order-workflow/change-status', () => {
  const change = (who) => call('post', '/order-workflow/change-status', who, { orderId: 'o1', statusId: 'CONFIRMED' });

  test('is refused without a status permission', async () => {
    custom.permissions = ['orders.view', 'orders.quickstatus.view'];
    expect((await change('custom')).status).toBe(403);
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
  });

  test.each(['orders.status.change', 'orders.quickstatus.manage'])('works with %s', async (permission) => {
    custom.permissions = [permission];
    expect((await change('custom')).status).toBe(200);
  });

  test.each(['agent', 'manager', 'admin', 'owner'])('a built-in %s keeps it', async (who) => {
    expect((await change(who)).status).toBe(200);
    expect(orderService.updateOrderStatus).toHaveBeenCalledTimes(1);
  });

  test('the AI service keeps it', async () => {
    process.env.AI_SERVICE_TOKEN = 'ai-service-token-for-tests';
    const res = await request(app).post('/order-workflow/change-status')
      .set({ Authorization: 'Bearer ai-service-token-for-tests', 'x-company-id': 'c1' }).send({ orderId: 'o1', statusId: 'CONFIRMED' });
    delete process.env.AI_SERVICE_TOKEN;
    expect(res.status).toBe(200);
  });
});

describe('approving a status change', () => {
  const review = (who) => call('post', '/order-workflow/approvals/q1/review', who, { action: 'approve' });
  beforeEach(() => {
    jest.spyOn(orderWorkflowService, 'sendWorkflowNotification').mockResolvedValue();
    mockPrisma.orderStatusChangeRequest.findFirst.mockResolvedValue({ id: 'q1', status: 'pending', orderId: 'o1', order: ORDER, toStatus: { code: 'DELIVERED' } });
  });

  test.each(['manager', 'admin', 'owner'])('%s can', async (who) => {
    expect((await review(who)).status).toBe(200);
    expect(mockPrisma.orderStatusChangeRequest.update.mock.calls[0][0].data).toMatchObject({ status: 'approved', reviewedBy: who });
  });

  test.each([
    ['an agent', 'agent', []],
    ['a former manager whose new role cannot open the workflow page', 'custom', ['orders.view', 'orders.status.change']],
    ['a former manager whose new role cannot change statuses', 'custom', ['orders.view', 'orders.workflow.view']],
  ])('%s cannot', async (_title, who, permissions) => {
    custom = { permissions, wasRole: 'MANAGER' };
    expect((await review(who)).status).toBe(403);
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
    expect(mockPrisma.orderStatusChangeRequest.update).not.toHaveBeenCalled();
  });
});
