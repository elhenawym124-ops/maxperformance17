/**
 * Unified publishing engine.
 * One SocialPost fans out to N SocialPostTarget rows; each target is published by the
 * adapter of its platform, which reuses that platform's existing integration service.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const { getAdapter } = require('./adapters');
const { extractError } = require('./utils');

const MAX_TARGETS = 30;
const MAX_MEDIA = 10;
const MAX_ATTEMPTS = 3;
const STUCK_TARGET_MS = 10 * 60 * 1000;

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
    targets.push({
      platform,
      ref,
      name: raw?.name ? String(raw.name).slice(0, 150) : null,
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
  return { message, permanent: PERMANENT_ERROR_PATTERN.test(message) };
}

async function createPost({ companyId, userId, body, linkUrl, mediaUrls, scheduledAt, targets }) {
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

  const post = await db.socialPost.create({
    data: {
      companyId,
      body: text,
      linkUrl: linkUrl ? String(linkUrl).trim() || null : null,
      mediaUrls: media,
      status: isFuture ? 'SCHEDULED' : 'PUBLISHING',
      scheduledAt: when,
      createdBy: userId || null,
      targets: {
        create: normalized.map((item) => ({
          companyId,
          platform: item.platform,
          targetRef: item.ref,
          targetName: item.name,
        })),
      },
    },
    include: { targets: true },
  });

  if (!isFuture) {
    dispatchPost(post.id).catch((error) =>
      console.error('[SOCIAL-PUBLISH] dispatch failed:', error?.message || error)
    );
  }

  return post;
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
    const claimed = await db.socialPostTarget.updateMany({
      where: { id: target.id, status: 'PENDING' },
      data: { status: 'PUBLISHING', attempts: { increment: 1 } },
    });
    if (!claimed.count) continue;

    const adapter = getAdapter(target.platform);
    try {
      if (!adapter) throw new Error('المنصة غير مدعومة للنشر من المنصة');
      const result = await adapter.publish({ companyId: post.companyId, target, post: payload });
      await db.socialPostTarget.update({
        where: { id: target.id },
        data: {
          status: 'PUBLISHED',
          externalId: result?.externalId ? String(result.externalId).slice(0, 200) : null,
          permalink: result?.permalink || null,
          publishedAt: new Date(),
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

  await db.socialPostTarget.updateMany({
    where: { postId: id, status: { in: ['FAILED', 'PENDING'] } },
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
    where: { postId: id, status: 'FAILED' },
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

  await db.socialPostTarget.updateMany({
    where: { status: 'PUBLISHING', updatedAt: { lt: new Date(Date.now() - STUCK_TARGET_MS) } },
    data: { status: 'FAILED', errorMessage: 'تجاوز وقت النشر المسموح دون استجابة من المنصة' },
  });

  const candidates = await db.socialPostTarget.findMany({
    where: {
      status: 'FAILED',
      attempts: { lt: MAX_ATTEMPTS },
      createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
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
  dispatchPost,
  publishNow,
  cancel,
  retry,
  remove,
  getPost,
  listPosts,
  stats,
  dispatchDue,
  reconcile,
  MAX_ATTEMPTS,
};
