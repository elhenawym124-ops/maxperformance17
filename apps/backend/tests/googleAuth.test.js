/**
 * Google Sign-In — اختبارات وحدة للتحقق من الـ ID token ومنطق مسار الدخول.
 * مش بتمس داتابيز: sharedDatabase + google-auth-library متعملهم mock.
 */

jest.mock('google-auth-library', () => {
  const verifyIdToken = jest.fn();
  const OAuth2Client = jest.fn().mockImplementation(() => ({ verifyIdToken }));
  return { OAuth2Client, __verifyIdToken: verifyIdToken };
});

const mockPrisma = {
  user: {
    findFirst: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  activityLog: { create: jest.fn() },
};

jest.mock('../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn(async () => {}),
  executeWithRetry: (fn) => fn(),
  isInConnectionLimitCooldown: () => false,
}));

const jwt = require('jsonwebtoken');

const googleLibrary = require('google-auth-library');
const verifyIdTokenMock = googleLibrary.__verifyIdToken;

const {
  verifyGoogleIdToken,
  isGoogleConfigured,
  GoogleIdentityError,
} = require('../services/googleIdentity');
const googleAuthController = require('../controller/googleAuthController');

const CLIENT_ID = 'test-client-id.apps.googleusercontent.com';

const googlePayload = (overrides = {}) => ({
  sub: 'google-sub-1',
  email: 'Owner@Example.com',
  email_verified: true,
  given_name: 'Mona',
  family_name: 'Hassan',
  name: 'Mona Hassan',
  picture: 'https://lh3.googleusercontent.com/a/pic',
  ...overrides,
});

const okTicket = (payload) => ({ getPayload: () => payload });

const buildRes = () => {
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
  res.setHeader = jest.fn(() => res);
  return res;
};

describe('googleIdentity.verifyGoogleIdToken', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv, JWT_SECRET: 'test-jwt-secret' };
    delete process.env.GOOGLE_CLIENT_ID;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('بتفشل بـ 503 لو GOOGLE_CLIENT_ID مش مضبوط', async () => {
    expect(isGoogleConfigured()).toBe(false);
    await expect(verifyGoogleIdToken('any-token')).rejects.toMatchObject({
      code: 'GOOGLE_NOT_CONFIGURED',
      statusCode: 503,
    });
  });

  it('بتطلب رمز جوجل لو التوكن ناقص', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    await expect(verifyGoogleIdToken('')).rejects.toMatchObject({
      code: 'GOOGLE_TOKEN_MISSING',
      statusCode: 400,
    });
  });

  it('بترفض التوكن المزوّر', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    verifyIdTokenMock.mockRejectedValueOnce(new Error('Wrong recipient'));
    await expect(verifyGoogleIdToken('forged')).rejects.toBeInstanceOf(GoogleIdentityError);
    await expect(verifyGoogleIdToken('forged')).rejects.toMatchObject({
      code: 'GOOGLE_TOKEN_INVALID',
      statusCode: 401,
    });
  });

  it('بترفض البريد غير الموثّق عند جوجل', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    verifyIdTokenMock.mockResolvedValueOnce(
      okTicket(googlePayload({ email_verified: false })),
    );
    await expect(verifyGoogleIdToken('token')).rejects.toMatchObject({
      code: 'GOOGLE_EMAIL_UNVERIFIED',
      statusCode: 403,
    });
  });

  it('بتطبّع البريد والاسم وتفرّق الاسم الأول', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    const identity = await verifyGoogleIdToken('token');
    expect(identity).toMatchObject({
      email: 'owner@example.com',
      firstName: 'Mona',
      lastName: 'Hassan',
      picture: 'https://lh3.googleusercontent.com/a/pic',
    });
    expect(verifyIdTokenMock).toHaveBeenCalledWith(
      expect.objectContaining({ audience: CLIENT_ID }),
    );
  });
});

describe('googleAuthController.googleLogin', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      JWT_SECRET: 'test-jwt-secret',
      JWT_REFRESH_SECRET: 'test-refresh-secret',
      GOOGLE_CLIENT_ID: CLIENT_ID,
    };
    mockPrisma.user.update.mockImplementation(() => ({ catch: () => {} }));
    mockPrisma.activityLog.create.mockResolvedValue({ id: 'log-1' });
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('مسجل جديد بالجوجل → يرجّع signup_required مع بيانات جوجل', async () => {
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    mockPrisma.user.findFirst.mockResolvedValueOnce(null);

    const req = { body: { idToken: 'valid' }, headers: {} };
    const res = buildRes();
    await googleAuthController.googleLogin(req, res);

    expect(res.status).not.toHaveBeenCalledWith(500);
    expect(res.body).toMatchObject({
      success: true,
      mode: 'signup_required',
      profile: { email: 'owner@example.com', firstName: 'Mona', lastName: 'Hassan' },
    });
  });

  it('مستخدم موجود ونشط → جلسة JWT صحيحة + refresh cookie', async () => {
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    mockPrisma.user.findFirst.mockResolvedValueOnce({
      id: 'user-1',
      email: 'owner@example.com',
      firstName: 'Mona',
      lastName: 'Hassan',
      avatar: null,
      role: 'OWNER',
      merchantId: null,
      companyId: 'company-1',
      isActive: true,
      company: { id: 'company-1', isActive: true },
    });

    const req = { body: { idToken: 'valid' }, headers: { 'user-agent': 'jest' } };
    const res = buildRes();
    await googleAuthController.googleLogin(req, res);

    expect(res.body.success).toBe(true);
    expect(res.body.mode).toBe('login');
    const decoded = jwt.verify(res.body.data.token, 'test-jwt-secret');
    expect(decoded).toMatchObject({ userId: 'user-1', email: 'owner@example.com', companyId: 'company-1' });
    expect(res.cookies[0]).toMatchObject({ name: 'refreshToken' });
    expect(mockPrisma.activityLog.create).toHaveBeenCalled();
  });

  it('مستخدم موقوف → 401 من غير توكن', async () => {
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    mockPrisma.user.findFirst.mockResolvedValueOnce({
      id: 'user-2',
      email: 'owner@example.com',
      role: 'OWNER',
      companyId: 'company-1',
      isActive: false,
      company: { id: 'company-1', isActive: true },
    });

    const res = buildRes();
    await googleAuthController.googleLogin({ body: { idToken: 'valid' }, headers: {} }, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.body).toMatchObject({ code: 'USER_INACTIVE' });
    expect(res.cookies).toHaveLength(0);
  });

  it('شركة موقوفة → 401', async () => {
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    mockPrisma.user.findFirst.mockResolvedValueOnce({
      id: 'user-3',
      email: 'owner@example.com',
      role: 'OWNER',
      companyId: 'company-1',
      isActive: true,
      company: { id: 'company-1', isActive: false },
    });

    const res = buildRes();
    await googleAuthController.googleLogin({ body: { idToken: 'valid' }, headers: {} }, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.body).toMatchObject({ code: 'COMPANY_INACTIVE' });
  });

  it('السيرفر من غير GOOGLE_CLIENT_ID → 503 رسالة واضحة', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    const res = buildRes();
    await googleAuthController.googleLogin({ body: { idToken: 'valid' }, headers: {} }, res);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.body.code).toBe('GOOGLE_NOT_CONFIGURED');
  });
});

describe('googleAuth routes wiring', () => {
  const express = require('express');
  const request = require('supertest');
  const authRoutes = require('../routes/authRoutes');

  const buildApp = () => {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/auth', authRoutes);
    return app;
  };

  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, JWT_SECRET: 'test-jwt-secret' };
    delete process.env.GOOGLE_CLIENT_ID;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('POST /auth/google من غير إعداد → 503', async () => {
    const response = await request(buildApp())
      .post('/api/v1/auth/google')
      .send({ idToken: 'x' });
    expect(response.status).toBe(503);
    expect(response.body.code).toBe('GOOGLE_NOT_CONFIGURED');
  });

  it('POST /auth/google/register من غير اسم شركة → 400', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    const response = await request(buildApp())
      .post('/api/v1/auth/google/register')
      .send({ idToken: 'valid', phone: '01012345678' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('MISSING_COMPANY_NAME');
  });

  it('POST /auth/google/register من غير موبايل → 400', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    const response = await request(buildApp())
      .post('/api/v1/auth/google/register')
      .send({ idToken: 'valid', companyName: 'متجر نور' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('MISSING_PHONE');
  });
});
