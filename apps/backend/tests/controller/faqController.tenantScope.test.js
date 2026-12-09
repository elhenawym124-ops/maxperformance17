const mockFaqFindMany = jest.fn();
const mockCompanyFindFirst = jest.fn();
const mockUserFindFirst = jest.fn();

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({
    faq: {
      findMany: mockFaqFindMany,
    },
    company: {
      findFirst: mockCompanyFindFirst,
    },
    user: {
      findFirst: mockUserFindFirst,
    },
  })),
}));

jest.mock('../../services/aiServiceAdminClient', () => ({
  embedKnowledgeItem: jest.fn().mockResolvedValue(null),
  deleteKnowledgeEmbeddingItem: jest.fn().mockResolvedValue(null),
}));

const {
  getFAQs,
  getFAQCategories,
  _resetPlatformCompanyCache,
} = require('../../controller/faqController');
const { PLATFORM_FAQ_CONTENT } = require('../../prisma/seeds/platformFaqContent');

const createResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

const PLATFORM_ENV_KEYS = [
  'PLATFORM_COMPANY_ID',
  'OPERATOR_COMPANY_ID',
  'WHATSAPP_PLATFORM_SENDER_COMPANY_ID',
  'PLATFORM_COMPANY_SLUG',
  'OPERATOR_COMPANY_SLUG',
  'WHATSAPP_PLATFORM_SENDER_COMPANY_SLUG',
  'MAIN_DOMAIN',
];

describe('faqController tenant scoping & public platform FAQ (PUBLIC-FAQ-EMPTY-1)', () => {
  const originalEnv = {};

  beforeEach(() => {
    mockFaqFindMany.mockReset();
    mockCompanyFindFirst.mockReset();
    mockUserFindFirst.mockReset();
    _resetPlatformCompanyCache();
    for (const key of PLATFORM_ENV_KEYS) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of PLATFORM_ENV_KEYS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  describe('getFAQs', () => {
    test('returns empty without querying DB for unauthenticated visitor passing ?companyId=<tenant>', async () => {
      const req = {
        query: { companyId: 'cmvgsn2wg01mfjux20yv27uqv' },
      };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFaqFindMany).not.toHaveBeenCalled();
      expect(mockCompanyFindFirst).not.toHaveBeenCalled();
      expect(mockUserFindFirst).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: [],
        items: [],
        faqs: {},
        total: 0,
      });
    });

    test('returns empty without querying DB for unauthenticated visitor passing empty ?companyId=', async () => {
      const req = {
        query: { companyId: '' },
      };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFaqFindMany).not.toHaveBeenCalled();
      expect(mockCompanyFindFirst).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: [],
        items: [],
        faqs: {},
        total: 0,
      });
    });

    test('returns empty without querying DB when req.user has blank companyId and ?companyId=<tenant> is passed', async () => {
      const req = {
        user: { id: 'user-1', companyId: '   ' },
        query: { companyId: 'cmvgsn2wg01mfjux20yv27uqv' },
      };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFaqFindMany).not.toHaveBeenCalled();
      expect(mockCompanyFindFirst).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: [],
        items: [],
        faqs: {},
        total: 0,
      });
    });

    test('serves platform DB FAQs to anonymous visitor without ?companyId= when platform company resolves', async () => {
      process.env.PLATFORM_COMPANY_ID = 'platform-co-1';
      mockCompanyFindFirst.mockResolvedValueOnce({ id: 'platform-co-1' });
      mockFaqFindMany.mockResolvedValueOnce([
        {
          id: 'db-platform-faq-1',
          question: 'كيف أبدأ مع MaxP؟',
          answer: 'أنشئ حساب شركتك من الصفحة الرئيسية.',
          category: 'general',
          tags: '["بداية"]',
          order: 1,
          helpful: 3,
          notHelpful: 0,
          isActive: true,
          version: 1,
          createdAt: new Date('2026-12-01T00:00:00.000Z'),
          updatedAt: new Date('2026-12-01T00:00:00.000Z'),
        },
      ]);

      const req = { query: { includeInactive: 'true' } };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFaqFindMany).toHaveBeenCalledTimes(1);
      expect(mockFaqFindMany).toHaveBeenCalledWith({
        where: {
          companyId: 'platform-co-1',
          isActive: true,
        },
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
      });

      const payload = res.json.mock.calls[0][0];
      expect(payload.success).toBe(true);
      expect(payload.total).toBe(1);
      expect(payload.data[0].id).toBe('db-platform-faq-1');
      expect(payload.items).toHaveLength(1);
      expect(payload.faqs.general).toHaveLength(1);
    });

    test('falls back to static platform FAQ content when no platform company can be resolved', async () => {
      mockCompanyFindFirst.mockResolvedValue(null);
      mockUserFindFirst.mockResolvedValue(null);

      const req = { query: {} };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFaqFindMany).not.toHaveBeenCalled();
      const payload = res.json.mock.calls[0][0];
      expect(payload.success).toBe(true);
      expect(payload.total).toBe(PLATFORM_FAQ_CONTENT.length);
      expect(payload.total).toBeGreaterThanOrEqual(8);
      expect(payload.total).toBeLessThanOrEqual(12);
      expect(payload.data).toHaveLength(payload.total);
      expect(payload.items).toHaveLength(payload.total);
      expect(Object.keys(payload.faqs).length).toBeGreaterThanOrEqual(1);
      expect(payload.data.every((item) => /^platform-faq-\d{2}$/.test(item.id))).toBe(true);
    });

    test('falls back to static platform FAQ content when platform company exists but has zero active FAQs', async () => {
      process.env.OPERATOR_COMPANY_SLUG = 'maxp-operator';
      mockCompanyFindFirst.mockResolvedValueOnce({ id: 'platform-co-empty' });
      mockFaqFindMany.mockResolvedValueOnce([]);

      const req = { query: {} };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFaqFindMany).toHaveBeenCalledWith({
        where: {
          companyId: 'platform-co-empty',
          isActive: true,
        },
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
      });

      const payload = res.json.mock.calls[0][0];
      expect(payload.success).toBe(true);
      expect(payload.total).toBe(PLATFORM_FAQ_CONTENT.length);
      expect(payload.data[0].id).toBe('platform-faq-01');
    });

    test('applies category and search filters to static platform FAQ fallback', async () => {
      mockCompanyFindFirst.mockResolvedValue(null);
      mockUserFindFirst.mockResolvedValue(null);

      const resByCategory = createResponse();
      await getFAQs({ query: { category: 'whatsapp' } }, resByCategory);
      const catPayload = resByCategory.json.mock.calls[0][0];
      expect(catPayload.total).toBeGreaterThanOrEqual(1);
      expect(catPayload.data.every((item) => item.category === 'whatsapp')).toBe(true);

      const resBySearch = createResponse();
      await getFAQs({ query: { search: 'الشحن' } }, resBySearch);
      const searchPayload = resBySearch.json.mock.calls[0][0];
      expect(searchPayload.total).toBeGreaterThanOrEqual(1);
      expect(
        searchPayload.data.every(
          (item) => item.question.includes('الشحن') || item.answer.includes('الشحن')
        )
      ).toBe(true);

      const resNoMatch = createResponse();
      await getFAQs({ query: { search: 'كلمة-غير-موجودة-اطلاقا' } }, resNoMatch);
      expect(resNoMatch.json).toHaveBeenCalledWith({
        success: true,
        data: [],
        items: [],
        faqs: {},
        total: 0,
      });
    });

    test('caches resolved platform company ID for subsequent anonymous requests', async () => {
      mockCompanyFindFirst
        .mockResolvedValueOnce(null) // settings marker
        .mockResolvedValueOnce({ id: 'platform-domain-co' }); // customDomain
      mockFaqFindMany.mockResolvedValue([]);

      await getFAQs({ query: {} }, createResponse());
      await getFAQs({ query: {} }, createResponse());

      expect(mockCompanyFindFirst).toHaveBeenCalledTimes(2);
      expect(mockFaqFindMany).toHaveBeenCalledTimes(2);
      expect(mockFaqFindMany).toHaveBeenNthCalledWith(2, {
        where: { companyId: 'platform-domain-co', isActive: true },
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
      });
    });

    test('scopes query strictly to req.user.companyId for authenticated tenant X', async () => {
      const sampleFaq = {
        id: 'faq-1',
        question: 'Q1',
        answer: 'A1',
        category: 'general',
        tags: '["tag1"]',
        order: 1,
        helpful: 2,
        notHelpful: 0,
        isActive: true,
        version: 1,
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
        updatedAt: new Date('2026-12-01T00:00:00.000Z'),
      };
      mockFaqFindMany.mockResolvedValueOnce([sampleFaq]);

      const req = {
        user: { id: 'user-x', companyId: 'company-X' },
        query: {},
      };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFaqFindMany).toHaveBeenCalledTimes(1);
      expect(mockFaqFindMany).toHaveBeenCalledWith({
        where: {
          companyId: 'company-X',
          isActive: true,
        },
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
      });

      const payload = res.json.mock.calls[0][0];
      expect(payload.success).toBe(true);
      expect(payload.total).toBe(1);
      expect(payload.data).toHaveLength(1);
      expect(payload.items).toHaveLength(1);
      expect(payload.faqs.general).toHaveLength(1);
      expect(payload.data[0].question).toBe('Q1');
    });

    test('preserves includeInactive=true and ignores req.query.companyId=Y for authenticated tenant X', async () => {
      mockFaqFindMany.mockResolvedValueOnce([]);

      const req = {
        user: { id: 'user-x', companyId: 'company-X' },
        query: { companyId: 'company-Y', category: 'billing', includeInactive: 'true' },
      };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFaqFindMany).toHaveBeenCalledTimes(1);
      expect(mockFaqFindMany).toHaveBeenCalledWith({
        where: {
          companyId: 'company-X',
          category: 'billing',
        },
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
      });
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: [],
        items: [],
        faqs: {},
        total: 0,
      });
    });
  });

  describe('getFAQCategories', () => {
    test('returns empty without querying DB for unauthenticated visitor passing ?companyId=<tenant>', async () => {
      const req = {
        query: { companyId: 'cmvgsn2wg01mfjux20yv27uqv' },
      };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFaqFindMany).not.toHaveBeenCalled();
      expect(mockCompanyFindFirst).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        categories: [],
      });
    });

    test('returns empty without querying DB when req.user has blank companyId and ?companyId=<tenant> is passed', async () => {
      const req = {
        user: { id: 'user-1', companyId: '' },
        query: { companyId: 'cmvgsn2wg01mfjux20yv27uqv' },
      };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFaqFindMany).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        categories: [],
      });
    });

    test('returns platform DB categories for anonymous visitor without ?companyId=', async () => {
      mockCompanyFindFirst.mockResolvedValueOnce({ id: 'platform-settings-co' });
      mockFaqFindMany.mockResolvedValueOnce([
        { category: 'whatsapp' },
        { category: 'billing' },
        { category: 'whatsapp' },
      ]);

      const req = { query: {} };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFaqFindMany).toHaveBeenCalledWith({
        where: {
          isActive: true,
          companyId: 'platform-settings-co',
        },
        select: { category: true },
      });
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        categories: [
          { category: 'billing', count: 1 },
          { category: 'whatsapp', count: 2 },
        ],
      });
    });

    test('falls back to static platform FAQ categories when no platform company resolves', async () => {
      mockCompanyFindFirst.mockResolvedValue(null);
      mockUserFindFirst.mockResolvedValue(null);

      const req = { query: {} };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFaqFindMany).not.toHaveBeenCalled();
      const payload = res.json.mock.calls[0][0];
      expect(payload.success).toBe(true);
      expect(payload.categories.length).toBeGreaterThanOrEqual(1);
      const totalFromCategories = payload.categories.reduce((sum, entry) => sum + entry.count, 0);
      expect(totalFromCategories).toBe(PLATFORM_FAQ_CONTENT.length);
    });

    test('scopes category query strictly to req.user.companyId for authenticated tenant X', async () => {
      mockFaqFindMany.mockResolvedValueOnce([
        { category: 'general' },
        { category: 'billing' },
        { category: 'general' },
      ]);

      const req = {
        user: { id: 'user-x', companyId: 'company-X' },
        query: {},
      };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFaqFindMany).toHaveBeenCalledTimes(1);
      expect(mockFaqFindMany).toHaveBeenCalledWith({
        where: {
          isActive: true,
          companyId: 'company-X',
        },
        select: { category: true },
      });
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        categories: [
          { category: 'billing', count: 1 },
          { category: 'general', count: 2 },
        ],
      });
    });

    test('ignores req.query.companyId=Y and queries categories with req.user.companyId=X', async () => {
      mockFaqFindMany.mockResolvedValueOnce([{ category: 'general' }]);

      const req = {
        user: { id: 'user-x', companyId: 'company-X' },
        query: { companyId: 'company-Y' },
      };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFaqFindMany).toHaveBeenCalledTimes(1);
      expect(mockFaqFindMany).toHaveBeenCalledWith({
        where: {
          isActive: true,
          companyId: 'company-X',
        },
        select: { category: true },
      });
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        categories: [{ category: 'general', count: 1 }],
      });
    });
  });

  describe('PLATFORM_FAQ_CONTENT contract', () => {
    test('contains 8-12 Arabic platform entries with fixed IDs and zero prices/numbers', () => {
      expect(PLATFORM_FAQ_CONTENT.length).toBeGreaterThanOrEqual(8);
      expect(PLATFORM_FAQ_CONTENT.length).toBeLessThanOrEqual(12);

      PLATFORM_FAQ_CONTENT.forEach((item, idx) => {
        const expectedId = `platform-faq-${String(idx + 1).padStart(2, '0')}`;
        expect(item.id).toBe(expectedId);
        expect(item.isActive).toBe(true);
        expect(item.question).not.toMatch(/\d/);
        expect(item.answer).not.toMatch(/\d/);
        expect(item.question).not.toContain('299');
        expect(item.answer).not.toContain('299');
      });
    });
  });
});
