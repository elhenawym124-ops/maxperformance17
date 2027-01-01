/**
 * Google Sign-In — redirect flow controller.
 *
 *  GET /api/v1/auth/google/start            → يحوّل المستخدم على شاشة جوجل
 *  GET /api/v1/google-ads/oauth/callback    → يلتقط الرد *لو* الـ state بتاعنا،
 *                                             غير كده بيسيب مسار Google Ads زي ما هو (next()).
 */

const {
  getSigninConfig,
  getFrontendBaseUrl,
  buildState,
  verifyState,
  buildAuthUrl,
  exchangeCode,
  signSignupToken,
} = require('../services/googleSignin');
const {
  verifyGoogleIdToken,
  GoogleIdentityError,
} = require('../services/googleIdentity');
const {
  getSharedPrismaClient,
  initializeSharedDatabase,
} = require('../services/sharedDatabase');
const twoFactorService = require('../services/twoFactorService');
const {
  resolveGoogleUser,
  issueSessionTokens,
  setRefreshCookie,
  logAuthActivity,
} = require('./googleAuthController');

const NONCE_COOKIE = 'g_signin_nonce';
const NONCE_TTL_MS = 10 * 60 * 1000;

const failRedirect = (res, code) => {
  const frontend = getFrontendBaseUrl(res.req || {});
  return res.redirect(302, `${frontend}/auth/login?google_error=${encodeURIComponent(code)}`);
};

const ERROR_CODES = {
  USER_INACTIVE: 'user_inactive',
  NO_COMPANY: 'no_company',
  COMPANY_INACTIVE: 'company_inactive',
};

const start = (req, res) => {
  const { enabled } = getSigninConfig();
  if (!enabled) {
    return failRedirect(res, 'disabled');
  }

  const { state, nonce } = buildState({ next: req.query?.next });

  res.cookie(NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: NONCE_TTL_MS,
    path: '/',
  });

  return res.redirect(302, buildAuthUrl({ state }));
};

const handleCallback = async (req, res, next) => {
  const state = req.query?.state;
  if (!state) return next();

  let payload;
  try {
    payload = verifyState(state);
  } catch (_) {
    // مش state بتاعنا (مثلاً Google Ads) — سيبه للراوت الأصلي
    return next();
  }

  try {
    const frontend = getFrontendBaseUrl(req);
    const cookieNonce = req.cookies?.[NONCE_COOKIE];
    if (cookieNonce && cookieNonce !== payload.nonce) {
      return failRedirect(res, 'state_mismatch');
    }

    if (req.query?.error) {
      return failRedirect(res, String(req.query.error).slice(0, 40));
    }

    const code = req.query?.code;
    if (!code) return failRedirect(res, 'missing_code');

    const { clientId } = getSigninConfig();
    const tokenData = await exchangeCode(code);
    if (!tokenData?.id_token) return failRedirect(res, 'missing_id_token');

    const identity = await verifyGoogleIdToken(tokenData.id_token, clientId);

    await initializeSharedDatabase();
    const prisma = getSharedPrismaClient();
    const { user, error } = await resolveGoogleUser(identity);

    if (error) {
      return failRedirect(res, ERROR_CODES[error.code] || 'login_blocked');
    }

    if (!user) {
      const signupToken = signSignupToken(identity);
      return res.redirect(
        302,
        `${frontend}/auth/google-signup?signup=${encodeURIComponent(signupToken)}`,
      );
    }

    if (await twoFactorService.isEnabled(user.id)) {
      return failRedirect(res, 'two_factor_required');
    }

    const { refreshToken } = issueSessionTokens(user, {});
    setRefreshCookie(res, refreshToken);
    res.clearCookie(NONCE_COOKIE, { path: '/' });

    prisma.user
      .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
      .catch(() => {});

    logAuthActivity(prisma, {
      userId: user.id,
      companyId: user.companyId,
      action: 'LOGIN_SUCCESS',
      description: `تسجيل دخول بجوجل (redirect): ${user.email}`,
      metadata: {
        source: 'googleSigninController.handleCallback',
        provider: 'google',
        mode: 'redirect',
        userAgent: String(req.headers?.['user-agent'] || '').slice(0, 500),
      },
    });

    const nextParam = payload.next ? `?next=${encodeURIComponent(payload.next)}` : '';
    return res.redirect(302, `${frontend}/auth/google/callback${nextParam}`);
  } catch (error) {
    if (error instanceof GoogleIdentityError) {
      return failRedirect(res, error.code.toLowerCase());
    }
    console.error('[AUTH-GOOGLE-REDIRECT] callback failed:', error?.message);
    return failRedirect(res, 'exchange_failed');
  }
};

module.exports = { start, handleCallback };
