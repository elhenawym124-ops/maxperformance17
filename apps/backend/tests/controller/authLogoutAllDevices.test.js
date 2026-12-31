const mockPrisma = {
  user: { update: jest.fn() },
  browserPushSubscription: { updateMany: jest.fn() },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  initializeSharedDatabase: jest.fn().mockResolvedValue(undefined),
  executeWithRetry: jest.fn(async (operation) => operation()),
}));
jest.mock('firebase-admin', () => ({
  apps: [],
  initializeApp: jest.fn(),
  credential: { cert: jest.fn() },
}));

process.env.JWT_SECRET = 'test-jwt-secret-12345678901234567890';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-12345678901234567890';

const { removeAllDeviceTokens } = require('../../services/firebaseMessagingService');
const { logoutAllDevices } = require('../../controller/authController');

const makeRes = () => {
  const res = { clearCookie: jest.fn(), json: jest.fn() };
  res.status = jest.fn(() => res);
  return res;
};

describe('logoutAllDevices push deactivation', () => {
  beforeEach(() => {
    mockPrisma.user.update.mockReset().mockResolvedValue({ id: 'user_1' });
    mockPrisma.browserPushSubscription.updateMany.mockReset().mockResolvedValue({ count: 2 });
  });

  it('deactivates only this user fcm rows', async () => {
    await removeAllDeviceTokens({ userId: 'user_1' });

    expect(mockPrisma.browserPushSubscription.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user_1',
        isActive: true,
        endpoint: { startsWith: 'fcm:' },
      },
      data: {
        isActive: false,
        lastErrorMessage: 'Signed out from all devices',
      },
    });
  });

  it('does not touch anything when userId is missing', async () => {
    await removeAllDeviceTokens({});
    expect(mockPrisma.browserPushSubscription.updateMany).not.toHaveBeenCalled();
  });

  it('deactivates devices after updating sessionsValidAfter', async () => {
    const res = makeRes();
    await logoutAllDevices({ user: { id: 'user_1' } }, res);

    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user_1' },
      data: { sessionsValidAfter: expect.any(Date) },
    });
    expect(mockPrisma.browserPushSubscription.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ userId: 'user_1' }) }),
    );
    expect(mockPrisma.user.update.mock.invocationCallOrder[0])
      .toBeLessThan(mockPrisma.browserPushSubscription.updateMany.mock.invocationCallOrder[0]);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('still answers success when deactivating devices throws', async () => {
    mockPrisma.browserPushSubscription.updateMany.mockRejectedValue(new Error('push db down'));
    const res = makeRes();

    await logoutAllDevices({ user: { id: 'user_1' } }, res);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('answers 401 and touches nothing when userId is missing', async () => {
    const res = makeRes();

    await logoutAllDevices({ user: {} }, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
    expect(mockPrisma.browserPushSubscription.updateMany).not.toHaveBeenCalled();
  });
});
