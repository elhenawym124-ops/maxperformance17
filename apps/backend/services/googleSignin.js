/**
 * Google Sign-In — تدفّق الـ redirect (OAuth 2.0 authorization code).
 *
 * ليه redirect مش GIS popup: جوجل بترفض الـ popup لو الـ origin مش مسجّل على الـ
 * OAuth client (`The given origin is not allowed for the given client ID`).
 * مسار الـ redirect بيحتاج بس Redirect URI مسجّل — وبنستخدم نفس الـ URI المسجّل
 * بتاع تكامل Google Ads، فمفيش أي تعديل مطلوب في Google Cloud Console.
 */

const jwt = require('jsonwebtoken');
const axios = require('axios');
const { getJwtSecret } = require('../utils/jwtSecret');

const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SIGNIN_SCOPE = 'openid email profile';
const STATE_TTL = '10m';

const safeNextPath = (value) => {
  const raw = String(value || '').trim();
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null;
  return raw.slice(0, 300);
};

const getSigninConfig = () => {
  const clientId = String(
    process.env.GOOGLE_SIGNIN_CLIENT_ID ||
      process.env.GOOGLE_CLIENT_ID ||
      process.env.GOOGLE_ADS_CLIENT_ID ||
      '',
  ).trim();
  const clientSecret = String(
    process.env.GOOGLE_SIGNIN_CLIENT_SECRET || process.env.GOOGLE_ADS_CLIENT_SECRET || '',
  ).trim();
  const redirectUri = String(
    process.env.GOOGLE_SIGNIN_REDIRECT_URI ||
      process.env.GOOGLE_ADS_REDIRECT_URI ||
      'https://maxp.online/api/v1/google-ads/oauth/callback',
  ).trim();

  return {
    clientId,
    clientSecret,
    redirectUri,
    enabled: Boolean(clientId && clientSecret && redirectUri),
  };
};

const getFrontendBaseUrl = (req) => {
  const configured = String(
    process.env.GOOGLE_SIGNIN_FRONTEND_URL ||
      process.env.GOOGLE_ADS_FRONTEND_URL ||
      process.env.FRONTEND_URL ||
      process.env.PUBLIC_APP_URL ||
      '',
  ).trim();
  if (configured) return configured.replace(/\/+$/, '');

  if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
    return 'https://maxp.online';
  }

  const origin = String(req?.headers?.origin || '').trim();
  if (origin) return origin.replace(/\/+$/, '');

  return 'http://localhost:3001';
};

const buildState = ({ next } = {}) => {
  const nonce = require('crypto').randomBytes(16).toString('hex');
  const state = jwt.sign(
    { purpose: 'google_signin', next: safeNextPath(next), nonce },
    getJwtSecret(),
    { expiresIn: STATE_TTL },
  );
  return { state, nonce };
};

const verifyState = (state) => {
  const payload = jwt.verify(String(state || ''), getJwtSecret());
  if (!payload || payload.purpose !== 'google_signin') {
    const error = new Error('Invalid Google sign-in state');
    error.code = 'INVALID_STATE';
    throw error;
  }
  return payload;
};

const buildAuthUrl = ({ state }) => {
  const { clientId, redirectUri } = getSigninConfig();
  const url = new URL(OAUTH_AUTH_URL);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', SIGNIN_SCOPE);
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('access_type', 'online');
  url.searchParams.set('include_granted_scopes', 'true');
  return url.toString();
};

const exchangeCode = async (code) => {
  const { clientId, clientSecret, redirectUri } = getSigninConfig();
  const body = new URLSearchParams({
    code: String(code),
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const { data } = await axios.post(OAUTH_TOKEN_URL, body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 15000,
  });

  return data || {};
};

const signSignupToken = (identity) =>
  jwt.sign(
    {
      purpose: 'google_signup',
      email: identity.email,
      firstName: identity.firstName,
      lastName: identity.lastName,
      picture: identity.picture || null,
      subject: identity.subject || '',
    },
    getJwtSecret(),
    { expiresIn: '15m' },
  );

const verifySignupToken = (token) => {
  const payload = jwt.verify(String(token || ''), getJwtSecret());
  if (!payload || payload.purpose !== 'google_signup' || !payload.email) {
    const error = new Error('Invalid Google sign-up token');
    error.code = 'INVALID_SIGNUP_TOKEN';
    throw error;
  }
  return {
    email: String(payload.email).trim().toLowerCase(),
    firstName: String(payload.firstName || '').trim(),
    lastName: String(payload.lastName || '').trim(),
    picture: payload.picture || null,
    subject: payload.subject || '',
  };
};

module.exports = {
  OAUTH_AUTH_URL,
  OAUTH_TOKEN_URL,
  SIGNIN_SCOPE,
  getSigninConfig,
  getFrontendBaseUrl,
  safeNextPath,
  buildState,
  verifyState,
  buildAuthUrl,
  exchangeCode,
  signSignupToken,
  verifySignupToken,
};
