jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => global.__mockDb,
}));

const service = require('../../services/social/socialPlatformAppService');

const { describe, it, beforeEach } = global;

function makeDb(row = null) {
  return {
    socialPlatformApp: {
      findFirst: jest.fn(async () => row),
    },
  };
}

const dbRow = {
  id: 'app-1',
  platform: 'TIKTOK',
  key: 'default',
  name: 'MaxP TikTok',
  clientId: 'db-key',
  clientSecret: 'db-secret',
  redirectUri: 'https://maxp.online/api/v1/tiktok/auth/callback',
  scopes: 'user.info.basic,video.publish,video.upload',
  isActive: true,
  isDefault: true,
  updatedAt: new Date(),
};

describe('socialPlatformAppService', () => {
  beforeEach(() => {
    service.invalidateCache();
    global.__mockDb = makeDb(null);
    delete process.env.TIKTOK_CLIENT_KEY;
    delete process.env.TIKTOK_CLIENT_SECRET;
    delete process.env.PUBLIC_APP_URL;
  });

  it('uses company own-app credentials first', async () => {
    const resolved = await service.resolveCredentials('TIKTOK', {
      appMode: 'own',
      clientKey: 'company-key',
      clientSecret: 'company-secret',
    });
    expect(resolved.source).toBe('own');
    expect(resolved.clientId).toBe('company-key');
    expect(resolved.clientSecret).toBe('company-secret');
    expect(global.__mockDb.socialPlatformApp.findFirst).not.toHaveBeenCalled();
  });

  it('uses the DB default app when company is in platform mode', async () => {
    global.__mockDb = makeDb(dbRow);
    const resolved = await service.resolveCredentials('TIKTOK', { appMode: 'platform' });
    expect(resolved.source).toBe('db');
    expect(resolved.clientId).toBe('db-key');
    expect(resolved.clientSecret).toBe('db-secret');
    expect(resolved.scopes).toContain('video.publish');
  });

  it('falls back to env only when no DB app exists', async () => {
    process.env.TIKTOK_CLIENT_KEY = 'env-key';
    process.env.TIKTOK_CLIENT_SECRET = 'env-secret';
    process.env.PUBLIC_APP_URL = 'https://maxp.online';
    const resolved = await service.resolveCredentials('TIKTOK', { appMode: 'platform' });
    expect(resolved.source).toBe('env');
    expect(resolved.clientId).toBe('env-key');
    expect(resolved.redirectUri).toBe('https://maxp.online/api/v1/tiktok/auth/callback');
    delete process.env.TIKTOK_CLIENT_KEY;
    delete process.env.TIKTOK_CLIENT_SECRET;
    delete process.env.PUBLIC_APP_URL;
  });

  it('never returns the client secret in public views', () => {
    const view = service.publicView(dbRow);
    expect(view.clientSecret).toBeUndefined();
    expect(view.hasClientSecret).toBe(true);
    expect(view.clientId).toBe('db-key');
  });

  it('normalizes platform keys', () => {
    expect(service.normalizePlatform(' tiktok ')).toBe('TIKTOK');
    expect(service.normalizePlatform('youtube')).toBe('YOUTUBE');
  });
});
