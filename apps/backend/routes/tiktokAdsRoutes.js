const express = require('express');
const router = express.Router();
const controller = require('../controller/tiktokAdsController');
const verifyToken = require('../utils/verifyToken');

// OAuth callback comes from the browser redirect and cannot carry our JWT.
router.get('/oauth/callback', controller.oauthCallback);

// Everything else is tenant-scoped: the company is derived from the authenticated user.
router.use(verifyToken.authenticateToken);

router.get('/oauth/start', controller.oauthStart);
router.get('/status', controller.status);
router.post('/connect', controller.connect);
router.post('/disconnect', controller.disconnect);
router.get('/report', controller.report);
router.get('/campaigns', controller.campaigns);
router.post('/campaigns/status', controller.setCampaignStatus);
router.post('/campaigns/budget', controller.setCampaignBudget);
router.post('/mcp/execute', controller.executeMcp);
router.get('/forms', controller.forms);
router.get('/leads', controller.leads);
router.post('/sync-leads', controller.syncLeads);

module.exports = router;
