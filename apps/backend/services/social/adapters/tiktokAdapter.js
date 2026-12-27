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

  if (target?.publishOptions?.mode === 'DRAFT') {
    const draft = await tiktokPublishService.initDraft({
      companyId,
      account,
      videoUrl,
      caption: post.body || '',
    });
    return {
      externalId: draft?.publishId || draft?.id || null,
      permalink: null,
      pending: true,
    };
  }

  const privacyLevel =
    target?.privacyLevel && String(target.privacyLevel).trim()
      ? String(target.privacyLevel).trim()
      : process.env.TIKTOK_PRIVACY_LEVEL || 'SELF_ONLY';

  const row = await tiktokPublishService.initPublish({
    companyId,
    account,
    videoUrl,
    caption: post.body || '',
    // Per-post value chosen from creator_info(privacy_level_options).
    // Legacy posts without a stored value keep the old env/SELF_ONLY fallback.
    privacyLevel,
    publishOptions: target?.publishOptions || undefined,
  });

  return {
    externalId: row?.publishId || row?.id || null,
    permalink: account.displayName ? `https://www.tiktok.com/@${account.displayName}` : null,
    // Direct Post is asynchronous: status cron confirms the real result.
    pending: true,
  };
}

module.exports = { platform: 'TIKTOK', publish };
