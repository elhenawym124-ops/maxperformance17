const { resolveDelayMs, accumulate, DEBOUNCE_MS } = require('../../services/facebookDebounceService');

describe('facebookDebounceService — per-company merge window', () => {
  afterEach(() => {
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
