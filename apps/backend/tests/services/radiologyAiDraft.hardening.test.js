const { resolveAiKey, callChatCompletion } = require('../../services/radiologyAiDraftService');

describe('radiologyAiDraftService hardening', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('prefers own-company keys and respects priority before provider preference', async () => {
    const prisma = {
      aiKey: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'central-google', provider: 'GOOGLE', apiKey: 'central-g', priority: 1, keyType: 'CENTRAL', companyId: null },
          { id: 'own-deepseek-low', provider: 'DEEPSEEK', apiKey: 'own-d-low', priority: 5, keyType: 'COMPANY', companyId: 'comp_1' },
          { id: 'own-deepseek-high', provider: 'DEEPSEEK', apiKey: 'own-d-high', priority: 2, keyType: 'COMPANY', companyId: 'comp_1' },
        ]),
      },
    };
    const key = await resolveAiKey(prisma, 'comp_1');
    expect(key.provider).toBe('DEEPSEEK');
    expect(key.apiKey).toBe('own-d-high');
    expect(key.keyId).toBe('own-deepseek-high');
  });

  test('skips exhausted daily-quota keys and returns null when none are usable', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { id: 'exhausted', provider: 'GOOGLE', apiKey: 'k1', priority: 1, currentUsage: 10, maxRequestsPerDay: 10, keyType: 'CENTRAL' },
      { id: 'usable', provider: 'GOOGLE', apiKey: 'k2', priority: 2, currentUsage: 9, maxRequestsPerDay: 10, keyType: 'CENTRAL' },
    ]);
    const key = await resolveAiKey({ aiKey: { findMany } }, 'comp_1');
    expect(key.apiKey).toBe('k2');

    findMany.mockResolvedValue([
      { id: 'exhausted', provider: 'GOOGLE', apiKey: 'k1', priority: 1, currentUsage: 10, maxRequestsPerDay: 10, keyType: 'CENTRAL' },
    ]);
    expect(await resolveAiKey({ aiKey: { findMany } }, 'comp_1')).toBeNull();
  });

  test('sends the Google key in x-goog-api-key header instead of the URL query string', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '{"area":"مدينة نصر"}' }] } }] }),
    });
    await callChatCompletion({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: 'secret-google-key',
      model: 'gemini-2.5-flash',
      system: 'sys',
      user: 'usr',
      maxTokens: 100,
    });
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toContain('/models/gemini-2.5-flash:generateContent');
    expect(url).not.toContain('key=');
    expect(init.headers['x-goog-api-key']).toBe('secret-google-key');
  });

  test('attaches HTTP status to provider errors for retry decisions', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 429 });
    await expect(callChatCompletion({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'test',
      model: 'gpt-4o-mini',
      system: 'sys',
      user: 'usr',
    })).rejects.toMatchObject({ message: 'AI HTTP 429', status: 429 });
  });
});
