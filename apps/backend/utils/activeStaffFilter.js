/**
 * Active-staff guards and deactivation side-effect cleanup.
 *
 * Centralizes checking whether a user/employee is active within a company so
 * deactivated, suspended, resigned, or terminated accounts stop receiving
 * daily tasks, reminders, push notifications, and WhatsApp employee alerts.
 */

const INACTIVE_EMPLOYEE_STATUSES = new Set([
  'TERMINATED',
  'RESIGNED',
  'SUSPENDED',
  'CANCELLED',
]);

function isEmployeeStatusInactive(status) {
  if (!status) return false;
  return INACTIVE_EMPLOYEE_STATUSES.has(String(status).trim().toUpperCase());
}

/**
 * Return true unless we can verify the user, their company membership, or their
 * HR employee record is inactive/terminated/suspended/resigned.
 */
async function isUserActiveInCompany(prisma, companyId, userId) {
  if (!userId) return false;
  if (!prisma) return true;

  try {
    if (typeof prisma.user?.findUnique === 'function') {
      const user = await prisma.user.findUnique({
        where: { id: String(userId) },
        select: { id: true, isActive: true },
      });
      if (!user || user.isActive === false) return false;
    } else if (typeof prisma.user?.findFirst === 'function') {
      const user = await prisma.user.findFirst({
        where: { id: String(userId) },
        select: { id: true, isActive: true },
      });
      if (!user || user.isActive === false) return false;
    }

    if (companyId) {
      if (typeof prisma.userCompany?.findFirst === 'function') {
        const membership = await prisma.userCompany.findFirst({
          where: { userId: String(userId), companyId: String(companyId) },
          select: { isActive: true },
        });
        if (membership && membership.isActive === false) return false;
      }

      if (typeof prisma.employee?.findFirst === 'function') {
        const employee = await prisma.employee.findFirst({
          where: { companyId: String(companyId), userId: String(userId) },
          select: { status: true },
        });
        if (employee && isEmployeeStatusInactive(employee.status)) return false;
      }
    }
  } catch (err) {
    console.warn('[activeStaffFilter] isUserActiveInCompany check failed:', err?.message || err);
  }

  return true;
}

/**
 * Batch filter a list of userIds, returning a Set of active userIds in `companyId`.
 */
async function filterActiveUsersInCompany(prisma, companyId, userIds = []) {
  const uniqueIds = [...new Set((userIds || []).filter(Boolean).map(String))];
  const active = new Set(uniqueIds);
  if (!uniqueIds.length || !prisma) return active;

  try {
    if (typeof prisma.user?.findMany === 'function') {
      const users = await prisma.user.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true, isActive: true },
      });
      if (Array.isArray(users)) {
        const userMap = new Map(users.map((u) => [String(u.id), u]));
        for (const uid of uniqueIds) {
          const u = userMap.get(uid);
          if (!u || u.isActive === false) active.delete(uid);
        }
      }
    }

    if (companyId && active.size > 0) {
      const remaining = [...active];
      if (typeof prisma.userCompany?.findMany === 'function') {
        const memberships = await prisma.userCompany.findMany({
          where: { companyId: String(companyId), userId: { in: remaining } },
          select: { userId: true, isActive: true },
        });
        if (Array.isArray(memberships)) {
          for (const m of memberships) {
            if (m.isActive === false) active.delete(String(m.userId));
          }
        }
      }

      if (typeof prisma.employee?.findMany === 'function') {
        const employees = await prisma.employee.findMany({
          where: { companyId: String(companyId), userId: { in: remaining } },
          select: { userId: true, status: true },
        });
        if (Array.isArray(employees)) {
          for (const emp of employees) {
            if (emp.userId && isEmployeeStatusInactive(emp.status)) {
              active.delete(String(emp.userId));
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn('[activeStaffFilter] filterActiveUsersInCompany failed:', err?.message || err);
  }

  return active;
}

/**
 * Guard for WhatsApp EMPLOYEE notifications when either `employeeId` or `recipientPhone` is provided.
 */
async function isEmployeeActiveForNotification(prisma, companyId, { employeeId, recipientPhone } = {}) {
  if (!prisma || !companyId) return true;

  try {
    if (employeeId && typeof prisma.employee?.findFirst === 'function') {
      const emp = await prisma.employee.findFirst({
        where: {
          companyId: String(companyId),
          OR: [{ id: String(employeeId) }, { userId: String(employeeId) }],
        },
        select: { id: true, userId: true, status: true },
      });
      if (emp) {
        if (isEmployeeStatusInactive(emp.status)) return false;
        if (emp.userId) {
          return isUserActiveInCompany(prisma, companyId, emp.userId);
        }
        return true;
      }
      // employeeId may itself be a userId without an hr_employees row
      if (typeof prisma.user?.findUnique === 'function') {
        const user = await prisma.user.findUnique({
          where: { id: String(employeeId) },
          select: { id: true, isActive: true },
        });
        if (user) {
          return isUserActiveInCompany(prisma, companyId, user.id);
        }
      }
    }

    if (recipientPhone) {
      const cleanPhone = String(recipientPhone).trim();
      if (cleanPhone && typeof prisma.employee?.findMany === 'function') {
        const empMatches = await prisma.employee.findMany({
          where: {
            companyId: String(companyId),
            OR: [{ phone: cleanPhone }, { mobile: cleanPhone }],
          },
          select: { userId: true, status: true },
          take: 5,
        });
        if (Array.isArray(empMatches) && empMatches.length > 0) {
          for (const emp of empMatches) {
            if (!isEmployeeStatusInactive(emp.status)) {
              if (!emp.userId || (await isUserActiveInCompany(prisma, companyId, emp.userId))) {
                return true;
              }
            }
          }
          return false;
        }
      }
    }
  } catch (err) {
    console.warn('[activeStaffFilter] isEmployeeActiveForNotification failed:', err?.message || err);
  }

  return true;
}

/**
 * Clean up active push subscriptions when an employee is deactivated/terminated.
 */
async function cleanupDeactivatedStaffSideEffects(prisma, companyId, userId) {
  if (!prisma || !userId) return;
  try {
    if (typeof prisma.browserPushSubscription?.updateMany === 'function') {
      await prisma.browserPushSubscription.updateMany({
        where: {
          ...(companyId ? { companyId: String(companyId) } : {}),
          userId: String(userId),
          isActive: true,
        },
        data: { isActive: false },
      });
    }
  } catch (err) {
    console.warn('[activeStaffFilter] push cleanup failed:', err?.message || err);
  }
}

module.exports = {
  INACTIVE_EMPLOYEE_STATUSES,
  isEmployeeStatusInactive,
  isUserActiveInCompany,
  filterActiveUsersInCompany,
  isEmployeeActiveForNotification,
  cleanupDeactivatedStaffSideEffects,
};
