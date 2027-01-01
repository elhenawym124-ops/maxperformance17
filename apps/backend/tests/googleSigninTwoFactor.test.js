process.env.JWT_SECRET = 'test-jwt-secret-12345678901234567890';

const mockPrisma = {
  user: {
    update: jest.fn().mockResolvedValue({}),
  },
};

jest.mock('../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../services/twoFactorService', () => ({
  isEnabled: jest.fn(),
}));

jest.mock('../services/googleSignin', () => ({
  getSigninConfig: jest.fn(() => ({ enabled: true, clientId: 'client-id' })),
  getFrontendBaseUrl: jest.fn(() => 'https://app.example'),
  buildState: jest.fn(),
  verifyState: jest.fn(() => ({ next: null, nonce: 'nonce-1' })),
  buildAuthUrl: jest.fn(),
  exchangeCode: jest.fn(async () => ({ id_token: 'id-token' })),
  signSignupToken: jest.fn(),
}));

jest.mock('../services/googleIdentity', () => {
  class GoogleIdentityError extends Error {}
  return {
    verifyGoogleIdToken: jest.fn(async () => ({ email: 'owner@example.com' })),
    GoogleIdentityError,
  };
});

const mockIssueSessionTokens = jest.fn(() => ({ token: 'access', refreshToken: 'refresh' }));
const mockSetRefreshCookie = jest.fn();
const mockResolveGoogleUser = jest.fn();

jest.mock('../controller/googleAuthController', () => ({
  resolveGoogleUser: (...args) => mockResolveGoogleUser(...args),
  issueSessionTokens: (...args) => mockIssueSessionTokens(...args),
  setRefreshCookie: (...args) => mockSetRefreshCookie(...args),
  logAuthActivity: jest.fn(),
}));

const twoFactorService = require('../services/twoFactorService');
const googleSigninController = require('../controller/googleSigninController');

const createResponse = () => {
  const res = {
    redirectUrl: null,
    cookies: [],
  };
  res.cookie = jest.fn();
  res.clearCookie = jest.fn();
  res.redirect = jest.fn((statusOrUrl, maybeUrl) => {
    res.redirectUrl = maybeUrl || statusOrUrl;
    return res;
  });
  return res;
};

describe('google redirect callback two-factor gate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResolveGoogleUser.mockResolvedValue({
      user: { id: 'user-1', email: 'owner@example.com', companyId: 'company-1' },
      error: null,
    });
  });

  it('redirects with two_factor_required before issuing session tokens', async () => {
    twoFactorService.isEnabled.mockResolvedValueOnce(true);
    const req = {
      query: { state: 'state-1', code: 'auth-code' },
      cookies: {},
      headers: {},
    };
    const res = createResponse();
    const next = jest.fn();

    await googleSigninController.handleCallback(req, res, next);

    expect(res.redirect).toHaveBeenCalledWith(
      302,
      'https://app.example/auth/login?google_error=two_factor_required',
    );
    expect(twoFactorService.isEnabled).toHaveBeenCalledWith('user-1');
    expect(mockIssueSessionTokens).not.toHaveBeenCalled();
    expect(mockSetRefreshCookie).not.toHaveBeenCalled();
  });
});
