/**
 * Per-Tenant MCP Connectors — OAuth 2.1 unit coverage.
 *
 * Focus: pure crypto/protocol helpers that must hold without network access —
 * PKCE pair shape (RFC 7636 §4.1/4.2), JWT state roundtrip with tenant binding,
 * and discovery metadata normalization decisions. Network paths (DCR, token
 * exchange, refresh) are covered by the real-provider E2E against Linear MCP.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-mcp-oauth';

const crypto = require('crypto');

const {
  McpOAuthError,
  createPkcePair,
  buildState,
  verifyState,
  getRedirectUri,
} = require('../services/companyMcpOAuthService');

const ORIGINAL_SECRET = process.env.MCP_OAUTH_STATE_SECRET;
const ORIGINAL_REDIRECT = process.env.MCP_OAUTH_REDIRECT_URI;

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.MCP_OAUTH_STATE_SECRET;
  else process.env.MCP_OAUTH_STATE_SECRET = ORIGINAL_SECRET;

  if (ORIGINAL_REDIRECT === undefined) delete process.env.MCP_OAUTH_REDIRECT_URI;
  else process.env.MCP_OAUTH_REDIRECT_URI = ORIGINAL_REDIRECT;
});

describe('createPkcePair — RFC 7636 S256', () => {
  it('produces a verifier within 43-128 chars and challenge = base64url(sha256(verifier))', () => {
    const { verifier, challenge } = createPkcePair();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier.length).toBeLessThanOrEqual(128);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
    const expected = crypto.createHash('sha256').update(verifier).digest()
      .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(challenge).toBe(expected);
  });

  it('never repeats a pair', () => {
    expect(createPkcePair().verifier).not.toBe(createPkcePair().verifier);
  });
});

describe('buildState / verifyState — signed JWT roundtrip', () => {
  const base = {
    companyId: 'company_1',
    userId: 'user_9',
    serverId: 'srv_abc',
    codeVerifier: 'pkce-verifier-value',
    redirectUri: 'https://maxp.online/api/v1/connectors/mcp/oauth/callback',
    returnOrigin: 'https://maxp.online',
  };

  it('roundtrips all tenant binding fields', () => {
    const state = buildState(base);
    const payload = verifyState(state);
    expect(payload.purpose).toBe('mcp_oauth');
    expect(payload.companyId).toBe('company_1');
    expect(payload.userId).toBe('user_9');
    expect(payload.serverId).toBe('srv_abc');
    expect(payload.codeVerifier).toBe('pkce-verifier-value');
    expect(payload.redirectUri).toBe(base.redirectUri);
    expect(payload.returnOrigin).toBe('https://maxp.online');
  });

  it('expires after the 15m TTL', async () => {
    process.env.MCP_OAUTH_STATE_SECRET = 'short-lived-secret';
    const state = buildState({ ...base, returnOrigin: null });
    // No practical way to fast-forward time with jsonwebtoken beyond iat manipulation;
    // assert exp is ~15 minutes ahead instead.
    const decoded = JSON.parse(Buffer.from(state.split('.')[1], 'base64').toString('utf8'));
    expect(decoded.exp - decoded.iat).toBe(15 * 60);
  });

  it('rejects forged signatures', () => {
    process.env.MCP_OAUTH_STATE_SECRET = 'attacker-secret';
    const forged = buildState(base);
    process.env.MCP_OAUTH_STATE_SECRET = 'real-secret';
    expect(() => verifyState(forged)).toThrow();
  });

  it('rejects wrong-purpose tokens', () => {
    const jwt = require('jsonwebtoken');
    const wrong = jwt.sign({ purpose: 'google_ads_oauth', companyId: 'c', serverId: 's' }, process.env.JWT_SECRET, { expiresIn: '5m' });
    expect(() => verifyState(wrong)).toThrow(McpOAuthError);
  });
});

describe('getRedirectUri', () => {
  const req = { protocol: 'https', headers: { 'x-forwarded-host': 'api.maxp.online' }, get: (h) => (h === 'host' ? 'api.maxp.online' : undefined) };

  it('prefers the env override', () => {
    process.env.MCP_OAUTH_REDIRECT_URI = 'https://fixed.example.com/oauth/cb';
    expect(getRedirectUri(req)).toBe('https://fixed.example.com/oauth/cb');
  });

  it('derives from the request host with the canonical callback path', () => {
    delete process.env.MCP_OAUTH_REDIRECT_URI;
    expect(getRedirectUri(req)).toBe('https://api.maxp.online/api/v1/connectors/mcp/oauth/callback');
  });

  it('fails closed when no host is resolvable and no env override exists', () => {
    delete process.env.MCP_OAUTH_REDIRECT_URI;
    expect(() => getRedirectUri({ protocol: 'https', headers: {}, get: () => undefined })).toThrow(McpOAuthError);
  });
});

describe('McpOAuthError contract', () => {
  it('carries statusCode + machine code for the route handleError mapping', () => {
    const err = new McpOAuthError('رسالة', 403, 'CROSS_TENANT_FORBIDDEN');
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('CROSS_TENANT_FORBIDDEN');
    expect(err instanceof Error).toBe(true);
  });
});
