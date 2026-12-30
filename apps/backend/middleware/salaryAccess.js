/**
 * What people earn is for the owner, the admins and roles granted the staff or payroll section, the same
 * people hrPermissionGate lets into it. Everyone else gets the rest of the record without it, except their own.
 *
 * Put these after authentication.
 */
const permissionService = require('../services/permissionService');

const SALARY_ROLES = ['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN'];
const SALARY_PERMISSIONS = ['hr.employees', 'hr.payroll'];
const SALARY_KEY = /salary/i;

const canViewSalaries = (user) =>
  SALARY_ROLES.includes(user?.role) ||
  (Array.isArray(user?.roles) && user.roles.some((r) => SALARY_ROLES.includes(r))) ||
  permissionService.hasPermission(user?.userPermissions, SALARY_PERMISSIONS);

const isPlain = (value) => value !== null && typeof value === 'object' && typeof value.toJSON !== 'function';

/** `viewerId` keeps their own figures: the record that is theirs, and the objects directly inside it. */
const withoutSalaries = (value, viewerId = null, insideOwn = false) => {
  if (Array.isArray(value)) return value.map((item) => withoutSalaries(item, viewerId));
  if (!isPlain(value)) return value;
  const own = insideOwn || (Boolean(viewerId) && [value.id, value.userId, value.user?.id].includes(viewerId));
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => own || !SALARY_KEY.test(key))
      .map(([key, item]) => [key, withoutSalaries(item, viewerId, own)])
  );
};

/** Leaves salaries out of the answer, and out of a change: the sender never saw the real one. */
const hideSalaries = (req, res, next) => {
  if (canViewSalaries(req.user)) return next();
  if (['POST', 'PUT', 'PATCH'].includes(req.method) && isPlain(req.body)) req.body = withoutSalaries(req.body);
  const viewerId = req.user?.id;
  const send = res.json;
  res.json = function json(body) {
    return send.call(this, withoutSalaries(body, viewerId));
  };
  return next();
};

const requireSalaryAccess = (req, res, next) => {
  if (canViewSalaries(req.user)) return next();
  return res.status(403).json({
    success: false,
    code: 'INSUFFICIENT_PERMISSIONS',
    message: 'هذا الجزء متاح للإدارة ولمن لديه صلاحية الموارد البشرية',
  });
};

module.exports = { canViewSalaries, hideSalaries, requireSalaryAccess, withoutSalaries };
