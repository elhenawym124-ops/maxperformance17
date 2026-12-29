jest.mock('../../services/educationPartners/partnerLedger', () => {
  class PartnerLedgerError extends Error {
    constructor(message, status = 400) {
      super(message);
      this.status = status;
    }
  }
  return { PartnerLedgerError };
});
const mockPrisma = { educationPartnerLogin: {}, educationPartner: {}, company: {} };
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const service = require('../../services/educationPartners/partnerLogin');
const { signPartnerToken, authenticatePartner } = require('../../utils/educationPartnerAuth');

const now = new Date('2027-01-10T10:00:00Z');
let rows;

const matches = (row, where) =>
  Object.entries(where).every(([key, want]) => {
    if (want && typeof want === 'object' && Array.isArray(want.in)) return want.in.includes(row[key]);
    if (want && typeof want === 'object' && 'gte' in want) return row[key] >= want.gte;
    return row[key] === want;
  });
const apply = (row, data) => {
  for (const [key, value] of Object.entries(data)) row[key] = value?.increment ? row[key] + value.increment : value;
  return { ...row };
};

beforeEach(() => {
  process.env.JWT_SECRET = 'test-secret';
  const hash = (p) => bcrypt.hashSync(p, 4);
  const base = { isActive: true, sessionVersion: 1, failedAttempts: 0, lockedUntil: null, lastLoginAt: null };
  rows = [
    { ...base, id: 'l1', companyId: 'c1', partnerId: 'p1', username: 'karim_1', passwordHash: hash('right-pass') },
    { ...base, id: 'l2', companyId: 'c2', partnerId: 'p2', username: 'karim_1', passwordHash: hash('right-pass') },
    { ...base, id: 'l3', companyId: 'c1', partnerId: 'p3', username: 'karimx1', passwordHash: hash('other-pass') },
  ];
  mockPrisma.educationPartnerLogin = {
    findMany: jest.fn(async ({ where }) => rows.filter((r) => matches(r, where)).map((r) => ({ ...r }))),
    findUnique: jest.fn(async ({ where }) => rows.find((r) => matches(r, where)) || null),
    update: jest.fn(async ({ where, data }) => apply(rows.find((r) => matches(r, where)), data)),
    updateMany: jest.fn(async ({ where, data }) => rows.filter((r) => matches(r, where)).forEach((r) => apply(r, data))),
    create: jest.fn(async ({ data }) => ({ ...base, id: 'new', ...data })),
  };
  mockPrisma.educationPartner = { findFirst: jest.fn(async ({ where }) => (where.companyId === 'c1' ? { id: where.id } : null)) };
  mockPrisma.company = {
    findMany: jest.fn(async ({ where }) => [{ id: 'c1', name: 'Center 1' }, { id: 'c2', name: 'Center 2' }].filter((c) => where.id.in.includes(c.id))),
  };
});

const check = (over) => service.checkPartnerLogin(mockPrisma, { username: 'karim_1', password: 'right-pass', now, ...over });

describe('partner username', () => {
  test('one form for case, Arabic digits and Egyptian phone numbers', () => {
    expect(service.normalizeUsername('  Karim_1 ')).toBe('karim_1');
    expect(service.normalizeUsername('+20 101 234 5678')).toBe('01012345678');
    expect(service.normalizeUsername('00201012345678')).toBe('01012345678');
    expect(service.normalizeUsername('٠١٠١٢٣٤٥٦٧٨')).toBe('01012345678');
  });
});

describe('partner sign-in check', () => {
  test('right password in one center signs in and clears failures', async () => {
    rows[0].failedAttempts = 3;
    const result = await check({ companyId: 'c1', username: 'KARIM_1' });
    expect(result).toMatchObject({ status: 'ok', login: { id: 'l1' }, company: { id: 'c1' } });
    expect(rows[0]).toMatchObject({ failedAttempts: 0, lastLoginAt: now });
  });

  test('the same sign-in in two centers asks which one, and only after the right password', async () => {
    expect((await check({})).companies.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(await check({ password: 'wrong' })).toEqual({ status: 'invalid' });
  });

  test('an unknown name and a stopped sign-in look like a wrong password', async () => {
    expect(await check({ username: 'nobody' })).toEqual({ status: 'invalid' });
    rows[0].isActive = false;
    expect(await check({ companyId: 'c1' })).toEqual({ status: 'invalid' });
  });

  test('eight wrong passwords lock it for ten minutes, the right one included', async () => {
    for (let i = 0; i < 8; i += 1) await check({ companyId: 'c1', password: 'wrong' });
    expect(await check({ companyId: 'c1' })).toEqual({ status: 'locked' });
    const later = new Date(now.getTime() + 11 * 60000);
    expect((await check({ companyId: 'c1', now: later })).status).toBe('ok');
    expect(rows[2].failedAttempts).toBe(0);
  });
});

describe('staff manage the sign-in', () => {
  const save = (over) => service.savePartnerLogin(mockPrisma, { companyId: 'c1', partnerId: 'p9', ...over });

  test('creating needs a good name and password and never returns the hash', async () => {
    await expect(save({ username: 'ab', password: 'long-enough' })).rejects.toThrow('اسم المستخدم من 3');
    await expect(save({ username: 'كريم', password: 'long-enough' })).rejects.toThrow('الإنجليزية');
    await expect(save({ username: 'karim', password: 'short' })).rejects.toThrow('كلمة المرور');
    await expect(save({ username: 'karim' })).rejects.toThrow('كلمة المرور');
    const { login, created } = await save({ username: 'Karim', password: 'long-enough' });
    expect(created).toBe(true);
    expect(login).toEqual({ username: 'karim', isActive: true, lastLoginAt: null });
  });

  test('a new password or stopping ends open sessions; a new name does not', async () => {
    await save({ partnerId: 'p1', username: 'karim2' });
    expect(rows[0].sessionVersion).toBe(1);
    await save({ partnerId: 'p1', password: 'brand-new-pass' });
    await save({ partnerId: 'p1', isActive: false });
    expect(rows[0].sessionVersion).toBe(3);
  });

  test('another company cannot touch it, and a taken name is refused clearly', async () => {
    await expect(save({ companyId: 'c2', partnerId: 'p1', password: 'brand-new-pass' })).rejects.toMatchObject({ status: 404 });
    mockPrisma.educationPartnerLogin.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 'P2002' }));
    await expect(save({ username: 'karim_1', password: 'long-enough' })).rejects.toMatchObject({ status: 409 });
  });
});

describe('partner session', () => {
  const run = async (token, company) => {
    const req = { headers: { authorization: token ? `Bearer ${token}` : undefined }, company };
    let status = 200;
    const res = { status(code) { status = code; return this; }, json() { return this; } };
    let passed = false;
    await authenticatePartner(req, res, () => { passed = true; });
    return { passed, status, partnerId: req.partnerLogin?.partnerId };
  };

  test('a live session names its partner', async () => {
    expect(await run(signPartnerToken(rows[0]))).toEqual({ passed: true, status: 200, partnerId: 'p1' });
  });

  test('staff endpoints cannot read the token, and a staff token is no partner session', async () => {
    expect(() => jwt.verify(signPartnerToken(rows[0]), 'test-secret')).toThrow();
    const staff = jwt.sign({ loginId: 'l1', companyId: 'c1', partnerId: 'p1', v: 1 }, 'test-secret');
    expect(await run(staff)).toMatchObject({ passed: false, status: 401 });
  });

  test('ends on a new password, on stopping, and on another company address', async () => {
    const token = signPartnerToken(rows[0]);
    expect(await run(token, { id: 'c2' })).toMatchObject({ passed: false, status: 401 });
    await service.changePartnerPassword(mockPrisma, { ...rows[0] }, { currentPassword: 'right-pass', newPassword: 'fresh-pass-1' });
    expect(await run(token)).toMatchObject({ passed: false, status: 401 });
    const renewed = signPartnerToken(rows[0]);
    expect((await run(renewed)).passed).toBe(true);
    rows[0].isActive = false;
    expect(await run(renewed)).toMatchObject({ passed: false, status: 401 });
    expect(await run(null)).toMatchObject({ passed: false, status: 401 });
  });

  test('changing the password needs the current one', async () => {
    await expect(
      service.changePartnerPassword(mockPrisma, { ...rows[0] }, { currentPassword: 'nope', newPassword: 'fresh-pass-1' })
    ).rejects.toThrow('الحالية غير صحيحة');
    expect(rows[0].failedAttempts).toBe(1);
  });
});
