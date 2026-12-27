/**
 * @module agentManagersOnly
 * @description Who may change what a company's agents do: pause them, edit their instructions, rules and schedules.
 */
const { hasPermission } = require('../services/permissionService');

const MANAGER_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER', 'SUPER_ADMIN']);

/** `req.user.role` is the role held in the open company. An owner may also hand «إدارة الوكلاء» to a custom role. */
const mayManageAgents = (user) =>
  user?.service === true
  || MANAGER_ROLES.has(String(user?.role || '').toUpperCase())
  || hasPermission(user?.userPermissions, 'ai.agents');

const agentManagersOnly = (req, res, next) => {
  if (mayManageAgents(req.user)) return next();
  const message = 'التحكم في الوكلاء متاح للمالك أو المدير فقط';
  return res.status(403).json({ success: false, code: 'MANAGERS_ONLY', message, error: message });
};

module.exports = { agentManagersOnly, mayManageAgents };
