'use strict';

/**
 * @module browserBridgeService
 * @description Multi-Browser Extension Registry, Auth, Allowlist Guard, Audit Trail,
 * and Distributed Socket.IO (/browser-bridge) Command Dispatcher.
 *
 * Security invariants:
 * - Node tokens (`mxp_brw_*`) are stored strictly as SHA-256 hashes (never plaintext).
 * - Socket connections & commands validate live `UserCompany` membership (no zombie nodes).
 * - Cross-tenant calls are rejected with 403 and logged in `BrowserCommandLog`.
 * - A browser is driven by its owner only: commands, its allowlist and its open tabs
 *   are refused to every other user of the company, admins included (they may revoke).
 * - Dispatches commands via Socket.IO `timeout().emitWithAck()` so it works across
 *   multiple workers when `@socket.io/redis-adapter` is active.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');

const NODE_TOKEN_PREFIX = 'mxp_brw_';
const NAMESPACE_PATH = '/browser-bridge';
const DEFAULT_COMMAND_TIMEOUT_MS = 25000;
const MIN_TIMEOUT_MS = 1000;
const MAX_TIMEOUT_MS = 60000;
const REDIS_BROWSER_LOCK_PREFIX = 'maxp:browser:lock:';

const VALID_BROWSER_TYPES = new Set(['chrome', 'edge', 'brave', 'opera', 'arc', 'firefox', 'chromium', 'other']);
const VALID_MULTI_DEVICE_MODES = new Set(['multi', 'exclusive']);

function normalizeMultiDeviceMode(mode) {
  const clean = String(mode || '').trim().toLowerCase();
  return VALID_MULTI_DEVICE_MODES.has(clean) ? clean : 'multi';
}

function normalizeDeviceName(raw) {
  if (raw === undefined || raw === null) return null;
  const clean = String(raw).trim().slice(0, 80);
  return clean || null;
}

const DEFAULT_CAPABILITIES = Object.freeze([
  'tabs',
  'dom_read',
  'dom_act',
  'screenshot',
  'side_panel',
]);

const ACTION_TIERS = Object.freeze({
  // Tier 0: Read-only
  ping: 0,
  list_tabs: 0,
  read_page: 0,
  extract_table: 0,
  screenshot: 0,
  // Tier 1: Reversible navigation / UI
  open_tab: 1,
  focus_tab: 1,
  close_tab: 1,
  scroll_page: 1,
  wait_for_selector: 1,
  // Tier 2: State-changing / external side-effect
  fill_input: 2,
  click_element: 2,
  fill_and_click: 2,
  submit_form: 2,
  select_option: 2,
});

const BLOCKED_URL_SCHEMES = new Set([
  'chrome:',
  'chrome-extension:',
  'edge:',
  'moz-extension:',
  'about:',
  'file:',
  'javascript:',
  'data:',
  'view-source:',
]);

class BrowserBridgeError extends Error {
  constructor(message, statusCode = 400, code = 'BROWSER_BRIDGE_ERROR') {
    super(message);
    this.name = 'BrowserBridgeError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

// A paired extension connects from chrome-extension://<id> (Chrome, Edge, Brave) or moz-extension://<id>.
function isBrowserExtensionOrigin(origin) {
  return /^(chrome|moz)-extension:\/\/[a-z0-9-]+$/i.test(String(origin || ''));
}

function generateNodeToken() {
  const random = crypto.randomBytes(32).toString('hex');
  const rawToken = `${NODE_TOKEN_PREFIX}${random}`;
  return {
    rawToken,
    tokenHash: hashNodeToken(rawToken),
    tokenPrefix: rawToken.slice(0, 16),
  };
}

function hashNodeToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '').trim()).digest('hex');
}

function isBrowserNodeToken(token) {
  return typeof token === 'string' && token.trim().startsWith(NODE_TOKEN_PREFIX);
}

function normalizeDomainPattern(raw) {
  let value = String(raw || '').trim().toLowerCase();
  if (!value) return null;
  if (value === '*' || value === '<all_urls>') return null; // Refuse wildcard-all allowlist
  if (/^[a-z]+:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      value = parsed.hostname.toLowerCase();
      if (parsed.port && (value === 'localhost' || value === '127.0.0.1')) {
        value = `${value}:${parsed.port}`;
      }
    } catch {
      return null;
    }
  } else {
    value = value.split('/')[0];
  }
  value = value.replace(/^\.+/, '');
  if (!value || value === '*') return null;
  if (!/^(\*\.)?[a-z0-9.-]+(:\d+)?$/.test(value)) return null;
  return value;
}

function sanitizeAllowedDomains(domains) {
  if (!Array.isArray(domains)) return [];
  const normalized = domains.map(normalizeDomainPattern).filter(Boolean);
  return [...new Set(normalized)].slice(0, 100);
}

function isUrlAllowedForDomains(targetUrl, allowedDomains) {
  if (!targetUrl || typeof targetUrl !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return false;
  }

  if (BLOCKED_URL_SCHEMES.has(parsed.protocol.toLowerCase())) {
    return false;
  }
  if (!['http:', 'https:'].includes(parsed.protocol.toLowerCase())) {
    return false;
  }

  const list = sanitizeAllowedDomains(allowedDomains);
  if (list.length === 0) return false;

  const host = parsed.hostname.toLowerCase();
  const hostWithPort = parsed.port ? `${host}:${parsed.port}` : host;

  return list.some((pattern) => {
    if (pattern.startsWith('*.')) {
      const base = pattern.slice(2);
      return host === base || host.endsWith(`.${base}`);
    }
    if (pattern.includes(':')) {
      return hostWithPort === pattern;
    }
    return host === pattern || host === `www.${pattern}`;
  });
}

function summarizeAllowedTabs(tabs, allowedDomains) {
  if (!Array.isArray(tabs)) return undefined;
  return tabs
    .filter((t) => isUrlAllowedForDomains(String(t?.url || ''), allowedDomains))
    .slice(0, 50)
    .map((t) => ({
      id: t.id,
      title: String(t.title || '').slice(0, 140),
      url: String(t.url || '').slice(0, 500),
      active: Boolean(t.active),
    }));
}

function sanitizeNode(node, { isSocketConnected = null, isBusy = false } = {}) {
  if (!node) return null;
  const { tokenHash, ...rest } = node;
  const effectiveStatus =
    rest.status === 'REVOKED'
      ? 'REVOKED'
      : isSocketConnected === true
        ? 'ONLINE'
        : isSocketConnected === false
          ? 'OFFLINE'
          : rest.status;
  return {
    ...rest,
    status: effectiveStatus,
    deviceName: rest.deviceName || null,
    isDefault: Boolean(rest.isDefault),
    remoteControlEnabled: rest.remoteControlEnabled !== false,
    multiDeviceMode: normalizeMultiDeviceMode(rest.multiDeviceMode),
    isBusy: Boolean(isBusy),
    allowedDomains: Array.isArray(rest.allowedDomains) ? rest.allowedDomains : [],
    capabilities: Array.isArray(rest.capabilities) ? rest.capabilities : [],
    activeTabsSummary: Array.isArray(rest.activeTabsSummary) ? rest.activeTabsSummary : [],
  };
}

function computeRoutingSummary(nodes, { preferredDeviceName = null } = {}) {
  const list = Array.isArray(nodes) ? nodes : [];
  const online = list.filter((n) => n.status === 'ONLINE');
  const remoteOnline = online.filter((n) => n.remoteControlEnabled !== false);
  const defaultNode =
    remoteOnline.find((n) => n.isDefault) ||
    list.find((n) => n.status !== 'REVOKED' && n.isDefault) ||
    null;
  const targetDevice = normalizeDeviceName(preferredDeviceName)?.toLowerCase() || null;
  const sameDeviceNode = targetDevice
    ? remoteOnline.find((n) => String(n.deviceName || '').trim().toLowerCase() === targetDevice) || null
    : null;
  const policyNode = list.find((n) => n.status !== 'REVOKED') || null;
  const multiDeviceMode = normalizeMultiDeviceMode(policyNode?.multiDeviceMode);
  const needsDisambiguation = remoteOnline.length > 1 && !sameDeviceNode && !defaultNode;

  return {
    onlineCount: online.length,
    remoteEnabledOnlineCount: remoteOnline.length,
    defaultNodeId: defaultNode?.id || null,
    sameDeviceNodeId: sameDeviceNode?.id || null,
    multiDeviceMode,
    needsDisambiguation,
  };
}

class BrowserBridgeService {
  constructor() {
    this._io = null;
    this._namespace = null;
    this._prismaOverride = null;
    this._activeNodeLocks = new Map();
    this._redisClient = null;
    this._redisInitAttempted = false;
  }

  setRedisClient(client) {
    this._redisInitAttempted = true;
    this._redisClient = client || null;
  }

  _getRedisClient() {
    if (!this._redisInitAttempted && process.env.NODE_ENV !== 'test') {
      this._redisInitAttempted = true;
      try {
        const redisConfig = require('../config/redis');
        if (redisConfig) {
          const Redis = require('ioredis');
          const client = redisConfig.url ? new Redis(redisConfig.url, redisConfig) : new Redis(redisConfig);
          client.on('error', () => {});
          this._redisClient = client;
        }
      } catch {
        this._redisClient = null;
      }
    }
    if (!this._redisClient) return null;
    if (typeof this._redisClient.status === 'string' && this._redisClient.status !== 'ready') return null;
    return this._redisClient;
  }

  _getActiveLock(nodeId) {
    const lock = this._activeNodeLocks.get(nodeId);
    if (!lock) return null;
    if (Date.now() > lock.expiresAt) {
      this._activeNodeLocks.delete(nodeId);
      return null;
    }
    return lock;
  }

  _acquireNodeLock(nodeId, commandId, actionType, ttlMs) {
    const existing = this._getActiveLock(nodeId);
    if (existing) return { ok: false, holder: existing };
    const now = Date.now();
    this._activeNodeLocks.set(nodeId, {
      commandId,
      actionType,
      startedAt: now,
      expiresAt: now + Math.max(Number(ttlMs) || DEFAULT_COMMAND_TIMEOUT_MS, MIN_TIMEOUT_MS),
    });
    return { ok: true };
  }

  _releaseNodeLock(nodeId, commandId) {
    const current = this._activeNodeLocks.get(nodeId);
    if (current && current.commandId === commandId) {
      this._activeNodeLocks.delete(nodeId);
    }
  }

  async _acquireNodeLockAsync(nodeId, commandId, actionType, ttlMs) {
    const localAttempt = this._acquireNodeLock(nodeId, commandId, actionType, ttlMs);
    if (!localAttempt.ok) return localAttempt;

    const redis = this._getRedisClient();
    if (!redis || typeof redis.set !== 'function') return { ok: true };

    const key = `${REDIS_BROWSER_LOCK_PREFIX}${nodeId}`;
    const payload = JSON.stringify({ commandId, actionType, startedAt: Date.now() });
    const boundedTtl = Math.max(Number(ttlMs) || DEFAULT_COMMAND_TIMEOUT_MS, MIN_TIMEOUT_MS);
    try {
      const res = await redis.set(key, payload, 'PX', boundedTtl, 'NX');
      if (res === null || res === false) {
        this._releaseNodeLock(nodeId, commandId);
        let holder = { commandId: 'remote', actionType: 'busy', startedAt: Date.now() };
        try {
          const raw = typeof redis.get === 'function' ? await redis.get(key) : null;
          if (raw) holder = JSON.parse(raw);
        } catch {
          // ignore
        }
        return { ok: false, holder };
      }
    } catch {
      // keep local lock fallback
    }
    return { ok: true };
  }

  async _releaseNodeLockAsync(nodeId, commandId) {
    this._releaseNodeLock(nodeId, commandId);
    const redis = this._getRedisClient();
    if (!redis) return;
    const key = `${REDIS_BROWSER_LOCK_PREFIX}${nodeId}`;
    try {
      if (typeof redis.eval === 'function') {
        const script =
          "local v = redis.call('get', KEYS[1]); if v and string.find(v, ARGV[1], 1, true) then return redis.call('del', KEYS[1]) else return 0 end";
        await redis.eval(script, 1, key, `"commandId":"${String(commandId)}"`);
        return;
      }
      if (typeof redis.get === 'function' && typeof redis.del === 'function') {
        const raw = await redis.get(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.commandId === commandId) await redis.del(key);
        }
      }
    } catch {
      // non-fatal
    }
  }

  async _isNodeBusyAsync(nodeId) {
    if (this._getActiveLock(nodeId)) return true;
    const redis = this._getRedisClient();
    if (!redis || typeof redis.get !== 'function') return false;
    try {
      return Boolean(await redis.get(`${REDIS_BROWSER_LOCK_PREFIX}${nodeId}`));
    } catch {
      return false;
    }
  }

  _emitPolicyUpdate(node, extra = {}) {
    const nsp = this.getNamespace();
    if (!nsp || typeof nsp.to !== 'function' || !node?.id) return;
    nsp.to(`browser_node:${node.id}`).emit('browser:policy_updated', {
      allowedDomains: Array.isArray(node.allowedDomains) ? node.allowedDomains : [],
      capabilities: Array.isArray(node.capabilities) ? node.capabilities : [],
      label: node.label,
      deviceName: node.deviceName || null,
      isDefault: Boolean(node.isDefault),
      remoteControlEnabled: node.remoteControlEnabled !== false,
      multiDeviceMode: normalizeMultiDeviceMode(node.multiDeviceMode),
      ...extra,
    });
  }

  async _enforceExclusiveMode({ companyId, userId, activeNodeId }) {
    if (!companyId || !userId || !activeNodeId) return;
    const siblings = await this._prisma().browserNode.findMany({
      where: { companyId, userId, status: { not: 'REVOKED' } },
    });
    for (const sibling of siblings) {
      if (sibling.id === activeNodeId) continue;
      if (sibling.remoteControlEnabled !== false || normalizeMultiDeviceMode(sibling.multiDeviceMode) !== 'exclusive') {
        const updated = await this._prisma().browserNode.update({
          where: { id: sibling.id },
          data: { remoteControlEnabled: false, multiDeviceMode: 'exclusive' },
        });
        this._emitPolicyUpdate(updated, { pausedReason: 'EXCLUSIVE_OTHER_DEVICE_ACTIVE' });
      }
    }
  }

  async _clearOtherDefaults({ companyId, userId, keepNodeId }) {
    if (!companyId || !userId) return;
    const siblings = await this._prisma().browserNode.findMany({
      where: { companyId, userId, status: { not: 'REVOKED' } },
    });
    for (const sibling of siblings) {
      if (sibling.id === keepNodeId || !sibling.isDefault) continue;
      const updated = await this._prisma().browserNode.update({
        where: { id: sibling.id },
        data: { isDefault: false },
      });
      this._emitPolicyUpdate(updated);
    }
  }

  setPrisma(prismaClient) {
    this._prismaOverride = prismaClient;
  }

  _prisma() {
    return this._prismaOverride || getSharedPrismaClient();
  }

  getNamespace() {
    if (this._namespace) return this._namespace;
    if (this._io) {
      this._namespace = this._io.of(NAMESPACE_PATH);
      return this._namespace;
    }
    try {
      const socketService = require('./socketService');
      const io = socketService.getIO();
      if (io && typeof io.of === 'function') {
        return io.of(NAMESPACE_PATH);
      }
    } catch {
      // ignore if socketService not initialized
    }
    return null;
  }

  async verifyActiveMembership(userId, companyId) {
    const prisma = this._prisma();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, companyId: true, isActive: true },
    });
    if (!user || user.isActive === false) {
      return { ok: false, reason: 'USER_INACTIVE' };
    }
    if (String(user.role || '').toUpperCase() === 'SUPER_ADMIN') {
      return { ok: true, user };
    }

    const membership = await prisma.userCompany.findUnique({
      where: {
        userId_companyId: { userId, companyId },
      },
      select: { isActive: true, role: true },
    });

    if (membership && membership.isActive) {
      return { ok: true, user, membership };
    }

    // Legacy fallback matching socketService.js: zero active userCompany records + primary company
    const activeMembershipCount = await prisma.userCompany.count({
      where: { userId, isActive: true },
    });
    if (activeMembershipCount === 0 && user.companyId === companyId) {
      return { ok: true, user, legacy: true };
    }

    return { ok: false, reason: 'MEMBERSHIP_REVOKED' };
  }

  attachSocketNamespace(io) {
    if (!io || typeof io.of !== 'function') return null;
    this._io = io;
    const nsp = io.of(NAMESPACE_PATH);
    this._namespace = nsp;

    nsp.use(async (socket, next) => {
      try {
        const rawToken = socket.handshake.auth?.nodeToken || socket.handshake.auth?.token;

        if (!isBrowserNodeToken(rawToken)) {
          return next(new Error('INVALID_BROWSER_NODE_TOKEN'));
        }

        const tokenHash = hashNodeToken(rawToken);
        const node = await this._prisma().browserNode.findUnique({
          where: { tokenHash },
        });

        if (!node) {
          return next(new Error('BROWSER_NODE_NOT_FOUND'));
        }
        if (node.status === 'REVOKED' || node.revokedAt) {
          return next(new Error('BROWSER_NODE_REVOKED'));
        }

        const membership = await this.verifyActiveMembership(node.userId, node.companyId);
        if (!membership.ok) {
          return next(new Error(membership.reason || 'MEMBERSHIP_REVOKED'));
        }

        socket.browserNode = {
          id: node.id,
          companyId: node.companyId,
          userId: node.userId,
          label: node.label,
        };
        return next();
      } catch (error) {
        console.error('❌ [BROWSER-BRIDGE-AUTH] Failed:', error.message);
        return next(new Error('BROWSER_BRIDGE_AUTH_FAILED'));
      }
    });

    nsp.on('connection', async (socket) => {
      const nodeInfo = socket.browserNode;
      if (!nodeInfo) {
        socket.disconnect(true);
        return;
      }

      const nodeRoom = `browser_node:${nodeInfo.id}`;
      const companyRoom = `company_browsers:${nodeInfo.companyId}`;
      socket.join(nodeRoom);
      socket.join(companyRoom);

      // Single Active Socket per Node: prevent duplicate execution if a Chrome profile/token is cloned
      try {
        const existingSockets = await nsp.in(nodeRoom).fetchSockets();
        for (const oldSock of existingSockets) {
          if (oldSock.id !== socket.id) {
            oldSock.emit('browser:session_replaced', {
              nodeId: nodeInfo.id,
              reason: 'REPLACED_BY_NEW_CONNECTION',
            });
            oldSock.disconnect(true);
          }
        }
      } catch (err) {
        console.warn('⚠️ [BROWSER-BRIDGE] Failed to evict duplicate socket:', err.message);
      }

      const extensionVersion = socket.handshake.auth?.extensionVersion || null;
      const incomingDeviceName = normalizeDeviceName(socket.handshake.auth?.deviceName);
      try {
        const connectedNode = await this._prisma().browserNode.update({
          where: { id: nodeInfo.id },
          data: {
            status: 'ONLINE',
            lastSeenAt: new Date(),
            ...(extensionVersion ? { extensionVersion: String(extensionVersion).slice(0, 32) } : {}),
            ...(incomingDeviceName ? { deviceName: incomingDeviceName } : {}),
          },
        });
        if (
          connectedNode &&
          normalizeMultiDeviceMode(connectedNode.multiDeviceMode) === 'exclusive' &&
          connectedNode.remoteControlEnabled !== false
        ) {
          await this._enforceExclusiveMode({
            companyId: nodeInfo.companyId,
            userId: nodeInfo.userId,
            activeNodeId: nodeInfo.id,
          });
        }
        if (connectedNode) {
          socket.emit('browser:policy_updated', {
            allowedDomains: Array.isArray(connectedNode.allowedDomains) ? connectedNode.allowedDomains : [],
            capabilities: Array.isArray(connectedNode.capabilities) ? connectedNode.capabilities : [],
            label: connectedNode.label,
            deviceName: connectedNode.deviceName || null,
            isDefault: Boolean(connectedNode.isDefault),
            remoteControlEnabled: connectedNode.remoteControlEnabled !== false,
            multiDeviceMode: normalizeMultiDeviceMode(connectedNode.multiDeviceMode),
          });
        }
      } catch (err) {
        console.warn('⚠️ [BROWSER-BRIDGE] Failed to mark ONLINE:', err.message);
      }

      socket.on('browser:heartbeat', async (payload = {}, ack) => {
        try {
          const current = await this._prisma().browserNode.findUnique({
            where: { id: nodeInfo.id },
            select: { status: true, revokedAt: true, userId: true, companyId: true, allowedDomains: true },
          });
          if (!current || current.status === 'REVOKED' || current.revokedAt) {
            if (typeof ack === 'function') ack({ ok: false, errorCode: 'NODE_REVOKED' });
            socket.disconnect(true);
            return;
          }

          const membership = await this.verifyActiveMembership(current.userId, current.companyId);
          if (!membership.ok) {
            await this._prisma().browserNode.update({
              where: { id: nodeInfo.id },
              data: { status: 'OFFLINE' },
            });
            if (typeof ack === 'function') ack({ ok: false, errorCode: 'MEMBERSHIP_REVOKED' });
            socket.disconnect(true);
            return;
          }

          const tabsSummary = summarizeAllowedTabs(payload.tabs, current.allowedDomains);

          await this._prisma().browserNode.update({
            where: { id: nodeInfo.id },
            data: {
              status: 'ONLINE',
              lastSeenAt: new Date(),
              ...(tabsSummary !== undefined ? { activeTabsSummary: tabsSummary } : {}),
            },
          });

          if (typeof ack === 'function') {
            ack({ ok: true, serverTime: new Date().toISOString() });
          }
        } catch (err) {
          if (typeof ack === 'function') {
            ack({ ok: false, errorCode: 'HEARTBEAT_FAILED', message: err.message });
          }
        }
      });

      socket.on('browser:tabs_update', async (payload = {}) => {
        if (!Array.isArray(payload.tabs)) return;
        try {
          const current = await this._prisma().browserNode.findUnique({
            where: { id: nodeInfo.id },
            select: { allowedDomains: true },
          });
          const tabsSummary = summarizeAllowedTabs(payload.tabs, current?.allowedDomains);
          await this._prisma().browserNode.update({
            where: { id: nodeInfo.id },
            data: {
              activeTabsSummary: tabsSummary,
              lastSeenAt: new Date(),
            },
          });
        } catch {
          // non-fatal
        }
      });

      socket.on('disconnect', async () => {
        try {
          const remaining = await nsp.in(nodeRoom).fetchSockets();
          if (remaining.length === 0) {
            await this._prisma().browserNode.updateMany({
              where: { id: nodeInfo.id, status: { not: 'REVOKED' } },
              data: { status: 'OFFLINE', lastSeenAt: new Date() },
            });
          }
        } catch {
          // non-fatal
        }
      });
    });

    console.log('✅ [BROWSER-BRIDGE] Socket.IO namespace /browser-bridge initialized');
    return nsp;
  }

  async pairBrowserNode({
    companyId,
    userId,
    label,
    deviceName = null,
    browserType = 'chrome',
    extensionVersion = null,
    allowedDomains = [],
    capabilities = DEFAULT_CAPABILITIES,
    isDefault = undefined,
    remoteControlEnabled = true,
    multiDeviceMode = undefined,
  }) {
    if (!companyId || !userId) {
      throw new BrowserBridgeError('companyId and userId are required', 400, 'INVALID_PAIR_REQUEST');
    }
    const cleanLabel = String(label || '').trim().slice(0, 80) || `${browserType} Browser`;
    const cleanDeviceName = normalizeDeviceName(deviceName);
    const cleanType = VALID_BROWSER_TYPES.has(String(browserType || '').toLowerCase())
      ? String(browserType).toLowerCase()
      : 'other';

    const existingNodes = await this._prisma().browserNode.findMany({
      where: { companyId, userId, status: { not: 'REVOKED' } },
    });
    const inheritedMode = existingNodes.length > 0
      ? normalizeMultiDeviceMode(existingNodes[0].multiDeviceMode)
      : 'multi';
    const effectiveMode = multiDeviceMode !== undefined
      ? normalizeMultiDeviceMode(multiDeviceMode)
      : inheritedMode;
    const effectiveDefault =
      typeof isDefault === 'boolean' ? isDefault : existingNodes.length === 0;
    const effectiveRemoteEnabled = remoteControlEnabled !== false;

    const { rawToken, tokenHash, tokenPrefix } = generateNodeToken();
    const sanitizedDomains = sanitizeAllowedDomains(allowedDomains);
    const sanitizedCaps = Array.isArray(capabilities)
      ? [...new Set(capabilities.map((c) => String(c || '').trim()).filter(Boolean))].slice(0, 20)
      : [...DEFAULT_CAPABILITIES];

    const created = await this._prisma().browserNode.create({
      data: {
        companyId,
        userId,
        label: cleanLabel,
        deviceName: cleanDeviceName,
        browserType: cleanType,
        extensionVersion: extensionVersion ? String(extensionVersion).slice(0, 32) : null,
        tokenHash,
        tokenPrefix,
        status: 'OFFLINE',
        isDefault: effectiveDefault,
        remoteControlEnabled: effectiveRemoteEnabled,
        multiDeviceMode: effectiveMode,
        allowedDomains: sanitizedDomains,
        capabilities: sanitizedCaps,
      },
    });

    if (effectiveDefault) {
      await this._clearOtherDefaults({ companyId, userId, keepNodeId: created.id });
    }
    if (multiDeviceMode !== undefined) {
      for (const sibling of existingNodes) {
        if (normalizeMultiDeviceMode(sibling.multiDeviceMode) !== effectiveMode) {
          const synced = await this._prisma().browserNode.update({
            where: { id: sibling.id },
            data: { multiDeviceMode: effectiveMode },
          });
          this._emitPolicyUpdate(synced);
        }
      }
    }
    if (effectiveMode === 'exclusive' && effectiveRemoteEnabled) {
      await this._enforceExclusiveMode({ companyId, userId, activeNodeId: created.id });
    }

    return {
      node: sanitizeNode(created),
      nodeToken: rawToken, // Returned once on pairing
    };
  }

  async _getLiveConnectedNodeIds(nodeIds) {
    const nsp = this.getNamespace();
    if (!nsp || typeof nsp.in !== 'function' || !nodeIds.length) {
      return null;
    }
    const connected = new Set();
    for (const id of nodeIds) {
      try {
        const sockets = await nsp.in(`browser_node:${id}`).fetchSockets();
        if (sockets.length > 0) connected.add(id);
      } catch {
        return null;
      }
    }
    return connected;
  }

  async listBrowserNodes({
    companyId,
    userId = null,
    role = null,
    includeRevoked = false,
    onlyMine = false,
  }) {
    if (!companyId) {
      throw new BrowserBridgeError('companyId is required', 400, 'COMPANY_ID_REQUIRED');
    }
    const isAdmin = ['SUPER_ADMIN', 'OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER'].includes(
      String(role || '').toUpperCase()
    );

    const where = {
      companyId,
      ...(includeRevoked ? {} : { status: { not: 'REVOKED' } }),
      ...(onlyMine || !isAdmin ? { userId: userId || '__no_user__' } : {}),
    };

    const nodes = await this._prisma().browserNode.findMany({
      where,
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
    });

    const liveSet = await this._getLiveConnectedNodeIds(nodes.map((n) => n.id));
    const sanitized = await Promise.all(
      nodes.map(async (n) => {
        const clean = sanitizeNode(n, {
          isSocketConnected: liveSet ? liveSet.has(n.id) : null,
          isBusy: await this._isNodeBusyAsync(n.id),
        });
        return n.userId === userId ? clean : { ...clean, activeTabsSummary: [] };
      })
    );

    const statusRank = { ONLINE: 0, OFFLINE: 1, REVOKED: 2 };
    sanitized.sort((a, b) => {
      const sDiff = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
      if (sDiff !== 0) return sDiff;
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      if (a.remoteControlEnabled !== b.remoteControlEnabled) return a.remoteControlEnabled ? -1 : 1;
      return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
    });

    return sanitized;
  }

  async updateBrowserNode({
    companyId,
    userId,
    nodeId,
    label,
    deviceName,
    allowedDomains,
    capabilities,
    isDefault,
    remoteControlEnabled,
    multiDeviceMode,
  }) {
    const existing = await this._prisma().browserNode.findUnique({ where: { id: nodeId } });
    if (!existing) {
      throw new BrowserBridgeError('Browser node not found', 404, 'NODE_NOT_FOUND');
    }
    if (existing.companyId !== companyId) {
      throw new BrowserBridgeError('Access denied to browser node', 403, 'CROSS_TENANT_FORBIDDEN');
    }
    if (!userId || existing.userId !== userId) {
      throw new BrowserBridgeError('Only the node owner may update this node', 403, 'NOT_NODE_OWNER');
    }
    if (existing.status === 'REVOKED') {
      throw new BrowserBridgeError('Cannot update a revoked browser node', 410, 'NODE_REVOKED');
    }

    const data = {};
    if (label !== undefined) {
      const clean = String(label || '').trim().slice(0, 80);
      if (clean) data.label = clean;
    }
    if (deviceName !== undefined) {
      data.deviceName = normalizeDeviceName(deviceName);
    }
    if (allowedDomains !== undefined) {
      data.allowedDomains = sanitizeAllowedDomains(allowedDomains);
    }
    if (capabilities !== undefined && Array.isArray(capabilities)) {
      data.capabilities = [...new Set(capabilities.map((c) => String(c || '').trim()).filter(Boolean))].slice(0, 20);
    }
    if (typeof isDefault === 'boolean') {
      data.isDefault = isDefault;
    }
    if (typeof remoteControlEnabled === 'boolean') {
      data.remoteControlEnabled = remoteControlEnabled;
    }
    if (multiDeviceMode !== undefined) {
      data.multiDeviceMode = normalizeMultiDeviceMode(multiDeviceMode);
    }

    const updated = await this._prisma().browserNode.update({
      where: { id: nodeId },
      data,
    });

    if (isDefault === true) {
      await this._clearOtherDefaults({ companyId: existing.companyId, userId: existing.userId, keepNodeId: nodeId });
    }

    const effectiveMode = normalizeMultiDeviceMode(updated.multiDeviceMode);
    if (multiDeviceMode !== undefined) {
      const siblings = await this._prisma().browserNode.findMany({
        where: { companyId: existing.companyId, userId: existing.userId, status: { not: 'REVOKED' } },
      });
      for (const sibling of siblings) {
        if (sibling.id === nodeId) continue;
        if (normalizeMultiDeviceMode(sibling.multiDeviceMode) !== effectiveMode) {
          const synced = await this._prisma().browserNode.update({
            where: { id: sibling.id },
            data: { multiDeviceMode: effectiveMode },
          });
          this._emitPolicyUpdate(synced);
        }
      }
    }

    if (effectiveMode === 'exclusive' && updated.remoteControlEnabled !== false) {
      await this._enforceExclusiveMode({ companyId: existing.companyId, userId: existing.userId, activeNodeId: nodeId });
    }

    this._emitPolicyUpdate(updated);
    const liveSet = await this._getLiveConnectedNodeIds([nodeId]);
    return sanitizeNode(updated, {
      isSocketConnected: liveSet ? liveSet.has(nodeId) : null,
      isBusy: Boolean(this._getActiveLock(nodeId)),
    });
  }

  async setUserMultiDevicePolicy({ companyId, userId, multiDeviceMode, activeNodeId = null }) {
    if (!companyId || !userId) {
      throw new BrowserBridgeError('companyId and userId are required', 400, 'INVALID_POLICY_REQUEST');
    }
    const cleanMode = normalizeMultiDeviceMode(multiDeviceMode);
    const nodes = await this._prisma().browserNode.findMany({
      where: { companyId, userId, status: { not: 'REVOKED' } },
    });
    if (nodes.length === 0) {
      return { multiDeviceMode: cleanMode, activeNodeId: null, nodes: [] };
    }

    const liveSet = await this._getLiveConnectedNodeIds(nodes.map((n) => n.id));
    let resolvedActiveId = null;
    if (cleanMode === 'exclusive') {
      const preferred = activeNodeId && nodes.find((n) => n.id === activeNodeId);
      const onlineDefault = nodes.find((n) => (liveSet ? liveSet.has(n.id) : n.status === 'ONLINE') && n.isDefault);
      const firstOnline = nodes.find((n) => (liveSet ? liveSet.has(n.id) : n.status === 'ONLINE'));
      const firstDefault = nodes.find((n) => n.isDefault);
      resolvedActiveId = (preferred || onlineDefault || firstOnline || firstDefault || nodes[0]).id;
    }

    for (const node of nodes) {
      const patch = { multiDeviceMode: cleanMode };
      if (cleanMode === 'exclusive') {
        patch.remoteControlEnabled = node.id === resolvedActiveId;
      } else {
        patch.remoteControlEnabled = true;
      }
      const updated = await this._prisma().browserNode.update({
        where: { id: node.id },
        data: patch,
      });
      this._emitPolicyUpdate(
        updated,
        cleanMode === 'exclusive' && node.id !== resolvedActiveId
          ? { pausedReason: 'EXCLUSIVE_OTHER_DEVICE_ACTIVE' }
          : {}
      );
    }

    const refreshed = await this.listBrowserNodes({
      companyId,
      userId,
      onlyMine: true,
      includeRevoked: false,
    });
    return {
      multiDeviceMode: cleanMode,
      activeNodeId: resolvedActiveId,
      nodes: refreshed,
    };
  }

  async revokeBrowserNode({ companyId, userId, role, nodeId }) {
    const existing = await this._prisma().browserNode.findUnique({ where: { id: nodeId } });
    if (!existing) {
      throw new BrowserBridgeError('Browser node not found', 404, 'NODE_NOT_FOUND');
    }
    if (existing.companyId !== companyId) {
      throw new BrowserBridgeError('Access denied to browser node', 403, 'CROSS_TENANT_FORBIDDEN');
    }
    const isAdmin = ['SUPER_ADMIN', 'OWNER', 'COMPANY_ADMIN', 'ADMIN'].includes(
      String(role || '').toUpperCase()
    );
    if (!isAdmin && existing.userId !== userId) {
      throw new BrowserBridgeError('Only the node owner or company admin may revoke this node', 403, 'FORBIDDEN');
    }

    const updated = await this._prisma().browserNode.update({
      where: { id: nodeId },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
      },
    });

    const nsp = this.getNamespace();
    if (nsp && typeof nsp.in === 'function') {
      nsp.to(`browser_node:${nodeId}`).emit('browser:revoked', { nodeId, reason: 'REVOKED_BY_USER' });
      nsp.in(`browser_node:${nodeId}`).disconnectSockets(true);
    }

    return sanitizeNode(updated);
  }

  async getCommandLogs({ companyId, userId = null, role = null, nodeId, limit = 50 }) {
    const node = nodeId ? await this._prisma().browserNode.findUnique({ where: { id: nodeId } }) : null;
    if (!node || node.companyId !== companyId) {
      throw new BrowserBridgeError('Browser node not found', 404, 'NODE_NOT_FOUND');
    }
    const isAdmin = ['SUPER_ADMIN', 'OWNER', 'COMPANY_ADMIN', 'ADMIN'].includes(
      String(role || '').toUpperCase()
    );
    if (!isAdmin && node.userId !== userId) {
      throw new BrowserBridgeError('Only the node owner or company admin may read these logs', 403, 'FORBIDDEN');
    }
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    return this._prisma().browserCommandLog.findMany({
      where: {
        companyId,
        browserNodeId: nodeId,
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });
  }

  async _writeAuditLog(data) {
    try {
      return await this._prisma().browserCommandLog.create({ data });
    } catch (err) {
      console.warn('⚠️ [BROWSER-BRIDGE] Audit log write failed:', err.message);
      return null;
    }
  }

  async executeBrowserCommand({
    companyId,
    userId = null,
    nodeId,
    actionType,
    params = {},
    agentSlug = null,
    timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS,
  }) {
    const startedAt = Date.now();
    const commandId = `bcmd_${crypto.randomUUID()}`;

    if (!companyId || !nodeId || !actionType) {
      throw new BrowserBridgeError('companyId, nodeId, and actionType are required', 400, 'INVALID_COMMAND');
    }

    if (!Object.prototype.hasOwnProperty.call(ACTION_TIERS, actionType)) {
      throw new BrowserBridgeError(`Unsupported browser action: ${actionType}`, 400, 'UNSUPPORTED_ACTION');
    }

    const tier = ACTION_TIERS[actionType];
    const node = await this._prisma().browserNode.findUnique({ where: { id: nodeId } });

    if (!node) {
      throw new BrowserBridgeError('Browser node not found', 404, 'NODE_NOT_FOUND');
    }

    // Strict Cross-Tenant IDOR Guard + Audit Log
    if (node.companyId !== companyId) {
      await this._writeAuditLog({
        companyId: node.companyId,
        userId,
        browserNodeId: node.id,
        commandId,
        agentSlug,
        tier,
        actionType,
        targetUrl: params?.url ? String(params.url).slice(0, 500) : null,
        status: 'BLOCKED',
        errorCode: 'CROSS_TENANT_FORBIDDEN',
        resultSummary: { attemptedByCompanyId: companyId },
        durationMs: Date.now() - startedAt,
      });
      throw new BrowserBridgeError('Cross-tenant browser node access is forbidden', 403, 'CROSS_TENANT_FORBIDDEN');
    }

    // Owner-only: nobody drives another person's browser, whatever their role.
    if (!userId || node.userId !== userId) {
      await this._writeAuditLog({
        companyId,
        userId,
        browserNodeId: node.id,
        commandId,
        agentSlug,
        tier,
        actionType,
        targetUrl: params?.url ? String(params.url).slice(0, 500) : null,
        status: 'BLOCKED',
        errorCode: 'NOT_NODE_OWNER',
        durationMs: Date.now() - startedAt,
      });
      throw new BrowserBridgeError('Only the owner of this browser may send it commands', 403, 'NOT_NODE_OWNER');
    }

    if (node.status === 'REVOKED' || node.revokedAt) {
      throw new BrowserBridgeError('Browser node has been revoked', 410, 'NODE_REVOKED');
    }

    // Remote Control Gate: user can pause remote commands per browser (or via exclusive standby)
    if (node.remoteControlEnabled === false) {
      await this._writeAuditLog({
        companyId,
        userId: userId || node.userId,
        browserNodeId: node.id,
        commandId,
        agentSlug,
        tier,
        actionType,
        targetUrl: params?.url ? String(params.url).slice(0, 500) : null,
        status: 'BLOCKED',
        errorCode: 'REMOTE_CONTROL_DISABLED',
        resultSummary: { multiDeviceMode: normalizeMultiDeviceMode(node.multiDeviceMode) },
        durationMs: Date.now() - startedAt,
      });
      return {
        ok: false,
        commandId,
        status: 'BLOCKED',
        errorCode: 'REMOTE_CONTROL_DISABLED',
        error: `Remote control is paused on browser node "${node.label}"`,
      };
    }

    // Re-verify live company membership of the node's bound user (anti-zombie check)
    const membership = await this.verifyActiveMembership(node.userId, node.companyId);
    if (!membership.ok) {
      const nsp = this.getNamespace();
      if (nsp && typeof nsp.in === 'function') {
        nsp.in(`browser_node:${node.id}`).disconnectSockets(true);
      }
      await this._prisma().browserNode.update({
        where: { id: node.id },
        data: { status: 'OFFLINE' },
      });
      throw new BrowserBridgeError('Node owner membership has been revoked', 403, 'MEMBERSHIP_REVOKED');
    }

    // Pre-check explicit URL allowlist on backend (defense in depth alongside extension guard)
    const explicitUrl = params?.url || params?.targetUrl || null;
    if (explicitUrl && !isUrlAllowedForDomains(explicitUrl, node.allowedDomains)) {
      await this._writeAuditLog({
        companyId,
        userId: userId || node.userId,
        browserNodeId: node.id,
        commandId,
        agentSlug,
        tier,
        actionType,
        targetUrl: String(explicitUrl).slice(0, 500),
        status: 'BLOCKED',
        errorCode: 'DOMAIN_NOT_ALLOWED',
        resultSummary: { allowedDomains: node.allowedDomains },
        durationMs: Date.now() - startedAt,
      });
      return {
        ok: false,
        commandId,
        status: 'BLOCKED',
        errorCode: 'DOMAIN_NOT_ALLOWED',
        error: `Domain is not in the browser node allowlist for "${node.label}"`,
      };
    }

    const nsp = this.getNamespace();
    if (!nsp) {
      throw new BrowserBridgeError('Browser bridge realtime transport is unavailable', 503, 'BRIDGE_UNAVAILABLE');
    }

    const room = `browser_node:${node.id}`;
    const safeTimeout = Math.min(Math.max(Number(timeoutMs) || DEFAULT_COMMAND_TIMEOUT_MS, MIN_TIMEOUT_MS), MAX_TIMEOUT_MS);

    // Check if any socket is connected in the node room (works across Redis adapter)
    if (typeof nsp.in === 'function') {
      const sockets = await nsp.in(room).fetchSockets();
      if (sockets.length === 0) {
        await this._prisma().browserNode.updateMany({
          where: { id: node.id, status: 'ONLINE' },
          data: { status: 'OFFLINE' },
        });
        await this._writeAuditLog({
          companyId,
          userId: userId || node.userId,
          browserNodeId: node.id,
          commandId,
          agentSlug,
          tier,
          actionType,
          targetUrl: explicitUrl ? String(explicitUrl).slice(0, 500) : null,
          status: 'FAILED',
          errorCode: 'NODE_OFFLINE',
          durationMs: Date.now() - startedAt,
        });
        throw new BrowserBridgeError(`Browser node "${node.label}" is offline`, 503, 'NODE_OFFLINE');
      }
    }

    // Per-Node Concurrency Lock (cluster-safe via Redis NX): prevents interleaved commands on the same browser
    const lockAttempt = await this._acquireNodeLockAsync(node.id, commandId, actionType, safeTimeout + 5000);
    if (!lockAttempt.ok) {
      await this._writeAuditLog({
        companyId,
        userId: userId || node.userId,
        browserNodeId: node.id,
        commandId,
        agentSlug,
        tier,
        actionType,
        targetUrl: explicitUrl ? String(explicitUrl).slice(0, 500) : null,
        status: 'BLOCKED',
        errorCode: 'NODE_BUSY',
        resultSummary: { activeCommandId: lockAttempt.holder.commandId, activeActionType: lockAttempt.holder.actionType },
        durationMs: Date.now() - startedAt,
      });
      return {
        ok: false,
        commandId,
        status: 'BLOCKED',
        errorCode: 'NODE_BUSY',
        error: `Browser node "${node.label}" is busy executing "${lockAttempt.holder.actionType}" — retry in a moment`,
      };
    }

    await this._writeAuditLog({
      companyId,
      userId: userId || node.userId,
      browserNodeId: node.id,
      commandId,
      agentSlug,
      tier,
      actionType,
      targetUrl: explicitUrl ? String(explicitUrl).slice(0, 500) : null,
      status: 'SENT',
    });

    const wirePayload = {
      commandId,
      actionType,
      tier,
      params,
      allowedDomains: Array.isArray(node.allowedDomains) ? node.allowedDomains : [],
      agentSlug,
      sentAt: new Date().toISOString(),
    };

    try {
      const responses = await nsp.to(room).timeout(safeTimeout).emitWithAck('browser:cmd', wirePayload);
      const ack = Array.isArray(responses) ? responses[0] : responses;
      const durationMs = Date.now() - startedAt;

      if (!ack || typeof ack !== 'object') {
        await this._prisma().browserCommandLog.update({
          where: { commandId },
          data: { status: 'FAILED', errorCode: 'EMPTY_ACK', durationMs },
        });
        return {
          ok: false,
          commandId,
          status: 'FAILED',
          errorCode: 'EMPTY_ACK',
          error: 'Browser extension returned an empty acknowledgement',
        };
      }

      const finalStatus = ack.ok
        ? 'SUCCESS'
        : ack.errorCode === 'DOMAIN_NOT_ALLOWED'
          ? 'BLOCKED'
          : ack.errorCode === 'ABORTED_BY_USER'
            ? 'ABORTED'
            : 'FAILED';

      await this._prisma().browserCommandLog.update({
        where: { commandId },
        data: {
          status: finalStatus,
          targetUrl: ack.targetUrl ? String(ack.targetUrl).slice(0, 500) : explicitUrl ? String(explicitUrl).slice(0, 500) : null,
          errorCode: ack.ok ? null : String(ack.errorCode || 'EXECUTION_FAILED'),
          resultSummary: ack.summary || (ack.ok ? { ok: true } : { error: ack.error || 'failed' }),
          durationMs,
        },
      });

      return {
        ok: Boolean(ack.ok),
        commandId,
        status: finalStatus,
        targetUrl: ack.targetUrl || explicitUrl || null,
        data: ack.data ?? null,
        errorCode: ack.ok ? null : ack.errorCode || 'EXECUTION_FAILED',
        error: ack.ok ? null : ack.error || 'Command failed in browser extension',
        durationMs,
      };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const isTimeout = /timed out|timeout/i.test(String(err?.message || ''));
      await this._prisma().browserCommandLog.update({
        where: { commandId },
        data: {
          status: isTimeout ? 'TIMEOUT' : 'FAILED',
          errorCode: isTimeout ? 'COMMAND_TIMEOUT' : 'DISPATCH_ERROR',
          resultSummary: { error: err.message },
          durationMs,
        },
      });
      return {
        ok: false,
        commandId,
        status: isTimeout ? 'TIMEOUT' : 'FAILED',
        errorCode: isTimeout ? 'COMMAND_TIMEOUT' : 'DISPATCH_ERROR',
        error: err.message,
        durationMs,
      };
    } finally {
      await this._releaseNodeLockAsync(node.id, commandId);
    }
  }
}

const browserBridgeService = new BrowserBridgeService();

module.exports = {
  browserBridgeService,
  BrowserBridgeService,
  BrowserBridgeError,
  NODE_TOKEN_PREFIX,
  NAMESPACE_PATH,
  ACTION_TIERS,
  VALID_MULTI_DEVICE_MODES,
  generateNodeToken,
  hashNodeToken,
  isBrowserNodeToken,
  isBrowserExtensionOrigin,
  normalizeDomainPattern,
  normalizeMultiDeviceMode,
  normalizeDeviceName,
  sanitizeAllowedDomains,
  isUrlAllowedForDomains,
  computeRoutingSummary,
};
