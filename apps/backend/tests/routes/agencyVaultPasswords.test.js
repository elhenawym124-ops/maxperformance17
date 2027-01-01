/** Who may see a saved password, and what is left behind when they do. */
process.env.DATA_ENCRYPTION_KEY = 'unit-test-vault-encryption-secret-key-2027';

let mockUser;
const mockRows = [];
const mockDb = {
  userCompany: { findFirst: jest.fn(async () => null) },
  activityLog: { create: jest.fn(async ({ data }) => data), count: jest.fn(async () => 0) },
  user: { findUnique: jest.fn() },
  $executeRawUnsafe: jest.fn(async () => 0),
  $queryRawUnsafe: jest.fn(async (sql, id, companyId) => {
    if (!sql.includes(`"credentialType" = 'PASSWORD'`)) return [];
    return mockRows.filter((row) => row.id === id && row.companyId === companyId && row.status !== 'REVOKED');
  }),
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockDb,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: (fn) => fn(),
}));
jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => { req.user = mockUser; next(); },
  requireCompanyAccess: (_req, _res, next) => next(),
}));
jest.mock('../../middleware/checkAppAccess', () => ({
  checkAppAccess: () => (_req, _res, next) => next(),
  filterActiveCompanyAppSlugs: () => [],
}));

const express = require('express');
const request = require('supertest');
const { encryptField } = require('../../utils/fieldEncryption');
const app = express().use(express.json()).use('/agency', require('../../routes/agencyRoutes'));

const ACCOUNT_PASSWORD = 'my own sign-in';
const accountHash = require('bcryptjs').hashSync(ACCOUNT_PASSWORD, 4);
const PASSWORD = ' Cl1ent-Pass phrase that is long ';
const owner = { id: 'u1', role: 'OWNER', companyId: 'c1', firstName: 'Mona', lastName: 'Ali' };
const reveal = (user, id = 'v1', accountPassword = ACCOUNT_PASSWORD) => {
  mockUser = user;
  return request(app).post(`/agency/vault/${id}/reveal`).send({ accountPassword });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRows.length = 0;
  mockRows.push({ id: 'v1', companyId: 'c1', label: 'لوحة العميل', status: 'ACTIVE', secretEncrypted: encryptField(PASSWORD) });
  mockDb.userCompany.findFirst.mockResolvedValue(null);
  mockDb.activityLog.create.mockImplementation(async ({ data }) => data);
  mockDb.activityLog.count.mockResolvedValue(0);
  mockDb.user.findUnique.mockResolvedValue({ password: accountHash });
});

test.each(['OWNER', 'COMPANY_ADMIN'])('%s sees the password exactly as it was typed, and the log says who', async (role) => {
  const res = await reveal({ ...owner, role });
  expect(res.status).toBe(200);
  expect(res.body.data.password).toBe(PASSWORD);
  expect(res.headers['cache-control']).toBe('no-store');
  const [{ data }] = mockDb.activityLog.create.mock.calls[0];
  expect(data).toMatchObject({ companyId: 'c1', userId: 'u1', action: 'VAULT_PASSWORD_REVEALED', severity: 'HIGH' });
  expect(data.description).toContain('Mona Ali');
  expect(JSON.stringify(data)).not.toContain('Cl1ent');
});

test.each([
  ['a manager below the admin', { ...owner, role: 'MANAGER', userPermissions: ['settings.manage'] }],
  ['an employee', { ...owner, role: 'AGENT' }],
  ['an agency partner inside the client company', { ...owner, role: 'AGENCY_PARTNER_ADMIN' }],
  ['the service key of the agents', { id: 'ai-service', role: 'AI_SERVICE', service: true, companyId: 'c1' }],
  ["the agents' own identity", { ...owner, role: 'AI_BRIDGE', scope: 'ai-bridge' }],
  ['an agent acting for the owner', { ...owner, scope: 'ai-asker' }],
  ["the owner's API key", { ...owner, authType: 'USER_API_KEY' }],
  ['platform staff signed in as the admin', { ...owner, role: 'COMPANY_ADMIN', scope: 'login-as' }],
  ['a platform admin who does not work here', { id: 'p1', role: 'SUPER_ADMIN', companyId: 'c1' }],
])('%s is refused and nothing is read', async (_who, user) => {
  const res = await reveal(user);
  expect(res.status).toBe(403);
  expect(JSON.stringify(res.body)).not.toContain('Cl1ent');
  expect(mockDb.$queryRawUnsafe).not.toHaveBeenCalled();
});

test('a wrong account password shows nothing, and the log says who tried', async () => {
  const res = await reveal(owner, 'v1', 'guess');
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('WRONG_ACCOUNT_PASSWORD');
  expect(mockDb.$queryRawUnsafe).not.toHaveBeenCalled();
  const [{ data }] = mockDb.activityLog.create.mock.calls[0];
  expect(data).toMatchObject({ userId: 'u1', action: 'VAULT_PASSWORD_REFUSED', severity: 'HIGH' });
  expect(JSON.stringify(data)).not.toContain('guess');
});

test.each([[undefined], [''], [{ not: 'text' }]])('no account password (%p) is asked for, not counted', async (value) => {
  mockUser = owner;
  const res = await request(app).post('/agency/vault/v1/reveal').send({ accountPassword: value });
  expect(res.body.code).toBe('ACCOUNT_PASSWORD_REQUIRED');
  expect(mockDb.activityLog.create).not.toHaveBeenCalled();
});

test('after five wrong tries even the right password waits', async () => {
  mockDb.activityLog.count.mockResolvedValue(5);
  const res = await reveal(owner);
  expect(res.status).toBe(429);
  expect(mockDb.user.findUnique).not.toHaveBeenCalled();
});

test('guesses sent together are not all tried', async () => {
  const answers = await Promise.all(Array.from({ length: 8 }, () => reveal(owner, 'v1', 'guess')));
  expect(answers.filter((r) => r.status === 429).length).toBeGreaterThan(0);
  expect((await reveal(owner)).status).toBe(200);
});

test('a platform admin who owns this company is its owner here too', async () => {
  mockDb.userCompany.findFirst.mockResolvedValue({ role: 'OWNER', roleRef: null });
  expect((await reveal({ id: 'p1', role: 'SUPER_ADMIN', companyId: 'c1' })).status).toBe(200);
});

test("another company's password, a deleted one and a token are all not found", async () => {
  expect((await reveal({ ...owner, companyId: 'c2' })).status).toBe(404);
  expect((await reveal(owner, 'token-id')).status).toBe(404);
  mockRows[0].status = 'REVOKED';
  expect((await reveal(owner)).status).toBe(404);
});

test('a password that looks like our own encrypted text is still a password', async () => {
  mockRows[0].secretEncrypted = encryptField('enc:v1:my-odd-password');
  expect((await reveal(owner)).body.data.password).toBe('enc:v1:my-odd-password');
  mockRows[0].secretEncrypted = 'enc:v1:broken';
  expect((await reveal(owner)).status).toBe(404);
});

test('nothing is shown when the showing cannot be recorded', async () => {
  mockDb.activityLog.create.mockRejectedValue(new Error('db down'));
  const res = await reveal(owner);
  expect(res.status).toBe(503);
  expect(JSON.stringify(res.body)).not.toContain('Cl1ent');
});

test.each([[owner, true], [{ ...owner, role: 'AGENT' }, false], [{ ...owner, scope: 'ai-asker' }, false]])(
  'the list tells the screen whether to offer the button, and never holds a password',
  async (user, canReveal) => {
    mockUser = user;
    const res = await request(app).get('/agency/vault');
    expect(res.body.data.canReveal).toBe(canReveal);
    expect(JSON.stringify(res.body)).not.toContain('Cl1ent');
  },
);
