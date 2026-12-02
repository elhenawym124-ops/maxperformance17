const mockCatalogService = {
  getAllApps: jest.fn(),
  getAllBundles: jest.fn(),
  getAppBySlug: jest.fn(),
  getBundleBySlug: jest.fn()
};

const mockBusinessSpecialtyService = {
  getCompanySpecialtyAppSlugs: jest.fn()
};

const mockExecuteWithRetry = jest.fn(async (operation) => operation());
let mockPrisma;

function createPrismaMock() {
  return {
    marketplaceApp: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn()
    },
    companyApp: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn()
    },
    appBundle: {
      findUnique: jest.fn(),
      findMany: jest.fn()
    },
    $transaction: jest.fn()
  };
}

function createResponseMock() {
  return {
    statusCode: 200,
    payload: null,
    status: jest.fn(function setStatus(code) {
      this.statusCode = code;
      return this;
    }),
    json: jest.fn(function setJson(payload) {
      this.payload = payload;
      return this;
    })
  };
}

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (...args) => mockExecuteWithRetry(...args)
}));

jest.mock("../../services/catalog/marketplaceCatalogService", () => ({
  marketplaceCatalogService: mockCatalogService
}));

jest.mock("../../services/businessSpecialtyService", () => mockBusinessSpecialtyService);

const marketplaceController = require("../../controller/marketplaceController");

// MARKETPLACE-APPS-PARAM-500: invalid page/limit/search must never reach Prisma
// raw (skip/take NaN, take 0/negative) nor produce impossible pagination
// (pages: null or negative). The endpoint stays 200 with normalized values.
describe("Marketplace Controller apps params validation", () => {
  const originalCatalogSource = process.env.CATALOG_SOURCE;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma = createPrismaMock();
    process.env.CATALOG_SOURCE = "db";
    mockBusinessSpecialtyService.getCompanySpecialtyAppSlugs.mockResolvedValue({
      applied: false,
      specialty: null,
      appSlugs: []
    });
    mockPrisma.marketplaceApp.findMany.mockResolvedValue([
      {
        id: "db-app-store-basic",
        slug: "store-basic",
        name: "Store Basic",
        description: "Store app",
        category: "ECOMMERCE",
        monthlyPrice: 249,
        yearlyPrice: 2499,
        features: {},
        requiredApps: [],
        isActive: true,
        isPublic: true,
        _count: { installations: 12, reviews: 3 }
      }
    ]);
    mockPrisma.marketplaceApp.count.mockResolvedValue(144);
  });

  afterAll(() => {
    process.env.CATALOG_SOURCE = originalCatalogSource;
  });

  const invalidParams = [
    { label: "page=0", query: { page: "0" }, expectedPage: 1, expectedLimit: 20, expectedPages: 8 },
    { label: "page=-1", query: { page: "-1" }, expectedPage: 1, expectedLimit: 20, expectedPages: 8 },
    { label: "page=abc", query: { page: "abc" }, expectedPage: 1, expectedLimit: 20, expectedPages: 8 },
    { label: "limit=abc", query: { limit: "abc" }, expectedPage: 1, expectedLimit: 20, expectedPages: 8 },
    { label: "limit=0", query: { limit: "0" }, expectedPage: 1, expectedLimit: 20, expectedPages: 8 },
    { label: "limit=-5", query: { limit: "-5" }, expectedPage: 1, expectedLimit: 20, expectedPages: 8 },
    { label: "limit=150", query: { limit: "150" }, expectedPage: 1, expectedLimit: 150, expectedPages: 1 },
    { label: "limit=500", query: { limit: "500" }, expectedPage: 1, expectedLimit: 200, expectedPages: 1 }
  ];

  test.each(invalidParams)(
    "getAllApps (db) normalizes $label instead of failing",
    async ({ query, expectedPage, expectedLimit, expectedPages }) => {
      const req = { query: { ...query }, user: null };
      const res = createResponseMock();

      await marketplaceController.getAllApps(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.success).toBe(true);
      expect(res.payload.pagination).toEqual({
        page: expectedPage,
        limit: expectedLimit,
        total: 144,
        pages: expectedPages
      });
      expect(Number.isInteger(res.payload.pagination.pages)).toBe(true);
      expect(res.payload.pagination.pages).toBeGreaterThanOrEqual(0);

      const findManyArgs = mockPrisma.marketplaceApp.findMany.mock.calls[0][0];
      expect(findManyArgs.skip).toBe((expectedPage - 1) * expectedLimit);
      expect(findManyArgs.take).toBe(expectedLimit);
      expect(Number.isInteger(findManyArgs.skip)).toBe(true);
      expect(Number.isInteger(findManyArgs.take)).toBe(true);
    }
  );

  test("getAllApps (db) treats a null-byte search as no search", async () => {
    const req = { query: { search: "\u0000" }, user: null };
    const res = createResponseMock();

    await marketplaceController.getAllApps(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);

    const findManyArgs = mockPrisma.marketplaceApp.findMany.mock.calls[0][0];
    expect(findManyArgs.where.OR).toBeUndefined();
    expect(JSON.stringify(findManyArgs.where)).not.toContain("\\u0000");
  });

  test("getAllApps (db) strips control characters from a mixed search term", async () => {
    const req = { query: { search: "\u0000store\u0001" }, user: null };
    const res = createResponseMock();

    await marketplaceController.getAllApps(req, res);

    expect(res.statusCode).toBe(200);
    const findManyArgs = mockPrisma.marketplaceApp.findMany.mock.calls[0][0];
    expect(findManyArgs.where.OR).toEqual([
      { name: { contains: "store", mode: "insensitive" } },
      { description: { contains: "store", mode: "insensitive" } }
    ]);
  });

  test.each(["file", "hybrid"])(
    "getAllApps (%s catalog) forwards normalized page/limit to the catalog service",
    async (catalogSource) => {
      process.env.CATALOG_SOURCE = catalogSource;
      mockCatalogService.getAllApps.mockResolvedValue({
        data: [],
        pagination: { page: 1, limit: 20, total: 0, pages: 0 },
        meta: { catalogVersion: "test", catalogHash: "hash" }
      });

      const req = { query: { page: "0", limit: "abc", search: "\u0000" }, user: null };
      const res = createResponseMock();

      await marketplaceController.getAllApps(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.success).toBe(true);
      expect(mockCatalogService.getAllApps).toHaveBeenCalledWith(
        expect.objectContaining({ page: 1, limit: 20, search: undefined })
      );
      expect(res.payload.pagination).toEqual({ page: 1, limit: 20, total: 0, pages: 0 });
      expect(mockPrisma.marketplaceApp.findMany).not.toHaveBeenCalled();
    }
  );

  test("getAllApps (db) normalizes page/limit in the legacy category early return", async () => {
    const req = { query: { category: "TEMPLATE", page: "0", limit: "abc" }, user: null };
    const res = createResponseMock();

    await marketplaceController.getAllApps(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);
    expect(res.payload.data).toEqual([]);
    expect(res.payload.pagination).toEqual({ page: 1, limit: 20, total: 0, pages: 0 });
    expect(mockPrisma.marketplaceApp.findMany).not.toHaveBeenCalled();
  });
});
