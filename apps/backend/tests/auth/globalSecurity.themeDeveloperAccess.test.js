'use strict';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-tests';

jest.mock(
  'jsonwebtoken',
  () => ({
    verify: jest.fn(() => ({
      userId: 'dev-user-1',
      email: 'dev@example.com',
      role: 'THEME_DEVELOPER',
      companyId: null,
    })),
    sign: jest.fn(),
  }),
  { virtual: true },
);

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  getSharedPrismaClientAsync: jest.fn(),
  executeWithRetry: jest.fn((fn) => fn()),
}));

const express = require('express');
const supertest = require('supertest');

const {
  isPublicRoute,
  isDeveloperPortalHost,
  isTenantStorefrontHost,
  isPublicDeveloperPortalShellRequest,
  globalSecurity,
  globalAuthentication,
  globalCompanyIsolation,
} = require('../../middleware/globalSecurity');
const themeMarketplaceRoutes = require('../../routes/themeMarketplaceRoutes');

const makeRes = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn(),
});

describe('globalSecurity Theme Developer Portal access & isolation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('treats standalone developer auth endpoints, public spec, and public developer portfolio as public routes', () => {
    expect(isPublicRoute('POST', '/api/v1/theme-developer/auth/register')).toBe(true);
    expect(isPublicRoute('POST', '/api/v1/theme-developer/auth/login')).toBe(true);
    expect(isPublicRoute('POST', '/api/theme-developer/auth/login')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/public/themes/developer-spec')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/public/themes/cli-script')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/public/themes/developers/max-studio')).toBe(true);
    expect(isPublicRoute('POST', '/api/v1/public/themes/atlas-commerce/support')).toBe(true);
  });

  test('keeps authenticated developer portal endpoints protected', () => {
    expect(isPublicRoute('GET', '/api/v1/theme-developer/profile')).toBe(false);
    expect(isPublicRoute('PUT', '/api/v1/theme-developer/profile')).toBe(false);
    expect(isPublicRoute('GET', '/api/v1/theme-developer/analytics')).toBe(false);
    expect(isPublicRoute('GET', '/api/v1/theme-developer/payouts')).toBe(false);
    expect(isPublicRoute('POST', '/api/v1/theme-developer/payout-requests')).toBe(false);
    expect(isPublicRoute('PUT', '/api/v1/theme-developer/payout-settings')).toBe(false);
    expect(isPublicRoute('GET', '/api/v1/theme-developer/reviews')).toBe(false);
    expect(isPublicRoute('POST', '/api/v1/theme-developer/reviews/demo/rev-1/reply')).toBe(false);
    expect(isPublicRoute('GET', '/api/v1/theme-developer/support-tickets')).toBe(false);
    expect(isPublicRoute('POST', '/api/v1/theme-developer/support-tickets/tkt-1/reply')).toBe(false);
    expect(isPublicRoute('POST', '/api/v1/theme-developer/uploads/image')).toBe(false);
    expect(isPublicRoute('GET', '/api/v1/theme-developer/releases')).toBe(false);
    expect(isPublicRoute('POST', '/api/v1/theme-developer/releases')).toBe(false);
    expect(isPublicRoute('POST', '/api/v1/theme-developer/releases/rel-1/yank')).toBe(false);
    expect(isPublicRoute('DELETE', '/api/v1/theme-developer/releases/rel-1')).toBe(false);
  });

  test('allows POST /api/v1/theme-developer/auth/register and /login without Authorization header', async () => {
    for (const routePath of [
      '/api/v1/theme-developer/auth/register',
      '/api/v1/theme-developer/auth/login',
    ]) {
      const req = {
        method: 'POST',
        originalUrl: routePath,
        path: routePath,
        ip: '127.0.0.1',
        headers: {},
        connection: { remoteAddress: '127.0.0.1' },
      };
      const res = makeRes();
      const next = jest.fn();

      await globalAuthentication(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
    }
  });

  test('blocks unauthenticated GET /api/v1/theme-developer/profile with 401', async () => {
    const req = {
      method: 'GET',
      originalUrl: '/api/v1/theme-developer/profile',
      path: '/api/v1/theme-developer/profile',
      ip: '127.0.0.1',
      headers: {},
      connection: { remoteAddress: '127.0.0.1' },
    };
    const res = makeRes();
    const next = jest.fn();

    await globalAuthentication(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'AUTHENTICATION_REQUIRED',
      }),
    );
  });

  test('allows authenticated THEME_DEVELOPER with null companyId past globalCompanyIsolation on developer routes', async () => {
    const req = {
      method: 'GET',
      originalUrl: '/api/v1/theme-developer/profile',
      path: '/api/v1/theme-developer/profile',
      ip: '127.0.0.1',
      headers: {},
      connection: { remoteAddress: '127.0.0.1' },
      user: {
        id: 'dev-user-1',
        email: 'dev@example.com',
        role: 'THEME_DEVELOPER',
        companyId: null,
      },
    };
    const res = makeRes();
    const next = jest.fn();

    await globalCompanyIsolation(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  test('classifies developer/partner portal hosts separately from tenant storefronts', () => {
    for (const host of [
      'developer.maxp.online',
      'developers.maxp.online',
      'partner.maxp.online',
      'partners.maxp.online',
      'developers.mokhtarelhenawy.online',
      'developers.localhost',
      'partners.lvh.me',
    ]) {
      expect(isDeveloperPortalHost(host, 'maxp.online')).toBe(true);
      expect(isTenantStorefrontHost(host, 'maxp.online')).toBe(false);
    }

    for (const nonPortalHost of [
      'maxp.online',
      'www.maxp.online',
      'app.maxp.online',
      'admin.maxp.online',
      'swan.maxp.online',
      'max-p.maxp.online',
      'hawazin.shop',
    ]) {
      expect(isDeveloperPortalHost(nonPortalHost, 'maxp.online')).toBe(false);
    }
  });

  test('allows GET/HEAD non-API routes on developer portal hosts as public shell while protecting API and POST', () => {
    for (const host of [
      'developer.maxp.online',
      'developers.maxp.online',
      'partner.maxp.online',
      'partners.maxp.online',
    ]) {
      for (const p of ['/', '/developer', '/developer/login', '/developer/register', '/developer/docs', '/unknown-portal-route']) {
        expect(isPublicDeveloperPortalShellRequest({ method: 'GET', originalUrl: p, path: p, headers: { host } })).toBe(true);
        expect(isPublicDeveloperPortalShellRequest({ method: 'HEAD', originalUrl: p, path: p, headers: { host } })).toBe(true);
      }
      expect(isPublicDeveloperPortalShellRequest({ method: 'POST', originalUrl: '/developer/login', path: '/developer/login', headers: { host } })).toBe(false);
      expect(isPublicDeveloperPortalShellRequest({ method: 'GET', originalUrl: '/api/v1/theme-developer/profile', path: '/api/v1/theme-developer/profile', headers: { host } })).toBe(false);
      expect(isPublicDeveloperPortalShellRequest({ method: 'GET', originalUrl: '/assets/index-DBMgxowA.js', path: '/assets/index-DBMgxowA.js', headers: { host } })).toBe(false);
    }

    expect(isPublicDeveloperPortalShellRequest({ method: 'GET', originalUrl: '/developer/login', path: '/developer/login', headers: { host: 'app.maxp.online' } })).toBe(false);
  });

  test('HTTP integration: portal shell returns 200 text/html, empty login returns 400, protected /api/* stays 401', async () => {
    const app = express();
    app.use(express.json());
    app.use(globalSecurity);
    app.use('/api/v1/theme-developer', themeMarketplaceRoutes.developerRouter);
    app.get('*', (req, res, next) => {
      if (!isPublicDeveloperPortalShellRequest(req)) return next();
      res.set('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send('<!doctype html><html><body><div id="root"></div></body></html>');
    });
    app.use((req, res) => res.status(404).json({ success: false, error: 'Not Found', path: req.path }));

    for (const host of [
      'developer.maxp.online',
      'developers.maxp.online',
      'partner.maxp.online',
      'partners.maxp.online',
    ]) {
      for (const p of ['/developer', '/developer/login', '/developer/register', '/developer/docs', '/unknown-route']) {
        const res = await supertest(app).get(p).set('host', host);
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toMatch(/text\/html/);
      }

      const headRes = await supertest(app).head('/developer/login').set('host', host);
      expect(headRes.status).toBe(200);
      expect(headRes.headers['content-type']).toMatch(/text\/html/);

      const apiRes = await supertest(app).get('/api/v1/theme-developer/profile').set('host', host);
      expect(apiRes.status).toBe(401);
      expect(apiRes.body.code).toBe('AUTHENTICATION_REQUIRED');

      const otherApiRes = await supertest(app).get('/api/v1/orders').set('host', host);
      expect(otherApiRes.status).toBe(401);
      expect(otherApiRes.body.code).toBe('AUTHENTICATION_REQUIRED');
    }

    const emptyLoginRes = await supertest(app)
      .post('/api/v1/theme-developer/auth/login')
      .set('host', 'maxp.online')
      .send({});
    expect(emptyLoginRes.status).toBe(400);

    const apexProfileRes = await supertest(app)
      .get('/api/v1/theme-developer/profile')
      .set('host', 'maxp.online');
    expect(apexProfileRes.status).toBe(401);
  });
});
