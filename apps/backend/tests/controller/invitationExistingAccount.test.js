// An invitation link must never open an account that already belongs to someone.
const bcrypt = require('bcryptjs');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'invitation-test-secret-0123456789abcdef';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'invitation-test-refresh-0123456789abcdef';

const mockPrisma = {
  user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
  userCompany: { create: jest.fn() },
  employee: { findFirst: jest.fn(), count: jest.fn().mockResolvedValue(0), create: jest.fn() },
  employeeInvitation: { findUnique: jest.fn(), update: jest.fn() },
  userInvitation: { findUnique: jest.fn(), update: jest.fn() },
};
const mockTwoFactor = { isEnabled: jest.fn() };
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (fn) => fn(),
  initializeSharedDatabase: jest.fn(),
}));
jest.mock('../../services/twoFactorService', () => mockTwoFactor);
jest.mock('../../services/hr/staffSyncService', () => ({
  syncStaffRecord: jest.fn().mockResolvedValue({ employee: { id: 'e1', employeeNumber: 'EMP-001' } }),
}));

const { acceptEmployeeInvitation } = require('../../controller/employeeInvitationController');
const { acceptInvitation } = require('../../controller/invitationController');

const OWN = 'owner-password';
const victim = {
  id: 'victim', email: 'victim@example.com', firstName: 'V', lastName: 'X', role: 'SUPER_ADMIN',
  isActive: true, password: bcrypt.hashSync(OWN, 4), userCompanies: [],
};
const invitation = {
  id: 'i1', token: 't', status: 'PENDING', companyId: 'c1', role: 'AGENT', email: null,
  expiresAt: new Date(Date.now() + 60000), company: { id: 'c1', name: 'C' },
};
const response = () => {
  const res = { cookie: jest.fn(), body: null, code: 200 };
  res.status = (code) => { res.code = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};
const flows = [
  ['employee link', acceptEmployeeInvitation],
  ['user invitation', acceptInvitation],
];
const call = async (handler, password) => {
  const res = response();
  await handler({ params: { token: 't' }, headers: {}, body: { token: 't', email: victim.email, password, firstName: 'A', lastName: 'B' } }, res);
  return res;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.employee.count.mockResolvedValue(0);
  mockPrisma.user.findUnique.mockResolvedValue(victim);
  mockPrisma.employeeInvitation.findUnique.mockResolvedValue(invitation);
  mockPrisma.userInvitation.findUnique.mockResolvedValue({ ...invitation, email: victim.email });
  mockTwoFactor.isEnabled.mockResolvedValue(false);
});

describe.each(flows)('%s', (_name, handler) => {
  it('refuses an existing account without its own password', async () => {
    const res = await call(handler, 'attacker-password');
    expect(res.code).toBe(409);
    expect(res.body.code).toBe('PASSWORD_REQUIRED_FOR_EXISTING_USER');
    expect(res.cookie).not.toHaveBeenCalled();
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
    expect(mockPrisma.userCompany.create).not.toHaveBeenCalled();
  });
  it('lets the owner of the account in with its password', async () => {
    const res = await call(handler, OWN);
    expect(res.code).toBe(201);
    expect(res.body.data.token).toBeTruthy();
  });
  it('joins but does not sign in an account with two-step login', async () => {
    mockTwoFactor.isEnabled.mockResolvedValue(true);
    const res = await call(handler, OWN);
    expect(res.code).toBe(201);
    expect(res.body.data.token).toBeNull();
    expect(res.cookie).not.toHaveBeenCalled();
  });
});
