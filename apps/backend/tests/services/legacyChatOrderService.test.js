jest.mock('axios', () => ({
  get: jest.fn(),
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));

jest.mock('../../services/orderService', () => ({
  createOrderFromConversation: jest.fn(),
}));

jest.mock('../../services/aiSdkClient', () => ({
  extractLegacyChatOrder: jest.fn(),
}));

jest.mock('../../services/facebookHistorySyncService', () => {
  const actual = jest.requireActual('../../services/facebookHistorySyncService');
  return {
    ...actual,
    attachExtractedPhoneToCustomer: jest.fn().mockResolvedValue('01012345678'),
  };
});

const axios = require('axios');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const orderService = require('../../services/orderService');
const aiSdkClient = require('../../services/aiSdkClient');
const {
  extractLegacyOrderCandidate,
  getLegacyOrderSuggestion,
  approveLegacyOrderSuggestion,
  dismissLegacyOrderSuggestion,
  __testables,
} = require('../../services/legacyChatOrderService');

describe('legacyChatOrderService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('extracts structured order fields from realistic Egyptian Facebook chat', () => {
    const candidate = extractLegacyOrderCandidate(
      [
        {
          isFromCustomer: true,
          content: 'السلام عليكم عايزة احجز كوتشي سوان أبيض مقاس 39',
          createdAt: '2026-10-01T10:00:00Z',
        },
        {
          isFromCustomer: false,
          content: 'متاح يا فندم السعر 480 جنيه والشحن للقاهرة 50ج',
          createdAt: '2026-10-01T10:01:00Z',
        },
        {
          isFromCustomer: true,
          content: 'تمام سجلي الاوردر رقمي ٠١٠١٢٣٤٥٦٧٨ العنوان المعادي شارع النصر عمارة 14 الدور الثالث',
          createdAt: '2026-10-01T10:02:00Z',
        },
      ],
      {
        customer: { firstName: 'سلمى', lastName: 'طارق', phone: '' },
        products: [
          { id: 'prod_1', name: 'كوتشي سوان', price: 480 },
          { id: 'prod_2', name: 'شنطة كلاسيك', price: 350 },
        ],
        conversationMeta: { hasPreConnectionHistory: true },
      },
    );

    expect(candidate).not.toBeNull();
    expect(candidate.customerName).toBe('سلمى طارق');
    expect(candidate.customerPhone).toBe('01012345678');
    expect(candidate.productName).toBe('كوتشي سوان');
    expect(candidate.productId).toBe('prod_1');
    expect(candidate.productColor).toBe('أبيض');
    expect(candidate.productSize).toBe('39');
    expect(candidate.productPrice).toBe(480);
    expect(candidate.city).toBe('القاهرة');
    expect(candidate.customerAddress).toContain('شارع النصر');
    expect(candidate.confidence).toBeGreaterThanOrEqual(0.8);
    expect(candidate.hasPreConnectionHistory).toBe(true);
    expect(candidate.evidenceSnippets.length).toBeGreaterThan(0);
  });

  test('returns null for casual price inquiry without order signals', () => {
    const candidate = extractLegacyOrderCandidate([
      { isFromCustomer: true, content: 'بكام ده لو سمحت؟', createdAt: '2026-10-01T10:00:00Z' },
      { isFromCustomer: false, content: 'بـ 450 جنيه يا فندم', createdAt: '2026-10-01T10:01:00Z' },
    ]);
    expect(candidate).toBeNull();
  });

  test('does not false-positive on size/color questions + page order form template without phone', () => {
    const candidate = extractLegacyOrderCandidate([
      { isFromCustomer: true, content: 'عاوزة اللون البني مقاس 3xl', createdAt: '2026-12-26T00:28:05Z' },
      { isFromCustomer: false, content: 'لتاكيد الاوردر ممكن الإسم والعنوان ورقمين للتواصل في رساله واحده', createdAt: '2026-12-26T00:29:15Z' },
    ]);
    expect(candidate).toBeNull();
  });

  test('does not misclassify Arabic negation words ending in ش (مش / مفيش / مجاش) as street addresses', () => {
    const candidate = extractLegacyOrderCandidate([
      { isFromCustomer: true, content: 'المندوب مجاش ولا اتصل ومفيش حاجة جتلي', createdAt: '2026-12-25T10:43:22Z' },
      { isFromCustomer: true, content: 'رقمي 01001987509', createdAt: '2026-12-25T10:44:00Z' },
      { isFromCustomer: false, content: 'تم حجز الاوردر لحضرتك', createdAt: '2026-12-25T10:45:00Z' },
    ]);
    expect(candidate).not.toBeNull();
    expect(candidate.customerAddress).toBe('');
  });

  test('skips suggesting an order that the customer explicitly cancelled at the end of the chat', () => {
    const candidate = extractLegacyOrderCandidate([
      { isFromCustomer: true, content: 'رقمي 01068870624 بعتلكم قبل كده', createdAt: '2026-12-21T17:00:00Z' },
      { isFromCustomer: true, content: 'الغى الاوردر وشكرا بجد', createdAt: '2026-12-21T18:19:30Z' },
      { isFromCustomer: false, content: 'تمام', createdAt: '2026-12-21T18:24:00Z' },
    ]);
    expect(candidate).toBeNull();
  });

  test('getLegacyOrderSuggestion skips when an order already exists for this conversation', async () => {
    getSharedPrismaClient.mockReturnValue({
      conversation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'conv_1',
          metadata: JSON.stringify({ hasPreConnectionHistory: true }),
          customer: { id: 'cust_1', firstName: 'أحمد', lastName: 'حسن', phone: '01012345678' },
        }),
      },
      order: {
        findFirst: jest.fn().mockResolvedValue({ id: 'ord_existing', orderNumber: 'ORD-100' }),
      },
    });

    const result = await getLegacyOrderSuggestion('comp_1', 'conv_1');
    expect(result.hasSuggestion).toBe(false);
    expect(result.reason).toBe('already_has_order');
  });

  test('getLegacyOrderSuggestion uses AI-first extraction, caches verdict in metadata, and serves cache on repeat calls', async () => {
    const convUpdate = jest.fn().mockResolvedValue({});
    const aiSuggestion = {
      customerName: 'منى أحمد',
      customerPhone: '01001987509',
      productName: 'سوت ريب شتوي قطعتين',
      productId: 'p_suit2',
      productColor: 'نبيتي',
      productSize: '3XL',
      productPrice: 550,
      shippingCost: 70,
      quantity: 1,
      city: 'الجيزة',
      customerAddress: 'كمبوند المدينة المنورة عمارة 22 حدائق أكتوبر',
      confidence: 0.98,
      orderStatus: 'confirmed_or_active',
      statusNote: 'تم تأكيد الحجز في الشات',
      extractionSource: 'ai',
      hasPreConnectionHistory: true,
      evidenceSnippets: [{ sender: 'page', text: 'تم حجز الاوردر' }],
    };

    aiSdkClient.extractLegacyChatOrder.mockResolvedValue({
      success: true,
      model: 'DEEPSEEK:deepseek-flash',
      data: {
        has_order: true,
        order_status: 'confirmed_or_active',
        status_note: 'تم تأكيد الحجز في الشات',
        suggestion: aiSuggestion,
      },
    });

    let storedMetadata = JSON.stringify({ hasPreConnectionHistory: true });
    getSharedPrismaClient.mockReturnValue({
      conversation: {
        findFirst: jest.fn().mockImplementation(async () => ({
          id: 'conv_ai_1',
          metadata: storedMetadata,
          customer: { id: 'cust_1', firstName: 'Mona', lastName: 'Eldin', phone: '' },
        })),
        update: jest.fn().mockImplementation(async ({ data }) => {
          storedMetadata = data.metadata;
          return convUpdate(data);
        }),
      },
      order: { findFirst: jest.fn().mockResolvedValue(null) },
      message: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'm2', isFromCustomer: false, content: 'تم حجز الاوردر', type: 'TEXT', createdAt: new Date('2026-12-25T17:59:00Z') },
          { id: 'm1', isFromCustomer: true, content: 'عايزة سوت نبيتي 3XL رقمي 01001987509', type: 'TEXT', createdAt: new Date('2026-12-25T17:57:00Z') },
        ]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([{ id: 'p_suit2', name: 'سوت ريب شتوي قطعتين', price: 550 }]),
      },
    });

    // 1st call -> hits AI service and caches in metadata
    const first = await getLegacyOrderSuggestion('comp_1', 'conv_ai_1');
    expect(first.hasSuggestion).toBe(true);
    expect(first.extractionSource).toBe('ai');
    expect(first.cached).toBe(false);
    expect(first.suggestion.productName).toBe('سوت ريب شتوي قطعتين');
    expect(aiSdkClient.extractLegacyChatOrder).toHaveBeenCalledTimes(1);
    expect(convUpdate).toHaveBeenCalledTimes(1);

    // 2nd call -> served from cache with 0 additional AI calls
    const second = await getLegacyOrderSuggestion('comp_1', 'conv_ai_1');
    expect(second.hasSuggestion).toBe(true);
    expect(second.cached).toBe(true);
    expect(second.extractionSource).toBe('ai');
    expect(aiSdkClient.extractLegacyChatOrder).toHaveBeenCalledTimes(1);
  });

  test('getLegacyOrderSuggestion falls back cleanly when AI service is unavailable', async () => {
    aiSdkClient.extractLegacyChatOrder.mockRejectedValue(new Error('ECONNREFUSED'));
    const convUpdate = jest.fn();
    getSharedPrismaClient.mockReturnValue({
      conversation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'conv_fb_1',
          metadata: JSON.stringify({ hasPreConnectionHistory: true }),
          customer: { id: 'cust_1', firstName: 'سلمى', lastName: 'طارق', phone: '' },
        }),
        update: convUpdate,
      },
      order: { findFirst: jest.fn().mockResolvedValue(null) },
      message: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'm2', isFromCustomer: false, content: 'تم حجز الاوردر', type: 'TEXT', createdAt: new Date('2026-10-01T10:02:00Z') },
          { id: 'm1', isFromCustomer: true, content: 'عايزة اوردر كوتشي أبيض مقاس 39 رقمي 01012345678 القاهرة شارع النصر', type: 'TEXT', createdAt: new Date('2026-10-01T10:00:00Z') },
        ]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([{ id: 'p1', name: 'كوتشي أبيض', price: 500 }]),
      },
    });

    const res = await getLegacyOrderSuggestion('comp_1', 'conv_fb_1');
    expect(res.hasSuggestion).toBe(true);
    expect(res.extractionSource).toBe('fallback');
    expect(convUpdate).not.toHaveBeenCalled(); // fallback must not poison AI cache
  });

  test('approveLegacyOrderSuggestion creates order via orderService and marks conversation metadata', async () => {
    aiSdkClient.extractLegacyChatOrder.mockRejectedValue(new Error('offline in unit test'));
    const convUpdate = jest.fn().mockResolvedValue({});
    getSharedPrismaClient.mockReturnValue({
      conversation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'conv_1',
          metadata: JSON.stringify({ hasPreConnectionHistory: true }),
          customer: { id: 'cust_1', firstName: 'سلمى', lastName: 'طارق', phone: '' },
        }),
        update: convUpdate,
      },
      order: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      message: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'm1',
            isFromCustomer: true,
            content: 'عايزة اوردر كوتشي أبيض مقاس 39 رقمي 01012345678 القاهرة شارع النصر',
            createdAt: new Date('2026-10-01T10:00:00Z'),
          },
        ]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([{ id: 'p1', name: 'كوتشي أبيض', price: 500 }]),
      },
    });

    orderService.createOrderFromConversation.mockResolvedValue({
      id: 'ord_new_1',
      orderNumber: 'ORD-9001',
      status: 'PENDING',
      total: 550,
    });

    const result = await approveLegacyOrderSuggestion({
      companyId: 'comp_1',
      conversationId: 'conv_1',
      userId: 'user_1',
      userName: 'أدمن المتجر',
      overrides: { productPrice: 490 },
    });

    expect(result.success).toBe(true);
    expect(result.order.orderNumber).toBe('ORD-9001');
    expect(orderService.createOrderFromConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'conv_1',
        customerId: 'cust_1',
        companyId: 'comp_1',
        productPrice: 490,
        customerPhone: '01012345678',
      }),
    );
    expect(convUpdate).toHaveBeenCalled();
    const updatedMeta = JSON.parse(convUpdate.mock.calls[0][0].data.metadata);
    expect(updatedMeta.legacyOrderConvertedOrderId).toBe('ord_new_1');
    expect(updatedMeta.legacyOrderConvertedOrderNumber).toBe('ORD-9001');
  });

  test('dismissLegacyOrderSuggestion persists dismissed timestamp', async () => {
    const convUpdate = jest.fn().mockResolvedValue({});
    getSharedPrismaClient.mockReturnValue({
      conversation: {
        findFirst: jest.fn().mockResolvedValue({ id: 'conv_1', metadata: '{}' }),
        update: convUpdate,
      },
    });

    const res = await dismissLegacyOrderSuggestion({
      companyId: 'comp_1',
      conversationId: 'conv_1',
      userId: 'user_1',
    });

    expect(res.success).toBe(true);
    const updatedMeta = JSON.parse(convUpdate.mock.calls[0][0].data.metadata);
    expect(updatedMeta.legacyOrderDismissedAt).toBeTruthy();
    expect(updatedMeta.legacyOrderDismissedBy).toBe('user_1');
  });

  test('extractImageUrlsFromMessage skips Facebook stickers and unwraps proxy-image URLs', () => {
    // Companion sticker attachment (Messenger thumbs-up) -> MUST be skipped
    const stickerMsg = {
      type: 'IMAGE',
      content: 'https://maxp.online/uploads/chat-media/2026-12-26/thumb.jpg',
      attachments: JSON.stringify([
        { type: 'image', url: 'https://maxp.online/uploads/chat-media/2026-12-26/thumb.jpg' },
        { type: 'sticker', url: 'https://maxp.online/uploads/chat-media/2026-12-26/thumb2.jpg' },
      ]),
    };
    expect(__testables.extractImageUrlsFromMessage(stickerMsg)).toEqual([]);

    // Facebook sticker CDN URL /t39.1997-6/ -> MUST be skipped
    const stickerCdnMsg = {
      type: 'IMAGE',
      content: '/api/v1/proxy-image?url=https%3A%2F%2Fscontent.xx.fbcdn.net%2Fv%2Ft39.1997-6%2F39178562_n.png',
      attachments: null,
    };
    expect(__testables.extractImageUrlsFromMessage(stickerCdnMsg)).toEqual([]);

    // Real product photo via proxy-image -> unwrapped cleanly
    const realPhotoMsg = {
      type: 'IMAGE',
      content:
        '/api/v1/proxy-image?url=https%3A%2F%2Fscontent.xx.fbcdn.net%2Fv%2Ft1.15752-9%2F957926095_n.jpg&messageId=abc',
      attachments: null,
    };
    expect(__testables.extractImageUrlsFromMessage(realPhotoMsg)).toEqual([
      'https://scontent.xx.fbcdn.net/v/t1.15752-9/957926095_n.jpg',
    ]);

    // Archived chat-media attachment -> extracted cleanly
    const archivedMsg = {
      type: 'IMAGE',
      content: 'https://maxp.online/uploads/chat-media/2026-12-26/photo.jpg',
      attachments: JSON.stringify([
        { type: 'image', url: 'https://maxp.online/uploads/chat-media/2026-12-26/photo.jpg' },
      ]),
    };
    expect(__testables.extractImageUrlsFromMessage(archivedMsg)).toEqual([
      'https://maxp.online/uploads/chat-media/2026-12-26/photo.jpg',
    ]);
  });

  test('getLegacyOrderSuggestion encodes non-sticker chat images and sends them with image_indices to AI service', async () => {
    axios.get.mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'image/jpeg' },
      data: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    });

    const convUpdate = jest.fn().mockResolvedValue({});
    aiSdkClient.extractLegacyChatOrder.mockResolvedValue({
      success: true,
      model: 'GOOGLE:gemini-2.5-flash',
      images_analyzed: 1,
      data: {
        has_order: true,
        order_status: 'confirmed_or_active',
        status_note: 'تم تحليل الصورة وتأكيد الحجز',
        images_analyzed: 1,
        suggestion: {
          customerName: 'هبه السيد',
          customerPhone: '01023307996',
          productName: 'بنطلون شتوي جوخ',
          productPrice: 385,
          shippingCost: 75,
          quantity: 1,
          city: 'القاهرة',
          customerAddress: 'حي الاوركيد الشروق',
          confidence: 0.94,
          orderStatus: 'confirmed_or_active',
          extractionSource: 'ai',
          imagesAnalyzed: 1,
        },
      },
    });

    getSharedPrismaClient.mockReturnValue({
      conversation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'conv_img_1',
          metadata: '{}',
          customer: { id: 'cust_1', firstName: 'Heba', lastName: 'Fadel', phone: '' },
        }),
        update: convUpdate,
      },
      order: { findFirst: jest.fn().mockResolvedValue(null) },
      message: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'm3',
            isFromCustomer: true,
            type: 'TEXT',
            content: 'الاستاذه هبه السيد حي الاوركيد 01023307996',
            attachments: null,
            createdAt: new Date('2026-12-26T07:53:00Z'),
          },
          {
            id: 'm2',
            isFromCustomer: true,
            type: 'IMAGE',
            content: 'https://scontent.xx.fbcdn.net/v/t1.15752-9/real_product.jpg',
            attachments: JSON.stringify([
              { type: 'image', url: 'https://scontent.xx.fbcdn.net/v/t1.15752-9/real_product.jpg' },
            ]),
            createdAt: new Date('2026-12-26T07:47:00Z'),
          },
          {
            id: 'm1',
            isFromCustomer: true,
            type: 'IMAGE',
            content: 'https://maxp.online/uploads/chat-media/2026-12-26/thumb.jpg',
            attachments: JSON.stringify([
              { type: 'image', url: 'https://maxp.online/uploads/chat-media/2026-12-26/thumb.jpg' },
              { type: 'sticker', url: 'https://maxp.online/uploads/chat-media/2026-12-26/sticker.jpg' },
            ]),
            createdAt: new Date('2026-12-26T07:46:00Z'),
          },
        ]),
      },
      product: { findMany: jest.fn().mockResolvedValue([]) },
    });

    const res = await getLegacyOrderSuggestion('comp_1', 'conv_img_1');
    expect(res.hasSuggestion).toBe(true);
    expect(res.imagesAnalyzed).toBe(1);
    expect(aiSdkClient.extractLegacyChatOrder).toHaveBeenCalledTimes(1);
    const callArg = aiSdkClient.extractLegacyChatOrder.mock.calls[0][0];
    expect(callArg.images).toHaveLength(1);
    expect(callArg.images[0].index).toBe(1);
    expect(callArg.images[0].data_url).toMatch(/^data:image\/jpeg;base64,/);
    // Sticker message (idx 0) has no image_indices, real photo (idx 1) has [1]
    expect(callArg.messages[0].image_indices).toEqual([]);
    expect(callArg.messages[1].image_indices).toEqual([1]);
  });

  test('getLegacyOrderSuggestion skips suggestion when a recent active order exists on customer phone (manual/POS order)', async () => {
    const orderFindFirst = jest
      .fn()
      // 1st call: direct conversationId check -> null
      .mockResolvedValueOnce(null)
      // 2nd call: customerId / customerPhone check -> existing manual Dashboard order!
      .mockResolvedValueOnce({ id: 'ord_manual_1', orderNumber: 'ORD-555', status: 'CONFIRMED' });

    getSharedPrismaClient.mockReturnValue({
      conversation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'conv_manual_dup',
          metadata: JSON.stringify({ hasPreConnectionHistory: true }),
          customer: { id: 'cust_55', firstName: 'منى', lastName: 'أحمد', phone: '' },
        }),
      },
      order: { findFirst: orderFindFirst },
      message: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'm1', isFromCustomer: true, type: 'TEXT', content: 'رقمي 01001987509', createdAt: new Date() },
        ]),
      },
      product: { findMany: jest.fn().mockResolvedValue([]) },
    });

    const res = await getLegacyOrderSuggestion('comp_1', 'conv_manual_dup');
    expect(res.hasSuggestion).toBe(false);
    expect(res.reason).toBe('already_has_order');
    expect(res.matchedBy).toBe('customer_or_phone');
    expect(res.existingOrderNumber).toBe('ORD-555');
    expect(aiSdkClient.extractLegacyChatOrder).not.toHaveBeenCalled();
  });

  test('mergeConversationMetadata re-reads fresh metadata to avoid clobbering concurrent historyComplete updates', async () => {
    const convUpdate = jest.fn().mockResolvedValue({});
    const mockPrisma = {
      conversation: {
        findUnique: jest.fn().mockResolvedValue({
          metadata: JSON.stringify({
            hasPreConnectionHistory: true,
            historyComplete: true,
            extractedPhone: '01012345678',
          }),
        }),
        update: convUpdate,
      },
    };

    // Stale fallback snapshot did NOT yet have historyComplete or extractedPhone
    const merged = await __testables.mergeConversationMetadata(
      mockPrisma,
      'conv_race_1',
      { legacyOrderAiCache: { cacheVersion: 4, hasSuggestion: true } },
      { hasPreConnectionHistory: true, historyComplete: false },
    );

    expect(merged.historyComplete).toBe(true);
    expect(merged.extractedPhone).toBe('01012345678');
    expect(merged.legacyOrderAiCache.cacheVersion).toBe(4);
    expect(convUpdate).toHaveBeenCalledTimes(1);
  });

  test('selectSmartMessageWindow retains old booking details in 90-message VIP threads while staying <= 50 messages', () => {
    const longChat = [];
    for (let i = 0; i < 90; i += 1) {
      let content = `رسالة متابعة عادية رقم ${i}`;
      if (i === 5) content = 'عايزة سوت نبيتي 3XL رقمي 01001987509 العنوان كمبوند المدينة المنورة عمارة 22';
      if (i === 6) content = 'تم حجز الاوردر لحضرتك بسعر 550 والشحن 70';
      longChat.push({
        id: `m_${i}`,
        isFromCustomer: i % 2 === 0,
        type: 'TEXT',
        content,
        createdAt: new Date(Date.now() - (90 - i) * 60000),
      });
    }

    const windowed = __testables.selectSmartMessageWindow(longChat, { maxTotal: 50, keepRecent: 35 });
    expect(windowed.length).toBeLessThanOrEqual(50);
    expect(windowed.some((m) => m.id === 'm_5')).toBe(true);
    expect(windowed.some((m) => m.id === 'm_6')).toBe(true);
    expect(windowed.some((m) => m.id === 'm_89')).toBe(true);
    expect(windowed.some((m) => m.__synthetic)).toBe(true);
  });

  test('extractAudioUrlsFromMessage detects voice notes from attachments and inline |AUDIO_URL|', () => {
    const voiceMsg = {
      type: 'FILE',
      content: 'https://cdn.fbsbx.com/v/t59.3654-21/audioclip-12345.mp4',
      attachments: JSON.stringify([
        { type: 'audio', url: 'https://cdn.fbsbx.com/v/t59.3654-21/audioclip-12345.mp4' },
      ]),
    };
    expect(__testables.extractAudioUrlsFromMessage(voiceMsg)).toEqual([
      'https://cdn.fbsbx.com/v/t59.3654-21/audioclip-12345.mp4',
    ]);
  });
});
