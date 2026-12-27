/** نفس Idempotency-Key مرتين في نفس اللحظة: طلب واحد فقط يُنفّذ. */
const store = new Map();
const mockRedis = {
  get: jest.fn(async (k) => store.get(k) ?? null),
  set: jest.fn(async (k, v) => { store.set(k, v); return true; }),
  setIfAbsent: jest.fn(async (k, v) => { if (store.has(k)) return false; store.set(k, v); return true; }),
  del: jest.fn(async (k) => store.delete(k)),
};
jest.mock('../../services/redisCacheService', () => mockRedis);
const { requireIdempotency } = require('../../v2/core/idempotency');

const makeReq = (body) => ({
  method: 'POST', baseUrl: '/api/v2', path: '/orders', body, authContext: { companyId: 'c1' },
  headers: { 'idempotency-key': 'key-12345678' },
  get(name) { return this.headers[name.toLowerCase()]; },
  header(name) { return this.headers[name.toLowerCase()]; },
});
const makeRes = () => ({
  statusCode: 200, headers: {}, body: undefined,
  status(c) { this.statusCode = c; return this; },
  json(b) { this.body = b; return this; },
  setHeader(k, v) { this.headers[k] = v; },
});
const start = async (body) => {
  const res = makeRes(); const next = jest.fn();
  await requireIdempotency({ isRequired: true })(makeReq(body), res, next);
  return { res, next, error: next.mock.calls[0]?.[0] };
};

describe('v2 idempotency lock', () => {
  beforeEach(() => store.clear());

  it('runs only one of two simultaneous requests', async () => {
    const results = await Promise.all([start({ a: 1 }), start({ a: 1 })]);
    const passed = results.filter((r) => r.next.mock.calls.length === 1 && !r.error);
    const refused = results.filter((r) => r.error);
    expect(passed).toHaveLength(1);
    expect(refused).toHaveLength(1);
    expect(JSON.stringify(refused[0].error)).toContain('IDEMPOTENCY_IN_PROGRESS');
  });

  it('replays the saved answer and refuses the key with other data', async () => {
    const first = await start({ a: 1 });
    first.res.status(201).json({ id: 'o1' });
    const again = await start({ a: 1 });
    expect(again.next).not.toHaveBeenCalled();
    expect(again.res).toMatchObject({ statusCode: 201, body: { id: 'o1' }, headers: { 'X-Idempotent-Replay': 'true' } });
    expect(JSON.stringify((await start({ a: 2 })).error)).toContain('DIFFERENT_PAYLOAD');
  });

  it('frees the key after a failure', async () => {
    (await start({ a: 1 })).res.status(422).json({ error: 'x' });
    expect((await start({ a: 1 })).error).toBeUndefined();
  });
});
