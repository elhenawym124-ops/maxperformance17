const express = require('express');
const router = express.Router();
const tiktokAuthController = require('../controller/tiktokAuthController');
const verifyToken = require('../utils/verifyToken');

router.get('/login', tiktokAuthController.login);
router.get('/callback', tiktokAuthController.callback);
router.get('/me', verifyToken.authenticateToken, tiktokAuthController.me);
router.get('/publish-url', verifyToken.authenticateToken, tiktokAuthController.getPublishUrl);
router.get('/settings', verifyToken.authenticateToken, tiktokAuthController.getPublishingSettings);
router.put('/settings', verifyToken.authenticateToken, tiktokAuthController.savePublishingSettings);

module.exports = router;
