process.env.JWT_SECRET = process.env.JWT_SECRET || 'marketplace-hub-verify-test-secret';

const assert = require('assert');
const crypto = require('crypto');
const dns = require('dns');
const jwt = require('jsonwebtoken');
const connectionService = require('../services/marketplaceHubConnectionService');
const ops = require('../services/marketplaceHubOpsService');
const controller = require('../controller/marketplaceHubController');

const originalFetch = global.fetch;
const originalDnsLookup = dns.promises.lookup;

function makeRes(status, body, extra = {}) {
  const headersMap = { ...(extra.headers || {}) };
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        const value = headersMap[String(name).toLowerCase()];
        if (value === undefined) return null;
        return Array.isArray(value) ? value.join(', ') : value;
      },
      getSetCookie() {
        return extra.setCookies || [];
      },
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

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function createFakePrisma(initialRows = []) {
  const rows = new Map();
  const keyOf = (where) => {
    const composite = where.companyId_platform_country || where;
    return `${composite.companyId}|${composite.platform}|${composite.country}`;
  };
  const pick = (row) => ({
    id: row.id,
    platform: row.platform,
    country: row.country,
    storeName: row.storeName,
    status: row.status,
    authMode: row.authMode,
    updatedAt: row.updatedAt,
  });
  initialRows.forEach((row) => rows.set(keyOf(row), { ...row }));
  return {
    rows,
    marketplaceChannelConnection: {
      findFirst: async ({ where }) => {
        const row = rows.get(keyOf(where));
        return row ? { ...row } : null;
      },
      upsert: async ({ where, update, create }) => {
        const key = keyOf(where);
        const existing = rows.get(key);
        if (existing) {
          const next = { ...existing, ...update, updatedAt: new Date() };
          rows.set(key, next);
          return pick(next);
        }
        const next = {
          id: `conn-${rows.size + 1}`,
          ...create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        rows.set(key, next);
        return pick(next);
      },
      update: async ({ where, data }) => {
        const key = keyOf(where);
        const existing = rows.get(key);
        if (!existing) throw new Error('connection row not found');
        const next = { ...existing, ...data, updatedAt: new Date() };
        rows.set(key, next);
        return pick(next);
      },
    },
  };
}

function makeRow(overrides = {}) {
  return {
    id: 'conn-1',
    companyId: 'company-a',
    platform: 'amazon',
    country: 'EGY',
    storeName: 'Saved store',
    status: 'CONNECTED',
    authMode: 'API_KEY',
    encryptedConfig: ops.encryptConfig({
      apiKey: 'amzn-client',
      apiSecret: 'old-secret',
      refreshToken: 'old-refresh',
    }),
    lastSyncAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

const amazonParticipations = (marketplaceId, isParticipating, name = 'Amazon.eg') => ({
  payload: [
    {
      marketplace: { id: marketplaceId, name },
      participation: { isParticipating },
    },
  ],
});

async function testBlankAndFieldNormalization() {
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'amazon',
      country: 'EGY',
      credentials: { apiKey: '  ', apiSecret: '', refreshToken: ' ' },
    }),
    (err) => err.statusCode === 400 && /apiKey/.test(err.message) && /apiSecret/.test(err.message) && /refreshToken/.test(err.message),
  );
  assert.deepStrictEqual(
    connectionService.normalizeCredentials('jumia', {
      clientId: '  client-1 ',
      refreshToken: ' rt-1 ',
      apiKey: 'should-drop',
      somethingElse: 'drop',
    }),
    { clientId: 'client-1', refreshToken: 'rt-1' },
  );
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'noon',
      country: 'EGY',
      credentials: { keyId: 'kid', privateKey: '', projectCode: ' ' },
    }),
    (err) => err.statusCode === 400 && /privateKey/.test(err.message) && /projectCode/.test(err.message),
  );
}

async function testAmazonVerify() {
  let calls = stubFetch((url) => {
    if (url === 'https://api.amazon.com/auth/o2/token') {
      return makeRes(200, { access_token: 'lwa-token', expires_in: 3600 });
    }
    if (url === 'https://sellingpartnerapi-eu.amazon.com/sellers/v1/marketplaceParticipations') {
      return makeRes(200, amazonParticipations('ARBP9OOSHTCHU', true, 'Amazon.eg'));
    }
    throw new Error(`unexpected url ${url}`);
  });
  const result = await connectionService.verifyCredentials({
    platform: 'amazon',
    country: 'EGY',
    credentials: { apiKey: 'cid', apiSecret: 'csecret', refreshToken: 'rt' },
  });
  assert.strictEqual(result.verified, true);
  assert.strictEqual(result.accountName, 'Amazon.eg');
  assert.strictEqual(result.credentials.refreshToken, 'rt');
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[0].options.method, 'POST');
  assert.strictEqual(calls[0].options.redirect, 'error');
  assert.ok(calls[0].options.signal, 'every fetch must use AbortSignal.timeout');
  assert.strictEqual(calls[1].options.headers['x-amz-access-token'], 'lwa-token');

  stubFetch((url) => {
    if (url.includes('auth/o2/token')) return makeRes(200, { access_token: 'lwa-token' });
    return makeRes(200, amazonParticipations('ARBP9OOSHTCHU', false));
  });
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'amazon',
      country: 'EGY',
      credentials: { apiKey: 'cid', apiSecret: 'csecret', refreshToken: 'rt' },
    }),
    (err) => err.statusCode === 400 && /لا يبيع/.test(err.message),
  );

  stubFetch(() => makeRes(400, { error: 'invalid_grant', error_description: 'secret csecret bad' }));
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'amazon',
      country: 'EGY',
      credentials: { apiKey: 'cid', apiSecret: 'super-secret-value', refreshToken: 'rt' },
    }),
    (err) => err.statusCode === 400 && /Amazon/.test(err.message) && !err.message.includes('super-secret-value'),
  );

  stubFetch(() => { throw new Error('ECONNRESET'); });
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'amazon',
      country: 'EGY',
      credentials: { apiKey: 'cid', apiSecret: 'csecret', refreshToken: 'rt' },
    }),
    (err) => err.statusCode === 424 && /حاول مرة أخرى/.test(err.message),
  );

  stubFetch(() => makeRes(502, {}));
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'amazon',
      country: 'EGY',
      credentials: { apiKey: 'cid', apiSecret: 'csecret', refreshToken: 'rt' },
    }),
    (err) => err.statusCode === 424 && /حاول مرة أخرى/.test(err.message),
  );
}

async function testNoonVerify() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const calls = stubFetch((url) => {
    if (url === 'https://noon-api-gateway.noon.partners/identity/public/v1/api/login') {
      return makeRes(200, { ok: true }, { setCookies: ['noon_session=abc123; Path=/; HttpOnly', 'other=1; Path=/'] });
    }
    if (url === 'https://noon-api-gateway.noon.partners/identity/v1/whoami') {
      return makeRes(200, { user_code: 'U-1', username: 'noon-seller' });
    }
    throw new Error(`unexpected url ${url}`);
  });
  const result = await connectionService.verifyCredentials({
    platform: 'noon',
    country: 'EGY',
    credentials: { keyId: 'key-1', privateKey: pem.replace(/\n/g, '\\n'), projectCode: 'proj-1' },
  });
  assert.strictEqual(result.verified, true);
  assert.strictEqual(result.accountName, 'noon-seller');
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[0].options.headers['User-Agent'], 'MaxP-OmniSeller/1.0');
  assert.strictEqual(calls[1].options.headers['User-Agent'], 'MaxP-OmniSeller/1.0');
  assert.strictEqual(calls[1].options.headers.Cookie, 'noon_session=abc123; other=1');
  const loginBody = JSON.parse(calls[0].options.body);
  assert.strictEqual(loginBody.default_project_code, 'proj-1');
  const decoded = jwt.verify(loginBody.token, publicPem, { algorithms: ['RS256'] });
  assert.strictEqual(decoded.sub, 'key-1');
  assert.ok(decoded.jti);
  assert.ok(decoded.iat);

  let fetchCalls = stubFetch(() => { throw new Error('should not fetch'); });
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'noon',
      country: 'EGY',
      credentials: { keyId: 'key-1', privateKey: 'not-a-pem', projectCode: 'proj-1' },
    }),
    (err) => err.statusCode === 400 && /privateKey/.test(err.message),
  );
  assert.strictEqual(fetchCalls.length, 0);

  stubFetch(() => makeRes(401, { message: 'unauthorized' }));
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'noon',
      country: 'EGY',
      credentials: { keyId: 'key-1', privateKey: pem, projectCode: 'proj-1' },
    }),
    (err) => err.statusCode === 400 && /Noon/.test(err.message),
  );

  stubFetch(() => { throw new Error('timeout'); });
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'noon',
      country: 'EGY',
      credentials: { keyId: 'key-1', privateKey: pem, projectCode: 'proj-1' },
    }),
    (err) => err.statusCode === 424 && /حاول مرة أخرى/.test(err.message),
  );
}

async function testJumiaVerifyAndRotation() {
  let calls = stubFetch(() => { throw new Error('should not fetch'); });
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'jumia',
      country: 'KSA',
      credentials: { clientId: 'cid', refreshToken: 'rt' },
    }),
    (err) => err.statusCode === 400 && /مصر/.test(err.message),
  );
  assert.strictEqual(calls.length, 0);

  stubFetch((url) => {
    if (url === 'https://vendor-api.jumia.com/token') {
      return makeRes(200, { access_token: 'access-1', refresh_token: 'rotated-1' });
    }
    if (url === 'https://vendor-api.jumia.com/shops') {
      return makeRes(200, [{ id: 1, name: 'Jumia Egypt Store', businessClients: [{ countryCode: 'EG', status: 'active' }] }]);
    }
    throw new Error(`unexpected url ${url}`);
  });
  const result = await connectionService.verifyCredentials({
    platform: 'jumia',
    country: 'EGY',
    credentials: { clientId: 'cid', refreshToken: 'old-rt' },
  });
  assert.strictEqual(result.verified, true);
  assert.strictEqual(result.accountName, 'Jumia Egypt Store');
  assert.strictEqual(result.credentials.refreshToken, 'rotated-1');

  // /shops fails after token success: rotated token must still be returned.
  stubFetch((url) => {
    if (url.endsWith('/token')) return makeRes(200, { access_token: 'access-2', refresh_token: 'rotated-2' });
    return makeRes(500, {});
  });
  const partial = await connectionService.verifyCredentials({
    platform: 'jumia',
    country: 'EGY',
    credentials: { clientId: 'cid', refreshToken: 'old-rt' },
  });
  assert.strictEqual(partial.verified, false);
  assert.strictEqual(partial.credentials.refreshToken, 'rotated-2');
  assert.ok(partial.message);

  // Country absent.
  stubFetch((url) => {
    if (url.endsWith('/token')) return makeRes(200, { access_token: 'access-3', refresh_token: 'rotated-3' });
    return makeRes(200, [{ id: 2, name: 'Jumia KSA', businessClients: [{ countryCode: 'SA', status: 'active' }] }]);
  });
  const absent = await connectionService.verifyCredentials({
    platform: 'jumia',
    country: 'EGY',
    credentials: { clientId: 'cid', refreshToken: 'old-rt' },
  });
  assert.strictEqual(absent.verified, false);
  assert.strictEqual(absent.credentials.refreshToken, 'rotated-3');
  assert.ok(absent.message);

  stubFetch(() => makeRes(400, { error: 'invalid_grant' }));
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'jumia',
      country: 'EGY',
      credentials: { clientId: 'cid', refreshToken: 'old-rt' },
    }),
    (err) => err.statusCode === 400 && /Jumia/.test(err.message),
  );

  stubFetch(() => { throw new Error('network down'); });
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'jumia',
      country: 'EGY',
      credentials: { clientId: 'cid', refreshToken: 'old-rt' },
    }),
    (err) => err.statusCode === 424 && /حاول مرة أخرى/.test(err.message),
  );

  // Rotation persisted on verify of saved connection.
  const prisma = createFakePrisma([
    makeRow({
      platform: 'jumia',
      country: 'EGY',
      status: 'CONFIGURED',
      encryptedConfig: ops.encryptConfig({ clientId: 'cid', refreshToken: 'old-rt' }),
    }),
  ]);
  stubFetch((url) => {
    if (url.endsWith('/token')) return makeRes(200, { access_token: 'access-4', refresh_token: 'rotated-4' });
    return makeRes(200, [{ id: 1, name: 'Jumia Egypt', businessClients: [{ countryCode: 'EG', status: 'active' }] }]);
  });
  const verified = await connectionService.verifySavedConnection('company-a', 'jumia', 'EGY', prisma);
  assert.strictEqual(verified.status, 'CONNECTED');
  assert.strictEqual(verified.accountName, 'Jumia Egypt');
  const savedRow = prisma.rows.get('company-a|jumia|EGY');
  assert.strictEqual(ops.decryptConfig(savedRow.encryptedConfig).refreshToken, 'rotated-4');

  // Rotation persisted even when /shops fails; status left untouched on network failure.
  const prismaFail = createFakePrisma([
    makeRow({
      platform: 'jumia',
      country: 'EGY',
      status: 'CONFIGURED',
      encryptedConfig: ops.encryptConfig({ clientId: 'cid', refreshToken: 'old-rt' }),
    }),
  ]);
  stubFetch((url) => {
    if (url.endsWith('/token')) return makeRes(200, { access_token: 'access-5', refresh_token: 'rotated-5' });
    throw new Error('network down');
  });
  const partialSaved = await connectionService.verifySavedConnection('company-a', 'jumia', 'EGY', prismaFail);
  assert.strictEqual(partialSaved.status, 'CONFIGURED');
  const savedRowFail = prismaFail.rows.get('company-a|jumia|EGY');
  assert.strictEqual(ops.decryptConfig(savedRowFail.encryptedConfig).refreshToken, 'rotated-5');
}

async function testShopifyVerify() {
  let calls = stubFetch((url) => {
    if (url === 'https://demo-store.myshopify.com/admin/api/2024-10/shop.json') {
      return makeRes(200, { shop: { name: 'Demo Store', currency: 'EGP' } });
    }
    throw new Error(`unexpected url ${url}`);
  });
  const result = await connectionService.verifyCredentials({
    platform: 'shopify',
    country: 'EGY',
    credentials: { storeUrl: 'https://demo-store.myshopify.com/', apiSecret: 'shpat_x' },
  });
  assert.strictEqual(result.verified, true);
  assert.strictEqual(result.accountName, 'Demo Store');
  assert.strictEqual(calls[0].options.headers['X-Shopify-Access-Token'], 'shpat_x');

  for (const badHost of ['evil.myshopify.com.attacker.com', 'localhost', 'demo.myshopify.com:8443', 'shop.myshopify.com/path', '-bad.myshopify.com']) {
    calls = stubFetch(() => { throw new Error('should not fetch'); });
    await assert.rejects(
      () => connectionService.verifyCredentials({
        platform: 'shopify',
        country: 'EGY',
        credentials: { storeUrl: badHost, apiSecret: 'shpat_x' },
      }),
      (err) => err.statusCode === 400,
    );
    assert.strictEqual(calls.length, 0, `shopify must block host ${badHost}`);
  }

  stubFetch(() => makeRes(401, { errors: 'Unauthorized' }));
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'shopify',
      country: 'EGY',
      credentials: { storeUrl: 'demo-store.myshopify.com', apiSecret: 'bad' },
    }),
    (err) => err.statusCode === 400 && /Shopify/.test(err.message),
  );

  stubFetch(() => { throw new Error('network'); });
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'shopify',
      country: 'EGY',
      credentials: { storeUrl: 'demo-store.myshopify.com', apiSecret: 'shpat_x' },
    }),
    (err) => err.statusCode === 424 && /حاول مرة أخرى/.test(err.message),
  );
}

async function testWooCommerceAndSsrf() {
  for (const badUrl of [
    'http://localhost/wp',
    'https://127.0.0.1',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.5',
    'https://[::1]',
    'https://metadata.google.internal',
  ]) {
    const calls = stubFetch(() => { throw new Error('should not fetch'); });
    await assert.rejects(
      () => connectionService.verifyCredentials({
        platform: 'woocommerce',
        country: 'EGY',
        credentials: { storeUrl: badUrl, apiKey: 'ck', apiSecret: 'cs' },
      }),
      (err) => err.statusCode === 400,
    );
    assert.strictEqual(calls.length, 0, `woocommerce must block SSRF url ${badUrl}`);
  }

  dns.promises.lookup = async () => [{ address: '93.184.216.34', family: 4 }];
  const calls = stubFetch((url) => {
    if (url === 'https://shop.example.com/wp-json/wc/v3/system_status') {
      return makeRes(200, { environment: { site_url: 'https://shop.example.com' }, settings: { currency: 'EGP' } });
    }
    throw new Error(`unexpected url ${url}`);
  });
  const result = await connectionService.verifyCredentials({
    platform: 'woocommerce',
    country: 'EGY',
    credentials: { storeUrl: 'https://shop.example.com/', apiKey: 'ck', apiSecret: 'cs' },
  });
  assert.strictEqual(result.verified, true);
  assert.strictEqual(result.accountName, 'https://shop.example.com');
  assert.ok(calls[0].options.headers.Authorization.startsWith('Basic '));

  stubFetch(() => makeRes(403, {}));
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'woocommerce',
      country: 'EGY',
      credentials: { storeUrl: 'https://shop.example.com', apiKey: 'ck', apiSecret: 'cs' },
    }),
    (err) => err.statusCode === 400 && /WooCommerce/.test(err.message),
  );

  stubFetch(() => makeRes(502, {}));
  await assert.rejects(
    () => connectionService.verifyCredentials({
      platform: 'woocommerce',
      country: 'EGY',
      credentials: { storeUrl: 'https://shop.example.com', apiKey: 'ck', apiSecret: 'cs' },
    }),
    (err) => err.statusCode === 424 && /حاول مرة أخرى/.test(err.message),
  );
}

async function testUnsupportedAutoVerifyPlatforms() {
  for (const platform of ['trendyol', 'zid', 'shein']) {
    const calls = stubFetch(() => { throw new Error('should not fetch'); });
    const result = await connectionService.verifyCredentials({
      platform,
      country: 'EGY',
      credentials: { apiKey: 'k', apiSecret: 's' },
    });
    assert.strictEqual(result.verified, false);
    assert.ok(result.message && result.message.includes('التحقق الآلي غير متاح'));
    assert.strictEqual(calls.length, 0);
  }
}

async function testSaveAndVerifyRoutesService() {
  // Failed save leaves existing row untouched.
  const existing = makeRow();
  const prisma = createFakePrisma([existing]);
  stubFetch(() => makeRes(400, { error: 'invalid_grant' }));
  await assert.rejects(
    () => connectionService.saveVerifiedConnection({
      companyId: 'company-a',
      platform: 'amazon',
      country: 'EGY',
      storeName: 'New store',
      credentials: { apiKey: 'new-cid', apiSecret: 'new-secret', refreshToken: 'new-rt' },
      prisma,
    }),
    (err) => err.statusCode === 400,
  );
  const untouched = prisma.rows.get('company-a|amazon|EGY');
  assert.strictEqual(untouched.encryptedConfig, existing.encryptedConfig);
  assert.strictEqual(untouched.status, 'CONNECTED');
  assert.strictEqual(ops.decryptConfig(untouched.encryptedConfig).refreshToken, 'old-refresh');

  // Successful save stores only known fields and marks CONNECTED with lastSyncAt.
  stubFetch((url) => {
    if (url.includes('auth/o2/token')) return makeRes(200, { access_token: 'lwa' });
    return makeRes(200, amazonParticipations('ARBP9OOSHTCHU', true, 'Amazon.eg'));
  });
  const saved = await connectionService.saveVerifiedConnection({
    companyId: 'company-a',
    platform: 'amazon',
    country: 'EGY',
    storeName: 'My Amazon',
    credentials: { apiKey: 'cid2', apiSecret: 'sec2', refreshToken: 'rt2', extra: 'drop-me' },
    prisma,
  });
  assert.strictEqual(saved.status, 'CONNECTED');
  assert.strictEqual(saved.accountName, 'Amazon.eg');
  assert.strictEqual(saved.message, null);
  const row = prisma.rows.get('company-a|amazon|EGY');
  assert.ok(row.lastSyncAt instanceof Date);
  assert.deepStrictEqual(ops.decryptConfig(row.encryptedConfig), { apiKey: 'cid2', apiSecret: 'sec2', refreshToken: 'rt2' });

  // No-auto-verify platform saves CONFIGURED with message.
  const noCheck = await connectionService.saveVerifiedConnection({
    companyId: 'company-a',
    platform: 'trendyol',
    country: 'EGY',
    storeName: 'Trendyol',
    credentials: { apiKey: 'k1', apiSecret: 's1', extra: 'x' },
    prisma,
  });
  assert.strictEqual(noCheck.status, 'CONFIGURED');
  assert.ok(noCheck.message);
  const noCheckRow = prisma.rows.get('company-a|trendyol|EGY');
  assert.deepStrictEqual(ops.decryptConfig(noCheckRow.encryptedConfig), { apiKey: 'k1', apiSecret: 's1' });

  // Verify with no saved row -> 404.
  await assert.rejects(
    () => connectionService.verifySavedConnection('company-a', 'noon', 'EGY', prisma),
    (err) => err.statusCode === 404,
  );

  // Re-check rejected credentials -> status ERROR.
  stubFetch(() => makeRes(401, { error: 'invalid_grant' }));
  const rejected = await connectionService.verifySavedConnection('company-a', 'amazon', 'EGY', prisma);
  assert.strictEqual(rejected.status, 'ERROR');
  assert.ok(rejected.message);
  assert.strictEqual(prisma.rows.get('company-a|amazon|EGY').status, 'ERROR');

  // Re-check network failure -> status left unchanged.
  const prismaNet = createFakePrisma([makeRow()]);
  stubFetch(() => { throw new Error('offline'); });
  const netResult = await connectionService.verifySavedConnection('company-a', 'amazon', 'EGY', prismaNet);
  assert.strictEqual(netResult.status, 'CONNECTED');
  assert.ok(/حاول مرة أخرى/.test(netResult.message));
  assert.strictEqual(prismaNet.rows.get('company-a|amazon|EGY').status, 'CONNECTED');
}

async function testAmazonEnvSecretAndOAuthFlags() {
  const prevClientId = process.env.AMAZON_SP_API_CLIENT_ID;
  const prevSecret = process.env.AMAZON_SP_API_CLIENT_SECRET;
  const prevPublished = process.env.AMAZON_SP_API_APP_PUBLISHED;
  const prevAppId = process.env.AMAZON_SP_API_APP_ID;
  try {
    process.env.AMAZON_SP_API_CLIENT_ID = 'env-client-id';
    process.env.AMAZON_SP_API_CLIENT_SECRET = 'env-secret-new';
    const prisma = createFakePrisma([
      makeRow({
        authMode: 'SP_API_OAUTH',
        encryptedConfig: ops.encryptConfig({
          apiKey: 'env-client-id',
          apiSecret: 'env-secret-old',
          refreshToken: 'rt-1',
        }),
      }),
    ]);
    const calls = stubFetch((url) => {
      if (url.includes('auth/o2/token')) return makeRes(200, { access_token: 'lwa' });
      return makeRes(200, amazonParticipations('ARBP9OOSHTCHU', true));
    });
    const verified = await connectionService.verifySavedConnection('company-a', 'amazon', 'EGY', prisma);
    assert.strictEqual(verified.status, 'CONNECTED');
    const lwaBody = new URLSearchParams(calls[0].options.body);
    assert.strictEqual(lwaBody.get('client_secret'), 'env-secret-new');

    process.env.AMAZON_SP_API_APP_PUBLISHED = '';
    const betaUrl = ops.buildAmazonOAuthConsentUrl('EGY', 'amzn1.sp.solution.demo').oauthUrl;
    assert.ok(betaUrl.includes('version=beta'));
    process.env.AMAZON_SP_API_APP_PUBLISHED = 'true';
    const publishedUrl = ops.buildAmazonOAuthConsentUrl('EGY', 'amzn1.sp.solution.demo').oauthUrl;
    assert.ok(!publishedUrl.includes('version=beta'));

    process.env.AMAZON_SP_API_APP_ID = 'amzn1.sp.solution.demo';
    const oauth = ops.buildAmazonOAuthConsentUrl('EGY', undefined, { companyId: 'company-a', userId: 'user-a' });
    const state = new URL(oauth.oauthUrl).searchParams.get('state');
    stubFetch((url) => {
      if (url.includes('auth/o2/token')) return makeRes(200, { refresh_token: 'oauth-rt', access_token: 'lwa' });
      return makeRes(200, amazonParticipations('ARBP9OOSHTCHU', false));
    });
    const oauthPrisma = createFakePrisma([]);
    await assert.rejects(
      () => ops.exchangeAmazonOAuthCode({
        companyId: 'company-a',
        userId: 'user-a',
        code: 'auth-code',
        state,
        clientId: 'cid',
        clientSecret: 'csec',
      }, oauthPrisma),
      (err) => err.statusCode === 400 && /لا يبيع/.test(err.message),
    );
    assert.strictEqual(oauthPrisma.rows.size, 0);
  } finally {
    if (prevClientId === undefined) delete process.env.AMAZON_SP_API_CLIENT_ID;
    else process.env.AMAZON_SP_API_CLIENT_ID = prevClientId;
    if (prevSecret === undefined) delete process.env.AMAZON_SP_API_CLIENT_SECRET;
    else process.env.AMAZON_SP_API_CLIENT_SECRET = prevSecret;
    if (prevPublished === undefined) delete process.env.AMAZON_SP_API_APP_PUBLISHED;
    else process.env.AMAZON_SP_API_APP_PUBLISHED = prevPublished;
    if (prevAppId === undefined) delete process.env.AMAZON_SP_API_APP_ID;
    else process.env.AMAZON_SP_API_APP_ID = prevAppId;
  }
}

async function testLookupUsesSavedConnectionAndControllerCompany() {
  const originalLookup = ops.lookupAmazonCatalog;
  let captured;
  try {
    ops.lookupAmazonCatalog = async (payload) => {
      captured = payload;
      return { items: [] };
    };
    const res = mockRes();
    await controller.lookupAmazonCatalog({
      body: { companyId: 'other-company', country: 'KSA', keywords: 'lamp' },
      user: { companyId: 'company-a' },
    }, res);
    assert.strictEqual(captured.companyId, 'company-a');
    assert.strictEqual(res.body.success, true);
  } finally {
    ops.lookupAmazonCatalog = originalLookup;
  }

  const lookupPrisma = createFakePrisma([
    makeRow({
      companyId: 'lookup-company',
      encryptedConfig: ops.encryptConfig({ apiKey: 'cid', apiSecret: 'csec', refreshToken: 'rt' }),
    }),
  ]);
  const calls = stubFetch((url) => {
    if (url.includes('auth/o2/token')) return makeRes(200, { access_token: 'lwa' });
    if (url.includes('/catalog/2022-04-01/items')) return makeRes(200, { items: [{ asin: 'B1' }] });
    throw new Error(`unexpected url ${url}`);
  });
  const result = await ops.lookupAmazonCatalog({ companyId: 'lookup-company', country: 'EGY', keywords: 'lamp', prisma: lookupPrisma });
  assert.strictEqual(result.marketplaceId, 'ARBP9OOSHTCHU');
  assert.ok(calls[1].url.startsWith('https://sellingpartnerapi-eu.amazon.com/catalog/2022-04-01/items?'));
  assert.ok(calls[1].url.includes('marketplaceIds=ARBP9OOSHTCHU'));

  // Explicit raw credentials keep sandbox US behaviour.
  const sandboxCalls = stubFetch((url) => {
    if (url.includes('auth/o2/token')) return makeRes(200, { access_token: 'lwa' });
    return makeRes(200, { items: [] });
  });
  const sandbox = await ops.lookupAmazonCatalog({
    companyId: 'lookup-company',
    country: 'EGY',
    clientId: 'cid',
    clientSecret: 'csec',
    refreshToken: 'rt',
  });
  assert.strictEqual(sandbox.marketplaceId, 'ATVPDKIKX0DER');
  assert.ok(sandboxCalls[1].url.startsWith('https://sandbox.sellingpartnerapi-na.amazon.com/catalog/2022-04-01/items?'));
}

async function run() {
  try {
    await testBlankAndFieldNormalization();
    await testAmazonVerify();
    await testNoonVerify();
    await testJumiaVerifyAndRotation();
    await testShopifyVerify();
    await testWooCommerceAndSsrf();
    await testUnsupportedAutoVerifyPlatforms();
    await testSaveAndVerifyRoutesService();
    await testAmazonEnvSecretAndOAuthFlags();
    await testLookupUsesSavedConnectionAndControllerCompany();
    console.log('ALL OMNISELLER CONNECTION VERIFY TESTS PASSED');
  } finally {
    global.fetch = originalFetch;
    dns.promises.lookup = originalDnsLookup;
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
