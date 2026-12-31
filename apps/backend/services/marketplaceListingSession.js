// Shared platform login helpers + openPlatformSession for listing adapters.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const opsService = require('./marketplaceHubOpsService');
const {
  listingError,
  notConnected,
  invalidInput,
} = require('./marketplaceListingShared');

const NOON_USER_AGENT = 'MaxP-OmniSeller/1.0';
const NOON_BASE = 'https://noon-api-gateway.noon.partners';
const ALLOWED_HOSTS = {
  amazon: 'sellingpartnerapi-eu.amazon.com',
  noon: 'noon-api-gateway.noon.partners',
  jumia: 'vendor-api.jumia.com',
};
const LABELS = { amazon: 'Amazon', noon: 'Noon', jumia: 'Jumia' };

const connectionLocks = new Map();
const tokenCache = new Map();

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function retryError(label) {
  const err = httpError(424, `تعذر الاتصال بمنصة ${label} مؤقتًا. حاول مرة أخرى.`);
  err.code = 'PLATFORM_UNAVAILABLE';
  return err;
}

function rejectedError(label) {
  const err = httpError(400, `بيانات اعتماد ${label} غير صحيحة أو منتهية الصلاحية.`);
  err.code = 'NOT_CONNECTED';
  return err;
}

function withConnectionLock(key, fn) {
  const previous = connectionLocks.get(key) || Promise.resolve();
  const run = previous.catch(() => {}).then(fn);
  connectionLocks.set(key, run);
  return run.finally(() => {
    if (connectionLocks.get(key) === run) connectionLocks.delete(key);
  });
}

async function platformFetch(label, url, options = {}) {
  try {
    return await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
  } catch {
    throw retryError(label);
  }
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

function normalizeCountry(country) {
  const c = String(country || 'EGY').trim().toUpperCase();
  if (c === 'EG' || c === 'EGYPT') return 'EGY';
  if (c === 'SA') return 'KSA';
  if (c === 'AE') return 'UAE';
  return c || 'EGY';
}

function extractExpiresIn(json, fallback) {
  const data = json?.data && typeof json.data === 'object' ? json.data : {};
  const value = Number(json?.expires_in ?? json?.expiresIn ?? data?.expires_in ?? data?.expiresIn);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

async function exchangeAmazonToken(creds) {
  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: creds.refreshToken,
    client_id: creds.apiKey,
    client_secret: creds.apiSecret,
  });
  const res = await platformFetch('Amazon', 'https://api.amazon.com/auth/o2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', Accept: 'application/json' },
    body: params.toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    if (isRetryableStatus(res.status)) throw retryError('Amazon');
    throw rejectedError('Amazon');
  }
  return {
    accessToken: json.access_token,
    expiresIn: extractExpiresIn(json, 3600),
    refreshToken: json.refresh_token || creds.refreshToken,
  };
}

async function loginNoon(creds) {
  let token;
  try {
    token = jwt.sign(
      { sub: creds.keyId, iat: Math.floor(Date.now() / 1000), jti: crypto.randomUUID() },
      creds.privateKey,
      { algorithm: 'RS256' },
    );
  } catch {
    throw httpError(400, 'المفتاح الخاص (privateKey) لمنصة Noon غير صالح.');
  }
  const res = await platformFetch('Noon', `${NOON_BASE}/identity/public/v1/api/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': NOON_USER_AGENT,
    },
    body: JSON.stringify({ token, default_project_code: creds.projectCode }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (isRetryableStatus(res.status)) throw retryError('Noon');
    throw rejectedError('Noon');
  }
  const rawCookies = typeof res.headers?.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers?.get?.('set-cookie') ? [res.headers.get('set-cookie')] : []);
  const cookie = rawCookies
    .map((entry) => String(entry).split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
  const headers = { Accept: 'application/json', 'User-Agent': NOON_USER_AGENT };
  if (cookie) headers.Cookie = cookie;
  if (json?.access_token) headers.Authorization = `Bearer ${json.access_token}`;
  return {
    headers,
    cookie,
    accessToken: json?.access_token || null,
    expiresIn: extractExpiresIn(json, 1800),
  };
}

async function exchangeJumiaToken(creds) {
  const res = await platformFetch('Jumia', 'https://vendor-api.jumia.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: creds.clientId,
      refresh_token: creds.refreshToken,
    }).toString(),
  });
  const json = await res.json().catch(() => ({}));
  const tokenData = json.data && typeof json.data === 'object' ? json.data : json;
  const accessToken = tokenData.access_token || json.access_token;
  if (!res.ok || !accessToken) {
    if (isRetryableStatus(res.status)) throw retryError('Jumia');
    throw rejectedError('Jumia');
  }
  const refreshToken = tokenData.refresh_token || json.refresh_token || creds.refreshToken;
  return {
    accessToken,
    refreshToken,
    expiresIn: extractExpiresIn(json, 3600),
    rotated: { ...creds, refreshToken },
  };
}

function applyAmazonEnvSecret(row, creds) {
  let out = creds;
  if (row?.authMode === 'SP_API_OAUTH') {
    const envClientId = String(process.env.AMAZON_SP_API_CLIENT_ID || '').trim();
    const envSecret = String(process.env.AMAZON_SP_API_CLIENT_SECRET || '').trim();
    if (envClientId && envSecret && creds.apiKey === envClientId) {
      out = { ...creds, apiSecret: envSecret };
    }
  }
  return out;
}

function assertAllowedUrl(platform, rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ''));
  } catch {
    throw invalidInput('رابط الطلب غير صالح');
  }
  if (parsed.protocol !== 'https:') throw invalidInput('يُسمح فقط بروابط HTTPS للمنصات');
  if (parsed.username || parsed.password) throw invalidInput('رابط الطلب غير صالح');
  if (parsed.port && parsed.port !== '443') throw invalidInput('منفذ الطلب غير مسموح');
  const allowed = ALLOWED_HOSTS[platform];
  if (String(parsed.hostname || '').toLowerCase() !== allowed) {
    throw invalidInput(`الطلب مسموح فقط لنطاق منصة ${LABELS[platform]}`);
  }
  return parsed;
}

async function openPlatformSession(companyId, platform, country = 'EGY', prisma) {
  const plat = String(platform || '').trim().toLowerCase();
  if (!ALLOWED_HOSTS[plat]) throw invalidInput('منصة غير مدعومة');
  const ctry = normalizeCountry(country);
  const companyKey = String(companyId || 'default');
  const lockKey = `${companyKey}|${plat}|${ctry}`;

  const initialRow = await opsService.getConnectionRecord(companyId, plat, ctry, prisma);
  if (!initialRow || initialRow.status !== 'CONNECTED') throw notConnected();

  let initialCreds = opsService.decryptConfig(initialRow.encryptedConfig || '');
  initialCreds = applyAmazonEnvSecret(initialRow, initialCreds);

  // The cached token belongs to one seller account: reconnecting another account must not reuse it.
  // Jumia's refresh token changes on every use, so its client id identifies the account.
  const identity = [initialRow.id, initialCreds.keyId, initialCreds.projectCode, initialCreds.clientId, initialCreds.apiKey,
    plat === 'amazon' ? initialCreds.refreshToken : '', initialCreds.sellingPartnerId];
  const cacheKey = `${lockKey}|${crypto.createHash('sha256').update(JSON.stringify(identity)).digest('hex')}`;

  const loadFresh = async () => {
    const freshRow = (await opsService.getConnectionRecord(companyId, plat, ctry, prisma)) || initialRow;
    if (!freshRow || freshRow.status !== 'CONNECTED') throw notConnected();
    let freshCreds = opsService.decryptConfig(freshRow.encryptedConfig || '');
    freshCreds = applyAmazonEnvSecret(freshRow, freshCreds);
    return { freshRow, freshCreds };
  };

  const acquireToken = async () => {
    const cached = tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached;
    return withConnectionLock(lockKey, async () => {
      const second = tokenCache.get(cacheKey);
      if (second && second.expiresAt > Date.now()) return second;
      const { freshCreds } = await loadFresh();
      if (plat === 'amazon') {
        const token = await exchangeAmazonToken(freshCreds);
        const entry = {
          accessToken: token.accessToken,
          expiresAt: Date.now() + Math.max(0, token.expiresIn - 120) * 1000,
        };
        if (entry.expiresAt > Date.now()) tokenCache.set(cacheKey, entry);
        return entry;
      }
      if (plat === 'noon') {
        const login = await loginNoon(freshCreds);
        const entry = {
          headers: login.headers,
          expiresAt: Date.now() + Math.max(0, login.expiresIn - 120) * 1000,
        };
        if (entry.expiresAt > Date.now()) tokenCache.set(cacheKey, entry);
        return entry;
      }
      // Jumia: always persist the rotated refresh token before using the access token.
      const token = await exchangeJumiaToken(freshCreds);
      const rotatedCreds = { ...freshCreds, refreshToken: token.refreshToken };
      await opsService.updateConnectionRecord(companyId, 'jumia', ctry, {
        encryptedConfig: opsService.encryptConfig(rotatedCreds),
      }, prisma);
      const entry = {
        accessToken: token.accessToken,
        expiresAt: Date.now() + Math.max(0, token.expiresIn - 120) * 1000,
      };
      if (entry.expiresAt > Date.now()) tokenCache.set(cacheKey, entry);
      return entry;
    });
  };

  const request = async (method, url, options = {}) => {
    const token = await acquireToken();
    const parsed = assertAllowedUrl(plat, url);
    if (options.query && typeof options.query === 'object') {
      Object.entries(options.query).forEach(([key, value]) => {
        if (value === undefined || value === null) return;
        if (Array.isArray(value)) parsed.searchParams.set(key, value.map((v) => String(v)).join(','));
        else parsed.searchParams.set(key, String(value));
      });
    }
    const headers = { Accept: 'application/json' };
    if (plat === 'amazon') headers['x-amz-access-token'] = token.accessToken;
    if (plat === 'jumia') headers.Authorization = `Bearer ${token.accessToken}`;
    if (plat === 'noon') {
      Object.assign(headers, token.headers || {});
      headers['X-Project'] = initialCreds.projectCode;
    }
    Object.assign(headers, options.headers || {});
    if (plat === 'noon') headers['X-Project'] = initialCreds.projectCode;
    let body = options.body;
    const isRawBody = typeof body === 'string'
      || body instanceof URLSearchParams
      || (typeof Buffer !== 'undefined' && Buffer.isBuffer(body));
    if (body !== undefined && body !== null && typeof body === 'object' && !isRawBody) {
      body = JSON.stringify(body);
      if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/json';
      }
    }
    const res = await platformFetch(LABELS[plat], parsed.toString(), {
      method: String(method || 'GET').toUpperCase(),
      headers,
      ...(body !== undefined && body !== null ? { body } : {}),
    });
    if (res.status === 401) tokenCache.delete(cacheKey);
    return res;
  };

  await acquireToken();

  const creds = plat === 'amazon'
    ? { sellingPartnerId: initialCreds.sellingPartnerId || null }
    : {};
  let extra = {};
  if (plat === 'amazon') {
    const resolved = opsService.resolveAmazonMarketplace({ country: ctry, mode: 'production' });
    extra = { marketplaceId: resolved.marketplaceId, region: resolved.region, host: ALLOWED_HOSTS.amazon };
  } else if (plat === 'noon') {
    extra = { projectCode: initialCreds.projectCode, baseUrl: NOON_BASE };
  } else {
    extra = { country: ctry, baseUrl: 'https://vendor-api.jumia.com' };
  }

  return { request, creds, extra, platform: plat, country: ctry };
}

function clearSessionCache() {
  tokenCache.clear();
}

module.exports = {
  NOON_USER_AGENT,
  NOON_BASE,
  ALLOWED_HOSTS,
  httpError,
  retryError,
  rejectedError,
  withConnectionLock,
  platformFetch,
  isRetryableStatus,
  exchangeAmazonToken,
  loginNoon,
  exchangeJumiaToken,
  openPlatformSession,
  clearSessionCache,
  listingError,
};

