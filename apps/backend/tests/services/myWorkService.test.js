/** Every company is judged by the role held there, and read outside the open company's filter. */
const mockTenant = require('../../services/tenantContext');

const mockMembers = [
  { companyId: 'owned', role: 'OWNER', permissions: [] },
  { companyId: 'mod', role: 'AGENT', permissions: ['inbox.view', 'orders.view'] },
  { companyId: 'seller', role: 'AFFILIATE', permissions: ['inbox.view'] },
];
const withRole = (m) => m && {
  ...m,
  company: { name: `شركة ${m.companyId}` },
  roleRef: { key: m.role, permissions: m.permissions.map((key) => ({ permission: { key } })) },
};
const mockOpen = [];
const mockPrisma = {
  user: { findUnique: jest.fn(async () => ({ role: 'AGENT', companyId: 'mod' })) },
  userCompany: {
    findMany: jest.fn(async () => { mockOpen.push(mockTenant.getCompanyId()); return mockMembers.map(withRole); }),
    findUnique: jest.fn(async ({ where }) => withRole(mockMembers.find((m) => m.companyId === where.userId_companyId.companyId))),
  },
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));

const { readCompanies } = require('../../services/myWorkService');

it('lists what the person may do in each company they are staff in, and never as an affiliate', async () => {
  const companies = await mockTenant.run('mod', () => readCompanies('u1'));
  expect(companies.map(({ id, name, role }) => [id, name, role])).toEqual([['owned', 'شركة owned', 'OWNER'], ['mod', 'شركة mod', 'AGENT']]);
  expect(companies[1].permissions).toEqual(['inbox.view', 'orders.view']);
  expect(mockOpen).toEqual([null]);
});
