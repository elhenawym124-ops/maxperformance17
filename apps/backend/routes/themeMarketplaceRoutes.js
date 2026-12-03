'use strict';

const express = require('express');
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
adminRouter.post('/releases/:releaseId/publish', controller.publishRelease);

const runtimeRouter = express.Router();
runtimeRouter.get('/releases/:releaseId/theme.json', controller.getRuntimeTheme);

module.exports = { adminRouter, runtimeRouter };
