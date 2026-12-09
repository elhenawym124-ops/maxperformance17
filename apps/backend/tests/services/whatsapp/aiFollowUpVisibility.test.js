/**
 * Agent follow-up visibility (Phase 0/1) â€” attribution, list + counts, merchant cancel.
 * Read side of WhatsAppNotificationQueue rows with eventType=AI_FOLLOWUP.
 */

const mockPrisma = {
  whatsAppNotificationQueue: {
    create: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
    count: jest.fn(),
    groupBy: jest.fn(),
    updateMany: jest.fn(),
  },
  whatsAppContact: { findFirst: jest.fn() },
  whatsAppSession: { findFirst: jest.fn(), findMany: jest.fn() },
  whatsAppNotificationSettings: { findUnique: jest.fn() },
  leadFollowUpSettings: { findUnique: jest.fn() },
  customer: { findFirst: jest.fn() },
};

jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  safeQuery: (operation) => operation(),
}));

const AiFollowUpService = require('../../../services/whatsapp/aiFollowUpService');

function primeSchedulable() {
  mockPrisma.whatsAppContact.findFirst.mockResolvedValue({ id: 'contact-1', sessionId: 'sess-1', customerId: 'cust-1', lastCustomerMessageAt: new Date() });
  mockPrisma.whatsAppSession.findFirst.mockResolvedValue({ id: 'sess-1', provider: 'BAILEYS', status: 'CONNECTED', isDefault: true });
  mockPrisma.whatsAppNotificationSettings.findUnique.mockResolvedValue(null);
  mockPrisma.leadFollowUpSettings.findUnique.mockResolvedValue(null);
  mockPrisma.customer.findFirst.mockResolvedValue(null);
  mockPrisma.whatsAppNotificationQueue.findFirst.mockResolvedValue(null);
  mockPrisma.whatsAppNotificationQueue.count.mockResolvedValue(0);
  mockPrisma.whatsAppNotificationQueue.create.mockResolvedValue({ id: 'fu-1' });
}

beforeEach(() => {
  jest.clearAllMocks();
  primeSchedulable();
});

describe('attribution persistence', () => {
  test('stores agentId/agentSlug/conversationId/reason on the queue row', async () => {
    const result = await AiFollowUpService.scheduleFollowUp({
      companyId: 'comp-1',
      phone: '201012345678',
      message: 'Ù‡ØªØ§Ø¨Ø¹ Ù…Ø¹Ø§Ùƒ Ø¨Ø¹Ø¯ Ø³Ø§Ø¹Ø©',
      delayMinutes: 60,
      reason: 'customer asked',
      agentId: 'agent-123',
      agentSlug: 'whatsapp-support-agent',
      conversationId: 'conv-9',
    });

    expect(result.success).toBe(true);
    const data = mockPrisma.whatsAppNotificationQueue.create.mock.calls[0][0].data;
    expect(data.agentId).toBe('agent-123');
    expect(data.agentSlug).toBe('whatsapp-support-agent');
    expect(data.conversationId).toBe('conv-9');
    expect(data.reason).toBe('customer asked');
    expect(data.eventType).toBe('AI_FOLLOWUP');
  });

  test('rows without attribution keep nulls (manual/legacy callers)', async () => {
    await AiFollowUpService.scheduleFollowUp({
      companyId: 'comp-1',
      phone: '201012345678',
      message: 'test',
      delayMinutes: 30,
    });
    const data = mockPrisma.whatsAppNotificationQueue.create.mock.calls[0][0].data;
    expect(data.agentId).toBeNull();
    expect(data.agentSlug).toBeNull();
    expect(data.conversationId).toBeNull();
    expect(data.reason).toBeNull();
  });
});

describe('listFollowUps', () => {
  beforeEach(() => {
    mockPrisma.whatsAppNotificationQueue.findMany.mockResolvedValue([{ id: 'fu-1', status: 'PENDING' }]);
    mockPrisma.whatsAppNotificationQueue.count.mockResolvedValue(7);
    mockPrisma.whatsAppNotificationQueue.groupBy.mockResolvedValue([
      { status: 'PENDING', _count: { _all: 3 } },
      { status: 'SENT', _count: { _all: 2 } },
      { status: 'CANCELLED', _count: { _all: 1 } },
      { status: 'FAILED', _count: { _all: 1 } },
    ]);
  });

  test('filters by company + agent (id OR slug) and maps counts', async () => {
    const res = await AiFollowUpService.listFollowUps({
      companyId: 'comp-1',
      agentId: 'agent-123',
      agentSlug: 'whatsapp-support-agent',
      status: 'ALL',
    });

    const where = mockPrisma.whatsAppNotificationQueue.findMany.mock.calls[0][0].where;
    expect(where.companyId).toBe('comp-1');
    expect(where.eventType).toBe('AI_FOLLOWUP');
    expect(where.OR).toEqual([{ agentId: 'agent-123' }, { agentSlug: 'whatsapp-support-agent' }]);
    expect(res.counts).toEqual({ pending: 3, pendingApproval: 0, sent: 2, cancelled: 1, failed: 1, total: 7 });
    expect(res.total).toBe(7);
    expect(res.items).toHaveLength(1);
  });

  test('status filter applied and OTHER tenant rows are never queried', async () => {
    await AiFollowUpService.listFollowUps({ companyId: 'comp-2', status: 'PENDING' });
    const where = mockPrisma.whatsAppNotificationQueue.findMany.mock.calls[0][0].where;
    expect(where.companyId).toBe('comp-2');
    expect(where.status).toBe('PENDING');
    expect(where.OR).toBeUndefined();
    const countWhere = mockPrisma.whatsAppNotificationQueue.groupBy.mock.calls[0][0].where;
    expect(countWhere.companyId).toBe('comp-2');
  });

  test('clamps limit and skips negative offset', async () => {
    await AiFollowUpService.listFollowUps({ companyId: 'comp-1', limit: 999, offset: -5 });
    const args = mockPrisma.whatsAppNotificationQueue.findMany.mock.calls[0][0];
    expect(args.take).toBe(100);
    expect(args.skip).toBe(0);
  });

  test('no companyId -> empty result, zero queries', async () => {
    const res = await AiFollowUpService.listFollowUps({ agentId: 'agent-1' });
    expect(res.items).toEqual([]);
    expect(res.total).toBe(0);
    expect(mockPrisma.whatsAppNotificationQueue.findMany).not.toHaveBeenCalled();
  });
});

describe('cancelById', () => {
  test('cancels a PENDING row and stamps lastError', async () => {
    mockPrisma.whatsAppNotificationQueue.updateMany.mockResolvedValue({ count: 1 });
    const res = await AiFollowUpService.cancelById({ companyId: 'comp-1', id: 'fu-1' });
    expect(res).toEqual({ success: true, id: 'fu-1', status: 'CANCELLED' });
    const args = mockPrisma.whatsAppNotificationQueue.updateMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ id: 'fu-1', companyId: 'comp-1', eventType: 'AI_FOLLOWUP', status: { in: ['PENDING', 'PENDING_APPROVAL'] } });
    expect(args.data.lastError).toBe('CANCELLED_BY_MERCHANT');
  });

  test('rejects a non-pending row with NOT_PENDING', async () => {
    mockPrisma.whatsAppNotificationQueue.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.whatsAppNotificationQueue.findFirst.mockResolvedValue({ status: 'SENT' });
    const res = await AiFollowUpService.cancelById({ companyId: 'comp-1', id: 'fu-1' });
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('NOT_PENDING');
  });

  test('another tenant cannot cancel (NOT_FOUND, no update)', async () => {
    mockPrisma.whatsAppNotificationQueue.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.whatsAppNotificationQueue.findFirst.mockResolvedValue(null);
    const res = await AiFollowUpService.cancelById({ companyId: 'comp-2', id: 'fu-1' });
    expect(res.errorCode).toBe('NOT_FOUND');
    expect(mockPrisma.whatsAppNotificationQueue.updateMany.mock.calls[0][0].where.companyId).toBe('comp-2');
  });
});
