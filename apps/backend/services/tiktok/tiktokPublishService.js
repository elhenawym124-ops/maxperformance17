/**
 * tiktokPublishService.js
 * TikTok Content Posting (Direct Post) helpers.
 * Uses the shared tiktokOAuthService for token + API access.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const {
  getAccount,
  getValidAccessToken,
  tiktokApi,
  extractApiError,
} = require('./tiktokOAuthService');

const CREATOR_INFO_PATH = '/v2/post/publish/creator_info/query/';

const STATUS_MAP = {
  PUBLISH_COMPLETE: 'PUBLISHED',
  FAILED: 'FAILED',
  PROCESSING_DOWNLOAD: 'PROCESSING',
  PROCESSING_UPLOAD: 'PROCESSING',
};

function isValidVideoUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (err) {
    return false;
  }
}

function buildHeaders(accessToken) {
  return {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
}

async function getPostAccessToken(post) {
  const account = await getAccount(post.companyId);
  if (!account) {
    throw { code: 'NO_ACCOUNT', message: 'لا يوجد حساب TikTok مرتبط بهذه الشركة' };
  }
  const accessToken = await getValidAccessToken(account, post.companyId);
  if (!accessToken) {
    throw { code: 'NO_ACCESS_TOKEN', message: 'لا يوجد توكن صالح لحساب TikTok' };
  }
  return accessToken;
}

async function initPublish({ companyId, account, videoUrl, caption, privacyLevel }) {
  const prisma = getSharedPrismaClient();

  if (!isValidVideoUrl(videoUrl)) {
    throw { code: 'INVALID_VIDEO_URL', message: 'رابط الفيديو غير صالح، يجب أن يكون رابط http(s) صالحاً' };
  }

  const selectedPrivacy = typeof privacyLevel === 'string' ? privacyLevel.trim() : '';
  const finalPrivacyLevel = selectedPrivacy || 'SELF_ONLY';

  const accessToken = await getValidAccessToken(account, companyId);
  if (!accessToken) {
    throw { code: 'NO_ACCESS_TOKEN', message: 'لا يوجد توكن صالح لحساب TikTok، أعد ربط الحساب' };
  }

  let apiRes;
  try {
    apiRes = await tiktokApi({
      method: 'POST',
      url: '/v2/post/publish/video/init/',
      headers: buildHeaders(accessToken),
      data: {
        post_info: { title: caption || '', privacy_level: finalPrivacyLevel },
        source_info: { source: 'PULL_FROM_URL', video_url: videoUrl },
        video_info: {},
      },
    });
  } catch (err) {
    const apiError = extractApiError(err?.response?.data, 'فشل الاتصال بـ TikTok أثناء بدء النشر');
    throw { code: apiError.code, message: apiError.message };
  }

  const publishId = apiRes?.data?.publish_id;
  if (!publishId) {
    const apiError = extractApiError(apiRes, 'لم يتم إرجاع publish_id من TikTok');
    throw { code: apiError.code, message: apiError.message };
  }

  const existing = await prisma.tikTokPost.findFirst({ where: { publishId } });
  const data = {
    companyId,
    accountId: account.id,
    videoUrl,
    caption: caption || '',
    publishId,
    status: 'PROCESSING',
    metadata: JSON.stringify({ privacyLevel: finalPrivacyLevel }),
  };

  const post = existing
    ? await prisma.tikTokPost.update({ where: { id: existing.id }, data })
    : await prisma.tikTokPost.create({ data });

  return post;
}

async function pollStatus(prisma, post) {
  if (!post || !post.publishId) return post;

  const accessToken = await getPostAccessToken(post);

  let apiRes;
  try {
    apiRes = await tiktokApi({
      method: 'POST',
      url: '/v2/post/publish/status/fetch/',
      headers: buildHeaders(accessToken),
      data: { publish_id: post.publishId },
    });
  } catch (err) {
    const apiError = extractApiError(err?.response?.data, 'فشل الاتصال بـ TikTok أثناء جلب الحالة');
    throw { code: apiError.code, message: apiError.message };
  }

  const data = apiRes?.data || {};
  const tiktokStatus = data?.status;
  const mappedStatus = STATUS_MAP[tiktokStatus];

  const updates = {};
  if (mappedStatus === 'PUBLISHED') {
    updates.status = 'PUBLISHED';
    updates.publishedAt = new Date();
  } else if (mappedStatus === 'FAILED') {
    updates.status = 'FAILED';
    updates.errorMessage = data?.fail_reason || data?.error?.message || 'فشل النشر على TikTok';
  } else if (mappedStatus === 'PROCESSING') {
    updates.status = 'PROCESSING';
  }

  if (Object.keys(updates).length > 0) {
    return prisma.tikTokPost.update({ where: { id: post.id }, data: updates });
  }

  return post;
}

async function refreshStatus({ companyId, postId }) {
  const prisma = getSharedPrismaClient();
  const post = await prisma.tikTokPost.findFirst({ where: { id: postId, companyId } });
  if (!post) {
    throw { code: 'NOT_FOUND', message: 'المنشور غير موجود' };
  }
  return pollStatus(prisma, post);
}

async function listPosts({ companyId, page, limit, status }) {
  const prisma = getSharedPrismaClient();

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

  const where = { companyId };
  if (status) where.status = status;

  const [total, posts] = await Promise.all([
    prisma.tikTokPost.count({ where }),
    prisma.tikTokPost.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (pageNum - 1) * limitNum,
      take: limitNum,
    }),
  ]);

  const accountIds = [...new Set(posts.map(p => p.accountId).filter(Boolean))];
  const accounts = accountIds.length > 0
    ? await prisma.tikTokAccount.findMany({
        where: { id: { in: accountIds } },
        select: { id: true, displayName: true, avatarUrl: true },
      })
    : [];
  const accountMap = new Map(accounts.map(a => [a.id, a]));

  const data = posts.map(p => ({ ...p, account: accountMap.get(p.accountId) || null }));

  return {
    data,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  };
}

function sanitizePrivacyOptions(rawOptions) {
  if (!Array.isArray(rawOptions)) return [];
  return [...new Set(
    rawOptions
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
  )];
}

/** Asks TikTok which privacy levels this account can publish with right now. */
async function queryCreatorInfo(accessToken) {
  let apiRes;
  try {
    apiRes = await tiktokApi({
      method: 'POST',
      url: CREATOR_INFO_PATH,
      headers: buildHeaders(accessToken),
      data: {},
      timeout: 15000,
    });
  } catch (err) {
    const apiError = extractApiError(err?.response?.data, 'فشل الاتصال بـ TikTok أثناء جلب خيارات الخصوصية');
    throw { code: apiError.code, message: apiError.message };
  }

  const errorCode = apiRes?.error?.code;
  if (errorCode && errorCode !== 'ok') {
    const apiError = extractApiError(apiRes, 'تعذر جلب خيارات الخصوصية من TikTok');
    throw { code: apiError.code, message: apiError.message };
  }

  const data = apiRes?.data || {};
  const privacyLevelOptions = sanitizePrivacyOptions(data.privacy_level_options);
  if (!privacyLevelOptions.length) {
    throw { code: 'NO_PRIVACY_OPTIONS', message: 'لم ترجع TikTok خيارات خصوصية لهذا الحساب' };
  }

  return {
    username: data.creator_username || null,
    nickname: data.creator_nickname || null,
    avatarUrl: data.profile_image_url || null,
    privacyLevelOptions,
    commentDisabled: Boolean(data.comment_disabled),
    duetDisabled: Boolean(data.duet_disabled),
    stitchDisabled: Boolean(data.stitch_disabled),
    maxVideoPostDurationSec: data.max_video_post_duration_sec ?? null,
  };
}

async function resolveAccount(companyId, accountRef) {
  const prisma = getSharedPrismaClient();
  const ref = String(accountRef || '').trim();
  if (ref) {
    const scoped = await prisma.tikTokAccount.findFirst({ where: { companyId, openId: ref } });
    if (!scoped) {
      throw { code: 'NO_ACCOUNT', message: 'لا يوجد حساب TikTok مرتبط بهذا المعرف' };
    }
    return scoped;
  }
  const account = await getAccount(companyId);
  if (!account) {
    throw { code: 'NO_ACCOUNT', message: 'لا يوجد حساب TikTok مرتبط بهذه الشركة' };
  }
  return account;
}

async function getCreatorInfo({ companyId, accountRef }) {
  const account = await resolveAccount(companyId, accountRef);
  const accessToken = await getValidAccessToken(account, companyId);
  if (!accessToken) {
    throw { code: 'NO_ACCESS_TOKEN', message: 'توكن حساب TikTok غير صالح، أعد ربط الحساب' };
  }
  const info = await queryCreatorInfo(accessToken);
  return {
    accountRef: account.openId,
    displayName: account.displayName || info.nickname || null,
    ...info,
  };
}

async function assertPrivacyLevelAllowed({ companyId, account, accessToken, privacyLevel }) {
  if (privacyLevel === undefined || privacyLevel === null || String(privacyLevel).trim() === '') {
    return null;
  }
  const level = String(privacyLevel).trim();
  const token = accessToken || (await getValidAccessToken(account, companyId));
  if (!token) {
    throw { code: 'NO_ACCESS_TOKEN', message: 'توكن حساب TikTok غير صالح، أعد ربط الحساب' };
  }
  const info = await queryCreatorInfo(token);
  if (!info.privacyLevelOptions.includes(level)) {
    throw { code: 'INVALID_PRIVACY_LEVEL', message: 'مستوى الخصوصية المختار غير متاح لهذا الحساب على TikTok' };
  }
  return info;
}

/**
 * Rejects any per-target TikTok privacy value that is not in that account's
 * creator_info(privacy_level_options). Targets without a value keep legacy behavior.
 */
async function validateTargetsPrivacy({ companyId, targets }) {
  const checks = new Map();
  for (const target of Array.isArray(targets) ? targets : []) {
    if (String(target?.platform || '').toUpperCase() !== 'TIKTOK') continue;
    const raw = target?.privacyLevel;
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== 'string') {
      const error = new Error('مستوى الخصوصية المرسل غير صالح');
      error.code = 'VALIDATION';
      throw error;
    }
    if (!raw.trim()) continue;
    const ref = String(target?.ref || target?.targetRef || '').trim();
    if (!ref) {
      const error = new Error('اختر حساب TikTok المرتبط بالخصوصية');
      error.code = 'VALIDATION';
      throw error;
    }
    if (!checks.has(ref)) checks.set(ref, new Set());
    checks.get(ref).add(raw.trim());
  }

  for (const [ref, levels] of checks) {
    let info;
    try {
      info = await getCreatorInfo({ companyId, accountRef: ref });
    } catch (err) {
      const error = new Error(err?.message || 'تعذر التحقق من خيارات الخصوصية من TikTok');
      error.code = 'VALIDATION';
      throw error;
    }
    for (const level of levels) {
      if (!info.privacyLevelOptions.includes(level)) {
        const error = new Error('مستوى الخصوصية المختار غير متاح لهذا الحساب على TikTok');
        error.code = 'VALIDATION';
        throw error;
      }
    }
  }
}

module.exports = {
  initPublish,
  pollStatus,
  refreshStatus,
  listPosts,
  getCreatorInfo,
  assertPrivacyLevelAllowed,
  validateTargetsPrivacy,
};
