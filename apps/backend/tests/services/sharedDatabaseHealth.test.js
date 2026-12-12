/**
 * API-HEALTH-STALL-1 regression tests.
 *
 * The health probe must stay read-only and bounded: a saturated Prisma pool
 * (or an uninitialized client) must never turn /api/v1/health into a 5–50s
 * request, and a burst of probes must not consume one pool connection each.
 */
const { healthCheck } = require('../../services/sharedDatabase');

function okClient() {
  return {
    calls: 0,
    $queryRaw() {
      this.calls += 1;
      return Promise.resolve([{ '?column?': 1 }]);
    }
  };
}

function hangingClient() {
  return {
    calls: 0,
    $queryRaw() {
      this.calls += 1;
      return new Promise(() => {});
    }
  };
}

function failingClient() {
  return {
    calls: 0,
    $queryRaw() {
      this.calls += 1;
      return Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:5432'));
    }
  };
}

describe('sharedDatabase.healthCheck (API-HEALTH-STALL-1)', () => {
  test('returns ok with latency/queue stats when the probe succeeds', async () => {
    const client = okClient();

    const result = await healthCheck({ client, force: true });

    expect(result.status).toBe('ok');
    expect(result.latency).toBeGreaterThanOrEqual(0);
    expect(result.queue).toBe(0);
    expect(result.active).toBe(0);
    expect(client.calls).toBe(1);
  });

  test('bounds a hanging probe and reports degraded instead of hanging', async () => {
    const client = hangingClient();

    const startedAt = Date.now();
    const result = await healthCheck({ client, timeoutMs: 60, force: true });
    const elapsed = Date.now() - startedAt;

    expect(result.status).toBe('degraded');
    expect(result.timedOut).toBe(true);
    expect(result.message).toMatch(/exceeded 60ms/);
    expect(elapsed).toBeLessThan(1000);
  });

  test('shares one in-flight probe per client (no connection-per-request)', async () => {
    const client = hangingClient();

    const [first, second] = await Promise.all([
      healthCheck({ client, timeoutMs: 60, force: true }),
      healthCheck({ client, timeoutMs: 60, force: true })
    ]);

    expect(first.status).toBe('degraded');
    expect(second.status).toBe('degraded');
    expect(client.calls).toBe(1);
  });

  test('caches the verdict briefly so probe storms do not hit the pool', async () => {
    const client = okClient();

    const fresh = await healthCheck({ client, force: true });
    const cached = await healthCheck({ client });

    expect(fresh.status).toBe('ok');
    expect(cached.status).toBe('ok');
    expect(cached.cached).toBe(true);
    expect(client.calls).toBe(1);
  });

  test('reports error (and does not cache it) when the probe rejects', async () => {
    const client = failingClient();

    const first = await healthCheck({ client, force: true });
    const second = await healthCheck({ client, force: true });

    expect(first.status).toBe('error');
    expect(first.message).toMatch(/ECONNREFUSED/);
    expect(first.cached).toBeUndefined();
    expect(second.status).toBe('error');
    expect(client.calls).toBe(2);
  });
});
