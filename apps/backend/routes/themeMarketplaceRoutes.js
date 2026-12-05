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

const developerRouter = express.Router();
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
runtimeRouter.get('/:slug/releases', controller.getPublicThemeReleases);
runtimeRouter.get('/:slug/reviews', controller.getPublicThemeReviews);
runtimeRouter.get('/releases/:releaseId/theme.json', controller.getRuntimeTheme);

module.exports = { adminRouter, developerRouter, runtimeRouter };
