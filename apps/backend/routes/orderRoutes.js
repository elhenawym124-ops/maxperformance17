const express = require('express');
const router = express.Router();
const orderController = require('../controller/orderController');
const bulkSearchController = require('../controller/bulkSearchController');
const verifyToken = require('../utils/verifyToken');
const { checkAppAccess } = require('../middleware/checkAppAccess');
const { staffOnly } = require('../middleware/staffOnly');

// Apply authentication and company access check
router.use(verifyToken.authenticateToken);
router.use(verifyToken.requireCompanyAccess);
router.use(staffOnly());
router.use(checkAppAccess('order-core'));

router.get('/', orderController.getAllOrders);
router.get('/export', require('./orders'));
router.get('/:id', orderController.getOneOrder);
router.post('/:id/payment-link', orderController.getOrderPaymentLink);
router.put('/:id', orderController.updateOrder);
router.post('/:id/status', orderController.updateOrderStatus);
router.put('/:id/status', orderController.updateOrderStatus);
router.patch('/:id/status', orderController.updateOrderStatus);
router.delete('/all', verifyToken.requireRole(['OWNER', 'COMPANY_ADMIN', 'MANAGER']), orderController.deleteAllOrders);
router.post('/trash/move', verifyToken.requireRole(['OWNER', 'COMPANY_ADMIN', 'MANAGER']), orderController.moveOrdersToTrash);
router.post('/trash/restore', verifyToken.requireRole(['OWNER', 'COMPANY_ADMIN', 'MANAGER']), orderController.restoreOrdersFromTrash);

// Bulk Search Route
router.post('/bulk-search', bulkSearchController.bulkSearchOrders);

// Customer Rating Routes
const ordersHandler = require('./orders');
if (ordersHandler.handleCustomerRatingUpdate) {
  router.put('/:id/customer-rating', ordersHandler.handleCustomerRatingUpdate);
  router.post('/:id/customer-rating', ordersHandler.handleCustomerRatingUpdate);
}
if (ordersHandler.handleCustomerRatingRecalculate) {
  router.post('/:id/recalculate-rating', ordersHandler.handleCustomerRatingRecalculate);
}

module.exports = router;
