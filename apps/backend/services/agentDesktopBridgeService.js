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

const REDIS_BRIDGE_PREFIX = 'maxp:desktop:bridges:';
const REDIS_CMD_PREFIX = 'maxp:desktop:cmd:';
const REDIS_RESULT_CHANNEL = 'maxp:desktop:cmd_result';

/** Map<companyId, Map<deviceId, BridgeRecord>> */
const activeBridges = new Map();
/** Map<commandId, PendingCommand> */
const pendingCommands = new Map();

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
  userId = null,
  appVersion = null,
  platform = null,
  capabilities = ['browser', 'local_mcp', 'workspace'],
  localMcpServers = [],
  browserProfiles = [],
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
    userId: userId ? String(userId) : null,
    appVersion: appVersion ? String(appVersion).slice(0, 40) : null,
    platform: platform ? String(platform).slice(0, 40) : null,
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

function registerBridge(opts) {
  const record = buildBridgeRecord(opts);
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
  const record = registerBridge(opts);
  await persistBridgeInRedis(record);
  return record;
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

  const executeWithBridges = (alive, shouldMirrorRedis) => {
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

    const selected = targetDeviceId
      ? own.find((b) => b.deviceId === String(targetDeviceId))
      : own[0];

    if (!selected) {
      return Promise.reject(
        Object.assign(new Error('الجهاز المحدد غير متصل حالياً'), { statusCode: 404, code: 'DESKTOP_DEVICE_OFFLINE' }),
      );
    }

    const commandId = `dcmd_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const boundedTimeout = Math.max(2_000, Math.min(Number(timeoutMs) || DEFAULT_COMMAND_TIMEOUT_MS, MAX_COMMAND_TIMEOUT_MS));

    const startPending = () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingCommands.delete(commandId);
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
      return startPending();
    }

    const metaKey = `${REDIS_CMD_PREFIX}${commandId}`;
    const metaPayload = JSON.stringify({ companyId: cid, deviceId: selected.deviceId, createdAt: Date.now() });
    return Promise.resolve(redisClient.set(metaKey, metaPayload, 'PX', boundedTimeout + 5_000))
      .catch(() => {})
      .then(() => startPending());
  };

  ensureRedis();
  if (!isRedisReady()) {
    const aliveLocal = pruneStaleBridges(cid).filter((b) => !b.signedOut);
    aliveLocal.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
    return executeWithBridges(aliveLocal, false);
  }

  return listAliveBridgesCluster(cid).then((alive) => executeWithBridges(alive, true));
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
  redisClient = null;
  redisSubClient = null;
  redisInitAttempted = false;
}

module.exports = {
  BRIDGE_TTL_MS,
  ALLOWED_KINDS,
  REDIS_RESULT_CHANNEL,
  registerBridge,
  registerBridgeAsync,
  unregisterBridge,
  signOutBridge,
  getBridgeStatus,
  getBridgeStatusAsync,
  getActiveProfileUrlAsync,
  dispatchCommand,
  bridgesOfAsker,
  isForListener,
  resolveCommand,
  resolveCommandAsync,
  _setRedisClientsForTests,
  _resetForTests,
};
