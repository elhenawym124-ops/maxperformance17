/**
 * tiktokDisplayService.js
 * TikTok Embed + Display API helpers:
 * - List account videos (video.list scope)
 * - Fetch account info (user.info.basic scope)
 * - Build official embed player URLs / profile embed HTML
 * - Storefront display settings (storefrontUsername, storefrontEnabled)
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const {
  getAccount,
  getValidAccessToken,
  getSettings: getOAuthSettings,
  tiktokApi,
  extractApiError,
} = require('./tiktokOAuthService');

const prisma = () => getSharedPrismaClient();

const VIDEO_LIST_FIELDS = 'video_id,title,cover_image_url,duration,create_time,embed_html';
const VIDEO_ANALYTICS_FIELDS =
  'id,title,cover_image_url,duration,create_time,share_url,like_count,comment_count,share_count,view_count';
const USER_INFO_FIELDS = 'open_id,display_name,avatar_url';
const USER_STATS_FIELDS =
  'open_id,display_name,avatar_url,follower_count,following_count,likes_count,video_count';
const TIKTOK_EMBED_JS_URL = 'https://www.tiktok.com/embed.js';

const toMetricInt = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

const normalizeVideo = (video) => {
  if (!video) return null;
  const viewCount = video.view_count !== undefined ? toMetricInt(video.view_count) : null;
  const likeCount = video.like_count !== undefined ? toMetricInt(video.like_count) : null;
  const commentCount = video.comment_count !== undefined ? toMetricInt(video.comment_count) : null;
  const shareCount = video.share_count !== undefined ? toMetricInt(video.share_count) : null;
  const hasMetrics =
    viewCount !== null || likeCount !== null || commentCount !== null || shareCount !== null;
  const engagementTotal = hasMetrics
    ? (likeCount || 0) + (commentCount || 0) + (shareCount || 0)
    : null;
  const engagementRatePct =
    hasMetrics && viewCount && viewCount > 0
      ? Number(((engagementTotal / viewCount) * 100).toFixed(2))
      : null;

  return {
    id: video.id || video.video_id || null,
    title: video.title || null,
    coverImageUrl: video.cover_image_url || null,
    duration: typeof video.duration === 'number' ? video.duration : Number(video.duration) || null,
    createTime: video.create_time || null,
    shareUrl: video.share_url || null,
    embedHtml: video.embed_html || null,
    viewCount,
    likeCount,
    commentCount,
    shareCount,
    engagementTotal,
    engagementRatePct,
  };
};

async function getAccessTokenForAccount(companyId) {
  const account = await getAccount(companyId);
  if (!account) {
    throw { code: 'NO_ACCOUNT', message: 'اربط حساب TikTok أولاً' };
  }
  const accessToken = await getValidAccessToken(account, companyId);
  if (!accessToken) {
    throw { code: 'NO_VALID_TOKEN', message: 'رمز الوصول لحساب TikTok غير صالح' };
  }
  return accessToken;
}

async function getAccountVideos({ companyId, cursor }) {
  const accessToken = await getAccessTokenForAccount(companyId);
  const params = { fields: VIDEO_LIST_FIELDS };
  if (cursor) {
    params.cursor = cursor;
  }

  const res = await tiktokApi({
    method: 'GET',
    url: '/v2/video/list/',
    params,
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 15000,
  });

  const payload = res?.data || res;
  if (payload?.error) {
    const apiError = extractApiError(payload, 'فشل جلب فيديوهات TikTok');
    throw { code: apiError.code, message: apiError.message };
  }

  const videos = (Array.isArray(payload?.videos) ? payload.videos : [])
    .map(normalizeVideo)
    .filter(Boolean);

  return {
    videos,
    cursor: payload?.cursor ?? null,
    hasMore: Boolean(payload?.has_more),
  };
}

async function getAccountInfo({ companyId }) {
  const accessToken = await getAccessTokenForAccount(companyId);

  const res = await tiktokApi({
    method: 'GET',
    url: '/v2/user/info/',
    params: { fields: USER_INFO_FIELDS },
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 15000,
  });

  const payload = res?.data || res;
  if (payload?.error) {
    const apiError = extractApiError(payload, 'فشل جلب بيانات حساب TikTok');
    throw { code: apiError.code, message: apiError.message };
  }

  const user = payload?.user || {};
  return {
    openId: user.open_id || user.openId || null,
    displayName: user.display_name || user.displayName || null,
    avatarUrl: user.avatar_url || user.avatarUrl || null,
  };
}

function buildEmbedUrl(videoId) {
  return `https://www.tiktok.com/player/v1/${videoId}?autoplay=0&controls=1&music=1`;
}

function buildProfileEmbedHtml(username) {
  const clean = String(username || '').replace(/^@/, '').trim();
  return `<blockquote class="tiktok-embed" cite="https://www.tiktok.com/@${clean}" data-unique-id="${clean}"><section></section></blockquote><script async src="${TIKTOK_EMBED_JS_URL}"></script>`;
}

async function getSettings(companyId) {
  if (!companyId) return null;
  return getOAuthSettings(companyId);
}

async function saveSettings(companyId, { storefrontUsername, storefrontEnabled }) {
  if (!companyId) {
    throw { code: 'COMPANY_REQUIRED', message: 'معرف الشركة مطلوب' };
  }

  const data = {};
  if (storefrontUsername !== undefined) {
    const normalized = String(storefrontUsername || '').trim().replace(/^@/, '');
    data.storefrontUsername = normalized || null;
  }
  if (storefrontEnabled !== undefined) {
    data.storefrontEnabled = Boolean(storefrontEnabled);
  }

  return prisma().tikTokSettings.upsert({
    where: { companyId },
    update: data,
    create: { companyId, ...data },
  });
}

/**
 * Fetch TikTok account stats + video engagement metrics when scopes permit.
 * Gracefully degrades if only basic publish scopes are granted.
 */
async function getVideoAnalytics({ companyId, limit = 20 } = {}) {
  if (!companyId) {
    return { connected: false, reason: 'companyId is required', account: null, summary: null, videos: [] };
  }

  let accessToken;
  try {
    accessToken = await getAccessTokenForAccount(companyId);
  } catch (err) {
    return {
      connected: false,
      reason: err?.message || 'اربط حساب TikTok أولاً',
      code: err?.code || 'NO_ACCOUNT',
      account: null,
      summary: null,
      videos: [],
    };
  }

  let accountInfo = null;
  try {
    const userRes = await tiktokApi({
      method: 'GET',
      url: '/v2/user/info/',
      params: { fields: USER_STATS_FIELDS },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });
    const u = (userRes?.data || userRes)?.user || {};
    accountInfo = {
      openId: u.open_id || null,
      displayName: u.display_name || null,
      avatarUrl: u.avatar_url || null,
      followerCount: u.follower_count !== undefined ? toMetricInt(u.follower_count) : null,
      followingCount: u.following_count !== undefined ? toMetricInt(u.following_count) : null,
      likesCount: u.likes_count !== undefined ? toMetricInt(u.likes_count) : null,
      videoCount: u.video_count !== undefined ? toMetricInt(u.video_count) : null,
    };
  } catch (_) {
    try {
      accountInfo = await getAccountInfo({ companyId });
    } catch (_) {
      accountInfo = null;
    }
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 20);
  let rawVideos = [];
  let metricsAvailable = false;
  let warning = null;

  try {
    const vidRes = await tiktokApi({
      method: 'POST',
      url: '/v2/video/list/',
      params: { fields: VIDEO_ANALYTICS_FIELDS },
      data: { max_count: safeLimit },
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      timeout: 15000,
    });
    const payload = vidRes?.data || vidRes;
    if (payload?.error && payload.error.code && payload.error.code !== 'ok') {
      throw { code: payload.error.code, message: payload.error.message };
    }
    rawVideos = Array.isArray(payload?.videos) ? payload.videos : [];
    metricsAvailable = true;
  } catch (err) {
    warning = err?.message || 'صلاحية video.list أو مقاييس التفاعل غير مفعلة لحساب TikTok';
    try {
      const basic = await getAccountVideos({ companyId });
      rawVideos = Array.isArray(basic?.videos) ? basic.videos : [];
    } catch (_) {
      rawVideos = [];
    }
  }

  const videos = rawVideos.map(normalizeVideo).filter(Boolean).slice(0, safeLimit);
  const totalViews = videos.reduce((s, v) => s + (v.viewCount || 0), 0);
  const totalLikes = videos.reduce((s, v) => s + (v.likeCount || 0), 0);
  const totalComments = videos.reduce((s, v) => s + (v.commentCount || 0), 0);
  const totalShares = videos.reduce((s, v) => s + (v.shareCount || 0), 0);
  const totalEngagement = totalLikes + totalComments + totalShares;

  return {
    connected: true,
    metricsAvailable,
    account: accountInfo,
    summary: {
      trackedVideos: videos.length,
      totalViews,
      totalLikes,
      totalComments,
      totalShares,
      totalEngagement,
      avgEngagementRatePct:
        totalViews > 0 ? Number(((totalEngagement / totalViews) * 100).toFixed(2)) : 0,
    },
    videos,
    ...(warning ? { warning } : {}),
  };
}

module.exports = {
  getAccountVideos,
  getAccountInfo,
  getVideoAnalytics,
  buildEmbedUrl,
  buildProfileEmbedHtml,
  getSettings,
  saveSettings,
};
