const express = require('express');
const router = express.Router();
const storefrontSettingsController = require('../controller/storefrontSettingsController');
const storefrontThemeCatalogController = require('../controller/storefrontThemeCatalogController');
const verifyToken = require('../utils/verifyToken');
const { createRateLimiter } = require('../middleware/rateLimiter');
const { canControlApps, canDesignStore, canManageTracking, canSaveStoreSettings } = require('../middleware/appControl');

const publicSettingsLimiter = createRateLimiter({
  endpoint: 'storefront_settings_public',
});

const revisionsLimiter = createRateLimiter({
  endpoint: 'storefront_settings_revisions',
});

// Public storefront settings (no auth required)
router.get('/public', publicSettingsLimiter, storefrontSettingsController.getPublicSettings);


router.get(
  '/',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontSettingsController.getSettings,
);

router.get(
  '/theme-catalog',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontThemeCatalogController.getCompanyCatalog,
);

router.get(
  '/theme-catalog/history',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontThemeCatalogController.getPurchaseHistory,
);

router.get(
  '/theme-catalog/draft',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontThemeCatalogController.getThemeDraft,
);

router.delete(
  '/theme-catalog/draft',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canDesignStore,
  storefrontThemeCatalogController.discardThemeDraft,
);

router.post(
  '/theme-catalog/:themeId/draft',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canDesignStore,
  storefrontThemeCatalogController.saveThemeDraft,
);

router.post(
  '/theme-catalog/:themeId/purchase',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canControlApps,
  storefrontThemeCatalogController.purchaseTheme,
);

router.post(
  '/theme-catalog/:themeId/activate',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canDesignStore,
  storefrontThemeCatalogController.activateTheme,
);

router.put(
  '/',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canSaveStoreSettings,
  storefrontSettingsController.updateSettings,
);

router.post(
  '/platform-gateway/request',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canControlApps,
  storefrontSettingsController.requestPlatformGateway,
);

router.delete(
  '/platform-gateway/request',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canControlApps,
  storefrontSettingsController.cancelPlatformGatewayRequest,
);

router.get(
  '/revisions',
  revisionsLimiter,
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontSettingsController.getRevisions,
);

router.get(
  '/revisions/:id',
  revisionsLimiter,
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontSettingsController.getRevisionById,
);

router.post(
  '/revisions/:id/restore',
  revisionsLimiter,
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canControlApps,
  storefrontSettingsController.restoreRevision,
);

router.post(
  '/reset',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canControlApps,
  storefrontSettingsController.resetSettings,
);

router.post(
  '/test-facebook-pixel',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canManageTracking,
  storefrontSettingsController.testFacebookPixel,
);

router.post(
  '/test-facebook-capi',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canManageTracking,
  storefrontSettingsController.testFacebookCapi,
);

router.post(
  '/send-test-event',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canManageTracking,
  storefrontSettingsController.sendTestEvent,
);

router.get(
  '/pixel-diagnostics',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontSettingsController.getPixelDiagnostics,
);

router.post(
  '/check-token-permissions',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canManageTracking,
  storefrontSettingsController.checkTokenPermissions,
);

router.get(
  '/pixels',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontSettingsController.getPixels,
);

router.post(
  '/pixels',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canManageTracking,
  storefrontSettingsController.addPixel,
);

router.put(
  '/pixels/:id',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canManageTracking,
  storefrontSettingsController.updatePixel,
);

router.delete(
  '/pixels/:id',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canManageTracking,
  storefrontSettingsController.deletePixel,
);

router.post(
  '/pixels/:id/test',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canManageTracking,
  storefrontSettingsController.testPixelById,
);

router.post(
  '/create-pixel',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  canManageTracking,
  storefrontSettingsController.createFacebookPixel,
);

router.get(
  '/business-accounts',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontSettingsController.getBusinessAccounts,
);

router.get(
  '/clarity-analytics',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  storefrontSettingsController.getClarityAnalytics,
);

module.exports = router;
