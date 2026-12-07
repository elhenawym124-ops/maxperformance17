'use strict';

jest.mock(
  'bcryptjs',
  () => ({
    hash: jest.fn(async () => 'hashed'),
    compare: jest.fn(async () => true),
  }),
  { virtual: true },
);

jest.mock(
  'jsonwebtoken',
  () => ({
    sign: jest.fn(() => 'signed-jwt'),
  }),
  { virtual: true },
);

jest.mock('../../../utils/jwtSecret', () => ({
  getJwtSecret: () => 'test-secret',
  getJwtRefreshSecret: () => 'test-refresh-secret',
}));

const makePrisma = () => {
  const users = new Map([
    ['dev-user-1', {
      id: 'dev-user-1',
      settings: JSON.stringify({
        themeDeveloperPayout: {
          method: 'INSTAPAY',
          accountHolder: 'Shrouk Studio',
          bankName: '',
          accountNumber: 'shrouk@instapay',
          taxId: '',
          notes: '',
          updatedAt: '2026-10-01T00:00:00.000Z',
        },
        themeDeveloperPayoutRequests: [
          {
            id: 'pay_legacy_1',
            amount: 250,
            currency: 'EGP',
            method: 'INSTAPAY',
            accountHolder: 'Shrouk Studio',
            accountNumber: 'shrouk@instapay',
            status: 'PAID',
            transferReference: 'TX-01',
            requestedAt: '2026-10-10T00:00:00.000Z',
            processedAt: '2026-10-11T00:00:00.000Z',
          },
        ],
      }),
    }],
  ]);

  const profiles = new Map();
  const requests = new Map();
  const developers = [{ userId: 'dev-user-1', slug: 'shrouk-studio', displayName: 'Shrouk Studio', supportEmail: 'dev@test.com', status: 'ACTIVE' }];
  const oldPurchase = new Date(Date.now() - 25 * 86400_000).toISOString();

  return {
    $executeRawUnsafe: jest.fn(async () => 0),
    user: {
      findUnique: jest.fn(async ({ where }) => users.get(where.id) || null),
      findMany: jest.fn(async ({ where }) => [...users.values()].filter((u) => where.id.in.includes(u.id))),
      update: jest.fn(async ({ where, data }) => {
        const u = users.get(where.id);
        Object.assign(u, data);
        return u;
      }),
    },
    themeDeveloper: {
      findUnique: jest.fn(async () => developers[0]),
      findMany: jest.fn(async () => developers),
    },
    themeRelease: {
      findMany: jest.fn(async () => [
        { id: 'rel-1', appId: 'app-1', slug: 'shrouk-theme', version: '1.0.0', status: 'PUBLISHED', manifest: {}, themeJson: { name: 'Shrouk' }, publishedAt: oldPurchase, createdAt: oldPurchase, updatedAt: oldPurchase },
      ]),
    },
    marketplaceApp: {
      findMany: jest.fn(async () => [
        { id: 'app-1', slug: 'shrouk-theme', name: 'Shrouk Theme', pricingModel: 'SUBSCRIPTION', monthlyPrice: 2000 },
      ]),
    },
    companyApp: {
      findMany: jest.fn(async () => [
        { id: 'ca-1', appId: 'app-1', status: 'ACTIVE', totalSpent: 2000, settings: { purchasedAt: oldPurchase, purchaseAmount: 2000 }, createdAt: oldPurchase },
      ]),
    },
    themeInstallation: {
      findMany: jest.fn(async () => [{ id: 'ti-1', appId: 'app-1', releaseId: 'rel-1', status: 'ACTIVE', installedAt: oldPurchase }]),
    },
    themeDeveloperPayoutProfile: {
      findUnique: jest.fn(async ({ where }) => profiles.get(where.userId) || null),
      upsert: jest.fn(async ({ where, create, update }) => {
        const existing = profiles.get(where.userId);
        const next = existing ? { ...existing, ...update, updatedAt: new Date() } : { ...create, createdAt: new Date(), updatedAt: new Date() };
        profiles.set(where.userId, next);
        return next;
      }),
    },
    themeDeveloperPayoutRequest: {
      count: jest.fn(async ({ where }) => [...requests.values()].filter((r) => r.developerUserId === where.developerUserId).length),
      findUnique: jest.fn(async ({ where }) => requests.get(where.id) || null),
      findMany: jest.fn(async ({ where } = {}) =>
        [...requests.values()].filter((r) => (!where?.developerUserId || r.developerUserId === where.developerUserId) && (!where?.status || r.status === where.status)),
      ),
      upsert: jest.fn(async ({ where, create, update }) => {
        const existing = requests.get(where.id);
        const next = existing ? { ...existing, ...update } : { ...create, createdAt: new Date(), updatedAt: new Date() };
        requests.set(where.id, next);
        return next;
      }),
      create: jest.fn(async ({ data }) => {
        const next = { ...data, createdAt: new Date(), updatedAt: new Date() };
        requests.set(next.id, next);
        return next;
      }),
      update: jest.fn(async ({ where, data }) => {
        const row = requests.get(where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
    },
  };
};

describe('Theme Developer Payouts — PostgreSQL Relational Migration & Idempotent Backfill', () => {
  it('backfills legacy JSON payout profile & requests into relational tables and handles new payout lifecycle', async () => {
    jest.resetModules();
    const mockPrisma = makePrisma();
    jest.doMock('../../../services/sharedDatabase', () => ({
      getSharedPrismaClientAsync: async () => mockPrisma,
      executeWithRetry: async (op) => op(),
    }));
    const { themeDeveloperService } = require('../../../services/themeMarketplace/themeDeveloperService');

    const settings = await themeDeveloperService.getPayoutSettings('dev-user-1');
    expect(settings.configured).toBe(true);
    expect(settings.accountNumber).toBe('shrouk@instapay');
    expect(mockPrisma.themeDeveloperPayoutProfile.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.themeDeveloperPayoutRequest.upsert).toHaveBeenCalledTimes(1);

    const created = await themeDeveloperService.requestPayout('dev-user-1', { amount: 400, notes: 'Cycle 2' });
    expect(created.status).toBe('PENDING');
    expect(created.amount).toBe(400);
    expect(mockPrisma.themeDeveloperPayoutRequest.create).toHaveBeenCalledTimes(1);

    const adminList = await themeDeveloperService.listAllPayoutRequestsForAdmin({});
    expect(adminList).toHaveLength(2);

    const paid = await themeDeveloperService.updatePayoutRequestStatusForAdmin({
      developerUserId: 'dev-user-1',
      requestId: created.id,
      status: 'PAID',
      transferReference: 'INSTA-778',
    });
    expect(paid.status).toBe('PAID');
    expect(paid.transferReference).toBe('INSTA-778');
    expect(mockPrisma.themeDeveloperPayoutRequest.update).toHaveBeenCalledTimes(1);
  });
});
