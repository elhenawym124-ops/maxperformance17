const EventEmitter = require('events');
const { createTeamRoomEventBus } = require('../../services/teamRoomEventBus');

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
});
