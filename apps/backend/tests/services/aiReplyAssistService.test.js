jest.mock('../../services/aiSdkClient', () => ({ sendChatMessage: jest.fn() }));
jest.mock('../../controller/unifiedInboxController', () => ({ sendUnifiedMessage: jest.fn() }));

// Stands in for Redis: one store shared by every copy of the service, like the real one.
const mockStore = new Map();
jest.mock('../../services/redisCacheService', () => ({
  get: jest.fn(async (key) => (mockStore.has(key) ? JSON.parse(mockStore.get(key)) : null)),
  set: jest.fn(async (key, value) => { mockStore.set(key, JSON.stringify(value)); return true; }),
  setIfAbsent: jest.fn(async (key, value) => {
    if (mockStore.has(key)) return false;
    mockStore.set(key, JSON.stringify(value));
    return true;
  }),
  del: jest.fn(async (key) => { mockStore.delete(key); return true; }),
}));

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
    mockStore.clear();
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

  test('buildCustomerTurn looks past a reply that was not delivered', () => {
    expect(buildCustomerTurn([
      { content: 'رد ما وصلش', isFromCustomer: false, deliveryStatus: 'FAILED' },
      { content: 'بكام؟', isFromCustomer: true },
      { content: 'مساء الخير', isFromCustomer: true },
    ])).toEqual({ text: 'مساء الخير\n---\nبكام؟', merged: 2 });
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

    let run = (await getCatchUpRun({ companyId: 'co-preview', runId: started.runId })).run;
    for (let i = 0; i < 40 && run.status === 'running'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      run = (await getCatchUpRun({ companyId: 'co-preview', runId: started.runId })).run;
    }

    expect(run.status).toBe('done');
    expect(run.previewed).toBe(1);
    expect(run.sent).toBe(0);
    expect(run.items[0]).toMatchObject({ status: 'preview', text: 'رد مقترح' });
    expect(unifiedInboxController.sendUnifiedMessage).not.toHaveBeenCalled();
  });

  // Threads the way the inbox stores them, each waiting for an answer.
  function waitingThreads(count) {
    const at = new Date(Date.now() - 5 * 60 * 1000);
    const rows = Array.from({ length: count }, (_, i) => ({
      id: `conv-${i}`,
      channel: 'FACEBOOK',
      customerId: `cust-${i}`,
      lastMessageIsFromCustomer: true,
      lastMessageAt: at,
      lastMessagePreview: 'سؤال',
      customer: { id: `cust-${i}`, firstName: 'Sara' },
      messages: [{ content: 'سؤال', isFromCustomer: true, createdAt: at }],
    }));
    const prisma = fakePrisma({ conversations: rows });
    prisma.conversation.findFirst = jest.fn(async ({ where }) => rows.find((row) => row.id === where.id) || null);
    return { prisma, rows };
  }

  async function finished(companyId, runId, read = getCatchUpRun) {
    for (let i = 0; i < 400; i += 1) {
      const { run } = await read({ companyId, runId });
      if (run?.status === 'done') return run;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error('run did not finish');
  }

  function skipPauses() {
    const real = global.setTimeout;
    return jest.spyOn(global, 'setTimeout').mockImplementation((fn, ms, ...args) => real(fn, ms === 4000 ? 0 : ms, ...args));
  }

  test('another server process can follow a run and refuses a second one', async () => {
    let release;
    aiSdkClient.sendChatMessage.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ reply: 'رد' }); }));
    const { prisma } = waitingThreads(1);
    let other;
    jest.isolateModules(() => { other = require('../../services/aiReplyAssistService'); });

    const started = await startCatchUp({ companyId: 'co-two', mode: 'preview', prisma });
    const seen = await other.getCatchUpRun({ companyId: 'co-two', runId: started.runId });
    expect(seen).toMatchObject({ ok: true, run: { status: 'running', total: 1 } });
    expect(await other.getCatchUpRun({ companyId: 'co-else', runId: started.runId })).toMatchObject({ ok: false });
    expect(await other.startCatchUp({ companyId: 'co-two', mode: 'send', prisma }))
      .toEqual({ ok: false, reason: 'ALREADY_RUNNING', runId: started.runId });

    while (!release) await new Promise((resolve) => setImmediate(resolve));
    release();
    expect(await finished('co-two', started.runId, other.getCatchUpRun)).toMatchObject({ previewed: 1 });
    expect((await other.startCatchUp({ companyId: 'co-two', mode: 'preview', prisma })).ok).toBe(true);
  });

  test('a send run answers every selected thread, not only the first ten', async () => {
    const pauses = skipPauses();
    aiSdkClient.sendChatMessage.mockResolvedValue({ reply: 'رد' });
    unifiedInboxController.sendUnifiedMessage.mockImplementation(async (_req, res) => { res.json({ success: true, data: {} }); });
    const { prisma, rows } = waitingThreads(13);
    const started = await startCatchUp({ companyId: 'co-13', mode: 'send', ids: rows.map((row) => row.id), prisma });
    const run = await finished('co-13', started.runId);
    pauses.mockRestore();
    expect(run).toMatchObject({ total: 13, sent: 13, failed: 0 });
  });

  test('a reply Facebook refused counts as failed, with the reason', async () => {
    aiSdkClient.sendChatMessage.mockResolvedValue({ reply: 'رد' });
    unifiedInboxController.sendUnifiedMessage.mockImplementation(async (_req, res) => {
      res.json({ success: true, warnings: ['الشخص غير متاح'], data: {} });
    });
    const { prisma } = waitingThreads(1);
    const started = await startCatchUp({ companyId: 'co-refused', mode: 'send', prisma });
    const run = await finished('co-refused', started.runId);
    expect(run).toMatchObject({ sent: 0, failed: 1 });
    expect(run.items[0]).toMatchObject({ status: 'failed', error: 'الشخص غير متاح' });
  });

  test('a thread answered while the reply was being written is left alone', async () => {
    const { prisma, rows } = waitingThreads(1);
    aiSdkClient.sendChatMessage.mockImplementation(async () => {
      rows[0].lastMessageIsFromCustomer = false;
      return { reply: 'رد' };
    });
    const started = await startCatchUp({ companyId: 'co-answered', mode: 'send', prisma });
    const run = await finished('co-answered', started.runId);
    expect(run).toMatchObject({ sent: 0, skipped: 1 });
    expect(unifiedInboxController.sendUnifiedMessage).not.toHaveBeenCalled();
  });

  test('a run cut by a restart is reported as interrupted', async () => {
    mockStore.set('ai_catchup_run:old', JSON.stringify({
      id: 'old', companyId: 'co-old', status: 'running', updatedAt: Date.now() - 6 * 60 * 1000, items: [],
    }));
    expect((await getCatchUpRun({ companyId: 'co-old', runId: 'old' })).run).toMatchObject({ status: 'done', interrupted: true });
  });
});
