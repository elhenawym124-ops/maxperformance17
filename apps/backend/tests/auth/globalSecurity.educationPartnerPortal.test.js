jest.mock('fs', () => {
  const actual = jest.requireActual('fs');
  return { ...actual, appendFileSync: jest.fn(), existsSync: jest.fn(() => true), mkdirSync: jest.fn() };
});

const { isPublicRoute } = require('../../middleware/globalSecurity');

describe('globalSecurity education partner page', () => {
  test('a partner opens their private page without signing in', () => {
    expect(isPublicRoute('GET', '/api/v1/education/partner-portal/4NGIFlcPxYTL3lz0ds17aS9R0R898mmz')).toBe(true);
  });

  test('a partner can sign in and change their own password', () => {
    expect(isPublicRoute('POST', '/api/v1/education/partner-portal/login')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/education/partner-portal/me')).toBe(true);
    expect(isPublicRoute('PUT', '/api/v1/education/partner-portal/me/password')).toBe(true);
    expect(isPublicRoute('PUT', '/api/v1/education/partners/p1/login')).toBe(false);
    expect(isPublicRoute('POST', '/api/v1/education/partner-portal/me/payout-request')).toBe(true);
    expect(isPublicRoute('DELETE', '/api/v1/education/partner-portal/me/payout-request')).toBe(true);
    expect(isPublicRoute('POST', '/api/v1/education/partners/p1/payout-request/reject')).toBe(false);
  });

  test('only reading is public; managing partners still needs sign-in', () => {
    expect(isPublicRoute('POST', '/api/v1/education/partner-portal/abc')).toBe(false);
    expect(isPublicRoute('GET', '/api/v1/education/partners')).toBe(false);
    expect(isPublicRoute('POST', '/api/v1/education/partners/p1/access')).toBe(false);
  });
});
