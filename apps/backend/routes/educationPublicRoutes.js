const express = require('express');
const router = express.Router();
const { getPublicAcademy } = require('../controller/educationPublicController');
const { createRateLimiter } = require('../middleware/rateLimiter');

router.get('/academy', createRateLimiter(), getPublicAcademy);

module.exports = router;
