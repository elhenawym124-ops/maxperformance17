const {
  resolveDelayMs,
  accumulate,
  accumulateChannel,
  flushSessionKeys,
  supersededBy,
  onlyReadTools,
  DEBOUNCE_MS,
  __setRedisClientForTesting,
  __resetForTesting,
} = require('../../services/facebookDebounceService');

function createMockRedis() {
  const strings = new Map();
  const lists = new Map();

  return {
    async rpush(key, val) {
      const arr = lists.get(key) || [];
      arr.push(val);
      lists.set(key, arr);
      return arr.length;
    },
    async llen(key) {
      return (lists.get(key) || []).length;
    },
    async lrange(key) {
      return [...(lists.get(key) || [])];
    },
    async expire() {
      return 1;
    },
    async incr(key) {
      const next = (parseInt(strings.get(key), 10) || 0) + 1;
      strings.set(key, String(next));
      return next;
    },
    async get(key) {
      return strings.has(key) ? strings.get(key) : null;
    },
    async set(key, val, ...args) {
      const hasNx = args.includes('NX');
      if (hasNx && strings.has(key)) return null;
      strings.set(key, String(val));
      return 'OK';
    },
    async eval(script, numKeys, ...args) {
      if (script.includes('RPUSH')) {
        const [qKey, verKey, firstKey, lastKey, serialized, nowMs] = args;
        const arr = lists.get(qKey) || [];
        arr.push(serialized);
        lists.set(qKey, arr);
        const ver = (parseInt(strings.get(verKey), 10) || 0) + 1;
        strings.set(verKey, String(ver));
        if (!strings.has(firstKey)) strings.set(firstKey, String(nowMs));
        strings.set(lastKey, String(nowMs));
        return [arr.length, ver, strings.get(firstKey)];
      }
      if (script.includes('LRANGE')) {
        const [qKey, firstKey, lastKey] = args;
        const items = lists.get(qKey) || [];
        if (items.length > 0) {
          lists.delete(qKey);
          strings.delete(firstKey);
          if (lastKey) strings.delete(lastKey);
        }
        return items;
      }
      if (script.includes("redis.call('GET', KEYS[1]) == ARGV[1]")) {
        const [lockKey, token] = args;
        if (strings.get(lockKey) === token) {
          strings.delete(lockKey);
          return 1;
        }
        return 0;
      }
      return null;
    },
  };
}

describe('facebookDebounceService — per-company merge window', () => {
  afterEach(() => {
    __resetForTesting();
    jest.useRealTimers();
  });

  test('missing/invalid delay falls back to the env default', () => {
    expect(resolveDelayMs(undefined)).toBe(DEBOUNCE_MS);
    expect(resolveDelayMs(null)).toBe(DEBOUNCE_MS);
    expect(resolveDelayMs('abc')).toBe(DEBOUNCE_MS);
    expect(resolveDelayMs(-3)).toBe(DEBOUNCE_MS);
  });

  test('seconds are converted to ms and capped at two minutes', () => {
    expect(resolveDelayMs(0)).toBe(0);
    expect(resolveDelayMs(12)).toBe(12000);
    expect(resolveDelayMs(9999)).toBe(120000);
  });

  test('a 0-second window flushes on the next tick (no waiting)', async () => {
    jest.useFakeTimers();
    const onFire = jest.fn();
    accumulate('co:test:zero', { message: 'hi' }, onFire, undefined, undefined, 0);
    jest.runOnlyPendingTimers();
    await Promise.resolve();
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(onFire.mock.calls[0][0]).toHaveLength(1);
  });

  test('messages inside the window are merged into one batch', async () => {
    jest.useFakeTimers();
    const onFire = jest.fn();
    const key = 'co:test:merge';
    accumulate(key, { message: 'one' }, onFire, undefined, undefined, 3);
    accumulate(key, { message: 'two' }, onFire, undefined, undefined, 3);
    accumulate(key, { message: 'three' }, onFire, undefined, undefined, 3);

    jest.advanceTimersByTime(2999);
    await Promise.resolve();
    expect(onFire).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    await Promise.resolve();
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(onFire.mock.calls[0][0].map((entry) => entry.message)).toEqual(['one', 'two', 'three']);
  });

  test('each company keeps its own window', async () => {
    jest.useFakeTimers();
    const fast = jest.fn();
    const slow = jest.fn();
    accumulate('co:fast:1', { message: 'a' }, fast, undefined, undefined, 1);
    accumulate('co:slow:1', { message: 'b' }, slow, undefined, undefined, 20);

    jest.advanceTimersByTime(1000);
    await Promise.resolve();
    expect(fast).toHaveBeenCalledTimes(1);
    expect(slow).not.toHaveBeenCalled();

    jest.advanceTimersByTime(19000);
    await Promise.resolve();
    expect(slow).toHaveBeenCalledTimes(1);
  });
});

describe('facebookDebounceService — max-wait cap, single-flight collect & Redis', () => {
  afterEach(() => {
    __resetForTesting();
    jest.useRealTimers();
  });

  test('strictly honors configured replyDelaySeconds regardless of message text', async () => {
    jest.useFakeTimers();
    const onFire = jest.fn();
    const key = 'co:test:strict-delay';

    accumulate(key, { message: 'السلام عليكم' }, onFire, undefined, undefined, 3);
    jest.advanceTimersByTime(2999);
    await Promise.resolve();
    expect(onFire).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    await Promise.resolve();
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(onFire.mock.calls[0][0].map((e) => e.message)).toEqual(['السلام عليكم']);
  });

  test('continuous rapid messages flush at max-wait cap instead of starving forever', async () => {
    jest.useFakeTimers();
    const onFire = jest.fn();
    const key = 'co:test:maxwait';

    // Base wait 3s -> maxWaitMs is 15000ms. Send 1 message every 2s.
    for (let i = 1; i <= 8; i += 1) {
      accumulate(key, { message: `part-${i}` }, onFire, undefined, undefined, 3);
      jest.advanceTimersByTime(2000);
      await Promise.resolve();
    }

    expect(onFire).toHaveBeenCalledTimes(1);
    expect(onFire.mock.calls[0][0].length).toBeGreaterThanOrEqual(7);
  });

  test('single-flight lock serializes in-flight messages into one collected follow-up turn', async () => {
    jest.useFakeTimers();
    let resolveFirst;
    let activeCount = 0;
    let maxConcurrency = 0;
    const batches = [];

    const onFire = jest.fn(async (entries) => {
      activeCount += 1;
      maxConcurrency = Math.max(maxConcurrency, activeCount);
      batches.push(entries.map((e) => e.message));
      if (batches.length === 1) {
        await new Promise((r) => { resolveFirst = r; });
      }
      activeCount -= 1;
    });

    const key = 'co:test:singleflight';
    accumulate(key, { message: 'first question' }, onFire, undefined, undefined, 2);

    jest.advanceTimersByTime(2000);
    await Promise.resolve();
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(activeCount).toBe(1);

    // Two more messages arrive while first run is still in-flight
    accumulate(key, { message: 'follow-up 1' }, onFire, undefined, undefined, 2);
    jest.advanceTimersByTime(1000);
    accumulate(key, { message: 'follow-up 2' }, onFire, undefined, undefined, 2);
    jest.advanceTimersByTime(5000);
    await Promise.resolve();

    // Must NOT start a second concurrent run while first is still running
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(maxConcurrency).toBe(1);

    // Finish first run -> queued follow-up batch drains immediately as ONE turn
    resolveFirst();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(onFire).toHaveBeenCalledTimes(2);
    expect(maxConcurrency).toBe(1);
    expect(batches).toEqual([
      ['first question'],
      ['follow-up 1', 'follow-up 2'],
    ]);
  });

  test('single-flight releases lock cleanly after onFire error and still processes collected follow-up', async () => {
    jest.useFakeTimers();
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    let rejectFirst;
    const seen = [];

    const onFire = jest.fn(async (entries) => {
      seen.push(entries.map((e) => e.message));
      if (seen.length === 1) {
        await new Promise((_, rej) => { rejectFirst = rej; });
      }
    });

    const key = 'co:test:error-recovery';
    accumulate(key, { message: 'fails' }, onFire, undefined, undefined, 1);
    jest.advanceTimersByTime(1000);
    await Promise.resolve();

    accumulate(key, { message: 'after error' }, onFire, undefined, undefined, 1);
    jest.advanceTimersByTime(2000);
    await Promise.resolve();
    expect(onFire).toHaveBeenCalledTimes(1);

    rejectFirst(new Error('LLM timeout'));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(onFire).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([['fails'], ['after error']]);
    consoleSpy.mockRestore();
  });

  test('accumulateChannel isolates keys by channel and flushSessionKeys clears matching buckets', async () => {
    jest.useFakeTimers();
    const igFire = jest.fn();
    const tgFire = jest.fn();

    accumulateChannel('instagram', 'co1', 'u1:conv1', { message: 'ig-1' }, igFire, 2);
    accumulateChannel('instagram', 'co1', 'u1:conv1', { message: 'ig-2' }, igFire, 2);
    accumulateChannel('telegram', 'co1', 'u1:conv1', { message: 'tg-1' }, tgFire, 2);

    expect(flushSessionKeys(':telegram:')).toBe(1);

    jest.advanceTimersByTime(2000);
    await Promise.resolve();

    expect(igFire).toHaveBeenCalledTimes(1);
    expect(igFire.mock.calls[0][0].map((e) => e.message)).toEqual(['ig-1', 'ig-2']);
    expect(tgFire).not.toHaveBeenCalled();
  });

  test('Redis-backed coalescing merges bursts and enforces distributed single-flight collect', async () => {
    const mockRedis = createMockRedis();
    __setRedisClientForTesting(mockRedis);

    let resolveFirst;
    let activeCount = 0;
    let maxConcurrency = 0;
    const batches = [];

    const onFire = jest.fn(async (entries) => {
      activeCount += 1;
      maxConcurrency = Math.max(maxConcurrency, activeCount);
      batches.push(entries.map((e) => e.message));
      if (batches.length === 1) {
        await new Promise((r) => { resolveFirst = r; });
      }
      activeCount -= 1;
    });

    const key = 'co:redis:conv1';
    accumulate(key, { message: 'r-1' }, onFire, undefined, undefined, 0.05);
    accumulate(key, { message: 'r-2' }, onFire, undefined, undefined, 0.05);

    await new Promise((r) => setTimeout(r, 120));
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(batches[0]).toEqual(['r-1', 'r-2']);

    // Send 2 messages while run #1 holds the Redis lock
    accumulate(key, { message: 'r-3' }, onFire, undefined, undefined, 0.05);
    accumulate(key, { message: 'r-4' }, onFire, undefined, undefined, 0.05);

    await new Promise((r) => setTimeout(r, 120));
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(maxConcurrency).toBe(1);

    // Release run #1 -> collected [r-3, r-4] drains in one follow-up turn
    resolveFirst();
    await new Promise((r) => setTimeout(r, 120));

    expect(onFire).toHaveBeenCalledTimes(2);
    expect(maxConcurrency).toBe(1);
    expect(batches).toEqual([
      ['r-1', 'r-2'],
      ['r-3', 'r-4'],
    ]);
  });
});

describe('facebookDebounceService — outdated replies', () => {
  afterEach(() => {
    __resetForTesting();
    jest.useRealTimers();
  });

  test('only a message the batch does not hold makes the reply outdated', () => {
    const batch = [{ messageId: 'a' }, { fbMessageId: 'b' }];
    expect(supersededBy(batch, [])).toBe(false);
    expect(supersededBy(batch, [{ messageId: 'a' }, { fbMessageId: 'b' }])).toBe(false);
    expect(supersededBy(batch, [{ messageId: 'c' }])).toBe(true);
    expect(supersededBy(batch, [{ message: 'no id' }])).toBe(true);
  });

  test('a reply that only read can be dropped, one that did something cannot', () => {
    expect(onlyReadTools([])).toBe(true);
    expect(onlyReadTools(undefined)).toBe(true);
    expect(onlyReadTools([
      { tool: 'order_lookup' },
      { tool: 'shipment_track' },
      { tool: 'education_info' },
      { tool: 'shipping_customer_answer' },
      { tool: 'courier_status' },
      { tool: 'order_summary' },
      { tool: 'coupon_validate' },
      { tool: 'search_area_by_text' },
    ])).toBe(true);
    expect(onlyReadTools([{ tool: 'order_lookup' }, { tool: 'scheduler_create_job' }])).toBe(false);
    expect(onlyReadTools([{ tool: 'shipping_ticket_create' }])).toBe(false);
    expect(onlyReadTools([{ tool: 'escalate_to_human' }])).toBe(false);
    expect(onlyReadTools([{}])).toBe(false);
  });

  test('a run learns that the customer wrote again while it was running', async () => {
    jest.useFakeTimers();
    let release;
    const answers = [];
    const onFire = jest.fn(async (entries, run) => {
      if (answers.length === 0) await new Promise((r) => { release = r; });
      answers.push(await run.isSuperseded());
    });

    const key = 'co:test:superseded';
    accumulate(key, { message: 'one', messageId: 'm1' }, onFire, undefined, undefined, 1);
    jest.advanceTimersByTime(1000);
    await Promise.resolve();
    accumulate(key, { message: 'replay', messageId: 'm1' }, onFire, undefined, undefined, 1);
    accumulate(key, { message: 'two', messageId: 'm2' }, onFire, undefined, undefined, 1);
    release();
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
    jest.advanceTimersByTime(1000);
    for (let i = 0; i < 4; i += 1) await Promise.resolve();

    expect(answers).toEqual([true, false]);
  });

  test('the same check works through Redis', async () => {
    __setRedisClientForTesting(createMockRedis());
    let release;
    const answers = [];
    const onFire = jest.fn(async (entries, run) => {
      if (answers.length === 0) await new Promise((r) => { release = r; });
      answers.push(await run.isSuperseded());
    });

    const key = 'co:redis:superseded';
    accumulate(key, { message: 'one', messageId: 'm1' }, onFire, undefined, undefined, 0.05);
    await new Promise((r) => setTimeout(r, 120));
    accumulate(key, { message: 'two', messageId: 'm2' }, onFire, undefined, undefined, 0.05);
    await new Promise((r) => setTimeout(r, 120));
    release();
    await new Promise((r) => setTimeout(r, 200));

    expect(answers).toEqual([true, false]);
  });
});
