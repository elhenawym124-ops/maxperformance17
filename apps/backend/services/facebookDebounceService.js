const crypto = require('crypto');
const axios = require('axios');
const { getMetaGraphApiVersion } = require('../config/metaApi');

const DEBOUNCE_MS = parseInt(process.env.FACEBOOK_DEBOUNCE_MS, 10) || 5000;
const MAX_DEBOUNCE_MS = 120000;
const DEFAULT_MAX_WAIT_MS = parseInt(process.env.AI_DEBOUNCE_MAX_WAIT_MS, 10) || 15000;
const LOCK_TTL_SECONDS = 120;
const QUEUE_TTL_SECONDS = 300;
const REDIS_PREFIX = 'maxp:debounce:';

const buckets = new Map();
const activeRuns = new Set();
const redisTimers = new Map();

let injectedRedisClient = undefined;

const ENQUEUE_SCRIPT = `
local queueLen = redis.call('RPUSH', KEYS[1], ARGV[1])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3]))
local ver = redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]))
redis.call('SET', KEYS[3], ARGV[2], 'EX', tonumber(ARGV[3]), 'NX')
redis.call('SET', KEYS[4], ARGV[2], 'EX', tonumber(ARGV[3]))
local firstAt = redis.call('GET', KEYS[3]) or ARGV[2]
return { queueLen, ver, firstAt }
`;

const DRAIN_SCRIPT = `
local items = redis.call('LRANGE', KEYS[1], 0, -1)
if #items > 0 then
  redis.call('DEL', KEYS[1])
  redis.call('DEL', KEYS[2])
  redis.call('DEL', KEYS[3])
end
return items
`;

const RELEASE_LOCK_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

/**
 * Per-company merge window comes from ai_settings.replyDelaySeconds
 * (Channel Routing). Missing/invalid -> the historical env default.
 */
function resolveDelayMs(delaySeconds) {
  const seconds = Number(delaySeconds);
  if (delaySeconds === null || delaySeconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return DEBOUNCE_MS;
  }
  return Math.min(Math.round(seconds * 1000), MAX_DEBOUNCE_MS);
}

function resolveMaxWaitMs(waitMs) {
  if (waitMs <= 0) return 0;
  return Math.min(Math.max(waitMs * 3, DEFAULT_MAX_WAIT_MS), MAX_DEBOUNCE_MS);
}

function getRedisClient() {
  if (injectedRedisClient !== undefined) {
    return injectedRedisClient;
  }
  if (process.env.NODE_ENV === 'test') {
    return null;
  }
  try {
    const redisCacheService = require('./redisCacheService');
    if (redisCacheService && redisCacheService.isConnected && redisCacheService.client) {
      return redisCacheService.client;
    }
  } catch { /* fallback to in-memory */ }
  return null;
}

async function senderAction(recipientId, action, pageAccessToken) {
  if (!recipientId || !pageAccessToken) return;
  try {
    await axios.post(
      `https://graph.facebook.com/${getMetaGraphApiVersion()}/me/messages`,
      { recipient: { id: recipientId }, sender_action: action },
      { params: { access_token: pageAccessToken }, timeout: 5000 }
    );
  } catch { /* best-effort */ }
}

/**
 * A reply is outdated when the customer wrote again while it was being written:
 * the next run answers everything together, from the saved conversation.
 * Replays of a message already in this batch do not count.
 */
function supersededBy(entries, pending) {
  const seen = new Set(entries.map((e) => e && (e.messageId || e.fbMessageId)).filter(Boolean));
  return pending.some((e) => {
    const id = e && (e.messageId || e.fbMessageId);
    return !id || !seen.has(id);
  });
}

// Tools that only read (an order, a shipment, prices, status). A reply that ran any
// other tool did something (a booking, a ticket, a reminder) and is always sent.
const READ_ONLY_TOOL = /(_lookup|_lookup_by_phone|_get|_list|_list_active|_search|_track|_info|_check|_rates|_history|_answer|_status|_summary|_categories|_governorates|_areas|_validate|_audit)$|^search_area_by_text$/;

function onlyReadTools(toolCalls) {
  return (Array.isArray(toolCalls) ? toolCalls : []).every((call) => READ_ONLY_TOOL.test(String(call?.tool || call?.name || '')));
}

function accumulateLocal(k, entry, onFire, onExtend, onFlush, delaySeconds) {
  const now = Date.now();
  let bucket = buckets.get(k);
  const wasExisting = Boolean(bucket);

  if (bucket) {
    if (bucket.timer) {
      clearTimeout(bucket.timer);
      bucket.timer = null;
    }
    bucket.entries.push(entry);
    bucket.onFire = onFire;
    bucket.onFlush = onFlush;
    bucket.delaySeconds = delaySeconds;
    bucket.ready = false;
  } else {
    bucket = {
      entries: [entry],
      timer: null,
      firstAt: now,
      ready: false,
      onFire,
      onFlush,
      delaySeconds,
    };
    buckets.set(k, bucket);
  }

  const waitMs = resolveDelayMs(delaySeconds);
  const maxWaitMs = resolveMaxWaitMs(waitMs);
  const elapsed = Math.max(0, now - bucket.firstAt);
  const effectiveWait = waitMs === 0 ? 0 : Math.max(0, Math.min(waitMs, maxWaitMs - elapsed));

  bucket.timer = setTimeout(() => {
    flushLocal(k);
  }, effectiveWait);

  if (onExtend) onExtend();
  return wasExisting;
}

async function flushLocal(k) {
  const bucket = buckets.get(k);
  if (!bucket) return;

  if (activeRuns.has(k)) {
    if (bucket.timer) {
      clearTimeout(bucket.timer);
      bucket.timer = null;
    }
    bucket.ready = true;
    return;
  }

  activeRuns.add(k);
  buckets.delete(k);
  if (bucket.timer) {
    clearTimeout(bucket.timer);
    bucket.timer = null;
  }
  if (bucket.onFlush) bucket.onFlush();

  try {
    await bucket.onFire(bucket.entries, {
      isSuperseded: async () => supersededBy(bucket.entries, buckets.get(k)?.entries || []),
    });
  } catch (e) {
    console.error('[DEBOUNCE]', e);
  } finally {
    activeRuns.delete(k);
    const pendingNext = buckets.get(k);
    if (pendingNext && pendingNext.ready) {
      flushLocal(k);
    }
  }
}

function scheduleRedisTimer(k, delayMs, fn) {
  const existing = redisTimers.get(k);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    redisTimers.delete(k);
    fn();
  }, delayMs);
  redisTimers.set(k, timer);
}

async function flushRedis(redis, k, expectedVer, maxWaitMs, onFire, onFlush, delaySeconds, retryAttempt = 0) {
  const qKey = `${REDIS_PREFIX}q:${k}`;
  const verKey = `${REDIS_PREFIX}ver:${k}`;
  const firstKey = `${REDIS_PREFIX}first:${k}`;
  const lastKey = `${REDIS_PREFIX}last:${k}`;
  const lockKey = `${REDIS_PREFIX}lock:${k}`;

  try {
    const [currentVerRaw, firstRaw] = await Promise.all([
      redis.get(verKey),
      redis.get(firstKey),
    ]);
    const currentVer = parseInt(currentVerRaw, 10) || 0;
    const firstAt = parseInt(firstRaw, 10) || 0;
    const elapsed = firstAt ? Math.max(0, Date.now() - firstAt) : 0;

    if (expectedVer !== null && currentVer > expectedVer && (!maxWaitMs || elapsed < maxWaitMs)) {
      return;
    }

    const token = crypto.randomUUID();
    const locked = await redis.set(lockKey, token, 'EX', LOCK_TTL_SECONDS, 'NX');
    if (!locked) {
      if (retryAttempt < 3) {
        const retryWait = Math.max(resolveDelayMs(delaySeconds), 1500);
        scheduleRedisTimer(k, retryWait, () => {
          flushRedis(redis, k, currentVer || null, maxWaitMs, onFire, onFlush, delaySeconds, retryAttempt + 1);
        });
      }
      return;
    }

    try {
      const rawItems = await redis.eval(DRAIN_SCRIPT, 3, qKey, firstKey, lastKey);
      if (!Array.isArray(rawItems) || rawItems.length === 0) return;

      const entries = [];
      for (const raw of rawItems) {
        try {
          entries.push(JSON.parse(raw));
        } catch { /* skip malformed item */ }
      }
      if (entries.length === 0) return;

      if (onFlush) onFlush();
      await onFire(entries, {
        isSuperseded: async () => {
          const pending = [];
          for (const raw of (await redis.lrange(qKey, 0, -1)) || []) {
            try { pending.push(JSON.parse(raw)); } catch { /* skip malformed item */ }
          }
          return supersededBy(entries, pending);
        },
      });
    } catch (e) {
      console.error('[DEBOUNCE-REDIS]', e);
    } finally {
      await redis.eval(RELEASE_LOCK_SCRIPT, 1, lockKey, token).catch(() => {});
      try {
        const remaining = await redis.llen(qKey);
        if (remaining > 0) {
          const [nextFirstRaw, nextLastRaw, nextVerRaw] = await Promise.all([
            redis.get(firstKey),
            redis.get(lastKey),
            redis.get(verKey),
          ]);
          const now = Date.now();
          const nextFirst = parseInt(nextFirstRaw, 10) || 0;
          const nextLast = parseInt(nextLastRaw, 10) || nextFirst;
          const nextVer = parseInt(nextVerRaw, 10) || null;
          const baseWait = resolveDelayMs(delaySeconds);
          const nextMaxWait = resolveMaxWaitMs(baseWait);
          let remainingWait = 0;
          if (baseWait > 0 && nextLast) {
            const sinceLast = Math.max(0, now - nextLast);
            const sinceFirst = nextFirst ? Math.max(0, now - nextFirst) : sinceLast;
            const capLeft = nextMaxWait ? Math.max(0, nextMaxWait - sinceFirst) : baseWait;
            remainingWait = Math.max(0, Math.min(baseWait - sinceLast, capLeft));
          }
          scheduleRedisTimer(k, remainingWait, () => {
            flushRedis(redis, k, nextVer, nextMaxWait, onFire, onFlush, delaySeconds, 0);
          });
        }
      } catch { /* best-effort drain check */ }
    }
  } catch (err) {
    console.warn('[DEBOUNCE-REDIS] flush error:', err?.message || err);
  }
}

function accumulateRedis(redis, k, entry, onFire, onExtend, onFlush, delaySeconds) {
  const qKey = `${REDIS_PREFIX}q:${k}`;
  const verKey = `${REDIS_PREFIX}ver:${k}`;
  const firstKey = `${REDIS_PREFIX}first:${k}`;
  const lastKey = `${REDIS_PREFIX}last:${k}`;
  const hadTimer = redisTimers.has(k);

  if (onExtend) onExtend();

  (async () => {
    try {
      const now = Date.now();
      const serialized = JSON.stringify(entry);
      const enqueueResult = await redis.eval(
        ENQUEUE_SCRIPT,
        4,
        qKey,
        verKey,
        firstKey,
        lastKey,
        serialized,
        String(now),
        String(QUEUE_TTL_SECONDS)
      );
      const ver = Number(enqueueResult?.[1]) || 1;
      const firstAt = parseInt(enqueueResult?.[2], 10) || now;

      const waitMs = resolveDelayMs(delaySeconds);
      const maxWaitMs = resolveMaxWaitMs(waitMs);
      const elapsed = Math.max(0, now - firstAt);
      const effectiveWait = waitMs === 0 ? 0 : Math.max(0, Math.min(waitMs, maxWaitMs - elapsed));

      scheduleRedisTimer(k, effectiveWait, () => {
        flushRedis(redis, k, ver, maxWaitMs, onFire, onFlush, delaySeconds, 0);
      });
    } catch (err) {
      console.warn('[DEBOUNCE-REDIS] enqueue failed, falling back to local:', err?.message || err);
      accumulateLocal(k, entry, onFire, undefined, onFlush, delaySeconds);
    }
  })();

  return hadTimer;
}

function accumulate(k, entry, onFire, onExtend, onFlush, delaySeconds) {
  const redis = getRedisClient();
  if (redis) {
    return accumulateRedis(redis, k, entry, onFire, onExtend, onFlush, delaySeconds);
  }
  return accumulateLocal(k, entry, onFire, onExtend, onFlush, delaySeconds);
}

function accumulateFB(senderId, pageId, companyId, pageAccessToken, entry, onFire, delaySeconds) {
  const k = `${companyId}:fb:${senderId}:${pageId}`;
  return accumulate(
    k,
    entry,
    onFire,
    () => senderAction(senderId, 'typing_on', pageAccessToken),
    () => senderAction(senderId, 'typing_off', pageAccessToken),
    delaySeconds
  );
}

function accumulateWA(companyId, sessionId, remoteJid, entry, onFire, delaySeconds) {
  const k = `${companyId}:wa:${sessionId}:${remoteJid}`;
  return accumulate(k, entry, onFire, undefined, undefined, delaySeconds);
}

function accumulateChannel(channel, companyId, threadKey, entry, onFire, delaySeconds) {
  const safeChannel = String(channel || 'chat').toLowerCase();
  const k = `${companyId}:${safeChannel}:${threadKey}`;
  return accumulate(k, entry, onFire, undefined, undefined, delaySeconds);
}

function flushSessionKeys(keySubstring) {
  if (!keySubstring) return 0;
  let cleared = 0;
  for (const [k, bucket] of buckets.entries()) {
    if (k.includes(keySubstring)) {
      if (bucket.timer) clearTimeout(bucket.timer);
      buckets.delete(k);
      cleared += 1;
    }
  }
  for (const [k, timer] of redisTimers.entries()) {
    if (k.includes(keySubstring)) {
      clearTimeout(timer);
      redisTimers.delete(k);
      cleared += 1;
    }
  }
  return cleared;
}

function __setRedisClientForTesting(client) {
  injectedRedisClient = client;
}

function __resetForTesting() {
  for (const bucket of buckets.values()) {
    if (bucket.timer) clearTimeout(bucket.timer);
  }
  buckets.clear();
  activeRuns.clear();
  for (const timer of redisTimers.values()) {
    clearTimeout(timer);
  }
  redisTimers.clear();
  injectedRedisClient = undefined;
}

module.exports = {
  accumulate,
  accumulateFB,
  accumulateWA,
  accumulateChannel,
  senderAction,
  DEBOUNCE_MS,
  DEFAULT_MAX_WAIT_MS,
  resolveDelayMs,
  resolveMaxWaitMs,
  supersededBy,
  onlyReadTools,
  flushSessionKeys,
  __setRedisClientForTesting,
  __resetForTesting,
};
