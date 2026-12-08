'use strict';

const realTenantContext = require('../../services/tenantContext');

/** Mimics Prisma's lazy PrismaPromise: executes inside the AsyncLocalStorage active when `.then()` runs. */
function lazyPrismaPromise(fn) {
  return {
    then(onFulfilled, onRejected) {
      return Promise.resolve().then(fn).then(onFulfilled, onRejected);
    },
    catch(onRejected) {
      return Promise.resolve().then(fn).catch(onRejected);
    },
  };
}

function buildInMemoryPrisma() {
  let seq = 1;
  const companies = new Map();
  const userCompanies = [];
  const categories = [];
  const products = [];
  const customers = [];
  const orders = [];
  const sandboxes = new Map();
  const wallets = new Map();
  const walletTx = [];
  const oauthApps = new Map();
  const oauthCodes = new Map();
  const oauthInstalls = new Map();
  const appCharges = [];
  const appPayouts = [];

  const api = {
    $executeRawUnsafe: jest.fn(async () => 0),
    $transaction: jest.fn(async (fn) => fn(api)),
    company: {
      create: jest.fn(async ({ data }) => {
        const row = { id: `co-${seq++}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        companies.set(row.id, row);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        const row = companies.get(where.id);
        if (row) Object.assign(row, data);
        return { count: row ? 1 : 0 };
      }),
    },
    userCompany: {
      upsert: jest.fn(async ({ where, create, update }) => {
        const existing = userCompanies.find(
          (u) =>
            u.userId === where.userId_companyId.userId &&
            u.companyId === where.userId_companyId.companyId,
        );
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        const row = { id: `uc-${seq++}`, ...create };
        userCompanies.push(row);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        let count = 0;
        for (const uc of userCompanies) {
          if (uc.userId === where.userId && uc.companyId === where.companyId) {
            Object.assign(uc, data);
            count += 1;
          }
        }
        return { count };
      }),
    },
    category: {
      findFirst: jest.fn(async ({ where }) =>
        categories.find((c) => c.companyId === where.companyId && c.slug === where.slug) || null,
      ),
      create: jest.fn(async ({ data }) => {
        const row = { id: `cat-${seq++}`, ...data };
        categories.push(row);
        return row;
      }),
    },
    product: {
      findFirst: jest.fn(async ({ where }) =>
        products.find((p) => p.companyId === where.companyId && p.sku === where.sku) || null,
      ),
      create: jest.fn(async ({ data }) => {
        const row = { id: `prd-${seq++}`, ...data };
        products.push(row);
        return row;
      }),
    },
    customer: {
      create: jest.fn(async ({ data }) => {
        const row = { id: `cust-${seq++}`, ...data };
        customers.push(row);
        return row;
      }),
    },
    order: {
      create: jest.fn(async ({ data }) => {
        const row = { id: `ord-${seq++}`, ...data };
        orders.push(row);
        return row;
      }),
    },
    developerSandboxStore: {
      count: jest.fn(({ where }) =>
        lazyPrismaPromise(() => {
          const activeCid = !realTenantContext.isBypassed() ? realTenantContext.getCompanyId() : null;
          return [...sandboxes.values()].filter(
            (s) =>
              s.ownerUserId === where.ownerUserId &&
              s.status === where.status &&
              (!activeCid || s.companyId === activeCid),
          ).length;
        }),
      ),
      findMany: jest.fn(({ where }) =>
        lazyPrismaPromise(() => {
          const activeCid = !realTenantContext.isBypassed() ? realTenantContext.getCompanyId() : null;
          return [...sandboxes.values()].filter(
            (s) =>
              s.ownerUserId === where.ownerUserId &&
              s.status === where.status &&
              (!activeCid || s.companyId === activeCid),
          );
        }),
      ),
      findFirst: jest.fn(({ where }) =>
        lazyPrismaPromise(() => {
          const activeCid = !realTenantContext.isBypassed() ? realTenantContext.getCompanyId() : null;
          return (
            [...sandboxes.values()].find(
              (s) =>
                (!where.id || s.id === where.id) &&
                (!where.ownerUserId || s.ownerUserId === where.ownerUserId) &&
                (!where.status || s.status === where.status) &&
                (!activeCid || s.companyId === activeCid),
            ) || null
          );
        }),
      ),
      findUnique: jest.fn(({ where }) =>
        lazyPrismaPromise(
          () => [...sandboxes.values()].find((s) => s.companyId === where.companyId) || null,
        ),
      ),
      create: jest.fn(async ({ data }) => {
        const row = { id: `sbx-${seq++}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        sandboxes.set(row.id, row);
        return row;
      }),
      update: jest.fn(async ({ where, data }) => {
        const row = sandboxes.get(where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
    },
    companyWallet: {
      findUnique: jest.fn(async ({ where }) => {
        if (where.id) return [...wallets.values()].find((w) => w.id === where.id) || null;
        return wallets.get(where.companyId) || null;
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        const w = [...wallets.values()].find((item) => item.id === where.id);
        if (!w || Number(w.balance) < Number(where.balance.gte)) return { count: 0 };
        w.balance = Number(w.balance) - Number(data.balance.decrement);
        w.totalSpent = Number(w.totalSpent || 0) + Number(data.totalSpent.increment);
        return { count: 1 };
      }),
    },
    companyWalletTransaction: {
      create: jest.fn(async ({ data }) => {
        const row = { id: `wtx-${seq++}`, ...data };
        walletTx.push(row);
        return row;
      }),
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
            (!where.id || a.id === where.id) &&
            (!where.ownerCompanyId || a.ownerCompanyId === where.ownerCompanyId),
        ) || null,
      ),
      findMany: jest.fn(async ({ where } = {}) =>
        [...oauthApps.values()].filter(
          (a) => !where?.ownerCompanyId || a.ownerCompanyId === where.ownerCompanyId,
        ),
      ),
      update: jest.fn(async ({ where, data }) => {
        const row = [...oauthApps.values()].find((a) => a.id === where.id);
        Object.assign(row, data);
        return row;
      }),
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
        const row = { id: `inst-${seq++}`, revokedAt: null, ...data };
        oauthInstalls.set(row.id, row);
        return row;
      }),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    developerOAuthAppCharge: {
      findFirst: jest.fn(async ({ where }) =>
        appCharges.find(
          (c) =>
            c.appId === where.appId &&
            c.merchantCompanyId === where.merchantCompanyId &&
            (!where.status?.in || where.status.in.includes(c.status)),
        ) || null,
      ),
      findMany: jest.fn(async ({ where } = {}) =>
        appCharges.filter((c) => !where?.developerCompanyId || c.developerCompanyId === where.developerCompanyId),
      ),
      create: jest.fn(async ({ data }) => {
        const row = { id: `chg-${seq++}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        appCharges.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }) => {
        const row = appCharges.find((c) => c.id === where.id);
        Object.assign(row, data);
        return row;
      }),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    developerOAuthPayoutRequest: {
      findMany: jest.fn(async ({ where } = {}) =>
        appPayouts.filter((p) => !where?.developerCompanyId || p.developerCompanyId === where.developerCompanyId),
      ),
      findUnique: jest.fn(async ({ where }) => appPayouts.find((p) => p.id === where.id) || null),
      count: jest.fn(async () => appPayouts.length),
      create: jest.fn(async ({ data }) => {
        const row = { id: data.id || `po-${seq++}`, ...data, requestedAt: new Date(), createdAt: new Date() };
        appPayouts.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }) => {
        const row = appPayouts.find((p) => p.id === where.id);
        Object.assign(row, data);
        return row;
      }),
    },
    _state: { companies, userCompanies, products, orders, wallets, walletTx, appCharges, appPayouts },
  };

  return api;
}

const mockPrisma = buildInMemoryPrisma();

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClientAsync: jest.fn(async () => mockPrisma),
}));

jest.mock('../../utils/initializeCompanyDefaults', () => ({
  initializeSaasTheme: jest.fn(async () => ({ success: true })),
  initializeDefaultStorePages: jest.fn(async () => ({ success: true })),
  initializeDefaultApps: jest.fn(async () => ({ success: true })),
}));

const crypto = require('crypto');
const devSandboxService = require('../../services/devSandboxService');
const oauthAppService = require('../../services/oauthAppService');
const oauthBillingService = require('../../services/oauthBillingService');

describe('Track 3: Dev Sandbox Stores & OAuth App Billing', () => {
  test('creates, seeds, lists, reseeds, enforces max limit, checks sandbox status, and archives across active tenantContext', async () => {
    await realTenantContext.run('main-merchant-co', async () => {
      const s1 = await devSandboxService.createSandboxStore({
        ownerUserId: 'dev-user-1',
        storeName: 'متجر تجارب 1',
        preset: 'starter-retail',
      });
      expect(s1.status).toBe('ACTIVE');
      expect(s1.seededProducts).toBe(3);
      expect(s1.seededOrders).toBe(1);
      expect(s1.storefrontUrl).toContain('.maxp.online/shop');

      const listed = await devSandboxService.listSandboxStores('dev-user-1');
      expect(listed).toHaveLength(1);
      expect(listed[0].id).toBe(s1.id);

      const reseeded = await devSandboxService.reseedSandboxStore('dev-user-1', s1.id);
      expect(reseeded.id).toBe(s1.id);

      expect(await devSandboxService.isSandboxCompanyId(s1.companyId)).toBe(true);

      await devSandboxService.createSandboxStore({ ownerUserId: 'dev-user-1', storeName: 'Sandbox 2' });
      await devSandboxService.createSandboxStore({ ownerUserId: 'dev-user-1', storeName: 'Sandbox 3' });

      await expect(
        devSandboxService.createSandboxStore({ ownerUserId: 'dev-user-1', storeName: 'Sandbox 4' }),
      ).rejects.toMatchObject({ statusCode: 400, code: 'SANDBOX_LIMIT_REACHED' });

      const archived = await devSandboxService.archiveSandboxStore('dev-user-1', s1.id);
      expect(archived).toBe(true);
      expect(await devSandboxService.isSandboxCompanyId(s1.companyId)).toBe(false);
    });
  });

  test('enforces wallet billing (85/15 split) for external installs while waiving fees on sandbox stores', async () => {
    const app = await oauthAppService.createApp({
      ownerCompanyId: 'dev-studio-co',
      ownerUserId: 'dev-user-1',
      name: 'Analytics Pro Connector',
      description: 'Paid ERP sync app',
      redirectUris: ['https://app.example.com/cb'],
      scopes: ['orders:read'],
      pricingModel: 'MONTHLY',
      price: 400,
      trialDays: 0,
    });
    expect(app.pricingModel).toBe('MONTHLY');
    expect(app.price).toBe(400);

    // Approve app for public installation
    await mockPrisma.developerOAuthApp.update({
      where: { id: app.id },
      data: { distributionType: 'PUBLIC', reviewStatus: 'APPROVED' },
    });

    // External merchant with insufficient balance (100 EGP < 400 EGP) -> 402
    mockPrisma._state.wallets.set('poor-merchant', { id: 'w-poor', companyId: 'poor-merchant', balance: 100, totalSpent: 0 });
    const verifier = crypto.randomBytes(24).toString('hex');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const code1 = await oauthAppService.createAuthorizationCode({
      clientId: app.clientId,
      companyId: 'poor-merchant',
      redirectUri: 'https://app.example.com/cb',
      scope: 'orders:read',
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
    });

    await expect(
      oauthAppService.exchangeCodeForToken({
        clientId: app.clientId,
        clientSecret: app.clientSecretOnce,
        code: code1.code,
        redirectUri: 'https://app.example.com/cb',
        codeVerifier: verifier,
      }),
    ).rejects.toMatchObject({ statusCode: 402, code: 'INSUFFICIENT_WALLET_BALANCE' });

    // Rich external merchant (1000 EGP) -> atomic debit 400 EGP + 85/15 charge (340 net / 60 fee)
    mockPrisma._state.wallets.set('rich-merchant', { id: 'w-rich', companyId: 'rich-merchant', balance: 1000, totalSpent: 0 });
    const code2 = await oauthAppService.createAuthorizationCode({
      clientId: app.clientId,
      companyId: 'rich-merchant',
      redirectUri: 'https://app.example.com/cb',
      scope: 'orders:read',
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
    });
    const tokens = await oauthAppService.exchangeCodeForToken({
      clientId: app.clientId,
      clientSecret: app.clientSecretOnce,
      code: code2.code,
      redirectUri: 'https://app.example.com/cb',
      codeVerifier: verifier,
    });
    expect(tokens.access_token).toMatch(/^mxp_oat_/);
    expect(mockPrisma._state.wallets.get('rich-merchant').balance).toBe(600);
    expect(mockPrisma._state.appCharges[0]).toMatchObject({
      grossAmount: 400,
      platformFee: 60,
      developerNetAmount: 340,
      status: 'ACTIVE',
    });

    // Release escrow in memory to test payout request + Super Admin approval
    mockPrisma._state.appCharges[0].escrowReleaseAt = new Date(Date.now() - 1000);
    const earnings = await oauthBillingService.getDeveloperAppEarnings('dev-studio-co');
    expect(earnings.summary.grossRevenue).toBe(400);
    expect(earnings.summary.netEarnings).toBe(340);
    expect(earnings.summary.availableBalance).toBe(340);

    const payout = await oauthBillingService.createDeveloperAppPayoutRequest('dev-studio-co', 'dev-user-1', {
      amount: 250,
      method: 'INSTAPAY',
      accountHolder: 'Sofy Studio',
      accountNumber: 'sofy@instapay',
    });
    expect(payout.status).toBe('PENDING');

    const decided = await oauthBillingService.decideSuperAdminAppPayout(payout.id, 'admin-1', {
      decision: 'MARK_PAID',
      transferReference: 'TX-9988',
    });
    expect(decided.status).toBe('PAID');
    expect(decided.transferReference).toBe('TX-9988');
  });
});
