/**
 * YouTube token at-rest encryption (enc:v1 envelope, legacy plaintext passthrough).
 */

process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || 'jest-youtube-token-key';

const store = { row: null };

const prismaMock = {
  youTubeAccount: {
    findFirst: jest.fn(async () => store.row),
    findUnique: jest.fn(async () => null),
    create: jest.fn(async ({ data }) => {
      store.row = { id: 'acc-1', ...data };
      return store.row;
    }),
    update: jest.fn(async ({ data }) => {
      store.row = { ...store.row, ...data };
      return store.row;
    }),
  },
  youTubeSettings: { findUnique: jest.fn(async () => null) },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => prismaMock,
  getSharedPrismaClientAsync: async () => prismaMock,
  executeWithRetry: (fn) => fn(),
  closeSharedDatabase: async () => {},
}));

jest.mock('axios', () => jest.fn(async () => {
  throw new Error('network disabled in tests');
}));

const oauthService = require('../../services/youtube/youtubeOAuthService');
const { encryptField } = require('../../utils/fieldEncryption');

describe('YouTube OAuth token encryption at rest', () => {
  beforeEach(() => {
    store.row = null;
  });

  test('saveToken stores enc:v1 envelope and never the raw token', async () => {
    await oauthService.saveToken(
      'company-1',
      {
        access_token: 'raw-access-123',
        refresh_token: 'raw-refresh-456',
        expires_in: 3600,
        scope: 'scope-a',
      },
      { channelId: 'UC_test', channelTitle: 'Proof Channel' }
    );

    expect(store.row.accessToken.startsWith('enc:v1:')).toBe(true);
    expect(store.row.refreshToken.startsWith('enc:v1:')).toBe(true);
    expect(JSON.stringify(store.row)).not.toContain('raw-access-123');
    expect(JSON.stringify(store.row)).not.toContain('raw-refresh-456');
  });

  test('getAccount returns decrypted tokens', async () => {
    store.row = {
      id: 'acc-1',
      companyId: 'company-1',
      channelId: 'UC_test',
      status: 'connected',
      accessToken: encryptField('raw-access-123'),
      refreshToken: encryptField('raw-refresh-456'),
    };

    const account = await oauthService.getAccount('company-1');
    expect(account.accessToken).toBe('raw-access-123');
    expect(account.refreshToken).toBe('raw-refresh-456');
  });

  test('getAccount passes legacy plaintext tokens through', async () => {
    store.row = {
      id: 'acc-1',
      companyId: 'company-1',
      channelId: 'UC_test',
      status: 'connected',
      accessToken: 'legacy-access',
      refreshToken: 'legacy-refresh',
    };

    const account = await oauthService.getAccount('company-1');
    expect(account.accessToken).toBe('legacy-access');
    expect(account.refreshToken).toBe('legacy-refresh');
  });

  test('getAccount returns null when no connected channel exists', async () => {
    store.row = null;
    await expect(oauthService.getAccount('company-1')).resolves.toBeNull();
  });
});
