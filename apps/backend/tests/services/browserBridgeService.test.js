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
  isBrowserExtensionOrigin,
  computeRoutingSummary,
  NODE_TOKEN_PREFIX,
} = require('../../services/browserBridgeService');

function createInMemoryPrisma() {
  const nodes = new Map();
  const logs = new Map();
  const users = new Map([
    ['user-a', { id: 'user-a', role: 'COMPANY_ADMIN', companyId: 'comp-a', isActive: true }],
    ['user-b', { id: 'user-b', role: 'COMPANY_ADMIN', companyId: 'comp-b', isActive: true }],
  ]);
  const memberships = new Map([
    ['user-a:comp-a', { userId: 'user-a', companyId: 'comp-a', isActive: true, role: 'COMPANY_ADMIN' }],
    ['user-b:comp-b', { userId: 'user-b', companyId: 'comp-b', isActive: true, role: 'COMPANY_ADMIN' }],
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

  test('socket origin rule accepts extension origins only, never look-alike web origins', () => {
    expect(isBrowserExtensionOrigin('chrome-extension://pgjepghecfbaclldodiadeodeengnaie')).toBe(true);
    expect(isBrowserExtensionOrigin('moz-extension://0b1c2d3e-aaaa-bbbb-cccc-123456789abc')).toBe(true);
    expect(isBrowserExtensionOrigin('https://chrome-extension.evil.example')).toBe(false);
    expect(isBrowserExtensionOrigin('chrome-extension://abc/extra')).toBe(false);
    expect(isBrowserExtensionOrigin('https://maxp.online')).toBe(false);
    expect(isBrowserExtensionOrigin(undefined)).toBe(false);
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

    const auditLogs = await service.getCommandLogs({ companyId: 'comp-a', userId: 'user-a', nodeId: pair1.node.id });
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

  test('a browser obeys its owner only: colleagues and admins cannot drive it, widen its allowlist or see its tabs', async () => {
    // user-c: plain employee of comp-a; user-d: another admin of comp-a
    prisma._users.set('user-c', { id: 'user-c', role: 'AGENT', companyId: 'comp-a', isActive: true });
    prisma._users.set('user-d', { id: 'user-d', role: 'COMPANY_ADMIN', companyId: 'comp-a', isActive: true });
    prisma._memberships.set('user-c:comp-a', { userId: 'user-c', companyId: 'comp-a', isActive: true, role: 'AGENT' });
    prisma._memberships.set('user-d:comp-a', { userId: 'user-d', companyId: 'comp-a', isActive: true, role: 'COMPANY_ADMIN' });

    const pair = await service.pairBrowserNode({
      companyId: 'comp-a',
      userId: 'user-a',
      label: 'Owner Chrome',
      allowedDomains: ['maxp.online'],
    });
    const sock = await connectClient(pair.nodeToken);
    let received = 0;
    sock.on('browser:cmd', (cmd, ack) => {
      received += 1;
      ack({ ok: true, data: { tabs: [] } });
    });

    // Same company, different user (employee, admin) or no acting user at all -> refused, nothing reaches the browser
    for (const actor of ['user-c', 'user-d', null]) {
      await expect(
        service.executeBrowserCommand({
          companyId: 'comp-a',
          userId: actor,
          nodeId: pair.node.id,
          actionType: 'read_page',
        })
      ).rejects.toMatchObject({ statusCode: 403, code: 'NOT_NODE_OWNER' });
    }
    expect(received).toBe(0);
    const logs = await service.getCommandLogs({ companyId: 'comp-a', userId: 'user-a', nodeId: pair.node.id });
    expect(logs.filter((l) => l.errorCode === 'NOT_NODE_OWNER').length).toBe(3);

    // An admin cannot widen someone else's allowlist, but can still revoke the browser
    await expect(
      service.updateBrowserNode({
        companyId: 'comp-a',
        userId: 'user-d',
        nodeId: pair.node.id,
        allowedDomains: ['maxp.online', 'bank.example.com'],
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'NOT_NODE_OWNER' });

    // Heartbeat: tabs outside the allowlist are dropped before they are stored
    await new Promise((resolve) =>
      sock.emit(
        'browser:heartbeat',
        {
          tabs: [
            { id: 1, title: 'Orders', url: 'https://maxp.online/orders', active: true },
            { id: 2, title: 'My bank', url: 'https://bank.example.com/account', active: false },
          ],
        },
        resolve
      )
    );
    const stored = prisma._nodes.get(pair.node.id).activeTabsSummary;
    expect(stored.map((t) => t.url)).toEqual(['https://maxp.online/orders']);

    // Listing: the owner sees the tabs, another admin sees the browser without them,
    // an employee and a call without a user see nothing
    const asOwner = await service.listBrowserNodes({ companyId: 'comp-a', userId: 'user-a', role: 'COMPANY_ADMIN' });
    expect(asOwner[0].activeTabsSummary.length).toBe(1);
    const asAdmin = await service.listBrowserNodes({ companyId: 'comp-a', userId: 'user-d', role: 'COMPANY_ADMIN' });
    expect(asAdmin.length).toBe(1);
    expect(asAdmin[0].activeTabsSummary).toEqual([]);
    expect(await service.listBrowserNodes({ companyId: 'comp-a', userId: 'user-c', role: 'AGENT' })).toEqual([]);
    expect(await service.listBrowserNodes({ companyId: 'comp-a' })).toEqual([]);

    // Logs: an employee who does not own the browser cannot read them
    await expect(
      service.getCommandLogs({ companyId: 'comp-a', userId: 'user-c', role: 'AGENT', nodeId: pair.node.id })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      service.getCommandLogs({ companyId: 'comp-b', userId: 'user-b', role: 'COMPANY_ADMIN', nodeId: pair.node.id })
    ).rejects.toMatchObject({ statusCode: 404 });

    const revoked = await service.revokeBrowserNode({
      companyId: 'comp-a',
      userId: 'user-d',
      role: 'COMPANY_ADMIN',
      nodeId: pair.node.id,
    });
    expect(revoked.status).toBe('REVOKED');
  });

  test('enforces single active socket per node, per-node lock, remote control toggle, and exclusive vs multi policy', async () => {
    const pair1 = await service.pairBrowserNode({
      companyId: 'comp-a',
      userId: 'user-a',
      label: 'Office Chrome',
      deviceName: 'OFFICE-PC',
      browserType: 'chrome',
      allowedDomains: ['maxp.online'],
    });
    const pair2 = await service.pairBrowserNode({
      companyId: 'comp-a',
      userId: 'user-a',
      label: 'Home Edge',
      deviceName: 'HOME-LAPTOP',
      browserType: 'edge',
      allowedDomains: ['maxp.online'],
    });

    expect(pair1.node.isDefault).toBe(true);
    expect(pair2.node.isDefault).toBe(false);

    // 1. Single active socket per node (cloned profile protection)
    let oldCalls = 0;
    let newCalls = 0;
    const sockOld = await connectClient(pair1.nodeToken);
    sockOld.on('browser:cmd', (_cmd, ack) => {
      oldCalls += 1;
      ack({ ok: true, data: { from: 'old' } });
    });

    const replacedEvt = new Promise((resolve) => sockOld.once('browser:session_replaced', resolve));
    const oldDisc = new Promise((resolve) => sockOld.once('disconnect', resolve));

    const sockNew = await connectClient(pair1.nodeToken);
    sockNew.on('browser:cmd', (cmd, ack) => {
      newCalls += 1;
      if (cmd.actionType === 'read_page') {
        setTimeout(() => ack({ ok: true, data: { from: 'new' } }), 120);
      } else {
        ack({ ok: true, data: { from: 'new' } });
      }
    });

    const replaced = await replacedEvt;
    await oldDisc;
    expect(replaced.reason).toBe('REPLACED_BY_NEW_CONNECTION');

    const singleRes = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair1.node.id,
      actionType: 'list_tabs',
    });
    expect(singleRes.ok).toBe(true);
    expect(oldCalls).toBe(0);
    expect(newCalls).toBe(1);

    // 2. Per-node lock (NODE_BUSY on same node while different node runs in parallel)
    const sock2 = await connectClient(pair2.nodeToken);
    sock2.on('browser:cmd', (_cmd, ack) => ack({ ok: true, data: { node: 2 } }));

    const slow = service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair1.node.id,
      actionType: 'read_page',
    });
    await new Promise((r) => setTimeout(r, 15));
    const [busy, other, slowDone] = await Promise.all([
      service.executeBrowserCommand({ companyId: 'comp-a', userId: 'user-a', nodeId: pair1.node.id, actionType: 'list_tabs' }),
      service.executeBrowserCommand({ companyId: 'comp-a', userId: 'user-a', nodeId: pair2.node.id, actionType: 'list_tabs' }),
      slow,
    ]);
    expect(busy.ok).toBe(false);
    expect(busy.errorCode).toBe('NODE_BUSY');
    expect(other.ok).toBe(true);
    expect(slowDone.ok).toBe(true);

    // 3. Remote control pause + exclusive vs multi mode
    await service.setUserMultiDevicePolicy({
      companyId: 'comp-a',
      userId: 'user-a',
      multiDeviceMode: 'exclusive',
      activeNodeId: pair2.node.id,
    });
    const blocked1 = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair1.node.id,
      actionType: 'list_tabs',
    });
    expect(blocked1.ok).toBe(false);
    expect(blocked1.errorCode).toBe('REMOTE_CONTROL_DISABLED');

    // Enabling pair1 in exclusive mode pauses pair2 automatically
    await service.updateBrowserNode({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair1.node.id,
      remoteControlEnabled: true,
    });
    const blocked2 = await service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair2.node.id,
      actionType: 'list_tabs',
    });
    expect(blocked2.ok).toBe(false);
    expect(blocked2.errorCode).toBe('REMOTE_CONTROL_DISABLED');

    // Switch back to multi + routing summary check
    const multiRes = await service.setUserMultiDevicePolicy({
      companyId: 'comp-a',
      userId: 'user-a',
      multiDeviceMode: 'multi',
    });
    expect(multiRes.multiDeviceMode).toBe('multi');
    const routing = computeRoutingSummary(multiRes.nodes, { preferredDeviceName: 'HOME-LAPTOP' });
    expect(routing.sameDeviceNodeId).toBe(pair2.node.id);
    expect(routing.defaultNodeId).toBe(pair1.node.id);

    // 4. Cluster Redis lock across two BrowserBridgeService instances (Worker A + Worker B)
    const lockStore = new Map();
    const sharedRedis = {
      status: 'ready',
      set: async (k, v, ...args) => {
        if (args.includes('NX') && lockStore.has(k)) return null;
        lockStore.set(k, v);
        return 'OK';
      },
      get: async (k) => lockStore.get(k) ?? null,
      del: async (k) => {
        lockStore.delete(k);
        return 1;
      },
    };
    const serviceWorkerB = new BrowserBridgeService();
    serviceWorkerB.setPrisma(prisma);
    serviceWorkerB.attachSocketNamespace(ioServer);
    service.setRedisClient(sharedRedis);
    serviceWorkerB.setRedisClient(sharedRedis);

    const slowA = service.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair1.node.id,
      actionType: 'read_page',
    });
    await new Promise((r) => setTimeout(r, 15));
    const blockedOnWorkerB = await serviceWorkerB.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair1.node.id,
      actionType: 'list_tabs',
    });
    expect(blockedOnWorkerB.ok).toBe(false);
    expect(blockedOnWorkerB.errorCode).toBe('NODE_BUSY');
    expect((await slowA).ok).toBe(true);

    // Lock released in Redis -> Worker B succeeds immediately
    const okOnWorkerB = await serviceWorkerB.executeBrowserCommand({
      companyId: 'comp-a',
      userId: 'user-a',
      nodeId: pair1.node.id,
      actionType: 'list_tabs',
    });
    expect(okOnWorkerB.ok).toBe(true);
  });
});
