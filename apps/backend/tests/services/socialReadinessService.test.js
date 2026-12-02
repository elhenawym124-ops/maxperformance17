jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => global.__mockDb,
}));

jest.mock('../../config/facebookAppConfig', () => ({
  getFacebookOAuthConfig: () => ({ appId: '', appSecret: '' }),
}));

const { getReadiness } = require('../../services/social/socialPlatformReadiness');

const { describe, it, beforeEach } = global;

function emptyDb() {
  return {
    facebookPage: { findMany: jest.fn(async () => []) },
    tikTokSettings: { findUnique: jest.fn(async () => null) },
    tikTokAccount: { findMany: jest.fn(async () => []) },
    youTubeSettings: { findUnique: jest.fn(async () => null) },
    youTubeAccount: { findMany: jest.fn(async () => []) },
    telegramConfig: { findMany: jest.fn(async () => []) },
    telegramGroup: { count: jest.fn(async () => 0) },
    whatsAppSession: { findMany: jest.fn(async () => []) },
    whatsAppContact: { count: jest.fn(async () => 0) },
    socialPlatformApp: { findFirst: jest.fn(async () => null) },
  };
}

describe('socialPlatformReadiness.getReadiness', () => {
  beforeEach(() => {
    global.__mockDb = emptyDb();
  });

  it('returns the six supported platforms with requirement lists', async () => {
    const data = await getReadiness('company-1');
    expect(data.platforms.map((item) => item.platform)).toEqual([
      'FACEBOOK',
      'INSTAGRAM',
      'TIKTOK',
      'YOUTUBE',
      'TELEGRAM',
      'WHATSAPP',
    ]);
    for (const platform of data.platforms) {
      expect(Array.isArray(platform.requirements)).toBe(true);
      expect(platform.requirements.length).toBeGreaterThan(0);
      expect(typeof platform.ready).toBe('boolean');
    }
  });

  it('marks an empty company as not ready with missing requirements', async () => {
    const data = await getReadiness('company-1');
    expect(data.platforms.every((item) => item.ready === false)).toBe(true);
    expect(data.platforms.every((item) => item.missing.length > 0)).toBe(true);
  });

  it('includes the global media URL checks', async () => {
    const data = await getReadiness('company-1');
    expect(data.global.requirements.map((item) => item.key)).toEqual(
      expect.arrayContaining(['public_url', 'uploads', 'cron'])
    );
  });
});
