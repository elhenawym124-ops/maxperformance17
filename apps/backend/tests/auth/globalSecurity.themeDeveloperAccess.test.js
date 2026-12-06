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

const {
  isPublicRoute,
  globalAuthentication,
  globalCompanyIsolation,
} = require('../../middleware/globalSecurity');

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
});
