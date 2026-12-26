/**
 * Spec-Compliant Streamable HTTP MCP Client (MCP 2025-03-26 / 2025-06-18).
 *
 * Fixes the raw single-POST shortcut in `agentControlRoutes.js` so MaxP can talk
 * reliably to official remote MCP servers (Meta Official Ads MCP, TikTok Business MCP,
 * Notion, Linear, ERP, etc.):
 * - Enforces SSRF safety (`assertSafeOutboundUrl`).
 * - Runs `initialize` + `notifications/initialized` handshake and caches `Mcp-Session-Id` per tenant/connection.
 * - Parses BOTH plain JSON and `text/event-stream` (SSE) JSON-RPC payloads.
 * - Auto-reinitializes once when a server returns a stale session error (400/404/410).
 */
'use strict';

const { assertSafeOutboundUrl } = require('../utils/safeOutboundUrl');

const META_OFFICIAL_MCP_URL = 'https://mcp.facebook.com/ads';
const PROTOCOL_VERSION = '2025-06-18';
const SESSION_TTL_MS = 10 * 60 * 1000;
const MAX_SESSION_CACHE_SIZE = 500;
const MAX_RESPONSE_BYTES = 1_000_000;

/** Map<sessionKey, { sessionId: string, expiresAt: number }> */
const sessionCache = new Map();

function setCachedSession(key, sessionId) {
  if (!key || !sessionId) return;
  const now = Date.now();
  if (sessionCache.size >= MAX_SESSION_CACHE_SIZE) {
    for (const [k, v] of sessionCache.entries()) {
      if (v.expiresAt <= now) sessionCache.delete(k);
    }
    while (sessionCache.size >= MAX_SESSION_CACHE_SIZE) {
      const oldest = sessionCache.keys().next().value;
      if (oldest === undefined) break;
      sessionCache.delete(oldest);
    }
  }
  sessionCache.set(key, { sessionId, expiresAt: now + SESSION_TTL_MS });
}

function parseMcpResponseText(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return {};
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed);
  }
  const lines = trimmed.split(/\r?\n/);
  let lastParsed = null;
  for (const line of lines) {
    if (line.startsWith('data:')) {
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        lastParsed = JSON.parse(payload);
      } catch {
        // skip non-JSON SSE keepalive
      }
    }
  }
  if (lastParsed) return lastParsed;
  throw new Error('تعذر قراءة استجابة خادم MCP');
}

function buildHeaders({ apiKey = null, customHeaders = null, sessionId = null } = {}) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (customHeaders && typeof customHeaders === 'object') {
    for (const [k, v] of Object.entries(customHeaders)) {
      if (typeof v === 'string' && /^[A-Za-z0-9-]+$/.test(k) && k.toLowerCase() !== 'host') {
        headers[k] = v;
      }
    }
  }
  if (apiKey && !headers.Authorization) {
    const cleanKey = String(apiKey).trim();
    headers.Authorization = /^bearer\s+/i.test(cleanKey) ? cleanKey : `Bearer ${cleanKey}`;
  }
  if (sessionId) {
    headers['Mcp-Session-Id'] = sessionId;
  }
  return headers;
}

async function postRpc({ url, body, headers, timeoutMs = 15_000, fetchImpl = fetch }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const sessionId = res.headers?.get?.('mcp-session-id') || res.headers?.get?.('Mcp-Session-Id') || null;
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
      throw Object.assign(new Error('استجابة خادم MCP تتجاوز الحد المسموح'), { statusCode: 502 });
    }
    return { ok: res.ok, status: res.status, sessionId, text };
  } finally {
    clearTimeout(timer);
  }
}

async function initializeSession({ url, apiKey, customHeaders, timeoutMs, fetchImpl }) {
  const headers = buildHeaders({ apiKey, customHeaders });
  const initRes = await postRpc({
    url,
    headers,
    timeoutMs: Math.min(timeoutMs, 10_000),
    fetchImpl,
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'maxp-platform', version: '3.5.0' },
      },
    },
  });

  if (!initRes.ok) {
    throw Object.assign(
      new Error(`فشل تهيئة خادم MCP (HTTP ${initRes.status}): ${initRes.text.slice(0, 200)}`),
      { statusCode: initRes.status >= 400 && initRes.status < 500 ? initRes.status : 502 },
    );
  }

  const parsed = parseMcpResponseText(initRes.text);
  if (parsed.error) {
    throw Object.assign(new Error(parsed.error.message || 'MCP initialize error'), { statusCode: 502 });
  }

  // Send notifications/initialized (best-effort; stateless servers may return 202/204)
  if (initRes.sessionId) {
    await postRpc({
      url,
      headers: buildHeaders({ apiKey, customHeaders, sessionId: initRes.sessionId }),
      timeoutMs: 4_000,
      fetchImpl,
      body: { jsonrpc: '2.0', method: 'notifications/initialized', params: {} },
    }).catch(() => {});
  }

  return { sessionId: initRes.sessionId, serverInfo: parsed.result?.serverInfo || parsed.result || null };
}

async function callRemoteMcp({
  url,
  method = 'tools/list',
  params = {},
  apiKey = null,
  customHeaders = null,
  sessionKey = null,
  timeoutMs = 18_000,
  fetchImpl = fetch,
  skipSsrfCheck = false,
}) {
  const cleanUrl = String(url || '').trim();
  if (!skipSsrfCheck) {
    await assertSafeOutboundUrl(cleanUrl);
  }

  const cacheKey = sessionKey ? `${sessionKey}:${cleanUrl}` : null;
  let cachedSessionId = null;
  if (cacheKey) {
    const entry = sessionCache.get(cacheKey);
    if (entry && entry.expiresAt > Date.now()) {
      cachedSessionId = entry.sessionId;
    } else if (entry) {
      sessionCache.delete(cacheKey);
    }
  }

  let activeSessionId = cachedSessionId;

  const runWithInit = async (forceInit) => {
    let sid = forceInit ? null : cachedSessionId;
    if (!sid && method !== 'initialize') {
      const init = await initializeSession({ url: cleanUrl, apiKey, customHeaders, timeoutMs, fetchImpl });
      sid = init.sessionId;
      if (sid) activeSessionId = sid;
      if (cacheKey && sid) {
        setCachedSession(cacheKey, sid);
      }
    }

    const res = await postRpc({
      url: cleanUrl,
      headers: buildHeaders({ apiKey, customHeaders, sessionId: sid }),
      timeoutMs,
      fetchImpl,
      body: {
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params: params && typeof params === 'object' ? params : {},
      },
    });

    if (res.sessionId) {
      activeSessionId = res.sessionId;
      if (cacheKey) setCachedSession(cacheKey, res.sessionId);
    }
    return res;
  };

  let rpcRes = await runWithInit(false);
  // Stale session retry once
  if (!rpcRes.ok && cachedSessionId && [400, 404, 410].includes(rpcRes.status)) {
    if (cacheKey) sessionCache.delete(cacheKey);
    activeSessionId = null;
    rpcRes = await runWithInit(true);
  }

  if (!rpcRes.ok) {
    throw Object.assign(
      new Error(`خادم MCP أعاد HTTP ${rpcRes.status}: ${rpcRes.text.slice(0, 220)}`),
      { statusCode: rpcRes.status >= 400 && rpcRes.status < 500 ? rpcRes.status : 502 },
    );
  }

  const parsed = parseMcpResponseText(rpcRes.text);
  if (parsed.error) {
    throw Object.assign(new Error(parsed.error.message || 'MCP RPC error'), {
      statusCode: 502,
      mcpCode: parsed.error.code,
    });
  }

  return {
    result: parsed.result ?? parsed,
    sessionId: rpcRes.sessionId || activeSessionId || null,
  };
}

async function pingRemoteMcp({ url, apiKey = null, customHeaders = null, fetchImpl = fetch, skipSsrfCheck = false }) {
  const cleanUrl = String(url || '').trim();
  if (!skipSsrfCheck) {
    await assertSafeOutboundUrl(cleanUrl);
  }
  const started = Date.now();
  const init = await initializeSession({ url: cleanUrl, apiKey, customHeaders, timeoutMs: 8_000, fetchImpl });
  return {
    ok: true,
    latencyMs: Date.now() - started,
    sessionId: init.sessionId,
    serverInfo: init.serverInfo,
  };
}

function _clearSessionCacheForTests() {
  sessionCache.clear();
}

module.exports = {
  META_OFFICIAL_MCP_URL,
  parseMcpResponseText,
  callRemoteMcp,
  pingRemoteMcp,
  _clearSessionCacheForTests,
};
