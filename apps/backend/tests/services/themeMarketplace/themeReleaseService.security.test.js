'use strict';

const mockPrisma = {
  themeRelease: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    upsert: jest.fn(),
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
});
