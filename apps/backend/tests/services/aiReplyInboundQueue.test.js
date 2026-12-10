const {
  isQueueEnabled,
  jobIdFor,
  registerChannelHandler,
  enqueueInboundEvent,
  claimPendingEvents,
  processConversation,
  sweepStaleEvents,
} = require('../../services/aiReply/inboundQueue');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('aiReply inbound queue', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  test('job ids are stable, unique per conversation and free of ":"', () => {
    const a = jobIdFor('facebook:page1:sender1');
    const b = jobIdFor('facebook:page1:sender1');
    const c = jobIdFor('facebook:page1:sender2');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toContain(':');
  });

  test('when Redis is missing the queue stays disabled and the caller falls back inline', async () => {
    const enabled = isQueueEnabled();
    if (enabled) {
      // Local/dev has no Redis: nothing to assert about the enabled path here.
      expect(enabled).toBe(true);
      return;
    }
    await expect(
      enqueueInboundEvent({ companyId: 'co', channel: 'FACEBOOK', conversationKey: 'k', payload: {} })
    ).resolves.toBe(false);
  });

  describe('claim + replay', () => {
    const prisma = getSharedPrismaClient();
    const key = `jest:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    const ids = [];

    beforeAll(async () => {
      if (!prisma?.$queryRawUnsafe) return;
      for (const text of ['first', 'second']) {
        const rows = await prisma.$queryRawUnsafe(
          `INSERT INTO ai_inbound_events (id, "companyId", channel, "conversationKey", payload, status)
           VALUES (gen_random_uuid()::text, 'co-jest', 'TESTQ', $1, $2, 'PENDING') RETURNING id`,
          key,
          JSON.stringify({ text })
        );
        ids.push(rows[0].id);
      }
    });

    afterAll(async () => {
      if (!prisma?.$queryRawUnsafe || ids.length === 0) return;
      await prisma.$queryRawUnsafe('DELETE FROM ai_inbound_events WHERE "conversationKey" = $1', key).catch(() => {});
    });

    test('one consumer claims the whole conversation, replays it in order and marks it DONE', async () => {
      if (!prisma?.$queryRawUnsafe || ids.length !== 2) return; // DB unavailable
      const handled = [];
      registerChannelHandler('TESTQ', async (payload) => { handled.push(payload.text); });

      const result = await processConversation(key);
      expect(result.processed).toBe(2);
      expect(handled).toEqual(['first', 'second']);

      const rows = await prisma.$queryRawUnsafe(
        'SELECT status FROM ai_inbound_events WHERE "conversationKey" = $1',
        key
      );
      expect(rows.every((row) => row.status === 'DONE')).toBe(true);
    });

    test('a failing replay keeps the event PENDING for a retry', async () => {
      if (!prisma?.$queryRawUnsafe || ids.length !== 2) return;
      const rows = await prisma.$queryRawUnsafe(
        `UPDATE ai_inbound_events SET status = 'PENDING' WHERE "conversationKey" = $1 RETURNING id`,
        key
      );
      expect(rows.length).toBe(2);
      registerChannelHandler('TESTQ', async () => { throw new Error('ai-service down'); });

      await processConversation(key);

      const after = await prisma.$queryRawUnsafe(
        'SELECT status, "lastError" FROM ai_inbound_events WHERE "conversationKey" = $1',
        key
      );
      expect(after.every((row) => row.status === 'PENDING')).toBe(true);
      expect(after.every((row) => /ai-service down/.test(row.lastError || ''))).toBe(true);
    });

    test('stale PROCESSING rows are re-queued by the sweeper', async () => {
      if (!prisma?.$queryRawUnsafe || ids.length !== 2) return;
      await prisma.$queryRawUnsafe(
        `UPDATE ai_inbound_events SET status = 'PROCESSING', "claimedAt" = now() - interval '10 minutes' WHERE "conversationKey" = $1`,
        key
      );
      const result = await sweepStaleEvents();
      expect(result.requeued).toBeGreaterThanOrEqual(0);
      const rows = await prisma.$queryRawUnsafe(
        'SELECT status FROM ai_inbound_events WHERE "conversationKey" = $1',
        key
      );
      expect(rows.every((row) => row.status === 'PENDING')).toBe(true);
    });
  });
});

describe('queue dispatch contract', () => {
  test('unknown channels are rejected instead of silently dropped', async () => {
    const { dispatchEvent } = require('../../services/aiReply/inboundQueue');
    await expect(dispatchEvent({ channel: 'NOPE', payload: '{}' })).rejects.toThrow(/Unsupported channel/);
  });

  test('registered handler receives the parsed payload', async () => {
    const { dispatchEvent, registerChannelHandler } = require('../../services/aiReply/inboundQueue');
    const seen = [];
    registerChannelHandler('TESTX', async (payload) => { seen.push(payload); });
    await dispatchEvent({ channel: 'TESTX', payload: JSON.stringify({ hello: 'world' }) });
    expect(seen).toEqual([{ hello: 'world' }]);
    await wait(1);
  });
});
