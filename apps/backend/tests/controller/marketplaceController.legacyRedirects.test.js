'use strict';

const mockCatalogService = {
  getAppBySlug: jest.fn(),
};

const mockPrisma = {
  marketplaceApp: {
    findUnique: jest.fn(),
  },
  companyApp: {
    findFirst: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: async (op) => op(),
}));

jest.mock('../../services/catalog/marketplaceCatalogService', () => ({
  marketplaceCatalogService: mockCatalogService,
}));

jest.mock('../../services/businessSpecialtyService', () => ({
  getCompanySpecialtyAppSlugs: jest.fn().mockResolvedValue({
    applied: false,
    specialty: null,
    appSlugs: [],
  }),
}));

const marketplaceController = require('../../controller/marketplaceController');

function createResponseMock() {
  return {
    status: jest.fn(function setStatus(code) {
      this.statusCode = code;
      return this;
    }),
    json: jest.fn(function setJson(payload) {
      this.payload = payload;
      return this;
    }),
    redirect: jest.fn(function setRedirect(code, target) {
      this.redirectCode = code;
      this.redirectTarget = target;
      return this;
    }),
  };
}

describe('marketplaceController — LEGACY_APP_SLUG_REDIRECTS (Part C)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('GET /marketplace/apps/facebook-catalog redirects 301 to facebook-catalog-shop (not 404)', async () => {
    const req = { params: { slug: 'facebook-catalog' }, user: null };
    const res = createResponseMock();

    await marketplaceController.getAppDetails(req, res);

    expect(res.redirect).toHaveBeenCalledWith(
      301,
      '/api/v1/marketplace/apps/facebook-catalog-shop',
    );
    expect(res.status).not.toHaveBeenCalledWith(404);
    expect(mockCatalogService.getAppBySlug).not.toHaveBeenCalled();
  });

  test('GET /marketplace/apps/invoicing redirects 301 to invoicing-pro (not 404)', async () => {
    const req = { params: { slug: 'invoicing' }, user: null };
    const res = createResponseMock();

    await marketplaceController.getAppDetails(req, res);

    expect(res.redirect).toHaveBeenCalledWith(
      301,
      '/api/v1/marketplace/apps/invoicing-pro',
    );
    expect(res.status).not.toHaveBeenCalledWith(404);
    expect(mockCatalogService.getAppBySlug).not.toHaveBeenCalled();
  });
});
