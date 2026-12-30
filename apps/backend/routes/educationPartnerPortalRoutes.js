const express = require('express');
const router = express.Router();
const controller = require('../controller/educationPartnerPortalController');
const auth = require('../controller/educationPartnerAuthController');
const requests = require('../controller/educationPartnerRequestsController');
const { authenticatePartner } = require('../utils/educationPartnerAuth');
const { extractSubdomainMiddleware } = require('../middleware/subdomainMiddleware');
const { createRateLimiter } = require('../middleware/rateLimiter');

// Signed in with a username and password. A company's own address only opens its own partners.
router.post('/login', createRateLimiter(), extractSubdomainMiddleware, auth.login);
router.get('/me', createRateLimiter(), extractSubdomainMiddleware, authenticatePartner, controller.getMyPortal);
router.put('/me/password', createRateLimiter(), extractSubdomainMiddleware, authenticatePartner, auth.changePassword);
router.post('/me/payout-request', createRateLimiter(), extractSubdomainMiddleware, authenticatePartner, requests.createRequest);
router.delete('/me/payout-request', createRateLimiter(), extractSubdomainMiddleware, authenticatePartner, requests.cancelRequest);

// Public: a partner opens their private link without signing in.
router.get('/:token', createRateLimiter(), controller.getPortal);

module.exports = router;
