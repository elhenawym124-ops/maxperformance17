let mockPrisma;

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (operation) => operation(),
}));
jest.mock('../../services/catalog/marketplaceCatalogService', () => ({ marketplaceCatalogService: {} }));
jest.mock('../../services/businessSpecialtyService', () => ({ getCompanySpecialtyAppSlugs: jest.fn() }));
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }), { virtual: true });

const { installApp } = require('../../controller/marketplaceController');

const baseApp = { category: 'MESSAGING', isActive: true, isPublic: true, pricingModel: 'SUBSCRIPTION', yearlyPrice: null, requiredApps: [] };

async function install({ body, monthlyPrice = 299, pricingModel = 'SUBSCRIPTION', requires = null, trial = false, walletBalance = 1000 }) {
  const app = { ...baseApp, id: 'app-1', slug: 'whatsapp-business', name: 'واتساب للأعمال', pricingModel, monthlyPrice, requiredApps: requires ? ['needed'] : [] };
  const needed = { ...baseApp, id: 'app-2', slug: 'needed', name: 'مطلوب', monthlyPrice: 0, ...requires };
  const tx = {
    companyApp: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({}), update: jest.fn(), upsert: jest.fn().mockResolvedValue({}) },
    companyWallet: { findUnique: jest.fn().mockResolvedValue({ id: 'w1', balance: walletBalance, currency: 'EGP' }), update: jest.fn() },
    marketplaceApp: { update: jest.fn() },
    transaction: { create: jest.fn() },
    companyWalletTransaction: { create: jest.fn() },
  };
  mockPrisma = {
    marketplaceApp: { findUnique: jest.fn(async ({ where }) => (where.slug === 'needed' ? needed : app)) },
    company: { findUnique: jest.fn().mockResolvedValue({ trialModeEnabled: trial, trialEndsAt: trial ? new Date(Date.now() + 86400000) : null }) },
    $transaction: (work) => work(tx),
  };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(payload) { this.body = payload; return this; } };
  await installApp({ params: { slug: app.slug }, body, user: { id: 'u1', companyId: 'co-1' } }, res);
  return {
    res,
    walletDebits: tx.companyWallet.update.mock.calls.length,
    ledgerCalls: tx.companyWalletTransaction.create.mock.calls,
  };
}

describe('installApp maxCost', () => {
  const previousSource = process.env.CATALOG_SOURCE;
  beforeAll(() => { process.env.CATALOG_SOURCE = 'db'; });
  afterAll(() => {
    if (previousSource === undefined) delete process.env.CATALOG_SOURCE;
    else process.env.CATALOG_SOURCE = previousSource;
  });

  it('refuses a paid app without touching the wallet when the caller may spend nothing', async () => {
    const { res, walletDebits } = await install({ body: { billingCycle: 'monthly', maxCost: 0 } });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ success: false, code: 'PRICE_CONFIRMATION_REQUIRED', requiredAmount: 299 });
    expect(walletDebits).toBe(0);
  });

  it.each([
    ['is billed per use', { monthlyPrice: 0, pricingModel: 'PAY_PER_USE' }],
    ['brings along an app billed per use', { monthlyPrice: 0, requires: { pricingModel: 'PAY_PER_USE' } }],
    ['brings along a paid app', { monthlyPrice: 0, requires: { monthlyPrice: 99 } }],
  ])('refuses a free install that %s', async (_, options) => {
    const { res } = await install({ body: { maxCost: 0 }, ...options });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('PRICE_CONFIRMATION_REQUIRED');
  });

  it.each([
    ['a free app', { monthlyPrice: 0 }],
    ['a free app that needs another free app', { monthlyPrice: 0, requires: {} }],
    ['a paid app during the company trial', { trial: true }],
  ])('activates %s', async (_, options) => {
    const { res, walletDebits } = await install({ body: { maxCost: 0 }, ...options });
    expect(res.statusCode).toBe(200);
    expect(walletDebits).toBe(0);
  });

  it('reports the paid prerequisite amount and app name when a free app requires a paid app', async () => {
    const { res, walletDebits } = await install({ body: { maxCost: 0 }, monthlyPrice: 0, requires: { monthlyPrice: 99 } });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({
      success: false,
      code: 'PRICE_CONFIRMATION_REQUIRED',
      requiredAmount: 99,
      paidRequiredApps: [{ slug: 'needed', name: 'مطلوب', pricingModel: 'SUBSCRIPTION', amount: 99 }],
    });
    expect(res.body.message).toContain('مطلوب');
    expect(walletDebits).toBe(0);
  });

  it('still charges an owner who confirms the price in the marketplace', async () => {
    const { res, walletDebits } = await install({ body: { billingCycle: 'monthly' } });
    expect(res.statusCode).toBe(200);
    expect(walletDebits).toBe(1);
  });

  it('charges exact owner-approved maxCost, records wallet ledger entry, and returns billing receipt', async () => {
    const { res, walletDebits, ledgerCalls } = await install({
      body: { billingCycle: 'monthly', maxCost: 149 },
      monthlyPrice: 149,
      walletBalance: 500,
    });
    expect(res.statusCode).toBe(200);
    expect(walletDebits).toBe(1);
    expect(res.body.data.billing).toMatchObject({
      charged: true,
      amount: 149,
      currency: 'EGP',
      balanceBefore: 500,
      balanceAfter: 351,
      billingCycle: 'monthly',
    });
    expect(res.body.data.billing.transactionId).toBe('test-uuid');
    expect(res.body.data.billing.referenceId).toMatch(/^APP_whatsapp-business_/);
    expect(ledgerCalls).toHaveLength(1);
    expect(ledgerCalls[0][0].data).toMatchObject({
      companyId: 'co-1',
      walletId: 'w1',
      type: 'WITHDRAW',
      reason: 'MARKETPLACE_APP_SUBSCRIPTION',
      amount: 149,
      balanceAfter: 351,
    });
  });

  it('refuses when live price exceeds the owner-approved maxCost ceiling', async () => {
    const { res, walletDebits } = await install({
      body: { billingCycle: 'monthly', maxCost: 149 },
      monthlyPrice: 199,
      walletBalance: 500,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('PRICE_CONFIRMATION_REQUIRED');
    expect(walletDebits).toBe(0);
  });

  it('refuses with INSUFFICIENT_WALLET_BALANCE when wallet drops below approved maxCost', async () => {
    const { res, walletDebits } = await install({
      body: { billingCycle: 'monthly', maxCost: 149 },
      monthlyPrice: 149,
      walletBalance: 100,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({
      success: false,
      code: 'INSUFFICIENT_WALLET_BALANCE',
      requiredAmount: 149,
      currentBalance: 100,
    });
    expect(walletDebits).toBe(0);
  });
});
