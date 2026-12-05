const test = require('node:test');
const assert = require('node:assert/strict');

const handoverSla = require('../../services/handoverSlaService');
const cron = require('../../cron/handoverSlaCron');

const nowMs = Date.parse('2026-12-05T12:00:00.000Z');
const minutesAgo = (m) => new Date(nowMs - m * 60 * 1000).toISOString();

test('isSlaBreached ignores conversations that are not flagged', () => {
  assert.equal(handoverSla.isSlaBreached({ needsHumanAt: minutesAgo(120) }, nowMs, 30), false);
  assert.equal(handoverSla.isSlaBreached(null, nowMs, 30), false);
});

test('isSlaBreached respects the configured SLA window', () => {
  const meta = { needsHumanReview: true, needsHumanAt: minutesAgo(10) };
  assert.equal(handoverSla.isSlaBreached(meta, nowMs, 30), false);
  assert.equal(handoverSla.isSlaBreached(meta, nowMs, 5), true);
});

test('isSlaBreached never re-fires after a bump or without a valid timestamp', () => {
  assert.equal(
    handoverSla.isSlaBreached(
      { needsHumanReview: true, needsHumanAt: minutesAgo(90), slaBumpedAt: minutesAgo(1) },
      nowMs,
      30
    ),
    false
  );
  assert.equal(handoverSla.isSlaBreached({ needsHumanReview: true }, nowMs, 30), false);
  assert.equal(handoverSla.isSlaBreached({ needsHumanReview: true, needsHumanAt: minutesAgo(90) }, nowMs, 0), false);
});

test('stampBumped keeps existing metadata and adds the stamp', () => {
  const raw = handoverSla.stampBumped({ needsHumanReview: true, needsHumanReason: 'x' }, '2026-12-05T12:00:00.000Z');
  const parsed = JSON.parse(raw);
  assert.equal(parsed.needsHumanReview, true);
  assert.equal(parsed.needsHumanReason, 'x');
  assert.equal(parsed.slaBumpedAt, '2026-12-05T12:00:00.000Z');
});

test('parseMetadata survives malformed json', () => {
  assert.deepEqual(handoverSla.parseMetadata('{oops'), {});
  assert.deepEqual(handoverSla.parseMetadata(null), {});
  assert.deepEqual(handoverSla.parseMetadata({ a: 1 }), { a: 1 });
});

test('sweep skips disabled companies and companies without flagged rows', async () => {
  const updated = [];
  const prisma = {
    company: {
      findMany: async () => [
        { id: 'off', settings: JSON.stringify({ handover: { enabled: false } }) },
        { id: 'empty', settings: JSON.stringify({ handover: { enabled: true, slaMinutes: 30 } }) },
      ],
    },
    $queryRawUnsafe: async () => [],
    conversation: { update: async (args) => updated.push(args) },
  };
  const summary = await handoverSla.runHandoverSlaSweep({ prisma, now: nowMs });
  assert.equal(summary.companies, 1);
  assert.equal(summary.scanned, 0);
  assert.equal(summary.notified, 0);
  assert.equal(updated.length, 0);
});

test('sweep stamps + notifies exactly the breached conversations', async () => {
  const metadata = JSON.stringify({ needsHumanReview: true, needsHumanAt: minutesAgo(90) });
  const updated = [];
  const prisma = {
    company: {
      findMany: async () => [{ id: 'c1', settings: JSON.stringify({ handover: { enabled: true, slaMinutes: 30 } }) }],
    },
    $queryRawUnsafe: async () => [
      { id: 'conv-1', assignedUserId: 'user-7', metadata },
      {
        id: 'conv-2',
        assignedUserId: null,
        metadata: JSON.stringify({ needsHumanReview: true, needsHumanAt: minutesAgo(5) }),
      },
    ],
    conversation: {
      update: async (args) => {
        updated.push(args);
        return args;
      },
    },
  };

  // Stub the notifier so the sweep never touches WhatsApp/Telegram here.
  const notifierPath = require.resolve('../../services/handoverNotifier');
  const original = require.cache[notifierPath];
  const delivered = [];
  require.cache[notifierPath] = {
    id: notifierPath,
    filename: notifierPath,
    loaded: true,
    exports: {
      notifyEscalation: async (args) => {
        delivered.push(args);
        return { ok: true };
      },
    },
  };

  try {
    const summary = await handoverSla.runHandoverSlaSweep({ prisma, now: nowMs });
    assert.equal(summary.scanned, 2);
    assert.equal(summary.breached, 1);
    assert.equal(summary.notified, 1);
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].conversationId, 'conv-1');
    assert.equal(delivered[0].assignedUserId, 'user-7');
    assert.equal(updated.length, 1);
    assert.ok(JSON.parse(updated[0].data.metadata).slaBumpedAt);
  } finally {
    if (original) require.cache[notifierPath] = original;
    else delete require.cache[notifierPath];
  }
});

test('cron expression runs every five minutes', () => {
  assert.equal(cron.HANDOVER_SLA_CRON_EXPRESSION, '*/5 * * * *');
});
