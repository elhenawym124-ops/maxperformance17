const mockPrisma = {
  companyApp: {
    findFirst: jest.fn(),
  },
};

jest.mock('../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
}));

const { passwordProblem } = require('../utils/passwordPolicy');

describe('passwordPolicy', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.companyApp.findFirst.mockResolvedValue(null);
  });

  it('requires 12+ chars and a special character for platform staff roles', async () => {
    await expect(
      passwordProblem('short', { role: 'SUPER_ADMIN', companyId: null }),
    ).resolves.toEqual(expect.stringContaining('12'));
    await expect(
      passwordProblem('Abcdefghijkl', { role: 'Project Manager', companyId: null }),
    ).resolves.toEqual(expect.stringContaining('12'));
    await expect(
      passwordProblem('Abcdefghij1!', { role: 'Developer', companyId: 'normal-company' }),
    ).resolves.toBeNull();
    expect(mockPrisma.companyApp.findFirst).not.toHaveBeenCalled();
  });

  it('does not treat THEME_DEVELOPER as platform staff', async () => {
    await expect(
      passwordProblem('abcdef', { role: 'THEME_DEVELOPER', companyId: null, minLength: 6 }),
    ).resolves.toBeNull();
  });

  it('requires a strong password for companies with an ACTIVE/TRIAL marketplace-hub app', async () => {
    mockPrisma.companyApp.findFirst.mockResolvedValue({ id: 'company-app-1' });
    await expect(
      passwordProblem('abcdefgh', { role: 'OWNER', companyId: 'marketplace-company', minLength: 6 }),
    ).resolves.toEqual(expect.stringContaining('12'));
    await expect(
      passwordProblem('Abcdefghij1!', { role: 'OWNER', companyId: 'marketplace-company' }),
    ).resolves.toBeNull();
    expect(mockPrisma.companyApp.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'marketplace-company',
          status: { in: ['ACTIVE', 'TRIAL'] },
          app: { slug: 'marketplace-hub' },
        }),
      }),
    );
  });

  it('keeps the existing 6 or 8 minimum for normal companies', async () => {
    await expect(
      passwordProblem('abcdef', { role: 'OWNER', companyId: 'normal-company', minLength: 6 }),
    ).resolves.toBeNull();
    await expect(
      passwordProblem('abcde', { role: 'OWNER', companyId: 'normal-company', minLength: 6 }),
    ).resolves.toEqual(expect.stringContaining('6'));
    await expect(
      passwordProblem('abcdefg', { role: 'Agent', companyId: null, minLength: 8 }),
    ).resolves.toEqual(expect.stringContaining('8'));
  });
});
