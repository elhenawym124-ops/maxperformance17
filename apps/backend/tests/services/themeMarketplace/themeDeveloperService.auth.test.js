'use strict';

const mockTx = {
  user: {
    findFirst: jest.fn(),
    create: jest.fn(),
  },
  themeDeveloper: {
    findUnique: jest.fn(),
    create: jest.fn(),
  },
};

const mockPrisma = {
  $transaction: jest.fn(async (cb) => cb(mockTx)),
  user: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  themeDeveloper: {
    findUnique: jest.fn(),
    upsert: jest.fn(),
  },
};

jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  getSharedPrismaClientAsync: jest.fn(async () => mockPrisma),
  executeWithRetry: jest.fn(async (operation) => operation()),
}));

jest.mock('../../../utils/jwtSecret', () => ({
  getJwtSecret: () => 'test-jwt-secret',
  getJwtRefreshSecret: () => 'test-refresh-secret',
}));

jest.mock(
  'bcryptjs',
  () => ({
    hash: jest.fn(async (pwd) => `hashed:${pwd}`),
    compare: jest.fn(async (pwd, hash) => hash === `hashed:${pwd}`),
  }),
  { virtual: true },
);

jest.mock(
  'jsonwebtoken',
  () => ({
    sign: jest.fn((payload) => `jwt:${payload.userId}:${payload.role}`),
  }),
  { virtual: true },
);

const {
  themeDeveloperService,
  THEME_DEVELOPER_ROLE,
} = require('../../../services/themeMarketplace/themeDeveloperService');
const { getDeveloperSpec } = require('../../../services/themeMarketplace/themeValidator');

describe('themeDeveloperService standalone auth & spec', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('registers a standalone THEME_DEVELOPER account with no companyId and PENDING profile', async () => {
    mockTx.user.findFirst.mockResolvedValue(null);
    mockTx.themeDeveloper.findUnique.mockResolvedValue(null);
    mockTx.user.create.mockImplementation(async ({ data }) => ({
      id: 'user-dev-1',
      email: data.email,
      firstName: data.firstName,
      lastName: data.lastName,
      role: data.role,
      companyId: data.companyId,
      merchantId: null,
    }));
    mockTx.themeDeveloper.create.mockImplementation(async ({ data }) => ({
      id: 'prof-1',
      ...data,
      createdAt: new Date('2026-12-05T00:00:00Z'),
      updatedAt: new Date('2026-12-05T00:00:00Z'),
    }));

    const result = await themeDeveloperService.registerAccount({
      firstName: 'Ahmed',
      lastName: 'Nour',
      email: 'ahmed.dev@example.com',
      password: 'Password123',
      displayName: 'استوديو النور',
    });

    expect(mockTx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'ahmed.dev@example.com',
          role: THEME_DEVELOPER_ROLE,
          companyId: null,
        }),
      }),
    );
    expect(result.user.role).toBe('THEME_DEVELOPER');
    expect(result.user.companyId).toBeNull();
    expect(result.profile.status).toBe('PENDING');
    expect(result.profile.slug).toMatch(/^dev-[a-f0-9]+$/);
    expect(result.token).toBe('jwt:user-dev-1:THEME_DEVELOPER');
    expect(result.refreshToken).toBe('jwt:user-dev-1:THEME_DEVELOPER');
  });

  it('rejects duplicate email on developer registration', async () => {
    mockTx.user.findFirst.mockResolvedValue({ id: 'existing-user' });

    await expect(
      themeDeveloperService.registerAccount({
        firstName: 'Sara',
        lastName: 'Ali',
        email: 'sara@example.com',
        password: 'Password123',
      }),
    ).rejects.toMatchObject({ code: 'DEVELOPER_EMAIL_TAKEN' });
    expect(mockTx.user.create).not.toHaveBeenCalled();
  });

  it('rejects explicit taken slug on developer registration', async () => {
    mockTx.user.findFirst.mockResolvedValue(null);
    mockTx.themeDeveloper.findUnique.mockResolvedValue({ id: 'other-dev' });

    await expect(
      themeDeveloperService.registerAccount({
        firstName: 'Sara',
        lastName: 'Ali',
        email: 'sara2@example.com',
        password: 'Password123',
        displayName: 'Studio Sara',
        slug: 'studio-sara',
      }),
    ).rejects.toMatchObject({ code: 'DEVELOPER_SLUG_TAKEN' });
  });

  it('logs in a standalone THEME_DEVELOPER with null companyId', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'user-dev-1',
      email: 'dev@example.com',
      password: 'hashed:Password123',
      firstName: 'Dev',
      lastName: 'One',
      role: 'THEME_DEVELOPER',
      merchantId: null,
      companyId: null,
      isActive: true,
      company: null,
    });
    mockPrisma.user.update.mockResolvedValue({});
    mockPrisma.themeDeveloper.findUnique.mockResolvedValue({
      id: 'prof-1',
      userId: 'user-dev-1',
      slug: 'dev-one',
      displayName: 'Dev One',
      bio: '',
      website: '',
      supportEmail: 'dev@example.com',
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await themeDeveloperService.loginAccount({
      email: 'dev@example.com',
      password: 'Password123',
    });

    expect(result.user.role).toBe('THEME_DEVELOPER');
    expect(result.user.companyId).toBeNull();
    expect(result.profile?.status).toBe('ACTIVE');
    expect(result.token).toBe('jwt:user-dev-1:THEME_DEVELOPER');
  });

  it('rejects wrong password on developer login', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'user-dev-1',
      email: 'dev@example.com',
      password: 'hashed:Password123',
      firstName: 'Dev',
      lastName: 'One',
      role: 'THEME_DEVELOPER',
      merchantId: null,
      companyId: null,
      isActive: true,
      company: null,
    });

    await expect(
      themeDeveloperService.loginAccount({
        email: 'dev@example.com',
        password: 'WrongPassword',
      }),
    ).rejects.toMatchObject({ code: 'DEVELOPER_INVALID_CREDENTIALS' });
  });

  it('returns the complete validator spec for developer docs', () => {
    const spec = getDeveloperSpec();
    expect(spec.requiredPages).toEqual(['home', 'shop', 'pdp', 'cart']);
    expect(spec.requiredColors).toHaveLength(14);
    expect(spec.sectionTypes.length).toBeGreaterThan(20);
    expect(spec.errorJsonBytes).toBe(64 * 1024);
  });
});
