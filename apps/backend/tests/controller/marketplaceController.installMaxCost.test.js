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

async function install({ body, monthlyPrice = 299, pricingModel = 'SUBSCRIPTION', requires = null, trial = false }) {
  const app = { ...baseApp, id: 'app-1', slug: 'whatsapp-business', name: 'واتساب للأعمال', pricingModel, monthlyPrice, requiredApps: requires ? ['needed'] : [] };
  const needed = { ...baseApp, id: 'app-2', slug: 'needed', name: 'مطلوب', monthlyPrice: 0, ...requires };
  const tx = {
    companyApp: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({}), update: jest.fn(), upsert: jest.fn().mockResolvedValue({}) },
    companyWallet: { findUnique: jest.fn().mockResolvedValue({ id: 'w1', balance: 1000, currency: 'EGP' }), update: jest.fn() },
    marketplaceApp: { update: jest.fn() },
    transaction: { create: jest.fn() },
  };
  mockPrisma = {
    marketplaceApp: { findUnique: jest.fn(async ({ where }) => (where.slug === 'needed' ? needed : app)) },
    company: { findUnique: jest.fn().mockResolvedValue({ trialModeEnabled: trial, trialEndsAt: trial ? new Date(Date.now() + 86400000) : null }) },
    $transaction: (work) => work(tx),
  };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(payload) { this.body = payload; return this; } };
  await installApp({ params: { slug: app.slug }, body, user: { id: 'u1', companyId: 'co-1' } }, res);
  return { res, walletDebits: tx.companyWallet.update.mock.calls.length };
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
});
