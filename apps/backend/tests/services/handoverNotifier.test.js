const test = require('node:test');
const assert = require('node:assert/strict');

// Stub the order-alert plumbing + socket before the notifier is required, so the
// delivery logic is exercised without touching Prisma or a live WhatsApp session.
const alertPath = require.resolve('../../services/orderStatusAlertService');
const socketPath = require.resolve('../../services/socketService');

const calls = { whatsapp: [], telegram: [], socket: [], targets: 0 };

require.cache[alertPath] = {
  id: alertPath,
  filename: alertPath,
  loaded: true,
  exports: {
    resolveAlertTargets: async ({ settings }) => {
      calls.targets += 1;
      return {
        userIds: ['user-1'],
        whatsAppRecipients: settings?.recipients?.phones?.length
          ? settings.recipients.phones.map((p) => ({ phone: p, name: 'team' }))
          : [{ phone: '201000000000', name: 'owner' }],
        telegramChatIds: settings?.recipients?.telegramChatIds || [],
      };
    },
    dispatchWhatsAppAlert: async (args) => {
      calls.whatsapp.push(args);
      return { success: true, sent: args.recipients.length, results: [] };
    },
    dispatchTelegramAlert: async (args) => {
      calls.telegram.push(args);
      return { success: true, sent: args.chatIds.length, results: [] };
    },
    getCompanyTeamUsers: async () => [],
    resolveActiveWhatsAppSession: async () => null,
    resolveActiveTelegramConfig: async () => null,
  },
};

require.cache[socketPath] = {
  id: socketPath,
  filename: socketPath,
  loaded: true,
  exports: {
    getIO: () => ({ to: () => ({ emit: () => {} }) }),
    sendToUser: (userId, event, payload) => {
      calls.socket.push({ userId, event, payload });
      return true;
    },
  },
};

const notifier = require('../../services/handoverNotifier');

const fakePrisma = {
  user: {
    findUnique: async ({ where }) =>
      where.id === 'user-42'
        ? { id: 'user-42', phone: '201111111111', firstName: 'منى', lastName: 'حسن' }
        : null,
  },
};

const baseSettings = (overrides = {}) => ({
  enabled: true,
  channels: { inApp: true, whatsapp: true, telegram: false },
  escalation: { recipients: { roles: ['OWNER'], userIds: [], phones: [], telegramChatIds: [] } },
  knowledge: { recipients: { roles: ['OWNER'], userIds: [], phones: [], telegramChatIds: [] } },
  ...overrides,
});

function resetCalls() {
  calls.whatsapp.length = 0;
  calls.telegram.length = 0;
  calls.socket.length = 0;
  calls.targets = 0;
}

test('buildLink prefixes the configured frontend origin', () => {
  const original = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = 'https://app.maxp.test/';
  assert.equal(notifier.buildLink('/unified-inbox'), 'https://app.maxp.test/unified-inbox');
  if (original === undefined) delete process.env.FRONTEND_URL;
  else process.env.FRONTEND_URL = original;
});

test('buildOutboundText carries the KQ code + reply hint for knowledge questions', () => {
  const text = notifier.buildOutboundText({
    kind: 'knowledge_question',
    title: 'سعر الشحن للجيزة؟',
    body: 'محتاج ردك',
    link: 'https://app.test/admin/ai-knowledge-questions',
    questionCode: 'KQ-AB12',
  });
  assert.match(text, /KQ-AB12/);
  assert.match(text, /ردّ هنا/);
  assert.match(text, /https:\/\/app\.test\/admin\/ai-knowledge-questions/);
});

test('deliver skips when the tenant disabled handover', async () => {
  resetCalls();
  const result = await notifier.deliver({
    companyId: 'c1',
    kind: 'escalation',
    title: 'x',
    settings: { enabled: false },
    log: false,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'disabled_by_settings');
  assert.equal(calls.targets, 0);
});

test('deliver rejects unknown kinds and missing company', async () => {
  resetCalls();
  const noCompany = await notifier.deliver({ kind: 'escalation', log: false });
  assert.equal(noCompany.skipped, true);
  const badKind = await notifier.deliver({ companyId: 'c1', kind: 'nope', log: false });
  assert.equal(badKind.skipped, true);
});

test('escalation delivers in-app + whatsapp to resolved recipients', async () => {
  resetCalls();
  const result = await notifier.deliver({
    companyId: 'c1',
    kind: 'escalation',
    title: 'تصعيد',
    body: 'محتاج بشري',
    conversationId: 'conv-1',
    settings: baseSettings(),
    prisma: fakePrisma,
    log: false,
  });

  assert.equal(result.ok, true);
  assert.equal(calls.socket.length, 1);
  assert.equal(calls.socket[0].userId, 'user-1');
  assert.equal(calls.socket[0].event, 'ai:handover');
  assert.equal(calls.whatsapp.length, 1);
  assert.equal(calls.whatsapp[0].recipients[0].phone, '201000000000');
  assert.match(calls.whatsapp[0].content, /unified-inbox/);
});

test('knowledge question carries the code and skips telegram when disabled', async () => {
  resetCalls();
  const result = await notifier.deliver({
    companyId: 'c1',
    kind: 'knowledge_question',
    title: 'الشحن كام؟',
    body: 'محتاج ردك',
    questionId: 'aaaaaaaa-0000-0000-0000-11112222',
    settings: baseSettings({ channels: { inApp: true, whatsapp: true, telegram: false } }),
    prisma: fakePrisma,
    log: false,
  });

  assert.equal(result.ok, true);
  assert.equal(result.questionCode, 'KQ-2222');
  assert.match(calls.whatsapp[0].content, /KQ-2222/);
  assert.match(calls.whatsapp[0].content, /ai-knowledge-questions/);
  assert.equal(calls.telegram.length, 0);
});

test('telegram is only used when the channel is enabled and chat ids exist', async () => {
  resetCalls();
  await notifier.deliver({
    companyId: 'c1',
    kind: 'escalation',
    title: 'x',
    conversationId: 'conv-3',
    settings: baseSettings({
      channels: { inApp: false, whatsapp: false, telegram: true },
      escalation: { recipients: { roles: ['OWNER'], userIds: [], phones: [], telegramChatIds: ['999'] } },
    }),
    prisma: fakePrisma,
    log: false,
  });
  assert.equal(calls.telegram.length, 1);
  assert.deepEqual(calls.telegram[0].chatIds, ['999']);
});

test('assigned user is promoted to the first recipient and its phone wins', async () => {
  resetCalls();
  const result = await notifier.deliver({
    companyId: 'c1',
    kind: 'escalation',
    title: 'x',
    conversationId: 'conv-2',
    assignedUserId: 'user-42',
    settings: baseSettings(),
    prisma: fakePrisma,
    log: false,
  });
  assert.equal(result.ok, true);
  assert.equal(calls.socket[0].userId, 'user-42');
  assert.equal(result.targets.userIds[0], 'user-42');
  assert.equal(calls.whatsapp[0].recipients[0].phone, '201111111111');
});
