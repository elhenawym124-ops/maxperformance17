/**
 * Unified realtime event bus for MaxP agents.
 * Fans out company-scoped events both to Socket.IO rooms (Web) and to live SSE subscribers (Desktop & Web).
 *
 * Cluster-safe (PM2 `instances > 1`): when Redis is configured, publishes events over Redis Pub/Sub
 * so an SSE stream connected to Worker 0 receives events dispatched on Worker 1 (critical for the
 * Desktop Execution Bridge `agent:desktop_command` frames). Falls back cleanly to in-memory only when
 * Redis is absent or in `NODE_ENV=test`.
 */
const crypto = require('crypto');
const { EventEmitter } = require('events');

const REDIS_CHANNEL = 'maxp:agent:realtime';
const INSTANCE_ID = crypto.randomBytes(6).toString('hex');

const bus = new EventEmitter();
bus.setMaxListeners(500);

let pubClient = null;
let subClient = null;
let redisInitAttempted = false;

function handleRemoteMessage(raw) {
  try {
    const parsed = JSON.parse(String(raw || ''));
    if (!parsed || parsed.origin === INSTANCE_ID) return;
    if (!parsed.companyId || !parsed.payload) return;
    bus.emit(`company:${parsed.companyId}`, parsed.payload);
  } catch {
    // ignore malformed cluster payloads
  }
}

function attachRedisClients(pub, sub) {
  pubClient = pub || null;
  subClient = sub || null;
  if (subClient && typeof subClient.subscribe === 'function') {
    subClient.subscribe(REDIS_CHANNEL).catch(() => {});
    subClient.on('message', (channel, message) => {
      if (channel === REDIS_CHANNEL) handleRemoteMessage(message);
    });
  }
}

function ensureRedisClusterBus() {
  if (redisInitAttempted || process.env.NODE_ENV === 'test') return;
  redisInitAttempted = true;
  try {
    const redisConfig = require('../config/redis');
    if (!redisConfig) return;
    const Redis = require('ioredis');
    const pub = redisConfig.url ? new Redis(redisConfig.url, redisConfig) : new Redis(redisConfig);
    const sub = pub.duplicate();
    pub.on('error', () => {});
    sub.on('error', () => {});
    attachRedisClients(pub, sub);
  } catch {
    // Single-process fallback when ioredis or config is unavailable
  }
}

function emitToSocket(companyId, eventName, payload) {
  try {
    const socketService = require('./socketService');
    if (typeof socketService.emitToCompany === 'function') {
      socketService.emitToCompany(companyId, eventName, payload);
    }
  } catch (err) {
    console.warn(`[AgentRealtime] Socket emit skipped (${eventName}):`, err.message);
  }
}

/** Publishes an agent lifecycle event to every listener for `companyId` across all PM2 workers. */
function publish(companyId, type, data = {}) {
  if (!companyId || !type) return;
  ensureRedisClusterBus();
  const cid = String(companyId);
  const payload = {
    type,
    companyId: cid,
    timestamp: new Date().toISOString(),
    ...data,
  };
  // A desktop command says what to open and type on one person's computer: it is not for the company's web pages.
  if (type !== 'agent:desktop_command') emitToSocket(cid, type, payload);
  bus.emit(`company:${cid}`, payload);

  if (pubClient && typeof pubClient.publish === 'function') {
    const envelope = JSON.stringify({ origin: INSTANCE_ID, companyId: cid, payload });
    Promise.resolve(pubClient.publish(REDIS_CHANNEL, envelope)).catch(() => {});
  }
}

/** Subscribes an SSE response to one or more verified company IDs. Returns an unsubscribe fn. */
function subscribeCompanies(companyIds, onEvent) {
  ensureRedisClusterBus();
  const unique = [...new Set((companyIds || []).map(String).filter(Boolean))];
  for (const id of unique) {
    bus.on(`company:${id}`, onEvent);
  }
  return () => {
    for (const id of unique) {
      bus.off(`company:${id}`, onEvent);
    }
  };
}

function _setRedisClientsForTests(pub, sub) {
  redisInitAttempted = true;
  attachRedisClients(pub, sub);
}

function _resetForTests() {
  pubClient = null;
  subClient = null;
  redisInitAttempted = false;
  bus.removeAllListeners();
}

module.exports = {
  REDIS_CHANNEL,
  publish,
  subscribeCompanies,
  emitApprovalCreated: (companyId, data) => publish(companyId, 'agent:approval_created', data),
  emitApprovalDecided: (companyId, data) => publish(companyId, 'agent:approval_decided', data),
  emitKnowledgeQuestionCreated: (companyId, data) => publish(companyId, 'agent:knowledge_question_created', data),
  emitScheduleRunFinished: (companyId, data) => publish(companyId, 'agent:schedule_run_finished', data),
  emitCompetitorDiffDetected: (companyId, data) => publish(companyId, 'agent:competitor_diff_detected', data),
  emitReportCreated: (companyId, data) => publish(companyId, 'agent:report_created', data),
  emitDesktopCommand: (companyId, data) => publish(companyId, 'agent:desktop_command', data),
  _setRedisClientsForTests,
  _resetForTests,
};
