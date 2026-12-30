/**
 * The companies a person works in and what they may do in each, for pages that work on all of them.
 * Each company is judged by the role the person holds there, never by the open company's role.
 */
const { getSharedPrismaClient } = require('./sharedDatabase');
const tenantContext = require('./tenantContext');
const { getUserPermissions } = require('./permissionService');
const { outsideRole } = require('../middleware/staffOnly');

/** The active companies the person is staff in, with the role and permissions held in each. */
const membershipsOf = async (userId) => {
  const rows = await getSharedPrismaClient().userCompany.findMany({
    where: { userId, isActive: true, company: { isActive: true } },
    select: { companyId: true, role: true, roleRef: { select: { key: true } }, company: { select: { name: true } } },
  });
  const all = await Promise.all(rows.map(async (row) => ({
    id: row.companyId,
    name: row.company.name,
    role: row.roleRef?.key || row.role,
    permissions: await getUserPermissions(userId, row.companyId),
  })));
  return all.filter((company) => !outsideRole(company));
};

/** What the person may do in each company, for pages that open a record of another company than the open one. */
const readCompanies = (userId) => tenantContext.bypass(async () =>
  (await membershipsOf(userId)).map(({ id, name, role, permissions }) => ({ id, name, role, permissions })));

module.exports = { readCompanies };
