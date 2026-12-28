const express = require('express');
const request = require('supertest');

let currentUser;

jest.mock('../../utils/verifyToken', () => {
  const middleware = (req, res, next) => {
    req.user = currentUser;
    next();
  };
  middleware.authenticateToken = (req, res, next) => {
    if (!req.headers.authorization || !req.headers.authorization.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'مطلوب تسجيل الدخول.' });
    }
    req.user = currentUser;
    next();
  };
  middleware.requireCompanyAccess = (req, res, next) => {
    if (!req.user?.companyId && !req.user?.effectiveCompanyId) {
      return res.status(403).json({ success: false, code: 'COMPANY_REQUIRED', message: 'لا يوجد سياق شركة.' });
    }
    next();
  };
  return middleware;
});

jest.mock('../../middleware/rbacMiddleware', () => ({
  requireDbPermission: jest.fn((permission) => (req, res, next) => {
    req._permission = permission;
    if (Array.isArray(req.user?.deniedPermissions) && req.user.deniedPermissions.includes(permission)) {
      return res.status(403).json({
        success: false,
        code: 'INSUFFICIENT_PERMISSIONS',
        requiredPermission: permission,
      });
    }
    next();
  }),
}));

jest.mock('../../services/tenantContext', () => ({
  run: jest.fn((companyId, callback) => callback()),
}));

jest.mock('../../services/storefrontDesignService', () => ({
  getDesignState: jest.fn(),
  searchThemes: jest.fn(),
  listSections: jest.fn(),
  updateDraft: jest.fn(),
  deleteDraft: jest.fn(),
  publishDraft: jest.fn(),
}));

const tenantContext = require('../../services/tenantContext');
const service = require('../../services/storefrontDesignService');
const designRoutes = require('../../routes/storefrontDesignRoutes');

const designError = (status, code, message, extra = {}) => {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  Object.assign(error, extra);
  return error;
};

describe('storefrontDesignRoutes', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/v1/storefront-design', designRoutes);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    currentUser = {
      id: 'user-a',
      sub: 'user-a',
      companyId: 'company-a',
      effectiveCompanyId: 'company-a',
      role: 'ADMIN',
    };
  });

  const authed = (req) => req.set('Authorization', 'Bearer valid-token');

  test('rejects unauthenticated requests and missing company context', async () => {
    const res = await request(app).get('/api/v1/storefront-design');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);

    currentUser = { ...currentUser, companyId: null, effectiveCompanyId: null };
    const noCompany = await authed(request(app).get('/api/v1/storefront-design'));
    expect(noCompany.status).toBe(403);
  });

  test('GET / uses authenticated company and wraps data', async () => {
    service.getDesignState.mockResolvedValue({ themeId: 'modern-minimal', pages: {} });
    const res = await authed(
      request(app).get('/api/v1/storefront-design?view=draft&page=home&companyId=company-b')
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: { themeId: 'modern-minimal', pages: {} },
    });
    expect(service.getDesignState).toHaveBeenCalledWith({
      companyId: 'company-a',
      view: 'draft',
      page: 'home',
    });
    expect(tenantContext.run).toHaveBeenCalledWith(null, expect.any(Function));
  });

  test('GET /themes and /sections forward query and use settings.read permission', async () => {
    service.searchThemes.mockResolvedValue([]);
    service.listSections.mockReturnValue([{ type: 'hero-banner', label: 'البنر', note: '', variantCount: 2 }]);
    const themesRes = await authed(
      request(app).get(`/api/v1/storefront-design/themes?query=${encodeURIComponent('ازياء')}&free=true&limit=4`)
    );
    expect(themesRes.status).toBe(200);
    expect(service.searchThemes).toHaveBeenCalledWith({
      companyId: 'company-a',
      query: 'ازياء',
      free: true,
      limit: '4',
    });
    const sectionsRes = await authed(
      request(app).get('/api/v1/storefront-design/sections?page=home')
    );
    expect(sectionsRes.status).toBe(200);
    expect(sectionsRes.body.data[0].type).toBe('hero-banner');
    expect(service.listSections).toHaveBeenCalledWith({ page: 'home', type: '' });
  });

  test('PUT /draft ignores caller-supplied companyId anywhere and requires settings.manage', async () => {
    service.updateDraft.mockResolvedValue({ draft: { themeId: 'modern-minimal', updatedAt: 't1' }, changes: [] });
    const res = await authed(
      request(app)
        .put('/api/v1/storefront-design/draft?companyId=company-b')
        .send({ companyId: 'company-b', colors: { background: '#ffffff' } })
    );
    expect(res.status).toBe(200);
    expect(service.updateDraft).toHaveBeenCalledWith({
      companyId: 'company-a',
      body: { companyId: 'company-b', colors: { background: '#ffffff' } },
    });

    currentUser = { ...currentUser, deniedPermissions: ['settings.manage'] };
    const denied = await authed(
      request(app).put('/api/v1/storefront-design/draft').send({ colors: {} })
    );
    expect(denied.status).toBe(403);
    expect(denied.body.requiredPermission).toBe('settings.manage');
  });

  test('validation errors return 422 DESIGN_INVALID with all Arabic errors', async () => {
    service.updateDraft.mockRejectedValue(
      designError(422, 'DESIGN_INVALID', 'بعض إعدادات التصميم غير صالحة.', {
        errors: ['قيمة اللون غير صالحة.', 'التباين منخفض.'],
      })
    );
    const res = await authed(
      request(app).put('/api/v1/storefront-design/draft').send({ colors: { background: '#fff' } })
    );
    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('DESIGN_INVALID');
    expect(res.body.errors).toEqual(['قيمة اللون غير صالحة.', 'التباين منخفض.']);
  });

  test('publish passes draftUpdatedAt and userId and returns 402 price for paid theme', async () => {
    service.publishDraft.mockRejectedValue(
      designError(402, 'THEME_PURCHASE_REQUIRED', 'هذا القالب مدفوع.', { price: 500, currency: 'EGP' })
    );
    const res = await authed(
      request(app).post('/api/v1/storefront-design/draft/publish').send({ draftUpdatedAt: 't1' })
    );
    expect(res.status).toBe(402);
    expect(res.body).toMatchObject({
      success: false,
      code: 'THEME_PURCHASE_REQUIRED',
      price: 500,
      currency: 'EGP',
    });
    expect(service.publishDraft).toHaveBeenCalledWith({
      companyId: 'company-a',
      userId: 'user-a',
      draftUpdatedAt: 't1',
    });
  });

  test('DELETE /draft maps 409 DRAFT_NOT_AGENT and publish success shape', async () => {
    service.deleteDraft.mockRejectedValue(
      designError(409, 'DRAFT_NOT_AGENT', 'هذه المسودة تخص التاجر.')
    );
    const deleteRes = await authed(request(app).delete('/api/v1/storefront-design/draft'));
    expect(deleteRes.status).toBe(409);
    expect(deleteRes.body.code).toBe('DRAFT_NOT_AGENT');

    service.publishDraft.mockResolvedValue({
      published: true,
      themeId: 'modern-minimal',
      previousRevisionId: 'rev_1',
      storePath: '/',
    });
    const publishRes = await authed(
      request(app).post('/api/v1/storefront-design/draft/publish').send({ draftUpdatedAt: 't2' })
    );
    expect(publishRes.status).toBe(200);
    expect(publishRes.body).toEqual({
      success: true,
      data: { published: true, themeId: 'modern-minimal', previousRevisionId: 'rev_1', storePath: '/' },
    });
  });

  test('unexpected errors do not leak internals', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    service.getDesignState.mockRejectedValue(new Error('database exploded'));
    const res = await authed(request(app).get('/api/v1/storefront-design'));
    consoleSpy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INTERNAL_ERROR');
    expect(res.body.message).not.toContain('database');
    expect(res.body.message).toContain('تعذر');
  });
});
