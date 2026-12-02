const { bucketDaily } = require('../../services/social/socialPublishService');

const { describe, it } =
  typeof global.describe === 'function' && typeof global.it === 'function'
    ? { describe: global.describe, it: global.it }
    : require('node:test');
const assert = require('node:assert');

describe('socialPublishService — bucketDaily', () => {
  const now = new Date('2026-12-02T12:00:00.000Z');

  it('returns one row per day, oldest first', () => {
    const rows = bucketDaily([], 3, now);
    assert.strictEqual(rows.length, 3);
    assert.deepStrictEqual(
      rows.map((row) => row.date),
      ['2026-11-30', '2026-12-01', '2026-12-02']
    );
  });

  it('counts published, scheduled and failed posts on their own days', () => {
    const posts = [
      {
        status: 'PUBLISHED',
        publishedAt: '2026-12-01T09:00:00.000Z',
        scheduledAt: '2026-12-01T08:00:00.000Z',
      },
      {
        status: 'FAILED',
        publishedAt: null,
        scheduledAt: '2026-12-01T10:00:00.000Z',
      },
      {
        status: 'SCHEDULED',
        publishedAt: null,
        scheduledAt: '2026-12-02T10:00:00.000Z',
      },
      {
        status: 'PUBLISHED',
        publishedAt: '2026-11-01T10:00:00.000Z',
        scheduledAt: null,
      },
    ];

    const rows = bucketDaily(posts, 3, now);
    const byDate = Object.fromEntries(rows.map((row) => [row.date, row]));

    assert.deepStrictEqual(byDate['2026-12-01'], {
      date: '2026-12-01',
      published: 1,
      scheduled: 0,
      failed: 1,
    });
    assert.deepStrictEqual(byDate['2026-12-02'], {
      date: '2026-12-02',
      published: 0,
      scheduled: 1,
      failed: 0,
    });
    assert.strictEqual(byDate['2026-11-30'].published, 0);
  });

  it('ignores dates outside the window', () => {
    const rows = bucketDaily(
      [{ status: 'PUBLISHED', publishedAt: '2020-01-01T00:00:00.000Z' }],
      2,
      now
    );
    assert.strictEqual(rows.reduce((sum, row) => sum + row.published, 0), 0);
  });
});
