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
function streamKey(runId) {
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
    if (redis) return cmdClient.status !== 'end'; // injected test client
    return redisReady && cmdClient.status === 'ready';
  }

  function canUseSubRedis() {
    ensureClients();
    if (!subClient) return false;
    bindSubListener();
    if (subRedis) return subClient.status !== 'end'; // injected test client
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
   * Uses Redis SET NX EX with a local Set fallback when Redis is unavailable.
   */
  async function acquireRunLock(runId, ttlSec = 600) {
    const id = String(runId || '').trim();
    if (!id) return false;
    await waitForRedisReady();

    const safeTtl = Math.max(10, Math.round(Number(ttlSec) || 600));
    if (canUseRedis()) {
      try {
        const res = await cmdClient.set(lockKey(id), workerId, 'NX', 'EX', safeTtl);
        const acquired = res === 'OK';
        if (acquired) localLocks.add(id);
        return acquired;
      } catch (_) {
        // Fall through to local lock on transient Redis error
      }
    }

    if (localLocks.has(id)) return false;
    localLocks.add(id);
    return true;
  }

  async function releaseRunLock(runId) {
    const id = String(runId || '').trim();
    if (!id) return;
    localLocks.delete(id);

    if (canUseRedis()) {
      try {
        if (typeof cmdClient.eval === 'function') {
          await cmdClient.eval(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
            1,
            lockKey(id),
            workerId,
          );
        } else if (typeof cmdClient.get === 'function' && typeof cmdClient.del === 'function') {
          const cur = await cmdClient.get(lockKey(id));
          if (!cur || cur === workerId) {
            await cmdClient.del(lockKey(id));
          }
        }
      } catch (_) {}
    }
  }

  async function registerRun(runId, companyId, meta = {}) {
    const id = String(runId);
    await waitForRedisReady();

    // Compute monotonically increasing epoch across workers for safe runId reuse (plan/checkpoint/retry)
    let prevEpoch = 0;
    const prevLocal = localRuns.get(id);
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

      // Clean stale stop flag and old stream frames before starting the new phase
      if (typeof cmdClient.del === 'function') {
        try {
          await cmdClient.del(stopKey(id));
        } catch (_) {}
        try {
          await cmdClient.del(streamKey(id));
        } catch (_) {}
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

    let seq = 0;
    let enriched;
    if (ephemeral) {
      enriched = { ...payload, type, epoch: entry.epoch };
    } else {
      entry.seq += 1;
      seq = entry.seq;
      enriched = { ...payload, type, eventId: seq, seq, epoch: entry.epoch };
      entry.events.push({ seq, type, payload: enriched });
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

    const serialized = JSON.stringify({ seq, type, payload: enriched, epoch: entry.epoch });
    if (canUseRedis()) {
      // Strictly serialize per-run Redis writes so frames never reorder and markFinished runs after terminal XADD
      enqueueRedisOp(entry, async () => {
        if (!canUseRedis()) return;
        if (!ephemeral && typeof cmdClient.xadd === 'function') {
          await cmdClient.xadd(
            streamKey(id),
            'MAXLEN',
            '~',
            String(MAX_STREAM_LEN),
            '*',
            'seq',
            String(seq),
            'type',
            String(type),
            'payload',
            JSON.stringify(enriched),
          );
          if (typeof cmdClient.expire === 'function') {
            await cmdClient.expire(streamKey(id), STREAM_TTL_SECONDS);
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

    return ephemeral ? { seq: 0, eventId: null, ephemeral: true } : { seq, eventId: seq };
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
            if (local.listeners.size === 0) {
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

  async function readStreamEvents(runId, afterSeq = 0) {
    const id = String(runId);
    const local = localRuns.get(id);
    if (local && !local.finished) {
      return local.events.filter((e) => e.seq > afterSeq);
    }
    if (canUseRedis() && typeof cmdClient.xrange === 'function') {
      try {
        const rawEntries = await cmdClient.xrange(streamKey(id), '-', '+');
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
          parsed.push({ seq, type: map.type || payload.type || 'event', payload });
        }
        return parsed;
      } catch (_) {}
    }
    if (local) {
      return local.events.filter((e) => e.seq > afterSeq);
    }
    return [];
  }

  /**
   * Subscribe to an active run (either local to this worker OR running on another PM2 worker via Redis).
   * Replays any events with seq > lastEventId and streams live frames until terminal event.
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

    const afterSeq = Math.max(0, Number(lastEventId) || 0);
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
      const history = local.events.filter((e) => e.seq > afterSeq);
      const replayGap = afterSeq > 0 && history.length > 0 && history[0].seq > afterSeq + 1;
      let sawTerminal = false;
      for (const evt of history) {
        if (deliver(evt.seq, evt.type, evt.payload)) sawTerminal = true;
      }
      if (sawTerminal || local.finished) {
        if (local.finished && local.listeners.size === 0) {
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
          if (local.finished && local.listeners.size === 0) {
            if (local.pruneTimer) clearTimeout(local.pruneTimer);
            localRuns.delete(id);
          }
        },
      };
    }

    // Remote path: run lives on ANOTHER PM2 worker -> subscribe Pub/Sub first, then replay XRANGE to avoid gaps
    if (!canUseRedis()) return null;

    const targetEpoch = Number(meta.epoch || 0);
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
      if (targetEpoch > 0 && parsed.epoch && Number(parsed.epoch) < targetEpoch) return;
      if (replaying) {
        queuedLive.push(parsed);
        return;
      }
      const isTerm = deliver(Number(parsed.seq || 0), parsed.type, parsed.payload || {});
      if (isTerm) finishRemote();
    });

    const history = await readStreamEvents(id, afterSeq);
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

    const entry = ensureLocalRun(id);
    entry.stopListeners.add(handler);

    let unsubRedis = null;
    if (canUseSubRedis()) {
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
   */
  async function requestStop(companyId, runId) {
    const id = String(runId);
    if (!companyId || !id) return { stopped: false };
    await waitForRedisReady();

    const meta = await getRunMeta(id);
    if (!meta || String(meta.companyId) !== String(companyId)) {
      return { stopped: false };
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
      if (now - lastTouched > ttlMs && entry.listeners.size === 0) {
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
    acquireRunLock,
    releaseRunLock,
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
