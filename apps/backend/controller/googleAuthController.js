/**
 * Google Sign-In — دخول وتأسيس حساب تاجر بجوجل.
 *
 * المسارين:
 *  - POST /api/v1/auth/google          ← مستخدم موجود → جلسة، أو إشارة «سجّل شركة»
 *  - POST /api/v1/auth/google/register ← بريد جديد → بيعيد استخدام authController.register
 *    (نفس منطق الشركة/التجربة/الأبلكيشنز) بباسورد عشوائي غير معروف لأحد + تعليم البريد موثّق.
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const {
  getSharedPrismaClient,
  initializeSharedDatabase,
} = require('../services/sharedDatabase');
const { getJwtSecret, getJwtRefreshSecret } = require('../utils/jwtSecret');
const {
  verifyGoogleIdToken,
  GoogleIdentityError,
} = require('../services/googleIdentity');
const { verifySignupToken } = require('../services/googleSignin');
const twoFactorService = require('../services/twoFactorService');
const authController = require('./authController');

const SYSTEM_ROLES = ['SUPER_ADMIN', 'Project Manager', 'Team Lead', 'Developer', 'Tester'];
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const normalizeEmail = (value = '') => String(value).trim().toLowerCase();

const setRefreshCookie = (res, refreshToken) => {
  if (typeof res?.cookie !== 'function') return;
  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
    path: '/',
  });
};

const issueSessionTokens = (user, headers = {}) => {
  const isMobileClient =
    headers['x-platform'] === 'capacitor' ||
    /Capacitor|Android.*wv|maxp-mobile/i.test(String(headers['user-agent'] || ''));
  const tokenExpiry = isMobileClient ? '7d' : '8h';
  const refreshTokenExpiry = isMobileClient ? '90d' : '7d';

  const token = jwt.sign(
    {
      userId: user.id,
      email: user.email,
      role: user.role,
      merchantId: user.merchantId || null,
      companyId: user.companyId || null,
    },
    getJwtSecret(),
    { expiresIn: tokenExpiry },
  );

  const refreshToken = jwt.sign(
    {
      userId: user.id,
      role: user.role,
      merchantId: user.merchantId || null,
      companyId: user.companyId || null,
    },
    getJwtRefreshSecret(),
    { expiresIn: refreshTokenExpiry },
  );

  return { token, refreshToken };
};

const logAuthActivity = (prisma, { userId, companyId, action, description, metadata }) => {
  try {
    Promise.resolve(
      prisma.activityLog.create({
        data: {
          userId: userId || null,
          companyId: companyId || null,
          category: 'AUTH',
          action,
          description,
          targetType: 'USER',
          targetId: userId || null,
          severity: 'LOW',
          isSuccess: true,
          metadata: JSON.stringify(metadata),
        },
      }),
    ).catch(() => {
      /* سجل النشاط مش لازم يفشّل الدخول */
    });
  } catch (_) {
    /* صامت بالقصد */
  }
};

const handleGoogleError = (res, error) => {
  if (error instanceof GoogleIdentityError) {
    return res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }
  if (/JsonWebTokenError|TokenExpiredError|NotBeforeError/.test(String(error?.name || ''))) {
    return res.status(401).json({
      success: false,
      code: 'SIGNUP_TOKEN_INVALID',
      message: 'انتهت صلاحية طلب التسجيل — جرّب الدخول بجوجل تاني',
    });
  }
  console.error('[AUTH-GOOGLE] Failed:', error);
  return res.status(500).json({
    success: false,
    code: 'GOOGLE_AUTH_FAILED',
    message: 'فشل تسجيل الدخول بجوجل، جرّب تاني',
  });
};

/**
 * يحوّل هوية جوجل لحساب منصة جاهز للدخول — بيستخدمه مسار الـ ID token
 * ومسار الـ redirect مع نفس قواعد الأمان.
 */
const resolveGoogleUser = async (identity) => {
  const prisma = getSharedPrismaClient();
  const user = await prisma.user.findFirst({
    where: { email: { equals: identity.email, mode: 'insensitive' } },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      avatar: true,
      role: true,
      merchantId: true,
      companyId: true,
      isActive: true,
      company: { select: { id: true, isActive: true } },
    },
  });

  if (!user) return { user: null };

  if (!user.isActive) {
    return {
      user: null,
      error: { code: 'USER_INACTIVE', statusCode: 401, message: 'الحساب غير مفعل' },
    };
  }

  if (!user.companyId && !SYSTEM_ROLES.includes(user.role)) {
    return {
      user: null,
      error: { code: 'NO_COMPANY', statusCode: 403, message: 'الحساب غير مرتبط بشركة' },
    };
  }

  if (user.company && user.company.isActive === false) {
    return {
      user: null,
      error: { code: 'COMPANY_INACTIVE', statusCode: 401, message: 'حساب الشركة غير مفعل' },
    };
  }

  return { user };
};

const googleLogin = async (req, res) => {
  try {
    // التحقق من جوجل أولاً (بدون داتابيز) قبل أي استعلام
    const identity = await verifyGoogleIdToken(req.body?.idToken);
    await initializeSharedDatabase();
    const prisma = getSharedPrismaClient();

    const { user, error } = await resolveGoogleUser(identity);

    if (error) {
      return res.status(error.statusCode).json({
        success: false,
        code: error.code,
        message: error.message,
      });
    }

    if (!user) {
      return res.json({
        success: true,
        mode: 'signup_required',
        profile: {
          email: identity.email,
          firstName: identity.firstName,
          lastName: identity.lastName,
          picture: identity.picture,
        },
      });
    }

    if (await twoFactorService.isEnabled(user.id)) {
      return res.status(403).json({
        success: false,
        code: 'TWO_FACTOR_REQUIRED',
        message: 'هذا الحساب محمي بالتحقق بخطوتين — سجّل الدخول بالبريد الإلكتروني وكلمة المرور',
      });
    }

    const { token, refreshToken } = issueSessionTokens(user, req.headers || {});
    setRefreshCookie(res, refreshToken);

    prisma.user
      .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
      .catch(() => {});

    logAuthActivity(prisma, {
      userId: user.id,
      companyId: user.companyId,
      action: 'LOGIN_SUCCESS',
      description: `تسجيل دخول بجوجل: ${user.email}`,
      metadata: {
        source: 'googleAuthController.googleLogin',
        provider: 'google',
        ip: (req.headers['cf-connecting-ip'] || req.ip || '').toString().trim() || null,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 500),
      },
    });

    return res.json({
      success: true,
      mode: 'login',
      message: 'تم تسجيل الدخول بنجاح',
      data: {
        token,
        refreshToken,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          avatar: user.avatar,
          role: user.role,
          companyId: user.companyId,
        },
      },
    });
  } catch (error) {
    return handleGoogleError(res, error);
  }
};

const googleRegister = async (req, res) => {
  try {
    const signupToken = req.body?.signupToken;
    const identity = signupToken
      ? verifySignupToken(signupToken)
      : await verifyGoogleIdToken(req.body?.idToken);
    const { companyName, phone, timezone, businessSpecialtySlug, businessSpecialtyId, promoCode } =
      req.body || {};

    if (!String(companyName || '').trim()) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_COMPANY_NAME',
        message: 'اسم الشركة مطلوب',
      });
    }
    if (!String(phone || '').trim()) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_PHONE',
        message: 'رقم الموبايل مطلوب',
      });
    }

    await initializeSharedDatabase();
    const prisma = getSharedPrismaClient();
    const existing = await prisma.user.findFirst({
      where: { email: { equals: identity.email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'البريد ده مسجّل بالفعل — سجّل الدخول بجوجل',
      });
    }

    // باسورد عشوائي غير معروف لأي حد؛ الحساب بيدخل بجوجل فقط
    // (ويقدر يعمل «نسيت كلمة المرور» لو حب يستخدم دخول عادي بعدين).
    const randomPassword = crypto.randomBytes(32).toString('hex');

    const registerRequest = Object.create(req);
    const fallbackName = String(identity.email).split('@')[0];
    registerRequest.body = {
      email: identity.email,
      password: randomPassword,
      firstName: String(identity.firstName || fallbackName).trim(),
      lastName: String(identity.lastName || identity.firstName || fallbackName).trim(),
      companyName: String(companyName).trim(),
      phone: String(phone).trim(),
      timezone,
      promoCode,
      businessSpecialtySlug,
      businessSpecialtyId,
      source: 'google-signup',
      google: true,
    };

    const captured = { statusCode: 200, payload: null };
    const sink = {
      status(code) {
        captured.statusCode = code;
        return sink;
      },
      json(payload) {
        captured.payload = payload;
        return sink;
      },
      cookie(...args) {
        if (typeof res.cookie === 'function') res.cookie(...args);
        return sink;
      },
      setHeader(...args) {
        if (typeof res.setHeader === 'function') res.setHeader(...args);
        return sink;
      },
    };

    await authController.register(registerRequest, sink);

    if (captured.payload?.success) {
      await prisma.user
        .updateMany({
          where: { email: { equals: identity.email, mode: 'insensitive' } },
          data: {
            isEmailVerified: true,
            emailVerifiedAt: new Date(),
            ...(identity.picture ? { avatar: identity.picture } : {}),
          },
        })
        .catch((error) => {
          console.warn('[AUTH-GOOGLE] Failed to mark email verified:', error?.message);
        });
      captured.payload.mode = 'signup';
    }

    return res
      .status(captured.statusCode || 200)
      .json(captured.payload || { success: false, message: 'فشل إنشاء الحساب' });
  } catch (error) {
    return handleGoogleError(res, error);
  }
};

module.exports = {
  googleLogin,
  googleRegister,
  resolveGoogleUser,
  issueSessionTokens,
  setRefreshCookie,
  logAuthActivity,
  SYSTEM_ROLES,
};
