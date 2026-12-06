'use strict';

const express = require('express');
const verifyToken = require('../utils/verifyToken');
const {
  authenticateToken,
  requireSuperAdmin,
} = require('../middleware/superAdminMiddleware');
const controller = require('../controller/themeMarketplaceController');

const adminRouter = express.Router();
adminRouter.use(authenticateToken);
adminRouter.use(requireSuperAdmin);

adminRouter.post('/releases', controller.createRelease);
adminRouter.get('/releases', controller.listReleases);
adminRouter.get('/developers', controller.listThemeDevelopers);
adminRouter.post('/developers/:userId/approve', controller.approveThemeDeveloper);
adminRouter.post('/developers/:userId/reject', controller.rejectThemeDeveloper);
adminRouter.get('/releases/:releaseId/preview', controller.adminPreviewRelease);
adminRouter.post('/releases/:releaseId/preview-token', controller.createAdminPreviewToken);
adminRouter.post('/releases/:releaseId/publish', controller.publishRelease);
adminRouter.post('/releases/:releaseId/approve', controller.approveRelease);
adminRouter.post('/releases/:releaseId/reject', controller.rejectRelease);
adminRouter.post('/releases/:releaseId/request-changes', controller.requestChanges);

const DEVELOPER_AUTH_WINDOW_MS = 60_000;
const DEVELOPER_AUTH_MAX = 15;
const developerAuthBucket = new Map();

const developerAuthRateLimiter = (req, res, next) => {
  const xffEntries = String(req.headers['x-forwarded-for'] || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const ip =
    String(req.headers['cf-connecting-ip'] || '').trim() ||
    xffEntries[xffEntries.length - 1] ||
    req.ip ||
    'unknown';
  const now = Date.now();
  const key = `dev-auth:${ip}`;
  const timestamps = (developerAuthBucket.get(key) || []).filter(
    (ts) => now - ts < DEVELOPER_AUTH_WINDOW_MS,
  );
  if (timestamps.length >= DEVELOPER_AUTH_MAX) {
    const retryAfter = Math.max(
      1,
      Math.ceil((timestamps[0] + DEVELOPER_AUTH_WINDOW_MS - now) / 1000),
    );
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({
      success: false,
      message: 'محاولات كتير جداً — استنى دقيقة وجرب تاني',
    });
  }
  timestamps.push(now);
  developerAuthBucket.set(key, timestamps);
  if (developerAuthBucket.size > 5000) {
    for (const [bucketKey, bucketTimestamps] of developerAuthBucket) {
      if (bucketTimestamps.every((ts) => now - ts >= DEVELOPER_AUTH_WINDOW_MS)) {
        developerAuthBucket.delete(bucketKey);
      }
    }
  }
  return next();
};

const developerRouter = express.Router();
developerRouter.post('/auth/register', developerAuthRateLimiter, controller.registerDeveloperAccount);
developerRouter.post('/auth/login', developerAuthRateLimiter, controller.loginDeveloperAccount);
developerRouter.use(verifyToken.authenticateToken);
developerRouter.get('/profile', controller.getDeveloperProfile);
developerRouter.put('/profile', controller.saveDeveloperProfile);
developerRouter.get('/releases', controller.listDeveloperReleases);
developerRouter.post('/releases', controller.createDeveloperRelease);
developerRouter.get('/releases/:releaseId/preview', controller.developerPreviewRelease);
developerRouter.post('/releases/:releaseId/preview-token', controller.createDeveloperPreviewToken);
developerRouter.post('/releases/:releaseId/submit', controller.submitForReview);

const runtimeRouter = express.Router();
runtimeRouter.get('/catalog', controller.getPublicCatalog);
runtimeRouter.get('/developer-spec', controller.getPublicDeveloperSpec);
runtimeRouter.get('/:slug/releases', controller.getPublicThemeReleases);
runtimeRouter.get('/:slug/reviews', controller.getPublicThemeReviews);
runtimeRouter.get('/releases/:releaseId/theme.json', controller.getRuntimeTheme);

module.exports = { adminRouter, developerRouter, runtimeRouter };
