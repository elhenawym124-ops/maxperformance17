const mockCompany = { id: 'b', name: 'B', slug: 'b', isActive: true, settings: null, installedApps: [] };
const mockPrisma = {
  user: { findUnique: jest.fn(async () => ({ id: 'u', email: 'u@example.test', role: 'OWNER', companyId: 'b', isActive: true, userCompanies: [] })) },
  userCompany: { findUnique: jest.fn(async () => null), findMany: jest.fn(async () => []) },
  company: { findUnique: jest.fn(async () => mockCompany) },
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  initializeSharedDatabase: jest.fn().mockResolvedValue(undefined),
  executeWithRetry: jest.fn(async (operation) => operation()),
}));
process.env.JWT_SECRET = 'test-jwt-secret-12345678901234567890';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-12345678901234567890';

const jwt = require('jsonwebtoken');
const auth = require('../../controller/authController');

const signed = [];
const realSign = jwt.sign;
beforeEach(() => {
  signed.length = 0;
  jest.spyOn(jwt, 'sign').mockImplementation((payload, ...rest) => { signed.push(payload); return realSign(payload, ...rest); });
});
afterEach(() => jest.restoreAllMocks());

const switchAs = async (user) => {
  const res = { cookie: jest.fn(), json: jest.fn() };
  res.status = jest.fn(() => res);
  await auth.switchCompany({ user: { id: 'u', userId: 'u', ...user }, params: { companyId: 'b' }, body: {}, headers: {}, cookies: {} }, res);
  return signed.map((payload) => payload.scope);
};

test.each([[{ scope: 'ai-asker' }, 'ai-asker'], [{ scope: 'login-as' }, 'login-as'], [{ authType: 'USER_API_KEY' }, 'USER_API_KEY']])(
  'changing company does not turn %o into an ordinary sign-in',
  async (user, mark) => expect(await switchAs(user)).toEqual([mark, mark]),
);

test('an ordinary sign-in stays ordinary', async () => {
  expect(await switchAs({})).toEqual([undefined, undefined]);
});
