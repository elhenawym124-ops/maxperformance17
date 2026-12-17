const mockPrisma = {
  $queryRawUnsafe: jest.fn(),
  company: {
    findUnique: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

const { resolveVoiceKeys, resolveVoiceKey } = require('../../services/voice/voiceCredentialResolver');

describe('voiceCredentialResolver provider isolation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.findUnique.mockResolvedValue(null);
  });

  test('ignores OPENROUTER keys named "openai/..." when resolving OPENAI', async () => {
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'or-1',
          name: 'openai/gpt-image-2',
          provider: 'OPENROUTER',
          keyType: 'CENTRAL',
          apiKey: 'sk-or-v1-99998c87',
          baseUrl: 'https://openrouter.ai/api/v1',
        },
        {
          id: 'oa-1',
          name: 'OpenAI Primary',
          provider: 'OPENAI',
          keyType: 'CENTRAL',
          apiKey: 'sk-proj-valid-openai',
          baseUrl: 'https://api.openai.com/v1',
        },
      ]);

    const keys = await resolveVoiceKeys('comp-1', 'OPENAI');
    expect(keys).toHaveLength(1);
    expect(keys[0]).toEqual(
      expect.objectContaining({
        keyId: 'oa-1',
        provider: 'OPENAI',
        apiKey: 'sk-proj-valid-openai',
      })
    );
  });

  test('rejects sk-or- and oc_sk_ keys even if mislabeled under OPENAI provider', async () => {
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'bad-1',
          name: 'OpenAI Alias',
          provider: 'OPENAI',
          keyType: 'CENTRAL',
          apiKey: 'sk-or-v1-misconfigured',
          baseUrl: null,
        },
        {
          id: 'bad-2',
          name: 'OpenCode',
          provider: 'OPENAI',
          keyType: 'CENTRAL',
          apiKey: 'oc_sk_misconfigured',
          baseUrl: null,
        },
      ]);

    const key = await resolveVoiceKey('comp-1', 'OPENAI');
    expect(key).toBeNull();
  });

  test('resolves OPENROUTER keys normally when requesting OPENROUTER', async () => {
    mockPrisma.$queryRawUnsafe
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'or-1',
          name: 'openai/gpt-image-2',
          provider: 'OPENROUTER',
          keyType: 'CENTRAL',
          apiKey: 'sk-or-v1-valid',
          baseUrl: 'https://openrouter.ai/api/v1',
        },
      ]);

    const key = await resolveVoiceKey('comp-1', 'OPENROUTER');
    expect(key).toEqual(
      expect.objectContaining({
        keyId: 'or-1',
        provider: 'OPENROUTER',
        apiKey: 'sk-or-v1-valid',
      })
    );
  });
});
