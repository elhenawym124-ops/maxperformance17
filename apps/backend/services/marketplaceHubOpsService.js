const crypto = require('crypto');
const listingRules = require('./marketplaceListingRules');

let sharedDbModule = null;
function safeGetPrisma() {
  if (!sharedDbModule) {
    try {
      sharedDbModule = require('./sharedDatabase');
    } catch {
      return null;
    }
  }
  try {
    return sharedDbModule.getSharedPrismaClient ? sharedDbModule.getSharedPrismaClient() : null;
  } catch {
    return null;
  }
}

const VENDORS_DIRECTORY = [
  { id: 'v-eg-1', country: 'EGY', category: 'Wholesalers', name: 'مجمع العتبة والموسكي للأدوات المنزلية', city: 'القاهرة', notes: 'جملة مستلزمات المطبخ والمنزل', verified: true },
  { id: 'v-eg-2', country: 'EGY', category: 'Mobile Accessories', name: 'مركز عبدالعزيز لإكسسوارات الموبايل', city: 'القاهرة', notes: 'جرابات، شواحن، وسماعات جملة', verified: true },
  { id: 'v-eg-3', country: 'EGY', category: 'Special Products', name: 'منطقة العاشر من رمضان الصناعية', city: 'الشرقية', notes: 'توريد مصانع مباشرة ومستلزمات تغليف', verified: true },
  { id: 'v-sa-1', country: 'KSA', category: 'Wholesalers', name: 'أسواق الجملة بالبطحاء', city: 'الرياض', notes: 'إلكترونيات ومنتجات منزلية بالجملة', verified: true },
  { id: 'v-sa-2', country: 'KSA', category: 'Retailers', name: 'موزعو الإلكترونيات — جدة', city: 'جدة', notes: 'تجهيز شحنات FBA و FBN', verified: true },
  { id: 'v-ae-1', country: 'UAE', category: 'Wholesalers', name: 'سوق التنين (Dragon Mart Wholesale)', city: 'دبي', notes: 'استيراد مباشر وتجارة جملة', verified: true },
];

const VENDOR_CATEGORIES = [
  'Mobile Accessories',
  'Retailers',
  'Special Products',
  'Telegram Suppliers',
  'Wholesalers',
];

const memoryConnections = new Map();

const AMAZON_MARKETPLACES = {
  EGY: { region: 'eu', marketplaceId: 'ARBP9OOSHTCHU' },
  KSA: { region: 'eu', marketplaceId: 'A17E79C6D8DWNP' },
  UAE: { region: 'eu', marketplaceId: 'A2V65YY00OI03U' },
};
const AMAZON_MARKETPLACE_BY_REGION = { na: 'ATVPDKIKX0DER', eu: 'ARBP9OOSHTCHU', fe: 'A1VC38T7YXB528' };
const DEFAULT_STOCK_DISTRIBUTION_RULES = { safetyBuffer: 2, channelShares: {} };
const STOCK_DISTRIBUTION_RULES_CATEGORY = 'STOCK_DISTRIBUTION_RULES';

const LEGACY_MARKETPLACE_HUB_KEY = 'maxp-marketplace-hub-local-key';

function deriveAesKey() {
  const secretSeed = process.env.JWT_SECRET || process.env.ENCRYPTION_KEY;
  if (!secretSeed) {
    throw new Error('JWT_SECRET is not configured');
  }
  return crypto.createHash('sha256').update(secretSeed).digest();
}

function deriveLegacyAesKey() {
  return crypto.createHash('sha256').update(LEGACY_MARKETPLACE_HUB_KEY).digest();
}

function encryptConfig(obj) {
  const key = deriveAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(obj || {});
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptConfig(payload) {
  if (!payload || typeof payload !== 'string') return {};
  const parts = payload.split(':');
  if (parts.length !== 3) return {};
  const [ivHex, tagHex, encHex] = parts;

  const tryDecrypt = (key) => {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const plain = Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
    return JSON.parse(plain);
  };

  try {
    return tryDecrypt(deriveAesKey());
  } catch {
    return tryDecrypt(deriveLegacyAesKey());
  }
}

function oauthStateSecret() {
  const secret = process.env.JWT_SECRET || process.env.ENCRYPTION_KEY;
  if (!secret) throw new Error('JWT_SECRET is not configured');
  return secret;
}

function signOAuthState(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', oauthStateSecret()).update(body).digest('base64url');
  return `${body}.${signature}`;
}

function verifyOAuthState(state) {
  const [body, signature, extra] = String(state || '').split('.');
  if (!body || !signature || extra) throw new Error('Invalid OAuth state');
  const expected = crypto.createHmac('sha256', oauthStateSecret()).update(body).digest('base64url');
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) {
    throw new Error('Invalid OAuth state');
  }
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (!payload.exp || Number(payload.exp) < Date.now()) throw new Error('Expired OAuth state');
  return payload;
}

function resolveAmazonMarketplace({ country = 'EGY', region = 'na', mode = 'production' } = {}) {
  const countryConfig = AMAZON_MARKETPLACES[String(country || '').toUpperCase()];
  if (String(mode).toLowerCase() === 'production' && countryConfig) return countryConfig;
  const normalizedRegion = ['na', 'eu', 'fe'].includes(String(region).toLowerCase())
    ? String(region).toLowerCase()
    : 'na';
  return { region: normalizedRegion, marketplaceId: AMAZON_MARKETPLACE_BY_REGION[normalizedRegion] };
}

function normalizeStockDistributionRules(payload = {}) {
  return {
    safetyBuffer: Math.max(0, Math.floor(Number(payload.safetyBuffer ?? 2))),
    channelShares: payload.channelShares && typeof payload.channelShares === 'object' ? payload.channelShares : {},
  };
}

function getVendors({ country = 'EGY', category = '', search = '' }) {
  const c = String(country || 'EGY').toUpperCase();
  const cat = String(category || '').trim();
  const q = String(search || '').trim().toLowerCase();
  const countryVendors = VENDORS_DIRECTORY.filter((v) => v.country === c);

  return {
    categories: VENDOR_CATEGORIES.filter((name) => countryVendors.some((v) => v.category === name)),
    vendors: countryVendors.filter((v) => {
      if (cat && v.category !== cat) return false;
      if (q && !v.name.toLowerCase().includes(q) && !v.notes.toLowerCase().includes(q)) return false;
      return true;
    }),
  };
}

const CSV_FIELD_ALIASES = {
  sku: ['sku', 'seller-sku', 'partnersku', 'partner_sku', 'sellersku'],
  title: ['title', 'name', 'product-name', 'item-name'],
  price: ['price', 'item-price', 'sale_price'],
  stock: ['quantity', 'stock', 'qty'],
  barcode: ['barcode', 'ean', 'gtin', 'upc'],
};
const CSV_MAX_ROWS = 500;

function detectCsvDelimiter(headerLine) {
  if (headerLine.includes('\t')) return '\t';
  if (headerLine.includes(';')) return ';';
  return ',';
}

function parseCsvRecords(text, delimiter) {
  const records = [];
  let record = [];
  let field = '';
  let inQuotes = false;
  let index = 0;
  while (index < text.length) {
    const ch = text[index];
    if (inQuotes) {
      if (ch === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      field += ch;
      index += 1;
      continue;
    }
    if (ch === '"' && field.length === 0) {
      inQuotes = true;
      index += 1;
      continue;
    }
    if (ch === delimiter) {
      record.push(field);
      field = '';
      index += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[index + 1] === '\n') index += 1;
      record.push(field);
      field = '';
      records.push(record);
      record = [];
      index += 1;
      continue;
    }
    field += ch;
    index += 1;
  }
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}

function parseCsvNumber(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text) return null;
  const num = Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text) ? text.replace(/,/g, '') : text);
  return Number.isFinite(num) ? num : null;
}

function parseMarketplaceCsv({ platform = 'amazon', csvText = '' }) {
  const raw = String(csvText || '').replace(/^\uFEFF/, '').trim();
  if (!raw) {
    const err = new Error('محتوى الملف فارغ');
    err.statusCode = 400;
    throw err;
  }

  const firstLine = raw.split(/\r?\n/, 1)[0] || '';
  const delimiter = detectCsvDelimiter(firstLine);
  const records = parseCsvRecords(raw, delimiter).filter((cells) =>
    cells.some((cell) => String(cell).trim().length > 0),
  );
  if (records.length < 2) {
    const err = new Error('الملف يجب أن يحتوي على صف العناوين وصف بيانات واحد على الأقل');
    err.statusCode = 400;
    throw err;
  }

  const headers = records[0].map((h) => String(h).replace(/^\uFEFF/, '').trim());
  const normalizedHeaders = headers.map((h) => h.toLowerCase());
  const fieldIndex = {};
  for (const [field, aliases] of Object.entries(CSV_FIELD_ALIASES)) {
    fieldIndex[field] = normalizedHeaders.findIndex((h) => aliases.includes(h));
  }

  const dataRecords = records.slice(1);
  const totalRowsParsed = dataRecords.length;
  const previewRows = dataRecords.slice(0, CSV_MAX_ROWS).map((cols, idx) => {
    const record = {};
    headers.forEach((h, i) => {
      record[h] = cols[i] ?? '';
    });
    const readField = (field) => (fieldIndex[field] >= 0 ? String(cols[fieldIndex[field]] ?? '').trim() : '');
    return {
      rowNumber: idx + 1,
      sku: readField('sku'),
      title: readField('title'),
      price: fieldIndex.price >= 0 ? parseCsvNumber(cols[fieldIndex.price]) : null,
      stock: fieldIndex.stock >= 0 ? parseCsvNumber(cols[fieldIndex.stock]) : null,
      barcode: readField('barcode'),
      raw: record,
    };
  });

  return {
    platform,
    totalRowsParsed,
    headers,
    truncated: totalRowsParsed > CSV_MAX_ROWS,
    previewRows,
  };
}

function extractSafeConnectionSummary(row) {
  if (!row || typeof row !== 'object') return null;
  let creds = {};
  if (row.encryptedConfig) {
    try {
      creds = decryptConfig(row.encryptedConfig) || {};
    } catch {
      creds = {};
    }
  }
  const platform = String(row.platform || '').trim().toLowerCase();
  const country = String(row.country || 'EGY').trim().toUpperCase();
  const sellerId = creds.sellingPartnerId ? String(creds.sellingPartnerId).trim() : null;
  const projectCode = creds.projectCode ? String(creds.projectCode).trim() : null;
  const storeUrl = creds.storeUrl ? String(creds.storeUrl).trim() : null;
  const storeName = row.storeName ? String(row.storeName).trim() : null;
  const accountLabel =
    storeName
    || (sellerId ? `${platform.toUpperCase()} (${sellerId})` : null)
    || projectCode
    || storeUrl
    || null;
  return {
    id: row.id || null,
    platform,
    country,
    storeName,
    sellerId,
    projectCode,
    storeUrl,
    accountLabel,
    status: row.status || 'DISCONNECTED',
    authMode: row.authMode || null,
    lastSyncAt: row.lastSyncAt || null,
    updatedAt: row.updatedAt || null,
    connected: String(row.status || '').toUpperCase() === 'CONNECTED',
  };
}

async function listChannelAccountSummaries(companyId, filters = {}, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const plat = filters?.platform ? String(filters.platform).trim().toLowerCase() : null;
  const ctry = filters?.country ? String(filters.country).trim().toUpperCase() : null;
  let rows = [];
  if (prisma?.marketplaceChannelConnection?.findMany) {
    const where = { companyId: key };
    if (plat) where.platform = plat;
    if (ctry) where.country = ctry;
    rows = await prisma.marketplaceChannelConnection.findMany({
      where,
      select: {
        id: true,
        platform: true,
        country: true,
        storeName: true,
        status: true,
        authMode: true,
        encryptedConfig: true,
        lastSyncAt: true,
        updatedAt: true,
      },
    });
  } else if (!prisma) {
    rows = (memoryConnections.get(key) || []).filter((item) => {
      if (plat && String(item.platform || '').toLowerCase() !== plat) return false;
      if (ctry && String(item.country || '').toUpperCase() !== ctry) return false;
      return true;
    });
  }
  return rows.map(extractSafeConnectionSummary).filter(Boolean);
}

async function getChannelAccountSummary(companyId, { platform, country = 'EGY' } = {}, prisma = safeGetPrisma()) {
  const plat = String(platform || '').trim().toLowerCase();
  const ctry = String(country || 'EGY').trim().toUpperCase();
  if (!plat) return null;
  let row = null;
  if (prisma?.marketplaceChannelConnection?.findFirst) {
    row = await getConnectionRecord(companyId, plat, ctry, prisma);
  } else if (!prisma) {
    row = await getConnectionRecord(companyId, plat, ctry, null);
  }
  if (!row) {
    return {
      id: null,
      platform: plat,
      country: ctry,
      storeName: null,
      sellerId: null,
      projectCode: null,
      storeUrl: null,
      accountLabel: null,
      status: 'DISCONNECTED',
      authMode: null,
      lastSyncAt: null,
      updatedAt: null,
      connected: false,
    };
  }
  return extractSafeConnectionSummary(row);
}

async function listConnections(companyId, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  if (prisma?.marketplaceChannelConnection?.findMany) {
    const rows = await prisma.marketplaceChannelConnection.findMany({
      where: { companyId: key },
      select: {
        id: true,
        platform: true,
        country: true,
        storeName: true,
        status: true,
        authMode: true,
        lastSyncAt: true,
        updatedAt: true,
      },
    });
    return rows;
  }
  return (memoryConnections.get(key) || []).map(({ encryptedConfig: _omit, ...safe }) => safe);
}

async function getSavedConnectionCredentials(companyId, platform, country, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const plat = String(platform || 'amazon').toLowerCase();
  const ctry = String(country || 'EGY').toUpperCase();
  if (prisma?.marketplaceChannelConnection?.findFirst) {
    const row = await prisma.marketplaceChannelConnection.findFirst({
      where: { companyId: key, platform: plat, country: ctry },
    });
    return row?.encryptedConfig ? decryptConfig(row.encryptedConfig) : null;
  }
  const found = (memoryConnections.get(key) || []).find(
    (item) => item.platform === plat && (item.country === ctry || !country)
  );
  return found?.encryptedConfig ? decryptConfig(found.encryptedConfig) : null;
}

async function getConnectionRecord(companyId, platform, country = 'EGY', prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const plat = String(platform || '').toLowerCase();
  const ctry = String(country || 'EGY').toUpperCase();
  if (prisma?.marketplaceChannelConnection?.findFirst) {
    return prisma.marketplaceChannelConnection.findFirst({
      where: { companyId: key, platform: plat, country: ctry },
    });
  }
  const found = (memoryConnections.get(key) || []).find(
    (item) => item.platform === plat && item.country === ctry,
  );
  return found ? { ...found } : null;
}

async function updateConnectionRecord(companyId, platform, country = 'EGY', data = {}, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const plat = String(platform || '').toLowerCase();
  const ctry = String(country || 'EGY').toUpperCase();
  if (prisma?.marketplaceChannelConnection?.update) {
    return prisma.marketplaceChannelConnection.update({
      where: { companyId_platform_country: { companyId: key, platform: plat, country: ctry } },
      data,
      select: { id: true, platform: true, country: true, storeName: true, status: true, authMode: true, updatedAt: true },
    });
  }
  const list = memoryConnections.get(key) || [];
  const idx = list.findIndex((item) => item.platform === plat && item.country === ctry);
  if (idx < 0) return null;
  const next = { ...list[idx], ...data, updatedAt: new Date().toISOString() };
  list[idx] = next;
  memoryConnections.set(key, list);
  return { ...next };
}

const SUPPORTED_PLATFORMS = ['amazon', 'noon', 'jumia', 'trendyol', 'shopify', 'zid', 'woocommerce', 'shein'];

async function saveConnection({ companyId, platform, country = 'EGY', storeName, authMode = 'API_KEY', credentials, verified = false }, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const plat = String(platform || '').toLowerCase();
  const ctry = String(country || 'EGY').toUpperCase();
  if (!SUPPORTED_PLATFORMS.includes(plat)) {
    const err = new Error('منصة غير مدعومة');
    err.statusCode = 400;
    throw err;
  }

  const encryptedConfig = encryptConfig(credentials || {});
  const status = credentials && Object.keys(credentials).length > 0
    ? (verified ? 'CONNECTED' : 'CONFIGURED')
    : 'PENDING_OAUTH';
  const syncAt = verified ? new Date() : null;

  if (prisma?.marketplaceChannelConnection?.upsert) {
    return prisma.marketplaceChannelConnection.upsert({
      where: { companyId_platform_country: { companyId: key, platform: plat, country: ctry } },
      update: { storeName: storeName || null, authMode, encryptedConfig, status, lastSyncAt: syncAt },
      create: { companyId: key, platform: plat, country: ctry, storeName: storeName || null, authMode, encryptedConfig, status, lastSyncAt: syncAt },
      select: { id: true, platform: true, country: true, storeName: true, status: true, authMode: true, updatedAt: true },
    });
  }

  const list = memoryConnections.get(key) || [];
  const next = {
    id: `conn-${plat}-${ctry}`,
    platform: plat,
    country: ctry,
    storeName: storeName || `${plat.toUpperCase()} (${ctry})`,
    status,
    authMode,
    encryptedConfig,
    lastSyncAt: syncAt ? syncAt.toISOString() : null,
    updatedAt: new Date().toISOString(),
  };
  const idx = list.findIndex((item) => item.platform === plat && item.country === ctry);
  if (idx >= 0) list[idx] = next;
  else list.push(next);
  memoryConnections.set(key, list);
  const { encryptedConfig: _omit, ...safeNext } = next;
  return safeNext;
}

async function removeConnection(companyId, platform, country = 'EGY', prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const plat = String(platform || '').toLowerCase();
  const ctry = String(country || 'EGY').toUpperCase();

  if (prisma?.marketplaceChannelConnection?.deleteMany) {
    await prisma.marketplaceChannelConnection.deleteMany({
      where: { companyId: key, platform: plat, country: ctry },
    });
    return { removed: true };
  }

  const list = (memoryConnections.get(key) || []).filter((item) => !(item.platform === plat && item.country === ctry));
  memoryConnections.set(key, list);
  return { removed: true };
}

function buildAmazonOAuthConsentUrl(country = 'EGY', appId = process.env.AMAZON_SP_API_APP_ID, context = {}) {
  const domains = { EGY: 'sellercentral.amazon.eg', KSA: 'sellercentral.amazon.sa', UAE: 'sellercentral.amazon.ae' };
  const normalizedCountry = String(country || 'EGY').toUpperCase();
  const host = domains[normalizedCountry] || domains.EGY;
  if (!appId) {
    return {
      ready: false,
      reason: 'يتطلب وجود حساب Amazon Seller Central + تسجيل تطبيق SP-API App ID أولاً',
      sellerSignupUrl: `https://${host.replace('sellercentral.', 'sell.')}`,
      developerRegisterUrl: `https://${host}/developer/register`,
    };
  }
  const state = signOAuthState({
    country: normalizedCountry,
    companyId: String(context.companyId || ''),
    userId: String(context.userId || ''),
    nonce: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + 10 * 60 * 1000,
  });
  const betaSuffix = process.env.AMAZON_SP_API_APP_PUBLISHED === 'true' ? '' : '&version=beta';
  return {
    ready: true,
    oauthUrl: `https://${host}/apps/authorize/consent?application_id=${encodeURIComponent(appId)}&state=${state}${betaSuffix}`,
  };
}

async function fetchAmazonOrders({ clientId, clientSecret, refreshToken, region = 'na', mode = 'sandbox', dateRangeDays = 30, country }) {
  const cleanId = String(clientId || '').trim();
  const cleanSecret = String(clientSecret || '').trim();
  const cleanToken = String(refreshToken || '').trim();
  if (!cleanId || !cleanSecret || !cleanToken) {
    const err = new Error('Client ID و Client Secret و Refresh Token مطلوبة');
    err.statusCode = 400;
    throw err;
  }

  const resolved = resolveAmazonMarketplace({ country, region, mode });
  const normalizedRegion = resolved.region;
  const marketplaceId = resolved.marketplaceId;

  const tokenParams = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: cleanToken,
    client_id: cleanId,
    client_secret: cleanSecret,
  });

  let lwaRes;
  try {
    lwaRes = await fetch('https://api.amazon.com/auth/o2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: tokenParams.toString(),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
  } catch {
    const err = new Error('تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.');
    err.statusCode = 424;
    throw err;
  }
  const lwaJson = await lwaRes.json().catch(() => ({}));
  if (!lwaRes.ok || !lwaJson.access_token) {
    const temporary = lwaRes.status === 429 || lwaRes.status >= 500;
    const err = new Error(
      temporary
        ? 'تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.'
        : 'فشل مصادقة Amazon LWA: بيانات الاعتماد غير صحيحة',
    );
    err.statusCode = temporary ? 424 : 400;
    throw err;
  }

  const hostPrefix = mode === 'production' ? 'sellingpartnerapi' : 'sandbox.sellingpartnerapi';
  const createdAfter = mode === 'production'
    ? new Date(Date.now() - Math.max(1, Number(dateRangeDays || 30)) * 86400000).toISOString()
    : 'TEST_CASE_200';
  const baseUrl = `https://${hostPrefix}-${normalizedRegion}.amazon.com/orders/v0/orders`;
  const maxPages = mode === 'production' ? 10 : 1;
  const orders = [];
  let nextToken = '';
  let truncated = false;

  for (let page = 1; page <= maxPages; page++) {
    const query = new URLSearchParams({ MarketplaceIds: marketplaceId });
    if (page === 1) query.set('CreatedAfter', createdAfter);
    if (nextToken) query.set('NextToken', nextToken);

    let spRes;
    try {
      spRes = await fetch(`${baseUrl}?${query.toString()}`, {
        method: 'GET',
        headers: {
          'x-amz-access-token': lwaJson.access_token,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      });
    } catch {
      if (page > 1) {
        truncated = true;
        break;
      }
      const err = new Error('تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.');
      err.statusCode = 424;
      throw err;
    }

    const spJson = await spRes.json().catch(() => ({}));
    if (!spRes.ok) {
      if (page > 1) {
        truncated = true;
        break;
      }
      if (spRes.status === 429 || spRes.status >= 500) {
        const err = new Error('تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.');
        err.statusCode = 424;
        throw err;
      }
      const errMsg = spJson?.errors?.[0]?.message || `SP-API HTTP ${spRes.status}`;
      const err = new Error(`فشل استدعاء SP-API: ${errMsg}`);
      err.statusCode = 400;
      throw err;
    }

    const pageOrders = spJson?.payload?.Orders;
    if (Array.isArray(pageOrders)) orders.push(...pageOrders);
    const token = spJson?.payload?.NextToken;
    if (!token) break;
    if (mode !== 'production') break;
    if (page === maxPages) {
      truncated = true;
      break;
    }
    nextToken = token;
  }

  return {
    region: normalizedRegion,
    marketplaceId,
    mode,
    tokenExpiresIn: lwaJson.expires_in,
    orders,
    truncated,
  };
}

async function testAmazonSandbox({ clientId, clientSecret, refreshToken, region = 'na' }) {
  const res = await fetchAmazonOrders({ clientId, clientSecret, refreshToken, region, mode: 'sandbox' });
  return {
    connected: true,
    region: res.region,
    marketplaceId: res.marketplaceId,
    tokenExpiresIn: res.tokenExpiresIn,
    ordersCount: res.orders.length,
    sampleOrders: res.orders.slice(0, 5),
  };
}

function aggregateOrdersToAnalytics(orders, { region, marketplaceId, mode, country, dateRange, truncated = false } = {}) {
  const list = Array.isArray(orders) ? orders : [];
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

  let totalRevenue = 0;
  let unshippedCount = 0;
  let shippedCount = 0;
  let canceledCount = 0;
  let pendingCount = 0;
  let activeOrdersCount = 0;
  let itemsOrdered = 0;
  const currency = list[0]?.OrderTotal?.CurrencyCode || (country === 'KSA' ? 'SAR' : country === 'UAE' ? 'AED' : 'EGP');
  const channelMap = new Map();

  const sales = list.map((o) => {
    const status = String(o?.OrderStatus || '');
    const lower = status.toLowerCase();
    const isCanceled = lower === 'canceled' || lower === 'cancelled';
    const amount = Number(o?.OrderTotal?.Amount || 0);
    const items = Number(o?.NumberOfItemsShipped || 0) + Number(o?.NumberOfItemsUnshipped || 0);

    if (isCanceled) {
      canceledCount += 1;
    } else {
      activeOrdersCount += 1;
      totalRevenue += amount;
      itemsOrdered += items;
      if (lower === 'shipped') shippedCount += 1;
      else if (lower === 'unshipped' || lower === 'partiallyshipped') unshippedCount += 1;
      else if (lower === 'pending') pendingCount += 1;

      const ch = `${o?.SalesChannel || 'Amazon'} · ${o?.FulfillmentChannel || 'MFN'}`;
      const prev = channelMap.get(ch) || { channel: ch, ordersCount: 0, units: 0, revenue: 0 };
      prev.ordersCount += 1;
      prev.units += items;
      prev.revenue = round2(prev.revenue + amount);
      channelMap.set(ch, prev);
    }

    return {
      orderId: o.AmazonOrderId,
      purchaseDate: o.PurchaseDate,
      status: o.OrderStatus,
      fulfillmentChannel: o.FulfillmentChannel,
      salesChannel: o.SalesChannel,
      amount: round2(amount),
      currency: o?.OrderTotal?.CurrencyCode || currency,
      itemsCount: items,
    };
  });

  const gross = round2(totalRevenue);
  const estimatedCommission = round2(gross * 0.13);
  const estimatedShipping = round2(activeOrdersCount * (currency === 'USD' ? 3.5 : 45));
  const netPayout = round2(Math.max(0, gross - estimatedCommission - estimatedShipping));

  return {
    connected: true,
    mode,
    region,
    marketplaceId,
    country,
    dateRange,
    currency,
    truncated: !!truncated,
    overview: {
      totalOrders: list.length,
      totalRevenue: gross,
      itemsOrdered,
      unshippedCount,
      shippedCount,
      canceledCount,
      pendingCount,
      averageOrderValue: activeOrdersCount > 0 ? round2(gross / activeOrdersCount) : 0,
    },
    sales,
    productsPerformance: Array.from(channelMap.values()),
    payments: {
      grossSales: gross,
      estimatedCommission,
      estimatedShipping,
      netPayout,
    },
  };
}

async function getChannelAnalytics({ companyId, country = 'EGY', dateRange = '30d', credentials, region = 'na', mode = 'production' }, prisma = safeGetPrisma()) {
  const normalizedCountry = String(country || 'EGY').toUpperCase();
  let activeCreds = credentials;
  let usedSavedCredentials = false;
  if (!activeCreds || !activeCreds.apiKey || !activeCreds.apiSecret || !activeCreds.refreshToken) {
    const saved = await getSavedConnectionCredentials(companyId, 'amazon', normalizedCountry, prisma);
    if (saved?.apiKey && saved?.apiSecret && saved?.refreshToken) {
      activeCreds = saved;
      usedSavedCredentials = true;
    }
  }
  if (usedSavedCredentials && activeCreds) {
    const envClientId = String(process.env.AMAZON_SP_API_CLIENT_ID || '').trim();
    const envSecret = String(process.env.AMAZON_SP_API_CLIENT_SECRET || '').trim();
    if (envClientId && envSecret && activeCreds.apiKey === envClientId) {
      activeCreds = { ...activeCreds, apiSecret: envSecret };
    }
  }

  if (!activeCreds || !activeCreds.apiKey || !activeCreds.apiSecret || !activeCreds.refreshToken) {
    return {
      connected: false,
      country: normalizedCountry,
      dateRange,
      overview: null,
      sales: [],
      productsPerformance: [],
      payments: null,
    };
  }

  const daysMap = { '1d': 1, '7d': 7, '15d': 15, '30d': 30, '60d': 60 };
  const fetched = await fetchAmazonOrders({
    clientId: activeCreds.apiKey,
    clientSecret: activeCreds.apiSecret,
    refreshToken: activeCreds.refreshToken,
    region,
    mode,
    dateRangeDays: daysMap[dateRange] || 30,
    country: normalizedCountry,
  });

  if (usedSavedCredentials && prisma?.marketplaceChannelConnection?.updateMany) {
    await prisma.marketplaceChannelConnection.updateMany({
      where: { companyId, platform: 'amazon', country: normalizedCountry },
      data: { status: 'CONNECTED', lastSyncAt: new Date() },
    }).catch(() => null);
  }

  return aggregateOrdersToAnalytics(fetched.orders, {
    region: fetched.region,
    marketplaceId: fetched.marketplaceId,
    mode: fetched.mode,
    country: normalizedCountry,
    dateRange,
    truncated: fetched.truncated,
  });
}

async function exchangeAmazonOAuthCode({ companyId, code, sellingPartnerId, country = 'EGY', clientId, clientSecret, state, userId = '' }, prisma = safeGetPrisma()) {
  let oauthState;
  try {
    oauthState = verifyOAuthState(state);
  } catch {
    const err = new Error('جلسة ربط أمازون غير صالحة أو منتهية. ابدأ الربط من جديد.');
    err.statusCode = 400;
    throw err;
  }
  if (String(oauthState.companyId || '') !== String(companyId || '')) {
    const err = new Error('جلسة ربط أمازون لا تخص هذه الشركة');
    err.statusCode = 400;
    throw err;
  }
  if (oauthState.userId && String(oauthState.userId) !== String(userId || '')) {
    const err = new Error('جلسة ربط أمازون لا تخص هذا المستخدم');
    err.statusCode = 400;
    throw err;
  }
  const oauthCountry = String(oauthState.country || country || 'EGY').toUpperCase();
  const authCode = String(code || '').trim();
  const activeClientId = String(clientId || process.env.AMAZON_SP_API_CLIENT_ID || '').trim();
  const activeClientSecret = String(clientSecret || process.env.AMAZON_SP_API_CLIENT_SECRET || '').trim();
  if (!authCode || !activeClientId || !activeClientSecret) {
    const err = new Error('كود التوثيق و Client ID و Client Secret مطلوبة لإتمام ربط أمازون');
    err.statusCode = 400;
    throw err;
  }

  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code: authCode,
    client_id: activeClientId,
    client_secret: activeClientSecret,
  });

  let tokenRes;
  try {
    tokenRes = await fetch('https://api.amazon.com/auth/o2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: params.toString(),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
  } catch {
    const err = new Error('تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.');
    err.statusCode = 424;
    throw err;
  }
  const tokenJson = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenJson.refresh_token) {
    const err = new Error(`فشل تبديل كود OAuth: ${tokenJson.error_description || tokenJson.error || tokenRes.status}`);
    err.statusCode = tokenRes.status === 429 || tokenRes.status >= 500 ? 424 : 400;
    if (err.statusCode === 424) err.message = 'تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.';
    throw err;
  }

  const connectionService = require('./marketplaceHubConnectionService');
  const verification = await connectionService.verifyCredentials({
    platform: 'amazon',
    country: oauthCountry,
    credentials: {
      apiKey: activeClientId,
      apiSecret: activeClientSecret,
      refreshToken: tokenJson.refresh_token,
    },
  });
  if (!verification.verified) {
    const err = new Error(verification.message || 'حساب أمازون هذا لا يبيع في البلد المحدد.');
    err.statusCode = 400;
    throw err;
  }

  return saveConnection({
    companyId,
    platform: 'amazon',
    country: oauthCountry,
    storeName: sellingPartnerId ? `Amazon (${sellingPartnerId})` : `Amazon (${oauthCountry})`,
    authMode: 'SP_API_OAUTH',
    credentials: {
      apiKey: activeClientId,
      apiSecret: activeClientSecret,
      refreshToken: tokenJson.refresh_token,
      sellingPartnerId: sellingPartnerId || '',
    },
    verified: true,
  }, prisma);
}

async function listCompanyCatalogProducts(companyId, search = '', prisma = safeGetPrisma()) {
  const key = String(companyId || '');
  if (!key || !prisma?.product?.findMany) {
    return [];
  }
  const q = String(search || '').trim();
  const rows = await prisma.product.findMany({
    where: {
      companyId: key,
      deletedAt: null,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
              { barcode: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      sku: true,
      barcode: true,
      price: true,
      cost: true,
      stock: true,
      weight: true,
    },
    orderBy: { updatedAt: 'desc' },
    take: 50,
  });
  return rows.map((p) => ({
    ...p,
    price: Number(p.price || 0),
    cost: p.cost !== null && p.cost !== undefined ? Number(p.cost) : null,
    weight: p.weight !== null && p.weight !== undefined ? Number(p.weight) : null,
  }));
}

async function pushCsvRowsToMaxpCatalog(companyId, rows = [], prisma = safeGetPrisma()) {
  const key = String(companyId || '');
  const list = Array.isArray(rows) ? rows.slice(0, 500) : [];
  if (list.length === 0) {
    const err = new Error('لا توجد صفوف صالحة لإضافتها للكتالوج');
    err.statusCode = 400;
    throw err;
  }

  if (!key || !prisma?.product?.findFirst || !prisma?.product?.create) {
    return { created: 0, updated: 0, skipped: list.length, skippedRows: [], mode: 'preview_only' };
  }

  const readOptionalNumber = (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  };

  let created = 0;
  let updated = 0;
  const skippedRows = [];
  const skip = (sku, reason) => skippedRows.push({ sku: String(sku || ''), reason });

  for (const item of list) {
    if (!item || typeof item !== 'object') {
      skip('', 'صف غير صالح');
      continue;
    }
    const sku = String(item.sku || '').trim();
    const title = String(item.title || '').trim();
    const price = readOptionalNumber(item.price);
    const stock = readOptionalNumber(item.stock);

    if (price !== null && price < 0) {
      skip(sku, 'السعر لا يمكن أن يكون سالبًا');
      continue;
    }
    if (stock !== null && stock < 0) {
      skip(sku, 'الكمية لا يمكن أن تكون سالبة');
      continue;
    }

    const existing = sku
      ? await prisma.product.findFirst({ where: { companyId: key, sku, deletedAt: null }, select: { id: true } })
      : null;

    if (existing) {
      const data = {};
      if (title) data.name = title;
      if (price !== null) data.price = price;
      if (stock !== null) data.stock = Math.floor(stock);
      if (Object.keys(data).length === 0) {
        skip(sku, 'لا توجد بيانات قابلة للتحديث');
        continue;
      }
      await prisma.product.update({ where: { id: existing.id }, data });
      updated += 1;
    } else {
      if (!title) {
        skip(sku, 'العنوان مطلوب لمنتج جديد');
        continue;
      }
      if (price === null || price <= 0) {
        skip(sku, 'السعر مطلوب لمنتج جديد ويجب أن يكون أكبر من صفر');
        continue;
      }
      const rawBarcode = item.barcode === undefined || item.barcode === null
        ? ''
        : String(item.barcode).trim();
      const barcode = listingRules.isValidSkuBarcode(rawBarcode, sku) ? rawBarcode : null;
      await prisma.product.create({
        data: {
          companyId: key,
          name: title,
          sku: sku || null,
          barcode,
          price,
          stock: stock !== null ? Math.floor(stock) : 0,
          source: 'marketplace-hub-csv',
          isActive: true,
        },
      });
      created += 1;
    }
  }
  return { created, updated, skipped: skippedRows.length, skippedRows, mode: 'database' };
}

async function lookupAmazonCatalog({
  companyId,
  country = 'EGY',
  clientId,
  clientSecret,
  refreshToken,
  credentials,
  region = 'na',
  mode,
  keywords = '',
  asin = '',
  prisma,
}) {
  const normalizedCountry = String(country || 'EGY').toUpperCase();
  const rawId = String(clientId || credentials?.apiKey || '').trim();
  const rawSecret = String(clientSecret || credentials?.apiSecret || '').trim();
  const rawToken = String(refreshToken || credentials?.refreshToken || '').trim();

  let cleanId = rawId;
  let cleanSecret = rawSecret;
  let cleanToken = rawToken;
  let normalizedRegion;
  let marketplaceId;
  let hostPrefix;

  if (cleanId && cleanSecret && cleanToken) {
    const effectiveMode = mode || 'sandbox';
    normalizedRegion = ['na', 'eu', 'fe'].includes(String(region).toLowerCase()) ? String(region).toLowerCase() : 'na';
    const marketplaceByRegion = { na: 'ATVPDKIKX0DER', eu: 'ARBP9OOSHTCHU', fe: 'A1VC38T7YXB528' };
    marketplaceId = marketplaceByRegion[normalizedRegion];
    hostPrefix = effectiveMode === 'production' ? 'sellingpartnerapi' : 'sandbox.sellingpartnerapi';
  } else {
    const saved = companyId ? await getSavedConnectionCredentials(companyId, 'amazon', normalizedCountry, prisma) : null;
    if (!saved?.apiKey || !saved?.apiSecret || !saved?.refreshToken) {
      const err = new Error('بيانات SP-API مطلوبة للبحث في كتالوج أمازون أو اتصال أمازون محفوظ لهذا البلد');
      err.statusCode = 400;
      throw err;
    }
    const envClientId = String(process.env.AMAZON_SP_API_CLIENT_ID || '').trim();
    const envSecret = String(process.env.AMAZON_SP_API_CLIENT_SECRET || '').trim();
    cleanId = saved.apiKey;
    cleanSecret = envClientId && envSecret && saved.apiKey === envClientId ? envSecret : saved.apiSecret;
    cleanToken = saved.refreshToken;
    const resolved = resolveAmazonMarketplace({ country: normalizedCountry, mode: 'production' });
    normalizedRegion = resolved.region;
    marketplaceId = resolved.marketplaceId;
    hostPrefix = 'sellingpartnerapi';
  }

  const tokenParams = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: cleanToken,
    client_id: cleanId,
    client_secret: cleanSecret,
  });
  let lwaRes;
  try {
    lwaRes = await fetch('https://api.amazon.com/auth/o2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: tokenParams.toString(),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
  } catch {
    const err = new Error('تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.');
    err.statusCode = 424;
    throw err;
  }
  const lwaJson = await lwaRes.json().catch(() => ({}));
  if (!lwaRes.ok || !lwaJson.access_token) {
    const err = new Error(
      lwaRes.status === 429 || lwaRes.status >= 500
        ? 'تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.'
        : 'فشل مصادقة Amazon LWA: بيانات الاعتماد غير صحيحة',
    );
    err.statusCode = lwaRes.status === 429 || lwaRes.status >= 500 ? 424 : 400;
    throw err;
  }

  const query = new URLSearchParams({ marketplaceIds: marketplaceId });
  if (asin) query.set('identifiers', String(asin).trim()), query.set('identifiersType', 'ASIN');
  else query.set('keywords', String(keywords || 'headphones').trim());

  let spRes;
  try {
    spRes = await fetch(`https://${hostPrefix}-${normalizedRegion}.amazon.com/catalog/2022-04-01/items?${query.toString()}`, {
      method: 'GET',
      headers: { 'x-amz-access-token': lwaJson.access_token, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
  } catch {
    const err = new Error('تعذر الاتصال بأمازون مؤقتًا. حاول مرة أخرى.');
    err.statusCode = 424;
    throw err;
  }
  const spJson = await spRes.json().catch(() => ({}));
  if (!spRes.ok) {
    const err = new Error(spJson?.errors?.[0]?.message || `SP-API Catalog HTTP ${spRes.status}`);
    err.statusCode = spRes.status === 429 || spRes.status >= 500 ? 424 : 400;
    throw err;
  }
  return {
    marketplaceId,
    items: spJson?.items || [],
  };
}

async function testStoreConnection({ platform, storeUrl, apiKey, apiSecret }) {
  const plat = String(platform || '').toLowerCase();
  if (!SUPPORTED_PLATFORMS.includes(plat)) {
    const err = new Error('منصة غير مدعومة');
    err.statusCode = 400;
    throw err;
  }

  if (plat === 'shopify') {
    const connectionService = require('./marketplaceHubConnectionService');
    const result = await connectionService.verifyCredentials({
      platform: 'shopify',
      credentials: { storeUrl, apiSecret: apiSecret || apiKey },
    });
    return {
      connected: true,
      platform: 'shopify',
      storeTitle: result.accountName,
      currency: result.currency || 'USD',
    };
  }

  if (plat === 'woocommerce') {
    const connectionService = require('./marketplaceHubConnectionService');
    const result = await connectionService.verifyCredentials({
      platform: 'woocommerce',
      credentials: { storeUrl, apiKey, apiSecret },
    });
    return {
      connected: true,
      platform: 'woocommerce',
      storeTitle: result.accountName,
      currency: result.currency || 'USD',
    };
  }

  const err = new Error(`التحقق الآلي غير متاح لمنصة ${plat.toUpperCase()} حاليًا`);
  err.statusCode = 501;
  throw err;
}

const memoryDistributionRules = new Map();

function computeAllocationMatrix(products, channels, ruleConfig = {}) {
  const safetyBuffer = Math.max(0, Math.floor(Number(ruleConfig.safetyBuffer ?? 2)));
  const rawShares = ruleConfig.channelShares || {};
  const activeChannels = channels.length > 0 ? channels : ['amazon', 'noon'];
  const evenShare = Math.floor(100 / activeChannels.length);
  const shares = {};
  activeChannels.forEach((ch, idx) => {
    const custom = Number(rawShares[ch]);
    shares[ch] = Number.isFinite(custom) && custom >= 0
      ? custom
      : (idx === activeChannels.length - 1 ? 100 - evenShare * (activeChannels.length - 1) : evenShare);
  });

  const shareSum = Object.values(shares).reduce((acc, v) => acc + v, 0);
  const items = products.map((p) => {
    const totalQuantity = Number(p.quantity ?? p.stock ?? p.availableStock ?? 0);
    const reserved = Number(p.reserved || 0);
    const totalAvailable = Math.max(0, totalQuantity - reserved);
    const distributable = Math.max(0, totalAvailable - safetyBuffer);
    const channelAllocations = {};
    activeChannels.forEach((ch) => {
      channelAllocations[ch] = Math.floor((distributable * (shares[ch] || 0)) / 100);
    });
    const allocatedSum = Object.values(channelAllocations).reduce((acc, v) => acc + v, 0);
    const conflicts = [];
    if (shareSum > 100) conflicts.push('مجموع نسب التوزيع يتجاوز 100% — خطر بيع زائد (Oversell)');
    if (totalAvailable > 0 && totalAvailable <= safetyBuffer) conflicts.push('الكمية ضمن هامش الأمان ولن تُعرض على القنوات');
    if (Number(p.reserved || 0) > totalAvailable) conflicts.push('المخزون المحجوز يتجاوز المتاح');

    return {
      productId: p.id,
      sku: p.sku,
      name: p.name,
      warehouseName: p.warehouseName || 'المستودع الرئيسي',
      totalQuantity,
      reserved,
      available: totalAvailable,
      distributable,
      channelAllocations,
      allocatedSum,
      conflicts,
    };
  });

  return {
    safetyBuffer,
    shareSum,
    shares,
    activeChannels,
    conflictCount: items.filter((i) => i.conflicts.length > 0).length,
    items,
  };
}

async function getStockDistributionPlan(companyId, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const connections = await listConnections(key, prisma);
  const connectedPlatforms = Array.from(new Set(connections.map((c) => c.platform)));
  let ruleConfig = memoryDistributionRules.get(key) || DEFAULT_STOCK_DISTRIBUTION_RULES;
  if (prisma?.marketplaceHubConfig?.findFirst) {
    const row = await prisma.marketplaceHubConfig.findFirst({
      where: { companyId: key, category: STOCK_DISTRIBUTION_RULES_CATEGORY, itemKey: 'default' },
      select: { payloadJson: true },
    }).catch(() => null);
    if (row?.payloadJson) {
      try {
        ruleConfig = normalizeStockDistributionRules(JSON.parse(row.payloadJson));
      } catch {
        ruleConfig = DEFAULT_STOCK_DISTRIBUTION_RULES;
      }
    } else {
      ruleConfig = DEFAULT_STOCK_DISTRIBUTION_RULES;
    }
  }

  let warehouses = [];
  let products = [];

  if (prisma?.warehouse?.findMany) {
    warehouses = await prisma.warehouse.findMany({
      where: { companyId: key, isActive: true },
      select: { id: true, name: true, location: true, type: true },
      take: 20,
    }).catch(() => []);
  }

  if (prisma?.inventory?.findMany) {
    const invRows = await prisma.inventory.findMany({
      where: { warehouse: { companyId: key } },
      include: {
        warehouse: { select: { name: true } },
        product: { select: { id: true, name: true, sku: true, stock: true } },
      },
      take: 50,
    }).catch(() => []);

    products = invRows
      .filter((r) => r.product)
      .map((r) => {
        const quantity = Number(r.quantity || 0);
        const reserved = Number(r.reserved || 0);
        return {
          id: r.product.id,
          name: r.product.name,
          sku: r.product.sku,
          warehouseName: r.warehouse?.name || 'المستودع الرئيسي',
          quantity,
          reserved,
          availableStock: Math.max(0, quantity - reserved),
        };
      });
  }

  if (products.length === 0 && prisma?.product?.findMany) {
    const prodRows = await prisma.product.findMany({
      where: { companyId: key, deletedAt: null },
      select: { id: true, name: true, sku: true, stock: true },
      orderBy: { updatedAt: 'desc' },
      take: 30,
    }).catch(() => []);
    products = prodRows.map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      warehouseName: warehouses[0]?.name || 'المستودع الافتراضي',
      quantity: Number(p.stock || 0),
      reserved: 0,
      availableStock: Math.max(0, Number(p.stock || 0)),
    }));
  }

  return {
    warehouses,
    ...computeAllocationMatrix(products, connectedPlatforms, ruleConfig),
  };
}

async function saveStockDistributionRules(companyId, payload = {}, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const ruleConfig = normalizeStockDistributionRules(payload);
  if (prisma?.marketplaceHubConfig?.findFirst && prisma?.marketplaceHubConfig?.create && prisma?.marketplaceHubConfig?.update) {
    const where = { companyId: key, category: STOCK_DISTRIBUTION_RULES_CATEGORY, itemKey: 'default' };
    const existing = await prisma.marketplaceHubConfig.findFirst({ where, select: { id: true } });
    const payloadJson = JSON.stringify(ruleConfig);
    if (existing) {
      await prisma.marketplaceHubConfig.update({ where: { id: existing.id }, data: { payloadJson } });
    } else {
      await prisma.marketplaceHubConfig.create({
        data: { companyId: key, category: STOCK_DISTRIBUTION_RULES_CATEGORY, itemKey: 'default', payloadJson },
      });
    }
  } else {
    memoryDistributionRules.set(key, ruleConfig);
  }
  return getStockDistributionPlan(key, prisma);
}

module.exports = {
  SUPPORTED_PLATFORMS,
  getVendors,
  parseMarketplaceCsv,
  listConnections,
  listChannelAccountSummaries,
  getChannelAccountSummary,
  getConnectionRecord,
  updateConnectionRecord,
  encryptConfig,
  decryptConfig,
  saveConnection,
  removeConnection,
  buildAmazonOAuthConsentUrl,
  exchangeAmazonOAuthCode,
  testAmazonSandbox,
  testStoreConnection,
  resolveAmazonMarketplace,
  getChannelAnalytics,
  aggregateOrdersToAnalytics,
  listCompanyCatalogProducts,
  pushCsvRowsToMaxpCatalog,
  lookupAmazonCatalog,
  computeAllocationMatrix,
  getStockDistributionPlan,
  saveStockDistributionRules,
};
