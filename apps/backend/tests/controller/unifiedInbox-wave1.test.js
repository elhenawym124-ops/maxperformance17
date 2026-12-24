/**
 * Wave-1 backend tests for the unified inbox P0 fixes.
 *
 * Covers:
 *  - router ordering (static routes before `/:id` routes)
 *  - folder counts shape/aggregation
 *  - mark-read / read-all tenant scoping (Conversation + WhatsApp)
 *  - PUT conversation status mapping + assignedUserId write + WA warnings
 *  - message star / reaction metadata persistence
 *  - WhatsApp message delete (isHidden)
 *  - merged list: shadow WHATSAPP exclusion + real pagination total
 *  - customer block reuses the legacy page-block handler
 *
 * No database / no server: Prisma is fully mocked.
 */

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  executeWithRetry: jest.fn(async (operation) => operation())
}));

jest.mock('../../services/socketService', () => ({
  emitToCompany: jest.fn(),
  getIO: jest.fn(() => null)
}));

jest.mock('../../utils/facebookMediaProxy', () => ({
  proxyFacebookMediaDeep: jest.fn((value) => value),
  proxyMessageMediaUrl: jest.fn((_id, url) => url)
}));

jest.mock('../../controller/customerController', () => ({
  blockCustomerOnPage: jest.fn(),
  unblockCustomerOnPage: jest.fn()
}));

// Router dependencies (the router itself is real; only middleware/controllers
// that the route-order test does not exercise are stubbed).
jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (_req, _res, next) => next()
}));
jest.mock('../../middleware/checkAppAccess', () => ({
  checkAppAccess: () => (_req, _res, next) => next()
}));
jest.mock('../../middleware/numberAccessGuard', () => ({
  conversationAccessGuard: (_req, _res, next) => next()
}));
jest.mock('../../controller/whatsappInboxController', () => ({
  correctMessage: (_req, _res, next) => next()
}));

const { getSharedPrismaClient, executeWithRetry } = require('../../services/sharedDatabase');
const customerController = require('../../controller/customerController');
const unifiedInboxController = require('../../controller/unifiedInboxController');
const unifiedInboxRoutes = require('../../routes/unifiedInboxRoutes');

beforeEach(() => {
  jest.clearAllMocks();
  executeWithRetry.mockImplementation(async (operation) => operation());
});

const createResponse = () => {
  const res = {};
  res.statusCode = 200;
  res.status = jest.fn((code) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((body) => {
    res.body = body;
    return res;
  });
  return res;
};

const createRequest = (overrides = {}) => ({
  params: {},
  query: {},
  body: {},
  user: { id: 'user_1', companyId: 'company_1', role: 'COMPANY_ADMIN' },
  ...overrides
});

const jsonBody = (res) => res.body;

const createConversationModelMock = (overrides = {}) => ({
  findFirst: jest.fn().mockResolvedValue(null),
  findMany: jest.fn().mockResolvedValue([]),
  count: jest.fn().mockResolvedValue(0),
  aggregate: jest.fn().mockResolvedValue({ _sum: { unreadCount: 0 } }),
  update: jest.fn().mockResolvedValue({}),
  updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  delete: jest.fn().mockResolvedValue({}),
  ...overrides
});

describe('unifiedInboxRoutes ordering', () => {
  const routePaths = unifiedInboxRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => layer.route.path);

  test('static conversation routes are declared before /conversations/:id', () => {
    const paramIndex = routePaths.indexOf('/conversations/:id');
    expect(paramIndex).toBeGreaterThan(-1);
    expect(routePaths.indexOf('/folders/counts')).toBeGreaterThan(-1);
    expect(routePaths.indexOf('/conversations/read-all')).toBeGreaterThan(-1);
    expect(routePaths.indexOf('/folders/counts')).toBeLessThan(paramIndex);
    expect(routePaths.indexOf('/conversations/read-all')).toBeLessThan(paramIndex);
  });

  test('wave-1 routes are registered', () => {
    expect(routePaths).toEqual(
      expect.arrayContaining([
        '/folders/counts',
        '/conversations/read-all',
        '/conversations/:id/read',
        '/conversations/:id/messages/:messageId/star',
        '/conversations/:id/messages/:messageId/reaction',
        '/conversations/:id/messages/:messageId',
        '/customer/:customerId/block'
      ])
    );
  });

  test('/quick-replies keeps auth + app-access middleware stack', () => {
    const layer = unifiedInboxRoutes.stack.find(
      (entry) => entry.route && entry.route.path === '/quick-replies'
    );
    expect(layer).toBeTruthy();
    // authenticateToken + checkAppAccess + handler
    expect(layer.route.stack.length).toBeGreaterThanOrEqual(3);
  });
});

describe('getFolderCounts', () => {
  test('returns the canonical InboxCounts shape from prisma counts', async () => {
    const conversation = createConversationModelMock({
      count: jest.fn(async ({ where }) => {
        if (where.channel === 'FACEBOOK') return 5;
        if (where.channel === 'INSTAGRAM') return 3;
        if (where.channel === 'TELEGRAM') return 2;
        if (where.lastMessageIsFromCustomer) return 7;
        if (where.status && where.status.in && where.status.in.includes('RESOLVED')) return 4;
        if (where.isPinned) return 1;
        return 0;
      }),
      aggregate: jest.fn().mockResolvedValue({ _sum: { unreadCount: 6 } })
    });
    const whatsAppContact = {
      count: jest.fn(async ({ where }) => {
        if (where.lastMessageIsFromMe === false) return 2;
        if (where.isPinned) return 1;
        if (where.unreadCount) return 8;
        return 10;
      }),
      aggregate: jest.fn().mockResolvedValue({ _sum: { unreadCount: 9 } })
    };
    const prisma = {
      whatsAppSession: { findMany: jest.fn().mockResolvedValue([{ id: 'session_1' }]) },
      conversation,
      whatsAppContact
    };
    getSharedPrismaClient.mockReturnValue(prisma);

    const req = createRequest();
    const res = createResponse();

    await unifiedInboxController.getFolderCounts(req, res);

    expect(res.statusCode).toBe(200);
    expect(jsonBody(res)).toEqual({
      success: true,
      data: {
        all: 20,
        unread: 15,
        unreplied: 9,
        done: 4,
        pinned: 2,
        facebook: 5,
        instagram: 3,
        whatsapp: 10,
        telegram: 2
      }
    });

    // Tenant scoping: every conversation query carries companyId.
    conversation.count.mock.calls.forEach(([args]) => {
      expect(args.where.companyId).toBe('company_1');
    });
  });

  test('rejects without company context', async () => {
    const req = createRequest({ user: { id: 'user_1' } });
    const res = createResponse();
    await unifiedInboxController.getFolderCounts(req, res);
    expect(res.statusCode).toBe(403);
    expect(jsonBody(res).success).toBe(false);
  });
});

describe('getConversationById', () => {
  const contactRow = {
    id: 'contact_1',
    sessionId: 'session_1',
    jid: '2011@x',
    phoneNumber: '2011',
    name: 'Ahmed',
    pushName: null,
    profilePicUrl: null,
    isGroup: false,
    category: 'LEAD',
    unreadCount: 2,
    lastMessageAt: new Date('2026-01-01T00:00:00Z'),
    lastMessagePreview: 'hi',
    isPinned: false,
    isMuted: false,
    whatsAppSession: { name: 'Main', phoneNumber: '2011' },
    customer: {
      id: 'cust_1',
      firstName: 'Ahmed',
      lastName: 'S',
      status: 'ACTIVE',
      conversations: [],
      orders: [],
      _count: { orders: 0 }
    }
  };

  test('resolves wa_ ids into a ThreadCard scoped through the session company', async () => {
    const whatsAppContact = { findFirst: jest.fn().mockResolvedValue(contactRow) };
    getSharedPrismaClient.mockReturnValue({ whatsAppContact });

    const req = createRequest({ params: { id: 'wa_contact_1' } });
    const res = createResponse();

    await unifiedInboxController.getConversationById(req, res);

    expect(whatsAppContact.findFirst).toHaveBeenCalledWith({
      where: { id: 'contact_1', whatsAppSession: { companyId: 'company_1' } },
      select: expect.any(Object)
    });
    expect(jsonBody(res)).toEqual({
      success: true,
      data: expect.objectContaining({
        id: 'wa_contact_1',
        platform: 'whatsapp',
        contactId: 'cust_1',
        unreadCount: 2,
        metadata: expect.objectContaining({ sessionId: 'session_1', jid: '2011@x' })
      })
    });
  });

  test('404s on cross-tenant conversation ids', async () => {
    getSharedPrismaClient.mockReturnValue({ conversation: createConversationModelMock() });
    const req = createRequest({ params: { id: 'foreign_conv' } });
    const res = createResponse();

    await unifiedInboxController.getConversationById(req, res);

    expect(res.statusCode).toBe(404);
    expect(jsonBody(res).success).toBe(false);
  });
});

describe('getConversationMessages pagination', () => {
  test('adds totalPages to the Conversation message page', async () => {
    const conversation = createConversationModelMock({
      findFirst: jest.fn().mockResolvedValue({ id: 'conv_1', channel: 'FACEBOOK', customerId: 'cust_1' })
    });
    const message = {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(120)
    };
    getSharedPrismaClient.mockReturnValue({ conversation, message });

    const req = createRequest({ params: { id: 'conv_1' }, query: { page: '1', limit: '50' } });
    const res = createResponse();

    await unifiedInboxController.getConversationMessages(req, res);

    expect(jsonBody(res)).toEqual({
      success: true,
      data: [],
      pagination: { total: 120, page: 1, limit: 50, totalPages: 3 }
    });
  });
});

describe('markConversationRead', () => {
  test('marks inbound messages read and resets unreadCount (tenant scoped)', async () => {
    const conversation = createConversationModelMock({
      findFirst: jest.fn().mockResolvedValue({ id: 'conv_1', channel: 'FACEBOOK' })
    });
    const message = { updateMany: jest.fn().mockResolvedValue({ count: 3 }) };
    const prisma = { conversation, message };
    getSharedPrismaClient.mockReturnValue(prisma);

    const req = createRequest({ params: { id: 'conv_1' } });
    const res = createResponse();

    await unifiedInboxController.markConversationRead(req, res);

    expect(conversation.findFirst).toHaveBeenCalledWith({
      where: { id: 'conv_1', companyId: 'company_1' },
      select: expect.any(Object)
    });
    expect(conversation.update).toHaveBeenCalledWith({
      where: { id: 'conv_1' },
      data: { unreadCount: 0, isRead: true }
    });
    expect(message.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { conversationId: 'conv_1', isFromCustomer: true, isRead: false },
        data: expect.objectContaining({ isRead: true, readAt: expect.any(Date) })
      })
    );
    expect(jsonBody(res)).toEqual({ success: true, data: { unreadCount: 0 } });
  });

  test('404s on cross-tenant conversation ids', async () => {
    const conversation = createConversationModelMock();
    getSharedPrismaClient.mockReturnValue({ conversation, message: {} });

    const req = createRequest({ params: { id: 'other_tenant_conv' } });
    const res = createResponse();

    await unifiedInboxController.markConversationRead(req, res);

    expect(res.statusCode).toBe(404);
    expect(conversation.update).not.toHaveBeenCalled();
  });

  test('WhatsApp read is scoped through WhatsAppSession.companyId', async () => {
    const whatsAppContact = {
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn()
    };
    getSharedPrismaClient.mockReturnValue({ whatsAppContact });

    const req = createRequest({ params: { id: 'wa_contact_1' } });
    const res = createResponse();

    await unifiedInboxController.markConversationRead(req, res);

    expect(res.statusCode).toBe(404);
    expect(whatsAppContact.findFirst).toHaveBeenCalledWith({
      where: { id: 'contact_1', whatsAppSession: { companyId: 'company_1' } },
      select: expect.any(Object)
    });
    expect(whatsAppContact.update).not.toHaveBeenCalled();
  });
});

describe('markAllConversationsRead', () => {
  test('scopes the update to the requested platform', async () => {
    const conversation = createConversationModelMock({
      updateMany: jest.fn().mockResolvedValue({ count: 3 })
    });
    const message = { updateMany: jest.fn().mockResolvedValue({ count: 5 }) };
    const whatsAppSession = { findMany: jest.fn() };
    const whatsAppContact = { updateMany: jest.fn() };
    getSharedPrismaClient.mockReturnValue({ conversation, message, whatsAppSession, whatsAppContact });

    const req = createRequest({ body: { platform: 'instagram' } });
    const res = createResponse();

    await unifiedInboxController.markAllConversationsRead(req, res);

    expect(conversation.updateMany).toHaveBeenCalledWith({
      where: {
        companyId: 'company_1',
        channel: 'INSTAGRAM',
        status: { in: ['ACTIVE', 'PENDING'] },
        unreadCount: { gt: 0 }
      },
      data: { unreadCount: 0, isRead: true }
    });
    expect(message.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isFromCustomer: true,
          isRead: false,
          conversation: expect.objectContaining({ companyId: 'company_1', channel: 'INSTAGRAM' })
        })
      })
    );
    expect(whatsAppSession.findMany).not.toHaveBeenCalled();
    expect(jsonBody(res)).toEqual({ success: true, data: { updated: 3 } });
  });

  test('platform=all reads Conversation threads and WhatsApp contacts', async () => {
    const conversation = createConversationModelMock({
      updateMany: jest.fn().mockResolvedValue({ count: 4 })
    });
    const message = { updateMany: jest.fn().mockResolvedValue({ count: 9 }) };
    const whatsAppSession = { findMany: jest.fn().mockResolvedValue([{ id: 'session_1' }]) };
    const whatsAppContact = { updateMany: jest.fn().mockResolvedValue({ count: 2 }) };
    getSharedPrismaClient.mockReturnValue({ conversation, message, whatsAppSession, whatsAppContact });

    const req = createRequest({ body: { platform: 'all' } });
    const res = createResponse();

    await unifiedInboxController.markAllConversationsRead(req, res);

    expect(whatsAppContact.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sessionId: { in: ['session_1'] }, isArchived: false, unreadCount: { gt: 0 } },
        data: { unreadCount: 0 }
      })
    );
    expect(jsonBody(res)).toEqual({ success: true, data: { updated: 6 } });
  });

  test('rejects unsupported platforms', async () => {
    getSharedPrismaClient.mockReturnValue({});
    const req = createRequest({ body: { platform: 'myspace' } });
    const res = createResponse();

    await unifiedInboxController.markAllConversationsRead(req, res);

    expect(res.statusCode).toBe(400);
    expect(jsonBody(res)).toEqual(expect.objectContaining({ success: false, code: 'INVALID_PLATFORM' }));
  });
});

describe('updateUnifiedConversation', () => {
  test('maps status aliases case-insensitively and writes assignedUserId', async () => {
    const conversation = createConversationModelMock({
      findFirst: jest.fn().mockResolvedValue({
        id: 'conv_1',
        channel: 'FACEBOOK',
        status: 'ACTIVE',
        assignedUserId: null,
        aiEnabled: true,
        isPinned: false,
        metadata: null,
        user: null
      }),
      update: jest.fn().mockResolvedValue({
        id: 'conv_1',
        channel: 'FACEBOOK',
        status: 'RESOLVED',
        assignedUserId: 'user_9',
        aiEnabled: true,
        isPinned: false,
        user: { id: 'user_9', firstName: 'Sara', lastName: 'Ali', avatar: null }
      })
    });
    getSharedPrismaClient.mockReturnValue({ conversation });

    const req = createRequest({
      params: { id: 'conv_1' },
      body: { status: 'Resolved', assignedTo: 'user_9' }
    });
    const res = createResponse();

    await unifiedInboxController.updateUnifiedConversation(req, res);

    const updateCall = conversation.update.mock.calls[0][0];
    expect(updateCall.data.status).toBe('RESOLVED');
    expect(updateCall.data.assignedUserId).toBe('user_9');
    expect(updateCall.data.assignedTo).toBeUndefined();

    expect(jsonBody(res)).toEqual({
      success: true,
      data: {
        id: 'conv_1',
        status: 'resolved',
        assignedTo: { id: 'user_9', name: 'Sara Ali', avatar: null },
        aiEnabled: true,
        isPinned: false
      }
    });
  });

  test('rejects unsupported status values', async () => {
    getSharedPrismaClient.mockReturnValue({ conversation: createConversationModelMock() });
    const req = createRequest({ params: { id: 'conv_1' }, body: { status: 'archived' } });
    const res = createResponse();

    await unifiedInboxController.updateUnifiedConversation(req, res);

    expect(res.statusCode).toBe(400);
    expect(jsonBody(res)).toEqual(expect.objectContaining({ success: false, code: 'INVALID_STATUS' }));
  });

  test('WhatsApp update is tenant-scoped and reports unsupported fields as warnings', async () => {
    const whatsAppContact = {
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn()
    };
    getSharedPrismaClient.mockReturnValue({ whatsAppContact });

    const req = createRequest({ params: { id: 'wa_contact_1' }, body: { status: 'resolved' } });
    const res = createResponse();

    await unifiedInboxController.updateUnifiedConversation(req, res);

    expect(res.statusCode).toBe(404);
    expect(whatsAppContact.findFirst).toHaveBeenCalledWith({
      where: { id: 'contact_1', whatsAppSession: { companyId: 'company_1' } },
      select: expect.any(Object)
    });
    expect(whatsAppContact.update).not.toHaveBeenCalled();
  });

  test('WhatsApp pin/mute writes WhatsAppContact and never 500s on other fields', async () => {
    const whatsAppContact = {
      findFirst: jest.fn().mockResolvedValue({
        id: 'contact_1',
        customerId: null,
        isPinned: false,
        isMuted: false
      }),
      update: jest.fn().mockResolvedValue({})
    };
    const conversation = createConversationModelMock();
    getSharedPrismaClient.mockReturnValue({ whatsAppContact, conversation });

    const req = createRequest({
      params: { id: 'wa_contact_1' },
      body: { isPinned: true, status: 'resolved', assignedTo: 'user_2' }
    });
    const res = createResponse();

    await unifiedInboxController.updateUnifiedConversation(req, res);

    expect(whatsAppContact.update).toHaveBeenCalledWith({
      where: { id: 'contact_1' },
      data: { isPinned: true }
    });
    const payload = jsonBody(res);
    expect(payload.success).toBe(true);
    expect(payload.data).toEqual(
      expect.objectContaining({ id: 'wa_contact_1', status: 'active', assignedTo: null, isPinned: true })
    );
    expect(payload.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('status'),
        expect.stringContaining('assignment')
      ])
    );
  });
});

describe('message actions', () => {
  test('star persists metadata.isStarred on Conversation messages', async () => {
    const conversation = createConversationModelMock({
      findFirst: jest.fn().mockResolvedValue({ id: 'conv_1', channel: 'FACEBOOK' })
    });
    const message = {
      findFirst: jest.fn().mockResolvedValue({ id: 'msg_1', metadata: '{}' }),
      update: jest.fn().mockResolvedValue({})
    };
    getSharedPrismaClient.mockReturnValue({ conversation, message });

    const req = createRequest({
      params: { id: 'conv_1', messageId: 'msg_1' },
      body: { isStarred: true }
    });
    const res = createResponse();

    await unifiedInboxController.toggleUnifiedMessageStar(req, res);

    const updateData = message.update.mock.calls[0][0];
    expect(updateData.where).toEqual({ id: 'msg_1' });
    expect(JSON.parse(updateData.data.metadata).isStarred).toBe(true);
    expect(jsonBody(res)).toEqual({ success: true, data: { isStarred: true } });
  });

  test('reaction is stored per authenticated user id', async () => {
    const conversation = createConversationModelMock({
      findFirst: jest.fn().mockResolvedValue({ id: 'conv_1', channel: 'FACEBOOK' })
    });
    const message = {
      findFirst: jest.fn().mockResolvedValue({ id: 'msg_1', metadata: JSON.stringify({ reactions: { user_7: '❤️' } }) }),
      update: jest.fn().mockResolvedValue({})
    };
    getSharedPrismaClient.mockReturnValue({ conversation, message });

    const req = createRequest({
      params: { id: 'conv_1', messageId: 'msg_1' },
      body: { reaction: '👍' }
    });
    const res = createResponse();

    await unifiedInboxController.toggleUnifiedMessageReaction(req, res);

    const updateData = message.update.mock.calls[0][0];
    expect(JSON.parse(updateData.data.metadata).reactions).toEqual({
      user_7: '❤️',
      user_1: '👍'
    });
    expect(jsonBody(res)).toEqual({
      success: true,
      data: { reactions: { user_7: '❤️', user_1: '👍' } }
    });
  });

  test('cross-tenant message ids 404 without writing', async () => {
    const conversation = createConversationModelMock();
    const message = { findFirst: jest.fn(), update: jest.fn(), delete: jest.fn() };
    getSharedPrismaClient.mockReturnValue({ conversation, message });

    const req = createRequest({
      params: { id: 'foreign_conv', messageId: 'msg_1' },
      body: { isStarred: true }
    });
    const res = createResponse();

    await unifiedInboxController.toggleUnifiedMessageStar(req, res);

    expect(res.statusCode).toBe(404);
    expect(message.update).not.toHaveBeenCalled();
  });

  test('WhatsApp message delete sets isHidden instead of hard delete', async () => {
    const whatsAppContact = {
      findFirst: jest.fn().mockResolvedValue({ id: 'contact_1', sessionId: 'session_1', jid: '20111@x' })
    };
    const whatsAppMessage = {
      findFirst: jest.fn().mockResolvedValue({ id: 'wamsg_1' }),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn()
    };
    getSharedPrismaClient.mockReturnValue({ whatsAppContact, whatsAppMessage });

    const req = createRequest({ params: { id: 'wa_contact_1', messageId: 'wamsg_1' } });
    const res = createResponse();

    await unifiedInboxController.deleteUnifiedMessage(req, res);

    expect(whatsAppMessage.update).toHaveBeenCalledWith({
      where: { id: 'wamsg_1' },
      data: { isHidden: true }
    });
    expect(whatsAppMessage.delete).not.toHaveBeenCalled();
    expect(jsonBody(res)).toEqual({ success: true });
  });
});

describe('getUnifiedConversations merged pagination', () => {
  test('excludes shadow WHATSAPP conversations and reports the real total', async () => {
    const conversation = createConversationModelMock({
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn(async ({ where }) => {
        if (where.lastMessageIsFromCustomer) return 4;
        if (where.channel && typeof where.channel === 'object' && where.channel.in) return 7;
        if (where.channel === 'FACEBOOK') return 1;
        if (where.channel === 'INSTAGRAM') return 2;
        if (where.channel === 'TELEGRAM') return 3;
        return 0;
      })
    });
    const whatsAppSession = { findMany: jest.fn().mockResolvedValue([{ id: 'session_1' }]) };
    const whatsAppContact = {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(42)
    };
    getSharedPrismaClient.mockReturnValue({ conversation, whatsAppSession, whatsAppContact });

    const req = createRequest({ query: {} });
    const res = createResponse();

    await unifiedInboxController.getUnifiedConversations(req, res);

    const listWhere = conversation.findMany.mock.calls[0][0].where;
    expect(listWhere.companyId).toBe('company_1');
    expect(listWhere.channel.in).toEqual(expect.arrayContaining(['FACEBOOK', 'INSTAGRAM', 'TELEGRAM']));
    expect(listWhere.channel.in).not.toContain('WHATSAPP');

    const payload = jsonBody(res);
    expect(payload.success).toBe(true);
    expect(payload.pagination).toEqual({
      total: 49,
      page: 1,
      limit: 30,
      totalPages: 2
    });
    expect(payload.counts).toEqual(
      expect.objectContaining({ facebook: 1, instagram: 2, whatsapp: 42, telegram: 3, unreplied: 4 })
    );
  });

  test('walks both sources in time order, page after page, without repeating a thread', async () => {
    const at = (minute) => new Date(Date.UTC(2026, 11, 1, 10, 0) - minute * 60000);
    // Minute n is a Messenger thread when n is a multiple of 3, a WhatsApp one otherwise.
    const minutes = Array.from({ length: 12 }, (_, i) => i);
    const threads = minutes.filter((m) => m % 3 === 0).map((m) => ({ id: `c${m}`, channel: 'FACEBOOK', status: 'ACTIVE', lastMessageAt: at(m), customer: null }));
    const contacts = minutes.filter((m) => m % 3 !== 0).map((m) => ({ id: `w${m}`, sessionId: 'session_1', jid: `${m}@s`, lastMessageAt: at(m), isPinned: m === 11 }));
    const read = (rows) => jest.fn(async ({ skip = 0, take }) => rows.slice(skip, skip + take));
    const conversation = createConversationModelMock({ findMany: read(threads), count: jest.fn().mockResolvedValue(threads.length) });
    const whatsAppSession = { findMany: jest.fn().mockResolvedValue([{ id: 'session_1' }]) };
    const whatsAppContact = { findMany: read(contacts), count: jest.fn().mockResolvedValue(contacts.length) };
    getSharedPrismaClient.mockReturnValue({ conversation, whatsAppSession, whatsAppContact });

    const times = [];
    for (const page of ['1', '2', '3']) {
      const res = createResponse();
      await unifiedInboxController.getUnifiedConversations(createRequest({ query: { platform: 'all', page, limit: '4' } }), res);
      times.push(...jsonBody(res).data.map((row) => new Date(row.lastMessageTime).getTime()));
    }
    expect(times).toEqual(minutes.map((m) => at(m).getTime()));
  });

  test('WhatsApp-only platform requests count contacts, not shadow conversations', async () => {
    const conversation = createConversationModelMock();
    const whatsAppSession = { findMany: jest.fn().mockResolvedValue([{ id: 'session_1' }]) };
    const whatsAppContact = {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(6)
    };
    getSharedPrismaClient.mockReturnValue({ conversation, whatsAppSession, whatsAppContact });

    const req = createRequest({ query: { platform: 'whatsapp', limit: '10' } });
    const res = createResponse();

    await unifiedInboxController.getUnifiedConversations(req, res);

    expect(jsonBody(res).pagination.total).toBe(6);
    expect(jsonBody(res).pagination.totalPages).toBe(1);
  });
});

describe('blockUnifiedCustomer', () => {
  test('reuses the legacy page-block handler with a tenant-resolved pageId', async () => {
    const prisma = {
      customer: {
        findFirst: jest.fn().mockResolvedValue({ id: 'cust_1', facebookId: 'fb_1' })
      },
      conversation: {
        findMany: jest.fn().mockResolvedValue([{ metadata: JSON.stringify({ pageId: 'page_1' }) }])
      },
      facebookPage: {
        count: jest.fn().mockResolvedValue(2),
        findFirst: jest.fn().mockResolvedValue({ id: 'fbpage_db_1' })
      },
      blockedCustomersOnPage: {
        findFirst: jest.fn().mockResolvedValue(null)
      }
    };
    getSharedPrismaClient.mockReturnValue(prisma);
    customerController.blockCustomerOnPage.mockImplementation((_req, res) => {
      res.json({ success: true, data: { id: 'block_1' }, message: 'blocked' });
    });

    const req = createRequest({ params: { customerId: 'cust_1' }, body: { blocked: true } });
    const res = createResponse();

    await unifiedInboxController.blockUnifiedCustomer(req, res);

    expect(customerController.blockCustomerOnPage).toHaveBeenCalledTimes(1);
    const legacyReq = customerController.blockCustomerOnPage.mock.calls[0][0];
    expect(legacyReq.body).toEqual(
      expect.objectContaining({ customerId: 'cust_1', pageId: 'page_1' })
    );
    expect(jsonBody(res)).toEqual({ success: true, data: { blocked: true } });
  });

  test('404s for cross-tenant customers', async () => {
    getSharedPrismaClient.mockReturnValue({
      customer: { findFirst: jest.fn().mockResolvedValue(null) }
    });

    const req = createRequest({ params: { customerId: 'foreign_customer' }, body: { blocked: true } });
    const res = createResponse();

    await unifiedInboxController.blockUnifiedCustomer(req, res);

    expect(res.statusCode).toBe(404);
    expect(customerController.blockCustomerOnPage).not.toHaveBeenCalled();
  });

  test('unblock when no page/WhatsApp target exists is an idempotent no-op', async () => {
    const prisma = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'cust_1', facebookId: null }) },
      conversation: { findMany: jest.fn().mockResolvedValue([]) },
      facebookPage: { count: jest.fn().mockResolvedValue(2), findFirst: jest.fn().mockResolvedValue(null) },
      whatsAppContact: { findFirst: jest.fn().mockResolvedValue(null) }
    };
    getSharedPrismaClient.mockReturnValue(prisma);

    const req = createRequest({ params: { customerId: 'cust_1' }, body: { blocked: false } });
    const res = createResponse();

    await unifiedInboxController.blockUnifiedCustomer(req, res);

    expect(jsonBody(res)).toEqual({ success: true, data: { blocked: false } });
    expect(customerController.unblockCustomerOnPage).not.toHaveBeenCalled();
  });

  test('blocking a customer without any block target returns a clean coded failure', async () => {
    const prisma = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'cust_1', facebookId: null }) },
      conversation: { findMany: jest.fn().mockResolvedValue([]) },
      facebookPage: { count: jest.fn().mockResolvedValue(2), findFirst: jest.fn().mockResolvedValue(null) },
      whatsAppContact: { findFirst: jest.fn().mockResolvedValue(null) }
    };
    getSharedPrismaClient.mockReturnValue(prisma);

    const req = createRequest({ params: { customerId: 'cust_1' }, body: { blocked: true } });
    const res = createResponse();

    await unifiedInboxController.blockUnifiedCustomer(req, res);

    expect(res.statusCode).toBe(422);
    expect(jsonBody(res)).toEqual(
      expect.objectContaining({ success: false, code: 'BLOCK_TARGET_UNRESOLVED' })
    );
  });
});
