/**
 * Shipping Portal Settlements Routes (SHIP-W5)
 * Mounted at /api/v1/shipping-portal/settlements
 */

const express = require('express');
const router = express.Router();
const controller = require('../controller/shippingSettlementPortalController');
const { manageShippingMoney } = require('../middleware/shippingFinanceAccess');

router.get('/', controller.listSettlements);
router.post('/preview', controller.previewSettlement);
router.post('/', manageShippingMoney, controller.createSettlement);
router.get('/:id', controller.getSettlementById);
router.post('/:id/approve', manageShippingMoney, controller.approveSettlement);
router.post('/:id/pay', manageShippingMoney, controller.paySettlement);
router.post('/:id/reject', manageShippingMoney, controller.rejectSettlement);
router.get('/:id/export', controller.exportSettlementCsv);

module.exports = router;
