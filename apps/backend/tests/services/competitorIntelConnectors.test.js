const mockCache = new Map();

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  competitor: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  competitorSocialPost: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  competitorAd: {
    create: jest.fn(),
    update: jest.fn(),
  },
  competitorAdCampaign: {
    findMany: jest.fn(async () => []),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock('../../services/redisCacheService', () => ({
  get: jest.fn(async (key) => (mockCache.has(key) ? mockCache.get(key) : null)),
  set: jest.fn(async (key, val) => { mockCache.set(key, val); return true; }),
  del: jest.fn(async (key) => { mockCache.delete(key); return true; }),
}));

jest.mock('../../services/instagramGraphService', () => ({
  resolveInstagramTarget: jest.fn(),
}));

jest.mock('../../services/youtube/youtubeOAuthService', () => ({
  getAccount: jest.fn(async () => null),
  getValidAccessToken: jest.fn(async () => null),
}));

jest.mock('../../controller/facebookAds/_shared/tokens', () => ({
  getCompanyAdsAccessToken: jest.fn(async () => null),
}));

jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}));

const axios = require('axios');
const intel = require('../../services/competitorIntelConnectors');
const competitorAdService = require('../../services/competitorAdService');
const instagramGraphService = require('../../services/instagramGraphService');
const { encryptField } = require('../../utils/fieldEncryption');

const SAMPLE_YT_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
  <title>3C Coding School</title>
  <entry>
    <yt:videoId>vid123abc</yt:videoId>
    <title>تعليم البرمجة للأطفال &amp; الروبوتكس</title>
    <published>2026-12-20T10:00:00+00:00</published>
    <media:group>
      <media:thumbnail url="https://i.ytimg.com/vi/vid123abc/hqdefault.jpg" />
      <media:description>دورة برمجة عملية للأطفال من 6 إلى 18 سنة</media:description>
      <media:community>
        <media:starRating count="145" average="4.9" />
        <media:statistics views="4200" />
      </media:community>
    </media:group>
  </entry>
</feed>`;

describe('Competitor Intel Platform vs BYOK Caching, YouTube RSS & Quota Guard', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    mockCache.clear();
    delete process.env.YOUTUBE_API_KEY;
    delete process.env.GOOGLE_YOUTUBE_API_KEY;
    delete process.env.GOOGLE_PLACES_API_KEY;
    delete process.env.GOOGLE_MAPS_API_KEY;
    delete process.env.SERPER_API_KEY;
    delete process.env.SEARCHAPI_API_KEY;
    delete process.env.APIFY_API_TOKEN;
    mockPrisma.company.findUnique.mockResolvedValue({ settings: '{}' });
  });

  afterAll(() => {
    process.env = savedEnv;
  });

  it('syncYouTubeCompetitor works with zero API key via official YouTube RSS and caches 12h', async () => {
    axios.get.mockResolvedValueOnce({ data: SAMPLE_YT_RSS });

    const first = await intel.syncYouTubeCompetitor('co-1', {
      channel: 'UC1234567890abcdef',
      maxVideos: 5,
    });

    expect(first.success).toBe(true);
    expect(first.status).toBe('SYNCED');
    expect(first.source).toBe('youtube_public_rss');
    expect(first.quotaCost).toBe(0);
    expect(first.channel.title).toBe('3C Coding School');
    expect(first.videos).toHaveLength(1);
    expect(first.videos[0].title).toBe('تعليم البرمجة للأطفال & الروبوتكس');
    expect(first.videos[0].viewsCount).toBe(4200);
    expect(first.videos[0].likesCount).toBe(145);

    // 2nd call hits Redis cache without making an HTTP request
    const second = await intel.syncYouTubeCompetitor('co-1', {
      channel: 'UC1234567890abcdef',
      maxVideos: 5,
    });
    expect(second.cached).toBe(true);
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  it('checkGoogleMapsCompetitor meters Platform key quota, caches 7d, and exempts BYOK keys', async () => {
    process.env.SERPER_API_KEY = 'platform-serper-secret';
    axios.post.mockResolvedValue({
      data: {
        places: [{
          cid: '998877',
          title: 'Ellen Stores Cairo',
          address: 'Nasr City, Cairo',
          rating: 4.6,
          ratingCount: 120,
        }],
      },
    });

    const first = await intel.checkGoogleMapsCompetitor('co-quota', {
      query: 'Ellen Stores',
      location: 'القاهرة',
    });
    expect(first.status).toBe('SYNCED');
    expect(first.keySource).toBe('platform_key');
    expect(first.place.rating).toBe(4.6);

    // 2nd call is served from 7-day Redis cache
    const cached = await intel.checkGoogleMapsCompetitor('co-quota', {
      query: 'Ellen Stores',
      location: 'القاهرة',
    });
    expect(cached.cached).toBe(true);
    expect(axios.post).toHaveBeenCalledTimes(1);

    // Exhaust platform daily quota for co-quota
    const today = new Date().toISOString().slice(0, 10);
    mockCache.set(`competitor:platform_quota:co-quota:${today}`, 999);

    const blocked = await intel.checkGoogleMapsCompetitor('co-quota', {
      query: 'Clara Egypt',
      location: 'القاهرة',
      forceRefresh: true,
    });
    expect(blocked.status).toBe('PLATFORM_QUOTA_EXCEEDED');

    // Company BYOK key bypasses platform daily quota completely
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({
        competitorRadar: {
          secrets: { serperApiKey: encryptField('tenant-own-serper-key') },
        },
      }),
    });

    const byokRes = await intel.checkGoogleMapsCompetitor('co-quota', {
      query: 'Clara Egypt',
      location: 'القاهرة',
      forceRefresh: true,
    });
    expect(byokRes.status).toBe('SYNCED');
    expect(byokRes.keySource).toBe('company_byok');
  });

  it('syncInstagramCompetitor caches strictly per-company (no cross-tenant cache leak)', async () => {
    instagramGraphService.resolveInstagramTarget.mockResolvedValue({
      igId: 'ig-1',
      pageAccessToken: 'tok-1',
    });
    axios.get.mockResolvedValue({
      data: {
        business_discovery: {
          id: 'target-ig',
          username: 'ellenstores',
          name: 'Ellen Stores',
          followers_count: 50000,
          media: { data: [] },
        },
      },
    });

    await intel.syncInstagramCompetitor('tenant-A', { username: 'ellenstores' });
    const cachedA = await intel.syncInstagramCompetitor('tenant-A', { username: 'ellenstores' });
    expect(cachedA.cached).toBe(true);
    expect(axios.get).toHaveBeenCalledTimes(1);

    // tenant-B must NOT read tenant-A's Instagram cache
    const resB = await intel.syncInstagramCompetitor('tenant-B', { username: 'ellenstores' });
    expect(resB.cached).toBeUndefined();
    expect(axios.get).toHaveBeenCalledTimes(2);
  });

  it('syncMetaAdLibrary falls back to SearchApi for Egypt (non-EU) commercial ads and caches 24h', async () => {
    process.env.SEARCHAPI_API_KEY = 'platform-searchapi-key';
    mockPrisma.competitor.findFirst.mockResolvedValue({
      id: 'comp-eg',
      companyId: 'co-eg',
      name: 'Ellen Stores',
      metadata: {},
      socialProfiles: [],
      ads: [],
    });
    mockPrisma.competitor.update.mockResolvedValue({});
    mockPrisma.competitorAd.create.mockResolvedValue({});

    axios.get.mockResolvedValueOnce({
      data: {
        ads: [{
          ad_archive_id: 'ad-eg-101',
          page_id: '11223344',
          page_name: 'Ellen Stores',
          is_active: true,
          snapshot: {
            title: 'خصم الصيف 30%',
            body: { text: 'شوزات جلد طبيعي بشحن مجاني لكل مصر' },
          },
        }],
      },
    });

    const res = await competitorAdService.syncMetaAdLibrary('co-eg', 'comp-eg', {
      countries: ['EG'],
    });
    expect(res.success).toBe(true);
    expect(res.source).toContain('SearchApi Meta Ad Library');
    expect(res.totalFetched).toBe(1);
    expect(res.activeCount).toBe(1);
    expect(res.newAdsCount).toBe(1);
  });

  describe('an ad that is no longer in the library (Egypt)', () => {
    const syncTarget = JSON.stringify([['EG'], [], 'ellen stores']);
    const savedAd = (id, metadata) => ({ id: `db-${id}`, adId: id, status: 'active', headline: id, copy: '', metadata });
    const runningAd = { ad_archive_id: 'ad-running', page_id: '1', is_active: true, start_date: '2026-12-01T08:00:00Z', end_date: '2026-12-26T08:00:00Z' };

    const sync = async (body, { gone = { syncTarget, missingSince: '2026-12-25T09:00:00.000Z' }, keepCache = false } = {}) => {
      if (!keepCache) mockCache.clear();
      process.env.SEARCHAPI_API_KEY = 'platform-searchapi-key';
      mockPrisma.competitorAd.update.mockClear();
      mockPrisma.competitorAd.update.mockResolvedValue({});
      mockPrisma.competitorAd.create.mockResolvedValue({});
      mockPrisma.competitor.update.mockResolvedValue({});
      mockPrisma.competitor.findFirst.mockResolvedValue({
        id: 'comp-eg', companyId: 'co-eg', name: 'Ellen Stores', metadata: {}, socialProfiles: [],
        ads: [savedAd('ad-running', { syncTarget }), savedAd('ad-gone', gone), savedAd('ad-by-hand', {})],
      });
      if (!keepCache) axios.get.mockResolvedValueOnce({ data: body });
      const res = await competitorAdService.syncMetaAdLibrary('co-eg', 'comp-eg', { adActiveStatus: 'ACTIVE', limit: 1 });
      const saved = Object.fromEntries(mockPrisma.competitorAd.update.mock.calls.map(([c]) => [c.where.id, c.data]));
      return { res, saved };
    };

    it('is recorded as stopped the second time it is missing, while a running ad with an end date stays active', async () => {
      const first = await sync({ ads: [runningAd] }, { gone: { syncTarget } });
      const missingSince = first.saved['db-ad-gone'].metadata.missingSince;
      expect(missingSince).toBeTruthy();
      expect(first.saved['db-ad-gone'].status).toBeUndefined();
      expect(first.res.stoppedAdsCount).toBe(0);

      const sameCachedAnswer = await sync(null, { gone: { syncTarget, missingSince }, keepCache: true });
      expect(sameCachedAnswer.res.stoppedAdsCount).toBe(0);

      const { res, saved } = await sync({ ads: [runningAd] });
      expect(saved['db-ad-running'].status).toBe('active');
      expect(saved['db-ad-running'].metadata.missingSince).toBeNull();
      expect(saved['db-ad-gone'].status).toBe('inactive');
      expect(saved['db-ad-by-hand']).toBeUndefined();
      expect(res.stoppedAds).toEqual([{ adId: 'ad-gone', headline: 'ad-gone', stoppedAt: '2026-12-25T09:00:00.000Z' }]);
      expect(res.activeCount).toBe(1);
      expect(axios.get.mock.calls.at(-1)[1].params.active_status).toBe('all');
    });

    it.each([
      ['more pages exist', { ads: [runningAd], pagination: { next_page_token: 'next' } }],
      ['the provider sent no list', { error: 'temporary problem' }],
    ])('is left alone when %s', async (_, body) => {
      const { res, saved } = await sync(body);
      expect(saved['db-ad-gone']).toBeUndefined();
      expect(res.stoppedAdsCount).toBe(0);
    });
  });
});
