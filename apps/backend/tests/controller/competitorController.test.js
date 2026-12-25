const mockPrisma = {
  competitor: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn(), count: jest.fn() },
  competitorProduct: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), count: jest.fn() },
  competitorAd: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
  competitorReport: { findMany: jest.fn(), count: jest.fn(), create: jest.fn() },
  competitorSocialProfile: { create: jest.fn() },
  competitorPriceHistory: { create: jest.fn(), findMany: jest.fn() },
  product: { findMany: jest.fn() },
  company: { findUnique: jest.fn(), update: jest.fn() },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn(async (operation) => operation()),
}));

jest.mock('../../services/competitorService', () => ({
  list: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  addProduct: jest.fn(),
  updateProductPrice: jest.fn(),
  listProducts: jest.fn(),
  getPriceHistory: jest.fn(),
  addAd: jest.fn(),
  listAds: jest.fn(),
  generateReport: jest.fn(),
  listReports: jest.fn(),
}));

const CompetitorService = require('../../services/competitorService');
const controller = require('../../controller/competitorController');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');

const createResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('CompetitorController', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getSharedPrismaClient.mockReturnValue(mockPrisma);
  });

  describe('list', () => {
    it('returns competitors list', async () => {
      const req = { user: { companyId: 'company-1' }, query: {} };
      const res = createResponse();
      CompetitorService.list.mockResolvedValue({ data: [], pagination: { total: 0 } });

      await controller.list(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    it('handles errors', async () => {
      const req = { user: { companyId: 'company-1' }, query: {} };
      const res = createResponse();
      CompetitorService.list.mockRejectedValue(new Error('DB error'));

      await controller.list(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('create', () => {
    it('creates competitor with name', async () => {
      const req = { user: { companyId: 'company-1' }, body: { name: 'Test Comp' } };
      const res = createResponse();
      CompetitorService.create.mockResolvedValue({ id: 'c1' });

      await controller.create(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    it('returns 400 if name is missing', async () => {
      const req = { user: { companyId: 'company-1' }, body: {} };
      const res = createResponse();

      await controller.create(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  describe('getById', () => {
    it('returns competitor', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' } };
      const res = createResponse();
      CompetitorService.getById.mockResolvedValue({ id: 'c1' });

      await controller.getById(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    it('returns 404 if not found', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'nonexistent' } };
      const res = createResponse();
      CompetitorService.getById.mockResolvedValue(null);

      await controller.getById(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('update', () => {
    it('updates competitor', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, body: { name: 'Updated' } };
      const res = createResponse();
      CompetitorService.update.mockResolvedValue({ id: 'c1' });

      await controller.update(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
  });

  describe('remove', () => {
    it('deletes competitor', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' } };
      const res = createResponse();
      CompetitorService.remove.mockResolvedValue(true);

      await controller.remove(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
  });

  describe('addProduct', () => {
    it('adds product to competitor', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, body: { name: 'Product' } };
      const res = createResponse();
      CompetitorService.addProduct.mockResolvedValue({ id: 'p1' });

      await controller.addProduct(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
    });
  });

  describe('updateProductPrice', () => {
    const request = (price) => ({ user: { companyId: 'company-1' }, params: { id: 'c1', productId: 'p1' }, body: { price } });

    it('updates the price within the company', async () => {
      const res = createResponse();
      CompetitorService.updateProductPrice.mockResolvedValue({ id: 'p1', price: 90 });

      await controller.updateProductPrice(request('90'), res);

      expect(CompetitorService.updateProductPrice).toHaveBeenCalledWith('company-1', 'p1', 90, 'EGP', undefined);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    it.each([undefined, 'abc', 0, -5])('rejects invalid price %p', async (price) => {
      const res = createResponse();
      CompetitorService.updateProductPrice.mockClear();

      await controller.updateProductPrice(request(price), res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(CompetitorService.updateProductPrice).not.toHaveBeenCalled();
    });

    it('returns 404 for a product outside the company', async () => {
      const res = createResponse();
      CompetitorService.updateProductPrice.mockResolvedValue(null);

      await controller.updateProductPrice(request(90), res);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('listProducts', () => {
    it('lists products', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, query: {} };
      const res = createResponse();
      CompetitorService.listProducts.mockResolvedValue({ data: [], pagination: {} });

      await controller.listProducts(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
  });

  describe('getPriceHistory', () => {
    it('returns price history', async () => {
      const req = { user: { companyId: 'company-1' }, params: { productId: 'p1' } };
      const res = createResponse();
      CompetitorService.getPriceHistory.mockResolvedValue([{ price: 100 }]);

      await controller.getPriceHistory(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
  });

  describe('addAd', () => {
    it('adds ad to competitor', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, body: { headline: 'Ad' } };
      const res = createResponse();
      CompetitorService.addAd.mockResolvedValue({ id: 'a1' });

      await controller.addAd(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
    });
  });

  describe('listAds', () => {
    it('lists ads', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, query: {} };
      const res = createResponse();
      CompetitorService.listAds.mockResolvedValue({ data: [], pagination: {} });

      await controller.listAds(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
  });

  describe('generateReport', () => {
    it('generates report', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, body: { type: 'weekly' } };
      const res = createResponse();
      CompetitorService.generateReport.mockResolvedValue({ id: 'r1' });

      await controller.generateReport(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
    });
  });

  describe('listReports', () => {
    it('lists reports', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, query: {} };
      const res = createResponse();
      CompetitorService.listReports.mockResolvedValue({ data: [], pagination: {} });

      await controller.listReports(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
  });

  describe('summary', () => {
    it('returns competitor summary', async () => {
      mockPrisma.competitor.count.mockResolvedValueOnce(5);
      mockPrisma.competitor.count.mockResolvedValueOnce(3);
      mockPrisma.competitorProduct.count.mockResolvedValueOnce(20);
      mockPrisma.competitorAd.count.mockResolvedValueOnce(15);
      mockPrisma.competitorReport.findMany.mockResolvedValueOnce([]);

      const req = { user: { companyId: 'company-1' } };
      const res = createResponse();

      await controller.summary(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
      expect(mockPrisma.competitor.count).toHaveBeenCalledTimes(2);
    });
  });

  describe('priceCompare', () => {
    it('returns price comparison with params.id (standard route param)', async () => {
      CompetitorService.getById.mockResolvedValue({ id: 'c1', name: 'Comp' });
      mockPrisma.competitorProduct.findMany.mockResolvedValue([{ id: 'p1', name: 'Prod', price: 100, sku: 'SKU1', currency: 'EGP' }]);
      mockPrisma.product.findMany.mockResolvedValue([{ id: 'yp1', name: 'My Prod', price: 90, sku: 'MY-SKU1' }]);

      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' } };
      const res = createResponse();

      await controller.priceCompare(req, res);

      expect(CompetitorService.getById).toHaveBeenCalledWith('company-1', 'c1');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    it('returns price comparison with params.competitorId', async () => {
      CompetitorService.getById.mockResolvedValue({ id: 'c1', name: 'Comp' });
      mockPrisma.competitorProduct.findMany.mockResolvedValue([{ id: 'p1', name: 'Prod', price: 100, sku: 'SKU1', currency: 'EGP' }]);
      mockPrisma.product.findMany.mockResolvedValue([{ id: 'yp1', name: 'My Prod', price: 90, sku: 'MY-SKU1' }]);

      const req = { user: { companyId: 'company-1' }, params: { competitorId: 'c1' } };
      const res = createResponse();

      await controller.priceCompare(req, res);

      expect(CompetitorService.getById).toHaveBeenCalledWith('company-1', 'c1');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    it('returns 404 if competitor not found', async () => {
      CompetitorService.getById.mockResolvedValue(null);
      const req = { user: { companyId: 'company-1' }, params: { id: 'nonexistent' } };
      const res = createResponse();

      await controller.priceCompare(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('getBattlecard', () => {
    it('returns battlecard with params.id (standard route param)', async () => {
      mockPrisma.competitor.findFirst.mockResolvedValue({
        id: 'c1',
        name: 'Target Comp',
        platform: 'CUSTOM',
        url: 'https://example.com',
        status: 'NEW',
        _count: { products: 2, ads: 1 },
      });
      mockPrisma.product.findMany.mockResolvedValue([]);
      mockPrisma.competitorReport.findMany.mockResolvedValue([]);
      mockPrisma.competitorProduct.findMany.mockResolvedValue([]);

      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, query: {} };
      const res = createResponse();

      await controller.getBattlecard(req, res);

      expect(mockPrisma.competitor.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'c1', companyId: 'company-1' } })
      );
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            competitor: expect.objectContaining({ id: 'c1', name: 'Target Comp' }),
          }),
        })
      );
    });

    it('returns 404 if competitor not found for battlecard', async () => {
      mockPrisma.competitor.findFirst.mockResolvedValue(null);
      mockPrisma.product.findMany.mockResolvedValue([]);
      mockPrisma.competitorReport.findMany.mockResolvedValue([]);

      const req = { user: { companyId: 'company-1' }, params: { id: 'nonexistent' }, query: {} };
      const res = createResponse();

      await controller.getBattlecard(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('updateStatus', () => {
    it('updates competitor status successfully', async () => {
      mockPrisma.competitor.findFirst.mockResolvedValue({ id: 'c1', companyId: 'company-1' });
      mockPrisma.competitor.update.mockResolvedValue({ id: 'c1', status: 'FOLLOWING' });

      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, body: { status: 'FOLLOWING' } };
      const res = createResponse();

      await controller.updateStatus(req, res);

      expect(mockPrisma.competitor.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'c1' }, data: { status: 'FOLLOWING' } })
      );
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    it('rejects invalid status values', async () => {
      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, body: { status: 'INVALID' } };
      const res = createResponse();

      await controller.updateStatus(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, error: expect.any(String) }));
    });

    it('returns 404 if competitor not found', async () => {
      mockPrisma.competitor.findFirst.mockResolvedValue(null);

      const req = { user: { companyId: 'company-1' }, params: { id: 'nonexistent' }, body: { status: 'NEW' } };
      const res = createResponse();

      await controller.updateStatus(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('getAllReports', () => {
    it('returns all reports across competitors', async () => {
      mockPrisma.competitorReport.findMany.mockResolvedValue([]);
      mockPrisma.competitorReport.count.mockResolvedValue(0);

      const req = { user: { companyId: 'company-1' } };
      const res = createResponse();

      await controller.getAllReports(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
  });

  describe('autoDiscover (Smart Radar & Exclusion Engine)', () => {
    it('excludes own company products, company name, and already tracked competitors, and returns rationale and source', async () => {
      mockPrisma.company.findUnique.mockResolvedValue({
        id: 'company-1',
        name: 'MaxP Online',
        businessSpecialty: { slug: 'software', nameAr: 'برمجيات وحلول رقمية' },
      });
      mockPrisma.product.findMany.mockResolvedValue([
        { id: 'p1', name: 'كورس MaxP الاحترافي', sku: 'MX-COURSE', category: 'software' },
        { id: 'p2', name: 'نظام إدارة المخزون', sku: 'MX-INV', category: 'software' },
      ]);
      mockPrisma.competitor.findMany.mockResolvedValue([
        { name: 'أودو (Odoo)', url: 'https://www.odoo.com', slug: 'odoo' },
      ]);

      const req = { user: { companyId: 'company-1' }, query: { maxResults: '5' } };
      const res = createResponse();

      await controller.autoDiscover(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          discovered: expect.any(Array),
        }),
      }));

      const callArgs = res.json.mock.calls[0][0];
      const discovered = callArgs.data.discovered;

      // 1. Must NOT suggest own company ("MaxP Online")
      expect(discovered.some(d => d.suggestedName.toLowerCase().includes('maxp'))).toBe(false);

      // 2. Must NOT suggest own product ("كورس MaxP الاحترافي")
      expect(discovered.some(d => d.suggestedName === 'كورس MaxP الاحترافي')).toBe(false);

      // 3. Must NOT re-suggest already tracked competitor ("أودو (Odoo)")
      expect(discovered.some(d => d.suggestedName.includes('Odoo'))).toBe(false);

      // 4. Must suggest valid ecosystem competitors with source, reason, and matchedProducts
      expect(discovered.length).toBeGreaterThan(0);
      const first = discovered[0];
      expect(first).toHaveProperty('suggestedName');
      expect(first).toHaveProperty('source');
      expect(first).toHaveProperty('reason');
      expect(first).toHaveProperty('matchedProducts');
      expect(first.source.length).toBeGreaterThan(0);
      expect(first.reason.length).toBeGreaterThan(0);
    });

    it('matches fashion specialty when company businessSpecialty is fashion', async () => {
      mockPrisma.company.findUnique.mockResolvedValue({
        id: 'company-fashion',
        name: 'My Fashion Brand',
        businessSpecialty: { slug: 'fashion', nameAr: 'ملابس وأزياء' },
      });
      mockPrisma.product.findMany.mockResolvedValue([
        { id: 'pf1', name: 'قميص أكسفورد أزرق', sku: 'FASH-01', category: 'fashion' },
      ]);
      mockPrisma.competitor.findMany.mockResolvedValue([]);

      const req = { user: { companyId: 'company-fashion' }, query: { maxResults: '3' } };
      const res = createResponse();

      await controller.autoDiscover(req, res);

      const discovered = res.json.mock.calls[0][0].data.discovered;
      expect(discovered.length).toBeGreaterThan(0);
      // Fashion competitors like Town Team or Dalydress should be recommended
      const hasFashionComp = discovered.some(d => d.suggestedName.includes('Town Team') || d.suggestedName.includes('تاون تيم') || d.suggestedName.includes('دالي دريس'));
      expect(hasFashionComp).toBe(true);
    });

    it('accepts category query hint without passing invalid string category filter to prisma.product.findMany', async () => {
      mockPrisma.company.findUnique.mockResolvedValue({
        id: 'company-academy',
        name: 'CodeTreps',
        businessSpecialty: null,
      });
      mockPrisma.product.findMany.mockResolvedValue([
        { id: 'pa1', name: 'كورس برمجة أطفال', sku: 'CODE-1' },
      ]);
      mockPrisma.competitor.findMany.mockResolvedValue([]);

      const req = { user: { companyId: 'company-academy' }, query: { category: 'academy', maxResults: '5' } };
      const res = createResponse();

      await controller.autoDiscover(req, res);

      const findManyArg = mockPrisma.product.findMany.mock.calls.at(-1)[0];
      expect(findManyArg.where).not.toHaveProperty('category');
      expect(findManyArg.select).not.toHaveProperty('category');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          discovered: expect.arrayContaining([
            expect.objectContaining({ suggestedName: expect.stringContaining('Almentor') }),
          ]),
        }),
      }));
    });
  });

  describe('structuredPricing in getBattlecard', () => {
    it('returns structuredPricing in battlecard competitor data', async () => {
      mockPrisma.competitor.findFirst.mockResolvedValue({
        id: 'c1',
        name: 'Salla',
        platform: 'salla',
        url: 'https://salla.com',
        status: 'FOLLOWING',
        monthlyPrice: 500,
        yearlyPrice: 5000,
        pricingNotes: 'باقة المتاجر المحترفة',
        metadata: {
          structuredPricing: {
            price: 500,
            currency: 'SAR',
            cycle: 'monthly',
            monthlyPrice: 500,
            yearlyPrice: 5000,
            notes: 'باقة المتاجر المحترفة',
          },
        },
        _count: { products: 10, ads: 5 },
      });
      mockPrisma.product.findMany.mockResolvedValue([]);
      mockPrisma.competitorReport.findMany.mockResolvedValue([]);
      mockPrisma.competitorProduct.findMany.mockResolvedValue([]);

      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, query: {} };
      const res = createResponse();

      await controller.getBattlecard(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          competitor: expect.objectContaining({
            id: 'c1',
            structuredPricing: expect.objectContaining({
              price: 500,
              currency: 'SAR',
              cycle: 'monthly',
            }),
          }),
        }),
      }));
    });
  });

  describe('Phase 1 radar settings, timeline, and comment sentiment', () => {
    it('saves encrypted BYOK settings and redacts secrets on read', async () => {
      const prevKey = process.env.DATA_ENCRYPTION_KEY;
      process.env.DATA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef';
      try {
        mockPrisma.company.findUnique.mockResolvedValue({ settings: JSON.stringify({ theme: 'dark' }) });
        mockPrisma.company.update.mockResolvedValue({});

        const req = {
          user: { companyId: 'company-1' },
          body: {
            keyMode: 'own',
            priceChangeThreshold: 15,
            whatsappAlerts: true,
            youtubeApiKey: 'AIzaSyTestSecretKey123',
            enabledChannels: { youtube: true, instagram: true, telegram: false },
          },
        };
        const res = createResponse();
        await controller.updateSettings(req, res);

        expect(mockPrisma.company.update).toHaveBeenCalledTimes(1);
        const savedJson = JSON.parse(mockPrisma.company.update.mock.calls[0][0].data.settings);
        expect(savedJson.theme).toBe('dark');
        expect(savedJson.competitorRadar.secrets.youtubeApiKey).toMatch(/^enc:v1:/);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            keyMode: 'own',
            whatsappAlerts: true,
            hasYoutubeApiKey: true,
            enabledChannels: expect.objectContaining({ youtube: true, telegram: false }),
          }),
        }));
        const returnedData = res.json.mock.calls[0][0].data;
        expect(returnedData.youtubeApiKey).toBeUndefined();
        expect(returnedData.secrets).toBeUndefined();
      } finally {
        if (prevKey === undefined) delete process.env.DATA_ENCRYPTION_KEY;
        else process.env.DATA_ENCRYPTION_KEY = prevKey;
      }
    });

    it('builds unified chronological timeline from page changes, ads, and social posts', async () => {
      mockPrisma.competitor.findFirst.mockResolvedValue({
        id: 'c1',
        name: '3C Coding',
        url: 'https://3cschool.net',
        updatedAt: new Date('2026-12-25T10:00:00Z'),
        metadata: {
          tech: ['Next.js', 'Meta Pixel'],
          changes: [{ id: 'chg1', type: 'PRICE_CHANGE', title: 'تغير سعر', detectedAt: '2026-12-25T09:00:00Z' }],
        },
        ads: [{ id: 'ad1', platform: 'facebook', headline: 'خصم 20%', copy: 'سجل الآن', lastSeen: new Date('2026-12-24T10:00:00Z') }],
        reports: [],
        socialProfiles: [{
          platform: 'youtube',
          socialPosts: [{ id: 'p1', content: 'فيديو برمجة', likesCount: 50, commentsCount: 10, viewsCount: 1000, publishedAt: new Date('2026-12-23T10:00:00Z') }],
        }],
      });

      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' }, query: {} };
      const res = createResponse();
      await controller.getTimeline(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          competitorId: 'c1',
          totalEvents: 3,
          techStack: ['Next.js', 'Meta Pixel'],
        }),
      }));
    });

    it('extracts Arabic pain points and audience questions from YouTube comments', () => {
      const intel = require('../../services/competitorIntelConnectors');
      const summary = intel.summarizeCommentsSentiment([
        { text: 'الكورس كويس بس السعر غالي شوية' },
        { text: 'بكام باقة 3 شهور للأطفال؟' },
        { text: 'ممتاز جداً ومفيد للأطفال' },
      ]);
      expect(summary.totalAnalyzed).toBe(3);
      expect(summary.negativeCount).toBe(1);
      expect(summary.positiveCount).toBe(1);
      expect(summary.painPointSamples[0]).toContain('غالي');
      expect(summary.audienceQuestions[0]).toContain('بكام');
    });
  });

  describe('Phase 2 & 3 Swipe File, Creative Analysis, Geo-IP Capture, and Google Maps', () => {
    it('unwraps Meta l.facebook.com redirect URLs cleanly', () => {
      const intel = require('../../services/competitorIntelConnectors');
      const unwrapped = intel.unwrapTrackingUrl(
        'https://l.facebook.com/l.php?u=https%3A%2F%2F3cschool.net%2Fpricing&h=AT0abc'
      );
      expect(unwrapped).toBe('https://3cschool.net/pricing');
    });

    it('ingests a swipe ad with longevity calculation, angle tagging, and URL unwrapping', async () => {
      mockPrisma.competitor.findFirst.mockResolvedValue({ id: 'c1', name: '3C Coding', url: 'https://3cschool.net' });
      mockPrisma.competitorAd.findFirst.mockResolvedValue(null);
      mockPrisma.competitorAd.create.mockImplementation(async ({ data }) => ({ id: 'ad_new_1', ...data }));

      const oldStart = new Date(Date.now() - 20 * 86400000).toISOString();
      const req = {
        user: { companyId: 'company-1' },
        params: { id: 'c1' },
        body: {
          platform: 'facebook',
          headline: 'احجز حصة تجريبية مجانية لطفلك',
          copy: 'تعلم البرمجة والذكاء الاصطناعي من سن 6 سنوات',
          cta: 'احجز الآن',
          destinationUrl: 'https://l.facebook.com/l.php?u=https%3A%2F%2F3cschool.net%2Fregister',
          startedAt: oldStart,
        },
      };
      const res = createResponse();
      await controller.ingestSwipeAd(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
      const out = res.json.mock.calls[0][0];
      expect(out.success).toBe(true);
      expect(out.ad.destinationUrl).toBe('https://3cschool.net/register');
      expect(out.ad.angle).toBe('free_trial_lead');
      expect(out.ad.daysActive).toBeGreaterThanOrEqual(20);
      expect(out.ad.isWinningCandidate).toBe(true);
    });

    it('analyzes swiped ads and identifies winning candidates and hooks', async () => {
      mockPrisma.competitor.findFirst.mockResolvedValue({ id: 'c1', name: '3C Coding', url: 'https://3cschool.net' });
      const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);
      mockPrisma.competitorAd.findMany.mockResolvedValue([
        {
          id: 'a1',
          competitorId: 'c1',
          competitor: { id: 'c1', name: '3C Coding' },
          platform: 'facebook',
          headline: 'خصم 30% على اشتراك الصيف',
          copy: 'خصم 30% على باقة البرمجة',
          cta: 'سجل الآن',
          status: 'active',
          firstSeen: thirtyDaysAgo,
          lastSeen: new Date(),
          destinationUrl: 'https://3cschool.net',
          metadata: { angle: 'offer_discount', hook: 'خصم 30% على اشتراك الصيف' },
        },
      ]);

      const req = { user: { companyId: 'company-1' }, params: { id: 'c1' } };
      const res = createResponse();
      await controller.analyzeAds(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          totalAds: 1,
          winningCandidatesCount: 1,
          dominantAngle: 'offer_discount',
        }),
      }));
    });

    it('returns GOOGLE_MAPS_KEY_REQUIRED with direct Google Maps URL when no Places/Serper key is set', async () => {
      mockPrisma.company.findUnique.mockResolvedValue({ settings: null });
      const req = {
        user: { companyId: 'company-1' },
        params: {},
        body: { query: '3C Coding School', location: 'الإسكندرية' },
      };
      const res = createResponse();
      await controller.checkGoogleMaps(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        status: 'GOOGLE_MAPS_KEY_REQUIRED',
        googleMapsSearchUrl: expect.stringContaining('https://www.google.com/maps/search/'),
      }));
    });
  });
});
