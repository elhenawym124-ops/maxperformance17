jest.mock('../../services/aiSdkClient', () => ({ sendChatMessage: jest.fn() }));

const aiSdkClient = require('../../services/aiSdkClient');
const {
  buildCustomerTurn,
  channelForConversation,
  composeReply,
} = require('../../services/aiReplyAssistService');

function fakePrisma({ conversation = null, contact = null, waRows = [] } = {}) {
  return {
    conversation: { findFirst: jest.fn(async () => conversation) },
    whatsAppContact: { findFirst: jest.fn(async () => contact) },
    whatsAppMessage: { findMany: jest.fn(async () => waRows) },
  };
}

describe('aiReplyAssistService', () => {
  beforeEach(() => {
    aiSdkClient.sendChatMessage.mockReset();
  });

  test('buildCustomerTurn merges unanswered customer messages oldest first', () => {
    const turn = buildCustomerTurn([
      { content: 'عايز المقاس 42', isFromCustomer: true },
      { content: 'السلام عليكم', isFromCustomer: true },
      { content: 'رد قديم من الفريق', isFromCustomer: false },
      { content: 'رسالة أقدم', isFromCustomer: true },
    ]);
    expect(turn.merged).toBe(2);
    expect(turn.text).toBe('السلام عليكم\n---\nعايز المقاس 42');
  });

  test('buildCustomerTurn merges at most five messages', () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ content: `m${i}`, isFromCustomer: true }));
    const turn = buildCustomerTurn(rows);
    expect(turn.merged).toBe(5);
    expect(turn.text.split('\n---\n')).toHaveLength(5);
  });

  test('channelForConversation maps inbox channels to live AI channel strings', () => {
    expect(channelForConversation('FACEBOOK')).toBe('FACEBOOK');
    expect(channelForConversation('messenger')).toBe('FACEBOOK');
    expect(channelForConversation('WHATSAPP')).toBe('WHATSAPP');
    expect(channelForConversation('WEBSITE')).toBe('web_chat');
    expect(channelForConversation(null)).toBe('chat');
  });

  test('composeReply refuses a conversation that is not tenant-scoped', async () => {
    const prisma = fakePrisma({ conversation: null });
    const result = await composeReply({ companyId: 'co-1', conversationId: 'conv-x', prisma });
    expect(result).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
    expect(aiSdkClient.sendChatMessage).not.toHaveBeenCalled();
  });

  test('composeReply never calls the AI when the customer only sent attachments', async () => {
    const prisma = fakePrisma({
      conversation: {
        id: 'conv-1',
        channel: 'FACEBOOK',
        customerId: 'cust-1',
        customer: { id: 'cust-1', firstName: 'Sara' },
        messages: [{ content: '', isFromCustomer: true }],
      },
    });
    const result = await composeReply({ companyId: 'co-1', conversationId: 'conv-1', prisma });
    expect(result).toMatchObject({ ok: false, reason: 'NO_CUSTOMER_TEXT' });
    expect(aiSdkClient.sendChatMessage).not.toHaveBeenCalled();
  });

  test('composeReply asks the AI service in dry_run and returns the suggestion', async () => {
    aiSdkClient.sendChatMessage.mockResolvedValue({
      status: 'ok',
      threadId: 'thread-9',
      reply: 'أهلاً بيك يا فندم، المقاس 42 متوفر.',
      response_attachments: [{ type: 'image', url: 'https://cdn/x.jpg' }],
    });
    const prisma = fakePrisma({
      conversation: {
        id: 'conv-1',
        channel: 'FACEBOOK',
        customerId: 'cust-1',
        customer: { id: 'cust-1', firstName: 'Sara', lastName: 'Ali' },
        messages: [{ content: 'عايز مقاس 42', isFromCustomer: true }],
      },
    });

    const result = await composeReply({ companyId: 'co-1', conversationId: 'conv-1', prisma });

    expect(result.ok).toBe(true);
    expect(result.text).toBe('أهلاً بيك يا فندم، المقاس 42 متوفر.');
    expect(result.attachments).toHaveLength(1);
    expect(aiSdkClient.sendChatMessage).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 'co-1',
      customerId: 'cust-1',
      message: 'عايز مقاس 42',
      threadId: 'conv-1',
      channel: 'FACEBOOK',
      dryRun: true,
    }));
  });

  test('composeReply surfaces an escalation as a human-only case', async () => {
    aiSdkClient.sendChatMessage.mockResolvedValue({
      status: 'escalated',
      reply: null,
      escalation: { reason: 'llm_failed' },
    });
    const prisma = fakePrisma({
      conversation: {
        id: 'conv-1',
        channel: 'INSTAGRAM',
        customerId: 'cust-1',
        customer: { id: 'cust-1' },
        messages: [{ content: 'عندكم فرع في الإسكندرية؟', isFromCustomer: true }],
      },
    });

    const result = await composeReply({ companyId: 'co-1', conversationId: 'conv-1', prisma });
    expect(result).toMatchObject({ ok: false, reason: 'ESCALATED' });
  });

  test('composeReply resolves a WhatsApp contact thread through its session', async () => {
    aiSdkClient.sendChatMessage.mockResolvedValue({ status: 'ok', threadId: 'wa-thread', reply: 'تمام' });
    const prisma = fakePrisma({
      contact: {
        id: 'contact-1',
        jid: '201000000000@s.whatsapp.net',
        sessionId: 'sess-1',
        customerId: 'cust-2',
        customer: { id: 'cust-2', firstName: 'Omar' },
      },
      waRows: [
        { content: 'ممكن أعرف الشحن كام؟', fromMe: false },
        { content: 'تم', fromMe: true },
      ],
    });

    const result = await composeReply({ companyId: 'co-1', conversationId: 'wa_contact-1', prisma });

    expect(result.ok).toBe(true);
    expect(aiSdkClient.sendChatMessage).toHaveBeenCalledWith(expect.objectContaining({
      channel: 'WHATSAPP',
      customerId: 'cust-2',
      message: 'ممكن أعرف الشحن كام؟',
    }));
    expect(prisma.whatsAppMessage.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { sessionId: 'sess-1', remoteJid: '201000000000@s.whatsapp.net' },
    }));
  });
});
