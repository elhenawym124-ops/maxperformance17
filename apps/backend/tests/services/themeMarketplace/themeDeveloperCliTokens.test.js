'use strict';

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
    sign: jest.fn((payload) => `jwt:${payload.userId}:${payload.tokenType || payload.role}:${payload.jti || ''}`),
  }),
  { virtual: true },
);

jest.mock('../../../utils/jwtSecret', () => ({
  getJwtSecret: () => 'test-secret',
  getJwtRefreshSecret: () => 'test-refresh-secret',
}));

const {
  isAllowedThemeDeveloperCliPath,
  isThemeDeveloperCliTokenActive,
} = require('../../../utils/themeDeveloperTokenScope');

const makePrisma = () => {
  const userRow = {
    id: 'dev-user-1',
    email: 'dev@example.com',
    role: 'THEME_DEVELOPER',
    merchantId: null,
    companyId: null,
    isActive: true,
    settings: JSON.stringify({}),
  };
  return {
    userRow,
    user: {
      findUnique: jest.fn(async ({ where }) => (where.id === userRow.id ? { ...userRow } : null)),
      update: jest.fn(async ({ where, data }) => {
        if (where.id === userRow.id) {
          Object.assign(userRow, data);
        }
        return { ...userRow };
      }),
    },
  };
};

describe('Theme Developer CLI Token scope & lifecycle', () => {
  it('allows theme-developer release/upload routes and blocks payouts, cli-tokens, and ERP routes', () => {
    expect(isAllowedThemeDeveloperCliPath('/api/v1/theme-developer/releases')).toBe(true);
    expect(isAllowedThemeDeveloperCliPath('/api/v1/theme-developer/uploads/image')).toBe(true);
    expect(isAllowedThemeDeveloperCliPath('/api/v1/theme-developer/profile')).toBe(true);

    expect(isAllowedThemeDeveloperCliPath('/api/v1/theme-developer/payout-settings')).toBe(false);
    expect(isAllowedThemeDeveloperCliPath('/api/v1/theme-developer/payout-requests')).toBe(false);
    expect(isAllowedThemeDeveloperCliPath('/api/v1/theme-developer/cli-tokens')).toBe(false);
    expect(isAllowedThemeDeveloperCliPath('/api/v1/orders')).toBe(false);
    expect(isAllowedThemeDeveloperCliPath('/api/v1/super-admin/users')).toBe(false);
  });

  it('creates, lists, verifies active state, and revokes CLI tokens', async () => {
    jest.resetModules();
    const mockPrisma = makePrisma();
    jest.doMock('../../../services/sharedDatabase', () => ({
      getSharedPrismaClientAsync: async () => mockPrisma,
      executeWithRetry: async (op) => op(),
    }));
    const { themeDeveloperService } = require('../../../services/themeMarketplace/themeDeveloperService');

    const created = await themeDeveloperService.createCliToken('dev-user-1', {
      name: 'GitHub Actions',
      expiresInDays: 30,
    });

    expect(created.token).toContain('THEME_DEVELOPER_CLI');
    expect(created.tokenRecord.name).toBe('GitHub Actions');
    expect(created.tokenRecord.id).toMatch(/^tdv_/);

    const listed = await themeDeveloperService.listCliTokens('dev-user-1');
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe(created.tokenRecord.id);

    expect(
      isThemeDeveloperCliTokenActive({ jti: created.tokenRecord.id }, mockPrisma.userRow.settings),
    ).toBe(true);

    const revoked = await themeDeveloperService.revokeCliToken('dev-user-1', created.tokenRecord.id);
    expect(revoked).toEqual({ id: created.tokenRecord.id, revoked: true });

    const listedAfter = await themeDeveloperService.listCliTokens('dev-user-1');
    expect(listedAfter).toHaveLength(0);
    expect(
      isThemeDeveloperCliTokenActive({ jti: created.tokenRecord.id }, mockPrisma.userRow.settings),
    ).toBe(false);
  });

  it('enforces CLI token scope and revocation inside globalAuthentication', async () => {
    jest.resetModules();
    process.env.JWT_SECRET = 'test-secret';

    const activeSettings = JSON.stringify({
      themeDeveloperCliTokens: [
        {
          id: 'tdv_live_1',
          name: 'CI',
          tokenPrefix: 'eyJ...',
          createdAt: '2026-12-07T00:00:00.000Z',
          expiresAt: '2027-12-07T00:00:00.000Z',
        },
      ],
    });

    let currentSettings = activeSettings;
    let currentJti = 'tdv_live_1';

    jest.doMock(
      'jsonwebtoken',
      () => ({
        verify: jest.fn(() => ({
          userId: 'dev-user-1',
          email: 'dev@example.com',
          role: 'THEME_DEVELOPER',
          companyId: null,
          tokenType: 'THEME_DEVELOPER_CLI',
          jti: currentJti,
          iat: 1700000000,
        })),
        sign: jest.fn(),
      }),
      { virtual: true },
    );
    jest.doMock('../../../services/sharedDatabase', () => ({
      getSharedPrismaClient: () => ({
        user: {
          findUnique: jest.fn(async () => ({
            id: 'dev-user-1',
            companyId: null,
            isActive: true,
            settings: currentSettings,
            sessionsValidAfter: null,
          })),
        },
      }),
      getSharedPrismaClientAsync: async () => ({
        user: {
          findUnique: jest.fn(async () => ({
            id: 'dev-user-1',
            companyId: null,
            isActive: true,
            settings: currentSettings,
            sessionsValidAfter: null,
          })),
        },
      }),
      executeWithRetry: (fn) => fn(),
    }));
    jest.doMock('../../../services/storefrontSeoService', () => ({
      hasStaticFileExtension: (p) => /\.(js|css)$/.test(String(p || '')),
    }));
    jest.doMock('../../../services/userApiKeyService', () => ({
      isUserApiKey: () => false,
    }));
    jest.doMock('../../../utils/sessionRevocation', () => ({
      isSessionRevoked: () => false,
    }));

    const { globalAuthentication } = require('../../../middleware/globalSecurity');

    const makeReq = (routePath, method = 'POST') => ({
      method,
      originalUrl: routePath,
      path: routePath,
      ip: '127.0.0.1',
      headers: { authorization: 'Bearer cli-jwt-token' },
      connection: { remoteAddress: '127.0.0.1' },
    });
    const makeRes = () => ({
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    });

    // 1. Allowed release endpoint succeeds
    const resAllowed = makeRes();
    const nextAllowed = jest.fn();
    await globalAuthentication(makeReq('/api/v1/theme-developer/releases'), resAllowed, nextAllowed);
    expect(nextAllowed).toHaveBeenCalledTimes(1);
    expect(resAllowed.status).not.toHaveBeenCalled();

    // 2. Financial payout endpoint is blocked with 403
    const resPayout = makeRes();
    const nextPayout = jest.fn();
    await globalAuthentication(
      makeReq('/api/v1/theme-developer/payout-settings', 'PUT'),
      resPayout,
      nextPayout,
    );
    expect(nextPayout).not.toHaveBeenCalled();
    expect(resPayout.status).toHaveBeenCalledWith(403);
    expect(resPayout.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'CLI_TOKEN_SCOPE_DENIED' }),
    );

    // 3. Non-developer ERP endpoint is blocked with 403
    const resOrders = makeRes();
    const nextOrders = jest.fn();
    await globalAuthentication(makeReq('/api/v1/orders', 'GET'), resOrders, nextOrders);
    expect(nextOrders).not.toHaveBeenCalled();
    expect(resOrders.status).toHaveBeenCalledWith(403);

    // 4. Revoked token is rejected with 401
    currentSettings = JSON.stringify({ themeDeveloperCliTokens: [] });
    const resRevoked = makeRes();
    const nextRevoked = jest.fn();
    await globalAuthentication(
      makeReq('/api/v1/theme-developer/releases'),
      resRevoked,
      nextRevoked,
    );
    expect(nextRevoked).not.toHaveBeenCalled();
    expect(resRevoked.status).toHaveBeenCalledWith(401);
    expect(resRevoked.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'CLI_TOKEN_REVOKED' }),
    );
  });
});
