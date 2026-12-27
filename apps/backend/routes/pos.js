const express = require('express');
const router = express.Router();
const pos = require('../controller/posController');
const verifyToken = require('../utils/verifyToken');
const { checkAppAccess } = require('../middleware/checkAppAccess');
const { requireDbPermission } = require('../middleware/rbacMiddleware');
const { SELL_PERMISSIONS, MANAGE_PERMISSION } = require('../services/pos/posAccess');

if (typeof verifyToken.authenticateToken !== 'function') {
  throw new Error('verifyToken.authenticateToken is not a function');
}

router.use(verifyToken.authenticateToken);
router.use(verifyToken.requireCompanyAccess);
router.use(checkAppAccess('pos-pro'));

const canSell = requireDbPermission(SELL_PERMISSIONS);
const canManage = requireDbPermission(MANAGE_PERMISSION);

router.get('/bootstrap', canSell, pos.bootstrap);
router.get('/catalog', canSell, pos.catalog);

router.post('/orders', canSell, pos.createPOSOrder);
router.get('/report', canManage, pos.report);
router.get('/sales/recent', canSell, pos.recentSales);
router.get('/sales/review', canManage, pos.salesToReview);
router.post('/sales/:id/reviewed', canManage, pos.markReviewed);
router.get('/sales/receipt/:receiptNumber', canSell, pos.findSale);
router.post('/returns', canSell, pos.createReturn);

router.get('/tabs', canSell, pos.listTabs);
router.put('/tabs/:id', canSell, pos.saveTab);
router.post('/tabs/:id/void', canSell, pos.voidLine);
router.post('/tabs/:id/sync', canSell, pos.syncTab);

router.post('/shifts', canSell, pos.openShift);
router.get('/shifts/current', canSell, pos.currentShift);
router.post('/shifts/:id/cash-movements', canSell, pos.addCashMovement);
router.post('/shifts/:id/close', canSell, pos.closeShift);
router.get('/shifts', canManage, pos.listShifts);
router.get('/shifts/:id', canManage, pos.getShift);

router.put('/settings', canManage, pos.updateSettings);
router.get('/registers', canManage, pos.listRegisters);
router.post('/registers', canManage, pos.saveRegister);
router.put('/registers/:id', canManage, pos.saveRegister);

module.exports = router;
