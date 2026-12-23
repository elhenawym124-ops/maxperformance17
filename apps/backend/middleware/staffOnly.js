// authenticateToken also accepts people outside the company team, and requireCompanyAccess lets them
// through because they have no membership row. Staff routers must refuse them explicitly.
const OUTSIDE_ROLES = new Set(['CUSTOMER', 'COURIER', 'STUDENT', 'SHIPPING_CLIENT', 'MERCHANT', 'AFFILIATE']);

/**
 * Refuses outside roles, except on the routes `isAllowed(req)` says they really use.
 * Place it right after the check that sets the company the handlers read.
 */
const staffOnly = (isAllowed = () => false) => (req, res, next) => {
  // A scoped API key carries its owner's role in baseRole.
  const isOutsider = [req.user?.role, req.user?.baseRole].some((role) => OUTSIDE_ROLES.has(role));
  if (!isOutsider || isAllowed(req)) return next();
  return res.status(403).json({
    success: false,
    code: 'STAFF_ONLY',
    message: 'هذا المسار متاح لفريق عمل الشركة فقط',
  });
};

module.exports = { staffOnly };
