/**
 * TikTok for Business MCP — JSON-RPC client (streamable HTTP).
 *
 * The official MCP server exposes ~372 TikTok Marketing API tools behind a
 * 3-tool dispatcher (tool_list / tool_get / tool_execute) on the "layer" URL,
 * or every tool directly on the "flat" URL.
 *
 * Auth is OAuth 2.1 (authorization_code + PKCE) with a public client
 * (token_endpoint_auth_method = none). Access tokens live 24h, refresh tokens
 * 30 days, so a connection needs re-consent roughly monthly unless the token
 * is refreshed in time.
 *
 * No dependencies: uses global fetch (Node 18+).
 */

const MCP_BASE = 'https://business-api.tiktok.com/open_mcp';
const LAYER_URL = `${MCP_BASE}/tt-ads-mcp-layer`;
const FLAT_URL = `${MCP_BASE}/tt-ads-mcp-flat`;
const TOKEN_URL = `${LAYER_URL}/oauth/token`;
const AUTHORIZE_URL = 'https://business-api.tiktok.com/portal/mcp-tt4b-authorize';
const SCOPE = 'mcp:tt4b';
const PROTOCOL_VERSION = '2025-06-18';

/** Refresh proactively when the access token has less than this left. */
const REFRESH_SKEW_MS = 10 * 60 * 1000;

class TikTokMcpError extends Error {
  constructor(message, { status, code, requestId, body } = {}) {
    super(message);
    this.name = 'TikTokMcpError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.body = body;
  }
}

const isExpiringSoon = (expiresAt, now = Date.now()) => {
  if (!expiresAt) return false;
  const ts = expiresAt instanceof Date ? expiresAt.getTime() : new Date(expiresAt).getTime();
  if (Number.isNaN(ts)) return false;
  return ts - now < REFRESH_SKEW_MS;
};

/**
 * Exchange a refresh token for a fresh access token.
 * Returns { accessToken, refreshToken, expiresAt }.
 */
const refreshAccessToken = async (refreshToken, clientId, fetchImpl = fetch) => {
  if (!refreshToken) throw new TikTokMcpError('Missing refresh token');
  if (!clientId) throw new TikTokMcpError('Missing MCP client id');

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId
  });

  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  const text = await res.text();
  if (!res.ok) {
    throw new TikTokMcpError(`Token refresh failed (${res.status})`, {
      status: res.status,
      body: text.slice(0, 300)
    });
  }

  const payload = JSON.parse(text);
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token || refreshToken,
    expiresAt: new Date(Date.now() + Number(payload.expires_in || 0) * 1000),
    refreshExpiresAt: payload.refresh_token_expires_in
      ? new Date(Date.now() + Number(payload.refresh_token_expires_in) * 1000)
      : null
  };
};

class TikTokMcpClient {
  /**
   * @param {object} opts
   * @param {string} opts.accessToken
   * @param {string} [opts.refreshToken]
   * @param {string} [opts.clientId]
   * @param {Date|string} [opts.expiresAt]
   * @param {(tokens: object) => Promise<void>} [opts.onTokensRefreshed] persist new tokens
   * @param {string} [opts.url] defaults to the layered server
   */
  constructor(opts = {}) {
    this.accessToken = opts.accessToken;
    this.refreshToken = opts.refreshToken || null;
    this.clientId = opts.clientId || process.env.TIKTOK_MCP_CLIENT_ID || null;
    this.expiresAt = opts.expiresAt || null;
    this.onTokensRefreshed = opts.onTokensRefreshed || null;
    this.url = opts.url || LAYER_URL;
    this.fetchImpl = opts.fetchImpl || fetch;
    this.sessionId = null;
    this._refreshing = null;
  }

  async ensureFreshToken() {
    if (!this.refreshToken || !isExpiringSoon(this.expiresAt)) return;
    if (!this._refreshing) {
      this._refreshing = (async () => {
        const next = await refreshAccessToken(this.refreshToken, this.clientId, this.fetchImpl);
        this.accessToken = next.accessToken;
        this.refreshToken = next.refreshToken;
        this.expiresAt = next.expiresAt;
        this.refreshExpiresAt = next.refreshExpiresAt || this.refreshExpiresAt;
        this.sessionId = null;
        if (this.onTokensRefreshed) await this.onTokensRefreshed(next);
      })().finally(() => {
        this._refreshing = null;
      });
    }
    await this._refreshing;
  }

  async _post(body) {
    if (!this.accessToken) throw new TikTokMcpError('Missing MCP access token');
    await this.ensureFreshToken();

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${this.accessToken}`
    };
    if (this.sessionId) headers['mcp-session-id'] = this.sessionId;

    const res = await this.fetchImpl(this.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });

    const sid = res.headers?.get?.('mcp-session-id');
    if (sid) this.sessionId = sid;

    const text = await res.text();
    if (!res.ok) {
      throw new TikTokMcpError(`MCP HTTP ${res.status}`, { status: res.status, body: text.slice(0, 300) });
    }

    const json = parseMcpPayload(text);
    if (json.error) {
      throw new TikTokMcpError(json.error.message || 'MCP error', { code: json.error.code, body: text.slice(0, 300) });
    }
    return json.result;
  }

  async initialize() {
    const result = await this._post({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'maxp', version: '1.0.0' }
      }
    });
    return result?.serverInfo || null;
  }

  async listTools() {
    const result = await this._post({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    return result?.tools || [];
  }

  /** Call a raw MCP tool (e.g. "tool_list"). Returns parsed JSON text when possible. */
  async callTool(name, args = {}) {
    const result = await this._post({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name, arguments: args }
    });

    const text = result?.content?.find((c) => c.type === 'text')?.text ?? '';
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  /** Execute a TikTok API tool through the layered dispatcher. */
  async execute(toolName, params = {}) {
    return this.callTool('tool_execute', { tool_name: toolName, params });
  }

  /**
   * Run a dispatcher tool and throw on a non-zero TikTok code,
   * mirroring the { code, message, data } envelope TikTok returns.
   */
  async executeStrict(toolName, params = {}) {
    const payload = await this.execute(toolName, params);
    if (payload && typeof payload === 'object' && payload.code !== undefined && payload.code !== 0) {
      throw new TikTokMcpError(payload.message || `TikTok API error ${payload.code}`, {
        code: payload.code,
        requestId: payload.request_id
      });
    }
    return payload;
  }

  async listToolGroups() {
    const payload = await this.callTool('tool_list', {});
    return payload?.l1 || [];
  }
}

/** MCP may answer with plain JSON or an SSE stream; normalise both. */
const parseMcpPayload = (text) => {
  const trimmed = (text || '').trim();
  if (!trimmed) return {};
  if (trimmed.startsWith('{')) return JSON.parse(trimmed);

  const lines = trimmed.split(/\r?\n/);
  for (const line of lines) {
    if (line.startsWith('data:')) {
      const data = line.slice(5).trim();
      if (data) return JSON.parse(data);
    }
  }
  return { error: { message: 'Unparseable MCP response' } };
};

module.exports = {
  TikTokMcpClient,
  TikTokMcpError,
  refreshAccessToken,
  isExpiringSoon,
  parseMcpPayload,
  LAYER_URL,
  FLAT_URL,
  TOKEN_URL,
  AUTHORIZE_URL,
  SCOPE,
  REFRESH_SKEW_MS
};
