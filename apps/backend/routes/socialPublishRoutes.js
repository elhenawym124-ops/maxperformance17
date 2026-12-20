const express = require('express');
const router = express.Router();
const controller = require('../controller/socialPublishController');
const verifyToken = require('../utils/verifyToken');

router.get('/targets', verifyToken.authenticateToken, controller.getTargets);
router.get('/stats', verifyToken.authenticateToken, controller.getStats);
router.get('/calendar', verifyToken.authenticateToken, controller.getCalendar);
router.get('/analytics', verifyToken.authenticateToken, controller.getAnalytics);
router.get('/analytics/overview', verifyToken.authenticateToken, controller.getAnalyticsOverview);
router.get('/analytics/posts', verifyToken.authenticateToken, controller.getAnalyticsPosts);
router.get('/analytics/post-detail', verifyToken.authenticateToken, controller.getAnalyticsPostDetail);
router.get('/analytics/automations', verifyToken.authenticateToken, controller.getAnalyticsAutomations);
router.get('/readiness', verifyToken.authenticateToken, controller.getReadiness);

router.get('/posts', verifyToken.authenticateToken, controller.listPosts);
router.post('/posts', verifyToken.authenticateToken, controller.createPost);
router.get('/posts/:id', verifyToken.authenticateToken, controller.getPost);
router.patch('/posts/:id', verifyToken.authenticateToken, controller.updatePost);
router.post('/posts/:id/publish', verifyToken.authenticateToken, controller.publishNow);
router.post('/posts/:id/cancel', verifyToken.authenticateToken, controller.cancelPost);
router.post('/posts/:id/retry', verifyToken.authenticateToken, controller.retryPost);
router.delete('/posts/:id', verifyToken.authenticateToken, controller.deletePost);

module.exports = router;
