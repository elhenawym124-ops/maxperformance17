/**
 * Regression: Turbo webhook must prove tenant identity before touching orders.
 *
 * Vulnerability (pre-fix): the handler accepted any payload that matched an
 * order by number in ANY company, then derived companyId from that order —
 * so an unauthenticated POST could mark another tenant's order DELIVERED.
 */
const express = require('express');
const request = require('supertest');

const COMPANY_A = { id: 'company-a', name: 'Swan' };
const COMPANY_B = { id: 'company-b', name: 'Flora' };
const TOKEN_A = 'token-company-a-secret';

let orderRows = [];
let guestOrderRows = [];

const mockPrisma = {
  company: {
    findFirst: jest.fn(({ where }) => {
      const wanted = where?.OR?.flatMap((clause) => Object.values(clause)) || [];
      if (wanted.includes(TOKEN_A)) return Promise.resolve(COMPANY_A);
      return Promise.resolve(null);
    }),
  },
  order: {
    findFirst: jest.fn(({ where }) => {
      const row = orderRows.find((r) => {
        if (where?.companyId && r.companyId !== where.companyId) return false;
        return where?.OR?.some((clause) => String(Object.values(clause)[0]) === r.orderNumber);
      });
      return Promise.resolve(row || null);
    }),
  },
  guestOrder: {
    findFirst: jest.fn(() => Promise.resolve(null)),
  },
};

const mockAddTurboWebhook = jest.fn(() => Promise.resolve({ id: 'job-1' }));
const mockSyncTurboStatusToOrder = jest.fn(() => Promise.resolve({ success: true }));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn((fn) => fn().catch(() => null)),
}));

jest.mock('../../services/turboWebhookQueue', () => ({
  addTurboWebhook: (...args) => mockAddTurboWebhook(...args),
}));

jest.mock('../../services/turboStatusSyncService', () => ({
  syncTurboStatusToOrder: (...args) => mockSyncTurboStatusToOrder(...args),
}));

const webhookRouter = require('../../routes/turboWebhook');

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/turbo-webhook', webhookRouter);
  return app;
};

const post = (app, body, headers = {}) =>
  request(app)
    .post('/api/v1/turbo-webhook/webhook')
    .set(headers)
    .send(body);

describe('Turbo webhook tenant isolation', () => {
  let app;

  beforeEach(() => {
    app = buildApp();
    orderRows = [
      { id: 'order-b-1', orderNumber: 'B-1001', companyId: COMPANY_B.id },
      { id: 'order-a-1', orderNumber: 'A-2002', companyId: COMPANY_A.id },
    ];
    guestOrderRows = [];
    mockAddTurboWebhook.mockClear();
    mockSyncTurboStatusToOrder.mockClear();
    delete process.env.TURBO_WEBHOOK_ALLOW_UNTOKENED;
  });

  it('drops an unauthenticated webhook even when the order number exists (other tenant)', async () => {
    const res = await post(app, { order_number: 'B-1001', status: 7 });

    expect(res.status).toBe(200); // still 200 so Turbo stops retrying
    expect(mockAddTurboWebhook).not.toHaveBeenCalled();
    expect(mockSyncTurboStatusToOrder).not.toHaveBeenCalled();
  });

  it('drops a valid token whose target order belongs to another company', async () => {
    const res = await post(
      app,
      { order_number: 'B-1001', status: 7 },
      { Authorization: `Bearer ${TOKEN_A}` }
    );

    expect(res.status).toBe(200);
    expect(mockAddTurboWebhook).not.toHaveBeenCalled();
  });

  it('drops a forged token', async () => {
    await post(app, { order_number: 'A-2002', status: 7 }, { 'x-webhook-token': 'forged' });

    expect(mockAddTurboWebhook).not.toHaveBeenCalled();
  });

  it('accepts a valid token for its own order and keeps the company scope', async () => {
    const res = await post(
      app,
      { order_number: 'A-2002', status: 7 },
      { Authorization: `Bearer ${TOKEN_A}` }
    );

    expect(res.status).toBe(200);
    expect(mockAddTurboWebhook).toHaveBeenCalledTimes(1);
    const payload = mockAddTurboWebhook.mock.calls[0][0];
    expect(payload.companyId).toBe(COMPANY_A.id);
    expect(payload.orderNumber).toBe('A-2002');
    expect(payload.rawStatus).toBe(7);
  });

  it('accepts the token via query string (webhook URL registered at the carrier)', async () => {
    await request(app)
      .post(`/api/v1/turbo-webhook/webhook?token=${TOKEN_A}`)
      .send({ order_number: 'A-2002', status: 7 });

    expect(mockAddTurboWebhook).toHaveBeenCalledTimes(1);
  });

  it('legacy escape hatch restores old behaviour only when explicitly enabled', async () => {
    process.env.TURBO_WEBHOOK_ALLOW_UNTOKENED = 'true';

    await post(app, { order_number: 'B-1001', status: 7 });

    expect(mockAddTurboWebhook).toHaveBeenCalledTimes(1);
    expect(mockAddTurboWebhook.mock.calls[0][0].companyId).toBe(COMPANY_B.id);
  });
});
