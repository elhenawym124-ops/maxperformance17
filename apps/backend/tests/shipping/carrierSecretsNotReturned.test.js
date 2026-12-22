/**
 * No response may carry the credentials stored on a ShippingCompany row, and saving
 * the redacted form back must not erase them.
 */

const FAKE = {
  apiKey: 'fake-api-key',
  settingsApiKey: 'fake-settings-api-key',
  password: 'fake-password',
  apiPassword: 'fake-api-password',
  webhookToken: 'fake-webhook-token',
  cachedToken: 'fake-cached-token',
};

const carrierRow = (overrides = {}) => ({
  id: 'sc-1',
  companyId: 'comp-1',
  name: 'Carrier',
  slug: 'turbo',
  phone: '19685',
  website: 'https://carrier.test',
  apiUrl: null,
  providerKey: 'TURBO',
  integrationMode: 'LIVE',
  isActive: true,
  createdAt: new Date('2026-01-01'),
  apiKey: FAKE.apiKey,
  settings: JSON.stringify({
    apiKey: FAKE.settingsApiKey,
    password: FAKE.password,
    apiPassword: FAKE.apiPassword,
    webhookToken: FAKE.webhookToken,
    cachedToken: FAKE.cachedToken,
    nested: { accessToken: FAKE.cachedToken },
    username: 'account-name',
    mainClientCode: '123',
    logoUrl: 'https://cdn.test/logo.png',
    autoCreateShipments: true,
    shipmentCreateTrigger: 'ON_CONFIRM',
  }),
  ...overrides,
});

// Returns the relation the way Prisma does: the full row for `true`, the picked columns for a select.
const load = (arg, row = carrierRow()) => {
  if (!arg) return undefined;
  if (arg === true) return row;
  return Object.fromEntries(Object.keys(arg.select).map((key) => [key, row[key]]));
};

const mockOverrides = {};
const mockPrisma = new Proxy({}, {
  get: (_target, model) => new Proxy({}, {
    get: (_model, method) => {
      const override = mockOverrides[`${String(model)}.${String(method)}`];
      if (override) return override;
      return async () => (method === 'findMany' ? [] : method === 'count' ? 0 : null);
    },
  }),
});

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (operation) => operation(),
}));

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { id: 'user-1', companyId: 'comp-1', role: 'AGENT' };
    next();
  },
  requireCompanyAccess: (_req, _res, next) => next(),
  requireRole: () => (_req, _res, next) => next(),
}));

jest.mock('../../middleware/rbacMiddleware', () => ({
  requireDbPermission: () => (_req, _res, next) => next(),
  requirePermission: () => (_req, _res, next) => next(),
}));

jest.mock('../../middleware/checkAppAccess', () => ({
  checkAppAccess: () => (_req, _res, next) => next(),
}));

jest.mock('../../services/socketService', () => ({
  getIO: () => ({ to: () => ({ emit: jest.fn() }) }),
}));

const express = require('express');
const request = require('supertest');

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.user = { id: 'user-1', companyId: 'comp-1', role: 'AGENT' };
  next();
});
app.use('/orders-new', require('../../routes/orders'));
app.use('/shipments', require('../../routes/shipmentsRoutes'));
app.use('/shipping-companies', require('../../routes/shippingCompaniesRoutes'));
const returnController = require('../../controller/returnController');
app.put('/returns/:id', returnController.updateReturnRequest);
app.get('/returns/return-shipping-companies', returnController.getReturnShippingCompanies);

const expectNoSecrets = (payload) => {
  const text = JSON.stringify(payload);
  for (const secret of Object.values(FAKE)) expect(text).not.toContain(secret);
};

beforeEach(() => {
  for (const key of Object.keys(mockOverrides)) delete mockOverrides[key];
});

describe('carrier credentials are never returned', () => {
  test('GET /orders-new/simple/:orderNumber', async () => {
    mockOverrides['order.findFirst'] = async ({ include }) => ({
      id: 'ord-1',
      companyId: 'comp-1',
      orderNumber: 'ORD-1',
      status: 'CONFIRMED',
      total: 100,
      shipping: 0,
      metadata: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      orderItems: [],
      orderNotes: [],
      statusHistory: [],
      commissions: [],
      merchantOrders: [],
      shipments: [{ id: 'ship-1', shippingCompany: load(include.shipments.include.shippingCompany) }],
      returnRequests: [{ id: 'ret-1', shippingCompany: load(include.returnRequests.include.shippingCompany) }],
    });

    const res = await request(app).get('/orders-new/simple/ORD-1');

    expect(res.status).toBe(200);
    expectNoSecrets(res.body);
    const order = res.body.data;
    expect(order.shipment.shippingCompany).toMatchObject({ id: 'sc-1', name: 'Carrier', providerKey: 'TURBO' });
    expect(order.shipments[0].shippingCompany.integrationMode).toBe('LIVE');
    expect(order.returnRequests[0].shippingCompany.name).toBe('Carrier');
  });

  test.each([
    ['a parcel without an order', undefined, null, 201],
    ['an order without a shipment', 'ord-1', null, 200],
    ['an order whose old shipment was cancelled', 'ord-1', { id: 'ship-1', carrierType: 'MANUAL' }, 200],
  ])('POST /shipments/create for %s', async (_name, orderId, cancelledShipment, status) => {
    const manual = carrierRow({ providerKey: 'MANUAL', integrationMode: 'MANUAL' });
    const save = async ({ data, include }) => ({
      id: 'ship-1', ...data, shippingCompany: load(include.shippingCompany, manual),
    });
    mockOverrides['shippingCompany.findFirst'] = async () => manual;
    mockOverrides['order.findFirst'] = async () => ({ id: 'ord-1', orderNumber: 'ORD-1', shipping: 50, orderItems: [] });
    // The duplicate guard asks for active shipments only (where.status).
    mockOverrides['shipment.findFirst'] = async ({ where }) => (where.status ? null : cancelledShipment);
    mockOverrides['shipment.create'] = save;
    mockOverrides['shipment.update'] = save;
    mockOverrides['clientRateCard.findMany'] = async () => [];
    mockOverrides['shippingZone.findMany'] = async () => [
      { id: 'zone-1', name: 'الجيزة', governorates: ['الجيزة'], price: 50, isActive: true },
    ];

    const res = await request(app).post('/shipments/create').send({
      orderId,
      shippingCompanyId: 'sc-1',
      recipientName: 'Test',
      recipientPhone: '01000000000',
      governorate: 'الجيزة',
      address: 'Street',
    });

    expect(res.body.error).toBeUndefined();
    expect(res.status).toBe(status);
    expectNoSecrets(res.body);
    expect(res.body.data.shippingCompany.name).toBe('Carrier');
  });

  test('PUT /returns/:id', async () => {
    mockOverrides['returnRequest.findFirst'] = async () => ({ id: 'ret-1', companyId: 'comp-1' });
    mockOverrides['returnRequest.update'] = async ({ include }) => ({
      id: 'ret-1', shippingCompany: load(include.shippingCompany),
    });

    const res = await request(app).put('/returns/ret-1').send({ shippingCompanyId: 'sc-1' });

    expect(res.status).toBe(200);
    expectNoSecrets(res.body);
    expect(JSON.stringify(res.body)).toContain('Carrier');
  });

  test('GET /returns/return-shipping-companies', async () => {
    const withTypes = { ...carrierRow(), returnTypes: [{ id: 'type-1' }] };
    mockOverrides['shippingCompany.findMany'] = async () => [{ ...withTypes, id: 'sc-2', slug: 'other' }];
    mockOverrides['shippingCompany.upsert'] = async () => withTypes;
    mockOverrides['company.findUnique'] = async () => ({ turboEnabled: true });

    const res = await request(app).get('/returns/return-shipping-companies');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].returnTypes).toEqual([{ id: 'type-1' }]);
    expectNoSecrets(res.body);
  });

  test.each([
    ['get', '/shipping-companies'],
    ['get', '/shipping-companies?page=1'],
    ['get', '/shipping-companies/active-carriers'],
    ['get', '/shipping-companies/sc-1'],
    ['post', '/shipping-companies/ensure-defaults'],
    ['post', '/shipping-companies/demo-carriers'],
    ['post', '/shipping-companies'],
    ['put', '/shipping-companies/sc-1'],
    ['patch', '/shipping-companies/sc-1/toggle'],
  ])('%s %s', async (method, url) => {
    const row = async () => carrierRow();
    mockOverrides['shippingCompany.findMany'] = async () => [carrierRow()];
    for (const name of ['findFirst', 'create', 'update', 'upsert']) mockOverrides[`shippingCompany.${name}`] = row;
    mockOverrides['company.update'] = async () => ({});

    const res = await request(app)[method](url).send(method === 'get' ? undefined : { name: 'Carrier' });

    expect(res.status).toBe(200);
    expectNoSecrets(res.body);
    const [company] = [].concat(res.body.data);
    expect(company).toMatchObject({ id: 'sc-1', apiKey: null, hasApiCredentials: true });
    // What the settings screens still read.
    expect(JSON.parse(company.settings)).toMatchObject({
      username: 'account-name',
      mainClientCode: '123',
      logoUrl: 'https://cdn.test/logo.png',
      shipmentCreateTrigger: 'ON_CONFIRM',
    });
  });

  test('the shipment tracking tool of the employee agent returns the carrier name only', async () => {
    mockOverrides['order.findFirst'] = async ({ select }) => ({
      orderNumber: 'ORD-1', status: 'SHIPPED', shippingCompany: load(select.shippingCompany),
    });
    const { trackShipment } = require('../../services/ai/employeeAgentToolsService');

    const result = await trackShipment('comp-1', { orderNumber: 'ORD-1' });

    expect(result.carrier).toBe('Carrier');
    expectNoSecrets(result);
  });
});

describe('saving the redacted form keeps the stored credentials', () => {
  const save = async (stored, body) => {
    const writes = {};
    mockOverrides['shippingCompany.findFirst'] = async () => stored;
    mockOverrides['shippingCompany.update'] = async ({ data }) => {
      writes.carrier = data;
      return { ...stored, ...data };
    };
    mockOverrides['company.update'] = async ({ data }) => {
      writes.company = { ...writes.company, ...data };
      return {};
    };
    const res = await request(app).put('/shipping-companies/sc-1').send(body);
    expect(res.status).toBe(200);
    expectNoSecrets(res.body);
    return { ...writes, settings: JSON.parse(writes.carrier.settings) };
  };

  test.each([
    ['the settings form', { apiKey: '', username: 'account-name', password: '', apiPassword: '', settings: '{"username":"account-name"}' }],
    ['a settings-only save', { settings: '{"shipmentCreateTrigger":"ON_READY"}' }],
    ['a save without settings', { dailyLimit: '5' }],
  ])('%s', async (_name, body) => {
    const { carrier, company, settings } = await save(carrierRow(), body);

    expect(carrier.apiKey).toBe(FAKE.apiKey);
    expect(settings).toMatchObject({
      apiKey: FAKE.settingsApiKey,
      password: FAKE.password,
      apiPassword: FAKE.apiPassword,
      webhookToken: FAKE.webhookToken,
    });
    expect(company).toMatchObject({ turboApiKey: FAKE.apiKey, turboEnabled: true });
  });

  test('a new key replaces the stored one everywhere', async () => {
    const { carrier, company, settings } = await save(carrierRow(), {
      apiKey: 'fake-new-key', settings: '{"apiKey":"fake-new-key"}',
    });

    expect(carrier.apiKey).toBe('fake-new-key');
    expect(settings.apiKey).toBe('fake-new-key');
    expect(company.turboApiKey).toBe('fake-new-key');
  });

  test('a new LG password drops the login cached for the old one', async () => {
    const lg = carrierRow({ providerKey: 'LG_EXPRESS', slug: 'lg-express' });
    const { settings } = await save(lg, { password: 'fake-new-password', settings: '{"username":"account-name"}' });

    expect(settings.password).toBe('fake-new-password');
    expect(settings.cachedToken).toBeUndefined();
  });
});
