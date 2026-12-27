describe('aiSdkClient', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.resetModules();
    delete process.env.AI_SERVICE_TOKEN;
    delete process.env.MAXP_SERVICE_TOKEN;
    process.env.AI_SERVICE_URL = 'http://ai-service.local';
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ status: 'ok', thread_id: 'thread-1', reply: 'hello', draft_id: null }),
    }));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.AI_SERVICE_URL;
    delete process.env.AI_SERVICE_TOKEN;
    delete process.env.MAXP_SERVICE_TOKEN;
  });

  test('sendChatMessage refuses to call the AI service without a configured token', async () => {
    const { sendChatMessage } = require('../../services/aiSdkClient');

    await expect(sendChatMessage({
      companyId: 'company-1',
      customerId: 'customer-1',
      message: 'hello',
    })).rejects.toThrow('AI_SERVICE_TOKEN is required');

    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('sendChatMessage sends the configured bearer token', async () => {
    process.env.AI_SERVICE_TOKEN = 'shared-secret';
    const { sendChatMessage } = require('../../services/aiSdkClient');

    await sendChatMessage({
      companyId: 'company-1',
      customerId: 'customer-1',
      message: 'hello',
      threadId: 'thread-1',
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'http://ai-service.local/chat',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer shared-secret',
          'X-Company-Id': 'company-1',
          'X-Customer-Id': 'customer-1',
        }),
      }),
    );
  });

  test('sendChatMessage normalizes snake_case AI service responses', async () => {
    process.env.AI_SERVICE_TOKEN = 'shared-secret';
    const { sendChatMessage } = require('../../services/aiSdkClient');

    const result = await sendChatMessage({
      companyId: 'company-1',
      customerId: 'customer-1',
      message: 'hello',
    });

    expect(result).toEqual(expect.objectContaining({
      status: 'ok',
      threadId: 'thread-1',
      draftId: null,
      reply: 'hello',
    }));
  });

  test('resumeWorkflow can use MAXP_SERVICE_TOKEN as an explicit fallback', async () => {
    delete process.env.AI_SERVICE_TOKEN;
    process.env.MAXP_SERVICE_TOKEN = 'maxp-secret';
    const { resumeWorkflow } = require('../../services/aiSdkClient');

    await resumeWorkflow({
      companyId: 'company-1',
      threadId: 'thread-1',
      draftId: 'draft-1',
      approved: true,
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'http://ai-service.local/resume',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer maxp-secret',
          'X-Company-Id': 'company-1',
        }),
      }),
    );
  });

  describe('a customer left without an answer', () => {
    const recordToolIncident = jest.fn();
    const reply = (body, extra = {}) => {
      global.fetch = jest.fn(async () => {
        if (body instanceof Error) throw body;
        return { ok: true, json: async () => body };
      });
      const { sendChatMessage } = require('../../services/aiSdkClient');
      return sendChatMessage({ companyId: 'c1', customerId: 'u1', message: 'hi', threadId: 'conv1', channel: 'WHATSAPP', ...extra });
    };

    beforeEach(() => {
      process.env.AI_SERVICE_TOKEN = 'shared-secret';
      recordToolIncident.mockClear();
      jest.doMock('../../services/aiIncidentsService', () => ({ CUSTOMER_REPLY_FAILED: 'CUSTOMER_REPLY_FAILED', recordToolIncident }));
    });
    afterEach(() => jest.dontMock('../../services/aiIncidentsService'));

    test.each([
      ['the model failed', { status: 'escalated', reply: null, escalation: { reason: 'llm_failed: 402' } }, 'llm_failed: 402'],
      ['the reply was empty', { status: 'ok', reply: '' }, 'empty reply'],
    ])('is recorded when %s', async (_why, body, errorMessage) => {
      await reply(body);
      expect(recordToolIncident).toHaveBeenCalledWith(expect.objectContaining({
        companyId: 'c1', conversationId: 'conv1', errorType: 'CUSTOMER_REPLY_FAILED', errorMessage, replyChannel: 'whatsapp',
      }));
    });

    test('is recorded when the service is down, and the caller still gets the error', async () => {
      await expect(reply(new Error('fetch failed'), { channel: 'messenger' })).rejects.toThrow('fetch failed');
      expect(recordToolIncident).toHaveBeenCalledWith(expect.objectContaining({ errorMessage: 'fetch failed', replyChannel: 'facebook' }));
    });

    test.each([
      ['an answer', { status: 'ok', reply: 'أهلا' }, {}],
      ['an image without text', { status: 'ok', reply: '', response_attachments: [{ url: 'x' }] }, {}],
      ['a channel without an agent', { status: 'escalated', reply: null, escalation: { reason: 'no_agent_assigned' } }, {}],
      ['a preview for the staff', { status: 'ok', reply: '' }, { dryRun: true }],
      ['the staff chat', { status: 'ok', reply: '' }, { channel: 'chat' }],
    ])('is not %s', async (_what, body, extra) => {
      await reply(body, extra);
      expect(recordToolIncident).not.toHaveBeenCalled();
    });
  });
});
