/**
 * One-click Gmail: lets the assistant send from the company's own Gmail, nothing else.
 *
 *  POST /api/v1/agent/connections/gmail/start → { url } of Google's consent screen (owner or admin)
 *  GET  /api/v1/google-ads/oauth/callback     → same registered address as sign-in; other states pass through
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../utils/jwtSecret');
const { OAUTH_AUTH_URL, getSigninConfig, getFrontendBaseUrl, exchangeCode } = require('../services/googleSignin');
const { verifyGoogleIdToken } = require('../services/googleIdentity');
const { GMAIL_SEND_SCOPE, canLinkGmail, gmailConfig } = require('../services/companyEmailService');
const agentConnectionsService = require('../services/agentConnectionsService');

const PURPOSE = 'gmail_connect';
const NONCE_COOKIE = 'gmail_connect_nonce';
const TTL_SECONDS = 10 * 60;

function start(req, res, companyId) {
  if (!canLinkGmail(companyId)) return res.status(403).json({ success: false, error: 'ربط Gmail لسه مش متاح' });
  const { enabled, clientId, redirectUri } = getSigninConfig();
  if (!enabled) return res.status(503).json({ success: false, error: 'ربط Gmail غير متاح دلوقتي' });

  // The cookie ties Google's answer to this browser: a link passed to someone else cannot link their mailbox here.
  const nonce = crypto.randomBytes(16).toString('hex');
  const state = jwt.sign({ purpose: PURPOSE, companyId, userId: req.user?.id || null, nonce }, getJwtSecret(), {
    expiresIn: TTL_SECONDS,
  });
  res.cookie(NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: TTL_SECONDS * 1000,
    path: '/',
  });

  const url = new URL(OAUTH_AUTH_URL);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: `openid email ${GMAIL_SEND_SCOPE}`,
    state,
    access_type: 'offline',
    prompt: 'select_account consent',
  }).toString();
  return res.json({ success: true, url: url.toString() });
}

async function handleCallback(req, res, next) {
  let payload;
  try {
    payload = jwt.verify(String(req.query?.state || ''), getJwtSecret());
  } catch (_) {
    return next();
  }
  if (payload?.purpose !== PURPOSE) return next();

  const finish = (status) => {
    res.clearCookie(NONCE_COOKIE, { path: '/' });
    return res.redirect(302, `${getFrontendBaseUrl(req)}/connect/gmail?status=${status}`);
  };

  try {
    if (!payload.companyId || !payload.nonce || req.cookies?.[NONCE_COOKIE] !== payload.nonce) return finish('failed');
    if (req.query.error || !req.query.code) return finish('cancelled');

    const tokens = await exchangeCode(req.query.code);
    // Google lets people untick a permission and still continue.
    if (!String(tokens.scope || '').split(' ').includes(GMAIL_SEND_SCOPE)) return finish('permission');
    if (!tokens.refresh_token) return finish('failed');

    const identity = await verifyGoogleIdToken(tokens.id_token, getSigninConfig().clientId);
    await agentConnectionsService.replaceMailbox(payload.companyId, {
      label: 'Gmail',
      config: gmailConfig(identity.email, tokens.refresh_token),
      createdBy: payload.userId,
    });
    return finish('connected');
  } catch (error) {
    console.error('[GMAIL-CONNECT] callback failed:', error?.response?.status || error?.message);
    return finish('failed');
  }
}

module.exports = { start, handleCallback };
