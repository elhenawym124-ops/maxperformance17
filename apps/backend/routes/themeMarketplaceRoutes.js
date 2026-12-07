'use strict';

const express = require('express');
const multer = require('multer');
const verifyToken = require('../utils/verifyToken');
const {
  authenticateToken,
  requireSuperAdmin,
} = require('../middleware/superAdminMiddleware');
const {
  MAX_IMAGE_UPLOAD_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
} = require('../services/themeMarketplace/themeValidator');
const controller = require('../controller/themeMarketplaceController');
const devSandboxController = require('../controller/devSandboxController');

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
adminRouter.post('/releases/:releaseId/yank', controller.adminYankRelease);
adminRouter.post('/releases/:releaseId/approve', controller.approveRelease);
adminRouter.post('/releases/:releaseId/reject', controller.rejectRelease);
adminRouter.post('/releases/:releaseId/request-changes', controller.requestChanges);
adminRouter.get('/payout-requests', controller.adminListPayoutRequests);
adminRouter.post('/payout-requests/:userId/:requestId', controller.adminUpdatePayoutRequest);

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

const developerAssetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (SUPPORTED_IMAGE_MIME_TYPES.includes(String(file?.mimetype || '').toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('الصيغ المدعومة فقط هي PNG و JPG و WebP'));
    }
  },
});

const handleDeveloperImageUpload = (req, res, next) => {
  developerAssetUpload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || 'فشل رفع الصورة',
      });
    }
    return next();
  });
};

const developerRouter = express.Router();
developerRouter.post('/auth/register', developerAuthRateLimiter, controller.registerDeveloperAccount);
developerRouter.post('/auth/login', developerAuthRateLimiter, controller.loginDeveloperAccount);
developerRouter.use(verifyToken.authenticateToken);
developerRouter.get('/profile', controller.getDeveloperProfile);
developerRouter.put('/profile', controller.saveDeveloperProfile);
developerRouter.get('/analytics', controller.getDeveloperAnalytics);
developerRouter.get('/payouts', controller.getDeveloperPayouts);
developerRouter.post('/payout-requests', controller.createDeveloperPayoutRequest);
developerRouter.put('/payout-settings', controller.saveDeveloperPayoutSettings);
developerRouter.get('/reviews', controller.listDeveloperReviews);
developerRouter.post('/reviews/:slug/:reviewId/reply', controller.replyToThemeReview);
developerRouter.get('/support-tickets', controller.listDeveloperSupportTickets);
developerRouter.post('/support-tickets/:ticketId/reply', controller.replyDeveloperSupportTicket);
developerRouter.post('/uploads/image', handleDeveloperImageUpload, controller.uploadDeveloperAsset);
developerRouter.get('/releases', controller.listDeveloperReleases);
developerRouter.post('/releases', controller.createDeveloperRelease);
developerRouter.get('/releases/:releaseId/preview', controller.developerPreviewRelease);
developerRouter.post('/releases/:releaseId/preview-token', controller.createDeveloperPreviewToken);
developerRouter.post('/releases/:releaseId/submit', controller.submitForReview);
developerRouter.post('/releases/:releaseId/withdraw', controller.withdrawDeveloperRelease);
developerRouter.post('/releases/:releaseId/yank', controller.yankDeveloperRelease);
developerRouter.delete('/releases/:releaseId', controller.deleteDeveloperDraft);
developerRouter.get('/cli-tokens', controller.listCliTokens);
developerRouter.post('/cli-tokens', controller.createCliToken);
developerRouter.delete('/cli-tokens/:tokenId', controller.revokeCliToken);
developerRouter.get('/sandbox-stores', devSandboxController.listSandboxStores);
developerRouter.post('/sandbox-stores', devSandboxController.createSandboxStore);
developerRouter.post('/sandbox-stores/:id/seed', devSandboxController.seedSandboxStore);
developerRouter.delete('/sandbox-stores/:id', devSandboxController.archiveSandboxStore);

const runtimeRouter = express.Router();
runtimeRouter.get('/catalog', controller.getPublicCatalog);
runtimeRouter.get('/developer-spec', controller.getPublicDeveloperSpec);
runtimeRouter.get('/cli-script', controller.downloadCliScript);
runtimeRouter.get('/developers/:slug', controller.getPublicDeveloperProfile);
runtimeRouter.get('/:slug/releases', controller.getPublicThemeReleases);
runtimeRouter.get('/:slug/reviews', controller.getPublicThemeReviews);
runtimeRouter.post('/:slug/support', developerAuthRateLimiter, controller.createPublicThemeSupportTicket);
runtimeRouter.get('/releases/:releaseId/theme.json', controller.getRuntimeTheme);

module.exports = { adminRouter, developerRouter, runtimeRouter };
