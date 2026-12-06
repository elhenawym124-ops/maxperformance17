'use strict';

describe('Package 2: Order Webhooks Filters, includeFields Projection, Retries & Auto-Disable', () => {
  let service;
  let mockPrisma;
  let originalFetch;
  let logs;
  let configs;

  beforeEach(() => {
    jest.resetModules();
    process.env.WEBHOOK_RETRY_DELAYS_MS = '5000,10000,20000,40000,80000,160000,320000';

    logs = new Map();
    configs = new Map([
      ['wh-1', {
        id: 'wh-1',
        companyId: 'comp-1',
        name: 'Primary ERP',
        url: 'https://hooks.example.com/orders',
        secret: 'whsec_test_secret_123456',
        isActive: true,
        events: 'orders/create,orders/paid',
        includeFields: 'id,orderNumber,total',
        filters: { statuses: ['CONFIRMED'], minTotal: 200 },
        headers: null,
        consecutiveFailures: 0,
        autoDisabledReason: null,
      }],
    ]);

    mockPrisma = {
      $queryRawUnsafe: jest.fn(async (sql, ...args) => {
        if (sql.includes('UPDATE "order_webhook_logs"') && sql.includes('RETURNING "id"')) {
          const id = args[0];
          const row = logs.get(id);
          if (row && row.status === 'RETRY_SCHEDULED') {
            row.status = 'RETRY_PROCESSING';
            return [{ id }];
          }
          return [];
        }
        if (sql.includes('FROM "order_webhook_configs"')) {
          return [...configs.values()].filter((c) => c.isActive);
        }
        if (sql.includes('FROM "order_webhook_logs"') && sql.includes('RETRY_SCHEDULED')) {
          return [...logs.values()]
            .filter((l) => l.status === 'RETRY_SCHEDULED')
            .map((l) => {
              const cfg = configs.get(l.webhookId);
              return {
                ...l,
                url: cfg.url,
                secret: cfg.secret,
                isActive: cfg.isActive,
                consecutiveFailures: cfg.consecutiveFailures,
              };
            });
        }
        return [];
      }),
      $executeRawUnsafe: jest.fn(async (sql, ...args) => {
        if (sql.includes('INSERT INTO "order_webhook_logs"')) {
          const [id, webhookId, companyId, event, orderId, orderNumber, payload, , responseStatus, responseBody, durationMs, isSuccess, attemptCount, nextRetryAt, status, error] = args;
          logs.set(id, { id, webhookId, companyId, event, orderId, orderNumber, payload, responseStatus, responseBody, durationMs, isSuccess, attemptCount, nextRetryAt, status, error });
          return 1;
        }
        if (sql.includes('UPDATE "order_webhook_logs"')) {
          const [responseStatus, responseBody, durationMs, isSuccess, attemptCount, nextRetryAt, status, error, logId] = args;
          const row = logs.get(logId);
          if (row) {
            Object.assign(row, { responseStatus, responseBody, durationMs, isSuccess, attemptCount, nextRetryAt, status, error });
          }
          return 1;
        }
        if (sql.includes('UPDATE "order_webhook_configs"')) {
          const id = args[7];
          const cfg = configs.get(id);
          if (cfg) {
            const isSuccess = Boolean(args[4]);
            const shouldDisable = Boolean(args[5]);
            cfg.consecutiveFailures = isSuccess ? 0 : cfg.consecutiveFailures + 1;
            if (shouldDisable) {
              cfg.isActive = false;
              cfg.autoDisabledReason = args[6];
            }
          }
          return 1;
        }
        return 0;
      }),
    };

    jest.doMock('../../services/sharedDatabase', () => ({
      getSharedPrismaClient: () => mockPrisma,
      getSharedPrismaClientAsync: async () => mockPrisma,
    }));

    originalFetch = global.fetch;
    service = require('../../services/orderWebhookService');
  });

  afterEach(() => {
    delete process.env.WEBHOOK_RETRY_DELAYS_MS;
    global.fetch = originalFetch;
  });

  it('exposes 12 webhook topics and accurately evaluates filters and includeFields projection', () => {
    expect(service.WEBHOOK_TOPICS.length).toBe(12);

    const matchingEnvelope = {
      event: 'orders/create',
      eventId: 'evt_1',
      timestamp: '2026-12-06T00:00:00Z',
      data: { id: 'ord-1', orderNumber: 'ORD-9', status: 'CONFIRMED', total: 250, customerPhone: '0100000000' },
    };
    const wrongStatus = { data: { status: 'PENDING', total: 250 } };
    const lowTotal = { data: { status: 'CONFIRMED', total: 50 } };

    expect(service.matchesWebhookFilters(matchingEnvelope, { statuses: ['CONFIRMED'], minTotal: 200 })).toBe(true);
    expect(service.matchesWebhookFilters(wrongStatus, { statuses: ['CONFIRMED'], minTotal: 200 })).toBe(false);
    expect(service.matchesWebhookFilters(lowTotal, { statuses: ['CONFIRMED'], minTotal: 200 })).toBe(false);

    const projected = service.projectWebhookPayload(matchingEnvelope, ['id', 'total']);
    expect(projected.event).toBe('orders/create');
    expect(projected.data).toEqual({ id: 'ord-1', total: 250 });
  });

  it('schedules retry on transient 503 failure, stores clean payload without _meta, and delivers on retry', async () => {
    global.fetch = jest.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, text: async () => 'upstream busy' })
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => 'ok' });

    await service.triggerDomainWebhook({
      event: 'orders/create',
      companyId: 'comp-1',
      entityId: 'ord-1',
      entityRef: 'ORD-100',
      data: { id: 'ord-1', orderNumber: 'ORD-100', status: 'CONFIRMED', total: 500, secretNote: 'hidden' },
    });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setTimeout(r, 15));

    expect(logs.size).toBe(1);
    const [logged] = [...logs.values()];
    expect(logged.status).toBe('RETRY_SCHEDULED');
    expect(logged.nextRetryAt).toBeInstanceOf(Date);
    expect(logged.attemptCount).toBe(1);
    const parsedSavedPayload = JSON.parse(logged.payload);
    expect(parsedSavedPayload._meta).toBeUndefined();
    expect(parsedSavedPayload.data).toEqual({ id: 'ord-1', orderNumber: 'ORD-100', total: 500 });

    const processed = await service.processDueWebhookRetries();
    expect(processed).toBe(1);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(logged.status).toBe('DELIVERED');
    expect(logged.attemptCount).toBe(2);
    expect(configs.get('wh-1').consecutiveFailures).toBe(0);
  });

  it('auto-disables webhook endpoint when final retry reaches 25 consecutive failures', async () => {
    const cfg = configs.get('wh-1');
    cfg.consecutiveFailures = 24;
    logs.set('log-final', {
      id: 'log-final',
      webhookId: 'wh-1',
      companyId: 'comp-1',
      event: 'orders/create',
      orderId: 'ord-2',
      orderNumber: 'ORD-200',
      payload: JSON.stringify({ event: 'orders/create', data: { id: 'ord-2' } }),
      attemptCount: 8,
      status: 'RETRY_SCHEDULED',
      nextRetryAt: new Date(Date.now() - 1000),
    });

    global.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'down' });

    const processed = await service.processDueWebhookRetries();
    expect(processed).toBe(1);
    expect(logs.get('log-final').status).toBe('FAILED');
    expect(cfg.isActive).toBe(false);
    expect(cfg.autoDisabledReason).toBeTruthy();
  });

  it('prevents duplicate retry execution via atomic claim and webhookRetryCron.tick guard', async () => {
    const cron = require('../../cron/webhookRetryCron');
    logs.set('log-race', {
      id: 'log-race',
      webhookId: 'wh-1',
      companyId: 'comp-1',
      event: 'orders/create',
      orderId: 'ord-3',
      orderNumber: 'ORD-300',
      payload: JSON.stringify({ event: 'orders/create', data: { id: 'ord-3' } }),
      attemptCount: 1,
      status: 'RETRY_SCHEDULED',
      nextRetryAt: new Date(Date.now() - 1000),
    });

    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, text: async () => 'ok' });

    const [c1, c2] = await Promise.all([
      service.processDueWebhookRetries(),
      service.processDueWebhookRetries(),
    ]);
    expect(c1 + c2).toBe(1);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    const zeroMore = await cron.tick();
    expect(zeroMore).toBe(0);
  });
});
