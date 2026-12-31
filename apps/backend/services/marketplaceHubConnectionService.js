const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const opsService = require('./marketplaceHubOpsService');
const { assertSafeOutboundUrl } = require('../utils/safeOutboundUrl');

const PLATFORM_FIELDS = {
  amazon: ['apiKey', 'apiSecret', 'refreshToken'],
  noon: ['keyId', 'privateKey', 'projectCode'],
  jumia: ['clientId', 'refreshToken'],
  shopify: ['storeUrl', 'apiSecret'],
  woocommerce: ['storeUrl', 'apiKey', 'apiSecret'],
  trendyol: ['apiKey', 'apiSecret'],
  zid: ['apiKey', 'apiSecret'],
  shein: ['apiKey', 'apiSecret'],
};

const NOON_USER_AGENT = 'MaxP-OmniSeller/1.0';
const NOON_BASE = 'https://noon-api-gateway.noon.partners';

const connectionLocks = new Map();

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function retryError(label) {
  return httpError(424, `تعذر الاتصال بمنصة ${label} مؤقتًا. حاول مرة أخرى.`);
}

function rejectedError(label) {
  return httpError(400, `بيانات اعتماد ${label} غير صحيحة أو منتهية الصلاحية.`);
}

function normalizePlatform(platform) {
  const plat = String(platform || '').trim().toLowerCase();
  if (!PLATFORM_FIELDS[plat]) throw httpError(400, 'منصة غير مدعومة');
  return plat;
}

function normalizeCountry(country) {
  const c = String(country || 'EGY').trim().toUpperCase();
  if (c === 'EG' || c === 'EGYPT') return 'EGY';
  if (c === 'SA') return 'KSA';
  if (c === 'AE') return 'UAE';
  return c || 'EGY';
}

function normalizeCredentials(platform, credentials) {
  const plat = normalizePlatform(platform);
  const fields = PLATFORM_FIELDS[plat];
  const input = credentials && typeof credentials === 'object' && !Array.isArray(credentials) ? credentials : {};
  const out = {};
  const missing = [];
  fields.forEach((field) => {
    let value = input[field];
    value = value === undefined || value === null ? '' : String(value).trim();
    if (field === 'privateKey' && value) value = value.replace(/\\n/g, '\n');
    if (!value) missing.push(field);
    else out[field] = value;
  });
  if (missing.length) {
    throw httpError(400, `الحقول التالية مطلوبة لمنصة ${plat.toUpperCase()}: ${missing.join(', ')}`);
  }
  if (plat === 'amazon') {
    const sellingPartnerId = input.sellingPartnerId;
    if (sellingPartnerId !== undefined && sellingPartnerId !== null) {
      const trimmed = String(sellingPartnerId).trim();
      if (trimmed) out.sellingPartnerId = trimmed;
    }
  }
  return out;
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

async function verifyAmazon(country, creds) {
  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: creds.refreshToken,
    client_id: creds.apiKey,
    client_secret: creds.apiSecret,
  });
  const tokenRes = await platformFetch('Amazon', 'https://api.amazon.com/auth/o2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', Accept: 'application/json' },
    body: params.toString(),
  });
  const tokenJson = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenJson.access_token) {
    if (isRetryableStatus(tokenRes.status)) throw retryError('Amazon');
    throw rejectedError('Amazon');
  }

  const resolved = opsService.resolveAmazonMarketplace({ country, mode: 'production' });
  const res = await platformFetch('Amazon', 'https://sellingpartnerapi-eu.amazon.com/sellers/v1/marketplaceParticipations', {
    method: 'GET',
    headers: { 'x-amz-access-token': tokenJson.access_token, Accept: 'application/json' },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (isRetryableStatus(res.status)) throw retryError('Amazon');
    if (res.status === 403) throw httpError(400, 'أمازون رفضت الوصول. راجع صلاحيات تطبيق SP-API وموافقة حساب البائع عليه.');
    throw rejectedError('Amazon');
  }

  const items = Array.isArray(json?.payload) ? json.payload : [];
  const participation = items.find(
    (item) =>
      item?.marketplace?.id === resolved.marketplaceId &&
      item?.participation?.isParticipating === true,
  );
  if (!participation) {
    throw httpError(400, 'حساب أمازون هذا لا يبيع في البلد المحدد.');
  }
  return {
    verified: true,
    accountName: participation.marketplace?.name || country,
    message: null,
  };
}

async function verifyNoon(creds) {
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

  const loginRes = await platformFetch('Noon', `${NOON_BASE}/identity/public/v1/api/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': NOON_USER_AGENT,
    },
    body: JSON.stringify({ token, default_project_code: creds.projectCode }),
  });
  const loginJson = await loginRes.json().catch(() => ({}));
  if (!loginRes.ok) {
    if (isRetryableStatus(loginRes.status)) throw retryError('Noon');
    throw rejectedError('Noon');
  }

  const rawCookies = typeof loginRes.headers.getSetCookie === 'function'
    ? loginRes.headers.getSetCookie()
    : (loginRes.headers.get('set-cookie') ? [loginRes.headers.get('set-cookie')] : []);
  const cookie = rawCookies
    .map((entry) => String(entry).split(';')[0].trim())
    .filter(Boolean)
    .join('; ');

  const headers = { Accept: 'application/json', 'User-Agent': NOON_USER_AGENT };
  if (cookie) headers.Cookie = cookie;
  if (loginJson?.access_token) headers.Authorization = `Bearer ${loginJson.access_token}`;

  const whoRes = await platformFetch('Noon', `${NOON_BASE}/identity/v1/whoami`, { method: 'GET', headers });
  const whoJson = await whoRes.json().catch(() => ({}));
  if (!whoRes.ok) {
    if (isRetryableStatus(whoRes.status)) throw retryError('Noon');
    throw rejectedError('Noon');
  }
  const who = whoJson?.data && typeof whoJson.data === 'object' ? whoJson.data : whoJson;
  return {
    verified: true,
    accountName: who?.username || who?.user_code || null,
    message: null,
  };
}

async function verifyJumia(country, creds) {
  if (normalizeCountry(country) !== 'EGY') {
    throw httpError(400, 'منصة Jumia متاحة حاليًا في مصر فقط.');
  }

  const tokenRes = await platformFetch('Jumia', 'https://vendor-api.jumia.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: creds.clientId,
      refresh_token: creds.refreshToken,
    }).toString(),
  });
  const tokenJson = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !(tokenJson.access_token || tokenJson.data?.access_token)) {
    if (isRetryableStatus(tokenRes.status)) throw retryError('Jumia');
    throw rejectedError('Jumia');
  }

  const tokenData = tokenJson.data && typeof tokenJson.data === 'object' ? tokenJson.data : tokenJson;
  const accessToken = tokenData.access_token || tokenJson.access_token;
  const nextRefresh = tokenData.refresh_token || tokenJson.refresh_token || creds.refreshToken;
  const rotated = { ...creds, refreshToken: nextRefresh };

  try {
    const shopsRes = await platformFetch('Jumia', 'https://vendor-api.jumia.com/shops', {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    const shopsJson = await shopsRes.json().catch(() => ({}));
    if (!shopsRes.ok) {
      const retryable = isRetryableStatus(shopsRes.status);
      return {
        verified: false,
        rejected: !retryable,
        accountName: null,
        message: retryable
          ? 'تم تجديد رمز Jumia لكن تعذر جلب المتاجر مؤقتًا. حاول مرة أخرى.'
          : 'تم تجديد رمز Jumia لكن المنصة رفضت طلب بيانات المتاجر.',
        credentials: rotated,
      };
    }
    const shops = Array.isArray(shopsJson)
      ? shopsJson
      : (Array.isArray(shopsJson?.data) ? shopsJson.data : []);
    const match = shops.find(
      (shop) =>
        Array.isArray(shop?.businessClients) &&
        shop.businessClients.some((client) => String(client?.countryCode || '').toUpperCase() === 'EG'),
    );
    if (!match) {
      return {
        verified: false,
        rejected: false,
        accountName: null,
        message: 'لا يوجد متجر Jumia مرتبط بمصر في هذا الحساب.',
        credentials: rotated,
      };
    }
    return { verified: true, accountName: match.name || 'Jumia', message: null, credentials: rotated };
  } catch (err) {
    return {
      verified: false,
      rejected: false,
      accountName: null,
      message: err?.message || 'تعذر الاتصال بمنصة Jumia مؤقتًا. حاول مرة أخرى.',
      credentials: rotated,
    };
  }
}

async function verifyShopify(creds) {
  const host = String(creds.storeUrl || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(host)) {
    throw httpError(400, 'نطاق متجر Shopify غير صالح. يجب أن يكون بصيغة your-store.myshopify.com');
  }
  const res = await platformFetch('Shopify', `https://${host}/admin/api/2024-10/shop.json`, {
    method: 'GET',
    headers: { 'X-Shopify-Access-Token': creds.apiSecret, Accept: 'application/json' },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (isRetryableStatus(res.status)) throw retryError('Shopify');
    throw rejectedError('Shopify');
  }
  return {
    verified: true,
    accountName: json?.shop?.name || host,
    message: null,
    currency: json?.shop?.currency || 'USD',
  };
}

async function verifyWooCommerce(creds) {
  await assertSafeOutboundUrl(creds.storeUrl);
  const cleanUrl = String(creds.storeUrl || '').trim().replace(/\/+$/, '');
  const basicAuth = Buffer.from(`${creds.apiKey}:${creds.apiSecret}`).toString('base64');
  const res = await platformFetch('WooCommerce', `${cleanUrl}/wp-json/wc/v3/system_status`, {
    method: 'GET',
    headers: { Authorization: `Basic ${basicAuth}`, Accept: 'application/json' },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (isRetryableStatus(res.status)) throw retryError('WooCommerce');
    throw rejectedError('WooCommerce');
  }
  return {
    verified: true,
    accountName: json?.environment?.site_url || cleanUrl,
    message: null,
    currency: json?.settings?.currency || 'USD',
  };
}

async function verifyCredentials({ platform, country = 'EGY', credentials } = {}) {
  const plat = normalizePlatform(platform);
  const ctry = normalizeCountry(country);
  const creds = normalizeCredentials(plat, credentials);

  let result;
  if (plat === 'amazon') result = await verifyAmazon(ctry, creds);
  else if (plat === 'noon') result = await verifyNoon(creds);
  else if (plat === 'jumia') result = await verifyJumia(ctry, creds);
  else if (plat === 'shopify') result = await verifyShopify(creds);
  else if (plat === 'woocommerce') result = await verifyWooCommerce(creds);
  else {
    result = {
      verified: false,
      accountName: null,
      message: `التحقق الآلي غير متاح حاليًا لمنصة ${plat.toUpperCase()}. تم حفظ البيانات بدون تحقق.`,
    };
  }

  const out = {
    verified: !!result.verified,
    accountName: result.accountName || null,
    message: result.message || null,
    credentials: result.credentials || creds,
  };
  if (result.rejected) out.rejected = true;
  if (result.currency) out.currency = result.currency;
  return out;
}

function toPublicData(row, accountName = null, message = null) {
  return {
    id: row.id,
    platform: row.platform,
    country: row.country,
    storeName: row.storeName ?? null,
    status: row.status,
    authMode: row.authMode,
    updatedAt: row.updatedAt,
    accountName: accountName ?? null,
    message: message ?? null,
  };
}

function withConnectionLock(key, fn) {
  const previous = connectionLocks.get(key) || Promise.resolve();
  const run = previous.catch(() => {}).then(fn);
  connectionLocks.set(key, run);
  return run.finally(() => {
    if (connectionLocks.get(key) === run) connectionLocks.delete(key);
  });
}

async function saveVerifiedConnection({
  companyId,
  platform,
  country = 'EGY',
  storeName,
  authMode = 'API_KEY',
  credentials,
  prisma,
}) {
  const plat = normalizePlatform(platform);
  const ctry = normalizeCountry(country);
  const normalized = normalizeCredentials(plat, credentials);
  const lockKey = `${String(companyId || 'default')}|${plat}|${ctry}`;

  return withConnectionLock(lockKey, async () => {
    const result = await verifyCredentials({ platform: plat, country: ctry, credentials: normalized });
    const toSave = plat === 'jumia' && result.credentials ? result.credentials : normalized;
    const saved = await opsService.saveConnection({
      companyId,
      platform: plat,
      country: ctry,
      storeName,
      authMode,
      credentials: toSave,
      verified: !!result.verified,
    }, prisma);
    return toPublicData(saved, result.accountName, result.message);
  });
}

async function verifySavedConnection(companyId, platform, country = 'EGY', prisma) {
  const plat = normalizePlatform(platform);
  const ctry = normalizeCountry(country);
  const lockKey = `${String(companyId || 'default')}|${plat}|${ctry}`;

  return withConnectionLock(lockKey, async () => {
    const row = await opsService.getConnectionRecord(companyId, plat, ctry, prisma);
    if (!row) throw httpError(404, 'لا يوجد اتصال محفوظ لهذه المنصة وهذا البلد.');

    let creds = opsService.decryptConfig(row.encryptedConfig || '');
    if (plat === 'amazon' && row.authMode === 'SP_API_OAUTH') {
      const envClientId = String(process.env.AMAZON_SP_API_CLIENT_ID || '').trim();
      const envSecret = String(process.env.AMAZON_SP_API_CLIENT_SECRET || '').trim();
      if (envClientId && envSecret && creds.apiKey === envClientId) {
        creds = { ...creds, apiSecret: envSecret };
      }
    }

    let result;
    try {
      result = await verifyCredentials({ platform: plat, country: ctry, credentials: creds });
    } catch (err) {
      if (err.statusCode === 400) {
        const updated = await opsService.updateConnectionRecord(companyId, plat, ctry, { status: 'ERROR' }, prisma);
        return toPublicData(updated || { ...row, status: 'ERROR' }, null, err.message);
      }
      return toPublicData(row, null, err.message);
    }

    const data = {};
    if (plat === 'jumia' && result.credentials) {
      data.encryptedConfig = opsService.encryptConfig(result.credentials);
    }
    if (result.verified) {
      data.status = 'CONNECTED';
      data.lastSyncAt = new Date();
    } else if (result.rejected) {
      data.status = 'ERROR';
    }

    let updated = row;
    if (Object.keys(data).length) {
      updated = (await opsService.updateConnectionRecord(companyId, plat, ctry, data, prisma)) || { ...row, ...data };
    }
    return toPublicData(updated, result.accountName, result.message);
  });
}

module.exports = {
  PLATFORM_FIELDS,
  normalizePlatform,
  normalizeCountry,
  normalizeCredentials,
  verifyCredentials,
  saveVerifiedConnection,
  verifySavedConnection,
};
