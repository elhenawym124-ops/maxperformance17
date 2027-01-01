/**
 * Automatic replies to Facebook comments: a fixed text or the company's agent.
 * The webhook answers at once; the minute job picks up what was delayed, refused for a while, or cut by a restart.
 */
const { getSharedPrismaClient } = require('../sharedDatabase');
const { parseVariations, pickVariation } = require('../../utils/commentReplyVariations');
const { deliverReply, customerOf, conversationOf, announce } = require('./reply');

const MAX_ATTEMPTS = 3;
const DELAY_MS = 3 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const db = () => getSharedPrismaClient();
const isAutomatic = (settings) => settings?.responseMethod === 'ai' || settings?.responseMethod === 'fixed';

/** The post's own choice wins, "manual" included; a post without one follows its page. */
async function replySettings({ postId, pageId, companyId }) {
  const [post, page] = await Promise.all([
    db().postResponseSettings.findUnique({
      where: { postId_companyId: { postId, companyId } },
      include: { product: { select: { id: true, name: true, price: true, description: true } } },
    }),
    pageId ? db().pageResponseSettings.findUnique({ where: { pageId_companyId: { pageId, companyId } } }) : null,
  ]);
  const chosen = post || page;
  return chosen && { ...chosen, delayReply: Boolean(page?.delayReply) };
}

/** People talking to each other under a post are left alone; so are comments with nothing to answer. */
async function isForUs(comment, settings) {
  if (settings.responseMethod === 'ai' && (!comment.senderId || !/[\p{L}\p{N}?؟]/u.test(comment.message))) return false;
  if (!comment.parentId) return true;
  const parent = await db().facebookComment.findUnique({ where: { commentId: comment.parentId }, select: { senderId: true } });
  return Boolean(parent?.senderId && parent.senderId === comment.senderId);
}

async function writeWithAgent(comment, settings) {
  const { sendChatMessage } = require('../aiSdkClient');
  const { sanitizeAiReply } = require('../../utils/aiReplySanitizer');
  const { detectGenderFromName } = require('../../utils/genderDetector');
  const customer = await customerOf(comment);
  const [conversation, post] = await Promise.all([
    conversationOf(customer.id),
    db().facebookPost.findFirst({ where: { postId: comment.postId, companyId: comment.companyId }, select: { message: true } }),
  ]);
  const gender = detectGenderFromName(comment.senderName);
  let result;
  try {
    result = await sendChatMessage({
      companyId: comment.companyId,
      customerId: customer.id,
      threadId: conversation?.id || null,
      channel: 'FACEBOOK',
      channelAccountId: comment.pageId,
      message: comment.message,
      memoryContext: {
        customerName: comment.senderName,
        customerGender: gender.gender,
        genderInstruction: gender.instruction,
        ...(settings.product ? { referredProduct: settings.product } : {}),
        publicComment: { post: post?.message || null, instructions: settings.aiPrompt || null },
      },
    });
  } catch (error) {
    console.error('❌ [COMMENT] the agent did not answer:', error.message);
    return { error: 'الوكيل ماردش، هنحاول تاني', retry: true };
  }
  if (result?.status === 'escalated' || (result?.escalation && !result.reply)) return { error: 'الوكيل سابه لموظف يرد', retry: false };
  const text = sanitizeAiReply(result?.reply).cleanedText.trim();
  if (/^\W*NO_REPLY\W*$/.test(text)) return { error: null, retry: false };
  return text ? { text, privateText: text } : { error: 'الوكيل ماكتبش رد', retry: true };
}

function pickFixed(settings) {
  const variations = parseVariations(settings.commentMessages);
  const text = pickVariation(variations, Math.floor(Math.random() * variations.length));
  return text ? { text, privateText: settings.fixedMessengerMessage || text } : { error: 'مفيش نص رد محفوظ', retry: false };
}

const giveUp = (comment, replyError = null) =>
  db().facebookComment.update({ where: { id: comment.id }, data: { replyAttempts: MAX_ATTEMPTS, replyError } });

/** @returns {Promise<{ ok: boolean }|null>} null when the comment is not ours to answer, or somebody already did */
async function answerComment(comment, settings) {
  if (!(await isForUs(comment, settings))) {
    await giveUp(comment);
    return null;
  }
  // The attempt number is the claim: of two workers holding the same comment only one goes on.
  const claim = await db().facebookComment.updateMany({
    where: { id: comment.id, respondedAt: null, isFiltered: false, replyAttempts: comment.replyAttempts },
    data: { replyAttempts: { increment: 1 } },
  });
  if (!claim.count) return null;

  const page = await require('../../utils/allFunctions').getPageToken(comment.pageId);
  const reply = !page?.pageAccessToken
    ? { error: 'ربط الصفحة بفيسبوك انتهى، اربطها من جديد', retry: false }
    : settings.responseMethod === 'ai' ? await writeWithAgent(comment, settings) : pickFixed(settings);

  if (!reply.text) {
    await db().facebookComment.update({
      where: { id: comment.id },
      data: { replyError: reply.error || null, ...(reply.retry ? {} : { replyAttempts: MAX_ATTEMPTS }) },
    });
    announce(comment);
    return { ok: false };
  }

  // Staff may have answered, or hidden it, while the agent was writing.
  const now = await db().facebookComment.findUnique({ where: { id: comment.id }, select: { respondedAt: true, isFiltered: true } });
  if (!now || now.respondedAt || now.isFiltered) return null;

  const sent = await deliverReply(comment, { publicText: reply.text, privateText: reply.privateText, page, by: settings.responseMethod });
  if (!sent.ok && !sent.retry) await giveUp(comment, sent.error);
  return { ok: sent.ok };
}

async function answerNewComment(comment) {
  const settings = await replySettings(comment);
  if (!isAutomatic(settings) || settings.delayReply) return null;
  return answerComment(comment, settings);
}

/** Minute job. Only comments written after the automatic reply was switched on, and not older than a day. */
async function answerWaitingComments({ limit = 10, now = new Date() } = {}) {
  const where = { responseMethod: { in: ['ai', 'fixed'] } };
  const [pages, posts] = await Promise.all([
    db().pageResponseSettings.findMany({ where, select: { pageId: true, companyId: true, updatedAt: true } }),
    db().postResponseSettings.findMany({ where, select: { postId: true, companyId: true, updatedAt: true } }),
  ]);
  const since = new Date(now.getTime() - DAY_MS);
  const targets = [...pages, ...posts].map(({ updatedAt, ...key }) => ({ ...key, createdTime: { gte: updatedAt > since ? updatedAt : since } }));
  if (!targets.length) return 0;

  const waiting = await db().facebookComment.findMany({
    where: {
      respondedAt: null,
      isFiltered: false,
      createdAt: { lte: new Date(now.getTime() - DELAY_MS) },
      replyAttempts: { lt: MAX_ATTEMPTS },
      AND: [{ OR: targets }, { OR: [{ replyAttempts: 0 }, { updatedAt: { lte: new Date(now.getTime() - RETRY_MS) } }] }],
    },
    orderBy: { createdTime: 'asc' },
    take: limit,
  });
  let answered = 0;
  for (const comment of waiting) {
    try {
      const settings = await replySettings(comment);
      if (!isAutomatic(settings)) await giveUp(comment);
      else if ((await answerComment(comment, settings))?.ok) answered += 1;
    } catch (error) {
      console.error(`❌ [COMMENT] ${comment.commentId} still waits:`, error.message);
    }
  }
  return answered;
}

/** "Answer the waiting ones" on a post: starts now, one after the other, and returns how many it will try. */
async function answerPost({ postId, companyId }) {
  const settings = await db().postResponseSettings.findUnique({
    where: { postId_companyId: { postId, companyId } },
    include: { product: { select: { id: true, name: true, price: true, description: true } } },
  });
  if (!isAutomatic(settings)) return { queued: 0, automatic: false };
  const waiting = await db().facebookComment.findMany({
    where: { postId, companyId, respondedAt: null, isFiltered: false },
    orderBy: { createdTime: 'asc' },
  });
  const done = (async () => {
    for (const comment of waiting) {
      await answerComment(comment, settings).catch((error) => console.error(`❌ [COMMENT] ${comment.commentId}:`, error.message));
    }
  })();
  return { queued: waiting.length, automatic: true, done };
}

module.exports = { answerNewComment, answerWaitingComments, answerPost, answerComment, replySettings, MAX_ATTEMPTS };
