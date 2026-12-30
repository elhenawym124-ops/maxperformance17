'use strict';

const express = require('express');
const { authenticateToken } = require('../utils/verifyToken');
const {
  browserBridgeService,
  BrowserBridgeError,
} = require('../services/browserBridgeService');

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

function handleRouteError(res, err) {
  if (err instanceof BrowserBridgeError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
    });
  }
  console.error('❌ [BROWSER-NODES-ROUTE] Error:', err);
  return res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    error: err.message || 'Internal server error',
  });
}

// ── Authenticated Merchant / Staff Routes (/api/v1/browser-nodes) ────────────

router.use(authenticateToken);

router.post('/pair', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId;
    if (!companyId || !userId) {
      return res.status(400).json({ success: false, error: 'companyId and authenticated user are required' });
    }
    const { label, browserType, extensionVersion, allowedDomains, capabilities } = req.body || {};
    const result = await browserBridgeService.pairBrowserNode({
      companyId,
      userId,
      label,
      browserType,
      extensionVersion,
      allowedDomains,
      capabilities,
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.get('/', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId;
    const includeRevoked = req.query?.includeRevoked === 'true';
    const nodes = await browserBridgeService.listBrowserNodes({
      companyId,
      userId,
      role: req.user?.role,
      includeRevoked,
    });
    return res.json({ success: true, nodes, count: nodes.length });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId;
    const { label, allowedDomains, capabilities } = req.body || {};
    const node = await browserBridgeService.updateBrowserNode({
      companyId,
      userId,
      role: req.user?.role,
      nodeId: req.params.id,
      label,
      allowedDomains,
      capabilities,
    });
    return res.json({ success: true, node });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/:id/revoke', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId;
    const node = await browserBridgeService.revokeBrowserNode({
      companyId,
      userId,
      role: req.user?.role,
      nodeId: req.params.id,
    });
    return res.json({ success: true, node });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.get('/:id/logs', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const logs = await browserBridgeService.getCommandLogs({
      companyId,
      nodeId: req.params.id,
      limit: req.query?.limit,
    });
    return res.json({ success: true, logs, count: logs.length });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.post('/:id/command', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId;
    const { actionType, params = {}, agentSlug = 'manual-dashboard', timeoutMs } = req.body || {};
    const result = await browserBridgeService.executeBrowserCommand({
      companyId,
      userId,
      role: req.user?.role,
      nodeId: req.params.id,
      actionType,
      params,
      agentSlug,
      timeoutMs,
      // Authenticated dashboard user clicking the command IS the human approval (HITL).
      hitlApproved: true,
    });
    return res.json({ success: result.ok, ...result });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// ── Internal AI-Service / MCP Routes (/api/v1/ai-bridge/browser) ─────────────

function requireServiceToken(req, res, next) {
  const expected = String(process.env.AI_SERVICE_TOKEN || process.env.MAXP_SERVICE_TOKEN || '').trim();
  if (!expected) {
    return res.status(500).json({ success: false, error: 'AI_SERVICE_TOKEN is not configured' });
  }
  const auth = String(req.headers.authorization || '');
  const presented = auth.replace(/^Bearer\s+/i, '').trim();
  if (presented !== expected) {
    return res.status(401).json({ success: false, error: 'Invalid service token' });
  }
  return next();
}

internalRouter.use(requireServiceToken);

internalRouter.get('/nodes', async (req, res) => {
  try {
    const companyId = String(req.query?.companyId || req.headers['x-company-id'] || '').trim();
    if (!companyId) {
      return res.status(400).json({ success: false, error: 'companyId is required' });
    }
    const nodes = await browserBridgeService.listBrowserNodes({
      companyId,
      role: 'COMPANY_ADMIN',
      includeRevoked: false,
    });
    return res.json({ success: true, nodes, count: nodes.length });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

internalRouter.post('/nodes/:id/command', async (req, res) => {
  try {
    const { companyId, userId = null, actionType, params = {}, agentSlug = 'ai-service', timeoutMs, hitlApproved = false } = req.body || {};
    if (!companyId) {
      return res.status(400).json({ success: false, error: 'companyId is required' });
    }
    const result = await browserBridgeService.executeBrowserCommand({
      companyId,
      userId,
      nodeId: req.params.id,
      actionType,
      params,
      agentSlug,
      timeoutMs,
      // ai-service may only attest HITL after its FunctionTool approval flow resolved
      // (approval_mode="always_require" returns awaiting_approval until a human approves).
      hitlApproved: hitlApproved === true,
    });
    return res.json({ success: result.ok, ...result });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

module.exports = {
  router,
  internalRouter,
};
