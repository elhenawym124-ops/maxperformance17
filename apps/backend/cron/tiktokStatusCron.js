/**
 * tiktokStatusCron.js
 * TikTok Direct Post is asynchronous: init returns a publish_id while the video
 * is still downloading/uploading. This cron polls TikTok and reconciles the
 * unified SocialPostTarget row so the dashboard reflects the real result.
 */

const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const tiktokPublishService = require('../services/tiktok/tiktokPublishService');
const socialPublishService = require('../services/social/socialPublishService');

let isRunning = false;
let task = null;

async function tick() {
  if (isRunning) return 0;
  isRunning = true;
  try {
    const db = getSharedPrismaClient();
    const posts = await db.tikTokPost.findMany({
      where: { status: 'PROCESSING', publishId: { not: null } },
      orderBy: { updatedAt: 'asc' },
      take: 20,
    });

    let reconciled = 0;
    for (const post of posts) {
      try {
        const updated = await tiktokPublishService.pollStatus(db, post);
        if (!updated || updated.status === 'PROCESSING') continue;

        const targets = await db.socialPostTarget.findMany({
          where: { platform: 'TIKTOK', externalId: post.publishId },
          select: { id: true, postId: true },
        });
        for (const target of targets) {
          await db.socialPostTarget.update({
            where: { id: target.id },
            data: {
              status: updated.status === 'PUBLISHED' ? 'PUBLISHED' : 'FAILED',
              errorMessage:
                updated.status === 'PUBLISHED'
                  ? null
                  : updated.errorMessage || 'فشل النشر على TikTok',
              publishedAt: updated.status === 'PUBLISHED' ? new Date() : null,
            },
          });
          await socialPublishService.rollup(target.postId);
          reconciled += 1;
        }
      } catch (error) {
        console.error('[TIKTOK-STATUS-CRON] post failed:', post.id, error?.message || error);
      }
    }

    return reconciled;
  } finally {
    isRunning = false;
  }
}

function startTikTokStatusCron() {
  if (task) return task;
  task = cron.schedule('* * * * *', tick);
  console.log('✅ [TIKTOK-STATUS-CRON] started (every minute)');
  return task;
}

module.exports = { startTikTokStatusCron, tick };
