/**
 * 🤖 Queue sender — AI_FOLLOWUP delivery branch.
 * - Meta Cloud: free text only inside the 24h customer window; outside → CANCELLED.
 * - Baileys: always free text (no 24h restriction).
 */

const mockPrisma = {
  whatsAppNotificationQueue: {
    findMany: jest.fn(),
    updateMany: jest.fn(),
    update: jest.fn(),
  },
  whatsAppSession: { findFirst: jest.fn(), findMany: jest.fn() },
  whatsAppNotificationSettings: { findUnique: jest.fn() },
  whatsAppNotificationLog: { create: jest.fn() },
  whatsAppNotificationTemplate: { findUnique: jest.fn() },
  whatsAppContact: { findFirst: jest.fn() },
};

jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  safeQuery: (operation) => operation(),
}));

jest.mock('../../../services/whatsapp/WhatsAppManager', () => ({
  getSession: jest.fn(() => null),
  getCompanySessions: jest.fn(() => []),
}));

jest.mock('../../../services/whatsapp/WhatsAppMessageHandler', () => ({
  sendText: jest.fn(),
  sendButtons: jest.fn(),
  sendList: jest.fn(),
  sendTemplateMessage: jest.fn(),
}));

const WhatsAppManager = require('../../../services/whatsapp/WhatsAppManager');
const WhatsAppMessageHandler = require('../../../services/whatsapp/WhatsAppMessageHandler');
const { processNotificationQueue } = require('../../../services/whatsapp/WhatsAppNotificationService');

function queueRow(overrides = {}) {
  return {
    id: 'queue-1',
    companyId: 'comp-1',
    templateId: null,
    sessionId: 'sess-1',
    recipientPhone: '201012345678',
    recipientName: 'أحمد',
    recipientType: 'CUSTOMER',
    category: 'GENERAL',
    eventType: 'AI_FOLLOWUP',
    content: 'هل تحتاج مساعدة أخرى؟',
    mediaUrl: null,
    buttons: null,
    listData: null,
    orderId: null,
    customerId: 'cust-1',
    productId: null,
    employeeId: null,
    cartId: null,
    scheduledAt: new Date(Date.now() - 60 * 1000),
    priority: 5,
    retryCount: 0,
    maxRetries: 3,
    status: 'PENDING',
    processedAt: null,
    createdAt: new Date(),
    ...overrides,
  };
}

describe('processNotificationQueue — AI_FOLLOWUP', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    WhatsAppManager.getSession.mockReturnValue(null);
    mockPrisma.whatsAppNotificationSettings.findUnique.mockResolvedValue(null);
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([]);
    mockPrisma.whatsAppNotificationLog.create.mockResolvedValue({ id: 'log-1' });
    mockPrisma.whatsAppNotificationQueue.update.mockResolvedValue({});
    mockPrisma.whatsAppNotificationQueue.updateMany.mockImplementation(({ data }) =>
      Promise.resolve({ count: data?.status === 'PROCESSING' ? 1 : 0 })
    );
    mockPrisma.whatsAppNotificationQueue.findMany.mockResolvedValue([queueRow()]);
    WhatsAppMessageHandler.sendText.mockResolvedValue({ messageId: 'wamid.test', key: { id: 'wamid.test' } });
  });

  test('sends Meta free text when the 24h window is open and marks the row SENT', async () => {
    mockPrisma.whatsAppSession.findFirst.mockResolvedValue({
      id: 'sess-1',
      provider: 'META_CLOUD',
      status: 'CONNECTED',
      metadata: null,
    });
    mockPrisma.whatsAppContact.findFirst.mockResolvedValue({
      lastCustomerMessageAt: new Date(Date.now() - 60 * 60 * 1000),
    });

    await processNotificationQueue();

    expect(WhatsAppMessageHandler.sendText).toHaveBeenCalledWith(
      'sess-1',
      '201012345678@s.whatsapp.net',
      'هل تحتاج مساعدة أخرى؟'
    );
    expect(mockPrisma.whatsAppNotificationLog.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.whatsAppNotificationQueue.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'SENT' }) })
    );
  });

  test('cancels Meta free text outside the 24h window instead of failing', async () => {
    mockPrisma.whatsAppSession.findFirst.mockResolvedValue({
      id: 'sess-1',
      provider: 'META_CLOUD',
      status: 'CONNECTED',
      metadata: null,
    });
    mockPrisma.whatsAppContact.findFirst.mockResolvedValue({
      lastCustomerMessageAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });

    await processNotificationQueue();

    expect(WhatsAppMessageHandler.sendText).not.toHaveBeenCalled();
    expect(mockPrisma.whatsAppNotificationLog.create).not.toHaveBeenCalled();
    expect(mockPrisma.whatsAppNotificationQueue.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'CANCELLED' }) })
    );
  });

  test('sends Baileys free text without a 24h check', async () => {
    WhatsAppManager.getSession.mockReturnValue({
      status: 'connected',
      provider: 'BAILEYS',
      sessionId: 'sess-1',
    });
    mockPrisma.whatsAppSession.findFirst.mockResolvedValue({
      id: 'sess-1',
      provider: 'BAILEYS',
      status: 'CONNECTED',
      metadata: null,
    });

    await processNotificationQueue();

    expect(WhatsAppMessageHandler.sendText).toHaveBeenCalled();
    expect(mockPrisma.whatsAppContact.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.whatsAppNotificationQueue.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'SENT' }) })
    );
  });
});
