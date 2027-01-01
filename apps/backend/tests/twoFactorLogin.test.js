process.env.JWT_SECRET = 'test-jwt-secret-12345678901234567890';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-12345678901234567890';

const mockPrisma = {
  user: {
    findFirst: jest.fn(),
    update: jest.fn().mockResolvedValue({}),
  },
  role: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
  },
  company: {
    findMany: jest.fn().mockResolvedValue([]),
  },
  activityLog: {
    create: jest.fn().mockResolvedValue({ id: 'log-1' }),
  },
};

jest.mock('../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  initializeSharedDatabase: jest.fn().mockResolvedValue(undefined),
  executeWithRetry: jest.fn(async (operation) => operation()),
}));

jest.mock('bcryptjs', () => ({
  compare: jest.fn(),
  hash: jest.fn(),
}));

jest.mock('jsonwebtoken', () => ({
  sign: jest.fn().mockReturnValue('signed-token'),
}));

jest.mock('../services/twoFactorService', () => ({
  isEnabled: jest.fn(),
  verify: jest.fn(),
}));

jest.mock('../services/googleIdentity', () => {
  class GoogleIdentityError extends Error {
    constructor(message, code, statusCode) {
      super(message);
      this.code = code;
      this.statusCode = statusCode;
    }
  }
  return {
    verifyGoogleIdToken: jest.fn(),
    GoogleIdentityError,
  };
});

jest.mock('../services/googleSignin', () => ({
  verifySignupToken: jest.fn(),
}));

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const twoFactorService = require('../services/twoFactorService');
const { verifyGoogleIdToken } = require('../services/googleIdentity');
const { login } = require('../controller/authController');
const googleAuthController = require('../controller/googleAuthController');

const createResponse = () => {
  const res = {
    statusCode: 200,
    body: null,
    cookies: [],
  };
  res.status = jest.fn((code) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((payload) => {
    res.body = payload;
    return res;
  });
  res.cookie = jest.fn((name, value, options) => {
    res.cookies.push({ name, value, options });
    return res;
  });
  return res;
};

const baseUser = {
  id: 'user-1',
  email: 'owner@example.com',
  password: '$2b$10$hashedpassword',
  firstName: 'Owner',
  lastName: 'User',
  merchantId: null,
  role: 'OWNER',
  companyId: 'company-1',
  isActive: true,
  timezone: 'Africa/Cairo',
  lastLoginAt: null,
  settings: null,
  company: {
    id: 'company-1',
    name: 'Test Co',
    slug: 'test-co',
    logo: null,
    currency: 'EGP',
    isActive: true,
    sidebarLayout: 'polaris',
    settings: null,
    trialModeEnabled: false,
    trialEndsAt: null,
    businessSpecialty: null,
    platformSubscription: null,
    installedApps: [],
  },
  userCompanies: [],
};

describe('login two-factor gate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    bcrypt.compare.mockResolvedValue(true);
    mockPrisma.user.findFirst.mockResolvedValue(baseUser);
    twoFactorService.isEnabled.mockResolvedValue(true);
  });

  it('blocks login without twoFactorCode and issues no token or cookie', async () => {
    const req = {
      body: { email: 'owner@example.com', password: 'SecretPassword!' },
      headers: {},
    };
    const res = createResponse();

    await login(req, res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({
      success: false,
      code: 'TWO_FACTOR_REQUIRED',
      message: 'اكتب كود التحقق من تطبيق المصادقة',
    });
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it('blocks login with an invalid code and issues no token or cookie', async () => {
    twoFactorService.verify.mockResolvedValueOnce({ ok: false, locked: false });
    const req = {
      body: {
        email: 'owner@example.com',
        password: 'SecretPassword!',
        twoFactorCode: '000000',
      },
      headers: {},
    };
    const res = createResponse();

    await login(req, res);

    expect(twoFactorService.verify).toHaveBeenCalledWith('user-1', '000000');
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('TWO_FACTOR_INVALID');
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it('returns 429 when the two-factor code is locked', async () => {
    twoFactorService.verify.mockResolvedValueOnce({ ok: false, locked: true });
    const req = {
      body: {
        email: 'owner@example.com',
        password: 'SecretPassword!',
        twoFactorCode: '000000',
      },
      headers: {},
    };
    const res = createResponse();

    await login(req, res);

    expect(res.statusCode).toBe(429);
    expect(res.body.code).toBe('TWO_FACTOR_LOCKED');
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(res.cookie).not.toHaveBeenCalled();
  });
});

describe('google login two-factor gate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    verifyGoogleIdToken.mockResolvedValue({
      email: 'owner@example.com',
      firstName: 'Owner',
      lastName: 'User',
      picture: null,
    });
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'user-1',
      email: 'owner@example.com',
      firstName: 'Owner',
      lastName: 'User',
      avatar: null,
      role: 'OWNER',
      merchantId: null,
      companyId: 'company-1',
      isActive: true,
      company: { id: 'company-1', isActive: true },
    });
    twoFactorService.isEnabled.mockResolvedValue(true);
  });

  it('blocks googleLogin for enabled accounts and issues no session', async () => {
    const req = { body: { idToken: 'google-id-token' }, headers: {} };
    const res = createResponse();

    await googleAuthController.googleLogin(req, res);

    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('TWO_FACTOR_REQUIRED');
    expect(res.body.message).toContain('البريد الإلكتروني');
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(res.cookie).not.toHaveBeenCalled();
  });
});
