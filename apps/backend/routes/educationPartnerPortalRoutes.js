const express = require('express');
const router = express.Router();
const controller = require('../controller/educationPartnerPortalController');
const { createRateLimiter } = require('../middleware/rateLimiter');

// Public: a partner opens their private link without signing in.
router.get('/:token', createRateLimiter(), controller.getPortal);

module.exports = router;
