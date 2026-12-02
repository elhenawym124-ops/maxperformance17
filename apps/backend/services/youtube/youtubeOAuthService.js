/**
 * youtubeOAuthService.js
 * YouTube OAuth2 authentication, token lifecycle, and channel information service.
 * All HTTP requests route through youtubeTransport.js for mock injection.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const youtubeTransport = require('./youtubeTransport');
const { encryptField, decryptField } = require('../../utils/fieldEncryption');
const socialPlatformAppService = require('../social/socialPlatformAppService');

const GOOGLE_AUTH_BASE = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const YOUTUBE_CHANNELS_URL = 'https://www.googleapis.com/youtube/v3/channels';
const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
].join(' ');

const prisma = () => getSharedPrismaClient();

function getRedirectUri(req = null) {
  const envUri = (process.env.YOUTUBE_REDIRECT_URI || '').trim();
  if (envUri) return envUri;

  // Derive the public callback from the incoming request (nginx forwards Host + X-Forwarded-Proto)
  const hostHeader = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
  const host = String(hostHeader || '').split(',')[0].trim();
  if (host) {
    const protoHeader = req?.headers?.['x-forwarded-proto'];
    const proto = String(protoHeader || req?.protocol || 'https').split(',')[0].trim();
    return `${proto}://${host}/api/v1/youtube/auth/callback`;
  }

  const port = process.env.PORT || '3101';
  return `http://127.0.0.1:${port}/api/v1/youtube/auth/callback`;
}

function resolveRedirectUri(settings, req = null) {
  const configured = String(settings?.redirectUri || '').trim();
  if (configured) return configured;
  return getRedirectUri(req);
}

function getAppMode(settings) {
  return String(settings?.appMode || 'platform').toLowerCase() === 'own' ? 'own' : 'platform';
}

async function getResolvedCredentials(settings = null) {
  return socialPlatformAppService.resolveCredentials('YOUTUBE', settings);
}

async function getResolvedRedirectUri(settings = null, req = null) {
  const resolved = await getResolvedCredentials(settings);
  if (resolved.redirectUri) return resolved.redirectUri;
  return getRedirectUri(req);
}

function getAppCredentials(settings) {
  const mode = getAppMode(settings);
  if (mode === 'own') {
    return {
      clientId: String(settings?.clientId || '').trim(),
      clientSecret: String(decryptField(settings?.clientSecret) || '').trim(),
      mode,
    };
  }
  const clientId = process.env.YOUTUBE_CLIENT_ID || settings?.clientId || (youtubeTransport.isMock() ? 'mock_client_id' : '');
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET || decryptField(settings?.clientSecret) || (youtubeTransport.isMock() ? 'mock_client_secret' : '');
  return {
    clientId: String(clientId).trim(),
    clientSecret: String(clientSecret).trim(),
    mode,
  };
}

async function getSettings(companyId) {
  return prisma().youTubeSettings.findUnique({ where: { companyId } });
}

async function getAccount(companyId) {
  const account = await prisma().youTubeAccount.findFirst({
    where: { companyId, status: 'connected' },
    orderBy: { updatedAt: 'desc' },
  });
  if (!account) return null;

  // Tokens are encrypted at rest (enc:v1:...); legacy plaintext rows pass through unchanged.
  return {
    ...account,
    accessToken: decryptField(account.accessToken) || null,
    refreshToken: decryptField(account.refreshToken) || null,
  };
}

async function upsertAccount(companyId, data) {
  const channelId = data.channelId;
  const existing = channelId
    ? await prisma().youTubeAccount.findUnique({
        where: { companyId_channelId: { companyId, channelId } },
      })
    : null;

  if (existing) {
    return prisma().youTubeAccount.update({
      where: { id: existing.id },
      data,
    });
  }
  return prisma().youTubeAccount.create({
    data: { companyId, ...data },
  });
}

async function saveToken(companyId, tokenData, channelInfo = {}) {
  const {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: expiresIn,
    scope,
  } = tokenData;

  const scopes = Array.isArray(scope)
    ? scope.join(' ')
    : (typeof scope === 'string' ? scope : YOUTUBE_SCOPES);

  const tokenExpiresAt = expiresIn
    ? new Date(Date.now() + Number(expiresIn) * 1000)
    : null;

  const channelId = channelInfo.channelId || 'mock_channel';
  const channelTitle = channelInfo.channelTitle || 'QA Channel';
  const avatarUrl = channelInfo.avatarUrl || null;

  return upsertAccount(companyId, {
    channelId,
    channelTitle,
    avatarUrl,
    accessToken: encryptField(accessToken),
    refreshToken: refreshToken ? encryptField(refreshToken) : null,
    tokenExpiresAt,
    scopes,
    source: 'oauth',
    status: 'connected',
    lastSyncedAt: new Date(),
  });
}

function buildAuthUrl(clientId, redirectUri, state) {
  if (youtubeTransport.isMock()) {
    // In mock testing mode, direct the browser straight to callback with code=mock
    const params = new URLSearchParams({
      code: 'mock_code',
      state,
    });
    return `${redirectUri}?${params.toString()}`;
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: YOUTUBE_SCOPES,
    state,
  });
  return `${GOOGLE_AUTH_BASE}?${params.toString()}`;
}

async function exchangeCodeForToken(code, redirectUri, clientId, clientSecret) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  });

  const res = await youtubeTransport.call({
    method: 'POST',
    url: GOOGLE_TOKEN_URL,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    data: body.toString(),
  });
  return res.data;
}

async function refreshAccessToken(refreshToken, clientId, clientSecret) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await youtubeTransport.call({
    method: 'POST',
    url: GOOGLE_TOKEN_URL,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    data: body.toString(),
  });
  return res.data;
}

async function getValidAccessToken(account, companyId) {
  if (!account) return null;
  const now = new Date();
  const isExpiringSoon = account.tokenExpiresAt &&
    new Date(account.tokenExpiresAt).getTime() - now.getTime() < 5 * 60 * 1000;

  if (!isExpiringSoon && account.accessToken) {
    return account.accessToken;
  }

  if (!account.refreshToken) {
    return account.accessToken || null;
  }

  try {
    const settings = await getSettings(companyId);
    const { clientId, clientSecret } = getAppCredentials(settings);
    const data = await refreshAccessToken(account.refreshToken, clientId, clientSecret);
    const newToken = data?.access_token;
    if (newToken) {
      const expiresIn = data?.expires_in;
      const tokenExpiresAt = expiresIn
        ? new Date(Date.now() + Number(expiresIn) * 1000)
        : null;
      await prisma().youTubeAccount.update({
        where: { id: account.id },
        data: {
          accessToken: encryptField(newToken),
          refreshToken: encryptField(data?.refresh_token || account.refreshToken),
          tokenExpiresAt,
        },
      });
      return newToken;
    }
  } catch (err) {
    console.error('❌ [YouTube OAuth] Token refresh failed:', err.response?.data || err.message);
  }
  return account.accessToken || null;
}

async function fetchChannel(accessToken) {
  const res = await youtubeTransport.call({
    method: 'GET',
    url: `${YOUTUBE_CHANNELS_URL}?part=snippet&mine=true`,
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  const item = res.data?.items?.[0];
  if (!item) {
    return {
      channelId: 'mock_channel',
      channelTitle: 'YouTube Channel',
      avatarUrl: null,
    };
  }

  return {
    channelId: item.id,
    channelTitle: item.snippet?.title || 'YouTube Channel',
    avatarUrl: item.snippet?.thumbnails?.default?.url || null,
  };
}

module.exports = {
  getRedirectUri,
  resolveRedirectUri,
  getAppCredentials,
  getAppMode,
  getResolvedCredentials,
  getResolvedRedirectUri,
  getSettings,
  getAccount,
  upsertAccount,
  saveToken,
  buildAuthUrl,
  exchangeCodeForToken,
  refreshAccessToken,
  getValidAccessToken,
  fetchChannel,
};
