const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../utils/verifyToken');
const deviceController = require('../controller/deviceController');

const DEVICE_MANAGER_ROLES = new Set([
  'SUPER_ADMIN',
  'COMPANY_ADMIN',
  'OWNER',
  'ADMIN',
  'MANAGER',
  'HR_MANAGER',
  'HR_ADMIN',
  'PROJECT MANAGER',
  'TEAM LEAD',
  'TEAM_LEADER',
]);

const DEVICE_READ_PERMS = ['settings.manage', 'settings.read', 'hr.attendance', 'hr.employees'];
const DEVICE_WRITE_PERMS = ['settings.manage', 'hr.attendance', 'hr.employees'];

// Helper to check for admin / HR / settings permission (across single role, multi-role, and RBAC perms)
const requireAdminOrManager = (req, res, next) => {
  const userRoles = [
    req.user?.role,
    ...(Array.isArray(req.user?.roles) ? req.user.roles : []),
  ]
    .filter(Boolean)
    .map((r) => String(r).trim().toUpperCase());

  if (userRoles.some((r) => DEVICE_MANAGER_ROLES.has(r))) {
    return next();
  }

  const perms = Array.isArray(req.user?.userPermissions) ? req.user.userPermissions : [];
  const allowedPerms = req.method === 'GET' ? DEVICE_READ_PERMS : DEVICE_WRITE_PERMS;
  if (allowedPerms.some((p) => perms.includes(p)) || perms.includes('*')) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: 'غير مصرح لك بإدارة أجهزة الشركة',
  });
};

// Device self-registration and status
router.post('/register', authenticateToken, deviceController.registerDevice);
router.get('/status', authenticateToken, deviceController.getCurrentDeviceStatus);

// Admin / HR device management & movement/failed-attempts report
router.get('/activity', authenticateToken, requireAdminOrManager, deviceController.getDeviceActivityReport);
router.get('/', authenticateToken, requireAdminOrManager, deviceController.listDevices);
router.patch('/:id/type', authenticateToken, requireAdminOrManager, deviceController.updateDevice);
router.delete('/:id', authenticateToken, requireAdminOrManager, deviceController.deleteDevice);

module.exports = router;
module.exports.requireAdminOrManager = requireAdminOrManager;
