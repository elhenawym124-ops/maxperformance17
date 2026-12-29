const mockSend = jest.fn(async () => ({ success: true }));
const mockAiSetting = jest.fn(async () => ({ autoReplyEnabled: false }));
const mockFlow = jest.fn(async () => ({ handled: false }));
const mockUnsubscribed = jest.fn(async () => false);
const mockCreate = jest.fn(async ({ data }) => ({ id: 'm1', createdAt: new Date(), ...data }));

const mockConversation = {
  id: 'c1', companyId: 'co', customerId: 'cu', channel: 'FACEBOOK', status: 'ACTIVE',
  metadata: JSON.stringify({ pageId: 'p1', historySyncedAt: '2026-01-01T00:00:00Z' }),
};
const mockPage = { id: 'fp', pageId: 'p1', pageName: 'P', pageAccessToken: 'test-token', companyId: 'co', status: 'connected' };

// Every model answers with something harmless; only the few that matter are spelled out.
const mockModel = (over) => new Proxy(over, {
  get: (target, key) => target[key] || (async () => (String(key).endsWith('Many') ? [] : null)),
});
const mockModels = {
  company: mockModel({ findUnique: async () => ({ id: 'co', name: 'Co' }) }),
  facebookPage: mockModel({ findUnique: async () => mockPage, findFirst: async () => mockPage }),
  conversation: mockModel({
    findFirst: async () => mockConversation, findUnique: async () => mockConversation,
    update: async () => mockConversation, create: async () => mockConversation,
  }),
  message: mockModel({ create: (args) => mockCreate(args), count: async () => 1 }),
};
const mockPrisma = new Proxy({}, {
  get: (_target, key) => {
    if (key === 'then') return undefined;
    if (String(key).startsWith('$')) return async (arg) => (typeof arg === 'function' ? arg(mockPrisma) : []);
    return mockModels[key] || mockModel({});
  },
});

jest.mock('axios', () => ({ get: jest.fn(async () => ({ data: {} })), post: jest.fn(async () => ({ data: {} })) }));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  safeQuery: (run) => run(),
  executeWithRetry: (run) => run(),
}));
jest.mock('../../services/socketService', () => ({ getIO: () => null, emitToCompany: () => {} }));
jest.mock('../../utils/customerIdentity', () => ({
  resolveChannelCustomer: async () => ({ customer: { id: 'cu', companyId: 'co', firstName: 'Sara', lastName: 'A' }, created: false }),
}));
jest.mock('../../utils/production-facebook-fix', () => ({ sendProductionFacebookMessage: (...args) => mockSend(...args) }));
jest.mock('../../services/aiSettingsResolver', () => ({ getEffectiveAiAutoReplySetting: (...args) => mockAiSetting(...args) }));
jest.mock('../../services/botFlowRuntime', () => ({ onCustomerReply: (...args) => mockFlow(...args) }));
jest.mock('../../services/botUnsubscribeService', () => ({
  isUnsubscribeText: () => false, isUnsubscribed: (...args) => mockUnsubscribed(...args), recordUnsubscribe: async () => {},
}));

const { handleFacebookMessage } = require('../../utils/allFunctions');

async function receive(extra) {
  await handleFacebookMessage({
    sender: { id: '1234567890' }, recipient: { id: 'p1' }, timestamp: Date.now(),
    message: { mid: `mid_${Math.random()}`, text: 'بكام الكورس؟' }, ...extra,
  }, 'p1');
  await new Promise((resolve) => setTimeout(resolve, 50));
}

const storedFromCustomer = () => mockCreate.mock.calls.filter(([{ data }]) => data.isFromCustomer === true);

beforeEach(() => jest.clearAllMocks());

test('a chat another app holds is stored and nothing answers it', async () => {
  await receive({ _viaStandby: true });
  expect(storedFromCustomer()).toHaveLength(1);
  expect(mockUnsubscribed).not.toHaveBeenCalled();
  expect(mockFlow).not.toHaveBeenCalled();
  expect(mockAiSetting).not.toHaveBeenCalled();
  expect(mockSend).not.toHaveBeenCalled();
});

test('an ordinary chat still reaches the bot rules and the agent', async () => {
  await receive({});
  expect(storedFromCustomer()).toHaveLength(1);
  expect(mockUnsubscribed).toHaveBeenCalled();
  expect(mockFlow).toHaveBeenCalled();
  expect(mockAiSetting).toHaveBeenCalled();
});
