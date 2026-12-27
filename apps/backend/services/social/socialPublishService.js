/**
 * Unified publishing engine.
 * One SocialPost fans out to N SocialPostTarget rows; each target is published by the
 * adapter of its platform, which reuses that platform's existing integration service.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const { getAdapter } = require('./adapters');
const { extractError } = require('./utils');
const { validatePost } = require('./socialValidation');
const { sanitizePublishOptions } = require('../tiktok/tiktokPublishOptions');

const MAX_TARGETS = 30;
const MAX_MEDIA = 10;
const MAX_ATTEMPTS = 3;
const STUCK_TARGET_MS = 10 * 60 * 1000;
const TIKTOK_STUCK_TARGET_MS = 30 * 60 * 1000;

function validationError(message) {
  const error = new Error(message);
  error.code = 'VALIDATION';
  return error;
}

function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseMedia(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => typeof item === 'string' && item.trim())
    .map((item) => item.trim())
    .slice(0, MAX_MEDIA);
}

function normalizeTargets(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const targets = [];
  for (const raw of list) {
    const platform = String(raw?.platform || '').toUpperCase();
    const ref = String(raw?.ref || '').trim();
    if (!platform || !ref) continue;
    const key = `${platform}:${ref}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const privacyLevel =
      platform === 'TIKTOK' && typeof raw?.privacyLevel === 'string'
        ? raw.privacyLevel.trim().slice(0, 64)
        : '';
    const publishOptions =
      platform === 'TIKTOK' ? sanitizePublishOptions(raw?.publishOptions) : null;
    targets.push({
      platform,
      ref,
      name: raw?.name ? String(raw.name).slice(0, 150) : null,
      ...(privacyLevel ? { privacyLevel } : {}),
      ...(publishOptions ? { publishOptions } : {}),
    });
    if (targets.length >= MAX_TARGETS) break;
  }
  return targets;
}

/** أخطاء الصلاحيات/التوكن مش هتتحل بإعادة المحاولة — لازم إجراء من المستخدم. */
const PERMANENT_ERROR_PATTERN =
  /\(#(?:10|100|190|200|283)\)|pages_read_engagement|Invalid OAuth access token|Session has expired|publisher permission/i;

function describeError(error) {
  const message = extractError(error);
  if (/\(#283\)|pages_read_engagement/i.test(message)) {
    return {
      message:
        `${message} — صلاحيات الصفحة ناقصة (pages_read_engagement). ` +
        'اربط System User Token بوضع PRIMARY من إعدادات فيسبوك (أو أعد ربط الصفحة) ثم أعد المحاولة.',
      permanent: true,
    };
  }
  return {
    message,
    permanent: error?.permanent === true || PERMANENT_ERROR_PATTERN.test(message),
  };
}

async function createPost({ companyId, userId, body, linkUrl, mediaUrls, scheduledAt, targets, status }) {
  const db = getSharedPrismaClient();
  const text = typeof body === 'string' ? body.trim() : '';
  const media = parseMedia(mediaUrls);
  const normalized = normalizeTargets(targets);

  if (!text && !media.length) {
    throw validationError('اكتب نص المنشور أو أضف صورة/فيديو');
  }
  if (!normalized.length) {
    throw validationError('اختر وجهة نشر واحدة على الأقل');
  }

  const when = toDate(scheduledAt);
  const isFuture = Boolean(when && when.getTime() > Date.now() + 30 * 1000);
  const isDraft = String(status || '').toUpperCase() === 'DRAFT';

  if (!isDraft) {
    const errors = validatePost({ body: text, mediaUrls: media, targets: normalized });
    if (errors.length) {
      throw validationError(errors.join(' — '));
    }
  }

  const post = await db.socialPost.create({
    data: {
      companyId,
      body: text,
      linkUrl: linkUrl ? String(linkUrl).trim() || null : null,
      mediaUrls: media,
      status: isDraft ? 'DRAFT' : isFuture ? 'SCHEDULED' : 'PUBLISHING',
      scheduledAt: when,
      createdBy: userId || null,
      targets: {
        create: normalized.map((item) => ({
          companyId,
          platform: item.platform,
          targetRef: item.ref,
          targetName: item.name,
          privacyLevel: item.privacyLevel || null,
          ...(item.publishOptions ? { publishOptions: item.publishOptions } : {}),
        })),
      },
    },
    include: { targets: true },
  });

  if (!isDraft && !isFuture) {
    dispatchPost(post.id).catch((error) =>
      console.error('[SOCIAL-PUBLISH] dispatch failed:', error?.message || error)
    );
  }

  return post;
}

const EDITABLE_STATUSES = ['DRAFT', 'SCHEDULED', 'FAILED', 'CANCELLED'];

async function updatePost({ companyId, id, body, linkUrl, mediaUrls, scheduledAt }) {
  const db = getSharedPrismaClient();
  const post = await db.socialPost.findFirst({
    where: { id, companyId },
    include: { targets: true },
  });
  if (!post) {
    const error = new Error('المنشور غير موجود');
    error.code = 'NOT_FOUND';
    throw error;
  }
  if (!EDITABLE_STATUSES.includes(post.status)) {
    throw validationError('لا يمكن تعديل منشور بدأ النشر بالفعل');
  }

  const text = typeof body === 'string' ? body.trim() : post.body;
  const media = mediaUrls === undefined ? (Array.isArray(post.mediaUrls) ? post.mediaUrls : []) : parseMedia(mediaUrls);
  if (!text && !media.length) {
    throw validationError('اكتب نص المنشور أو أضف صورة/فيديو');
  }

  let when = post.scheduledAt;
  if (scheduledAt !== undefined) {
    if (scheduledAt === null || scheduledAt === '') {
      when = null;
    } else {
      when = toDate(scheduledAt);
      if (!when) {
        throw validationError('موعد الجدولة غير صالح');
      }
      if (when.getTime() <= Date.now()) {
        throw validationError('اختر موعداً في المستقبل');
      }
    }
  } else if (when && when.getTime() <= Date.now()) {
    // A missed schedule must not publish on the next cron tick just because
    // the body was edited: send it back to drafts until a new date is chosen.
    when = null;
  }

  const nextStatus = when ? 'SCHEDULED' : 'DRAFT';

  if (nextStatus === 'SCHEDULED') {
    const errors = validatePost({
      body: text,
      mediaUrls: media,
      targets: post.targets || [],
    });
    if (errors.length) {
      throw validationError(errors.join(' — '));
    }
  }

  return db.socialPost.update({
    where: { id },
    data: {
      body: text,
      linkUrl: linkUrl === undefined ? post.linkUrl : linkUrl ? String(linkUrl).trim() || null : null,
      mediaUrls: media,
      scheduledAt: when,
      status: nextStatus,
    },
    include: { targets: { orderBy: { createdAt: 'asc' } } },
  });
}

async function listCalendar({ companyId, from, to }) {
  const db = getSharedPrismaClient();
  const fromDate = toDate(from);
  const toDateValue = toDate(to);
  if (!fromDate || !toDateValue) {
    throw validationError('نطاق التقويم غير صالح');
  }
  if (fromDate.getTime() > toDateValue.getTime()) {
    throw validationError('تاريخ البداية بعد تاريخ النهاية');
  }

  return db.socialPost.findMany({
    where: {
      companyId,
      OR: [
        { scheduledAt: { gte: fromDate, lte: toDateValue } },
        { publishedAt: { gte: fromDate, lte: toDateValue } },
      ],
    },
    include: { targets: { orderBy: { createdAt: 'asc' } } },
    orderBy: [{ scheduledAt: 'asc' }, { publishedAt: 'asc' }],
    take: 500,
  });
}

function dayKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

/** Pure helper for tests: buckets posts into one row per day. */
function bucketDaily(posts = [], days = 30, now = new Date()) {
  const rows = [];
  const index = new Map();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
    const key = dayKey(date);
    const row = { date: key, published: 0, scheduled: 0, failed: 0 };
    rows.push(row);
    index.set(key, row);
  }

  for (const post of posts) {
    const publishedKey = post.publishedAt ? dayKey(post.publishedAt) : null;
    const scheduledKey = post.scheduledAt ? dayKey(post.scheduledAt) : null;
    if (publishedKey && index.has(publishedKey)) {
      if (post.status === 'PUBLISHED' || post.status === 'PARTIAL') index.get(publishedKey).published += 1;
    }
    if (scheduledKey && index.has(scheduledKey)) {
      if (post.status === 'SCHEDULED') index.get(scheduledKey).scheduled += 1;
      if (post.status === 'FAILED') index.get(scheduledKey).failed += 1;
    }
  }

  return rows;
}

async function analytics({ companyId, days = 30 }) {
  const db = getSharedPrismaClient();
  const safeDays = Math.min(Math.max(Number(days) || 30, 1), 365);
  const now = new Date();
  const since = new Date(now.getTime() - safeDays * 24 * 60 * 60 * 1000);

  const posts = await db.socialPost.findMany({
    where: {
      companyId,
      OR: [
        { createdAt: { gte: since } },
        { scheduledAt: { gte: since } },
        { publishedAt: { gte: since } },
      ],
    },
    include: { targets: true },
    orderBy: { createdAt: 'desc' },
    take: 2000,
  });

  const totals = {
    total: posts.length,
    draft: 0,
    scheduled: 0,
    publishing: 0,
    published: 0,
    partial: 0,
    failed: 0,
    cancelled: 0,
  };
  const platformMap = new Map();
  const ensurePlatform = (platform) => {
    if (!platformMap.has(platform)) {
      platformMap.set(platform, {
        platform,
        count: 0,
        published: 0,
        failed: 0,
        pending: 0,
      });
    }
    return platformMap.get(platform);
  };

  for (const post of posts) {
    const key = String(post.status || '').toLowerCase();
    if (key in totals) totals[key] += 1;
    for (const target of post.targets || []) {
      const row = ensurePlatform(target.platform);
      row.count += 1;
      if (target.status === 'PUBLISHED') row.published += 1;
      else if (target.status === 'FAILED') row.failed += 1;
      else row.pending += 1;
    }
  }

  const topPosts = posts
    .filter((post) => post.status === 'PUBLISHED' || post.status === 'PARTIAL')
    .sort((a, b) => {
      const aTime = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const bTime = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      return bTime - aTime;
    })
    .slice(0, 10)
    .map((post) => ({
      id: post.id,
      body: post.body,
      status: post.status,
      publishedAt: post.publishedAt,
      scheduledAt: post.scheduledAt,
      targets: (post.targets || []).map((target) => ({
        platform: target.platform,
        status: target.status,
        permalink: target.permalink,
      })),
    }));

  return {
    range: { from: since.toISOString(), to: now.toISOString(), days: safeDays },
    totals,
    byPlatform: Array.from(platformMap.values()).sort((a, b) => b.count - a.count),
    daily: bucketDaily(posts, safeDays, now),
    topPosts,
  };
}

async function rollup(postId) {
  const db = getSharedPrismaClient();
  const targets = await db.socialPostTarget.findMany({ where: { postId } });
  if (!targets.length) return null;

  const total = targets.length;
  const published = targets.filter((target) => target.status === 'PUBLISHED').length;
  const failed = targets.filter((target) => target.status === 'FAILED').length;
  const cancelled = targets.filter((target) => target.status === 'CANCELLED').length;
  const active = total - published - failed - cancelled;

  let status = 'PUBLISHING';
  if (active > 0) status = 'PUBLISHING';
  else if (published === total) status = 'PUBLISHED';
  else if (published > 0) status = 'PARTIAL';
  else if (cancelled === total) status = 'CANCELLED';
  else status = 'FAILED';

  const data = { status };
  if (status === 'PUBLISHED' || status === 'PARTIAL') data.publishedAt = new Date();

  return db.socialPost.update({ where: { id: postId }, data });
}

async function dispatchPost(postId) {
  const db = getSharedPrismaClient();
  const post = await db.socialPost.findUnique({ where: { id: postId }, include: { targets: true } });
  if (!post || post.status === 'CANCELLED') return post;

  const payload = {
    ...post,
    mediaUrls: Array.isArray(post.mediaUrls) ? post.mediaUrls : [],
  };

  for (const target of post.targets.filter((item) => item.status === 'PENDING')) {
    // TikTok publish_id already accepted for this target: never send it again.
    if (target.platform === 'TIKTOK' && target.externalId) continue;

    const claimed = await db.socialPostTarget.updateMany({
      where: { id: target.id, status: 'PENDING' },
      data: { status: 'PUBLISHING', attempts: { increment: 1 } },
    });
    if (!claimed.count) continue;

    const adapter = getAdapter(target.platform);
    try {
      if (!adapter) throw new Error('المنصة غير مدعومة للنشر من المنصة');
      const result = await adapter.publish({ companyId: post.companyId, target, post: payload });
      const pending = result?.pending === true;
      await db.socialPostTarget.update({
        where: { id: target.id },
        data: {
          // TikTok Direct Post is async: stays PUBLISHING until status cron confirms.
          status: pending ? 'PUBLISHING' : 'PUBLISHED',
          externalId: result?.externalId ? String(result.externalId).slice(0, 200) : null,
          permalink: result?.permalink || null,
          ...(pending ? {} : { publishedAt: new Date() }),
          errorMessage: null,
        },
      });
    } catch (error) {
      const { message, permanent } = describeError(error);
      await db.socialPostTarget.update({
        where: { id: target.id },
        data: {
          status: 'FAILED',
          errorMessage: message.slice(0, 1000),
          // الأخطاء الدائمة (صلاحيات/توكن) متتكررش تلقائيًا — المستخدم يعيد المحاولة يدويًا بعد الإصلاح
          ...(permanent ? { attempts: MAX_ATTEMPTS } : {}),
        },
      });
    }
  }

  return rollup(postId);
}

async function publishNow({ companyId, id }) {
  const db = getSharedPrismaClient();
  const post = await db.socialPost.findFirst({ where: { id, companyId }, include: { targets: true } });
  if (!post) {
    const error = new Error('المنشور غير موجود');
    error.code = 'NOT_FOUND';
    throw error;
  }
  if (post.status === 'PUBLISHED' || post.status === 'CANCELLED') {
    throw validationError('لا يمكن نشر هذا المنشور في حالته الحالية');
  }

  const errors = validatePost({
    body: post.body,
    mediaUrls: Array.isArray(post.mediaUrls) ? post.mediaUrls : [],
    targets: post.targets || [],
  });
  if (errors.length) {
    throw validationError(errors.join(' — '));
  }

  await db.socialPostTarget.updateMany({
    where: {
      postId: id,
      status: { in: ['FAILED', 'PENDING'] },
      NOT: { platform: 'TIKTOK', externalId: { not: null } },
    },
    data: { status: 'PENDING', errorMessage: null },
  });
  await db.socialPost.update({
    where: { id },
    data: { status: 'PUBLISHING', scheduledAt: post.scheduledAt || new Date() },
  });

  dispatchPost(id).catch((error) =>
    console.error('[SOCIAL-PUBLISH] publishNow failed:', error?.message || error)
  );

  return getPost({ companyId, id });
}

async function cancel({ companyId, id }) {
  const db = getSharedPrismaClient();
  const post = await db.socialPost.findFirst({ where: { id, companyId } });
  if (!post) {
    const error = new Error('المنشور غير موجود');
    error.code = 'NOT_FOUND';
    throw error;
  }
  await db.socialPostTarget.updateMany({
    where: { postId: id, status: { in: ['PENDING', 'PUBLISHING'] } },
    data: { status: 'CANCELLED' },
  });
  await db.socialPost.update({ where: { id }, data: { status: 'CANCELLED' } });
  return getPost({ companyId, id });
}

async function retry({ companyId, id }) {
  const db = getSharedPrismaClient();
  const post = await db.socialPost.findFirst({ where: { id, companyId } });
  if (!post) {
    const error = new Error('المنشور غير موجود');
    error.code = 'NOT_FOUND';
    throw error;
  }
  const reset = await db.socialPostTarget.updateMany({
    where: {
      postId: id,
      status: 'FAILED',
      NOT: { platform: 'TIKTOK', externalId: { not: null } },
    },
    data: { status: 'PENDING', errorMessage: null, attempts: 0 },
  });
  if (!reset.count) {
    throw validationError('لا توجد وجهات فاشلة لإعادة المحاولة');
  }
  await db.socialPost.update({ where: { id }, data: { status: 'PUBLISHING' } });
  dispatchPost(id).catch((error) =>
    console.error('[SOCIAL-PUBLISH] retry failed:', error?.message || error)
  );
  return getPost({ companyId, id });
}

async function remove({ companyId, id }) {
  const db = getSharedPrismaClient();
  const post = await db.socialPost.findFirst({ where: { id, companyId } });
  if (!post) {
    const error = new Error('المنشور غير موجود');
    error.code = 'NOT_FOUND';
    throw error;
  }
  if (!['DRAFT', 'SCHEDULED', 'CANCELLED', 'FAILED'].includes(post.status)) {
    throw validationError('لا يمكن حذف منشور بدأ النشر بالفعل');
  }
  await db.socialPost.delete({ where: { id } });
  return { id };
}

async function getPost({ companyId, id }) {
  const db = getSharedPrismaClient();
  const post = await db.socialPost.findFirst({
    where: { id, companyId },
    include: { targets: { orderBy: { createdAt: 'asc' } } },
  });
  if (!post) {
    const error = new Error('المنشور غير موجود');
    error.code = 'NOT_FOUND';
    throw error;
  }
  return post;
}

async function listPosts({ companyId, page = 1, limit = 20, status }) {
  const db = getSharedPrismaClient();
  const safePage = Math.max(Number(page) || 1, 1);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const where = { companyId };
  if (status && status !== 'ALL') where.status = String(status).toUpperCase();

  const [data, total] = await Promise.all([
    db.socialPost.findMany({
      where,
      include: { targets: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    }),
    db.socialPost.count({ where }),
  ]);

  return {
    data,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    },
  };
}

async function stats({ companyId }) {
  const db = getSharedPrismaClient();
  const [total, scheduled, published, failed, grouped] = await Promise.all([
    db.socialPost.count({ where: { companyId } }),
    db.socialPost.count({ where: { companyId, status: 'SCHEDULED' } }),
    db.socialPost.count({ where: { companyId, status: { in: ['PUBLISHED', 'PARTIAL'] } } }),
    db.socialPost.count({ where: { companyId, status: 'FAILED' } }),
    db.socialPostTarget.groupBy({
      by: ['platform'],
      where: { companyId },
      _count: { _all: true },
    }),
  ]);

  const publishedByPlatform = await db.socialPostTarget.groupBy({
    by: ['platform'],
    where: { companyId, status: 'PUBLISHED' },
    _count: { _all: true },
  });
  const failedByPlatform = await db.socialPostTarget.groupBy({
    by: ['platform'],
    where: { companyId, status: 'FAILED' },
    _count: { _all: true },
  });
  const publishedMap = new Map(publishedByPlatform.map((row) => [row.platform, row._count._all]));
  const failedMap = new Map(failedByPlatform.map((row) => [row.platform, row._count._all]));

  return {
    total,
    scheduled,
    published,
    failed,
    byPlatform: grouped.map((row) => ({
      platform: row.platform,
      count: row._count._all,
      published: publishedMap.get(row.platform) || 0,
      failed: failedMap.get(row.platform) || 0,
    })),
  };
}

/** Cron entry point: publishes every post whose scheduled time has arrived. */
async function dispatchDue({ limit = 5 } = {}) {
  const db = getSharedPrismaClient();
  const due = await db.socialPost.findMany({
    where: { status: 'SCHEDULED', scheduledAt: { lte: new Date() } },
    orderBy: { scheduledAt: 'asc' },
    take: limit,
    select: { id: true },
  });

  for (const post of due) {
    const claimed = await db.socialPost.updateMany({
      where: { id: post.id, status: 'SCHEDULED' },
      data: { status: 'PUBLISHING' },
    });
    if (!claimed.count) continue;
    dispatchPost(post.id).catch((error) =>
      console.error('[SOCIAL-PUBLISH] due dispatch failed:', error?.message || error)
    );
  }

  return due.length;
}

/** Cron entry point: releases targets stuck in PUBLISHING and retries transient failures. */
async function reconcile({ limit = 20 } = {}) {
  const db = getSharedPrismaClient();
  const now = Date.now();

  await db.socialPostTarget.updateMany({
    where: {
      status: 'PUBLISHING',
      platform: { not: 'TIKTOK' },
      updatedAt: { lt: new Date(now - STUCK_TARGET_MS) },
    },
    data: { status: 'FAILED', errorMessage: 'تجاوز وقت النشر المسموح دون استجابة من المنصة' },
  });

  // TikTok Direct Post can stay PROCESSING longer; never auto-resend accepted posts.
  const stuckTikTok = await db.socialPostTarget.findMany({
    where: {
      status: 'PUBLISHING',
      platform: 'TIKTOK',
      updatedAt: { lt: new Date(now - TIKTOK_STUCK_TARGET_MS) },
    },
    select: { id: true, postId: true, externalId: true },
  });
  if (stuckTikTok.length) {
    const timedOut = [];
    const touchedPostIds = new Set();
    for (const target of stuckTikTok) {
      // Race: the status cron may have finished the TikTopPost before externalId
      // was persisted on the target. Read the real result before failing.
      let saved = null;
      if (target.externalId && typeof db.tikTokPost?.findFirst === 'function') {
        try {
          saved = await db.tikTokPost.findFirst({
            where: { publishId: target.externalId },
          });
        } catch (_) {
          saved = null;
        }
      }
      if (saved && (saved.status === 'PUBLISHED' || saved.status === 'FAILED')) {
        await db.socialPostTarget.update({
          where: { id: target.id },
          data:
            saved.status === 'PUBLISHED'
              ? {
                  status: 'PUBLISHED',
                  publishedAt: saved.publishedAt || new Date(),
                  errorMessage: null,
                }
              : {
                  status: 'FAILED',
                  errorMessage: saved.errorMessage || 'فشل النشر على TikTok',
                  attempts: MAX_ATTEMPTS,
                },
        });
        touchedPostIds.add(target.postId);
      } else {
        timedOut.push(target);
      }
    }
    if (timedOut.length) {
      await db.socialPostTarget.updateMany({
        where: { id: { in: timedOut.map((item) => item.id) } },
        data: {
          status: 'FAILED',
          errorMessage: 'تجاوز وقت النشر المسموح دون استجابة من TikTok',
          attempts: MAX_ATTEMPTS,
        },
      });
      for (const target of timedOut) touchedPostIds.add(target.postId);
    }
    for (const postId of touchedPostIds) {
      await rollup(postId);
    }
  }

  const candidates = await db.socialPostTarget.findMany({
    where: {
      status: 'FAILED',
      attempts: { lt: MAX_ATTEMPTS },
      createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      NOT: { platform: 'TIKTOK', externalId: { not: null } },
    },
    orderBy: { updatedAt: 'asc' },
    take: limit,
    select: { id: true, postId: true },
  });
  if (!candidates.length) return 0;

  await db.socialPostTarget.updateMany({
    where: { id: { in: candidates.map((item) => item.id) } },
    data: { status: 'PENDING', errorMessage: null },
  });

  const postIds = [...new Set(candidates.map((item) => item.postId))];
  for (const postId of postIds) {
    await db.socialPost.updateMany({
      where: { id: postId, status: { in: ['FAILED', 'PARTIAL'] } },
      data: { status: 'PUBLISHING' },
    });
    dispatchPost(postId).catch((error) =>
      console.error('[SOCIAL-PUBLISH] reconcile dispatch failed:', error?.message || error)
    );
  }

  return candidates.length;
}

module.exports = {
  createPost,
  updatePost,
  dispatchPost,
  publishNow,
  cancel,
  retry,
  remove,
  getPost,
  listPosts,
  listCalendar,
  bucketDaily,
  analytics,
  stats,
  rollup,
  dispatchDue,
  reconcile,
  MAX_ATTEMPTS,
};
