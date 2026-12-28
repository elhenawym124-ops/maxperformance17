process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}));

const axios = require('axios');

// Shared mock prisma that individual describe blocks configure
const mockPrisma = {
  company: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  userCompany: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    upsert: jest.fn(),
  },
  telegramConfig: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  competitor: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  competitorAd: {
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  competitorProduct: {
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  competitorPriceHistory: {
    create: jest.fn(),
  },
  notification: {
    create: jest.fn(),
  },
  $transaction: jest.fn(async (cb) => cb(mockPrisma)),
  $queryRaw: jest.fn(),
};

jest.mock('../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (fn) => fn(),
}));

jest.mock('../services/redisCacheService', () => ({
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue(true),
}));

jest.mock('../services/competitorChangelogService', () => ({
  recordChange: jest.fn().mockResolvedValue(true),
}));

jest.mock('../utils/fieldEncryption', () => ({
  encryptField: (v) => `enc:${v}`,
  decryptField: (v) => String(v || '').replace(/^enc:/, ''),
}));

const assistantTelegramLink = require('../services/assistantTelegramLinkService');
const agencyBlueprintService = require('../services/agencyBlueprintService');
const competitorAdService = require('../services/competitorAdService');
const competitorIntelConnectors = require('../services/competitorIntelConnectors');
const changelogService = require('../services/competitorChangelogService');
const redisCacheService = require('../services/redisCacheService');

describe('Workstream 1: Agency client workspace linking & RBAC', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('rejects AI_SERVICE linking existing company when askingUserId is missing', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({ agencyData: { clients: [{ id: 'cli_1', name: 'Swan' }] } }),
      currency: 'EGP',
    });

    await expect(
      agencyBlueprintService.provisionClientWorkspace({
        agencyCompanyId: 'comp_agency',
        clientId: 'cli_1',
        userId: 'AI_SERVICE',
        userRole: 'AI_SERVICE',
        askingUserId: null,
        linkExistingCompanyId: 'comp_swan',
        prisma: mockPrisma,
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('rejects AI_SERVICE linking unrelated company where askingUserId has no role', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({ agencyData: { clients: [{ id: 'cli_1', name: 'Foreign' }] } }),
      currency: 'EGP',
    });
    mockPrisma.userCompany.findFirst
      .mockResolvedValueOnce({ role: 'OWNER' }) // agency membership OK
      .mockResolvedValueOnce(null); // target company membership MISSING

    await expect(
      agencyBlueprintService.provisionClientWorkspace({
        agencyCompanyId: 'comp_agency',
        clientId: 'cli_1',
        userId: 'AI_SERVICE',
        userRole: 'AI_SERVICE',
        askingUserId: 'usr_owner',
        linkExistingCompanyId: 'comp_other',
        prisma: mockPrisma,
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('allows AI_SERVICE linking existing company by name when askingUserId owns both', async () => {
    const initialSettings = JSON.stringify({
      agencyData: { clients: [{ id: 'cli_1', name: 'سوان', linkedCompanyId: null }] },
    });
    mockPrisma.company.findUnique.mockResolvedValue({ settings: initialSettings, currency: 'EGP' });
    mockPrisma.userCompany.findFirst.mockResolvedValue({ role: 'OWNER' });
    mockPrisma.userCompany.findMany.mockResolvedValue([
      { companyId: 'comp_swan', company: { id: 'comp_swan', name: 'Swan' } },
      { companyId: 'comp_beta', company: { id: 'comp_beta', name: 'Beta' } },
    ]);
    mockPrisma.company.update.mockResolvedValue({});

    const res = await agencyBlueprintService.provisionClientWorkspace({
      agencyCompanyId: 'comp_agency',
      clientId: 'cli_1',
      userId: 'AI_SERVICE',
      userRole: 'AI_SERVICE',
      askingUserId: 'usr_owner',
      linkExistingCompanyName: 'swan',
      prisma: mockPrisma,
    });

    expect(res.linkedCompanyId).toBe('comp_swan');
    expect(res.client.linkedCompanyId).toBe('comp_swan');
    expect(res.client.isOffPlatform).toBe(false);
  });

  test('provisions brand-new client company under AI_SERVICE using askingUserId as OWNER', async () => {
    const initialSettings = JSON.stringify({
      agencyData: { clients: [{ id: 'cli_2', name: 'Brand New Co', email: 'hello@brand.eg' }] },
    });
    mockPrisma.company.findUnique.mockResolvedValue({ settings: initialSettings, currency: 'EGP' });
    mockPrisma.userCompany.findFirst.mockResolvedValue({ role: 'OWNER' });
    mockPrisma.company.create.mockResolvedValue({ id: 'comp_new_123' });
    mockPrisma.userCompany.upsert.mockResolvedValue({});
    mockPrisma.company.update.mockResolvedValue({});

    const res = await agencyBlueprintService.provisionClientWorkspace({
      agencyCompanyId: 'comp_agency',
      clientId: 'cli_2',
      userId: 'AI_SERVICE',
      userRole: 'AI_SERVICE',
      askingUserId: 'usr_owner',
      prisma: mockPrisma,
    });

    expect(res.linkedCompanyId).toBe('comp_new_123');
    expect(mockPrisma.userCompany.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_companyId: { userId: 'usr_owner', companyId: 'comp_new_123' } },
      })
    );
  });
});

describe('Workstream 2: Assistant Telegram Owner Link', () => {
  let companySettingsStore;

  beforeEach(() => {
    jest.clearAllMocks();
    companySettingsStore = {};
    mockPrisma.company.findUnique.mockImplementation(async () => ({
      settings: JSON.stringify(companySettingsStore),
    }));
    mockPrisma.company.update.mockImplementation(async ({ data }) => {
      companySettingsStore = JSON.parse(data.settings);
      return {};
    });
  });

  test('parses deep-link and manual link payloads cleanly', () => {
    expect(assistantTelegramLink.isLinkPayload('/start link_ABCDEF2345')).toBe(true);
    expect(assistantTelegramLink.extractLinkCode('/start link_abcdef2345')).toBe('ABCDEF2345');
    expect(assistantTelegramLink.isLinkPayload('ربط المساعد ABCDEF2345')).toBe(true);
    expect(assistantTelegramLink.isLinkPayload('مرحبا')).toBe(false);
  });

  test('start fails with 409 when no active Telegram bot is configured', async () => {
    mockPrisma.telegramConfig.findFirst.mockResolvedValue(null);
    await expect(
      assistantTelegramLink.start({ userId: 'usr_1', companyId: 'comp_1', prisma: mockPrisma })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('full lifecycle: start -> confirm (one-time) -> linkedOwner -> unlink', async () => {
    mockPrisma.telegramConfig.findFirst.mockResolvedValue({
      id: 'cfg_1',
      botToken: '123:tok',
      botUsername: 'h2m_agency_bot',
      botName: 'H2m Bot',
    });
    mockPrisma.userCompany.findFirst.mockResolvedValue({ userId: 'usr_owner' });

    const started = await assistantTelegramLink.start({
      userId: 'usr_owner',
      companyId: 'comp_h2m',
      prisma: mockPrisma,
    });
    expect(started.url).toMatch(/^https:\/\/t\.me\/h2m_agency_bot\?start=link_[A-Z2-9]{10}$/);

    // Confirm with valid code
    const confirmed = await assistantTelegramLink.confirm({
      companyId: 'comp_h2m',
      configId: 'cfg_1',
      telegramId: '99887766',
      username: 'mokhtar_eg',
      text: `/start link_${started.code}`,
      prisma: mockPrisma,
    });
    expect(confirmed).toBe(true);

    // Replay with the same code must fail (one-time code)
    const replay = await assistantTelegramLink.confirm({
      companyId: 'comp_h2m',
      configId: 'cfg_1',
      telegramId: '11223344',
      text: `/start link_${started.code}`,
      prisma: mockPrisma,
    });
    expect(replay).toBe(false);

    // Linked owner resolves while OWNER membership is active
    const owner = await assistantTelegramLink.linkedOwner({
      companyId: 'comp_h2m',
      configId: 'cfg_1',
      telegramId: '99887766',
      prisma: mockPrisma,
    });
    expect(owner).toBe('usr_owner');

    // If OWNER membership revoked, linkedOwner returns null
    mockPrisma.userCompany.findFirst.mockResolvedValueOnce(null);
    const revoked = await assistantTelegramLink.linkedOwner({
      companyId: 'comp_h2m',
      configId: 'cfg_1',
      telegramId: '99887766',
      prisma: mockPrisma,
    });
    expect(revoked).toBeNull();

    // Unlink clears entry
    await assistantTelegramLink.unlink({ userId: 'usr_owner', companyId: 'comp_h2m', prisma: mockPrisma });
    const afterUnlink = await assistantTelegramLink.status({
      userId: 'usr_owner',
      companyId: 'comp_h2m',
      prisma: mockPrisma,
    });
    expect(afterUnlink.linked).toBe(false);
  });

  describe('links and codes written into company settings by hand', () => {
    const crypto = require('crypto');
    const at = { companyId: 'comp_h2m', configId: 'cfg_1', prisma: mockPrisma };
    const soon = () => new Date(Date.now() + 600_000).toISOString();
    const linkAs = async (userId, telegramId) => {
      const { code } = await assistantTelegramLink.start({ userId, companyId: 'comp_h2m', prisma: mockPrisma });
      return assistantTelegramLink.confirm({ ...at, telegramId, text: `/start link_${code}` });
    };

    beforeEach(() => {
      mockPrisma.telegramConfig.findFirst.mockResolvedValue({ id: 'cfg_1', botToken: '123:tok', botUsername: 'h2m_agency_bot' });
      mockPrisma.userCompany.findFirst.mockImplementation(async ({ where }) => ({ userId: where.userId }));
    });

    test('an unsigned link never makes someone the owner', async () => {
      companySettingsStore.assistantTelegramLinks = {
        usr_owner: { companyId: 'comp_h2m', configId: 'cfg_1', telegramId: '666', linkedAt: soon() },
      };
      expect(await assistantTelegramLink.linkedOwner({ ...at, telegramId: '666' })).toBeNull();
      expect((await assistantTelegramLink.status({ ...at, userId: 'usr_owner' })).linked).toBe(false);
    });

    test('a code the writer picked cannot be confirmed', async () => {
      companySettingsStore.assistantTelegramLinks = {
        usr_owner: { configId: 'cfg_1', codeHash: crypto.createHash('sha256').update('ABCDEF2345').digest('hex'), codeExpiresAt: soon() },
      };
      expect(await assistantTelegramLink.confirm({ ...at, telegramId: '666', text: '/start link_ABCDEF2345' })).toBe(false);
    });

    test('a real link stops counting once its account, person, bot or company changes', async () => {
      expect(await linkAs('usr_manager', '666')).toBe(true);
      const real = companySettingsStore.assistantTelegramLinks.usr_manager;
      const owner = (links, asked = {}) => {
        companySettingsStore.assistantTelegramLinks = links;
        return assistantTelegramLink.linkedOwner({ ...at, telegramId: '666', ...asked });
      };
      expect(await owner({ usr_manager: real })).toBe('usr_manager');
      expect(await owner({ usr_owner: real })).toBeNull();
      expect(await owner({ usr_manager: { ...real, telegramId: '777' } }, { telegramId: '777' })).toBeNull();
      expect(await owner({ usr_manager: { ...real, configId: null } })).toBeNull();
      expect(await owner({ usr_manager: real }, { companyId: 'comp_other' })).toBeNull();
    });

    test('a forged entry does not hide the real owner', async () => {
      expect(await linkAs('usr_owner', '555')).toBe(true);
      companySettingsStore.assistantTelegramLinks = {
        usr_fake: { configId: 'cfg_1', telegramId: '555', signature: 'x' },
        ...companySettingsStore.assistantTelegramLinks,
      };
      expect(await assistantTelegramLink.linkedOwner({ ...at, telegramId: '555' })).toBe('usr_owner');
    });
  });
});

describe('Workstream 3: TikTok Ad Library, Google Ads Transparency & Marketplace Prices', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    redisCacheService.get.mockResolvedValue(null);
    delete process.env.SEARCHAPI_API_KEY;
    delete process.env.APIFY_API_TOKEN;
  });

  test('TikTok Ad Library returns honest web fallback + Clipper when no provider key is set', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: '{}' });
    mockPrisma.competitorAd.findMany.mockResolvedValue([]);

    const res = await competitorAdService.searchLiveTikTokAdLibrary('comp_swan', {
      searchTerms: 'Deja Shoes',
      country: 'EG',
    });

    expect(res.success).toBe(true);
    expect(res.status).toBe('TIKTOK_AD_LIBRARY_PROVIDER_REQUIRED');
    expect(res.tiktokAdLibraryWebUrl).toContain('library.tiktok.com/ads?region=EG');
    expect(res.tiktokCreativeCenterUrl).toContain('ads.tiktok.com');
    expect(res.clipperDownloadUrl).toContain('maxp-competitor-clipper.zip');
  });

  test('TikTok sync persists new ads to CompetitorAd, Timeline, and Notification when BYOK SearchApi responds', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({ competitorRadar: { secrets: { searchApiKey: 'enc:test_sa_key' } } }),
    });
    mockPrisma.competitor.findFirst.mockResolvedValue({
      id: 'c_deja',
      name: 'Deja',
      metadata: {},
      ads: [],
    });
    axios.get.mockResolvedValueOnce({
      data: {
        ads: [
          {
            id: 'tt_9001',
            advertiser: 'Deja Shoes',
            title: 'عرض الصيف 50%',
            description: 'شوز حريمي طبي مريح',
            format: 'video',
            cover_image: 'https://cdn.example/cover.jpg',
            is_active: true,
          },
        ],
      },
    });
    mockPrisma.competitorAd.create.mockResolvedValue({ id: 'ad_row_1' });
    mockPrisma.competitor.update.mockResolvedValue({});
    mockPrisma.notification.create.mockResolvedValue({});

    const res = await competitorAdService.syncCompetitorTikTokAds('comp_swan', 'c_deja', { country: 'EG' });
    expect(res.success).toBe(true);
    expect(res.synced).toBe(true);
    expect(res.newAdsCount).toBe(1);
    expect(mockPrisma.competitorAd.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ platform: 'tiktok', adId: 'tt_9001' }) })
    );
    expect(changelogService.recordChange).toHaveBeenCalled();
    expect(mockPrisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ type: 'COMPETITOR_AD_ALERT' }) })
    );
  });

  test('Google Ads Transparency normalizes AR/EN brand variants and returns honest fallback when unkeyed', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: '{}' });
    mockPrisma.competitorAd.findMany.mockResolvedValue([]);

    const variants = competitorAdService.normalizeBrandVariants('سوان (Swan)', 'https://www.swan-eg.com/shoes');
    expect(variants).toEqual(expect.arrayContaining(['سوان', 'Swan', 'swan-eg.com', 'swan eg']));

    const res = await competitorAdService.searchLiveGoogleAdsTransparency('comp_swan', {
      searchTerms: 'Deja',
      domain: 'https://www.deja.shoes',
      region: 'EG',
    });
    expect(res.success).toBe(true);
    expect(res.status).toBe('GOOGLE_ADS_TRANSPARENCY_PROVIDER_REQUIRED');
    expect(res.googleAdsTransparencyUrl).toContain('adstransparency.google.com/?region=EG&domain=deja.shoes');
  });

  test('Marketplace price refuses Noon anti-bot bypass without calling axios and fetches Amazon.eg via BYOK SearchApi', async () => {
    const noonRes = await competitorIntelConnectors.fetchMarketplacePrice('comp_swan', {
      url: 'https://www.noon.com/egypt-ar/N12345678A/p/',
    });
    expect(noonRes.success).toBe(false);
    expect(noonRes.status).toBe('MARKETPLACE_ANTI_BOT_BLOCKED');
    expect(noonRes.marketplace).toBe('noon_eg');
    expect(axios.get).not.toHaveBeenCalled();

    // Amazon.eg with BYOK SearchApi returns structured EGP price
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({ competitorRadar: { secrets: { searchApiKey: 'enc:sa_key' } } }),
    });
    axios.get.mockResolvedValueOnce({
      data: {
        product: {
          title: 'Women Comfort Loafers Beige',
          buybox: { price: { value: 799, currency: 'EGP' }, availability: 'In Stock' },
          rating: 4.5,
          reviews_total: 42,
        },
      },
    });

    const amzRes = await competitorIntelConnectors.fetchMarketplacePrice('comp_swan', {
      url: 'https://www.amazon.eg/dp/B0CSWAN123',
    });
    expect(amzRes.success).toBe(true);
    expect(amzRes.products).toHaveLength(1);
    expect(amzRes.products[0]).toMatchObject({ sku: 'B0CSWAN123', price: 799, currency: 'EGP' });
  });

  test('ingestCapturedPage extracts Amazon/Noon EGP price and upserts CompetitorProduct + PriceHistory', async () => {
    mockPrisma.competitor.findFirst.mockResolvedValue({ id: 'c_amz', name: 'Amazon Competitor', metadata: {} });
    mockPrisma.competitor.update.mockResolvedValue({});
    mockPrisma.competitorProduct.findFirst.mockResolvedValue(null);
    mockPrisma.competitorProduct.create.mockResolvedValue({ id: 'cp_1' });
    mockPrisma.competitorPriceHistory.create.mockResolvedValue({});

    const res = await competitorIntelConnectors.ingestCapturedPage('comp_swan', 'c_amz', {
      url: 'https://www.amazon.eg/dp/B0TEST1234',
      title: 'حذاء حريمي جلد طبيعي : Amazon.eg',
      text: 'حذاء حريمي جلد طبيعي مريح\nالسعر: 850.00 جنيه\nمتوفر في المخزون والشحن السريع في مصر',
      source: 'chrome_extension',
    });

    expect(res.success).toBe(true);
    expect(res.capturedProduct).toMatchObject({
      name: 'حذاء حريمي جلد طبيعي',
      price: 850,
      currency: 'EGP',
      sku: 'B0TEST1234',
      created: true,
    });
    expect(mockPrisma.competitorProduct.create).toHaveBeenCalled();
    expect(mockPrisma.competitorPriceHistory.create).toHaveBeenCalled();
  });
});
