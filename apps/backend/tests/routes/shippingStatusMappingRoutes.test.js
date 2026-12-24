const express = require('express');
const request = require('supertest');

let mockCurrentUser = { id: 'user-1', companyId: 'company-1', role: 'OWNER' };
let mockPermissions = [];
let mockCompanyRecord = { id: 'company-1', settings: JSON.stringify({}) };
let mockCustomStatuses = [];
const mockCarriers = [
  { id: 'carrier-turbo', name: 'Turbo', providerKey: 'TURBO', isActive: true },
  { id: 'carrier-mega', name: 'Mega (ميجا)', providerKey: 'MEGA', isActive: true },
  { id: 'carrier-manual', name: 'Manual', providerKey: 'MANUAL', isActive: false },
];

const mockPrisma = {
  company: {
    findUnique: jest.fn(async ({ where }) =>
      where.id === 'company-1' ? { ...mockCompanyRecord } : null,
    ),
    update: jest.fn(async ({ where, data }) => {
      mockCompanyRecord = { ...mockCompanyRecord, settings: data.settings };
      return { ...mockCompanyRecord };
    }),
  },
  shippingCompany: {
    findMany: jest.fn(async () => mockCarriers),
    findFirst: jest.fn(async ({ where }) =>
      mockCarriers.find((carrier) => carrier.id === where.id) || null,
    ),
  },
  orderStatusConfig: {
    findMany: jest.fn(async () => mockCustomStatuses),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock('../../services/orderWebhookService', () => ({
  invalidateWebhookCache: jest.fn(),
}));

jest.mock('../../services/permissionService', () => ({
  getUserPermissions: jest.fn(async () => mockPermissions),
  hasPermission: jest.fn((permissions, key) => {
    if (Array.isArray(key)) return key.some((candidate) => permissions.includes(candidate));
    return permissions.includes(key);
  }),
}));

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    if (!mockCurrentUser) return res.status(401).json({ error: 'Authentication required' });
    req.user = mockCurrentUser;
    return next();
  },
}));

const settingsRoutes = require('../../routes/settingsRoutes');
const app = express();
app.use(express.json());
app.use('/api/v1/settings', settingsRoutes);

describe('Generic shipping status mapping routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentUser = { id: 'user-1', companyId: 'company-1', role: 'OWNER', firstName: 'مدير' };
    mockPermissions = [];
    mockCompanyRecord = { id: 'company-1', settings: JSON.stringify({}) };
    mockCustomStatuses = [];
  });

  it('lists providers with their profiles and payment options', async () => {
    const res = await request(app).get('/api/v1/settings/shipping-status-mappings');

    expect(res.status).toBe(200);
    expect(res.body.data.providers).toHaveLength(3);
    const mega = res.body.data.providers.find((provider) => provider.providerKey === 'MEGA');
    expect(mega).toMatchObject({
      name: 'Mega (ميجا)',
      supported: true,
      customized: false,
      carrierIds: ['carrier-mega'],
    });
    expect(mega.statuses.map((status) => status.key)).toContain('DELIVERED');
    expect(mega.mapping.DELIVERED).toEqual({ orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' });
    expect(res.body.data.providers.find((provider) => provider.providerKey === 'MANUAL'))
      .toMatchObject({ supported: false });
    expect(res.body.data.canEdit).toBe(true);
    expect(res.body.data.paymentStatuses.map((option) => option.value)).toEqual(
      expect.arrayContaining(['PENDING', 'COMPLETED', 'PARTIALLY_PAID', 'FAILED', 'REFUNDED']),
    );
  });

  it('marks a view-only user as read-only', async () => {
    mockCurrentUser = { id: 'agent-1', companyId: 'company-1', role: 'AGENT' };
    mockPermissions = ['orders.turbo.view'];

    const res = await request(app).get('/api/v1/settings/shipping-status-mappings');

    expect(res.status).toBe(200);
    expect(res.body.data.canEdit).toBe(false);
  });

  it('saves independent order/payment mapping and writes auditable history for Mega', async () => {
    const res = await request(app)
      .put('/api/v1/settings/shipping-status-mappings/MEGA')
      .send({
        mapping: {
          DELIVERED: { orderStatus: 'PROCESSING', paymentStatus: 'REFUNDED' },
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.data.changed).toBe(true);
    expect(res.body.data.mapping.DELIVERED).toEqual({
      orderStatus: 'PROCESSING',
      paymentStatus: 'REFUNDED',
    });
    expect(res.body.data.mapping.PROCESSING).toEqual({
      orderStatus: 'PROCESSING',
      paymentStatus: null,
    });
    expect(res.body.data.history[0].byName).toBe('مدير');
    expect(res.body.data.history[0].changes[0].key).toBe('DELIVERED');

    const saved = JSON.parse(mockCompanyRecord.settings).carrierStatusMappings.MEGA;
    expect(saved.mapping.DELIVERED.paymentStatus).toBe('REFUNDED');
    expect(saved.history).toHaveLength(1);
  });

  it('mirrors Turbo order-status mapping into the legacy field for old API consumers', async () => {
    const res = await request(app)
      .put('/api/v1/settings/shipping-status-mappings/TURBO')
      .send({ mapping: { DELIVERED: { orderStatus: null, paymentStatus: 'PENDING' } } });

    expect(res.status).toBe(200);
    const settings = JSON.parse(mockCompanyRecord.settings);
    expect(settings.turboStatusMapping.delivered).toEqual({ orderStatus: null });
    expect(settings.carrierStatusMappings.TURBO.mapping.DELIVERED.paymentStatus).toBe('PENDING');
  });

  it('saves, lists, and resets a per-account override', async () => {
    const saved = await request(app)
      .put('/api/v1/settings/shipping-status-mappings/MEGA')
      .send({
        shippingCompanyId: 'carrier-mega',
        mapping: { DELIVERED: { orderStatus: 'DELIVERED', paymentStatus: 'PARTIALLY_PAID' } },
      });
    expect(saved.status).toBe(200);
    expect(saved.body.data.shippingCompanyId).toBe('carrier-mega');
    const settings = JSON.parse(mockCompanyRecord.settings);
    expect(settings.carrierStatusAccountMappings['carrier-mega'].mapping.DELIVERED)
      .toEqual({ orderStatus: 'DELIVERED', paymentStatus: 'PARTIALLY_PAID' });
    expect(settings.carrierStatusMappings?.MEGA).toBeUndefined();

    const listed = await request(app).get('/api/v1/settings/shipping-status-mappings');
    const mega = listed.body.data.providers.find((provider) => provider.providerKey === 'MEGA');
    expect(mega.accounts[0]).toMatchObject({ id: 'carrier-mega', hasOverride: true });
    expect(mega.accounts[0].mapping.DELIVERED.paymentStatus).toBe('PARTIALLY_PAID');
    expect(mega.mapping.DELIVERED.paymentStatus).toBe('COMPLETED');

    const reset = await request(app)
      .delete('/api/v1/settings/shipping-status-mappings/MEGA/accounts/carrier-mega');
    expect(reset.status).toBe(200);
    expect(reset.body.data.changed).toBe(true);
    expect(JSON.parse(mockCompanyRecord.settings).carrierStatusAccountMappings?.['carrier-mega']).toBeUndefined();
  });

  it('saves raw Mega status overrides and rejects unknown raw keys', async () => {
    const saved = await request(app)
      .put('/api/v1/settings/shipping-status-mappings/MEGA')
      .send({
        mapping: { OUT_FOR_DELIVERY: { orderStatus: 'DELIVERED', paymentStatus: null } },
        rawMapping: { 150: { orderStatus: 'PROCESSING', paymentStatus: null } },
      });
    expect(saved.status).toBe(200);
    expect(saved.body.data.rawMapping['150']).toEqual({
      orderStatus: 'PROCESSING',
      paymentStatus: null,
    });
    const megaState = JSON.parse(mockCompanyRecord.settings).carrierStatusMappings.MEGA;
    expect(megaState.rawMapping['150'].orderStatus).toBe('PROCESSING');

    const listed = await request(app).get('/api/v1/settings/shipping-status-mappings');
    const mega = listed.body.data.providers.find((provider) => provider.providerKey === 'MEGA');
    expect(mega.rawStatuses).toHaveLength(50);
    expect(mega.rawMapping['150'].orderStatus).toBe('PROCESSING');

    const invalid = await request(app)
      .put('/api/v1/settings/shipping-status-mappings/MEGA')
      .send({ mapping: {}, rawMapping: { 99999: { orderStatus: 'PROCESSING', paymentStatus: null } } });
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe('INVALID_RAW_SHIPPING_MAPPING_KEYS');
  });

  it('rejects an invalid payment target and unknown source statuses', async () => {
    const badPayment = await request(app)
      .put('/api/v1/settings/shipping-status-mappings/MEGA')
      .send({ mapping: { DELIVERED: { orderStatus: 'DELIVERED', paymentStatus: 'NOT_A_PAYMENT' } } });
    expect(badPayment.status).toBe(400);
    expect(badPayment.body.code).toBe('INVALID_SHIPPING_STATUS_MAPPING');
    expect(badPayment.body.invalidStatuses).toEqual(['NOT_A_PAYMENT']);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();

    const badKey = await request(app)
      .put('/api/v1/settings/shipping-status-mappings/MEGA')
      .send({ mapping: { NOT_A_STATUS: { orderStatus: 'DELIVERED', paymentStatus: null } } });
    expect(badKey.status).toBe(400);
    expect(badKey.body.code).toBe('INVALID_SHIPPING_MAPPING_KEYS');
    expect(badKey.body.invalidKeys).toEqual(['NOT_A_STATUS']);
  });

  it('requires mapping write permission', async () => {
    mockCurrentUser = { id: 'agent-1', companyId: 'company-1', role: 'AGENT' };
    mockPermissions = ['orders.turbo.view'];

    const res = await request(app)
      .put('/api/v1/settings/shipping-status-mappings/MEGA')
      .send({ mapping: { DELIVERED: { orderStatus: null, paymentStatus: null } } });

    expect(res.status).toBe(403);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });
});
