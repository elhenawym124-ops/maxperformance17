jest.mock('fs', () => {
  const actual = jest.requireActual('fs');
  return {
    ...actual,
    appendFileSync: jest.fn(),
    existsSync: jest.fn(() => true),
    mkdirSync: jest.fn(),
  };
});

const {
  isPublicRoute,
  globalAuthentication,
} = require('../../middleware/globalSecurity');
const supportRoutes = require('../../routes/supportRoutes');
const verifyToken = require('../../utils/verifyToken');
const { getFAQs, getFAQCategories } = require('../../controller/faqController');

describe('globalSecurity public FAQ access', () => {
  const createResponse = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
  };

  test('treats public FAQ reads as public', () => {
    expect(isPublicRoute('GET', '/api/v1/support/faq')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/support/faq/categories')).toBe(true);
  });

  test('treats public FAQ rating as public', () => {
    expect(isPublicRoute('POST', '/api/v1/support/faq/faq-123/rate')).toBe(true);
  });

  test('skips authentication for public FAQ list requests', async () => {
    const req = {
      method: 'GET',
      originalUrl: '/api/v1/support/faq?companyId=cmvgsn2wg01mfjux20yv27uqv',
      path: '/api/v1/support/faq',
      ip: '127.0.0.1',
      headers: {},
      cookies: {},
      connection: { remoteAddress: '127.0.0.1' },
    };
    const res = createResponse();
    const next = jest.fn();

    await globalAuthentication(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  test('skips authentication for public FAQ category requests', async () => {
    const req = {
      method: 'GET',
      originalUrl: '/api/v1/support/faq/categories',
      path: '/api/v1/support/faq/categories',
      ip: '127.0.0.1',
      headers: {},
      cookies: {},
      connection: { remoteAddress: '127.0.0.1' },
    };
    const res = createResponse();
    const next = jest.fn();

    await globalAuthentication(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  test('wires verifyToken.optionalAuth before FAQ read handlers in supportRoutes', () => {
    const findGetRouteHandles = (routePath) => {
      const layer = supportRoutes.stack.find(
        (entry) => entry.route && entry.route.path === routePath && entry.route.methods.get
      );
      expect(layer).toBeDefined();
      return layer.route.stack.map((s) => s.handle);
    };

    expect(findGetRouteHandles('/faq')).toEqual([
      verifyToken.optionalAuth,
      getFAQs,
    ]);
    expect(findGetRouteHandles('/faq/categories')).toEqual([
      verifyToken.optionalAuth,
      getFAQCategories,
    ]);
  });

  test('optionalAuth allows unauthenticated visitor without returning 401', async () => {
    const req = {
      method: 'GET',
      originalUrl: '/api/v1/support/faq',
      path: '/faq',
      headers: {},
      query: {},
    };
    const res = createResponse();
    const next = jest.fn();

    await verifyToken.optionalAuth(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toBeUndefined();
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});
