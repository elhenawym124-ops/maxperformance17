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
      async set(key, val) {
        kv.set(key, String(val));
        return 'OK';
      },
      async get(key) {
        return kv.has(key) ? kv.get(key) : null;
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
    };
  }

  return { makeClient };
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
});
