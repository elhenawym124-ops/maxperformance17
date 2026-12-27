const mockPrisma = {
  competitor: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  competitorAd: {
    create: jest.fn(),
    update: jest.fn(),
  },
  competitorAdCampaign: {
    findMany: jest.fn(),
  },
  notification: {
    create: jest.fn(),
  },
};

const mockSearch = jest.fn();
const mockGetToken = jest.fn();
const mockRecordChange = jest.fn();

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock('../../services/facebookAdLibraryService', () => ({
  FacebookAdLibraryService: jest.fn().mockImplementation(() => ({
    search: mockSearch,
  })),
}));

jest.mock('../../controller/facebookAds/_shared/tokens', () => ({
  getCompanyAdsAccessToken: (...args) => mockGetToken(...args),
}));

jest.mock('../../services/competitorChangelogService', () => ({
  recordChange: (...args) => mockRecordChange(...args),
}));

const competitorAdService = require('../../services/competitorAdService');

describe('CompetitorAdService.syncMetaAdLibrary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.competitorAdCampaign.findMany.mockResolvedValue([]);
    mockPrisma.competitor.update.mockResolvedValue({});
    mockPrisma.competitorAd.create.mockResolvedValue({});
    mockPrisma.competitorAd.update.mockResolvedValue({});
    mockPrisma.notification.create.mockResolvedValue({});
    mockRecordChange.mockResolvedValue({});
  });

  it('returns 401 META_ADS_TOKEN_REQUIRED when company has no Facebook Ads token', async () => {
    mockPrisma.competitor.findFirst.mockResolvedValue({
      id: 'comp_1',
      name: 'iSchool',
      companyId: 'co_1',
      metadata: {},
      socialProfiles: [],
      ads: [],
    });
    mockGetToken.mockResolvedValue(null);

    const res = await competitorAdService.syncMetaAdLibrary('co_1', 'comp_1');

    expect(res.success).toBe(false);
    expect(res.statusCode).toBe(401);
    expect(res.status).toBe('META_ADS_TOKEN_REQUIRED');
    expect(res.adLibraryWebUrl).toContain('facebook.com/ads/library');
  });

  it('returns honest permission error when Meta denies /ads_archive access', async () => {
    mockPrisma.competitor.findFirst.mockResolvedValue({
      id: 'comp_1',
      name: 'iSchool',
      companyId: 'co_1',
      metadata: {},
      socialProfiles: [],
      ads: [],
    });
    mockGetToken.mockResolvedValue('tok_valid');
    mockSearch.mockResolvedValue({
      success: false,
      error: 'Application does not have permission for this action',
      errorCode: 10,
      data: [],
    });

    const res = await competitorAdService.syncMetaAdLibrary('co_1', 'comp_1');

    expect(res.success).toBe(false);
    expect(res.statusCode).toBe(400);
    expect(res.status).toBe('META_AD_LIBRARY_PERMISSION_REQUIRED');
    expect(res.metaError).toContain('permission');
  });

  it('upserts new live ads, detects stopped ads, and emits changelog + alert notification', async () => {
    mockPrisma.competitor.findFirst.mockResolvedValue({
      id: 'comp_1',
      name: 'iSchool',
      companyId: 'co_1',
      metadata: {},
      socialProfiles: [
        { id: 'sp_1', platform: 'facebook', profileUrl: 'https://www.facebook.com/profile.php?id=123456789' },
      ],
      ads: [
        {
          id: 'db_ad_1',
          adId: 'meta_1',
          status: 'active',
          headline: 'Old Camp',
          copy: 'Old copy',
          metadata: {},
        },
      ],
    });
    mockGetToken.mockResolvedValue('tok_valid');
    mockSearch.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'meta_1',
          page_id: '123456789',
          page_name: 'iSchool',
          ad_creative_bodies: ['Old copy'],
          ad_creative_link_titles: ['Old Camp'],
          ad_delivery_start_time: '2026-12-01T00:00:00+0000',
          ad_delivery_stop_time: '2026-12-24T00:00:00+0000',
          ad_snapshot_url: 'https://www.facebook.com/ads/archive/render_ad/?id=meta_1',
          publisher_platforms: ['FACEBOOK'],
        },
        {
          id: 'meta_2',
          page_id: '123456789',
          page_name: 'iSchool',
          ad_creative_bodies: ['New Winter Bootcamp'],
          ad_creative_link_titles: ['Join Now'],
          ad_delivery_start_time: '2026-12-25T00:00:00+0000',
          ad_delivery_stop_time: null,
          ad_snapshot_url: 'https://www.facebook.com/ads/archive/render_ad/?id=meta_2',
          publisher_platforms: ['FACEBOOK', 'INSTAGRAM'],
        },
      ],
    });

    const res = await competitorAdService.syncMetaAdLibrary('co_1', 'comp_1');

    expect(res.success).toBe(true);
    expect(res.activeCount).toBe(1);
    expect(res.inactiveCount).toBe(1);
    expect(res.newAdsCount).toBe(1);
    expect(res.stoppedAdsCount).toBe(1);
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ pageIds: ['123456789'] }));
    expect(mockPrisma.competitorAd.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          adId: 'meta_2',
          status: 'active',
          metadata: expect.objectContaining({ source: 'meta_ad_library_api', isActive: true }),
        }),
      }),
    );
    expect(mockPrisma.competitorAd.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'db_ad_1' },
        data: expect.objectContaining({ status: 'inactive' }),
      }),
    );
    expect(mockRecordChange).toHaveBeenCalledWith(
      'co_1',
      'comp_1',
      expect.objectContaining({ type: 'AD_CHANGE' }),
    );
    expect(mockPrisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          companyId: 'co_1',
          type: 'COMPETITOR_AD_ALERT',
          isRead: false,
        }),
      }),
    );
  });
});

describe('CompetitorAdService.searchLiveAdLibrary', () => {
  const axios = require('axios');

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.SEARCHAPI_API_KEY;
    delete process.env.APIFY_API_TOKEN;
  });

  it('falls back to SearchApi BYOK for Egypt when Meta token is missing', async () => {
    mockGetToken.mockResolvedValue(null);
    const { resolveCompanySecretKey } = require('../../services/competitorIntelConnectors');
    jest.spyOn(require('../../services/competitorIntelConnectors'), 'resolveCompanySecretKey');
    mockPrisma.company = {
      findUnique: jest.fn().mockResolvedValue({
        settings: JSON.stringify({
          competitorRadar: { keyMode: 'own', secrets: {} },
        }),
      }),
    };
    process.env.SEARCHAPI_API_KEY = 'plat_searchapi_key';
    const axiosGetSpy = jest.spyOn(axios, 'get').mockResolvedValue({
      data: {
        ads: [
          {
            ad_archive_id: 'eg_ad_1',
            page_id: '998877',
            page_name: 'Top Shoes Egypt',
            is_active: true,
            snapshot: { title: 'خصم الأحذية', body: { text: 'أفضل كوتشي في مصر' } },
          },
        ],
      },
    });

    const res = await competitorAdService.searchLiveAdLibrary('co_1', {
      search_terms: 'Top Shoes',
      countries: 'EG',
      limit: 10,
    });

    expect(res.success).toBe(true);
    expect(res.source).toContain('SearchApi Meta Ad Library');
    expect(res.data).toHaveLength(1);
    expect(res.data[0].id).toBe('eg_ad_1');
    expect(axiosGetSpy).toHaveBeenCalledWith(
      'https://www.searchapi.io/api/v1/search',
      expect.objectContaining({ params: expect.objectContaining({ engine: 'meta_ad_library', country: 'EG', q: 'Top Shoes' }) }),
    );
    axiosGetSpy.mockRestore();
  });
});
