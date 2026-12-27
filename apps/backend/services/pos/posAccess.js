const { getSharedPrismaClient } = require('../sharedDatabase');
const { hasPermission } = require('../permissionService');

/** Whoever can open the cashier page today can sell. */
const SELL_PERMISSIONS = ['orders.pos.view', 'orders.pos.manage', 'cafe.pos.access', 'cafe.view'];
const MANAGE_PERMISSION = 'orders.pos.manage';

/** Call after requireDbPermission, which loads req.user.userPermissions. */
const canManagePos = (user) =>
  ['SUPER_ADMIN', 'OWNER', 'AI_SERVICE'].includes(user?.role) ||
  user?.service === true ||
  hasPermission(user?.userPermissions, MANAGE_PERMISSION);

const cashierNameOf = (user) =>
  user?.name || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || 'كاشير';

/**
 * Who did something offline, when somebody else's session is the one sending it. Only the
 * name on the record: what is allowed always follows the session.
 */
async function offlineActor(companyId, user, body) {
  const offline = body.soldOffline || body.openedOffline || body.closedOffline || body.offline;
  const id = body.cashierId ? String(body.cashierId) : null;
  if (!offline || !id || id === user.id) return user;
  const found = await getSharedPrismaClient().user.findFirst({
    where: { id, OR: [{ companyId }, { userCompanies: { some: { companyId } } }] },
    select: { id: true, firstName: true, lastName: true, email: true },
  });
  return found || user;
}

module.exports = { offlineActor, SELL_PERMISSIONS, MANAGE_PERMISSION, canManagePos, cashierNameOf };
