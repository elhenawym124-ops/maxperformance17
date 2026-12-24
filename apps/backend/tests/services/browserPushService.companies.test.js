const mockPrisma = {
  user: { findUnique: jest.fn() },
  company: { findUnique: jest.fn().mockResolvedValue({ name: 'فلورا' }) },
  userCompany: { findMany: jest.fn() },
  notificationPreference: { findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn().mockResolvedValue(null) },
  browserPushSubscription: { findMany: jest.fn(), update: jest.fn().mockResolvedValue({}) },
};
const mockSendToFcmTokens = jest.fn().mockResolvedValue({ successCount: 1 });

jest.mock('dotenv', () => ({ config: jest.fn() }));
jest.mock('web-push', () => ({ setVapidDetails: jest.fn(), sendNotification: jest.fn() }));
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../services/firebaseMessagingService', () => ({
  isFirebaseInitialized: () => true,
  sendToFcmTokens: (...args) => mockSendToFcmTokens(...args),
}));

const tenantContext = require('../../services/tenantContext');
const { sendBrowserPushToCompany, sendBrowserPushToUser } = require('../../services/browserPushService');

const phone = (userId, companyId) => ({
  id: `sub-${userId}`,
  userId,
  companyId,
  endpoint: `fcm:${userId}`,
  subscription: { provider: 'fcm', token: userId },
  user: { id: userId, email: `${userId}@example.test`, timezone: 'Africa/Cairo' },
});
const alert = { companyId: 'flora', typeId: 'customer_message', title: 'رسالة جديدة', body: 'أهلا', url: '/whatsapp-inbox?conversationId=7' };
const sent = () => Object.fromEntries(mockSendToFcmTokens.mock.calls.map(([call]) => [call.tokens[0], call]));

describe('alerts for people who work in several companies', () => {
  beforeEach(() => {
    mockSendToFcmTokens.mockClear();
    // "owner" works in both and last opened the app in the other company; "clerk" works in this one only.
    mockPrisma.userCompany.findMany.mockImplementation(async ({ where }) =>
      where.companyId
        ? [{ userId: 'owner' }, { userId: 'clerk' }]
        : [{ userId: 'owner', companyId: 'flora' }, { userId: 'owner', companyId: 'swan' }, { userId: 'clerk', companyId: 'flora' }],
    );
    mockPrisma.browserPushSubscription.findMany.mockImplementation(async () => {
      // Under the caller's own tenant scope the owner's phone would be filtered out.
      expect(tenantContext.isBypassed()).toBe(true);
      return [phone('owner', 'swan'), phone('clerk', 'flora')];
    });
  });

  it('reach the phone registered in another company, named and opening in the right one', async () => {
    const result = await tenantContext.run('flora', () => sendBrowserPushToCompany(alert));

    expect(result.sent).toBe(2);
    expect(sent().owner.title).toBe('فلورا · رسالة جديدة');
    expect(sent().owner.data.url).toBe('/whatsapp-inbox?conversationId=7&switchCompany=flora');
    expect(sent().clerk.title).toBe('رسالة جديدة');
    expect(sent().clerk.data.url).toBe('/whatsapp-inbox?conversationId=7');
  });

  it('only ask for members, never for everyone with a device', async () => {
    await sendBrowserPushToCompany(alert);
    expect(mockPrisma.browserPushSubscription.findMany.mock.calls.at(-1)[0].where).toEqual({
      isActive: true,
      OR: [{ companyId: 'flora' }, { userId: { in: ['owner', 'clerk'] } }],
    });
  });

  it('do not replace one company\'s alert with another\'s', async () => {
    await sendBrowserPushToCompany(alert);
    expect(sent().owner.tag).toBe('customer_message-owner-flora');
  });

  it('respect what the person muted in that company', async () => {
    mockPrisma.notificationPreference.findMany.mockResolvedValueOnce([{ userId: 'owner', settings: { globalEnabled: false } }]);
    await sendBrowserPushToCompany(alert);
    expect(Object.keys(sent())).toEqual(['clerk']);
  });

  it('follow one person to their phone too', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'owner', email: 'owner@example.test', timezone: 'Africa/Cairo' });
    mockPrisma.browserPushSubscription.findMany.mockResolvedValueOnce([phone('owner', 'swan')]);
    await sendBrowserPushToUser({ ...alert, userId: 'owner', typeId: 'task_assigned' });
    expect(sent().owner.title).toBe('فلورا · رسالة جديدة');
  });
});
