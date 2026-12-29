/**
 * Regression guard (production, 2026-12-26): Messenger's own answers (address, opening
 * hours, welcome text) were taken for a teammate, so the agent went silent for two hours
 * and customers from a paid ad waited up to seven hours.
 */
const prisma = {
  facebookPage: { findUnique: jest.fn(), findFirst: jest.fn() },
  customer: { findUnique: jest.fn() },
  conversation: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  message: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
  user: { findUnique: jest.fn() },
  aiSettings: { findUnique: jest.fn(), findFirst: jest.fn() },
  $queryRaw: jest.fn(),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => prisma),
  safeQuery: jest.fn((fn) => fn()),
  healthCheck: jest.fn(),
}));
jest.mock('../../services/socketService', () => ({ getIO: jest.fn(() => null) }));
jest.mock('../../utils/allFunctions', () => ({
  updateConversationLastMessageStatus: jest.fn(),
  resetConversationUnreadCount: jest.fn(),
}));
jest.mock('../../utils/statsRecorder', () => ({ recordSentMessageStat: jest.fn(() => Promise.resolve()) }));
jest.mock('../../controller/whatsappMetaWebhookController', () => ({ getWebhook: jest.fn(), postWebhook: jest.fn() }));

const { handlePageReply } = require('../../controller/webhookController');

const BUSINESS_SUITE_APP_ID = 263902037430900;
let mid = 0;
const echo = (text) => handlePageReply({
  sender: { id: 'page1' },
  recipient: { id: 'customer1' },
  timestamp: Date.now(),
  message: { mid: `mid.${(mid += 1)}`, is_echo: true, app_id: BUSINESS_SUITE_APP_ID, text },
}, 'page1');
const paused = () => prisma.conversation.update.mock.calls.some(([args]) => args.data.aiEnabled === false);

describe('handlePageReply — who silences the agent', () => {
  let logs;

  beforeEach(() => {
    jest.clearAllMocks();
    logs = ['log', 'warn', 'error'].map((level) => jest.spyOn(console, level).mockImplementation(() => {}));
    const page = { id: 'fp1', pageId: 'page1', companyId: 'c1', status: 'connected' };
    prisma.facebookPage.findUnique.mockResolvedValue(page);
    prisma.facebookPage.findFirst.mockResolvedValue(page);
    prisma.customer.findUnique.mockResolvedValue({ id: 'cust1', companyId: 'c1' });
    // Assigned on purpose: the echo is then credited to that teammate.
    prisma.conversation.findFirst.mockResolvedValue({
      id: 'conv1', companyId: 'c1', channel: 'FACEBOOK', assignedUserId: 'u1', metadata: '{}',
    });
    prisma.conversation.update.mockResolvedValue({});
    prisma.user.findUnique.mockResolvedValue({ firstName: 'Sara', lastName: '' });
    prisma.message.findMany.mockResolvedValue([]);
    prisma.message.create.mockImplementation(({ data }) => Promise.resolve(data));
    prisma.message.count.mockResolvedValue(3);
    prisma.aiSettings.findUnique.mockResolvedValue({ humanPauseMinutes: 120 });
    prisma.aiSettings.findFirst.mockResolvedValue({ humanPauseMinutes: 120 });
    prisma.$queryRaw.mockResolvedValue([{ sent: 0, instant: 0 }]);
  });

  afterEach(() => logs.forEach((spy) => spy.mockRestore()));

  test("Meta's address answer is stored and leaves the agent on", async () => {
    await echo('عنواننا هو \u206812 Main Street\u2069.');
    expect(prisma.message.create).toHaveBeenCalledTimes(1);
    expect(paused()).toBe(false);
  });

  test("the page's own welcome text leaves the agent on", async () => {
    prisma.$queryRaw.mockResolvedValue([{ sent: 13, instant: 11 }]);
    await echo('Welcome to the academy, how can we help you?');
    expect(prisma.message.create).toHaveBeenCalledTimes(1);
    expect(paused()).toBe(false);
  });

  test('one copy of a mass message sent from Business Suite leaves the agent on', async () => {
    prisma.$queryRaw.mockResolvedValue([{ sent: 50, instant: 0, silent: 50, silentHere: true }]);
    await echo('Winter camp is open for booking now');
    expect(prisma.message.create).toHaveBeenCalledTimes(1);
    expect(paused()).toBe(false);
  });

  test('a teammate answering from Business Suite still pauses the agent', async () => {
    prisma.$queryRaw.mockResolvedValue([{ sent: 50, instant: 14 }]);
    await echo('أهلا بحضرتك، ممكن رقم حضرتك وحد من التيم هيتواصل معاك');
    expect(paused()).toBe(true);
  });
});
