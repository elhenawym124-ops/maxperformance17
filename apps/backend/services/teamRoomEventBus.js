/**
 * @module teamRoomEventBus
 * @description Distributed Redis Streams + Pub/Sub Event Bus for Multi-Agent Team Room runs.
 * Eliminates PM2 cluster split-brain (instances: 2) so SSE reconnects (with Last-Event-ID replay),
 * distributed run locking, epoch-isolated runId reuse, and mid-flight Stop signals work reliably
 * regardless of which worker handles the HTTP request.
 * Automatically falls back to an in-memory ring buffer when Redis is disabled or in NODE_ENV=test.
 */

const crypto = require('crypto');
const Redis = require('ioredis');
const redisConfig = require('../config/redis');

const STREAM_TTL_SECONDS = 7200; // 2 hours
const MAX_STREAM_LEN = 500;
const REMOTE_LIVENESS_INTERVAL_MS = 60_000;
const MAX_REMOTE_STREAM_LIFETIME_MS = 30 * 60 * 1000; // 30 minutes hard cap
const LOCAL_SWEEP_INTERVAL_MS = 10 * 60 * 1000;
const TERMINAL_EVENT_TYPES = new Set([
  'team_finished',
  'team_error',
  'plan_ready',
  'checkpoint_paused',
]);

function metaKey(runId) {
  return `maxp:team:meta:${runId}`;
}
function streamKey(runId, epoch = 1) {
  const safeEpoch = Math.max(1, Number(epoch) || 1);
  return `maxp:team:stream:${runId}:e${safeEpoch}`;
}
function legacyStreamKey(runId) {
  return `maxp:team:stream:${runId}`;
}
function pubsubChannel(runId) {
  return `maxp:team:pubsub:${runId}`;
}
function stopKey(runId) {
  return `maxp:team:stop:${runId}`;
}
function stopChannel(runId) {
  return `maxp:team:stop-chan:${runId}`;
}
function lockKey(runId) {
  return `maxp:team:lock:${runId}`;
}
function conflictGroupLockKey(companyId, runId, conflictGroupId) {
  return `maxp:team:cg:${companyId}:${runId}:${conflictGroupId}`;
}

/**
 * Parse a compound "${epoch}:${seq}" cursor or legacy numeric seq cursor.
 * When a compound cursor belongs to a different epoch than `currentEpoch`,
 * resets `afterSeq` to 0 so the current epoch replays cleanly from seq = 1.
 */
function parseEventCursor(lastEventId, currentEpoch = 0) {
  const curEpoch = Math.max(0, Number(currentEpoch) || 0);
  if (lastEventId === null || lastEventId === undefined || lastEventId === '') {
    return { afterSeq: 0, clientEpoch: null, epochReset: false };
  }
  const raw = String(lastEventId).trim();
  if (!raw) return { afterSeq: 0, clientEpoch: null, epochReset: false };

  const match = /^(\d+):(\d+)$/.exec(raw);
  if (match) {
    const clientEpoch = Number(match[1]);
    const clientSeq = Number(match[2]);
    if (curEpoch > 0 && clientEpoch !== curEpoch) {
      return { afterSeq: 0, clientEpoch, epochReset: true };
    }
    return { afterSeq: Math.max(0, clientSeq), clientEpoch, epochReset: false };
  }

  const numeric = Number(raw);
  if (Number.isFinite(numeric) && numeric > 0) {
    return { afterSeq: Math.floor(numeric), clientEpoch: null, epochReset: false };
  }
  return { afterSeq: 0, clientEpoch: null, epochReset: false };
}

function isEphemeralDeltaEvent(type, payload) {
  if (type === 'synthesis_delta') return true;
  if (type === 'agent_activity' && payload && payload.kind === 'text_delta') return true;
  return false;
}

function mapTerminalStatus(type) {
  if (type === 'team_error') return 'failed';
  if (type === 'checkpoint_paused') return 'awaiting_approval';
  if (type === 'plan_ready') return 'awaiting_plan';
  return 'completed';
}

function buildRedisClient(config) {
  if (!config) return null;
  if (config.url) {
    const { url, ...rest } = config;
    return new Redis(url, { ...rest, lazyConnect: true, enableOfflineQueue: false });
  }
  return new Redis({ ...config, lazyConnect: true, enableOfflineQueue: false });
}

function createTeamRoomEventBus({ redis = null, subRedis = null, useGlobalRedis = false } = {}) {
  let cmdClient = redis;
  let subClient = subRedis;
  let initialized = Boolean(redis || subRedis);
  let redisReady = Boolean(redis);
  const workerId = `${process.pid}_${crypto.randomUUID().slice(0, 8)}`;

  // Local in-memory state (always maintained for low-latency local delivery & test/no-Redis fallback)
  const localRuns = new Map();
  const localLocks = new Set();
  const lockTokensByRun = new Map(); // runId -> unique acquisition token
  const localConflictGroupLocks = new Map(); // cgKey -> { token, expiresAt }
  const remoteListenersByChannel = new Map(); // channel -> Set<fn(rawMsg)>
  let subListenersBound = false;

  function bindSubListener() {
    if (!subClient || subListenersBound) return;
    subListenersBound = true;
    subClient.on('message', (channel, message) => {
      const set = remoteListenersByChannel.get(channel);
      if (!set || set.size === 0) return;
      for (const fn of [...set]) {
        try {
          fn(message);
        } catch (_) {}
      }
    });
    // Auto-resubscribe active Pub/Sub channels after initial connect or reconnect
    subClient.on('ready', () => {
      for (const ch of remoteListenersByChannel.keys()) {
        Promise.resolve(subClient.subscribe(ch)).catch(() => {});
      }
    });
  }

  function ensureClients() {
    if (initialized) return;
    initialized = true;
    if (!useGlobalRedis || process.env.NODE_ENV === 'test' || !redisConfig) return;
    try {
      cmdClient = buildRedisClient(redisConfig);
      subClient = buildRedisClient(redisConfig);
      if (cmdClient) {
        cmdClient.on('ready', () => { redisReady = true; });
        cmdClient.on('end', () => { redisReady = false; });
        cmdClient.on('error', () => { redisReady = false; });
        cmdClient.connect().catch(() => { redisReady = false; });
      }
      if (subClient) {
        subClient.on('error', () => {});
        bindSubListener();
        subClient.connect().catch(() => {});
      }
    } catch (_) {
      cmdClient = null;
      subClient = null;
      redisReady = false;
    }
  }

  if (subClient) {
    bindSubListener();
  }

  function canUseRedis() {
    ensureClients();
    if (!cmdClient) return false;
    if (redis) {
      return cmdClient.status !== 'end' && cmdClient.status !== 'connecting' && cmdClient.status !== 'close';
    }
    return redisReady && cmdClient.status === 'ready';
  }

  function isRedisReady() {
    return canUseRedis();
  }

  function isRedisConfigured() {
    ensureClients();
    return Boolean(cmdClient);
  }

  function canUseSubRedis() {
    ensureClients();
    if (!subClient) return false;
    bindSubListener();
    if (subRedis) {
      return subClient.status !== 'end' && subClient.status !== 'connecting' && subClient.status !== 'close';
    }
    return subClient.status === 'ready';
  }

  /**
   * Bounded wait for Redis readiness on cold start so early registerRun/subscribeRun/stop/lock
   * requests don't silently drop into local-only mode while the socket is finishing handshake.
   */
  async function waitForRedisReady(timeoutMs = 250) {
    ensureClients();
    if (!cmdClient) return false;
    if (redis) return cmdClient.status !== 'end';
    if (redisReady && cmdClient.status === 'ready') return true;
    if (cmdClient.status === 'end' || cmdClient.status === 'close') return false;

    const bounded = Math.max(10, Math.min(2000, Number(timeoutMs) || 250));
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (typeof cmdClient.off === 'function') {
          cmdClient.off('ready', onReady);
          cmdClient.off('error', onFail);
          cmdClient.off('end', onFail);
        } else if (typeof cmdClient.removeListener === 'function') {
          cmdClient.removeListener('ready', onReady);
          cmdClient.removeListener('error', onFail);
          cmdClient.removeListener('end', onFail);
        }
        resolve(ok);
      };
      const onReady = () => {
        redisReady = true;
        finish(true);
      };
      const onFail = () => finish(false);
      const timer = setTimeout(() => finish(Boolean(redisReady && cmdClient.status === 'ready')), bounded);
      timer.unref?.();
      if (typeof cmdClient.once === 'function') {
        cmdClient.once('ready', onReady);
        cmdClient.once('error', onFail);
        cmdClient.once('end', onFail);
      } else {
        finish(Boolean(redisReady && cmdClient.status === 'ready'));
      }
    });
  }

  function enqueueRedisOp(entry, fn) {
    if (!entry) {
      return Promise.resolve()
        .then(fn)
        .catch(() => {});
    }
    entry.redisChain = (entry.redisChain || Promise.resolve())
      .then(fn)
      .catch(() => {});
    return entry.redisChain;
  }

  async function addChannelListener(channel, fn) {
    let set = remoteListenersByChannel.get(channel);
    const isFirst = !set || set.size === 0;
    if (!set) {
      set = new Set();
      remoteListenersByChannel.set(channel, set);
    }
    set.add(fn);
    if (isFirst && canUseSubRedis()) {
      try {
        await subClient.subscribe(channel);
      } catch (_) {}
    }
    return async () => {
      const cur = remoteListenersByChannel.get(channel);
      if (!cur) return;
      cur.delete(fn);
      if (cur.size === 0) {
        remoteListenersByChannel.delete(channel);
        if (canUseSubRedis()) {
          try {
            await subClient.unsubscribe(channel);
          } catch (_) {}
        }
      }
    };
  }

  function createFreshLocalEntry(runId, companyId = '', meta = {}, epoch = 1) {
    let resolveDone;
    const donePromise = new Promise((resolve) => {
      resolveDone = resolve;
    });
    const now = Date.now();
    return {
      meta: {
        runId,
        companyId: String(companyId || ''),
        status: 'running',
        ...meta,
        epoch,
        updatedAt: now,
      },
      epoch,
      seq: 0,
      events: [],
      listeners: new Set(),
      stopListeners: new Set(),
      donePromise,
      resolveDone,
      finished: false,
      redisChain: Promise.resolve(),
      createdAt: now,
      pruneTimer: null,
    };
  }

  function ensureLocalRun(runId, companyId = '', meta = {}) {
    let entry = localRuns.get(runId);
    if (!entry) {
      entry = createFreshLocalEntry(runId, companyId, meta, Number(meta.epoch) || 1);
      localRuns.set(runId, entry);
    } else if (companyId) {
      entry.meta = { ...entry.meta, companyId: String(companyId), ...meta, epoch: entry.epoch, updatedAt: Date.now() };
    }
    return entry;
  }

  /**
   * Distributed execution lock preventing cross-worker double execution of the same runId.
   * Uses a unique per-acquisition token stored in `lockTokensByRun` so renew/release are owner-safe
   * while preserving the boolean return contract for callers.
   */
  async function acquireRunLock(runId, ttlSec = 600) {
    const id = String(runId || '').trim();
    if (!id) return false;
    await waitForRedisReady();

    const safeTtl = Math.max(10, Math.round(Number(ttlSec) || 600));
    const token = `${workerId}:${crypto.randomUUID()}`;
    if (canUseRedis()) {
      try {
        const res = await cmdClient.set(lockKey(id), token, 'NX', 'EX', safeTtl);
        const acquired = res === 'OK';
        if (acquired) {
          localLocks.add(id);
          lockTokensByRun.set(id, token);
        }
        return acquired;
      } catch (_) {
        // Fall through to local lock on transient Redis error
      }
    }

    if (localLocks.has(id)) return false;
    localLocks.add(id);
    lockTokensByRun.set(id, token);
    return true;
  }

  /**
   * Owner-checked TTL renewal for long-running Team Room executions (R2-H6 / R2-H8).
   */
  async function renewRunLock(runId, ttlSec = 600) {
    const id = String(runId || '').trim();
    const token = lockTokensByRun.get(id);
    if (!id || !token) return false;

    const safeTtl = Math.max(10, Math.round(Number(ttlSec) || 600));
    const safeTtlMs = safeTtl * 1000;
    if (canUseRedis()) {
      try {
        if (typeof cmdClient.eval === 'function') {
          const renewed = await cmdClient.eval(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end",
            1,
            lockKey(id),
            token,
            String(safeTtlMs),
          );
          return Number(renewed) === 1;
        }
        if (typeof cmdClient.get === 'function' && typeof cmdClient.expire === 'function') {
          const cur = await cmdClient.get(lockKey(id));
          if (cur === token) {
            await cmdClient.expire(lockKey(id), safeTtl);
            return true;
          }
          return false;
        }
      } catch (_) {
        return false;
      }
    }

    return localLocks.has(id);
  }

  async function releaseRunLock(runId) {
    const id = String(runId || '').trim();
    if (!id) return;
    const token = lockTokensByRun.get(id);
    localLocks.delete(id);
    lockTokensByRun.delete(id);

    if (canUseRedis() && token) {
      try {
        if (typeof cmdClient.eval === 'function') {
          await cmdClient.eval(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
            1,
            lockKey(id),
            token,
          );
        } else if (typeof cmdClient.get === 'function' && typeof cmdClient.del === 'function') {
          const cur = await cmdClient.get(lockKey(id));
          if (cur === token) {
            await cmdClient.del(lockKey(id));
          }
        }
      } catch (_) {}
    }
  }

  async function hasRunLock(runId) {
    const id = String(runId || '').trim();
    if (!id) return false;
    if (localLocks.has(id)) return true;
    await waitForRedisReady();
    if (canUseRedis()) {
      try {
        const cur = await cmdClient.get(lockKey(id));
        return Boolean(cur);
      } catch (_) {
        return false;
      }
    }
    return false;
  }

  /**
   * Atomic distributed lock per Team Room approval conflict group (R2-C2).
   * Prevents concurrent TOCTOU approvals of mutually exclusive sibling drafts.
   */
  async function acquireConflictGroupLock(companyId, runId, conflictGroupId, ttlSec = 60) {
    const cid = String(companyId || '').trim();
    const rid = String(runId || '').trim();
    const cgid = String(conflictGroupId || '').trim();
    if (!cid || !rid || !cgid) return { acquired: false, token: null };

    await waitForRedisReady();
    const key = conflictGroupLockKey(cid, rid, cgid);
    const safeTtl = Math.max(5, Math.round(Number(ttlSec) || 60));
    const token = `${workerId}:${crypto.randomUUID()}`;
    const now = Date.now();

    if (canUseRedis()) {
      try {
        const res = await cmdClient.set(key, token, 'NX', 'EX', safeTtl);
        const acquired = res === 'OK';
        if (acquired) {
          localConflictGroupLocks.set(key, { token, expiresAt: now + safeTtl * 1000 });
        }
        return { acquired, token: acquired ? token : null };
      } catch (_) {
        // Fall through to local lock on transient Redis error
      }
    }

    const existing = localConflictGroupLocks.get(key);
    if (existing && existing.expiresAt > now) {
      return { acquired: false, token: null };
    }
    localConflictGroupLocks.set(key, { token, expiresAt: now + safeTtl * 1000 });
    return { acquired: true, token };
  }

  async function releaseConflictGroupLock(companyId, runId, conflictGroupId, token) {
    const cid = String(companyId || '').trim();
    const rid = String(runId || '').trim();
    const cgid = String(conflictGroupId || '').trim();
    const tok = String(token || '').trim();
    if (!cid || !rid || !cgid || !tok) return;

    const key = conflictGroupLockKey(cid, rid, cgid);
    const existing = localConflictGroupLocks.get(key);
    if (existing && existing.token === tok) {
      localConflictGroupLocks.delete(key);
    }

    if (canUseRedis()) {
      try {
        if (typeof cmdClient.eval === 'function') {
          await cmdClient.eval(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
            1,
            key,
            tok,
          );
        } else if (typeof cmdClient.get === 'function' && typeof cmdClient.del === 'function') {
          const cur = await cmdClient.get(key);
          if (cur === tok) {
            await cmdClient.del(key);
          }
        }
      } catch (_) {}
    }
  }

  async function updateRunMetaStatus(runId, status) {
    const id = String(runId || '').trim();
    const nextStatus = String(status || '').trim();
    if (!id || !nextStatus) return false;
    await waitForRedisReady();

    const now = Date.now();
    const local = localRuns.get(id);
    if (local) {
      local.meta = { ...local.meta, status: nextStatus, updatedAt: now };
      if (nextStatus !== 'running' && nextStatus !== 'planning') {
        local.finished = true;
      }
    }

    if (canUseRedis()) {
      try {
        const raw = await cmdClient.get(metaKey(id));
        if (raw) {
          const parsed = JSON.parse(raw);
          await cmdClient.set(
            metaKey(id),
            JSON.stringify({ ...parsed, status: nextStatus, updatedAt: now }),
            'EX',
            STREAM_TTL_SECONDS,
          );
          return true;
        }
      } catch (_) {}
    }
    return Boolean(local);
  }

  async function registerRun(runId, companyId, meta = {}) {
    const id = String(runId);
    await waitForRedisReady();

    // Wait for any pending Redis writes from the previous local epoch before replacing localRuns (R2-H6)
    const prevLocal = localRuns.get(id);
    if (prevLocal?.redisChain) {
      await Promise.resolve(prevLocal.redisChain).catch(() => {});
    }

    // Compute monotonically increasing epoch across workers for safe runId reuse (plan/checkpoint/retry)
    let prevEpoch = 0;
    if (prevLocal?.meta?.epoch) {
      prevEpoch = Math.max(prevEpoch, Number(prevLocal.meta.epoch) || 0);
    }
    if (canUseRedis()) {
      try {
        const raw = await cmdClient.get(metaKey(id));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.epoch) prevEpoch = Math.max(prevEpoch, Number(parsed.epoch) || 0);
        }
      } catch (_) {}

      // Clean stale stop flag and old epoch/legacy streams before starting the new phase
      if (typeof cmdClient.del === 'function') {
        try {
          await cmdClient.del(stopKey(id));
        } catch (_) {}
        try {
          await cmdClient.del(legacyStreamKey(id));
        } catch (_) {}
        if (prevEpoch > 0) {
          try {
            await cmdClient.del(streamKey(id, prevEpoch));
          } catch (_) {}
        }
      }
    }

    if (prevLocal) {
      if (prevLocal.pruneTimer) {
        clearTimeout(prevLocal.pruneTimer);
        prevLocal.pruneTimer = null;
      }
      try {
        prevLocal.resolveDone?.();
      } catch (_) {}
    }

    const nextEpoch = prevEpoch + 1;
    const entry = createFreshLocalEntry(id, companyId, { status: 'running', ...meta }, nextEpoch);
    localRuns.set(id, entry);

    if (canUseRedis()) {
      try {
        await cmdClient.set(metaKey(id), JSON.stringify(entry.meta), 'EX', STREAM_TTL_SECONDS);
      } catch (_) {}
    }
    return entry.meta;
  }

  function publishEvent(runId, type, payload = {}) {
    const id = String(runId);
    const entry = ensureLocalRun(id, payload.companyId || '');
    const ephemeral = isEphemeralDeltaEvent(type, payload);
    const entryEpoch = entry.epoch;

    let seq = 0;
    let eventId = null;
    let enriched;
    if (ephemeral) {
      enriched = { ...payload, type, epoch: entryEpoch };
    } else {
      entry.seq += 1;
      seq = entry.seq;
      eventId = `${entryEpoch}:${seq}`;
      enriched = { ...payload, type, eventId, seq, epoch: entryEpoch };
      entry.events.push({ seq, epoch: entryEpoch, eventId, type, payload: enriched });
      if (entry.events.length > MAX_STREAM_LEN) {
        entry.events.shift();
      }
    }

    for (const listener of [...entry.listeners]) {
      try {
        listener(type, enriched);
      } catch (_) {
        entry.listeners.delete(listener);
      }
    }

    const serialized = JSON.stringify({ seq, eventId, type, payload: enriched, epoch: entryEpoch });
    const targetStreamKey = streamKey(id, entryEpoch);
    if (canUseRedis()) {
      // Strictly serialize per-run Redis writes to epoch-scoped stream so lagging Epoch 1 xadd never contaminates Epoch 2
      enqueueRedisOp(entry, async () => {
        if (!canUseRedis()) return;
        if (!ephemeral && typeof cmdClient.xadd === 'function') {
          await cmdClient.xadd(
            targetStreamKey,
            'MAXLEN',
            '~',
            String(MAX_STREAM_LEN),
            '*',
            'seq',
            String(seq),
            'epoch',
            String(entryEpoch),
            'eventId',
            String(eventId),
            'type',
            String(type),
            'payload',
            JSON.stringify(enriched),
          );
          if (typeof cmdClient.expire === 'function') {
            await cmdClient.expire(targetStreamKey, STREAM_TTL_SECONDS);
          }
        }
        if (typeof cmdClient.publish === 'function') {
          await cmdClient.publish(pubsubChannel(id), serialized);
        }
      });
    }

    if (TERMINAL_EVENT_TYPES.has(type)) {
      void markFinished(id, mapTerminalStatus(type));
    }

    return ephemeral
      ? { seq: 0, eventId: null, epoch: entryEpoch, ephemeral: true }
      : { seq, eventId, epoch: entryEpoch };
  }

  async function markFinished(runId, status = 'completed') {
    const id = String(runId);
    const entry = localRuns.get(id);
    const expectedEpoch = entry?.epoch || 0;

    if (entry) {
      entry.meta = { ...entry.meta, status, updatedAt: Date.now() };
      entry.finished = true;
      try {
        entry.resolveDone?.();
      } catch (_) {}
      // Keep local event buffer briefly for immediate local reconnects, then prune
      if (entry.pruneTimer) clearTimeout(entry.pruneTimer);
      entry.pruneTimer = setTimeout(() => {
        const cur = localRuns.get(id);
        if (cur === entry && cur.finished && cur.listeners.size === 0) {
          localRuns.delete(id);
        }
      }, 60_000);
      entry.pruneTimer.unref?.();
    }

    if (canUseRedis()) {
      await enqueueRedisOp(entry, async () => {
        if (!canUseRedis()) return;
        try {
          const raw = await cmdClient.get(metaKey(id));
          const existing = raw ? JSON.parse(raw) : entry?.meta || null;
          if (!existing) return;
          // Never overwrite a newer epoch started on another worker
          if (expectedEpoch > 0 && Number(existing.epoch || 0) > expectedEpoch) return;
          await cmdClient.set(
            metaKey(id),
            JSON.stringify({ ...existing, status, updatedAt: Date.now() }),
            'EX',
            STREAM_TTL_SECONDS,
          );
        } catch (_) {}
      });
    }
  }

  async function getRunMeta(runId) {
    const id = String(runId);
    const local = localRuns.get(id);

    // If local entry is already finished and Redis is ready, check Redis first so a stale
    // finished entry on Worker A never shadows an active new epoch on Worker B.
    if (local?.finished === true && canUseRedis()) {
      try {
        const raw = await cmdClient.get(metaKey(id));
        if (raw) {
          const remote = JSON.parse(raw);
          const remoteEpoch = Number(remote?.epoch || 0);
          const localEpoch = Number(local.meta?.epoch || 0);
          if (remoteEpoch > localEpoch || remote?.status === 'running' || remote?.status === 'planning') {
            if (local.listeners.size === 0 && localRuns.get(id) === local) {
              if (local.pruneTimer) clearTimeout(local.pruneTimer);
              localRuns.delete(id);
            }
            return remote;
          }
        }
      } catch (_) {}
      return local.meta;
    }

    if (local) return local.meta;

    if (canUseRedis()) {
      try {
        const raw = await cmdClient.get(metaKey(id));
        if (raw) return JSON.parse(raw);
      } catch (_) {}
    }
    return null;
  }

  async function readStreamEvents(runId, afterSeq = 0, targetEpoch = 0) {
    const id = String(runId);
    const local = localRuns.get(id);
    let resolvedEpoch = Math.max(0, Number(targetEpoch) || 0);
    if (resolvedEpoch === 0 && local?.epoch && !local.finished) {
      resolvedEpoch = Number(local.epoch) || 0;
    }

    if (local && !local.finished && (resolvedEpoch === 0 || Number(local.epoch) === resolvedEpoch)) {
      return local.events.filter((e) => e.seq > afterSeq);
    }
    if (canUseRedis() && typeof cmdClient.xrange === 'function') {
      try {
        if (resolvedEpoch === 0) {
          const meta = await getRunMeta(id);
          resolvedEpoch = Math.max(1, Number(meta?.epoch || local?.epoch || 1));
        }
        const rawEntries = await cmdClient.xrange(streamKey(id, resolvedEpoch), '-', '+');
        const parsed = [];
        for (const row of rawEntries || []) {
          const fields = Array.isArray(row) ? row[1] : null;
          if (!Array.isArray(fields)) continue;
          const map = {};
          for (let i = 0; i < fields.length; i += 2) {
            map[fields[i]] = fields[i + 1];
          }
          const seq = Number(map.seq || 0);
          if (seq <= afterSeq) continue;
          let payload = {};
          try {
            payload = JSON.parse(map.payload || '{}');
          } catch (_) {}
          const entryEpoch = Number(payload?.epoch || map.epoch || resolvedEpoch);
          if (resolvedEpoch > 0 && entryEpoch !== resolvedEpoch) continue;
          parsed.push({ seq, epoch: entryEpoch, type: map.type || payload.type || 'event', payload });
        }
        return parsed;
      } catch (_) {}
    }
    if (local && (resolvedEpoch === 0 || Number(local.epoch) === resolvedEpoch)) {
      return local.events.filter((e) => e.seq > afterSeq);
    }
    return [];
  }

  /**
   * Subscribe to an active run (either local to this worker OR running on another PM2 worker via Redis).
   * Accepts `lastEventId` as either compound "${epoch}:${seq}" string OR legacy numeric seq.
   * Replays any events with seq > afterSeq (resetting afterSeq=0 across epochs) and streams live frames.
   */
  async function subscribeRun(
    companyId,
    runId,
    {
      lastEventId = 0,
      onEvent,
      livenessIntervalMs = REMOTE_LIVENESS_INTERVAL_MS,
      maxRemoteLifetimeMs = MAX_REMOTE_STREAM_LIFETIME_MS,
    } = {},
  ) {
    const id = String(runId);
    if (!companyId || !id || typeof onEvent !== 'function') return null;

    await waitForRedisReady();

    const meta = await getRunMeta(id);
    if (!meta || String(meta.companyId) !== String(companyId)) return null;

    const targetEpoch = Math.max(1, Number(meta.epoch || 1));
    const { afterSeq } = parseEventCursor(lastEventId, targetEpoch);
    let lastDeliveredSeq = afterSeq;

    const deliver = (seq, type, payload) => {
      if (seq && seq <= lastDeliveredSeq) return false;
      if (seq) lastDeliveredSeq = seq;
      try {
        onEvent(type, payload);
      } catch (_) {}
      return TERMINAL_EVENT_TYPES.has(type);
    };

    // Fast path: run lives on THIS worker AND is not shadowed by a newer remote epoch
    const local = localRuns.get(id);
    const localShadowedByRemote =
      Boolean(local?.finished) &&
      canUseRedis() &&
      (Number(meta.epoch || 0) > Number(local.meta?.epoch || 0) ||
        meta.status === 'running' ||
        meta.status === 'planning');

    if (local && !localShadowedByRemote) {
      const localCursor = parseEventCursor(lastEventId, local.epoch);
      const localAfterSeq = localCursor.afterSeq;
      lastDeliveredSeq = localAfterSeq;
      const history = local.events.filter((e) => e.seq > localAfterSeq);
      const replayGap = localAfterSeq > 0 && history.length > 0 && history[0].seq > localAfterSeq + 1;
      let sawTerminal = false;
      for (const evt of history) {
        if (deliver(evt.seq, evt.type, evt.payload)) sawTerminal = true;
      }
      if (sawTerminal || local.finished) {
        if (local.finished && local.listeners.size === 0 && localRuns.get(id) === local) {
          if (local.pruneTimer) clearTimeout(local.pruneTimer);
          localRuns.delete(id);
        }
        return {
          isRemote: false,
          replayGap,
          donePromise: Promise.resolve(),
          unsubscribe: () => {},
        };
      }
      const listener = (type, payload) => {
        deliver(Number(payload?.seq || 0), type, payload);
      };
      local.listeners.add(listener);
      return {
        isRemote: false,
        replayGap,
        donePromise: local.donePromise,
        unsubscribe: () => {
          local.listeners.delete(listener);
          if (local.finished && local.listeners.size === 0 && localRuns.get(id) === local) {
            if (local.pruneTimer) clearTimeout(local.pruneTimer);
            localRuns.delete(id);
          }
        },
      };
    }

    // Remote path: run lives on ANOTHER PM2 worker -> subscribe Pub/Sub first, then replay XRANGE to avoid gaps
    if (!canUseRedis()) return null;

    let resolveRemote;
    const donePromise = new Promise((resolve) => {
      resolveRemote = resolve;
    });
    let closed = false;
    const queuedLive = [];
    let replaying = true;
    let livenessTimer = null;
    let lifetimeTimer = null;
    let unsubFn = null;

    const finishRemote = () => {
      if (closed) return;
      closed = true;
      if (livenessTimer) {
        clearInterval(livenessTimer);
        livenessTimer = null;
      }
      if (lifetimeTimer) {
        clearTimeout(lifetimeTimer);
        lifetimeTimer = null;
      }
      void unsubFn?.();
      resolveRemote();
    };

    unsubFn = await addChannelListener(pubsubChannel(id), (raw) => {
      if (closed) return;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (_) {
        return;
      }
      if (!parsed || !parsed.type) return;
      if (targetEpoch > 0 && parsed.epoch && Number(parsed.epoch) !== targetEpoch) return;
      if (replaying) {
        queuedLive.push(parsed);
        return;
      }
      const isTerm = deliver(Number(parsed.seq || 0), parsed.type, parsed.payload || {});
      if (isTerm) finishRemote();
    });

    const history = await readStreamEvents(id, afterSeq, targetEpoch);
    const replayGap = afterSeq > 0 && history.length > 0 && history[0].seq > afterSeq + 1;
    replaying = false;
    let sawTerminal = false;
    for (const evt of history) {
      if (deliver(evt.seq, evt.type, evt.payload)) sawTerminal = true;
    }
    for (const evt of queuedLive) {
      if (deliver(Number(evt.seq || 0), evt.type, evt.payload || {})) sawTerminal = true;
    }

    if (sawTerminal || (meta.status && meta.status !== 'running' && meta.status !== 'planning')) {
      finishRemote();
    } else {
      // Periodic liveness check: close cleanly if remote worker crashed and metaKey expired/ended
      const safeLivenessMs = Math.max(50, Number(livenessIntervalMs) || REMOTE_LIVENESS_INTERVAL_MS);
      livenessTimer = setInterval(() => {
        if (closed || !canUseRedis()) {
          finishRemote();
          return;
        }
        Promise.resolve(cmdClient.get(metaKey(id)))
          .then((raw) => {
            if (closed) return;
            if (!raw) {
              finishRemote();
              return;
            }
            const cur = JSON.parse(raw);
            const curEpoch = Number(cur?.epoch || 0);
            if (
              (targetEpoch > 0 && curEpoch !== targetEpoch) ||
              (cur?.status && cur.status !== 'running' && cur.status !== 'planning')
            ) {
              finishRemote();
            }
          })
          .catch(() => {});
      }, safeLivenessMs);
      livenessTimer.unref?.();

      const safeLifetimeMs = Math.max(100, Number(maxRemoteLifetimeMs) || MAX_REMOTE_STREAM_LIFETIME_MS);
      lifetimeTimer = setTimeout(() => {
        finishRemote();
      }, safeLifetimeMs);
      lifetimeTimer.unref?.();
    }

    return {
      isRemote: true,
      replayGap,
      donePromise,
      unsubscribe: finishRemote,
    };
  }

  /**
   * Register a stop handler on the worker owning `runId` (listens to both local calls and cross-worker Redis stop channel).
   */
  async function onStopSignal(runId, handler) {
    const id = String(runId);
    await waitForRedisReady();
    ensureClients();

    const entry = ensureLocalRun(id);
    entry.stopListeners.add(handler);

    // R2-H6: Register channel listener whenever subClient exists (even before 'ready'),
    // because addChannelListener stores it in remoteListenersByChannel and subClient.on('ready') auto-subscribes.
    let unsubRedis = null;
    if (subClient) {
      bindSubListener();
      unsubRedis = await addChannelListener(stopChannel(id), () => {
        try {
          handler();
        } catch (_) {}
      });
    }

    // Check if stop was already requested right before handler registered
    if (canUseRedis()) {
      try {
        const already = await cmdClient.get(stopKey(id));
        if (already) handler();
      } catch (_) {}
    }

    return () => {
      entry.stopListeners.delete(handler);
      if (unsubRedis) void unsubRedis();
    };
  }

  /**
   * Issue a tenant-verified stop signal that reaches the owning worker across PM2 instances.
   * R2-H2: Only stops runs that are actively executing/planning on the bus so paused
   * `awaiting_approval` runs fall through cleanly to `store.stopAwaitingApprovalRun`.
   */
  async function requestStop(companyId, runId) {
    const id = String(runId);
    if (!companyId || !id) return { stopped: false };
    await waitForRedisReady();

    const meta = await getRunMeta(id);
    if (!meta || String(meta.companyId) !== String(companyId)) {
      return { stopped: false };
    }

    const isActiveOnBus = meta.status === 'running' || meta.status === 'planning';
    if (!isActiveOnBus) {
      return { stopped: false, status: meta.status };
    }

    const local = localRuns.get(id);
    if (local && !local.finished) {
      for (const fn of [...local.stopListeners]) {
        try {
          fn();
        } catch (_) {}
      }
    }

    if (canUseRedis()) {
      try {
        await cmdClient.set(stopKey(id), '1', 'EX', 300);
        if (typeof cmdClient.publish === 'function') {
          await cmdClient.publish(stopChannel(id), JSON.stringify({ runId: id, companyId: String(companyId), ts: Date.now() }));
        }
      } catch (_) {}
    }

    return { stopped: true, remote: !local || local.finished };
  }

  function sweepExpiredLocalRuns(now = Date.now()) {
    const ttlMs = STREAM_TTL_SECONDS * 1000;
    let removed = 0;
    for (const [id, entry] of localRuns.entries()) {
      const lastTouched = Number(entry.meta?.updatedAt || entry.createdAt || 0);
      if (now - lastTouched > ttlMs && entry.listeners.size === 0 && localRuns.get(id) === entry) {
        if (entry.pruneTimer) clearTimeout(entry.pruneTimer);
        localRuns.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  function resetForTests() {
    for (const entry of localRuns.values()) {
      if (entry.pruneTimer) clearTimeout(entry.pruneTimer);
    }
    localRuns.clear();
    localLocks.clear();
    lockTokensByRun.clear();
    localConflictGroupLocks.clear();
    remoteListenersByChannel.clear();
  }

  // Eagerly initiate Redis connection & local TTL sweep outside test environment
  if (useGlobalRedis && process.env.NODE_ENV !== 'test') {
    if (redisConfig) {
      ensureClients();
    }
    const sweepTimer = setInterval(() => {
      sweepExpiredLocalRuns();
    }, LOCAL_SWEEP_INTERVAL_MS);
    sweepTimer.unref?.();
  }

  return {
    waitForRedisReady,
    isRedisReady,
    isRedisConfigured,
    acquireRunLock,
    renewRunLock,
    releaseRunLock,
    hasRunLock,
    acquireConflictGroupLock,
    releaseConflictGroupLock,
    updateRunMetaStatus,
    registerRun,
    publishEvent,
    markFinished,
    getRunMeta,
    readStreamEvents,
    subscribeRun,
    onStopSignal,
    requestStop,
    sweepExpiredLocalRuns,
    resetForTests,
    _localRuns: localRuns,
    _localLocks: localLocks,
  };
}

const defaultBus = createTeamRoomEventBus({ useGlobalRedis: true });

module.exports = defaultBus;
module.exports.createTeamRoomEventBus = createTeamRoomEventBus;
module.exports.TERMINAL_EVENT_TYPES = TERMINAL_EVENT_TYPES;
module.exports.isEphemeralDeltaEvent = isEphemeralDeltaEvent;
module.exports.parseEventCursor = parseEventCursor;
