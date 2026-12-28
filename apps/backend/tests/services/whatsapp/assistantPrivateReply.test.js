/** A linked owner gets their answer on WhatsApp; the company inbox keeps only that there was one. */
const FIGURES = 'مبيعات سوان النهاردة 9,450 ج.م';
let mockDb;
const mockAsk = jest.fn(async () => ({ status: 'ok', reply: FIGURES, response_attachments: [{ type: 'image', url: 'https://x.example/report.png' }] }));
const mockSend = jest.fn(async () => ({ id: 'saved' }));
const mockImage = jest.fn();
const mockLink = {
  PRIVATE_REPLY_TEXT: 'رد خاص',
  isLinkMessage: (text) => text === 'ربط المساعد ABCDEFGHJK',
  confirm: jest.fn(async () => true),
  linkedOwner: jest.fn(),
};
jest.mock('../../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockDb, executeWithRetry: (run) => run() }));
jest.mock('../../../services/socketService', () => ({ getIO: () => null }));
jest.mock('../../../services/whatsappRealtimeAudienceService', () => ({ getConversationAudience: async () => ({ userIds: [] }), emitToAudience: jest.fn() }));
jest.mock('../../../services/whatsapp/WhatsAppSyncService', () => ({
  syncMessage: async () => ({ wasCreated: true, customer: { id: 'cust', companyId: 'agency' }, conversation: { id: 'conv' } }),
}));
jest.mock('../../../services/whatsapp/WhatsAppMessageHandler', () => ({ sendText: (...a) => mockSend(...a), sendImage: (...a) => mockImage(...a) }));
jest.mock('../../../services/whatsapp/WhatsAppReactionService', () => ({}));
jest.mock('../../../services/whatsapp/aiFollowUpService', () => ({ cancelPendingForPhone: async () => {} }));
jest.mock('../../../services/whatsapp/aiGate', () => ({ resolveAiGate: async () => ({ allowed: true }) }));
jest.mock('../../../services/whatsapp/WhatsAppAiReplyPolicyService', () => ({
  evaluateInboundAiReply: jest.fn(async () => ({ allow: true, shouldSend: true, mode: 'LIVE' })), recordConversationAiDecision: jest.fn(),
}));
jest.mock('../../../services/aiSdkClient', () => ({ sendChatMessage: (...a) => mockAsk(...a) }));
jest.mock('../../../services/aiSettingsResolver', () => ({ getEffectiveAiAutoReplySetting: async () => ({ autoReplyEnabled: true }) }));
jest.mock('../../../services/aiReplyPolicy', () => ({ resolveChannelPolicy: () => ({ replyDelaySeconds: 0 }), isWithinWorkingHours: () => true }));
jest.mock('../../../services/inboundDeduplicationGuard', () => ({
  claimInboundMessage: async () => ({ duplicate: false, claim: null }), releaseInboundClaim: jest.fn(), claimInboundAutoReply: jest.fn(),
  filterUnclaimedAutoReplyEntries: async ({ entries }) => ({ entriesToProcess: entries }), logDuplicateSkipped: jest.fn(),
}));
jest.mock('../../../services/facebookDebounceService', () => ({ accumulateWA: (_c, _s, _j, entry, onFire) => { mockFired = onFire([entry]); } }));
jest.mock('../../../services/knowledgeAnswerCapture', () => ({ tryCaptureInboundAnswer: async () => ({ handled: false }) }));
jest.mock('../../../services/notificationService', () => ({ createNotification: jest.fn() }));
jest.mock('../../../services/botUnsubscribeService', () => ({ isUnsubscribeText: () => false, isUnsubscribed: async () => false }));
jest.mock('../../../services/botRuleEngine', () => ({ evaluateInboundBotReply: async () => null }));
jest.mock('../../../services/assistantWhatsAppLinkService', () => mockLink);

let mockFired;
const { saveIncomingMessage } = require('../../../services/whatsapp/WhatsAppInboundService');
const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setImmediate(r)); await mockFired; await new Promise((r) => setImmediate(r)); };
const receive = async (content) => {
  await saveIncomingMessage({ sessionId: 's1', companyId: 'agency', remoteJid: '201000000001@s.whatsapp.net', messageId: `m${Math.random()}`, messageType: 'TEXT', content });
  await settle();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFired = undefined;
  ['log', 'warn', 'error'].forEach((level) => jest.spyOn(console, level).mockImplementation(() => {}));
  const anything = () => new Proxy({}, { get: (_t, op) => async () => (op === 'findMany' ? [] : op === 'count' ? 5 : op === 'upsert' ? { id: 'row' } : null) });
  mockDb = new Proxy({}, { get: (_t, model) => (typeof model === 'string' ? anything() : undefined) });
});

test('a linked owner is asked for by id, and the inbox does not get the figures', async () => {
  mockLink.linkedOwner.mockResolvedValue('boss');
  await receive('مبيعات كل شركاتي');
  expect(mockLink.linkedOwner).toHaveBeenCalledWith({ companyId: 'agency', sessionId: 's1', phone: '201000000001' });
  expect(mockAsk.mock.calls[0][0]).toMatchObject({ channel: 'WHATSAPP_ADMIN', askingUserId: 'boss', threadId: 'private_conv' });
  expect(mockSend.mock.calls[0][2]).toBe(FIGURES);
  expect(mockSend.mock.calls[0][3]).toMatchObject({ storedText: 'رد خاص' });
  expect(JSON.stringify(mockSend.mock.calls[0][3])).not.toContain('9,450');
  expect(mockImage).not.toHaveBeenCalled();
});

test.each([['nobody is linked', null], ['the lookup fails', new Error('db')]])('a customer is answered as before when %s', async (_why, result) => {
  if (result) mockLink.linkedOwner.mockRejectedValue(result); else mockLink.linkedOwner.mockResolvedValue(null);
  await receive('السعر كام؟');
  expect(mockAsk.mock.calls[0][0]).toMatchObject({ channel: 'WHATSAPP', askingUserId: null, threadId: 'conv' });
  expect(mockSend.mock.calls[0][3]).toMatchObject({ storedText: FIGURES });
  expect(mockImage).toHaveBeenCalledTimes(1);
});

test('the code links the phone and never reaches the agent', async () => {
  await receive('ربط المساعد ABCDEFGHJK');
  expect(mockLink.confirm).toHaveBeenCalledWith({ companyId: 'agency', sessionId: 's1', phone: '201000000001', text: 'ربط المساعد ABCDEFGHJK' });
  expect(mockSend.mock.calls[0][2]).toContain('اتربطنا');
  expect(mockAsk).not.toHaveBeenCalled();
});
