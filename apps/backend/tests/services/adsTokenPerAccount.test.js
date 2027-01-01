/** Each ad account is opened with a login or token that can really open it. */
const mockTokens = {};
let mockAccount = null;
jest.mock('../../controller/facebookAds/_shared/dependencies', () => ({
  getSharedPrismaClient: () => ({ facebookAdAccount: { findFirst: async () => mockAccount }, company: { findUnique: async () => null } }),
  validateFacebookPageAccessToken: jest.fn(),
}));
jest.mock('../../services/facebookSystemUserTokenService', () => ({
  resolveSystemUserTokenById: async (_company, id) => mockTokens[id] || null,
  resolveEffectiveSystemUserToken: async () => ({ token: 'system-b', mode: 'PRIMARY' }),
  resolveSystemUserDirectToken: async () => 'system-b',
  resolveAllActiveSystemUserTokens: async () => [],
}));
const { getCompanyAdsAccessToken } = require('../../controller/facebookAds/_shared/tokens');

const login = { connectionSource: { status: 'connected', accessToken: 'login-a' } };
const open = (account) => { mockAccount = account; return getCompanyAdsAccessToken('c1', 'act_1'); };

beforeEach(() => { mockTokens.a = { token: 'system-a', mode: 'PRIMARY' }; mockTokens.f = { token: 'system-f', mode: 'FALLBACK' }; });

test('an account linked by a login keeps its login when the system token never showed it', async () => {
  expect(await open(login)).toBe('login-a');
  expect(await open({ accessToken: 'own' })).toBe('own');
});

test('a primary system token that showed the account stands in for its login, a fallback one does not', async () => {
  expect(await open({ ...login, settings: { systemUserTokenId: 'a' } })).toBe('system-a');
  expect(await open({ ...login, settings: { systemUserTokenId: 'f' } })).toBe('login-a');
  expect(await open({ ...login, settings: { systemUserTokenId: 'gone' } })).toBe('login-a');
});

test('an account with no login is opened by the token that brought it', async () => {
  expect(await open({ settings: { syncSource: 'system_user', systemUserTokenId: 'f' } })).toBe('system-f');
});
