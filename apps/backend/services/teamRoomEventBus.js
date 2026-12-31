/**
 * @module teamRoomEventBus
 * @description Distributed Redis Streams + Pub/Sub Event Bus for Multi-Agent Team Room runs.
 * Eliminates PM2 cluster split-brain (instances: 2) so SSE reconnects (with Last-Event-ID replay)
 * and mid-flight Stop signals work reliably regardless of which worker handles the HTTP request.
 * Automatically falls back to an in-memory ring buffer when Redis is disabled or in NODE_ENV=test.
 */

const Redis = require('ioredis');
const redisConfig = require('../config/redis');

const STREAM_TTL_SECONDS = 7200; // 2 hours
const MAX_STREAM_LEN = 500;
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

  // Local in-memory state (always maintained for low-latency local delivery & test/no-Redis fallback)
  const localRuns = new Map(); // runId -> { meta, seq, events: [{ seq, type, payload }], listeners: Set, stopListeners: Set, donePromise, resolveDone, finished }
  const remoteListenersByChannel = new Map(); // channel -> Set<fn(rawMsg)>
  let subMessageBound = false;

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
        subClient.connect().catch(() => {});
        bindSubListener();
      }
    } catch (_) {
      cmdClient = null;
      subClient = null;
      redisReady = false;
    }
  }

  function bindSubListener() {
    if (!subClient || subMessageBound) return;
    subMessageBound = true;
    subClient.on('message', (channel, message) => {
      const set = remoteListenersByChannel.get(channel);
      if (!set || set.size === 0) return;
      for (const fn of [...set]) {
        try {
          fn(message);
        } catch (_) {}
      }
    });
  }

  function canUseRedis() {
    ensureClients();
    if (!cmdClient) return false;
    if (redis) return true; // injected test client
    return redisReady && cmdClient.status === 'ready';
  }

  function canUseSubRedis() {
    ensureClients();
    if (!subClient) return false;
    bindSubListener();
    if (subRedis) return true; // injected test client
    return subClient.status === 'ready';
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

  function ensureLocalRun(runId, companyId = '', meta = {}) {
    let entry = localRuns.get(runId);
    if (!entry) {
      let resolveDone;
      const donePromise = new Promise((resolve) => {
        resolveDone = resolve;
      });
      entry = {
        meta: {
          runId,
          companyId: String(companyId || ''),
          status: 'running',
          ...meta,
          updatedAt: Date.now(),
        },
        seq: 0,
        events: [],
        listeners: new Set(),
        stopListeners: new Set(),
        donePromise,
        resolveDone,
        finished: false,
      };
      localRuns.set(runId, entry);
    } else if (companyId) {
      entry.meta = { ...entry.meta, companyId: String(companyId), ...meta, updatedAt: Date.now() };
    }
    return entry;
  }

  async function registerRun(runId, companyId, meta = {}) {
    const id = String(runId);
    const entry = ensureLocalRun(id, companyId, { status: 'running', ...meta });
    entry.finished = false;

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
    entry.seq += 1;
    const seq = entry.seq;
    const enriched = { ...payload, type, eventId: seq, seq };

    entry.events.push({ seq, type, payload: enriched });
    if (entry.events.length > MAX_STREAM_LEN) {
      entry.events.shift();
    }

    for (const listener of [...entry.listeners]) {
      try {
        listener(type, enriched);
      } catch (_) {
        entry.listeners.delete(listener);
      }
    }

    const serialized = JSON.stringify({ seq, type, payload: enriched });
    if (canUseRedis()) {
      // Fire-and-forget Redis persistence + Pub/Sub fan-out (never blocks local SSE frame)
      Promise.resolve()
        .then(async () => {
          if (typeof cmdClient.xadd === 'function') {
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
        })
        .catch(() => {});
    }

    if (TERMINAL_EVENT_TYPES.has(type)) {
      void markFinished(id, type === 'team_error' ? 'failed' : type === 'checkpoint_paused' ? 'awaiting_approval' : 'completed');
    }

    return { seq, eventId: seq };
  }

  async function markFinished(runId, status = 'completed') {
    const id = String(runId);
    const entry = localRuns.get(id);
    if (entry) {
      entry.meta = { ...entry.meta, status, updatedAt: Date.now() };
      entry.finished = true;
      try {
        entry.resolveDone?.();
      } catch (_) {}
      // Keep local event buffer briefly for immediate local reconnects, then prune
      setTimeout(() => {
        const cur = localRuns.get(id);
        if (cur && cur.finished && cur.listeners.size === 0) {
          localRuns.delete(id);
        }
      }, 60_000).unref?.();
    }
    if (canUseRedis()) {
      try {
        const existing = await getRunMeta(id);
        if (existing) {
          await cmdClient.set(
            metaKey(id),
            JSON.stringify({ ...existing, status, updatedAt: Date.now() }),
            'EX',
            STREAM_TTL_SECONDS,
          );
        }
      } catch (_) {}
    }
  }

  async function getRunMeta(runId) {
    const id = String(runId);
    const local = localRuns.get(id);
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
    if (local) {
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
    return [];
  }

  /**
   * Subscribe to an active run (either local to this worker OR running on another PM2 worker via Redis).
   * Replays any events with seq > lastEventId and streams live frames until terminal event.
   */
  async function subscribeRun(companyId, runId, { lastEventId = 0, onEvent } = {}) {
    const id = String(runId);
    if (!companyId || !id || typeof onEvent !== 'function') return null;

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

    // Fast path: run lives on THIS worker
    const local = localRuns.get(id);
    if (local) {
      let sawTerminal = false;
      for (const evt of local.events) {
        if (evt.seq > afterSeq) {
          if (deliver(evt.seq, evt.type, evt.payload)) sawTerminal = true;
        }
      }
      if (sawTerminal || local.finished) {
        return {
          isRemote: false,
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
        donePromise: local.donePromise,
        unsubscribe: () => {
          local.listeners.delete(listener);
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

    const finishRemote = () => {
      if (closed) return;
      closed = true;
      void unsubFn?.();
      resolveRemote();
    };

    const unsubFn = await addChannelListener(pubsubChannel(id), (raw) => {
      if (closed) return;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (_) {
        return;
      }
      if (!parsed || !parsed.type) return;
      if (replaying) {
        queuedLive.push(parsed);
        return;
      }
      const isTerm = deliver(Number(parsed.seq || 0), parsed.type, parsed.payload || {});
      if (isTerm) finishRemote();
    });

    const history = await readStreamEvents(id, afterSeq);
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
    }

    return {
      isRemote: true,
      donePromise,
      unsubscribe: finishRemote,
    };
  }

  /**
   * Register a stop handler on the worker owning `runId` (listens to both local calls and cross-worker Redis stop channel).
   */
  async function onStopSignal(runId, handler) {
    const id = String(runId);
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

    const meta = await getRunMeta(id);
    if (!meta || String(meta.companyId) !== String(companyId)) {
      return { stopped: false };
    }

    const local = localRuns.get(id);
    if (local) {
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

    return { stopped: true, remote: !local };
  }

  function resetForTests() {
    localRuns.clear();
    remoteListenersByChannel.clear();
  }

  return {
    registerRun,
    publishEvent,
    markFinished,
    getRunMeta,
    readStreamEvents,
    subscribeRun,
    onStopSignal,
    requestStop,
    resetForTests,
    _localRuns: localRuns,
  };
}

const defaultBus = createTeamRoomEventBus({ useGlobalRedis: true });

module.exports = defaultBus;
module.exports.createTeamRoomEventBus = createTeamRoomEventBus;
module.exports.TERMINAL_EVENT_TYPES = TERMINAL_EVENT_TYPES;
