/** sendText with `storedText`: the phone gets the reply, every stored or broadcast copy gets the stand-in. */
const mockStored = [];
const mockSent = jest.fn(async () => ({ messageId: 'wamid.1' }));
const mockKeep = (where) => async (args) => { mockStored.push([where, args]); return { id: 'row', ...(args?.create || {}) }; };
const mockDb = new Proxy({}, {
  get: (_t, model) => (typeof model !== 'string' ? undefined : new Proxy({}, {
    get: (_m, op) => (op === 'findUnique' || op === 'findFirst'
      ? async () => (model === 'whatsAppSession' ? { id: 's1', companyId: 'agency', provider: 'META_CLOUD', status: 'CONNECTED' } : null)
      : op === 'findMany' ? async () => [] : mockKeep(`${model}.${String(op)}`)),
  })),
});
jest.mock('../../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockDb, executeWithRetry: (run) => run(), safeQuery: (run) => run() }));
jest.mock('../../../services/whatsapp/WhatsAppManager', () => ({ getSession: () => null }));
jest.mock('../../../services/whatsapp/providers/MetaCloudProvider', () => ({ sendText: (...a) => mockSent(...a) }));
jest.mock('../../../services/whatsapp/WhatsAppSyncService', () => ({ syncMessage: async (...a) => { mockStored.push(['crm', a]); return { conversation: { id: 'conv' } }; } }));
jest.mock('../../../services/whatsappRealtimeAudienceService', () => ({
  getConversationAudience: async () => ({ userIds: ['staff'] }), emitToAudience: (_io, what) => mockStored.push(['socket', what]),
}));
jest.mock('../../../services/socketService', () => ({ getIO: () => ({ to: () => ({ emit: (...a) => mockStored.push(['io', a]) }) }) }));

const { sendText } = require('../../../services/whatsapp/WhatsAppMessageHandler');

test('only the phone gets the real text', async () => {
  ['log', 'warn', 'error'].forEach((level) => jest.spyOn(console, level).mockImplementation(() => {}));
  await sendText('s1', '201000000001@s.whatsapp.net', 'مبيعات 9,450', { isAIResponse: true, storedText: 'رد خاص' });
  expect(mockSent.mock.calls[0][2]).toBe('مبيعات 9,450');
  const kept = JSON.stringify(mockStored);
  expect(mockStored.map(([where]) => where)).toEqual(expect.arrayContaining(['whatsAppMessage.upsert', 'crm', 'socket']));
  expect(kept).toContain('رد خاص');
  expect(kept).not.toContain('9,450');
});
