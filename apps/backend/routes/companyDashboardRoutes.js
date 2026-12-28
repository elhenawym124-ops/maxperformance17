const express = require('express');
const router = express.Router();
const companyDashboardController = require('../controller/companyDashboardController');
const companyLinksController = require('../controller/companyLinksController');
const verifyToken = require("../utils/verifyToken");
const { cacheMiddleware } = require('../middleware/performanceOptimization');
const permissionService = require('../services/permissionService');

// Runs before the shared company cache, which keeps the two versions apart.
const resolveFinancialAccess = async (req, res, next) => {
  try {
    req.canViewFinancials = await permissionService.canViewCompanyFinancials(req.user, req.user?.companyId);
  } catch (error) {
    console.error('[DASHBOARD] Financial access check failed:', error.message);
    req.canViewFinancials = false;
  }
  next();
};

router.get('/', verifyToken.authenticateToken, verifyToken.requireCompanyAccess, resolveFinancialAccess, cacheMiddleware(60000), companyDashboardController.companyDashboardOverview)
router.get('/dashboard', verifyToken.authenticateToken, verifyToken.requireCompanyAccess, resolveFinancialAccess, cacheMiddleware(60000), companyDashboardController.companyDashboardOverview) // Alias for compatibility

router.get('/widget-data', verifyToken.authenticateToken, verifyToken.requireCompanyAccess, cacheMiddleware(30000), companyDashboardController.getWidgetData)

router.get('/settings', verifyToken.authenticateToken, verifyToken.requireCompanyAccess, companyDashboardController.companySettings)

router.put('/settings', verifyToken.authenticateToken, verifyToken.requireRole(['COMPANY_ADMIN', 'OWNER']), companyDashboardController.updateCompanySettings)


// ==================== COMPANY LINKS ROUTES ====================

router.get('/links', verifyToken.authenticateToken, verifyToken.requireCompanyAccess, companyLinksController.listCompanyLinks);

router.post(
  '/links',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  verifyToken.requireRole(['COMPANY_ADMIN', 'OWNER', 'SUPER_ADMIN']),
  companyLinksController.createCompanyLink
);

router.put(
  '/links/:id',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  verifyToken.requireRole(['COMPANY_ADMIN', 'OWNER', 'SUPER_ADMIN']),
  companyLinksController.updateCompanyLink
);

router.delete(
  '/links/:id',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  verifyToken.requireRole(['COMPANY_ADMIN', 'OWNER', 'SUPER_ADMIN']),
  companyLinksController.deleteCompanyLink
);

router.get(
  '/links/:id/password',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  verifyToken.requireRole(['COMPANY_ADMIN', 'OWNER', 'SUPER_ADMIN']),
  companyLinksController.getCompanyLinkPassword
);

router.get(
  '/links/share-token',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  verifyToken.requireRole(['COMPANY_ADMIN', 'OWNER', 'SUPER_ADMIN']),
  companyLinksController.getCompanyLinksShareToken
);

router.post(
  '/links/share-token',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  verifyToken.requireRole(['COMPANY_ADMIN', 'OWNER', 'SUPER_ADMIN']),
  companyLinksController.generateCompanyLinksShareToken
);

router.delete(
  '/links/share-token',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  verifyToken.requireRole(['COMPANY_ADMIN', 'OWNER', 'SUPER_ADMIN']),
  companyLinksController.revokeCompanyLinksShareToken
);
module.exports = router;
