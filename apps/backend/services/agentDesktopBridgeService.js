/**
 * Desktop Execution Bridge Broker (Backend <-> MaxP Agent Studio Desktop).
 *
 * Allows cloud AI agents to invoke real browser automation (per-client isolated
 * Chromium profiles) and persistent local stdio MCP tools running on the
 * operator's Desktop app via the company-scoped SSE realtime channel.
 *
 * Cluster-safe (PM2 `instances > 1`):
 * - Mirrors active desktop bridge registrations in Redis (`maxp:desktop:bridges:<companyId>`).
 * - Stores pending command metadata in Redis (`maxp:desktop:cmd:<commandId>`) and relays
 *   command results over Redis Pub/Sub (`maxp:desktop:cmd_result`) so commands dispatched on
 *   Worker A resolve cleanly even when Desktop posts the result to Worker B.
 * - Falls back seamlessly to local in-memory maps when Redis is absent or in `NODE_ENV=test`.
 *
 * Security invariants:
 * - Strict tenant isolation: commands and results are verified against `companyId` on every worker.
 * - A command runs on the asking person's own computer, never on a colleague's.
 * - Bounded command timeouts and payload sizes (prevents hung workers / OOM).
 * - Only allowlisted command kinds (`browser`, `local_mcp`, `workspace`).
 */
const crypto = require('crypto');
const agentRealtimeBus = require('./agentRealtimeBus');

const BRIDGE_TTL_MS = 90_000;
const BRIDGE_REDIS_TTL_SEC = 120;
const DEFAULT_COMMAND_TIMEOUT_MS = 35_000;
const MAX_COMMAND_TIMEOUT_MS = 90_000;
const MAX_RESULT_JSON_BYTES = 1_600_000; // supports compressed verification screenshots
const ALLOWED_KINDS = new Set(['browser', 'local_mcp', 'workspace']);
const VALID_MULTI_DEVICE_MODES = new Set(['multi', 'exclusive']);
const MUTATING_ACTIONS = new Set([
  'open',
  'goto',
  'back',
  'forward',
  'reload',
  'click',
  'type',
  'select',
  'press',
  'hover',
  'scroll',
  'upload_file',
  'batch',
  'act_coords',
  'otp_prompt',
  'close_tab',
  'clear_profile_data',
  'close_profile',
  'write_file',
  'call_tool',
]);

const REDIS_BRIDGE_PREFIX = 'maxp:desktop:bridges:';
const REDIS_POLICY_PREFIX = 'maxp:desktop:policy:';
const REDIS_LOCK_PREFIX = 'maxp:desktop:lock:';
const REDIS_CMD_PREFIX = 'maxp:desktop:cmd:';
const REDIS_RESULT_CHANNEL = 'maxp:desktop:cmd_result';
const POLICY_REDIS_TTL_SEC = 30 * 24 * 60 * 60;
const VALID_CONNECT_REASONS = new Set(['startup', 'heartbeat', 'explicit_toggle']);

function normalizeConnectReason(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  return VALID_CONNECT_REASONS.has(clean) ? clean : 'heartbeat';
}

/** Map<companyId, Map<deviceId, BridgeRecord>> */
const activeBridges = new Map();
/** Map<commandId, PendingCommand> */
const pendingCommands = new Map();
/** Map<`${companyId}:${userId}`, UserDesktopPolicy> */
const userPolicies = new Map();
/** Map<`${companyId}:${deviceId}`, { commandId, action, startedAt, expiresAt }> */
const activeDeviceLocks = new Map();

function normalizeMultiDeviceMode(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  return VALID_MULTI_DEVICE_MODES.has(clean) ? clean : 'multi';
}

function normalizeDeviceName(raw) {
  if (raw === undefined || raw === null) return null;
  const clean = String(raw).trim().slice(0, 80);
  return clean || null;
}

function policyMapKey(companyId, userId) {
  return `${String(companyId || '').trim()}:${String(userId || '').trim()}`;
}

function deviceLockKey(companyId, deviceId) {
  return `${String(companyId || '').trim()}:${String(deviceId || '').trim()}`;
}

function defaultUserPolicy() {
  return {
    multiDeviceMode: 'multi',
    defaultDeviceId: null,
    activeDeviceId: null,
    pausedDevices: [],
    updatedAt: 0,
  };
}

function getLocalUserPolicy(companyId, userId) {
  if (!companyId || !userId) return defaultUserPolicy();
  const existing = userPolicies.get(policyMapKey(companyId, userId));
  if (!existing) return defaultUserPolicy();
  return {
    multiDeviceMode: normalizeMultiDeviceMode(existing.multiDeviceMode),
    defaultDeviceId: existing.defaultDeviceId ? String(existing.defaultDeviceId) : null,
    activeDeviceId: existing.activeDeviceId ? String(existing.activeDeviceId) : null,
    pausedDevices: Array.isArray(existing.pausedDevices) ? [...new Set(existing.pausedDevices.map(String))] : [],
    updatedAt: Number(existing.updatedAt || 0),
  };
}

function saveLocalUserPolicy(companyId, userId, policy) {
  if (!companyId || !userId) return defaultUserPolicy();
  const clean = {
    multiDeviceMode: normalizeMultiDeviceMode(policy?.multiDeviceMode),
    defaultDeviceId: policy?.defaultDeviceId ? String(policy.defaultDeviceId) : null,
    activeDeviceId: policy?.activeDeviceId ? String(policy.activeDeviceId) : null,
    pausedDevices: Array.isArray(policy?.pausedDevices) ? [...new Set(policy.pausedDevices.map(String))] : [],
    updatedAt: Number(policy?.updatedAt || Date.now()),
  };
  userPolicies.set(policyMapKey(companyId, userId), clean);
  return clean;
}

function persistUserPolicyInRedis(companyId, userId, policy) {
  ensureRedis();
  if (!isRedisReady() || !companyId || !userId) return Promise.resolve();
  const key = `${REDIS_POLICY_PREFIX}${policyMapKey(companyId, userId)}`;
  return Promise.resolve()
    .then(() => redisClient.set(key, JSON.stringify(policy), 'EX', POLICY_REDIS_TTL_SEC))
    .catch(() => {});
}

async function getUserDesktopPolicyAsync(companyId, userId) {
  const local = getLocalUserPolicy(companyId, userId);
  if (!companyId || !userId) return local;
  ensureRedis();
  if (!isRedisReady()) return local;
  try {
    const raw = await redisClient.get(`${REDIS_POLICY_PREFIX}${policyMapKey(companyId, userId)}`);
    if (!raw) return local;
    const parsed = JSON.parse(raw);
    if (parsed && Number(parsed.updatedAt || 0) >= local.updatedAt) {
      return saveLocalUserPolicy(companyId, userId, parsed);
    }
  } catch {
    // ignore transient Redis parse errors
  }
  return local;
}

function getActiveDeviceLock(companyId, deviceId) {
  const key = deviceLockKey(companyId, deviceId);
  const lock = activeDeviceLocks.get(key);
  if (!lock) return null;
  if (Date.now() > lock.expiresAt) {
    activeDeviceLocks.delete(key);
    return null;
  }
  return lock;
}

function acquireDeviceLock(companyId, deviceId, commandId, action, ttlMs) {
  const existing = getActiveDeviceLock(companyId, deviceId);
  if (existing) return { ok: false, holder: existing };
  const now = Date.now();
  activeDeviceLocks.set(deviceLockKey(companyId, deviceId), {
    commandId,
    action,
    startedAt: now,
    expiresAt: now + Math.max(Number(ttlMs) || DEFAULT_COMMAND_TIMEOUT_MS, 2_000),
  });
  return { ok: true };
}

function releaseDeviceLock(companyId, deviceId, commandId) {
  const key = deviceLockKey(companyId, deviceId);
  const current = activeDeviceLocks.get(key);
  if (current && current.commandId === commandId) {
    activeDeviceLocks.delete(key);
  }
}

async function acquireDeviceLockAsync(companyId, deviceId, commandId, action, ttlMs) {
  const localAttempt = acquireDeviceLock(companyId, deviceId, commandId, action, ttlMs);
  if (!localAttempt.ok) return localAttempt;

  ensureRedis();
  if (!isRedisReady() || typeof redisClient.set !== 'function') {
    return { ok: true };
  }

  const rKey = `${REDIS_LOCK_PREFIX}${deviceLockKey(companyId, deviceId)}`;
  const payload = JSON.stringify({ commandId, action, startedAt: Date.now() });
  const boundedTtl = Math.max(Number(ttlMs) || DEFAULT_COMMAND_TIMEOUT_MS, 2_000);
  try {
    const res = await redisClient.set(rKey, payload, 'PX', boundedTtl, 'NX');
    if (res === null || res === false) {
      releaseDeviceLock(companyId, deviceId, commandId);
      let holder = { commandId: 'remote', action: 'busy', startedAt: Date.now() };
      try {
        const raw = typeof redisClient.get === 'function' ? await redisClient.get(rKey) : null;
        if (raw) holder = JSON.parse(raw);
      } catch {
        // ignore parse errors
      }
      return { ok: false, holder };
    }
  } catch {
    // Non-fatal: keep local lock if Redis temporarily fails
  }
  return { ok: true };
}

function releaseDeviceLockAsync(companyId, deviceId, commandId) {
  releaseDeviceLock(companyId, deviceId, commandId);
  ensureRedis();
  if (!isRedisReady() || !companyId || !deviceId) return Promise.resolve();
  const rKey = `${REDIS_LOCK_PREFIX}${deviceLockKey(companyId, deviceId)}`;
  return Promise.resolve()
    .then(async () => {
      if (typeof redisClient.eval === 'function') {
        const script =
          "local v = redis.call('get', KEYS[1]); if v and string.find(v, ARGV[1], 1, true) then return redis.call('del', KEYS[1]) else return 0 end";
        await redisClient.eval(script, 1, rKey, `"commandId":"${String(commandId)}"`);
        return;
      }
      if (typeof redisClient.get === 'function' && typeof redisClient.del === 'function') {
        const raw = await redisClient.get(rKey);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed?.commandId === commandId) await redisClient.del(rKey);
          } catch {
            // ignore
          }
        }
      }
    })
    .catch(() => {});
}

async function isDeviceLockedClusterAsync(companyId, deviceId) {
  if (getActiveDeviceLock(companyId, deviceId)) return true;
  ensureRedis();
  if (!isRedisReady() || typeof redisClient.get !== 'function') return false;
  try {
    const raw = await redisClient.get(`${REDIS_LOCK_PREFIX}${deviceLockKey(companyId, deviceId)}`);
    return Boolean(raw);
  } catch {
    return false;
  }
}

async function enrichBridgesWithPolicyAsync(bridges, policy, companyId) {
  const enriched = enrichBridgesWithPolicy(bridges, policy, companyId);
  ensureRedis();
  if (!isRedisReady() || typeof redisClient.get !== 'function') return enriched;
  return Promise.all(
    enriched.map(async (b) => ({
      ...b,
      isBusy: b.isBusy || (await isDeviceLockedClusterAsync(companyId, b.deviceId)),
    })),
  );
}

function enrichBridgesWithPolicy(bridges, policy, companyId) {
  const pol = policy || defaultUserPolicy();
  const pausedSet = new Set(Array.isArray(pol.pausedDevices) ? pol.pausedDevices : []);
  const mode = normalizeMultiDeviceMode(pol.multiDeviceMode);
  const list = Array.isArray(bridges) ? bridges : [];
  return list.map((b) => {
    let remoteControlEnabled = b.userId
      ? !pausedSet.has(b.deviceId)
      : b.remoteControlEnabled !== false && !pausedSet.has(b.deviceId);
    if (mode === 'exclusive' && pol.activeDeviceId && b.deviceId !== pol.activeDeviceId) {
      remoteControlEnabled = false;
    }
    return {
      ...b,
      deviceName: b.deviceName || null,
      isDefault: Boolean(pol.defaultDeviceId && b.deviceId === pol.defaultDeviceId),
      remoteControlEnabled,
      multiDeviceMode: mode,
      isBusy: Boolean(getActiveDeviceLock(companyId, b.deviceId)),
    };
  });
}

function computeDesktopRoutingSummary(enrichedBridges, policy) {
  const list = Array.isArray(enrichedBridges) ? enrichedBridges : [];
  const pol = policy || defaultUserPolicy();
  const remoteOnline = list.filter((b) => b.remoteControlEnabled !== false);
  const defaultBridge = remoteOnline.find((b) => b.isDefault) || list.find((b) => b.isDefault) || null;
  const mode = normalizeMultiDeviceMode(pol.multiDeviceMode);
  return {
    onlineCount: list.length,
    remoteEnabledOnlineCount: remoteOnline.length,
    defaultDeviceId: defaultBridge?.deviceId || null,
    multiDeviceMode: mode,
    needsDisambiguation: remoteOnline.length > 1 && !defaultBridge,
  };
}

let redisClient = null;
let redisSubClient = null;
let redisInitAttempted = false;

function handleClusterResultMessage(raw) {
  try {
    const msg = JSON.parse(String(raw || ''));
    if (!msg || !msg.commandId || !msg.companyId) return;
    resolveLocalPending({
      companyId: msg.companyId,
      commandId: msg.commandId,
      deviceId: msg.deviceId || null,
      ok: Boolean(msg.ok),
      data: msg.data ?? null,
      error: msg.error ?? null,
      skipSizeCheck: true, // already checked by receiving worker
    });
  } catch {
    // ignore malformed cluster payload
  }
}

function attachRedis(client, sub) {
  redisClient = client || null;
  redisSubClient = sub || null;
  if (redisSubClient && typeof redisSubClient.subscribe === 'function') {
    redisSubClient.subscribe(REDIS_RESULT_CHANNEL).catch(() => {});
    redisSubClient.on('message', (channel, message) => {
      if (channel === REDIS_RESULT_CHANNEL) handleClusterResultMessage(message);
    });
  }
}

function ensureRedis() {
  if (redisInitAttempted || process.env.NODE_ENV === 'test') return;
  redisInitAttempted = true;
  try {
    const redisConfig = require('../config/redis');
    if (!redisConfig) return;
    const Redis = require('ioredis');
    const client = redisConfig.url ? new Redis(redisConfig.url, redisConfig) : new Redis(redisConfig);
    const sub = client.duplicate();
    client.on('error', () => {});
    sub.on('error', () => {});
    attachRedis(client, sub);
  } catch {
    // Single-process fallback
  }
}

function isRedisReady() {
  if (!redisClient) return false;
  if (typeof redisClient.status === 'string') return redisClient.status === 'ready';
  return true;
}

function pruneStaleBridges(companyId, now = Date.now()) {
  const bucket = activeBridges.get(String(companyId));
  if (!bucket) return [];
  const alive = [];
  for (const [deviceId, rec] of bucket.entries()) {
    if (now - rec.lastSeenAt > BRIDGE_TTL_MS) {
      bucket.delete(deviceId);
    } else {
      alive.push(rec);
    }
  }
  if (bucket.size === 0) activeBridges.delete(String(companyId));
  return alive;
}

function buildBridgeRecord({
  companyId,
  deviceId,
  deviceName = null,
  userId = null,
  appVersion = null,
  platform = null,
  capabilities = ['browser', 'local_mcp', 'workspace'],
  localMcpServers = [],
  browserProfiles = [],
  remoteControlEnabled = undefined,
  signedOut = false,
}) {
  const cid = String(companyId || '').trim();
  const did = String(deviceId || '').trim();
  if (!cid) throw Object.assign(new Error('companyId is required'), { statusCode: 400 });
  if (!did) throw Object.assign(new Error('deviceId is required'), { statusCode: 400 });

  const now = Date.now();
  return {
    companyId: cid,
    deviceId: did,
    deviceName: normalizeDeviceName(deviceName),
    userId: userId ? String(userId) : null,
    appVersion: appVersion ? String(appVersion).slice(0, 40) : null,
    platform: platform ? String(platform).slice(0, 40) : null,
    remoteControlEnabled: typeof remoteControlEnabled === 'boolean' ? remoteControlEnabled : true,
    capabilities: Array.isArray(capabilities)
      ? capabilities.map(String).filter((c) => ALLOWED_KINDS.has(c))
      : ['browser', 'local_mcp', 'workspace'],
    localMcpServers: Array.isArray(localMcpServers)
      ? localMcpServers.slice(0, 30).map((s) => ({
          id: String(s?.id || s?.name || ''),
          name: String(s?.name || s?.id || ''),
          enabled: s?.enabled !== false,
        }))
      : [],
    browserProfiles: Array.isArray(browserProfiles)
      ? browserProfiles.slice(0, 40).map((p) => ({
          profileId: String(p?.profileId || ''),
          url: String(p?.url || '').slice(0, 400),
          title: String(p?.title || '').slice(0, 200),
        }))
      : [],
    signedOut,
    lastSeenAt: now,
    lastSeenIso: new Date(now).toISOString(),
  };
}

function persistBridgeInRedis(record) {
  ensureRedis();
  if (!isRedisReady()) return Promise.resolve();
  const key = `${REDIS_BRIDGE_PREFIX}${record.companyId}`;
  return Promise.resolve()
    .then(() => redisClient.hset(key, record.deviceId, JSON.stringify(record)))
    .then(() => redisClient.expire(key, BRIDGE_REDIS_TTL_SEC))
    .catch(() => {});
}

function registerBridge(opts, { clusterAlreadyAlive = null } = {}) {
  const cid = String(opts?.companyId || '').trim();
  const did = String(opts?.deviceId || '').trim();
  const reason = normalizeConnectReason(opts?.connectReason);
  const prevBucket = activeBridges.get(cid);
  const prevRec = prevBucket?.get(did) || null;
  const localAlive = Boolean(prevRec && !prevRec.signedOut && Date.now() - Number(prevRec.lastSeenAt || 0) <= BRIDGE_TTL_MS);
  const alreadyAlive = clusterAlreadyAlive !== null ? Boolean(clusterAlreadyAlive) : localAlive;
  const isFreshStartup = reason === 'startup' && !alreadyAlive;

  const record = buildBridgeRecord({
    ...opts,
    deviceName: opts?.deviceName !== undefined ? opts.deviceName : prevRec?.deviceName || null,
    // Record itself never hard-overrides server policy during routine heartbeats
    remoteControlEnabled:
      reason === 'explicit_toggle' && typeof opts?.remoteControlEnabled === 'boolean'
        ? opts.remoteControlEnabled
        : prevRec?.remoteControlEnabled !== false,
  });

  if (record.userId && !record.signedOut) {
    const pol = getLocalUserPolicy(record.companyId, record.userId);
    let policyChanged = false;

    // 1. Only explicit user toggles (or explicit local OFF on startup) mutate pausedDevices.
    // Routine 45s heartbeats MUST NEVER re-enable a device that was paused remotely from another PC.
    if (reason === 'explicit_toggle' && typeof opts?.remoteControlEnabled === 'boolean') {
      const paused = new Set(pol.pausedDevices);
      if (opts.remoteControlEnabled) {
        if (paused.delete(record.deviceId)) policyChanged = true;
        if (pol.multiDeviceMode === 'exclusive') {
          pol.activeDeviceId = record.deviceId;
          policyChanged = true;
        }
      } else {
        if (!paused.has(record.deviceId)) {
          paused.add(record.deviceId);
          policyChanged = true;
        }
        if (pol.activeDeviceId === record.deviceId) {
          pol.activeDeviceId = null;
          policyChanged = true;
        }
      }
      pol.pausedDevices = [...paused];
    } else if (reason === 'startup' && opts?.remoteControlEnabled === false) {
      const paused = new Set(pol.pausedDevices);
      if (!paused.has(record.deviceId)) {
        paused.add(record.deviceId);
        pol.pausedDevices = [...paused];
        policyChanged = true;
      }
    }

    // 2. In exclusive mode, ONLY a genuine fresh startup (never a cross-worker heartbeat) may claim activeDeviceId.
    if (pol.multiDeviceMode === 'exclusive' && isFreshStartup && opts?.remoteControlEnabled !== false) {
      pol.activeDeviceId = record.deviceId;
      pol.pausedDevices = pol.pausedDevices.filter((id) => id !== record.deviceId);
      policyChanged = true;
    }

    if (policyChanged) {
      pol.updatedAt = Date.now();
      saveLocalUserPolicy(record.companyId, record.userId, pol);
      void persistUserPolicyInRedis(record.companyId, record.userId, pol);
    }
    record.remoteControlEnabled = !pol.pausedDevices.includes(record.deviceId);
  }

  let bucket = activeBridges.get(record.companyId);
  if (!bucket) {
    bucket = new Map();
    activeBridges.set(record.companyId, bucket);
  }
  bucket.set(record.deviceId, record);
  void persistBridgeInRedis(record);
  return record;
}

async function registerBridgeAsync(opts) {
  const cid = String(opts?.companyId || '').trim();
  const did = String(opts?.deviceId || '').trim();
  const uid = opts?.userId ? String(opts.userId) : null;
  if (cid && uid) {
    await getUserDesktopPolicyAsync(cid, uid);
  }

  // Check cluster-wide Redis so a heartbeat landing on Worker B is never misclassified as a fresh startup.
  let clusterAlreadyAlive = null;
  ensureRedis();
  if (isRedisReady() && cid && did) {
    try {
      let raw = null;
      if (typeof redisClient.hget === 'function') {
        raw = await redisClient.hget(`${REDIS_BRIDGE_PREFIX}${cid}`, did);
      } else if (typeof redisClient.hgetall === 'function') {
        const all = await redisClient.hgetall(`${REDIS_BRIDGE_PREFIX}${cid}`);
        raw = all?.[did] ?? null;
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        clusterAlreadyAlive = Boolean(
          parsed && !parsed.signedOut && Date.now() - Number(parsed.lastSeenAt || 0) <= BRIDGE_TTL_MS,
        );
      } else {
        clusterAlreadyAlive = false;
      }
    } catch {
      clusterAlreadyAlive = null;
    }
  }

  const record = registerBridge(opts, { clusterAlreadyAlive });
  await persistBridgeInRedis(record);
  if (record.userId) {
    const pol = getLocalUserPolicy(record.companyId, record.userId);
    await persistUserPolicyInRedis(record.companyId, record.userId, pol);
  }
  return record;
}

async function updateDesktopDeviceOptionsAsync({
  companyId,
  userId,
  deviceId,
  deviceName = undefined,
  isDefault = undefined,
  remoteControlEnabled = undefined,
  multiDeviceMode = undefined,
}) {
  const cid = String(companyId || '').trim();
  const uid = String(userId || '').trim();
  const did = String(deviceId || '').trim();
  if (!cid || !uid || !did) {
    throw Object.assign(new Error('companyId, userId, and deviceId are required'), { statusCode: 400 });
  }

  const alive = await listAliveBridgesCluster(cid);
  const own = bridgesOfAsker(alive, uid);
  const target = own.find((b) => b.deviceId === did);
  if (!target) {
    throw Object.assign(new Error('الجهاز غير متصل أو لا ينتمي لحسابك'), { statusCode: 404, code: 'DESKTOP_DEVICE_OFFLINE' });
  }

  if (deviceName !== undefined) {
    const nextName = normalizeDeviceName(deviceName);
    target.deviceName = nextName;
    const bucket = activeBridges.get(cid);
    if (bucket?.has(did)) {
      bucket.get(did).deviceName = nextName;
    }
    await persistBridgeInRedis(target);
  }

  const pol = await getUserDesktopPolicyAsync(cid, uid);
  if (multiDeviceMode !== undefined) {
    pol.multiDeviceMode = normalizeMultiDeviceMode(multiDeviceMode);
  }
  if (typeof isDefault === 'boolean') {
    pol.defaultDeviceId = isDefault ? did : pol.defaultDeviceId === did ? null : pol.defaultDeviceId;
  }
  if (typeof remoteControlEnabled === 'boolean') {
    const paused = new Set(pol.pausedDevices);
    if (remoteControlEnabled) {
      paused.delete(did);
      if (pol.multiDeviceMode === 'exclusive') {
        pol.activeDeviceId = did;
        for (const sibling of own) {
          if (sibling.deviceId !== did) paused.add(sibling.deviceId);
        }
      }
    } else {
      paused.add(did);
      if (pol.activeDeviceId === did) pol.activeDeviceId = null;
    }
    pol.pausedDevices = [...paused];
  } else if (pol.multiDeviceMode === 'exclusive' && !pol.activeDeviceId) {
    pol.activeDeviceId = did;
  }

  pol.updatedAt = Date.now();
  const saved = saveLocalUserPolicy(cid, uid, pol);
  await persistUserPolicyInRedis(cid, uid, saved);

  const enriched = await enrichBridgesWithPolicyAsync(
    own.map(({ lastSeenAt: _ts, ...rest }) => rest),
    saved,
    cid,
  );
  const routing = computeDesktopRoutingSummary(enriched, saved);
  return {
    device: enriched.find((b) => b.deviceId === did) || null,
    bridges: enriched,
    routing,
  };
}

async function setUserDesktopPolicyAsync({ companyId, userId, multiDeviceMode, activeDeviceId = null }) {
  const cid = String(companyId || '').trim();
  const uid = String(userId || '').trim();
  if (!cid || !uid) {
    throw Object.assign(new Error('companyId and userId are required'), { statusCode: 400 });
  }
  const cleanMode = normalizeMultiDeviceMode(multiDeviceMode);
  const alive = await listAliveBridgesCluster(cid);
  const own = bridgesOfAsker(alive, uid);
  const pol = await getUserDesktopPolicyAsync(cid, uid);

  pol.multiDeviceMode = cleanMode;
  if (cleanMode === 'exclusive') {
    const preferred = activeDeviceId && own.find((b) => b.deviceId === String(activeDeviceId));
    const currentDefault = pol.defaultDeviceId && own.find((b) => b.deviceId === pol.defaultDeviceId);
    const chosen = preferred || currentDefault || own[0] || null;
    pol.activeDeviceId = chosen ? chosen.deviceId : null;
    pol.pausedDevices = own.filter((b) => b.deviceId !== pol.activeDeviceId).map((b) => b.deviceId);
  } else {
    pol.activeDeviceId = null;
    // Switching back to multi re-enables standby devices unless explicitly paused later
    pol.pausedDevices = [];
  }

  pol.updatedAt = Date.now();
  const saved = saveLocalUserPolicy(cid, uid, pol);
  await persistUserPolicyInRedis(cid, uid, saved);

  const enriched = await enrichBridgesWithPolicyAsync(
    own.map(({ lastSeenAt: _ts, ...rest }) => rest),
    saved,
    cid,
  );
  const routing = computeDesktopRoutingSummary(enriched, saved);
  return {
    multiDeviceMode: cleanMode,
    activeDeviceId: saved.activeDeviceId,
    bridges: enriched,
    routing,
  };
}

function unregisterBridge({ companyId, deviceId }) {
  const cid = String(companyId || '').trim();
  const did = String(deviceId || '').trim();
  const bucket = activeBridges.get(cid);
  const deleted = bucket ? bucket.delete(did) : false;
  if (bucket && bucket.size === 0) activeBridges.delete(cid);
  ensureRedis();
  if (isRedisReady() && cid && did) {
    Promise.resolve(redisClient.hdel(`${REDIS_BRIDGE_PREFIX}${cid}`, did)).catch(() => {});
  }
  return deleted;
}

/**
 * The person signed out on this computer. The newest word on a computer wins on every worker,
 * so this one outranks the copies the others still keep.
 */
async function signOutBridge({ companyId, deviceId, userId }) {
  const current = (await listAliveBridgesCluster(companyId)).find((b) => b.deviceId === String(deviceId || ''));
  if (!current || !userId || current.userId !== String(userId)) return false;
  await registerBridgeAsync({ companyId, deviceId, userId, signedOut: true });
  return true;
}

function getBridgeStatus(companyId) {
  const cid = String(companyId || '').trim();
  if (!cid) return { online: false, count: 0, bridges: [] };
  const alive = pruneStaleBridges(cid).filter((b) => !b.signedOut);
  alive.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  return {
    online: alive.length > 0,
    count: alive.length,
    bridges: alive.map(({ lastSeenAt: _ts, ...rest }) => rest),
  };
}

async function listAliveBridgesCluster(companyId) {
  const cid = String(companyId || '').trim();
  if (!cid) return [];
  const now = Date.now();
  const merged = new Map();

  for (const rec of pruneStaleBridges(cid, now)) {
    merged.set(rec.deviceId, rec);
  }

  ensureRedis();
  if (isRedisReady()) {
    try {
      const key = `${REDIS_BRIDGE_PREFIX}${cid}`;
      const rawMap = await redisClient.hgetall(key);
      const staleDevices = [];
      for (const [did, raw] of Object.entries(rawMap || {})) {
        try {
          const rec = JSON.parse(raw);
          if (!rec || now - Number(rec.lastSeenAt || 0) > BRIDGE_TTL_MS) {
            staleDevices.push(did);
            continue;
          }
          const local = merged.get(did);
          if (!local || Number(rec.lastSeenAt) > Number(local.lastSeenAt)) {
            merged.set(did, rec);
          }
        } catch {
          staleDevices.push(did);
        }
      }
      if (staleDevices.length > 0) {
        Promise.resolve(redisClient.hdel(key, ...staleDevices)).catch(() => {});
      }
    } catch {
      // fall back to local bridges on transient Redis error
    }
  }

  const alive = Array.from(merged.values()).filter((b) => !b.signedOut);
  alive.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  return alive;
}

function sanitizeProfileId(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'default';
}

function updateProfileState(bridgeRec, data) {
  if (!bridgeRec || !data || typeof data !== 'object') return false;
  const rawUrl = typeof data.url === 'string' ? data.url.trim().slice(0, 400) : '';
  const rawProfile = data.profileId ? sanitizeProfileId(data.profileId) : '';
  if (!rawUrl || !rawProfile) return false;
  const list = Array.isArray(bridgeRec.browserProfiles) ? [...bridgeRec.browserProfiles] : [];
  const nextEntry = {
    profileId: rawProfile,
    url: rawUrl,
    title: typeof data.title === 'string' ? data.title.trim().slice(0, 200) : '',
  };
  const idx = list.findIndex((p) => sanitizeProfileId(p?.profileId) === rawProfile);
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...nextEntry };
  } else {
    list.unshift(nextEntry);
  }
  bridgeRec.browserProfiles = list.slice(0, 40);
  return true;
}

async function getActiveProfileUrlAsync(companyId, userId = null, profileId = 'default') {
  const cid = String(companyId || '').trim();
  if (!cid) return null;
  const targetProfile = sanitizeProfileId(profileId);
  const alive = await listAliveBridgesCluster(cid);
  const candidates = bridgesOfAsker(alive, userId);
  for (const rec of candidates) {
    const profiles = Array.isArray(rec?.browserProfiles) ? rec.browserProfiles : [];
    const match = profiles.find((p) => sanitizeProfileId(p?.profileId) === targetProfile && p?.url);
    if (match?.url) return String(match.url);
  }
  return null;
}

async function getBridgeStatusAsync(companyId) {
  const alive = await listAliveBridgesCluster(companyId);
  return {
    online: alive.length > 0,
    count: alive.length,
    bridges: alive.map(({ lastSeenAt: _ts, ...rest }) => rest),
  };
}

/**
 * The computers a command may run on. Someone asked: theirs only. Nobody did (a scheduled run):
 * any, as long as one person alone has the app open.
 */
function bridgesOfAsker(alive, userId) {
  if (userId) return alive.filter((b) => b.userId === String(userId));
  const people = new Set(alive.map((b) => b.userId));
  return people.size === 1 && [...people].every(Boolean) ? alive : [];
}

/** A desktop command says what to open and type: only the person whose computer runs it hears it. */
function isForListener(evt, userId) {
  if (evt?.type !== 'agent:desktop_command') return true;
  return Boolean(evt.targetUserId) && String(evt.targetUserId) === String(userId || '');
}

function dispatchCommand({
  companyId,
  kind,
  action,
  payload = {},
  userId = null,
  agentName = null,
  targetDeviceId = null,
  timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS,
  publishFn = agentRealtimeBus.publish,
}) {
  const cid = String(companyId || '').trim();
  // A label for the person's own record of what ran on their computer, nothing more.
  const agentLabel = typeof agentName === 'string' ? agentName.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) : '';
  const normalizedKind = String(kind || '').trim().toLowerCase();
  const normalizedAction = String(action || '').trim();

  if (!cid) return Promise.reject(Object.assign(new Error('companyId is required'), { statusCode: 400 }));
  if (!ALLOWED_KINDS.has(normalizedKind)) {
    return Promise.reject(Object.assign(new Error(`Unsupported desktop command kind: ${normalizedKind}`), { statusCode: 400 }));
  }
  if (!normalizedAction) {
    return Promise.reject(Object.assign(new Error('action is required'), { statusCode: 400 }));
  }

  const executeWithBridges = (alive, shouldMirrorRedis, policy = null) => {
    if (alive.length === 0) {
      return Promise.reject(
        Object.assign(
          new Error('تطبيق MaxP Agent Studio على الديسكتوب غير متصل حالياً لهذه الشركة — افتحه وسجّل الدخول لتشغيل المتصفح وأدوات MCP المحلية.'),
          { statusCode: 503, code: 'DESKTOP_BRIDGE_OFFLINE' },
        ),
      );
    }

    const own = bridgesOfAsker(alive, userId);
    if (own.length === 0) {
      return Promise.reject(
        userId
          ? Object.assign(
              new Error('تطبيق MaxP Agent Studio غير مفتوح على جهازك — افتحه وسجّل الدخول بحسابك ليعمل الوكيل على جهازك.'),
              { statusCode: 503, code: 'DESKTOP_BRIDGE_OFFLINE' },
            )
          : Object.assign(
              new Error('أكثر من شخص يفتح MaxP Agent Studio في هذه الشركة — اطلب هذا من محادثتك مع الوكيل ليعمل على جهازك.'),
              { statusCode: 409, code: 'DESKTOP_USER_REQUIRED' },
            ),
      );
    }

    const effectiveOwnerId = userId ? String(userId) : own[0]?.userId || null;
    const effectivePolicy = policy || getLocalUserPolicy(cid, effectiveOwnerId);
    const enrichedOwn = enrichBridgesWithPolicy(own, effectivePolicy, cid);

    let selected = null;
    if (targetDeviceId) {
      selected = enrichedOwn.find((b) => b.deviceId === String(targetDeviceId)) || null;
      if (!selected) {
        return Promise.reject(
          Object.assign(new Error('الجهاز المحدد غير متصل حالياً'), { statusCode: 404, code: 'DESKTOP_DEVICE_OFFLINE' }),
        );
      }
      if (selected.remoteControlEnabled === false) {
        return Promise.reject(
          Object.assign(
            new Error('التحكم عن بُعد متوقف مؤقتاً على هذا الجهاز — فعّله من إعدادات الأجهزة في MaxP Agent Studio.'),
            { statusCode: 403, code: 'DESKTOP_REMOTE_DISABLED' },
          ),
        );
      }
    } else {
      const enabledOwn = enrichedOwn.filter((b) => b.remoteControlEnabled !== false);
      if (enabledOwn.length === 0) {
        return Promise.reject(
          Object.assign(
            new Error('التحكم عن بُعد متوقف حالياً على جميع أجهزتك المتصلة — فعّله من إعدادات الأجهزة في MaxP Agent Studio.'),
            { statusCode: 403, code: 'DESKTOP_REMOTE_DISABLED' },
          ),
        );
      }
      if (enabledOwn.length === 1) {
        selected = enabledOwn[0];
      } else {
        const defaultDevice = enabledOwn.find((b) => b.isDefault) || null;
        if (defaultDevice) {
          selected = defaultDevice;
        } else {
          const choices = enabledOwn.map((d) => ({
            deviceId: d.deviceId,
            deviceName: d.deviceName || d.deviceId.slice(0, 12),
            platform: d.platform,
          }));
          const names = choices.map((c) => c.deviceName).join('، ');
          return Promise.reject(
            Object.assign(
              new Error(`لديك أكثر من جهاز متصل حالياً (${names}) ولم تحدد جهازاً افتراضياً — اختر الجهاز المطلوب أو حدد افتراضياً من الإعدادات.`),
              { statusCode: 409, code: 'DESKTOP_DEVICE_AMBIGUOUS', devices: choices },
            ),
          );
        }
      }
    }

    const commandId = `dcmd_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const boundedTimeout = Math.max(2_000, Math.min(Number(timeoutMs) || DEFAULT_COMMAND_TIMEOUT_MS, MAX_COMMAND_TIMEOUT_MS));
    const needsLock = MUTATING_ACTIONS.has(normalizedAction);

    const startPending = () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingCommands.delete(commandId);
          if (needsLock) void releaseDeviceLockAsync(cid, selected.deviceId, commandId);
          if (isRedisReady()) {
            Promise.resolve(redisClient.del(`${REDIS_CMD_PREFIX}${commandId}`)).catch(() => {});
          }
          reject(
            Object.assign(
              new Error(`انتهت مهلة تنفيذ أمر الديسكتوب (${Math.round(boundedTimeout / 1000)} ثانية)`),
              { statusCode: 504, code: 'DESKTOP_COMMAND_TIMEOUT' },
            ),
          );
        }, boundedTimeout);

        pendingCommands.set(commandId, {
          commandId,
          companyId: cid,
          deviceId: selected.deviceId,
          kind: normalizedKind,
          action: normalizedAction,
          needsLock,
          createdAt: Date.now(),
          timer,
          resolve,
          reject,
        });

        publishFn(cid, 'agent:desktop_command', {
          commandId,
          targetDeviceId: selected.deviceId,
          targetUserId: selected.userId,
          ...(agentLabel ? { agentName: agentLabel } : {}),
          kind: normalizedKind,
          action: normalizedAction,
          payload: payload && typeof payload === 'object' ? payload : {},
          timeoutMs: boundedTimeout,
        });
      });

    if (!shouldMirrorRedis) {
      if (needsLock) {
        const lockAttempt = acquireDeviceLock(cid, selected.deviceId, commandId, normalizedAction, boundedTimeout + 5_000);
        if (!lockAttempt.ok) {
          return Promise.reject(
            Object.assign(
              new Error(`الجهاز "${selected.deviceName || selected.deviceId.slice(0, 12)}" مشغول حالياً بتنفيذ إجراء آخر (${lockAttempt.holder.action}) — أعد المحاولة بعد لحظة.`),
              { statusCode: 409, code: 'DESKTOP_DEVICE_BUSY' },
            ),
          );
        }
      }
      return startPending();
    }

    return Promise.resolve()
      .then(async () => {
        if (needsLock) {
          const lockAttempt = await acquireDeviceLockAsync(
            cid,
            selected.deviceId,
            commandId,
            normalizedAction,
            boundedTimeout + 5_000,
          );
          if (!lockAttempt.ok) {
            throw Object.assign(
              new Error(`الجهاز "${selected.deviceName || selected.deviceId.slice(0, 12)}" مشغول حالياً بتنفيذ إجراء آخر (${lockAttempt.holder.action}) — أعد المحاولة بعد لحظة.`),
              { statusCode: 409, code: 'DESKTOP_DEVICE_BUSY' },
            );
          }
        }
        const metaKey = `${REDIS_CMD_PREFIX}${commandId}`;
        const metaPayload = JSON.stringify({
          companyId: cid,
          deviceId: selected.deviceId,
          needsLock,
          createdAt: Date.now(),
        });
        await Promise.resolve(redisClient.set(metaKey, metaPayload, 'PX', boundedTimeout + 5_000)).catch(() => {});
        return startPending();
      });
  };

  ensureRedis();
  if (!isRedisReady()) {
    const aliveLocal = pruneStaleBridges(cid).filter((b) => !b.signedOut);
    aliveLocal.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
    return executeWithBridges(aliveLocal, false, null);
  }

  return listAliveBridgesCluster(cid).then(async (alive) => {
    const own = bridgesOfAsker(alive, userId);
    const ownerId = userId ? String(userId) : own[0]?.userId || null;
    const pol = ownerId ? await getUserDesktopPolicyAsync(cid, ownerId) : null;
    return executeWithBridges(alive, true, pol);
  });
}

function resolveLocalPending({ companyId, commandId, deviceId = null, ok, data = null, error = null, skipSizeCheck = false }) {
  const cid = String(companyId || '').trim();
  const cmdId = String(commandId || '').trim();
  const pending = pendingCommands.get(cmdId);
  if (!pending) {
    return { accepted: false, code: 'COMMAND_NOT_FOUND', error: 'الأمر غير موجود أو انتهت مهلته' };
  }
  if (pending.companyId !== cid) {
    return { accepted: false, code: 'CROSS_TENANT_FORBIDDEN', error: 'غير مصرح بالرد على أمر شركة أخرى' };
  }
  if (deviceId && pending.deviceId && String(deviceId) !== pending.deviceId) {
    return { accepted: false, code: 'DEVICE_MISMATCH', error: 'معرّف الجهاز لا يطابق الجهاز المستهدف' };
  }

  if (!skipSizeCheck) {
    const serializedLen = Buffer.byteLength(JSON.stringify({ data, error }), 'utf8');
    if (serializedLen > MAX_RESULT_JSON_BYTES) {
      clearTimeout(pending.timer);
      pendingCommands.delete(cmdId);
      if (pending.needsLock) void releaseDeviceLockAsync(cid, pending.deviceId, cmdId);
      if (isRedisReady()) Promise.resolve(redisClient.del(`${REDIS_CMD_PREFIX}${cmdId}`)).catch(() => {});
      pending.reject(Object.assign(new Error('نتيجة أمر الديسكتوب تتجاوز الحد المسموح به'), { statusCode: 413 }));
      return { accepted: false, code: 'PAYLOAD_TOO_LARGE', error: 'حجم النتيجة كبير جداً' };
    }
  }

  const bucket = activeBridges.get(cid);
  const bridgeRec = bucket?.get(pending.deviceId);
  if (bridgeRec) {
    bridgeRec.lastSeenAt = Date.now();
    bridgeRec.lastSeenIso = new Date(bridgeRec.lastSeenAt).toISOString();
    if (ok && pending.kind === 'browser') {
      updateProfileState(bridgeRec, data);
    }
    void persistBridgeInRedis(bridgeRec);
  }

  clearTimeout(pending.timer);
  pendingCommands.delete(cmdId);
  if (pending.needsLock) void releaseDeviceLockAsync(cid, pending.deviceId, cmdId);
  if (isRedisReady()) Promise.resolve(redisClient.del(`${REDIS_CMD_PREFIX}${cmdId}`)).catch(() => {});

  if (ok) {
    pending.resolve({
      ok: true,
      commandId: cmdId,
      deviceId: pending.deviceId,
      data,
    });
  } else {
    pending.resolve({
      ok: false,
      commandId: cmdId,
      deviceId: pending.deviceId,
      error: String(error || 'فشل تنفيذ الأمر على الديسكتوب'),
      data,
    });
  }

  return { accepted: true, commandId: cmdId };
}

function resolveCommand(opts) {
  return resolveLocalPending(opts);
}

/** Cluster-aware result delivery: resolves locally or relays over Redis Pub/Sub to the originating worker. */
async function resolveCommandAsync({ companyId, commandId, deviceId = null, ok, data = null, error = null }) {
  const cid = String(companyId || '').trim();
  const cmdId = String(commandId || '').trim();

  if (pendingCommands.has(cmdId)) {
    return resolveLocalPending({ companyId: cid, commandId: cmdId, deviceId, ok, data, error });
  }

  ensureRedis();
  if (!isRedisReady()) {
    return { accepted: false, code: 'COMMAND_NOT_FOUND', error: 'الأمر غير موجود أو انتهت مهلته' };
  }

  const serializedLen = Buffer.byteLength(JSON.stringify({ data, error }), 'utf8');
  if (serializedLen > MAX_RESULT_JSON_BYTES) {
    return { accepted: false, code: 'PAYLOAD_TOO_LARGE', error: 'حجم النتيجة كبير جداً' };
  }

  const metaKey = `${REDIS_CMD_PREFIX}${cmdId}`;
  const rawMeta = await redisClient.get(metaKey);
  if (!rawMeta) {
    return { accepted: false, code: 'COMMAND_NOT_FOUND', error: 'الأمر غير موجود أو انتهت مهلته' };
  }
  let meta;
  try {
    meta = JSON.parse(rawMeta);
  } catch {
    return { accepted: false, code: 'COMMAND_NOT_FOUND', error: 'الأمر غير موجود أو انتهت مهلته' };
  }
  if (meta.companyId !== cid) {
    return { accepted: false, code: 'CROSS_TENANT_FORBIDDEN', error: 'غير مصرح بالرد على أمر شركة أخرى' };
  }
  if (deviceId && meta.deviceId && String(deviceId) !== meta.deviceId) {
    return { accepted: false, code: 'DEVICE_MISMATCH', error: 'معرّف الجهاز لا يطابق الجهاز المستهدف' };
  }

  await redisClient.del(metaKey).catch(() => {});
  if (meta.needsLock && meta.deviceId) {
    await releaseDeviceLockAsync(cid, meta.deviceId, cmdId);
  }
  await redisClient.publish(
    REDIS_RESULT_CHANNEL,
    JSON.stringify({
      commandId: cmdId,
      companyId: cid,
      deviceId: deviceId || meta.deviceId || null,
      ok: Boolean(ok),
      data,
      error,
    }),
  );
  return { accepted: true, commandId: cmdId, relayed: true };
}

function _setRedisClientsForTests(client, sub) {
  redisInitAttempted = true;
  attachRedis(client, sub);
}

function _resetForTests() {
  for (const pending of pendingCommands.values()) clearTimeout(pending.timer);
  pendingCommands.clear();
  activeBridges.clear();
  userPolicies.clear();
  activeDeviceLocks.clear();
  redisClient = null;
  redisSubClient = null;
  redisInitAttempted = false;
}

module.exports = {
  BRIDGE_TTL_MS,
  ALLOWED_KINDS,
  MUTATING_ACTIONS,
  VALID_MULTI_DEVICE_MODES,
  REDIS_RESULT_CHANNEL,
  registerBridge,
  registerBridgeAsync,
  unregisterBridge,
  signOutBridge,
  getBridgeStatus,
  getBridgeStatusAsync,
  getUserDesktopPolicyAsync,
  enrichBridgesWithPolicy,
  enrichBridgesWithPolicyAsync,
  computeDesktopRoutingSummary,
  updateDesktopDeviceOptionsAsync,
  setUserDesktopPolicyAsync,
  getActiveProfileUrlAsync,
  dispatchCommand,
  bridgesOfAsker,
  isForListener,
  resolveCommand,
  resolveCommandAsync,
  _setRedisClientsForTests,
  _resetForTests,
};
