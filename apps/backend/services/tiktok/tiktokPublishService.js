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
const {
  sanitizePublishOptions,
  isDraftPublishOptions,
  isBrandedContentRequested,
  hasEnabledInteraction,
} = require('./tiktokPublishOptions');

const CREATOR_INFO_PATH = '/v2/post/publish/creator_info/query/';
const INBOX_INIT_PATH = '/v2/post/publish/inbox/video/init/';

const STATUS_MAP = {
  PUBLISH_COMPLETE: 'PUBLISHED',
  FAILED: 'FAILED',
  PROCESSING_DOWNLOAD: 'PROCESSING',
  PROCESSING_UPLOAD: 'PROCESSING',
};

const ERROR_MESSAGES = {
  unaudited_client_can_only_post_to_private_accounts:
    'التطبيق لم يجتز مراجعة النشر المباشر من TikTok بعد؛ النشر متاح فقط للحسابات الخاصة',
  spam_risk_too_many_posts: 'تم رفض النشر بسبب كثرة المنشورات على TikTok؛ حاول لاحقًا',
  spam_risk_user_banned_from_posting: 'حساب TikTok موقوف من النشر',
  reached_active_user_cap: 'تم الوصول إلى الحد اليومي للمستخدمين النشطين على TikTok',
  privacy_level_option_mismatch: 'خيار الخصوصية المختار غير متوافق مع إعدادات الحساب على TikTok',
  url_ownership_unverified: 'رابط الفيديو غير موثق في TikTok',
  access_token_invalid: 'انتهت صلاحية ربط حساب TikTok؛ أعد ربط الحساب',
  scope_not_authorized: 'صلاحيات TikTok غير كافية لهذا الحساب',
  rate_limit_exceeded: 'تم تجاوز حد الطلبات على TikTok؛ حاول بعد قليل',
  spam_risk_too_many_pending_share:
    'فيه مسودات كتير مستنية في تيك توك، كمّلها أو احذفها الأول',
  file_format_check_failed: 'صيغة الفيديو غير مدعومة على TikTok',
  duration_check_failed: 'مدة الفيديو غير مسموحة على TikTok',
  frame_rate_check_failed: 'معدل إطارات الفيديو غير مدعوم على TikTok',
  picture_size_check_failed: 'أبعاد الفيديو غير مدعومة على TikTok',
  video_pull_failed: 'تعذر على TikTok تحميل الفيديو من الرابط',
};

/** Errors that retrying will not fix — do not auto-retry them. */
const PERMANENT_ERROR_CODES = new Set([
  'unaudited_client_can_only_post_to_private_accounts',
  'spam_risk_user_banned_from_posting',
  'reached_active_user_cap',
  'privacy_level_option_mismatch',
  'url_ownership_unverified',
  'access_token_invalid',
  'scope_not_authorized',
  'spam_risk_too_many_pending_share',
  'file_format_check_failed',
  'duration_check_failed',
  'frame_rate_check_failed',
  'picture_size_check_failed',
  'video_pull_failed',
]);

function translateTikTokError(code, fallback = 'تعذر إتمام العملية على TikTok') {
  const key = String(code || '').trim();
  if (key && ERROR_MESSAGES[key]) return ERROR_MESSAGES[key];
  if (key) return `تعذر إتمام العملية على TikTok — الكود: ${key}`;
  return fallback || 'تعذر إتمام العملية على TikTok';
}

function isPermanentTikTokError(code) {
  return PERMANENT_ERROR_CODES.has(String(code || '').trim());
}

function buildTikTokApiError(payload, fallback) {
  const raw = extractApiError(payload, fallback);
  const code = raw?.code ? String(raw.code).trim() : '';
  if (!code || code === 'UNKNOWN' || code === 'ok') {
    return {
      code: 'UNKNOWN',
      message: translateTikTokError('', fallback),
      permanent: false,
    };
  }
  return {
    code,
    message: translateTikTokError(code, fallback),
    permanent: isPermanentTikTokError(code),
  };
}

function validationError(message) {
  const error = new Error(message);
  error.code = 'VALIDATION';
  return error;
}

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

/** TikTok post_info flags are only sent when publishOptions is stored. */
function buildPostInfo({ caption, privacyLevel, publishOptions }) {
  const postInfo = { title: caption || '', privacy_level: privacyLevel };
  const options = sanitizePublishOptions(publishOptions);
  if (!options) return postInfo;
  return {
    ...postInfo,
    disable_comment: !options.allowComment,
    disable_duet: !options.allowDuet,
    disable_stitch: !options.allowStitch,
    brand_organic_toggle: options.brandOrganic,
    brand_content_toggle: options.brandContent,
  };
}

function getPostMode(post) {
  if (!post?.metadata) return 'DIRECT';
  try {
    const metadata =
      typeof post.metadata === 'string' ? JSON.parse(post.metadata) : post.metadata;
    return metadata?.mode === 'DRAFT' ? 'DRAFT' : 'DIRECT';
  } catch (_) {
    return 'DIRECT';
  }
}

async function getPostAccessToken(post, prismaClient) {
  const db = prismaClient || getSharedPrismaClient();
  let account = null;
  if (post?.accountId && typeof db?.tikTokAccount?.findUnique === 'function') {
    try {
      const scoped = await db.tikTokAccount.findUnique({ where: { id: post.accountId } });
      if (scoped && (!post.companyId || !scoped.companyId || scoped.companyId === post.companyId)) {
        account = scoped;
      }
    } catch (_) {
      account = null;
    }
  }
  if (!account) account = await getAccount(post.companyId);
  if (!account) {
    throw { code: 'NO_ACCOUNT', message: 'لا يوجد حساب TikTok مرتبط بهذه الشركة' };
  }
  const accessToken = await getValidAccessToken(account, post.companyId);
  if (!accessToken) {
    throw { code: 'NO_ACCESS_TOKEN', message: 'لا يوجد توكن صالح لحساب TikTok' };
  }
  return accessToken;
}

async function savePostRecord({
  prisma,
  companyId,
  account,
  videoUrl,
  caption,
  publishId,
  metadata,
}) {
  const existing = await prisma.tikTokPost.findFirst({ where: { publishId } });
  const data = {
    companyId,
    accountId: account.id,
    videoUrl,
    caption: caption || '',
    publishId,
    status: 'PROCESSING',
    metadata: JSON.stringify(metadata),
  };
  return existing
    ? prisma.tikTokPost.update({ where: { id: existing.id }, data })
    : prisma.tikTokPost.create({ data });
}

async function initPublish({ companyId, account, videoUrl, caption, privacyLevel, publishOptions }) {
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
        post_info: buildPostInfo({
          caption,
          privacyLevel: finalPrivacyLevel,
          publishOptions,
        }),
        source_info: { source: 'PULL_FROM_URL', video_url: videoUrl },
        video_info: {},
      },
    });
  } catch (err) {
    throw buildTikTokApiError(
      err?.response?.data,
      'تعذر الاتصال بـ TikTok أثناء بدء النشر'
    );
  }

  const publishId = apiRes?.data?.publish_id;
  if (!publishId) {
    throw buildTikTokApiError(apiRes, 'لم يتم إرجاع publish_id من TikTok');
  }

  return savePostRecord({
    prisma,
    companyId,
    account,
    videoUrl,
    caption,
    publishId,
    metadata: { privacyLevel: finalPrivacyLevel },
  });
}

/** Uploads the video to TikTok inbox as a draft; no post_info or privacy_level. */
async function initDraft({ companyId, account, videoUrl, caption }) {
  const prisma = getSharedPrismaClient();

  if (!isValidVideoUrl(videoUrl)) {
    throw { code: 'INVALID_VIDEO_URL', message: 'رابط الفيديو غير صالح، يجب أن يكون رابط http(s) صالحاً' };
  }

  const accessToken = await getValidAccessToken(account, companyId);
  if (!accessToken) {
    throw { code: 'NO_ACCESS_TOKEN', message: 'لا يوجد توكن صالح لحساب TikTok، أعد ربط الحساب' };
  }

  let apiRes;
  try {
    apiRes = await tiktokApi({
      method: 'POST',
      url: INBOX_INIT_PATH,
      headers: buildHeaders(accessToken),
      data: {
        source_info: { source: 'PULL_FROM_URL', video_url: videoUrl },
      },
    });
  } catch (err) {
    throw buildTikTokApiError(
      err?.response?.data,
      'تعذر الاتصال بـ TikTok أثناء إرسال المسودة'
    );
  }

  const publishId = apiRes?.data?.publish_id;
  if (!publishId) {
    throw buildTikTokApiError(apiRes, 'لم يتم إرجاع publish_id من TikTok');
  }

  return savePostRecord({
    prisma,
    companyId,
    account,
    videoUrl,
    caption,
    publishId,
    metadata: { mode: 'DRAFT' },
  });
}

async function pollStatus(prisma, post) {
  if (!post || !post.publishId) return post;

  const accessToken = await getPostAccessToken(post, prisma);

  let apiRes;
  try {
    apiRes = await tiktokApi({
      method: 'POST',
      url: '/v2/post/publish/status/fetch/',
      headers: buildHeaders(accessToken),
      data: { publish_id: post.publishId },
    });
  } catch (err) {
    throw buildTikTokApiError(
      err?.response?.data,
      'تعذر الاتصال بـ TikTok أثناء جلب الحالة'
    );
  }

  if (apiRes?.error?.code && apiRes.error.code !== 'ok') {
    throw buildTikTokApiError(apiRes, 'تعذر جلب حالة النشر من TikTok');
  }

  const data = apiRes?.data || {};
  const tiktokStatus = data?.status;
  const mappedStatus = STATUS_MAP[tiktokStatus];

  const updates = {};
  if (tiktokStatus === 'SEND_TO_USER_INBOX') {
    if (getPostMode(post) === 'DRAFT') {
      updates.status = 'PUBLISHED';
      updates.publishedAt = new Date();
    } else {
      updates.status = 'FAILED';
      updates.errorMessage = 'وصل الفيديو كمسودة إلى TikTok بدل النشر المباشر';
    }
  } else if (mappedStatus === 'PUBLISHED') {
    updates.status = 'PUBLISHED';
    updates.publishedAt = new Date();
  } else if (mappedStatus === 'FAILED') {
    updates.status = 'FAILED';
    const reason = String(data?.fail_reason || data?.error?.code || '').trim();
    updates.errorMessage =
      reason && reason !== 'ok'
        ? translateTikTokError(reason, 'فشل النشر على TikTok')
        : translateTikTokError('', 'فشل النشر على TikTok');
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
    throw buildTikTokApiError(
      err?.response?.data,
      'تعذر الاتصال بـ TikTok أثناء جلب خيارات الخصوصية'
    );
  }

  const errorCode = apiRes?.error?.code;
  if (errorCode && errorCode !== 'ok') {
    throw buildTikTokApiError(apiRes, 'تعذر جلب خيارات الخصوصية من TikTok');
  }

  const data = apiRes?.data || {};
  const privacyLevelOptions = sanitizePrivacyOptions(data.privacy_level_options);
  if (!privacyLevelOptions.length) {
    throw {
      code: 'NO_PRIVACY_OPTIONS',
      message: 'لم ترجع TikTok خيارات خصوصية لهذا الحساب',
      permanent: false,
    };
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
    directPostAudited: process.env.TIKTOK_DIRECT_POST_AUDITED === 'true',
    ...info,
  };
}

/**
 * Rules shared by the unified publishing targets and the direct publish
 * endpoint. `info` may be null for checks that do not need creator_info.
 */
function validatePostInfoRules({ privacyLevel, publishOptions, brandedContent, info }) {
  const level = typeof privacyLevel === 'string' ? privacyLevel.trim() : '';
  const options = sanitizePublishOptions(publishOptions);
  const asksBranded = brandedContent === true;

  if (asksBranded && (!options || (!options.brandOrganic && !options.brandContent))) {
    throw validationError('اختر نوع المحتوى الإعلاني');
  }
  if (!options) {
    if (info && level && !info.privacyLevelOptions.includes(level)) {
      throw validationError('مستوى الخصوصية المختار غير متاح لهذا الحساب على TikTok');
    }
    return;
  }
  if (options.brandContent && (level || 'SELF_ONLY') === 'SELF_ONLY') {
    throw validationError('المحتوى المدفوع غير متاح مع خصوصية "أنا فقط"');
  }
  if (info) {
    if (options.allowComment && info.commentDisabled) {
      throw validationError('التعليقات معطّلة لهذا الحساب على TikTok');
    }
    if (options.allowDuet && info.duetDisabled) {
      throw validationError('Duet معطّل لهذا الحساب على TikTok');
    }
    if (options.allowStitch && info.stitchDisabled) {
      throw validationError('Stitch معطّل لهذا الحساب على TikTok');
    }
    if (level && !info.privacyLevelOptions.includes(level)) {
      throw validationError('مستوى الخصوصية المختار غير متاح لهذا الحساب على TikTok');
    }
  }
}

async function validatePublishRequest({
  companyId,
  account,
  accessToken,
  privacyLevel,
  publishOptions,
  brandedContent,
}) {
  if (isDraftPublishOptions(publishOptions)) return null;

  const level = typeof privacyLevel === 'string' ? privacyLevel.trim() : '';
  const options = sanitizePublishOptions(publishOptions);
  const asksBranded = brandedContent === true || isBrandedContentRequested({ publishOptions });

  // Rules that do not require creator_info run before any TikTok call.
  validatePostInfoRules({
    privacyLevel: level,
    publishOptions,
    brandedContent: asksBranded,
    info: null,
  });

  const shouldFetch = Boolean(level) || Boolean(options && hasEnabledInteraction(options));
  if (!shouldFetch) return null;

  const token = accessToken || (await getValidAccessToken(account, companyId));
  if (!token) {
    throw { code: 'NO_ACCESS_TOKEN', message: 'توكن حساب TikTok غير صالح، أعد ربط الحساب' };
  }
  const info = await queryCreatorInfo(token);
  validatePostInfoRules({
    privacyLevel: level,
    publishOptions,
    brandedContent: asksBranded,
    info,
  });
  return info;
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
 * Validates every TikTok target's privacy and publish options against the
 * account's creator_info. Targets without those values keep legacy behavior.
 */
async function validateTargetsPrivacy({ companyId, targets }) {
  const checks = new Map();

  for (const target of Array.isArray(targets) ? targets : []) {
    if (String(target?.platform || '').toUpperCase() !== 'TIKTOK') continue;
    // Draft uploads never require creator_info, privacy, or post_info options.
    if (isDraftPublishOptions(target?.publishOptions)) continue;
    const rawPrivacy = target?.privacyLevel;
    if (rawPrivacy !== undefined && rawPrivacy !== null && typeof rawPrivacy !== 'string') {
      throw validationError('مستوى الخصوصية المرسل غير صالح');
    }
    const level = typeof rawPrivacy === 'string' ? rawPrivacy.trim() : '';
    const publishOptions = target?.publishOptions;
    const options = sanitizePublishOptions(publishOptions);
    const asksBranded = isBrandedContentRequested(target);

    validatePostInfoRules({
      privacyLevel: level,
      publishOptions,
      brandedContent: asksBranded,
      info: null,
    });

    const shouldFetch = Boolean(level) || Boolean(options && hasEnabledInteraction(options));
    if (!shouldFetch) continue;

    const ref = String(target?.ref || target?.targetRef || '').trim();
    if (!ref) throw validationError('اختر حساب TikTok المرتبط بالخصوصية');
    let entry = checks.get(ref);
    if (!entry) {
      entry = { levels: new Set(), options: [] };
      checks.set(ref, entry);
    }
    if (level) entry.levels.add(level);
    if (options && hasEnabledInteraction(options)) entry.options.push(options);
  }

  for (const [ref, entry] of checks) {
    let info;
    try {
      info = await getCreatorInfo({ companyId, accountRef: ref });
    } catch (err) {
      throw validationError(err?.message || 'تعذر التحقق من إعدادات TikTok للحساب');
    }
    for (const level of entry.levels) {
      if (!info.privacyLevelOptions.includes(level)) {
        throw validationError('مستوى الخصوصية المختار غير متاح لهذا الحساب على TikTok');
      }
    }
    for (const options of entry.options) {
      if (options.allowComment && info.commentDisabled) {
        throw validationError('التعليقات معطّلة لهذا الحساب على TikTok');
      }
      if (options.allowDuet && info.duetDisabled) {
        throw validationError('Duet معطّل لهذا الحساب على TikTok');
      }
      if (options.allowStitch && info.stitchDisabled) {
        throw validationError('Stitch معطّل لهذا الحساب على TikTok');
      }
    }
  }
}

module.exports = {
  initPublish,
  initDraft,
  pollStatus,
  refreshStatus,
  listPosts,
  getCreatorInfo,
  assertPrivacyLevelAllowed,
  validatePublishRequest,
  validateTargetsPrivacy,
  translateTikTokError,
  isPermanentTikTokError,
};
