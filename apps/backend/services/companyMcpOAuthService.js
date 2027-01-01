'use strict';

/**
 * @module companyMcpOAuthService
 * @description OAuth 2.1 authorization lifecycle for per-tenant MCP connectors.
 *
 * Implements the MCP authorization spec on top of any compliant provider:
 * 1. RFC 9728 Protected Resource Metadata discovery (`/.well-known/oauth-protected-resource`).
 * 2. RFC 8414 Authorization Server Metadata discovery.
 * 3. RFC 7591 Dynamic Client Registration (public client, PKCE, no client secret).
 * 4. Authorization Code + PKCE (S256) with an HMAC-signed JWT state carrying the verifier.
 * 5. RFC 8707 Resource Indicator (`resource` = the MCP endpoint URL).
 * 6. Encrypted token persistence (utils/fieldEncryption) + automatic refresh.
 *
 * Circular-import safety: this module NEVER requires companyMcpService at the top level.
 * SSRF validation is lazily required at call time; this module defines its own McpOAuthError.
 */

const crypto = require('crypto');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { encryptField, decryptField } = require('../utils/fieldEncryption');

const DISCOVERY_TIMEOUT_MS = 10000;
const TOKEN_TIMEOUT_MS = 30000;
const STATE_PURPOSE = 'mcp_oauth';
const STATE_TTL = '15m';

class McpOAuthError extends Error {
  constructor(message, statusCode = 400, code = 'MCP_OAUTH_ERROR') {
    super(message);
    this.name = 'McpOAuthError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function prisma() {
  return getSharedPrismaClient();
}

function getStateSecret() {
  const secret = String(process.env.MCP_OAUTH_STATE_SECRET || process.env.JWT_SECRET || '').trim();
  if (!secret) {
    throw new McpOAuthError('MCP_OAUTH_STATE_SECRET/JWT_SECRET غير مُعدّ — لا يمكن بدء ربط OAuth', 500, 'OAUTH_SECRET_MISSING');
  }
  return secret;
}

function getRedirectUri(req) {
  const envUri = String(process.env.MCP_OAUTH_REDIRECT_URI || '').trim();
  if (envUri) return envUri;
  const proto = String(req?.protocol || 'https').replace(/:$/, '');
  const host = String(req?.headers?.['x-forwarded-host'] || req?.get?.('host') || '').trim();
  if (!host) {
    throw new McpOAuthError('تعذر تحديد رابط الاستدعاء (redirect URI) — اضبط MCP_OAUTH_REDIRECT_URI', 500, 'REDIRECT_URI_UNKNOWN');
  }
  return `${proto}://${host}/api/v1/connectors/mcp/oauth/callback`;
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function createPkcePair() {
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

async function _safeFetchJson(url) {
  // Lazily required to avoid a circular import with companyMcpService.
  const { validateSafeMcpUrl } = require('./companyMcpService');
  const safeUrl = await validateSafeMcpUrl(url);
  try {
    const res = await axios.get(safeUrl, {
      timeout: DISCOVERY_TIMEOUT_MS,
      headers: { Accept: 'application/json' },
    });
    return res?.data && typeof res.data === 'object' ? res.data : null;
  } catch {
    return null;
  }
}

/** Try `{origin}/.well-known/<name><path>` then `{origin}/.well-known/<name>` (RFC 8414 §5 / RFC 9728 §3.1). */
async function _fetchWellKnown(endpointUrl, name) {
  let parsed;
  try {
    parsed = new URL(String(endpointUrl));
  } catch {
    return null;
  }
  const trimmedPath = parsed.pathname.replace(/\/+$/, '');
  if (trimmedPath && trimmedPath !== '/') {
    const pathAware = await _safeFetchJson(`${parsed.origin}/.well-known/${name}${trimmedPath}`);
    if (pathAware) return pathAware;
  }
  return _safeFetchJson(`${parsed.origin}/.well-known/${name}`);
}

/**
 * Discover OAuth metadata for an MCP endpoint.
 * @returns {{ issuer, authorizationEndpoint, tokenEndpoint, registrationEndpoint|null, scopesSupported, codeChallengeMethods } | null}
 */
async function discoverMetadata(endpointUrl) {
  const resourceMeta = await _fetchWellKnown(endpointUrl, 'oauth-protected-resource');
  const issuers = Array.isArray(resourceMeta?.authorization_servers)
    ? resourceMeta.authorization_servers.filter((s) => typeof s === 'string' && s)
    : [];

  let asMeta = null;
  let issuer = null;
  for (const candidate of issuers) {
    let parsed;
    try {
      parsed = new URL(candidate);
    } catch {
      continue;
    }
    const trimmedPath = parsed.pathname.replace(/\/+$/, '');
    asMeta = trimmedPath && trimmedPath !== '/'
      ? await _safeFetchJson(`${parsed.origin}/.well-known/oauth-authorization-server${trimmedPath}`)
      : null;
    if (!asMeta) asMeta = await _safeFetchJson(`${parsed.origin}/.well-known/oauth-authorization-server`);
    if (asMeta) {
      issuer = candidate;
      break;
    }
  }

  // Fallback: the MCP endpoint itself acts as the authorization server.
  if (!asMeta) {
    asMeta = await _fetchWellKnown(endpointUrl, 'oauth-authorization-server');
    if (asMeta) {
      try {
        issuer = new URL(String(endpointUrl)).origin;
      } catch {
        issuer = null;
      }
    }
  }

  if (!asMeta || !asMeta.authorization_endpoint || !asMeta.token_endpoint) {
    return null;
  }

  return {
    issuer: asMeta.issuer || issuer,
    authorizationEndpoint: String(asMeta.authorization_endpoint),
    tokenEndpoint: String(asMeta.token_endpoint),
    registrationEndpoint: asMeta.registration_endpoint ? String(asMeta.registration_endpoint) : null,
    scopesSupported: Array.isArray(asMeta.scopes_supported) ? asMeta.scopes_supported.map(String) : [],
    codeChallengeMethods: Array.isArray(asMeta.code_challenge_methods_supported)
      ? asMeta.code_challenge_methods_supported.map(String)
      : [],
  };
}

/** RFC 7591 dynamic client registration as a public PKCE client. Returns { clientId } or null. */
async function registerClient(registrationEndpoint, redirectUri) {
  if (!registrationEndpoint) return null;
  const { validateSafeMcpUrl } = require('./companyMcpService');
  let safeUrl;
  try {
    safeUrl = await validateSafeMcpUrl(registrationEndpoint);
  } catch {
    return null;
  }
  try {
    const res = await axios.post(
      safeUrl,
      {
        client_name: 'MaxP Platform',
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      },
      { timeout: DISCOVERY_TIMEOUT_MS, headers: { 'Content-Type': 'application/json', Accept: 'application/json' } }
    );
    const clientId = res?.data?.client_id;
    return clientId ? { clientId: String(clientId) } : null;
  } catch {
    return null;
  }
}

function buildState({ companyId, userId, serverId, codeVerifier, redirectUri, returnOrigin }) {
  return jwt.sign(
    {
      purpose: STATE_PURPOSE,
      companyId,
      userId: userId || null,
      serverId,
      codeVerifier,
      redirectUri,
      returnOrigin: returnOrigin || null,
    },
    getStateSecret(),
    { expiresIn: STATE_TTL }
  );
}

function verifyState(state) {
  const payload = jwt.verify(String(state || ''), getStateSecret());
  if (!payload || payload.purpose !== STATE_PURPOSE || !payload.companyId || !payload.serverId) {
    throw new McpOAuthError('حالة OAuth غير صالحة', 400, 'OAUTH_STATE_INVALID');
  }
  return payload;
}

/**
 * Prepare an OAuth authorization URL for a connector row.
 * Persists the resolved client_id + token endpoint cache on the row before consent.
 * @returns {Promise<{ authUrl, redirectUri, clientId }>}
 */
async function startMcpOAuth({ companyId, userId, serverId, req, returnOrigin = null, clientIdOverride = null }) {
  if (!companyId || !serverId) throw new McpOAuthError('companyId و serverId مطلوبان', 400, 'INVALID_INPUT');

  const server = await prisma().companyMcpServer.findUnique({ where: { id: serverId } });
  if (!server) throw new McpOAuthError('الموصّل غير موجود', 404, 'NOT_FOUND');
  if (server.companyId !== companyId) {
    throw new McpOAuthError('Cross-tenant connector access forbidden', 403, 'CROSS_TENANT_FORBIDDEN');
  }

  const redirectUri = getRedirectUri(req);
  const metadata = await discoverMetadata(server.endpointUrl);
  if (!metadata) {
    throw new McpOAuthError(
      'سيرفر MCP لا يعلن عن دعم OAuth (لا يوجد /.well-known/oauth-protected-resource أو oauth-authorization-server)',
      400,
      'OAUTH_NOT_SUPPORTED'
    );
  }

  let clientId = clientIdOverride ? String(clientIdOverride).trim() : null;
  if (!clientId && server.oauthClientId) clientId = String(server.oauthClientId).trim();
  if (!clientId && metadata.registrationEndpoint) {
    const registered = await registerClient(metadata.registrationEndpoint, redirectUri);
    if (registered) clientId = registered.clientId;
  }
  if (!clientId) {
    throw new McpOAuthError(
      'المزوّد لا يدعم التسجيل الديناميكي — أنشئ OAuth App لدى المزوّد والصق Client ID الخاص به',
      400,
      'OAUTH_REGISTRATION_REQUIRED'
    );
  }

  const scope = String(server.oauthScopes || '').trim() || metadata.scopesSupported.join(' ').trim() || null;
  const { verifier, challenge } = createPkcePair();
  const state = buildState({ companyId, userId, serverId: server.id, codeVerifier: verifier, redirectUri, returnOrigin });

  // Cache the client registration + token endpoint so callbacks/refreshes skip re-discovery.
  await prisma().companyMcpServer.update({
    where: { id: server.id },
    data: {
      oauthClientId: clientId,
      oauthScopes: scope,
      oauthMetadata: {
        authorizationEndpoint: metadata.authorizationEndpoint,
        tokenEndpoint: metadata.tokenEndpoint,
        resource: server.endpointUrl,
      },
    },
  });

  const url = new URL(metadata.authorizationEndpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('resource', server.endpointUrl);
  if (scope) url.searchParams.set('scope', scope);

  return { authUrl: url.toString(), redirectUri, clientId };
}

async function _tokenRequest(tokenEndpoint, params, errorCode) {
  const body = new URLSearchParams(params);
  try {
    const res = await axios.post(tokenEndpoint, body.toString(), {
      timeout: TOKEN_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    });
    return res?.data || {};
  } catch (err) {
    // Surface provider rejections (invalid code, expired grant, network) with a
    // merchant-safe machine code instead of leaking axios codes like ERR_BAD_REQUEST.
    const detail = err?.response?.data?.error_description || err?.response?.data?.error || err?.message;
    throw new McpOAuthError(
      `فشل طلب الـ token من المزوّد: ${detail}`,
      err?.response?.status >= 400 && err?.response?.status < 500 ? 400 : 502,
      errorCode || 'OAUTH_TOKEN_REQUEST_FAILED'
    );
  }
}

async function _resolveTokenEndpoint(row) {
  const cached = row.oauthMetadata && typeof row.oauthMetadata === 'object' ? row.oauthMetadata : null;
  if (cached?.tokenEndpoint) return String(cached.tokenEndpoint);
  const metadata = await discoverMetadata(row.endpointUrl);
  if (!metadata?.tokenEndpoint) {
    throw new McpOAuthError('تعذر العثور على token endpoint للموصّل', 400, 'OAUTH_METADATA_MISSING');
  }
  return metadata.tokenEndpoint;
}

/** Exchange the authorization code, encrypt tokens, and flip the connector to OAuth-connected. */
async function handleCallback({ code, state }) {
  const payload = verifyState(state);

  const row = await prisma().companyMcpServer.findUnique({ where: { id: payload.serverId } });
  if (!row) throw new McpOAuthError('الموصّل غير موجود', 404, 'NOT_FOUND');
  if (row.companyId !== payload.companyId) {
    throw new McpOAuthError('Cross-tenant OAuth callback forbidden', 403, 'CROSS_TENANT_FORBIDDEN');
  }

  const tokenEndpoint = await _resolveTokenEndpoint(row);
  const tokenData = await _tokenRequest(tokenEndpoint, {
    grant_type: 'authorization_code',
    code: String(code || ''),
    redirect_uri: payload.redirectUri,
    client_id: row.oauthClientId || '',
    code_verifier: payload.codeVerifier,
  }, 'OAUTH_TOKEN_EXCHANGE_FAILED');
  if (!tokenData.access_token) {
    throw new McpOAuthError(
      `فشل تبديل الكود مع المزوّد: ${tokenData.error_description || tokenData.error || 'لا يوجد access_token'}`,
      502,
      'OAUTH_TOKEN_EXCHANGE_FAILED'
    );
  }

  const expiresIn = Number(tokenData.expires_in) > 0 ? Number(tokenData.expires_in) : 3600;
  const updated = await prisma().companyMcpServer.update({
    where: { id: row.id },
    data: {
      authType: 'oauth',
      encryptedAccessToken: encryptField(String(tokenData.access_token)),
      ...(tokenData.refresh_token ? { encryptedRefreshToken: encryptField(String(tokenData.refresh_token)) } : {}),
      tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
      ...(tokenData.scope ? { oauthScopes: String(tokenData.scope) } : {}),
      isEnabled: true,
      status: 'PENDING',
      lastError: null,
    },
  });

  return { server: updated, returnOrigin: payload.returnOrigin || null };
}

/** Decrypt the stored access token, refreshing it via the cached token endpoint when expired. */
async function getValidAccessToken(row) {
  const accessToken = row.encryptedAccessToken ? decryptField(row.encryptedAccessToken) : null;
  const expiresAt = row.tokenExpiresAt ? new Date(row.tokenExpiresAt).getTime() : 0;
  if (accessToken && expiresAt - 60_000 > Date.now()) {
    return accessToken;
  }

  const refreshToken = row.encryptedRefreshToken ? decryptField(row.encryptedRefreshToken) : null;
  if (!refreshToken) {
    throw new McpOAuthError(`انتهت صلاحية ربط OAuth مع "${row.name}" — أعد الربط من صفحة الموصلات`, 401, 'OAUTH_RECONNECT_REQUIRED');
  }

  const tokenEndpoint = await _resolveTokenEndpoint(row);
  const tokenData = await _tokenRequest(tokenEndpoint, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: row.oauthClientId || '',
  }, 'OAUTH_REFRESH_FAILED');
  if (!tokenData.access_token) {
    throw new McpOAuthError(`فشل تجديد الـ token: ${tokenData.error_description || tokenData.error || 'unknown'}`, 502, 'OAUTH_REFRESH_FAILED');
  }

  const expiresIn = Number(tokenData.expires_in) > 0 ? Number(tokenData.expires_in) : 3600;
  await prisma().companyMcpServer.update({
    where: { id: row.id },
    data: {
      encryptedAccessToken: encryptField(String(tokenData.access_token)),
      ...(tokenData.refresh_token ? { encryptedRefreshToken: encryptField(String(tokenData.refresh_token)) } : {}),
      tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
    },
  });
  return String(tokenData.access_token);
}

/** Clear OAuth credentials from a connector (falls back to authType 'none'). */
async function disconnectMcpOAuth(companyId, serverId) {
  const row = await prisma().companyMcpServer.findUnique({ where: { id: serverId } });
  if (!row) throw new McpOAuthError('الموصّل غير موجود', 404, 'NOT_FOUND');
  if (row.companyId !== companyId) {
    throw new McpOAuthError('Cross-tenant connector access forbidden', 403, 'CROSS_TENANT_FORBIDDEN');
  }
  const updated = await prisma().companyMcpServer.update({
    where: { id: serverId },
    data: {
      authType: row.authType === 'oauth' ? 'none' : row.authType,
      encryptedAccessToken: null,
      encryptedRefreshToken: null,
      tokenExpiresAt: null,
      status: row.authType === 'oauth' ? 'PENDING' : row.status,
    },
  });
  return updated;
}

module.exports = {
  McpOAuthError,
  createPkcePair,
  buildState,
  verifyState,
  discoverMetadata,
  registerClient,
  startMcpOAuth,
  handleCallback,
  getValidAccessToken,
  disconnectMcpOAuth,
  getRedirectUri,
};
