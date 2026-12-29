const express = require('express');
const router = express.Router();
const orderInvoiceController = require('../controller/orderInvoiceController');
const verifyToken = require("../utils/verifyToken");
const { checkAppAccess } = require('../middleware/checkAppAccess');
const { getSharedPrismaClient, executeWithRetry } = require('../services/sharedDatabase');

// Answers 404 unless the invoice belongs to the signed-in company.
const companyInvoice = async (req, res, next) => {
  try {
    const { invoiceId, orderId, invoiceNumber } = req.params;
    const { companyId } = req.user;
    const key = invoiceId ? { id: invoiceId } : orderId ? { orderId } : { invoiceNumber };
    // Prisma drops an undefined filter, so a missing company must never reach the query.
    const invoice = typeof companyId === 'string' && companyId
      ? await executeWithRetry(() => getSharedPrismaClient().orderInvoice.findFirst({ where: { ...key, companyId }, select: { id: true } }))
      : null;
    if (!invoice) return res.status(404).json({ success: false, message: 'الفاتورة غير موجودة' });
    return next();
  } catch (error) {
    console.error('Error checking invoice company:', error);
    return res.status(500).json({ success: false, message: 'خطأ في جلب الفاتورة' });
  }
};

router.get('/', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), orderInvoiceController.getAllInvoices);

router.get('/stats', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), orderInvoiceController.getInvoiceStats);

// Generate invoice for an order
router.post('/generate/:orderId', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), orderInvoiceController.generateInvoice);

// Bulk generate invoices for multiple orders
router.post('/bulk-generate', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), orderInvoiceController.bulkGenerateInvoices);

// Get invoice by order ID
router.get('/order/:orderId', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), companyInvoice, orderInvoiceController.getInvoiceByOrderId);

router.get('/number/:invoiceNumber', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), companyInvoice, orderInvoiceController.getInvoiceByNumber);

router.get('/:invoiceId', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), companyInvoice, orderInvoiceController.getInvoiceById);

router.put('/:invoiceId', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), companyInvoice, orderInvoiceController.updateInvoice);

router.put('/:invoiceId/payment-status', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), companyInvoice, orderInvoiceController.updatePaymentStatus);

router.post('/:invoiceId/print', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), companyInvoice, orderInvoiceController.markAsPrinted);

router.post('/:invoiceId/email', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), companyInvoice, orderInvoiceController.markAsEmailed);

router.delete('/:invoiceId', verifyToken.authenticateToken, checkAppAccess('order-invoicing'), companyInvoice, orderInvoiceController.deleteInvoice);

module.exports = router;

