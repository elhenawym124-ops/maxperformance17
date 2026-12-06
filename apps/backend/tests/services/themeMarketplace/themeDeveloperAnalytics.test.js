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

jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClientAsync: jest.fn(),
  executeWithRetry: jest.fn(async (op) => op()),
}));

const {
  buildDeveloperAnalyticsReport,
  serializePayoutSettings,
  PLATFORM_FEE_RATE,
  ESCROW_HOLD_DAYS,
} = require('../../../services/themeMarketplace/themeDeveloperService');

describe('themeDeveloperService analytics & payouts ledger', () => {
  it('computes net earnings (85%), escrow hold split, ratings, and installs accurately', () => {
    const now = new Date('2026-12-06T00:00:00.000Z').getTime();
    const olderPurchaseDate = new Date(now - (ESCROW_HOLD_DAYS + 2) * 86400_000).toISOString();
    const recentPurchaseDate = new Date(now - 3 * 86400_000).toISOString();

    const report = buildDeveloperAnalyticsReport({
      profile: { userId: 'dev-1', slug: 'max-studio', displayName: 'Max Studio', status: 'ACTIVE' },
      releases: [
        {
          id: 'rel-pub',
          appId: 'app-1',
          slug: 'atlas-commerce',
          version: '1.1.0',
          status: 'PUBLISHED',
          previewImage: '/uploads/theme-marketplace/atlas.webp',
          manifest: { presets: [{ id: 'gold', name: 'Gold' }, { id: 'slate', name: 'Slate' }] },
          themeJson: { name: 'Atlas Commerce' },
          publishedAt: olderPurchaseDate,
          createdAt: olderPurchaseDate,
          updatedAt: olderPurchaseDate,
        },
        {
          id: 'rel-draft',
          appId: 'nova-clean',
          slug: 'nova-clean',
          version: '1.0.0',
          status: 'DRAFT',
          manifest: {},
          themeJson: { name: 'Nova Clean' },
          createdAt: recentPurchaseDate,
          updatedAt: recentPurchaseDate,
        },
      ],
      apps: [
        {
          id: 'app-1',
          slug: 'atlas-commerce',
          name: 'Atlas Commerce',
          pricingModel: 'ONE_TIME',
          monthlyPrice: 1000,
          rating: 4.8,
          reviewCount: 5,
          installCount: 4,
        },
      ],
      companyApps: [
        {
          id: 'ca-1',
          appId: 'app-1',
          status: 'ACTIVE',
          totalSpent: 1000,
          settings: {
            purchasedAt: olderPurchaseDate,
            purchaseAmount: 1000,
            purchaseCurrency: 'EGP',
          },
          createdAt: olderPurchaseDate,
        },
        {
          id: 'ca-2',
          appId: 'app-1',
          status: 'ACTIVE',
          totalSpent: 1000,
          settings: {
            purchasedAt: recentPurchaseDate,
            purchaseAmount: 1000,
            purchaseCurrency: 'EGP',
          },
          createdAt: recentPurchaseDate,
        },
        {
          id: 'ca-3',
          appId: 'app-1',
          status: 'INACTIVE',
          totalSpent: 0,
          settings: {},
          createdAt: recentPurchaseDate,
        },
      ],
      themeInstallations: [
        { id: 'ti-1', appId: 'app-1', releaseId: 'rel-pub', status: 'ACTIVE', installedAt: olderPurchaseDate },
        { id: 'ti-2', appId: 'app-1', releaseId: 'rel-pub', status: 'ACTIVE', installedAt: recentPurchaseDate },
      ],
      payoutSettings: {
        themeDeveloperPayout: {
          method: 'INSTAPAY',
          accountHolder: 'Ahmed Ali',
          accountNumber: 'ahmed@instapay',
          updatedAt: olderPurchaseDate,
        },
      },
      now,
    });

    expect(PLATFORM_FEE_RATE).toBe(0.15);
    expect(report.summary.publishedThemes).toBe(1);
    expect(report.summary.draftReleases).toBe(1);
    expect(report.summary.totalPurchases).toBe(2);
    expect(report.summary.grossRevenue).toBe(2000);
    expect(report.summary.platformFee).toBe(300);
    expect(report.summary.netEarnings).toBe(1700);
    expect(report.summary.availableBalance).toBe(850);
    expect(report.summary.pendingHoldBalance).toBe(850);
    expect(report.summary.averageRating).toBe(4.8);
    expect(report.summary.totalReviews).toBe(5);
    expect(report.themes[0].presetsCount).toBe(2);
    expect(report.recentLedger).toHaveLength(2);
    expect(report.recentLedger[0].payoutStatus).toBe('HOLD');
    expect(report.recentLedger[1].payoutStatus).toBe('AVAILABLE');
    expect(report.payoutSettings.configured).toBe(true);
    expect(report.payoutSettings.method).toBe('INSTAPAY');
  });

  it('returns default unconfigured payout settings when user settings are missing or invalid', () => {
    const empty = serializePayoutSettings({});
    expect(empty).toEqual({
      method: 'INSTAPAY',
      accountHolder: '',
      bankName: '',
      accountNumber: '',
      taxId: '',
      notes: '',
      configured: false,
      updatedAt: null,
    });

    const invalidMethod = serializePayoutSettings({
      themeDeveloperPayout: {
        method: 'CRYPTO_UNKNOWN',
        accountHolder: 'Dev Studio',
        accountNumber: '123456',
      },
    });
    expect(invalidMethod.method).toBe('INSTAPAY');
    expect(invalidMethod.configured).toBe(true);
  });
});
