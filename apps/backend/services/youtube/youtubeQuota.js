/**
 * YouTube Data API quota helpers.
 *
 * Since 2026 the YouTube Data API uses granular buckets:
 *   - videos.insert: 100 calls/day per project (1 unit each)
 *   - search.list:   100 calls/day per project (1 unit each)
 *   - every other endpoint: 10,000 units/day per project
 *
 * Daily quotas reset at midnight Pacific Time (PT), not at the server's
 * local midnight. Keeping every calculation in PT avoids the app believing
 * quota is available while Google still considers the previous PT day.
 */

const { DateTime } = require('luxon');
const { getSharedPrismaClient } = require('../sharedDatabase');

const prisma = () => getSharedPrismaClient();

const PT_ZONE = 'America/Los_Angeles';
const DEFAULT_PLATFORM_DAILY_UPLOAD_LIMIT = 100;

function getPlatformDailyLimit() {
  const configured = Number(process.env.YOUTUBE_PLATFORM_DAILY_UPLOAD_LIMIT);
  if (Number.isFinite(configured) && configured > 0) return Math.floor(configured);
  return DEFAULT_PLATFORM_DAILY_UPLOAD_LIMIT;
}

/** UTC instant of the current PT day's midnight. */
function getPtDayStart(now = new Date()) {
  return DateTime.fromJSDate(now, { zone: 'utc' })
    .setZone(PT_ZONE)
    .startOf('day')
    .toUTC()
    .toJSDate();
}

/** UTC instant of the next PT midnight (when Google resets its buckets). */
function getNextPtReset(now = new Date()) {
  return DateTime.fromJSDate(now, { zone: 'utc' })
    .setZone(PT_ZONE)
    .plus({ days: 1 })
    .startOf('day')
    .toUTC()
    .toJSDate();
}

/**
 * Uploads that consumed the shared MaxP project's `videos.insert` bucket today
 * (PT). Companies on their own OAuth app have their own Google Cloud project
 * and therefore their own bucket, so they are excluded.
 */
async function getPlatformUploadUsage(dbClient, now = new Date()) {
  const db = dbClient || prisma();
  const dayStart = getPtDayStart(now);
  const limit = getPlatformDailyLimit();

  const ownAppSettings = await db.youTubeSettings.findMany({
    where: { appMode: 'own' },
    select: { companyId: true },
  });
  const ownAppCompanyIds = ownAppSettings.map((row) => row.companyId);

  const used = await db.youTubeVideo.count({
    where: {
      startedAt: { gte: dayStart },
      OR: [
        { status: { in: ['UPLOADING', 'PROCESSING', 'PUBLISHED'] } },
        { status: 'FAILED', youtubeVideoId: { not: null } },
      ],
      ...(ownAppCompanyIds.length ? { companyId: { notIn: ownAppCompanyIds } } : {}),
    },
  });

  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    dayStart,
    resetAt: getNextPtReset(now),
  };
}

function isQuotaExceededError(err) {
  if (!err) return false;
  if (err.code === 'QUOTA_EXCEEDED') return true;

  const data = err.response?.data;
  const reasons = [
    data?.error?.errors?.[0]?.reason,
    data?.error?.details?.[0]?.reason,
    data?.error?.status,
  ].filter(Boolean);

  if (reasons.some((reason) => String(reason).toLowerCase().includes('quota'))) {
    return true;
  }

  return /quota/i.test(String(err.message || ''));
}

module.exports = {
  PT_ZONE,
  DEFAULT_PLATFORM_DAILY_UPLOAD_LIMIT,
  getPlatformDailyLimit,
  getPtDayStart,
  getNextPtReset,
  getPlatformUploadUsage,
  isQuotaExceededError,
};
