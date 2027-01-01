const mockPrisma = {
  user: { findUnique: jest.fn() },
  userCompany: { count: jest.fn() },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  initializeSharedDatabase: jest.fn().mockResolvedValue(undefined),
  executeWithRetry: jest.fn(async (operation) => operation()),
}));

process.env.JWT_SECRET = 'test-jwt-secret-12345678901234567890';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-12345678901234567890';

const jwt = require('jsonwebtoken');
const { refresh } = require('../../controller/authController');

// The cookie says "b": another tab switched to it last.
const refreshAs = async (body) => {
  const res = { cookie: jest.fn(), json: jest.fn() };
  res.status = jest.fn(() => res);
  const refreshToken = jwt.sign({ userId: 'u', companyId: 'b' }, process.env.JWT_REFRESH_SECRET);
  await refresh({ cookies: { refreshToken }, body, headers: {} }, res);
  return jwt.decode(res.json.mock.calls[0][0].accessToken).companyId;
};

describe('refresh in a browser with several companies open', () => {
  beforeEach(() => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u', email: 'u@example.test', role: 'AGENT', companyId: 'home', isActive: true });
    mockPrisma.userCompany.count.mockReset().mockResolvedValue(0);
  });

  it('keeps the asking tab in its own company', async () => {
    mockPrisma.userCompany.count.mockResolvedValue(1);
    expect(await refreshAs({ companyId: 'a' })).toBe('a');
    expect(mockPrisma.userCompany.count).toHaveBeenCalledWith({ where: { userId: 'u', companyId: 'a', isActive: true } });
  });

  it('never opens a company the user is not an active member of', async () => {
    expect(await refreshAs({ companyId: 'stranger' })).toBe('b');
  });

  it('keeps the mark of a session held for someone else', async () => {
    const res = { cookie: jest.fn(), json: jest.fn() };
    res.status = jest.fn(() => res);
    const refreshToken = jwt.sign({ userId: 'u', companyId: 'b', scope: 'login-as' }, process.env.JWT_REFRESH_SECRET);
    await refresh({ cookies: { refreshToken }, body: {}, headers: {} }, res);
    const renewed = res.json.mock.calls[0][0];
    expect(jwt.decode(renewed.accessToken).scope).toBe('login-as');
    expect(jwt.decode(renewed.refreshToken).scope).toBe('login-as');
  });

  it('follows the cookie when no company is named', async () => {
    expect(await refreshAs({})).toBe('b');
    expect(mockPrisma.userCompany.count).not.toHaveBeenCalled();
  });
});
