/**
 * YouTube adapter — reuses services/youtube/youtubePublishService.js.
 * Creates the YouTubeVideo row with status UPLOADING (so youtubePublishCron never
 * picks it up twice) and uploads immediately.
 */

const { getSharedPrismaClient } = require('../../sharedDatabase');
const youtubePublishService = require('../../youtube/youtubePublishService');
const { toLocalMediaPath, isVideoUrl, normalizeMediaList, firstLine } = require('../utils');

async function publish({ companyId, target, post }) {
  const db = getSharedPrismaClient();

  const account = await db.youTubeAccount.findFirst({
    where: { companyId, channelId: target.targetRef },
  });
  if (!account) {
    throw new Error('قناة يوتيوب غير مربوطة بهذه الشركة');
  }

  const media = normalizeMediaList(post.mediaUrls);
  const videoUrl = media.find(isVideoUrl);
  if (!videoUrl) {
    throw new Error('يوتيوب يحتاج ملف فيديو مرفوعًا على المنصة');
  }

  const settings = await db.youTubeSettings.findUnique({ where: { companyId } }).catch(() => null);
  await youtubePublishService.assertUploadAllowed(db, companyId);

  const video = await db.youTubeVideo.create({
    data: {
      companyId,
      accountId: account.id,
      title: firstLine(post.body, 100) || 'منشور جديد',
      description: post.body || '',
      categoryId: settings?.defaultCategoryId || '22',
      privacyStatus: settings?.defaultPrivacy || 'public',
      mediaUrl: toLocalMediaPath(videoUrl),
      status: 'UPLOADING',
      startedAt: new Date(),
      scheduledAt: new Date(),
      attempts: 1,
    },
  });

  try {
    const uploaded = await youtubePublishService.initUpload({ companyId, account, video });
    const videoId = uploaded?.youtubeVideoId || null;
    return {
      externalId: videoId,
      permalink: videoId ? `https://youtu.be/${videoId}` : null,
    };
  } catch (error) {
    await db.youTubeVideo
      .update({
        where: { id: video.id },
        data: { status: 'FAILED', errorMessage: String(error?.message || error).slice(0, 1000) },
      })
      .catch(() => null);
    throw error;
  }
}

module.exports = { platform: 'YOUTUBE', publish };
