jest.mock('fs', () => {
  const actual = jest.requireActual('fs');
  return {
    ...actual,
    appendFileSync: jest.fn(),
    existsSync: jest.fn(() => true),
    mkdirSync: jest.fn(),
  };
});

const { isPublicRoute } = require('../../middleware/globalSecurity');

describe('globalSecurity Google Sign-In public routes', () => {
  test('redirect flow start is public (browser navigation without token)', () => {
    expect(isPublicRoute('GET', '/api/v1/auth/google/start')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/auth/google/start?next=/dashboard')).toBe(true);
  });

  test('Google OAuth callback is public (Google redirects the browser here)', () => {
    expect(isPublicRoute('GET', '/api/v1/google-ads/oauth/callback')).toBe(true);
  });

  test('ID-token endpoints stay public only for POST', () => {
    expect(isPublicRoute('POST', '/api/v1/auth/google')).toBe(true);
    expect(isPublicRoute('POST', '/api/v1/auth/google/register')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/auth/google')).toBe(false);
  });

  test('protected auth routes stay protected', () => {
    expect(isPublicRoute('GET', '/api/v1/auth/me')).toBe(false);
    expect(isPublicRoute('GET', '/api/v1/auth/companies')).toBe(false);
  });
});
