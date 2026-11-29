const mockPrisma = {
  whatsAppNotificationSettings: { findUnique: jest.fn() },
  whatsAppSession: { findMany: jest.fn(), findUnique: jest.fn(), findFirst: jest.fn() },
  whatsAppNotificationTemplate: { findMany: jest.fn(), findUnique: jest.fn(), findFirst: jest.fn() },
  whatsAppNotificationQueue: { create: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
  whatsAppNotificationLog: { create: jest.fn(), update: jest.fn(), findFirst: jest.fn() },
  guestCart: { findFirst: jest.fn() },
  cartConversionLog: { findFirst: jest.fn() },
  cartContactLog: { findFirst: jest.fn() },
  order: { findFirst: jest.fn() },
  company: { findUnique: jest.fn() },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: (fn) => fn(),
}));

jest.mock('../../services/whatsapp/WhatsAppManager', () => ({
  getCompanySessions: jest.fn(() => []),
  getSession: jest.fn(() => null),
}));

const mockSendTemplateMessage = jest.fn().mockResolvedValue({ messageId: 'wamid.queue.1', status: 'SENT' });
const mockSendText = jest.fn().mockResolvedValue({ messageId: 'wamid.text.1' });

jest.mock('../../services/whatsapp/WhatsAppMessageHandler', () => ({
  sendTemplateMessage: (...args) => mockSendTemplateMessage(...args),
  sendText: (...args) => mockSendText(...args),
  sendButtons: jest.fn(),
  sendList: jest.fn(),
}));

const {
  scheduleNotification,
  processNotificationQueue,
} = require('../../services/whatsapp/WhatsAppNotificationService');

describe('WhatsAppNotificationService scheduled META_CLOUD cart queue', () => {
  const approvedMetaTpl = {
    id: 'tpl-meta-1',
    companyId: 'cmp-1',
    eventType: 'INCOMPLETE_CART_FIRST_APPEARANCE',
    channel: 'META_CLOUD',
    metaTemplateName: 'incomplete_cart_first_appearancemx09pu65',
    metaTemplateStatus: 'APPROVED',
    metaTemplateLanguage: 'ar',
    content: 'أهلاً {{customerName}} المنتجات: {{orderItems}} الإجمالي: {{total}} {{currency}} الرابط: {{cartUrl}} نهاية.',
    variables: JSON.stringify([
      { position: 1, name: 'customerName' },
      { position: 2, name: 'orderItems' },
      { position: 3, name: 'total' },
      { position: 4, name: 'currency' },
      { position: 5, name: 'cartUrl' },
    ]),
    isActive: true,
    isDefault: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.whatsAppNotificationSettings.findUnique.mockResolvedValue({
      companyId: 'cmp-1',
      isEnabled: true,
      incompleteCartImmediateMessage: true,
      quietHoursEnabled: false,
      defaultSessionId: 'sess-meta-1',
    });
    mockPrisma.whatsAppSession.findMany.mockResolvedValue([
      { id: 'sess-meta-1', provider: 'META_CLOUD', status: 'CONNECTED', metadata: null },
    ]);
    mockPrisma.whatsAppSession.findUnique.mockResolvedValue({
      id: 'sess-meta-1',
      provider: 'META_CLOUD',
      status: 'CONNECTED',
      metadata: null,
    });
    mockPrisma.whatsAppSession.findFirst.mockResolvedValue({
      id: 'sess-meta-1',
      provider: 'META_CLOUD',
      status: 'CONNECTED',
      metadata: null,
    });
    mockPrisma.whatsAppNotificationTemplate.findMany.mockResolvedValue([
      {
        id: 'tpl-reg-1',
        companyId: 'cmp-1',
        eventType: 'INCOMPLETE_CART_FIRST_APPEARANCE',
        channel: 'AUTO',
        metaTemplateName: null,
        metaTemplateStatus: null,
        content: 'قالب عادي {{customerName}}',
        isActive: true,
        isDefault: false,
      },
      approvedMetaTpl,
    ]);
    mockPrisma.whatsAppNotificationTemplate.findUnique.mockResolvedValue(approvedMetaTpl);
    mockPrisma.whatsAppNotificationTemplate.findFirst.mockResolvedValue(approvedMetaTpl);
    mockPrisma.whatsAppNotificationQueue.create.mockResolvedValue({
      id: 'q-1',
      scheduledAt: new Date(Date.now() + 900000),
    });
    mockPrisma.whatsAppNotificationQueue.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.whatsAppNotificationQueue.update.mockResolvedValue({});
    mockPrisma.whatsAppNotificationLog.create.mockResolvedValue({ id: 'log-1' });
    mockPrisma.whatsAppNotificationLog.update.mockResolvedValue({});
    mockPrisma.whatsAppNotificationLog.findFirst.mockResolvedValue(null);
    mockPrisma.cartConversionLog.findFirst.mockResolvedValue(null);
    mockPrisma.cartContactLog.findFirst.mockResolvedValue(null);
    mockPrisma.order.findFirst.mockResolvedValue(null);
    mockPrisma.company.findUnique.mockResolvedValue({ id: 'cmp-1', slug: 'swan', customDomain: null });
    mockPrisma.guestCart.findFirst.mockResolvedValue({
      id: 'gc-1',
      cartId: 'cart-15m',
      companyId: 'cmp-1',
      total: 420,
      items: JSON.stringify([{ productName: 'فستان صيفي', quantity: 1, price: 420 }]),
      checkoutData: JSON.stringify({ customerName: 'مريم يحيى', phone: '01151150831' }),
    });
  });

  test('scheduleNotification selects APPROVED META_CLOUD template instead of unapproved AUTO row', async () => {
    const res = await scheduleNotification({
      companyId: 'cmp-1',
      recipientPhone: '01151150831',
      recipientName: 'مريم يحيى',
      category: 'ABANDONED_CART',
      eventType: 'INCOMPLETE_CART_FIRST_APPEARANCE',
      cartId: 'cart-15m',
      variables: { customerName: 'مريم يحيى', orderItems: '1. فستان صيفي', total: '420', currency: 'EGP', cartUrl: 'https://swan.maxp.online/checkout?recoverCart=cart-15m' },
      scheduleAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    expect(res.success).toBe(true);
    expect(mockPrisma.whatsAppNotificationQueue.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        templateId: 'tpl-meta-1',
        eventType: 'INCOMPLETE_CART_FIRST_APPEARANCE',
        cartId: 'cart-15m',
      }),
    });
  });

  test('processNotificationQueue dispatches queued META_CLOUD cart message via sendTemplateMessage instead of sendText', async () => {
    mockPrisma.whatsAppNotificationQueue.findMany.mockResolvedValue([
      {
        id: 'q-1',
        companyId: 'cmp-1',
        templateId: 'tpl-meta-1',
        sessionId: 'sess-meta-1',
        recipientPhone: '201151150831',
        recipientName: 'مريم يحيى',
        recipientType: 'CUSTOMER',
        category: 'ABANDONED_CART',
        eventType: 'INCOMPLETE_CART_FIRST_APPEARANCE',
        content: '...',
        cartId: 'cart-15m',
        priority: 3,
        scheduledAt: new Date(Date.now() - 1000),
        status: 'PENDING',
      },
    ]);

    await processNotificationQueue();

    expect(mockSendTemplateMessage).toHaveBeenCalledWith(
      'sess-meta-1',
      '201151150831',
      'incomplete_cart_first_appearancemx09pu65',
      expect.objectContaining({
        name: 'incomplete_cart_first_appearancemx09pu65',
        language: 'ar',
      }),
      expect.any(Object)
    );
    expect(mockSendText).not.toHaveBeenCalled();
    expect(mockPrisma.whatsAppNotificationQueue.update).toHaveBeenCalledWith({
      where: { id: 'q-1' },
      data: expect.objectContaining({ status: 'SENT' }),
    });
  });
});
