const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { getJwtSecret } = require('../utils/jwtSecret');
const envConfig = require('../config/environment');
const tiktokOAuthService = require('../services/tiktok/tiktokOAuthService');

const TIKTOK_LOGIN_SCOPE = 'user.info.basic';
const TIKTOK_DEFAULT_EXPIRES_IN = '7d';

const getPrisma = () => getSharedPrismaClient();

function signState(payloadB64) {
  return crypto.createHmac('sha256', getJwtSecret()).update(payloadB64).digest('base64url');
}

function encodeState(payload) {
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${payloadB64}.${signState(payloadB64)}`;
}

function decodeState(state) {
  try {
    const raw = String(state || '');
    const separator = raw.lastIndexOf('.');
    if (separator <= 0) return null;
    const payloadB64 = raw.slice(0, separator);
    const signature = raw.slice(separator + 1);
    const expected = signState(payloadB64);
    if (signature.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
    return JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch (err) {
    return null;
  }
}

function safeRedirectPath(redirect, fallback) {
  if (typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
    return redirect;
  }
  return fallback || '/';
}

exports.login = async (req, res) => {
  try {
    const companyId = String(req.query.companyId || '').trim();
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId مطلوب' });
    }

    const redirect = safeRedirectPath(req.query.redirect, '/account');
    const state = encodeState({ companyId, redirect });

    const settings = await tiktokOAuthService.getSettings(companyId);
    const credentials = await tiktokOAuthService.getResolvedCredentials(settings);
    if (!credentials.clientId || !credentials.clientSecret) {
      return res.redirect(`${redirect}?tiktokAuth=error`);
    }

    const redirectUri = await tiktokOAuthService.getResolvedRedirectUri(settings);
    const authUrl = tiktokOAuthService.buildAuthUrl(
      credentials.clientId,
      redirectUri,
      TIKTOK_LOGIN_SCOPE,
      state,
    );
    return res.redirect(authUrl);
  } catch (error) {
    console.error('❌ [TIKTOK-AUTH] login error:', error);
    const companyId = String(req.query.companyId || '').trim();
    const redirect = safeRedirectPath(req.query.redirect, companyId ? `/${companyId}` : '/');
    return res.redirect(`${redirect}?tiktokAuth=error`);
  }
};

exports.callback = async (req, res) => {
  try {
    const { code, state, error } = req.query;

    const decoded = decodeState(state);
    const companyId = decoded?.companyId;
    const fallbackRedirect = companyId ? `/${companyId}` : '/';
    const redirect = safeRedirectPath(decoded?.redirect, fallbackRedirect);
    const frontendBase = String(envConfig.frontendUrl || '').replace(/\/+$/, '');
    const redirectTarget =
      decoded?.mode === 'publish' && frontendBase ? `${frontendBase}${redirect}` : redirect;

    if (error || !code || !companyId) {
      return res.redirect(`${redirectTarget}?tiktokAuth=error`);
    }

    const settings = await tiktokOAuthService.getSettings(companyId);
    const credentials = await tiktokOAuthService.getResolvedCredentials(settings);
    if (!credentials.clientId || !credentials.clientSecret) {
      return res.redirect(`${redirectTarget}?tiktokAuth=error`);
    }

    const redirectUri = await tiktokOAuthService.getResolvedRedirectUri(settings);
    const rawToken = await tiktokOAuthService.exchangeCodeForToken(
      code,
      redirectUri,
      credentials.clientId,
      credentials.clientSecret,
    );

    const tokenData = {
      open_id: rawToken?.open_id ?? rawToken?.data?.open_id,
      access_token: rawToken?.access_token ?? rawToken?.data?.access_token,
      refresh_token: rawToken?.refresh_token ?? rawToken?.data?.refresh_token,
      expires_in: rawToken?.expires_in ?? rawToken?.data?.expires_in,
      scope: rawToken?.scope ?? rawToken?.data?.scope,
    };

    if (!tokenData.access_token) {
      return res.redirect(`${redirectTarget}?tiktokAuth=error`);
    }

    await tiktokOAuthService.saveToken(companyId, tokenData);

    if (decoded?.mode === 'publish') {
      const userInfo = await tiktokOAuthService.fetchUserInfo(tokenData.access_token);
      const openId = userInfo?.open_id || tokenData.open_id;
      if (!openId) {
        return res.redirect(`${redirectTarget}?tiktokAuth=error`);
      }
      await tiktokOAuthService.upsertAccount(companyId, {
        openId,
        displayName: userInfo?.display_name || null,
        avatarUrl: userInfo?.avatar_url || null,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token || null,
        tokenExpiresAt: tokenData.expires_in
          ? new Date(Date.now() + Number(tokenData.expires_in) * 1000)
          : null,
        scopes: Array.isArray(tokenData.scope) ? tokenData.scope.join(',') : tokenData.scope || null,
        source: 'oauth',
        status: 'connected',
        lastSyncedAt: new Date(),
      });
      const frontendBase = String(envConfig.frontendUrl || '').replace(/\/+$/, '');
      const target = frontendBase ? `${frontendBase}${redirect}` : redirect;
      const separator = target.includes('?') ? '&' : '?';
      return res.redirect(`${target}${separator}tiktokAuth=publish_success`);
    }

    const userInfo = await tiktokOAuthService.fetchUserInfo(tokenData.access_token);
    const openId = userInfo?.open_id;
    if (!openId) {
      return res.redirect(`${redirectTarget}?tiktokAuth=error`);
    }

    const prisma = getPrisma();
    let customer = await prisma.customer.findUnique({
      where: { tiktokId_companyId: { tiktokId: openId, companyId } },
    });

    if (!customer) {
      customer = await prisma.customer.create({
        data: {
          firstName: userInfo?.display_name || 'TikTok',
          lastName: 'User',
          tiktokId: openId,
          companyId,
          status: 'LEAD',
        },
      });
    }

    const token = jwt.sign(
      {
        userId: customer.id,
        customerId: customer.id,
        role: 'CUSTOMER',
        companyId: customer.companyId,
      },
      getJwtSecret(),
      { expiresIn: TIKTOK_DEFAULT_EXPIRES_IN }
    );

    const separator = redirect.includes('?') ? '&' : '?';
    return res.redirect(`${redirect}${separator}tiktokAuth=success&token=${encodeURIComponent(token)}`);
  } catch (err) {
    console.error('❌ [TIKTOK-AUTH] callback error:', err);
    const decoded = decodeState(req.query.state);
    const companyId = decoded?.companyId;
    const redirect = safeRedirectPath(decoded?.redirect, companyId ? `/${companyId}` : '/');
    const frontendBase = String(envConfig.frontendUrl || '').replace(/\/+$/, '');
    const redirectTarget =
      decoded?.mode === 'publish' && frontendBase ? `${frontendBase}${redirect}` : redirect;
    return res.redirect(`${redirectTarget}?tiktokAuth=error`);
  }
};

exports.me = async (req, res) => {
  try {
    const customerId = req.user?.customerId || req.user?.userId || req.user?.id;
    const companyId = req.user?.companyId;

    if (!customerId || !companyId) {
      return res.status(401).json({ success: false, message: 'رمز المصادقة غير صحيح' });
    }

    const prisma = getPrisma();
    const customer = await prisma.customer.findFirst({
      where: { id: customerId, companyId },
    });

    if (!customer) {
      return res.status(401).json({ success: false, message: 'العميل غير موجود' });
    }

    return res.json({
      success: true,
      data: {
        id: customer.id,
        name: `${customer.firstName} ${customer.lastName}`.trim(),
        firstName: customer.firstName,
        lastName: customer.lastName,
        tiktokId: customer.tiktokId,
        email: customer.email,
        phone: customer.phone,
      },
    });
  } catch (error) {
    console.error('❌ [TIKTOK-AUTH] me error:', error);
    return res.status(500).json({ success: false, message: 'حدث خطأ أثناء تحميل بيانات العميل' });
  }
};

/**
 * Returns a TikTok authorize URL that asks for content-publishing scopes.
 * Called by the dashboard with the JWT (not a browser redirect), so the
 * company context cannot be forged.
 */
exports.getPublishUrl = async (req, res) => {
  try {
    const companyId = String(req.user?.companyId || '').trim();
    if (!companyId) {
      return res.status(401).json({ success: false, message: 'غير مصرح' });
    }

    const settings = await tiktokOAuthService.getSettings(companyId);
    const credentials = await tiktokOAuthService.getResolvedCredentials(settings);
    const redirectUri = await tiktokOAuthService.getResolvedRedirectUri(settings);

    const missing = [];
    if (!credentials.clientId) {
      missing.push(credentials.source === 'own' ? 'TikTok Client Key' : 'TIKTOK_CLIENT_KEY');
    }
    if (!credentials.clientSecret) {
      missing.push(
        credentials.source === 'own' ? 'TikTok Client Secret' : 'TIKTOK_CLIENT_SECRET',
      );
    }
    if (!redirectUri) missing.push('TIKTOK_REDIRECT_URI');
    if (missing.length) {
      return res.status(400).json({
        success: false,
        error: `ناقص إعدادات TikTok: ${missing.join(', ')}`,
        missing,
      });
    }

    const state = encodeState({
      companyId,
      redirect: '/publishing/channels',
      mode: 'publish',
    });
    const url = tiktokOAuthService.buildAuthUrl(
      credentials.clientId,
      redirectUri,
      tiktokOAuthService.TIKTOK_PUBLISH_SCOPES,
      state,
    );

    return res.json({ success: true, data: { url, scopes: tiktokOAuthService.TIKTOK_PUBLISH_SCOPES } });
  } catch (error) {
    console.error('❌ [TIKTOK-AUTH] publish url error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تجهيز رابط ربط TikTok' });
  }
};

exports.getPublishingSettings = async (req, res) => {
  try {
    const companyId = String(req.user?.companyId || '').trim();
    if (!companyId) {
      return res.status(401).json({ success: false, message: 'غير مصرح' });
    }

    const [settings, account] = await Promise.all([
      tiktokOAuthService.getSettings(companyId),
      tiktokOAuthService.getAccount(companyId),
    ]);
    const resolved = await tiktokOAuthService.getResolvedCredentials(settings);
    const redirectUri = await tiktokOAuthService.getResolvedRedirectUri(settings);
    const appMode = tiktokOAuthService.getAppMode(settings);

    return res.json({
      success: true,
      data: {
        appMode,
        source: resolved.source,
        clientKey: appMode === 'own' ? settings?.clientKey || '' : '',
        hasClientSecret:
          appMode === 'own'
            ? Boolean(settings?.clientSecret)
            : resolved.source === 'db' || resolved.source === 'env',
        platformConfigured: resolved.source === 'db' || resolved.source === 'env',
        ownConfigured: Boolean(settings?.clientKey && settings?.clientSecret),
        redirectUri: redirectUri || '',
        publishScopes: tiktokOAuthService.TIKTOK_PUBLISH_SCOPES,
        account: account
          ? {
              openId: account.openId,
              displayName: account.displayName,
              scopes: account.scopes,
              hasPublishScope: tiktokOAuthService.hasPublishScope(account.scopes),
              status: account.status,
            }
          : null,
      },
    });
  } catch (error) {
    console.error('❌ [TIKTOK-AUTH] get settings error:', error);
    return res.status(500).json({ success: false, message: 'تعذر تحميل إعدادات TikTok' });
  }
};

exports.savePublishingSettings = async (req, res) => {
  try {
    const companyId = String(req.user?.companyId || '').trim();
    if (!companyId) {
      return res.status(401).json({ success: false, message: 'غير مصرح' });
    }

    const { appMode, clientKey, clientSecret } = req.body || {};
    await tiktokOAuthService.saveAppSettings(companyId, {
      appMode: appMode === 'own' || appMode === 'platform' ? appMode : undefined,
      clientKey: clientKey === undefined ? undefined : String(clientKey),
      clientSecret: clientSecret === undefined ? undefined : String(clientSecret),
    });

    return res.json({ success: true });
  } catch (error) {
    console.error('❌ [TIKTOK-AUTH] save settings error:', error);
    return res.status(500).json({ success: false, message: 'تعذر حفظ إعدادات TikTok' });
  }
};
