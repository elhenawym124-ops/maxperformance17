jest.mock('axios', () => ({
  post: jest.fn(),
  get: jest.fn(),
}), { virtual: true });
const axios = require('axios');

const mockPrisma = {
  company: { findMany: jest.fn() },
  order: { findMany: jest.fn(async () => []), findFirst: jest.fn(async () => null) },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn(async (operation) => operation()),
}));

const mockGetConversations = jest.fn();
const mockGetShipmentMessages = jest.fn();
const mockSendShipmentMessage = jest.fn();

jest.mock('../../services/turboService', () => {
  return jest.fn().mockImplementation(() => ({
    getConversations: (...args) => mockGetConversations(...args),
    getShipmentMessages: (...args) => mockGetShipmentMessages(...args),
    sendShipmentMessage: (...args) => mockSendShipmentMessage(...args),
  }));
});

const {
  getShipmentConversations,
  getShipmentConversationMessages,
  sendShipmentConversationMessage,
} = require('../../controller/turbo/shipmentMessageHandlers');
const TurboMessageService = require('../../services/turbo/messageService');

function createMockResponse() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
}

const SWAN = { id: 'comp-swan', name: 'Swan', turboApiKey: 'swan-key', turboMainClientCode: 34425 };

describe('turbo shipmentMessageHandlers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('getShipmentConversations returns normalized conversations with matched orders for active company only', async () => {
    mockPrisma.company.findMany.mockResolvedValue([SWAN]);
    mockGetConversations.mockResolvedValue({
      success: true,
      conversations: [
        {
          id: 1,
          code: '39370588',
          last_message: { message: 'تأجيل إلى (20-12-2026)', created_at: '2026-12-19T10:00:00Z' },
          is_seen: 0,
          area: { name: 'مصر الجديدة' },
          status: 'قيد التنفيذ',
          collected_amount: 651,
        },
      ],
      pagination: { page: 1, perPage: 15, total: 1, lastPage: 1 },
    });
    mockPrisma.order.findMany.mockResolvedValue([
      {
        id: 'ord-1',
        orderNumber: 'SWN-1001',
        status: 'SHIPPED',
        turboShipmentStatus: 'قيد التنفيذ',
        turboTrackingNumber: '39370588',
        turboShipmentId: '39370588',
        customerName: 'سارة أحمد',
      },
    ]);

    const req = {
      user: { id: 'u1', companyId: SWAN.id },
      query: { page: '1', readStatus: 'unread' },
      headers: {},
    };
    const res = createMockResponse();

    await getShipmentConversations(req, res);

    expect(mockGetConversations).toHaveBeenCalledWith({
      page: 1,
      perPage: 15,
      code: undefined,
      isRead: false,
    });
    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.conversations).toHaveLength(1);
    expect(payload.conversations[0]).toMatchObject({
      code: '39370588',
      last_message_text: 'تأجيل إلى (20-12-2026)',
      un_read_messages_count: 1,
      is_seen: false,
      area_name: 'مصر الجديدة',
      collected_amount: 651,
      storeName: 'Swan',
      matchedOrderSummary: { orderNumber: 'SWN-1001' },
    });
  });

  test('getShipmentConversations returns empty list when company is unconfigured', async () => {
    mockPrisma.company.findMany.mockResolvedValue([]);
    const req = { user: { id: 'u1', companyId: 'comp-none' }, query: {}, headers: {} };
    const res = createMockResponse();

    await getShipmentConversations(req, res);

    expect(mockGetConversations).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0]).toMatchObject({
      success: true,
      conversations: [],
      unconfigured: true,
    });
  });

  test('getShipmentConversationMessages returns normalized messages and matched order', async () => {
    mockPrisma.company.findMany.mockResolvedValue([SWAN]);
    mockGetShipmentMessages.mockResolvedValue({
      success: true,
      can_send: true,
      messages: [
        {
          id: 55,
          message: 'العميل لا يستجيب للتواصل',
          your_message: 0,
          attachment: 'https://cdn.turbo-eg.com/img.png',
        },
      ],
    });

    const req = {
      user: { id: 'u1', companyId: SWAN.id },
      params: { code: '39441467' },
      query: {},
      headers: {},
    };
    const res = createMockResponse();

    await getShipmentConversationMessages(req, res);

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.code).toBe('39441467');
    expect(payload.can_send).toBe(true);
    expect(payload.messages[0]).toMatchObject({
      id: 55,
      message: 'العميل لا يستجيب للتواصل',
      attachment: 'https://cdn.turbo-eg.com/img.png',
      your_message: 0,
    });
  });

  test('sendShipmentConversationMessage rejects empty message and sends valid message', async () => {
    mockPrisma.company.findMany.mockResolvedValue([SWAN]);
    mockSendShipmentMessage.mockResolvedValue({ success: true, message: 'sent' });

    const badReq = {
      user: { id: 'u1', companyId: SWAN.id },
      params: { code: '39370588' },
      body: { message: '   ' },
      headers: {},
    };
    const badRes = createMockResponse();
    await sendShipmentConversationMessage(badReq, badRes);
    expect(badRes.status).toHaveBeenCalledWith(400);

    const okReq = {
      user: { id: 'u1', companyId: SWAN.id },
      params: { code: '39370588' },
      body: { message: 'يرجى إعادة المحاولة غداً' },
      headers: {},
    };
    const okRes = createMockResponse();
    await sendShipmentConversationMessage(okReq, okRes);
    expect(mockSendShipmentMessage).toHaveBeenCalledWith('39370588', 'يرجى إعادة المحاولة غداً');
    expect(okRes.json.mock.calls[0][0].success).toBe(true);
  });
});

describe('TurboMessageService response normalization', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('getConversations extracts feed.data and pagination', async () => {
    const mockClient = {
      baseUrl: 'https://platform.turbo.info/external-api',
      timeout: 5000,
      getApiKey: async () => 'k',
      getMainClientCode: async () => '34425',
      getHeaders: async () => ({ Accept: 'application/json' }),
    };
    const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({
      status: 200,
      data: {
        success: 1,
        feed: {
          data: [{ code: '39370588' }],
          current_page: 2,
          per_page: 5,
          total: 20,
          last_page: 4,
        },
      },
    });

    const service = new TurboMessageService(mockClient);
    const result = await service.getConversations({ page: 2, isRead: false });

    expect(postSpy).toHaveBeenCalledWith(
      'https://platform.turbo.info/external-api/shipment-messages/conversations',
      expect.objectContaining({ page: 2, is_read: 0, main_client_code: '34425' }),
      expect.any(Object)
    );
    expect(result.conversations).toEqual([{ code: '39370588' }]);
    expect(result.pagination).toEqual({ page: 2, perPage: 5, total: 20, lastPage: 4 });
  });

  test('getShipmentMessages extracts nested feed.messages', async () => {
    const mockClient = {
      baseUrl: 'https://platform.turbo.info/external-api',
      timeout: 5000,
      getApiKey: async () => 'k',
      getMainClientCode: async () => '34425',
      getHeaders: async () => ({ Accept: 'application/json' }),
    };
    jest.spyOn(axios, 'post').mockResolvedValue({
      status: 200,
      data: {
        success: 1,
        feed: {
          messages: [{ id: 1, message: 'تم التسليم' }],
          can_send: false,
        },
      },
    });

    const service = new TurboMessageService(mockClient);
    const result = await service.getShipmentMessages('39370588');

    expect(result.success).toBe(true);
    expect(result.messages).toEqual([{ id: 1, message: 'تم التسليم' }]);
    expect(result.can_send).toBe(false);
  });
});
