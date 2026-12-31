'use strict';

const express = require('express');
const { authenticateToken } = require('../utils/verifyToken');
const environment = require('../config/environment');
const {
  companyMcpService,
  CompanyMcpError,
} = require('../services/companyMcpService');
const {
  McpOAuthError,
  startMcpOAuth,
  handleCallback,
  disconnectMcpOAuth,
} = require('../services/companyMcpOAuthService');

const router = express.Router();
const internalRouter = express.Router();

function resolveCompanyId(req) {
  if (req.user?.companyId) return req.user.companyId;
  if (req.companyId) return req.companyId;
  if (String(req.user?.role || '').toUpperCase() === 'SUPER_ADMIN') {
    return req.headers?.['x-company-id'] || req.query?.companyId || req.body?.companyId || null;
  }
  return null;
}

function handleError(res, err) {
  if (err instanceof McpOAuthError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
    });
  }
  if (err instanceof CompanyMcpError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
    });
  }
  if (err?.code === 'P2002') {
    return res.status(409).json({
      success: false,
      code: 'DUPLICATE_CONNECTOR',
      error: 'يوجد موصّل بنفس الاسم/المعرف بالفعل لهذه الشركة',
    });
  }
  console.error('❌ [COMPANY-MCP-ROUTE] Error:', err);
  return res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    error: err.message || 'Internal server error',
  });
}

// ── Merchant / Admin Routes (/api/v1/connectors/mcp) ─────────────────────────

/** Public OAuth redirect target — MUST stay registered before `router.use(authenticateToken)`. */
function buildDeveloperRedirect(returnOrigin, { ok, slug = null, code = null } = {}) {
  let base = environment.frontendUrl || 'https://maxp.online';
  try {
    const parsed = new URL(String(returnOrigin || ''));
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') base = parsed.origin;
  } catch {
    // Unsigned/forged origins fall back to the platform frontend.
  }
  const params = new URLSearchParams({ tab: 'connectors' });
  params.set('mcp_oauth', ok ? 'success' : 'error');
  if (slug) params.set('connector', slug);
  if (code) params.set('error_code', code);
  return `${base}/settings/developer?${params.toString()}`;
}

router.get('/oauth/callback', async (req, res) => {
  const { code, state, error: oauthError } = req.query || {};
  if (oauthError) {
    return res.redirect(302, buildDeveloperRedirect(null, { ok: false, code: String(oauthError).slice(0, 60) }));
  }
  let returnOrigin = null;
  let slug = null;
  try {
    const { server, returnOrigin: stateOrigin } = await handleCallback({ code, state });
    returnOrigin = stateOrigin;
    slug = server?.slug || null;
    // Best-effort initial tool sync so the connector lands CONNECTED, not PENDING.
    try {
      await companyMcpService.testAndSyncServer(server.companyId, server.id);
    } catch (syncErr) {
      console.warn('⚠️ [COMPANY-MCP-OAUTH] post-callback sync failed:', syncErr?.message);
    }
    return res.redirect(302, buildDeveloperRedirect(returnOrigin, { ok: true, slug }));
  } catch (err) {
    console.error('❌ [COMPANY-MCP-OAUTH] Callback failed:', err?.message);
    return res.redirect(
      302,
      buildDeveloperRedirect(returnOrigin, { ok: false, code: err?.code || 'OAUTH_CALLBACK_FAILED' })
    );
  }
});

router.use(authenticateToken);

router.get('/presets', (_req, res) => {
  return res.json({ success: true, presets: companyMcpService.listPresets() });
});

router.get('/', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const servers = await companyMcpService.listServers(companyId);
    return res.json({ success: true, servers, count: servers.length });
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId || null;
    const result = await companyMcpService.createServer({
      companyId,
      userId,
      ...(req.body || {}),
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/import-json', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId || null;
    const rawJson = req.body?.json ?? req.body;
    const imported = await companyMcpService.importFromJson(companyId, userId, rawJson);
    return res.status(201).json({ success: true, imported, count: imported.length });
  } catch (err) {
    return handleError(res, err);
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const server = await companyMcpService.updateServer({
      companyId,
      serverId: req.params.id,
      ...(req.body || {}),
    });
    return res.json({ success: true, server });
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/:id/sync', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const result = await companyMcpService.testAndSyncServer(companyId, req.params.id);
    return res.json({ success: true, ...result });
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/:id/oauth/start', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId || null;
    const result = await startMcpOAuth({
      companyId,
      userId,
      serverId: req.params.id,
      req,
      returnOrigin: String(req.body?.returnOrigin || '').trim() || null,
      clientIdOverride: req.body?.clientId ? String(req.body.clientId).trim() : null,
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/:id/oauth/disconnect', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const server = await disconnectMcpOAuth(companyId, req.params.id);
    return res.json({ success: true, server: companyMcpService.sanitizeServer(server) });
  } catch (err) {
    return handleError(res, err);
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const result = await companyMcpService.deleteServer(companyId, req.params.id);
    return res.json({ success: true, ...result });
  } catch (err) {
    return handleError(res, err);
  }
});

// ── Internal AI-Service Routes (/api/v1/ai-bridge/connectors) ────────────────

function requireServiceToken(req, res, next) {
  const expected = String(process.env.AI_SERVICE_TOKEN || process.env.MAXP_SERVICE_TOKEN || '').trim();
  if (!expected) {
    return res.status(500).json({ success: false, error: 'AI_SERVICE_TOKEN is not configured' });
  }
  const presented = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (presented !== expected) {
    return res.status(401).json({ success: false, error: 'Invalid service token' });
  }
  return next();
}

internalRouter.use(requireServiceToken);

internalRouter.post('/discover', async (req, res) => {
  try {
    const { companyId, agentRole = null, query = '', connectorSlug = null } = req.body || {};
    const data = await companyMcpService.discoverForAgent({ companyId, agentRole, query, connectorSlug });
    return res.json({ success: true, ...data });
  } catch (err) {
    return handleError(res, err);
  }
});

internalRouter.post('/call', async (req, res) => {
  try {
    const {
      companyId,
      agentRole = null,
      connectorSlug,
      toolName,
      arguments: toolArgs = {},
      approvalGranted = false,
    } = req.body || {};
    const data = await companyMcpService.executeForAgent({
      companyId,
      agentRole,
      connectorSlug,
      toolName,
      arguments: toolArgs,
      approvalGranted: Boolean(approvalGranted),
    });
    return res.json({ success: data.ok, ...data });
  } catch (err) {
    return handleError(res, err);
  }
});

module.exports = {
  router,
  internalRouter,
};
