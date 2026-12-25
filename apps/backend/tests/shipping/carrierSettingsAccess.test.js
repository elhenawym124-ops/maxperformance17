/** Who may change carrier settings, and where the saved carrier login may be sent. */
const express = require('express');
const request = require('supertest');

const carrier = {
  id: 'sc-1', companyId: 'comp-1', name: 'QP', slug: 'qp-express', providerKey: 'QP_EXPRESS',
  integrationMode: 'LIVE', apiUrl: 'https://carrier.saved.test', apiKey: null, isActive: true,
  settings: JSON.stringify({ username: 'saved-user', password: 'saved-pass' }),
};
const mockPrisma = {
  shippingCompany: {
    findFirst: jest.fn(async () => carrier),
    update: jest.fn(async ({ data }) => ({ ...carrier, ...data })),
    create: jest.fn(),
    delete: jest.fn(),
  },
  company: { findUnique: jest.fn(), update: jest.fn() },
  companyWallet: { findUnique: jest.fn(), update: jest.fn() },
};
const mockQpClient = jest.fn(() => ({ getAccessToken: jest.fn(), fetchCustomerProfile: jest.fn(async () => null) }));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (fn) => fn(),
  safeQuery: (fn) => fn(),
}));
jest.mock('../../services/qpExpress/qpExpressApiClient', () => mockQpClient);
jest.mock('../../utils/verifyToken', () => {
  const actual = jest.requireActual('../../utils/verifyToken');
  const authenticateToken = (req, _res, next) => {
    req.user = { id: 'u1', companyId: 'comp-1', role: req.headers['x-role'], userPermissions: [req.headers['x-perm']] };
    next();
  };
  return Object.assign(authenticateToken, actual, { authenticateToken });
});

const app = express();
app.use(express.json());
app.use('/shipping-companies', require('../../routes/shippingCompaniesRoutes'));
app.use('/store-settings', require('../../routes/storeSettingsRoutes'));
app.use('/wallet', require('../../routes/walletRoutes'));
const send = (method, url, role, body = {}) => request(app)[method](url).set('x-role', role).send(body);

beforeEach(() => jest.clearAllMocks());

describe('carrier settings access', () => {
  test.each([
    ['post', '/shipping-companies'],
    ['put', '/shipping-companies/sc-1'],
    ['patch', '/shipping-companies/sc-1/toggle'],
    ['delete', '/shipping-companies/sc-1'],
    ['post', '/shipping-companies/sc-1/test-connection'],
    ['put', '/store-settings/turbo'],
    ['put', '/store-settings/bosta'],
  ])('an ordinary employee cannot %s %s', async (method, url) => {
    const res = await send(method, url, 'AGENT', { name: 'x', apiKey: 'k' });

    expect(res.status).toBe(403);
    expect(mockPrisma.shippingCompany.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.shippingCompany.update).not.toHaveBeenCalled();
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });

  test.each(['settings.shipping', 'settings.manage', 'courier.settings.manage'])('a custom role holding %s can', async (permission) => {
    const res = await send('post', '/shipping-companies/sc-1/test-connection', 'AGENT').set('x-perm', permission);
    expect(res.status).toBe(200);
  });

  test('the saved login is never sent to an address typed in the request', async () => {
    for (const body of [{ apiUrl: 'https://other.test' }, { apiUrl: 'https://other.test', username: 'saved-user' }]) {
      const res = await send('post', '/shipping-companies/sc-1/test-connection', 'MANAGER', body);
      expect(res.status).toBe(400);
    }
    expect(mockQpClient).not.toHaveBeenCalled();
  });

  test('the saved address still works with the saved login', async () => {
    const res = await send('post', '/shipping-companies/sc-1/test-connection', 'MANAGER', { apiUrl: 'https://carrier.saved.test/' });

    expect(res.status).toBe(200);
    expect(mockQpClient.mock.calls[0][0]).toMatchObject({ username: 'saved-user', password: 'saved-pass' });
  });

  test('a new address works with a login typed for it', async () => {
    await send('post', '/shipping-companies/sc-1/test-connection', 'OWNER', {
      apiUrl: 'https://new.test', username: 'new-user', password: 'new-pass',
    });

    expect(mockQpClient).toHaveBeenCalledWith({ username: 'new-user', password: 'new-pass', baseUrl: 'https://new.test' });
  });
});

test('the wallet has no top-up without a payment', async () => {
  const res = await send('post', '/wallet/recharge', 'OWNER', { amount: 5000 });

  expect(res.status).toBe(404);
  expect(mockPrisma.companyWallet.update).not.toHaveBeenCalled();
});
