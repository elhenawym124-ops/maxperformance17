const EventEmitter = require('events');
const { createTeamRoomEventBus, parseEventCursor } = require('../../services/teamRoomEventBus');

/**
 * Minimal in-memory Redis Streams + KV + Pub/Sub broker shared between two simulated PM2 workers
 * (Worker A & Worker B) to verify zero split-brain across processes.
 */
function createFakeRedisBroker() {
  const kv = new Map();
  const streams = new Map();
  const bus = new EventEmitter();

  function makeClient() {
    const subEmitter = new EventEmitter();
    const subscribed = new Set();

    const onBrokerMsg = (channel, msg) => {
      if (subscribed.has(channel)) {
        subEmitter.emit('message', channel, msg);
      }
    };
    bus.on('pub', onBrokerMsg);

    return {
      status: 'ready',
      on: (...args) => subEmitter.on(...args),
      once: (...args) => subEmitter.once(...args),
      off: (...args) => subEmitter.off(...args),
      emit: (...args) => subEmitter.emit(...args),
      async set(key, val, ...args) {
        const hasNx = args.some((a) => String(a).toUpperCase() === 'NX');
        if (hasNx && kv.has(key)) {
          return null;
        }
        kv.set(key, String(val));
        return 'OK';
      },
      async get(key) {
        return kv.has(key) ? kv.get(key) : null;
      },
      async del(...keys) {
        let count = 0;
        for (const k of keys) {
          if (kv.delete(k)) count += 1;
          if (streams.delete(k)) count += 1;
        }
        return count;
      },
      async expire() {
        return 1;
      },
      async eval(script, _numKeys, key, arg1, arg2) {
        const cur = kv.has(key) ? kv.get(key) : null;
        if (script.includes("redis.call('del'")) {
          if (cur === String(arg1)) {
            kv.delete(key);
            return 1;
          }
          return 0;
        }
        if (script.includes("redis.call('pexpire'")) {
          if (cur === String(arg1)) {
            return arg2 ? 1 : 1;
          }
          return 0;
        }
        return 0;
      },
      async xadd(key, ...rest) {
        // Expect: MAXLEN ~ 500 * k1 v1 k2 v2 ...
        const starIdx = rest.indexOf('*');
        const fields = starIdx >= 0 ? rest.slice(starIdx + 1) : rest;
        if (!streams.has(key)) streams.set(key, []);
        const list = streams.get(key);
        const id = `${Date.now()}-${list.length}`;
        list.push([id, fields]);
        return id;
      },
      async xrange(key) {
        return streams.get(key) || [];
      },
      async publish(channel, message) {
        bus.emit('pub', channel, message);
        return 1;
      },
      async subscribe(channel) {
        subscribed.add(channel);
        return 1;
      },
      async unsubscribe(channel) {
        subscribed.delete(channel);
        return 1;
      },
      _subscribed: subscribed,
    };
  }

  return { makeClient, kv, streams };
}

describe('teamRoomEventBus — PM2 cross-worker Redis Streams & Pub/Sub', () => {
  test('Worker B replays missed frames after Last-Event-ID and streams live events from Worker A until team_finished', async () => {
    const broker = createFakeRedisBroker();
    const workerA = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });
    const workerB = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });

    await workerA.registerRun('run_pm2_1', 'comp_1', { traceId: 'tr_1' });
    workerA.publishEvent('run_pm2_1', 'room_created', { roomId: 'r1', runId: 'run_pm2_1' }); // seq 1
    workerA.publishEvent('run_pm2_1', 'plan_updated', { plan: [{ id: 'a', status: 'running' }] }); // seq 2

    // Wait a tick for async Redis XADD to settle
    await new Promise((r) => setTimeout(r, 20));

    // Foreign tenant on Worker B must be denied
    const foreign = await workerB.subscribeRun('comp_foreign', 'run_pm2_1', { lastEventId: 0, onEvent: () => {} });
    expect(foreign).toBeNull();

    // Same tenant on Worker B reconnects with Last-Event-ID: 1 -> should skip seq 1, replay seq 2, and stream seq 3+4 live
    const received = [];
    const sub = await workerB.subscribeRun('comp_1', 'run_pm2_1', {
      lastEventId: 1,
      onEvent: (type, payload) => received.push({ type, seq: payload.seq }),
    });
    expect(sub).not.toBeNull();
    expect(sub.isRemote).toBe(true);

    workerA.publishEvent('run_pm2_1', 'agent_step_result', { agentId: 'inv', summary: 'ok' }); // seq 3
    workerA.publishEvent('run_pm2_1', 'team_finished', { synthesis: 'done' }); // seq 4

    await sub.donePromise;
    sub.unsubscribe();

    expect(received.map((e) => e.seq)).toEqual([2, 3, 4]);
    expect(received.map((e) => e.type)).toEqual(['plan_updated', 'agent_step_result', 'team_finished']);
  });

  test('Worker B Stop request reaches Worker A stop handler via Redis Pub/Sub and enforces tenant isolation', async () => {
    const broker = createFakeRedisBroker();
    const workerA = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });
    const workerB = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });

    await workerA.registerRun('run_stop_1', 'comp_1', { traceId: 'tr_stop' });
    const onStop = jest.fn();
    const cleanup = await workerA.onStopSignal('run_stop_1', onStop);

    // Wrong tenant cannot stop Worker A's run
    const denied = await workerB.requestStop('comp_other', 'run_stop_1');
    expect(denied.stopped).toBe(false);
    expect(onStop).not.toHaveBeenCalled();

    // Authorized tenant on Worker B stops Worker A cleanly
    const ok = await workerB.requestStop('comp_1', 'run_stop_1');
    expect(ok.stopped).toBe(true);
    expect(ok.remote).toBe(true);
    expect(onStop).toHaveBeenCalledTimes(1);

    cleanup();
  });

  test('C4: reused runId after requestStop clears stale stopKey/streamKey, increments epoch, and never shadows new worker epoch', async () => {
    const broker = createFakeRedisBroker();
    const workerA = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });
    const workerB = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });

    // Epoch 1 on Worker A gets stopped and finishes
    const meta1 = await workerA.registerRun('run_reuse_1', 'comp_1', { traceId: 'tr_1' });
    expect(meta1.epoch).toBe(1);
    const onStopEpoch1 = jest.fn();
    const cleanup1 = await workerA.onStopSignal('run_reuse_1', onStopEpoch1);

    await workerB.requestStop('comp_1', 'run_reuse_1');
    expect(onStopEpoch1).toHaveBeenCalledTimes(1);
    expect(broker.kv.get('maxp:team:stop:run_reuse_1')).toBe('1');
    workerA.publishEvent('run_reuse_1', 'plan_ready', { plan: [] });
    await new Promise((r) => setTimeout(r, 20));
    cleanup1();

    // L1: plan_ready maps to status 'awaiting_plan' (not 'completed')
    const pausedMeta = JSON.parse(broker.kv.get('maxp:team:meta:run_reuse_1'));
    expect(pausedMeta.status).toBe('awaiting_plan');

    // Epoch 2 starts on Worker B with the SAME runId -> must clear stale stopKey & streamKey and bump epoch to 2
    const meta2 = await workerB.registerRun('run_reuse_1', 'comp_1', { traceId: 'tr_1' });
    expect(meta2.epoch).toBe(2);
    expect(broker.kv.has('maxp:team:stop:run_reuse_1')).toBe(false);
    expect(broker.streams.has('maxp:team:stream:run_reuse_1')).toBe(false);

    const onStopEpoch2 = jest.fn();
    const cleanup2 = await workerB.onStopSignal('run_reuse_1', onStopEpoch2);
    expect(onStopEpoch2).not.toHaveBeenCalled();

    // Worker A still had finished epoch 1 locally -> must NOT shadow active epoch 2 on Worker B
    const fetchedFromA = await workerA.getRunMeta('run_reuse_1');
    expect(fetchedFromA.epoch).toBe(2);
    expect(fetchedFromA.status).toBe('running');

    const received = [];
    const sub = await workerA.subscribeRun('comp_1', 'run_reuse_1', {
      lastEventId: 0,
      onEvent: (type, payload) => received.push({ type, seq: payload.seq }),
    });
    expect(sub).not.toBeNull();
    expect(sub.isRemote).toBe(true);

    workerB.publishEvent('run_reuse_1', 'agent_step_result', { agentId: 'inv', summary: 'epoch 2' });
    workerB.publishEvent('run_reuse_1', 'team_finished', { synthesis: 'epoch 2 done' });
    await sub.donePromise;
    sub.unsubscribe();
    cleanup2();

    expect(received.map((e) => e.type)).toEqual(['agent_step_result', 'team_finished']);
    expect(received.map((e) => e.seq)).toEqual([1, 2]);
  });

  test('C3: acquireRunLock / releaseRunLock enforces mutual exclusion across workers', async () => {
    const broker = createFakeRedisBroker();
    const workerA = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });
    const workerB = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });

    expect(await workerA.acquireRunLock('run_lock_1', 60)).toBe(true);
    expect(await workerB.acquireRunLock('run_lock_1', 60)).toBe(false);

    // Worker B cannot release Worker A's lock
    await workerB.releaseRunLock('run_lock_1');
    expect(await workerB.acquireRunLock('run_lock_1', 60)).toBe(false);

    // Worker A releases -> Worker B can now acquire
    await workerA.releaseRunLock('run_lock_1');
    expect(await workerB.acquireRunLock('run_lock_1', 60)).toBe(true);
    await workerB.releaseRunLock('run_lock_1');
  });

  test('H9, C6, M4: excludes ephemeral deltas from durable stream, detects eviction gaps, auto-resubscribes on subClient ready, and closes on missing metaKey', async () => {
    const broker = createFakeRedisBroker();
    const cmdA = broker.makeClient();
    const subA = broker.makeClient();
    const cmdB = broker.makeClient();
    const subB = broker.makeClient();
    const workerA = createTeamRoomEventBus({ redis: cmdA, subRedis: subA });
    const workerB = createTeamRoomEventBus({ redis: cmdB, subRedis: subB });

    await workerA.registerRun('run_ephemeral_1', 'comp_1');
    workerA.publishEvent('run_ephemeral_1', 'room_created', { roomId: 'r1' }); // durable seq 1
    const deltaRes = workerA.publishEvent('run_ephemeral_1', 'agent_activity', { kind: 'text_delta', delta: 'chunk1' });
    const synthDeltaRes = workerA.publishEvent('run_ephemeral_1', 'synthesis_delta', { delta: 'synth1' });
    workerA.publishEvent('run_ephemeral_1', 'agent_step_result', { agentId: 'a1', summary: 'ok' }); // durable seq 2

    expect(deltaRes.ephemeral).toBe(true);
    expect(synthDeltaRes.ephemeral).toBe(true);

    await new Promise((r) => setTimeout(r, 20));

    // Durable stream must contain ONLY the 2 milestone events, never the deltas
    const streamRows = await workerB.readStreamEvents('run_ephemeral_1', 0);
    expect(streamRows.map((e) => e.type)).toEqual(['room_created', 'agent_step_result']);
    expect(streamRows.map((e) => e.seq)).toEqual([1, 2]);

    // Live remote subscriber still receives ephemeral deltas AND auto-resubscribes after subClient 'ready'
    const liveTypes = [];
    const sub = await workerB.subscribeRun('comp_1', 'run_ephemeral_1', {
      lastEventId: 2,
      livenessIntervalMs: 60,
      onEvent: (type) => liveTypes.push(type),
    });
    expect(sub.replayGap).toBe(false);

    // Simulate subClient reconnect dropping subscriptions then firing 'ready'
    subB._subscribed.clear();
    subB.emit('ready');
    await new Promise((r) => setTimeout(r, 10));
    expect(subB._subscribed.has('maxp:team:pubsub:run_ephemeral_1')).toBe(true);

    workerA.publishEvent('run_ephemeral_1', 'synthesis_delta', { delta: 'live delta' });
    await new Promise((r) => setTimeout(r, 20));
    expect(liveTypes).toContain('synthesis_delta');

    // Simulate crashed Worker A (metaKey expired/deleted) -> liveness timer closes remote stream cleanly
    broker.kv.delete('maxp:team:meta:run_ephemeral_1');
    await sub.donePromise;
    sub.unsubscribe();

    // Eviction gap detection: if stream starts at seq 5 and client requests afterSeq 1 -> replayGap = true
    await workerA.registerRun('run_gap_1', 'comp_1');
    const localEntry = workerA._localRuns.get('run_gap_1');
    localEntry.events.push({ seq: 5, type: 'agent_step_result', payload: { seq: 5, type: 'agent_step_result' } });
    const gapEvents = [];
    const gapSub = await workerA.subscribeRun('comp_1', 'run_gap_1', {
      lastEventId: 1,
      onEvent: (t) => gapEvents.push(t),
    });
    expect(gapSub.replayGap).toBe(true);
    expect(gapEvents).toEqual(['agent_step_result']);
    gapSub.unsubscribe();
  });

  test('R2-H6: epoch-scoped streamKey prevents Epoch 1 contamination, compound epoch:seq cursor resets across epochs, and localRuns.delete checks identity', async () => {
    const broker = createFakeRedisBroker();
    const workerA = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });
    const workerB = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });

    // Epoch 1 on Worker A
    await workerA.registerRun('run_epoch_iso', 'comp_1');
    const p1 = workerA.publishEvent('run_epoch_iso', 'room_created', { roomId: 'r1' });
    expect(p1).toEqual({ seq: 1, eventId: '1:1', epoch: 1 });
    await new Promise((r) => setTimeout(r, 15));
    expect(broker.streams.has('maxp:team:stream:run_epoch_iso:e1')).toBe(true);

    // Attach a local subscriber on Epoch 1, then finish Epoch 1
    const epoch1Sub = await workerA.subscribeRun('comp_1', 'run_epoch_iso', {
      lastEventId: '1:1',
      onEvent: () => {},
    });
    workerA.publishEvent('run_epoch_iso', 'plan_ready', { plan: [] });
    await new Promise((r) => setTimeout(r, 15));

    // Epoch 2 registers on Worker A (same worker) -> replaces localRuns with Epoch 2 entry
    await workerA.registerRun('run_epoch_iso', 'comp_1');
    const epoch2Entry = workerA._localRuns.get('run_epoch_iso');
    expect(epoch2Entry.epoch).toBe(2);

    // Calling unsubscribe() on the old Epoch 1 handle must NOT delete Epoch 2 from localRuns!
    epoch1Sub.unsubscribe();
    expect(workerA._localRuns.get('run_epoch_iso')).toBe(epoch2Entry);

    // Simulate a lagging Epoch 1 xadd landing directly in :e1 AND a corrupted wrong-epoch frame in :e2
    const p2 = workerA.publishEvent('run_epoch_iso', 'plan_updated', { plan: [{ id: 'w2' }] });
    expect(p2).toEqual({ seq: 1, eventId: '2:1', epoch: 2 });
    workerA.publishEvent('run_epoch_iso', 'agent_step_result', { agentId: 'inv', summary: 'w2' }); // 2:2
    await new Promise((r) => setTimeout(r, 15));

    // Inject a stale epoch=1 frame into :e2 to verify readStreamEvents filters by targetEpoch
    const e2Stream = broker.streams.get('maxp:team:stream:run_epoch_iso:e2');
    e2Stream.push(['999-0', ['seq', '99', 'epoch', '1', 'type', 'team_error', 'payload', JSON.stringify({ epoch: 1, type: 'team_error' })]]);

    // Client sends stale Epoch 1 cursor ("1:25") while subscribing to Epoch 2 on Worker B
    // -> must reset afterSeq = 0, ignore wrong-epoch frame, and replay Epoch 2 from seq=1!
    expect(parseEventCursor('1:25', 2)).toEqual({ afterSeq: 0, clientEpoch: 1, epochReset: true });
    expect(parseEventCursor('2:1', 2)).toEqual({ afterSeq: 1, clientEpoch: 2, epochReset: false });

    const replayed = [];
    const subB = await workerB.subscribeRun('comp_1', 'run_epoch_iso', {
      lastEventId: '1:25',
      onEvent: (type, payload) => replayed.push({ type, eventId: payload.eventId, epoch: payload.epoch }),
    });
    workerA.publishEvent('run_epoch_iso', 'team_finished', { synthesis: 'done' }); // 2:3
    await subB.donePromise;
    subB.unsubscribe();

    expect(replayed).toEqual([
      { type: 'plan_updated', eventId: '2:1', epoch: 2 },
      { type: 'agent_step_result', eventId: '2:2', epoch: 2 },
      { type: 'team_finished', eventId: '2:3', epoch: 2 },
    ]);
  });

  test('R2-H6: onStopSignal registers channel listener even when subClient connects after cmdClient', async () => {
    const broker = createFakeRedisBroker();
    const cmdA = broker.makeClient();
    const subA = broker.makeClient();
    subA.status = 'connecting'; // Not ready yet when onStopSignal is invoked!
    const workerA = createTeamRoomEventBus({ redis: cmdA, subRedis: subA });
    const workerB = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });

    await workerA.registerRun('run_late_sub', 'comp_1');
    const onStop = jest.fn();
    const cleanup = await workerA.onStopSignal('run_late_sub', onStop);

    // subClient finishes handshake 5ms later and emits 'ready' -> auto-subscribes stopChannel!
    subA.status = 'ready';
    subA.emit('ready');
    await new Promise((r) => setTimeout(r, 10));

    const res = await workerB.requestStop('comp_1', 'run_late_sub');
    expect(res.stopped).toBe(true);
    expect(onStop).toHaveBeenCalledTimes(1);
    cleanup();
  });

  test('R2-H2: requestStop ignores awaiting_approval runs and updateRunMetaStatus transitions meta to stopped', async () => {
    const broker = createFakeRedisBroker();
    const workerA = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });
    const workerB = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });

    await workerA.registerRun('run_cp_meta', 'comp_1');
    workerA.publishEvent('run_cp_meta', 'checkpoint_paused', { drafts: [] });
    await new Promise((r) => setTimeout(r, 20));

    // Meta is 'awaiting_approval' in Redis -> requestStop must return stopped: false so stopTeamRun updates Postgres!
    const stopRes = await workerB.requestStop('comp_1', 'run_cp_meta');
    expect(stopRes).toEqual({ stopped: false, status: 'awaiting_approval' });

    await workerB.updateRunMetaStatus('run_cp_meta', 'stopped');
    const meta = await workerB.getRunMeta('run_cp_meta');
    expect(meta.status).toBe('stopped');
  });

  test('R2-H6 & R2-C2: renewRunLock, hasRunLock, and acquireConflictGroupLock / releaseConflictGroupLock enforce owner safety in Redis and local mode', async () => {
    const broker = createFakeRedisBroker();
    const workerA = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });
    const workerB = createTeamRoomEventBus({ redis: broker.makeClient(), subRedis: broker.makeClient() });

    // Run lock renewal + hasRunLock
    expect(await workerB.hasRunLock('run_renew_1')).toBe(false);
    expect(await workerA.acquireRunLock('run_renew_1', 60)).toBe(true);
    expect(await workerB.hasRunLock('run_renew_1')).toBe(true);
    expect(await workerA.renewRunLock('run_renew_1', 600)).toBe(true);
    expect(await workerB.renewRunLock('run_renew_1', 600)).toBe(false);
    await workerA.releaseRunLock('run_renew_1');
    expect(await workerB.hasRunLock('run_renew_1')).toBe(false);

    // Conflict-group lock across workers (Redis mode)
    const lockA = await workerA.acquireConflictGroupLock('comp_1', 'run_1', 'cg_1', 60);
    expect(lockA.acquired).toBe(true);
    expect(lockA.token).toBeTruthy();

    const lockB = await workerB.acquireConflictGroupLock('comp_1', 'run_1', 'cg_1', 60);
    expect(lockB).toEqual({ acquired: false, token: null });

    // Wrong token cannot release
    await workerB.releaseConflictGroupLock('comp_1', 'run_1', 'cg_1', 'wrong-token');
    expect((await workerB.acquireConflictGroupLock('comp_1', 'run_1', 'cg_1', 60)).acquired).toBe(false);

    // Owner releases -> Worker B can now acquire
    await workerA.releaseConflictGroupLock('comp_1', 'run_1', 'cg_1', lockA.token);
    const lockB2 = await workerB.acquireConflictGroupLock('comp_1', 'run_1', 'cg_1', 60);
    expect(lockB2.acquired).toBe(true);
    await workerB.releaseConflictGroupLock('comp_1', 'run_1', 'cg_1', lockB2.token);

    // Single-node / local fallback (no Redis)
    const localBus = createTeamRoomEventBus({ useGlobalRedis: false });
    const l1 = await localBus.acquireConflictGroupLock('comp_1', 'run_1', 'cg_local', 60);
    expect(l1.acquired).toBe(true);
    const l2 = await localBus.acquireConflictGroupLock('comp_1', 'run_1', 'cg_local', 60);
    expect(l2.acquired).toBe(false);
    await localBus.releaseConflictGroupLock('comp_1', 'run_1', 'cg_local', 'bad-token');
    expect((await localBus.acquireConflictGroupLock('comp_1', 'run_1', 'cg_local', 60)).acquired).toBe(false);
    await localBus.releaseConflictGroupLock('comp_1', 'run_1', 'cg_local', l1.token);
    const l3 = await localBus.acquireConflictGroupLock('comp_1', 'run_1', 'cg_local', 60);
    expect(l3.acquired).toBe(true);
    await localBus.releaseConflictGroupLock('comp_1', 'run_1', 'cg_local', l3.token);
  });
});
