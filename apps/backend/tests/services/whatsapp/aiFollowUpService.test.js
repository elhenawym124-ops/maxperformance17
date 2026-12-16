/**
 * ðŸ¤– AI follow-up scheduling â€” regression tests for aiFollowUpService.
 * Contract: POST /api/v1/whatsapp/followups (apps/ai-service consumer).
 */

const mockPrisma = {
  whatsAppContact: { findFirst: jest.fn() },
  whatsAppSession: { findFirst: jest.fn(), findMany: jest.fn() },
  whatsAppNotificationSettings: { findUnique: jest.fn() },
  leadFollowUpSettings: { findUnique: jest.fn() },
  customer: { findFirst: jest.fn() },
  whatsAppNotificationQueue: {
    findFirst: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
  },
};

jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  safeQuery: (operation) => operation(),
}));

const AiFollowUpService = require('../../../services/whatsapp/aiFollowUpService');

function primeSession({
  provider = 'BAILEYS',
  lastCustomerMessageAt = new Date(),
  contact = { id: 'contact-1', sessionId: 'sess-1', customerId: 'cust-1' },
} = {}) {
  mockPrisma.whatsAppContact.findFirst.mockResolvedValue(
    contact ? { ...contact, lastCustomerMessageAt } : null
  );
  mockPrisma.whatsAppSession.findFirst.mockResolvedValue({
    id: 'sess-1',
    provider,
    status: 'CONNECTED',
    isDefault: true,
  });
  mockPrisma.whatsAppNotificationSettings.findUnique.mockResolvedValue(null);
  mockPrisma.leadFollowUpSettings.findUnique.mockResolvedValue(null);
  mockPrisma.customer.findFirst.mockResolvedValue(null);
  mockPrisma.whatsAppNotificationQueue.findFirst.mockResolvedValue(null);
  mockPrisma.whatsAppNotificationQueue.count.mockResolvedValue(0);
  mockPrisma.whatsAppNotificationQueue.create.mockResolvedValue({ id: 'followup-1' });
}

const baseArgs = {
  companyId: 'comp-1',
  phone: '+20 101 234 5678',
  message: 'Ù…Ø±Ø­Ø¨Ø§Ù‹ØŒ Ù‡Ù„ ØªØ­ØªØ§Ø¬ Ù…Ø³Ø§Ø¹Ø¯Ø© ÙÙŠ Ø·Ù„Ø¨ÙƒØŸ',
  delayMinutes: 15,
};

describe('AiFollowUpService.scheduleFollowUp', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    primeSession();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('queues a GENERAL/AI_FOLLOWUP row on the collapsed path', async () => {
    const before = Date.now();
    const result = await AiFollowUpService.scheduleFollowUp({ ...baseArgs, customerId: 'cust-1' });

    expect(result.success).toBe(true);
    expect(result.followupId).toBe('followup-1');
    expect(result.scheduledAt).toBeInstanceOf(Date);
    expect(result.scheduledAt.getTime()).toBeGreaterThanOrEqual(before + 15 * 60 * 1000 - 1000);
    expect(result.scheduledAt.getTime()).toBeLessThanOrEqual(before + 15 * 60 * 1000 + 5000);

    const data = mockPrisma.whatsAppNotificationQueue.create.mock.calls[0][0].data;
    expect(data).toEqual(expect.objectContaining({
      companyId: 'comp-1',
      sessionId: 'sess-1',
      recipientPhone: '201012345678',
      recipientType: 'CUSTOMER',
      category: 'GENERAL',
      eventType: 'AI_FOLLOWUP',
      content: baseArgs.message,
      customerId: 'cust-1',
      priority: 5,
    }));
    expect(data.scheduledAt).toBeInstanceOf(Date);
  });

  test('rejects a second follow-up while one is still PENDING with CAP_EXCEEDED', async () => {
    mockPrisma.whatsAppNotificationQueue.findFirst.mockResolvedValue({ id: 'pending-1' });

    const result = await AiFollowUpService.scheduleFollowUp(baseArgs);

    expect(result).toEqual(expect.objectContaining({ success: false, errorCode: 'CAP_EXCEEDED' }));
    expect(mockPrisma.whatsAppNotificationQueue.create).not.toHaveBeenCalled();
  });

  test('rejects the 4th follow-up in 24h with CAP_EXCEEDED', async () => {
    mockPrisma.whatsAppNotificationQueue.count.mockResolvedValue(3);

    const result = await AiFollowUpService.scheduleFollowUp(baseArgs);

    expect(result.errorCode).toBe('CAP_EXCEEDED');
    expect(mockPrisma.whatsAppNotificationQueue.create).not.toHaveBeenCalled();
  });

  test('returns TEMPLATE_REQUIRED when the Meta 24h window is closed', async () => {
    primeSession({
      provider: 'META_CLOUD',
      lastCustomerMessageAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });

    const result = await AiFollowUpService.scheduleFollowUp(baseArgs);

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('TEMPLATE_REQUIRED');
    expect(mockPrisma.whatsAppNotificationQueue.create).not.toHaveBeenCalled();
  });

  test('allows Meta free text when the customer is inside the 24h window', async () => {
    primeSession({
      provider: 'META_CLOUD',
      lastCustomerMessageAt: new Date(Date.now() - 60 * 60 * 1000),
    });

    const result = await AiFollowUpService.scheduleFollowUp(baseArgs);

    expect(result.success).toBe(true);
  });

  test('returns NO_SESSION when the company has no connected WhatsApp session', async () => {
    mockPrisma.whatsAppContact.findFirst.mockResolvedValue(null);
    mockPrisma.whatsAppSession.findFirst.mockResolvedValue(null);
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([]);

    const result = await AiFollowUpService.scheduleFollowUp(baseArgs);

    expect(result.errorCode).toBe('NO_SESSION');
    expect(mockPrisma.whatsAppNotificationQueue.create).not.toHaveBeenCalled();
  });

  test('validates companyId, phone, message and delay (400-class codes)', async () => {
    await expect(AiFollowUpService.scheduleFollowUp({ ...baseArgs, companyId: '' }))
      .resolves.toEqual(expect.objectContaining({ errorCode: 'INVALID_COMPANY' }));
    await expect(AiFollowUpService.scheduleFollowUp({ ...baseArgs, phone: '123' }))
      .resolves.toEqual(expect.objectContaining({ errorCode: 'INVALID_PHONE' }));
    await expect(AiFollowUpService.scheduleFollowUp({ ...baseArgs, message: '   ' }))
      .resolves.toEqual(expect.objectContaining({ errorCode: 'INVALID_MESSAGE' }));
    await expect(AiFollowUpService.scheduleFollowUp({ ...baseArgs, message: 'x'.repeat(1001) }))
      .resolves.toEqual(expect.objectContaining({ errorCode: 'INVALID_MESSAGE' }));
    await expect(AiFollowUpService.scheduleFollowUp({ ...baseArgs, delayMinutes: 4 }))
      .resolves.toEqual(expect.objectContaining({ errorCode: 'INVALID_DELAY' }));
    await expect(AiFollowUpService.scheduleFollowUp({ ...baseArgs, delayMinutes: 1441 }))
      .resolves.toEqual(expect.objectContaining({ errorCode: 'INVALID_DELAY' }));
    expect(mockPrisma.whatsAppNotificationQueue.create).not.toHaveBeenCalled();
  });

  test('resolves the phone from customerId when phone is omitted', async () => {
    mockPrisma.customer.findFirst.mockResolvedValue({ phone: '+20 101 234 5678' });

    const result = await AiFollowUpService.scheduleFollowUp({
      companyId: 'comp-1',
      customerId: 'cust-1',
      message: baseArgs.message,
      delayMinutes: 15,
    });

    expect(result.success).toBe(true);
    expect(mockPrisma.customer.findFirst).toHaveBeenCalledWith({
      where: { id: 'cust-1', companyId: 'comp-1' },
      select: { phone: true },
    });
    const data = mockPrisma.whatsAppNotificationQueue.create.mock.calls[0][0].data;
    expect(data.recipientPhone).toBe('201012345678');
    expect(data.customerId).toBe('cust-1');
  });

  test('returns INVALID_PHONE when customerId has no matching customer', async () => {
    mockPrisma.customer.findFirst.mockResolvedValue(null);

    const result = await AiFollowUpService.scheduleFollowUp({
      companyId: 'comp-1',
      customerId: 'missing-customer',
      message: baseArgs.message,
      delayMinutes: 15,
    });

    expect(result).toEqual(expect.objectContaining({ success: false, errorCode: 'INVALID_PHONE' }));
    expect(mockPrisma.whatsAppNotificationQueue.create).not.toHaveBeenCalled();
  });

  test('clamps the send time into configured business hours', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T21:00:00.000Z'));
    mockPrisma.leadFollowUpSettings.findUnique.mockResolvedValue({
      businessHourStart: 9,
      businessHourEnd: 18,
      timezone: 'UTC',
    });

    const result = await AiFollowUpService.scheduleFollowUp(baseArgs);

    expect(result.success).toBe(true);
    const scheduledAt = mockPrisma.whatsAppNotificationQueue.create.mock.calls[0][0].data.scheduledAt;
    expect(scheduledAt.getHours()).toBe(9);
    expect(scheduledAt.getTime()).toBeGreaterThan(Date.now());
  });
});

describe('AiFollowUpService.cancelPendingForPhone', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('marks PENDING AI_FOLLOWUP rows as CANCELLED (customer replied)', async () => {
    mockPrisma.whatsAppNotificationQueue.updateMany.mockResolvedValue({ count: 2 });

    const result = await AiFollowUpService.cancelPendingForPhone('comp-1', '+201012345678', 'CUSTOMER_REPLIED');

    expect(result).toEqual({ success: true, cancelled: 2 });
    expect(mockPrisma.whatsAppNotificationQueue.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'comp-1',
          recipientPhone: '201012345678',
          eventType: 'AI_FOLLOWUP',
          status: { in: ['PENDING', 'PENDING_APPROVAL'] },
        }),
        data: expect.objectContaining({ status: 'CANCELLED' }),
      })
    );
  });

  test('is a no-op without companyId or phone', async () => {
    const result = await AiFollowUpService.cancelPendingForPhone(null, '201012345678');
    expect(result).toEqual({ success: false, cancelled: 0 });
    expect(mockPrisma.whatsAppNotificationQueue.updateMany).not.toHaveBeenCalled();
  });

  test('Prisma WhatsAppNotificationQueueStatus and eventType enums include PENDING_APPROVAL and AI_FOLLOWUP', () => {
    const fs = require('fs');
    const path = require('path');
    const enumsSql = fs.readFileSync(
      path.join(__dirname, '../../../prisma/schema/enums.prisma'),
      'utf8'
    );
    const queueStatusBlock = enumsSql.match(/enum WhatsAppNotificationQueueStatus\s*\{([\s\S]*?)\}/);
    expect(queueStatusBlock).not.toBeNull();
    expect(queueStatusBlock[1]).toMatch(/\bPENDING_APPROVAL\b/);

    const queueEventBlock = enumsSql.match(/enum WhatsAppNotificationQueueEventType\s*\{([\s\S]*?)\}/);
    expect(queueEventBlock).not.toBeNull();
    expect(queueEventBlock[1]).toMatch(/\bAI_FOLLOWUP\b/);
  });
});
