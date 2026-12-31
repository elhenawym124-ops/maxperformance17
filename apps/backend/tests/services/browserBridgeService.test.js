'use strict';

const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { io: ioClient } = require(
  require.resolve('socket.io-client', {
    paths: [
      path.resolve(__dirname, '../..'),
      path.resolve(__dirname, '../../../frontend'),
      path.resolve(__dirname, '../../../..'),
    ],
  })
);

const {
  BrowserBridgeService,
  isUrlAllowedForDomains,
  sanitizeAllowedDomains,
  NODE_TOKEN_PREFIX,
} = require('../../services/browserBridgeService');

function createInMemoryPrisma() {
  const nodes = new Map();
  const logs = new Map();
  const users = new Map([
    ['user-a', { id: 'user-a', role: 'COMPANY_ADMIN', companyId: 'comp-a', isActive: true }],
    ['user-b', { id: 'user-b', role: 'COMPANY_ADMIN', companyId: 'comp-b', isActive: true }],
    ['user-c', { id: 'user-c', role: 'SALES_REP', companyId: 'comp-a', isActive: true }],
  ]);
  const memberships = new Map([
    ['user-a:comp-a', { userId: 'user-a', companyId: 'comp-a', isActive: true, role: 'COMPANY_ADMIN' }],
    ['user-b:comp-b', { userId: 'user-b', companyId: 'comp-b', isActive: true, role: 'COMPANY_ADMIN' }],
    ['user-c:comp-a', { userId: 'user-c', companyId: 'comp-a', isActive: true, role: 'SALES_REP' }],
  ]);
  let seq = 1;

  return {
    _nodes: nodes,
    _logs: logs,
    _users: users,
    _memberships: memberships,
    user: {
      findUnique: async ({ where }) => users.get(where.id) || null,
    },
    userCompany: {
      findUnique: async ({ where }) => {
        const key = `${where.userId_companyId.userId}:${where.userId_companyId.companyId}`;
        return memberships.get(key) || null;
      },
      count: async ({ where }) => {
        let count = 0;
        for (const m of memberships.values()) {
          if (m.userId === where.userId && m.isActive === where.isActive) count += 1;
        }
        return count;
      },
    },
    browserNode: {
      create: async ({ data }) => {
        const record = {
          id: `node_${seq++}`,
          createdAt: new Date(),
          updatedAt: new Date(),
          revokedAt: null,
          lastSeenAt: null,
          activeTabsSummary: [],
          ...data,
        };
        nodes.set(record.id, record);
        return { ...record };
      },
      findUnique: async ({ where }) => {
        if (where.id) return nodes.has(where.id) ? { ...nodes.get(where.id) } : null;
        if (where.tokenHash) {
          for (const n of nodes.values()) {
            if (n.tokenHash === where.tokenHash) return { ...n };
          }
        }
        return null;
      },
      findMany: async ({ where = {} }) => {
        return Array.from(nodes.values())
          .filter((n) => {
            if (where.companyId && n.companyId !== where.companyId) return false;
            if (where.userId && n.userId !== where.userId) return false;
            if (where.status?.not && n.status === where.status.not) return false;
            return true;
          })
          .map((n) => ({ ...n }));
      },
      update: async ({ where, data }) => {
        const existing = nodes.get(where.id);
        if (!existing) throw new Error('Node not found');
        const updated = { ...existing, ...data, updatedAt: new Date() };
        nodes.set(where.id, updated);
        return { ...updated };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const [id, n] of nodes.entries()) {
          if (where.id && id !== where.id) continue;
          if (where.status?.not && n.status === where.status.not) continue;
          if (typeof where.status === 'string' && n.status !== where.status) continue;
          nodes.set(id, { ...n, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
    },
    browserCommandLog: {
      create: async ({ data }) => {
        const record = { id: `log_${seq++}`, createdAt: new Date(), ...data };
        logs.set(record.commandId, record);
        return { ...record };
      },
      update: async ({ where, data }) => {
        const existing = logs.get(where.commandId);
        if (!existing) throw new Error('Log not found');
        const updated = { ...existing, ...data };
        logs.set(where.commandId, updated);
        return { ...updated };
      },
      findMany: async ({ where = {} }) => {
        return Array.from(logs.values()).filter((l) => {
          if (where.companyId && l.companyId !== where.companyId) return false;
          if (where.browserNodeId && l.browserNodeId !== where.browserNodeId) return false;
          return true;
        });
      },
    },
  };
}

describe('Phase 1: BrowserBridgeService (Multi-Browser Socket.IO + Security)', () => {
  let httpServer;
  let ioServer;
  let port;
  let prisma;
  let service;
  const openClients = [];

  beforeEach(async () => {
    prisma = createInMemoryPrisma();
    service = new BrowserBridgeService();
    service.setPrisma(prisma);

    httpServer = http.createServer();
    ioServer = new Server(httpServer, { transports: ['websocket'] });
    service.attachSocketNamespace(ioServer);

    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        port = httpServer.address().port;
        resolve();
      });
    });
  });

  afterEach(async () => {
    while (openClients.length) {
      const c = openClients.pop();
      try { c.disconnect(); } catch {}
    }
    await new Promise((resolve) => ioServer.close(() => resolve()));
    await new Promise((resolve) => httpServer.close(() => resolve()));
  });

  const connectClient = (nodeToken) =>
    new Promise((resolve, reject) => {
      const socket = ioClient(`http://127.0.0.1:${port}/browser-bridge`, {
        transports: ['websocket'],
        auth: { nodeToken, extensionVersion: '2.0.0' },
        reconnection: false,
      });
      openClients.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', (err) => reject(err));
    });

  test('allowlist guard blocks dangerous schemes and wildcard-all, allows exact & subdomain matches', () => {
    expect(sanitizeAllowedDomains(['*', '<all_urls>', 'https://maxp.online/admin', '*.shopify.com', 'localhost:3007'])).toEqual([
      'maxp.online',
      '*.shopify.com',
      'localhost:3007',
    ]);
    expect(isUrlAllowedForDomains('https://maxp.online/orders', ['maxp.online'])).toBe(true);
    expect(isUrlAllowedForDomains('https://store.shopify.com/admin', ['*.shopify.com'])).toBe(true);
    expect(isUrlAllowedForDomains('chrome://settings', ['maxp.online'])).toBe(false);
    expect(isUrlAllowedForDomains('javascript:alert(1)', ['maxp.online'])).toBe(false);
    expect(isUrlAllowedForDomains('https://bank.example.com', ['maxp.online'])).toBe(false);
  });

  test('links 2 browsers under 1 account, dispatches parallel commands, enforces revoke & cross-tenant 403 & zombie membership', async () => {
    const pair1 = await service.pairBrowserNode({
      companyId: 'comp-a',
      userId: 'user-a',
      label: 'Chrome-Ads',
      browserType: 'chrome',
      allowedDomains: ['maxp.online', 'adsmanager.facebook.com'],
    });
    const pair2 = await service.pairBrowserNode({
      companyId: 'comp-a',
      userId: 'user-a',
      label: 'Edge-Orders',
      browserType: 'edge',
      allowedDomains: ['maxp.online', 'turbo-eg.com'],
    });

    expect(pair1.nodeToken.startsWith(NODE_TOKEN_PREFIX)).toBe(true);
    expect(pair1.node.tokenHash).toBeUndefined(); // Never leaks hash

    const sock1 = await connectClient(pair1.nodeToken);
    const sock2 = await connectClient(pair2.nodeToken);

    sock1.on('browser:cmd', (cmd, ack) => {
      ack({ ok: true, targetUrl: 'https://adsmanager.facebook.com', data: { tabs: [{ id: 1, title: 'Ads' }] } });
    });
    sock2.on('browser:cmd', (cmd, ack) => {
      ack({ ok: true, targetUrl: cmd.params.url, data: { opened: true, url: cmd.params.url } });
    });

    // Both nodes appear ONLINE under the same account
    const listed = await service.listBrowserNodes({ companyId: 'comp-a', userId: 'user-a', role: 'COMPANY_ADMIN' });
    expect(listed.length).toBe(2);
    expect(listed.every((n) => n.status === 'ONLINE')).toBe(true);

    // Parallel commands to Node #1 and Node #2
    const [res1, res2] = await Promise.all([
      service.executeBrowserCommand({
        companyId: 'comp-a',
        userId: 'user-a',
        nodeId: pair1.node.id,
        actionType: 'list_tabs',
      }),
      service.executeBrowserCommand({
        companyId: 'comp-a',
        userId: 'user-a',
        nodeId: pair2.node.id,
        actionType: 'open_tab',
        params: { url: 'https://turbo-eg.com/shipments' },
      }),
    ]);

    expect(res1.ok).toBe(true);
    expect(res1.data.tabs[0].title).toBe('Ads');
    expect(res2.ok).toBe(true);
    expect(res2.data.opened).toBe(true);

    // Blocked domain check on Node #2
    const blockedDomain = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair2.node.id,
      actionType: 'open_tab',
      params: { url: 'https://evil-unlisted.example' },
    });
    expect(blockedDomain.ok).toBe(false);
    expect(blockedDomain.errorCode).toBe('DOMAIN_NOT_ALLOWED');

    // Cross-Tenant IDOR attempt (Company B -> Company A node)
    await expect(
      service.executeBrowserCommand({
        companyId: 'comp-b',
        userId: 'user-b',
        nodeId: pair1.node.id,
        actionType: 'list_tabs',
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'CROSS_TENANT_FORBIDDEN' });

    const auditLogs = await service.getCommandLogs({ companyId: 'comp-a' });
    expect(auditLogs.some((l) => l.errorCode === 'CROSS_TENANT_FORBIDDEN')).toBe(true);

    // Revoke Node #1 -> immediate disconnect, 410 on command, Node #2 unaffected
    const disconnected1 = new Promise((resolve) => sock1.once('disconnect', resolve));
    await service.revokeBrowserNode({
      companyId: 'comp-a',
      userId: 'user-a',
      role: 'COMPANY_ADMIN',
      nodeId: pair1.node.id,
    });
    await disconnected1;

    await expect(
      service.executeBrowserCommand({
        companyId: 'comp-a',
        userId: 'user-a',
        nodeId: pair1.node.id,
        actionType: 'list_tabs',
      })
    ).rejects.toMatchObject({ statusCode: 410, code: 'NODE_REVOKED' });

    const stillWorks2 = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair2.node.id,
      actionType: 'list_tabs',
    });
    expect(stillWorks2.ok).toBe(true);

    // Zombie Session check: remove user-a from comp-a -> Node #2 immediately blocked & disconnected
    prisma._memberships.set('user-a:comp-a', { userId: 'user-a', companyId: 'comp-a', isActive: false });
    prisma._memberships.set('user-a:comp-other', { userId: 'user-a', companyId: 'comp-other', isActive: true });

    await expect(
      service.executeBrowserCommand({
        companyId: 'comp-a',
        userId: 'user-a',
        nodeId: pair2.node.id,
        actionType: 'list_tabs',
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'MEMBERSHIP_REVOKED' });
  });

  test('enforces capabilities, tier-2 HITL approval, and owner-or-admin execute guard', async () => {
    // Node with restricted capabilities (tabs only, no dom_read/dom_act/screenshot)
    const limited = await service.pairBrowserNode({
      companyId: 'comp-a',
      userId: 'user-a',
      label: 'Kiosk-Chrome',
      browserType: 'chrome',
      allowedDomains: ['maxp.online'],
      capabilities: ['tabs'],
    });
    // Full-capability node for HITL tests
    const full = await service.pairBrowserNode({
      companyId: 'comp-a',
      userId: 'user-a',
      label: 'Ops-Chrome',
      browserType: 'chrome',
      allowedDomains: ['maxp.online'],
    });
    const sockFull = await connectClient(full.nodeToken);
    sockFull.on('browser:cmd', (cmd, ack) => {
      ack({ ok: true, data: { done: true, actionType: cmd.actionType } });
    });

    // 1. Capability gate: read_page (dom_read) blocked on tabs-only node
    const capBlocked = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: limited.node.id,
      actionType: 'read_page',
    });
    expect(capBlocked.ok).toBe(false);
    expect(capBlocked.status).toBe('BLOCKED');
    expect(capBlocked.errorCode).toBe('CAPABILITY_NOT_ALLOWED');
    expect(capBlocked.commandId).toBeDefined();

    // ping (tabs capability) still works on the limited node
    const sockLimited = await connectClient(limited.nodeToken);
    sockLimited.on('browser:cmd', (cmd, ack) => {
      ack({ ok: true, data: { pong: true } });
    });
    const pingOk = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: limited.node.id,
      actionType: 'ping',
    });
    expect(pingOk.ok).toBe(true);

    // 2. HITL gate: tier-2 fill_and_click blocked without attestation, dispatched with it
    const noHitl = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: full.node.id,
      actionType: 'fill_and_click',
      params: { fields: [{ selector: '#q', value: 'x' }] },
    });
    expect(noHitl.ok).toBe(false);
    expect(noHitl.status).toBe('BLOCKED');
    expect(noHitl.errorCode).toBe('HITL_APPROVAL_REQUIRED');

    const withHitl = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: full.node.id,
      actionType: 'fill_and_click',
      params: { fields: [{ selector: '#q', value: 'x' }] },
      hitlApproved: true,
    });
    expect(withHitl.ok).toBe(true);
    expect(withHitl.data.done).toBe(true);

    // Tier-0/1 actions never require HITL attestation
    const tier0Ok = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: full.node.id,
      actionType: 'list_tabs',
    });
    expect(tier0Ok.ok).toBe(true);

    // 3. Owner-or-admin guard: non-owner SALES_REP member is forbidden, admin allowed
    await expect(
      service.executeBrowserCommand({
        companyId: 'comp-a',
        userId: 'user-c',
        role: 'SALES_REP',
        nodeId: full.node.id,
        actionType: 'list_tabs',
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'NODE_OWNER_FORBIDDEN' });

    const adminAllowed = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      role: 'COMPANY_ADMIN',
      nodeId: full.node.id,
      actionType: 'list_tabs',
    });
    expect(adminAllowed.ok).toBe(true);

    // The node owner himself (even non-admin) may drive his own node
    const owned = await service.pairBrowserNode({
      companyId: 'comp-a',
      userId: 'user-c',
      label: 'Rep-Chrome',
      browserType: 'chrome',
      allowedDomains: ['maxp.online'],
    });
    const sockOwned = await connectClient(owned.nodeToken);
    sockOwned.on('browser:cmd', (cmd, ack) => {
      ack({ ok: true, data: { pong: true } });
    });
    const repAllowed = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-c',
      role: 'SALES_REP',
      nodeId: owned.node.id,
      actionType: 'ping',
    });
    expect(repAllowed.ok).toBe(true);

    // 4. Audit trail records every BLOCKED policy decision
    const logs = await service.getCommandLogs({ companyId: 'comp-a' });
    const errorCodes = logs.map((l) => l.errorCode);
    expect(errorCodes).toContain('CAPABILITY_NOT_ALLOWED');
    expect(errorCodes).toContain('HITL_APPROVAL_REQUIRED');
    expect(errorCodes).toContain('NODE_OWNER_FORBIDDEN');
  });
});
