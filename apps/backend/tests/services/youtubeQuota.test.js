/**
 * Unit tests for the YouTube quota helpers.
 * These tests do not touch the database or the YouTube API.
 */

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));

const {
  PT_ZONE,
  DEFAULT_PLATFORM_DAILY_UPLOAD_LIMIT,
  getPlatformDailyLimit,
  getPtDayStart,
  getNextPtReset,
  getPlatformUploadUsage,
  isQuotaExceededError,
} = require('../../services/youtube/youtubeQuota');

describe('youtubeQuota', () => {
  const originalLimit = process.env.YOUTUBE_PLATFORM_DAILY_UPLOAD_LIMIT;

  afterEach(() => {
    if (originalLimit === undefined) delete process.env.YOUTUBE_PLATFORM_DAILY_UPLOAD_LIMIT;
    else process.env.YOUTUBE_PLATFORM_DAILY_UPLOAD_LIMIT = originalLimit;
  });

  test('uses the Pacific time zone', () => {
    expect(PT_ZONE).toBe('America/Los_Angeles');
  });

  test('default daily upload limit is 100', () => {
    delete process.env.YOUTUBE_PLATFORM_DAILY_UPLOAD_LIMIT;
    expect(DEFAULT_PLATFORM_DAILY_UPLOAD_LIMIT).toBe(100);
    expect(getPlatformDailyLimit()).toBe(100);
  });

  test('env override changes the daily upload limit', () => {
    process.env.YOUTUBE_PLATFORM_DAILY_UPLOAD_LIMIT = '250';
    expect(getPlatformDailyLimit()).toBe(250);
  });

  test('PT day start and reset are correct in winter (PST)', () => {
    const now = new Date('2026-12-09T00:30:00.000Z');
    expect(getPtDayStart(now).toISOString()).toBe('2026-12-08T08:00:00.000Z');
    expect(getNextPtReset(now).toISOString()).toBe('2026-12-09T08:00:00.000Z');
  });

  test('PT day start and reset are correct in summer (PDT)', () => {
    const now = new Date('2026-07-15T00:30:00.000Z');
    expect(getPtDayStart(now).toISOString()).toBe('2026-07-14T07:00:00.000Z');
    expect(getNextPtReset(now).toISOString()).toBe('2026-07-15T07:00:00.000Z');
  });

  test('platform usage counts only quota-consuming uploads and excludes own-app companies', async () => {
    process.env.YOUTUBE_PLATFORM_DAILY_UPLOAD_LIMIT = '100';
    let capturedWhere = null;
    const fakeDb = {
      youTubeSettings: {
        findMany: jest.fn(async () => [{ companyId: 'own-app-company' }]),
      },
      youTubeVideo: {
        count: jest.fn(async ({ where }) => {
          capturedWhere = where;
          return 42;
        }),
      },
    };

    const usage = await getPlatformUploadUsage(fakeDb, new Date('2026-12-09T00:30:00.000Z'));

    expect(usage).toMatchObject({ used: 42, limit: 100, remaining: 58 });
    expect(usage.dayStart.toISOString()).toBe('2026-12-08T08:00:00.000Z');
    expect(usage.resetAt.toISOString()).toBe('2026-12-09T08:00:00.000Z');

    expect(capturedWhere.startedAt.gte.toISOString()).toBe('2026-12-08T08:00:00.000Z');
    expect(capturedWhere.companyId).toEqual({ notIn: ['own-app-company'] });
    expect(capturedWhere.OR).toEqual(
      expect.arrayContaining([
        { status: { in: ['UPLOADING', 'PROCESSING', 'PUBLISHED'] } },
        { status: 'FAILED', youtubeVideoId: { not: null } },
      ])
    );
  });

  test('remaining never goes below zero', async () => {
    process.env.YOUTUBE_PLATFORM_DAILY_UPLOAD_LIMIT = '100';
    const fakeDb = {
      youTubeSettings: { findMany: async () => [] },
      youTubeVideo: { count: async () => 140 },
    };

    const usage = await getPlatformUploadUsage(fakeDb);
    expect(usage.used).toBe(140);
    expect(usage.remaining).toBe(0);
  });

  test('detects quotaExceeded API errors', () => {
    expect(
      isQuotaExceededError({
        response: { data: { error: { errors: [{ reason: 'quotaExceeded' }] } } },
      })
    ).toBe(true);

    expect(isQuotaExceededError({ code: 'QUOTA_EXCEEDED' })).toBe(true);
    expect(isQuotaExceededError(new Error('The request cannot be completed because you have exceeded your quota.'))).toBe(true);
  });

  test('does not treat other errors as quota errors', () => {
    expect(isQuotaExceededError(new Error('file not found'))).toBe(false);
    expect(
      isQuotaExceededError({
        response: { data: { error: { errors: [{ reason: 'forbidden' }] } } },
      })
    ).toBe(false);
    expect(isQuotaExceededError(null)).toBe(false);
  });
});
