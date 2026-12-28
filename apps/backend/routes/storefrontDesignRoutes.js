'use strict';

const express = require('express');
const router = express.Router();
const controller = require('../controller/storefrontDesignController');
const verifyToken = require('../utils/verifyToken');
const { requireDbPermission } = require('../middleware/rbacMiddleware');

const canRead = [
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  requireDbPermission('settings.read'),
];
const canWrite = [
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  requireDbPermission('settings.manage'),
];

router.get('/', ...canRead, controller.getDesign);
router.get('/themes', ...canRead, controller.searchThemes);
router.get('/sections', ...canRead, controller.listSections);
router.put('/draft', ...canWrite, controller.updateDraft);
router.delete('/draft', ...canWrite, controller.deleteDraft);
router.post('/draft/publish', ...canWrite, controller.publishDraft);

module.exports = router;
