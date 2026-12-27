jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));

jest.mock('axios', () => ({
  get: jest.fn(),
}));

jest.mock('../../controller/conversation/conversationShared', () => ({
  getPageToken: jest.fn(),
}));

jest.mock('../../queues/webhookQueue', () => ({
  webhookQueue: { add: jest.fn() },
  addWebhookJob: jest.fn().mockResolvedValue(true),
}));

jest.mock('../../services/socketService', () => ({
  getIO: jest.fn(),
}));

const axios = require('axios');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { addWebhookJob } = require('../../queues/webhookQueue');
const socketService = require('../../services/socketService');
const {
  ensureInitialFacebookHistorySynced,
  syncFullFacebookConversationHistory,
  syncRecentPageConversations,
  extractEgyptianPhoneFromMessages,
  computeUsageBackoffMs,
  __testables,
} = require('../../services/facebookHistorySyncService');
const { flagThreadForHumanTakeover } = require('../../services/silentEscalationService');

describe('facebookHistorySyncService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __testables.inFlightInitialSyncs.clear();
    __testables.inFlightFullSyncs.clear();
    __testables.inFlightPageRecentSyncs.clear();
    __testables.pageLastCallAt.clear();
  });

  test('extracts Egyptian phone numbers including Arabic digits and ignores URLs', () => {
    const phone = extractEgyptianPhoneFromMessages([
      { isFromCustomer: true, content: 'شوف الرابط ده https://cdn.fb.com/01099998888/img.jpg', createdAt: '2026-10-01T10:00:00Z' },
      { isFromCustomer: false, content: 'رقمنا 01122223333', createdAt: '2026-10-01T10:05:00Z' },
      { isFromCustomer: true, content: 'رقمي ٠١٠٠١٢٣٤٥٦٧ العنوان المعادي', createdAt: '2026-10-01T10:02:00Z' },
    ]);
    expect(phone).toBe('01001234567');
  });

  test('computes backoff from X-Business-Use-Case-Usage headers', () => {
    expect(computeUsageBackoffMs({
      'x-business-use-case-usage': JSON.stringify({ page1: [{ call_count: 25, total_time: 10 }] }),
    })).toBe(0);

    expect(computeUsageBackoffMs({
      'x-business-use-case-usage': JSON.stringify({ page1: [{ call_count: 80, total_time: 10 }] }),
    })).toBe(3000);

    expect(computeUsageBackoffMs({
      'x-business-use-case-usage': JSON.stringify({ page1: [{ call_count: 95, total_time: 10 }] }),
    })).toBe(15000);

    expect(computeUsageBackoffMs({
      'x-business-use-case-usage': JSON.stringify({ page1: [{ call_count: 100, estimated_time_to_regain_access: 2 }] }),
    })).toBe(60000);
  });

  test('initial sync pulls first page, marks isRead=true & externalMessageId, extracts phone safely on collision, and queues stage 2', async () => {
    const updatedConversationPayloads = [];
    const updatedCustomerPayloads = [];
    let createdMessagesPayload = [];

    const prismaMock = {
      conversation: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'conv_1',
          customerId: 'cust_1',
          metadata: JSON.stringify({ pageId: 'page_1' }),
        }),
        update: jest.fn().mockImplementation(async ({ data }) => {
          updatedConversationPayloads.push(data);
          return data;
        }),
      },
      facebookPage: {
        findFirst: jest.fn().mockResolvedValue({
          pageId: 'page_1',
          connectedAt: new Date('2026-10-10T00:00:00Z'),
          pageAccessToken: 'tok_1',
        }),
      },
      message: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockImplementation(async ({ data }) => {
          createdMessagesPayload = data;
          return { count: data.length };
        }),
      },
      customer: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cust_1',
          phone: '',
          phoneNormalized: null,
          metadata: '{}',
        }),
        // Simulate existing customer collision on phoneNormalized
        findFirst: jest.fn().mockResolvedValue({ id: 'cust_existing' }),
        update: jest.fn().mockImplementation(async ({ data }) => {
          updatedCustomerPayloads.push(data);
          return data;
        }),
      },
    };
    getSharedPrismaClient.mockReturnValue(prismaMock);

    axios.get
      .mockResolvedValueOnce({ data: { data: [{ id: 't_fb_123' }] }, headers: {} })
      .mockResolvedValueOnce({
        data: {
          data: [
            {
              id: 'm_old_1',
              message: 'عايز كوتشي ابيض مقاس 40 رقمي 01012345678',
              from: { id: 'psid_1' },
              to: { data: [{ id: 'page_1' }] },
              created_time: '2026-10-05T12:00:00+0000',
            },
            {
              id: 'm_old_2',
              message: 'تم تسجيل طلبك يا فندم',
              from: { id: 'page_1' },
              to: { data: [{ id: 'psid_1' }] },
              created_time: '2026-10-05T12:05:00+0000',
            },
          ],
          paging: { next: 'https://graph.facebook.com/v21.0/t_fb_123/messages?after=cursor_2' },
        },
        headers: {},
      });

    // Fire two concurrent calls — lock must deduplicate into one Graph sync
    const [res1, res2] = await Promise.all([
      ensureInitialFacebookHistorySynced({
        conversationId: 'conv_1',
        companyId: 'comp_1',
        customerId: 'cust_1',
        psid: 'psid_1',
        pageId: 'page_1',
        pageAccessToken: 'tok_1',
        pageConnectedAt: new Date('2026-10-10T00:00:00Z'),
      }),
      ensureInitialFacebookHistorySynced({
        conversationId: 'conv_1',
        companyId: 'comp_1',
        customerId: 'cust_1',
        psid: 'psid_1',
        pageId: 'page_1',
        pageAccessToken: 'tok_1',
        pageConnectedAt: new Date('2026-10-10T00:00:00Z'),
      }),
    ]);

    expect(res1).toEqual(res2);
    expect(axios.get).toHaveBeenCalledTimes(2); // 1 conversations + 1 messages (NOT 4)
    expect(res1.synced).toBe(true);
    expect(res1.saved).toBe(2);
    expect(res1.hasPreConnectionHistory).toBe(true);
    expect(res1.historyComplete).toBe(false);
    expect(res1.historySyncInProgress).toBe(true);
    expect(res1.extractedPhone).toBe('01012345678');

    // Historical messages must be isRead=true and carry externalMessageId + channel
    expect(createdMessagesPayload).toHaveLength(2);
    expect(createdMessagesPayload.every((m) => m.isRead === true)).toBe(true);
    expect(createdMessagesPayload.every((m) => m.channel === 'FACEBOOK')).toBe(true);
    expect(createdMessagesPayload.map((m) => m.externalMessageId)).toEqual(['m_old_1', 'm_old_2']);

    // On phoneNormalized collision, customer update must NOT overwrite phoneNormalized (avoids P2002)
    expect(updatedCustomerPayloads).toHaveLength(1);
    expect(updatedCustomerPayloads[0].phoneNormalized).toBeUndefined();
    expect(JSON.parse(updatedCustomerPayloads[0].metadata).extractedPhoneFromHistory).toBe('01012345678');

    // Stage 2 full sync must be queued in BullMQ
    expect(addWebhookJob).toHaveBeenCalledWith(
      'facebook-history-sync',
      expect.objectContaining({
        conversationId: 'conv_1',
        fbConversationId: 't_fb_123',
        nextUrl: 'https://graph.facebook.com/v21.0/t_fb_123/messages?after=cursor_2',
      }),
    );

    const savedMeta = JSON.parse(updatedConversationPayloads[0].metadata);
    expect(savedMeta.hasPreConnectionHistory).toBe(true);
    expect(savedMeta.extractedPhone).toBe('01012345678');
    expect(savedMeta.historySyncInProgress).toBe(true);
  });

  test('initial sync timeout does not stamp historySyncedAt and never throws', async () => {
    const convUpdate = jest.fn();
    getSharedPrismaClient.mockReturnValue({
      conversation: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'conv_timeout',
          customerId: 'cust_1',
          metadata: '{}',
        }),
        update: convUpdate,
      },
      facebookPage: { findFirst: jest.fn() },
    });

    const timeoutErr = new Error('timeout of 2500ms exceeded');
    timeoutErr.code = 'ECONNABORTED';
    axios.get.mockRejectedValueOnce(timeoutErr);

    const result = await ensureInitialFacebookHistorySynced({
      conversationId: 'conv_timeout',
      companyId: 'comp_1',
      customerId: 'cust_1',
      psid: 'psid_1',
      pageId: 'page_1',
      pageAccessToken: 'tok_1',
      pageConnectedAt: new Date('2026-10-10T00:00:00Z'),
    });

    expect(result.synced).toBe(false);
    expect(result.timedOut).toBe(true);
    expect(convUpdate).not.toHaveBeenCalled();
  });

  test('full background sync completes pagination and emits socket event on company_<id>', async () => {
    const emitMock = jest.fn();
    const toMock = jest.fn(() => ({ emit: emitMock }));
    socketService.getIO.mockReturnValue({ to: toMock });

    const convUpdates = [];
    getSharedPrismaClient.mockReturnValue({
      conversation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'conv_2',
          companyId: 'comp_9',
          channel: 'FACEBOOK',
          metadata: JSON.stringify({
            pageId: 'page_9',
            fbConversationId: 't_fb_9',
            pageConnectedAt: '2026-10-10T00:00:00.000Z',
          }),
          customer: { id: 'cust_9', facebookId: 'psid_9', phone: '01234567890' },
        }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'conv_2',
          metadata: JSON.stringify({ pageId: 'page_9', fbConversationId: 't_fb_9' }),
        }),
        update: jest.fn().mockImplementation(async ({ data }) => {
          convUpdates.push(data);
          return data;
        }),
      },
      facebookPage: {
        findFirst: jest.fn().mockResolvedValue({
          pageId: 'page_9',
          connectedAt: new Date('2026-10-10T00:00:00Z'),
          pageAccessToken: 'tok_9',
        }),
      },
      message: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });

    axios.get.mockResolvedValueOnce({
      data: {
        data: [
          {
            id: 'm_page2_1',
            message: 'رسالة أقدم من شهر',
            from: { id: 'psid_9' },
            to: { data: [{ id: 'page_9' }] },
            created_time: '2026-09-15T09:00:00+0000',
          },
        ],
        paging: {},
      },
      headers: {},
    });

    const result = await syncFullFacebookConversationHistory({
      conversationId: 'conv_2',
      companyId: 'comp_9',
      pageId: 'page_9',
      pageAccessToken: 'tok_9',
      fbConversationId: 't_fb_9',
      nextUrl: 'https://graph.facebook.com/v21.0/t_fb_9/messages?after=c2',
      maxPages: 5,
    });

    expect(result.success).toBe(true);
    expect(result.saved).toBe(1);
    expect(result.historyComplete).toBe(true);
    expect(toMock).toHaveBeenCalledWith('company_comp_9');
    expect(emitMock).toHaveBeenCalledWith(
      'conversation_history_synced',
      expect.objectContaining({ conversationId: 'conv_2', historyComplete: true }),
    );
    const finalMeta = JSON.parse(convUpdates[convUpdates.length - 1].metadata);
    expect(finalMeta.historyComplete).toBe(true);
    expect(finalMeta.historySyncInProgress).toBe(false);
  });

  test('syncRecentPageConversations imports recent threads within lookback window with unreadCount=0 and skips stale threads', async () => {
    const emitMock = jest.fn();
    const toMock = jest.fn(() => ({ emit: emitMock }));
    socketService.getIO.mockReturnValue({ to: toMock });

    const createdConversations = [];
    const recentIso = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const oldIso = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString();

    getSharedPrismaClient.mockReturnValue({
      facebookPage: {
        findFirst: jest.fn().mockResolvedValue({
          pageAccessToken: 'tok_connect',
          pageName: 'متجر التجربة',
          connectedAt: new Date(),
        }),
      },
      customer: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'cust_recent_1', phone: '' }),
        findUnique: jest.fn().mockResolvedValue({ id: 'cust_recent_1', phone: '', phoneNormalized: null, metadata: '{}' }),
        update: jest.fn().mockResolvedValue({}),
      },
      conversation: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => {
          createdConversations.push(data);
          return { id: 'conv_recent_1', ...data };
        }),
        findUnique: jest.fn().mockResolvedValue({ id: 'conv_recent_1', metadata: '{}' }),
        update: jest.fn().mockResolvedValue({}),
      },
      message: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });

    axios.get
      .mockResolvedValueOnce({
        data: {
          data: [
            {
              id: 't_recent_1',
              updated_time: recentIso,
              snippet: 'عايز كوتشي ابيض',
              participants: { data: [{ id: 'page_c', name: 'Page' }, { id: 'psid_recent', name: 'منى حسن' }] },
            },
            {
              id: 't_stale_2',
              updated_time: oldIso,
              snippet: 'رسالة قديمة جداً',
              participants: { data: [{ id: 'page_c', name: 'Page' }, { id: 'psid_old', name: 'عميل قديم' }] },
            },
          ],
        },
        headers: {},
      })
      .mockResolvedValueOnce({
        data: {
          data: [
            {
              id: 'm_r1',
              message: 'رقمي 01112223334',
              from: { id: 'psid_recent' },
              to: { data: [{ id: 'page_c' }] },
              created_time: recentIso,
            },
          ],
          paging: {},
        },
        headers: {},
      });

    const res = await syncRecentPageConversations({
      companyId: 'comp_c',
      pageId: 'page_c',
      pageAccessToken: 'tok_connect',
      pageName: 'متجر التجربة',
      pageConnectedAt: new Date().toISOString(),
      maxConversations: 20,
      lookbackDays: 14,
      messagesPerConversation: 30,
    });

    expect(res.success).toBe(true);
    expect(res.syncedConversations).toBe(1);
    expect(res.skippedOld).toBe(1);
    expect(createdConversations).toHaveLength(1);
    expect(createdConversations[0].unreadCount).toBe(0);
    expect(createdConversations[0].isRead).toBe(true);
    expect(toMock).toHaveBeenCalledWith('company_comp_c');
    expect(emitMock).toHaveBeenCalledWith(
      'facebook_page_recent_synced',
      expect.objectContaining({ pageId: 'page_c', syncedConversations: 1 }),
    );
  });

  test('reconnected page: pages through every thread since the last stored message and keeps a live conversation in place', async () => {
    socketService.getIO.mockReturnValue(null);
    const day = 24 * 60 * 60 * 1000;
    const iso = (daysAgo) => new Date(Date.now() - daysAgo * day).toISOString();
    const connectedAt = new Date(Date.now() - 1 * day);
    const saved = [];
    const conversationUpdates = [];
    const conversationFindFirst = jest.fn().mockImplementation(async ({ where }) => {
      if (where.lastMessageAt) return { lastMessageAt: new Date(Date.now() - 8 * day) }; // hole start
      return {
        id: `conv_${where.customerId}`,
        metadata: JSON.stringify({ historySyncedAt: iso(20) }),
        lastMessageAt: new Date(), // live again after the reconnect
      };
    });
    getSharedPrismaClient.mockReturnValue({
      customer: {
        findFirst: jest.fn().mockImplementation(async ({ where }) => ({ id: where.facebookId, phone: '' })),
        findUnique: jest.fn().mockResolvedValue({ id: 'x', phone: '', metadata: '{}' }),
        update: jest.fn().mockResolvedValue({}),
      },
      conversation: {
        findFirst: conversationFindFirst,
        findUnique: jest.fn().mockResolvedValue({ metadata: '{}' }),
        update: jest.fn().mockImplementation(async (args) => { conversationUpdates.push(args); return {}; }),
      },
      message: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockImplementation(async ({ data }) => { saved.push(...data); return { count: data.length }; }),
      },
    });

    const thread = (id, daysAgo) => ({
      id: `t_${id}`,
      updated_time: iso(daysAgo),
      participants: { data: [{ id: 'page_g' }, { id: `psid_${id}`, name: 'منى' }] },
    });
    const messages = (id, daysAgo) => ({
      data: { data: [{ id: `m_${id}`, message: 'بكام؟', from: { id: `psid_${id}` }, to: { data: [{ id: 'page_g' }] }, created_time: iso(daysAgo) }], paging: {} },
      headers: {},
    });
    axios.get.mockImplementation(async (url) => {
      if (url.includes('/t_a/')) return messages('a', 2);
      if (url.includes('/t_b/')) return messages('b', 5);
      if (url === 'https://graph/threads-2') {
        return { data: { data: [thread('b', 5), thread('old', 9)], paging: { next: 'https://graph/threads-3' } }, headers: {} };
      }
      if (url.endsWith('/page_g/conversations')) {
        return { data: { data: [thread('a', 2)], paging: { next: 'https://graph/threads-2' } }, headers: {} };
      }
      throw new Error(`unexpected call ${url}`); // threads-3 is older than the hole
    });

    const res = await syncRecentPageConversations({
      companyId: 'comp_g',
      pageId: 'page_g',
      pageAccessToken: 'tok',
      pageConnectedAt: connectedAt.toISOString(),
      maxConversations: 1,
    });

    expect(res).toMatchObject({ success: true, syncedConversations: 2, totalMessagesSaved: 2, skippedOld: 1, errors: 0 });
    expect(saved.map((m) => m.externalMessageId).sort()).toEqual(['m_a', 'm_b']);
    expect(conversationUpdates).toEqual([]);
  });
});

describe('silentEscalationService room naming', () => {
  test('emits ai:escalation to company_<companyId> (underscore room matching socketService)', async () => {
    const emitMock = jest.fn();
    const toMock = jest.fn(() => ({ emit: emitMock }));
    socketService.getIO.mockReturnValue({ to: toMock });
    getSharedPrismaClient.mockReturnValue({
      activityLog: { create: jest.fn().mockResolvedValue({}) },
    });

    await flagThreadForHumanTakeover({
      companyId: 'comp_42',
      conversationId: null,
      customerId: 'cust_42',
      reason: 'legacy_unregistered_order',
      customerMessage: 'فين الاوردر بتاعي',
      channel: 'FACEBOOK',
    });

    expect(toMock).toHaveBeenCalledWith('company_comp_42');
    expect(emitMock).toHaveBeenCalledWith(
      'ai:escalation',
      expect.objectContaining({ customerId: 'cust_42', channel: 'FACEBOOK' }),
    );
  });
});
