process.env.JWT_SECRET = process.env.JWT_SECRET || 'marketplace-listing-test-secret';

jest.mock('../services/marketplaceListingImages', () => ({
  inspectImages: jest.fn(async () => ({ blockers: [], warnings: [] })),
}));

const service = require('../services/marketplaceListingService');
const listingImages = require('../services/marketplaceListingImages');
const storage = require('../services/marketplaceListingStorage');
const ops = require('../services/marketplaceHubOpsService');
const connectionService = require('../services/marketplaceHubConnectionService');
const amazon = require('../services/marketplaceListingAmazon');
const crypto = require('crypto');
const { clearSessionCache } = require('../services/marketplaceListingSession');

const originalFetch = global.fetch;
const GTIN = '4006381333931';
const { privateKey: NOON_PRIVATE_KEY } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const NOON_KEY = NOON_PRIVATE_KEY.export({ type: 'pkcs8', format: 'pem' }).toString();

function makeRes(status, body, extra = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        const v = extra.headers?.[String(name).toLowerCase()];
        return v === undefined ? null : v;
      },
      getSetCookie() { return extra.setCookies || []; },
    },
    json: async () => body,
  };
}

function stubFetch(handler) {
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return handler(String(url), options, calls.length);
  };
  return calls;
}

function makePrisma(seed = {}) {
  const configs = new Map();
  const conns = new Map();
  const products = new Map((seed.products || []).map((p) => [p.id, p]));
  const variants = new Map((seed.variants || []).map((v) => [v.id, v]));
  let seq = 0;
  const connKey = (w) => `${w.companyId}|${w.platform}|${w.country}`;
  const matchCfg = (row, w = {}) => {
    if (w.id && row.id !== w.id) return false;
    if (w.companyId && row.companyId !== w.companyId) return false;
    if (w.category && row.category !== w.category) return false;
    if (w.payloadJson !== undefined && row.payloadJson !== w.payloadJson) return false;
    if (typeof w.itemKey === 'string' && row.itemKey !== w.itemKey) return false;
    if (w.itemKey && typeof w.itemKey === 'object' && w.itemKey.startsWith && !row.itemKey.startsWith(w.itemKey.startsWith)) return false;
    return true;
  };
  return {
    __configs: configs,
    __conns: conns,
    marketplaceHubConfig: {
      findFirst: async ({ where }) => {
        for (const row of configs.values()) if (matchCfg(row, where)) return { ...row };
        return null;
      },
      findMany: async ({ where }) => [...configs.values()].filter((r) => matchCfg(r, where)).map((r) => ({ ...r })),
      create: async ({ data }) => {
        seq += 1;
        const row = { id: `cfg-${seq}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        configs.set(`${data.companyId}|${data.category}|${data.itemKey}`, row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const [k, row] of configs) {
          if (matchCfg(row, where)) {
            configs.set(k, { ...row, ...data, updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        let count = 0;
        for (const [k, row] of configs) {
          if (matchCfg(row, where)) { configs.delete(k); count += 1; }
        }
        return { count };
      },
      update: async ({ where, data }) => {
        for (const [k, row] of configs) {
          if (row.id === where.id) { const next = { ...row, ...data }; configs.set(k, next); return next; }
        }
        throw new Error('cfg not found');
      },
    },
    marketplaceChannelConnection: {
      findFirst: async ({ where }) => {
        const row = conns.get(connKey(where));
        return row ? { ...row } : null;
      },
      findMany: async ({ where } = {}) => [...conns.values()]
        .filter((r) => (!where?.companyId || r.companyId === where.companyId)
          && (!where?.platform || r.platform === where.platform)
          && (!where?.country || r.country === where.country))
        .map((r) => ({ ...r })),
      update: async ({ where, data }) => {
        const key = connKey(where.companyId_platform_country || where);
        const row = conns.get(key);
        if (!row) throw new Error('conn not found');
        const next = { ...row, ...data, updatedAt: new Date() };
        conns.set(key, next);
        return { ...next };
      },
    },
    product: {
      findFirst: async ({ where }) => {
        for (const p of products.values()) {
          if (p.id === where.id && p.companyId === where.companyId && !p.deletedAt) return { ...p };
        }
        return null;
      },
      findMany: async ({ where }) => [...products.values()].filter((p) => p.companyId === where.companyId && !p.deletedAt),
      create: async ({ data }) => { seq += 1; const p = { id: `p-${seq}`, ...data }; products.set(p.id, p); return p; },
      update: async ({ where, data }) => { const p = { ...products.get(where.id), ...data }; products.set(where.id, p); return p; },
    },
    productVariant: {
      findFirst: async ({ where }) => {
        const v = variants.get(where.id);
        return v && v.productId === where.productId ? { ...v } : null;
      },
    },
  };
}

function addConnection(prisma, companyId, platform, country, creds, status = 'CONNECTED', authMode = 'API_KEY') {
  const key = `${companyId}|${platform}|${country}`;
  prisma.__conns.set(key, {
    id: `conn-${key}`, companyId, platform, country, status, authMode,
    encryptedConfig: ops.encryptConfig(creds),
    updatedAt: new Date(),
  });
}

function baseProduct(over = {}) {
  return {
    id: 'p1', companyId: 'co-a', name: 'منتج', nameEn: 'Test Product', description: 'desc',
    sku: 'SKU-1', barcode: GTIN, price: 500, cost: 100, stock: 5, weight: 0.5,
    images: JSON.stringify(['https://cdn.example.com/p.jpg']), mainImage: null, deletedAt: null, ...over,
  };
}

async function makeDraft(prisma, over = {}, draftOver = {}) {
  return service.saveDraft('co-a', {
    platform: 'noon', country: 'EGY', productId: 'p1',
    category: 'electronics-phones', brand: 'Acme', titleEn: 'Useful English Product Title',
    descriptionEn: 'Useful English description', ...draftOver, ...over,
  }, prisma);
}

function readCfg(prisma, id) {
  for (const row of prisma.__configs.values()) if (row.id === id) return JSON.parse(row.payloadJson);
  return null;
}

function noonHandler(overrides = {}) {
  return (url, options) => {
    if (url.includes('/content/v1/categories/attributes/list')) return makeRes(200, { attributes: [] });
    if (url.includes('/offer/v1/product/')) return overrides.offer ? overrides.offer(url) : makeRes(404, {});
    if (url.includes('/content/v1/product/upsert')) return overrides.upsert ? overrides.upsert(url, options) : makeRes(200, { sku_parent: 'SP-1', status: { status_id: 0, message: '' } });
    if (url.includes('/catplat/v1/barcode/map')) return makeRes(200, { items: [{ status: { status_id: 0 } }] });
    if (url.includes('/pricing/v1/pricing/upsert')) return overrides.pricing ? overrides.pricing(url, options) : makeRes(200, { items: [{ status: { status_id: 0 } }] });
    if (url.includes('/warehouse-platform/v1/warehouses/list')) return makeRes(200, { warehouses: [{ warehouse_code: 'WH1', is_active: true }] });
    if (url.includes('/stock/v1/stock-update')) return makeRes(200, { items: [{ status: { status_id: 0 } }] });
    throw new Error(`unexpected url ${url}`);
  };
}

afterAll(() => { global.fetch = originalFetch; });

describe('listings tenant isolation + DRAFT_CHANGED', () => {
  test('other company cannot read, list or delete a listing', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const created = await makeDraft(prisma);
    await expect(service.getListing('co-b', created.id, prisma)).rejects.toMatchObject({ code: 'LISTING_NOT_FOUND' });
    const other = await service.listListings('co-b', { platform: 'noon', country: 'EGY' }, prisma);
    expect(other).toHaveLength(0);
    await expect(service.deleteListing('co-b', created.id, prisma)).rejects.toMatchObject({ code: 'LISTING_NOT_FOUND' });
    expect(await service.getListing('co-a', created.id, prisma)).toMatchObject({ id: created.id, status: 'DRAFT' });
  });

  test('stale draftUpdatedAt and stale conditional write return DRAFT_CHANGED', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const first = await makeDraft(prisma);
    await new Promise((r) => setTimeout(r, 5));
    const second = await makeDraft(prisma, { price: 450 });
    expect(second.updatedAt).not.toBe(first.updatedAt);
    await expect(service.publishListing('co-a', first.id, { draftUpdatedAt: first.updatedAt, price: 500 }, prisma))
      .rejects.toMatchObject({ code: 'DRAFT_CHANGED', statusCode: 409 });
    const itemKey = storage.buildItemKey('noon', 'EGY', 'p1', '');
    const staleRaw = JSON.stringify({ ...second, status: 'WRONG' });
    const count = await storage.saveListingConditional('co-a', itemKey, staleRaw, { ...second, status: 'DRAFT' }, prisma);
    expect(count).toBe(0);
  });
});

describe('noon publish flows', () => {
  test('double publish is rejected with PUBLISH_IN_PROGRESS and only one upsert', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    addConnection(prisma, 'co-a', 'noon', 'EGY', { keyId: 'k', privateKey: NOON_KEY, projectCode: 'P1' });
    let release; let markEntered;
    const gate = new Promise((r) => { release = r; });
    const entered = new Promise((r) => { markEntered = r; });
    let upserts = 0;
    stubFetch((url, options) => {
      if (url.includes('/identity/public/v1/api/login')) return makeRes(200, { ok: true }, { setCookies: ['s=1; Path=/'] });
      return noonHandler({
        upsert: async () => { upserts += 1; markEntered(); await gate; return makeRes(200, { sku_parent: 'SP-D', status: { status_id: 0 } }); },
      })(url, options);
    });
    clearSessionCache();
    const p1 = service.publishListing('co-a', draft.id, { draftUpdatedAt: draft.updatedAt, price: 500 }, prisma);
    await entered;
    await expect(service.publishListing('co-a', draft.id, { draftUpdatedAt: draft.updatedAt, price: 500 }, prisma))
      .rejects.toMatchObject({ code: 'PUBLISH_IN_PROGRESS', statusCode: 409 });
    release();
    const result = await p1;
    expect(result.status).toBe('IN_REVIEW');
    expect(result.remote.id).toBe('SP-D');
    expect(upserts).toBe(1);
  });

  test('SKU_EXISTS when platform already has the SKU before first publish', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    addConnection(prisma, 'co-a', 'noon', 'EGY', { keyId: 'k', privateKey: NOON_KEY, projectCode: 'P1' });
    let upserts = 0;
    stubFetch((url, options) => {
      if (url.includes('/identity/public/v1/api/login')) return makeRes(200, {}, { setCookies: ['s=1; Path=/'] });
      if (url.includes('/content/v1/product/upsert')) upserts += 1;
      return noonHandler({ offer: () => makeRes(200, { sku: 'N1', partner_sku: 'SKU-1' }) })(url, options);
    });
    clearSessionCache();
    await expect(service.publishListing('co-a', draft.id, { draftUpdatedAt: draft.updatedAt, price: 500 }, prisma))
      .rejects.toMatchObject({ code: 'SKU_EXISTS', statusCode: 409 });
    expect(upserts).toBe(0);
    expect(readCfg(prisma, draft.id).status).toBe('DRAFT');
  });

  test('noon later step failure keeps remote.id and reports step; retry resumes', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    addConnection(prisma, 'co-a', 'noon', 'EGY', { keyId: 'k', privateKey: NOON_KEY, projectCode: 'P1' });
    let pricingCalls = 0; let offerCalls = 0;
    stubFetch((url, options) => {
      if (url.includes('/identity/public/v1/api/login')) return makeRes(200, {}, { setCookies: ['s=1; Path=/'] });
      if (url.includes('/offer/v1/product/')) offerCalls += 1;
      if (url.includes('/pricing/v1/pricing/upsert')) {
        pricingCalls += 1;
        if (pricingCalls === 1) return makeRes(500, {});
      }
      return noonHandler()(url, options);
    });
    clearSessionCache();
    let failure;
    try {
      await service.publishListing('co-a', draft.id, { draftUpdatedAt: draft.updatedAt, price: 500 }, prisma);
    } catch (err) { failure = err; }
    expect(failure).toBeTruthy();
    expect(failure.code).toBe('PLATFORM_UNAVAILABLE');
    expect(failure.step).toBe('pricing');
    const failed = readCfg(prisma, draft.id);
    expect(failed.status).toBe('FAILED');
    expect(failed.remote.id).toBe('SP-1');
    expect(failed.remote.messages.join(' ')).toContain('pricing');
    const resumed = await service.publishListing('co-a', draft.id, { draftUpdatedAt: failed.updatedAt, price: 500 }, prisma);
    expect(resumed.status).toBe('IN_REVIEW');
    expect(resumed.remote.id).toBe('SP-1');
    expect(offerCalls).toBe(1);
    expect(pricingCalls).toBe(2);
  });
});

describe('amazon + jumia units', () => {
  test('SELLER_ID_MISSING when sellingPartnerId absent', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma, { platform: 'amazon' });
    addConnection(prisma, 'co-a', 'amazon', 'EGY', { apiKey: 'cid', apiSecret: 'sec', refreshToken: 'rt' });
    const calls = stubFetch((url) => {
      if (url === 'https://api.amazon.com/auth/o2/token') return makeRes(200, { access_token: 'lwa', expires_in: 3600 });
      if (url.includes('/definitions/2020-09-01/productTypes/')) {
        return makeRes(200, { schema: { link: { resource: 'https://bucket.s3.amazonaws.com/schema.json' } } });
      }
      if (url === 'https://bucket.s3.amazonaws.com/schema.json') {
        return makeRes(200, { type: 'object', properties: { item_name: { type: 'array', items: { type: 'object', properties: { value: { type: 'string' } } } } }, required: [] });
      }
      throw new Error(`unexpected url ${url}`);
    });
    clearSessionCache();
    await expect(service.publishListing('co-a', draft.id, { draftUpdatedAt: draft.updatedAt, price: 500 }, prisma))
      .rejects.toMatchObject({ code: 'SELLER_ID_MISSING', statusCode: 422 });
    expect(calls.some((c) => c.url.includes('/listings/2021-08-01/'))).toBe(false);
  });

  test('amazon value wrapping adds selectors only when schema has them', () => {
    const defMarketplace = { type: 'array', items: { type: 'object', properties: { value: {}, marketplace_id: {} } } };
    const defLanguage = { type: 'array', items: { type: 'object', properties: { value: {}, language_tag: {} } } };
    const defPlain = { type: 'array', items: { type: 'object', properties: { value: {} } } };
    expect(amazon.wrapValue(defMarketplace, 'Hi', { marketplaceId: 'M1', languageTag: 'en_EG' })).toEqual([{ value: 'Hi', marketplace_id: 'M1' }]);
    expect(amazon.wrapValue(defLanguage, 'Hi', { marketplaceId: 'M1', languageTag: 'en_EG' })).toEqual([{ value: 'Hi', language_tag: 'en_EG' }]);
    expect(amazon.wrapValue(defPlain, 'Hi', { marketplaceId: 'M1', languageTag: 'en_EG' })).toEqual([{ value: 'Hi' }]);
    expect(amazon.wrapValue(defLanguage, { value: 'Obj', custom: 1 }, { marketplaceId: 'M1', languageTag: 'en_EG' }))
      .toEqual([{ value: 'Obj', custom: 1, language_tag: 'en_EG' }]);
    expect(amazon.wrapValue(defLanguage, ['a', 'b'], { marketplaceId: 'M1', languageTag: 'en_EG' }))
      .toEqual([{ value: 'a', language_tag: 'en_EG' }, { value: 'b', language_tag: 'en_EG' }]);

    const schema = {
      properties: {
        item_name: defLanguage,
        brand: defMarketplace,
        bullet_point: defLanguage,
        externally_assigned_product_identifier: defMarketplace,
        supplier_declared_has_product_identifier_exemption: defPlain,
        purchasable_offer: defMarketplace,
        fulfillment_availability: defMarketplace,
        item_weight: defPlain,
      },
    };
    const listing = {
      country: 'EGY', images: ['https://cdn.example.com/a.jpg'],
      pricing: { price: 50, currency: 'EGP' },
      draft: { titleEn: 'My Title', brand: 'Acme', bulletsEn: ['b1', 'b2'], barcodeExempt: true, attributes: { item_weight: 2, item_weight_unit: 'kilograms' } },
    };
    const attrs = amazon.buildAttributes(listing, { extra: { marketplaceId: 'M1' } }, schema, { barcode: null, stock: 3 });
    expect(attrs.item_name).toEqual([{ value: 'My Title', language_tag: 'en_AE' }]);
    expect(attrs.brand).toEqual([{ value: 'Acme', marketplace_id: 'M1' }]);
    expect(attrs.bullet_point).toHaveLength(2);
    expect(attrs.item_weight).toEqual([{ value: 2, unit: 'kilograms' }]);
    expect(attrs.supplier_declared_has_product_identifier_exemption).toEqual([{ value: true }]);
    expect(attrs.externally_assigned_product_identifier).toBeUndefined();
  });

  test('jumia rotated refresh token is persisted before use and token is cached', async () => {
    const prisma = makePrisma();
    addConnection(prisma, 'co-j', 'jumia', 'EGY', { clientId: 'cid', refreshToken: 'old-rt' });
    const calls = stubFetch((url) => {
      if (url === 'https://vendor-api.jumia.com/token') return makeRes(200, { access_token: 'acc-1', refresh_token: 'rot-1', expires_in: 3600 });
      if (url === 'https://vendor-api.jumia.com/shops') return makeRes(200, [{ id: 'shop-1', businessClients: [{ countryCode: 'EG', status: 'ACTIVE' }] }]);
      throw new Error(`unexpected url ${url}`);
    });
    clearSessionCache();
    const session = await connectionService.openPlatformSession('co-j', 'jumia', 'EGY', prisma);
    const savedRow = prisma.__conns.get('co-j|jumia|EGY');
    expect(ops.decryptConfig(savedRow.encryptedConfig).refreshToken).toBe('rot-1');
    expect(session.creds).toEqual({});
    const res = await session.request('GET', 'https://vendor-api.jumia.com/shops');
    expect(res.status).toBe(200);
    expect(calls.filter((c) => c.url.endsWith('/token'))).toHaveLength(1);
    expect(calls[calls.length - 1].options.headers.Authorization).toBe('Bearer acc-1');
    await expect(session.request('GET', 'https://evil.example.com/shops')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    savedRow.status = 'DISCONNECTED';
    clearSessionCache();
    await expect(connectionService.openPlatformSession('co-j', 'jumia', 'EGY', prisma))
      .rejects.toMatchObject({ code: 'NOT_CONNECTED' });
  });

  test('CSV import never stores SKU as barcode and keeps valid GTIN', async () => {
    const parsed = ops.parseMarketplaceCsv({
      csvText: 'sku,title,price,qty,ean\nSKU-1,Item One,50,3,4006381333931\nSKU-2,Item Two,60,4,SKU-2\n',
    });
    expect(parsed.previewRows[0].barcode).toBe('4006381333931');
    const created = [];
    const fake = {
      product: {
        findFirst: async () => null,
        create: async ({ data }) => { created.push(data); return data; },
      },
    };
    const res = await ops.pushCsvRowsToMaxpCatalog('co-a', [
      { sku: 'SKU-1', title: 'A', price: 50, stock: 1, barcode: GTIN },
      { sku: 'SKU-2', title: 'B', price: 50, stock: 1, barcode: 'SKU-2' },
      { sku: 'SKU-3', title: 'C', price: 50, stock: 1, barcode: '12345' },
    ], fake);
    expect(res.created).toBe(3);
    expect(created[0].barcode).toBe(GTIN);
    expect(created[1].barcode).toBeNull();
    expect(created[2].barcode).toBeNull();
  });
});

describe('publish safety', () => {
  const noonCreds = { keyId: 'k', privateKey: NOON_KEY, projectCode: 'P1' };
  const withLogin = (handler) => (url, options) => (url.includes('/identity/public/v1/api/login')
    ? makeRes(200, {}, { setCookies: ['s=1; Path=/'] })
    : handler(url, options));

  test('a price that differs from the approved one publishes nothing', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    addConnection(prisma, 'co-a', 'noon', 'EGY', noonCreds);
    clearSessionCache();
    const calls = stubFetch(withLogin(noonHandler()));
    for (const price of [450, undefined]) {
      await expect(service.publishListing('co-a', draft.id, { draftUpdatedAt: draft.updatedAt, price }, prisma))
        .rejects.toMatchObject({ code: 'DRAFT_CHANGED' });
    }
    expect(calls.some((c) => c.url.includes('/product/upsert'))).toBe(false);
  });

  test('connecting another seller account does not reuse the old token', async () => {
    const prisma = makePrisma();
    const creds = { apiKey: 'cid', apiSecret: 'sec', refreshToken: 'rt-old', sellingPartnerId: 'S1' };
    addConnection(prisma, 'co-a', 'amazon', 'EGY', creds);
    clearSessionCache();
    const calls = stubFetch((url, options) => (url.includes('/auth/o2/token')
      ? makeRes(200, { access_token: String(options.body).includes('rt-new') ? 'new' : 'old', expires_in: 3600 })
      : makeRes(200, {})));
    const target = 'https://sellingpartnerapi-eu.amazon.com/listings/x';
    await (await connectionService.openPlatformSession('co-a', 'amazon', 'EGY', prisma)).request('GET', target);
    addConnection(prisma, 'co-a', 'amazon', 'EGY', { ...creds, refreshToken: 'rt-new', sellingPartnerId: 'S2' });
    await (await connectionService.openPlatformSession('co-a', 'amazon', 'EGY', prisma)).request('GET', target);
    expect(JSON.stringify(calls[calls.length - 1].options.headers)).toContain('new');
  });

  test('variant without its own SKU is blocked, and so is a product with unchosen variants', async () => {
    const prisma = makePrisma({ products: [baseProduct()], variants: [{ id: 'v1', productId: 'p1', name: 'Red' }] });
    prisma.productVariant.count = async () => 1;
    const variantDraft = await makeDraft(prisma, { variantId: 'v1' });
    expect(variantDraft.blockers.map((b) => b.field)).toContain('sku');
    const parentDraft = await makeDraft(prisma);
    expect(parentDraft.blockers.map((b) => b.field)).toContain('variantId');
  });

  test('store price is never reused in another currency', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    prisma.company = { findUnique: async () => ({ currency: 'EGP' }) };
    const draft = await makeDraft(prisma, { country: 'KSA' });
    expect(draft.blockers.map((b) => b.field)).toContain('price');
    const priced = await makeDraft(prisma, { country: 'KSA', price: 80 });
    expect(priced.pricing).toMatchObject({ price: 80, currency: 'SAR' });
    expect(priced.blockers.map((b) => b.field)).not.toContain('price');
  });

  test('bad draft values are refused', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    for (const bad of [{ price: -1 }, { titleEn: { a: 1 } }, { attributes: [] }, { bulletsEn: 'x' }]) {
      await expect(makeDraft(prisma, bad)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    }
  });
});

describe('platform answers', () => {
  const jumia = require('../services/marketplaceListingJumia');
  const noon = require('../services/marketplaceListingNoon');
  const { schemaToFields, languageTag } = require('../services/marketplaceListingAmazonSchema');
  const ctxWith = (handler) => ({
    country: 'EGY',
    session: { creds: {}, extra: {}, request: async (method, url, options) => handler(url, options) },
  });

  test('jumia reads SKU, review result and visibility from variations', async () => {
    const client = { countryCode: 'EG', status: 'ACTIVE', visible: true, qc: { status: 'APPROVED' } };
    const ctx = ctxWith((url) => {
      if (url.endsWith('/shops')) return makeRes(200, [{ id: 's', businessClients: [{ countryCode: 'EG' }] }]);
      if (url.includes('/feeds/')) return makeRes(200, { status: 'COMPLETED', feedItems: [] });
      return makeRes(200, { products: [{ id: 'x', variations: [{ id: 'v', sellerSku: 'SKU-1', businessClients: [client] }] }] });
    });
    expect(await jumia.findExisting('SKU-1', ctx)).toEqual({ exists: true, id: 'v' });
    expect(await jumia.findExisting('OTHER', ctx)).toEqual({ exists: false });
    const listing = { sku: 'SKU-1', remote: { id: 'f' } };
    expect((await jumia.fetchStatus(listing, ctx)).status).toBe('LIVE');
    client.visible = false;
    expect((await jumia.fetchStatus(listing, ctx)).status).toBe('IN_REVIEW');
    client.qc = { status: 'REJECTED', rejectionReason: 'Restricted Brand' };
    const rejected = await jumia.fetchStatus(listing, ctx);
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.remote.messages).toContain('Restricted Brand');
  });

  test('noon is live only when the offer is live in the listing country', async () => {
    let offers = [{ country_code: 'ae', live_status: true, is_active: true }];
    const ctx = ctxWith((url) => (url.includes('/offer/')
      ? makeRes(200, { sku: 'N1', offers })
      : makeRes(200, { statuses: [{ overall_status: 'OVERALL_STATUS_ACTIVE' }] })));
    const listing = { sku: 'SKU-1', country: 'EGY', remote: { id: 'P' } };
    expect((await noon.fetchStatus(listing, ctx)).status).toBe('IN_REVIEW');
    offers = [{ country_code: 'eg', live_status: true }];
    expect((await noon.fetchStatus(listing, ctx)).status).toBe('LIVE');
  });

  test('amazon schema: $defs, options, units and nested parts', () => {
    const schema = {
      $defs: { language_tag: { enum: ['en_AE', 'ar_AE'] }, marketplace_id: { enum: ['M'] } },
      required: ['color'],
      properties: {
        color: { title: 'Color', type: 'array', maxUniqueItems: 1, items: { type: 'object', properties: { value: { type: 'string', enum: ['Red', 'Blue'] }, language_tag: { $ref: '#/$defs/language_tag' } } } },
        item_weight: { type: 'array', items: { type: 'object', properties: { value: { type: 'number' }, unit: { type: 'string', enum: ['kilograms'] } } } },
        item_dimensions: { type: 'array', items: { type: 'object', required: ['length'], properties: { length: { type: 'object', properties: { value: { type: 'number' }, unit: { type: 'string' } } } } } },
        purchasable_offer: { type: 'array' },
      },
    };
    const fields = Object.fromEntries(schemaToFields(schema).map((f) => [f.key, f]));
    expect(fields.color).toMatchObject({ type: 'select', required: true, options: ['Red', 'Blue'], multiple: false });
    expect(fields.item_weight).toMatchObject({ type: 'number', unitOptions: ['kilograms'] });
    expect(fields.item_dimensions.parts[0]).toMatchObject({ key: 'length', required: true, keys: ['value', 'unit'] });
    expect(fields.purchasable_offer).toBeUndefined();
    expect([languageTag(schema, 'en'), languageTag(schema, 'ar')]).toEqual(['en_AE', 'ar_AE']);
  });
});

describe('connected channel account summaries (esc_6a7379456643)', () => {
  test('listProducts includes safe seller account summary and hides secrets', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    addConnection(prisma, 'co-a', 'amazon', 'EGY', {
      apiKey: 'secret-client-id',
      apiSecret: 'super-secret-value',
      refreshToken: 'secret-refresh-token',
      sellingPartnerId: 'A2SELLER999',
    }, 'CONNECTED', 'SP_API_OAUTH');
    prisma.__conns.get('co-a|amazon|EGY').storeName = 'Cairo Deals Store';

    const res = await service.listProducts('co-a', { platform: 'amazon', country: 'EGY' }, prisma);
    expect(res.products).toHaveLength(1);
    expect(res.connection).toMatchObject({
      connected: true,
      platform: 'amazon',
      country: 'EGY',
      status: 'CONNECTED',
      storeName: 'Cairo Deals Store',
      sellerId: 'A2SELLER999',
      accountLabel: 'Cairo Deals Store',
      authMode: 'SP_API_OAUTH',
    });
    const serialized = JSON.stringify(res.connection);
    expect(serialized).not.toContain('secret-client-id');
    expect(serialized).not.toContain('super-secret-value');
    expect(serialized).not.toContain('secret-refresh-token');
  });

  test('listProducts returns DISCONNECTED connection summary when no connection exists', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const res = await service.listProducts('co-a', { platform: 'noon', country: 'KSA' }, prisma);
    expect(res.connection).toMatchObject({
      connected: false,
      platform: 'noon',
      country: 'KSA',
      status: 'DISCONNECTED',
      storeName: null,
      sellerId: null,
    });
  });

  test('listChannelAccountSummaries safely handles corrupt encryptedConfig and extracts projectCode', async () => {
    const prisma = makePrisma();
    addConnection(prisma, 'co-a', 'noon', 'EGY', {
      keyId: 'k1',
      privateKey: NOON_KEY,
      projectCode: 'PRJ_CAIRO',
    });
    prisma.__conns.set('co-a|jumia|EGY', {
      id: 'conn-bad',
      companyId: 'co-a',
      platform: 'jumia',
      country: 'EGY',
      storeName: 'Jumia Cairo',
      status: 'CONNECTED',
      authMode: 'OAUTH',
      encryptedConfig: 'not:valid:hex',
      updatedAt: new Date(),
    });

    const list = await ops.listChannelAccountSummaries('co-a', {}, prisma);
    expect(list).toHaveLength(2);
    const noon = list.find((item) => item.platform === 'noon');
    const jumia = list.find((item) => item.platform === 'jumia');
    expect(noon).toMatchObject({ projectCode: 'PRJ_CAIRO', accountLabel: 'PRJ_CAIRO', connected: true });
    expect(JSON.stringify(noon)).not.toContain('BEGIN PRIVATE KEY');
    expect(jumia).toMatchObject({ storeName: 'Jumia Cairo', status: 'CONNECTED', connected: true });
  });
});

describe('held stock, duplicates and offer updates', () => {
  const noonCreds = { keyId: 'k', privateKey: NOON_KEY, projectCode: 'P1' };
  const withNoonLogin = (handler) => (url, options) => (url.includes('/identity/public/v1/api/login')
    ? makeRes(200, {}, { setCookies: ['s=1; Path=/'] })
    : handler(url, options));

  const defMarketplace = { type: 'array', items: { type: 'object', properties: { value: {}, marketplace_id: {} } } };
  const defLanguage = { type: 'array', items: { type: 'object', properties: { value: {}, language_tag: {} } } };
  const amazonSchema = {
    type: 'object',
    properties: {
      item_name: defLanguage,
      brand: defMarketplace,
      product_description: defLanguage,
      main_product_image_locator: defMarketplace,
      other_product_image_locator: defMarketplace,
      purchasable_offer: defMarketplace,
      fulfillment_availability: defMarketplace,
      externally_assigned_product_identifier: defMarketplace,
    },
    required: [],
  };

  function amazonHandler(capture) {
    return (url, options = {}) => {
      if (url === 'https://api.amazon.com/auth/o2/token') {
        return makeRes(200, { access_token: 'lwa', expires_in: 3600 });
      }
      if (url.includes('/definitions/2020-09-01/productTypes/')) {
        return makeRes(200, { schema: { link: { resource: 'https://bucket.s3.amazonaws.com/amz-offer-schema.json' } } });
      }
      if (url.includes('amz-offer-schema.json')) return makeRes(200, amazonSchema);
      if (url.includes('/listings/2021-08-01/items/')) {
        if (String(options.method || '').toUpperCase() === 'GET') return makeRes(404, {});
        const body = JSON.parse(options.body || '{}');
        if (!url.includes('mode=VALIDATION_PREVIEW') && body.attributes) capture.push(body);
        return makeRes(200, { status: 'ACCEPTED', issues: [] });
      }
      throw new Error(`unexpected url ${url}`);
    };
  }

  function jumiaHandler(capture) {
    return (url, options = {}) => {
      if (url === 'https://vendor-api.jumia.com/token') {
        return makeRes(200, { access_token: 'acc', refresh_token: 'rot', expires_in: 3600 });
      }
      if (url.endsWith('/shops')) return makeRes(200, [{ id: 'shop-1', businessClients: [{ countryCode: 'EG', status: 'ACTIVE' }] }]);
      if (url.includes('/catalog/categories')) {
        return makeRes(200, { categories: [{ code: '100', name: 'Phones', hasChildren: false, attributeSet: { sid: 'as1' } }], page: { totalOfPages: 1 } });
      }
      if (url.includes('/catalog/attribute-sets/')) return makeRes(200, { attributes: [] });
      if (url.includes('/catalog/products')) return makeRes(200, { products: [] });
      if (url.endsWith('/feeds/products/create')) {
        capture.push(JSON.parse(options.body || '{}'));
        return makeRes(200, { feedId: 'F1' });
      }
      throw new Error(`unexpected url ${url}`);
    };
  }

  async function publishNoonListing(prisma, publishOptions = {}) {
    const draft = await makeDraft(prisma);
    addConnection(prisma, 'co-a', 'noon', 'EGY', noonCreds);
    clearSessionCache();
    stubFetch(withNoonLogin(noonHandler()));
    const published = await service.publishListing('co-a', draft.id, {
      draftUpdatedAt: draft.updatedAt, price: 500, ...publishOptions,
    }, prisma);
    return { draft, published };
  }

  test('held stock sends quantity 0 on noon and persists across edits and re-publish', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    addConnection(prisma, 'co-a', 'noon', 'EGY', noonCreds);
    clearSessionCache();
    let stockBody = null;
    stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/stock/v1/stock-update')) {
        stockBody = JSON.parse(options.body);
        return makeRes(200, { items: [{ status: { status_id: 0 } }] });
      }
      return noonHandler()(url, options);
    }));
    const published = await service.publishListing('co-a', draft.id, {
      draftUpdatedAt: draft.updatedAt, price: 500, holdStock: true,
    }, prisma);
    expect(published.stockHeld).toBe(true);
    expect(stockBody.items[0].qty).toBe(0);
    expect(readCfg(prisma, draft.id).stockHeld).toBe(true);

    const edited = await service.saveDraft('co-a', {
      platform: 'noon', country: 'EGY', productId: 'p1', titleEn: 'Useful English Product Title Updated',
    }, prisma);
    expect(edited.stockHeld).toBe(true);

    stockBody = null;
    stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/stock/v1/stock-update')) {
        stockBody = JSON.parse(options.body);
        return makeRes(200, { items: [{ status: { status_id: 0 } }] });
      }
      return noonHandler()(url, options);
    }));
    const republished = await service.publishListing('co-a', draft.id, {
      draftUpdatedAt: edited.updatedAt, price: 500,
    }, prisma);
    expect(republished.stockHeld).toBe(true);
    expect(stockBody.items[0].qty).toBe(0);
  });

  test('default publish keeps real stock and failed publish still persists stockHeld', async () => {
    const prismaDefault = makePrisma({ products: [baseProduct()] });
    const draftDefault = await makeDraft(prismaDefault);
    addConnection(prismaDefault, 'co-a', 'noon', 'EGY', noonCreds);
    clearSessionCache();
    let stockBody = null;
    stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/stock/v1/stock-update')) {
        stockBody = JSON.parse(options.body);
        return makeRes(200, { items: [{ status: { status_id: 0 } }] });
      }
      return noonHandler()(url, options);
    }));
    const regular = await service.publishListing('co-a', draftDefault.id, {
      draftUpdatedAt: draftDefault.updatedAt, price: 500,
    }, prismaDefault);
    expect(regular.stockHeld).toBe(false);
    expect(stockBody.items[0].qty).toBe(5);

    const prismaFail = makePrisma({ products: [baseProduct()] });
    const draftFail = await makeDraft(prismaFail);
    addConnection(prismaFail, 'co-a', 'noon', 'EGY', noonCreds);
    clearSessionCache();
    stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/pricing/v1/pricing/upsert')) return makeRes(500, {});
      return noonHandler()(url, options);
    }));
    await expect(service.publishListing('co-a', draftFail.id, {
      draftUpdatedAt: draftFail.updatedAt, price: 500, holdStock: true,
    }, prismaFail)).rejects.toMatchObject({ code: 'PLATFORM_UNAVAILABLE' });
    const failed = readCfg(prismaFail, draftFail.id);
    expect(failed.status).toBe('FAILED');
    expect(failed.stockHeld).toBe(true);
  });

  test('held stock sends quantity 0 on amazon; default sends the real quantity', async () => {
    const prisma = makePrisma({ products: [baseProduct({ stock: 8 })] });
    const draft = await makeDraft(prisma, { platform: 'amazon' });
    addConnection(prisma, 'co-a', 'amazon', 'EGY', {
      apiKey: 'cid', apiSecret: 'sec', refreshToken: 'rt', sellingPartnerId: 'A2SELLER',
    });
    clearSessionCache();
    amazon.clearAmazonCaches();
    const captured = [];
    stubFetch(amazonHandler(captured));
    const published = await service.publishListing('co-a', draft.id, {
      draftUpdatedAt: draft.updatedAt, price: 500, holdStock: true,
    }, prisma);
    expect(published.stockHeld).toBe(true);
    expect(captured).toHaveLength(1);
    expect(captured[0].attributes.fulfillment_availability[0].quantity).toBe(0);

    const prismaNormal = makePrisma({ products: [baseProduct({ stock: 8 })] });
    const draftNormal = await makeDraft(prismaNormal, { platform: 'amazon' });
    addConnection(prismaNormal, 'co-a', 'amazon', 'EGY', {
      apiKey: 'cid', apiSecret: 'sec', refreshToken: 'rt', sellingPartnerId: 'A2SELLER',
    });
    clearSessionCache();
    amazon.clearAmazonCaches();
    const capturedNormal = [];
    stubFetch(amazonHandler(capturedNormal));
    const normal = await service.publishListing('co-a', draftNormal.id, {
      draftUpdatedAt: draftNormal.updatedAt, price: 500,
    }, prismaNormal);
    expect(normal.stockHeld).toBe(false);
    expect(capturedNormal[0].attributes.fulfillment_availability[0].quantity).toBe(8);
  });

  test('held stock sends quantity 0 on jumia; default sends the real quantity', async () => {
    const jumiaAdapter = require('../services/marketplaceListingJumia');
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma, { platform: 'jumia', category: '100', brand: 'Generic' });
    addConnection(prisma, 'co-a', 'jumia', 'EGY', { clientId: 'cid', refreshToken: 'rt' });
    clearSessionCache();
    jumiaAdapter.clearJumiaCaches();
    const captured = [];
    stubFetch(jumiaHandler(captured));
    const published = await service.publishListing('co-a', draft.id, {
      draftUpdatedAt: draft.updatedAt, price: 500, holdStock: true,
    }, prisma);
    expect(published.stockHeld).toBe(true);
    expect(captured[0].products[0].stock).toBe(0);

    const prismaNormal = makePrisma({ products: [baseProduct()] });
    const draftNormal = await makeDraft(prismaNormal, { platform: 'jumia', category: '100', brand: 'Generic' });
    addConnection(prismaNormal, 'co-a', 'jumia', 'EGY', { clientId: 'cid', refreshToken: 'rt' });
    clearSessionCache();
    const capturedNormal = [];
    stubFetch(jumiaHandler(capturedNormal));
    const normal = await service.publishListing('co-a', draftNormal.id, {
      draftUpdatedAt: draftNormal.updatedAt, price: 500,
    }, prismaNormal);
    expect(normal.stockHeld).toBe(false);
    expect(capturedNormal[0].products[0].stock).toBe(5);
  });

  test('updateOffer success saves draft, pricing, timestamps and unlocks held stock', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const { published } = await publishNoonListing(prisma, { holdStock: true });
    let priceBody = null;
    let stockBody = null;
    stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/pricing/v1/pricing/upsert')) {
        priceBody = JSON.parse(options.body);
        return makeRes(200, { items: [{ status: { status_id: 0 } }] });
      }
      if (url.includes('/stock/v1/stock-update')) {
        stockBody = JSON.parse(options.body);
        return makeRes(200, { items: [{ status: { status_id: 0 } }] });
      }
      return noonHandler()(url, options);
    }));
    await expect(service.updateOffer('co-a', published.id, {
      draftUpdatedAt: published.updatedAt, stock: 3,
    }, prisma)).rejects.toMatchObject({ code: 'NOT_REVIEWED_YET', statusCode: 409 });
    await new Promise((resolve) => setTimeout(resolve, 40));

    const updated = await service.updateOffer('co-a', published.id, {
      draftUpdatedAt: published.updatedAt, price: 650, stock: 3, allowUnreviewed: true,
    }, prisma);
    expect(updated.draft.price).toBe(650);
    expect(updated.draft.stock).toBe(3);
    expect(updated.pricing.price).toBe(650);
    expect(updated.remote.id).toBe(published.remote.id);
    expect(updated.status).toBe(published.status);
    expect(updated.stockHeld).toBe(false);
    expect(updated.readyToOpen).toBe(false);
    expect(updated.offerUpdatedAt).toBeTruthy();
    expect(updated.updatedAt).not.toBe(published.updatedAt);
    expect(priceBody.items[0].price).toBe(650);
    expect(stockBody.items[0].qty).toBe(3);
    const saved = readCfg(prisma, published.id);
    expect(saved.stockHeld).toBe(false);
    expect(saved.pricing.price).toBe(650);
    expect(saved.offerUpdatedAt).toBeTruthy();
  });

  test('updateOffer price only keeps held stock and does not call stock update', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const { published } = await publishNoonListing(prisma, { holdStock: true });
    const calls = stubFetch(withNoonLogin(noonHandler()));
    const updated = await service.updateOffer('co-a', published.id, {
      draftUpdatedAt: published.updatedAt, price: 600,
    }, prisma);
    expect(updated.draft.price).toBe(600);
    expect(updated.stockHeld).toBe(true);
    expect(updated.remote.id).toBe(published.remote.id);
    expect(calls.some((c) => c.url.includes('/pricing/v1/pricing/upsert'))).toBe(true);
    expect(calls.some((c) => c.url.includes('/stock/v1/stock-update'))).toBe(false);
  });

  test('updateOffer concurrent calls only send one platform request', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const { published } = await publishNoonListing(prisma);
    let release;
    let markEntered;
    const gate = new Promise((resolve) => { release = resolve; });
    const entered = new Promise((resolve) => { markEntered = resolve; });
    let pricingCalls = 0;
    stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/pricing/v1/pricing/upsert')) {
        pricingCalls += 1;
        markEntered();
        return gate.then(() => makeRes(200, { items: [{ status: { status_id: 0 } }] }));
      }
      return noonHandler()(url, options);
    }));
    const first = service.updateOffer('co-a', published.id, {
      draftUpdatedAt: published.updatedAt, price: 610,
    }, prisma);
    await entered;
    await expect(service.updateOffer('co-a', published.id, {
      draftUpdatedAt: published.updatedAt, price: 620,
    }, prisma)).rejects.toMatchObject({ code: 'PUBLISH_IN_PROGRESS', statusCode: 409 });
    release();
    const result = await first;
    expect(result.draft.price).toBe(610);
    expect(pricingCalls).toBe(1);
  });

  test('updateOffer failure restores the previous listing state', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const { published } = await publishNoonListing(prisma);
    const before = readCfg(prisma, published.id);
    stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/pricing/v1/pricing/upsert')) return makeRes(500, {});
      return noonHandler()(url, options);
    }));
    await expect(service.updateOffer('co-a', published.id, {
      draftUpdatedAt: published.updatedAt, price: 700,
    }, prisma)).rejects.toMatchObject({ code: 'PLATFORM_UNAVAILABLE' });
    const after = readCfg(prisma, published.id);
    expect(after.status).toBe(before.status);
    expect(after.draft).toEqual(before.draft);
    expect(after.updatedAt).toBe(before.updatedAt);
    expect(after.remote).toEqual(before.remote);
    expect(after.offerUpdatedAt).toBeUndefined();
  });

  test('noon stock failure after price success says the price was already updated', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const { published } = await publishNoonListing(prisma, { holdStock: true });
    stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/pricing/v1/pricing/upsert')) return makeRes(200, { items: [{ status: { status_id: 0 } }] });
      if (url.includes('/stock/v1/stock-update')) return makeRes(500, {});
      return noonHandler()(url, options);
    }));
    let failure;
    try {
      await service.updateOffer('co-a', published.id, {
        draftUpdatedAt: published.updatedAt, price: 700, stock: 2, allowUnreviewed: true,
      }, prisma);
    } catch (err) { failure = err; }
    expect(failure).toBeTruthy();
    expect(failure.message).toContain('تم تحديث السعر');
    expect(readCfg(prisma, published.id).draft.price).toBeUndefined();
  });

  test('updateOffer noon stock requires a single known warehouse', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const { published } = await publishNoonListing(prisma);
    const offerCalls = stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/warehouse-platform/v1/warehouses/list')) {
        return makeRes(200, { warehouses: [{ warehouse_code: 'A', is_active: true }, { warehouse_code: 'B', is_active: true }] });
      }
      return noonHandler()(url, options);
    }));
    await expect(service.updateOffer('co-a', published.id, {
      draftUpdatedAt: published.updatedAt, price: 500, stock: 2,
    }, prisma)).rejects.toMatchObject({ code: 'WAREHOUSE_REQUIRED', statusCode: 422 });
    expect(offerCalls.some((c) => c.url.includes('/pricing/v1/pricing/upsert'))).toBe(false);
  });

  test('updateOffer price blockers only, acceptLoss applies and other blockers do not block', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const { published } = await publishNoonListing(prisma);
    const calls = stubFetch(withNoonLogin(noonHandler()));
    let failure;
    try {
      await service.updateOffer('co-a', published.id, {
        draftUpdatedAt: published.updatedAt, price: 1,
      }, prisma);
    } catch (err) { failure = err; }
    expect(failure.code).toBe('HAS_BLOCKERS');
    expect(failure.statusCode).toBe(422);
    expect(failure.errors.length).toBeGreaterThan(0);
    expect(failure.errors.every((e) => e.field === 'price')).toBe(true);
    expect(calls.some((c) => c.url.includes('/pricing/v1/pricing/upsert'))).toBe(false);

    const relaxed = await service.saveDraft('co-a', {
      platform: 'noon', country: 'EGY', productId: 'p1', acceptLoss: true,
    }, prisma);
    const accepted = await service.updateOffer('co-a', published.id, {
      draftUpdatedAt: relaxed.updatedAt, price: 1,
    }, prisma);
    expect(accepted.draft.price).toBe(1);
    expect(accepted.status).toBe('DRAFT');

    const cleared = await service.saveDraft('co-a', {
      platform: 'noon', country: 'EGY', productId: 'p1', descriptionEn: '',
    }, prisma);
    const withOtherBlocker = await service.updateOffer('co-a', published.id, {
      draftUpdatedAt: cleared.updatedAt, price: 500,
    }, prisma);
    expect(withOtherBlocker.draft.price).toBe(500);
  });

  test('updateOffer validates input, state and published requirement', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    await expect(service.updateOffer('co-a', draft.id, {
      draftUpdatedAt: draft.updatedAt, price: 600,
    }, prisma)).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    const { published } = await publishNoonListing(prisma);
    for (const bad of [
      {},
      { price: 0 },
      { price: -5 },
      { stock: -1 },
      { stock: 1.5 },
    ]) {
      await expect(service.updateOffer('co-a', published.id, {
        draftUpdatedAt: published.updatedAt, ...bad,
      }, prisma)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    }
    await expect(service.updateOffer('co-a', published.id, {
      draftUpdatedAt: 'wrong-timestamp', price: 600,
    }, prisma)).rejects.toMatchObject({ code: 'DRAFT_CHANGED', statusCode: 409 });

    for (const row of prisma.__configs.values()) {
      if (row.id !== published.id) continue;
      const payload = JSON.parse(row.payloadJson);
      payload.status = 'REJECTED';
      row.payloadJson = JSON.stringify(payload);
    }
    await expect(service.updateOffer('co-a', published.id, {
      draftUpdatedAt: published.updatedAt, price: 600,
    }, prisma)).rejects.toMatchObject({ code: 'LISTING_REJECTED', statusCode: 409 });
  });

  test('refreshListing stores readyToOpen from approval and held stock', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const { published } = await publishNoonListing(prisma, { holdStock: true });
    let statuses = [{ qc: { status: 'QC_STATUS_APPROVED' } }];
    stubFetch(withNoonLogin((url, options) => {
      if (url.includes('/content/v1/product/content/get')) return makeRes(200, { statuses });
      if (url.includes('/offer/v1/product/')) return makeRes(200, { offers: [] });
      return noonHandler()(url, options);
    }));
    const approved = await service.refreshListing('co-a', published.id, prisma);
    expect(approved.readyToOpen).toBe(true);
    expect(approved.status).toBe('IN_REVIEW');
    statuses = [{ qc: { status: 'QC_STATUS_REJECTED', rejection_reasons: ['Bad'] } }];
    const rejected = await service.refreshListing('co-a', published.id, prisma);
    expect(rejected.readyToOpen).toBe(false);
    expect(rejected.status).toBe('REJECTED');
  });

  test('validateListingById without a connected account still runs our own checks', async () => {
    const prisma = makePrisma({ products: [baseProduct()] });
    const draft = await makeDraft(prisma);
    clearSessionCache();
    const calls = stubFetch(() => { throw new Error('no platform call expected'); });
    listingImages.inspectImages.mockResolvedValueOnce({
      blockers: [{ field: 'images', message: 'صورة الاختبار غير صالحة' }], warnings: [],
    });
    const res = await service.validateListingById('co-a', draft.id, prisma);
    expect(res.status).toBe('DRAFT');
    expect(res.blockers.map((b) => b.field)).toEqual(expect.arrayContaining(['images', 'connection']));
    expect(calls).toHaveLength(0);

    const live = makePrisma({ products: [baseProduct()] });
    const { published } = await publishNoonListing(live);
    live.__conns.clear();
    clearSessionCache();
    await expect(service.validateListingById('co-a', published.id, live)).rejects.toMatchObject({ code: 'NOT_CONNECTED' });
  });

  test('validateListingById blocks duplicate title/sku, warns duplicate image, and image blockers merge', async () => {
    const prisma = makePrisma({ products: [baseProduct(), baseProduct({ id: 'p2', name: 'Other' })] });
    const first = await makeDraft(prisma);
    await service.saveDraft('co-a', {
      platform: 'noon', country: 'EGY', productId: 'p2', category: 'electronics-phones',
      brand: 'Acme', titleEn: 'Useful English Product Title', descriptionEn: 'Useful English description',
    }, prisma);
    addConnection(prisma, 'co-a', 'noon', 'EGY', noonCreds);
    clearSessionCache();
    stubFetch(withNoonLogin(noonHandler()));
    const validated = await service.validateListingById('co-a', first.id, prisma);
    expect(validated.blockers.some((b) => b.field === 'titleEn')).toBe(true);
    expect(validated.blockers.some((b) => b.field === 'sku')).toBe(true);
    expect(validated.warnings.some((w) => w.field === 'images')).toBe(true);

    const prismaImage = makePrisma({ products: [baseProduct()] });
    const draftImage = await makeDraft(prismaImage);
    addConnection(prismaImage, 'co-a', 'noon', 'EGY', noonCreds);
    clearSessionCache();
    stubFetch(withNoonLogin(noonHandler()));
    listingImages.inspectImages.mockResolvedValueOnce({
      blockers: [{ field: 'images', message: 'صورة الاختبار غير صالحة' }],
      warnings: [],
    });
    await expect(service.publishListing('co-a', draftImage.id, {
      draftUpdatedAt: draftImage.updatedAt, price: 500,
    }, prismaImage)).rejects.toMatchObject({
      code: 'HAS_BLOCKERS',
      errors: [expect.objectContaining({ field: 'images', message: 'صورة الاختبار غير صالحة' })],
    });
  });
});
