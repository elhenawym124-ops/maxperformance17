/**
 * Who may give a job inside a company, and who may change another person's sign-in.
 *
 * Running the platform belongs to the account itself (User.role) and is never given from inside a
 * company. An owner or admin job is given, taken or touched only by an owner or an admin.
 */
const { getSharedPrismaClient } = require('./sharedDatabase');
const permissionService = require('./permissionService');
const { isPlatformRole } = require('../utils/merchantAccountScope');

const ADMIN_JOBS = new Set(['OWNER', 'COMPANY_ADMIN']);
const upper = (value) => String(value || '').trim().toUpperCase();
const hasAdminJob = (keys) => keys.some((key) => ADMIN_JOBS.has(upper(key)));
const isPlatformActor = (actor) => actor?.role === 'SUPER_ADMIN';
const isAdminActor = (actor) => hasAdminJob([actor?.role, ...(Array.isArray(actor?.roles) ? actor.roles : [])]);

const refusal = (code, message) => ({ status: 403, code, message });
const NOT_A_COMPANY_ROLE = refusal('ROLE_NOT_ASSIGNABLE', 'لا يمكن منح هذا الدور من داخل الشركة');
const ADMINS_ONLY = refusal('ADMIN_ONLY', 'هذا الإجراء متاح لمالك الشركة أو مديرها العام فقط');

const jobsOf = async (userId, companyId) => {
  const membership = await getSharedPrismaClient().userCompany.findUnique({
    where: { userId_companyId: { userId, companyId } },
    select: { id: true, role: true, roleRef: { select: { key: true } } },
  });
  if (!membership) return { main: [], extra: [] };
  return {
    main: [membership.role, membership.roleRef?.key].filter(Boolean).map(upper),
    extra: (await permissionService.getAdditionalRoleKeys(membership.id)).map(upper),
  };
};

/**
 * Null when `actor` may give these roles, otherwise { status, code, message }.
 * A form that sends a person's present roles back unchanged is not a change.
 */
const refuseRoleChange = async ({ actor, companyId, targetUserId = null, role = null, roleId = null, additional }) => {
  const next = role ? [upper(role)] : [];
  if (roleId) {
    const row = await getSharedPrismaClient().role.findUnique({
      where: { id: roleId },
      select: { key: true, companyId: true },
    });
    if (!row || !permissionService.isRoleAccessibleInCompany(row, companyId)) {
      return refusal('ROLE_NOT_IN_COMPANY', 'هذا الدور غير موجود في شركتك');
    }
    next.push(upper(row.key));
  }
  const extras = Array.isArray(additional) && additional.length > 0
    ? (await permissionService.resolveCompanyRoles(companyId, additional)).map((row) => upper(row.key))
    : [];
  next.push(...extras);

  if (next.some(isPlatformRole)) return NOT_A_COMPANY_ROLE;
  if (isPlatformActor(actor) || isAdminActor(actor)) return null;

  const now = targetUserId ? await jobsOf(targetUserId, companyId) : { main: [], extra: [] };
  const held = [...now.main, ...now.extra];
  const given = next.some((key) => !held.includes(key));
  const taken = Array.isArray(additional) && now.extra.some((key) => !next.includes(key));
  if (!given && !taken) return null;

  if (targetUserId && targetUserId === actor?.id) {
    return refusal('OWN_ROLE', 'لا يمكنك تغيير دورك بنفسك');
  }
  return hasAdminJob([...next, ...held]) ? ADMINS_ONLY : null;
};

/** Null when `actor` may change this person's sign-in (password, email, active), otherwise a refusal. */
const refuseAccountChange = async ({ actor, companyId, targetUserId }) => {
  if (isPlatformActor(actor) || (targetUserId && targetUserId === actor?.id)) return null;
  const target = await getSharedPrismaClient().user.findUnique({
    where: { id: targetUserId },
    select: { role: true },
  });
  if (isPlatformRole(target?.role)) return refusal('PLATFORM_ACCOUNT', 'هذا الحساب لا يُدار من داخل الشركة');
  if (isAdminActor(actor)) return null;
  const now = await jobsOf(targetUserId, companyId);
  return hasAdminJob([...now.main, ...now.extra]) ? ADMINS_ONLY : null;
};

/**
 * Whether this request is the company's owner or admin in person, signed in the ordinary way.
 * Agents acting for someone, API keys and platform staff signed in as the admin carry a mark, so any mark refuses.
 */
const isAdminInPerson = async (actor, companyId) => {
  if (!actor?.id || actor.service || actor.scope || actor.authType || actor.tokenType) return false;
  if (isAdminActor(actor)) return true;
  if (!isPlatformActor(actor)) return false;
  const own = await getSharedPrismaClient().userCompany.findFirst({
    where: { userId: actor.id, companyId, isActive: true },
    select: { role: true, roleRef: { select: { key: true } } },
  });
  return hasAdminJob([own?.role, own?.roleRef?.key]);
};

module.exports = { refuseRoleChange, refuseAccountChange, isAdminInPerson };
