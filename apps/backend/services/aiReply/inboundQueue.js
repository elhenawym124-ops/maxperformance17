'use strict';

/**
 * Durable AI-reply queue.
 *
 * Customer messages arrive on a random Node instance (2 PM2 cluster workers),
 * so the in-memory debounce bucket could sit in a different process than the
 * next message of the same conversation — two replies instead of one — and a
 * restart in the middle of the merge window dropped the reply entirely.
 *
 * Producers now persist the raw inbound event (ai_inbound_events) and enqueue
 * ONE delayed job per conversation. The consumer lives inside the web process
 * (so socket.io still broadcasts), claims every pending event of that
 * conversation atomically, and replays them through the exact same pipeline
 * the webhook used before (save + debounce + AI reply). All replays of one
 * conversation therefore happen in a single process and merge into one reply.
 *
 * Redis missing -> isQueueEnabled() is false and producers keep the old inline
 * behaviour, so development and a Redis outage degrade instead of dropping.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('../sharedDatabase');
const { isDevCopy } = require('../../utils/processOwnership');

const QUEUE_NAME = 'ai-reply';
const SWEEP_INTERVAL_MS = 30000;
const STALE_PROCESSING_MS = 3 * 60 * 1000;
const STALE_PENDING_MS = 30 * 1000; // a job that never got picked up
const MAX_ATTEMPTS = 5;
const MAX_ROUNDS = 5;

let queue = null;
let worker = null;
let sweeper = null;
let consumerStarted = false;
let redisConfigResolved = false;
let redisConfig = null;

function getRedisConfig() {
  if (!redisConfigResolved) {
    redisConfigResolved = true;
    try {
      redisConfig = require('../../config/redis');
    } catch (_) {
      redisConfig = null;
    }
  }
  return redisConfig;
}

function isQueueEnabled() {
  // The sweeper picks up pending events from the shared database: on the
  // development copy it would answer real customers.
  if (isDevCopy()) return false;
  return Boolean(getRedisConfig());
}

/** BullMQ rejects ':' in custom job ids — keep them short and stable. */
function jobIdFor(conversationKey) {
  const digest = crypto.createHash('sha1').update(String(conversationKey || '')).digest('hex').slice(0, 20);
  return `conv_${digest}`;
}

function getQueue() {
  if (queue) return queue;
  if (!isQueueEnabled()) return null;
  const { Queue } = require('bullmq');
  queue = new Queue(QUEUE_NAME, { connection: getRedisConfig() });
  return queue;
}

async function enqueueConversation(conversationKey, delayMs = 0) {
  const q = getQueue();
  if (!q || !conversationKey) return false;
  try {
    await q.add('process-conversation', { conversationKey }, {
      jobId: jobIdFor(conversationKey),
      delay: Math.max(0, Number(delayMs) || 0),
      removeOnComplete: true,
      removeOnFail: 200,
      attempts: 2,
      backoff: { type: 'fixed', delay: 3000 },
    });
    return true;
  } catch (error) {
    // A duplicate job id is the normal path (another message in the same window).
    if (!/already exists|duplicate/i.test(String(error?.message || ''))) {
      console.warn('⚠️ [AI-REPLY-QUEUE] enqueue failed:', error.message);
    }
    return false;
  }
}

/**
 * Persist an inbound event and make sure its conversation has a job.
 * @returns {Promise<boolean>} true when the event was queued (caller must NOT
 *   process inline), false when the caller should fall back to inline handling.
 */
async function enqueueInboundEvent({ companyId = null, channel, conversationKey, payload }) {
  // Only enqueue when THIS process consumes the queue; otherwise no one would
  // ever replay the event and the customer would get no answer.
  if (!isQueueEnabled() || !consumerStarted || !conversationKey) return false;
  const prisma = getSharedPrismaClient();
  try {
    await prisma.aiInboundEvent.create({
      data: {
        companyId: companyId || null,
        channel: String(channel || 'FACEBOOK'),
        conversationKey,
        payload: JSON.stringify(payload || {}),
        status: 'PENDING',
      },
    });
  } catch (error) {
    console.warn('⚠️ [AI-REPLY-QUEUE] failed to persist inbound event:', error.message);
    return false;
  }
  await enqueueConversation(conversationKey);
  return true;
}

/** Atomically take every PENDING event of a conversation. Exactly one winner. */
async function claimPendingEvents(conversationKey) {
  const prisma = getSharedPrismaClient();
  const rows = await prisma.$queryRawUnsafe(
    `UPDATE ai_inbound_events
        SET status = 'PROCESSING', "claimedAt" = now(), attempts = attempts + 1
      WHERE "conversationKey" = $1 AND status = 'PENDING'
      RETURNING id, "companyId", channel, payload, attempts`,
    conversationKey
  );
  return Array.isArray(rows) ? rows : [];
}

async function markEvent(id, status, error = null) {
  const prisma = getSharedPrismaClient();
  await prisma.$queryRawUnsafe(
    `UPDATE ai_inbound_events SET status = $2, "lastError" = $3 WHERE id = $1`,
    id,
    status,
    error ? String(error).slice(0, 500) : null
  ).catch(() => {});
}

async function countPending(conversationKey) {
  const prisma = getSharedPrismaClient();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT count(*)::int AS pending FROM ai_inbound_events WHERE "conversationKey" = $1 AND status = 'PENDING'`,
    conversationKey
  );
  return Array.isArray(rows) ? Number(rows[0]?.pending || 0) : 0;
}

/** Channel handlers run the original inbound pipeline for a stored event. */
const channelHandlers = new Map();

function registerChannelHandler(channel, handler) {
  if (!channel || typeof handler !== 'function') return;
  channelHandlers.set(String(channel).toUpperCase(), handler);
}

function resolveChannelHandler(channel) {
  const key = String(channel || '').toUpperCase();
  if (channelHandlers.has(key)) return channelHandlers.get(key);
  if (key === 'FACEBOOK' || key === 'INSTAGRAM' || key === 'MESSENGER') {
    return async (payload) => {
      const { processFacebookMessage } = require('../webhookService');
      return processFacebookMessage(payload);
    };
  }
  return null;
}

/** Replays one stored event through the original pipeline. */
async function dispatchEvent(event) {
  const payload = typeof event.payload === 'string' ? JSON.parse(event.payload) : (event.payload || {});
  const handler = resolveChannelHandler(event.channel);
  if (!handler) {
    throw new Error(`Unsupported channel for queued inbound event: ${event.channel}`);
  }
  return handler(payload);
}

/** Consume every pending event of one conversation, in order, in this process. */
async function processConversation(conversationKey) {
  let processed = 0;
  // Messages that land while we replay must not wait for the sweeper: keep
  // draining this conversation until it is empty (bounded, then re-queue).
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const events = await claimPendingEvents(conversationKey);
    if (events.length === 0) break;

    let failed = false;
    for (const event of events) {
      try {
        await dispatchEvent(event);
        await markEvent(event.id, 'DONE');
        processed += 1;
      } catch (error) {
        failed = true;
        console.error(`❌ [AI-REPLY-QUEUE] event ${event.id} failed:`, error.message);
        await markEvent(event.id, Number(event.attempts) >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING', error.message);
      }
    }
    // A failing dependency (AI service down, Meta 5xx) needs backoff, not an
    // instant re-claim: leave the rows PENDING for the sweeper round.
    if (failed) break;
  }

  if (await countPending(conversationKey) > 0) {
    await enqueueConversation(conversationKey);
  }
  return { processed };
}

function startInboundReplyConsumer() {
  if (worker || !isQueueEnabled()) return worker;
  const { Worker } = require('bullmq');
  worker = new Worker(
    QUEUE_NAME,
    async (job) => processConversation(job.data?.conversationKey),
    { connection: getRedisConfig(), concurrency: 4 }
  );
  worker.on('failed', (job, error) => {
    console.warn(`⚠️ [AI-REPLY-QUEUE] job ${job?.id} failed:`, error?.message);
  });
  consumerStarted = true;
  console.log('🔁 [AI-REPLY-QUEUE] consumer started');
  return worker;
}

/**
 * Crash recovery: an event stuck in PROCESSING (process died mid-replay) goes
 * back to PENDING and its conversation is re-queued; PENDING without a job is
 * re-queued too.
 */
async function sweepStaleEvents(now = Date.now()) {
  const prisma = getSharedPrismaClient();
  let requeued = 0;

  const stuck = await prisma.$queryRawUnsafe(
    `UPDATE ai_inbound_events
        SET status = CASE WHEN attempts >= $2 THEN 'FAILED' ELSE 'PENDING' END
      WHERE status = 'PROCESSING' AND "claimedAt" < now() - ($1::int * interval '1 millisecond')
      RETURNING "conversationKey", status`,
    STALE_PROCESSING_MS,
    MAX_ATTEMPTS
  );

  const orphan = await prisma.$queryRawUnsafe(
    `SELECT DISTINCT "conversationKey" FROM ai_inbound_events
      WHERE status = 'PENDING' AND "createdAt" < now() - ($1::int * interval '1 millisecond')`,
    STALE_PENDING_MS
  );

  const keys = new Set([
    ...(Array.isArray(stuck) ? stuck.filter((row) => row.status === 'PENDING').map((row) => row.conversationKey) : []),
    ...(Array.isArray(orphan) ? orphan.map((row) => row.conversationKey) : []),
  ]);
  for (const key of keys) {
    if (await enqueueConversation(key)) requeued += 1;
  }
  return { requeued, now };
}

function startInboundQueueSweeper() {
  if (sweeper || !isQueueEnabled()) return sweeper;
  sweeper = setInterval(() => {
    sweepStaleEvents().catch((error) => console.warn('⚠️ [AI-REPLY-QUEUE] sweep failed:', error.message));
  }, SWEEP_INTERVAL_MS);
  if (typeof sweeper.unref === 'function') sweeper.unref();
  return sweeper;
}

async function stopInboundReplyQueue() {
  if (sweeper) { clearInterval(sweeper); sweeper = null; }
  consumerStarted = false;
  if (worker) { await worker.close().catch(() => {}); worker = null; }
  if (queue) { await queue.close().catch(() => {}); queue = null; }
}

module.exports = {
  QUEUE_NAME,
  isQueueEnabled,
  isConsumerRunning: () => consumerStarted,
  jobIdFor,
  registerChannelHandler,
  enqueueInboundEvent,
  enqueueConversation,
  claimPendingEvents,
  processConversation,
  dispatchEvent,
  startInboundReplyConsumer,
  startInboundQueueSweeper,
  sweepStaleEvents,
  stopInboundReplyQueue,
};
