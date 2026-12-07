'use strict';

const crypto = require('crypto');

function createVirtualRouter() {
  const stack = [];
  const register = (method, pathOrFn, ...fns) => {
    if (typeof pathOrFn === 'function') {
      stack.push({ method: 'USE', path: '*', handlers: [pathOrFn, ...fns] });
    } else {
      stack.push({ method, path: pathOrFn, handlers: fns });
    }
  };
  return {
    use: (pathOrFn, ...fns) => register('USE', pathOrFn, ...fns),
    get: (p, ...fns) => register('GET', p, ...fns),
    post: (p, ...fns) => register('POST', p, ...fns),
    put: (p, ...fns) => register('PUT', p, ...fns),
    patch: (p, ...fns) => register('PATCH', p, ...fns),
    delete: (p, ...fns) => register('DELETE', p, ...fns),
    async dispatch({ method, url, headers = {}, body = {}, query = {} }) {
      const normalizedHeaders = {};
      for (const [k, v] of Object.entries(headers)) normalizedHeaders[k.toLowerCase()] = v;
      const [cleanPath, qs] = url.split('?');
      const parsedQuery = { ...query };
      if (qs) {
        for (const pair of qs.split('&')) {
          const [qk, qv] = pair.split('=');
          if (qk) parsedQuery[decodeURIComponent(qk)] = decodeURIComponent(qv || '');
        }
      }
      const req = {
        method: method.toUpperCase(),
        path: cleanPath,
        url: cleanPath,
        originalUrl: url,
        protocol: 'https',
        get: (h) => normalizedHeaders[h.toLowerCase()] || 'maxp.online',
        headers: normalizedHeaders,
        body,
        query: parsedQuery,
        params: {},
      };
      const res = {
        statusCode: 200,
        body: null,
        headersMap: {},
        on() {},
        once() {},
        setHeader(k, v) {
          this.headersMap[k] = v;
        },
        set(k, v) {
          this.headersMap[k] = v;
        },
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          this.body = payload;
          return this;
        },
        send(payload) {
          this.body = payload;
          return this;
        },
      };

      const matchPath = (pattern, actual) => {
        if (pattern === '*') return {};
        const pSegs = pattern.split('/').filter(Boolean);
        const aSegs = actual.split('/').filter(Boolean);
        if (pSegs.length !== aSegs.length) return null;
        const params = {};
        for (let i = 0; i < pSegs.length; i += 1) {
          if (pSegs[i].startsWith(':')) {
            params[pSegs[i].slice(1)] = aSegs[i];
          } else if (pSegs[i] !== aSegs[i]) {
            return null;
          }
        }
        return params;
      };

      for (const entry of stack) {
        const reqPath = String(req.url || cleanPath).split('?')[0];
        if (entry.method === 'USE') {
          if (entry.path === '*' || reqPath.startsWith(entry.path)) {
            for (const fn of entry.handlers) {
              let nextCalled = false;
              await fn(req, res, () => { nextCalled = true; });
              if (!nextCalled || res.body !== null) return res;
            }
          }
          continue;
        }
        if (entry.method !== req.method) continue;
        const params = matchPath(entry.path, reqPath);
        if (!params) continue;
        req.params = params;
        for (const fn of entry.handlers) {
          let nextCalled = false;
          await fn(req, res, () => { nextCalled = true; });
          if (res.body !== null) return res;
          if (!nextCalled) return res;
        }
        return res;
      }
      res.statusCode = 404;
      res.body = { success: false, message: 'Not Found' };
      return res;
    },
  };
}

jest.mock('express', () => ({ Router: () => createVirtualRouter() }), { virtual: true });
jest.mock('../../controller/videoGenerationController', () => ({
  generateVideo: jest.fn(),
  getVideoStatus: jest.fn(),
  getHistory: jest.fn(),
}), { virtual: true });

const sha256 = (val) => crypto.createHash('sha256').update(String(val)).digest('hex');

const mockLiveKey = 'mxp_live_111122223333444455556666';
const mockTestKey = 'mxp_test_aaaabbbbccccddddeeeeffff';

const makeInMemoryPrisma = () => {
  const oauthApps = new Map();
  const oauthCodes = new Map();
  const oauthInstalls = new Map();
  const webhooks = new Map();
  const webhookLogs = [];
  const idempotencyStore = new Map();
  const warehouses = new Map([
    ['wh-alex', { id: 'wh-alex', companyId: 'comp-1', name: 'Alexandria Hub', location: 'Alexandria', isActive: true }],
  ]);
  const inventories = new Map([
    ['prod-1:wh-alex', {
      id: 'inv-1',
      productId: 'prod-1',
      warehouseId: 'wh-alex',
      batchNumber: null,
      quantity: 12,
      reserved: 2,
      available: 10,
      product: { id: 'prod-1', companyId: 'comp-1', name: 'Product 1', sku: 'SKU-1', isActive: true, trackInventory: true },
    }],
  ]);

  const metafields = new Map();

  const allScopes = [
    'products:read', 'products:write',
    'inventory:read', 'inventory:write',
    'orders:read', 'orders:write',
    'customers:read', 'customers:write',
    'webhooks:read', 'webhooks:write',
    'metafields:read', 'metafields:write',
  ];

  const credentials = new Map([
    [sha256(mockLiveKey), {
      id: 'cred-live-1',
      name: 'Live Full Key',
      keyPrefix: mockLiveKey.slice(0, 14),
      keyHash: sha256(mockLiveKey),
      credentialType: 'API',
      environment: 'LIVE',
      companyId: 'comp-1',
      scopes: allScopes,
      rateLimitPerMin: 250,
      isActive: true,
      expiresAt: null,
      revokedAt: null,
    }],
    [sha256(mockTestKey), {
      id: 'cred-test-1',
      name: 'Sandbox Key',
      keyPrefix: mockTestKey.slice(0, 14),
      keyHash: sha256(mockTestKey),
      credentialType: 'API',
      environment: 'TEST',
      companyId: 'comp-1',
      scopes: allScopes,
      rateLimitPerMin: 250,
      isActive: true,
      expiresAt: null,
      revokedAt: null,
    }],
  ]);

  let seq = 1;
  return {
    $executeRawUnsafe: jest.fn(async () => 0),
    $queryRawUnsafe: jest.fn(async () => []),
    externalApiIdempotencyKey: {
      findUnique: jest.fn(async ({ where }) => idempotencyStore.get(`${where.companyId_keyHash.companyId}:${where.companyId_keyHash.keyHash}`) || null),
      upsert: jest.fn(async ({ where, create, update }) => {
        const k = `${where.companyId_keyHash.companyId}:${where.companyId_keyHash.keyHash}`;
        const existing = idempotencyStore.get(k);
        const next = existing ? { ...existing, ...update } : { id: `idem-${seq++}`, ...create };
        idempotencyStore.set(k, next);
        return next;
      }),
    },
    warehouse: {
      findFirst: jest.fn(async ({ where }) => {
        const w = warehouses.get(where.id);
        if (!w || w.companyId !== where.companyId) return null;
        if (where.isActive !== undefined && w.isActive !== where.isActive) return null;
        return w;
      }),
    },
    inventory: {
      findFirst: jest.fn(async ({ where }) => inventories.get(`${where.productId}:${where.warehouseId}`) || null),
      findMany: jest.fn(async ({ where }) => [...inventories.values()].filter((r) => r.warehouseId === where.warehouseId)),
      count: jest.fn(async ({ where }) => [...inventories.values()].filter((r) => r.warehouseId === where.warehouseId).length),
      create: jest.fn(async ({ data }) => {
        const row = { id: `inv-${seq++}`, ...data };
        inventories.set(`${data.productId}:${data.warehouseId}`, row);
        return row;
      }),
      update: jest.fn(async ({ where, data }) => {
        const row = [...inventories.values()].find((r) => r.id === where.id);
        Object.assign(row, data);
        return row;
      }),
      aggregate: jest.fn(async ({ where }) => {
        const list = [...inventories.values()].filter((r) => (!where?.productId || r.productId === where.productId));
        return {
          _sum: { quantity: list.reduce((s, r) => s + Number(r.quantity || 0), 0) },
          _count: { id: list.length },
        };
      }),
    },
    merchantApiCredential: {
      findUnique: jest.fn(async ({ where }) => credentials.get(where.keyHash) || null),
      update: jest.fn(async () => ({})),
    },
    merchantApiUsageLog: {
      create: jest.fn(async () => ({})),
      count: jest.fn(async () => 0),
    },
    developerOAuthApp: {
      create: jest.fn(async ({ data }) => {
        const row = { id: `app-${seq++}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        oauthApps.set(row.clientId, row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }) => oauthApps.get(where.clientId) || null),
      findFirst: jest.fn(async ({ where }) =>
        [...oauthApps.values()].find(
          (a) =>
            (!where?.id || a.id === where.id) &&
            (!where?.ownerCompanyId || a.ownerCompanyId === where.ownerCompanyId),
        ) || null,
      ),
      findMany: jest.fn(async ({ where } = {}) =>
        [...oauthApps.values()].filter(
          (a) =>
            (!where?.ownerCompanyId || a.ownerCompanyId === where.ownerCompanyId) &&
            (where?.isActive === undefined || a.isActive === where.isActive) &&
            (!where?.distributionType || a.distributionType === where.distributionType) &&
            (!where?.reviewStatus || a.reviewStatus === where.reviewStatus),
        ),
      ),
      update: jest.fn(async ({ where, data }) => {
        const row = [...oauthApps.values()].find((a) => a.id === where.id);
        Object.assign(row, data);
        return row;
      }),
      deleteMany: jest.fn(async () => ({ count: 1 })),
    },
    developerOAuthCode: {
      create: jest.fn(async ({ data }) => {
        oauthCodes.set(data.codeHash, { ...data, consumedAt: null });
        return data;
      }),
      findUnique: jest.fn(async ({ where }) => oauthCodes.get(where.codeHash) || null),
      update: jest.fn(async ({ where, data }) => {
        const row = oauthCodes.get(where.codeHash);
        Object.assign(row, data);
        return row;
      }),
    },
    developerOAuthInstallation: {
      create: jest.fn(async ({ data }) => {
        const row = { id: `inst-${seq++}`, revokedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data };
        oauthInstalls.set(row.id, row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }) => {
        for (const inst of oauthInstalls.values()) {
          if (where.accessTokenHash && inst.accessTokenHash === where.accessTokenHash) return inst;
          if (where.refreshTokenHash && inst.refreshTokenHash === where.refreshTokenHash) return inst;
        }
        return null;
      }),
      findMany: jest.fn(async ({ where }) =>
        [...oauthInstalls.values()].filter((i) => i.companyId === where.companyId && !i.revokedAt),
      ),
      update: jest.fn(async ({ where, data }) => {
        const inst = oauthInstalls.get(where.id);
        Object.assign(inst, data, { updatedAt: new Date() });
        return inst;
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        let count = 0;
        for (const inst of oauthInstalls.values()) {
          if (inst.id === where.id && inst.companyId === where.companyId && !inst.revokedAt) {
            Object.assign(inst, data);
            count += 1;
          }
        }
        return { count };
      }),
    },
    product: {
      count: jest.fn(async () => 4),
      findMany: jest.fn(async ({ take }) => {
        const rows = [
          { id: 'prod-4', name: 'Product 4', price: 100, stock: 5, createdAt: new Date('2026-12-04T00:00:00Z') },
          { id: 'prod-3', name: 'Product 3', price: 120, stock: 3, createdAt: new Date('2026-12-03T00:00:00Z') },
          { id: 'prod-2', name: 'Product 2', price: 140, stock: 2, createdAt: new Date('2026-12-02T00:00:00Z') },
          { id: 'prod-1', name: 'Product 1', price: 160, stock: 1, createdAt: new Date('2026-12-01T00:00:00Z') },
        ];
        return rows.slice(0, take || rows.length);
      }),
      create: jest.fn(async ({ data }) => ({ id: 'prod-new', ...data })),
      findFirst: jest.fn(async ({ where }) => ({ id: where.id, companyId: 'comp-1', name: 'Existing', price: 90, stock: 10, trackInventory: true })),
      update: jest.fn(async ({ where, data }) => ({ id: where.id, ...data })),
    },
    customer: {
      findFirst: jest.fn(async () => null),
      create: jest.fn(async ({ data }) => ({ id: 'cust-1', ...data })),
      update: jest.fn(async ({ where, data }) => ({ id: where.id, ...data })),
    },
    order: {
      findFirst: jest.fn(async ({ where }) => ({
        id: where.id || 'ord-1',
        orderNumber: 'ORD-1001',
        status: 'PENDING',
        paymentStatus: 'PENDING',
        total: 250,
      })),
      update: jest.fn(async ({ where, data }) => ({
        id: where.id,
        orderNumber: 'ORD-1001',
        status: data.status || 'CONFIRMED',
        paymentStatus: data.paymentStatus || 'COMPLETED',
        total: 250,
        turboTrackingNumber: data.turboTrackingNumber || null,
      })),
    },
    orderWebhookConfig: {
      findMany: jest.fn(async () => [...webhooks.values()]),
      findFirst: jest.fn(async ({ where }) => webhooks.get(where.id) || null),
      create: jest.fn(async ({ data }) => {
        const row = { id: `wh-${seq++}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        webhooks.set(row.id, row);
        return row;
      }),
      update: jest.fn(async ({ where, data }) => {
        const row = webhooks.get(where.id);
        Object.assign(row, data);
        return row;
      }),
      deleteMany: jest.fn(async ({ where }) => ({ count: webhooks.delete(where.id) ? 1 : 0 })),
    },
    orderWebhookLog: {
      findMany: jest.fn(async () => webhookLogs),
    },
    resourceMetafield: {
      findMany: jest.fn(async ({ where }) =>
        [...metafields.values()].filter(
          (m) => m.companyId === where.companyId
            && (!where.ownerType || m.ownerType === where.ownerType)
            && (!where.ownerId || m.ownerId === where.ownerId)
            && (!where.namespace || m.namespace === where.namespace)
            && (!where.key || m.key === where.key),
        ),
      ),
      findFirst: jest.fn(async ({ where }) => {
        const m = metafields.get(where.id);
        return m && m.companyId === where.companyId ? m : null;
      }),
      upsert: jest.fn(async ({ where, create, update }) => {
        const u = where.companyId_ownerType_ownerId_namespace_key;
        const composite = `${u.companyId}:${u.ownerType}:${u.ownerId}:${u.namespace}:${u.key}`;
        const existing = [...metafields.values()].find((m) => `${m.companyId}:${m.ownerType}:${m.ownerId}:${m.namespace}:${m.key}` === composite);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const row = { id: `mf-${seq++}`, ...create, createdAt: new Date(), updatedAt: new Date() };
        metafields.set(row.id, row);
        return row;
      }),
      update: jest.fn(async ({ where, data }) => {
        const row = metafields.get(where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
      deleteMany: jest.fn(async ({ where }) => {
        const existing = metafields.get(where.id);
        if (existing && existing.companyId === where.companyId) {
          metafields.delete(where.id);
          return { count: 1 };
        }
        return { count: 0 };
      }),
    },
  };
};

describe('Package 2 & 3: Public External API CRUD, Versioning, OpenAPI, Sandbox, Webhooks & OAuth', () => {
  let mockPrisma;
  let extRouter;
  let oauthAppService;

  beforeEach(() => {
    jest.resetModules();
    mockPrisma = makeInMemoryPrisma();
    jest.doMock('../../services/sharedDatabase', () => ({
      getSharedPrismaClient: () => mockPrisma,
      getSharedPrismaClientAsync: async () => mockPrisma,
    }));
    extRouter = require('../../routes/externalApiV1Routes');
    oauthAppService = require('../../services/oauthAppService');
  });

  it('serves unauthenticated OpenAPI 3.0.3 JSON, error catalog, status, changelog, and version headers', async () => {
    const openapi = await extRouter.dispatch({ method: 'GET', url: '/openapi.json' });
    expect(openapi.statusCode).toBe(200);
    expect(openapi.body.openapi).toBe('3.0.3');
    expect(openapi.body.paths['/products'].post['x-required-scope']).toBe('products:write');
    expect(openapi.body.paths['/webhooks'].post['x-required-scope']).toBe('webhooks:write');

    const errorsRes = await extRouter.dispatch({ method: 'GET', url: '/errors' });
    expect(errorsRes.statusCode).toBe(200);
    expect(errorsRes.body.errors.some((e) => e.status === 429 && e.headers.includes('Retry-After'))).toBe(true);

    const depRes = await extRouter.dispatch({ method: 'GET', url: '/2026-07/status' });
    expect(depRes.statusCode).toBe(200);
    expect(depRes.headersMap['X-MaxP-API-Version']).toBe('2026-07');
    expect(depRes.headersMap.Deprecation).toBe('true');
    expect(depRes.headersMap.Sunset).toBeTruthy();

    const badVer = await extRouter.dispatch({ method: 'GET', url: '/2099-01/status' });
    expect(badVer.statusCode).toBe(400);
    expect(badVer.body.code).toBe('UNSUPPORTED_API_VERSION');
  });

  it('supports cursor pagination up to limit=250 with HTTP Link next header', async () => {
    const first = await extRouter.dispatch({
      method: 'GET',
      url: '/products?limit=2',
      headers: { authorization: `Bearer ${mockLiveKey}` },
    });
    expect(first.statusCode).toBe(200);
    expect(first.body.pagination.hasMore).toBe(true);
    expect(first.body.pagination.nextCursor).toBeTruthy();
    expect(first.headersMap.Link).toContain('rel="next"');

    const second = await extRouter.dispatch({
      method: 'GET',
      url: `/products?limit=250&cursor=${encodeURIComponent(first.body.pagination.nextCursor)}`,
      headers: { authorization: `Bearer ${mockLiveKey}` },
    });
    expect(second.statusCode).toBe(200);
    expect(second.body.pagination.mode).toBe('cursor');
    expect(second.body.pagination.limit).toBe(250);
  });

  it('intercepts Sandbox mxp_test_ writes with simulated dry-run without hitting DB', async () => {
    const res = await extRouter.dispatch({
      method: 'POST',
      url: '/products',
      headers: { 'x-api-key': mockTestKey },
      body: { name: 'Sandbox Dress', price: 500, stock: 12 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.sandbox).toBe(true);
    expect(res.body.simulated).toBe(true);
    expect(res.headersMap['X-MaxP-Environment']).toBe('TEST');
    expect(mockPrisma.product.create).not.toHaveBeenCalled();
  });

  it('executes LIVE write CRUD (product + order status) and programmatic webhook subscription API', async () => {
    const prodRes = await extRouter.dispatch({
      method: 'POST',
      url: '/products',
      headers: { 'x-api-key': mockLiveKey },
      body: { name: 'Live Silk Scarf', price: 320, stock: 8, sku: 'SCARF-1' },
    });
    expect(prodRes.statusCode).toBe(201);
    expect(prodRes.body.data.name).toBe('Live Silk Scarf');
    expect(mockPrisma.product.create).toHaveBeenCalledTimes(1);

    const whCreate = await extRouter.dispatch({
      method: 'POST',
      url: '/webhooks',
      headers: { 'x-api-key': mockLiveKey },
      body: {
        name: 'ERP Sync',
        url: 'https://erp.example.com/hook',
        events: ['orders/create', 'orders/paid'],
        includeFields: ['id', 'orderNumber', 'total'],
        filters: { minTotal: 100 },
      },
    });
    expect(whCreate.statusCode).toBe(201);
    expect(whCreate.body.data.secretOnce).toBeTruthy();

    const whList = await extRouter.dispatch({
      method: 'GET',
      url: '/webhooks',
      headers: { 'x-api-key': mockLiveKey },
    });
    expect(whList.statusCode).toBe(200);
    const items = whList.body.data || whList.body.webhooks;
    expect(items[0].secret).toBeUndefined();
    expect(items[0].hasSecret).toBe(true);
  });

  it('completes OAuth 2.0 App flow (code -> token -> refresh -> /me -> revoke) and blocks agents:write', async () => {
    const app = await oauthAppService.createApp({
      ownerCompanyId: 'comp-1',
      name: 'Analytics Connector',
      redirectUris: ['https://app.example.com/callback'],
      scopes: ['products:read', 'orders:read', 'agents:write'],
    });
    expect(app.clientId).toMatch(/^mxp_app_/);
    expect(app.clientSecretOnce).toMatch(/^mxp_sec_/);
    expect(app.scopes).not.toContain('agents:write');

    const { code } = await oauthAppService.createAuthorizationCode({
      clientId: app.clientId,
      companyId: 'comp-1',
      userId: 'user-1',
      redirectUri: 'https://app.example.com/callback',
      scope: 'products:read',
    });

    const tokenSet = await oauthAppService.exchangeCodeForToken({
      clientId: app.clientId,
      clientSecret: app.clientSecretOnce,
      code,
      redirectUri: 'https://app.example.com/callback',
    });
    expect(tokenSet.access_token).toMatch(/^mxp_oat_/);

    const meRes = await extRouter.dispatch({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${tokenSet.access_token}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.body.key.authType).toBe('OAUTH');
    expect(meRes.body.companyId).toBe('comp-1');

    const refreshed = await oauthAppService.refreshAccessToken({
      clientId: app.clientId,
      clientSecret: app.clientSecretOnce,
      refreshToken: tokenSet.refresh_token,
    });
    expect(refreshed.access_token).not.toBe(tokenSet.access_token);

    const revoked = await oauthAppService.revokeInstallation('comp-1', tokenSet.installation_id);
    expect(revoked).toBe(true);

    const afterRevoke = await extRouter.dispatch({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${refreshed.access_token}` },
    });
    expect(afterRevoke.statusCode).toBe(403);
  });

  it('replays Idempotency-Key responses identically and returns 409 on mismatched payload', async () => {
    const first = await extRouter.dispatch({
      method: 'POST',
      url: '/products',
      headers: { 'x-api-key': mockLiveKey, 'idempotency-key': 'req-idem-001' },
      body: { name: 'Idempotent Coat', price: 950, stock: 4 },
    });
    expect(first.statusCode).toBe(201);
    expect(first.headersMap['X-Idempotency-Replayed']).toBeUndefined();
    expect(mockPrisma.product.create).toHaveBeenCalledTimes(1);

    await new Promise((r) => setImmediate(r));

    const replay = await extRouter.dispatch({
      method: 'POST',
      url: '/products',
      headers: { 'x-api-key': mockLiveKey, 'idempotency-key': 'req-idem-001' },
      body: { stock: 4, price: 950, name: 'Idempotent Coat' },
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.headersMap['X-Idempotency-Replayed']).toBe('true');
    expect(replay.body.data.name).toBe('Idempotent Coat');
    expect(mockPrisma.product.create).toHaveBeenCalledTimes(1);

    const conflict = await extRouter.dispatch({
      method: 'POST',
      url: '/products',
      headers: { 'x-api-key': mockLiveKey, 'idempotency-key': 'req-idem-001' },
      body: { name: 'Different Item', price: 100 },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.body.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('supports optional warehouseId for multi-location inventory reads and adjustments', async () => {
    const listWh = await extRouter.dispatch({
      method: 'GET',
      url: '/inventory?warehouseId=wh-alex',
      headers: { 'x-api-key': mockLiveKey },
    });
    expect(listWh.statusCode).toBe(200);
    expect(listWh.body.warehouse.name).toBe('Alexandria Hub');
    expect(listWh.body.data[0].stock).toBe(12);

    const adjustWh = await extRouter.dispatch({
      method: 'POST',
      url: '/inventory/adjust',
      headers: { 'x-api-key': mockLiveKey },
      body: { productId: 'prod-1', warehouseId: 'wh-alex', delta: 5, reason: 'restock' },
    });
    expect(adjustWh.statusCode).toBe(200);
    expect(adjustWh.body.data.warehouseId).toBe('wh-alex');
    expect(adjustWh.body.data.previousStock).toBe(12);
    expect(adjustWh.body.data.stock).toBe(17);

    const missingWh = await extRouter.dispatch({
      method: 'POST',
      url: '/inventory/adjust',
      headers: { 'x-api-key': mockLiveKey },
      body: { productId: 'prod-1', warehouseId: 'wh-missing', delta: 2 },
    });
    expect(missingWh.statusCode).toBe(404);
    expect(missingWh.body.code).toBe('WAREHOUSE_NOT_FOUND');
  });

  it('supports OAuth 2.0 PKCE (S256) public-client flow without client_secret while rejecting invalid verifier', async () => {
    const app = await oauthAppService.createApp({
      ownerCompanyId: 'comp-1',
      name: 'Mobile SPA App',
      redirectUris: ['https://mobile.example.com/cb'],
      scopes: ['products:read', 'metafields:read'],
    });

    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const challenge = crypto.createHash('sha256').update(verifier, 'utf8').digest('base64url');

    const auth = await oauthAppService.createAuthorizationCode({
      clientId: app.clientId,
      companyId: 'comp-1',
      userId: 'user-1',
      redirectUri: 'https://mobile.example.com/cb',
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
    });
    expect(auth.pkceEnabled).toBe(true);

    await expect(
      oauthAppService.exchangeCodeForToken({
        clientId: app.clientId,
        code: auth.code,
        redirectUri: 'https://mobile.example.com/cb',
        codeVerifier: 'wrong_verifier_value_long_enough_to_pass_format_check_000',
      }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_GRANT' });

    const tokens = await oauthAppService.exchangeCodeForToken({
      clientId: app.clientId,
      code: auth.code,
      redirectUri: 'https://mobile.example.com/cb',
      codeVerifier: verifier,
    });
    expect(tokens.access_token).toMatch(/^mxp_oat_/);

    const refreshed = await oauthAppService.refreshAccessToken({
      clientId: app.clientId,
      refreshToken: tokens.refresh_token,
    });
    expect(refreshed.access_token).not.toBe(tokens.access_token);
  });

  it('manages typed ResourceMetafields CRUD and serves ?includeMetafields=true on products', async () => {
    const createMf = await extRouter.dispatch({
      method: 'POST',
      url: '/metafields',
      headers: { 'x-api-key': mockLiveKey },
      body: {
        ownerType: 'PRODUCT',
        ownerId: 'prod-1',
        namespace: 'specs',
        key: 'warranty_months',
        type: 'number_integer',
        value: 24,
      },
    });
    expect(createMf.statusCode).toBe(201);
    expect(createMf.body.data.parsedValue).toBe(24);

    const listMf = await extRouter.dispatch({
      method: 'GET',
      url: '/metafields?ownerType=PRODUCT&ownerId=prod-1',
      headers: { 'x-api-key': mockLiveKey },
    });
    expect(listMf.statusCode).toBe(200);
    expect(listMf.body.data).toHaveLength(1);

    const prodWithMf = await extRouter.dispatch({
      method: 'GET',
      url: '/products/prod-1?includeMetafields=true',
      headers: { 'x-api-key': mockLiveKey },
    });
    expect(prodWithMf.statusCode).toBe(200);
    expect(prodWithMf.body.data.metafields[0].key).toBe('warranty_months');

    const badType = await extRouter.dispatch({
      method: 'POST',
      url: '/metafields',
      headers: { 'x-api-key': mockLiveKey },
      body: { ownerType: 'PRODUCT', ownerId: 'prod-1', key: 'bad', type: 'number_integer', value: 'not-int' },
    });
    expect(badType.statusCode).toBe(422);

    const delMf = await extRouter.dispatch({
      method: 'DELETE',
      url: `/metafields/${createMf.body.data.id}`,
      headers: { 'x-api-key': mockLiveKey },
    });
    expect(delMf.statusCode).toBe(200);
  });

  it('enforces OAuth App Store review lifecycle before third-party merchant installations and lists directory', async () => {
    const app = await oauthAppService.createApp({
      ownerCompanyId: 'comp-1',
      name: 'Public Billing App',
      description: 'Automates e-invoicing and tax sync',
      redirectUris: ['https://billing.example.com/cb'],
      scopes: ['orders:read'],
    });
    expect(app.distributionType).toBe('PRIVATE');

    const submitted = await oauthAppService.submitAppForReview('comp-1', app.id, {
      description: 'Automates e-invoicing and tax sync for Egyptian stores',
    });
    expect(submitted.reviewStatus).toBe('IN_REVIEW');

    // Developer sandbox company (comp-1) can still test before approval
    const ownerAuth = await oauthAppService.createAuthorizationCode({
      clientId: app.clientId,
      companyId: 'comp-1',
      redirectUri: 'https://billing.example.com/cb',
    });
    expect(ownerAuth.code).toMatch(/^mxp_code_/);

    // External merchant (comp-2) is blocked until approved
    await expect(
      oauthAppService.createAuthorizationCode({
        clientId: app.clientId,
        companyId: 'comp-2',
        redirectUri: 'https://billing.example.com/cb',
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'APP_PENDING_REVIEW' });

    // Once approved, directory exposes it and external merchant can install
    const stored = await oauthAppService.getAppByClientId(app.clientId);
    stored.reviewStatus = 'APPROVED';
    const directory = await oauthAppService.listPublicDirectoryApps();
    expect(directory.some((d) => d.clientId === app.clientId)).toBe(true);

    const extAuth = await oauthAppService.createAuthorizationCode({
      clientId: app.clientId,
      companyId: 'comp-2',
      redirectUri: 'https://billing.example.com/cb',
    });
    expect(extAuth.code).toMatch(/^mxp_code_/);
  });
});
