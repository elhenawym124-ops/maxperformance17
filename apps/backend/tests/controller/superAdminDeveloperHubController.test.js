'use strict';

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClientAsync: jest.fn(),
  getSharedPrismaClient: jest.fn(),
}));

const sharedDb = require('../../services/sharedDatabase');
const tenantContext = require('../../services/tenantContext');
const controller = require('../../controller/superAdminDeveloperHubController');

const makeRes = () => ({
  statusCode: 200,
  body: null,
  headers: {},
  setHeader(k, v) {
    this.headers[k.toLowerCase()] = v;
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
});

const makePrismaMock = () => {
  const companies = [
    { id: 'comp-1', name: 'متجر سوفي', slug: 'swfy' },
    { id: 'comp-2', name: 'متجر النور', slug: 'alnoor' },
  ];

  const credentials = [
    {
      id: 'cred-1',
      companyId: 'comp-1',
      name: 'ERP Sync',
      keyPrefix: 'mxp_live_11223344',
      keyHash: 'secret-sha256-never-leak',
      credentialType: 'API',
      environment: 'LIVE',
      scopes: ['orders:read', 'products:write'],
      rateLimitPerMin: 120,
      isActive: true,
      lastUsedAt: new Date('2026-12-07T08:00:00Z'),
      expiresAt: null,
      createdByUserId: 'user-1',
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-07T08:00:00Z'),
      company: companies[0],
      _count: { usageLogs: 42 },
    },
  ];

  const userKeys = [
    {
      id: 'uk-1',
      userId: 'user-1',
      companyId: 'comp-1',
      name: 'Staff CLI',
      keyPrefix: 'mxp_usr_aabbccdd',
      keyHash: 'user-key-hash-never-leak',
      permissionMode: 'INHERIT_ALL',
      scopes: [],
      rateLimitPerMin: 60,
      allowedIps: [],
      isActive: true,
      expiresAt: null,
      revokedAt: null,
      revokedByUserId: null,
      revokedReason: null,
      lastUsedAt: new Date('2026-12-07T07:00:00Z'),
      lastUsedIp: '1.2.3.4',
      requestCount: 9,
      createdAt: new Date('2026-12-02T00:00:00Z'),
    },
  ];

  const oauthApps = [
    {
      id: 'app-1',
      ownerCompanyId: 'comp-1',
      ownerUserId: 'user-1',
      name: 'Warehouse Connector',
      description: 'Connects ERP warehouses',
      clientId: 'mxp_app_xyz123',
      clientSecretHash: 'oauth-secret-hash-never-leak',
      clientSecretPrefix: 'mxp_sec_abcd',
      redirectUris: ['https://erp.example.com/cb'],
      scopes: ['inventory:read', 'inventory:write'],
      webhookUrl: null,
      isActive: true,
      createdAt: new Date('2026-12-03T00:00:00Z'),
      updatedAt: new Date('2026-12-03T00:00:00Z'),
    },
  ];

  const oauthInstallations = [
    {
      id: 'inst-1',
      appId: 'app-1',
      clientId: 'mxp_app_xyz123',
      companyId: 'comp-2',
      installedByUserId: 'user-2',
      scopes: ['inventory:read'],
      usedPkce: true,
      accessTokenHash: 'access-hash-never-leak',
      refreshTokenHash: 'refresh-hash-never-leak',
      accessTokenPrefix: 'mxp_oat_9988',
      expiresAt: new Date('2026-12-08T00:00:00Z'),
      revokedAt: null,
      createdAt: new Date('2026-12-04T00:00:00Z'),
    },
  ];

  const webhooks = [
    {
      id: 'wh-1',
      companyId: 'comp-1',
      name: 'Fulfillment Hook',
      url: 'https://hooks.example.com/orders',
      secret: 'whsec_plain_secret_never_leak',
      isActive: false,
      events: 'order.created,fulfillments/create',
      includeFields: null,
      filters: { minTotal: 100 },
      consecutiveFailures: 25,
      autoDisabledReason: 'Exceeded 25 consecutive delivery failures',
      lastTriggeredAt: new Date('2026-12-07T05:00:00Z'),
      lastStatusCode: 502,
      lastError: 'Bad Gateway',
      failureCount: 28,
      successCount: 100,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-07T05:00:00Z'),
      company: companies[0],
    },
  ];

  const webhookLogs = [
    {
      id: 'whl-1',
      webhookId: 'wh-1',
      companyId: 'comp-1',
      event: 'order.created',
      orderId: 'ord-1',
      orderNumber: 'ORD-1001',
      responseStatus: 502,
      durationMs: 410,
      isSuccess: false,
      attemptCount: 2,
      nextRetryAt: new Date('2026-12-07T09:15:00Z'),
      status: 'RETRY_SCHEDULED',
      error: 'Bad Gateway',
      createdAt: new Date('2026-12-07T08:45:00Z'),
      webhook: { id: 'wh-1', name: 'Fulfillment Hook', url: 'https://hooks.example.com/orders' },
    },
  ];

  const usageLogs = [
    {
      id: 'ulog-1',
      credentialId: 'cred-1',
      companyId: 'comp-1',
      source: 'API',
      method: 'GET',
      path: '=cmd|/C calc',
      tool: null,
      statusCode: 200,
      durationMs: 28,
      ip: '10.0.0.1',
      createdAt: new Date('2026-12-07T08:00:00Z'),
      credential: { id: 'cred-1', name: 'ERP Sync', keyPrefix: 'mxp_live_11223344', environment: 'LIVE' },
    },
  ];

  const metafields = [
    {
      id: 'mf-1',
      companyId: 'comp-1',
      ownerType: 'PRODUCT',
      ownerId: 'prod-1',
      namespace: 'erp',
      key: 'warehouse_bin',
      type: 'single_line_text_field',
      value: 'AISLE-B4',
      createdAt: new Date('2026-12-07T00:00:00Z'),
      updatedAt: new Date('2026-12-07T01:00:00Z'),
    },
  ];

  const auditLogs = [];

  return {
    company: {
      findMany: jest.fn(async () => companies),
      findUnique: jest.fn(async ({ where }) => companies.find((c) => c.id === where.id) || null),
    },
    user: {
      findMany: jest.fn(async () => [{ id: 'user-1', email: 'sofy@gmail.com', firstName: 'Sofy', lastName: 'Owner' }]),
    },
    merchantApiCredential: {
      count: jest.fn(async () => credentials.length),
      findMany: jest.fn(async () => credentials),
      findUnique: jest.fn(async ({ where }) => credentials.find((c) => c.id === where.id) || null),
      findFirst: jest.fn(async ({ where }) => credentials.find((c) => c.id === where.id && (!where.companyId || c.companyId === where.companyId)) || null),
      create: jest.fn(async ({ data }) => {
        const rec = {
          id: `cred-${credentials.length + 1}`,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        credentials.push(rec);
        return rec;
      }),
      update: jest.fn(async ({ where, data }) => {
        const idx = credentials.findIndex((c) => c.id === where.id);
        credentials[idx] = { ...credentials[idx], ...data };
        return credentials[idx];
      }),
    },
    merchantApiCredentialAudit: {
      create: jest.fn(async ({ data }) => {
        auditLogs.push({ ...data, createdAt: new Date() });
        return data;
      }),
      findMany: jest.fn(async () => auditLogs),
      count: jest.fn(async () => auditLogs.length),
    },
    userApiKey: {
      count: jest.fn(async () => userKeys.length),
      findMany: jest.fn(async () => userKeys),
      findUnique: jest.fn(async ({ where }) => userKeys.find((k) => k.id === where.id) || null),
      update: jest.fn(async ({ where, data }) => {
        const idx = userKeys.findIndex((k) => k.id === where.id);
        userKeys[idx] = { ...userKeys[idx], ...data };
        return userKeys[idx];
      }),
    },
    developerOAuthApp: {
      count: jest.fn(async () => oauthApps.length),
      findMany: jest.fn(async () => oauthApps),
      findUnique: jest.fn(async ({ where }) => oauthApps.find((a) => a.id === where.id) || null),
      update: jest.fn(async ({ where, data }) => {
        const idx = oauthApps.findIndex((a) => a.id === where.id);
        oauthApps[idx] = { ...oauthApps[idx], ...data };
        return oauthApps[idx];
      }),
    },
    developerOAuthInstallation: {
      count: jest.fn(async ({ where } = {}) => {
        if (where?.usedPkce) return oauthInstallations.filter((i) => !i.revokedAt && i.usedPkce).length;
        if (where && 'revokedAt' in where) return oauthInstallations.filter((i) => !i.revokedAt).length;
        return oauthInstallations.length;
      }),
      findMany: jest.fn(async () => oauthInstallations),
      updateMany: jest.fn(async ({ where, data }) => {
        let count = 0;
        for (const inst of oauthInstallations) {
          const matchId = !where.id || inst.id === where.id;
          const matchApp = !where.appId || inst.appId === where.appId;
          const matchRevoked = !('revokedAt' in where) || inst.revokedAt === where.revokedAt;
          if (matchId && matchApp && matchRevoked) {
            inst.revokedAt = data.revokedAt;
            count += 1;
          }
        }
        return { count };
      }),
    },
    orderWebhookConfig: {
      count: jest.fn(async () => webhooks.length),
      findMany: jest.fn(async () => webhooks),
      findUnique: jest.fn(async ({ where }) => webhooks.find((w) => w.id === where.id) || null),
      update: jest.fn(async ({ where, data }) => {
        const idx = webhooks.findIndex((w) => w.id === where.id);
        webhooks[idx] = { ...webhooks[idx], ...data };
        return webhooks[idx];
      }),
    },
    orderWebhookLog: {
      count: jest.fn(async () => webhookLogs.length),
      findMany: jest.fn(async () => webhookLogs),
      findUnique: jest.fn(async ({ where }) => {
        const row = webhookLogs.find((l) => l.id === where.id);
        if (!row) return null;
        return { ...row, webhook: webhooks.find((w) => w.id === row.webhookId) || null };
      }),
    },
    apiUsageLog: {
      count: jest.fn(async () => usageLogs.length),
      aggregate: jest.fn(async () => ({ _avg: { durationMs: 28 } })),
      findMany: jest.fn(async () => usageLogs),
    },
    resourceMetafield: {
      groupBy: jest.fn(async () => [
        { ownerType: 'PRODUCT', _count: { _all: 5 } },
        { ownerType: 'ORDER', _count: { _all: 2 } },
      ]),
      findMany: jest.fn(async () => metafields),
      count: jest.fn(async () => metafields.length),
      deleteMany: jest.fn(async ({ where }) => {
        const idx = metafields.findIndex((m) => m.id === where.id);
        if (idx === -1) return { count: 0 };
        metafields.splice(idx, 1);
        return { count: 1 };
      }),
    },
    agentPartner: { count: jest.fn(async () => 1) },
    themeDeveloper: { count: jest.fn(async () => 2) },
    themeDeveloperPayoutRequest: { count: jest.fn(async () => 1) },
    _auditLogs: auditLogs,
  };
};

describe('superAdminDeveloperHubController', () => {
  let prisma;

  beforeEach(() => {
    prisma = makePrismaMock();
    sharedDb.getSharedPrismaClientAsync.mockResolvedValue(prisma);
    sharedDb.getSharedPrismaClient.mockReturnValue(prisma);
  });

  it('aggregates platform overview safely even inside active tenantContext', async () => {
    const res = makeRes();
    await tenantContext.run('comp-unrelated', () =>
      controller.getOverview({ user: { id: 'sa-1', role: 'SUPER_ADMIN' } }, res),
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.oauthApps.installationsPkce).toBe(1);
    expect(res.body.data.metafields).toEqual({
      total: 7,
      PRODUCT: 5,
      ORDER: 2,
      CUSTOMER: 0,
    });
    expect(res.body.data.companies).toHaveLength(2);
  });

  it('lists and toggles merchant credentials with masking and audit entry', async () => {
    const listRes = makeRes();
    await controller.listMerchantCredentials({ query: {} }, listRes);
    expect(listRes.statusCode).toBe(200);
    const [cred] = listRes.body.data.items;
    expect(cred.keyHash).toBeUndefined();
    expect(cred.maskedKey).toContain('mxp_live_');

    const patchRes = makeRes();
    await controller.updateMerchantCredential(
      {
        params: { id: 'cred-1' },
        body: { isActive: false, rateLimitPerMin: 200 },
        user: { id: 'sa-1', email: 'admin@maxp.online', role: 'SUPER_ADMIN' },
      },
      patchRes,
    );
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.body.data.isActive).toBe(false);
    expect(patchRes.body.data.rateLimitPerMin).toBe(200);
    expect(prisma._auditLogs).toHaveLength(1);
    expect(prisma._auditLogs[0].action).toBe('DISABLED');
    expect(prisma._auditLogs[0].actorEmail).toBe('admin@maxp.online');
  });

  it('lists OAuth apps, PKCE installations, and revokes app + installation cleanly without leaking secrets', async () => {
    const appsRes = makeRes();
    await controller.listOAuthApps({ query: {} }, appsRes);
    expect(appsRes.statusCode).toBe(200);
    const [app] = appsRes.body.data.items;
    expect(app.clientSecretHash).toBeUndefined();
    expect(app.installationsActive).toBe(1);
    expect(app.installationsPkce).toBe(1);

    const instRes = makeRes();
    await controller.listOAuthAppInstallations({ params: { appId: 'app-1' } }, instRes);
    expect(instRes.statusCode).toBe(200);
    expect(instRes.body.data.installations[0].accessTokenHash).toBeUndefined();
    expect(instRes.body.data.installations[0].refreshTokenHash).toBeUndefined();
    expect(instRes.body.data.installations[0].usedPkce).toBe(true);

    const suspendRes = makeRes();
    await controller.updateOAuthApp(
      { params: { appId: 'app-1' }, body: { isActive: false, revokeInstallations: true } },
      suspendRes,
    );
    expect(suspendRes.statusCode).toBe(200);
    expect(suspendRes.body.data.app.isActive).toBe(false);
    expect(suspendRes.body.data.revokedCount).toBe(1);
  });

  it('lists webhooks without exposing secret and resets circuit-breaker failures on re-enable', async () => {
    const listRes = makeRes();
    await controller.listWebhooks({ query: {} }, listRes);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.data.items[0].secret).toBeUndefined();
    expect(listRes.body.data.items[0].hasSecret).toBe(true);

    const patchRes = makeRes();
    await controller.updateWebhook(
      { params: { webhookId: 'wh-1' }, body: { isActive: true } },
      patchRes,
    );
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.body.data.isActive).toBe(true);
    expect(patchRes.body.data.consecutiveFailures).toBe(0);
    expect(patchRes.body.data.autoDisabledReason).toBeNull();

    const logsRes = makeRes();
    await controller.listWebhookLogs({ query: { status: 'RETRY_SCHEDULED' } }, logsRes);
    expect(logsRes.statusCode).toBe(200);
    expect(logsRes.body.data.items).toHaveLength(1);
    expect(logsRes.body.data.items[0].status).toBe('RETRY_SCHEDULED');
  });

  it('supports employee keys toggle and switching between usage and audit logs', async () => {
    const ukList = makeRes();
    await controller.listUserApiKeys({ query: {} }, ukList);
    expect(ukList.statusCode).toBe(200);
    expect(ukList.body.data.items[0].keyHash).toBeUndefined();

    const ukPatch = makeRes();
    await controller.updateUserApiKey(
      { params: { id: 'uk-1' }, body: { isActive: false, reason: 'Incident check' }, user: { id: 'sa-1' } },
      ukPatch,
    );
    expect(ukPatch.statusCode).toBe(200);
    expect(ukPatch.body.data.isActive).toBe(false);
    expect(ukPatch.body.data.revokedReason).toBe('Incident check');

    const usageRes = makeRes();
    await controller.listUsageAndAuditLogs({ query: { kind: 'usage' } }, usageRes);
    expect(usageRes.statusCode).toBe(200);
    expect(usageRes.body.data.kind).toBe('usage');
    expect(usageRes.body.data.items).toHaveLength(1);

    const auditRes = makeRes();
    await controller.listUsageAndAuditLogs({ query: { kind: 'audit' } }, auditRes);
    expect(auditRes.statusCode).toBe(200);
    expect(auditRes.body.data.kind).toBe('audit');
  });

  it('creates and rotates merchant credentials on behalf of a company with audit records', async () => {
    const createRes = makeRes();
    await controller.createMerchantCredential(
      {
        body: { companyId: 'comp-1', name: 'Support Key', credentialType: 'API', environment: 'TEST' },
        user: { id: 'sa-1', email: 'admin@maxp.online', role: 'SUPER_ADMIN' },
      },
      createRes,
    );
    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.data.key).toMatch(/^mxp_test_/);
    expect(createRes.body.data.credential.companyName).toBe('متجر سوفي');

    const rotateRes = makeRes();
    await controller.rotateMerchantCredential(
      {
        params: { id: 'cred-1' },
        body: { graceHours: 12 },
        user: { id: 'sa-1', email: 'admin@maxp.online', role: 'SUPER_ADMIN' },
      },
      rotateRes,
    );
    expect(rotateRes.statusCode).toBe(200);
    expect(rotateRes.body.data.key).toMatch(/^mxp_live_/);
    expect(rotateRes.body.data.graceHours).toBe(12);
  });

  it('manually retries webhook delivery, lists/deletes metafields, and exports CSV with formula escaping', async () => {
    const orderWebhookService = require('../../services/orderWebhookService');
    const spyRetry = jest.spyOn(orderWebhookService, 'retryWebhookDeliveryByLogId').mockResolvedValueOnce({
      logId: 'whl-1',
      isSuccess: true,
      responseStatus: 200,
    });
    const retryRes = makeRes();
    await controller.retryWebhookDelivery({ params: { logId: 'whl-1' } }, retryRes);
    expect(retryRes.statusCode).toBe(200);
    expect(retryRes.body.success).toBe(true);
    spyRetry.mockRestore();

    const mfList = makeRes();
    await controller.listMetafields({ query: { ownerType: 'PRODUCT' } }, mfList);
    expect(mfList.statusCode).toBe(200);
    expect(mfList.body.data.items).toHaveLength(1);
    expect(mfList.body.data.items[0].key).toBe('warehouse_bin');

    const mfDel = makeRes();
    await controller.deleteMetafield({ params: { id: 'mf-1' } }, mfDel);
    expect(mfDel.statusCode).toBe(200);

    const csvRes = makeRes();
    await controller.exportUsageAndAuditCsv({ query: { kind: 'usage' } }, csvRes);
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.body.startsWith('\uFEFF')).toBe(true);
    expect(csvRes.body).toContain("'=cmd|/C calc");
  });

  it('approves and rejects OAuth apps in the review workflow', async () => {
    const badRes = makeRes();
    await controller.reviewOAuthApp(
      { params: { appId: 'app-1' }, body: { decision: 'REJECTED' }, user: { email: 'admin@maxp.online' } },
      badRes,
    );
    expect(badRes.statusCode).toBe(400);

    const approveRes = makeRes();
    await controller.reviewOAuthApp(
      {
        params: { appId: 'app-1' },
        body: { decision: 'APPROVED', reviewNotes: 'LGTM' },
        user: { email: 'admin@maxp.online' },
      },
      approveRes,
    );
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.body.data.reviewStatus).toBe('APPROVED');
    expect(approveRes.body.data.reviewedBy).toBe('admin@maxp.online');
  });
});
