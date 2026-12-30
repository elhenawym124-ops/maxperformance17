const express = require('express');
const request = require('supertest');

const SERVICE_TOKEN = 'test-service-token-123';

const fakeCustomer = {
  id: 'cust-1',
  companyId: 'comp-1',
  phone: '',
  phoneNormalized: null,
  firstContactAt: null,
  leadSource: null,
  metadata: null,
};

const prisma = {
  customer: {
    findFirst: jest.fn(async ({ where }) => {
      if (where.OR) return null;
      if (where.id === fakeCustomer.id) return { ...fakeCustomer };
      return null;
    }),
    update: jest.fn(async ({ where, data }) => ({ ...fakeCustomer, id: where.id, ...data })),
    create: jest.fn(async ({ data }) => ({ id: 'cust-new', ...data })),
  },
  conversation: {
    findFirst: jest.fn(async () => ({ id: 'conv-1', customerId: 'cust-1' })),
    updateMany: jest.fn(async () => ({ count: 1 })),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => prisma,
  getSharedPrismaClientAsync: async () => prisma,
}));

const router = require('../../routes/internalCustomerRoutes');

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/internal/customers', router);
  return app;
}

describe('POST /api/v1/internal/customers/upsert-by-phone', () => {
  beforeAll(() => {
    process.env.AI_SERVICE_TOKEN = SERVICE_TOKEN;
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects callers without the service token', async () => {
    const res = await request(buildApp())
      .post('/api/v1/internal/customers/upsert-by-phone')
      .send({ companyId: 'comp-1', phone: '01149336241' });

    expect(res.status).toBe(401);
    expect(prisma.customer.update).not.toHaveBeenCalled();
  });

  it('saves the phone on the conversation customer', async () => {
    const res = await request(buildApp())
      .post('/api/v1/internal/customers/upsert-by-phone')
      .set('Authorization', `Bearer ${SERVICE_TOKEN}`)
      .send({ companyId: 'comp-1', phone: '01149336241', conversationId: 'conv-1' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      customerId: 'cust-1',
      phone: '+201149336241',
      created: false,
      conflict: null,
    });
    expect(res.body.data.saved.phone).toBe(true);
    expect(res.body.data).toHaveProperty('followUp');
  });

  it('answers 400 for an unusable number', async () => {
    const res = await request(buildApp())
      .post('/api/v1/internal/customers/upsert-by-phone')
      .set('Authorization', `Bearer ${SERVICE_TOKEN}`)
      .send({ companyId: 'comp-1', phone: '12345' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_PHONE');
  });

  it('answers 400 when the company is missing', async () => {
    const res = await request(buildApp())
      .post('/api/v1/internal/customers/upsert-by-phone')
      .set('Authorization', `Bearer ${SERVICE_TOKEN}`)
      .send({ phone: '01149336241' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('COMPANY_REQUIRED');
  });
});
