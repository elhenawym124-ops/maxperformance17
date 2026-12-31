const opsService = require('./marketplaceHubOpsService');
const { assertSafeOutboundUrl } = require('../utils/safeOutboundUrl');
const {
  platformFetch,
  isRetryableStatus,
  withConnectionLock,
  exchangeAmazonToken,
  loginNoon,
  exchangeJumiaToken,
  openPlatformSession,
  httpError,
  retryError,
  rejectedError,
} = require('./marketplaceListingSession');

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

const NOON_BASE = 'https://noon-api-gateway.noon.partners';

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

async function verifyAmazon(country, creds) {
  const token = await exchangeAmazonToken(creds);
  const resolved = opsService.resolveAmazonMarketplace({ country, mode: 'production' });
  const res = await platformFetch('Amazon', 'https://sellingpartnerapi-eu.amazon.com/sellers/v1/marketplaceParticipations', {
    method: 'GET',
    headers: { 'x-amz-access-token': token.accessToken, Accept: 'application/json' },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (isRetryableStatus(res.status)) throw retryError('Amazon');
    if (res.status === 403) throw httpError(400, 'أمازون رفضت الوصول. راجع صلاحيات تطبيق SP-API وموافقة حساب البائع عليه.');
    throw rejectedError('Amazon');
  }
  const items = Array.isArray(json?.payload) ? json.payload : [];
  const participation = items.find(
    (item) => item?.marketplace?.id === resolved.marketplaceId && item?.participation?.isParticipating === true,
  );
  if (!participation) throw httpError(400, 'حساب أمازون هذا لا يبيع في البلد المحدد.');
  return {
    verified: true,
    accountName: participation.marketplace?.name || country,
    message: null,
  };
}

async function verifyNoon(creds) {
  const login = await loginNoon(creds);
  const whoRes = await platformFetch('Noon', `${NOON_BASE}/identity/v1/whoami`, {
    method: 'GET',
    headers: login.headers,
  });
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
  const token = await exchangeJumiaToken(creds);
  const accessToken = token.accessToken;
  const rotated = { ...creds, refreshToken: token.refreshToken };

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
  openPlatformSession,
};
