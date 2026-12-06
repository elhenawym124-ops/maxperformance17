'use strict';

function createVirtualRouter() {
  const stack = [];
  const register = (method, pathOrFn, ...fns) => {
    if (typeof pathOrFn === 'function') {
      stack.push({ method: 'USE', path: '*', handlers: [pathOrFn, ...fns] });
    } else {
      stack.push({ method, path: pathOrFn, handlers: fns });
    }
  };
  const router = {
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
        originalUrl: url,
        headers: normalizedHeaders,
        body,
        query: parsedQuery,
        params: {},
      };
      const res = {
        statusCode: 200,
        body: null,
        headersMap: {},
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
        if (entry.method === 'USE') {
          if (entry.path === '*' || cleanPath.startsWith(entry.path)) {
            for (const fn of entry.handlers) {
              let nextCalled = false;
              await fn(req, res, () => { nextCalled = true; });
              if (!nextCalled || res.body !== null) return res;
            }
          }
          continue;
        }
        if (entry.method !== req.method) continue;
        const params = matchPath(entry.path, cleanPath);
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
  return router;
}

jest.mock('express', () => ({ Router: () => createVirtualRouter() }), { virtual: true });

const credentialsStore = new Map();
const auditStore = [];
const webhooksStore = new Map();
let usageDeleteArgs = null;

const mockPartnerState = { partner: null };
const submissionsStore = [];

const mockPrisma = {
  merchantApiCredential: {
    create: jest.fn(async ({ data }) => {
      const row = {
        id: `cred_${credentialsStore.size + 1}`,
        ...data,
        isActive: data.isActive !== false,
        lastUsedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      credentialsStore.set(row.id, row);
      return row;
    }),
    findMany: jest.fn(async ({ where }) =>
      [...credentialsStore.values()].filter((r) => {
        if (where?.companyId && r.companyId !== where.companyId) return false;
        if (where?.credentialType && r.credentialType !== where.credentialType) return false;
        return true;
      }),
    ),
    findFirst: jest.fn(async ({ where }) => {
      const r = credentialsStore.get(where?.id);
      if (!r || (where?.companyId && r.companyId !== where.companyId)) return null;
      return r;
    }),
    update: jest.fn(async ({ where, data }) => {
      const existing = credentialsStore.get(where.id);
      if (!existing) throw new Error('Not found');
      const next = { ...existing, ...data, updatedAt: new Date() };
      credentialsStore.set(where.id, next);
      return next;
    }),
    deleteMany: jest.fn(async ({ where }) => {
      const existing = credentialsStore.get(where.id);
      if (existing && existing.companyId === where.companyId) {
        credentialsStore.delete(where.id);
        return { count: 1 };
      }
      return { count: 0 };
    }),
  },
  merchantApiCredentialAudit: {
    create: jest.fn(async ({ data }) => {
      const row = { ...data, createdAt: new Date() };
      auditStore.unshift(row);
      return row;
    }),
    findMany: jest.fn(async ({ where, take = 50 }) =>
      auditStore
        .filter((a) => (!where?.companyId || a.companyId === where.companyId) && (!where?.credentialId || a.credentialId === where.credentialId))
        .slice(0, take),
    ),
  },
  apiUsageLog: {
    deleteMany: jest.fn(async (args) => {
      usageDeleteArgs = args;
      return { count: 42 };
    }),
  },
  orderWebhookConfig: {
    findMany: jest.fn(async ({ where }) =>
      [...webhooksStore.values()].filter((w) => w.companyId === where.companyId),
    ),
    findFirst: jest.fn(async ({ where }) => {
      const w = webhooksStore.get(where.id);
      return w && w.companyId === where.companyId ? w : null;
    }),
    create: jest.fn(async ({ data }) => {
      const row = { ...data, createdAt: new Date(), updatedAt: new Date(), successCount: 0, failureCount: 0 };
      webhooksStore.set(row.id, row);
      return row;
    }),
    update: jest.fn(async ({ where, data }) => {
      const existing = webhooksStore.get(where.id);
      const next = { ...existing, ...data, updatedAt: new Date() };
      webhooksStore.set(where.id, next);
      return next;
    }),
    deleteMany: jest.fn(async ({ where }) => {
      const existing = webhooksStore.get(where.id);
      if (existing && existing.companyId === where.companyId) {
        webhooksStore.delete(where.id);
        return { count: 1 };
      }
      return { count: 0 };
    }),
  },
  $queryRawUnsafe: jest.fn(async (sql) => {
    if (sql.includes('COUNT(*) FILTER')) return [{ requests: 12450, ok: 12300, errors: 150 }];
    if (sql.includes('TO_CHAR')) return [{ date: '2026-12-06', count: 12450 }];
    if (sql.includes('GROUP BY "credentialId"')) return [{ credentialId: 'cred_1', count: 12450 }];
    if (sql.includes('GROUP BY 1')) return [{ label: '/orders', count: 9000 }];
    return [];
  }),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (fn) => fn(),
}));

jest.mock('../../services/companyCapabilitiesService', () => ({
  filterDeveloperScopesForCompany: jest.fn(async (_companyId, defs) => ({
    scopes: defs,
    unavailableScopes: [],
    activeApps: [],
  })),
}));

jest.mock('../../services/agentPartnerService', () => {
  const actual = jest.requireActual('../../services/agentPartnerService');
  return {
    ...actual,
    getPartnerByCompany: jest.fn(async () => mockPartnerState.partner),
    isApprovedAgentPartner: jest.fn((p) => Boolean(p && p.status === 'ACTIVE')),
    listSubmissions: jest.fn(async () => [...submissionsStore]),
    createSubmission: jest.fn(async ({ companyId, contract }) => {
      const sub = { id: `sub_${submissionsStore.length + 1}`, companyId, contract, status: 'DRAFT' };
      submissionsStore.push(sub);
      return { ok: true, validation: { valid: true, issues: [] }, submission: sub };
    }),
  };
});

jest.mock('../../services/externalAgentChatService', () => ({
  listCompanyAgents: jest.fn(async () => []),
  sendAgentMessage: jest.fn(async () => ({})),
  getSessionHistory: jest.fn(async () => ({})),
}));

jest.mock('../../controller/videoGenerationController', () => ({
  generateVideo: jest.fn(),
  getVideoStatus: jest.fn(),
  getHistory: jest.fn(),
}), { virtual: true });

jest.mock('../../utils/verifyToken', () => {
  const authenticateToken = (req, _res, next) => {
    req.user = {
      id: req.headers['x-test-user-id'] || 'user_1',
      email: req.headers['x-test-email'] || 'owner@store.test',
      role: req.headers['x-test-role'] || 'OWNER',
      companyId: req.headers['x-test-company-id'] || 'comp_1',
      effectiveCompanyId: req.headers['x-test-company-id'] || 'comp_1',
      userPermissions: req.headers['x-test-perms'] ? String(req.headers['x-test-perms']).split(',') : [],
      permissionMode: req.headers['x-test-perm-mode'] || undefined,
    };
    next();
  };
  const requireCompanyAccess = (_req, _res, next) => next();
  const requireRole = (allowedRoles, fallbackPermission) => (req, res, next) => {
    if (req.user.role === 'SUPER_ADMIN') return next();
    if (allowedRoles.includes(req.user.role)) return next();
    if (fallbackPermission && (req.user.userPermissions || []).includes(fallbackPermission)) return next();
    return res.status(403).json({ success: false, code: 'INSUFFICIENT_PERMISSIONS' });
  };
  return { authenticateToken, requireCompanyAccess, requireRole };
});

jest.mock('../../middleware/merchantApiAuth', () => {
  const actual = jest.requireActual('../../middleware/merchantApiAuth');
  return {
    ...actual,
    merchantApiAuth: (req, _res, next) => {
      req.merchantCredential = {
        id: 'cred_ext_1',
        companyId: 'comp_1',
        scopes: req.headers['x-ext-scopes'] ? String(req.headers['x-ext-scopes']).split(',') : ['agents:write'],
      };
      next();
    },
    createMerchantApiAuth: () => (_req, _res, next) => next(),
  };
});

const developerRoutes = require('../../routes/developerRoutes');
const orderWebhookRoutes = require('../../routes/orderWebhookRoutes');
const externalApiV1Routes = require('../../routes/externalApiV1Routes');
const developerApiService = require('../../services/developerApiService');

beforeEach(() => {
  credentialsStore.clear();
  auditStore.length = 0;
  webhooksStore.clear();
  submissionsStore.length = 0;
  usageDeleteArgs = null;
  mockPartnerState.partner = null;
  jest.clearAllMocks();
});

describe('Developer Hub RBAC, Rotation, Audit Log & Unbounded SQL Usage', () => {
  test('blocks AGENT role from listing or creating API keys', async () => {
    const getRes = await developerRoutes.dispatch({
      method: 'GET',
      url: '/credentials',
      headers: { 'x-test-role': 'AGENT' },
    });
    expect(getRes.statusCode).toBe(403);
    expect(getRes.body.code).toBe('INSUFFICIENT_PERMISSIONS');

    const postRes = await developerRoutes.dispatch({
      method: 'POST',
      url: '/credentials',
      headers: { 'x-test-role': 'AGENT' },
      body: { name: 'hacked' },
    });
    expect(postRes.statusCode).toBe(403);
  });

  test('blocks SCOPED API keys from mutating developer credentials even if role is OWNER', async () => {
    const res = await developerRoutes.dispatch({
      method: 'POST',
      url: '/credentials',
      headers: { 'x-test-role': 'OWNER', 'x-test-perm-mode': 'SCOPED' },
      body: { name: 'scoped-escalation' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('SCOPED_KEY_FORBIDDEN');
  });

  test('OWNER/COMPANY_ADMIN can create, rotate, and inspect full audit logs', async () => {
    const createRes = await developerRoutes.dispatch({
      method: 'POST',
      url: '/credentials',
      headers: { 'x-test-role': 'OWNER' },
      body: { name: 'Primary Key' },
    });
    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.key).toMatch(/^mxp_live_/);
    const id = createRes.body.credential.id;

    const rotRes = await developerRoutes.dispatch({
      method: 'POST',
      url: `/credentials/${id}/rotate`,
      headers: { 'x-test-role': 'COMPANY_ADMIN' },
      body: { graceHours: 0 },
    });
    expect(rotRes.statusCode).toBe(200);
    expect(rotRes.body.key).toMatch(/^mxp_live_/);
    expect(rotRes.body.key).not.toBe(createRes.body.key);

    const auditRes = await developerRoutes.dispatch({
      method: 'GET',
      url: '/audit-logs',
      headers: { 'x-test-role': 'OWNER' },
    });
    expect(auditRes.statusCode).toBe(200);
    expect(auditRes.body.logs.map((l) => l.action)).toEqual(['ROTATED', 'CREATED']);
    expect(auditRes.body.logs[0].actorEmail).toBe('owner@store.test');
  });

  test('getUsageSummary uses PostgreSQL SQL aggregation past 5000 rows & supports retention pruning', async () => {
    const res = await developerRoutes.dispatch({
      method: 'GET',
      url: '/usage?days=30',
      headers: { 'x-test-role': 'OWNER' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.usage.aggregatedInDb).toBe(true);
    expect(res.body.usage.totals.requests).toBe(12450);

    const deleted = await developerApiService.pruneExpiredUsageLogs(90);
    expect(deleted).toBe(42);
    expect(usageDeleteArgs.where.createdAt.lt).toBeInstanceOf(Date);
  });
});

describe('Order Webhook RBAC, Masked Secrets & Rotation', () => {
  test('blocks AGENT from viewing webhook configs & secrets', async () => {
    const res = await orderWebhookRoutes.dispatch({
      method: 'GET',
      url: '/',
      headers: { 'x-test-role': 'AGENT' },
    });
    expect(res.statusCode).toBe(403);
  });

  test('exposes secret once on create & rotate, masks it on GET and PUT', async () => {
    const createRes = await orderWebhookRoutes.dispatch({
      method: 'POST',
      url: '/',
      headers: { 'x-test-role': 'OWNER' },
      body: { url: 'https://hooks.example.com/orders', name: 'ERP' },
    });
    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.data.secretOnce).toMatch(/^whsec_/);
    const id = createRes.body.data.id;

    const listRes = await orderWebhookRoutes.dispatch({
      method: 'GET',
      url: '/',
      headers: { 'x-test-role': 'OWNER' },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.data[0].secret).toBeUndefined();
    expect(listRes.body.data[0].secretOnce).toBeUndefined();
    expect(listRes.body.data[0].maskedSecret).toContain('••');
    expect(listRes.body.data[0].hasSecret).toBe(true);

    const rotRes = await orderWebhookRoutes.dispatch({
      method: 'POST',
      url: `/${id}/rotate-secret`,
      headers: { 'x-test-role': 'OWNER' },
    });
    expect(rotRes.statusCode).toBe(200);
    expect(rotRes.body.data.secretOnce).toMatch(/^whsec_/);
    expect(rotRes.body.data.secretOnce).not.toBe(createRes.body.data.secretOnce);
  });
});

describe('Public API agents:write endpoints', () => {
  test('blocks non-partners and allows approved agent partners with agents:write scope', async () => {
    const denied = await externalApiV1Routes.dispatch({
      method: 'POST',
      url: '/partner/agents',
      headers: { 'x-ext-scopes': 'agents:write' },
      body: { contract: { slug: 'p-1', name: 'Partner Bot' } },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.body.code).toBe('NOT_AN_AGENT_PARTNER');

    mockPartnerState.partner = { companyId: 'comp_1', status: 'ACTIVE', revenueSharePct: 20 };
    const created = await externalApiV1Routes.dispatch({
      method: 'POST',
      url: '/partner/agents',
      headers: { 'x-ext-scopes': 'agents:write' },
      body: { contract: { slug: 'p-1', name: 'Partner Bot' } },
    });
    expect(created.statusCode).toBe(201);
    expect(created.body.success).toBe(true);
    expect(created.body.data.id).toBe('sub_1');
  });
});
