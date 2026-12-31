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

const VALID_BROWSER_TYPES = new Set(['chrome', 'edge', 'brave', 'opera', 'arc', 'firefox', 'chromium', 'other']);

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

// Every action requires its node capability to be present (default pairing grants all five).
const ACTION_CAPABILITIES = Object.freeze({
  ping: 'tabs',
  list_tabs: 'tabs',
  open_tab: 'tabs',
  focus_tab: 'tabs',
  close_tab: 'tabs',
  read_page: 'dom_read',
  extract_table: 'dom_read',
  scroll_page: 'dom_read',
  wait_for_selector: 'dom_read',
  screenshot: 'screenshot',
  fill_input: 'dom_act',
  select_option: 'dom_act',
  click_element: 'dom_act',
  fill_and_click: 'dom_act',
  submit_form: 'dom_act',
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

function sanitizeNode(node, { isSocketConnected = null } = {}) {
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
    allowedDomains: Array.isArray(rest.allowedDomains) ? rest.allowedDomains : [],
    capabilities: Array.isArray(rest.capabilities) ? rest.capabilities : [],
    activeTabsSummary: Array.isArray(rest.activeTabsSummary) ? rest.activeTabsSummary : [],
  };
}

class BrowserBridgeService {
  constructor() {
    this._io = null;
    this._namespace = null;
    this._prismaOverride = null;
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
        const rawToken =
          socket.handshake.auth?.nodeToken ||
          socket.handshake.auth?.token ||
          socket.handshake.query?.nodeToken;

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

      const extensionVersion = socket.handshake.auth?.extensionVersion || null;
      try {
        await this._prisma().browserNode.update({
          where: { id: nodeInfo.id },
          data: {
            status: 'ONLINE',
            lastSeenAt: new Date(),
            ...(extensionVersion ? { extensionVersion: String(extensionVersion).slice(0, 32) } : {}),
          },
        });
      } catch (err) {
        console.warn('⚠️ [BROWSER-BRIDGE] Failed to mark ONLINE:', err.message);
      }

      socket.on('browser:heartbeat', async (payload = {}, ack) => {
        try {
          const current = await this._prisma().browserNode.findUnique({
            where: { id: nodeInfo.id },
            select: { status: true, revokedAt: true, userId: true, companyId: true },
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

          const tabsSummary = Array.isArray(payload.tabs)
            ? payload.tabs.slice(0, 50).map((t) => ({
                id: t.id,
                title: String(t.title || '').slice(0, 140),
                url: String(t.url || '').slice(0, 500),
                active: Boolean(t.active),
              }))
            : undefined;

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
        const tabsSummary = payload.tabs.slice(0, 50).map((t) => ({
          id: t.id,
          title: String(t.title || '').slice(0, 140),
          url: String(t.url || '').slice(0, 500),
          active: Boolean(t.active),
        }));
        try {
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
    browserType = 'chrome',
    extensionVersion = null,
    allowedDomains = [],
    capabilities = DEFAULT_CAPABILITIES,
  }) {
    if (!companyId || !userId) {
      throw new BrowserBridgeError('companyId and userId are required', 400, 'INVALID_PAIR_REQUEST');
    }
    const cleanLabel = String(label || '').trim().slice(0, 80) || `${browserType} Browser`;
    const cleanType = VALID_BROWSER_TYPES.has(String(browserType || '').toLowerCase())
      ? String(browserType).toLowerCase()
      : 'other';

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
        browserType: cleanType,
        extensionVersion: extensionVersion ? String(extensionVersion).slice(0, 32) : null,
        tokenHash,
        tokenPrefix,
        status: 'OFFLINE',
        allowedDomains: sanitizedDomains,
        capabilities: sanitizedCaps,
      },
    });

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

  async listBrowserNodes({ companyId, userId = null, role = null, includeRevoked = false }) {
    if (!companyId) {
      throw new BrowserBridgeError('companyId is required', 400, 'COMPANY_ID_REQUIRED');
    }
    const isAdmin = ['SUPER_ADMIN', 'OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER'].includes(
      String(role || '').toUpperCase()
    );

    const where = {
      companyId,
      ...(includeRevoked ? {} : { status: { not: 'REVOKED' } }),
      ...(!isAdmin && userId ? { userId } : {}),
    };

    const nodes = await this._prisma().browserNode.findMany({
      where,
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
    });

    const liveSet = await this._getLiveConnectedNodeIds(nodes.map((n) => n.id));
    return nodes.map((n) =>
      sanitizeNode(n, {
        isSocketConnected: liveSet ? liveSet.has(n.id) : null,
      })
    );
  }

  async updateBrowserNode({ companyId, userId, role, nodeId, label, allowedDomains, capabilities }) {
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
      throw new BrowserBridgeError('Only the node owner or company admin may update this node', 403, 'FORBIDDEN');
    }
    if (existing.status === 'REVOKED') {
      throw new BrowserBridgeError('Cannot update a revoked browser node', 410, 'NODE_REVOKED');
    }

    const data = {};
    if (label !== undefined) {
      const clean = String(label || '').trim().slice(0, 80);
      if (clean) data.label = clean;
    }
    if (allowedDomains !== undefined) {
      data.allowedDomains = sanitizeAllowedDomains(allowedDomains);
    }
    if (capabilities !== undefined && Array.isArray(capabilities)) {
      data.capabilities = [...new Set(capabilities.map((c) => String(c || '').trim()).filter(Boolean))].slice(0, 20);
    }

    const updated = await this._prisma().browserNode.update({
      where: { id: nodeId },
      data,
    });

    // Notify live extension of updated policy (e.g., new allowlist)
    const nsp = this.getNamespace();
    if (nsp && typeof nsp.to === 'function') {
      nsp.to(`browser_node:${nodeId}`).emit('browser:policy_updated', {
        allowedDomains: updated.allowedDomains,
        capabilities: updated.capabilities,
        label: updated.label,
      });
    }

    return sanitizeNode(updated);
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

  async getCommandLogs({ companyId, nodeId = null, limit = 50 }) {
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    return this._prisma().browserCommandLog.findMany({
      where: {
        companyId,
        ...(nodeId ? { browserNodeId: nodeId } : {}),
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
    role = null,
    nodeId,
    actionType,
    params = {},
    agentSlug = null,
    timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS,
    hitlApproved = false,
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

    if (node.status === 'REVOKED' || node.revokedAt) {
      throw new BrowserBridgeError('Browser node has been revoked', 410, 'NODE_REVOKED');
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

    // Same policy as update/revoke: only the node owner or a company admin may drive this node.
    const isOwnerOrAdmin =
      !role ||
      ['SUPER_ADMIN', 'OWNER', 'COMPANY_ADMIN', 'ADMIN'].includes(String(role).toUpperCase()) ||
      (userId && node.userId === userId);
    if (!isOwnerOrAdmin) {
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
        errorCode: 'NODE_OWNER_FORBIDDEN',
        resultSummary: { nodeOwnerId: node.userId, attemptedByUserId: userId },
        durationMs: Date.now() - startedAt,
      });
      throw new BrowserBridgeError('Only the node owner or a company admin may run commands on this node', 403, 'NODE_OWNER_FORBIDDEN');
    }

    // Enforce the node's declared capabilities (default pairing grants all five).
    const requiredCapability = ACTION_CAPABILITIES[actionType];
    const nodeCapabilities = Array.isArray(node.capabilities) ? node.capabilities : [];
    if (requiredCapability && !nodeCapabilities.includes(requiredCapability)) {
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
        errorCode: 'CAPABILITY_NOT_ALLOWED',
        resultSummary: { requiredCapability, allowedCapabilities: nodeCapabilities },
        durationMs: Date.now() - startedAt,
      });
      return {
        ok: false,
        commandId,
        status: 'BLOCKED',
        errorCode: 'CAPABILITY_NOT_ALLOWED',
        error: `Node "${node.label}" does not declare the "${requiredCapability}" capability`,
      };
    }

    // Tier-2 (state-changing) actions require explicit human-in-the-loop attestation.
    // Dashboard callers are the human (user-initiated request); ai-service must only
    // set this after its approval flow (FunctionTool approval_mode="always_require") resolved.
    if (tier >= 2 && hitlApproved !== true) {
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
        errorCode: 'HITL_APPROVAL_REQUIRED',
        resultSummary: { agentSlug },
        durationMs: Date.now() - startedAt,
      });
      return {
        ok: false,
        commandId,
        status: 'BLOCKED',
        errorCode: 'HITL_APPROVAL_REQUIRED',
        error: 'Tier-2 browser actions require explicit human approval (hitlApproved)',
      };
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
  ACTION_CAPABILITIES,
  generateNodeToken,
  hashNodeToken,
  isBrowserNodeToken,
  normalizeDomainPattern,
  sanitizeAllowedDomains,
  isUrlAllowedForDomains,
};
