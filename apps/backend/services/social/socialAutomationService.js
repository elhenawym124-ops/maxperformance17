/**
 * Social interactions automation.
 * Watches Facebook comments for keyword matches and performs:
 *   - a public reply on the comment
 *   - a private DM to the commenter
 * with per-person throttles and a STOP opt-out, mirroring the safety rails of
 * the post-publishing engine (no spam loops on old comments).
 *
 * Pure helpers are exported for unit tests; DB / Graph calls stay behind
 * functions that require their modules lazily so tests can load this file
 * without booting the whole backend.
 */

const PLATFORM = 'FACEBOOK';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * ONE_DAY_MS;
const MAX_RUNS_PER_PERSON_DAY = 1;
const MAX_RUNS_PER_PERSON_MONTH = 5;
// Give the existing per-page/per-post auto-reply pipeline (webhook-driven) a
// head start: the cron only picks comments that are still unanswered after this
// window, so the two reply paths never answer the same comment twice.
const MIN_COMMENT_AGE_MS = 2 * 60 * 1000;

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean);
  }
  return String(value || '')
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(text, keyword, matchType = 'contains') {
  const haystack = normalizeText(text);
  const needle = normalizeText(keyword);
  if (!haystack || !needle) return false;

  if (matchType === 'exact') return haystack === needle;
  if (matchType === 'word') {
    const pattern = new RegExp(
      `(^|[^\\p{L}\\p{N}_])${escapeRegex(needle)}([^\\p{L}\\p{N}_]|$)`,
      'u',
    );
    return pattern.test(haystack);
  }
  // any / contains (and unknown values default to contains)
  return haystack.includes(needle);
}

/**
 * Returns the matched keyword, or null when the comment must not trigger.
 * `any` matches every comment (still subject to excludeKeywords).
 */
function matchAutomation(text, automation) {
  const haystack = normalizeText(text);
  if (!haystack) return null;

  const excludes = normalizeList(automation?.excludeKeywords);
  if (excludes.some((keyword) => matchesKeyword(haystack, keyword, 'contains'))) {
    return null;
  }

  const matchType = String(automation?.matchType || 'contains');
  if (matchType === 'any') return '*';

  const keywords = normalizeList(automation?.keywords);
  for (const keyword of keywords) {
    if (matchesKeyword(haystack, keyword, matchType)) return keyword;
  }
  return null;
}

function pickVariant(template, random = Math.random) {
  const variants = String(template || '')
    .split('|||')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!variants.length) return '';
  const index = Math.min(
    variants.length - 1,
    Math.max(0, Math.floor(random() * variants.length)),
  );
  return variants[index];
}

function renderTemplate(template, vars = {}) {
  return String(template || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
    const value = vars[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

function isStopMessage(text) {
  const normalized = normalizeText(text);
  return normalized === 'stop' || normalized === 'إيقاف' || normalized === 'ايقاف';
}

/**
 * Throttle decision for one person/automation.
 * Returns a human-readable reason when the run must be skipped, else null.
 */
function limitReason({ runsToday = 0, runsMonth = 0 } = {}) {
  if (runsToday >= MAX_RUNS_PER_PERSON_DAY) {
    return 'تم الرد على نفس الشخص خلال 24 ساعة';
  }
  if (runsMonth >= MAX_RUNS_PER_PERSON_MONTH) {
    return 'تجاوز الحد الشهري لنفس الشخص';
  }
  return null;
}

function getDb() {
  // Lazy: unit tests can require this module without a database connection.
  return require('../sharedDatabase').getSharedPrismaClient();
}

function serializeRule(rule) {
  if (!rule) return null;
  return {
    ...rule,
    keywords: normalizeList(rule.keywords),
    excludeKeywords: normalizeList(rule.excludeKeywords),
    hasReply: Boolean(rule.replyTemplate),
    hasDm: Boolean(rule.dmTemplate),
  };
}

async function listRules(companyId) {
  const db = getDb();
  const rules = await db.socialAutomation.findMany({
    where: { companyId },
    orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
  });
  return rules.map(serializeRule);
}

function normalizeRuleInput(input = {}) {
  const matchType = ['any', 'contains', 'word', 'exact'].includes(input.matchType)
    ? input.matchType
    : 'contains';
  const keywords = Array.isArray(input.keywords)
    ? input.keywords.join('\n')
    : String(input.keywords || '');
  const excludeKeywords = Array.isArray(input.excludeKeywords)
    ? input.excludeKeywords.join('\n')
    : String(input.excludeKeywords || '');

  return {
    name: String(input.name || '').trim().slice(0, 120),
    platform: PLATFORM,
    pageId: input.pageId ? String(input.pageId) : null,
    matchType,
    keywords,
    excludeKeywords,
    replyTemplate: input.replyTemplate ? String(input.replyTemplate) : null,
    dmTemplate: input.dmTemplate ? String(input.dmTemplate) : null,
    isActive: input.isActive !== false,
  };
}

async function createRule(companyId, input) {
  const data = normalizeRuleInput(input);
  if (!data.name) {
    const error = new Error('اسم الأتمتة مطلوب');
    error.code = 'VALIDATION';
    throw error;
  }
  if (data.matchType !== 'any' && !normalizeList(data.keywords).length) {
    const error = new Error('أضف كلمة مفتاحية واحدة على الأقل');
    error.code = 'VALIDATION';
    throw error;
  }
  if (!data.replyTemplate && !data.dmTemplate) {
    const error = new Error('أضف رداً عاماً أو رسالة خاصة على الأقل');
    error.code = 'VALIDATION';
    throw error;
  }
  const db = getDb();
  const rule = await db.socialAutomation.create({
    data: { ...data, companyId },
  });
  return serializeRule(rule);
}

async function updateRule(companyId, id, input) {
  const db = getDb();
  const existing = await db.socialAutomation.findFirst({ where: { id, companyId } });
  if (!existing) {
    const error = new Error('الأتمتة غير موجودة');
    error.code = 'NOT_FOUND';
    throw error;
  }
  const data = normalizeRuleInput({ ...existing, ...input });
  if (!data.name) {
    const error = new Error('اسم الأتمتة مطلوب');
    error.code = 'VALIDATION';
    throw error;
  }
  if (data.matchType !== 'any' && !normalizeList(data.keywords).length) {
    const error = new Error('أضف كلمة مفتاحية واحدة على الأقل');
    error.code = 'VALIDATION';
    throw error;
  }
  if (!data.replyTemplate && !data.dmTemplate) {
    const error = new Error('أضف رداً عاماً أو رسالة خاصة على الأقل');
    error.code = 'VALIDATION';
    throw error;
  }
  const rule = await db.socialAutomation.update({ where: { id }, data });
  return serializeRule(rule);
}

async function deleteRule(companyId, id) {
  const db = getDb();
  const deleted = await db.socialAutomation.deleteMany({ where: { id, companyId } });
  if (!deleted.count) {
    const error = new Error('الأتمتة غير موجودة');
    error.code = 'NOT_FOUND';
    throw error;
  }
  return { id };
}

async function listRuns(companyId, limit = 50) {
  const db = getDb();
  return db.socialAutomationRun.findMany({
    where: { companyId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(Number(limit) || 50, 1), 200),
    include: { automation: { select: { name: true } } },
  });
}

async function listOptOuts(companyId, limit = 100) {
  const db = getDb();
  return db.socialAutomationOptOut.findMany({
    where: { companyId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(Number(limit) || 100, 1), 500),
  });
}

async function recordRun(data) {
  const db = getDb();
  try {
    return await db.socialAutomationRun.create({ data });
  } catch (error) {
    // Unique (automationId, commentId) means the comment was already handled.
    if (error?.code === 'P2002') return null;
    throw error;
  }
}

async function processComment(comment, options = {}) {
  const now = options.now ? new Date(options.now) : new Date();
  if (!comment?.companyId || !comment?.commentId || !comment?.senderId) return null;
  if (comment.response || comment.respondedAt) return null;

  const db = getDb();

  if (isStopMessage(comment.message)) {
    await db.socialAutomationOptOut.upsert({
      where: {
        companyId_platform_senderId: {
          companyId: comment.companyId,
          platform: PLATFORM,
          senderId: comment.senderId,
        },
      },
      update: { reason: 'STOP' },
      create: {
        companyId: comment.companyId,
        platform: PLATFORM,
        senderId: comment.senderId,
        reason: 'STOP',
      },
    });
    return { status: 'OPT_OUT' };
  }

  const optOut = await db.socialAutomationOptOut.findUnique({
    where: {
      companyId_platform_senderId: {
        companyId: comment.companyId,
        platform: PLATFORM,
        senderId: comment.senderId,
      },
    },
  });
  if (optOut) return { status: 'SKIPPED', reason: 'opted_out' };

  const rules = await db.socialAutomation.findMany({
    where: {
      companyId: comment.companyId,
      platform: PLATFORM,
      isActive: true,
      OR: [{ pageId: null }, { pageId: comment.pageId || '__none__' }],
    },
    orderBy: { createdAt: 'asc' },
  });

  for (const rule of rules) {
    const matchedKeyword = matchAutomation(comment.message, rule);
    if (!matchedKeyword) continue;

    const runsToday = await db.socialAutomationRun.count({
      where: {
        automationId: rule.id,
        senderId: comment.senderId,
        status: 'SENT',
        createdAt: { gte: new Date(now.getTime() - ONE_DAY_MS) },
      },
    });
    const runsMonth = await db.socialAutomationRun.count({
      where: {
        senderId: comment.senderId,
        status: 'SENT',
        createdAt: { gte: new Date(now.getTime() - THIRTY_DAYS_MS) },
      },
    });
    const blocked = limitReason({ runsToday, runsMonth });
    if (blocked) {
      await recordRun({
        automationId: rule.id,
        companyId: comment.companyId,
        commentId: comment.commentId,
        senderId: comment.senderId,
        matchedKeyword,
        action: rule.dmTemplate && rule.replyTemplate ? 'both' : rule.dmTemplate ? 'dm' : 'reply',
        status: 'SKIPPED',
        reason: blocked,
      });
      return { status: 'SKIPPED', reason: blocked };
    }

    const { getPageToken, sendFacebookCommentReply } = require('../../utils/allFunctions');
    const pageData = comment.pageId ? await getPageToken(comment.pageId) : null;
    if (!pageData?.pageAccessToken) {
      await recordRun({
        automationId: rule.id,
        companyId: comment.companyId,
        commentId: comment.commentId,
        senderId: comment.senderId,
        matchedKeyword,
        action: 'reply',
        status: 'FAILED',
        reason: 'لا يوجد توكن صالح للصفحة',
      });
      return { status: 'FAILED', reason: 'no_page_token' };
    }

    const vars = {
      name: comment.senderName || '',
      comment: comment.message || '',
      keyword: matchedKeyword === '*' ? '' : matchedKeyword,
    };

    let replyId = null;
    let messageId = null;
    const replyText = renderTemplate(pickVariant(rule.replyTemplate), vars).trim();
    const dmText = renderTemplate(pickVariant(rule.dmTemplate), vars).trim();

    try {
      if (replyText) {
        const ok = await sendFacebookCommentReply(
          comment.commentId,
          replyText,
          pageData.pageAccessToken,
        );
        if (ok) replyId = comment.commentId;
      }

      if (dmText) {
        const { sendProductionFacebookMessage } = require('../../utils/production-facebook-fix');
        const result = await sendProductionFacebookMessage(
          comment.senderId,
          dmText,
          'TEXT',
          comment.pageId,
          pageData.pageAccessToken,
        );
        if (result?.success) messageId = result.messageId || null;
      }
    } catch (error) {
      await recordRun({
        automationId: rule.id,
        companyId: comment.companyId,
        commentId: comment.commentId,
        senderId: comment.senderId,
        matchedKeyword,
        action: dmText && replyText ? 'both' : dmText ? 'dm' : 'reply',
        status: 'FAILED',
        reason: String(error?.message || error).slice(0, 1000),
      });
      return { status: 'FAILED', reason: 'send_failed' };
    }

    await db.facebookComment.updateMany({
      where: { commentId: comment.commentId, companyId: comment.companyId },
      data: {
        response: replyText || dmText || 'تم الرد تلقائياً',
        respondedAt: now,
      },
    });

    await recordRun({
      automationId: rule.id,
      companyId: comment.companyId,
      commentId: comment.commentId,
      senderId: comment.senderId,
      matchedKeyword,
      action: dmText && replyText ? 'both' : dmText ? 'dm' : 'reply',
      status: 'SENT',
      replyId,
      messageId,
    });

    return { status: 'SENT', automationId: rule.id };
  }

  return null;
}

/**
 * Cron entry point: scans recent unanswered Facebook comments and applies rules.
 * The post-response auto-reply pipeline sets `response`, so those comments are
 * never touched twice.
 */
async function processPending({ limit = 20, now = new Date() } = {}) {
  const db = getDb();
  const activeRules = await db.socialAutomation.count({ where: { isActive: true } });
  if (!activeRules) return 0;

  const since = new Date(now.getTime() - ONE_DAY_MS);
  const comments = await db.facebookComment.findMany({
    where: {
      companyId: { not: null },
      response: null,
      respondedAt: null,
      isFiltered: false,
      createdTime: { gte: since, lte: new Date(now.getTime() - MIN_COMMENT_AGE_MS) },
    },
    orderBy: { createdTime: 'asc' },
    take: Math.min(Math.max(Number(limit) || 20, 1), 100),
    select: {
      id: true,
      commentId: true,
      postId: true,
      senderId: true,
      senderName: true,
      message: true,
      pageId: true,
      companyId: true,
      createdTime: true,
      response: true,
      respondedAt: true,
    },
  });

  let processed = 0;
  for (const comment of comments) {
    try {
      const result = await processComment(comment, { now });
      if (result) processed += 1;
    } catch (error) {
      console.error('[SOCIAL-AUTOMATION] comment failed:', comment.commentId, error?.message || error);
    }
  }
  return processed;
}

module.exports = {
  // pure helpers (tests)
  normalizeText,
  normalizeList,
  matchesKeyword,
  matchAutomation,
  pickVariant,
  renderTemplate,
  isStopMessage,
  limitReason,
  // CRUD
  listRules,
  createRule,
  updateRule,
  deleteRule,
  listRuns,
  listOptOuts,
  // engine
  processComment,
  processPending,
  MAX_RUNS_PER_PERSON_DAY,
  MAX_RUNS_PER_PERSON_MONTH,
};
