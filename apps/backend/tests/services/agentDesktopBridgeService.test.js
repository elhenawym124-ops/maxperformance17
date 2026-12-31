const bridge = require('../../services/agentDesktopBridgeService');

describe('agentDesktopBridgeService', () => {
  beforeEach(() => {
    bridge._resetForTests();
  });

  test('registers bridge, reports online status, and enforces tenant isolation on dispatch', async () => {
    bridge.registerBridge({
      companyId: 'comp_a',
      deviceId: 'dev_1',
      localMcpServers: [{ id: 's1', name: 'playwright', enabled: true }],
      browserProfiles: [{ profileId: 'client_1', url: 'https://business.facebook.com', title: 'Meta' }],
    });

    const statusA = bridge.getBridgeStatus('comp_a');
    expect(statusA.online).toBe(true);
    expect(statusA.count).toBe(1);
    expect(statusA.bridges[0].localMcpServers[0].name).toBe('playwright');

    const statusB = bridge.getBridgeStatus('comp_b');
    expect(statusB.online).toBe(false);

    await expect(
      bridge.dispatchCommand({ companyId: 'comp_b', kind: 'browser', action: 'open', payload: { url: 'https://example.com' } }),
    ).rejects.toMatchObject({ code: 'DESKTOP_BRIDGE_OFFLINE', statusCode: 503 });
  });

  test('dispatches command over publishFn and resolves with matching company result', async () => {
    bridge.registerBridge({ companyId: 'comp_a', deviceId: 'dev_1', userId: 'u1' });

    let captured = null;
    const promise = bridge.dispatchCommand({
      companyId: 'comp_a',
      kind: 'browser',
      action: 'snapshot',
      payload: { profileId: 'client_swan' },
      timeoutMs: 5_000,
      publishFn: (cid, type, data) => {
        captured = { cid, type, data };
      },
    });

    expect(captured.cid).toBe('comp_a');
    expect(captured.type).toBe('agent:desktop_command');
    expect(captured.data.kind).toBe('browser');
    expect(captured.data.action).toBe('snapshot');

    // Cross-tenant spoof attempt must be rejected
    const spoof = bridge.resolveCommand({
      companyId: 'comp_evil',
      commandId: captured.data.commandId,
      deviceId: 'dev_1',
      ok: true,
      data: { hacked: true },
    });
    expect(spoof.accepted).toBe(false);
    expect(spoof.code).toBe('CROSS_TENANT_FORBIDDEN');

    // Legitimate tenant resolves cleanly
    const okRes = bridge.resolveCommand({
      companyId: 'comp_a',
      commandId: captured.data.commandId,
      deviceId: 'dev_1',
      ok: true,
      data: { title: 'Ads Manager', url: 'https://adsmanager.facebook.com' },
    });
    expect(okRes.accepted).toBe(true);

    const resolved = await promise;
    expect(resolved.ok).toBe(true);
    expect(resolved.data.title).toBe('Ads Manager');
  });

  test('tells the computer which agent is asking, as a short clean label', () => {
    bridge.registerBridge({ companyId: 'comp_a', deviceId: 'dev_1', userId: 'u1' });
    const frames = [];
    const send = (agentName) =>
      bridge
        .dispatchCommand({
          companyId: 'comp_a',
          kind: 'browser',
          action: 'snapshot',
          agentName,
          timeoutMs: 2_000,
          publishFn: (cid, type, data) => frames.push(data),
        })
        .catch(() => {});

    send('  ياسمين\nالمبيعات  ');
    send('ن'.repeat(200));
    send(undefined);
    send('   ');
    send({ name: 'not a label' });

    expect(frames).toHaveLength(5);
    expect(frames[0].agentName).toBe('ياسمين المبيعات');
    expect(frames[1].agentName).toBe('ن'.repeat(80));
    for (const frame of frames.slice(2)) expect(frame).not.toHaveProperty('agentName');
    for (const frame of frames) bridge.resolveCommand({ companyId: 'comp_a', commandId: frame.commandId, ok: true });
  });

  test('rejects unsupported command kinds and oversized results', async () => {
    bridge.registerBridge({ companyId: 'comp_a', deviceId: 'dev_1', userId: 'u1' });

    await expect(
      bridge.dispatchCommand({ companyId: 'comp_a', kind: 'shell', action: 'rm' }),
    ).rejects.toMatchObject({ statusCode: 400 });

    let wsCmdId = '';
    const wsPending = bridge.dispatchCommand({
      companyId: 'comp_a',
      kind: 'workspace',
      action: 'list_files',
      userId: 'u1',
      publishFn: (_cid, _type, data) => {
        wsCmdId = data.commandId;
      },
    });
    expect(bridge.resolveCommand({ companyId: 'comp_a', commandId: wsCmdId, deviceId: 'dev_1', ok: true, data: { files: [] } }).accepted).toBe(true);
    await expect(wsPending).resolves.toMatchObject({ ok: true, data: { files: [] } });

    let cmdId = '';
    const pending = bridge.dispatchCommand({
      companyId: 'comp_a',
      kind: 'local_mcp',
      action: 'call_tool',
      publishFn: (_cid, _type, data) => {
        cmdId = data.commandId;
      },
    });

    const huge = bridge.resolveCommand({
      companyId: 'comp_a',
      commandId: cmdId,
      deviceId: 'dev_1',
      ok: true,
      data: { blob: 'x'.repeat(1_800_000) },
    });
    expect(huge.accepted).toBe(false);
    expect(huge.code).toBe('PAYLOAD_TOO_LARGE');

    await expect(pending).rejects.toMatchObject({ statusCode: 413 });
  });

  test('cluster mode (PM2 workers via Redis): bridge registered on Worker A resolves commands dispatched on Worker B', async () => {
    const hashes = new Map();
    const strings = new Map();
    const listeners = new Map();

    const makeFakeRedis = () => ({
      status: 'ready',
      hset: async (k, f, v) => {
        if (!hashes.has(k)) hashes.set(k, new Map());
        hashes.get(k).set(f, v);
      },
      hgetall: async (k) => Object.fromEntries(hashes.get(k) || []),
      hdel: async (k, ...fields) => {
        const h = hashes.get(k);
        if (h) fields.forEach((f) => h.delete(f));
      },
      expire: async () => 1,
      set: async (k, v) => {
        strings.set(k, v);
      },
      get: async (k) => strings.get(k) ?? null,
      del: async (k) => {
        strings.delete(k);
      },
      subscribe: async (ch) => {
        if (!listeners.has(ch)) listeners.set(ch, []);
      },
      on: (evt, fn) => {
        if (evt === 'message') {
          for (const arr of listeners.values()) arr.push(fn);
        }
      },
      publish: async (ch, msg) => {
        for (const fn of listeners.get(ch) || []) fn(ch, msg);
      },
    });

    const redisA = makeFakeRedis();
    const subB = makeFakeRedis();
    // Simulate Worker A registering Desktop into shared Redis (local map cleared before Worker B checks)
    bridge._setRedisClientsForTests(redisA, subB);
    await bridge.registerBridgeAsync({ companyId: 'comp_cluster', deviceId: 'dev_win_1', userId: 'u1', appVersion: '3.5.0' });

    // Reset local in-memory state to simulate Worker B with empty RAM sharing the same Redis
    bridge._resetForTests();
    const subForWorkerB = makeFakeRedis();
    await subForWorkerB.subscribe(bridge.REDIS_RESULT_CHANNEL);
    bridge._setRedisClientsForTests(redisA, subForWorkerB);

    const statusOnWorkerB = await bridge.getBridgeStatusAsync('comp_cluster');
    expect(statusOnWorkerB.online).toBe(true);
    expect(statusOnWorkerB.bridges[0].deviceId).toBe('dev_win_1');

    let dispatchedCmdId = '';
    const workerBPromise = bridge.dispatchCommand({
      companyId: 'comp_cluster',
      kind: 'browser',
      action: 'snapshot',
      payload: { profileId: 'cli_1' },
      timeoutMs: 5_000,
      publishFn: (_cid, _type, data) => {
        dispatchedCmdId = data.commandId;
      },
    });

    // Wait a tick for Redis metadata write + publishFn
    await new Promise((r) => setTimeout(r, 15));
    expect(dispatchedCmdId).toMatch(/^dcmd_/);

    // Simulate Worker A (which does NOT have dispatchedCmdId in pendingCommands) receiving the POST result
    // First ensure Worker A rejects cross-tenant spoof
    const workerAInstance = (() => {
      // Load a clean isolated module copy to simulate a separate PM2 worker process
      let mod;
      jest.isolateModules(() => {
        mod = require('../../services/agentDesktopBridgeService');
      });
      mod._setRedisClientsForTests(redisA, makeFakeRedis());
      return mod;
    })();

    const spoofOnWorkerA = await workerAInstance.resolveCommandAsync({
      companyId: 'comp_attacker',
      commandId: dispatchedCmdId,
      deviceId: 'dev_win_1',
      ok: true,
      data: { pwned: true },
    });
    expect(spoofOnWorkerA.accepted).toBe(false);
    expect(spoofOnWorkerA.code).toBe('CROSS_TENANT_FORBIDDEN');

    // Legitimate result posted to Worker A relays via Redis Pub/Sub and resolves Worker B's promise!
    const relayRes = await workerAInstance.resolveCommandAsync({
      companyId: 'comp_cluster',
      commandId: dispatchedCmdId,
      deviceId: 'dev_win_1',
      ok: true,
      data: { title: 'Cluster Verified' },
    });
    expect(relayRes.accepted).toBe(true);
    expect(relayRes.relayed).toBe(true);

    const finalOut = await workerBPromise;
    expect(finalOut.ok).toBe(true);
    expect(finalOut.data.title).toBe('Cluster Verified');
  });

describe('whose computer runs a command', () => {
    const send = (extra = {}) => {
      let frame = null;
      const promise = bridge.dispatchCommand({
        companyId: 'comp_a',
        kind: 'browser',
        action: 'snapshot',
        timeoutMs: 2_000,
        publishFn: (_cid, _type, data) => {
          frame = data;
        },
        ...extra,
      });
      promise.catch(() => {});
      return { promise, frame: () => frame };
    };
    const finish = (frame) =>
      bridge.resolveCommand({ companyId: 'comp_a', commandId: frame.commandId, deviceId: frame.targetDeviceId, ok: true });

    beforeEach(() => {
      bridge.registerBridge({ companyId: 'comp_a', deviceId: 'dev_owner', userId: 'owner' });
      bridge.registerBridge({ companyId: 'comp_a', deviceId: 'dev_staff', userId: 'staff' });
    });

    test('the asking person: theirs, whoever was seen last', async () => {
      const first = send({ userId: 'owner' });
      expect(first.frame()).toMatchObject({ targetDeviceId: 'dev_owner', targetUserId: 'owner' });
      finish(first.frame());
      await first.promise;

      const second = send({ userId: 'staff' });
      expect(second.frame()).toMatchObject({ targetDeviceId: 'dev_staff', targetUserId: 'staff' });
      finish(second.frame());
      await second.promise;
    });

    test('never a colleague\'s: not when the asker has no app open, not by naming the device', async () => {
      const stranger = send({ userId: 'preview_staff' });
      await expect(stranger.promise).rejects.toMatchObject({ code: 'DESKTOP_BRIDGE_OFFLINE', statusCode: 503 });
      expect(stranger.frame()).toBeNull();

      const named = send({ userId: 'staff', targetDeviceId: 'dev_owner' });
      await expect(named.promise).rejects.toMatchObject({ code: 'DESKTOP_DEVICE_OFFLINE' });
      expect(named.frame()).toBeNull();
    });

    test('the command is heard by that person only', () => {
      const { frame } = send({ userId: 'owner' });
      const evt = { type: 'agent:desktop_command', ...frame() };
      expect(bridge.isForListener(evt, 'owner')).toBe(true);
      expect(bridge.isForListener(evt, 'staff')).toBe(false);
      expect(bridge.isForListener(evt, undefined)).toBe(false);
      expect(bridge.isForListener({ type: 'agent:desktop_command' }, undefined)).toBe(false);
      expect(bridge.isForListener({ type: 'agent:approval_created' }, 'staff')).toBe(true);
    });

    test('nobody asked: only when one person alone has the app open', async () => {
      const unclear = send();
      await expect(unclear.promise).rejects.toMatchObject({ code: 'DESKTOP_USER_REQUIRED', statusCode: 409 });
      expect(unclear.frame()).toBeNull();

      bridge.unregisterBridge({ companyId: 'comp_a', deviceId: 'dev_staff' });
      const alone = send();
      expect(alone.frame()).toMatchObject({ targetDeviceId: 'dev_owner', targetUserId: 'owner' });
      finish(alone.frame());
      await alone.promise;
    });
  });

  describe('signing out', () => {
    const PC = { companyId: 'comp_a', deviceId: 'pc' };
    const ask = (worker) => worker.dispatchCommand({ companyId: 'comp_a', kind: 'browser', action: 'open', userId: 'owner', timeoutMs: 2_000, publishFn: () => {} });
    const newWorker = (redis) => {
      let mod;
      jest.isolateModules(() => {
        mod = require('../../services/agentDesktopBridgeService');
      });
      if (redis) mod._setRedisClientsForTests(redis, null);
      return mod;
    };

    test('is known on every worker at once, though each keeps its own copy of the computer', async () => {
      const rows = new Map();
      const redis = {
        status: 'ready',
        hset: async (_k, field, value) => rows.set(field, value),
        hgetall: async () => Object.fromEntries(rows),
        hdel: async (_k, ...fields) => fields.forEach((field) => rows.delete(field)),
        expire: async () => 1,
        set: async () => {},
        del: async () => {},
      };
      const [one, two] = [newWorker(redis), newWorker(redis)];
      await one.registerBridgeAsync({ ...PC, userId: 'owner' });
      await two.registerBridgeAsync({ ...PC, userId: 'owner' });
      await new Promise((resolve) => setTimeout(resolve, 5));

      expect(await one.signOutBridge({ ...PC, userId: 'owner' })).toBe(true);
      for (const worker of [one, two]) {
        await expect(ask(worker)).rejects.toMatchObject({ code: 'DESKTOP_BRIDGE_OFFLINE' });
        expect((await worker.getBridgeStatusAsync('comp_a')).online).toBe(false);
      }

      await new Promise((resolve) => setTimeout(resolve, 5));
      await two.registerBridgeAsync({ ...PC, userId: 'staff' });
      expect((await one.getBridgeStatusAsync('comp_a')).bridges[0].userId).toBe('staff');
    });

    test('works without Redis, and only for the person who is signed in there', async () => {
      const worker = newWorker(null);
      worker.registerBridge({ ...PC, userId: 'owner' });
      expect(await worker.signOutBridge({ ...PC, userId: 'staff' })).toBe(false);
      expect(await worker.signOutBridge({ ...PC, userId: null })).toBe(false);
      expect(worker.getBridgeStatus('comp_a').online).toBe(true);
      expect(await worker.signOutBridge({ ...PC, userId: 'owner' })).toBe(true);
      expect(worker.getBridgeStatus('comp_a').online).toBe(false);
      await expect(ask(worker)).rejects.toMatchObject({ code: 'DESKTOP_BRIDGE_OFFLINE' });
    });

    test('tracks active browser profile URL from resolved browser commands', async () => {
      bridge.registerBridge({ companyId: 'comp_a', deviceId: 'dev_1', userId: 'owner' });
      let cmdId = '';
      const p = bridge.dispatchCommand({
        companyId: 'comp_a',
        kind: 'browser',
        action: 'open',
        userId: 'owner',
        payload: { profileId: 'swan', url: 'https://maxp.online/auth/login' },
        publishFn: (_cid, _type, data) => {
          cmdId = data.commandId;
        },
      });
      bridge.resolveCommand({
        companyId: 'comp_a',
        commandId: cmdId,
        deviceId: 'dev_1',
        ok: true,
        data: { profileId: 'swan', url: 'https://maxp.online/auth/login', title: 'Login' },
      });
      await p;
      expect(await bridge.getActiveProfileUrlAsync('comp_a', 'owner', 'swan')).toBe('https://maxp.online/auth/login');
      expect(await bridge.getActiveProfileUrlAsync('comp_a', 'other', 'swan')).toBeNull();
    });
  });

  describe('multi-device controls (same user on two PCs)', () => {
    const send = (extra = {}) => {
      let frame = null;
      const promise = bridge.dispatchCommand({
        companyId: 'comp_a',
        kind: 'browser',
        action: 'open',
        userId: 'owner',
        timeoutMs: 2_000,
        publishFn: (_cid, _type, data) => {
          frame = data;
        },
        ...extra,
      });
      promise.catch(() => {});
      return { promise, frame: () => frame };
    };

    beforeEach(async () => {
      await bridge.registerBridgeAsync({ companyId: 'comp_a', deviceId: 'pc_office', deviceName: 'OFFICE-PC', userId: 'owner' });
      await bridge.registerBridgeAsync({ companyId: 'comp_a', deviceId: 'pc_home', deviceName: 'HOME-LAPTOP', userId: 'owner' });
    });

    test('asks for disambiguation (409) when 2 PCs are online with no default, then routes cleanly once default or targetDeviceId is set', async () => {
      const ambig = send();
      await expect(ambig.promise).rejects.toMatchObject({ code: 'DESKTOP_DEVICE_AMBIGUOUS', statusCode: 409 });
      expect(ambig.frame()).toBeNull();

      // Explicit targetDeviceId works immediately
      const targeted = send({ targetDeviceId: 'pc_home' });
      expect(targeted.frame().targetDeviceId).toBe('pc_home');
      bridge.resolveCommand({ companyId: 'comp_a', commandId: targeted.frame().commandId, deviceId: 'pc_home', ok: true });
      await expect(targeted.promise).resolves.toMatchObject({ ok: true, deviceId: 'pc_home' });

      // Setting default device resolves automatic routing
      await bridge.updateDesktopDeviceOptionsAsync({
        companyId: 'comp_a',
        userId: 'owner',
        deviceId: 'pc_office',
        isDefault: true,
      });
      const routed = send();
      expect(routed.frame().targetDeviceId).toBe('pc_office');
      bridge.resolveCommand({ companyId: 'comp_a', commandId: routed.frame().commandId, deviceId: 'pc_office', ok: true });
      await expect(routed.promise).resolves.toMatchObject({ ok: true, deviceId: 'pc_office' });
    });

    test('enforces per-device mutating action lock (DESKTOP_DEVICE_BUSY) while allowing parallel commands on second PC', async () => {
      const first = send({ targetDeviceId: 'pc_office', action: 'click' });
      const secondSame = send({ targetDeviceId: 'pc_office', action: 'type' });
      const secondOther = send({ targetDeviceId: 'pc_home', action: 'click' });

      await expect(secondSame.promise).rejects.toMatchObject({ code: 'DESKTOP_DEVICE_BUSY', statusCode: 409 });
      expect(secondOther.frame().targetDeviceId).toBe('pc_home');

      bridge.resolveCommand({ companyId: 'comp_a', commandId: first.frame().commandId, deviceId: 'pc_office', ok: true });
      bridge.resolveCommand({ companyId: 'comp_a', commandId: secondOther.frame().commandId, deviceId: 'pc_home', ok: true });
      await expect(first.promise).resolves.toMatchObject({ ok: true });
      await expect(secondOther.promise).resolves.toMatchObject({ ok: true });

      // After unlock, pc_office accepts new mutating action
      const after = send({ targetDeviceId: 'pc_office', action: 'click' });
      bridge.resolveCommand({ companyId: 'comp_a', commandId: after.frame().commandId, deviceId: 'pc_office', ok: true });
      await expect(after.promise).resolves.toMatchObject({ ok: true });
    });

    test('enforces Remote Control toggle OFF and Exclusive vs Multi-Device user policy', async () => {
      // Switch to exclusive mode with pc_office active -> pc_home paused
      const excl = await bridge.setUserDesktopPolicyAsync({
        companyId: 'comp_a',
        userId: 'owner',
        multiDeviceMode: 'exclusive',
        activeDeviceId: 'pc_office',
      });
      expect(excl.multiDeviceMode).toBe('exclusive');
      expect(excl.activeDeviceId).toBe('pc_office');

      const blockedHome = send({ targetDeviceId: 'pc_home' });
      await expect(blockedHome.promise).rejects.toMatchObject({ code: 'DESKTOP_REMOTE_DISABLED', statusCode: 403 });

      // Auto-dispatch picks the sole active device pc_office without ambiguity
      const okOffice = send();
      expect(okOffice.frame().targetDeviceId).toBe('pc_office');
      bridge.resolveCommand({ companyId: 'comp_a', commandId: okOffice.frame().commandId, deviceId: 'pc_office', ok: true });
      await expect(okOffice.promise).resolves.toMatchObject({ ok: true });

      // Enabling pc_home while in exclusive mode auto-pauses pc_office
      await bridge.updateDesktopDeviceOptionsAsync({
        companyId: 'comp_a',
        userId: 'owner',
        deviceId: 'pc_home',
        remoteControlEnabled: true,
      });
      const blockedOffice = send({ targetDeviceId: 'pc_office' });
      await expect(blockedOffice.promise).rejects.toMatchObject({ code: 'DESKTOP_REMOTE_DISABLED', statusCode: 403 });

      // Switching back to multi re-enables both
      const multi = await bridge.setUserDesktopPolicyAsync({
        companyId: 'comp_a',
        userId: 'owner',
        multiDeviceMode: 'multi',
      });
      expect(multi.multiDeviceMode).toBe('multi');
      expect(multi.routing.remoteEnabledOnlineCount).toBe(2);
    });

    test('45s heartbeat NEVER re-enables a remotely paused PC and NEVER hijacks exclusive mode across PM2 workers', async () => {
      // Shared cluster Redis mock supporting hget/hset/hgetall/set(NX)/get/del
      const hashes = new Map();
      const strings = new Map();
      const makeRedis = () => ({
        status: 'ready',
        hset: async (k, f, v) => {
          if (!hashes.has(k)) hashes.set(k, new Map());
          hashes.get(k).set(f, v);
        },
        hget: async (k, f) => hashes.get(k)?.get(f) ?? null,
        hgetall: async (k) => Object.fromEntries(hashes.get(k) || []),
        hdel: async (k, ...fields) => fields.forEach((f) => hashes.get(k)?.delete(f)),
        expire: async () => 1,
        set: async (k, v, ...args) => {
          const isNx = args.includes('NX');
          if (isNx && strings.has(k)) return null;
          strings.set(k, v);
          return 'OK';
        },
        get: async (k) => strings.get(k) ?? null,
        del: async (k) => {
          strings.delete(k);
          return 1;
        },
      });

      const makeWorker = (redis) => {
        let mod;
        jest.isolateModules(() => {
          mod = require('../../services/agentDesktopBridgeService');
        });
        mod._setRedisClientsForTests(redis, null);
        return mod;
      };

      const sharedRedis = makeRedis();
      const workerA = makeWorker(sharedRedis);
      const workerB = makeWorker(sharedRedis);

      await workerA.registerBridgeAsync({ companyId: 'comp_c', deviceId: 'pc_1', deviceName: 'OFFICE', userId: 'u1', connectReason: 'startup' });
      await workerA.registerBridgeAsync({ companyId: 'comp_c', deviceId: 'pc_2', deviceName: 'HOME', userId: 'u1', connectReason: 'startup' });

      // 1. User pauses pc_2 from pc_1 in multi mode -> pc_2 sends 45s heartbeat (even if stale client sent remoteControlEnabled: true)
      await workerA.updateDesktopDeviceOptionsAsync({
        companyId: 'comp_c',
        userId: 'u1',
        deviceId: 'pc_2',
        remoteControlEnabled: false,
      });
      await workerB.registerBridgeAsync({
        companyId: 'comp_c',
        deviceId: 'pc_2',
        deviceName: 'HOME',
        userId: 'u1',
        connectReason: 'heartbeat',
        remoteControlEnabled: true,
      });
      await expect(
        workerA.dispatchCommand({ companyId: 'comp_c', kind: 'browser', action: 'open', userId: 'u1', targetDeviceId: 'pc_2', publishFn: () => {} }),
      ).rejects.toMatchObject({ code: 'DESKTOP_REMOTE_DISABLED', statusCode: 403 });

      // 2. Exclusive mode active on pc_1 -> pc_2 heartbeat hitting Worker B (cold RAM) MUST NOT hijack exclusive ownership
      await workerA.setUserDesktopPolicyAsync({
        companyId: 'comp_c',
        userId: 'u1',
        multiDeviceMode: 'exclusive',
        activeDeviceId: 'pc_1',
      });
      await workerB.registerBridgeAsync({
        companyId: 'comp_c',
        deviceId: 'pc_2',
        deviceName: 'HOME',
        userId: 'u1',
        connectReason: 'heartbeat',
      });
      // Even a reconnect claiming 'startup' while cluster Redis still shows pc_2 alive must not hijack
      await workerB.registerBridgeAsync({
        companyId: 'comp_c',
        deviceId: 'pc_2',
        deviceName: 'HOME',
        userId: 'u1',
        connectReason: 'startup',
      });
      const pol = await workerB.getUserDesktopPolicyAsync('comp_c', 'u1');
      expect(pol.activeDeviceId).toBe('pc_1');

      // 3. Cross-worker Redis lock: Worker A starts mutating click on pc_1 -> Worker B gets DESKTOP_DEVICE_BUSY
      let cmdId = '';
      const pA = workerA.dispatchCommand({
        companyId: 'comp_c',
        kind: 'browser',
        action: 'click',
        userId: 'u1',
        targetDeviceId: 'pc_1',
        timeoutMs: 3_000,
        publishFn: (_cid, _type, data) => {
          cmdId = data.commandId;
        },
      });
      await new Promise((r) => setTimeout(r, 15));
      expect(cmdId).toMatch(/^dcmd_/);

      await expect(
        workerB.dispatchCommand({
          companyId: 'comp_c',
          kind: 'browser',
          action: 'type',
          userId: 'u1',
          targetDeviceId: 'pc_1',
          publishFn: () => {},
        }),
      ).rejects.toMatchObject({ code: 'DESKTOP_DEVICE_BUSY', statusCode: 409 });

      // Resolving via Worker A releases cluster lock immediately so Worker B can run next
      workerA.resolveCommand({ companyId: 'comp_c', commandId: cmdId, deviceId: 'pc_1', ok: true });
      await expect(pA).resolves.toMatchObject({ ok: true });

      let cmdB = '';
      const pB = workerB.dispatchCommand({
        companyId: 'comp_c',
        kind: 'browser',
        action: 'type',
        userId: 'u1',
        targetDeviceId: 'pc_1',
        timeoutMs: 3_000,
        publishFn: (_cid, _type, data) => {
          cmdB = data.commandId;
        },
      });
      await new Promise((r) => setTimeout(r, 15));
      workerB.resolveCommand({ companyId: 'comp_c', commandId: cmdB, deviceId: 'pc_1', ok: true });
      await expect(pB).resolves.toMatchObject({ ok: true });
    });
  });
});
