'use strict';

const mockPrisma = {
  themeRelease: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    upsert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
  },
  marketplaceApp: {
    upsert: jest.fn(),
    updateMany: jest.fn(),
  },
};

jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClientAsync: jest.fn(async () => mockPrisma),
  executeWithRetry: jest.fn(async (operation) => operation()),
}));

jest.mock('../../../services/storefrontThemeCatalogService', () => ({
  storefrontThemeCatalogService: {
    loadPresetManifests: jest.fn(async () => [
      { id: 'tpl-065-qassab-noir' },
      { id: 'modern-minimal' },
    ]),
  },
}));

const { themeReleaseService } = require('../../../services/themeMarketplace/themeReleaseService');

const buildTheme = (overrides = {}) => ({
  id: 'community-safe-theme',
  name: 'Community Safe Theme',
  direction: 'rtl',
  tokens: {
    colors: {
      primary: '#112233',
      primaryForeground: '#ffffff',
      secondary: '#f3efe6',
      secondaryForeground: '#111111',
      accent: '#b8a25e',
      accentForeground: '#111111',
      background: '#ffffff',
      foreground: '#111111',
      muted: '#f5f5f5',
      mutedForeground: '#666666',
      border: '#dddddd',
      card: '#ffffff',
      cardForeground: '#111111',
      ring: '#112233',
    },
    typography: { headingFont: 'Cairo', bodyFont: 'Cairo', baseSize: '16px' },
    shape: { borderRadius: '8px', buttonRadius: '8px' },
  },
  pages: {
    home: { sections: ['hero-banner'] },
    shop: { sections: ['product-grid'] },
    pdp: { sections: ['product-info'] },
    cart: { sections: ['cart-items'] },
  },
  ...overrides,
});

describe('themeReleaseService.createDraft guards', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.themeRelease.upsert.mockImplementation(async ({ create }) => create);
  });

  it('rejects reserved official theme slugs', async () => {
    await expect(
      themeReleaseService.createDraft({
        themeJson: buildTheme({ id: 'tpl-065-qassab-noir' }),
        version: '1.0.0',
        developerId: 'dev-a',
      }),
    ).rejects.toMatchObject({ code: 'THEME_SLUG_RESERVED' });
    expect(mockPrisma.themeRelease.upsert).not.toHaveBeenCalled();
  });

  it('rejects edits to a published release', async () => {
    mockPrisma.themeRelease.findUnique.mockResolvedValue({
      id: 'rel-1',
      slug: 'community-safe-theme',
      version: '1.0.0',
      status: 'PUBLISHED',
      developerId: 'dev-a',
    });

    await expect(
      themeReleaseService.createDraft({
        themeJson: buildTheme(),
        version: '1.0.0',
        developerId: 'dev-a',
      }),
    ).rejects.toMatchObject({ code: 'THEME_RELEASE_LOCKED' });
    expect(mockPrisma.themeRelease.upsert).not.toHaveBeenCalled();
  });

  it('rejects another developer overwriting an existing slug/version', async () => {
    mockPrisma.themeRelease.findUnique.mockResolvedValue({
      id: 'rel-1',
      slug: 'community-safe-theme',
      version: '1.0.0',
      status: 'DRAFT',
      developerId: 'dev-a',
    });

    await expect(
      themeReleaseService.createDraft({
        themeJson: buildTheme(),
        version: '1.0.0',
        developerId: 'dev-b',
      }),
    ).rejects.toMatchObject({ code: 'THEME_RELEASE_OWNERSHIP' });
    expect(mockPrisma.themeRelease.upsert).not.toHaveBeenCalled();
  });

  it('rejects a different developer publishing a new version of an owned slug', async () => {
    mockPrisma.themeRelease.findFirst.mockResolvedValue({ developerId: 'dev-a' });
    mockPrisma.themeRelease.findUnique.mockResolvedValue(null);

    await expect(
      themeReleaseService.createDraft({
        themeJson: buildTheme(),
        version: '2.0.0',
        developerId: 'dev-b',
      }),
    ).rejects.toMatchObject({ code: 'THEME_RELEASE_OWNERSHIP' });
    expect(mockPrisma.themeRelease.upsert).not.toHaveBeenCalled();
  });

  it('allows the owning developer to update a draft', async () => {
    mockPrisma.themeRelease.findUnique.mockResolvedValue({
      id: 'rel-1',
      slug: 'community-safe-theme',
      version: '1.0.0',
      status: 'CHANGES_REQUESTED',
      developerId: 'dev-a',
    });

    const result = await themeReleaseService.createDraft({
      themeJson: buildTheme(),
      version: '1.0.0',
      developerId: 'dev-a',
    });

    expect(result.slug).toBe('community-safe-theme');
    expect(mockPrisma.themeRelease.upsert).toHaveBeenCalledTimes(1);
  });

  it('allows owning developer to withdraw IN_REVIEW and delete DRAFT, but blocks deleting PUBLISHED', async () => {
    mockPrisma.themeRelease.findUnique.mockResolvedValue({
      id: 'rel-review',
      slug: 'community-safe-theme',
      status: 'IN_REVIEW',
      developerId: 'dev-a',
    });
    mockPrisma.themeRelease.update.mockResolvedValue({
      id: 'rel-review',
      status: 'DRAFT',
    });

    const withdrawn = await themeReleaseService.withdrawFromReview('rel-review', { developerId: 'dev-a' });
    expect(withdrawn.status).toBe('DRAFT');

    await expect(
      themeReleaseService.deleteDraft('rel-review', { developerId: 'dev-a' }),
    ).rejects.toMatchObject({ code: 'THEME_RELEASE_LOCKED' });

    mockPrisma.themeRelease.findUnique.mockResolvedValue({
      id: 'rel-draft',
      slug: 'community-safe-theme',
      status: 'DRAFT',
      developerId: 'dev-a',
    });
    mockPrisma.themeRelease.delete.mockResolvedValue({ id: 'rel-draft' });

    await expect(
      themeReleaseService.deleteDraft('rel-draft', { developerId: 'dev-b' }),
    ).rejects.toMatchObject({ code: 'THEME_RELEASE_OWNERSHIP' });

    const deleted = await themeReleaseService.deleteDraft('rel-draft', { developerId: 'dev-a' });
    expect(deleted).toEqual({ id: 'rel-draft', deleted: true });
  });

  it('rejects invalid pricing on createDraft, stores Prisma SUBSCRIPTION on publish for ONE_TIME pricing, and hides listing on yankRelease', async () => {
    await expect(
      themeReleaseService.createDraft({
        themeJson: buildTheme(),
        version: '1.0.0',
        developerId: 'dev-a',
        manifest: { pricing: { pricingModel: 'ONE_TIME', monthlyPrice: 10 } },
      }),
    ).rejects.toMatchObject({ code: 'THEME_PRICING_INVALID' });

    mockPrisma.themeRelease.findUnique.mockResolvedValue({
      id: 'rel-paid',
      slug: 'community-safe-theme',
      version: '1.0.0',
      status: 'APPROVED',
      developerId: 'dev-a',
      themeJson: { name: 'Paid Studio', description: 'Nice theme' },
      manifest: { pricing: { pricingModel: 'ONE_TIME', monthlyPrice: 490, currency: 'EGP' } },
    });
    mockPrisma.themeRelease.update.mockResolvedValue({
      id: 'rel-paid',
      slug: 'community-safe-theme',
      status: 'PUBLISHED',
    });
    mockPrisma.marketplaceApp.upsert.mockResolvedValue({ id: 'app-paid' });

    await themeReleaseService.publish('rel-paid', { reviewedBy: 'admin-1' });
    expect(mockPrisma.marketplaceApp.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          pricingModel: 'SUBSCRIPTION',
          monthlyPrice: 490,
          yearlyPrice: 490,
        }),
      }),
    );

    mockPrisma.themeRelease.findUnique.mockResolvedValue({
      id: 'rel-paid',
      slug: 'community-safe-theme',
      status: 'PUBLISHED',
      developerId: 'dev-a',
    });
    await expect(
      themeReleaseService.yankRelease('rel-paid', { developerId: 'dev-b' }),
    ).rejects.toMatchObject({ code: 'THEME_RELEASE_OWNERSHIP' });

    mockPrisma.themeRelease.update.mockResolvedValue({ id: 'rel-paid', status: 'YANKED' });
    mockPrisma.themeRelease.count.mockResolvedValue(0);
    const yanked = await themeReleaseService.yankRelease('rel-paid', { developerId: 'dev-a' });
    expect(yanked.status).toBe('YANKED');
    expect(mockPrisma.marketplaceApp.updateMany).toHaveBeenCalledWith({
      where: { slug: 'community-safe-theme', category: 'THEME' },
      data: { isActive: false, isPublic: false },
    });
  });

  it('rejects invalid pricingOverride on publish and persists valid override into manifest', async () => {
    mockPrisma.themeRelease.findUnique.mockResolvedValue({
      id: 'rel-override',
      slug: 'community-safe-theme',
      version: '1.0.1',
      status: 'APPROVED',
      developerId: 'dev-a',
      themeJson: { name: 'Override Studio', description: 'Updated desc' },
      manifest: { pricing: { pricingModel: 'FREE', monthlyPrice: 0, currency: 'EGP' } },
    });

    await expect(
      themeReleaseService.publish('rel-override', {
        reviewedBy: 'admin-1',
        pricingOverride: { pricingModel: 'ONE_TIME', monthlyPrice: 15, currency: 'EGP' },
      }),
    ).rejects.toMatchObject({ code: 'THEME_PRICING_INVALID' });
    expect(mockPrisma.themeRelease.update).not.toHaveBeenCalled();

    mockPrisma.themeRelease.update.mockResolvedValue({
      id: 'rel-override',
      slug: 'community-safe-theme',
      status: 'PUBLISHED',
    });
    mockPrisma.marketplaceApp.upsert.mockResolvedValue({ id: 'app-override' });

    await themeReleaseService.publish('rel-override', {
      reviewedBy: 'admin-1',
      pricingOverride: { pricingModel: 'ONE_TIME', monthlyPrice: 750, currency: 'EGP' },
    });

    expect(mockPrisma.themeRelease.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          manifest: expect.objectContaining({
            pricing: { pricingModel: 'ONE_TIME', monthlyPrice: 750, currency: 'EGP' },
          }),
        }),
      }),
    );
    expect(mockPrisma.marketplaceApp.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          name: 'Override Studio',
          description: 'Updated desc',
          pricingModel: 'SUBSCRIPTION',
          monthlyPrice: 750,
          yearlyPrice: 750,
        }),
      }),
    );
  });
});
