/**
 * DB-first platform app registry (SaaS).
 * Super Admin stores one or more OAuth apps per platform; client secrets are
 * encrypted at rest and never returned by the API.
 *
 * Resolution order:
 *   1) company "own" app (tiktok_settings / youtube_settings, appMode=own)
 *   2) platform default row in social_platform_apps
 *   3) env variables (bootstrap/legacy fallback only)
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const { encryptField, decryptField } = require('../../utils/fieldEncryption');

const CACHE_TTL_MS = 60 * 1000;
const cache = new Map();

const PLATFORMS = {
  TIKTOK: {
    label: 'TikTok',
    env: {
      clientId: 'TIKTOK_CLIENT_KEY',
      clientSecret: 'TIKTOK_CLIENT_SECRET',
      redirectUri: 'TIKTOK_REDIRECT_URI',
    },
    callbackPath: '/api/v1/tiktok/auth/callback',
  },
  YOUTUBE: {
    label: 'YouTube',
    env: {
      clientId: 'YOUTUBE_CLIENT_ID',
      clientSecret: 'YOUTUBE_CLIENT_SECRET',
      redirectUri: 'YOUTUBE_REDIRECT_URI',
    },
    callbackPath: '/api/v1/youtube/auth/callback',
  },
  FACEBOOK: {
    label: 'Facebook',
    env: {
      clientId: 'FACEBOOK_APP_ID',
      clientSecret: 'FACEBOOK_APP_SECRET',
      redirectUri: 'FACEBOOK_REDIRECT_URI',
    },
    callbackPath: '/api/v1/facebook-oauth/callback',
  },
};

function normalizePlatform(platform) {
  return String(platform || '').trim().toUpperCase();
}

function platformConfig(platform) {
  return PLATFORMS[normalizePlatform(platform)] || null;
}

function getDb() {
  return getSharedPrismaClient();
}

function publicView(row) {
  if (!row) return null;
  const { clientSecret, ...rest } = row;
  return {
    ...rest,
    hasClientSecret: Boolean(clientSecret),
  };
}

function cacheKey(platform) {
  return `social-platform-app:${normalizePlatform(platform)}`;
}

function invalidateCache(platform) {
  if (platform) cache.delete(cacheKey(platform));
  else cache.clear();
}

async function getDefault(platform, { fresh = false } = {}) {
  const normalized = normalizePlatform(platform);
  const key = cacheKey(normalized);
  if (!fresh && cache.has(key)) {
    const hit = cache.get(key);
    if (hit.expiresAt > Date.now()) return hit.value;
    cache.delete(key);
  }

  const row = await getDb().socialPlatformApp.findFirst({
    where: { platform: normalized, isActive: true },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
  });

  const value = row
    ? { ...row, clientSecret: decryptField(row.clientSecret) || null }
    : null;
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

function envCredentials(platform) {
  const config = platformConfig(platform);
  const env = config?.env || {};
  const clientId = String(process.env[env.clientId] || '').trim();
  const clientSecret = String(process.env[env.clientSecret] || '').trim();
  const redirectUri = String(process.env[env.redirectUri] || '').trim();
  return { clientId, clientSecret, redirectUri };
}

function derivedRedirectUri(platform) {
  const config = platformConfig(platform);
  const base = String(process.env.PUBLIC_APP_URL || process.env.BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  if (!base || !config) return '';
  return `${base}${config.callbackPath}`;
}

function companyOwnCredentials(platform, settings) {
  if (!settings || String(settings.appMode || 'platform').toLowerCase() !== 'own') {
    return null;
  }
  if (normalizePlatform(platform) === 'TIKTOK') {
    return {
      clientId: String(settings.clientKey || '').trim(),
      clientSecret: String(decryptField(settings.clientSecret) || '').trim(),
    };
  }
  return {
    clientId: String(settings.clientId || '').trim(),
    clientSecret: String(decryptField(settings.clientSecret) || '').trim(),
  };
}

/**
 * Resolve credentials for a platform, honoring company own-app mode first.
 * Returns { source, clientId, clientSecret, redirectUri, scopes, configured }.
 */
async function resolveCredentials(platform, companySettings = null) {
  const normalized = normalizePlatform(platform);
  const own = companyOwnCredentials(normalized, companySettings);
  if (own) {
    return {
      source: 'own',
      ...own,
      redirectUri: String(companySettings?.redirectUri || '').trim(),
      scopes: null,
      configured: Boolean(own.clientId && own.clientSecret),
    };
  }

  const dbApp = await getDefault(normalized);
  if (dbApp?.clientId && dbApp?.clientSecret) {
    return {
      source: 'db',
      clientId: dbApp.clientId,
      clientSecret: dbApp.clientSecret,
      redirectUri: dbApp.redirectUri || derivedRedirectUri(normalized),
      scopes: dbApp.scopes || null,
      configured: true,
    };
  }

  const env = envCredentials(normalized);
  return {
    source: env.clientId && env.clientSecret ? 'env' : 'none',
    ...env,
    redirectUri: env.redirectUri || derivedRedirectUri(normalized),
    scopes: null,
    configured: Boolean(env.clientId && env.clientSecret),
  };
}

async function resolveRedirectUri(platform, companySettings = null) {
  const resolved = await resolveCredentials(platform, companySettings);
  return resolved.redirectUri || derivedRedirectUri(platform);
}

async function listApps() {
  const rows = await getDb().socialPlatformApp.findMany({
    orderBy: [{ platform: 'asc' }, { isDefault: 'desc' }, { updatedAt: 'desc' }],
  });
  return rows.map(publicView);
}

function normalizeInput(input = {}) {
  return {
    name: input.name === undefined ? undefined : String(input.name || '').trim() || null,
    clientId:
      input.clientId === undefined ? undefined : String(input.clientId || '').trim() || null,
    redirectUri:
      input.redirectUri === undefined
        ? undefined
        : String(input.redirectUri || '').trim() || null,
    scopes:
      input.scopes === undefined ? undefined : String(input.scopes || '').trim() || null,
    config: input.config === undefined ? undefined : input.config,
    isActive: input.isActive === undefined ? undefined : input.isActive === true,
    isDefault: input.isDefault === undefined ? undefined : input.isDefault === true,
  };
}

async function upsertApp(platform, input = {}, userId = null) {
  const normalized = normalizePlatform(platform);
  if (!platformConfig(normalized)) {
    const error = new Error('منصة غير مدعومة');
    error.code = 'VALIDATION';
    throw error;
  }

  const key = String(input.key || 'default').trim() || 'default';
  const data = normalizeInput(input);
  if (input.clientSecret !== undefined) {
    const secret = String(input.clientSecret || '').trim();
    data.clientSecret = secret ? encryptField(secret) : undefined;
  }
  if (input.clearSecret === true) {
    data.clientSecret = null;
  }

  const db = getDb();
  return db.$transaction(async (tx) => {
    const existing = await tx.socialPlatformApp.findUnique({
      where: { platform_key: { platform: normalized, key } },
    });
    if (!existing) {
      data.createdBy = userId || null;
      data.isDefault = data.isDefault === undefined ? true : data.isDefault;
    }
    data.updatedBy = userId || null;

    if (data.isDefault === true) {
      await tx.socialPlatformApp.updateMany({
        where: { platform: normalized },
        data: { isDefault: false },
      });
    }

    const row = await tx.socialPlatformApp.upsert({
      where: { platform_key: { platform: normalized, key } },
      create: {
        platform: normalized,
        key,
        ...data,
        isActive: data.isActive === undefined ? true : data.isActive,
        isDefault: data.isDefault === undefined ? true : data.isDefault,
      },
      update: data,
    });
    invalidateCache(normalized);
    return publicView(row);
  });
}

async function deleteApp(id) {
  const row = await getDb().socialPlatformApp.delete({ where: { id } });
  invalidateCache(row.platform);
  return publicView(row);
}

module.exports = {
  PLATFORMS,
  normalizePlatform,
  getDefault,
  resolveCredentials,
  resolveRedirectUri,
  listApps,
  upsertApp,
  deleteApp,
  publicView,
  invalidateCache,
  cacheKey,
};
