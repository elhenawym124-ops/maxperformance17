jest.mock('../../services/aiSdkClient', () => ({ sendChatMessage: jest.fn() }));
jest.mock('../../controller/unifiedInboxController', () => ({ sendUnifiedMessage: jest.fn() }));

const aiSdkClient = require('../../services/aiSdkClient');
const unifiedInboxController = require('../../controller/unifiedInboxController');
const {
  buildCustomerTurn,
  channelForConversation,
  composeReply,
  resolveWindow,
  sendAiReply,
  listMissedThreads,
  startCatchUp,
  getCatchUpRun,
} = require('../../services/aiReplyAssistService');

function fakePrisma({ conversation = null, contact = null, waRows = [], conversations = [], contacts = [] } = {}) {
  return {
    conversation: {
      findFirst: jest.fn(async () => conversation),
      findMany: jest.fn(async () => conversations),
    },
    whatsAppContact: {
      findFirst: jest.fn(async () => contact),
      findMany: jest.fn(async () => contacts),
    },
    whatsAppMessage: { findMany: jest.fn(async () => waRows) },
  };
}

describe('aiReplyAssistService', () => {
  beforeEach(() => {
    aiSdkClient.sendChatMessage.mockReset();
    unifiedInboxController.sendUnifiedMessage.mockReset();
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

  // ── Meta 24h window ──────────────────────────────────────────────────────

  test('resolveWindow closes Messenger after 24h and keeps Telegram open', () => {
    const stale = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const fresh = new Date(Date.now() - 60 * 60 * 1000);

    expect(resolveWindow({ channel: 'FACEBOOK', lastInboundAt: stale }).open).toBe(false);
    expect(resolveWindow({ channel: 'INSTAGRAM', lastInboundAt: stale }).open).toBe(false);
    expect(resolveWindow({ channel: 'FACEBOOK', lastInboundAt: fresh }).open).toBe(true);
    expect(resolveWindow({ channel: 'TELEGRAM', lastInboundAt: stale }).open).toBe(true);
    // Baileys sessions have no Meta window; Cloud API does.
    expect(resolveWindow({ channel: 'WHATSAPP', isMetaCloud: false, lastInboundAt: stale }).open).toBe(true);
    expect(resolveWindow({ channel: 'WHATSAPP', isMetaCloud: true, lastInboundAt: stale }).open).toBe(false);
  });

  // ── sendAiReply ──────────────────────────────────────────────────────────

  test('sendAiReply refuses to send when the Meta window is closed', async () => {
    const prisma = fakePrisma({
      conversation: {
        id: 'conv-1',
        channel: 'FACEBOOK',
        customerId: 'cust-1',
        lastMessageIsFromCustomer: true,
        lastMessageAt: new Date(Date.now() - 30 * 60 * 60 * 1000),
        customer: { id: 'cust-1' },
        messages: [{ content: 'قديمة', isFromCustomer: true, createdAt: new Date(Date.now() - 30 * 60 * 60 * 1000) }],
      },
    });

    const result = await sendAiReply({ companyId: 'co-1', conversationId: 'conv-1', text: 'أهلاً', prisma });

    expect(result).toMatchObject({ ok: false, reason: 'WINDOW_CLOSED' });
    expect(unifiedInboxController.sendUnifiedMessage).not.toHaveBeenCalled();
  });

  test('sendAiReply sends through the inbox outbound path flagged as AI', async () => {
    unifiedInboxController.sendUnifiedMessage.mockImplementation(async (req, res) => {
      res.json({ success: true, data: { id: 'msg-1', content: req.body.content, isAIResponse: true } });
    });
    const prisma = fakePrisma({
      conversation: {
        id: 'conv-1',
        channel: 'FACEBOOK',
        customerId: 'cust-1',
        lastMessageIsFromCustomer: true,
        lastMessageAt: new Date(Date.now() - 10 * 60 * 1000),
        customer: { id: 'cust-1' },
        messages: [{ content: 'سؤال', isFromCustomer: true, createdAt: new Date(Date.now() - 10 * 60 * 1000) }],
      },
    });

    const result = await sendAiReply({ companyId: 'co-1', userId: 'u1', conversationId: 'conv-1', text: 'رد', prisma });

    expect(result.ok).toBe(true);
    expect(result.message).toMatchObject({ id: 'msg-1', isAIResponse: true });
    expect(unifiedInboxController.sendUnifiedMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { id: 'conv-1' },
        body: expect.objectContaining({ content: 'رد', aiReply: true }),
      }),
      expect.anything(),
    );
  });

  test('sendAiReply keys WhatsApp threads by the wa_ contact id', async () => {
    unifiedInboxController.sendUnifiedMessage.mockImplementation(async (req, res) => {
      res.json({ success: true, data: { id: 'wa-msg-1' } });
    });
    const prisma = fakePrisma({
      contact: {
        id: 'contact-9',
        jid: '20111@s.whatsapp.net',
        sessionId: 'sess-9',
        customerId: 'cust-9',
        lastCustomerMessageAt: new Date(Date.now() - 5 * 60 * 1000),
        whatsAppSession: { provider: 'BAILEYS' },
        customer: { id: 'cust-9' },
      },
    });

    const result = await sendAiReply({ companyId: 'co-1', conversationId: 'wa_contact-9', text: 'رد', prisma });

    expect(result.ok).toBe(true);
    expect(unifiedInboxController.sendUnifiedMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { id: 'wa_contact-9' },
        body: expect.objectContaining({ platform: 'whatsapp', sessionId: 'sess-9', jid: '20111@s.whatsapp.net' }),
      }),
      expect.anything(),
    );
  });

  // ── catch-up ─────────────────────────────────────────────────────────────

  test('listMissedThreads merges platform threads with WhatsApp contacts', async () => {
    const prisma = fakePrisma({
      conversations: [{
        id: 'conv-a',
        channel: 'FACEBOOK',
        lastMessageAt: new Date(Date.now() - 5 * 60 * 1000),
        lastMessagePreview: 'سؤال',
        customer: { firstName: 'Sara', lastName: 'A' },
      }],
      contacts: [{
        id: 'contact-b',
        name: 'Omar',
        lastCustomerMessageAt: new Date(Date.now() - 30 * 60 * 1000),
        lastMessagePreview: 'الشحن؟',
        whatsAppSession: { provider: 'BAILEYS' },
      }],
    });

    const result = await listMissedThreads({ companyId: 'co-1', windowHours: 24, prisma });

    expect(result.ok).toBe(true);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ id: 'conv-a', channel: 'FACEBOOK', windowOpen: true });
    expect(result.items[1]).toMatchObject({ id: 'wa_contact-b', channel: 'WHATSAPP', windowOpen: true });
  });

  test('startCatchUp preview composes without sending and reports progress', async () => {
    unifiedInboxController.sendUnifiedMessage.mockImplementation(async (_req, res) => {
      res.json({ success: true, data: { id: 'x' } });
    });
    aiSdkClient.sendChatMessage.mockResolvedValue({ status: 'ok', reply: 'رد مقترح' });

    const prisma = fakePrisma({
      conversations: [{
        id: 'conv-a',
        channel: 'FACEBOOK',
        lastMessageAt: new Date(Date.now() - 5 * 60 * 1000),
        lastMessagePreview: 'سؤال',
        customer: { firstName: 'Sara', lastName: 'A' },
      }],
      contacts: [],
    });
    prisma.conversation.findFirst = jest.fn(async () => ({
      id: 'conv-a',
      channel: 'FACEBOOK',
      customerId: 'cust-a',
      lastMessageIsFromCustomer: true,
      lastMessageAt: new Date(Date.now() - 5 * 60 * 1000),
      customer: { id: 'cust-a', firstName: 'Sara' },
      messages: [{ content: 'سؤال', isFromCustomer: true, createdAt: new Date(Date.now() - 5 * 60 * 1000) }],
    }));

    const started = await startCatchUp({ companyId: 'co-preview', windowHours: 24, mode: 'preview', prisma });
    expect(started.ok).toBe(true);

    let run = getCatchUpRun({ companyId: 'co-preview', runId: started.runId }).run;
    for (let i = 0; i < 40 && run.status === 'running'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      run = getCatchUpRun({ companyId: 'co-preview', runId: started.runId }).run;
    }

    expect(run.status).toBe('done');
    expect(run.previewed).toBe(1);
    expect(run.sent).toBe(0);
    expect(run.items[0]).toMatchObject({ status: 'preview', text: 'رد مقترح' });
    expect(unifiedInboxController.sendUnifiedMessage).not.toHaveBeenCalled();
  });
});
