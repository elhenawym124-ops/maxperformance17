'use strict';

const mockDb = { tickets: [], messages: [], ledger: [], notifications: [] };
const matches = (row, where) => Object.entries(where).every(([k, v]) => row[k] === v);

const mockPrisma = {
  carrierTicket: {
    findUnique: async ({ where }) => mockDb.tickets.find((t) =>
      where.id ? t.id === where.id : t.externalId === where.companyId_providerKey_externalId.externalId) || null,
    findMany: async () => mockDb.tickets.filter((t) => !['RESOLVED', 'CLOSED'].includes(t.status)),
    upsert: async ({ where, create }) => {
      const ext = where.companyId_providerKey_externalId.externalId;
      let row = mockDb.tickets.find((t) => t.externalId === ext);
      if (!row) mockDb.tickets.push((row = { id: `t${ext}`, ...create }));
      return row;
    },
    update: async ({ where, data }) => {
      const { unreadCount, ...rest } = data;
      const row = mockDb.tickets.find((t) => t.id === where.id);
      Object.assign(row, rest);
      if (unreadCount) row.unreadCount = (row.unreadCount || 0) + 1;
    },
  },
  carrierTicketMessage: {
    findMany: async ({ where }) => mockDb.messages.filter((m) => matches(m, where)),
    findFirst: async ({ where }) => mockDb.messages.find((m) => matches(m, where)) || null,
    create: async ({ data }) => { const row = { id: `m${mockDb.messages.length}`, ...data }; mockDb.messages.push(row); return row; },
    update: async ({ where, data }) => Object.assign(mockDb.messages.find((m) => m.id === where.id), data),
  },
  aiRuntimeLedger: { create: async ({ data }) => mockDb.ledger.push(data), update: async () => {} },
  aiNotification: { create: async ({ data }) => mockDb.notifications.push(data) },
  companyApp: { findMany: async () => [{ companyId: 'on' }, { companyId: 'off' }] },
};
const mockAdapter = { listTickets: jest.fn(), getMessages: jest.fn(), reply: jest.fn() };
const mockSettings = {
  on: { enabled: true, autoReply: true, autoDiscover: true, autoReplyIntents: ['ADDRESS'], maxPerRun: 25 },
  off: { enabled: false, autoReply: false, autoDiscover: false, maxPerRun: 25 },
};

jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../services/shippingProviderService', () => ({ getTicketAdapter: () => mockAdapter }));
jest.mock('../../services/socketService', () => ({ emitToCompany: jest.fn() }));
jest.mock('../../services/shipping/autonomousSupportService', () => ({
  FINANCIAL_PROHIBITION_RE: /(مبلغ|تعويض|خصم)/i,
  runCompanyCycle: jest.fn(async () => ({ success: true })),
  runEnabledCompanies: jest.fn(async () => ({ success: true })),
}));

const ticketThreadService = require('../../services/shipping/ticketThreadService');
const autonomous = require('../../services/shipping/autonomousSupportService');
const cron = require('../../cron/carrierTicketSyncCron');

const msg = (externalId, direction, body) => ({ externalId, direction, body, authorName: direction, sentAt: new Date('2026-12-24T07:00:00Z') });
const ticket = (id, lastId, value = 'in_progress') => ({ id, status: { value }, is_closed: value === 'closed', last_message: { id: lastId, content: 'آخر رسالة' } });

describe('carrier ticket sync', () => {
  beforeEach(() => {
    Object.values(mockDb).forEach((list) => { list.length = 0; });
    jest.clearAllMocks();
    jest.spyOn(ticketThreadService, 'getSettings').mockImplementation(async (id) => mockSettings[id]);
  });

  const seed = (status = 'RESOLVED') => {
    mockDb.tickets.push({ id: 't1', companyId: 'on', providerKey: 'TURBO', externalId: '3199577', status });
    mockDb.messages.push(
      { id: 'a', companyId: 'on', ticketId: 't1', externalId: '10', direction: 'INBOUND', body: 'العميلة تطلب الاستلام السبت' },
      { id: 'b', companyId: 'on', ticketId: 't1', externalId: 'turbo-out-1', direction: 'OUTBOUND', body: 'برجاء التأكيد' },
    );
  };

  test('a carrier reply on an answered ticket reopens it for Yasmin', async () => {
    seed();
    mockAdapter.listTickets.mockResolvedValue({ success: true, tickets: [ticket(3199577, 12)] });
    mockAdapter.getMessages.mockResolvedValue({
      success: true,
      closed: false,
      messages: [msg('10', 'OUTBOUND', 'العميلة تطلب الاستلام السبت'), msg('11', 'OUTBOUND', 'برجاء التأكيد'), msg('12', 'INBOUND', 'هيتم غلقها بعد 24 ساعة')],
    });

    const res = await cron.discoverTickets({ companyId: 'on' });

    expect(res).toMatchObject({ created: 0, newMessagesCount: 1 });
    expect(mockDb.tickets[0].status).toBe('OPEN');
    // Our own words are no longer the carrier's, and our reply is not stored twice.
    expect(mockDb.messages.map((m) => [m.externalId, m.direction])).toEqual([['10', 'OUTBOUND'], ['11', 'OUTBOUND'], ['12', 'INBOUND']]);

    await cron.discoverTickets({ companyId: 'on' });
    expect(mockAdapter.getMessages).toHaveBeenCalledTimes(1);
  });

  test('money messages still wait for the owner', async () => {
    seed();
    mockAdapter.listTickets.mockResolvedValue({ success: true, tickets: [ticket(3199577, 12)] });
    mockAdapter.getMessages.mockResolvedValue({ success: true, messages: [msg('12', 'INBOUND', 'موافقين على تعويض 100 جنيه؟')] });
    await cron.discoverTickets({ companyId: 'on' });
    expect(mockDb.tickets[0].status).toBe('PENDING_MERCHANT');
  });

  test('a ticket the carrier closed leaves the waiting list without a sync', async () => {
    seed('PENDING_MERCHANT');
    mockAdapter.listTickets.mockResolvedValue({ success: true, tickets: [ticket(3199577, 99, 'closed')] });
    await cron.discoverTickets({ companyId: 'on' });
    expect(mockDb.tickets[0].status).toBe('CLOSED');
    expect(mockAdapter.getMessages).not.toHaveBeenCalled();
  });

  test('a closed ticket older than the carrier list is closed by the full sync', async () => {
    seed('PENDING_MERCHANT');
    mockAdapter.getMessages.mockResolvedValue({ success: true, closed: true, messages: [] });
    mockAdapter.listTickets.mockResolvedValue({ success: true, tickets: [] });
    await cron.syncTickets({ companyId: 'on' });
    expect(mockDb.tickets[0].status).toBe('CLOSED');
  });

  test('deep list entries are followed when tracked, never imported', async () => {
    seed();
    const fillers = Array.from({ length: 12 }, (_, i) => ticket(4000 + i, 500 + i));
    mockAdapter.listTickets.mockResolvedValue({ success: true, tickets: [...fillers, ticket(3199577, 12)] });
    mockAdapter.getMessages.mockImplementation(async ({ ticketId }) => ({ success: true, messages: [msg(`x${ticketId}`, 'INBOUND', 'متابعة')] }));
    const res = await cron.discoverTickets({ companyId: 'on', limit: 10 });
    expect(res.created).toBe(10);
    expect(mockDb.tickets.find((t) => t.externalId === '3199577').status).toBe('OPEN');
  });

  test('the quick pass touches only companies that turned auto-reply on, and never returns', async () => {
    mockAdapter.listTickets.mockResolvedValue({ success: true, tickets: [] });
    await cron.syncTickets({ repliesOnly: true });
    expect(mockAdapter.listTickets).toHaveBeenCalledTimes(1);
    expect(autonomous.runCompanyCycle.mock.calls).toEqual([['on', { force: true, autoReturns: false }]]);
    expect(autonomous.runEnabledCompanies).not.toHaveBeenCalled();
  });

  test('non-Turbo companies with autonomous support enabled are synced without calling Turbo discovery', async () => {
    mockSettings.bosta_co = { enabled: true, autoReply: true, autoDiscover: true, maxPerRun: 10 };
    mockPrisma.company = {
      findMany: async () => [
        { id: 'bosta_co', settings: JSON.stringify({ shipping_agent_threads: { enabled: true } }) },
      ],
      findUnique: async ({ where }) =>
        where.id === 'bosta_co'
          ? { turboApiKey: null, turboMainClientCode: null, turboEnabled: false }
          : { turboApiKey: 'key', turboMainClientCode: '123', turboEnabled: true },
    };
    mockAdapter.listTickets.mockResolvedValue({ success: true, tickets: [] });

    await cron.syncTickets({ repliesOnly: true });

    // Only Turbo-enabled 'on' triggers Turbo discovery, while BOTH 'on' and 'bosta_co' run autonomous cycles
    expect(mockAdapter.listTickets).toHaveBeenCalledTimes(1);
    expect(mockAdapter.listTickets).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'on' }));
    expect(autonomous.runCompanyCycle.mock.calls).toEqual([
      ['on', { force: true, autoReturns: false }],
      ['bosta_co', { force: true, autoReturns: false }],
    ]);
    delete mockPrisma.company;
    delete mockSettings.bosta_co;
  });
});
