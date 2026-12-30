/** Runs the real sign-in and service against two companies' made-up invoices. */
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const tenantContext = require('../../services/tenantContext');

let mockInvoices;
let mockUser;
let mockMemberships;

const mockMatches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);
const mockFind = async ({ where }) => {
  const row = mockInvoices.find((invoice) => mockMatches(invoice, where));
  return row ? { ...row } : null;
};
const mockOrders = [
  { id: 'order-own', orderNumber: 'ORD-1', companyId: 'company-a', orderItems: [], total: 10, subtotal: 10 },
  { id: 'order-other', orderNumber: 'ORD-2', companyId: 'company-b', orderItems: [], total: 10, subtotal: 10 },
];
// Like services/sharedDatabase, which adds the signed-in company to findFirst and findMany.
const mockOrdersInContext = () => mockOrders.filter((order) => order.companyId === tenantContext.getCompanyId());

const mockPrisma = {
  user: { findUnique: jest.fn(async () => mockUser) },
  userCompany: {
    findUnique: jest.fn(async ({ where }) => {
      const role = mockMemberships[where.userId_companyId.companyId];
      return role ? { role, isActive: true } : null;
    }),
    count: jest.fn(async () => Object.keys(mockMemberships).length),
  },
  orderInvoice: {
    findFirst: jest.fn(mockFind),
    findUnique: jest.fn(mockFind),
    findMany: jest.fn(async ({ where }) => mockInvoices.filter((row) => where.orderId.in.includes(row.orderId))),
    update: jest.fn(async ({ where, data }) => ({ ...(await mockFind({ where })), ...data })),
    delete: jest.fn(mockFind),
  },
  orderInvoiceSettings: { findMany: jest.fn(async () => []) },
  order: {
    findUnique: jest.fn(async ({ where }) => mockOrders.find((order) => order.id === where.id) || null),
    findFirst: jest.fn(async ({ where }) => mockOrdersInContext().find((order) => where.OR.some((c) => c.id === order.id)) || null),
    findMany: jest.fn(async ({ where }) => mockOrdersInContext().filter((order) => where.OR[0].id.in.includes(order.id))),
    update: jest.fn(async () => ({})),
  },
  guestOrder: { findFirst: jest.fn(async () => null), findMany: jest.fn(async () => []) },
  company: { findUnique: jest.fn(async () => ({ settings: null })) },
  activityLog: { create: jest.fn(async () => ({})), findFirst: jest.fn(async () => null) },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (operation) => operation(),
}));
jest.mock('../../services/permissionService', () => ({ getUserPermissions: async () => [], hasPermission: () => false }));
jest.mock('../../middleware/checkAppAccess', () => ({ checkAppAccess: () => (req, res, next) => next() }));

const ENDPOINTS = [
  ['get', (row) => `/${row.id}`],
  ['get', (row) => `/order/${row.orderId}`],
  ['get', (row) => `/number/${row.invoiceNumber}`],
  ['put', (row) => `/${row.id}`, { notes: 'x' }],
  ['put', (row) => `/${row.id}/payment-status`, { paymentStatus: 'PAID' }],
  ['post', (row) => `/${row.id}/print`],
  ['post', (row) => `/${row.id}/email`],
  ['delete', (row) => `/${row.id}`],
];

describe('order invoice routes', () => {
  const original = { secret: process.env.JWT_SECRET, service: process.env.AI_SERVICE_TOKEN };
  let app;
  let own;
  let other;

  const send = ([method, path, body], row, { company = 'company-a', token } = {}) => {
    const call = request(app)[method](`/api/v1/order-invoices${path(row)}`)
      .set('Authorization', `Bearer ${token || jwt.sign({ userId: 'u1', companyId: 'company-a' }, process.env.JWT_SECRET)}`)
      .set('X-Company-Id', company);
    return body ? call.send(body) : call;
  };
  const expectNothingWritten = () => {
    for (const write of [mockPrisma.orderInvoice.update, mockPrisma.orderInvoice.delete, mockPrisma.order.update, mockPrisma.activityLog.create]) {
      expect(write).not.toHaveBeenCalled();
    }
  };

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-secret-for-order-invoice-routes';
    process.env.AI_SERVICE_TOKEN = 'test-service-token';
    for (const level of ['log', 'warn', 'error']) jest.spyOn(console, level).mockImplementation(() => {});
    app = express();
    app.use(express.json());
    app.use('/api/v1/order-invoices', require('../../routes/orderInvoiceRoutes'));
  });

  afterAll(() => {
    for (const [name, value] of [['JWT_SECRET', original.secret], ['AI_SERVICE_TOKEN', original.service]]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    own = { id: 'inv-own', invoiceNumber: 'INV-1', orderId: 'order-own', companyId: 'company-a', printCount: 0 };
    other = { id: 'inv-other', invoiceNumber: 'INV-2', orderId: 'order-other', companyId: 'company-b', printCount: 0 };
    mockInvoices = [own, other];
    mockUser = { id: 'u1', role: 'OWNER', companyId: 'company-a', isActive: true };
    mockMemberships = { 'company-a': 'OWNER' };
  });

  describe.each(ENDPOINTS)('%s %s', (...endpoint) => {
    it('works on an invoice of the company', async () => {
      const response = await send(endpoint, own);
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    it('answers 404 otherwise, and changes nothing', async () => {
      const response = await send(endpoint, other);
      expect(response.status).toBe(404);
      expect(response.body.data).toBeUndefined();
      expectNothingWritten();
    });
  });

  it('follows the company a member of several companies switched to', async () => {
    mockMemberships['company-b'] = 'AGENT';
    expect((await send(ENDPOINTS[0], other)).status).toBe(404);
    expect((await send(ENDPOINTS[0], other, { company: 'company-b' })).status).toBe(200);
  });

  it('follows the company a super admin or the AI service works on', async () => {
    mockUser = { ...mockUser, role: 'SUPER_ADMIN' };
    for (const token of [undefined, 'test-service-token']) {
      expect((await send(ENDPOINTS[4], other, { company: 'company-b', token })).status).toBe(200);
      expect((await send(ENDPOINTS[4], other, { token })).status).toBe(404);
    }
  });

  it('answers 404 for an invoice that does not exist', async () => {
    expect((await send(ENDPOINTS[7], { ...own, id: 'missing' })).status).toBe(404);
  });

  it('answers 404 when the account has no company yet', async () => {
    mockUser = { ...mockUser, companyId: null };
    const token = jwt.sign({ userId: 'u1' }, process.env.JWT_SECRET);
    const response = await request(app).get('/api/v1/order-invoices/inv-other').set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(404);
  });

  it('generates only for orders of the company', async () => {
    const generate = ['post', (row) => `/generate/${row.orderId}`];
    expect((await send(generate, own)).body.data.id).toBe('inv-own');
    const refused = await send(generate, other);
    expect(refused.body.success).toBe(false);
    expect(refused.body.data).toBeUndefined();

    const bulk = await send(['post', () => '/bulk-generate', { orderIds: ['order-own', 'order-other'] }], own);
    expect(bulk.body.data.invoices.map((invoice) => invoice.id)).toEqual(['inv-own']);
    expect(bulk.body.data.failed.map((entry) => entry.orderId)).toEqual(['order-other']);
  });
});
