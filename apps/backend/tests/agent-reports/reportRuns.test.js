/**
 * ARC-1 P3 — reportRuns / runCoordinator unit tests.
 * Covers: retry x3 (success on 3rd), final failure -> FAILED + internal alert,
 * coverage < 80% -> PARTIAL + alert, coverage >= 80% -> SUCCESS, disabled
 * generator -> SKIPPED, weekly generator only on its day, registry shape.
 */

const mockPrisma = {
  agentReportRun: {
    create: jest.fn(),
    update: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  agentReportType: {
    findMany: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
}));

jest.mock('../../services/notificationService', () => ({
  createNotification: jest.fn(),
}));

const notificationService = require('../../services/notificationService');
const {
  withRetry,
  coverageRatio,
  isCoverageOk,
  startRun,
  finishRun,
  COVERAGE_THRESHOLD,
} = require('../../services/agentReports/reportRuns');
const { runType, runAll } = require('../../services/agentReports/runCoordinator');
const {
  listGenerators,
  getGenerator,
  GENERATOR_SLUGS,
} = require('../../services/agentReports/generators');

const NO_WAIT = { attempts: 3, backoffMs: 0 };

function enabledGenerator(overrides = {}) {
  return {
    slug: 'competitor-daily',
    enabled: true,
    run: jest.fn(async () => ({
      itemsNew: 4,
      coverage: { sourcesOk: 4, sourcesTotal: 5 },
    })),
    ...overrides,
  };
}

describe('ARC-1 P3 — reportRuns', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    let runSeq = 0;
    mockPrisma.agentReportRun.create.mockImplementation(async ({ data }) => {
      runSeq += 1;
      return { id: `run-${runSeq}`, startedAt: new Date(), ...data };
    });
    mockPrisma.agentReportRun.update.mockImplementation(async ({ where, data }) => ({
      id: where.id,
      ...data,
    }));
    notificationService.createNotification.mockResolvedValue({ id: 'notif-1' });
  });

  describe('withRetry', () => {
    test('succeeds on the third attempt and reports attempts=3', async () => {
      const fn = jest
        .fn()
        .mockRejectedValueOnce(new Error('boom-1'))
        .mockRejectedValueOnce(new Error('boom-2'))
        .mockResolvedValue('ok');

      const result = await withRetry(fn, NO_WAIT);

      expect(result.value).toBe('ok');
      expect(result.attempts).toBe(3);
      expect(fn).toHaveBeenCalledTimes(3);
    });

    test('fails after 3 attempts and keeps the last error', async () => {
      const fn = jest.fn(async () => {
        throw new Error('source down');
      });

      await expect(withRetry(fn, NO_WAIT)).rejects.toMatchObject({
        message: 'source down',
        attempts: 3,
      });
      expect(fn).toHaveBeenCalledTimes(3);
    });

    test('waits with increasing backoff (30s then 120s by default)', async () => {
      const waits = [];
      const fn = jest.fn(async () => {
        throw new Error('nope');
      });

      await expect(
        withRetry(fn, {
          attempts: 3,
          backoffMs: [30000, 120000],
          sleep: async (ms) => {
            waits.push(ms);
          },
        }),
      ).rejects.toThrow('nope');

      expect(waits).toEqual([30000, 120000]);
    });
  });

  describe('coverage', () => {
    test('coverageRatio handles zero/empty coverage and clamps to 1', () => {
      expect(coverageRatio({ sourcesOk: 0, sourcesTotal: 0 })).toBe(0);
      expect(coverageRatio(null)).toBe(0);
      expect(coverageRatio({ sourcesOk: 1, sourcesTotal: 2 })).toBe(0.5);
      expect(coverageRatio({ sourcesOk: 9, sourcesTotal: 10 })).toBe(0.9);
      expect(coverageRatio({ sourcesOk: 12, sourcesTotal: 10 })).toBe(1);
    });

    test('threshold boundary is 80%', () => {
      expect(COVERAGE_THRESHOLD).toBe(0.8);
      expect(isCoverageOk(0.79)).toBe(false);
      expect(isCoverageOk(0.8)).toBe(true);
    });

    test('startRun/finishRun persist the run lifecycle', async () => {
      const run = await startRun({
        companyId: 'company-1',
        typeSlug: 'competitor-daily',
        trigger: 'manual',
      });
      expect(run.status).toBe('RUNNING');
      expect(run.trigger).toBe('manual');

      const finished = await finishRun(run.id, {
        status: 'SUCCESS',
        itemsNew: 3,
        coverageOk: true,
        attempt: 2,
      });
      expect(finished.status).toBe('SUCCESS');
      expect(finished.attempt).toBe(2);
      expect(finished.endedAt).toBeInstanceOf(Date);
      expect(mockPrisma.agentReportRun.update).toHaveBeenCalledWith({
        where: { id: run.id },
        data: expect.objectContaining({ status: 'SUCCESS', itemsNew: 3, coverageOk: true }),
      });
    });
  });

  describe('runType', () => {
    test('SUCCESS at 80% coverage, no alert', async () => {
      const generator = enabledGenerator({
        run: jest.fn(async () => ({
          itemsNew: 4,
          coverage: { sourcesOk: 4, sourcesTotal: 5 },
        })),
      });

      const result = await runType({
        companyId: 'company-1',
        typeSlug: 'competitor-daily',
        generator,
        retryOptions: NO_WAIT,
      });

      expect(result.status).toBe('SUCCESS');
      expect(result.coverageOk).toBe(true);
      expect(result.attempts).toBe(1);
      expect(notificationService.createNotification).not.toHaveBeenCalled();
    });

    test('coverage < 80% -> PARTIAL + internal alert', async () => {
      const generator = enabledGenerator({
        run: jest.fn(async () => ({
          itemsNew: 1,
          coverage: { sourcesOk: 1, sourcesTotal: 3 },
        })),
      });

      const result = await runType({
        companyId: 'company-1',
        typeSlug: 'competitor-daily',
        generator,
        retryOptions: NO_WAIT,
      });

      expect(result.status).toBe('PARTIAL');
      expect(result.coverageOk).toBe(false);
      expect(result.coverageRatio).toBeCloseTo(1 / 3);
      expect(notificationService.createNotification).toHaveBeenCalledTimes(1);
      expect(notificationService.createNotification.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          companyId: 'company-1',
          title: expect.stringContaining('تغطية منخفضة'),
          metadata: expect.objectContaining({ whatsapp: 'not-configured' }),
        }),
      );
    });

    test('failure after 3 attempts -> FAILED with attempt=3 + alert', async () => {
      const generator = enabledGenerator({
        run: jest.fn(async () => {
          throw new Error('fetcher exploded');
        }),
      });

      const result = await runType({
        companyId: 'company-1',
        typeSlug: 'ai-update',
        generator,
        retryOptions: NO_WAIT,
      });

      expect(generator.run).toHaveBeenCalledTimes(3);
      expect(result.status).toBe('FAILED');
      expect(result.attempts).toBe(3);
      expect(result.error).toContain('fetcher exploded');
      expect(notificationService.createNotification).toHaveBeenCalledTimes(1);
      expect(notificationService.createNotification.mock.calls[0][0].title).toContain('فشل');
      expect(mockPrisma.agentReportRun.update.mock.calls[0][0].data).toEqual(
        expect.objectContaining({ status: 'FAILED', attempt: 3, coverageOk: false }),
      );
    });

    test('a single failing source does not block the report (PARTIAL is not FAILED)', async () => {
      // generator itself degrades gracefully on one dead source
      const generator = enabledGenerator({
        run: jest.fn(async () => ({
          reportId: 'rep-1',
          itemsNew: 7,
          coverage: { sourcesOk: 2, sourcesTotal: 3 },
        })),
      });

      const result = await runType({
        companyId: 'company-1',
        typeSlug: 'github-daily',
        generator,
        retryOptions: NO_WAIT,
      });

      expect(result.status).toBe('PARTIAL');
      expect(result.reportId).toBe('rep-1');
      expect(result.itemsNew).toBe(7);
    });

    test('disabled generator -> SKIPPED with the documented reason, no alert', async () => {
      const result = await runType({
        companyId: 'company-1',
        typeSlug: 'competitor-daily',
        retryOptions: NO_WAIT,
      });

      expect(result.status).toBe('SKIPPED');
      expect(result.reason).toBeTruthy();
      expect(mockPrisma.agentReportRun.update).toHaveBeenCalledWith({
        where: { id: expect.any(String) },
        data: expect.objectContaining({
          status: 'SKIPPED',
          error: expect.stringContaining('SKIPPED:'),
        }),
      });
      expect(notificationService.createNotification).not.toHaveBeenCalled();
    });

    test('unknown type slug -> SKIPPED without touching the DB', async () => {
      const result = await runType({ companyId: 'company-1', typeSlug: 'nope' });

      expect(result).toEqual({ typeSlug: 'nope', status: 'SKIPPED', reason: 'unknown-generator' });
      expect(mockPrisma.agentReportRun.create).not.toHaveBeenCalled();
    });
  });

  describe('runAll', () => {
    test('skips the weekly generator outside its day and runs the daily one', async () => {
      mockPrisma.agentReportType.findMany.mockResolvedValue([{ companyId: 'company-1' }]);

      const daily = enabledGenerator({
        slug: 'ai-update',
        run: jest.fn(async () => ({
          itemsNew: 2,
          coverage: { sourcesOk: 2, sourcesTotal: 2 },
        })),
      });
      const weekly = {
        slug: 'competitor-analysis',
        weekly: true,
        weeklyDay: 7,
        enabled: true,
        run: jest.fn(async () => ({
          itemsNew: 1,
          coverage: { sourcesOk: 1, sourcesTotal: 1 },
        })),
      };

      const summary = await runAll({
        generators: [daily, weekly],
        now: new Date('2026-11-30T04:30:00Z'), // Monday 06:30 Cairo
        retryOptions: NO_WAIT,
      });

      expect(summary.companies).toBe(1);
      expect(weekly.run).not.toHaveBeenCalled();
      expect(daily.run).toHaveBeenCalledTimes(1);
      const weeklyResult = summary.results.find((r) => r.typeSlug === 'competitor-analysis');
      expect(weeklyResult.status).toBe('SKIPPED');
      expect(weeklyResult.reason).toBe('not-scheduled-today');
    });

    test('runs the weekly generator on Sunday (Cairo)', async () => {
      mockPrisma.agentReportType.findMany.mockResolvedValue([{ companyId: 'company-1' }]);

      const weekly = {
        slug: 'competitor-analysis',
        weekly: true,
        weeklyDay: 7,
        enabled: true,
        run: jest.fn(async () => ({
          itemsNew: 1,
          coverage: { sourcesOk: 1, sourcesTotal: 1 },
        })),
      };

      const summary = await runAll({
        generators: [weekly],
        now: new Date('2026-12-06T04:30:00Z'), // Sunday 06:30 Cairo
        retryOptions: NO_WAIT,
      });

      expect(weekly.run).toHaveBeenCalledTimes(1);
      expect(summary.results[0].status).toBe('SUCCESS');
    });
  });

  describe('generator registry', () => {
    test('exposes the five required slugs', () => {
      expect(GENERATOR_SLUGS).toEqual([
        'competitor-daily',
        'ai-update',
        'github-daily',
        'agent-skills',
        'competitor-analysis',
      ]);
    });

    test('every generator is disabled with an explicit reason (no invented generator)', () => {
      for (const entry of listGenerators()) {
        expect(entry.enabled).toBe(false);
        expect(typeof entry.reason).toBe('string');
        expect(entry.reason.length).toBeGreaterThan(10);
      }
      expect(getGenerator('competitor-analysis').weekly).toBe(true);
      expect(getGenerator('competitor-analysis').weeklyDay).toBe(7);
      expect(getGenerator('unknown')).toBeNull();
    });
  });
});
