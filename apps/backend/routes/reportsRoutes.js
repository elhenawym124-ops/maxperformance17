const express = require('express');
const router = express.Router();
const reportsController = require('../controller/reportsController');
const productDeliveryReturnsController = require('../controller/productDeliveryReturnsController');
const { authenticateToken, requireCompanyAccess } = require('../utils/verifyToken');
const { cacheMiddleware } = require('../middleware/performanceOptimization');
const { hideFinancials, requireFinancials } = require('../middleware/financialAccess');

// O�O�O"USU, authentication O1U,U% O�U.USO1 routes OU,O�U,OO�USO�
// U�U, U.O3O�OrO_U. USO�U% U?U,O� O�U,OO�USO� O'O�U�O�U�
router.use(authenticateToken);
router.use(requireCompanyAccess);
router.use(['/profit-loss', '/sales', '/performance', '/dashboard'], requireFinancials);
router.use(hideFinancials);

// O�O-O�OO�USOO� OU,O�U,OO�USO� OU,O_U_USU. U,U,U? dashboard
router.use(cacheMiddleware(60000));

// المسار القديم للـ dashboard
router.get('/dashboard', reportsController.getReports);

// مسارات التقارير الجديدة
router.get('/all', reportsController.getAllReports);
router.get('/sales', reportsController.getSalesReport);
router.get('/customers', reportsController.getCustomersReport);
router.get('/conversations', reportsController.getConversationsReport);
router.get('/products', reportsController.getProductsReport);
router.get('/performance', reportsController.getPerformanceReport);
router.get('/moderators', reportsController.getModeratorsReport);
router.get('/orders-detailed', reportsController.getDetailedOrderReport);
router.get('/order-status-analytics', reportsController.getOrderStatusAnalytics);
router.get('/inventory-detailed', reportsController.getDetailedInventoryReport);
router.get('/profit-loss', reportsController.getProfitLossReport);
router.get('/products-delivery-returns', productDeliveryReturnsController.getProductDeliveryReturnsReport);

/**
 * POST /api/v1/reports/export-visual
 * Render any report (from chat markdown, structured kpis/tables, or reportId) to PNG / PDF
 * and optionally deliver to merchant inbox or WhatsApp.
 */
router.post('/export-visual', express.json({ limit: '5mb' }), async (req, res) => {
  try {
    const companyId =
      req.user?.companyId ||
      req.user?.effectiveCompanyId ||
      (req.user?.role === 'SUPER_ADMIN' ? req.body?.companyId : null);

    if (!companyId) {
      return res.status(403).json({ success: false, message: 'معرف الشركة غير متوفر' });
    }

    const {
      reportId,
      markdown,
      title,
      subtitle,
      periodLabel,
      summary,
      kpis,
      tables,
      highlights,
      format = 'both',
      shareToInbox = false,
      whatsappPhone = null,
      download = false,
    } = req.body || {};

    if (!reportId && !markdown && !title && !Array.isArray(tables) && !Array.isArray(kpis)) {
      return res.status(400).json({
        success: false,
        message: 'بيانات التقرير مطلوبة للتصدير (markdown أو kpis/tables أو reportId)',
      });
    }

    const { exportAndShareReport } = require('../services/agentReports/reportVisualExportService');
    const result = await exportAndShareReport({
      companyId,
      reportId,
      markdown,
      spec: { title, subtitle, periodLabel, summary, kpis, tables, highlights },
      format,
      shareToInbox: Boolean(shareToInbox),
      whatsappPhone,
      req,
    });

    if (download && (format === 'png' || format === 'pdf')) {
      const fs = require('fs');
      const filePath = format === 'png' ? result.pngPath : result.pdfPath;
      if (filePath && fs.existsSync(filePath)) {
        res.setHeader('Content-Type', format === 'png' ? 'image/png' : 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${result.filenameBase}.${format}"`,
        );
        return res.sendFile(filePath);
      }
    }

    return res.json({
      success: true,
      data: {
        title: result.title,
        periodLabel: result.periodLabel,
        generatedAt: result.generatedAt,
        pngUrl: result.pngUrl,
        pdfUrl: result.pdfUrl,
        pngRelativeUrl: result.pngRelativeUrl,
        pdfRelativeUrl: result.pdfRelativeUrl,
        sharedInbox: result.sharedInbox,
        whatsapp: result.whatsapp,
      },
    });
  } catch (error) {
    const status = error.statusCode || 500;
    console.error('❌ [Reports] export-visual error:', error.message);
    return res.status(status).json({
      success: false,
      message: error.message || 'تعذر تصدير التقرير بصرياً',
    });
  }
});

module.exports = router;
