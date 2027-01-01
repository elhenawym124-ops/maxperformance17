/** What a company may decide for itself, and what it may never decide for the platform or another company. */
const mockDb = {
  role: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(async () => []), create: jest.fn(async ({ data }) => data), update: jest.fn(async () => ({})) },
  permission: { findMany: jest.fn(async () => []) },
  rolePermission: { deleteMany: jest.fn() },
  userCompanyRole: { findMany: jest.fn(async () => []) },
  userCompany: { findUnique: jest.fn(), findFirst: jest.fn(async () => null), update: jest.fn(), updateMany: jest.fn(), count: jest.fn(async () => 0) },
  user: { findUnique: jest.fn(async () => ({ role: 'AGENT' })), findMany: jest.fn(async () => []), updateMany: jest.fn(), update: jest.fn() },
  employee: { findFirst: jest.fn(async () => null), updateMany: jest.fn() },
  company: { findUnique: jest.fn() },
  activityLog: { create: jest.fn(async () => ({})) },
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockDb,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: (fn) => fn(),
}));
jest.mock('../../utils/activeStaffFilter', () => ({
  ...jest.requireActual('../../utils/activeStaffFilter'),
  cleanupDeactivatedStaffSideEffects: jest.fn(),
}));

const { roleInCompany } = require('../../utils/merchantAccountScope');
const { keepPartnershipSettings } = require('../../utils/partnershipSettings');
const { refuseRoleChange, refuseAccountChange } = require('../../services/roleAssignmentGuard');
const permissionService = require('../../services/permissionService');
const partnerships = require('../../services/agencyPartnershipService');

const owner = { id: 'boss', role: 'OWNER' };
const clerk = { id: 'clerk', role: 'HR_CLERK' };
const member = (role, key = null) => ({ id: 'uc', role, roleRef: key ? { key } : null });

beforeEach(() => {
  jest.clearAllMocks();
  mockDb.userCompany.findUnique.mockResolvedValue(member('AGENT'));
  mockDb.userCompany.findFirst.mockResolvedValue(null);
  mockDb.user.findUnique.mockResolvedValue({ role: 'AGENT' });
  mockDb.employee.findFirst.mockResolvedValue(null);
  mockDb.role.findUnique.mockResolvedValue(null);
});

test.each(['SUPER_ADMIN', 'super_admin', ' Super_Admin ', 'AI_SERVICE'])('a job named %s does not run the platform', (name) => {
  expect(roleInCompany({ role: 'AGENT', companyId: 'c1' }, 'c1', name)).toBe('AGENT');
});

test("ordinary jobs, and the agents' own identity, are read as they are", () => {
  for (const name of ['OWNER', 'COMPANY_ADMIN', 'MANAGER', 'CUSTOM_SALES', 'AI_BRIDGE']) {
    expect(roleInCompany({ role: 'AGENT', companyId: 'c1' }, 'c1', name)).toBe(name);
  }
});

describe('giving a role', () => {
  const ask = (input) => refuseRoleChange({ companyId: 'c1', targetUserId: 'someone', ...input });

  test('nobody gives a platform role from inside a company, not even the owner', async () => {
    for (const role of ['SUPER_ADMIN', 'AI_BRIDGE']) expect(await ask({ actor: owner, role })).toMatchObject({ status: 403 });
    mockDb.role.findUnique.mockResolvedValue({ key: 'SUPER_ADMIN', companyId: 'c1' });
    expect(await ask({ actor: owner, roleId: 'r1' })).toMatchObject({ status: 403 });
    mockDb.role.findMany.mockResolvedValueOnce([{ id: 'r1', key: 'super_admin', companyId: 'c1' }]);
    expect(await ask({ actor: owner, role: 'AGENT', additional: ['r1'] })).toMatchObject({ status: 403 });
  });

  test("another company's role is refused, a built-in one is not", async () => {
    mockDb.role.findUnique.mockResolvedValue({ key: 'SALES', companyId: 'c2' });
    expect(await ask({ actor: owner, roleId: 'r2' })).toMatchObject({ code: 'ROLE_NOT_IN_COMPANY' });
    mockDb.role.findUnique.mockResolvedValue({ key: 'MANAGER', companyId: '__system__' });
    expect(await ask({ actor: owner, roleId: 'r3' })).toBeNull();
  });

  test('an owner gives any job of the company', async () => {
    for (const role of ['OWNER', 'COMPANY_ADMIN', 'MANAGER', 'AGENT']) expect(await ask({ actor: owner, role })).toBeNull();
  });

  test('staff who manage users give ordinary jobs only, and not to themselves', async () => {
    expect(await ask({ actor: clerk, role: 'MANAGER' })).toBeNull();
    expect(await ask({ actor: clerk, role: 'OWNER' })).toMatchObject({ code: 'ADMIN_ONLY' });
    expect(await ask({ actor: clerk, role: 'MANAGER', targetUserId: 'clerk' })).toMatchObject({ code: 'OWN_ROLE' });
    mockDb.userCompany.findUnique.mockResolvedValue(member('OWNER'));
    expect(await ask({ actor: clerk, role: 'AGENT' })).toMatchObject({ code: 'ADMIN_ONLY' });
  });

  test('a form that sends the same role back is not a change', async () => {
    mockDb.userCompany.findUnique.mockResolvedValue(member('OWNER'));
    expect(await ask({ actor: clerk, role: 'OWNER', additional: [] })).toBeNull();
  });
});

test('a sign-in is changed by the person, a manager of ordinary staff, or an owner; never a platform account', async () => {
  const ask = (actor) => refuseAccountChange({ actor, companyId: 'c1', targetUserId: 'someone' });
  expect(await ask(clerk)).toBeNull();
  mockDb.userCompany.findUnique.mockResolvedValue(member('AGENT', 'COMPANY_ADMIN'));
  expect(await ask(clerk)).toMatchObject({ code: 'ADMIN_ONLY' });
  expect(await ask(owner)).toBeNull();
  mockDb.user.findUnique.mockResolvedValue({ role: 'SUPER_ADMIN' });
  expect(await ask(owner)).toMatchObject({ code: 'PLATFORM_ACCOUNT' });
  expect(await ask({ id: 'x', role: 'SUPER_ADMIN' })).toBeNull();
});

test('a company names its own roles freely, apart from the built-in names', async () => {
  for (const key of ['SUPER_ADMIN', 'owner', 'AI_SERVICE']) {
    await expect(permissionService.createCustomRole('c1', { key, name: 'x', permissionKeys: [] }, 'boss')).rejects.toMatchObject({ statusCode: 400 });
  }
  await expect(permissionService.createCustomRole('c1', { key: 'SALES_LEAD', name: 'x', permissionKeys: [] }, 'boss')).resolves.toMatchObject({ key: 'SALES_LEAD' });
});

test('built-in roles belong to every company, so only the platform edits them', async () => {
  mockDb.role.findFirst.mockResolvedValue({ id: 'r', companyId: '__system__', isBuiltIn: true, name: 'مدير' });
  await expect(permissionService.updateCustomRole('c1', 'r', { name: 'x', permissionKeys: [] }, 'boss')).rejects.toMatchObject({ statusCode: 403 });
  expect(mockDb.rolePermission.deleteMany).not.toHaveBeenCalled();
  await permissionService.updateCustomRole('c1', 'r', { name: 'x', permissionKeys: [] }, 'root', { platform: true });
  expect(mockDb.role.update).toHaveBeenCalled();
});

describe('a partnership counts only when the client approved it', () => {
  const copy = { id: 'p1', status: 'ACTIVE', clientCompanyId: 'client', approvedModules: { ads: 'MANAGE_SPEND' }, scopedRoleId: 'role-x', provisionedUserIds: ['victim'] };
  const agency = { id: 'agency', name: 'A', settings: JSON.stringify({ agencyData: { partnerships: [copy], clients: [{ id: 'k', linkedCompanyId: 'client', partnershipId: 'p1' }] } }) };
  const withClient = (settings) => mockDb.company.findUnique.mockImplementation(async ({ where }) =>
    (where.id === 'agency' ? agency : { id: 'client', name: 'C', isActive: true, settings: JSON.stringify(settings) }));
  const access = () => partnerships.resolvePartnerClientAccess(mockDb, { agencyCompanyId: 'agency', clientCompanyId: 'client', requiredModule: 'ads', minLevel: 'REPORT_ONLY' });
  const approved = { id: 'p1', agencyCompanyId: 'agency', status: 'ACTIVE', approvedModules: { ads: 'REPORT_ONLY' } };

  test.each([
    ['no record at all', {}],
    ['another agency manages it', { managedByAgency: { partnershipId: 'p9', agencyCompanyId: 'other', status: 'ACTIVE', approvedModules: { ads: 'MANAGE' } } }],
    ['still waiting', { agencyPartnershipRequests: [{ ...approved, status: 'PENDING' }] }],
    ['the record names another agency', { agencyPartnershipRequests: [{ ...approved, agencyCompanyId: 'other' }] }],
  ])('refused: %s', async (_name, settings) => {
    withClient(settings);
    expect((await access()).allowed).toBe(false);
  });

  test("allowed at the level in the client's record, not the agency's copy", async () => {
    withClient({ agencyPartnershipRequests: [approved] });
    expect(await access()).toMatchObject({ allowed: true, level: 'REPORT_ONLY' });
  });

  test('company settings sent from a form keep the recorded partnerships', () => {
    const stored = { managedByAgency: { partnershipId: 'p1' }, color: 'a' };
    expect(keepPartnershipSettings({ color: 'b', managedByAgency: { partnershipId: 'x' }, agencyData: { partnerships: [copy] } }, stored))
      .toEqual({ color: 'b', managedByAgency: { partnershipId: 'p1' } });
  });
});

describe('switching an employee on or off', () => {
  const { toggleEmployeeUserStatus } = require('../../controller/hrController');
  const run = async (actor, id, isActive) => {
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await toggleEmployeeUserStatus({ user: { companyId: 'c1', ...actor }, params: { id }, body: { isActive } }, res);
    return res;
  };
  const untouched = () => {
    expect(mockDb.user.updateMany).not.toHaveBeenCalled();
    expect(mockDb.userCompany.update).not.toHaveBeenCalled();
  };

  test.each([true, false])('someone who is not in this company is not found (%s)', async (isActive) => {
    expect((await run(owner, 'outsider', isActive)).statusCode).toBe(404);
    untouched();
  });

  test("this company's employee is switched off", async () => {
    mockDb.employee.findFirst.mockResolvedValue({ id: 'e1', userId: 'someone' });
    mockDb.userCompany.findFirst.mockResolvedValue({ id: 'uc', isActive: true });
    expect((await run({ id: 'm', role: 'MANAGER' }, 'e1', false)).body).toMatchObject({ success: true, isActive: false });
    expect(mockDb.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'someone' } }));
  });

  test('a manager switches off neither the owner nor themselves', async () => {
    mockDb.userCompany.findFirst.mockResolvedValue({ id: 'uc', isActive: true });
    mockDb.userCompany.findUnique.mockResolvedValue(member('OWNER'));
    expect((await run({ id: 'm', role: 'MANAGER' }, 'boss', false)).statusCode).toBe(403);
    expect((await run({ id: 'm', role: 'MANAGER' }, 'm', false)).statusCode).toBe(400);
    untouched();
  });
});
