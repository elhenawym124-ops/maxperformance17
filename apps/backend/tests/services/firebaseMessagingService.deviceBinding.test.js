const mockPrisma = {
  browserPushSubscription: { upsert: jest.fn() },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
}));
jest.mock('firebase-admin', () => ({
  apps: [],
  initializeApp: jest.fn(),
  credential: { cert: jest.fn() },
}));

const { upsertDeviceToken } = require('../../services/firebaseMessagingService');

describe('FCM device token binding', () => {
  beforeEach(() => {
    mockPrisma.browserPushSubscription.upsert.mockReset().mockResolvedValue({ id: 'sub_1' });
  });

  it('re-binds a reused device endpoint to the signed-in user', async () => {
    await upsertDeviceToken({
      companyId: 'cmp_1',
      userId: 'user_1',
      token: ' fcm_tok ',
      platform: 'android',
      userAgent: 'UA',
    });

    const call = mockPrisma.browserPushSubscription.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ endpoint: 'fcm:fcm_tok' });
    expect(call.update).toMatchObject({
      companyId: 'cmp_1',
      userId: 'user_1',
      actorType: 'USER',
      actorId: 'user_1',
      isActive: true,
    });
    expect(call.update).not.toHaveProperty('endpoint');
    expect(call.create).toMatchObject({
      companyId: 'cmp_1',
      userId: 'user_1',
      actorType: 'USER',
      actorId: 'user_1',
      endpoint: 'fcm:fcm_tok',
      isActive: true,
    });
  });
});
