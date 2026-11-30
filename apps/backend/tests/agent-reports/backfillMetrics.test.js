/**
 * ARC-1 P4 — backfillMetrics tests.
 * Covers: 10 reports per run cap, idempotency, html sha256 unchanged,
 * metrics-only writes, and hash-mismatch detection.
 */

const crypto = require('crypto');

const mockPrisma = {
  agentReport: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
}));

const { backfillMetrics, sha256, MAX_PER_RUN } = require('../../services/agentReports/backfillMetrics');

const HTML = (day) => `
<html dir="rtl"><body>
  <h1>تقرير المنافسين ${day}</h1>
  <a href="https://competitor-a.com/pricing">أسعار المنافس أ</a>
  <a href="https://competitor-b.com/blog/post">تدوينة المنافس ب</a>
  <a href="https://news.example.com/market">خبر السوق</a>
</body></html>`;

function legacyRow(index) {
  const day = String(index + 1).padStart(2, '0');
  return {
    id: `rep-${day}`,
    html: HTML(day),
    metrics: null,
    periodLabel: `2026-11-${day}`,
    createdAt: new Date(`2026-11-${day}T06:00:00Z`),
  };
}

function metricsRow(index) {
  const row = legacyRow(index);
  return { ...row, metrics: { period: row.periodLabel, kpis: [], items: [], sources: [], coverage: { sourcesOk: 0, sourcesTotal: 0, itemsNew: 0, windowHours: 24 } } };
}

describe('ARC-1 P4 — backfillMetrics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.agentReport.update.mockImplementation(async ({ where, data }) => ({
      id: where.id,
      ...data,
    }));
  });

  test('updates at most 10 reports per run and reports the remainder', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => legacyRow(i));
    mockPrisma.agentReport.findMany.mockResolvedValue(rows);
    mockPrisma.agentReport.findFirst.mockImplementation(async ({ where }) => {
      const found = rows.find((r) => r.id === where.id);
      return { html: found.html };
    });

    const result = await backfillMetrics({ companyId: 'company-1' });

    expect(result.updated).toBe(10);
    expect(result.remaining).toBe(2);
    expect(result.skipped).toBe(0);
    expect(result.scanned).toBe(12);
    expect(result.hashesOk).toBe(true);
    expect(mockPrisma.agentReport.update).toHaveBeenCalledTimes(10);
  });

  test('clamps an oversized limit to 10', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => legacyRow(i));
    mockPrisma.agentReport.findMany.mockResolvedValue(rows);
    mockPrisma.agentReport.findFirst.mockImplementation(async ({ where }) => {
      const found = rows.find((r) => r.id === where.id);
      return { html: found.html };
    });

    const result = await backfillMetrics({ companyId: 'company-1', limit: 50 });

    expect(MAX_PER_RUN).toBe(10);
    expect(result.updated).toBe(10);
    expect(result.remaining).toBe(2);
  });

  test('is idempotent: a second run skips reports that already have metrics', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => metricsRow(i));
    mockPrisma.agentReport.findMany.mockResolvedValue(rows);

    const result = await backfillMetrics({ companyId: 'company-1' });

    expect(result.updated).toBe(0);
    expect(result.skipped).toBe(12);
    expect(result.remaining).toBe(0);
    expect(mockPrisma.agentReport.update).not.toHaveBeenCalled();
  });

  test('writes metrics only — html hash is identical before and after', async () => {
    const rows = [legacyRow(0)];
    mockPrisma.agentReport.findMany.mockResolvedValue(rows);
    mockPrisma.agentReport.findFirst.mockImplementation(async () => ({ html: rows[0].html }));

    const result = await backfillMetrics({ companyId: 'company-1' });

    const updatePayload = mockPrisma.agentReport.update.mock.calls[0][0];
    expect(Object.keys(updatePayload.data)).toEqual(['metrics']);
    expect(updatePayload.where).toEqual({ id: 'rep-01' });

    expect(result.details[0].htmlHashBefore).toBe(sha256(HTML('01')));
    expect(result.details[0].htmlHashAfter).toBe(result.details[0].htmlHashBefore);
    expect(result.details[0].hashesOk).toBe(true);
    expect(result.hashesOk).toBe(true);
  });

  test('flags hashesOk=false when the stored html changed', async () => {
    const rows = [legacyRow(0)];
    mockPrisma.agentReport.findMany.mockResolvedValue(rows);
    mockPrisma.agentReport.findFirst.mockImplementation(async () => ({ html: `${rows[0].html}<!-- mutated -->` }));

    const result = await backfillMetrics({ companyId: 'company-1' });

    expect(result.updated).toBe(1);
    expect(result.hashesOk).toBe(false);
    expect(result.details[0].hashesOk).toBe(false);
    expect(result.details[0].htmlHashAfter).not.toBe(result.details[0].htmlHashBefore);
  });

  test('derives metrics from html links (items + unique sources)', async () => {
    const rows = [legacyRow(0)];
    mockPrisma.agentReport.findMany.mockResolvedValue(rows);
    mockPrisma.agentReport.findFirst.mockImplementation(async () => ({ html: rows[0].html }));

    const result = await backfillMetrics({ companyId: 'company-1' });
    const metrics = mockPrisma.agentReport.update.mock.calls[0][0].data.metrics;

    expect(metrics.period).toBe('2026-11-01');
    expect(metrics.items).toHaveLength(3);
    expect(metrics.sources.map((s) => s.name).sort()).toEqual([
      'competitor-a.com',
      'competitor-b.com',
      'news.example.com',
    ]);
    expect(result.details[0].itemsNew).toBe(3);
    expect(result.details[0].sourcesTotal).toBe(3);
  });

  test('scopes the query to competitor-daily and the contracted window', async () => {
    mockPrisma.agentReport.findMany.mockResolvedValue([]);

    const result = await backfillMetrics({ companyId: 'company-1' });

    const query = mockPrisma.agentReport.findMany.mock.calls[0][0];
    expect(query.where.companyId).toBe('company-1');
    expect(query.where.type).toEqual({ slug: 'competitor-daily' });
    // Report day = periodLabel; legacy rows without it fall back to createdAt.
    expect(query.where.OR[0]).toEqual({ periodLabel: { gte: '2026-11-05', lte: '2026-11-16' } });
    expect(query.where.OR[1].periodLabel).toBeNull();
    expect(query.where.OR[1].createdAt.gte.toISOString()).toBe('2026-11-05T00:00:00.000Z');
    expect(query.where.OR[1].createdAt.lte.toISOString()).toBe('2026-11-16T23:59:59.999Z');
    expect(query.take).toBe(500);
    expect(result.updated).toBe(0);
  });

  test('requires a companyId', async () => {
    await expect(backfillMetrics({})).rejects.toThrow('companyId is required');
    expect(mockPrisma.agentReport.findMany).not.toHaveBeenCalled();
  });

  test('sha256 helper is stable', () => {
    expect(sha256('abc')).toBe(crypto.createHash('sha256').update('abc', 'utf8').digest('hex'));
    expect(sha256(null)).toBe(crypto.createHash('sha256').update('', 'utf8').digest('hex'));
  });
});
