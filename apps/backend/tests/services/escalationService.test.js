const test = require('node:test');
const assert = require('node:assert/strict');

const escalation = require('../../services/escalationService');

const NOW = Date.parse('2026-12-06T12:00:00.000Z');
const minutesAgo = (m) => new Date(NOW - m * 60 * 1000).toISOString();
const hoursFromNow = (h) => new Date(NOW + h * 60 * 60 * 1000).toISOString();

function fakePrisma(conversation) {
  const state = { updates: [], logs: [] };
  return {
    state,
    conversation: {
      findFirst: async () => conversation,
      update: async (args) => { state.updates.push(args); return args; },
    },
    activityLog: { create: async (args) => { state.logs.push(args); return args; } },
  };
}

function harness(conversation) {
  const prisma = fakePrisma(conversation);
  const notified = [];
  const emitted = [];
  return {
    prisma,
    notified,
    emitted,
    run: (overrides = {}) => escalation.escalate({
      companyId: 'c1',
      conversationId: 'conv-1',
      reason: 'شكوى',
      source: 'tool',
      prisma,
      emit: (cid, event, data) => emitted.push({ cid, event, data }),
      notifier: { notifyEscalation: async (args) => { notified.push(args); return { ok: true }; } },
      now: NOW,
      ...overrides,
    }),
  };
}

test('first escalation flags, pauses the AI, notifies and logs once', async () => {
  const h = harness({ id: 'conv-1', metadata: '{}', assignedUserId: 'u9', channel: 'WHATSAPP' });
  const result = await h.run();

  assert.equal(result.ok, true);
  assert.equal(result.duplicate, false);
  assert.equal(h.prisma.state.updates.length, 1);

  const meta = JSON.parse(h.prisma.state.updates[0].data.metadata);
  assert.equal(meta.needsHumanReview, true);
  assert.equal(meta.needsHumanReason, 'شكوى');
  assert.equal(meta.needsHumanSource, 'tool');
  assert.equal(meta.needsHumanAt, new Date(NOW).toISOString());
  assert.equal(meta.aiPausedUntil, hoursFromNow(escalation.DEFAULT_PAUSE_HOURS));

  assert.equal(h.notified.length, 1);
  assert.equal(h.notified[0].assignedUserId, 'u9');
  assert.equal(h.emitted.length, 1);
  assert.equal(h.emitted[0].data.type, 'HUMAN_ESCALATION');
  assert.equal(h.prisma.state.logs[0].data.action, 'AGENT_HUMAN_ESCALATION');
});

test('same reason inside the dedupe window is skipped', async () => {
  const meta = JSON.stringify({ needsHumanReview: true, needsHumanReason: 'شكوى', needsHumanAt: minutesAgo(5) });
  const h = harness({ id: 'conv-1', metadata: meta, assignedUserId: null, channel: 'WHATSAPP' });

  const result = await h.run();
  assert.equal(result.duplicate, true);
  assert.equal(h.prisma.state.updates.length, 0);
  assert.equal(h.notified.length, 0);
  assert.equal(h.emitted.length, 0);
});

test('a different reason notifies again but keeps the original SLA clock', async () => {
  const flaggedAt = minutesAgo(90);
  const meta = JSON.stringify({ needsHumanReview: true, needsHumanReason: 'شكوى', needsHumanAt: flaggedAt });
  const h = harness({ id: 'conv-1', metadata: meta, assignedUserId: null, channel: 'WHATSAPP' });

  const result = await h.run({ reason: 'استرداد' });
  assert.equal(result.duplicate, false);
  assert.equal(h.notified.length, 1);

  const next = JSON.parse(h.prisma.state.updates[0].data.metadata);
  assert.equal(next.needsHumanReason, 'استرداد');
  assert.equal(next.needsHumanAt, flaggedAt);
});

test('silent failures log AI_SILENT_ESCALATION and still pause the AI', async () => {
  const h = harness({ id: 'conv-1', metadata: '{}', assignedUserId: null, channel: 'WHATSAPP' });
  const result = await h.run({ source: 'silent', reason: 'validation_exhausted' });

  assert.equal(result.ok, true);
  assert.equal(h.prisma.state.logs[0].data.action, 'AI_SILENT_ESCALATION');
  assert.equal(h.emitted[0].data.type, 'SILENT_ESCALATION');
  const meta = JSON.parse(h.prisma.state.updates[0].data.metadata);
  assert.ok(meta.aiPausedUntil);
});

test('SLA bumps bypass dedupe and never reset needsHumanAt', async () => {
  const flaggedAt = minutesAgo(120);
  const meta = JSON.stringify({ needsHumanReview: true, needsHumanReason: 'شكوى', needsHumanAt: flaggedAt });
  const h = harness({ id: 'conv-1', metadata: meta, assignedUserId: 'u1', channel: 'WHATSAPP' });

  const result = await h.run({ source: 'sla', isBump: true, reason: 'تجاوزت المهلة' });
  assert.equal(result.ok, true);
  assert.equal(result.notified, true);

  const next = JSON.parse(h.prisma.state.updates[0].data.metadata);
  assert.equal(next.needsHumanAt, flaggedAt);
  assert.equal(next.needsHumanReason, 'تجاوزت المهلة');
  assert.equal(h.prisma.state.logs[0].data.action, 'AI_HANDOVER_ESCALATED');
});

test('an existing longer AI pause is preserved', async () => {
  const paused = hoursFromNow(48);
  const meta = JSON.stringify({ aiPausedUntil: paused });
  const h = harness({ id: 'conv-1', metadata: meta, assignedUserId: null, channel: 'WHATSAPP' });

  await h.run();
  const next = JSON.parse(h.prisma.state.updates[0].data.metadata);
  assert.equal(next.aiPausedUntil, paused);
});

test('missing conversation reports not_found without writing', async () => {
  const h = harness(null);
  const result = await h.run();
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'not_found');
  assert.equal(h.prisma.state.updates.length, 0);
});

test('missing ids are rejected before touching the database', async () => {
  const result = await escalation.escalate({ companyId: 'c1', conversationId: '' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'invalid_params');
});


test('escalation stores the WhatsApp review link and ships it to the team', async () => {
  const h = harness({
    id: 'conv-1',
    metadata: JSON.stringify({ remoteJid: '201234567890@s.whatsapp.net', sessionId: 'sess-9' }),
    assignedUserId: null,
    channel: 'WHATSAPP',
  });

  await h.run();

  const meta = JSON.parse(h.prisma.state.updates[0].data.metadata);
  assert.match(meta.reviewUrl, /\/whatsapp\/chat\?session=sess-9&jid=201234567890%40s\.whatsapp\.net$/);

  const escalated = h.emitted.find((e) => e.event === 'ai:escalation');
  assert.equal(escalated.data.reviewUrl, meta.reviewUrl);
  assert.match(escalated.data.message, /تصعيد بشرى/);
  assert.match(escalated.data.message, /رابط المحادثة/);

  assert.equal(h.notified[0].link, meta.reviewUrl);
  assert.match(h.notified[0].messageText, /رابط المحادثة/);

  const logMeta = JSON.parse(h.prisma.state.logs[0].data.metadata);
  assert.equal(logMeta.reviewUrl, meta.reviewUrl);
});

test('escalation falls back to the unified inbox link without a jid', async () => {
  const h = harness({ id: 'conv-1', metadata: '{}', assignedUserId: null, channel: 'FACEBOOK' });

  await h.run();

  const meta = JSON.parse(h.prisma.state.updates[0].data.metadata);
  assert.match(meta.reviewUrl, /\/unified-inbox\?conversation=conv-1$/);
});


test('clearEscalation drops the badge when a human answers', () => {
  const flagged = {
    needsHumanReview: true,
    needsHumanReason: 'شكوى',
    needsHumanAt: '2026-12-06T12:00:00.000Z',
    reviewUrl: 'https://maxp.online/whatsapp/chat?session=s&jid=j',
    remoteJid: 'j',
  };

  const result = escalation.clearEscalation(flagged, { handledBy: 'منة', now: NOW });

  assert.equal(result.cleared, true);
  assert.equal(result.meta.needsHumanReview, undefined);
  assert.equal(result.meta.needsHumanReason, undefined);
  assert.equal(result.meta.reviewUrl, undefined);
  assert.equal(result.meta.humanHandledBy, 'منة');
  assert.equal(result.meta.humanHandledAt, new Date(NOW).toISOString());
  assert.equal(result.meta.remoteJid, 'j');
});

test('clearEscalation is a no-op on an unflagged conversation', () => {
  const result = escalation.clearEscalation({ remoteJid: 'j' }, { handledBy: 'منة', now: NOW });
  assert.equal(result.cleared, false);
  assert.equal(result.meta.humanHandledAt, undefined);
});

test('escalate falls back to latest customer conversation when id is external/job id', async () => {
  const state = { updates: [], logs: [], queries: [] };
  const realConv = { id: 'conv-real-99', metadata: '{}', assignedUserId: 'u4', channel: 'WHATSAPP' };
  const prisma = {
    conversation: {
      findFirst: async (args) => {
        state.queries.push(args.where);
        if (args.where.id === 'conv-real-99') return realConv;
        if (args.where.customerId === 'cust-42') return realConv;
        return null;
      },
      update: async (args) => { state.updates.push(args); return args; },
    },
    activityLog: { create: async (args) => { state.logs.push(args); return args; } },
  };
  const notified = [];
  const result = await escalation.escalate({
    companyId: 'c1',
    conversationId: 'job-uuid-123',
    customerId: 'cust-42',
    reason: '[human_store_manager] مراجعة أوردر',
    source: 'tool',
    prisma,
    emit: () => {},
    notifier: { notifyEscalation: async (args) => { notified.push(args); return { ok: true }; } },
    now: NOW,
  });

  assert.equal(result.ok, true);
  assert.equal(result.conversationId, 'conv-real-99');
  assert.equal(state.updates[0].where.id, 'conv-real-99');
  assert.equal(notified[0].conversationId, 'conv-real-99');
});

test('allowStandalone delivers team notification with order search link when no conversation exists', async () => {
  const h = harness(null);
  const result = await h.run({
    conversationId: 'job-order-777',
    customerId: 'order_ORD-824935-452',
    customerRequest: 'تحديد منطقة الأوردر ORD-824935-452',
    targetRole: 'human_store_manager',
    allowStandalone: true,
    reason: '[human_store_manager] تأكيد منطقة الشحن',
  });

  assert.equal(result.ok, true);
  assert.equal(result.standalone, true);
  assert.equal(result.notified, true);
  assert.match(result.reviewUrl, /\/orders\?search=ORD-824935-452$/);
  assert.equal(h.prisma.state.updates.length, 0);
  assert.equal(h.prisma.state.logs.length, 1);
  assert.equal(h.notified.length, 1);
  assert.equal(h.notified[0].conversationId, null);
  assert.equal(h.notified[0].link, result.reviewUrl);
});
