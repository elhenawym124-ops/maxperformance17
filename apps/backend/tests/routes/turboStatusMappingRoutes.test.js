const express = require('express');
const request = require('supertest');

let mockCurrentUser = { id: 'user-1', companyId: 'company-1', role: 'OWNER' };
let mockPermissions = [];
let mockCompanyRecord = { id: 'company-1', settings: JSON.stringify({}) };
let mockCustomStatuses = [];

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

describe('Turbo status mapping routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentUser = { id: 'user-1', companyId: 'company-1', role: 'OWNER' };
    mockPermissions = [];
    mockCompanyRecord = { id: 'company-1', settings: JSON.stringify({}) };
    mockCustomStatuses = [];
  });

  it('requires an order/shipping permission to read the mapping', async () => {
    mockCurrentUser = { id: 'agent-1', companyId: 'company-1', role: 'AGENT' };
    mockPermissions = ['orders.view'];

    const res = await request(app).get('/api/v1/settings/turbo-status-mapping');

    expect(res.status).toBe(403);
    expect(mockPrisma.company.findUnique).not.toHaveBeenCalled();
  });

  it('allows a permitted reader to load the merged defaults', async () => {
    mockCurrentUser = { id: 'agent-1', companyId: 'company-1', role: 'AGENT' };
    mockPermissions = ['orders.shipping.view'];

    const res = await request(app).get('/api/v1/settings/turbo-status-mapping');

    expect(res.status).toBe(200);
    expect(res.body.data.mapping.delivered).toEqual({ orderStatus: 'DELIVERED' });
  });

  it('does not let a read-only role modify the mapping', async () => {
    mockCurrentUser = { id: 'agent-1', companyId: 'company-1', role: 'AGENT' };
    mockPermissions = ['orders.turbo.view'];

    const res = await request(app)
      .put('/api/v1/settings/turbo-status-mapping')
      .send({ mapping: { delivered: { orderStatus: null } } });

    expect(res.status).toBe(403);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });

  it('saves an explicit null as no order-status change and normalizes system codes', async () => {
    mockPermissions = ['orders.turbo.view'];

    const res = await request(app)
      .put('/api/v1/settings/turbo-status-mapping')
      .send({
        mapping: {
          delivered: { orderStatus: null },
          delayed: { orderStatus: 'delivered' },
          ignoredKey: { orderStatus: 'CANCELLED' },
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.data.mapping).toEqual({
      delivered: { orderStatus: null },
      delayed: { orderStatus: 'DELIVERED' },
    });
    const saved = JSON.parse(mockCompanyRecord.settings).turboStatusMapping;
    expect(saved).toEqual(res.body.data.mapping);
  });

  it('rejects an unknown target status without overwriting the mapping', async () => {
    const res = await request(app)
      .put('/api/v1/settings/turbo-status-mapping')
      .send({ mapping: { delivered: { orderStatus: 'NOT_A_REAL_STATUS' } } });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_TURBO_STATUS_MAPPING');
    expect(res.body.invalidStatuses).toEqual(['NOT_A_REAL_STATUS']);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });

  it('accepts an active custom status only when it maps to a valid system status', async () => {
    mockPermissions = ['orders.turbo.view'];
    mockCustomStatuses = [
      { code: 'CUSTOM_DELIVERED', mapsToSystem: 'DELIVERED' },
      { code: 'BROKEN_CUSTOM', mapsToSystem: null },
    ];

    const valid = await request(app)
      .put('/api/v1/settings/turbo-status-mapping')
      .send({ mapping: { delivered: { orderStatus: 'custom_delivered' } } });
    expect(valid.status).toBe(200);
    expect(valid.body.data.mapping.delivered).toEqual({ orderStatus: 'CUSTOM_DELIVERED' });

    const invalid = await request(app)
      .put('/api/v1/settings/turbo-status-mapping')
      .send({ mapping: { delivered: { orderStatus: 'BROKEN_CUSTOM' } } });
    expect(invalid.status).toBe(400);
    expect(invalid.body.invalidStatuses).toEqual(['BROKEN_CUSTOM']);
  });
});
