/**
 * 💰 Deduction Routes
 * مسارات الخصومات اليدوية
 */

const express = require('express');
const router = express.Router();
const verifyToken = require("../utils/verifyToken");
const deductionController = require('../controller/deductionController');

const { handleHRError } = require('../utils/hrErrors');

console.log('🔧 [DEDUCTION-ROUTES] Loading deduction routes...');
console.log('🔧 [DEDUCTION-ROUTES] Controller functions:', Object.keys(deductionController));

// نفس سياسة الرواتب (utils/hrPayrollAccessPolicy.js): المدير يقرأ ويسجّل ويعدّل، والاعتماد والرفض والحذف للمالك والأدمن.
const canManage = verifyToken.requireRole(['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER', 'MANAGER'], 'hr.payroll');
const canDecide = verifyToken.requireRole(['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER'], 'hr.payroll');

// HR Routes - إدارة الخصومات
router.post('/', verifyToken.authenticateToken, canManage, deductionController.createDeduction);
router.get('/', verifyToken.authenticateToken, canManage, deductionController.getDeductions);
router.get('/stats', verifyToken.authenticateToken, canManage, deductionController.getDeductionStats);
router.get('/:id', verifyToken.authenticateToken, canManage, deductionController.getDeductionById);
router.put('/:id', verifyToken.authenticateToken, canManage, deductionController.updateDeduction);
router.post('/:id/approve', verifyToken.authenticateToken, canDecide, deductionController.approveDeduction);
router.post('/:id/reject', verifyToken.authenticateToken, canDecide, deductionController.rejectDeduction);
router.delete('/:id', verifyToken.authenticateToken, canDecide, deductionController.deleteDeduction);

// Error Handler
router.use(handleHRError);

module.exports = router;
