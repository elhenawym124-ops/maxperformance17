const members = [
  { companyId: 'owner', role: 'OWNER', permissions: [] },
  { companyId: 'admin', role: 'COMPANY_ADMIN', permissions: ['orders.view', 'orders.export'] },
  { companyId: 'agent', role: 'AGENT', permissions: ['orders.view'] },
  { companyId: 'marketer', role: 'AFFILIATE', permissions: ['affiliates.view'] },
];
const withRole = (m) => m && ({
  ...m,
  roleRef: { key: m.role, permissions: m.permissions.map((key) => ({ permission: { key } })) },
});
const mockPrisma = {
  user: { findUnique: jest.fn(async () => ({ role: 'COMPANY_ADMIN', companyId: 'admin' })) },
  userCompany: {
    findMany: jest.fn(async ({ where }) =>
      members.filter((m) => !where.companyId || where.companyId.in.includes(m.companyId)).map(withRole)),
    findUnique: jest.fn(async ({ where }) =>
      withRole(members.find((m) => m.companyId === where.userId_companyId.companyId))),
  },
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));

const { getCompanyIdsWithPermission } = require('../../services/permissionService');

describe('permissionService.getCompanyIdsWithPermission', () => {
  it('leaves out companies where the role cannot view orders', async () => {
    expect(await getCompanyIdsWithPermission('u1', 'orders.view')).toEqual(['owner', 'admin', 'agent']);
  });

  it('checks the permission it is given', async () => {
    expect(await getCompanyIdsWithPermission('u1', 'orders.export')).toEqual(['owner', 'admin']);
  });

  it('checks only the requested companies', async () => {
    expect(await getCompanyIdsWithPermission('u1', 'orders.view', ['agent', 'marketer', 'unknown'])).toEqual(['agent']);
  });
});
