/**
 * TikTok adapter — reuses services/tiktok/tiktokPublishService.js (PULL_FROM_URL direct post).
 * TikTok requires a public, domain-verified video URL, so local upload paths are absolutized.
 */

const tiktokOAuthService = require('../../tiktok/tiktokOAuthService');
const tiktokPublishService = require('../../tiktok/tiktokPublishService');
const { getSharedPrismaClient } = require('../../sharedDatabase');
const { toPublicUrl, isVideoUrl, normalizeMediaList } = require('../utils');

async function resolveAccount(companyId, openId) {
  const db = getSharedPrismaClient();
  const scoped = await db.tikTokAccount
    .findFirst({ where: { companyId, openId } })
    .catch(() => null);
  return scoped || tiktokOAuthService.getAccount(companyId);
}

async function publish({ companyId, target, post }) {
  const account = await resolveAccount(companyId, target.targetRef);
  if (!account) {
    throw new Error('لا يوجد حساب TikTok مرتبط بهذه الشركة');
  }

  const media = normalizeMediaList(post.mediaUrls).map(toPublicUrl).filter(Boolean);
  const videoUrl = media.find(isVideoUrl);
  if (!videoUrl) {
    throw new Error('تيك توك يحتاج فيديو برابط عام للتحميل');
  }

  const row = await tiktokPublishService.initPublish({
    companyId,
    account,
    videoUrl,
    caption: post.body || '',
    // TikTok requires SELF_ONLY for apps that have not passed the Content Posting API audit.
    // After approval, set TIKTOK_PRIVACY_LEVEL=PUBLIC_TO_EVERYONE on the server.
    privacyLevel: process.env.TIKTOK_PRIVACY_LEVEL || 'SELF_ONLY',
  });

  return {
    externalId: row?.publishId || row?.id || null,
    permalink: account.displayName ? `https://www.tiktok.com/@${account.displayName}` : null,
  };
}

module.exports = { platform: 'TIKTOK', publish };
