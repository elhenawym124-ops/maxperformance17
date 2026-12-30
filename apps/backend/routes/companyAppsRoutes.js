const express = require('express');
const router = express.Router();
const companyAppsController = require('../controller/companyAppsController');
const verifyToken = require('../utils/verifyToken');
const { canControlApps, canChangeAppSettings } = require('../middleware/appControl');
const { hideFinancials } = require('../middleware/financialAccess');

router.use(verifyToken.authenticateToken);

router.get('/', companyAppsController.getMyApps);
router.get('/:id', companyAppsController.getAppDetails);
router.get('/:id/usage', hideFinancials, companyAppsController.getAppUsage);
router.put('/:id/settings', canChangeAppSettings, companyAppsController.updateSettings);
router.post('/:id/upgrade', canControlApps, companyAppsController.upgradeApp);
router.delete('/:id', canControlApps, companyAppsController.cancelApp);

module.exports = router;
