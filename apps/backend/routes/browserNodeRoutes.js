'use strict';

const crypto = require('crypto');
const express = require('express');
const { authenticateToken } = require('../utils/verifyToken');
const {
  browserBridgeService,
  BrowserBridgeError,
  computeRoutingSummary,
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
    const {
      label,
      deviceName,
      browserType,
      extensionVersion,
      allowedDomains,
      capabilities,
      isDefault,
      remoteControlEnabled,
      multiDeviceMode,
    } = req.body || {};
    const result = await browserBridgeService.pairBrowserNode({
      companyId,
      userId,
      label,
      deviceName,
      browserType,
      extensionVersion,
      allowedDomains,
      capabilities,
      isDefault,
      remoteControlEnabled,
      multiDeviceMode,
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
    const onlyMine = req.query?.scope === 'mine';
    const preferredDeviceName = req.query?.deviceName || null;
    const nodes = await browserBridgeService.listBrowserNodes({
      companyId,
      userId,
      role: req.user?.role,
      includeRevoked,
      onlyMine,
    });
    const routing = computeRoutingSummary(nodes, { preferredDeviceName });
    return res.json({ success: true, nodes, count: nodes.length, routing });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.patch('/policy', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId;
    if (!companyId || !userId) {
      return res.status(400).json({ success: false, error: 'companyId and authenticated user are required' });
    }
    const { multiDeviceMode, activeNodeId = null } = req.body || {};
    const result = await browserBridgeService.setUserMultiDevicePolicy({
      companyId,
      userId,
      multiDeviceMode,
      activeNodeId,
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const userId = req.user?.id || req.user?.userId;
    const {
      label,
      deviceName,
      allowedDomains,
      capabilities,
      isDefault,
      remoteControlEnabled,
      multiDeviceMode,
    } = req.body || {};
    const node = await browserBridgeService.updateBrowserNode({
      companyId,
      userId,
      nodeId: req.params.id,
      label,
      deviceName,
      allowedDomains,
      capabilities,
      isDefault,
      remoteControlEnabled,
      multiDeviceMode,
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
      userId: req.user?.id || req.user?.userId,
      role: req.user?.role,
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
      nodeId: req.params.id,
      actionType,
      params,
      agentSlug,
      timeoutMs,
    });
    return res.json({ success: result.ok, ...result });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// ── Internal AI-Service Routes (/api/v1/internal/browser-bridge) ─────────────

function requireServiceToken(req, res, next) {
  const expected = String(process.env.AI_SERVICE_TOKEN || process.env.MAXP_SERVICE_TOKEN || '').trim();
  if (!expected) {
    return res.status(500).json({ success: false, error: 'AI_SERVICE_TOKEN is not configured' });
  }
  const auth = String(req.headers.authorization || '');
  const presented = auth.replace(/^Bearer\s+/i, '').trim();
  const a = Buffer.from(presented);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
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
    const userId = String(req.query?.userId || '').trim();
    if (!userId) {
      return res.status(400).json({ success: false, error: 'userId is required' });
    }
    const preferredDeviceName = String(req.query?.deviceName || '').trim() || null;
    const nodes = await browserBridgeService.listBrowserNodes({
      companyId,
      userId,
      onlyMine: true,
      includeRevoked: false,
    });
    const routing = computeRoutingSummary(nodes, { preferredDeviceName });
    return res.json({ success: true, nodes, count: nodes.length, routing });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

internalRouter.post('/nodes/:id/command', async (req, res) => {
  try {
    const { companyId, userId = null, actionType, params = {}, agentSlug = 'ai-service', timeoutMs } = req.body || {};
    if (!companyId || !userId) {
      return res.status(400).json({ success: false, error: 'companyId and userId are required' });
    }
    const result = await browserBridgeService.executeBrowserCommand({
      companyId,
      userId,
      nodeId: req.params.id,
      actionType,
      params,
      agentSlug,
      timeoutMs,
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
