const { summarize, requirement } = require('../../services/social/socialPlatformReadiness');
const { hasPublishScope, TIKTOK_PUBLISH_SCOPES, getRedirectUri: getTikTokRedirectUri } = require('../../services/tiktok/tiktokOAuthService');
const { getAppMode: getTikTokAppMode, getAppCredentials: getTikTokCredentials } = require('../../services/tiktok/tiktokOAuthService');
const { getAppMode: getYouTubeAppMode } = require('../../services/youtube/youtubeOAuthService');

const { describe, it } =
  typeof global.describe === 'function' && typeof global.it === 'function'
    ? { describe: global.describe, it: global.it }
    : require('node:test');
const assert = require('node:assert');

describe('socialPlatformReadiness.summarize', () => {
  it('is ready when every critical requirement is met', () => {
    const result = summarize([
      requirement('a', 'A', true),
      requirement('b', 'B', true),
    ]);
    assert.strictEqual(result.ready, true);
    assert.deepStrictEqual(result.missing, []);
  });

  it('lists missing critical requirements', () => {
    const result = summarize([
      requirement('a', 'A', true),
      requirement('b', 'B', false),
      requirement('c', 'C', false, { critical: false }),
    ]);
    assert.strictEqual(result.ready, false);
    assert.deepStrictEqual(result.missing, ['B']);
    assert.deepStrictEqual(result.warnings, ['C']);
  });

  it('ignores optional warnings for readiness', () => {
    const result = summarize([
      requirement('a', 'A', true),
      requirement('w', 'W', false, { critical: false }),
    ]);
    assert.strictEqual(result.ready, true);
  });
});

describe('tiktok publishing scopes', () => {
  it('requests content-posting scopes', () => {
    assert.ok(TIKTOK_PUBLISH_SCOPES.includes('video.publish'));
    assert.ok(TIKTOK_PUBLISH_SCOPES.includes('video.upload'));
  });

  it('detects video.publish in account scopes', () => {
    assert.strictEqual(hasPublishScope('user.info.basic,video.publish,video.upload'), true);
    assert.strictEqual(hasPublishScope('user.info.basic'), false);
    assert.strictEqual(hasPublishScope(null), false);
  });
});

describe('app mode (platform vs own)', () => {
  it('defaults to the MaxP platform app', () => {
    assert.strictEqual(getTikTokAppMode({}), 'platform');
    assert.strictEqual(getYouTubeAppMode(null), 'platform');
  });

  it('uses company credentials only in own mode', () => {
    const creds = getTikTokCredentials({
      appMode: 'own',
      clientKey: 'company-key',
      clientSecret: 'company-secret',
    });
    assert.strictEqual(creds.mode, 'own');
    assert.strictEqual(creds.clientKey, 'company-key');
  });

  it('prefers env credentials in platform mode', () => {
    const previousKey = process.env.TIKTOK_CLIENT_KEY;
    const previousSecret = process.env.TIKTOK_CLIENT_SECRET;
    process.env.TIKTOK_CLIENT_KEY = 'maxp-key';
    process.env.TIKTOK_CLIENT_SECRET = 'maxp-secret';
    try {
      const creds = getTikTokCredentials({
        appMode: 'platform',
        clientKey: 'company-key',
        clientSecret: 'company-secret',
      });
      assert.strictEqual(creds.mode, 'platform');
      assert.strictEqual(creds.clientKey, 'maxp-key');
      assert.strictEqual(creds.clientSecret, 'maxp-secret');
    } finally {
      if (previousKey === undefined) delete process.env.TIKTOK_CLIENT_KEY;
      else process.env.TIKTOK_CLIENT_KEY = previousKey;
      if (previousSecret === undefined) delete process.env.TIKTOK_CLIENT_SECRET;
      else process.env.TIKTOK_CLIENT_SECRET = previousSecret;
    }
  });

  it('derives the redirect URI from PUBLIC_APP_URL when not explicit', () => {
    const previousRedirect = process.env.TIKTOK_REDIRECT_URI;
    const previousPublic = process.env.PUBLIC_APP_URL;
    delete process.env.TIKTOK_REDIRECT_URI;
    process.env.PUBLIC_APP_URL = 'https://maxp.online';
    try {
      assert.strictEqual(
        getTikTokRedirectUri(),
        'https://maxp.online/api/v1/tiktok/auth/callback'
      );
    } finally {
      if (previousRedirect === undefined) delete process.env.TIKTOK_REDIRECT_URI;
      else process.env.TIKTOK_REDIRECT_URI = previousRedirect;
      if (previousPublic === undefined) delete process.env.PUBLIC_APP_URL;
      else process.env.PUBLIC_APP_URL = previousPublic;
    }
  });
});
