/**
 * Desktop Execution Bridge Broker (Backend <-> MaxP Agent Studio Desktop).
 *
 * Allows cloud AI agents to invoke real browser automation (per-client isolated
 * Chromium profiles) and persistent local stdio MCP tools running on the
 * operator's Desktop app via the existing company-scoped SSE realtime channel.
 *
 * Security invariants:
 * - Strict tenant isolation: commands and results are verified against `companyId`.
 * - Bounded command timeouts and payload sizes (prevents hung workers / OOM).
 * - Only allowlisted command kinds (`browser`, `local_mcp`).
 */
const crypto = require('crypto');
const agentRealtimeBus = require('./agentRealtimeBus');

const BRIDGE_TTL_MS = 90_000;
const DEFAULT_COMMAND_TIMEOUT_MS = 35_000;
const MAX_COMMAND_TIMEOUT_MS = 90_000;
const MAX_RESULT_JSON_BYTES = 1_600_000; // supports compressed verification screenshots
const ALLOWED_KINDS = new Set(['browser', 'local_mcp']);

/** Map<companyId, Map<deviceId, BridgeRecord>> */
const activeBridges = new Map();
/** Map<commandId, PendingCommand> */
const pendingCommands = new Map();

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

function registerBridge({
  companyId,
  deviceId,
  userId = null,
  appVersion = null,
  platform = null,
  capabilities = ['browser', 'local_mcp'],
  localMcpServers = [],
  browserProfiles = [],
}) {
  const cid = String(companyId || '').trim();
  const did = String(deviceId || '').trim();
  if (!cid) throw Object.assign(new Error('companyId is required'), { statusCode: 400 });
  if (!did) throw Object.assign(new Error('deviceId is required'), { statusCode: 400 });

  let bucket = activeBridges.get(cid);
  if (!bucket) {
    bucket = new Map();
    activeBridges.set(cid, bucket);
  }

  const now = Date.now();
  const record = {
    companyId: cid,
    deviceId: did,
    userId: userId ? String(userId) : null,
    appVersion: appVersion ? String(appVersion).slice(0, 40) : null,
    platform: platform ? String(platform).slice(0, 40) : null,
    capabilities: Array.isArray(capabilities)
      ? capabilities.map(String).filter((c) => ALLOWED_KINDS.has(c))
      : ['browser', 'local_mcp'],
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
    lastSeenAt: now,
    lastSeenIso: new Date(now).toISOString(),
  };

  bucket.set(did, record);
  return record;
}

function unregisterBridge({ companyId, deviceId }) {
  const cid = String(companyId || '').trim();
  const did = String(deviceId || '').trim();
  const bucket = activeBridges.get(cid);
  if (!bucket) return false;
  const deleted = bucket.delete(did);
  if (bucket.size === 0) activeBridges.delete(cid);
  return deleted;
}

function getBridgeStatus(companyId) {
  const cid = String(companyId || '').trim();
  if (!cid) return { online: false, count: 0, bridges: [] };
  const alive = pruneStaleBridges(cid);
  alive.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  return {
    online: alive.length > 0,
    count: alive.length,
    bridges: alive.map(({ lastSeenAt: _ts, ...rest }) => rest),
  };
}

function dispatchCommand({
  companyId,
  kind,
  action,
  payload = {},
  targetDeviceId = null,
  timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS,
  publishFn = agentRealtimeBus.publish,
}) {
  const cid = String(companyId || '').trim();
  const normalizedKind = String(kind || '').trim().toLowerCase();
  const normalizedAction = String(action || '').trim();

  if (!cid) return Promise.reject(Object.assign(new Error('companyId is required'), { statusCode: 400 }));
  if (!ALLOWED_KINDS.has(normalizedKind)) {
    return Promise.reject(Object.assign(new Error(`Unsupported desktop command kind: ${normalizedKind}`), { statusCode: 400 }));
  }
  if (!normalizedAction) {
    return Promise.reject(Object.assign(new Error('action is required'), { statusCode: 400 }));
  }

  const alive = pruneStaleBridges(cid);
  if (alive.length === 0) {
    return Promise.reject(
      Object.assign(
        new Error('تطبيق MaxP Agent Studio على الديسكتوب غير متصل حالياً لهذه الشركة — افتحه وسجّل الدخول لتشغيل المتصفح وأدوات MCP المحلية.'),
        { statusCode: 503, code: 'DESKTOP_BRIDGE_OFFLINE' },
      ),
    );
  }

  const selected = targetDeviceId
    ? alive.find((b) => b.deviceId === String(targetDeviceId))
    : alive.sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0];

  if (!selected) {
    return Promise.reject(
      Object.assign(new Error('الجهاز المحدد غير متصل حالياً'), { statusCode: 404, code: 'DESKTOP_DEVICE_OFFLINE' }),
    );
  }

  const commandId = `dcmd_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const boundedTimeout = Math.max(2_000, Math.min(Number(timeoutMs) || DEFAULT_COMMAND_TIMEOUT_MS, MAX_COMMAND_TIMEOUT_MS));

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingCommands.delete(commandId);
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
      kind: normalizedKind,
      action: normalizedAction,
      payload: payload && typeof payload === 'object' ? payload : {},
      timeoutMs: boundedTimeout,
    });
  });
}

function resolveCommand({ companyId, commandId, deviceId = null, ok, data = null, error = null }) {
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

  const serializedLen = Buffer.byteLength(JSON.stringify({ data, error }), 'utf8');
  if (serializedLen > MAX_RESULT_JSON_BYTES) {
    clearTimeout(pending.timer);
    pendingCommands.delete(cmdId);
    pending.reject(Object.assign(new Error('نتيجة أمر الديسكتوب تتجاوز الحد المسموح به'), { statusCode: 413 }));
    return { accepted: false, code: 'PAYLOAD_TOO_LARGE', error: 'حجم النتيجة كبير جداً' };
  }

  // Touch bridge heartbeat on result delivery
  const bucket = activeBridges.get(cid);
  const bridgeRec = bucket?.get(pending.deviceId);
  if (bridgeRec) {
    bridgeRec.lastSeenAt = Date.now();
    bridgeRec.lastSeenIso = new Date(bridgeRec.lastSeenAt).toISOString();
  }

  clearTimeout(pending.timer);
  pendingCommands.delete(cmdId);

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

function _resetForTests() {
  for (const pending of pendingCommands.values()) clearTimeout(pending.timer);
  pendingCommands.clear();
  activeBridges.clear();
}

module.exports = {
  BRIDGE_TTL_MS,
  ALLOWED_KINDS,
  registerBridge,
  unregisterBridge,
  getBridgeStatus,
  dispatchCommand,
  resolveCommand,
  _resetForTests,
};
