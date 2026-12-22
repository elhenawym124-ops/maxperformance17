const { createStepTimer, startStepTimer } = require('../../utils/stepTimer');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const parse = (header) =>
  Object.fromEntries(header.split(', ').map((part) => part.split(';dur=')).map(([n, d]) => [n, Number(d)]));

describe('stepTimer', () => {
  test('marks sequential steps, tracks parallel ones and passes values through', async () => {
    const timer = createStepTimer();
    await wait(20);
    timer.mark('first');
    const [a, b] = await Promise.all([
      timer.track('slow', wait(60).then(() => 'a')),
      timer.track('fast', wait(20).then(() => 'b')),
    ]);
    timer.mark('main');

    expect([a, b]).toEqual(['a', 'b']);
    const steps = parse(timer.header());
    expect(steps.first).toBeGreaterThanOrEqual(15);
    expect(steps.slow).toBeGreaterThan(steps.fast);
    expect(steps.main).toBeGreaterThanOrEqual(steps.slow - 5);
    expect(steps.total).toBeGreaterThanOrEqual(steps.first + steps.main - 1);
  });

  test('a rejected step still rejects, and is still timed', async () => {
    const timer = createStepTimer();
    await expect(timer.track('bad', Promise.reject(new Error('db down')))).rejects.toThrow('db down');
    expect(timer.header()).toMatch(/^bad;dur=\d+\.\d, total;dur=\d+\.\d$/);
  });

  test('middleware attaches a timer and continues', () => {
    const req = {};
    const next = jest.fn();
    startStepTimer(req, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.stepTimer.header()).toMatch(/^total;dur=/);
  });
});
