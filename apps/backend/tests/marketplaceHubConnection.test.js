process.env.JWT_SECRET = process.env.JWT_SECRET || 'marketplace-hub-test-secret';

const assert = require('assert');
const ops = require('../services/marketplaceHubOpsService');
const connectionService = require('../services/marketplaceHubConnectionService');
const ai = require('../services/marketplaceHubAiService');
const controller = require('../controller/marketplaceHubController');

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

async function testConnectionRepairs() {
  const egy = ops.resolveAmazonMarketplace({ country: 'EGY', mode: 'production', region: 'na' });
  assert.deepStrictEqual(egy, { region: 'eu', marketplaceId: 'ARBP9OOSHTCHU' });
  assert.strictEqual(ops.resolveAmazonMarketplace({ country: 'KSA', mode: 'production' }).marketplaceId, 'A17E79C6D8DWNP');
  assert.strictEqual(ops.resolveAmazonMarketplace({ country: 'UAE', mode: 'production' }).marketplaceId, 'A2V65YY00OI03U');
  assert.deepStrictEqual(
    ops.resolveAmazonMarketplace({ country: 'EGY', mode: 'sandbox', region: 'na' }),
    { region: 'na', marketplaceId: 'ATVPDKIKX0DER' },
  );

  const oauth = ops.buildAmazonOAuthConsentUrl('EGY', 'amzn1.sp.solution.demo', {
    companyId: 'company-a',
    userId: 'user-a',
  });
  const state = new URL(oauth.oauthUrl).searchParams.get('state');
  assert.ok(state, 'OAuth URL must carry signed state');
  await assert.rejects(
    () => ops.exchangeAmazonOAuthCode({ companyId: 'company-b', userId: 'user-a', code: 'code', state }, null),
    (err) => err.statusCode === 400 && /الشركة/.test(err.message),
  );
  await assert.rejects(
    () => ops.exchangeAmazonOAuthCode({ companyId: 'company-a', userId: 'user-b', code: 'code', state }, null),
    (err) => err.statusCode === 400 && /المستخدم/.test(err.message),
  );
  await assert.rejects(
    () => ops.exchangeAmazonOAuthCode({ companyId: 'company-a', userId: 'user-a', code: 'code', state: `${state}x` }, null),
    (err) => err.statusCode === 400 && /صالحة|منتهية/.test(err.message),
  );

  await assert.rejects(
    () => ops.testStoreConnection({ platform: 'noon', apiKey: 'x', apiSecret: 'y' }),
    (err) => err.statusCode === 501,
  );
}

async function testStockDistributionPersistence() {
  const rows = new Map();
  const keyOf = (where) => `${where.companyId}|${where.category}|${where.itemKey}`;
  const prisma = {
    marketplaceChannelConnection: { findMany: async () => [] },
    marketplaceHubConfig: {
      findFirst: async ({ where }) => {
        const row = rows.get(keyOf(where));
        return row ? { ...row } : null;
      },
      update: async ({ where, data }) => {
        for (const [key, row] of rows) {
          if (row.id === where.id) {
            const next = { ...row, ...data };
            rows.set(key, next);
            return next;
          }
        }
        throw new Error('missing test row');
      },
      create: async ({ data }) => {
        const row = { id: `cfg-${rows.size + 1}`, ...data };
        rows.set(keyOf(data), row);
        return row;
      },
    },
    warehouse: { findMany: async () => [] },
    inventory: { findMany: async () => [] },
    product: {
      findMany: async () => [{ id: 'p-1', name: 'Test product', sku: 'SKU-1', stock: 5 }],
    },
  };

  await ops.saveStockDistributionRules('company-a', {
    safetyBuffer: 4,
    channelShares: { amazon: 70, noon: 30 },
  }, prisma);
  const plan = await ops.getStockDistributionPlan('company-a', prisma);
  assert.strictEqual(rows.size, 1, 'rules must be persisted in marketplace_hub_configs');
  assert.strictEqual(plan.safetyBuffer, 4);
  assert.strictEqual(plan.shares.amazon, 70);
  assert.strictEqual(plan.items[0].distributable, 1);
}

async function testControllerTenantIsolation() {
  const originals = {
    generateProductCopy: ai.generateProductCopy,
    saveConnection: connectionService.saveVerifiedConnection,
    exchangeAmazonOAuthCode: ops.exchangeAmazonOAuthCode,
    buildAmazonOAuthConsentUrl: ops.buildAmazonOAuthConsentUrl,
    getChannelAnalytics: ops.getChannelAnalytics,
    listConnections: ops.listConnections,
  };
  try {
    let captured;
    ai.generateProductCopy = async (payload) => {
      captured = payload;
      return { ok: true };
    };
    let res = mockRes();
    await controller.generateCopy({
      body: { companyId: 'other-company', productInfo: 'x' },
      user: { companyId: 'company-a' },
    }, res);
    assert.strictEqual(captured.companyId, 'company-a');
    assert.strictEqual(res.body.success, true);

    connectionService.saveVerifiedConnection = async (payload) => {
      captured = payload;
      return payload;
    };
    res = mockRes();
    await controller.saveConnection({
      body: { companyId: 'other-company', verified: true, platform: 'amazon' },
      user: { companyId: 'company-a' },
    }, res);
    assert.strictEqual(captured.companyId, 'company-a');
    assert.strictEqual(captured.verified, undefined, 'client cannot mark a connection verified');

    ops.exchangeAmazonOAuthCode = async (payload) => {
      captured = payload;
      return payload;
    };
    res = mockRes();
    await controller.exchangeAmazonOAuth({
      body: { companyId: 'other-company', code: 'code', state: 'state' },
      user: { id: 'user-a', companyId: 'company-a' },
    }, res);
    assert.strictEqual(captured.companyId, 'company-a');
    assert.strictEqual(captured.userId, 'user-a');

    ops.listConnections = async () => [];
    ops.buildAmazonOAuthConsentUrl = (country, appId, context) => {
      captured = { country, appId, context };
      return { ready: false };
    };
    res = mockRes();
    await controller.listConnections({
      query: { country: 'EGY' },
      user: { id: 'user-a', companyId: 'company-a' },
    }, res);
    assert.deepStrictEqual(captured.context, { companyId: 'company-a', userId: 'user-a' });

    ops.getChannelAnalytics = async (payload) => {
      captured = payload;
      return { connected: false };
    };
    res = mockRes();
    await controller.getDashboardAnalytics({
      method: 'GET',
      query: { country: 'EGY' },
      user: { companyId: 'company-a' },
    }, res);
    assert.strictEqual(captured.mode, 'production');
    res = mockRes();
    await controller.getDashboardAnalytics({
      method: 'POST',
      body: { country: 'EGY', credentials: { apiKey: 'x', apiSecret: 'y', refreshToken: 'z' } },
      user: { companyId: 'company-a' },
    }, res);
    assert.strictEqual(captured.mode, 'sandbox');
  } finally {
    Object.assign(ai, { generateProductCopy: originals.generateProductCopy });
    Object.assign(connectionService, {
      saveVerifiedConnection: originals.saveConnection,
    });
    Object.assign(ops, {
      exchangeAmazonOAuthCode: originals.exchangeAmazonOAuthCode,
      buildAmazonOAuthConsentUrl: originals.buildAmazonOAuthConsentUrl,
      getChannelAnalytics: originals.getChannelAnalytics,
      listConnections: originals.listConnections,
    });
  }
}

async function run() {
  await testConnectionRepairs();
  await testStockDistributionPersistence();
  await testControllerTenantIsolation();
  console.log('ALL OMNISELLER CONNECTION REPAIR TESTS PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
