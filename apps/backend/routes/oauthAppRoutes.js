'use strict';

/**
 * @module oauthAppRoutes
 * @description Exposes:
 *  - appManagerRouter -> /api/v1/developer/apps (JWT + company management RBAC)
 *  - oauthPublicRouter -> /api/v1/oauth (consent + token exchange + revoke)
 */

const express = require('express');
const verifyToken = require('../utils/verifyToken');
const oauthAppService = require('../services/oauthAppService');
const oauthBillingService = require('../services/oauthBillingService');

const resolveCompanyId = (req) => req.user?.effectiveCompanyId || req.user?.companyId || null;

const requireManagementRole = verifyToken.requireRole(['OWNER', 'COMPANY_ADMIN'], 'settings.manage');

// ─── 1. Developer Hub OAuth Apps Management ──────────────────────────────────
const appManagerRouter = express.Router();
appManagerRouter.use(verifyToken.authenticateToken, verifyToken.requireCompanyAccess, requireManagementRole);

appManagerRouter.get('/', async (req, res) => {
  try {
    const apps = await oauthAppService.listApps(resolveCompanyId(req));
    return res.json({ success: true, apps });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

appManagerRouter.get('/directory', async (_req, res) => {
  try {
    const apps = await oauthAppService.listPublicDirectoryApps();
    return res.json({ success: true, apps });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

appManagerRouter.post('/', async (req, res) => {
  try {
    const app = await oauthAppService.createApp({
      ownerCompanyId: resolveCompanyId(req),
      ownerUserId: req.user?.id || null,
      ...(req.body || {}),
    });
    return res.status(201).json({ success: true, app });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, code: err.code, message: err.message });
  }
});

appManagerRouter.post('/:id/rotate-secret', async (req, res) => {
  try {
    const app = await oauthAppService.rotateAppSecret(resolveCompanyId(req), req.params.id);
    if (!app) return res.status(404).json({ success: false, message: 'التطبيق غير موجود' });
    return res.json({ success: true, app });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

appManagerRouter.post('/:id/submit-review', async (req, res) => {
  try {
    const app = await oauthAppService.submitAppForReview(
      resolveCompanyId(req),
      req.params.id,
      req.body || {},
    );
    if (!app) return res.status(404).json({ success: false, message: 'التطبيق غير موجود' });
    return res.json({
      success: true,
      message: 'تم إرسال التطبيق لمراجعة النشر العام بنجاح',
      app,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      code: err.code || 'REVIEW_SUBMIT_FAILED',
      message: err.message,
    });
  }
});

appManagerRouter.patch('/:id/pricing', async (req, res) => {
  try {
    const app = await oauthAppService.updateAppPricing(resolveCompanyId(req), req.params.id, req.body || {});
    if (!app) return res.status(404).json({ success: false, message: 'التطبيق غير موجود' });
    return res.json({ success: true, message: 'تم تحديث تسعير التطبيق بنجاح', app });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, code: err.code, message: err.message });
  }
});

appManagerRouter.get('/earnings', async (req, res) => {
  try {
    const earnings = await oauthBillingService.getDeveloperAppEarnings(resolveCompanyId(req));
    return res.json({ success: true, ...earnings });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, code: err.code, message: err.message });
  }
});

appManagerRouter.post('/payout-requests', async (req, res) => {
  try {
    const payout = await oauthBillingService.createDeveloperAppPayoutRequest(
      resolveCompanyId(req),
      req.user?.id || req.user?.userId || null,
      req.body || {},
    );
    return res.status(201).json({ success: true, message: 'تم إرسال طلب سحب أرباح التطبيقات بنجاح', payout });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, code: err.code, message: err.message });
  }
});

appManagerRouter.delete('/:id', async (req, res) => {
  try {
    const deleted = await oauthAppService.deleteApp(resolveCompanyId(req), req.params.id);
    if (!deleted) return res.status(404).json({ success: false, message: 'التطبيق غير موجود' });
    return res.json({ success: true });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

appManagerRouter.get('/installed', async (req, res) => {
  try {
    const installations = await oauthAppService.listInstalledApps(resolveCompanyId(req));
    return res.json({ success: true, installations });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

appManagerRouter.delete('/installed/:installationId', async (req, res) => {
  try {
    const ok = await oauthAppService.revokeInstallation(resolveCompanyId(req), req.params.installationId);
    if (!ok) return res.status(404).json({ success: false, message: 'التثبيت غير موجود' });
    return res.json({ success: true });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

// ─── 2. OAuth 2.0 Consent + Token Exchange Endpoints ─────────────────────────
const oauthPublicRouter = express.Router();

// Consent UI probe (authenticated store owner/admin)
oauthPublicRouter.get(
  '/authorize-info',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  requireManagementRole,
  async (req, res) => {
    try {
      const clientId = String(req.query.client_id || '').trim();
      const redirectUri = String(req.query.redirect_uri || '').trim();
      const scopeRaw = String(req.query.scope || '').trim();
      const codeChallenge = String(req.query.code_challenge || '').trim();
      const codeChallengeMethod = String(req.query.code_challenge_method || '').trim();
      if (codeChallenge && codeChallengeMethod && !['S256', 'plain'].includes(codeChallengeMethod)) {
        return res.status(400).json({ success: false, code: 'INVALID_PKCE_METHOD', message: 'طريقة PKCE المدعومة هي S256 أو plain فقط' });
      }
      const app = await oauthAppService.getAppByClientId(clientId, redirectUri || null);
      if (!app) return res.status(404).json({ success: false, code: 'APP_NOT_FOUND', message: 'التطبيق غير موجود' });
      const requested = scopeRaw
        ? scopeRaw.split(/[\s,]+/).filter((s) => (app.scopes || []).includes(s))
        : (app.scopes || []);
      const billing = await oauthAppService.getConsentBillingInfo(app, resolveCompanyId(req));
      return res.json({
        success: true,
        app: {
          name: app.name,
          description: app.description,
          clientId: app.clientId,
          pricingModel: app.pricingModel || 'FREE',
          price: Number(app.price || 0),
          trialDays: Number(app.trialDays || 0),
          currency: app.currency || 'EGP',
        },
        billing,
        requestedScopes: requested,
        pkceEnabled: Boolean(codeChallenge),
        redirectUri: redirectUri || (app.redirectUris && app.redirectUris[0]) || '',
      });
    } catch (err) {
      return res.status(err.statusCode || 400).json({ success: false, code: err.code, message: err.message });
    }
  },
);

// Approve consent -> issue one-time authorization code + redirectUrl
oauthPublicRouter.post(
  '/authorize',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  requireManagementRole,
  async (req, res) => {
    try {
      const {
        client_id,
        clientId,
        redirect_uri,
        redirectUri,
        scope,
        state,
        code_challenge,
        codeChallenge,
        code_challenge_method,
        codeChallengeMethod,
      } = req.body || {};
      const resolvedRedirect = redirect_uri || redirectUri;
      const result = await oauthAppService.createAuthorizationCode({
        clientId: client_id || clientId,
        companyId: resolveCompanyId(req),
        userId: req.user?.id || null,
        redirectUri: resolvedRedirect,
        scope,
        codeChallenge: code_challenge || codeChallenge,
        codeChallengeMethod: code_challenge_method || codeChallengeMethod,
      });
      const url = new URL(resolvedRedirect);
      url.searchParams.set('code', result.code);
      if (state) url.searchParams.set('state', String(state));
      return res.json({
        success: true,
        code: result.code,
        expiresIn: result.expiresIn,
        scopes: result.scopes,
        redirectUrl: url.toString(),
      });
    } catch (err) {
      return res.status(err.statusCode || 400).json({ success: false, code: err.code, message: err.message });
    }
  },
);

// Public token exchange (authorization_code & refresh_token)
oauthPublicRouter.post('/token', async (req, res) => {
  try {
    const body = req.body || {};
    const grantType = String(body.grant_type || 'authorization_code');
    const clientId = body.client_id || body.clientId;
    const clientSecret = body.client_secret || body.clientSecret;

    if (grantType === 'refresh_token') {
      const tokens = await oauthAppService.refreshAccessToken({
        clientId,
        clientSecret,
        refreshToken: body.refresh_token || body.refreshToken,
      });
      return res.json({ success: true, ...tokens });
    }

    if (grantType === 'authorization_code') {
      const tokens = await oauthAppService.exchangeCodeForToken({
        clientId,
        clientSecret,
        code: body.code,
        redirectUri: body.redirect_uri || body.redirectUri,
        codeVerifier: body.code_verifier || body.codeVerifier,
      });
      return res.json({ success: true, ...tokens });
    }

    return res.status(400).json({ success: false, error: 'unsupported_grant_type' });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ success: false, error: err.code || 'oauth_error', message: err.message });
  }
});

module.exports = { appManagerRouter, oauthPublicRouter };
