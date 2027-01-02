const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const { checkAppAccess } = require('../middleware/checkAppAccess');
const { requireDbPermission } = require('../middleware/rbacMiddleware');
const controller = require('../controller/marketplaceHubController');
const listingController = require('../controller/marketplaceListingController');
const telegramSourceController = require('../controller/channelTelegramSourceController');

// Isolated Marketplace Hub routes — authenticated, company-scoped & app-gated
router.use(verifyToken.authenticateToken);
router.use(verifyToken.requireCompanyAccess);
router.use(checkAppAccess('marketplace-hub'));
const canManageConnections = verifyToken.requireRole(
  ['OWNER', 'COMPANY_ADMIN', 'MANAGER'],
  'settings.manage',
);

// Phase 1: Core Utilities
router.get('/metadata', controller.getMetadata);
router.post('/calculate', controller.calculateProfit);
router.post('/calculate/compare', controller.compareMarketplaces);
router.get('/opportunities', controller.getOpportunities);
router.post('/qr', controller.generateQr);

// Phase 2: Credit Wallet & AI Studio (keys resolved strictly from public.ai_keys)
router.get('/wallet', controller.getWallet);
router.post('/wallet/calculate-plan', controller.calculateCustomPlan);
router.post('/ai/copy', controller.generateCopy);
router.post('/ai/image', controller.generateImageBrief);
router.post('/ai/prefill', controller.generatePrefill);
router.post('/ai/health-assess', controller.assessListingHealth);
router.post('/ai/copilot', controller.sellerCopilot);
router.get('/studio/drafts', controller.listDrafts);
router.post('/studio/drafts', controller.saveDraft);

// Phase 3 & 4: Vendors, CSV Import, Stock Distribution & Channel Connections
router.get('/vendors', controller.getVendors);
router.post('/import-csv', controller.importCsv);
router.post('/price-compare', controller.comparePrices);
router.get('/price-compare/history', controller.getPriceHistory);
router.get('/connections', controller.listConnections);
router.post('/connections', canManageConnections, controller.saveConnection);
router.post('/connections/amazon-oauth-exchange', canManageConnections, controller.exchangeAmazonOAuth);
router.post('/connections/test-amazon-sandbox', canManageConnections, controller.testAmazonSandbox);
router.post('/connections/test-store', canManageConnections, controller.testStoreConnection);
router.post('/connections/:platform/:country/verify', canManageConnections, controller.verifyConnection);
router.delete('/connections/:platform/:country', canManageConnections, controller.deleteConnection);
router.get('/dashboard/analytics', controller.getDashboardAnalytics);
router.post('/dashboard/analytics', controller.getDashboardAnalytics);
router.get('/catalog/products', controller.getCompanyCatalog);
router.post(
  '/catalog/push-products',
  requireDbPermission(['products.create']),
  requireDbPermission(['products.edit']),
  controller.pushToCompanyCatalog,
);
router.post('/catalog/amazon-lookup', controller.lookupAmazonCatalog);
router.get('/inventory/distribution', controller.getStockDistribution);
router.post('/inventory/distribute', controller.saveStockDistribution);

// Stage 3: Cost Groups, Currency Policy, Bulk SKU ZIP Images, Custom Fields & Sync Tickets
router.get('/cost-groups', controller.listCostGroups);
router.post('/cost-groups', controller.saveCostGroup);
router.delete('/cost-groups/:id', controller.deleteCostGroup);
router.get('/currency-policy', controller.getCurrencyPolicy);
router.post('/currency-policy', controller.saveCurrencyPolicy);
router.post('/import-sku-zip', controller.importSkuZip);
router.get('/custom-fields', controller.listCustomFields);
router.post('/custom-fields', controller.saveCustomField);
router.delete('/custom-fields/:id', controller.deleteCustomField);
router.get('/inventory/sync-policy', controller.getInventorySyncPolicy);
router.post('/inventory/sync-policy', controller.saveInventorySyncPolicy);
router.get('/inventory/tickets', controller.listStockTickets);
router.post('/inventory/tickets/scan', canManageConnections, controller.scanStockDiscrepancies);
router.post('/inventory/tickets/:id/resolve', canManageConnections, controller.resolveStockTicket);
router.post('/inventory/tickets/resolve-all', canManageConnections, controller.resolveAllStockTickets);

// Channel Listings (/api/v1/marketplace-hub/listings) — static paths before /:id
router.get('/listings/products', listingController.listProducts);
router.get('/listings/categories', listingController.listCategories);
router.get('/listings/category-fields', listingController.categoryFields);
router.get('/listings', listingController.listListings);
router.put('/listings/draft', canManageConnections, listingController.saveDraft);
router.post('/listings/templates', canManageConnections, listingController.importTemplate);
router.get('/listings/templates', listingController.listTemplates);
router.get('/listings/templates/:id/fields', listingController.getTemplateFields);
router.post('/listings/templates/:id/export', canManageConnections, listingController.exportTemplate);
router.get('/listings/:id', listingController.getListing);
router.post('/listings/:id/validate', canManageConnections, listingController.validateListing);
router.post('/listings/:id/image-isolation', canManageConnections, listingController.isolateImage);
router.post('/listings/:id/image-isolation/decision', canManageConnections, listingController.decideImage);
router.post('/listings/:id/publish', canManageConnections, listingController.publishListing);
router.post('/listings/:id/offer', canManageConnections, listingController.updateOffer);
router.post('/listings/:id/refresh', canManageConnections, listingController.refreshListing);
router.delete('/listings/:id', canManageConnections, listingController.deleteListing);

// Telegram channel product source
router.get('/telegram-source', telegramSourceController.getSource);
router.get('/telegram-source/channels', canManageConnections, telegramSourceController.getChannels);
router.put('/telegram-source', canManageConnections, telegramSourceController.saveSource);
router.delete('/telegram-source', canManageConnections, telegramSourceController.deleteSource);
router.get('/telegram-source/posts', canManageConnections, telegramSourceController.getPosts);
router.post('/telegram-source/import', canManageConnections, telegramSourceController.importPosts);

module.exports = router;
