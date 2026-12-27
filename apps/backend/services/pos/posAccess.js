const { getSharedPrismaClient } = require('../sharedDatabase');
const { hasPermission } = require('../permissionService');

/** Whoever may create an order may sell one at the counter, as before these checks existed. */
const SELL_PERMISSIONS = ['orders.create', 'orders.pos.view', 'orders.pos.manage', 'cafe.pos.access', 'cafe.view'];
const MANAGE_PERMISSION = 'orders.pos.manage';

/** The web menu shows the cashier to these whatever their stored permissions say. */
const FULL_ACCESS_ROLES = ['SUPER_ADMIN', 'OWNER', 'COMPANY_ADMIN', 'AI_SERVICE'];
const hasFullAccess = (user) => FULL_ACCESS_ROLES.includes(user?.role) || user?.service === true;

/** Call after requirePos, which loads req.user.userPermissions. */
const canManagePos = (user) =>
  hasFullAccess(user) ||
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

module.exports = { hasFullAccess, offlineActor, SELL_PERMISSIONS, MANAGE_PERMISSION, canManagePos, cashierNameOf };
