const express = require('express');
const router = express.Router();
const controller = require('../controller/educationPartnerPortalController');
const auth = require('../controller/educationPartnerAuthController');
const { authenticatePartner } = require('../utils/educationPartnerAuth');
const { extractSubdomainMiddleware } = require('../middleware/subdomainMiddleware');
const { createRateLimiter } = require('../middleware/rateLimiter');

// Signed in with a username and password. A company's own address only opens its own partners.
router.post('/login', createRateLimiter(), extractSubdomainMiddleware, auth.login);
router.get('/me', createRateLimiter(), extractSubdomainMiddleware, authenticatePartner, controller.getMyPortal);
router.put('/me/password', createRateLimiter(), extractSubdomainMiddleware, authenticatePartner, auth.changePassword);

// Public: a partner opens their private link without signing in.
router.get('/:token', createRateLimiter(), controller.getPortal);

module.exports = router;
