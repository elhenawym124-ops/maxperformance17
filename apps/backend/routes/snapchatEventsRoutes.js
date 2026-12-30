/**
 * snapchatEventsRoutes.js
 *
 * Routes لإدارة وإرسال Snapchat Conversions API v2 (Pixel) — يتم تثبيتها تحت /api/v1/snapchat/events.
 */

const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const { canManageTracking } = require('../middleware/appControl');
const snapchatEventsController = require('../controller/snapchatEventsController');

router.use(verifyToken.authenticateToken);
router.use((req, res, next) => (req.method === 'GET' ? next() : canManageTracking(req, res, next)));

router.get('/configs', snapchatEventsController.listConfigs);
router.post('/configs', snapchatEventsController.createConfig);
router.patch('/configs/:id', snapchatEventsController.updateConfig);
router.delete('/configs/:id', snapchatEventsController.deleteConfig);
router.post('/configs/:id/test', snapchatEventsController.testConfig);
router.post('/track', snapchatEventsController.trackEvent);

module.exports = router;
