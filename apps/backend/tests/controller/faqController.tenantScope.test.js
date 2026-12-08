const mockFindMany = jest.fn();

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({
    faq: {
      findMany: mockFindMany,
    },
  })),
}));

jest.mock('../../services/aiServiceAdminClient', () => ({
  embedKnowledgeItem: jest.fn().mockResolvedValue(null),
  deleteKnowledgeEmbeddingItem: jest.fn().mockResolvedValue(null),
}));

const { getFAQs, getFAQCategories } = require('../../controller/faqController');

const createResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('faqController tenant scoping (PUBLIC-FAQ-TENANT-LEAK-1)', () => {
  beforeEach(() => {
    mockFindMany.mockReset();
  });

  describe('getFAQs', () => {
    test('returns empty without querying DB for unauthenticated visitor without companyId', async () => {
      const req = { query: {} };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFindMany).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: [],
        items: [],
        faqs: {},
        total: 0,
      });
    });

    test('returns empty without querying DB for unauthenticated visitor passing ?companyId=<tenant>', async () => {
      const req = {
        query: { companyId: 'cmvgsn2wg01mfjux20yv27uqv' },
      };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFindMany).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: [],
        items: [],
        faqs: {},
        total: 0,
      });
    });

    test('returns empty without querying DB when req.user has no valid companyId', async () => {
      const req = {
        user: { id: 'user-1', companyId: '   ' },
        query: { companyId: 'cmvgsn2wg01mfjux20yv27uqv' },
      };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFindMany).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: [],
        items: [],
        faqs: {},
        total: 0,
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
      mockFindMany.mockResolvedValueOnce([sampleFaq]);

      const req = {
        user: { id: 'user-x', companyId: 'company-X' },
        query: {},
      };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFindMany).toHaveBeenCalledTimes(1);
      expect(mockFindMany).toHaveBeenCalledWith({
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

    test('ignores req.query.companyId=Y and queries with req.user.companyId=X', async () => {
      mockFindMany.mockResolvedValueOnce([]);

      const req = {
        user: { id: 'user-x', companyId: 'company-X' },
        query: { companyId: 'company-Y', category: 'billing' },
      };
      const res = createResponse();

      await getFAQs(req, res);

      expect(mockFindMany).toHaveBeenCalledTimes(1);
      expect(mockFindMany).toHaveBeenCalledWith({
        where: {
          companyId: 'company-X',
          isActive: true,
          category: 'billing',
        },
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
      });
    });
  });

  describe('getFAQCategories', () => {
    test('returns empty without querying DB for unauthenticated visitor without companyId', async () => {
      const req = { query: {} };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFindMany).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        categories: [],
      });
    });

    test('returns empty without querying DB for unauthenticated visitor passing ?companyId=<tenant>', async () => {
      const req = {
        query: { companyId: 'cmvgsn2wg01mfjux20yv27uqv' },
      };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFindMany).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        categories: [],
      });
    });

    test('returns empty without querying DB when req.user has no valid companyId', async () => {
      const req = {
        user: { id: 'user-1', companyId: '' },
        query: { companyId: 'cmvgsn2wg01mfjux20yv27uqv' },
      };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFindMany).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        categories: [],
      });
    });

    test('scopes category query strictly to req.user.companyId for authenticated tenant X', async () => {
      mockFindMany.mockResolvedValueOnce([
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

      expect(mockFindMany).toHaveBeenCalledTimes(1);
      expect(mockFindMany).toHaveBeenCalledWith({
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
      mockFindMany.mockResolvedValueOnce([{ category: 'general' }]);

      const req = {
        user: { id: 'user-x', companyId: 'company-X' },
        query: { companyId: 'company-Y' },
      };
      const res = createResponse();

      await getFAQCategories(req, res);

      expect(mockFindMany).toHaveBeenCalledTimes(1);
      expect(mockFindMany).toHaveBeenCalledWith({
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
});
