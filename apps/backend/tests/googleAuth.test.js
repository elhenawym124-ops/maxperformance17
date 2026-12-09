/**
 * Google Sign-In — اختبارات وحدة للتحقق من الـ ID token ومنطق مسار الدخول.
 * مش بتمس داتابيز: sharedDatabase + google-auth-library متعملهم mock.
 */

jest.mock('google-auth-library', () => {
  const verifyIdToken = jest.fn();
  const OAuth2Client = jest.fn().mockImplementation(() => ({ verifyIdToken }));
  return { OAuth2Client, __verifyIdToken: verifyIdToken };
});

jest.mock('axios');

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
    redirectUrl: null,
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
  res.clearCookie = jest.fn(() => res);
  res.setHeader = jest.fn(() => res);
  res.redirect = jest.fn((statusOrUrl, maybeUrl) => {
    res.redirectUrl = maybeUrl || statusOrUrl;
    return res;
  });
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

describe('googleSignin redirect flow', () => {
  const axios = require('axios');
  const googleSignin = require('../services/googleSignin');
  const googleSigninController = require('../controller/googleSigninController');
  const authController = require('../controller/authController');

  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      JWT_SECRET: 'test-jwt-secret',
      NODE_ENV: 'test',
      GOOGLE_ADS_CLIENT_ID: CLIENT_ID,
      GOOGLE_ADS_CLIENT_SECRET: 'test-secret',
      GOOGLE_ADS_REDIRECT_URI: 'https://maxp.online/api/v1/google-ads/oauth/callback',
    };
    axios.post.mockResolvedValue({ data: { id_token: 'id-token-from-google' } });
    verifyIdTokenMock.mockReset();
    verifyIdTokenMock.mockResolvedValue(okTicket(googlePayload()));
    mockPrisma.user.update.mockImplementation(() => ({ catch: () => {} }));
    mockPrisma.activityLog.create.mockResolvedValue({ id: 'log-1' });
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('توقيع/تحقق الـ state ورفض العبث وفتح-إعادة-التوجيه', () => {
    const { state, nonce } = googleSignin.buildState({ next: '/dashboard' });
    expect(googleSignin.verifyState(state)).toMatchObject({
      purpose: 'google_signin',
      next: '/dashboard',
      nonce,
    });
    expect(() => googleSignin.verifyState(`${state}x`)).toThrow();
    expect(googleSignin.verifyState(googleSignin.buildState({ next: '//evil.com' }).state).next).toBeNull();
  });

  it('start من غير إعداد → تحويل للدخول بخطأ disabled', () => {
    delete process.env.GOOGLE_ADS_CLIENT_ID;
    const res = buildRes();
    googleSigninController.start({ query: {}, headers: {} }, res);
    expect(res.redirectUrl).toContain('/auth/login?google_error=disabled');
  });

  it('start مع إعداد → تحويل لجوجل + nonce cookie', () => {
    const res = buildRes();
    googleSigninController.start({ query: { next: '/dashboard' }, headers: {} }, res);

    const url = new URL(res.redirectUrl);
    expect(url.host).toBe('accounts.google.com');
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://maxp.online/api/v1/google-ads/oauth/callback',
    );
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('state')).toBeTruthy();
    expect(res.cookies.find((cookie) => cookie.name === 'g_signin_nonce')).toBeTruthy();
  });

  it('callback بيسيب أي state مش بتاعنا (Google Ads) للراوت الأصلي', async () => {
    const next = jest.fn();
    const state = jwt.sign({ purpose: 'google_ads_oauth', companyId: 'c1' }, 'test-jwt-secret');
    await googleSigninController.handleCallback(
      { query: { state, code: 'x' }, headers: {}, cookies: {} },
      buildRes(),
      next,
    );
    expect(next).toHaveBeenCalled();
  });

  it('callback مستخدم موجود → refresh cookie + تحويل لصفحة الإتمام', async () => {
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    mockPrisma.user.findFirst.mockResolvedValueOnce({
      id: 'user-1',
      email: 'owner@example.com',
      firstName: 'Mona',
      lastName: 'Hassan',
      avatar: null,
      role: 'OWNER',
      companyId: 'company-1',
      isActive: true,
      company: { id: 'company-1', isActive: true },
    });

    const { state, nonce } = googleSignin.buildState({ next: '/dashboard' });
    const res = buildRes();
    await googleSigninController.handleCallback(
      { query: { state, code: 'auth-code' }, headers: {}, cookies: { g_signin_nonce: nonce } },
      res,
      jest.fn(),
    );

    expect(axios.post).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/token',
      expect.any(String),
      expect.objectContaining({ headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }),
    );
    expect(res.cookies.find((cookie) => cookie.name === 'refreshToken')).toBeTruthy();
    expect(res.redirectUrl).toContain('/auth/google/callback');
    expect(res.redirectUrl).toContain('next=%2Fdashboard');
  });

  it('callback بريد جديد → signup token وتحويل لشاشة تسجيل التاجر', async () => {
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    mockPrisma.user.findFirst.mockResolvedValueOnce(null);

    const { state, nonce } = googleSignin.buildState({});
    const res = buildRes();
    await googleSigninController.handleCallback(
      { query: { state, code: 'auth-code' }, headers: {}, cookies: { g_signin_nonce: nonce } },
      res,
      jest.fn(),
    );

    expect(res.redirectUrl).toContain('/auth/google-signup?signup=');
    const token = decodeURIComponent(res.redirectUrl.split('signup=')[1]);
    expect(googleSignin.verifySignupToken(token)).toMatchObject({ email: 'owner@example.com' });
  });

  it('callback مستخدم موقوف → google_error=user_inactive', async () => {
    verifyIdTokenMock.mockResolvedValueOnce(okTicket(googlePayload()));
    mockPrisma.user.findFirst.mockResolvedValueOnce({
      id: 'user-2',
      email: 'owner@example.com',
      role: 'OWNER',
      companyId: 'company-1',
      isActive: false,
      company: { id: 'company-1', isActive: true },
    });

    const { state, nonce } = googleSignin.buildState({});
    const res = buildRes();
    await googleSigninController.handleCallback(
      { query: { state, code: 'auth-code' }, headers: {}, cookies: { g_signin_nonce: nonce } },
      res,
      jest.fn(),
    );

    expect(res.redirectUrl).toContain('google_error=user_inactive');
    expect(res.cookies.find((cookie) => cookie.name === 'refreshToken')).toBeFalsy();
  });

  it('nonce مختلف → state_mismatch من غير أي استبدال كود', async () => {
    const { state } = googleSignin.buildState({});
    const res = buildRes();
    await googleSigninController.handleCallback(
      { query: { state, code: 'auth-code' }, headers: {}, cookies: { g_signin_nonce: 'other' } },
      res,
      jest.fn(),
    );

    expect(res.redirectUrl).toContain('google_error=state_mismatch');
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('googleRegister بيقبل signupToken بدل الـ ID token', async () => {
    const signupToken = googleSignin.signSignupToken({
      email: 'new@example.com',
      firstName: 'Nora',
      lastName: 'Ali',
      picture: null,
      subject: 'sub-new',
    });
    mockPrisma.user.findFirst.mockReset();
    mockPrisma.user.findFirst.mockResolvedValueOnce(null);
    mockPrisma.user.updateMany.mockResolvedValue({ count: 1 });

    const registerSpy = jest
      .spyOn(authController, 'register')
      .mockImplementation(async (registerReq, sink) => {
        sink.status(201).json({ success: true, data: { token: 't', user: { email: registerReq.body.email } } });
      });

    const res = buildRes();
    await googleAuthController.googleRegister(
      {
        body: { signupToken, companyName: 'متجر نور', phone: '01012345678' },
        headers: {},
        cookies: {},
      },
      res,
    );

    expect(registerSpy).toHaveBeenCalled();
    expect(res.body.success).toBe(true);
    expect(res.body.mode).toBe('signup');
    expect(mockPrisma.user.updateMany).toHaveBeenCalled();

    registerSpy.mockRestore();
  });
});
