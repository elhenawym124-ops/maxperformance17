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
