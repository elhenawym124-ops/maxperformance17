const express = require('express');
const router = express.Router();
const controller = require('../controller/educationPartnersController');
const reports = require('../controller/educationPartnerReportsController');
const auth = require('../controller/educationPartnerAuthController');
const requests = require('../controller/educationPartnerRequestsController');
const verifyToken = require('../utils/verifyToken');
const requireEducationAppInstalled = require('../middleware/requireEducationAppInstalled');
const { requireDbPermission } = require('../middleware/rbacMiddleware');

router.use(verifyToken.authenticateToken, requireEducationAppInstalled);

const CAN_VIEW = ['education.financials.view', 'education.financials.collect'];
const CAN_MANAGE = 'education.financials.manage';

// Partners (marketers and schools) bring students and earn on their payments.
router.get('/', requireDbPermission(CAN_VIEW), controller.listPartners);
router.post('/', requireDbPermission(CAN_MANAGE), controller.createPartner);
router.get('/settings', requireDbPermission(CAN_VIEW), reports.getSettings);
router.put('/settings', requireDbPermission(CAN_MANAGE), reports.updateSettings);
router.get('/report', requireDbPermission(CAN_VIEW), reports.getReport);
router.get('/report/export', requireDbPermission(CAN_VIEW), reports.exportReport);
router.post('/sync', requireDbPermission(CAN_MANAGE), controller.syncCommissions);
router.put('/students/:studentId', requireDbPermission([CAN_MANAGE, 'education.students.manage']), controller.setStudentPartner);
router.get('/:id', requireDbPermission(CAN_VIEW), controller.getPartner);
router.put('/:id', requireDbPermission(CAN_MANAGE), controller.updatePartner);
router.patch('/:id/toggle', requireDbPermission(CAN_MANAGE), controller.togglePartner);
router.post('/:id/payouts', requireDbPermission(CAN_MANAGE), controller.createPayout);
router.post('/:id/access', requireDbPermission(CAN_MANAGE), auth.getAccessLink);
router.put('/:id/login', requireDbPermission(CAN_MANAGE), auth.saveLogin);
router.post('/:id/payout-request/reject', requireDbPermission(CAN_MANAGE), requests.rejectRequest);

module.exports = router;
