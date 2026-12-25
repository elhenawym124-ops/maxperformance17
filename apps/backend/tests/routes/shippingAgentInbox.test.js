/**
 * Shipping carrier-inbox API contract tests.
 *
 * These lock the behaviours that were broken in production:
 *  - replying to a carrier without a messaging adapter must NOT fake success
 *  - a failed carrier send must NOT append an OUTBOUND message or flip the status
 *  - opening a thread must persist the unread reset
 *  - thread detail must return the LATEST 50 messages in chronological order
 *  - the sync button must never inject hardcoded DEMO data into a tenant
 */
const express = require('express');
const request = require('supertest');

const socketEmit = jest.fn();
jest.mock('../../services/socketService', () => ({ emitToCompany: socketEmit }));

const getTicketAdapter = jest.fn();
jest.mock('../../services/shippingProviderService', () => ({ getTicketAdapter }));

const syncTickets = jest.fn();
const discoverTickets = jest.fn();
jest.mock('../../cron/carrierTicketSyncCron', () => ({ syncTickets, discoverTickets }));

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { id: 'user-1', companyId: 'company-1', role: 'OWNER', name: 'مدير المتجر' };
    next();
  },
}));

jest.mock('../../middleware/checkAppAccess', () => {
  const middleware = () => (_req, _res, next) => next();
  return { checkAppAccess: middleware, default: middleware };
});

const prismaMock = {
  carrierTicket: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    groupBy: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    upsert: jest.fn(),
  },
  carrierTicketMessage: {
    findMany: jest.fn(),
    create: jest.fn(),
  },
  order: { findFirst: jest.fn() },
  shipment: { findFirst: jest.fn() },
  company: { findUnique: jest.fn() },
  shippingCompany: { findFirst: jest.fn() },
  $executeRawUnsafe: jest.fn(),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => prismaMock,
  executeWithRetry: (fn) => fn(),
}));

const shippingAgentRoutes = require('../../routes/shippingAgentRoutes');

const TURBO_THREAD = {
  id: 'thread-1',
  companyId: 'company-1',
  providerKey: 'TURBO',
  externalId: '3180128',
  code: 'ORD-9001',
  subject: 'تأكيد عنوان الشحنة',
  status: 'PENDING_MERCHANT',
  unreadCount: 2,
  orderId: 'order-1',
  shipmentId: 'shipment-1',
};

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/shipping-agent', shippingAgentRoutes);
  return app;
}

function lastCreatedMessage() {
  return prismaMock.carrierTicketMessage.create.mock.calls[0]?.[0]?.data;
}

describe('carrier inbox API', () => {
  let app;

  beforeEach(() => {
    app = buildApp();
    jest.clearAllMocks();
    prismaMock.carrierTicket.update.mockResolvedValue({});
    prismaMock.carrierTicket.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.carrierTicketMessage.create.mockResolvedValue({ id: 'msg-new' });
    prismaMock.carrierTicket.groupBy.mockResolvedValue([
      { providerKey: 'TURBO', _count: { _all: 2 } },
    ]);
    prismaMock.order.findFirst.mockResolvedValue(null);
    prismaMock.shipment.findFirst.mockResolvedValue(null);
  });

  describe('GET /threads', () => {
    it('returns pagination metadata and passes every filter down', async () => {
      prismaMock.carrierTicket.findMany.mockResolvedValue([{ id: 'thread-1' }]);
      prismaMock.carrierTicket.count.mockResolvedValue(7);

      const res = await request(app)
        .get('/api/v1/shipping-agent/threads')
        .query({ status: 'OPEN', search: 'ORD-9001', providerKey: 'TURBO', limit: 10, unreadOnly: 'true' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.total).toBe(7);
      expect(res.body.hasMore).toBe(false);
      expect(res.body.nextCursor).toBeNull();
      expect(res.body.providers).toEqual([{ providerKey: 'TURBO', count: 2 }]);

      const where = prismaMock.carrierTicket.findMany.mock.calls[0][0].where;
      expect(where).toMatchObject({
        companyId: 'company-1',
        status: 'OPEN',
        providerKey: 'TURBO',
        unreadCount: { gt: 0 },
      });
      expect(where.OR).toHaveLength(3);
    });

    it('exposes a nextCursor when another page exists', async () => {
      prismaMock.carrierTicket.findMany.mockResolvedValue([
        { id: 'thread-3' },
        { id: 'thread-2' },
        { id: 'thread-1' },
      ]);
      prismaMock.carrierTicket.count.mockResolvedValue(3);

      const res = await request(app).get('/api/v1/shipping-agent/threads').query({ limit: 2 });

      expect(res.body.threads).toHaveLength(2);
      expect(res.body.hasMore).toBe(true);
      expect(res.body.nextCursor).toBe('thread-2');
    });
  });

  describe('GET /threads/:id', () => {
    it('returns the latest 50 messages in chronological order with order context', async () => {
      prismaMock.carrierTicket.findFirst.mockResolvedValue(TURBO_THREAD);
      prismaMock.carrierTicketMessage.findMany.mockResolvedValue([
        { id: 'm-newest', createdAt: new Date('2026-12-06T12:00:00Z') },
        { id: 'm-oldest', createdAt: new Date('2026-12-05T12:00:00Z') },
      ]);
      prismaMock.order.findFirst.mockResolvedValue({ id: 'order-1', orderNumber: 'ORD-9001' });
      getTicketAdapter.mockReturnValue({ reply: jest.fn(), getMessages: jest.fn() });

      const res = await request(app).get('/api/v1/shipping-agent/threads/thread-1');

      expect(res.status).toBe(200);
      expect(res.body.thread.messages.map((m) => m.id)).toEqual(['m-oldest', 'm-newest']);
      expect(res.body.thread.order).toEqual({ id: 'order-1', orderNumber: 'ORD-9001' });
      expect(res.body.capabilities.canReply).toBe(true);

      const messageQuery = prismaMock.carrierTicketMessage.findMany.mock.calls[0][0];
      expect(messageQuery.orderBy).toEqual({ createdAt: 'desc' });
      expect(messageQuery.take).toBe(50);
    });

    it('reports a thread without a messaging adapter as not replyable', async () => {
      prismaMock.carrierTicket.findFirst.mockResolvedValue({ ...TURBO_THREAD, providerKey: 'BOSTA' });
      prismaMock.carrierTicketMessage.findMany.mockResolvedValue([]);
      getTicketAdapter.mockReturnValue(require('../../services/shipping/adapters/manualTicketAdapter'));

      const res = await request(app).get('/api/v1/shipping-agent/threads/thread-1');

      expect(res.body.capabilities).toMatchObject({
        canReply: false,
        canSync: false,
        reason: 'PROVIDER_UNSUPPORTED',
      });
    });

    it('hands over the carrier support phone when the carrier has no reply API', async () => {
      prismaMock.carrierTicket.findFirst.mockResolvedValue({ ...TURBO_THREAD, providerKey: 'MEGA' });
      prismaMock.carrierTicketMessage.findMany.mockResolvedValue([]);
      prismaMock.shippingCompany.findFirst.mockResolvedValue({ name: 'Mega (ميجا)', phone: '01000000000' });
      getTicketAdapter.mockReturnValue(require('../../services/shipping/adapters/manualTicketAdapter'));

      const res = await request(app).get('/api/v1/shipping-agent/threads/thread-1');

      expect(res.body.capabilities).toMatchObject({
        reason: 'PROVIDER_UNSUPPORTED',
        supportContact: { name: 'Mega (ميجا)', phone: '01000000000' },
      });
      expect(prismaMock.shippingCompany.findFirst.mock.calls[0][0].where).toMatchObject({ providerKey: 'MEGA' });
    });

    it('resolves the order from the subject when the carrier ticket carries no orderId', async () => {
      prismaMock.carrierTicket.findFirst.mockResolvedValue({
        ...TURBO_THREAD,
        orderId: null,
        shipmentId: null,
        code: '39299197',
        subject: 'الأوردر ORD-831560-311 تم إلغاؤه من المتجر، والشحنة بوليصة 39299197',
      });
      prismaMock.carrierTicketMessage.findMany.mockResolvedValue([]);
      prismaMock.shipment.findFirst.mockResolvedValue(null);
      prismaMock.order.findFirst.mockImplementation(({ where }) =>
        Promise.resolve(
          where.orderNumber === 'ORD-831560-311'
            ? { id: 'order-831', orderNumber: 'ORD-831560-311' }
            : null,
        ),
      );

      const res = await request(app).get('/api/v1/shipping-agent/threads/thread-1');

      expect(res.body.thread.order).toEqual({ id: 'order-831', orderNumber: 'ORD-831560-311' });
      const lookedUp = prismaMock.order.findFirst.mock.calls.map((call) => call[0].where.orderNumber);
      expect(lookedUp).toContain('ORD-831560-311');
    });

    it('links the shipment by waybill number and follows it back to the order', async () => {
      prismaMock.carrierTicket.findFirst.mockResolvedValue({
        ...TURBO_THREAD,
        orderId: null,
        shipmentId: null,
        code: '39299197',
        subject: 'استفسار عن الشحنة',
      });
      prismaMock.carrierTicketMessage.findMany.mockResolvedValue([]);
      prismaMock.shipment.findFirst.mockResolvedValue({
        id: 'ship-1',
        orderId: 'order-ship',
        trackingNumber: '39299197',
        status: 'IN_TRANSIT',
      });
      prismaMock.order.findFirst.mockImplementation(({ where }) =>
        Promise.resolve(
          where.id === 'order-ship' ? { id: 'order-ship', orderNumber: 'ORD-555' } : null,
        ),
      );

      const res = await request(app).get('/api/v1/shipping-agent/threads/thread-1');

      expect(res.body.thread.shipment).toMatchObject({ trackingNumber: '39299197' });
      expect(res.body.thread.order).toEqual({ id: 'order-ship', orderNumber: 'ORD-555' });
      const shipmentWhere = prismaMock.shipment.findFirst.mock.calls[0][0].where;
      expect(shipmentWhere.OR).toEqual(
        expect.arrayContaining([{ trackingNumber: '39299197' }]),
      );
    });
  });

  describe('POST /threads/:id/read', () => {
    it('persists the unread reset on the server', async () => {
      prismaMock.carrierTicket.findFirst.mockResolvedValue({ id: 'thread-1' });

      const res = await request(app).post('/api/v1/shipping-agent/threads/thread-1/read');

      expect(res.status).toBe(200);
      expect(prismaMock.carrierTicket.updateMany).toHaveBeenCalledWith({
        where: { id: 'thread-1', companyId: 'company-1' },
        data: { unreadCount: 0 },
      });
      expect(socketEmit).toHaveBeenCalledWith('company-1', 'carrier:ticket:read', { threadId: 'thread-1' });
    });

    it('404s a thread from another tenant', async () => {
      prismaMock.carrierTicket.findFirst.mockResolvedValue(null);
      const res = await request(app).post('/api/v1/shipping-agent/threads/thread-9/read');
      expect(res.status).toBe(404);
      expect(prismaMock.carrierTicket.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('POST /threads/:id/reply', () => {
    function primeThread(overrides = {}) {
      prismaMock.carrierTicket.findFirst.mockResolvedValue({ ...TURBO_THREAD, ...overrides });
      prismaMock.carrierTicketMessage.findMany.mockResolvedValue([]);
    }

    it('rejects a manual-only carrier instead of pretending the reply was sent', async () => {
      primeThread({ providerKey: 'BOSTA' });
      // getTicketAdapter() resolves every non-TURBO/DEMO carrier to this singleton
      getTicketAdapter.mockReturnValue(require('../../services/shipping/adapters/manualTicketAdapter'));

      const res = await request(app)
        .post('/api/v1/shipping-agent/threads/thread-1/reply')
        .send({ message: 'تم تأكيد العنوان' });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PROVIDER_UNSUPPORTED');
      expect(prismaMock.carrierTicketMessage.create).not.toHaveBeenCalled();
      expect(prismaMock.carrierTicket.update).not.toHaveBeenCalled();
    });

    it('returns 502 and stores nothing when the carrier rejects the send', async () => {
      primeThread();
      getTicketAdapter.mockReturnValue({
        reply: jest.fn().mockResolvedValue({ success: false, error: 'turbo down' }),
      });

      const res = await request(app)
        .post('/api/v1/shipping-agent/threads/thread-1/reply')
        .send({ message: 'تم تأكيد العنوان' });

      expect(res.status).toBe(502);
      expect(res.body.code).toBe('REPLY_FAILED');
      expect(res.body.error).toBe('turbo down');
      expect(prismaMock.carrierTicketMessage.create).not.toHaveBeenCalled();
      expect(prismaMock.carrierTicket.update).not.toHaveBeenCalled();
    });

    it('returns 502 when the adapter throws', async () => {
      primeThread();
      getTicketAdapter.mockReturnValue({
        reply: jest.fn().mockRejectedValue(new Error('socket hang up')),
      });

      const res = await request(app)
        .post('/api/v1/shipping-agent/threads/thread-1/reply')
        .send({ message: 'تم تأكيد العنوان' });

      expect(res.status).toBe(502);
      expect(prismaMock.carrierTicketMessage.create).not.toHaveBeenCalled();
    });

    it('stores the outbound message, resolves the thread and notifies the inbox on success', async () => {
      primeThread();
      getTicketAdapter.mockReturnValue({
        reply: jest.fn().mockResolvedValue({ success: true, externalId: 'carrier-msg-9' }),
      });

      const res = await request(app)
        .post('/api/v1/shipping-agent/threads/thread-1/reply')
        .send({ message: '  تم تأكيد العنوان  ' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(lastCreatedMessage()).toMatchObject({
        ticketId: 'thread-1',
        companyId: 'company-1',
        direction: 'OUTBOUND',
        externalId: 'carrier-msg-9',
        body: 'تم تأكيد العنوان',
        authorName: 'مدير المتجر',
      });
      expect(prismaMock.carrierTicket.updateMany).toHaveBeenCalledWith({
        where: { id: 'thread-1', companyId: 'company-1' },
        data: { unreadCount: 0 },
      });
      expect(prismaMock.carrierTicket.update).toHaveBeenCalledWith({
        where: { id: 'thread-1' },
        data: { status: 'RESOLVED' },
      });
      expect(socketEmit).toHaveBeenCalledWith('company-1', 'carrier:ticket:updated', {
        threadId: 'thread-1',
        status: 'RESOLVED',
        direction: 'OUTBOUND',
      });
    });

    it('refuses to reply on a closed thread', async () => {
      primeThread({ status: 'CLOSED' });
      getTicketAdapter.mockReturnValue({ reply: jest.fn() });

      const res = await request(app)
        .post('/api/v1/shipping-agent/threads/thread-1/reply')
        .send({ message: 'مرحبا' });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('THREAD_CLOSED');
    });
  });

  describe('POST /threads/sync', () => {
    it('syncs existing threads without injecting demo data', async () => {
      syncTickets.mockResolvedValue({ success: true, syncedThreads: 2, totalNewMessages: 1 });

      const res = await request(app).post('/api/v1/shipping-agent/threads/sync').send({});

      expect(res.status).toBe(200);
      expect(syncTickets).toHaveBeenCalledWith({
        companyId: 'company-1',
        providerKey: null,
        code: null,
        threadId: null,
      });
      expect(discoverTickets).not.toHaveBeenCalled();
      expect(syncTickets.mock.calls[0][0].providerKey).not.toBe('DEMO');
    });

    it('discovers carrier tickets only when explicitly asked', async () => {
      discoverTickets.mockResolvedValue({ success: true, scanned: 3, created: 1, newMessagesCount: 4 });

      const res = await request(app)
        .post('/api/v1/shipping-agent/threads/sync')
        .send({ discover: true });

      expect(res.body).toMatchObject({ success: true, scanned: 3, created: 1 });
      expect(discoverTickets).toHaveBeenCalledWith({
        companyId: 'company-1',
        providerKey: 'TURBO',
        limit: 10,
      });
    });

    it('refuses to sync a thread from another tenant', async () => {
      prismaMock.carrierTicket.findFirst.mockResolvedValue(null);

      const res = await request(app)
        .post('/api/v1/shipping-agent/threads/sync')
        .send({ threadId: 'thread-other' });

      expect(res.status).toBe(404);
      expect(syncTickets).not.toHaveBeenCalled();
    });
  });

  describe('PUT /settings', () => {
    it('rejects an out-of-range maxPerRun', async () => {
      const res = await request(app)
        .put('/api/v1/shipping-agent/settings')
        .send({ maxPerRun: 1000 });
      expect(res.status).toBe(400);
    });

    it('whitelists the stored settings', async () => {
      prismaMock.company.findUnique.mockResolvedValue({
        settings: JSON.stringify({ shipping_agent_threads: { autoReply: true, maxPerRun: 12 } }),
      });
      prismaMock.$executeRawUnsafe.mockResolvedValue(1);

      const res = await request(app)
        .put('/api/v1/shipping-agent/settings')
        .send({ autoReply: true, maxPerRun: 12, hacker: 'x', autoReplyIntents: ['ADDRESS', 'EVIL'] });

      expect(res.status).toBe(200);
      expect(res.body.settings).toMatchObject({ autoReply: true, maxPerRun: 12 });
      const storedJson = prismaMock.$executeRawUnsafe.mock.calls[0][1];
      expect(JSON.parse(storedJson)).toEqual({ autoReply: true, maxPerRun: 12, autoReplyIntents: ['ADDRESS'] });
      expect(JSON.parse(storedJson).hacker).toBeUndefined();
    });

    it('accepts per-company cancellation limits and rejects negative values', async () => {
      const bad = await request(app)
        .put('/api/v1/shipping-agent/settings')
        .send({ cancelMaxTotal: -50 });
      expect(bad.status).toBe(400);

      prismaMock.company.findUnique.mockResolvedValue({
        settings: JSON.stringify({
          shipping_agent_threads: { cancelMaxTotal: 4000, cancelDailyLimit: 10 },
        }),
      });
      prismaMock.$executeRawUnsafe.mockResolvedValue(1);

      const ok = await request(app)
        .put('/api/v1/shipping-agent/settings')
        .send({ cancelMaxTotal: 4000, cancelDailyLimit: 10 });

      expect(ok.status).toBe(200);
      expect(ok.body.settings).toMatchObject({ cancelMaxTotal: 4000, cancelDailyLimit: 10 });
      const storedJson = prismaMock.$executeRawUnsafe.mock.calls[0][1];
      expect(JSON.parse(storedJson)).toEqual({ cancelMaxTotal: 4000, cancelDailyLimit: 10 });
    });
  });
});
