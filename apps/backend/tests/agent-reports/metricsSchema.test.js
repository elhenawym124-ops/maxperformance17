const {
  validateMetrics,
  validateTags,
  deriveMetricsFromHtml,
} = require('../../services/agentReports/metricsSchema');

describe('ARC-1 P1 — metricsSchema', () => {
  const buildValidMetrics = (overrides = {}) => ({
    period: '2026-11-29',
    kpis: [
      { key: 'items_new', label: 'عناصر جديدة', value: 12, unit: 'عنصر', delta: '+3' },
    ],
    items: [
      {
        id: 'item-1',
        title: 'إطلاق نموذج جديد',
        url: 'https://openai.com/news/model',
        severity: 'high',
        tags: ['llm'],
      },
    ],
    sources: [
      { name: 'openai.com', url: 'https://openai.com', status: 'ok', fetchedAt: '2026-11-29T06:00:00Z' },
    ],
    coverage: {
      sourcesOk: 1,
      sourcesTotal: 1,
      itemsNew: 1,
      windowHours: 24,
    },
    ...overrides,
  });

  describe('validateMetrics', () => {
    test('accepts valid metrics object with empty or populated arrays', () => {
      expect(validateMetrics(buildValidMetrics())).toEqual({ ok: true, errors: [] });
      expect(
        validateMetrics(
          buildValidMetrics({
            kpis: [],
            items: [],
            sources: [],
            coverage: { sourcesOk: 0, sourcesTotal: 0, itemsNew: 0, windowHours: 24 },
          }),
        ),
      ).toEqual({ ok: true, errors: [] });
    });

    test('rejects null, array, or missing period', () => {
      expect(validateMetrics(null).ok).toBe(false);
      expect(validateMetrics([]).ok).toBe(false);

      const noPeriod = buildValidMetrics({ period: '   ' });
      const res = validateMetrics(noPeriod);
      expect(res.ok).toBe(false);
      expect(res.errors.some((e) => e.includes('period'))).toBe(true);
    });

    test('rejects missing coverage or negative coverage numbers', () => {
      const noCov = buildValidMetrics();
      delete noCov.coverage;
      const resMissing = validateMetrics(noCov);
      expect(resMissing.ok).toBe(false);
      expect(resMissing.errors.some((e) => e.includes('coverage'))).toBe(true);

      const negCov = buildValidMetrics({
        coverage: { sourcesOk: -1, sourcesTotal: 2, itemsNew: 0, windowHours: 24 },
      });
      const resNeg = validateMetrics(negCov);
      expect(resNeg.ok).toBe(false);
      expect(resNeg.errors.some((e) => e.includes('sourcesOk'))).toBe(true);
    });

    test('rejects wrong types inside kpis, items, and sources', () => {
      const badTypes = buildValidMetrics({
        kpis: [{ key: '', label: 'L', value: null }],
        items: [{ id: 123, title: 'T', severity: 99, tags: ['ok', 5] }],
        sources: [{ name: 's', status: '' }],
      });
      const res = validateMetrics(badTypes);
      expect(res.ok).toBe(false);
      expect(res.errors.length).toBeGreaterThanOrEqual(5);
    });
  });

  describe('validateTags', () => {
    test('accepts valid tags and rejects >20 items or >40 char tag or non-array', () => {
      expect(validateTags(undefined)).toEqual({ ok: true, tags: [], errors: [] });
      expect(validateTags(['ai', 'competitors'])).toEqual({
        ok: true,
        tags: ['ai', 'competitors'],
        errors: [],
      });

      expect(validateTags('ai').ok).toBe(false);
      expect(validateTags(Array.from({ length: 21 }, (_, i) => `t${i}`)).ok).toBe(false);
      expect(validateTags(['x'.repeat(41)]).ok).toBe(false);
    });
  });

  describe('deriveMetricsFromHtml', () => {
    test('extracts 3 items and unique external domains from HTML with 3 external links', () => {
      const html = `
        <html><body>
          <a href="#top">Back to top</a>
          <a href="https://www.github.com/org/repo1">Repo One</a>
          <a href="https://github.com/org/repo2">Repo <strong>Two</strong></a>
          <a href="https://openai.com/blog/update">OpenAI Update</a>
        </body></html>
      `;
      const derived = deriveMetricsFromHtml(html, {
        periodLabel: '2026-11-10',
        createdAt: '2026-11-10T06:00:00Z',
      });

      expect(derived.period).toBe('2026-11-10');
      expect(derived.items).toHaveLength(3);
      expect(derived.items.map((i) => i.title)).toEqual(['Repo One', 'Repo Two', 'OpenAI Update']);
      expect(derived.items.every((i) => typeof i.id === 'string' && i.id.length >= 8)).toBe(true);
      expect(derived.sources).toHaveLength(2);
      expect(derived.sources.map((s) => s.name).sort()).toEqual(['github.com', 'openai.com']);
      expect(derived.coverage).toEqual({
        sourcesOk: 2,
        sourcesTotal: 2,
        itemsNew: 3,
        windowHours: 24,
      });
      expect(validateMetrics(derived)).toEqual({ ok: true, errors: [] });
    });

    test('falls back to createdAt date when periodLabel is missing', () => {
      const derived = deriveMetricsFromHtml('<p>No links</p>', {
        createdAt: '2026-11-05T12:00:00Z',
      });
      expect(derived.period).toBe('2026-11-05');
      expect(derived.items).toHaveLength(0);
      expect(derived.sources).toHaveLength(0);
      expect(validateMetrics(derived)).toEqual({ ok: true, errors: [] });
    });
  });
});
