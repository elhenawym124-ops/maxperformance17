const express = require('express');
const router = express.Router();
const controller = require('../controller/educationPaymentsController');
const shiftsController = require('../controller/educationCashierShiftsController');
const closingController = require('../controller/educationDailyClosingController');
const promisesController = require('../controller/educationPaymentPromisesController');
const verifyToken = require('../utils/verifyToken');
const requireEducationAppInstalled = require('../middleware/requireEducationAppInstalled');
const { requireDbPermission } = require('../middleware/rbacMiddleware');

router.use(verifyToken.authenticateToken, requireEducationAppInstalled);

const CAN_VIEW = ['education.financials.view', 'education.financials.collect'];

// Ledger + KPIs + dues
router.get('/payments', requireDbPermission(CAN_VIEW), controller.listPayments);
router.get('/payments/export', requireDbPermission(CAN_VIEW), controller.exportPayments);
router.get('/payments/summary', requireDbPermission(CAN_VIEW), controller.getSummary);
router.get('/reports', requireDbPermission(CAN_VIEW), controller.getReports);
router.get('/insights', requireDbPermission(CAN_VIEW), controller.getInsights);
router.get('/dues', requireDbPermission(CAN_VIEW), controller.getDues);
// Payment promises (وعود السداد)
router.get('/promises', requireDbPermission(CAN_VIEW), promisesController.listPromises);
router.post('/promises', requireDbPermission(['education.financials.collect', 'education.financials.manage']), promisesController.createPromise);
router.patch('/promises/:id', requireDbPermission(['education.financials.collect', 'education.financials.manage']), promisesController.updatePromiseStatus);
router.get('/discounts', requireDbPermission(CAN_VIEW), controller.getDiscountReport);
router.get('/collections', requireDbPermission(CAN_VIEW), controller.getCollectionReport);
router.get('/methods', requireDbPermission(CAN_VIEW), controller.getMethodReport);
router.get('/variances', requireDbPermission(CAN_VIEW), controller.getVarianceReport);
router.get('/cockpit', requireDbPermission(CAN_VIEW), controller.getCockpit);

// Student account statement (data + PDF/Excel export)
router.get('/students/:studentId/statement', requireDbPermission(CAN_VIEW), controller.getStatement);
router.get('/students/:studentId/statement/export', requireDbPermission(CAN_VIEW), controller.downloadStatement);

// Outstanding-balance reminders (statement nudge)
router.get('/statement-due', requireDbPermission(CAN_VIEW), controller.listStatementDue);
router.post('/statement-due/notify', requireDbPermission('education.financials.collect'), controller.notifyStatementDue);

// Parent engagement (delivery funnel + activation)
router.get('/engagement', requireDbPermission(CAN_VIEW), controller.getEngagement);

// Attendance × collection correlation
router.get('/attendance-link', requireDbPermission(CAN_VIEW), controller.getAttendancePaymentLink);
router.get('/group-pnl', requireDbPermission(CAN_VIEW), controller.getGroupPnl);

// Win-back worklist for at-risk students
const winbackController = require('../controller/educationWinbackController');
router.get('/winback', requireDbPermission(CAN_VIEW), winbackController.listWinback);
router.get('/winback/performance', requireDbPermission(CAN_VIEW), winbackController.getWinbackPerformance);
router.post('/winback/sync', requireDbPermission('education.financials.manage'), winbackController.syncWinback);
router.post('/winback/:id/complete', requireDbPermission('education.financials.collect'), winbackController.completeWinback);

// Weekly group alerts (loss / occupancy / dues / teacher cost)
const groupAlertsController = require('../controller/educationGroupAlertsController');
router.get('/group-alerts', requireDbPermission(CAN_VIEW), groupAlertsController.listGroupAlerts);
router.post('/group-alerts/sync', requireDbPermission('education.financials.manage'), groupAlertsController.syncGroupAlerts);
router.post('/group-alerts/:id/resolve', requireDbPermission('education.financials.manage'), groupAlertsController.resolveGroupAlert);
router.get('/payments/:id/receipt', requireDbPermission(CAN_VIEW), controller.getReceipt);
router.get('/payments/:id/pdf', requireDbPermission(CAN_VIEW), controller.downloadReceiptPdf);
router.post('/payments/:id/send-receipt', requireDbPermission(CAN_VIEW), controller.sendReceipt);

// Collections
router.post('/payments', requireDbPermission('education.financials.collect'), controller.recordPayment);
router.post('/group-members/:id/discount', requireDbPermission('education.financials.manage'), controller.setMemberDiscount);
router.post('/payments/:id/reverse', requireDbPermission('education.financials.manage'), controller.reversePayment);

// Parent wallet top-up requests
router.get('/topups', requireDbPermission(CAN_VIEW), controller.listPendingTopups);router.post('/topups/:id/release', requireDbPermission('education.financials.manage'), controller.releaseTopup);
router.post('/topups/:id/reject', requireDbPermission('education.financials.manage'), controller.rejectTopup);

// Cashier shifts (daily cash reconciliation)
router.get('/shifts', requireDbPermission(CAN_VIEW), shiftsController.listShifts);
router.get('/shifts/current', requireDbPermission(CAN_VIEW), shiftsController.getCurrentShift);
router.get('/shifts/:id', requireDbPermission(CAN_VIEW), shiftsController.getShiftById);
router.get('/shifts/:id/reconciliation', requireDbPermission(CAN_VIEW), shiftsController.getShiftReconciliation);
router.post('/shifts/open', requireDbPermission('education.financials.collect'), shiftsController.openShift);
router.post('/shifts/:id/close', requireDbPermission('education.financials.collect'), shiftsController.closeShift);

// Daily closing / Z-report
router.get('/daily-closing', requireDbPermission(CAN_VIEW), closingController.getDailyClosing);
router.get('/daily-closing/history', requireDbPermission(CAN_VIEW), closingController.listClosings);
router.post('/daily-closing/close', requireDbPermission('education.financials.manage'), closingController.closeDay);
router.post('/daily-closing/:id/reopen', requireDbPermission('education.financials.manage'), closingController.reopenDay);

// Coupons (discount engine)
const couponsController = require('../controller/educationCouponsController');
router.get('/coupons', requireDbPermission(CAN_VIEW), couponsController.listCoupons);
router.post('/coupons', requireDbPermission('education.financials.manage'), couponsController.createCoupon);
router.put('/coupons/:id', requireDbPermission('education.financials.manage'), couponsController.updateCoupon);
router.put('/coupons/:id/toggle', requireDbPermission('education.financials.manage'), couponsController.toggleCoupon);
router.delete('/coupons/:id', requireDbPermission('education.financials.manage'), couponsController.deleteCoupon);
router.post('/coupons/validate', requireDbPermission(CAN_VIEW), couponsController.validateCouponPreview);

// Repeated absence monitoring
const absenceController = require('../controller/educationAbsenceController');
router.get('/absence-alerts', requireDbPermission(CAN_VIEW), absenceController.listAbsenceAlerts);
router.post('/absence-alerts/run', requireDbPermission('education.financials.manage'), absenceController.runAbsenceAlerts);

module.exports = router;
