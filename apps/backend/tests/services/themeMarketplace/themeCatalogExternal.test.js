'use strict';

const {
  storefrontThemeCatalogService,
} = require('../../../services/storefrontThemeCatalogService');

describe('storefrontThemeCatalogService external manifest merge', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('includes published external releases in admin/company manifests', async () => {
    jest
      .spyOn(storefrontThemeCatalogService, 'loadPresetManifests')
      .mockResolvedValue([{ id: 'modern-minimal', name: 'Modern Minimal' }]);
    jest
      .spyOn(storefrontThemeCatalogService, 'loadPublishedExternalReleases')
      .mockResolvedValue([
        {
          id: 'release-1',
          slug: 'community-safe-theme',
          developerId: 'dev-1',
          themeJson: {
            name: 'Community Safe Theme',
            description: 'External theme',
            tokens: { colors: { primary: '#112233', secondary: '#f3efe6', accent: '#b8a25e' } },
            pages: { home: { sections: ['hero-banner'] } },
          },
          previewImage: '/uploads/preview.png',
        },
      ]);
    jest
      .spyOn(storefrontThemeCatalogService, 'loadExternalDeveloperMap')
      .mockResolvedValue(
        new Map([
          ['dev-1', { slug: 'dev-one', displayName: 'Dev One', status: 'ACTIVE' }],
        ]),
      );

    const manifests = await storefrontThemeCatalogService.loadCatalogManifests();
    const external = manifests.find((manifest) => manifest.id === 'community-safe-theme');

    expect(manifests).toHaveLength(2);
    expect(external).toMatchObject({
      releaseId: 'release-1',
      name: 'Community Safe Theme',
      developer: { slug: 'dev-one', displayName: 'Dev One', status: 'ACTIVE' },
    });
  });

  it('does not duplicate a built-in theme with the same slug', async () => {
    jest
      .spyOn(storefrontThemeCatalogService, 'loadPresetManifests')
      .mockResolvedValue([{ id: 'modern-minimal', name: 'Modern Minimal' }]);
    jest
      .spyOn(storefrontThemeCatalogService, 'loadPublishedExternalReleases')
      .mockResolvedValue([
        {
          id: 'release-1',
          slug: 'modern-minimal',
          developerId: null,
          themeJson: { name: 'Duplicate', tokens: { colors: {} }, pages: {} },
        },
      ]);
    jest
      .spyOn(storefrontThemeCatalogService, 'loadExternalDeveloperMap')
      .mockResolvedValue(new Map());

    const manifests = await storefrontThemeCatalogService.loadCatalogManifests();
    expect(manifests.filter((manifest) => manifest.id === 'modern-minimal')).toHaveLength(1);
  });
});
