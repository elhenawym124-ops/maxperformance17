const express = require('express');
const router = express.Router();
const marketplaceController = require('../controller/marketplaceController');
const storefrontThemeCatalogController = require('../controller/storefrontThemeCatalogController');
const themeMarketplaceController = require('../controller/themeMarketplaceController');
const verifyToken = require("../utils/verifyToken");

// Public routes
router.get('/apps', verifyToken.optionalAuth, marketplaceController.getAllApps);
router.get('/apps/:slug', verifyToken.optionalAuth, marketplaceController.getAppDetails);
router.get('/categories', verifyToken.optionalAuth, marketplaceController.getCategories);
router.get('/featured', marketplaceController.getFeaturedApps);
router.get('/bundles', verifyToken.optionalAuth, marketplaceController.getBundles);
router.get('/bundles/:slug', verifyToken.optionalAuth, marketplaceController.getBundleDetails);

// Protected routes
router.get('/themes', verifyToken.authenticateToken, storefrontThemeCatalogController.getCompanyCatalog);
router.get('/themes/history', verifyToken.authenticateToken, storefrontThemeCatalogController.getPurchaseHistory);
router.get('/themes/draft', verifyToken.authenticateToken, storefrontThemeCatalogController.getThemeDraft);
router.delete('/themes/draft', verifyToken.authenticateToken, storefrontThemeCatalogController.discardThemeDraft);
router.post('/themes/:themeId/draft', verifyToken.authenticateToken, storefrontThemeCatalogController.saveThemeDraft);
router.post('/themes/:themeId/purchase', verifyToken.authenticateToken, storefrontThemeCatalogController.purchaseTheme);
router.post('/themes/:themeId/apply', verifyToken.authenticateToken, storefrontThemeCatalogController.activateTheme);
router.post('/themes/:themeId/reviews', verifyToken.authenticateToken, themeMarketplaceController.createThemeReview);
router.get('/logs', verifyToken.authenticateToken, marketplaceController.getMarketplaceLogs);
router.get('/history', verifyToken.authenticateToken, marketplaceController.getMarketplaceLogs);
router.post('/apps/:slug/install', verifyToken.authenticateToken, marketplaceController.installApp);
router.post('/apps/:slug/uninstall', verifyToken.authenticateToken, marketplaceController.uninstallApp);
router.post('/apps/:appId/review', verifyToken.authenticateToken, marketplaceController.addReview);
router.post('/bundles/:slug/subscribe', verifyToken.authenticateToken, marketplaceController.subscribeToBundle);
router.post('/bundles/:slug/checkout', verifyToken.authenticateToken, marketplaceController.createBundleCheckout);


module.exports = router;
