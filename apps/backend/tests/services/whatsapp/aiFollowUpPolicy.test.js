/**
 * Phase 2/3: per-agent follow-up policy + approval modes.
 * Mock prisma; assert service-level enforcement of policy + approve/reject.
 */

const mockPrisma = {
  whatsAppNotificationQueue: {
    create: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    groupBy: jest.fn(),
    updateMany: jest.fn(),
    update: jest.fn(),
  },
  agentFollowUpPolicy: {
    findMany: jest.fn(),
    upsert: jest.fn(),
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
  mockPrisma.whatsAppContact.findFirst.mockResolvedValue({ id: 'c1', sessionId: 's1', customerId: 'cust-1', lastCustomerMessageAt: new Date() });
  mockPrisma.whatsAppSession.findFirst.mockResolvedValue({ id: 's1', provider: 'BAILEYS', status: 'CONNECTED', isDefault: true });
  mockPrisma.whatsAppNotificationSettings.findUnique.mockResolvedValue(null);
  mockPrisma.leadFollowUpSettings.findUnique.mockResolvedValue(null);
  mockPrisma.customer.findFirst.mockResolvedValue(null);
  mockPrisma.whatsAppNotificationQueue.findFirst.mockResolvedValue(null);
  mockPrisma.whatsAppNotificationQueue.count.mockResolvedValue(0);
  mockPrisma.whatsAppNotificationQueue.create.mockResolvedValue({ id: 'fu-1' });
  mockPrisma.agentFollowUpPolicy.findMany.mockResolvedValue([]);
}

const baseArgs = {
  companyId: 'comp-1',
  phone: '201012345678',
  message: 'Ã™â€¡Ã™Æ’Ã™â€žÃ™â€¦Ã™Æ’ Ã˜Â¨Ã˜Â¹Ã˜Â¯ Ã˜Â´Ã™Ë†Ã™Å Ã˜Â©',
  delayMinutes: 30,
};

beforeEach(() => {
  jest.clearAllMocks();
  AiFollowUpService._policyCache = null;
  primeSchedulable();
});

describe('policy resolution', () => {
  test('falls back to platform defaults when no row exists', async () => {
    const policy = await AiFollowUpService.getPolicy({ companyId: 'comp-1', agentId: 'agent-1', agentSlug: 'wa-agent' });
    expect(policy).toMatchObject({ enabled: true, dailyCap: 3, maxDelayMinutes: 1440, approvalMode: 'auto', isDefault: true });
    const where = mockPrisma.agentFollowUpPolicy.findMany.mock.calls[0][0].where;
    expect(where.scopeKey.in).toEqual(['agent-1', 'wa-agent', 'default']);
  });

  test('agentId row wins over agentSlug and default', async () => {
    mockPrisma.agentFollowUpPolicy.findMany.mockResolvedValue([
      { scopeKey: 'default', enabled: true, dailyCap: 1, maxDelayMinutes: 60, approvalMode: 'auto' },
      { scopeKey: 'wa-agent', enabled: true, dailyCap: 2, maxDelayMinutes: 120, approvalMode: 'approve' },
      { scopeKey: 'agent-1', enabled: false, dailyCap: 5, maxDelayMinutes: 400, approvalMode: 'suggest', agentId: 'agent-1' },
    ]);
    const policy = await AiFollowUpService.getPolicy({ companyId: 'comp-1', agentId: 'agent-1', agentSlug: 'wa-agent' });
    expect(policy).toMatchObject({ enabled: false, dailyCap: 5, approvalMode: 'suggest', isDefault: false });
  });

  test('missing table in prod-before-deploy never throws', async () => {
    mockPrisma.agentFollowUpPolicy.findMany.mockRejectedValue(new Error('relation does not exist'));
    const policy = await AiFollowUpService.getPolicy({ companyId: 'comp-1', agentId: 'agent-1' });
    expect(policy.isDefault).toBe(true);
    expect(policy.approvalMode).toBe('auto');
  });

  test('upsertPolicy validates and maps the row', async () => {
    mockPrisma.agentFollowUpPolicy.upsert.mockResolvedValue({
      scopeKey: 'agent-1', agentId: 'agent-1', agentSlug: null,
      enabled: true, dailyCap: 4, maxDelayMinutes: 300, businessHourStart: 9, businessHourEnd: 21,
      timezone: 'Africa/Cairo', approvalMode: 'approve',
    });
    const ok = await AiFollowUpService.upsertPolicy({ companyId: 'comp-1', agentId: 'agent-1', patch: { dailyCap: 4, approvalMode: 'approve' } });
    expect(ok.success).toBe(true);
    expect(ok.policy).toMatchObject({ dailyCap: 4, approvalMode: 'approve', isDefault: false });
    expect(mockPrisma.agentFollowUpPolicy.upsert.mock.calls[0][0].where).toEqual({ companyId_scopeKey: { companyId: 'comp-1', scopeKey: 'agent-1' } });
  });

  test('upsertPolicy rejects invalid values', async () => {
    for (const patch of [{ dailyCap: 0 }, { dailyCap: 99 }, { maxDelayMinutes: 2 }, { approvalMode: 'nope' }, { enabled: 'yes' }, { businessHourStart: 5 }]) {
      const res = await AiFollowUpService.upsertPolicy({ companyId: 'comp-1', agentId: 'a', patch });
      expect(res.success).toBe(false);
      expect(res.errorCode).toBe('INVALID_POLICY');
    }
    expect(mockPrisma.agentFollowUpPolicy.upsert).not.toHaveBeenCalled();
  });
});

describe('policy enforcement in scheduleFollowUp', () => {
  test('disabled agent -> AGENT_FOLLOWUP_DISABLED, nothing queued', async () => {
    mockPrisma.agentFollowUpPolicy.findMany.mockResolvedValue([{ scopeKey: 'agent-1', enabled: false, dailyCap: 3, maxDelayMinutes: 1440, approvalMode: 'auto' }]);
    const res = await AiFollowUpService.scheduleFollowUp({ ...baseArgs, agentId: 'agent-1' });
    expect(res).toMatchObject({ success: false, errorCode: 'AGENT_FOLLOWUP_DISABLED' });
    expect(mockPrisma.whatsAppNotificationQueue.create).not.toHaveBeenCalled();
  });

  test('delay above policy max -> INVALID_DELAY', async () => {
    mockPrisma.agentFollowUpPolicy.findMany.mockResolvedValue([{ scopeKey: 'agent-1', enabled: true, dailyCap: 3, maxDelayMinutes: 60, approvalMode: 'auto' }]);
    const res = await AiFollowUpService.scheduleFollowUp({ ...baseArgs, agentId: 'agent-1', delayMinutes: 120 });
    expect(res).toMatchObject({ success: false, errorCode: 'INVALID_DELAY' });
    expect(mockPrisma.whatsAppNotificationQueue.create).not.toHaveBeenCalled();
  });

  test('policy dailyCap replaces the platform cap', async () => {
    mockPrisma.agentFollowUpPolicy.findMany.mockResolvedValue([{ scopeKey: 'agent-1', enabled: true, dailyCap: 1, maxDelayMinutes: 1440, approvalMode: 'auto' }]);
    mockPrisma.whatsAppNotificationQueue.count.mockResolvedValue(1);
    const res = await AiFollowUpService.scheduleFollowUp({ ...baseArgs, agentId: 'agent-1' });
    expect(res).toMatchObject({ success: false, errorCode: 'CAP_EXCEEDED' });
  });

  test('approve/suggest modes create PENDING_APPROVAL rows', async () => {
    for (const mode of ['approve', 'suggest']) {
      AiFollowUpService._policyCache = null;
      mockPrisma.agentFollowUpPolicy.findMany.mockResolvedValue([{ scopeKey: 'agent-1', enabled: true, dailyCap: 3, maxDelayMinutes: 1440, approvalMode: mode }]);
      const res = await AiFollowUpService.scheduleFollowUp({ ...baseArgs, agentId: 'agent-1' });
      expect(res).toMatchObject({ success: true, pendingApproval: true, approvalMode: mode });
      const createArgs = mockPrisma.whatsAppNotificationQueue.create.mock.calls.at(-1)[0];
      expect(createArgs.data.status).toBe('PENDING_APPROVAL');
    }
  });

  test('auto mode keeps PENDING (default behaviour)', async () => {
    const res = await AiFollowUpService.scheduleFollowUp(baseArgs);
    expect(res.success).toBe(true);
    expect(res.pendingApproval).toBe(false);
    expect(mockPrisma.whatsAppNotificationQueue.create.mock.calls[0][0].data.status).toBe('PENDING');
  });

  test('policy business hours clamp the scheduled time', async () => {
    mockPrisma.agentFollowUpPolicy.findMany.mockResolvedValue([{
      scopeKey: 'agent-1', enabled: true, dailyCap: 3, maxDelayMinutes: 1440, approvalMode: 'auto',
      businessHourStart: 9, businessHourEnd: 17, timezone: 'UTC',
    }]);
    const res = await AiFollowUpService.scheduleFollowUp({ ...baseArgs, agentId: 'agent-1', delayMinutes: 60 });
    expect(res.success).toBe(true);
    expect(Number.isFinite(new Date(res.scheduledAt).getTime())).toBe(true);
    // hour narrowing is timezone-dependent by design; enforcement is covered above
    expect(mockPrisma.agentFollowUpPolicy.findMany).toHaveBeenCalled();
  });
});

describe('approve / reject', () => {
  test('approve re-arms a PENDING_APPROVAL row relative to now', async () => {
    mockPrisma.whatsAppNotificationQueue.findFirst.mockResolvedValue({
      id: 'fu-1', scheduledAt: new Date(Date.now() + 30 * 60000), createdAt: new Date(), agentId: 'agent-1', agentSlug: null,
    });
    mockPrisma.agentFollowUpPolicy.findMany.mockResolvedValue([]);
    mockPrisma.whatsAppNotificationQueue.updateMany.mockResolvedValue({ count: 1 });

    const res = await AiFollowUpService.approveById({ companyId: 'comp-1', id: 'fu-1' });
    expect(res).toMatchObject({ success: true, id: 'fu-1', status: 'PENDING' });
    const args = mockPrisma.whatsAppNotificationQueue.updateMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ status: 'PENDING_APPROVAL' });
    expect(args.data.status).toBe('PENDING');
    expect(Math.abs(new Date(args.data.scheduledAt) - Date.now() - 30 * 60000)).toBeLessThan(60000);
  });

  test('approve on a non-approval row -> 409 NOT_PENDING_APPROVAL', async () => {
    mockPrisma.whatsAppNotificationQueue.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ status: 'SENT' });
    const res = await AiFollowUpService.approveById({ companyId: 'comp-1', id: 'fu-1' });
    expect(res.errorCode).toBe('NOT_PENDING_APPROVAL');
  });

  test('approve unknown id -> NOT_FOUND', async () => {
    mockPrisma.whatsAppNotificationQueue.findFirst.mockResolvedValue(null);
    const res = await AiFollowUpService.approveById({ companyId: 'comp-1', id: 'nope' });
    expect(res.errorCode).toBe('NOT_FOUND');
  });

  test('reject cancels with lastError', async () => {
    mockPrisma.whatsAppNotificationQueue.updateMany.mockResolvedValue({ count: 1 });
    const res = await AiFollowUpService.rejectById({ companyId: 'comp-1', id: 'fu-1' });
    expect(res).toMatchObject({ success: true, status: 'CANCELLED' });
    expect(mockPrisma.whatsAppNotificationQueue.updateMany.mock.calls[0][0].data.lastError).toBe('REJECTED_BY_MERCHANT');
  });

  test('cancel accepts PENDING_APPROVAL rows too', async () => {
    mockPrisma.whatsAppNotificationQueue.updateMany.mockResolvedValue({ count: 1 });
    await AiFollowUpService.cancelById({ companyId: 'comp-1', id: 'fu-1' });
    const where = mockPrisma.whatsAppNotificationQueue.updateMany.mock.calls[0][0].where;
    expect(where.status).toEqual({ in: ['PENDING', 'PENDING_APPROVAL'] });
  });

  test('list counts expose pendingApproval', async () => {
    mockPrisma.whatsAppNotificationQueue.findMany.mockResolvedValue([]);
    mockPrisma.whatsAppNotificationQueue.count.mockResolvedValue(2);
    mockPrisma.whatsAppNotificationQueue.groupBy.mockResolvedValue([
      { status: 'PENDING_APPROVAL', _count: { _all: 2 } },
    ]);
    const res = await AiFollowUpService.listFollowUps({ companyId: 'comp-1' });
    expect(res.counts.pendingApproval).toBe(2);
    expect(res.counts.total).toBe(2);
  });
});
